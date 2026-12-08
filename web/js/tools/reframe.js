// Ổn định hình (stabilize) và Tự động đổi khung (auto reframe) — không dùng AI, chỉ phân tích chuyển động của ảnh:
//  • Ổn định: ước lượng dịch chuyển giữa các khung liên tiếp (khớp khối 3×3, lấy trung vị để bỏ vật chuyển động riêng),
//    cộng dồn thành đường đi của máy quay, làm mượt, rồi bù phần chênh bằng keyframe x/y + phóng to vừa đủ để che viền.
//  • Đổi khung: tìm "chủ thể" theo chuyển động + độ tương phản (ưu tiên gần giữa khung), cho khung cắt đi theo
//    kiểu máy quay ảo (chỉ dịch khi chủ thể ra khỏi vùng chết, rồi làm mượt) và ghi thành keyframe x/y.
// Ổn định bù dịch chuyển + xoay (nghiêng ngang) bằng khớp rigid (tịnh tiến + xoay) trên các khối.
// Bù rolling-shutter (tuỳ chọn): từ vận tốc chuyển động từng khung suy ra độ xiên / co giãn do cảm biến đọc từng hàng, ghi thành keyframe của hiệu ứng `rsfix`.
// Đổi khung: ưu tiên khuôn mặt (MediaPipe Face Landmarker đóng gói sẵn trong web/vendor/mediapipe/, chạy trên máy; nếu không nạp được thì thử
// FaceDetector của trình duyệt), nếu không có gì thì dùng chuyển động / vùng nổi bật.
import { state, commit, toast, select } from '../core/store.js';
import { jelloKeys as estimateJello } from './jello.js';
import { findClip, clipEnd, sourceTime, timelineTime, propValue } from '../core/model.js';
import { newEffect } from '../core/actions.js';
import { EFFECTS } from '../render/shaders.js';
import { runtime } from '../media/library.js';
import { frameToCanvas } from '../media/decoder.js';
import { eachFrame } from './scenes.js';
import { vgeo, simplifySeries } from './tracker.js';
import { loadFace, detectFaces } from './face.js';

const GW = 320;

// ================= lõi thuần tuý (kiểm thử được) =================
/** Thu nhỏ một nửa (trung bình 2×2) */
function half(d, w, h) {
  const w2 = w >> 1, h2 = h >> 1, o = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const i = 2 * y * w + 2 * x;
    o[y * w2 + x] = (d[i] + d[i + 1] + d[i + w] + d[i + w + 1]) >> 2;
  }
  return { d: o, w: w2, h: h2 };
}

/** SAD của khối [x0,x0+bw)×[y0,y0+bh) ở ảnh b so với ảnh a dịch (mx,my): b(x,y) ≈ a(x-mx, y-my) */
function sad(a, b, w, x0, y0, bw, bh, mx, my, stride) {
  let s = 0;
  for (let y = y0; y < y0 + bh; y += stride) {
    const rb = y * w, ra = (y - my) * w - mx;
    for (let x = x0; x < x0 + bw; x += stride) s += Math.abs(b[rb + x] - a[ra + x]);
  }
  return s;
}

function median(v) { const s = [...v].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[n >> 1] : 0.5 * (s[n / 2 - 1] + s[n / 2]); }

/**
 * Chuyển động (mx,my) của nội dung từ ảnh xám a sang b (pixel, dưới điểm ảnh). Khối 3×3, thô → tinh, trung vị.
 * Trả về { mx, my, n } (n = số khối đủ hoa văn dùng được; 0 → không tin cậy, mx=my=0).
 */
export function estimateShift(a, b, w, h, R = 10) {
  const A = half(a, w, h), B = half(b, w, h);
  const Rc = Math.max(2, Math.ceil(R / 2));
  const mxs = [], mys = [], pts = [];
  const m1 = R + 2;
  const bw = Math.floor((w - 2 * m1) / 3), bh = Math.floor((h - 2 * m1) / 3);
  if (bw < 12 || bh < 12) return { mx: 0, my: 0, n: 0 };
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) {
    const x0 = m1 + gx * bw, y0 = m1 + gy * bh;
    // đủ hoa văn? (độ lệch chuẩn của khối)
    let s = 0, q = 0, c = 0;
    for (let y = y0; y < y0 + bh; y += 3) for (let x = x0; x < x0 + bw; x += 3) { const v = b[y * w + x]; s += v; q += v * v; c++; }
    if (q / c - (s / c) ** 2 < 25) continue;
    // thô trên ảnh nửa kích thước
    const cx0 = x0 >> 1, cy0 = y0 >> 1, cbw = bw >> 1, cbh = bh >> 1;
    let best = Infinity, bx = 0, by = 0, sum = 0, cnt = 0;
    for (let my = -Rc; my <= Rc; my++) for (let mx = -Rc; mx <= Rc; mx++) {
      const e = sad(A.d, B.d, A.w, cx0, cy0, cbw, cbh, mx, my, 1);
      sum += e; cnt++;
      if (e < best) { best = e; bx = mx; by = my; }
    }
    if (best > 0.92 * sum / cnt) continue; // đáy không rõ → khối mơ hồ (ví dụ vạch lặp lại / phẳng)
    // tinh ở kích thước đầy đủ quanh (2bx, 2by) ±1
    let fb = Infinity, fx = 0, fy = 0;
    const E = {};
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const mx = 2 * bx + dx, my = 2 * by + dy;
      if (Math.abs(mx) > R || Math.abs(my) > R) continue;
      const e = sad(a, b, w, x0, y0, bw, bh, mx, my, 1);
      E[dx + ',' + dy] = e;
      if (e < fb) { fb = e; fx = dx; fy = dy; }
    }
    let rx = 2 * bx + fx, ry = 2 * by + fy;
    // parabol dưới điểm ảnh
    const g = (dx, dy) => E[dx + ',' + dy];
    const l = g(fx - 1, fy), r = g(fx + 1, fy), u = g(fx, fy - 1), d = g(fx, fy + 1);
    if (l != null && r != null && l + r - 2 * fb > 1e-6) rx += Math.max(-0.5, Math.min(0.5, (l - r) / (2 * (l - 2 * fb + r))));
    if (u != null && d != null && u + d - 2 * fb > 1e-6) ry += Math.max(-0.5, Math.min(0.5, (u - d) / (2 * (u - 2 * fb + d))));
    mxs.push(rx); mys.push(ry); pts.push({ x: x0 + bw / 2, y: y0 + bh / 2, mx: rx, my: ry });
  }
  if (mxs.length < 3) return { mx: 0, my: 0, n: mxs.length, pts: [] };
  return { mx: median(mxs), my: median(mys), n: mxs.length, pts };
}

/**
 * Khớp rigid (tịnh tiến + xoay nhỏ quanh tâm ảnh) cho các chuyển động khối: d(p) = t + θ·(−ry, rx).
 * Hai vòng bình phương tối thiểu, vòng 2 bỏ khối lệch xa (vật chuyển động riêng).
 * Trả về { mx, my, rot(rad, + = quay theo chiều kim đồng hồ), n }; < 5 khối → rot = 0 và dùng trung vị.
 */
export function rigidFit(pts, w, h) {
  const med = () => ({ mx: median(pts.map((p) => p.mx)), my: median(pts.map((p) => p.my)), rot: 0, n: pts.length });
  if (pts.length < 5) return pts.length ? med() : { mx: 0, my: 0, rot: 0, n: 0 };
  const cx = w / 2, cy = h / 2;
  const fit = (use) => {
    let mrx = 0, mry = 0, mmx = 0, mmy = 0;
    for (const p of use) { mrx += p.x - cx; mry += p.y - cy; mmx += p.mx; mmy += p.my; }
    const n = use.length; mrx /= n; mry /= n; mmx /= n; mmy /= n;
    let num = 0, den = 0;
    for (const p of use) { const rx = p.x - cx - mrx, ry = p.y - cy - mry; num += rx * (p.my - mmy) - ry * (p.mx - mmx); den += rx * rx + ry * ry; }
    const th = den > 1e-9 ? num / den : 0;
    return { th, tx: mmx + th * mry, ty: mmy - th * mrx };
  };
  const res = (f, p) => Math.hypot(p.mx - (f.tx - f.th * (p.y - cy)), p.my - (f.ty + f.th * (p.x - cx)));
  let f = fit(pts);
  const rs = pts.map((p) => res(f, p)), cut = Math.max(0.6, 2 * median(rs));
  const keep = pts.filter((_, i) => rs[i] <= cut);
  if (keep.length >= 5) f = fit(keep);
  return { mx: f.tx, my: f.ty, rot: f.th, n: keep.length };
}

/** Làm mượt Gauss (chuẩn hoá ở mép) */
export function gaussSmooth(v, sigma) {
  if (sigma < 0.3) return Float64Array.from(v);
  const r = Math.ceil(sigma * 3), n = v.length, out = new Float64Array(n);
  const k = []; for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let j = -r; j <= r; j++) { const t = i + j; if (t < 0 || t >= n) continue; s += v[t] * k[j + r]; w += k[j + r]; }
    out[i] = s / w;
  }
  return out;
}

/** Rút gọn đường đi bằng Ramer–Douglas–Peucker (không làm mượt thêm) */
export function rdp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const rec = (a, b) => {
    if (b <= a + 1) return;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const k = (pts[i].t - pts[a].t) / Math.max(1e-9, pts[b].t - pts[a].t);
      const d = Math.hypot(pts[i].x - (pts[a].x + (pts[b].x - pts[a].x) * k), pts[i].y - (pts[a].y + (pts[b].y - pts[a].y) * k));
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; rec(a, mi); rec(mi, b); }
  };
  rec(0, pts.length - 1);
  return pts.filter((_, i) => keep[i]);
}

/**
 * frames: [{w,h,d,t}] theo thứ tự thời gian. Trả về bù trừ (pixel của ảnh xám) cho từng khung:
 * [{t,x,y}] — dịch ảnh đi (x,y) sẽ làm đường đi máy quay mượt theo `sigmaSec`.
 */
export function stabilizePath(frames, sigmaSec, { onProgress, signal, rotate = false } = {}) {
  const n = frames.length;
  const cx = new Float64Array(n), cy = new Float64Array(n), cr = new Float64Array(n);
  const vx = new Float64Array(n), vy = new Float64Array(n); // chuyển động nội dung giữa khung i−1 → i (pixel ảnh xám), dùng cho bù rolling-shutter
  let sx = 0, sy = 0, sr = 0, used = 0;
  for (let i = 1; i < n; i++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const m = estimateShift(frames[i - 1].d, frames[i].d, frames[i].w, frames[i].h, 10);
    if (m.n) used++;
    if (rotate && m.pts?.length >= 5) { const r = rigidFit(m.pts, frames[i].w, frames[i].h); sx += r.mx; sy += r.my; sr += r.rot; vx[i] = r.mx; vy[i] = r.my; }
    else { sx += m.mx; sy += m.my; vx[i] = m.mx; vy[i] = m.my; }
    cx[i] = sx; cy[i] = sy; cr[i] = sr;
    if (onProgress && i % 6 === 0) onProgress(i / n);
  }
  const dt = n > 1 ? (frames[n - 1].t - frames[0].t) / (n - 1) : 0.05;
  const sg = Math.max(0.3, sigmaSec / Math.max(1e-3, dt));
  const px = gaussSmooth(cx, sg), py = gaussSmooth(cy, sg), pr = rotate ? gaussSmooth(cr, sg) : null;
  if (n > 1) { vx[0] = vx[1]; vy[0] = vy[1]; }
  const out = frames.map((f, i) => ({ t: f.t, x: px[i] - cx[i], y: py[i] - cy[i], r: pr ? pr[i] - cr[i] : 0, vx: vx[i], vy: vy[i] }));
  out.used = used;
  return out;
}

/**
 * Bù rolling-shutter: từ vận tốc nội dung từng khung (`comp[i].vx/vy` pixel ảnh xám giữa hai lần lấy mẫu, `frames[i].ts` giây nguồn)
 * suy ra độ xiên ngang sx và co giãn dọc sy (đơn vị % như tham số hiệu ứng `rsfix`):
 *   sx% = 100 · ρ · vx_mỗiKhungNguồn / bềRộng,  sy% = 100 · ρ · vy_mỗiKhungNguồn / chiềuCao
 * (ρ = tỉ lệ thời gian đọc cảm biến so với chu kỳ khung, ~0,3–0,8 tuỳ máy). Làm mượt nhẹ rồi kẹp ±25 %.
 * Trả về [{t, sx, sy}].
 */
export function rollingShutterKeys(comp, frames, { readout = 0.5, srcFps = 30, smooth = 1.2 } = {}) {
  const n = frames.length;
  const rawx = new Float64Array(n), rawy = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = i === 0 ? 1 : i; // khoảng giữa khung j−1 và j
    const dts = Math.max(1e-3, Math.abs(frames[Math.min(n - 1, j)].ts - frames[Math.max(0, j - 1)].ts));
    const f = 1 / srcFps / dts; // đổi "mỗi lần lấy mẫu" → "mỗi khung nguồn"
    rawx[i] = comp[i].vx * f; rawy[i] = comp[i].vy * f;
  }
  const mx = gaussSmooth(rawx, smooth), my = gaussSmooth(rawy, smooth);
  const clamp = (v) => Math.max(-25, Math.min(25, v));
  return frames.map((fr, i) => ({ t: fr.t, sx: clamp((100 * readout * mx[i]) / fr.w), sy: clamp((100 * readout * my[i]) / fr.h) }));
}

/**
 * Chủ thể từng khung: trọng tâm của (chuyển động + độ tương phản cục bộ) × ưu tiên giữa khung.
 * Trả về [{t,u,v}] (0..1 trong khung gốc). Khung không có gì nổi bật giữ vị trí trước đó.
 */
export function subjectTrack(frames, { onProgress, signal } = {}) {
  const GXn = 32, GYn = 18, out = [];
  let pu = 0.5, pv = 0.5, prev = null, faceT = -1e9;
  for (let i = 0; i < frames.length; i++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const { d, w, h } = frames[i];
    const cw = w / GXn, ch = h / GYn;
    const mot = new Float32Array(GXn * GYn), edge = new Float32Array(GXn * GYn);
    for (let gy = 0; gy < GYn; gy++) for (let gx = 0; gx < GXn; gx++) {
      let m = 0, e = 0, c = 0;
      const x0 = Math.floor(gx * cw), y0 = Math.floor(gy * ch);
      for (let y = y0 + 1; y < Math.min(h - 1, y0 + ch); y += 2) for (let x = x0 + 1; x < Math.min(w - 1, x0 + cw); x += 2) {
        const k = y * w + x;
        e += Math.abs(d[k + 1] - d[k - 1]) + Math.abs(d[k + w] - d[k - w]);
        if (prev) m += Math.abs(d[k] - prev[k]);
        c++;
      }
      mot[gy * GXn + gx] = c ? m / c : 0; edge[gy * GXn + gx] = c ? e / c : 0;
    }
    // bỏ chuyển động toàn khung (máy quay rung / lia): trừ trung vị chuyển động của các ô
    const mm = median(mot);
    let mx = 0, ex = 0;
    for (let k = 0; k < mot.length; k++) { mot[k] = Math.max(0, mot[k] - mm * 1.5); mx = Math.max(mx, mot[k]); ex = Math.max(ex, edge[k]); }
    let sw = 0, su = 0, sv = 0;
    for (let gy = 0; gy < GYn; gy++) for (let gx = 0; gx < GXn; gx++) {
      const k = gy * GXn + gx, u = (gx + 0.5) / GXn, v = (gy + 0.5) / GYn;
      const prior = Math.exp(-(((u - 0.5) / 0.75) ** 2 + ((v - 0.5) / 0.8) ** 2));
      let wgt = ((mx > 3 ? mot[k] / mx : 0) * 1.0 + (ex > 1 ? edge[k] / ex : 0) * (mx > 3 ? 0.08 : 0.45)) * prior;
      wgt *= wgt; // nhấn mạnh điểm nổi bật
      sw += wgt; su += wgt * u; sv += wgt * v;
    }
    const fc = frames[i].face;
    if (fc) { pu = fc.u; pv = fc.v; faceT = frames[i].t; } // có khuôn mặt → bám mặt
    else if (frames[i].t - faceT < 1.0) { /* vừa mất mặt: giữ vị trí cũ tối đa 1 giây */ }
    else if (sw > 1e-4) { pu = su / sw; pv = sv / sw; }
    out.push({ t: frames[i].t, u: pu, v: pv });
    prev = d;
    if (onProgress && i % 8 === 0) onProgress(i / frames.length);
  }
  return out;
}

/** Máy quay ảo: đứng yên khi chủ thể trong vùng chết (±dz), chỉ đuổi theo khi chủ thể ra ngoài; rồi làm mượt */
export function virtualCamera(vals, dz, sigma) {
  const out = new Float64Array(vals.length);
  let c = vals[0];
  for (let i = 0; i < vals.length; i++) {
    const d = vals[i] - c;
    if (Math.abs(d) > dz) c += d - Math.sign(d) * dz;
    out[i] = c;
  }
  return gaussSmooth(out, sigma);
}

// ================= đọc khung từ clip =================
export const hasFaceDetector = () => typeof window !== 'undefined' && 'FaceDetector' in window;

/**
 * Bộ dò mặt cho đổi khung: ưu tiên MediaPipe Face Landmarker (đóng gói sẵn, máy nào cũng chạy được), rồi FaceDetector của trình duyệt.
 * Trả về { name, find(canvas) → {u,v,size}|null } hoặc null nếu không có bộ nào dùng được.
 */
export async function makeFaceFinder() {
  try {
    await loadFace();
    return {
      name: 'landmarker',
      find: async (cv) => {
        const f = detectFaces(cv)[0]; // to nhất trước
        return f ? { u: f.cu, v: f.cv, size: f.width / cv.width } : null;
      },
    };
  } catch { /* không nạp được mô hình → thử bộ của trình duyệt */ }
  if (hasFaceDetector()) {
    const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
    return {
      name: 'facedetector',
      find: async (cv) => {
        const r = (await fd.detect(cv)).filter((x) => x.boundingBox).sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height)[0];
        if (!r) return null;
        const bb = r.boundingBox;
        return { u: (bb.x + bb.width / 2) / cv.width, v: (bb.y + bb.height / 2) / cv.height, size: bb.width / cv.width };
      },
    };
  }
  return null;
}

async function grabGrays(vc, { fps = 20, signal, onProgress, p0 = 0, p1 = 1, faces = false }) {
  const P = state.project;
  const media = P.media[vc.mediaId];
  const blob = runtime.get(vc.mediaId)?.blob;
  if (!media || !blob) throw new Error('Không đọc được video nguồn');
  const mw = media.width, mh = media.height;
  const gh = Math.max(16, Math.round((GW * mh) / mw));
  const sa = sourceTime(vc, vc.start), sb = sourceTime(vc, clipEnd(vc));
  const from = Math.min(sa, sb), to = Math.max(sa, sb);
  const canvas = document.createElement('canvas');
  const fd = faces ? await makeFaceFinder() : null;
  const fcv = fd ? document.createElement('canvas') : null;
  const fh = Math.max(16, Math.round((640 * mh) / mw));
  const out = []; let last = -1, nface = 0;
  await eachFrame(blob, { from, to, signal }, async (fr) => {
    const ts = fr.timestamp / 1e6;
    if (ts < from - 1e-3 || ts > to + 1e-3 || (last >= 0 && Math.abs(ts - last) < 1 / fps - 1e-3)) { fr.close(); return; }
    last = ts;
    await frameToCanvas(fr, GW, gh, canvas);
    let face = null;
    if (fd && out.length % 2 === 0) {
      try {
        await frameToCanvas(fr, 640, fh, fcv);
        face = await fd.find(fcv);
        if (face) nface++;
      } catch { /* bộ nhận diện lỗi → bỏ qua khung này */ }
    }
    fr.close();
    const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, GW, gh).data;
    const d = new Uint8Array(GW * gh);
    for (let i = 0, k = 0; k < d.length; i += 4, k++) d[k] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    out.push({ w: GW, h: gh, d, t: timelineTime(vc, ts) - vc.start, ts, face });
    onProgress?.(p0 + (p1 - p0) * Math.min(1, (ts - from) / Math.max(0.1, to - from)));
  });
  out.sort((a, b) => a.t - b.t);
  return { frames: out, mw, mh, nface, faceTried: !!fd, finder: fd?.name || null, srcFps: media.fps || 30 };
}

function checkClip(id) {
  const f = findClip(state.project, id);
  if (!f || f.clip.type !== 'video') { toast('Chọn một clip video', 'warn'); return null; }
  if (!runtime.get(f.clip.mediaId)?.blob) { toast('Không đọc được video nguồn', 'warn'); return null; }
  return f.clip;
}

const writeKeys = (clip, prop, pts, key, round = 2) => {
  clip.keyframes ||= {};
  clip.keyframes[prop] = pts.map((p) => ({ t: Math.max(0, +p.t.toFixed(3)), v: +p[key].toFixed(round), e: 'linear' }));
};

export const STAB_LEVELS = { light: { label: 'Cắt ít nhất', sigma: 0.35 }, medium: { label: 'Khuyên dùng', sigma: 0.9 }, strong: { label: 'Ổn định nhất', sigma: 1.8 }, tripod: { label: 'Cố định (như chân máy)', sigma: 8 } };

/** Ổn định hình cho clip video: ghi keyframe x/y (bù rung) và phóng to vừa đủ che viền */
export async function stabilizeClip(id, { level = 'medium', rotate = true, rollingShutter = false, readout = 0.5, jello = false, onProgress, signal } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const P = state.project, W = P.width, H = P.height;
  const { frames, mw, mh, srcFps } = await grabGrays(clip, { signal, onProgress, p1: 0.5 });
  if (frames.length < 4) { toast('Clip quá ngắn hoặc không đọc đủ khung hình để ổn định', 'warn'); return null; }
  const comp = stabilizePath(frames, STAB_LEVELS[level]?.sigma ?? 0.9, { signal, rotate, onProgress: (p) => onProgress?.(0.5 + 0.5 * p) });
  // pixel ảnh xám → pixel dự án
  const g0 = vgeo({ ...clip, keyframes: {} }, mw, mh, W, H, 0);
  const kx = g0.w / GW, ky = g0.h / frames[0].h;
  let ax = 0, ay = 0;
  const raw = comp.map((c) => { ax = Math.max(ax, Math.abs(c.x * kx)); ay = Math.max(ay, Math.abs(c.y * ky)); return { t: c.t, x: c.x * kx, y: c.y * ky }; });
  if (comp.used < comp.length * 0.3) { toast('Cảnh quá ít hoa văn (trời / tường phẳng) nên khó đo độ rung – thử cảnh có chi tiết rõ hơn', 'warn'); return null; }
  let zoom = Math.max(1 + (2 * ax) / g0.w, 1 + (2 * ay) / g0.h);
  // xoay: quay clip bù góc nghiêng, phóng thêm để góc khung không hở (cosφ + sinφ·tỉ lệ cạnh dài/ngắn)
  const rotDeg = comp.map((c) => (c.r * 180) / Math.PI);
  const maxRot = rotate ? Math.max(...rotDeg.map(Math.abs)) : 0;
  if (maxRot > 0.02) { const phi = (maxRot * Math.PI) / 180, ar = Math.max(g0.w / g0.h, g0.h / g0.w); zoom *= Math.cos(phi) + Math.sin(phi) * ar; }
  const baseX = (t) => propValue({ ...clip, keyframes: {} }, 'x', t), baseY = (t) => propValue({ ...clip, keyframes: {} }, 'y', t);
  const keys = rdp(raw, 0.35);
  writeKeys(clip, 'x', keys.map((k) => ({ t: k.t, x: baseX(0) + k.x })), 'x');
  writeKeys(clip, 'y', keys.map((k) => ({ t: k.t, y: baseY(0) + k.y })), 'y');
  let rotKeys = 0;
  if (maxRot > 0.02) {
    const base0 = propValue({ ...clip, keyframes: {} }, 'rotation', 0);
    const rk = rdp(comp.map((c, i) => ({ t: c.t, x: rotDeg[i], y: 0 })), 0.04);
    writeKeys(clip, 'rotation', rk.map((k) => ({ t: k.t, v: base0 + k.x })), 'v', 3);
    clip.stabRot = true; rotKeys = rk.length;
  } else if (clip.stabRot) { delete clip.keyframes.rotation; delete clip.stabRot; }
  clip.transform ||= {};
  const s0 = clip.stabZoom ? (clip.transform.scale ?? 1) / clip.stabZoom : (clip.transform.scale ?? 1); // chạy lại không nhân dồn
  clip.stabZoom = +zoom.toFixed(4);
  clip.transform.scale = +(s0 * zoom).toFixed(4);
  // bù rolling-shutter: hiệu ứng rsfix đứng ĐẦU chuỗi hiệu ứng, sx / sy là keyframe theo thời gian
  let rsKeys = 0;
  if (rollingShutter) {
    const rs = rollingShutterKeys(comp, frames, { readout, srcFps });
    const ts = rs.map((q) => Math.max(0, +q.t.toFixed(3)));
    clip.effects ||= [];
    let fx = clip.effects.find((e) => e.type === 'rsfix');
    if (!fx) { fx = newEffect('rsfix', EFFECTS.rsfix); clip.effects.unshift(fx); }
    fx.enabled = true; fx.params.sx = 0; fx.params.sy = 0; fx.keyframes ||= {};
    for (const [name, key] of [['sx', 'sx'], ['sy', 'sy']]) fx.keyframes[name] = simplifySeries(ts, rs.map((q) => q[key]), 0.03).map((k) => ({ t: k.t, v: +k.v.toFixed(3), e: 'linear' }));
    rsKeys = fx.keyframes.sx.length + fx.keyframes.sy.length; clip.stabRS = true;
  } else if (clip.stabRS) { clip.effects = (clip.effects || []).filter((e) => e.type !== 'rsfix'); delete clip.stabRS; }
  // bù rung thạch theo hàng (không tuyến tính): hiệu ứng jellofix, 6 hệ số sóng cos là keyframe theo thời gian; đứng sau rsfix (nếu có)
  let jelKeys = 0;
  if (jello) {
    const jk = estimateJello(frames, { signal });
    const ts = jk.map((q) => Math.max(0, +q.t.toFixed(3)));
    clip.effects ||= [];
    let fx = clip.effects.find((e) => e.type === 'jellofix');
    if (!fx) { fx = newEffect('jellofix', EFFECTS.jellofix); const at = clip.effects.findIndex((e) => e.type === 'rsfix'); clip.effects.splice(at >= 0 ? at + 1 : 0, 0, fx); }
    fx.enabled = true; fx.keyframes ||= {};
    for (const name of ['ax1', 'ax2', 'ax3', 'ay1', 'ay2', 'ay3']) { fx.params[name] = 0; const kind = name[1] === 'x' ? 'ax' : 'ay', idx = +name[2] - 1;
      fx.keyframes[name] = simplifySeries(ts, jk.map((q) => q[kind][idx]), 0.02).map((k) => ({ t: k.t, v: +k.v.toFixed(3), e: 'linear' })); jelKeys += fx.keyframes[name].length; }
    clip.stabJello = true;
  } else if (clip.stabJello) { clip.effects = (clip.effects || []).filter((e) => e.type !== 'jellofix'); delete clip.stabJello; }
  commit('Ổn định hình');
  select([clip.id]);
  const rms = Math.sqrt(raw.reduce((s, p) => s + p.x * p.x + p.y * p.y, 0) / raw.length);
  toast(`Đã ổn định: bù trung bình ${rms.toFixed(1)} px${maxRot > 0.02 ? `, xoay tối đa ${maxRot.toFixed(2)}°` : ''}, phóng ${((zoom - 1) * 100).toFixed(1)}% để che viền, ${keys.length + rotKeys} keyframe${rsKeys ? `, bù rolling-shutter ${rsKeys} keyframe` : ''}`, 'ok');
  onProgress?.(1);
  return { keys: keys.length, zoom, rms, maxRot, rotKeys, rsKeys, jelKeys };
}

/** Gỡ ổn định: xoá keyframe x/y và trả tỉ lệ phóng về như cũ */
export function removeStabilize(id) {
  const clip = checkClip(id); if (!clip) return;
  if (clip.keyframes) { delete clip.keyframes.x; delete clip.keyframes.y; if (clip.stabRot) delete clip.keyframes.rotation; }
  delete clip.stabRot;
  if (clip.stabRS) { clip.effects = (clip.effects || []).filter((e) => e.type !== 'rsfix'); delete clip.stabRS; }
  if (clip.stabJello) { clip.effects = (clip.effects || []).filter((e) => e.type !== 'jellofix'); delete clip.stabJello; }
  if (clip.stabZoom) { clip.transform.scale = +((clip.transform.scale ?? 1) / clip.stabZoom).toFixed(4); delete clip.stabZoom; }
  commit('Gỡ ổn định');
}

/** Tự động đổi khung: clip lấp đầy khung dự án (hiện tại) và đi theo chủ thể; ghi keyframe x/y */
export async function autoReframeClip(id, { follow = 0.6, faces = false, onProgress, signal } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const P = state.project, W = P.width, H = P.height;
  const { frames, mw, mh, nface, faceTried, finder } = await grabGrays(clip, { fps: 12, signal, onProgress, p1: 0.6, faces });
  if (faces && !faceTried) toast('Không nạp được bộ nhận diện khuôn mặt — đang dùng chuyển động / vùng nổi bật', 'warn', 5000);
  if (frames.length < 3) { toast('Clip quá ngắn hoặc không đọc đủ khung hình', 'warn'); return null; }
  const subj = subjectTrack(frames, { signal, onProgress: (p) => onProgress?.(0.6 + 0.4 * p) });
  if (clip.fit === 'contain' || clip.fit === 'none') clip.fit = 'cover';
  const base = { ...clip, keyframes: {} };
  const g = vgeo(base, mw, mh, W, H, 0);
  const rangeX = Math.max(0, (g.w - W) / 2), rangeY = Math.max(0, (g.h - H) / 2);
  const toX = subj.map((s) => -g.fx * (((s.u - g.cr.left) / g.kw) - 0.5) * g.w);
  const toY = subj.map((s) => -g.fy * (((s.v - g.cr.top) / g.kh) - 0.5) * g.h);
  const dt = frames.length > 1 ? (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1) : 0.08;
  const sigma = Math.max(0.5, (0.35 + 0.9 * (1 - follow)) / Math.max(1e-3, dt));
  const cl = (v, r) => Math.max(-r, Math.min(r, v));
  const cxv = virtualCamera(toX, 0.1 * W, sigma), cyv = virtualCamera(toY, 0.1 * H, sigma);
  const pts = subj.map((s, i) => ({ t: s.t, x: cl(cxv[i], rangeX), y: cl(cyv[i], rangeY) }));
  const keys = rdp(pts, 1.0);
  writeKeys(clip, 'x', keys, 'x'); writeKeys(clip, 'y', keys, 'y');
  commit('Tự động đổi khung');
  select([clip.id]);
  const moved = Math.max(...pts.map((p) => Math.abs(p.x)), 0);
  toast(rangeX < 2 && rangeY < 2
    ? 'Khung video đã vừa với dự án nên không có chỗ để dịch – hãy đổi tỉ lệ khung (vd 9:16) hoặc phóng to clip rồi chạy lại'
    : `Đã đổi khung theo chủ thể: ${keys.length} keyframe, dịch tối đa ${Math.round(moved)} px`, rangeX < 2 && rangeY < 2 ? 'warn' : 'ok');
  onProgress?.(1);
  return { keys: keys.length, rangeX, rangeY, faces: faceTried ? nface : null, finder };
}
