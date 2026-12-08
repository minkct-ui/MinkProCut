// Công cụ Pro tác động lên dự án (đều hoàn tác được)
import { state, commit, toast, select } from '../core/store.js';
import { findClip, clipEnd, srcSpan, srcRange, srcAvail, effSpeed, timelineTime, sortTrack, cloneClip, mainTrack, setKeyframe, visualTracks, createClip } from '../core/model.js';
import { ensureAudio, addMedia } from '../media/library.js';
import { detectBeats, detectSpeech, normalizeGain, applyVoiceFx, centerSplit } from './audio-tools.js';
import { placeClip } from '../core/actions.js';

const P = () => state.project;


/** Xoá khoảng lặng: cắt clip thành các đoạn có tiếng và dồn lại */
export async function removeSilence(clipId, opts = {}) {
  const f = findClip(P(), clipId);
  if (!f) return;
  const { clip, track } = f;
  if (clip.reverse) return toast('Clip đang phát ngược – hãy tắt "Phát ngược" trước khi xoá khoảng lặng', 'warn');
  const buf = await ensureAudio(clip.mediaId);
  if (!buf) return toast('Clip không có âm thanh để phân tích', 'warn');
  const [a, b] = srcRange(clip);
  const segs = detectSpeech(buf, { ...opts, from: a, to: b });
  if (!segs.length) return toast('Không tìm thấy đoạn có tiếng (thử hạ ngưỡng dB)', 'warn');
  const sp = effSpeed(clip); // đường cong tốc độ → tốc độ trung bình cho các đoạn
  const oldEnd = clipEnd(clip);
  track.clips = track.clips.filter((c) => c !== clip);
  let t = clip.start;
  const ids = [];
  segs.forEach(([s, e], i) => {
    const c = i === 0 ? clip : cloneClip(clip);
    c.start = t; c.in = s; c.duration = (e - s) / sp;
    if (c.speedCurve) { c.speed = sp; delete c.speedCurve; }
    if (i > 0) { c.transitionIn = { type: 'none', duration: 0.6 }; if (c.animIn) c.animIn = { type: 'none', duration: 0.5 }; c.keyframes = {}; }
    t += c.duration;
    track.clips.push(c);
    ids.push(c.id);
  });
  const removed = oldEnd - t;
  for (const c of track.clips) if (!ids.includes(c.id) && c.start >= oldEnd - 1e-3) c.start -= removed;
  sortTrack(track);
  commit('Xoá khoảng lặng');
  select(ids);
  toast(`Đã xoá ${removed.toFixed(1)} giây khoảng lặng · ${segs.length} đoạn`, 'ok');
}

/** Dò nhịp nhạc → thêm mốc trên timeline */
export async function beatMarkers(clipId, sensitivity = 1) {
  const f = findClip(P(), clipId);
  if (!f) return null;
  const { clip } = f;
  const buf = await ensureAudio(clip.mediaId);
  if (!buf) { toast('Clip không có âm thanh', 'warn'); return null; }
  const [a, b] = srcRange(clip);
  const { beats, bpm } = detectBeats(buf, { from: a, to: b, sensitivity });
  const times = beats.map((bt) => timelineTime(clip, bt));
  const p = P();
  p.markers = p.markers.filter((m) => !m.beat);
  times.forEach((t, i) => p.markers.push({ id: 'beat' + i, time: t, label: i % 4 === 0 ? `♪${i / 4 + 1}` : '•', color: '#f472b6', beat: true }));
  p.markers.sort((x, y) => x.time - y.time);
  commit('Dò nhịp');
  toast(`Tìm thấy ${beats.length} nhịp${bpm ? ` · ~${bpm} BPM` : ''}`, 'ok');
  return { times, bpm };
}

/** Sắp xếp lại các clip hình trên track chính theo nhịp (mỗi clip N nhịp) */
export function syncClipsToBeats(everyN = 1) {
  const p = P();
  const beats = p.markers.filter((m) => m.beat).map((m) => m.time);
  if (beats.length < 2) return toast('Hãy dò nhịp từ một clip nhạc trước', 'warn');
  const track = mainTrack(p);
  const clips = [...track.clips].sort((a, b) => a.start - b.start);
  if (!clips.length) return toast('Track chính chưa có clip', 'warn');
  let bi = 0;
  for (const c of clips) {
    if (bi + everyN >= beats.length) { c.start = clipEnd(clips[clips.indexOf(c) - 1] || { start: beats[bi], duration: 0 }); continue; }
    const s = beats[bi], e = beats[bi + everyN];
    c.start = s;
    let d = e - s;
    if (c.type === 'video') { const m = p.media[c.mediaId]; d = Math.min(d, srcAvail(c, m.duration) / effSpeed(c)); }
    c.duration = Math.max(0.1, d);
    bi += everyN;
  }
  sortTrack(track);
  commit('Khớp clip theo nhịp');
  toast(`Đã khớp ${clips.length} clip theo nhịp`, 'ok');
}

/** Chuẩn hoá âm lượng (RMS ~ -16 dB) cho clip */
/** Chuẩn hoá từng clip về cùng độ to LUFS (đo chuẩn BS.1770, giới hạn đỉnh thật -1 dBTP) */
export async function normalizeClips(ids, target = -14) {
  const { measureProject, gainForTarget } = await import('./loudness.js');
  let n = 0;
  for (const id of ids) {
    const f = findClip(P(), id);
    if (!f || (f.clip.type !== 'audio' && f.clip.type !== 'video')) continue;
    // đo riêng clip này (âm lượng gốc 1.0, không keyframe âm lượng)
    const c = { ...f.clip, volume: 1, muted: false, keyframes: { ...(f.clip.keyframes || {}), volume: [] } };
    const solo = { ...P(), tracks: [{ ...f.track, muted: false, clips: [c] }] };
    const m = await measureProject(solo, { t0: c.start, t1: clipEnd(c) });
    if (!isFinite(m.integrated)) continue;
    f.clip.volume = +Math.min(8, gainForTarget(m, target)).toFixed(3);
    n++;
  }
  if (n) { commit('Chuẩn hoá âm lượng'); toast(`Đã chuẩn hoá ${n} clip về ${target} LUFS`, 'ok'); }
  else toast('Không có clip âm thanh nào để chuẩn hoá', 'warn');
}

/** Cắt đoạn nguồn đang dùng của clip thành AudioBuffer riêng, xử lý bằng `proc`, rồi thay vào clip (bản gốc vẫn còn trong thư viện) */
async function processClipAudio(clipId, proc, { label, role, undo }) {
  const f = findClip(P(), clipId);
  if (!f) return false;
  const { clip } = f;
  const buf = await ensureAudio(clip.mediaId);
  if (!buf) { toast('Clip không có âm thanh', 'warn'); return false; }
  const [a, b] = srcRange(clip);
  const sr = buf.sampleRate;
  const s0 = Math.floor(a * sr), s1 = Math.min(buf.length, Math.ceil(b * sr));
  const ctx = new OfflineAudioContext(buf.numberOfChannels, Math.max(1, s1 - s0), sr);
  const part = ctx.createBuffer(buf.numberOfChannels, Math.max(1, s1 - s0), sr);
  for (let c = 0; c < buf.numberOfChannels; c++) part.copyToChannel(buf.getChannelData(c).subarray(s0, s1), c);
  let wav;
  try { wav = await proc(part); } catch (e) { toast(e.message || String(e), 'warn'); return false; }
  const meta = await addMedia(wav, { type: 'audio', name: `${label} – ${clip.name || 'âm thanh'}.wav`, generated: 'voicefx', role });
  if (clip.type === 'video') {
    clip.muted = true;
    const ac = createClip('audio', { mediaId: meta.id, name: label });
    Object.assign(ac, { start: clip.start, duration: clip.duration, speed: clip.speed || 1, role });
    if (clip.reverse) Object.assign(ac, { reverse: true, in: srcSpan(clip) });
    if (clip.speedCurve) ac.speedCurve = clip.speedCurve.map((p) => [...p]);
    placeClip(ac, null);
  } else {
    clip.mediaId = meta.id; clip.in = clip.reverse ? srcSpan(clip) : 0;
    clip.name = label;
  }
  commit(undo);
  return true;
}

/** Đổi giọng: tạo bản âm thanh mới đã xử lý và thay vào clip */
export async function voiceChange(clipId, fxId) {
  if (await processClipAudio(clipId, (part) => applyVoiceFx(part, fxId), { label: '🎭 ' + fxId, role: 'voice', undo: 'Đổi giọng' }))
    toast('Đã đổi giọng – bản gốc vẫn còn trong thư viện', 'ok');
}

/** Tách nhanh theo kênh giữa: bỏ giọng (karaoke) hoặc chỉ giữ giọng */
export async function stemSplit(clipId, mode) {
  const keep = mode === 'keepVoice';
  if (await processClipAudio(clipId, (part) => centerSplit(part, mode), { label: keep ? '🎤 Chỉ giọng' : '🎼 Bỏ giọng', role: keep ? 'voice' : 'music', undo: keep ? 'Chỉ giữ giọng' : 'Bỏ giọng' }))
    toast(keep ? 'Đã tạo bản chỉ giữ phần giữa (giọng) – bản gốc vẫn còn trong thư viện' : 'Đã tạo bản bỏ giọng – bản gốc vẫn còn trong thư viện', 'ok');
}

/** Tự thêm chuyển động Ken Burns cho toàn bộ ảnh tĩnh */
export function autoKenBurns() {
  let n = 0;
  for (const tr of visualTracks(P())) tr.clips.forEach((c, i) => {
    if (c.type !== 'image') return;
    c.keyframes = {};
    const zin = i % 2 === 0;
    setKeyframe(c, 'scale', 0, zin ? 1 : 1.18, 'linear');
    setKeyframe(c, 'scale', c.duration, zin ? 1.18 : 1, 'linear');
    const dir = [[-1, 0], [1, 0], [0, -1], [0, 1]][i % 4];
    setKeyframe(c, 'x', 0, 0, 'linear'); setKeyframe(c, 'x', c.duration, dir[0] * P().width * 0.04, 'linear');
    setKeyframe(c, 'y', 0, 0, 'linear'); setKeyframe(c, 'y', c.duration, dir[1] * P().height * 0.04, 'linear');
    n++;
  });
  if (!n) return toast('Chưa có ảnh nào trên timeline', 'warn');
  commit('Ken Burns tự động');
  toast(`Đã thêm chuyển động cho ${n} ảnh`, 'ok');
}

/** Áp chuyển cảnh cho mọi điểm nối giữa các clip */
export function transitionAll(type, duration = 0.6, params = null) {
  let n = 0;
  for (const tr of visualTracks(P())) tr.clips.forEach((c, i) => {
    const prev = tr.clips[i - 1];
    if (prev && Math.abs(clipEnd(prev) - c.start) < 0.05 && c.type !== 'text' && c.type !== 'adjust') { c.transitionIn = { type, duration, params: params ? JSON.parse(JSON.stringify(params)) : {} }; n++; }
  });
  if (!n) return toast('Không có điểm nối nào giữa các clip liền kề', 'warn');
  commit('Chuyển cảnh cho tất cả');
  toast(`Đã thêm chuyển cảnh cho ${n} điểm nối`, 'ok');
}
