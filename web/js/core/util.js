// Tiện ích dùng chung
export const uid = (p = 'id') =>
  `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const EPS = 1e-4;

// Tốc độ khung chuẩn, gồm cả NTSC (23.976 = 24000/1001, 29.97, 59.94). Giữ đúng số hữu tỉ để mốc thời gian không trôi.
export const FPS_CHOICES = [24000 / 1001, 24, 25, 30000 / 1001, 30, 50, 60000 / 1001, 60];
/** Chuẩn hoá fps (vd 29.97 gõ tay → 30000/1001); giá trị lạ giữ nguyên, không hợp lệ → 30. */
export function normFps(f) {
  f = +f;
  if (!(f > 0) || !isFinite(f)) return 30;
  for (const c of FPS_CHOICES) if (Math.abs(c - f) < 0.006) return c;
  const n = Math.round(f * 1001);
  if (n % 1000 === 0 && Math.abs(n / 1001 - f) < 0.006) return n / 1001;
  return f;
}
/** Nhãn hiển thị: 24 · 23.976 · 29.97 · 59.94 */
export const fpsLabel = (f) => (Number.isInteger(+f) ? String(+f) : String(+(+f).toFixed(3)));
/** Đơn vị thời gian cho MP4 (mp4-muxer cần số nguyên): fps nguyên → fps; NTSC → 24000/30000/60000; khác → 90000. */
export function fpsTimescale(f) {
  if (Number.isInteger(f)) return f;
  const n = Math.round(f * 1001);
  return Math.abs(n / 1001 - f) < 1e-6 ? n : 90000;
}
/** Số khung giữa 2 khung khoá (~2 giây), luôn là số nguyên ≥ 1. */
export const gopFrames = (f) => Math.max(1, Math.round(f * 2));

export function fmtTime(t, fps = 30, withFrames = true) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  if (!withFrames) return `${pad(m)}:${pad(s)}`;
  const f = Math.floor((t - Math.floor(t)) * fps + 1e-6);
  return `${pad(m)}:${pad(s)}:${pad(f)}`;
}

export function fmtSrtTime(t, sep = ',') {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(r, 3)}`;
}

export function debounce(fn, ms) {
  let id;
  return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); };
}

export const deepClone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

/** Tạo phần tử DOM gọn: h('div', {class:'x', onclick}, child...) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function hexToRgb(hex) {
  let x = (hex || '#000000').replace('#', '');
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  const n = parseInt(x.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex(r, g, b) {
  const t = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return `#${t(r)}${t(g)}${t(b)}`;
}

export function hexA(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

// Các hàm easing cho keyframe & hoạt ảnh
export const EASINGS = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  elastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  hold: (t) => (t < 1 ? 0 : 1),
};

/** Đường cong Bezier bậc ba kiểu CSS cubic-bezier(x1,y1,x2,y2): trả về hàm t∈[0,1] → giá trị */
export function bezierEase(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const Y = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { // Newton
      const e = X(t) - x;
      if (Math.abs(e) < 1e-6) return Y(t);
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1; t = x; // dự phòng: chia đôi
    for (let i = 0; i < 24; i++) { const e = X(t); if (Math.abs(e - x) < 1e-6) break; if (e < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return Y(t);
  };
}

const bzCache = new Map();
/** Hàm easing theo tên ('inOut', …) hoặc chuỗi 'bz:x1,y1,x2,y2' */
export function easeFn(e) {
  if (typeof e === 'string' && e.startsWith('bz:')) {
    let f = bzCache.get(e);
    if (!f) {
      const v = e.slice(3).split(',').map(Number);
      f = v.length === 4 && v.every(Number.isFinite) ? bezierEase(Math.min(1, Math.max(0, v[0])), v[1], Math.min(1, Math.max(0, v[2])), v[3]) : EASINGS.linear;
      if (bzCache.size > 200) bzCache.clear();
      bzCache.set(e, f);
    }
    return f;
  }
  return EASINGS[e] || EASINGS.linear;
}

export const EASING_LABELS = {
  linear: 'Tuyến tính', in: 'Chậm → nhanh', out: 'Nhanh → chậm', inOut: 'Mượt hai đầu',
  back: 'Vượt đà', elastic: 'Đàn hồi', bounce: 'Nảy', hold: 'Giữ (nhảy cóc)', bz: 'Đường cong Bezier…',
};

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

export function waitEvent(target, ev, timeout = 5000) {
  return new Promise((res) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; target.removeEventListener(ev, on); clearTimeout(id); res(v); };
    const on = () => fin(true);
    target.addEventListener(ev, on);
    const id = setTimeout(() => fin(false), timeout);
  });
}

export function fileExt(name = '') { const i = name.lastIndexOf('.'); return i < 0 ? '' : name.slice(i + 1).toLowerCase(); }
