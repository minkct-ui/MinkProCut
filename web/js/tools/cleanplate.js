// Xoá vật thể ổn định theo thời gian: lấy NỀN THẬT từ các khung khác (trước và sau) ở đúng chỗ mà vật đã đi qua, chỉ phần chưa bao giờ lộ nền
// mới gọi AI. Hợp với máy quay đứng yên (hoặc gần yên) và vật di chuyển: kết quả là điểm ảnh thật nên không nhấp nháy, và nhanh hơn nhiều
// vì phần lớn khung không cần chạy mô hình. Máy quay di chuyển / cảnh đổi: khung “cho” bị loại nhờ phép so vành đai quanh mặt nạ
// (sai khác quá ngưỡng → không dùng) → tự rơi về AI như trước.
// Hàm thuần trên mảng (không đụng DOM) để kiểm thử được.

/** Nở mặt nạ nhị phân (1 = vùng) thêm r điểm ảnh theo hình vuông (lọc max tách hai chiều) */
export function dilateBits(m, w, h, r) {
  if (r <= 0) return m.slice();
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { // ngang: đếm số điểm 1 trong cửa sổ trượt
    const row = y * w; let n = 0;
    for (let x = 0; x < Math.min(w, r); x++) n += m[row + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) n += m[row + x + r];
      if (x - r - 1 >= 0) n -= m[row + x - r - 1];
      tmp[row + x] = n > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) { // dọc
    let n = 0;
    for (let y = 0; y < Math.min(h, r); y++) n += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      if (y + r < h) n += tmp[(y + r) * w + x];
      if (y - r - 1 >= 0) n -= tmp[(y - r - 1) * w + x];
      out[y * w + x] = n > 0 ? 1 : 0;
    }
  }
  return out;
}

/** Vành đai quanh mặt nạ (nở thêm `r` trừ chính mặt nạ) — dùng để so khung hiện tại với khung “cho” */
export function ringOf(mask, w, h, r) {
  const d = dilateBits(mask, w, h, r);
  for (let i = 0; i < d.length; i++) if (mask[i]) d[i] = 0;
  return d;
}

/** Sai khác trung bình (0..255, theo độ sáng) giữa hai ảnh RGBA trên các điểm của vành đai mà khung cho không bị che. null = không đủ điểm để so */
export function ringDiff(a, b, ring, bMask, step = 2) {
  let s = 0, n = 0;
  for (let i = 0; i < ring.length; i += step) {
    if (!ring[i] || bMask[i]) continue;
    const k = i * 4;
    s += Math.abs((a[k] * 2 + a[k + 1] * 5 + a[k + 2]) - (b[k] * 2 + b[k + 1] * 5 + b[k + 2])) / 8; n++;
  }
  return n < 16 ? null : s / n;
}

/**
 * Điền vùng mặt nạ của khung hiện tại bằng điểm ảnh thật của các khung cho.
 * cur: RGBA (Uint8ClampedArray w×h×4) · mask: Uint8Array (1 = cần xoá, đã nở) · donors: [{ img, mask, dist }] (sẽ xét theo |dist| tăng dần)
 * opts: { ring (bán kính vành đai, mặc định 10), maxDiff (ngưỡng sai khác vành đai, mặc định 12), maxDonors (mặc định 48) }
 * → { out (RGBA mới), remain (Uint8Array: 1 = vẫn còn lỗ, cần AI), holes, filled, used (số khung cho đã dùng), rejected (số khung bị loại) }
 */
export function temporalFill(cur, mask, w, h, donors, opts = {}) {
  const out = new Uint8ClampedArray(cur);
  const remain = mask.slice();
  let holes = 0; for (let i = 0; i < mask.length; i++) holes += mask[i];
  if (!holes) return { out, remain, holes: 0, filled: 0, used: 0, rejected: 0 };
  const ring = ringOf(mask, w, h, opts.ring ?? 10), maxDiff = opts.maxDiff ?? 12, maxDonors = opts.maxDonors ?? 48;
  const list = donors.filter((d) => d && d.img && d.mask).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist));
  let left = holes, used = 0, rejected = 0, checked = 0;
  for (const d of list) {
    if (!left || checked >= maxDonors) break;
    checked++;
    const diff = ringDiff(cur, d.img, ring, d.mask);
    if (diff == null || diff > maxDiff) { rejected++; continue; }
    let got = 0;
    for (let i = 0; i < remain.length; i++) {
      if (!remain[i] || d.mask[i]) continue;
      const k = i * 4;
      out[k] = d.img[k]; out[k + 1] = d.img[k + 1]; out[k + 2] = d.img[k + 2];
      remain[i] = 0; got++;
    }
    if (got) { used++; left -= got; }
  }
  return { out, remain, holes, filled: holes - left, used, rejected };
}

/** Khung nào trong tổng `total` khung được giữ lại làm khung cho, sao cho bộ nhớ ≤ budget (byte) với mỗi khung tốn `bytesPer` */
export function donorStep(total, bytesPer, budget = 384 * 1048576) {
  const k = Math.max(2, Math.floor(budget / Math.max(1, bytesPer)));
  return Math.max(1, Math.ceil(total / k));
}

/** Lấp vài điểm lỗ nhỏ còn sót (≤ vài chục điểm) bằng trung bình các điểm lân cận đã có — khỏi gọi AI chỉ vì vài điểm. Sửa tại chỗ; → số điểm còn lại */
export function fillSmallHoles(img, remain, w, h, passes = 12) {
  let left = 0; for (let i = 0; i < remain.length; i++) left += remain[i];
  for (let p = 0; p < passes && left; p++) {
    const done = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!remain[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx; if (remain[j]) continue;
        r += img[j * 4]; g += img[j * 4 + 1]; b += img[j * 4 + 2]; n++;
      }
      if (n) done.push([i, r / n, g / n, b / n]);
    }
    for (const [i, r, g, b] of done) { img[i * 4] = r; img[i * 4 + 1] = g; img[i * 4 + 2] = b; remain[i] = 0; left--; }
    if (!done.length) break;
  }
  return left;
}
