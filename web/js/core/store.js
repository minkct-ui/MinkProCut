// Trạng thái ứng dụng + sự kiện + lịch sử hoàn tác
import { prefs } from './prefs.js';
import { createProject, bumpProjectRev } from './model.js';

const listeners = new Map();
export const bus = {
  on(evt, fn) { (listeners.get(evt) || listeners.set(evt, new Set()).get(evt)).add(fn); return () => listeners.get(evt).delete(fn); },
  emit(evt, data) { listeners.get(evt)?.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); },
};

export const state = {
  project: createProject(),
  selection: [],          // id các clip được chọn
  time: 0,
  playing: false,
  zoom: 60,               // px mỗi giây trên timeline
  snap: prefs.snap,
  skim: prefs.skim,             // trục xem trước: rê chuột trên timeline để xem khung hình tại đó
  previewQuality: prefs.quality,    // tỉ lệ độ phân giải xem trước
  guides: 'none',
  scopes: false,
  activeTab: 'media',
  tool: 'select',                 // 'select' (A) | 'blade' (B: bấm lên clip để cắt)
  mainMagnet: !!prefs.mainMagnet, // P: nam châm track chính (tự dồn khít)
};

// ---------- Lịch sử (ảnh chụp JSON theo từng clip, dùng chung chuỗi của clip không đổi) ----------
// Ảnh chụp = { head: JSON dự án với clips thay bằng chỉ số, ids, parts: JSON từng clip, bytes }.
// Clip không đổi so với ảnh chụp trước dùng lại đúng chuỗi cũ (cùng một đối tượng trong bộ nhớ), nên mỗi bước hoàn tác
// chỉ tốn phần đầu dự án + các clip thực sự đổi — dự án 2000 clip giữ được đủ 120 bước thay vì ~10.
const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 120;
const HISTORY_BYTES = 24 * 1024 * 1024; // ký tự (phần riêng của từng bước)
let histBytes = 0;

const partMap = (sn) => sn._map || (sn._map = new Map(sn.ids.map((id, i) => [id, sn.parts[i]])));
function takeSnap(p, prev) {
  const old = prev ? partMap(prev) : null;
  const ids = [], parts = [];
  let bytes = 0;
  const tracks = p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => {
    let js = JSON.stringify(c);
    const o = old?.get(c.id);
    if (o === js) js = o; else bytes += js.length;
    ids.push(c.id); parts.push(js);
    return parts.length - 1;
  }) }));
  const head = JSON.stringify({ ...p, tracks });
  return { head, ids, parts, bytes: bytes + head.length };
}
const sameSnap = (a, b) => a.head === b.head && a.parts.length === b.parts.length && a.parts.every((x, i) => x === b.parts[i]);
function parseSnap(sn) {
  const p = JSON.parse(sn.head);
  for (const t of p.tracks) t.clips = t.clips.map((k) => JSON.parse(sn.parts[k]));
  return p;
}
/** Bỏ bước cũ nhất: chuỗi clip nó chia cho bước kế tiếp được tính sang bước đó */
function dropOldest() {
  const a = undoStack.shift(), b = undoStack[0] || lastSnap;
  histBytes -= a.bytes;
  const m = partMap(a);
  let shared = 0;
  b.ids.forEach((id, i) => { if (m.get(id) === b.parts[i]) shared += b.parts[i].length; });
  if (b !== lastSnap) { b.bytes += shared; histBytes += shared; }
}
let lastSnap = takeSnap(state.project);

// ---------- Phạm vi sửa bên trong clip lồng ----------
// Khi "mở" một clip lồng để sửa, state.project là một dự án-nhìn (shallow copy: chung media / cỡ khung / fps) mà tracks = chính inner.tracks của clip lồng,
// nên timeline / inspector / xem trước / mọi thao tác đều chạy y như trên một dự án thường, thời gian = thời gian bên trong clip lồng.
// Lịch sử hoàn tác được tách riêng (ngăn xếp riêng) và gỡ ra khi thoát để thành MỘT bước hoàn tác của dự án gốc.
const scopes = [];
export const scopeDepth = () => scopes.length;
/** Dự án gốc (kể cả khi đang sửa bên trong clip lồng) — dùng cho lưu / xuất */
export const rootProject = () => { relink(); return scopes.length ? scopes[0].outer : state.project; };
/** Chuỗi clip lồng đang mở (ngoài → trong) */
export const scopeTrail = () => scopes.map((s) => ({ id: s.clip.id, name: s.clip.name || 'Clip lồng' }));
export const scopeClip = () => scopes.at(-1)?.clip || null;
/** Chiều dài (giây) nội dung bên trong lúc vừa mở, để biết lúc đóng có nên kéo dài clip lồng */
export const scopeOpenEnd = () => scopes.at(-1)?.openEnd ?? 0;
const relink = () => {
  if (!scopes.length) return;
  scopes.at(-1).clip.inner.tracks = state.project.tracks;
  // thư viện media dùng chung cho mọi tầng: hoàn tác bên trong clip lồng thay state.project.media bằng đối tượng mới → trỏ lại các dự án ngoài vào đó,
  // nếu không, file nhập sau lần hoàn tác chỉ nằm ở dự án-nhìn và mất khi thoát / lưu (clip còn tham chiếu nhưng media không còn)
  for (const s of scopes) s.outer.media = state.project.media;
};

export function enterScope(clip, openEnd = 0) {
  const outer = state.project;
  const view = { ...outer, tracks: clip.inner.tracks, markers: [], inPoint: null, outPoint: null, _scope: clip.id };
  scopes.push({ outer, clip, openEnd, hist: { undo: undoStack.splice(0), redo: redoStack.splice(0), lastSnap, histBytes }, selection: state.selection, time: state.time });
  bumpProjectRev();
  state.project = view; state.selection = []; histBytes = 0; lastSnap = takeSnap(view);
  bus.emit('project', { label: 'scope' }); bus.emit('selection'); bus.emit('history'); bus.emit('scope');
}

/** Thoát một tầng; trả về { clip, time } (clip lồng vừa rời, thời gian bên trong tại lúc thoát) */
export function leaveScope() {
  const sc = scopes.pop(); if (!sc) return null;
  const time = state.time;
  bumpProjectRev();
  sc.clip.inner.tracks = state.project.tracks;
  for (const k of ['name', 'width', 'height', 'fps', 'background', 'ducking']) sc.outer[k] = state.project[k]; // cài đặt dự án đổi trong lúc sửa → trả về dự án cha
  state.project = sc.outer;
  undoStack.length = 0; redoStack.length = 0;
  undoStack.push(...sc.hist.undo); redoStack.push(...sc.hist.redo); lastSnap = sc.hist.lastSnap; histBytes = sc.hist.histBytes;
  state.selection = [sc.clip.id];
  bus.emit('project', { label: 'scope' }); bus.emit('selection'); bus.emit('history'); bus.emit('scope');
  return { clip: sc.clip, time };
}

/** Ghi lại thay đổi vào lịch sử rồi phát sự kiện cập nhật */
export function commit(label = '') {
  bumpProjectRev();
  relink();
  const snap = takeSnap(state.project, lastSnap);
  if (sameSnap(snap, lastSnap)) { bus.emit('project', { label }); return; }
  delete lastSnap._map;
  undoStack.push(lastSnap);
  histBytes += lastSnap.bytes;
  // giới hạn cả số bước lẫn dung lượng (≈ 2 byte/ký tự) để dự án lớn không ngốn RAM
  while (undoStack.length > 10 && (undoStack.length > MAX_HISTORY || histBytes > HISTORY_BYTES)) dropOldest();
  redoStack.length = 0;
  lastSnap = snap;
  bus.emit('project', { label });
  bus.emit('history');
}

/** Cập nhật tạm (khi đang kéo thanh trượt) – không ghi lịch sử */
export function touch() { relink(); bumpProjectRev(); bus.emit('project', { live: true }); }

export function undo() {
  if (!undoStack.length) return false;
  delete lastSnap._map;
  redoStack.push(lastSnap);
  lastSnap = undoStack.pop();
  histBytes -= lastSnap.bytes;
  restore(lastSnap);
  return true;
}

export function redo() {
  if (!redoStack.length) return false;
  delete lastSnap._map;
  undoStack.push(lastSnap);
  histBytes += lastSnap.bytes;
  lastSnap = redoStack.pop();
  restore(lastSnap);
  return true;
}

function restore(snap) {
  bumpProjectRev();
  const live = state.project.media || {};
  state.project = parseSnap(snap);
  // Thư viện media không bị hoàn tác cuốn theo: giữ mọi media đang có (file vừa nhập sau lần commit trước không biến mất khi Ctrl+Z),
  // và lấy lại media có trong ảnh chụp (hoàn tác “Xoá media”). Ưu tiên đối tượng đang sống: JSON làm mất Infinity (thời lượng ảnh) → null.
  const media = Object.assign(state.project.media || {}, live);
  for (const m of Object.values(media)) if (m.type === 'image' && m.duration == null) m.duration = Infinity;
  state.project.media = media;
  relink();
  state.selection = state.selection.filter((id) => state.project.tracks.some((t) => t.clips.some((c) => c.id === id)));
  bus.emit('project', { label: 'history' });
  bus.emit('selection');
  bus.emit('history');
}

/** Bỏ mọi thay đổi chưa ghi lịch sử (quay về trạng thái của lần commit gần nhất) */
export function discardChanges() { restore(lastSnap); }

/** Mọi thư viện media còn có thể xuất hiện lại trong phiên: dự án đang mở (mọi tầng clip lồng) + từng ảnh chụp hoàn tác / làm lại — để dọn bộ nhớ không xoá file mà Ctrl+Z còn cần */
export function liveMediaMaps() {
  const out = [rootProject().media, state.project.media];
  const snaps = [lastSnap, ...undoStack, ...redoStack];
  for (const sc of scopes) { out.push(sc.outer.media); snaps.push(sc.hist.lastSnap, ...sc.hist.undo, ...sc.hist.redo); }
  for (const s of snaps) { try { out.push(JSON.parse(s.head).media); } catch {} }
  return out;
}

export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

export function loadProject(p) {
  scopes.length = 0;
  bumpProjectRev();
  state.project = p;
  state.selection = [];
  undoStack.length = 0;
  redoStack.length = 0;
  histBytes = 0;
  lastSnap = takeSnap(p);
  bus.emit('project', { label: 'load' });
  bus.emit('selection');
  bus.emit('history');
}

/** Các id cùng nhóm với id đã cho (kể cả chính nó) */
function withGroup(ids) {
  const p = state.project;
  const groups = new Set();
  const byId = new Map();
  for (const t of p.tracks) for (const c of t.clips) { byId.set(c.id, c); }
  for (const id of ids) { const g = byId.get(id)?.group; if (g) groups.add(g); }
  if (!groups.size) return ids;
  const out = new Set(ids);
  for (const c of byId.values()) if (c.group && groups.has(c.group)) out.add(c.id);
  return [...out];
}

export function select(ids, additive = false) {
  state.selTr = null; // mọi lần chọn mới đều bỏ trạng thái “đang chọn chuyển cảnh” (timeline.pickTransition đặt lại ngay sau select)
  const arr = withGroup(Array.isArray(ids) ? ids : ids ? [ids] : []);
  if (additive) {
    const allIn = arr.length && arr.every((id) => state.selection.includes(id));
    for (const id of arr) {
      const i = state.selection.indexOf(id);
      if (allIn) { if (i >= 0) state.selection.splice(i, 1); } else if (i < 0) state.selection.push(id);
    }
  } else state.selection = arr;
  bus.emit('selection');
}

export function setTime(t) {
  state.time = Math.max(0, t);
  bus.emit('time');
}

export function toast(msg, type = 'info', ms = 3200) { bus.emit('toast', { msg, type, ms }); }
