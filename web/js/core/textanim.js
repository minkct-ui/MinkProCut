// Hoạt ảnh chữ theo từng ký tự / từ (kiểu CapCut): vào, ra, lặp. Hàm thuần, không phụ thuộc DOM.
// Mỗi hoạt ảnh biến đổi một “trạng thái ký tự” g = { dx, dy, sx, sy, rot, a, blur, hue, glow }.
// dx/dy tính bằng px theo cỡ chữ (fs); rot theo radian; a = độ mờ đục 0..1; hue = 0..360 hoặc null.
import { EASINGS, clamp } from './util.js';

const hash = (x) => { const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const { back, bounce, elastic } = EASINGS;
const out3 = (t) => 1 - Math.pow(1 - t, 3);
const PI = Math.PI;

// fn(g, v, e, c): v = tiến độ hiện ra 0→1 (1 = bình thường), e = out3(v), c = { fs, i, n, r(k) }
const IN = {
  // — Cơ bản —
  tx_fade: ['Mờ dần', 'Cơ bản', (g, v, e) => { g.a *= e; }],
  tx_rise: ['Bay lên', 'Cơ bản', (g, v, e, c) => { g.dy += (1 - e) * c.fs * 0.9; g.a *= e; }],
  tx_fall: ['Rơi xuống', 'Cơ bản', (g, v, e, c) => { g.dy -= (1 - e) * c.fs * 0.9; g.a *= e; }],
  tx_slideL: ['Trượt từ phải', 'Cơ bản', (g, v, e, c) => { g.dx += (1 - e) * c.fs * 1.2; g.a *= e; }],
  tx_slideR: ['Trượt từ trái', 'Cơ bản', (g, v, e, c) => { g.dx -= (1 - e) * c.fs * 1.2; g.a *= e; }],
  tx_blur: ['Nhoè vào', 'Cơ bản', (g, v, e, c) => { g.blur = Math.max(g.blur, (1 - e) * c.fs * 0.3); g.a *= e; }],
  // — Nảy & vui —
  tx_pop: ['Bật nảy', 'Nảy & vui', (g, v) => { const b = back(v); g.sx *= b; g.sy *= b; g.a *= Math.min(1, v * 3); }],
  tx_bounce: ['Nảy xuống', 'Nảy & vui', (g, v, e, c) => { g.dy -= (1 - bounce(v)) * c.fs * 1.1; g.a *= Math.min(1, v * 5); }],
  tx_elastic: ['Đàn hồi', 'Nảy & vui', (g, v) => { const s = Math.max(0, elastic(v)); g.sx *= s; g.sy *= s; g.a *= Math.min(1, v * 4); }],
  tx_swing: ['Lắc vào', 'Nảy & vui', (g, v, e) => { g.rot += Math.sin((1 - v) * PI * 4) * (1 - v) * 0.8; g.a *= e; }],
  tx_wave: ['Sóng', 'Nảy & vui', (g, v, e, c) => { g.dy += Math.sin((1 - v) * PI * 3) * (1 - v) * c.fs * 0.5; g.a *= e; }],
  // — Biến hình —
  tx_zoom: ['Phóng to dần', 'Biến hình', (g, v, e) => { const s = 3 - 2 * e; g.sx *= s; g.sy *= s; g.a *= e; }],
  tx_grow: ['Lớn lên từ nhỏ', 'Biến hình', (g, v, e) => { g.sx *= e; g.sy *= e; g.a *= e; }],
  tx_spin: ['Xoay vào', 'Biến hình', (g, v, e) => { g.rot -= (1 - e) * PI * 2; g.sx *= e; g.sy *= e; g.a *= e; }],
  tx_flip: ['Lật chữ', 'Biến hình', (g, v, e) => { g.sy *= e; g.a *= Math.min(1, v * 3); }],
  tx_squash: ['Bẹp ra', 'Biến hình', (g, v, e) => { g.sx *= 1 + (1 - e) * 1.6; g.sy *= e; g.a *= e; }],
  tx_stretch: ['Kéo giãn', 'Biến hình', (g, v, e) => { g.sx *= 1 + (1 - e) * 3; g.a *= e; }],
  tx_roll: ['Lăn vào', 'Biến hình', (g, v, e, c) => { g.dx -= (1 - e) * c.fs * 1.2; g.rot -= (1 - e) * PI * 2; g.a *= e; }],
  // — Hiệu ứng —
  tx_scatter: ['Tản mát rồi tụ lại', 'Hiệu ứng', (g, v, e, c) => { const k = 1 - e; g.dx += (c.r(1) - 0.5) * c.fs * 2.4 * k; g.dy += (c.r(2) - 0.5) * c.fs * 2.4 * k; g.rot += (c.r(3) - 0.5) * PI * k; g.a *= e; }],
  tx_glitch: ['Glitch vào', 'Hiệu ứng', (g, v, e, c) => {
    const k = 1 - v, f = Math.floor(v * 24);
    g.dx += (c.r(f) - 0.5) * c.fs * 0.8 * k; g.dy += (c.r(f + 40) - 0.5) * c.fs * 0.2 * k; g.a *= c.r(f + 7) > 0.35 ? 1 : 0.15;
  }],
};

// fn(g, t, c): t = thời gian × tốc độ; hoạt ảnh lặp liên tục suốt clip
const LOOP = {
  tx_wave: ['Sóng chạy', 'Chuyển động', (g, t, c) => { g.dy += Math.sin(t * 4 - c.i * 0.5) * c.fs * 0.12; }],
  tx_hop: ['Nhảy múa', 'Chuyển động', (g, t, c) => { g.dy -= Math.max(0, Math.sin(t * 6 - c.i * 0.5)) * c.fs * 0.25; }],
  tx_bounceL: ['Nảy đều', 'Chuyển động', (g, t, c) => { g.dy -= Math.abs(Math.sin(t * 3 - c.i * 0.35)) * c.fs * 0.2; }],
  tx_swingL: ['Đung đưa', 'Chuyển động', (g, t, c) => { g.rot += Math.sin(t * 3 - c.i * 0.4) * 0.15; }],
  tx_spinY: ['Xoay 3D', 'Chuyển động', (g, t, c) => { g.sx *= Math.cos(t * 3 - c.i * 0.5); }],
  tx_pulseL: ['Nhịp đập từng chữ', 'Chuyển động', (g, t, c) => { const s = 1 + 0.12 * Math.sin(t * 5 - c.i * 0.4); g.sx *= s; g.sy *= s; }],
  tx_jitter: ['Rung chữ', 'Hiệu ứng', (g, t, c) => { const f = Math.floor(t * 12); g.dx += (c.r(f) - 0.5) * c.fs * 0.06; g.dy += (c.r(f + 50) - 0.5) * c.fs * 0.06; }],
  tx_shakeAll: ['Rung cả dòng', 'Hiệu ứng', (g, t, c) => { const f = Math.floor(t * 14); g.dx += (hash(f) - 0.5) * 0.05 * c.fs; g.dy += (hash(f + 50) - 0.5) * 0.05 * c.fs; }],
  tx_flickerL: ['Nhấp nháy neon', 'Màu & sáng', (g, t, c) => { if (c.r(Math.floor(t * 8)) > 0.85) g.a *= 0.35; }],
  tx_glowL: ['Sáng nhấp nhô', 'Màu & sáng', (g, t, c) => { g.glow *= 1 + 0.8 * Math.sin(t * 3 - c.i * 0.3); }],
  tx_rainbow: ['Cầu vồng', 'Màu & sáng', (g, t, c) => { g.hue = (((t * 0.3 + c.i * 0.06) % 1) + 1) % 1 * 360; }],
};

const table = (T) => Object.fromEntries(Object.entries(T).map(([k, [name, cat]]) => [k, { name, cat }]));
/** Danh sách để hiển thị: { id: { name, cat } } */
export const TEXT_ANIM_IN = table(IN);
export const TEXT_ANIM_LOOP = table(LOOP);
export const isTextAnim = (type) => typeof type === 'string' && type.startsWith('tx_');

/** Gom thành nhóm: [[cat, [[id, name], …]], …] */
export function groupAnims(T) {
  const m = new Map();
  for (const [id, { name, cat }] of Object.entries(T)) { if (!m.has(cat)) m.set(cat, []); m.get(cat).push([id, name]); }
  return [...m.entries()];
}

/** Có cần dựng chữ theo từng ký tự tại thời điểm này không? */
export function needsGlyphPass(clip, localT) {
  const ai = clip.animIn, ao = clip.animOut, al = clip.animLoop, d = clip.duration;
  if (isTextAnim(ai?.type) && localT < ai.duration) return true;
  if (isTextAnim(ao?.type) && localT > d - ao.duration) return true;
  return !!(isTextAnim(al?.type) && LOOP[al.type]);
}

/** Số đơn vị hoạt ảnh (ký tự/từ) để chia thời gian lệch pha */
export function unitCount(chars, by) {
  if (by === 'all') return 1;
  if (by === 'word') { let n = 0, inWord = false; for (const ch of chars) { const ws = /\s/.test(ch); if (!ws && !inWord) { n++; inWord = true; } else if (ws) inWord = false; } return Math.max(1, n); }
  return Math.max(1, chars.filter((ch) => !/\s/.test(ch)).length);
}

/**
 * Trạng thái của một đơn vị (ký tự/từ) tại thời điểm localT.
 * idx: chỉ số đơn vị, n: tổng đơn vị, fs: cỡ chữ (px đã nhân tỉ lệ dựng)
 */
export function glyphState(clip, localT, idx, n, fs) {
  const g = { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, a: 1, blur: 0, hue: null, glow: 1 };
  const c = { fs, i: idx, n, r: (k) => hash(idx * 7.31 + k * 3.17 + 1.1) };
  const D0 = clip.duration;
  const lag = (an, t) => { // tiến độ riêng của đơn vị, lệch pha theo thứ tự
    const D = Math.max(0.05, an.duration);
    const S = n > 1 ? D * 0.6 : 0;
    const dur = Math.max(0.02, D - S);
    return clamp((t - (idx / Math.max(1, n - 1)) * S) / dur, 0, 1);
  };
  const ai = clip.animIn, ao = clip.animOut, al = clip.animLoop;
  if (isTextAnim(ai?.type) && IN[ai.type] && localT < ai.duration) {
    const v = lag(ai, localT);
    if (v < 1) IN[ai.type][2](g, v, out3(v), c);
  }
  if (isTextAnim(ao?.type) && IN[ao.type] && localT > D0 - ao.duration) {
    const v = 1 - lag(ao, localT - (D0 - ao.duration));
    if (v < 1) IN[ao.type][2](g, v, out3(v), c);
  }
  if (isTextAnim(al?.type) && LOOP[al.type]) LOOP[al.type][2](g, localT * (al.speed || 1), c);
  return g;
}
