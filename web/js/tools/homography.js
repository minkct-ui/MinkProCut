// Phép biến đổi phối cảnh (homography) cho bám phối cảnh: tìm H từ ≥ 4 cặp điểm và tách thành các tham số mà clip + hiệu ứng `perspwarp` dựng lại được.
// Toạ độ: trục y hướng XUỐNG (như ảnh), gốc đặt ở tâm clip lúc bắt đầu. H = [[a b tx],[c d ty],[gx gy 1]] chuẩn hoá h33 = 1.

/** Giải hệ tuyến tính n×n (khử Gauss, chọn trụ); trả về null nếu suy biến */
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}

/** src, dst: [[x,y],…] (≥ 4 cặp). Bình phương tối thiểu (phương trình chuẩn) cho 8 ẩn. Trả về H dạng [h11,h12,h13,h21,h22,h23,h31,h32] hoặc null */
export function solveHomography(src, dst) {
  const rows = [], rhs = [];
  for (let i = 0; i < src.length; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.push(u);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.push(v);
  }
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0)), Atb = new Array(8).fill(0);
  for (let r = 0; r < rows.length; r++) for (let i = 0; i < 8; i++) { Atb[i] += rows[r][i] * rhs[r]; for (let j = 0; j < 8; j++) AtA[i][j] += rows[r][i] * rows[r][j]; }
  return solve(AtA, Atb);
}

export function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + 1;
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/**
 * Tách H thành: tịnh tiến (tx, ty = ảnh của gốc), xoay θ (rad, + = theo chiều kim đồng hồ trên ảnh), phóng s, co giãn bất đẳng hướng a (N = [[eᵃ, b],[0, e⁻ᵃ]]),
 * xiên b, và hệ số phối cảnh h = (hx, hy) sao cho:  H(p) = t + F(sR·p)  với  F(q) = N⁻¹q / (1 − hN⁻¹… ) tức hiệu ứng lấy mẫu  p = N·q / (1 + h·q).
 * (Thứ tự dựng: clip xoay + phóng + dời tới t, SAU ĐÓ hiệu ứng làm méo quanh tâm t.) Trả về null nếu H không khả nghịch / làm lật ảnh.
 */
export function decomposeHomography(H) {
  const gx = H[6], gy = H[7], tx = H[2], ty = H[5];
  // B = A − t·gᵀ  (A = khối 2×2 trên của H)
  const B11 = H[0] - tx * gx, B12 = H[1] - tx * gy, B21 = H[3] - ty * gx, B22 = H[4] - ty * gy;
  const det = B11 * B22 - B12 * B21;
  if (!(det > 1e-9)) return null;
  const s = Math.sqrt(det);
  const m2 = Math.hypot(B21, B22);            // = s·eᵃ
  const theta = Math.atan2(B21, B22);
  const ea = m2 / s, a = Math.log(ea);
  const sn = Math.sin(theta), c = Math.cos(theta);
  const b = -(sn * B11 + c * B12) / s;
  // h = −g · B⁻¹
  const inv11 = B22 / det, inv12 = -B12 / det, inv21 = -B21 / det, inv22 = B11 / det;
  const hx = -(gx * inv11 + gy * inv21), hy = -(gx * inv12 + gy * inv22);
  return { tx, ty, theta, s, a, b, hx, hy };
}

/** Dựng lại H từ phần tách (kiểm thử vòng tròn / dự đoán): H(p) = t + F(sR·p) với F = hiệu ứng ngược của lấy mẫu p = N q /(1 + h·q) */
export function composeHomography({ tx, ty, theta, s, a, b, hx, hy }) {
  const c = Math.cos(theta) * s, sn = Math.sin(theta) * s;
  // N⁻¹ = [[e⁻ᵃ, −b],[0, eᵃ]];  Ĥ = [[N⁻¹·sR, 0],[−h·N⁻¹·sR, 1]]
  const ea = Math.exp(a), eia = Math.exp(-a);
  const n11 = eia, n12 = -b, n21 = 0, n22 = ea;
  const B11 = n11 * c + n12 * sn, B12 = n11 * -sn + n12 * c, B21 = n21 * c + n22 * sn, B22 = n21 * -sn + n22 * c;
  const gx = -(hx * B11 + hy * B21), gy = -(hx * B12 + hy * B22);
  // H = T(t)·Ĥ → [[B + t·gᵀ, t],[g, 1]]
  return [B11 + tx * gx, B12 + tx * gy, tx, B21 + ty * gx, B22 + ty * gy, ty, gx, gy];
}
