// Tách giọng / nhạc nền bằng AI (HTDemucs) ngay trên máy: clip → hai clip âm thanh "Giọng" và "Nhạc nền".
// Nặng hơn tách nhanh theo kênh giữa (~180 MB mô hình, tải lần đầu; xử lý chậm hơn thời gian thực trên CPU) nhưng sạch hơn nhiều và dùng được cả nguồn mono.
import { state, commit, toast } from '../core/store.js';
import { findClip, srcSpan, srcRange, createClip, liveClip } from '../core/model.js';
import { ensureAudio, addMedia, audioBufferToWav } from '../media/library.js';
import { resample } from '../media/decoder.js';
import { placeClip } from '../core/actions.js';
import { SR } from './demucs-core.js';

export const DEMUCS_MODEL_SIZE = '~180 MB';
export const MAX_SECONDS = 20 * 60; // giới hạn để RAM không tràn (mỗi phút ≈ 21 MB kết quả cho mỗi nguồn)
export const MAX_SECONDS_4 = 8 * 60;  // 4 nguồn tốn gấp đôi RAM nên giới hạn ngắn hơn

let worker = null, seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./demucs-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data, w = waiting.get(m.id);
    if (!w) return;
    if (m.type === 'progress') { w.onProgress?.(m); return; }
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(Object.assign(new Error(m.message), { aborted: m.aborted })); else w.resolve(m);
  };
  worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Lỗi tiến trình Demucs')); waiting.clear(); worker = null; };
  return worker;
}

/** Cắt đoạn nguồn [a,b) của media thành 2 kênh Float32 @44,1 kHz */
async function readStereo(mediaId, a, b) {
  const buf = await ensureAudio(mediaId);
  if (!buf) throw new Error('Clip không có âm thanh');
  const sr = buf.sampleRate, n = Math.max(1, Math.round((b - a) * SR));
  const ch = [];
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
    const s0 = Math.max(0, Math.floor(a * sr)), s1 = Math.min(d.length, Math.ceil(b * sr));
    ch.push(sr === SR ? (() => { const o = new Float32Array(n); o.set(d.subarray(s0, Math.min(s1, s0 + n))); return o; })()
      : resample(d.subarray(s0, Math.max(s0, s1)), sr, SR, a - s0 / sr, n));
  }
  if (buf.numberOfChannels === 1) ch[1] = ch[0].slice();
  return ch;
}

const toWav = (planes) => {
  const buf = new AudioBuffer({ numberOfChannels: 2, length: planes[0].length, sampleRate: SR });
  planes.forEach((p, c) => buf.copyToChannel(p, c));
  return audioBufferToWav(buf);
};

let busy = false;
/** Tách clip: tắt tiếng clip gốc và thêm 2 clip âm thanh (giọng / nhạc nền). onProgress({phase:'download'|'run', p}) */
export async function demucsSplit(clipId, { onProgress, signal, stems = 2 } = {}) {
  if (busy) return toast('Đang tách một clip khác, đợi xong nhé', 'warn');
  const f = findClip(state.project, clipId);
  if (!f) return;
  const { clip } = f;
  const meta = state.project.media[clip.mediaId];
  if (clip.type === 'video' && meta?.noAudio) return toast('Video này không có âm thanh', 'warn');
  const [a, b] = srcRange(clip);
  if (b - a > (stems === 4 ? MAX_SECONDS_4 : MAX_SECONDS)) return toast(`Clip dài quá ${stems === 4 ? 8 : 20} phút, hãy cắt nhỏ trước khi tách bằng AI`, 'warn');
  busy = true;
  const id = ++seq;
  try {
    const [left, right] = await readStereo(clip.mediaId, a, b);
    const w = getWorker();
    const onAbort = () => w.postMessage({ type: 'cancel', id });
    signal?.addEventListener('abort', onAbort);
    let res;
    try {
      res = await new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject, onProgress: (m) => onProgress?.(m.phase === 'download' ? { phase: 'download', p: m.loaded / m.total, loaded: m.loaded, total: m.total } : { phase: 'run', p: m.p }) });
        w.postMessage({ type: 'run', id, left, right, stems: stems === 4 }, [left.buffer, right.buffer]);
      });
    } finally { signal?.removeEventListener('abort', onAbort); }
    const name = clip.name || meta?.name || 'âm thanh';
    const mk = async (planes, label, role) => {
      const m = await addMedia(toWav(planes), { type: 'audio', name: `${label} – ${name}.wav`, generated: 'demucs', role });
      const ac = createClip('audio', { mediaId: m.id, name: `${label} ${name}` });
      Object.assign(ac, { start: clip.start, duration: clip.duration, in: clip.reverse ? srcSpan(clip) : 0, reverse: clip.reverse || undefined, speed: clip.speed || 1, volume: clip.volume ?? 1, fadeIn: clip.fadeIn || 0, fadeOut: clip.fadeOut || 0, role });
      if (clip.speedCurve) ac.speedCurve = clip.speedCurve.map((p) => [...p]);
      placeClip(ac, null);
    };
    await mk(res.vocals, '🎤 Giọng', 'voice');
    if (stems === 4) {
      await mk(res.drums, '🥁 Trống', 'music');
      await mk(res.bass, '🎸 Bass', 'music');
      await mk(res.other, '🎹 Nhạc cụ khác', 'music');
    } else await mk(res.other, '🎼 Nhạc nền', 'music');
    liveClip(state.project, clipId).muted = true; // project có thể đã đổi (sửa / hoàn tác) trong lúc tách
    commit('Tách giọng / nhạc bằng AI');
    toast(stems === 4 ? 'Đã tách thành 4 clip: giọng, trống, bass, nhạc cụ khác (clip gốc được tắt tiếng, bật lại bất cứ lúc nào)' : 'Đã tách thành 2 clip: giọng và nhạc nền (clip gốc được tắt tiếng, bật lại bất cứ lúc nào)', 'ok');
  } catch (e) {
    if (e.aborted || e.name === 'AbortError') toast('Đã huỷ tách giọng', 'warn');
    else toast(e.message || String(e), 'warn');
  } finally { busy = false; }
}
