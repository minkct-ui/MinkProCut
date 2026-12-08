// Hoạt ảnh vào / ra / lặp cho clip video–ảnh–chữ (cả khối).
// Mỗi hoạt ảnh vào có sẵn bản "ra" tương ứng (cùng hàm, chạy ngược thời gian, hướng trượt đổi dấu).
// m: { dx, dy, scale, sx, sy, rot, opacity, blur, reveal, fx[] } – fx là danh sách hiệu ứng GPU thêm tạm cho khung này.
import { EASINGS } from './util.js';

const PI = Math.PI;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const fx = (m, type, k, params) => { if (k > 0.002) (m.fx ||= []).push({ type, intensity: Math.min(1, k), params: params || {} }); };

// Hàm vào: (m, k, e, s, W, H) – k: tiến độ 0→1 (0 = vừa bắt đầu), e = easeOut(k), s = +1 (vào) / −1 (ra), inv = 1 − e
const IN = {
  // ---- Cơ bản ----
  fade: ['Mờ dần vào', 'Mờ dần ra', 'Cơ bản', (m, k, e) => { m.opacity *= e; }],
  zoomIn: ['Phóng to vào', 'Phóng to ra', 'Cơ bản', (m, k, e, s) => { m.scale *= s > 0 ? 0.3 + 0.7 * e : 1 + (1 - e) * 0.8; m.opacity *= e; }],
  zoomOut: ['Thu nhỏ vào', 'Thu nhỏ ra', 'Cơ bản', (m, k, e, s) => { m.scale *= s > 0 ? 1 + (1 - e) * 0.8 : 0.3 + 0.7 * e; m.opacity *= e; }],
  pop: ['Bật nảy', 'Bật nảy ra', 'Cơ bản', (m, k) => { m.scale *= EASINGS.back(k); m.opacity *= Math.min(1, k * 3); }],
  rise: ['Nổi lên', 'Chìm xuống', 'Cơ bản', (m, k, e, s, W, H) => { m.dy += s * (1 - e) * H * 0.08; m.opacity *= e; }],
  // ---- Trượt ----
  slideLeft: ['Trượt từ phải', 'Trượt sang trái', 'Trượt', (m, k, e, s, W) => { m.dx += s * (1 - e) * W * 0.6; m.opacity *= e; }],
  slideRight: ['Trượt từ trái', 'Trượt sang phải', 'Trượt', (m, k, e, s, W) => { m.dx -= s * (1 - e) * W * 0.6; m.opacity *= e; }],
  slideUp: ['Trượt từ dưới', 'Trượt lên', 'Trượt', (m, k, e, s, W, H) => { m.dy += s * (1 - e) * H * 0.5; m.opacity *= e; }],
  slideDown: ['Trượt từ trên', 'Trượt xuống', 'Trượt', (m, k, e, s, W, H) => { m.dy -= s * (1 - e) * H * 0.5; m.opacity *= e; }],
  slideUL: ['Trượt chéo từ dưới-phải', 'Trượt chéo lên-trái', 'Trượt', (m, k, e, s, W, H) => { m.dx += s * (1 - e) * W * 0.5; m.dy += s * (1 - e) * H * 0.5; m.opacity *= e; }],
  slideUR: ['Trượt chéo từ dưới-trái', 'Trượt chéo lên-phải', 'Trượt', (m, k, e, s, W, H) => { m.dx -= s * (1 - e) * W * 0.5; m.dy += s * (1 - e) * H * 0.5; m.opacity *= e; }],
  slideDL: ['Trượt chéo từ trên-phải', 'Trượt chéo xuống-trái', 'Trượt', (m, k, e, s, W, H) => { m.dx += s * (1 - e) * W * 0.5; m.dy -= s * (1 - e) * H * 0.5; m.opacity *= e; }],
  slideDR: ['Trượt chéo từ trên-trái', 'Trượt chéo xuống-phải', 'Trượt', (m, k, e, s, W, H) => { m.dx -= s * (1 - e) * W * 0.5; m.dy -= s * (1 - e) * H * 0.5; m.opacity *= e; }],
  whip: ['Quất nhanh', 'Quất nhanh ra', 'Trượt', (m, k, e, s, W) => { const inv = 1 - e; m.dx += s * inv * W * 1.1; m.opacity *= Math.min(1, k * 4); fx(m, 'motionblur', inv * 1.4, {}); }],
  // ---- Xoay & lật ----
  spin: ['Xoay vào', 'Xoay ra', 'Xoay & lật', (m, k, e, s) => { m.rot += (1 - e) * (s > 0 ? -180 : 180); m.scale *= 0.4 + 0.6 * e; m.opacity *= e; }],
  twist: ['Xoắn vào', 'Xoắn ra', 'Xoay & lật', (m, k, e, s) => { m.rot += s * (1 - e) * 35; m.scale *= 0.6 + 0.4 * e; m.opacity *= e; fx(m, 'swirl', 1 - e, {}); }],
  flipX: ['Lật ngang', 'Lật ngang ra', 'Xoay & lật', (m, k, e) => { m.sx *= Math.max(0.001, e); m.opacity *= Math.min(1, k * 3); }],
  flipY: ['Lật dọc', 'Lật dọc ra', 'Xoay & lật', (m, k, e) => { m.sy *= Math.max(0.001, e); m.opacity *= Math.min(1, k * 3); }],
  swing: ['Lắc vào', 'Lắc ra', 'Xoay & lật', (m, k, e) => { m.rot += Math.sin((1 - k) * PI * 4) * (1 - k) * 25; m.opacity *= Math.min(1, k * 3); }],
  roll: ['Lăn vào', 'Lăn ra', 'Xoay & lật', (m, k, e, s, W) => { m.dx -= s * (1 - e) * W * 0.5; m.rot -= s * (1 - e) * 360; m.opacity *= e; }],
  tiltPop: ['Nghiêng bật', 'Nghiêng bật ra', 'Xoay & lật', (m, k, e, s) => { m.rot -= s * (1 - e) * 22; m.scale *= EASINGS.back(k); m.opacity *= Math.min(1, k * 4); }],
  // ---- Nảy & đàn hồi ----
  drop: ['Rơi xuống', 'Rơi xuống ra', 'Nảy & đàn hồi', (m, k, e, s, W, H) => { if (s > 0) m.dy -= (1 - EASINGS.bounce(k)) * H * 0.4; else { m.dy += (1 - e) * H * 0.5; m.opacity *= e; } }],
  bounceUp: ['Nảy lên từ dưới', 'Nảy xuống', 'Nảy & đàn hồi', (m, k, e, s, W, H) => { m.dy += s * (1 - EASINGS.bounce(k)) * H * 0.4; m.opacity *= Math.min(1, k * 4); }],
  elastic: ['Đàn hồi', 'Đàn hồi ra', 'Nảy & đàn hồi', (m, k) => { m.scale *= Math.max(0, EASINGS.elastic(k)); m.opacity *= Math.min(1, k * 4); }],
  jelly: ['Thạch rung', 'Thạch rung ra', 'Nảy & đàn hồi', (m, k) => { const w = (1 - k) * 0.4 * Math.sin(k * 18); m.sx *= 1 + w; m.sy *= 1 - w; m.scale *= 0.5 + 0.5 * EASINGS.out(k); m.opacity *= Math.min(1, k * 4); }],
  rubber: ['Cao su', 'Cao su ra', 'Nảy & đàn hồi', (m, k, e) => { m.sx *= 1 + (1 - e) * 1.2; m.sy *= Math.max(0.001, e); m.opacity *= Math.min(1, k * 3); }],
  stretch: ['Kéo giãn', 'Kéo giãn ra', 'Nảy & đàn hồi', (m, k, e) => { m.sx *= 1 + (1 - e) * 3; m.opacity *= e; }],
  // ---- Hiệu ứng hình ----
  blur: ['Nhoè vào', 'Nhoè ra', 'Hiệu ứng hình', (m, k, e) => { m.blur = Math.max(m.blur, (1 - e) * 30); m.opacity *= e; }],
  glitch: ['Glitch vào', 'Glitch ra', 'Hiệu ứng hình', (m, k, e, s, W) => {
    const f = Math.floor(k * 22), inv = 1 - e;
    m.dx += (hash(f) - 0.5) * W * 0.07 * inv; m.opacity *= hash(f + 9) > 0.3 ? 1 : 0.2; fx(m, 'glitch', inv * 1.2, {});
  }],
  rgb: ['Tách RGB vào', 'Tách RGB ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= e; fx(m, 'rgbsplit', 1 - e, {}); }],
  pixel: ['Vỡ hạt vào', 'Vỡ hạt ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= Math.min(1, k * 3); fx(m, 'pixelate', 1 - e, {}); }],
  zoomBlur: ['Phóng nhoè', 'Phóng nhoè ra', 'Hiệu ứng hình', (m, k, e, s) => { m.scale *= s > 0 ? 1 + (1 - e) * 1.2 : 1 + (1 - e) * 1.2; m.opacity *= e; fx(m, 'zoomblur', 1 - e, {}); }],
  flash: ['Loé sáng', 'Loé sáng ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= Math.min(1, k * 6); fx(m, 'glow', (1 - e) * 1.5, { amount: 150, radius: 14, threshold: 20 }); }],
  wave: ['Gợn sóng', 'Gợn sóng ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= e; fx(m, 'wave', 1 - e, {}); }],
  swirl: ['Xoáy nước', 'Xoáy nước ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= e; m.scale *= 0.7 + 0.3 * e; fx(m, 'swirl', (1 - e) * 1.4, {}); }],
  fisheye: ['Phồng cầu', 'Phồng cầu ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= e; m.scale *= 0.6 + 0.4 * e; fx(m, 'fisheye', 1 - e, {}); }],
  shake: ['Rung chấn', 'Rung chấn ra', 'Hiệu ứng hình', (m, k, e, s, W, H) => { const a = (1 - k) * W * 0.035; m.dx += Math.sin(k * 70) * a; m.dy += Math.cos(k * 83) * a * (H / W); m.opacity *= Math.min(1, k * 4); }],
  vhs: ['Băng từ nhiễu', 'Băng từ nhiễu ra', 'Hiệu ứng hình', (m, k, e) => { m.opacity *= Math.min(1, k * 4); fx(m, 'vhs', 1 - e, {}); }],
  radial: ['Nổ tia', 'Nổ tia ra', 'Hiệu ứng hình', (m, k, e) => { m.scale *= 1 + (1 - e) * 0.5; m.opacity *= e; fx(m, 'radialblur', 1 - e, {}); }],
  typewriter: ['Máy đánh chữ (chữ)', 'Máy đánh chữ (chữ)', 'Chữ', (m, k) => { m.reveal = k; }],
};

// Hoạt ảnh lặp: (m, t, T) – t = thời gian × tốc độ, T = { localT, d, W, H }
const LOOP = {
  pulse: ['Nhịp đập', 'Chuyển động', (m, t) => { m.scale *= 1 + 0.06 * Math.sin(t * PI * 2); }],
  shake: ['Rung', 'Chuyển động', (m, t) => { m.dx += Math.sin(t * 53) * 8; m.dy += Math.cos(t * 47) * 8; m.rot += Math.sin(t * 31) * 1.5; }],
  float: ['Bồng bềnh', 'Chuyển động', (m, t) => { m.dy += Math.sin(t * 2) * 18; }],
  swing: ['Đung đưa', 'Chuyển động', (m, t) => { m.rot += Math.sin(t * 3) * 8; }],
  spin: ['Xoay tròn', 'Chuyển động', (m, t) => { m.rot += t * 90; }],
  heartbeat: ['Tim đập', 'Chuyển động', (m, t) => { const p = t % 1; m.scale *= 1 + 0.12 * Math.max(0, Math.sin(p * PI * 4)) * (p < 0.5 ? 1 : 0); }],
  flicker: ['Nhấp nháy', 'Chuyển động', (m, t) => { m.opacity *= 0.75 + 0.25 * (Math.sin(t * 40) > -0.3 ? 1 : 0); }],
  sway: ['Lắc ngang', 'Chuyển động', (m, t, T) => { m.dx += Math.sin(t * 2) * T.W * 0.02; }],
  bounce: ['Nảy đều', 'Chuyển động', (m, t, T) => { m.dy -= Math.abs(Math.sin(t * 3)) * T.H * 0.035; }],
  breathe: ['Thở', 'Chuyển động', (m, t) => { m.scale *= 1 + 0.03 * Math.sin(t * 1.5); }],
  wobble: ['Lắc thạch', 'Chuyển động', (m, t) => { const w = 0.05 * Math.sin(t * 5); m.sx *= 1 + w; m.sy *= 1 - w; }],
  drift: ['Trôi lững lờ', 'Chuyển động', (m, t, T) => { m.dx += Math.sin(t * 0.7) * T.W * 0.015; m.dy += Math.cos(t * 0.55) * T.H * 0.015; m.rot += Math.sin(t * 0.4) * 1; }],
  kenburns: ['Ken Burns (zoom chậm)', 'Ken Burns', (m, t, T) => { m.scale *= 1 + 0.15 * (T.localT / Math.max(0.01, T.d)); }],
  kbOut: ['Zoom ra chậm', 'Ken Burns', (m, t, T) => { m.scale *= 1.15 - 0.15 * (T.localT / Math.max(0.01, T.d)); }],
  kbLeft: ['Lướt sang trái', 'Ken Burns', (m, t, T) => { const p = T.localT / Math.max(0.01, T.d); m.scale *= 1.12; m.dx += (0.5 - p) * T.W * 0.1; }],
  kbRight: ['Lướt sang phải', 'Ken Burns', (m, t, T) => { const p = T.localT / Math.max(0.01, T.d); m.scale *= 1.12; m.dx -= (0.5 - p) * T.W * 0.1; }],
  kbUp: ['Lướt lên', 'Ken Burns', (m, t, T) => { const p = T.localT / Math.max(0.01, T.d); m.scale *= 1.12; m.dy += (0.5 - p) * T.H * 0.1; }],
  kbDown: ['Lướt xuống', 'Ken Burns', (m, t, T) => { const p = T.localT / Math.max(0.01, T.d); m.scale *= 1.12; m.dy -= (0.5 - p) * T.H * 0.1; }],
  glitchL: ['Glitch chớp', 'Hiệu ứng hình', (m, t) => { const on = Math.sin(t * 3) > 0.82 ? 1 : 0; if (on) { m.dx += (hash(Math.floor(t * 20)) - 0.5) * 24; fx(m, 'glitch', 1, {}); } }],
  rgbL: ['Tách RGB nhịp', 'Hiệu ứng hình', (m, t) => { fx(m, 'rgbsplit', 0.5 + 0.5 * Math.sin(t * 3), {}); }],
  glowL: ['Toả sáng nhịp', 'Hiệu ứng hình', (m, t) => { fx(m, 'glow', 0.45 + 0.45 * Math.sin(t * 2.5), {}); }],
  strobeL: ['Nháy sáng', 'Hiệu ứng hình', (m, t) => { fx(m, 'strobe', 1, { bpm: 120 }); }],
  hueL: ['Đổi màu cầu vồng', 'Hiệu ứng hình', (m, t) => { fx(m, 'huecycle', 1, { amount: 100, speed: 6 }); }],
  vhsL: ['Băng từ cũ', 'Hiệu ứng hình', (m, t) => { fx(m, 'vhs', 0.6, {}); }],
  filmL: ['Phim cũ', 'Hiệu ứng hình', (m, t) => { fx(m, 'oldfilm', 0.65, {}); }],
  dreamyL: ['Mơ màng', 'Hiệu ứng hình', (m, t) => { fx(m, 'dreamy', 0.7, {}); }],
};

/** { id: nhãn } cho từng khe */
export const ANIMS_IN = { none: 'Không', ...Object.fromEntries(Object.entries(IN).map(([k, v]) => [k, v[0]])) };
export const ANIMS_OUT = { none: 'Không', ...Object.fromEntries(Object.entries(IN).filter(([k]) => k !== 'typewriter').map(([k, v]) => [k, v[1]])) };
export const ANIMS_LOOP = { none: 'Không', ...Object.fromEntries(Object.entries(LOOP).map(([k, v]) => [k, v[0]])) };
/** { id: nhóm } */
export const ANIM_GROUP_IN = Object.fromEntries(Object.entries(IN).map(([k, v]) => [k, v[2]]));
export const ANIM_GROUP_LOOP = Object.fromEntries(Object.entries(LOOP).map(([k, v]) => [k, v[1]]));

/** Nhóm hoạt ảnh để hiển thị: [[tên nhóm, [[id, nhãn], …]], …] */
export function clipAnimGroups(slot, { text = false } = {}) {
  const labels = slot === 'animLoop' ? ANIMS_LOOP : slot === 'animOut' ? ANIMS_OUT : ANIMS_IN;
  const groups = slot === 'animLoop' ? ANIM_GROUP_LOOP : ANIM_GROUP_IN;
  const out = new Map();
  for (const [k, g] of Object.entries(groups)) {
    if (!(k in labels) || (k === 'typewriter' && !text)) continue;
    if (!out.has(g)) out.set(g, []);
    out.get(g).push([k, labels[k]]);
  }
  return [...out];
}

export const hasClipAnim = (slot, id) => (slot === 'animLoop' ? id in LOOP : id in IN);

export function applyInOut(m, type, k, isIn, W, H) {
  const def = IN[type];
  if (!def) return;
  def[3](m, k, EASINGS.out(k), isIn ? 1 : -1, W, H);
}

export function applyLoop(m, type, speed, localT, d, W, H) {
  const def = LOOP[type];
  if (!def) return;
  def[2](m, localT * speed, { localT, d, W, H });
}
