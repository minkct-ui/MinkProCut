// Làm mượt slow-motion (nội suy khung): khi clip chạy chậm, giữa hai khung nguồn liên tiếp A → B sinh khung trung gian tại vị trí f ∈ (0,1).
//  • "Pha khung" (blend): trộn A và B theo f — rẻ, hơi bóng mờ ở vật chuyển động nhanh.
//  • "Theo chuyển động" (flow): ước lượng chuyển động A → B theo khối (lưới 32×18, khớp khối SAD trên ảnh xám nhỏ), rồi trong shader kéo A tiến f·F và B lùi (1−f)·F
//    trước khi trộn → vật chuyển động được đặt đúng chỗ thay vì bóng mờ. Khối khớp kém (che khuất, nhiễu) tự rơi về pha khung thường.
//  • Chuyển cảnh cứng (cắt) giữa A và B được phát hiện (sai số còn lại sau khi khớp khối vẫn lớn: không khối nào khớp nổi) → không nội suy, giữ khung A.
// Lõi dưới đây thuần tuý (kiểm thử được); phần đọc điểm ảnh từ khung (RGBA đã chép / VideoFrame) ở cuối file.
import { frameToCanvas } from '../media/decoder.js';

export const FLOW_W = 128, FLOW_H = 72;  // kích thước ảnh xám dùng để ước lượng chuyển động
export const FLOW_BS = 4;                // cạnh khối (pixel ảnh xám) → lưới 32×18

/**
 * Ước lượng chuyển động A → B theo khối. a, b: Uint8Array xám (w×h). Trả về
 *  { gx, gy, vx, vy (pixel ảnh xám, Float32Array gx·gy), conf (0..1), mad (độ lệch trung bình A↔B), cut (bool) }
 * Quy ước: nội dung tại p trong A xuất hiện tại p + v trong B.
 */
export function blockFlow(a, b, w, h, { bs = FLOW_BS, R = 14, cutResidual = 22 } = {}) {
  const gx = Math.floor(w / bs), gy = Math.floor(h / bs);
  const vx = new Float32Array(gx * gy), vy = new Float32Array(gx * gy), conf = new Float32Array(gx * gy), valid = new Uint8Array(gx * gy), fit = new Float32Array(gx * gy);
  let tot = 0;
  for (let i = 0; i < w * h; i++) tot += Math.abs(a[i] - b[i]);
  const mad = tot / (w * h);
  let resid = 0; // sai số còn lại (mỗi pixel) SAU khi khớp khối tốt nhất, trung bình các khối: cắt cảnh → không khối nào khớp nổi
  for (let by = 0; by < gy; by++) for (let bx = 0; bx < gx; bx++) {
    const x0 = bx * bs, y0 = by * bs;
    let best = Infinity, bvx = 0, bvy = 0, bsad = 0, zero = 0, sum = 0, cnt = 0, texv = 0;
    // độ lệch chuẩn của khối trong A: khối phẳng thì không tin
    let s1 = 0, s2 = 0; for (let y = 0; y < bs; y++) for (let x = 0; x < bs; x++) { const v = a[(y0 + y) * w + x0 + x]; s1 += v; s2 += v * v; }
    texv = s2 / (bs * bs) - (s1 / (bs * bs)) ** 2;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const sx0 = x0 + dx, sy0 = y0 + dy;
      if (sx0 < 0 || sy0 < 0 || sx0 + bs > w || sy0 + bs > h) continue;
      let sad = 0;
      for (let y = 0; y < bs; y++) { const ra = (y0 + y) * w + x0, rb = (sy0 + y) * w + sx0; for (let x = 0; x < bs; x++) sad += Math.abs(a[ra + x] - b[rb + x]); }
      sum += sad; cnt++;
      if (dx === 0 && dy === 0) zero = sad;
      // ưu tiên vector nhỏ khi ngang bằng (tránh nhảy lung tung trên vùng ít hoa văn)
      const e = sad + 0.6 * (Math.abs(dx) + Math.abs(dy));
      if (e < best) { best = e; bvx = dx; bvy = dy; bsad = sad; }
    }
    resid += best / (bs * bs);
    const k = by * gx + bx;
    // khớp tốt = đáy rõ so với trung bình, và có hoa văn; không hơn hẳn vị trí 0 thì giữ 0
    const ok = texv > 30 && cnt > 0 && best < 0.55 * (sum / cnt) && best / (bs * bs) < 14;
    valid[k] = ok ? 1 : 0;
    // độ khớp tuyệt đối của vector được dùng (1 = giống hệt, 0 = lệch ≥ 25 mức xám mỗi điểm): shader dùng để quyết định có nên tin việc trộn hai khung đã dịch
    fit[k] = 1 - Math.min(1, (ok && best < zero * 0.85 ? bsad : zero) / (bs * bs) / 25);
    if (ok && best < zero * 0.85) {
      // tinh chỉnh dưới pixel: parabol qua SAD của 3 điểm quanh đáy theo từng trục (ảnh xám nhỏ → 1 pixel = nhiều pixel thật, vector nguyên bị giật bậc)
      const sadAt = (dx, dy) => { const sx0 = x0 + dx, sy0 = y0 + dy; if (sx0 < 0 || sy0 < 0 || sx0 + bs > w || sy0 + bs > h) return Infinity; let q = 0;
        for (let y = 0; y < bs; y++) { const ra = (y0 + y) * w + x0, rb = (sy0 + y) * w + sx0; for (let x = 0; x < bs; x++) q += Math.abs(a[ra + x] - b[rb + x]); } return q; };
      const sub = (l, c, r) => { if (!isFinite(l) || !isFinite(r)) return 0; const den = l - 2 * c + r; return den > 1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * den))) : 0; };
      vx[k] = bvx + sub(sadAt(bvx - 1, bvy), bsad, sadAt(bvx + 1, bvy)); vy[k] = bvy + sub(sadAt(bvx, bvy - 1), bsad, sadAt(bvx, bvy + 1));
      conf[k] = Math.min(1, 1 - best / (0.55 * (sum / cnt)));
    }
    else { vx[k] = 0; vy[k] = 0; conf[k] = ok ? 0.5 : 0; }
  }
  resid /= gx * gy;
  if (resid > cutResidual) return { gx, gy, vx: new Float32Array(gx * gy), vy: new Float32Array(gx * gy), conf: new Float32Array(gx * gy), mad, resid, cut: true };
  // khối phẳng (không đo được) mượn vector của các khối đo được trong bán kính 3 khối (trung vị) — ruột một vật đơn sắc đi theo viền của nó
  for (let pass = 0; pass < 2; pass++) {
    const add = [];
    for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++) {
      if (valid[y * gx + x]) continue;
      const xs = [], ys = [];
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= gx || yy >= gy || !valid[yy * gx + xx]) continue; xs.push(vx[yy * gx + xx]); ys.push(vy[yy * gx + xx]); }
      if (xs.length >= 3) { xs.sort((p, q) => p - q); ys.sort((p, q) => p - q); add.push([y * gx + x, xs[xs.length >> 1], ys[ys.length >> 1]]); }
    }
    for (const [k, ax, ay] of add) { vx[k] = ax; vy[k] = ay; valid[k] = 1; conf[k] = 0.3; fit[k] = 0.6; }
  }
  // làm mượt trung vị 3×3 để loại vector lạc
  const med = (arr, x, y) => { const v = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = Math.min(gx - 1, Math.max(0, x + i)), yy = Math.min(gy - 1, Math.max(0, y + j)); v.push(arr[yy * gx + xx]); } v.sort((p, q) => p - q); return v[4]; };
  const mx = new Float32Array(vx.length), my = new Float32Array(vy.length);
  for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++) { mx[y * gx + x] = med(vx, x, y); my[y * gx + x] = med(vy, x, y); }
  return { gx, gy, vx: mx, vy: my, conf, fit, mad, resid, cut: false };
}

/**
 * Tham chiếu CPU cho khung trung gian (kiểm thử shader): với mỗi pixel, kéo A tiến f·F và B lùi (1−f)·F rồi trộn.
 * a, b: Uint8Array xám w×h; flow từ blockFlow trên ảnh CÙNG kích thước (pixel của chính ảnh này). Trả về Uint8Array xám.
 */
export function interpolateGray(a, b, w, h, flow, f, bs = FLOW_BS) {
  const out = new Uint8Array(w * h);
  const samp = (img, x, y) => { x = Math.min(w - 1, Math.max(0, x)); y = Math.min(h - 1, Math.max(0, y)); const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (img[y0 * w + x0] * (1 - fx) + img[y0 * w + x1] * fx) * (1 - fy) + (img[y1 * w + x0] * (1 - fx) + img[y1 * w + x1] * fx) * fy; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = Math.min(flow.gy - 1, Math.floor(y / bs)) * flow.gx + Math.min(flow.gx - 1, Math.floor(x / bs));
    const vx = flow.vx[k], vy = flow.vy[k];
    out[y * w + x] = Math.round(samp(a, x - f * vx, y - f * vy) * (1 - f) + samp(b, x + (1 - f) * vx, y + (1 - f) * vy) * f);
  }
  return out;
}

/** Vị trí giữa hai khung nguồn: f = (t − tA)/(tB − tA) ∈ [0,1]; khoảng cách khung bất thường (> maxGap lần) → 0 (không nội suy) */
export function mixFactor(t, tA, tB, maxGapSec = 0.2) {
  const gap = tB - tA;
  if (!(gap > 1e-6) || gap > maxGapSec) return 0;
  return Math.max(0, Math.min(1, (t - tA) / gap));
}

// ---------------- đọc ảnh xám nhỏ từ khung ----------------
let _cv = null;
/** entry: { data: Uint8Array RGBA, w, h } (khung đã chép khi xuất) hoặc VideoFrame. Trả về Uint8Array xám FLOW_W×FLOW_H */
export async function grayOf(entry, tw = FLOW_W, th = FLOW_H) {
  const out = new Uint8Array(tw * th);
  if (entry?.data) { // RGBA: lấy trung bình hộp theo ô
    const { data, w, h } = entry;
    for (let y = 0; y < th; y++) {
      const y0 = Math.floor((y * h) / th), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / th));
      for (let x = 0; x < tw; x++) {
        const x0 = Math.floor((x * w) / tw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / tw));
        let s = 0, n = 0; const sy = Math.max(1, (y1 - y0) >> 1), sx = Math.max(1, (x1 - x0) >> 1);
        for (let yy = y0; yy < y1; yy += sy) for (let xx = x0; xx < x1; xx += sx) { const i = (yy * w + xx) * 4; s += data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29; n++; }
        out[y * tw + x] = (s / n) >> 8;
      }
    }
    return out;
  }
  _cv ||= document.createElement('canvas');
  await frameToCanvas(entry, tw, th, _cv);
  const px = _cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, tw, th).data;
  for (let i = 0, k = 0; k < out.length; i += 4, k++) out[k] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
  return out;
}

/** Gói vector cho shader: texture RGBA32F gx×gy (hàng 0 ở TRÊN ảnh), R,G = vx / vy CHUẨN HOÁ (phần của bề rộng / chiều cao ảnh), B = độ khớp 0..1 (`fit`) */
export function packFlow(flow, w = FLOW_W, h = FLOW_H) {
  const arr = new Float32Array(flow.gx * flow.gy * 4);
  for (let k = 0; k < flow.gx * flow.gy; k++) { arr[4 * k] = flow.vx[k] / w; arr[4 * k + 1] = flow.vy[k] / h; arr[4 * k + 2] = flow.fit ? flow.fit[k] : 1; arr[4 * k + 3] = 1; } // alpha = 1: bối cảnh WebGL bật nhân trước alpha khi tải texture, alpha 0 sẽ xoá sạch RGB
  return { arr, gx: flow.gx, gy: flow.gy };
}
