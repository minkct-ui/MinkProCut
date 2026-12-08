// Bù rung "thạch" (jello) của rolling-shutter: cảm biến đọc từng hàng nên khi máy rung nhanh, mỗi dải hàng bị lệch KHÁC nhau trong cùng một khung
// (không còn là phép xiên tuyến tính mà `rsfix` bù được). Cách ước lượng:
//   1. Với mỗi cặp khung liên tiếp, đo dịch chuyển của từng dải ngang (B dải) bằng blockFlow (trung vị các khối khớp tốt trong dải).
//   2. d[i][b] = W(i,b) − W(i−1,b) (W = lệch của dải b trong khung i so với trung bình khung) + dịch chuyển chung (cùng cho mọi dải).
//      Trừ trung bình theo dải để bỏ dịch chuyển chung → r[i][b] = W(i,b) − W(i−1,b).
//   3. W(i,b) = α·W(i−1,b) + r[i][b] (tích phân có rò, α = 0,7: thạch thật rung nhanh hơn tốc độ khung nên gần như độc lập giữa các khung; α lớn hơn thì trôi và nhiễu cộng dồn): giữ phần lắc nhanh, bỏ phần trôi chậm.
//   4. Chiếu W(i,·) lên cos(kπs), k = 1..3 (s = vị trí hàng 0..1 từ trên xuống) → 3 hệ số ngang + 3 hệ số dọc (đúng 6 tham số của hiệu ứng `jellofix`).
// Phép xiên tuyến tính thuần (máy lia đều) cho r = 0 nên không bị tính nhầm là thạch: đó là việc của `rsfix`.
import { blockFlow } from './interp.js';

export const JELLO_BANDS = 8, JELLO_HARM = 3;

/** Thu nhỏ ảnh xám theo hệ số nguyên (trung bình hộp) */
export function downGray(d, w, h, k) {
  if (k <= 1) return { d, w, h };
  const nw = Math.floor(w / k), nh = Math.floor(h / k), o = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += d[(y * k + j) * w + x * k + i]; o[y * nw + x] = (s / (k * k)) | 0; }
  return { d: o, w: nw, h: nh };
}

const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

/** Dịch chuyển từng dải (đơn vị: phần của bề rộng / chiều cao) giữa hai ảnh xám cùng cỡ. NaN: dải không đo được (phẳng) */
export function bandMotion(a, b, w, h, { bands = JELLO_BANDS, R = 8 } = {}) {
  const fl = blockFlow(a, b, w, h, { R, cutResidual: 1e9 });
  const dx = new Array(bands).fill(NaN), dy = new Array(bands).fill(NaN), n = new Array(bands).fill(0);
  const per = fl.gy / bands;
  for (let bd = 0; bd < bands; bd++) {
    const xs = [], ys = [];
    for (let by = Math.floor(bd * per); by < Math.floor((bd + 1) * per); by++) for (let bx = 0; bx < fl.gx; bx++) {
      const k = by * fl.gx + bx; if (fl.conf[k] > 0.3 && fl.fit[k] > 0.4) { xs.push(fl.vx[k]); ys.push(fl.vy[k]); }
    }
    n[bd] = xs.length;
    if (xs.length >= 4) { dx[bd] = med(xs) / w; dy[bd] = med(ys) / h; }
  }
  return { dx, dy, n };
}

/** Chiếu W (B giá trị, dải đặt ở tâm s=(b+½)/B) lên cos(kπs), k=1..H */
export function projectCos(W, H = JELLO_HARM) {
  const B = W.length, a = new Array(H).fill(0);
  for (let k = 1; k <= H; k++) { let s = 0; for (let b = 0; b < B; b++) s += W[b] * Math.cos(k * Math.PI * (b + 0.5) / B); a[k - 1] = (2 / B) * s; }
  return a;
}
/** Giá trị ngược lại: Σ a_k cos(kπs) */
export const evalCos = (a, s) => a.reduce((acc, c, i) => acc + c * Math.cos((i + 1) * Math.PI * s), 0);

/**
 * frames: [{ t, d (Uint8Array xám), w, h }] — d có thể rộng hơn 160 (tự thu nhỏ). Trả về [{ t, ax:[3], ay:[3] }] theo % bề rộng / chiều cao (khớp tham số `jellofix`).
 * onProgress(p) tuỳ chọn.
 */
export function jelloKeys(frames, { leak = 0.7, maxPct = 8, onProgress, signal } = {}) {
  const n = frames.length, B = JELLO_BANDS;
  const out = [];
  let Wx = new Array(B).fill(0), Wy = new Array(B).fill(0), prev = null;
  const k = frames[0] && frames[0].w > 200 ? Math.round(frames[0].w / 160) : 1;
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const g = downGray(frames[i].d, frames[i].w, frames[i].h, k);
    if (prev) {
      const m = bandMotion(prev.d, g.d, g.w, g.h);
      const good = (arr) => arr.filter((v) => !isNaN(v));
      const gx = good(m.dx), gy = good(m.dy);
      if (gx.length >= B / 2) {
        const mx = gx.reduce((s, v) => s + v, 0) / gx.length, my = gy.reduce((s, v) => s + v, 0) / gy.length;
        for (let b = 0; b < B; b++) {
          // dải không đo được: coi như không có lệch riêng (r = 0)
          const rx = isNaN(m.dx[b]) ? 0 : m.dx[b] - mx, ry = isNaN(m.dy[b]) ? 0 : m.dy[b] - my;
          Wx[b] = leak * Wx[b] + rx; Wy[b] = leak * Wy[b] + ry;
        }
      } else { Wx = Wx.map((v) => v * leak); Wy = Wy.map((v) => v * leak); }
    }
    prev = g;
    const cl = (v) => Math.max(-maxPct, Math.min(maxPct, v));
    out.push({ t: frames[i].t, ax: projectCos(Wx).map((v) => cl(v * 100)), ay: projectCos(Wy).map((v) => cl(v * 100)) });
    onProgress?.((i + 1) / n);
  }
  return out;
}
