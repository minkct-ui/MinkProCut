// Đường viền mặt nạ vẽ tay: đa giác khép kín, tuỳ chọn bo cong bằng spline Catmull-Rom → Bezier (curve 0 = cạnh thẳng, 1 = cong mượt)
/** Vẽ đường viền khép kín của các điểm (toạ độ 0..1) lên Canvas2D context g kích thước w×h (chưa fill / stroke) */
export function traceMask(g, pts, w, h, curve = 0) {
  const n = pts.length;
  if (!n) return;
  g.moveTo(pts[0][0] * w, pts[0][1] * h);
  if (!curve || n < 3) {
    for (let i = 1; i < n; i++) g.lineTo(pts[i][0] * w, pts[i][1] * h);
    g.closePath();
    return;
  }
  const k = curve / 6;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    g.bezierCurveTo(
      (p1[0] + (p2[0] - p0[0]) * k) * w, (p1[1] + (p2[1] - p0[1]) * k) * h,
      (p2[0] - (p3[0] - p1[0]) * k) * w, (p2[1] - (p3[1] - p1[1]) * k) * h,
      p2[0] * w, p2[1] * h);
  }
  g.closePath();
}
