// Cắt – nối video & âm thanh: nối clip liền kề, dồn khoảng trống, cắt bỏ đoạn In–Out, làm mượt chỗ nối, nối media vào cuối
import { state, commit, select, toast } from './store.js';
import { clipEnd, sortTrack, mainTrack, sourceTime, srcDir, hasAudio, evalKeys } from './model.js';
import { deepClone } from './util.js';
import { selectedClips, splitAt, removeEmptyTracks, addMediaClip } from './actions.js';

const P = () => state.project;
const TOL = 0.05; // sai số cho phép khi coi hai clip là liền nhau (≈ 1–2 khung hình)

/** "Diện mạo" của clip: mọi thông số trừ vị trí / mốc thời gian / keyframe → hai nửa của một lần tách luôn giống nhau */
function look(c) {
  const o = deepClone(c);
  for (const k of ['id', 'start', 'duration', 'in', 'keyframes', 'fadeIn', 'fadeOut', 'transitionIn', 'animIn', 'animOut', 'words', 'wordsBase', 'text', 'name', 'group', 'speedCurve']) delete o[k];
  for (const fx of o.effects || []) { delete fx.keyframes; delete fx.id; }
  return JSON.stringify(o);
}

/** Hai clip có nối thành một được không (cùng nguồn, liền thời gian, liền vị trí trong file gốc, cùng thông số)? Trả về '' nếu được, ngược lại là lý do */
export function whyNotJoin(a, b) {
  if (!a || !b) return 'thiếu clip';
  if (a.type !== b.type || !['video', 'audio', 'image'].includes(a.type)) return 'chỉ nối video, âm thanh, ảnh';
  if (a.mediaId !== b.mediaId) return 'khác file nguồn';
  if (Math.abs(clipEnd(a) - b.start) > TOL) return 'không liền nhau trên timeline';
  if (a.speedCurve || b.speedCurve) return 'có đường cong tốc độ';
  if (a.type !== 'image') {
    if (srcDir(a) !== srcDir(b)) return 'khác chiều phát';
    if (Math.abs(sourceTime(a, clipEnd(a)) - b.in) > TOL) return 'không liền mạch trong file gốc (đã cắt bỏ đoạn giữa)';
  }
  if (look(a) !== look(b)) return 'khác thông số (hiệu ứng, màu, âm lượng, tốc độ…)';
  return '';
}

/** Nối hai dãy keyframe: giữ keyframe của a trước điểm nối, nối keyframe của b (dịch theo thời lượng a); bỏ điểm giữa do lần tách tạo ra nếu nó nằm đúng trên đường cong gốc */
function joinKeys(ak = [], bk = [], ad) {
  const keys = [...ak.filter((x) => x.t < ad - 1e-3), ...bk.map((x) => ({ ...x, t: x.t + ad }))].sort((x, y) => x.t - y.t);
  const i = keys.findIndex((x) => Math.abs(x.t - ad) < 1e-3);
  if (i > 0 && i < keys.length - 1 && typeof keys[i].v === 'number') {
    const rest = keys.filter((_, j) => j !== i);
    if (Math.abs(evalKeys(rest, ad, rest[0].v) - keys[i].v) < 1e-3) return rest;
  }
  return keys;
}

/** Gộp b vào cuối a (b bị xoá khỏi track bởi người gọi) */
function absorb(a, b) {
  const ad = a.duration;
  a.duration += b.duration;
  a.fadeOut = b.fadeOut || 0;
  if (b.animOut) a.animOut = b.animOut;
  if (a.keyframes || b.keyframes) {
    a.keyframes ||= {};
    for (const k of new Set([...Object.keys(a.keyframes), ...Object.keys(b.keyframes || {})])) a.keyframes[k] = joinKeys(a.keyframes[k], b.keyframes?.[k], ad);
  }
  (a.effects || []).forEach((fx, i) => {
    const bf = b.effects?.[i]?.keyframes;
    if (!bf && !fx.keyframes) return;
    fx.keyframes ||= {};
    for (const k of new Set([...Object.keys(fx.keyframes), ...Object.keys(bf || {})])) fx.keyframes[k] = joinKeys(fx.keyframes[k], bf?.[k], ad);
  });
  if (a.words?.length || b.words?.length) {
    const aOff = a.start - (a.wordsBase ?? a.start), bOff = b.start - (b.wordsBase ?? b.start);
    const shift = (w, off) => ({ ...w, start: w.start + off - aOff, end: w.end + off - aOff });
    a.words = [...(a.words || []), ...(b.words || []).map((w) => shift(w, bOff))];
    a.text = [a.text, b.text].filter(Boolean).join(' ');
  }
}

/**
 * Nối clip (Ctrl+J). Có chọn 1 clip → nối với clip liền sau nó; chọn nhiều → nối các cặp liền kề đều đang chọn;
 * không chọn gì → nối mọi chỗ cắt nằm đúng ở đầu phát. Chỉ nối được các mảnh vốn liền mạch (vd. sau khi tách nhầm).
 * Trả về số chỗ đã nối.
 */
export function joinSelection() {
  const p = P(), sel = new Set(state.selection), t = state.time;
  const single = sel.size === 1, none = sel.size === 0;
  const eligible = (a, b) => none ? Math.abs(clipEnd(a) - t) <= TOL * 2 : single ? sel.has(a.id) || sel.has(b.id) : sel.has(a.id) && sel.has(b.id);
  let n = 0; const reasons = new Set(), keep = [];
  for (const track of p.tracks) {
    if (track.locked) continue;
    sortTrack(track);
    const out = [];
    for (const c of track.clips) {
      const prev = out[out.length - 1];
      if (prev && eligible(prev, c)) {
        const why = whyNotJoin(prev, c);
        if (!why) { absorb(prev, c); n++; continue; }
        reasons.add(why);
      }
      out.push(c);
    }
    track.clips = out;
    for (const c of out) if (sel.has(c.id)) keep.push(c.id);
  }
  if (n) { commit(n > 1 ? `Nối ${n} chỗ cắt` : 'Nối clip'); select(keep); toast(`Đã nối ${n} chỗ cắt`); }
  else toast(reasons.size ? `Không nối được: ${[...reasons][0]}` : none ? 'Đặt đầu phát đúng chỗ cắt, hoặc chọn clip cần nối' : 'Không có clip liền kề để nối', 'warn');
  return n;
}

/** Dồn khoảng trống (Ctrl+Shift+J): trên track của clip đang chọn, nếu không chọn gì thì trên track chính. Trả về số khoảng đã dồn. */
export function closeGaps() {
  const p = P();
  const tracks = new Set(selectedClips().map((x) => x.track).filter((t) => !t.locked));
  if (!tracks.size) { const m = mainTrack(p); if (m && !m.locked) tracks.add(m); }
  let n = 0;
  for (const track of tracks) {
    sortTrack(track);
    let pos = 0;
    for (const c of track.clips) {
      if (c.start > pos + 1e-3) { c.start = pos; n++; }
      pos = clipEnd(c);
    }
  }
  if (n) { commit('Dồn khoảng trống'); toast(`Đã dồn ${n} khoảng trống${tracks.size === 1 && !state.selection.length ? ' trên track chính' : ''}`); }
  else toast('Không có khoảng trống để dồn', 'warn');
  return n;
}

/**
 * Cắt bỏ đoạn In–Out (Ctrl+Shift+X) trên mọi track chưa khoá: bỏ phần nằm trong vùng và kéo phần phía sau lên (ripple), giữ đồng bộ hình – tiếng.
 * Trả về thời điểm nên đặt đầu phát (điểm In), hoặc null nếu không làm gì.
 */
export function removeRange() {
  const p = P();
  let a = p.inPoint, b = p.outPoint;
  if (a == null || b == null) { toast('Đặt vùng cần cắt bỏ trước: I = điểm In, O = điểm Out (hoặc Shift+X theo clip đang chọn)', 'warn'); return null; }
  if (b < a) [a, b] = [b, a];
  const len = b - a;
  if (len < 0.02) { toast('Vùng In–Out quá ngắn', 'warn'); return null; }
  const gmap = new Map();
  let skipped = 0;
  for (const track of p.tracks) {
    if (track.locked) { if (track.clips.some((c) => c.start < b && clipEnd(c) > a)) skipped++; continue; }
    for (const c of [...track.clips]) { splitAt(c, track, a, gmap); }
    for (const c of [...track.clips]) { if (c.start < b - 1e-3 && clipEnd(c) > b + 1e-3) splitAt(c, track, b, gmap); }
    track.clips = track.clips.filter((c) => !(c.start >= a - 1e-3 && clipEnd(c) <= b + 1e-3));
    for (const c of track.clips) if (c.start >= b - 1e-3) c.start = Math.max(0, c.start - len);
    sortTrack(track);
  }
  p.markers = p.markers.filter((m) => m.time < a || m.time >= b).map((m) => (m.time >= b ? { ...m, time: m.time - len } : m));
  p.inPoint = null; p.outPoint = null;
  removeEmptyTracks();
  select([]);
  commit('Cắt bỏ đoạn In–Out');
  toast(`Đã cắt bỏ ${len.toFixed(2)} giây${skipped ? ` (bỏ qua ${skipped} track đang khoá)` : ''}`);
  return a;
}

/** Làm mượt chỗ nối âm thanh: fade ngắn ở mép clip có tiếng (chống tiếng "tách" khi cắt). Có chọn → chỉ clip đã chọn. Trả về số clip chỉnh. */
export function smoothAudioJoins(sec = 0.04) {
  const p = P();
  const items = state.selection.length ? selectedClips() : p.tracks.flatMap((track) => track.clips.map((clip) => ({ clip, track })));
  let n = 0;
  for (const { clip, track } of items) {
    if (track.locked || !hasAudio(p, clip) || clip.muted) continue;
    const f = Math.min(sec, clip.duration / 3);
    let changed = false;
    if (clip.start > 0.01 && (clip.fadeIn || 0) < f) { clip.fadeIn = f; changed = true; }
    if ((clip.fadeOut || 0) < f) { clip.fadeOut = f; changed = true; }
    if (changed) n++;
  }
  if (n) { commit('Làm mượt chỗ nối âm thanh'); toast(`Đã làm mượt ${n} clip (fade ${Math.round(sec * 1000)} ms)`); }
  else toast('Không có clip âm thanh cần làm mượt', 'warn');
  return n;
}

/** Nối tiếp các media chưa dùng vào cuối timeline theo thứ tự nhập: video / ảnh vào track chính, âm thanh vào track âm thanh. Trả về số clip thêm. */
export function appendUnusedMedia() {
  const p = P();
  const used = new Set();
  for (const t of p.tracks) for (const c of t.clips) if (c.mediaId) used.add(c.mediaId);
  const list = Object.values(p.media).filter((m) => !used.has(m.id) && ['video', 'image', 'audio'].includes(m.type) && !m.generated);
  if (!list.length) { toast('Mọi media đều đã nằm trên timeline', 'warn'); return 0; }
  const endOf = (kind) => p.tracks.filter((t) => (kind === 'audio') === (t.kind === 'audio')).reduce((m, t) => t.clips.reduce((mm, c) => Math.max(mm, clipEnd(c)), m), 0);
  let vEnd = endOf('visual'), aEnd = endOf('audio'), n = 0; const ids = [];
  for (const m of list) {
    const isA = m.type === 'audio';
    const c = addMediaClip(m.id, { start: isA ? aEnd : vEnd, noCommit: true });
    if (!c) continue;
    if (isA) aEnd = clipEnd(c); else vEnd = clipEnd(c);
    ids.push(c.id); n++;
  }
  if (n) { commit(`Nối ${n} media vào cuối`); select(ids); toast(`Đã nối ${n} media vào cuối timeline`); }
  return n;
}
