// Cài đặt chung (global settings) kiểu CapCut: tuỳ chọn của ứng dụng, lưu trong localStorage, áp dụng cho mọi dự án.
const KEY = 'mink.prefs';
export const PREF_DEFAULTS = {
  imageDur: 4,        // giây: thời lượng mặc định của ảnh khi thêm vào timeline
  textDur: 3,         // giây: chữ
  stickerDur: 3,      // giây: nhãn dán
  aiEngine: 'auto',   // AI tăng độ phân giải / xoá vật thể: 'auto' = tự đo GPU (WebGPU) và CPU rồi chọn nhanh hơn; 'gpu' = luôn GPU; 'cpu' = luôn CPU
  defaultFit: 'cover', // cách đặt ảnh / video mới vào khung: 'cover' = đầy khung, 'contain' = vừa khung, 'fill' = kéo giãn
  transDur: 0.6,      // giây: chuyển cảnh mới áp
  autosaveMs: 800,    // tự lưu dự án gần nhất sau mỗi thay đổi (ms, chờ yên)
  snap: true,         // hít dính khi mở ứng dụng
  skim: true,         // trục xem trước khi mở ứng dụng
  newAspect: 'auto',  // tỉ lệ của dự án mới ('auto' = giữ tỉ lệ đang dùng)
  fps: 30,            // tốc độ khung của dự án mới
  quality: 0.5,       // chất lượng xem trước mặc định
  mainMagnet: false,  // nam châm track chính (P): khoảng trống trên track chính tự dồn khít
  confirmDelete: false, // hỏi trước khi xoá nhiều clip cùng lúc
  renderPrecision: 'auto', // 'auto' = dựng 16-bit float khi GPU hỗ trợ (tắt ở chế độ tiết kiệm); '8' = luôn 8-bit (ít VRAM nhất)
};
export const prefs = { ...PREF_DEFAULTS };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* dùng mặc định */ }
export function setPref(k, v) {
  prefs[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* bỏ qua */ }
}
export function resetPrefs() { Object.assign(prefs, PREF_DEFAULTS); try { localStorage.removeItem(KEY); } catch { /* bỏ qua */ } }
