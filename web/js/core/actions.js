// Các thao tác chỉnh sửa (có hoàn tác)
import { state, commit, select, toast, bus } from './store.js';
import {
  createClip, createTrack, findClip, clipEnd, isFree, sortTrack, mainTrack, visualTracks, audioTracks,
  cloneClip, trackAcceptsClip, projectDuration, propValue, sourceTime, subCurve } from './model.js';
import { uid, deepClone } from './util.js';
import { addMedia } from '../media/library.js';

const P = () => state.project;

/** Tìm track phù hợp còn trống, hoặc tạo track mới */
export function placeClip(clip, preferred, opts = {}) {
  const p = P();
  const kind = clip.type === 'audio' ? 'audio' : 'visual';
  const tryTrack = (t) => t && t.kind === kind && !t.locked && isFree(t, clip.start, clip.duration, clip.id);
  let track = tryTrack(preferred) ? preferred : null;
  if (!track && !opts.forceNew) {
    const list = kind === 'visual' ? visualTracks(p) : audioTracks(p);
    track = list.find(tryTrack) || null;
  }
  if (!track) {
    track = createTrack(kind, kind === 'audio' ? `Âm thanh ${audioTracks(p).length + 1}` : opts.trackName || `Lớp ${visualTracks(p).length + 1}`);
    if (kind === 'visual') p.tracks.unshift(track); else p.tracks.push(track);
  }
  track.clips.push(clip);
  sortTrack(track);
  return track;
}

export function removeEmptyTracks() {
  const p = P();
  const main = mainTrack(p);
  p.tracks = p.tracks.filter((t) => t.clips.length || t === main || t.keep);
  if (!audioTracks(p).length) p.tracks.push(createTrack('audio', 'Âm thanh'));
}

export function addMediaClip(mediaId, opts = {}) {
  const p = P();
  const meta = p.media[mediaId];
  if (!meta) return null;
  const type = meta.type;
  const clip = createClip(type, { mediaId, name: meta.name });
  clip.duration = type === 'image' ? (opts.duration || 4) : meta.duration;
  if (meta.role) clip.role = meta.role;
  if (type === 'image' && meta.generated !== 'color') clip.fit = 'contain';
  let start = opts.start ?? state.time;
  let track = opts.track ? p.tracks.find((t) => t.id === opts.track) : null;
  if (!track && type !== 'audio' && !opts.overlay) {
    const main = mainTrack(p);
    if (!isFree(main, start, clip.duration)) start = main.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
    track = main;
  }
  clip.start = Math.max(0, start);
  placeClip(clip, track);
  if (!opts.noCommit) { commit('Thêm media'); select(clip.id); }
  return clip;
}

export const TEXT_PRESETS = {
  title: { name: 'Tiêu đề lớn', text: 'TIÊU ĐỀ', style: { fontFamily: 'Anton', fontSize: 140, color: '#ffffff', strokeWidth: 6, strokeColor: '#000000', uppercase: true } },
  subtitle: { name: 'Phụ đề', text: 'Phụ đề của bạn', style: { fontSize: 58, color: '#ffffff', strokeWidth: 5, strokeColor: '#000000', boxWidth: 85 }, y: 0.36 },
  tiktok: { name: 'Phụ đề TikTok (karaoke)', text: 'Chữ sáng theo lời', style: { fontFamily: 'Montserrat', fontSize: 72, color: '#ffffff', strokeWidth: 7, strokeColor: '#000000', highlight: true, highlightColor: '#facc15', uppercase: true, boxWidth: 80 }, y: 0.22 },
  box: { name: 'Hộp nền', text: 'Chữ trên nền', style: { fontSize: 60, color: '#111111', bgColor: '#ffffff', bgOpacity: 0.95, bgPadding: 24, bgRadius: 18, bold: true } },
  neon: { name: 'Neon', text: 'NEON', style: { fontFamily: 'Saira Stencil One', fontSize: 130, color: '#e0fbff', shadowColor: '#22d3ee', shadowBlur: 30, shadowOpacity: 1 } },
  gradient: { name: 'Chuyển màu', text: 'Gradient', style: { fontFamily: 'Montserrat', fontSize: 120, color: '#f472b6', gradient: true, gradientColor: '#22d3ee', bold: true } },
  handwritten: { name: 'Viết tay', text: 'Xin chào', style: { fontFamily: 'Dancing Script', fontSize: 120, color: '#fff7ed', bold: true, shadowBlur: 8, shadowOpacity: 0.5 } },
  comic: { name: 'Hoạt hình', text: 'WOW!', style: { fontFamily: 'Bangers', fontSize: 150, color: '#facc15', strokeWidth: 8, strokeColor: '#7c2d12', shadowX: 8, shadowY: 8, shadowOpacity: 1, shadowColor: '#000000' } },
  news: { name: 'Bản tin', text: 'TIN NÓNG', style: { fontFamily: 'Oswald', fontSize: 64, color: '#ffffff', bgColor: '#dc2626', bgOpacity: 1, bgPadding: 18, bgRadius: 4, uppercase: true } },
  elegant: { name: 'Thanh lịch', text: 'Khoảnh khắc', style: { fontFamily: 'Playfair Display', fontSize: 110, color: '#fde68a', italic: true, bold: false, letterSpacing: 4 } },
  lowerthird: { name: 'Tên khách mời', text: 'Nguyễn Văn A\nChuyên gia', style: { fontSize: 52, color: '#ffffff', align: 'left', bgColor: '#0f172a', bgOpacity: 0.85, bgPadding: 22, bgRadius: 10 }, x: -0.25, y: 0.33 },
  cute: { name: 'Dễ thương', text: 'Yêu quá 💕', style: { fontFamily: 'Baloo 2', fontSize: 100, color: '#ff6fa8', strokeWidth: 8, strokeColor: '#ffffff', bold: true } },
};

export function addTextClip(presetId = 'subtitle', opts = {}) {
  const p = P();
  const pr = TEXT_PRESETS[presetId] || TEXT_PRESETS.subtitle;
  const clip = createClip('text', { text: opts.text ?? pr.text, style: deepClone(pr.style), duration: opts.duration ?? 3, name: pr.name });
  clip.start = opts.start ?? state.time;
  clip.transform.y = (opts.y ?? pr.y ?? 0) * p.height;
  clip.transform.x = (pr.x ?? 0) * p.width;
  if (opts.animIn) clip.animIn = opts.animIn;
  const scale = Math.min(p.width, p.height) / 1080;
  clip.style.fontSize = Math.round(clip.style.fontSize * scale);
  placeClip(clip, opts.track ? p.tracks.find((t) => t.id === opts.track) : null, { trackName: opts.trackName });
  if (!opts.noCommit) { commit('Thêm chữ'); select(clip.id); }
  return clip;
}

export function addSticker(emoji) {
  const p = P();
  const clip = createClip('text', { text: emoji, duration: 3, name: 'Nhãn dán ' + emoji, style: { fontSize: Math.round(Math.min(p.width, p.height) * 0.22), bold: false, strokeWidth: 0 } });
  clip.sticker = true;
  clip.start = state.time;
  clip.animIn = { type: 'pop', duration: 0.45 };
  clip.animLoop = { type: 'float', speed: 1 };
  placeClip(clip, null);
  commit('Thêm nhãn dán');
  select(clip.id);
}

export function addAdjustLayer(opts = {}) {
  const clip = createClip('adjust', { duration: opts.duration ?? 3, name: opts.name || 'Lớp điều chỉnh' });
  clip.start = opts.start ?? state.time;
  if (opts.effect) clip.effects.push(opts.effect);
  if (opts.filter) clip.filter = opts.filter;
  placeClip(clip, null, { trackName: 'Hiệu ứng' });
  commit('Thêm lớp điều chỉnh');
  select(clip.id);
  return clip;
}

export function selectedClips(filter) {
  const out = [];
  for (const id of state.selection) { const f = findClip(P(), id); if (f && (!filter || filter(f.clip))) out.push(f); }
  return out;
}

export function newEffect(type, def) {
  const params = {};
  for (const p of def.params) params[p.name] = p.def;
  return { id: uid('fx'), type, enabled: true, intensity: 1, params };
}

export function splitAt(clip, track, t) {
  if (t <= clip.start + 0.02 || t >= clipEnd(clip) - 0.02) return null;
  const right = cloneClip(clip);
  const d = t - clip.start;
  right.start = t;
  right.in = sourceTime(clip, t);
  if (clip.speedCurve) { // chia đường cong tốc độ cho hai nửa
    const u = d / clip.duration;
    right.speedCurve = subCurve(clip.speedCurve, u, 1);
    clip.speedCurve = subCurve(clip.speedCurve, 0, u);
  }
  right.duration = clip.duration - d;
  clip.duration = d;
  if (right.keyframes) for (const k of Object.keys(right.keyframes)) {
    // giữ giá trị liên tục tại điểm cắt
    const v = propValue(clip, k, d);
    right.keyframes[k] = [{ t: 0, v, e: 'inOut' }, ...right.keyframes[k].filter((x) => x.t > d).map((x) => ({ ...x, t: x.t - d }))];
  }
  if (right.transitionIn) right.transitionIn = { type: 'none', duration: 0.6 };
  if (right.animIn) right.animIn = { type: 'none', duration: 0.5 };
  if (clip.animOut) clip.animOut = { type: 'none', duration: 0.5 };
  if ('fadeOut' in clip) { right.fadeIn = 0; clip.fadeOut = 0; }
  track.clips.push(right);
  sortTrack(track);
  return right;
}

export function splitAtPlayhead() {
  const t = state.time;
  const p = P();
  let targets = selectedClips();
  if (!targets.length) {
    targets = [];
    for (const track of p.tracks) if (!track.locked) for (const clip of track.clips) if (t > clip.start && t < clipEnd(clip)) targets.push({ clip, track });
  }
  let n = 0; const newSel = [];
  for (const { clip, track } of targets) { const r = splitAt(clip, track, t); if (r) { n++; newSel.push(r.id); } }
  if (n) { commit('Tách clip'); select(newSel); } else toast('Đặt đầu phát nằm giữa một clip để tách', 'warn');
}

export function deleteSelection(ripple = false) {
  const items = selectedClips();
  if (!items.length) return;
  for (const { clip, track } of items) {
    if (track.locked) continue;
    track.clips = track.clips.filter((c) => c !== clip);
    if (ripple) for (const c of track.clips) if (c.start >= clip.start) c.start = Math.max(0, c.start - clip.duration);
  }
  removeEmptyTracks();
  select([]);
  commit(ripple ? 'Xoá & dồn' : 'Xoá');
}

export function duplicateSelection() {
  const items = selectedClips();
  const ids = [];
  for (const { clip, track } of items) {
    const c = cloneClip(clip);
    c.start = clipEnd(clip);
    placeClip(c, track);
    ids.push(c.id);
  }
  if (ids.length) { commit('Nhân bản'); select(ids); }
}

let clipboard = [];
export function copySelection() {
  const items = selectedClips();
  if (!items.length) return;
  const t0 = Math.min(...items.map((x) => x.clip.start));
  clipboard = items.map(({ clip, track }) => ({ clip: deepClone(clip), off: clip.start - t0, trackId: track.id }));
  toast(`Đã sao chép ${items.length} clip`);
}
export function paste() {
  if (!clipboard.length) return;
  const ids = [];
  for (const it of clipboard) {
    const c = cloneClip(it.clip);
    c.start = state.time + it.off;
    placeClip(c, P().tracks.find((t) => t.id === it.trackId));
    ids.push(c.id);
  }
  commit('Dán'); select(ids);
}

/** Di chuyển clip sang track/thời điểm mới, tránh chồng lấn */
export function moveClip(clipId, trackId, start, { newTrack = false } = {}) {
  const p = P();
  const f = findClip(p, clipId);
  if (!f) return;
  const { clip, track } = f;
  let target = p.tracks.find((t) => t.id === trackId) || track;
  if (!trackAcceptsClip(target, clip) || target.locked) target = track;
  track.clips = track.clips.filter((c) => c !== clip);
  clip.start = Math.max(0, start);
  if (newTrack) {
    const nt = createTrack(target.kind, target.kind === 'audio' ? `Âm thanh ${audioTracks(p).length + 1}` : `Lớp ${visualTracks(p).length + 1}`);
    const i = p.tracks.indexOf(target);
    p.tracks.splice(target.kind === 'visual' ? i : i + 1, 0, nt);
    nt.clips.push(clip);
  } else if (isFree(target, clip.start, clip.duration, clip.id)) { target.clips.push(clip); sortTrack(target); }
  else {
    // chồng lấn → tạo track mới ngay trên/dưới
    const nt = createTrack(target.kind, target.kind === 'audio' ? `Âm thanh ${audioTracks(p).length + 1}` : `Lớp ${visualTracks(p).length + 1}`);
    const i = p.tracks.indexOf(target);
    p.tracks.splice(target.kind === 'visual' ? i : i + 1, 0, nt);
    nt.clips.push(clip);
  }
  removeEmptyTracks();
}

export function detachAudio() {
  const items = selectedClips((c) => c.type === 'video');
  if (!items.length) return toast('Chọn một clip video để tách âm thanh', 'warn');
  const ids = [];
  for (const { clip } of items) {
    if (P().media[clip.mediaId]?.hasAudio === false) { toast('Video này không có âm thanh', 'warn'); continue; }
    const a = createClip('audio', { mediaId: clip.mediaId, name: '🔊 ' + (clip.name || 'Âm thanh tách') });
    Object.assign(a, { start: clip.start, duration: clip.duration, in: clip.in, speed: clip.speed, speedCurve: clip.speedCurve ? clip.speedCurve.map((p) => [...p]) : undefined, volume: clip.volume, fadeIn: clip.fadeIn, fadeOut: clip.fadeOut, role: 'original' });
    clip.muted = true;
    placeClip(a, null);
    ids.push(a.id);
  }
  if (ids.length) { commit('Tách âm thanh'); select(ids); }
}

export async function freezeFrame(getVideoEl) {
  const items = selectedClips((c) => c.type === 'video');
  const t = state.time;
  const hit = items.find(({ clip }) => t >= clip.start && t < clipEnd(clip));
  if (!hit) return toast('Chọn clip video tại vị trí đầu phát để đóng băng khung hình', 'warn');
  const { clip, track } = hit;
  const el = getVideoEl(clip);
  if (!el || el.readyState < 2) return toast('Khung hình chưa sẵn sàng, thử lại', 'warn');
  const c = document.createElement('canvas');
  c.width = el.videoWidth; c.height = el.videoHeight;
  c.getContext('2d').drawImage(el, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const meta = await addMedia(blob, { type: 'image', name: `Khung đóng băng ${t.toFixed(2)}s.png`, generated: 'freeze' });
  const FREEZE = 2;
  splitAt(clip, track, t);
  for (const x of track.clips) if (x.start >= t - 1e-3) x.start += FREEZE;
  const img = createClip('image', { mediaId: meta.id, name: '❄️ Đóng băng' });
  for (const k of ['transform', 'keyframes', 'fit', 'blend', 'crop', 'adjust', 'filter', 'effects', 'chroma', 'mask']) img[k] = deepClone(clip[k]);
  img.keyframes = {};
  img.start = t; img.duration = FREEZE;
  track.clips.push(img); sortTrack(track);
  commit('Đóng băng khung hình');
  select(img.id);
}

export function addMarker(label) {
  const p = P();
  p.markers.push({ id: uid('mk'), time: state.time, label: label || `Mốc ${p.markers.length + 1}`, color: '#facc15' });
  p.markers.sort((a, b) => a.time - b.time);
  commit('Thêm mốc');
}

export function setInOut(which) {
  const p = P();
  if (which === 'in') p.inPoint = state.time;
  else if (which === 'out') p.outPoint = state.time;
  else { p.inPoint = null; p.outPoint = null; }
  if (p.inPoint != null && p.outPoint != null && p.outPoint <= p.inPoint) { const x = p.inPoint; p.inPoint = p.outPoint; p.outPoint = x; }
  commit('Vùng làm việc');
}

export function selectAll() {
  const ids = [];
  for (const t of P().tracks) for (const c of t.clips) ids.push(c.id);
  select(ids);
}

/** Đổi tỉ lệ khung hình dự án, giữ bố cục tương đối */
export function changeAspect(w, h) {
  const p = P();
  const sx = w / p.width, sy = h / p.height;
  for (const t of p.tracks) for (const c of t.clips) {
    if (!c.transform) continue;
    c.transform.x *= sx; c.transform.y *= sy;
    for (const k of ['x', 'y']) c.keyframes?.[k]?.forEach((kf) => { kf.v *= k === 'x' ? sx : sy; });
    if (c.type === 'text') c.style.fontSize = Math.max(8, Math.round(c.style.fontSize * Math.sqrt(Math.min(sx, sy, 1))));
  }
  p.width = w; p.height = h;
  commit('Đổi tỉ lệ khung hình');
  bus.emit('resize');
}

export function totalDuration() { return projectDuration(P()); }
