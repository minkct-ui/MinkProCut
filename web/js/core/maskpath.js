// Đường viền mặt nạ vẽ tay: đa giác khép kín.
// Điểm: [x, y] (toạ độ 0..1, y xuống) hoặc [x, y, ix, iy, ox, oy] — thêm tay cầm Bezier RIÊNG của điểm đó
//   (ix, iy = vector từ điểm tới tay cầm VÀO, hướng về điểm trước; ox, oy = vector tới tay cầm RA, hướng về điểm sau; cùng đơn vị 0..1).
// Điểm không có tay cầm riêng: cạnh thẳng, hoặc cong tự động (spline Catmull-Rom → Bezier) theo `curve` toàn mặt nạ (0 = thẳng, 1 = cong mượt).
// Keyframe điểm: mask.pointKeys = [{ t, points }] (t theo giây của clip, cùng số điểm) → nội suy tuyến tính toạ độ + tay cầm.

export const hasHandles = (p) => p.length >= 6;

/** Tay cầm RA / VÀO (vector) của điểm i: riêng nếu có, không thì theo `curve` tự động (có thể là [0,0]) */
export function handlesOf(pts, i, curve = 0) {
  const n = pts.length, k = curve / 6;
  const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
  if (hasHandles(p1)) return { inn: [p1[2], p1[3]], out: [p1[4], p1[5]], explicit: true };
  if (!k) return { inn: [0, 0], out: [0, 0], explicit: false };
  const dx = (p2[0] - p0[0]) * k, dy = (p2[1] - p0[1]) * k;
  return { inn: [-dx, -dy], out: [dx, dy], explicit: false };
}

/** Vẽ đường viền khép kín của các điểm (toạ độ 0..1) lên Canvas2D context g kích thước w×h (chưa fill / stroke) */
export function traceMask(g, pts, w, h, curve = 0) {
  const n = pts.length;
  if (!n) return;
  g.moveTo(pts[0][0] * w, pts[0][1] * h);
  const any = n >= 3 && (curve || pts.some(hasHandles));
  if (!any) {
    for (let i = 1; i < n; i++) g.lineTo(pts[i][0] * w, pts[i][1] * h);
    g.closePath();
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], ha = handlesOf(pts, i, curve), hb = handlesOf(pts, (i + 1) % n, curve);
    g.bezierCurveTo((a[0] + ha.out[0]) * w, (a[1] + ha.out[1]) * h, (b[0] + hb.inn[0]) * w, (b[1] + hb.inn[1]) * h, b[0] * w, b[1] * h);
  }
  g.closePath();
}

const lerp = (a, b, f) => a + (b - a) * f;
/** Nội suy hai điểm (tay cầm thiếu coi như 0) */
export function lerpPoint(a, b, f) {
  const out = [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
  if (hasHandles(a) || hasHandles(b)) for (let k = 2; k < 6; k++) out.push(lerp(a[k] ?? 0, b[k] ?? 0, f));
  return out;
}

/** Danh sách điểm tại thời điểm local (giây của clip): có keyframe điểm thì nội suy, không thì mask.points. Luôn trả về bản sao */
export function maskPointsAt(mk, local) {
  const ks = mk?.pointKeys;
  if (!ks?.length) return (mk?.points || []).map((p) => p.slice());
  if (local <= ks[0].t || ks.length === 1) return ks[0].points.map((p) => p.slice());
  const last = ks[ks.length - 1];
  if (local >= last.t) return last.points.map((p) => p.slice());
  let i = 0; while (i < ks.length - 2 && local >= ks[i + 1].t) i++;
  const a = ks[i], b = ks[i + 1], f = (local - a.t) / Math.max(1e-9, b.t - a.t);
  const n = Math.min(a.points.length, b.points.length);
  const out = []; for (let j = 0; j < n; j++) out.push(lerpPoint(a.points[j], b.points[j], f));
  return out;
}

/** Ghi (hoặc thay) keyframe điểm tại thời điểm t (gộp nếu cách keyframe có sẵn < 0.02 s); giữ mask.points = keyframe đầu để các chỗ cần "đủ điểm" vẫn đúng */
export function upsertPointKey(mk, t, points) {
  const ks = mk.pointKeys ||= [];
  const snap = points.map((p) => p.slice());
  const hit = ks.find((k) => Math.abs(k.t - t) < 0.02);
  if (hit) hit.points = snap; else { ks.push({ t: +t.toFixed(3), points: snap }); ks.sort((a, b) => a.t - b.t); }
  mk.points = ks[0].points.map((p) => p.slice());
}

/** Xoá keyframe điểm tại chỉ số i; còn 0 keyframe thì tắt hoạt hoạ (điểm giữ như keyframe vừa xoá) */
export function removePointKey(mk, i) {
  const ks = mk.pointKeys; if (!ks?.[i]) return;
  const gone = ks.splice(i, 1)[0];
  if (!ks.length) { delete mk.pointKeys; mk.points = gone.points.map((p) => p.slice()); } else mk.points = ks[0].points.map((p) => p.slice());
}

/** Chèn điểm vào vị trí `at` ở MỌI keyframe (keyframe khác lấy trung điểm hai điểm kề), `pt` dùng cho keyframe `cur` */
export function insertPointAll(mk, at, pt, cur) {
  for (const k of mk.pointKeys || []) {
    if (k === cur) { k.points.splice(at, 0, pt.slice()); continue; }
    const a = k.points[(at - 1 + k.points.length) % k.points.length], b = k.points[at % k.points.length];
    k.points.splice(at, 0, a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : pt.slice(0, 2));
  }
}
/** Xoá điểm i ở mọi keyframe */
export function removePointAll(mk, i) { for (const k of mk.pointKeys || []) k.points.splice(i, 1); }
