// Phím tắt có thể đổi: bảng mặc định + tuỳ chỉnh lưu trong localStorage
// Mặc định = bảng phím CapCut Desktop (Windows). Bộ phím cũ của MinkProCut: PRESETS.classic
export const SHORTCUT_DEFS = [
  { id: 'play', label: 'Phát / dừng', keys: ['Space'] },
  { id: 'pause', label: 'Tạm dừng', keys: ['K'] },
  { id: 'stop', label: 'Dừng và về chỗ bắt đầu phát (bấm lần nữa: về đầu)', keys: ['Shift+K'] },
  { id: 'frameBack', label: 'Lùi 1 khung', keys: ['ArrowLeft'] },
  { id: 'frameFwd', label: 'Tiến 1 khung', keys: ['ArrowRight'] },
  { id: 'secBack', label: 'Lùi 1 giây', keys: ['Shift+ArrowLeft'] },
  { id: 'secFwd', label: 'Tiến 1 giây', keys: ['Shift+ArrowRight'] },
  { id: 'back5', label: 'Tua ngược 5 giây', keys: ['J'] },
  { id: 'fwd5', label: 'Tua tới 5 giây', keys: ['L'] },
  { id: 'home', label: 'Về đầu', keys: ['Home'] },
  { id: 'end', label: 'Về cuối', keys: ['End'] },
  { id: 'prevCut', label: 'Nhảy tới điểm cắt trước', keys: ['ArrowUp'] },
  { id: 'nextCut', label: 'Nhảy tới điểm cắt sau', keys: ['ArrowDown'] },
  { id: 'split', label: 'Tách clip tại đầu phát', keys: ['Ctrl+B'] },
  { id: 'splitAll', label: 'Tách toàn bộ track tại đầu phát', keys: ['Ctrl+Shift+B'] },
  { id: 'trimLeft', label: 'Xoá phần bên trái đầu phát', keys: ['Q'] },
  { id: 'trimRight', label: 'Xoá phần bên phải đầu phát', keys: ['W'] },
  { id: 'delete', label: 'Xoá', keys: ['Delete', 'Backspace'] },
  { id: 'rippleDelete', label: 'Xoá & dồn khoảng trống', keys: ['Shift+Delete', 'Shift+Backspace'] },
  { id: 'joinClips', label: 'Nối clip liền kề (đã chọn / tại đầu phát)', keys: ['Ctrl+J'] },
  { id: 'closeGaps', label: 'Dồn khoảng trống', keys: ['Ctrl+Shift+J'] },
  { id: 'removeRange', label: 'Cắt bỏ đoạn In–Out và dồn lại', keys: ['Ctrl+Shift+X'] },
  { id: 'toggleOff', label: 'Bật / tắt clip (ẩn tạm)', keys: ['V'] },
  { id: 'syncAudio', label: 'Đồng bộ clip đã chọn theo âm thanh (clip đầu = chuẩn)', keys: ['Ctrl+Alt+Y'] },
  { id: 'multicam', label: 'Dựng đa camera (các clip video đã chọn là các góc máy)', keys: ['Ctrl+Alt+M'] },
  { id: 'duplicate', label: 'Nhân bản', keys: ['Ctrl+Alt+D'] },
  { id: 'copy', label: 'Sao chép', keys: ['Ctrl+C'] },
  { id: 'cut', label: 'Cắt (sao chép + xoá)', keys: ['Ctrl+X'] },
  { id: 'paste', label: 'Dán', keys: ['Ctrl+V'] },
  { id: 'pasteAttr', label: 'Dán thuộc tính (hiệu ứng, màu, hoạt ảnh…)', keys: ['Ctrl+Alt+V'] },
  { id: 'selectAll', label: 'Chọn tất cả', keys: ['Ctrl+A'] },
  { id: 'deselect', label: 'Bỏ chọn', keys: ['Ctrl+D', 'Escape'] },
  { id: 'lockTrack', label: 'Khoá / mở khoá track', keys: ['Ctrl+L'] },
  { id: 'group', label: 'Nhóm clip', keys: ['Ctrl+G'] },
  { id: 'ungroup', label: 'Bỏ nhóm', keys: ['Ctrl+Shift+G'] },
  { id: 'compound', label: 'Tạo clip ghép (lồng)', keys: ['Alt+G', 'Ctrl+Alt+G'] },
  { id: 'uncompound', label: 'Hoàn tác clip ghép', keys: ['Alt+Shift+G', 'Ctrl+Alt+Shift+G'] },
  { id: 'toolSelect', label: 'Công cụ chọn', keys: ['A'] },
  { id: 'toolBlade', label: 'Dao cắt (bấm lên clip để cắt)', keys: ['B'] },
  { id: 'mainMagnet', label: 'Nam châm track chính (tự dồn khít)', keys: ['P'] },
  { id: 'linkClips', label: 'Liên kết / bỏ liên kết hình ↔ tiếng', keys: ['`', '~'] },
  { id: 'mergeCaptions', label: 'Gộp dòng phụ đề / chữ đang chọn với dòng sau (Enter trong ô chữ phụ đề = tách dòng)', keys: ['Ctrl+Enter'] },
  { id: 'editCompound', label: 'Vào / thoát sửa bên trong clip lồng', keys: ['Ctrl+Alt+Enter'] },
  { id: 'detachAudio', label: 'Tách âm thanh khỏi video', keys: ['Ctrl+Shift+S'] },
  { id: 'volUp', label: 'Tăng âm lượng 0,1 dB', keys: ['Ctrl+.'] },
  { id: 'volDn', label: 'Giảm âm lượng 0,1 dB', keys: ['Ctrl+,'] },
  { id: 'speedPanel', label: 'Mở bảng tốc độ', keys: ['Ctrl+R'] },
  { id: 'curvePanel', label: 'Mở đường cong tốc độ', keys: ['Shift+B'] },
  { id: 'kfPanel', label: 'Mở bảng keyframe', keys: ['Alt+K'] },
  { id: 'undo', label: 'Hoàn tác', keys: ['Ctrl+Z'] },
  { id: 'redo', label: 'Làm lại', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'] },
  { id: 'marker', label: 'Thêm mốc / chương', keys: ['M'] },
  { id: 'markerColor', label: 'Thêm mốc đổi màu', keys: ['Alt+M'] },
  { id: 'nextMarker', label: 'Tới mốc sau', keys: ['Shift+M'] },
  { id: 'prevMarker', label: 'Về mốc trước', keys: ['Alt+Shift+M'] },
  { id: 'markIn', label: 'Điểm In', keys: ['I'] },
  { id: 'markOut', label: 'Điểm Out', keys: ['O'] },
  { id: 'rangeSel', label: 'Chọn vùng theo clip đang chọn', keys: ['Shift+X'] },
  { id: 'clearRange', label: 'Bỏ chọn vùng', keys: ['Alt+X'] },
  { id: 'snap', label: 'Bật / tắt hít dính', keys: ['N'] },
  { id: 'skim', label: 'Bật / tắt trục xem trước (rê chuột xem khung hình)', keys: ['S'] },
  { id: 'zoomIn', label: 'Phóng to timeline', keys: ['Ctrl++', 'Ctrl+=', '+', '='] },
  { id: 'zoomOut', label: 'Thu nhỏ timeline', keys: ['Ctrl+-', '-'] },
  { id: 'fit', label: 'Vừa khung timeline', keys: ['Shift+Z'] },
  { id: 'tabNext', label: 'Đổi tab bảng tài nguyên', keys: ['Tab'] },
  { id: 'importMedia', label: 'Nhập file', keys: ['Ctrl+I'] },
  { id: 'newProject', label: 'Dự án mới', keys: ['Ctrl+N'] },
  { id: 'goHome', label: 'Về trang chủ', keys: ['Ctrl+Alt+Q'] },
  { id: 'export', label: 'Xuất video', keys: ['Ctrl+E'] },
  { id: 'save', label: 'Lưu file dự án', keys: ['Ctrl+S'] },
  { id: 'help', label: 'Trợ giúp', keys: ['?', 'F1'] },
];

/** Bộ phím dựng sẵn: capcut = mặc định; classic = bản MinkProCut ≤ 1.7 (S = tách clip, Ctrl+D = nhân bản) */
export const PRESETS = {
  capcut: {},
  classic: { split: ['S', 'Ctrl+B'], skim: ['Shift+S'], duplicate: ['Ctrl+D'], deselect: ['Escape'], compound: ['Ctrl+Alt+G'], uncompound: ['Ctrl+Alt+Shift+G'], redo: ['Ctrl+Shift+Z', 'Ctrl+Y'] },
};
export function applyPreset(name) {
  custom = {};
  for (const [id, keys] of Object.entries(PRESETS[name] || {})) custom[id] = keys;
  save();
}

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
