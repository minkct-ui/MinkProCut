// Phím tắt có thể đổi: bảng mặc định + tuỳ chỉnh lưu trong localStorage
export const SHORTCUT_DEFS = [
  { id: 'play', label: 'Phát / dừng', keys: ['Space'] },
  { id: 'pause', label: 'Dừng', keys: ['K'] },
  { id: 'frameBack', label: 'Lùi 1 khung', keys: ['ArrowLeft'] },
  { id: 'frameFwd', label: 'Tiến 1 khung', keys: ['ArrowRight'] },
  { id: 'secBack', label: 'Lùi 1 giây', keys: ['Shift+ArrowLeft'] },
  { id: 'secFwd', label: 'Tiến 1 giây', keys: ['Shift+ArrowRight'] },
  { id: 'back5', label: 'Lùi 5 giây', keys: ['J'] },
  { id: 'fwd5', label: 'Tiến 5 giây', keys: ['L'] },
  { id: 'home', label: 'Về đầu', keys: ['Home'] },
  { id: 'end', label: 'Về cuối', keys: ['End'] },
  { id: 'split', label: 'Tách clip tại đầu phát', keys: ['S', 'Ctrl+B'] },
  { id: 'trimLeft', label: 'Cắt bỏ bên trái đầu phát (như CapCut)', keys: ['Q'] },
  { id: 'trimRight', label: 'Cắt bỏ bên phải đầu phát (như CapCut)', keys: ['W'] },
  { id: 'delete', label: 'Xoá', keys: ['Delete', 'Backspace'] },
  { id: 'rippleDelete', label: 'Xoá & dồn khoảng trống', keys: ['Shift+Delete', 'Shift+Backspace'] },
  { id: 'duplicate', label: 'Nhân bản', keys: ['Ctrl+D'] },
  { id: 'copy', label: 'Sao chép', keys: ['Ctrl+C'] },
  { id: 'paste', label: 'Dán', keys: ['Ctrl+V'] },
  { id: 'pasteAttr', label: 'Dán thuộc tính (hiệu ứng, màu, hoạt ảnh…)', keys: ['Ctrl+Alt+V'] },
  { id: 'selectAll', label: 'Chọn tất cả', keys: ['Ctrl+A'] },
  { id: 'deselect', label: 'Bỏ chọn', keys: ['Escape'] },
  { id: 'group', label: 'Nhóm clip', keys: ['Ctrl+G'] },
  { id: 'ungroup', label: 'Bỏ nhóm', keys: ['Ctrl+Shift+G'] },
  { id: 'compound', label: 'Gom thành clip lồng', keys: ['Ctrl+Alt+G'] },
  { id: 'uncompound', label: 'Mở clip lồng', keys: ['Ctrl+Alt+Shift+G'] },
  { id: 'undo', label: 'Hoàn tác', keys: ['Ctrl+Z'] },
  { id: 'redo', label: 'Làm lại', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'] },
  { id: 'marker', label: 'Thêm mốc / chương', keys: ['M'] },
  { id: 'markIn', label: 'Điểm In', keys: ['I'] },
  { id: 'markOut', label: 'Điểm Out', keys: ['O'] },
  { id: 'snap', label: 'Bật / tắt hít dính', keys: ['N'] },
  { id: 'skim', label: 'Bật / tắt trục xem trước (rê chuột xem khung hình)', keys: ['Shift+S'] },
  { id: 'zoomIn', label: 'Phóng to timeline', keys: ['+', '='] },
  { id: 'zoomOut', label: 'Thu nhỏ timeline', keys: ['-'] },
  { id: 'fit', label: 'Vừa khung timeline', keys: ['Shift+Z'] },
  { id: 'export', label: 'Xuất video', keys: ['Ctrl+E'] },
  { id: 'save', label: 'Lưu file dự án', keys: ['Ctrl+S'] },
  { id: 'help', label: 'Trợ giúp', keys: ['?', 'F1'] },
];

const KEY = 'mink.keys';
let custom = {};
try { custom = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { custom = {}; }
let lookup = null;

export const keysOf = (id) => custom[id] ?? SHORTCUT_DEFS.find((d) => d.id === id)?.keys ?? [];
export const isCustomized = () => Object.keys(custom).length > 0;

function save() { lookup = null; try { localStorage.setItem(KEY, JSON.stringify(custom)); } catch {} }

/** Chuẩn hoá một sự kiện phím thành chuỗi tổ hợp, ví dụ "Ctrl+Shift+Z", "Space", "S" */
export function comboOf(e) {
  let k = e.key;
  if (!k || ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead'].includes(k)) return null;
  if (k === ' ') k = 'Space';
  const single = k.length === 1;
  if (single) k = k.toUpperCase();
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  // ký tự không phải chữ/số (+, ?, …) đã mang sẵn trạng thái Shift
  if (e.shiftKey && !(single && !/[A-Z0-9]/.test(k))) parts.push('Shift');
  parts.push(k);
  return parts.join('+');
}

function build() {
  lookup = new Map();
  for (const d of SHORTCUT_DEFS) for (const c of keysOf(d.id)) lookup.set(c, d.id);
}

export function matchAction(e) {
  const c = comboOf(e);
  if (!c) return null;
  if (!lookup) build();
  return lookup.get(c) || null;
}

/** Gán danh sách phím cho một hành động; phím trùng ở hành động khác bị gỡ khỏi hành động đó */
export function setKeys(id, keys) {
  for (const d of SHORTCUT_DEFS) {
    if (d.id === id) continue;
    const cur = keysOf(d.id);
    const rest = cur.filter((c) => !keys.includes(c));
    if (rest.length !== cur.length) custom[d.id] = rest;
  }
  custom[id] = keys;
  // bỏ các mục trùng mặc định cho gọn
  for (const d of SHORTCUT_DEFS) if (custom[d.id] && JSON.stringify(custom[d.id]) === JSON.stringify(d.keys)) delete custom[d.id];
  save();
}

export function resetKeys() { custom = {}; save(); }

export function prettyCombo(c) {
  return c.replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
}
