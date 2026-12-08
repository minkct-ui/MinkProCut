// Đường cong màu (RGB curves): điểm điều khiển [x, y] trong 0..1, nội suy khối đơn điệu (Fritsch–Carlson) nên không bao giờ gợn sóng / vượt khoảng.
// clip.adjust.curves = { m: [[0,0],[1,1]], r: …, g: …, b: … } (m = sáng chung, áp sau r/g/b từng kênh)
export const CURVE_CHANNELS = { m: 'Sáng', r: 'Đỏ', g: 'Lục', b: 'Lam' };
export const CURVE_N = 65; // số mẫu bảng tra gửi lên GPU
export const defaultCurves = () => ({ m: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] });
export const isIdentityCurve = (pts) => !pts || pts.length < 2 || pts.every(([x, y]) => Math.abs(x - y) < 1e-4);
export const curvesActive = (c) => !!c && ['m', 'r', 'g', 'b'].some((k) => !isIdentityCurve(c[k]));

/** Trả về hàm f(x) nội suy qua các điểm (đã sắp theo x) */
export function curveFn(points) {
  const p = [...(points?.length >= 2 ? points : [[0, 0], [1, 1]])].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const d = new Array(n - 1), m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) { // giữ tính đơn điệu
    if (Math.abs(d[i]) < 1e-9) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    const v = (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    return Math.min(1, Math.max(0, v));
  };
}

/** Bảng tra CURVE_N × vec4 (r, g, b, sáng) cho shader; null nếu mọi đường cong là đường chéo */
export function bakeCurves(c) {
  if (!curvesActive(c)) return null;
  const f = { r: curveFn(c.r), g: curveFn(c.g), b: curveFn(c.b), m: curveFn(c.m) };
  const out = new Float32Array(CURVE_N * 4);
  for (let i = 0; i < CURVE_N; i++) { const x = i / (CURVE_N - 1); out[i * 4] = f.r(x); out[i * 4 + 1] = f.g(x); out[i * 4 + 2] = f.b(x); out[i * 4 + 3] = f.m(x); }
  return out;
}

// ---------- Cân bằng màu 3 vùng + HSL theo dải màu ----------
export const HSL_BANDS = [
  { id: 'red', name: 'Đỏ', hue: 0 }, { id: 'orange', name: 'Cam', hue: 30 }, { id: 'yellow', name: 'Vàng', hue: 60 }, { id: 'green', name: 'Lục', hue: 120 },
  { id: 'aqua', name: 'Lơ', hue: 180 }, { id: 'blue', name: 'Lam', hue: 240 }, { id: 'purple', name: 'Tím', hue: 280 }, { id: 'magenta', name: 'Hồng', hue: 320 },
];
export const WHEEL_ZONES = { shadows: 'Vùng tối', mids: 'Vùng giữa', highs: 'Vùng sáng' };
export const defaultHsl = () => HSL_BANDS.map(() => ({ h: 0, s: 0, l: 0 }));          // h: -100..100 (±30°), s/l: -100..100
export const defaultWheels = () => ({ shadows: { h: 0, s: 0, l: 0 }, mids: { h: 0, s: 0, l: 0 }, highs: { h: 0, s: 0, l: 0 } }); // h: 0..360, s: 0..100, l: -100..100
export const hslActive = (a) => !!a && a.some((b) => b && (b.h || b.s || b.l));
export const wheelsActive = (w) => !!w && Object.values(w).some((z) => z && (z.s || z.l));

function hueRgb(hDeg) { // màu bão hoà theo góc màu
  const h = ((hDeg % 360) + 360) % 360 / 60, x = 1 - Math.abs((h % 2) - 1);
  const [r, g, b] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
  return [r, g, b];
}
/** u_wh: 3 × vec4 (lệch r,g,b theo sắc độ đã trừ trung bình để không đổi độ sáng, lệch sáng) */
export function bakeWheels(w) {
  if (!wheelsActive(w)) return null;
  const out = new Float32Array(12);
  ['shadows', 'mids', 'highs'].forEach((k, i) => {
    const z = w[k] || {}, c = hueRgb(z.h || 0), m = (c[0] + c[1] + c[2]) / 3, s = (z.s || 0) / 100;
    out[i * 4] = (c[0] - m) * s; out[i * 4 + 1] = (c[1] - m) * s; out[i * 4 + 2] = (c[2] - m) * s; out[i * 4 + 3] = (z.l || 0) / 100;
  });
  return out;
}
/** u_hsl: 8 × vec3 (dịch sắc độ theo vòng màu −1..1 ≙ ±30°, độ bão hoà, độ sáng) */
export function bakeHsl(a) {
  if (!hslActive(a)) return null;
  const out = new Float32Array(24);
  HSL_BANDS.forEach((_, i) => { const b = a[i] || {}; out[i * 3] = (b.h || 0) / 100; out[i * 3 + 1] = (b.s || 0) / 100; out[i * 3 + 2] = (b.l || 0) / 100; });
  return out;
}
