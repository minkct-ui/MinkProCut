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
};

// ---------- Lịch sử (snapshot JSON) ----------
const undoStack = [];
const redoStack = [];
let lastSnap = JSON.stringify(state.project);
const MAX_HISTORY = 120;
const HISTORY_BYTES = 24 * 1024 * 1024; // ký tự
let histBytes = 0;

/** Ghi lại thay đổi vào lịch sử rồi phát sự kiện cập nhật */
export function commit(label = '') {
  bumpProjectRev();
  const snap = JSON.stringify(state.project);
  if (snap === lastSnap) { bus.emit('project', { label }); return; }
  undoStack.push(lastSnap);
  histBytes += lastSnap.length;
  // giới hạn cả số bước lẫn dung lượng (≈ 2 byte/ký tự) để dự án lớn không ngốn RAM
  while (undoStack.length > 10 && (undoStack.length > MAX_HISTORY || histBytes > HISTORY_BYTES)) histBytes -= undoStack.shift().length;
  redoStack.length = 0;
  lastSnap = snap;
  bus.emit('project', { label });
  bus.emit('history');
}

/** Cập nhật tạm (khi đang kéo thanh trượt) – không ghi lịch sử */
export function touch() { bumpProjectRev(); bus.emit('project', { live: true }); }

export function undo() {
  if (!undoStack.length) return false;
  redoStack.push(lastSnap);
  lastSnap = undoStack.pop();
  histBytes -= lastSnap.length;
  restore(lastSnap);
  return true;
}

export function redo() {
  if (!redoStack.length) return false;
  undoStack.push(lastSnap);
  histBytes += lastSnap.length;
  lastSnap = redoStack.pop();
  restore(lastSnap);
  return true;
}

function restore(snap) {
  bumpProjectRev();
  state.project = JSON.parse(snap);
  state.selection = state.selection.filter((id) => state.project.tracks.some((t) => t.clips.some((c) => c.id === id)));
  bus.emit('project', { label: 'history' });
  bus.emit('selection');
  bus.emit('history');
}

export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

export function loadProject(p) {
  bumpProjectRev();
  state.project = p;
  state.selection = [];
  undoStack.length = 0;
  redoStack.length = 0;
  histBytes = 0;
  lastSnap = JSON.stringify(p);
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
