// Các thao tác chỉnh sửa (có hoàn tác)
import { prefs, setPref } from './prefs.js';
import { state, commit, select, toast, bus, enterScope, leaveScope, scopeDepth, scopeClip, scopeOpenEnd, setTime } from './store.js';
import {
  createClip, createTrack, findClip, clipEnd, isFree, sortTrack, mainTrack, visualTracks, audioTracks,
  cloneClip, trackAcceptsClip, projectDuration, propValue, sourceTime, subCurve, evalKeys } from './model.js';
import { uid, deepClone } from './util.js';
import { addMedia } from '../media/library.js';
import { TEXT_PRESETS } from './textpresets.js';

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
  clip.duration = type === 'image' ? (opts.duration || prefs.imageDur) : meta.duration;
  if (meta.role) clip.role = meta.role;
  if ((type === 'image' || type === 'video') && meta.generated !== 'color') clip.fit = opts.fit || prefs.defaultFit || 'cover';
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

export { TEXT_PRESETS };

export function addTextClip(presetId = 'subtitle', opts = {}) {
  const p = P();
  const pr = TEXT_PRESETS[presetId] || TEXT_PRESETS.subtitle;
  const clip = createClip('text', { text: opts.text ?? pr.text, style: deepClone(pr.style), duration: opts.duration ?? prefs.textDur, name: pr.name });
  clip.start = opts.start ?? state.time;
  clip.transform.y = (opts.y ?? pr.y ?? 0) * p.height;
  clip.transform.x = (pr.x ?? 0) * p.width;
  const an = opts.animIn || pr.animIn;
  if (an) clip.animIn = { by: 'char', ...an };
  if (pr.animLoop) clip.animLoop = { ...pr.animLoop };
  if (pr.duration && opts.duration == null) clip.duration = pr.duration;
  document.fonts?.load(`700 40px "${clip.style.fontFamily}"`).then(() => bus.emit('font-ready'));
  const scale = Math.min(p.width, p.height) / 1080;
  clip.style.fontSize = Math.round(clip.style.fontSize * scale);
  placeClip(clip, opts.track ? p.tracks.find((t) => t.id === opts.track) : null, { trackName: opts.trackName });
  if (!opts.noCommit) { commit('Thêm chữ'); select(clip.id); }
  return clip;
}

export function addSticker(emoji, opts = {}) {
  const p = P();
  const clip = createClip('text', { text: emoji, duration: prefs.stickerDur, name: 'Nhãn dán ' + emoji, style: { fontSize: Math.round(Math.min(p.width, p.height) * 0.22), bold: false, strokeWidth: 0 } });
  clip.sticker = true;
  clip.start = opts.start ?? state.time;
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

export function splitAt(clip, track, t, gmap = null) {
  if (t <= clip.start + 0.02 || t >= clipEnd(clip) - 0.02) return null;
  const right = cloneClip(clip);
  if (clip.group && gmap) { if (!gmap.has(clip.group)) gmap.set(clip.group, uid('grp')); right.group = gmap.get(clip.group); }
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
  for (const fx of right.effects || []) { // keyframe tham số hiệu ứng: nửa phải bắt đầu đúng giá trị tại điểm cắt
    if (!fx.keyframes) continue;
    for (const k of Object.keys(fx.keyframes)) {
      const keys = fx.keyframes[k];
      fx.keyframes[k] = [{ t: 0, v: evalKeys(keys, d, keys[0].v), e: 'inOut' }, ...keys.filter((x) => x.t > d).map((x) => ({ ...x, t: x.t - d }))];
    }
  }
  if (right.transitionIn) right.transitionIn = { type: 'none', duration: 0.6 };
  if (right.animIn) right.animIn = { type: 'none', duration: 0.5 };
  if (clip.animOut) clip.animOut = { type: 'none', duration: 0.5 };
  if ('fadeOut' in clip) { right.fadeIn = 0; clip.fadeOut = 0; }
  if (clip.words?.length) { // phụ đề có mốc từng từ: mỗi nửa giữ đúng phần chữ của mình
    const off = clip.start - (clip.wordsBase ?? clip.start);
    right.wordsBase = right.start - off;
    const side = (left) => clip.words.filter((w) => { const m = (w.start + w.end) / 2 + off; return left ? m < t : m >= t; });
    for (const [c, ws] of [[clip, side(true)], [right, side(false)]]) if (ws.length) c.text = ws.map((w) => w.text).join(' ').replace(/\s+([,.!?;:…])/g, '$1');
  }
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
  let n = 0; const newSel = []; const gmap = new Map();
  for (const { clip, track } of targets) { const r = splitAt(clip, track, t, gmap); if (r) { n++; newSel.push(r.id); } }
  if (n) { commit('Tách clip'); select(newSel); } else toast('Đặt đầu phát nằm giữa một clip để tách', 'warn');
}

/** Q / W kiểu CapCut: cắt bỏ phần bên trái / bên phải đầu phát của clip đang chọn (hoặc mọi clip dưới đầu phát). Trên track chính, phần còn lại dồn khít. */
export function trimToPlayhead(side) {
  const t = state.time, p = P(), main = mainTrack(p);
  let targets = selectedClips();
  if (!targets.length) for (const track of p.tracks) if (!track.locked) for (const clip of track.clips) if (t > clip.start && t < clipEnd(clip)) targets.push({ clip, track });
  targets = targets.filter(({ clip, track }) => !track.locked && t > clip.start + 0.02 && t < clipEnd(clip) - 0.02);
  if (!targets.length) { toast('Đặt đầu phát nằm giữa một clip để cắt', 'warn'); return; }
  const newSel = [];
  for (const { clip, track } of targets) {
    const r = splitAt(clip, track, t, null); if (!r) continue;
    const dropped = side === 'left' ? clip : r, kept = side === 'left' ? r : clip;
    track.clips = track.clips.filter((c) => c !== dropped);
    if (track === main) { // dồn khít như nam châm của CapCut: mọi clip nằm sau phần bị cắt tiến lên
      const gap = dropped.duration, edge = dropped.start + dropped.duration - 1e-6;
      for (const c of track.clips) if (c.start >= edge) c.start = Math.max(0, c.start - gap);
    }
    newSel.push(kept.id);
  }
  commit(side === 'left' ? 'Cắt bỏ bên trái' : 'Cắt bỏ bên phải'); select(newSel);
}

export function deleteSelection(ripple = false) {
  const items = selectedClips();
  if (!items.length) return;
  if (prefs.confirmDelete && items.length > 1 && !confirm(`Xoá ${items.length} clip đã chọn?`)) return;
  for (const { clip, track } of items) {
    if (track.locked) continue;
    track.clips = track.clips.filter((c) => c !== clip);
    if (ripple) for (const c of track.clips) if (c.start >= clip.start) c.start = Math.max(0, c.start - clip.duration);
  }
  if (state.mainMagnet) compactMain();
  removeEmptyTracks();
  select([]);
  commit(ripple ? 'Xoá & dồn' : 'Xoá');
}

export function duplicateSelection() {
  const items = selectedClips();
  const ids = [];
  const gmap = new Map();
  for (const { clip, track } of items) {
    const c = cloneClip(clip);
    if (clip.group) { if (!gmap.has(clip.group)) gmap.set(clip.group, uid('grp')); c.group = gmap.get(clip.group); }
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
  const gmap = new Map();
  for (const it of clipboard) {
    const c = cloneClip(it.clip);
    if (it.clip.group) { if (!gmap.has(it.clip.group)) gmap.set(it.clip.group, uid('grp')); c.group = gmap.get(it.clip.group); }
    c.start = state.time + it.off;
    placeClip(c, P().tracks.find((t) => t.id === it.trackId));
    ids.push(c.id);
  }
  commit('Dán'); select(ids);
}

/** Dán thuộc tính (Ctrl+Alt+V): chép hiệu ứng, bộ lọc, chỉnh màu, hoạt ảnh, hoà trộn, mặt nạ, xoá phông… từ clip đã sao chép sang các clip đang chọn */
const ATTRS = ['effects', 'filter', 'adjust', 'animIn', 'animOut', 'animLoop', 'blend', 'mask', 'chroma', 'bgremove'];
export function pasteAttributes() {
  const src = clipboard[0]?.clip;
  if (!src) { toast('Hãy sao chép (Ctrl+C) một clip trước', 'warn'); return; }
  const targets = selectedClips((c) => c.type !== 'audio' && c.id !== src.id);
  if (!targets.length) { toast('Chọn clip cần dán thuộc tính', 'warn'); return; }
  for (const { clip } of targets) {
    for (const k of ATTRS) if (src[k] !== undefined) clip[k] = deepClone(src[k]);
    if (Array.isArray(clip.effects)) clip.effects = clip.effects.map((e) => ({ ...e, id: uid('fx') }));
    clip.transform.opacity = src.transform.opacity;
    if (src.type === 'text' && clip.type === 'text') clip.style = deepClone(src.style);
  }
  commit('Dán thuộc tính'); bus.emit('selection');
  toast(`Đã dán thuộc tính cho ${targets.length} clip`, 'ok');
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

/** Nhóm các clip đang chọn: chọn / di chuyển / tách / xoá cùng nhau (Ctrl+G) */
export function groupSelection() {
  const items = selectedClips();
  if (items.length < 2) return toast('Chọn ít nhất 2 clip để nhóm', 'warn');
  const g = uid('grp');
  for (const { clip } of items) clip.group = g;
  commit('Nhóm clip');
  toast(`Đã nhóm ${items.length} clip`, 'ok');
}

export function ungroupSelection() {
  const items = selectedClips().filter((x) => x.clip.group);
  if (!items.length) return toast('Các clip đang chọn chưa thuộc nhóm nào', 'warn');
  for (const { clip } of items) delete clip.group;
  commit('Bỏ nhóm');
  toast('Đã bỏ nhóm', 'ok');
}

// ---------- Đồng bộ theo âm thanh ----------
/** Dời nhiều clip, mỗi clip một độ lệch (giây): gỡ hết khỏi track trước rồi đặt lại, clip va chạm thì sang track trống */
function shiftClips(list) {
  const p = P();
  for (const { clip, track } of list) track.clips = track.clips.filter((c) => c !== clip);
  for (const { clip, delta } of list) clip.start = Math.max(0, +(clip.start + delta).toFixed(4));
  for (const { clip, track } of list) placeClip(clip, track);
  for (const t of p.tracks) sortTrack(t);
}
/**
 * Tự đồng bộ các clip đang chọn theo âm thanh: clip đầu tiên được chọn làm chuẩn, các clip còn lại dời cho khớp
 * (clip cùng nhóm / cùng nguồn đi theo). Trả về [{ id, name, delta, confidence, ok }] (ok=false: không đủ tin cậy nên KHÔNG dời).
 */
export async function syncByAudio(ids = null) {
  const { syncOffset, MIN_CONFIDENCE } = await import('../tools/audiosync.js');
  const p = P();
  const order = (ids || state.selection).map((id) => findClip(p, id)).filter((f) => f && (f.clip.type === 'video' || f.clip.type === 'audio') && p.media[f.clip.mediaId]?.hasAudio !== false);
  if (order.length < 2) { toast('Chọn ít nhất 2 clip có âm thanh (clip đầu tiên là chuẩn)', 'warn'); return []; }
  const ref = order[0];
  const refGroup = new Set(ref.clip.group ? p.tracks.flatMap((t) => t.clips).filter((c) => c.group === ref.clip.group).map((c) => c.id) : [ref.clip.id]);
  toast('Đang phân tích âm thanh…', 'info');
  const results = [], moves = [];
  for (const it of order.slice(1)) {
    if (refGroup.has(it.clip.id) || it.clip.mediaId === ref.clip.mediaId && Math.abs(it.clip.in - ref.clip.in) < 1e-3) continue; // đã chung nguồn
    const name = it.clip.name || p.media[it.clip.mediaId]?.name || 'clip';
    try {
      const r = await syncOffset(ref.clip, it.clip);
      if (!r) { results.push({ id: it.clip.id, name, delta: 0, confidence: 0, ok: false, why: 'không có âm thanh' }); continue; }
      results.push({ id: it.clip.id, name, delta: r.delta, confidence: r.confidence, ok: r.ok });
      if (r.ok) moves.push({ it, delta: r.delta });
    } catch (e) { results.push({ id: it.clip.id, name, delta: 0, confidence: 0, ok: false, why: String(e.message || e) }); }
  }
  if (moves.length) {
    // không để clip nào âm: nếu có, dời tất cả (kể cả clip chuẩn) sang phải
    const minStart = Math.min(ref.clip.start, ...moves.map((m) => m.it.clip.start + m.delta));
    const lift = minStart < 0 ? -minStart : 0;
    const moved = new Set();
    const all = p.tracks.flatMap((t) => t.clips.map((clip) => ({ clip, track: t })));
    const groupOf = (clip) => (clip.group ? all.filter((x) => x.clip.group === clip.group) : all.filter((x) => x.clip === clip));
    const plan = new Map(); // clip -> delta
    const add = (clip, d) => { for (const x of groupOf(clip)) if (!plan.has(x.clip) && !moved.has(x.clip)) plan.set(x.clip, d); };
    for (const m of moves) add(m.it.clip, m.delta + lift);
    if (lift > 0) add(ref.clip, lift);
    shiftClips([...plan].filter(([, d]) => Math.abs(d) >= 1e-4).map(([clip, d]) => ({ clip, track: all.find((y) => y.clip === clip).track, delta: d })));
    commit('Đồng bộ theo âm thanh');
  }
  const okN = results.filter((r) => r.ok).length, bad = results.filter((r) => !r.ok);
  if (okN) toast(`Đã đồng bộ ${okN} clip theo âm thanh${bad.length ? `; ${bad.length} clip không đủ tin cậy nên giữ nguyên (${bad.map((b) => b.name).join(', ')})` : ''}`, bad.length ? 'warn' : 'ok');
  else toast(`Không tìm thấy âm thanh chung giữa các clip (${MIN_CONFIDENCE}× đỉnh phụ trở lên mới tin cậy) — giữ nguyên`, 'warn');
  return results;
}

// ---------- Clip lồng nhau (compound) ----------
/** Gom các clip đang chọn thành một clip lồng: di chuyển / cắt / hiệu ứng / hoà trộn như một lớp duy nhất (Ctrl+Alt+G) */
export function makeCompound() {
  const p = P();
  const items = selectedClips().filter((x) => !x.track.locked);
  if (!items.length) return toast('Chọn các clip cần gom thành clip lồng', 'warn');
  if (!items.some((x) => x.clip.type !== 'audio')) return toast('Cần có ít nhất 1 clip hình / chữ để gom thành clip lồng', 'warn');
  const t0 = Math.min(...items.map((x) => x.clip.start)), t1 = Math.max(...items.map((x) => clipEnd(x.clip)));
  const ids = new Set(items.map((x) => x.clip.id));
  // track chứa clip hình cao nhất sẽ chứa clip lồng
  const vis = p.tracks.filter((t) => t.kind === 'visual' && t.clips.some((c) => ids.has(c.id)));
  const host = vis[0];
  const inner = [];
  for (const tr of p.tracks) {
    const sel = tr.clips.filter((c) => ids.has(c.id));
    if (!sel.length) continue;
    const it = createTrack(tr.kind, tr.name);
    it.muted = tr.muted; it.hidden = tr.hidden; it.origTrack = tr.id; // nhớ track gốc để mở clip lồng trả về đúng chỗ
    for (const c of sel) { const n = deepClone(c); n.start -= t0; it.clips.push(n); }
    inner.push(it);
    tr.clips = tr.clips.filter((c) => !ids.has(c.id));
  }
  const k = createClip('compound', { name: `Clip lồng (${items.length})` });
  k.start = t0; k.duration = t1 - t0; k.inner.tracks = inner;
  placeClip(k, host);
  removeEmptyTracks();
  select(k.id);
  commit('Tạo clip lồng');
  toast(`Đã gom ${items.length} clip thành một clip lồng (Ctrl+Alt+Shift+G để mở ra)`, 'ok');
}

/** Mở clip lồng: trả các clip bên trong về timeline, giữ nguyên vị trí và thứ tự lớp */
export function breakCompound() {
  const p = P();
  const comps = selectedClips((c) => c.type === 'compound');
  if (!comps.length) return toast('Chọn một clip lồng để mở ra', 'warn');
  const placed = [];
  for (const { clip: k, track: host } of comps) {
    host.clips = host.clips.filter((c) => c !== k);
    const w0 = k.in || 0, w1 = w0 + k.duration;
    let anchor = null; // track hình vừa dùng: track hình tiếp theo (thấp hơn) chèn ngay dưới nó
    for (const it of k.inner?.tracks || []) {
      const orig = p.tracks.find((t) => t.id === it.origTrack && t.kind === it.kind && !t.locked);
      let dest = orig || null;
      if (dest && it.kind === 'visual') anchor = dest;
      for (const ic of it.clips) {
        const c = cloneClip(ic);
        if (ic.group) c.group = ic.group;
        let s = ic.start, e = ic.start + ic.duration;
        if (e <= w0 + 1e-6 || s >= w1 - 1e-6) continue; // nằm ngoài phần đang hiển thị của clip lồng
        if (s < w0) { // cắt đầu
          const d = w0 - s;
          if (!c.speedCurve && !c.reverse && 'in' in c) c.in += d * (c.speed || 1);
          for (const arr of Object.values(c.keyframes || {})) for (const kf of arr) kf.t -= d;
          c.duration -= d; s = w0;
        }
        if (e > w1) { c.duration -= e - w1; e = w1; }
        c.start = k.start + (s - w0);
        if (!dest || !isFree(dest, c.start, c.duration, c.id)) {
          dest = createTrack(it.kind, it.name);
          if (!orig && it.origTrack && !p.tracks.some((t) => t.id === it.origTrack)) dest.id = it.origTrack;
          if (it.kind === 'visual') {
            const i = p.tracks.indexOf(anchor || host);
            p.tracks.splice(anchor ? i + 1 : Math.max(0, i), 0, dest);
            anchor = dest;
          } else p.tracks.push(dest);
        }
        dest.clips.push(c); sortTrack(dest);
        placed.push(c.id);
      }
    }
  }
  removeEmptyTracks();
  select(placed);
  commit('Mở clip lồng');
  toast(`Đã mở clip lồng: ${placed.length} clip trở về timeline`, 'ok');
}

/** Chiều dài nội dung bên trong một clip lồng */
const innerEnd = (k) => { let e = 0; for (const t of k.inner?.tracks || []) for (const c of t.clips) e = Math.max(e, clipEnd(c)); return e; };

/** Mở clip lồng ra sửa NGAY BÊN TRONG (timeline hiện các track bên trong; Hoàn tác riêng; thoát bằng exitCompound). Không dùng id → clip lồng đang chọn */
export function enterCompound(id) {
  const f = id ? findClip(P(), id) : selectedClips((c) => c.type === 'compound')[0];
  if (!f || f.clip.type !== 'compound') return toast('Chọn một clip lồng để sửa bên trong', 'warn');
  const k = f.clip;
  if (f.track.locked) return toast('Track đang khoá', 'warn');
  k.inner ||= { tracks: [] };
  if (!k.inner.tracks.length) k.inner.tracks.push(createTrack('visual', 'Lớp 1'), createTrack('audio', 'Âm thanh'));
  const local = Math.max(0, Math.min(k.duration, state.time - k.start)) + (k.in || 0); // thời gian bên trong tại đầu phát
  enterScope(k, innerEnd(k));
  setTime(local);
  toast(`Đang sửa bên trong “${k.name || 'Clip lồng'}” – bấm “Thoát” (hoặc Ctrl+Alt+Enter) để quay lại dự án`, 'info');
}

/** Thoát khỏi clip lồng đang sửa; clip lồng tự dài / ngắn theo nội dung nếu nó đang hiển thị trọn nội dung */
export function exitCompound() {
  if (!scopeDepth()) return false;
  const k = scopeClip(), open = scopeOpenEnd();
  const wasFull = !(k.in > 0) && Math.abs(k.duration - open) < 0.011;
  const end = innerEnd(k);
  const r = leaveScope();
  let note = '';
  if (wasFull && end > 0.05 && Math.abs(end - k.duration) > 0.011) {
    const f = findClip(P(), k.id);
    if (end < k.duration || (f && isFree(f.track, k.start, end, k.id))) { k.duration = +end.toFixed(4); note = ` · clip lồng ${end > open ? 'dài ra' : 'ngắn lại'} còn ${end.toFixed(2)}s`; }
    else note = ' · nội dung mới dài hơn nhưng phía sau clip lồng đã có clip khác nên chưa kéo dài (kéo mép clip lồng sau khi dời clip kia)';
  }
  commit('Sửa bên trong clip lồng');
  setTime(Math.max(k.start, Math.min(k.start + k.duration, k.start + r.time - (k.in || 0))));
  toast('Đã quay lại dự án' + note, 'ok');
  return true;
}

export const toggleCompoundEdit = () => (scopeDepth() ? exitCompound() : enterCompound());

// ---------- Công cụ A / B, hút track chính (P), liên kết (~), thay clip ----------
/** A = công cụ chọn (mặc định), B = dao cắt: bấm lên clip trên timeline là tách tại điểm bấm */
export function setTool(t) {
  state.tool = t === 'blade' ? 'blade' : 'select';
  bus.emit('tool');
}

/** Dao cắt: tách `clip` tại thời điểm t (đã tính hít dính với đầu phát); clip thuộc nhóm thì tách cả nhóm tại cùng điểm. Trả về số clip đã tách */
export function bladeAt(clipId, t) {
  const f = findClip(P(), clipId);
  if (!f || f.track.locked) return 0;
  const targets = f.clip.group ? P().tracks.flatMap((tr) => (tr.locked ? [] : tr.clips.filter((c) => c.group === f.clip.group).map((c) => ({ clip: c, track: tr })))) : [f];
  const gmap = new Map(); let n = 0; const right = [];
  for (const x of targets) { const r = splitAt(x.clip, x.track, t, gmap); if (r) { n++; right.push(r.id); } }
  if (n) { commit('Dao cắt'); select(right); } else toast('Bấm vào giữa clip (cách mép ≥ 0,02 s) để cắt', 'warn');
  return n;
}

/** P: nam châm track chính — bật thì khoảng trống trên track chính tự được dồn khít sau mỗi thao tác xoá / dời / cắt tỉa */
export function setMainMagnet(on) {
  state.mainMagnet = !!on;
  setPref('mainMagnet', !!on);
  bus.emit('tool');
  if (on) { if (compactMain()) commit('Nam châm track chính'); }
}
export const toggleMainMagnet = () => { setMainMagnet(!state.mainMagnet); toast(state.mainMagnet ? 'Nam châm track chính: BẬT — khoảng trống trên track chính tự dồn khít' : 'Nam châm track chính: TẮT', 'info'); };

/** Dồn khít track chính (bỏ mọi khoảng trống, kể cả ở đầu). Không commit. Trả về số khoảng đã dồn */
export function compactMain() {
  const m = mainTrack(P());
  if (!m || m.locked) return 0;
  sortTrack(m);
  let pos = 0, n = 0;
  for (const c of m.clips) { if (Math.abs(c.start - pos) > 1e-3) { c.start = pos; n++; } pos = clipEnd(c); }
  return n;
}

/** ~ : liên kết / bỏ liên kết hình ↔ tiếng. Chọn video thì tự kéo theo âm thanh đã tách từ nó (cùng nguồn, cùng vị trí) và ngược lại; mọi clip liên kết di chuyển / cắt cùng nhau */
export function toggleLink() {
  const p = P();
  const sel = selectedClips();
  if (!sel.length) return toast('Chọn clip cần liên kết / bỏ liên kết', 'warn');
  const set = new Map(sel.map((x) => [x.clip.id, x]));
  const near = (a, b) => Math.abs(a - b) < 2e-3;
  for (const { clip } of sel) {
    if (clip.type !== 'video' && clip.type !== 'audio') continue;
    for (const t of p.tracks) for (const c of t.clips) {
      if (c === clip || set.has(c.id) || !(c.type === 'video' || c.type === 'audio') || c.type === clip.type) continue;
      if (c.mediaId === clip.mediaId && near(c.start, clip.start) && near(c.duration, clip.duration) && near(c.in || 0, clip.in || 0)) set.set(c.id, { clip: c, track: t });
    }
  }
  const items = [...set.values()].filter((x) => !x.track.locked);
  if (items.length < 2) return toast('Cần ít nhất 2 clip (hoặc một video đã tách tiếng) để liên kết', 'warn');
  const g = items[0].clip.group;
  if (g && items.every((x) => x.clip.group === g)) { for (const { clip } of items) delete clip.group; commit('Bỏ liên kết'); toast('Đã bỏ liên kết', 'ok'); }
  else { const ng = uid('grp'); for (const { clip } of items) clip.group = ng; commit('Liên kết'); select(items.map((x) => x.clip.id)); toast(`Đã liên kết ${items.length} clip (di chuyển / cắt cùng nhau)`, 'ok'); }
}

/** Thay clip: đổi nguồn media của clip (video / ảnh / âm thanh), GIỮ vị trí, hiệu ứng, màu, hoạt ảnh, mặt nạ… Trả về true nếu thay được */
export function replaceClipMedia(clipId, mediaId) {
  const p = P(), f = findClip(p, clipId), m = p.media[mediaId];
  if (!f || !m) { toast('Không tìm thấy clip hoặc media', 'warn'); return false; }
  const c = f.clip;
  if (!['video', 'image', 'audio'].includes(c.type)) { toast('Chỉ thay được clip video / ảnh / âm thanh', 'warn'); return false; }
  if ((c.type === 'audio') !== (m.type === 'audio')) { toast(c.type === 'audio' ? 'Clip âm thanh chỉ thay được bằng media âm thanh' : 'Clip hình chỉ thay được bằng video / ảnh', 'warn'); return false; }
  if (f.track.locked) { toast('Track đang khoá', 'warn'); return false; }
  const was = c.type;
  c.mediaId = mediaId; c.type = m.type;
  if (c.type === 'image') { c.in = 0; delete c.speedCurve; delete c.reverse; c.speed = 1; }
  else {
    if (was === 'image') c.in = 0;
    if (c.type === 'video') { c.volume ??= 1; c.fadeIn ??= 0; c.fadeOut ??= 0; c.muted ??= false; c.role ??= 'original'; }
    const sp = c.speed || 1;
    if (m.duration > 0 && !c.speedCurve) {
      if ((c.in || 0) >= m.duration - 0.1) c.in = 0;
      const maxDur = (m.duration - (c.in || 0)) / sp;
      if (c.duration > maxDur + 1e-3) { c.duration = Math.max(0.1, +maxDur.toFixed(4)); }
    }
  }
  delete c.words; delete c.wordsBase;
  commit('Thay clip');
  return true;
}

// ---------- Thao tác thêm theo bảng phím CapCut ----------
/** Ctrl+X: cắt = sao chép + xoá */
export function cutSelection() {
  if (!selectedClips().length) return;
  copySelection();
  deleteSelection(false);
}

/** V: bật / tắt clip (ẩn tạm, không xoá) */
export function toggleClipOff() {
  const items = selectedClips();
  if (!items.length) return toast('Chọn clip để bật / tắt', 'warn');
  const to = !items.every((x) => x.clip.off);
  for (const { clip } of items) clip.off = to || undefined;
  commit(to ? 'Tắt clip' : 'Bật clip');
}

/** Ctrl+L: khoá / mở khoá track chứa clip đang chọn (không chọn gì → track chính) */
export function toggleLockTrack() {
  const p = P();
  const tracks = new Set(selectedClips().map((x) => x.track));
  if (!tracks.size) { const m = mainTrack(p); if (m) tracks.add(m); }
  if (!tracks.size) return;
  const to = ![...tracks].every((t) => t.locked);
  for (const t of tracks) t.locked = to;
  commit(to ? 'Khoá track' : 'Mở khoá track');
}

/** Ctrl+Shift+B: tách mọi track tại đầu phát (không cần chọn clip) */
export function splitAllTracks() {
  const t = state.time, p = P(), gmap = new Map();
  let n = 0;
  for (const track of p.tracks) {
    if (track.locked) continue;
    for (const clip of [...track.clips]) if (t > clip.start + 1e-3 && t < clipEnd(clip) - 1e-3 && splitAt(clip, track, t, gmap)) n++;
  }
  if (n) commit('Tách mọi track'); else toast('Đặt đầu phát nằm giữa clip để tách', 'warn');
}

/** Ctrl+. / Ctrl+, : tăng / giảm âm lượng clip 0,1 dB */
export function nudgeVolume(db) {
  const items = selectedClips((c) => c.type === 'video' || c.type === 'audio' || c.type === 'compound');
  if (!items.length) return;
  const k = Math.pow(10, db / 20);
  for (const { clip } of items) clip.volume = Math.max(0, Math.min(4, (clip.volume ?? 1) * k));
  commit('Âm lượng');
  const v = items[0].clip.volume;
  toast(`Âm lượng ${(20 * Math.log10(Math.max(v, 1e-4))).toFixed(1)} dB`);
}

const cutPoints = () => {
  const s = new Set([0]);
  for (const t of P().tracks) for (const c of t.clips) { s.add(+c.start.toFixed(4)); s.add(+clipEnd(c).toFixed(4)); }
  return [...s].sort((a, b) => a - b);
};
/** ↑ / ↓ : nhảy tới điểm cắt trước / sau */
export function jumpCut(dir, seek) {
  const pts = cutPoints(), t = state.time;
  const target = dir < 0 ? [...pts].reverse().find((x) => x < t - 0.01) : pts.find((x) => x > t + 0.01);
  if (target != null) seek(target);
}

/** Shift+M / Alt+Shift+M : tới mốc sau / về mốc trước */
export function jumpMarker(dir, seek) {
  const ms = P().markers.map((m) => m.time).sort((a, b) => a - b), t = state.time;
  const target = dir < 0 ? [...ms].reverse().find((x) => x < t - 0.01) : ms.find((x) => x > t + 0.01);
  if (target != null) seek(target); else toast('Không còn mốc ở phía đó');
}

const MARK_COLORS = ['#facc15', '#f87171', '#4ade80', '#60a5fa', '#c084fc'];
/** Alt+M : thêm mốc đổi màu (xoay vòng) */
export function addColorMarker() {
  const p = P();
  p.markers.push({ id: uid('mk'), time: state.time, label: `Mốc ${p.markers.length + 1}`, color: MARK_COLORS[p.markers.length % MARK_COLORS.length] });
  p.markers.sort((a, b) => a.time - b.time);
  commit('Thêm mốc màu');
}

/** Shift+X : đặt vùng In/Out theo clip đang chọn · Alt+X bỏ vùng */
export function rangeFromSelection() {
  const items = selectedClips();
  if (!items.length) return toast('Chọn clip để đặt vùng', 'warn');
  const p = P();
  p.inPoint = Math.min(...items.map((x) => x.clip.start));
  p.outPoint = Math.max(...items.map((x) => clipEnd(x.clip)));
  commit('Vùng làm việc');
}
