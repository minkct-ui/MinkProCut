// Phụ đề tự động: nhận dạng giọng nói (Whisper) ngay trên máy rồi đặt thành clip chữ có mốc thời gian
import { state, commit, toast } from '../core/store.js';
import { findClip, createTrack, visualTracks, timelineTime, srcRange, clipEnd } from '../core/model.js';
import { pcmSource } from './denoise.js';
import { addTextClip } from '../core/actions.js';

export const WHISPER_MODELS = {
  // WER đo trên 40 câu tiếng Việt FLEURS (≈7,5 phút), mô hình lượng tử q8: tiny 155 %, base 43 %, small 23 %
  'Xenova/whisper-tiny': { name: 'Tiny – nhanh nhất, tiếng Việt sai gần hết (chỉ hợp tiếng Anh)', size: '~40 MB' },
  'Xenova/whisper-base': { name: 'Base – nhanh, tiếng Việt còn sai nhiều (~43 % từ)', size: '~80 MB' },
  'Xenova/whisper-small': { name: 'Small – khuyên dùng cho tiếng Việt (~23 % từ sai)', size: '~250 MB' },
};
export const WHISPER_LANGS = {
  auto: 'Tự nhận diện', vi: 'Tiếng Việt', en: 'English', zh: '中文', ja: '日本語', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español', th: 'ไทย', id: 'Bahasa Indonesia', ru: 'Русский',
};

const SR16 = 16000;
const PIECE = 600; // giây: cắt âm thanh dài thành từng đoạn 10 phút để RAM ổn định

let worker = null, seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') { for (const w of waiting.values()) w.onProgress?.(m); return; }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(new Error(m.message)); else w.resolve(m);
  };
  worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Worker lỗi')); waiting.clear(); worker = null; };
  return worker;
}
function call(msg, onProgress, transfer = []) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ ...msg, id }, transfer);
  });
}
export function stopTranscribe() { worker?.terminate(); worker = null; for (const w of waiting.values()) w.reject(new DOMException('Đã huỷ', 'AbortError')); waiting.clear(); }

/** Đọc [a, a+dur) giây của media thành PCM mono 16 kHz (qua bộ lọc đổi tần số của trình duyệt) */
async function pcm16k(pcm, a, dur) {
  const SR = 48000, n = Math.max(1, Math.round(dur * SR));
  const planes = await pcm.read(a, n);
  const mono = new Float32Array(n);
  for (const p of planes) for (let i = 0; i < n; i++) mono[i] += (p[i] || 0) / planes.length;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.round(dur * SR16)), SR16);
  const buf = ctx.createBuffer(1, n, SR);
  buf.copyToChannel(mono, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** Nhận dạng đoạn nguồn [a, b) của media → các từ/đoạn { text, start, end } theo giây NGUỒN */
export async function transcribeRange(mediaId, a, b, { model, language = 'auto', words = true, onProgress, signal } = {}) {
  const pcm = await pcmSource(mediaId);
  if (!pcm) throw new Error('Clip không có âm thanh');
  const out = [];
  let fallback = null;
  try {
    for (let t = a; t < b - 0.05; t += PIECE) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      const len = Math.min(PIECE, b - t);
      onProgress?.({ phase: 'prep', doneSec: t - a, totalSec: b - a });
      const audio = await pcm16k(pcm, t, len);
      const r = await call({ type: 'run', model, language, words, audio }, (p) => onProgress?.({ ...p, doneSec: t - a, totalSec: b - a }), [audio.buffer]);
      if (r.fallback) fallback = r.fallback;
      for (const c of r.chunks) {
        const s = c.timestamp?.[0], e = c.timestamp?.[1];
        const txt = String(c.text || '').trim();
        if (!txt || s == null) continue;
        out.push({ text: txt, start: t + s, end: t + (e ?? s + 0.4) });
      }
    }
  } finally { pcm.close?.(); }
  return { words: out, fallback };
}

const END = /[.!?…。！？]$/;
/** Gom từ thành dòng phụ đề: tối đa maxWords từ / maxChars ký tự, ngắt ở câu hoặc khoảng lặng */
export function buildCaptions(words, { maxWords = 7, maxChars = 42, maxGap = 0.8, minDur = 0.5 } = {}) {
  const caps = [];
  let cur = null;
  const flush = () => { if (cur?.parts.length) caps.push({ start: cur.start, end: cur.end, text: cur.parts.join(' ').replace(/\s+([,.!?;:…])/g, '$1'), words: cur.words }); cur = null; };
  for (const w of words) {
    if (cur && (w.start - cur.end > maxGap || cur.parts.length >= maxWords || cur.parts.join(' ').length + w.text.length + 1 > maxChars)) flush();
    if (!cur) cur = { start: w.start, end: w.end, parts: [], words: [] };
    cur.parts.push(w.text); cur.words.push({ text: w.text, start: w.start, end: w.end }); cur.end = Math.max(cur.end, w.end);
    if (END.test(w.text)) flush();
  }
  flush();
  for (let i = 0; i < caps.length; i++) { // kéo dài tới dòng kế nếu khoảng cách nhỏ, tối thiểu minDur
    const next = caps[i + 1];
    if (caps[i].end - caps[i].start < minDur) caps[i].end = caps[i].start + minDur;
    if (next && next.start - caps[i].end < 0.35) caps[i].end = next.start;
    if (next && caps[i].end > next.start) caps[i].end = next.start;
  }
  return caps;
}

function subtitleTrack() {
  const p = state.project;
  let tr = visualTracks(p).find((t) => t.name === 'Phụ đề');
  if (!tr) { tr = createTrack('visual', 'Phụ đề'); tr.keep = true; p.tracks.unshift(tr); }
  return tr;
}

/**
 * Tạo phụ đề tự động cho các clip (id). Thời gian nguồn → timeline qua timelineTime
 * (đúng cả khi clip đổi tốc độ, đường cong tốc độ hoặc phát ngược).
 */
export async function autoSubtitles(clipIds, opts = {}) {
  const { model = 'Xenova/whisper-small', language = 'auto', preset = 'subtitle', maxWords = 7, onProgress, signal } = opts;
  const P = state.project;
  const jobs = clipIds.map((id) => findClip(P, id)).filter((f) => f && (f.clip.type === 'audio' || f.clip.type === 'video') && P.media[f.clip.mediaId]?.hasAudio !== false);
  if (!jobs.length) throw new Error('Chưa có clip nào có tiếng để nhận dạng');
  const tr = subtitleTrack();
  let n = 0, fallback = false;
  for (const [i, { clip }] of jobs.entries()) {
    const [a, b] = srcRange(clip);
    const res = await transcribeRange(clip.mediaId, a, b, {
      model, language, words: true, signal,
      onProgress: (p) => onProgress?.({ ...p, clipIndex: i, clips: jobs.length }),
    });
    fallback ||= !!res.fallback;
    // chuyển mốc nguồn sang timeline (clip ngược: mốc đầu/cuối đổi chỗ)
    const mapped = res.words.map((w) => {
      const s = timelineTime(clip, w.start), e = timelineTime(clip, w.end);
      return { text: w.text, start: Math.min(s, e), end: Math.max(s, e) };
    }).filter((w) => w.end > clip.start - 1e-3 && w.start < clipEnd(clip) + 1e-3);
    mapped.sort((x, y) => x.start - y.start);
    for (const c of buildCaptions(mapped, { maxWords })) {
      const s = Math.max(clip.start, c.start), e = Math.min(clipEnd(clip), c.end);
      if (e - s < 0.1) continue;
      const tc = addTextClip(preset, { text: c.text, start: s, duration: e - s, noCommit: true, track: tr.id });
      tc.name = 'Phụ đề';
      tc.source = 'whisper';
      if (c.words?.length) { tc.words = c.words; tc.wordsBase = tc.start; } // mốc từng từ → chỉnh video theo từng từ
      n++;
    }
  }
  commit('Phụ đề tự động');
  return { count: n, fallback };
}
