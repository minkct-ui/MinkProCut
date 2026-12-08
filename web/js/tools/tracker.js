// Bám vật thể: chữ / nhãn dán / ảnh đặt trên video sẽ đi theo một điểm của video bên dưới.
// Cách làm (không dùng AI): giải mã video thành ảnh xám nhỏ (320 px), lấy mẫu (patch) quanh điểm bắt đầu rồi
// tìm vị trí khớp nhất ở mỗi khung kế tiếp bằng tương quan chuẩn hoá (NCC), cho kết quả dưới điểm ảnh (parabol).
// Kết quả được làm mượt, rút gọn (Ramer–Douglas–Peucker) và ghi thành keyframe x/y của clip phủ.
// Bám cả XOAY và PHÓNG TO: bám thêm một điểm neo thứ hai (cách điểm chính ~24% bề rộng khung, chọn nơi nhiều hoa văn nhất); vectơ nối hai
// điểm cho góc xoay (hiệu góc so với khung đầu) và hệ số phóng (tỉ lệ độ dài so với khung đầu) — phép biến đổi đồng dạng, ghi thành
// keyframe rotation / scale. Điểm neo phụ mất dấu thì giữ giá trị xoay / phóng gần nhất.
// Bám PHỐI CẢNH (mặt phẳng nghiêng): bám 4 điểm quanh tâm → homography từng khung → tách thành x/y/xoay/phóng của clip + hiệu ứng `perspwarp` (xiên, co giãn lệch, phối cảnh).
// Bám MẶT NẠ: mặt nạ của chính clip video đi theo vật (vị trí, tuỳ chọn xoay / phóng) qua `clip.maskKeys`.
import { state, commit, toast, select } from '../core/store.js';
import { findClip, clipEnd, sourceTime, timelineTime, propValue, visualTracks } from '../core/model.js';
import { runtime } from '../media/library.js';
import { frameToCanvas } from '../media/decoder.js';
import { eachFrame } from './scenes.js';
import { solveHomography, applyH, decomposeHomography } from './homography.js';
import { newEffect } from '../core/actions.js';
import { EFFECTS } from '../render/shaders.js';

const GW = 320;

// ---------- hình học: điểm trong khung gốc của video ↔ pixel dự án ----------
export function vgeo(vclip, mw, mh, W, H, local) {
  const cr = vclip.crop || { left: 0, right: 0, top: 0, bottom: 0 };
  const kw = Math.max(1e-6, 1 - cr.left - cr.right), kh = Math.max(1e-6, 1 - cr.top - cr.bottom);
  const cw = mw * kw, ch = mh * kh;
  let sx = 1, sy = 1;
  if (vclip.fit === 'contain') sx = sy = Math.min(W / cw, H / ch);
  else if (vclip.fit === 'cover') sx = sy = Math.max(W / cw, H / ch);
  else if (vclip.fit === 'fill') { sx = W / cw; sy = H / ch; }
  const sc = propValue(vclip, 'scale', local);
  return {
    cr, kw, kh, w: cw * sx * sc, h: ch * sy * sc,
    cx: W / 2 + propValue(vclip, 'x', local), cy: H / 2 + propValue(vclip, 'y', local),
    rot: (propValue(vclip, 'rotation', local) * Math.PI) / 180,
    fx: vclip.transform?.flipX ? -1 : 1, fy: vclip.transform?.flipY ? -1 : 1,
  };
}

/** (u,v) trong khung gốc (0..1, y xuống) → pixel dự án */
export function uvToProject(vclip, mw, mh, W, H, local, u, v) {
  const g = vgeo(vclip, mw, mh, W, H, local);
  const a = g.fx * ((u - g.cr.left) / g.kw - 0.5) * g.w;
  const b = g.fy * ((v - g.cr.top) / g.kh - 0.5) * g.h;
  const c = Math.cos(g.rot), s = Math.sin(g.rot);
  return [g.cx + a * c - b * s, g.cy + a * s + b * c];
}

/** pixel dự án → (u,v) trong khung gốc */
export function projectToUV(vclip, mw, mh, W, H, local, px, py) {
  const g = vgeo(vclip, mw, mh, W, H, local);
  const dx = px - g.cx, dy = py - g.cy;
  const c = Math.cos(g.rot), s = Math.sin(g.rot);
  const a = (dx * c + dy * s) / g.w * g.fx, b = (-dx * s + dy * c) / g.h * g.fy;
  return [(a + 0.5) * g.kw + g.cr.left, (b + 0.5) * g.kh + g.cr.top];
}

// ---------- lõi bám điểm (thuần tuý, kiểm thử được) ----------
function patchStats(d, w, x0, y0, n, out) {
  let s = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = d[(y0 + j) * w + x0 + i]; out[j * n + i] = v; s += v; }
  const m = s / (n * n);
  let e = 0;
  for (let k = 0; k < n * n; k++) { out[k] -= m; e += out[k] * out[k]; }
  return Math.sqrt(e);
}

/**
 * frames: [{w,h,d:Uint8Array|Float32Array}] đã xếp theo thứ tự thời gian của timeline.
 * start: [x,y] điểm bắt đầu trên khung đầu (pixel của ảnh xám). size: cạnh patch (pixel).
 * Trả về [{x,y,score}] cho từng khung (score 0..1; <0.45 coi như mất dấu và giữ nguyên vị trí).
 */
export function trackPoints(frames, start, size, { radius = 28, onProgress, signal, adapt = 0.8, rate = 0.1 } = {}) {
  const n = Math.max(9, size | 1);
  const half = n >> 1;
  const W = frames[0].w, H = frames[0].h;
  const clampX = (x) => Math.min(W - 1 - half, Math.max(half, x));
  const clampY = (y) => Math.min(H - 1 - half, Math.max(half, y));
  let cx = clampX(Math.round(start[0])), cy = clampY(Math.round(start[1]));
  const tpl = new Float32Array(n * n), cur = new Float32Array(n * n);
  let te = patchStats(frames[0].d, W, cx - half, cy - half, n, tpl);
  const tpl0 = Float32Array.from(tpl), te0 = te;
  const out = [{ x: start[0], y: start[1], score: 1 }];
  let px = start[0], py = start[1];
  let lost = 0;
  const R0 = radius;
  for (let f = 1; f < frames.length; f++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const { d } = frames[f];
    const search = (R) => {
      const x0 = Math.max(half, Math.round(px) - R), x1 = Math.min(W - 1 - half, Math.round(px) + R);
      const y0 = Math.max(half, Math.round(py) - R), y1 = Math.min(H - 1 - half, Math.round(py) + R);
      const wd = x1 - x0 + 1, ht = y1 - y0 + 1;
      const sc = new Float32Array(Math.max(0, wd * ht)).fill(-1);
      let best = -2, bx = Math.round(px), by = Math.round(py);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const e = patchStats(d, W, x - half, y - half, n, cur);
        let dot = 0;
        for (let k = 0; k < n * n; k++) dot += cur[k] * tpl[k];
        const s = e > 1e-3 && te > 1e-3 ? dot / (e * te) : -1;
        sc[(y - y0) * wd + (x - x0)] = s;
        if (s > best) { best = s; bx = x; by = y; }
      }
      // parabol quanh đỉnh → vị trí dưới điểm ảnh
      let fx = bx, fy = by;
      const at = (x, y) => (x >= x0 && x <= x1 && y >= y0 && y <= y1 ? sc[(y - y0) * wd + (x - x0)] : null);
      const l = at(bx - 1, by), r = at(bx + 1, by), u = at(bx, by - 1), dn = at(bx, by + 1);
      if (l != null && r != null) { const dd = l - 2 * best + r; if (dd < -1e-6) fx += Math.max(-0.5, Math.min(0.5, (l - r) / (2 * dd))); }
      if (u != null && dn != null) { const dd = u - 2 * best + dn; if (dd < -1e-6) fy += Math.max(-0.5, Math.min(0.5, (u - dn) / (2 * dd))); }
      return { best, fx, fy, bx, by };
    };
    let r = search(R0);
    if (r.best < 0.5) { // thử lại với mẫu gốc và vùng tìm rộng hơn
      const keep = Float32Array.from(tpl), ke = te;
      tpl.set(tpl0); te = te0;
      const r2 = search(R0 * 2);
      if (r2.best > r.best + 0.05) r = r2; else { tpl.set(keep); te = ke; }
    }
    if (r.best >= 0.45) {
      px = r.fx; py = r.fy;
      // cập nhật mẫu từ từ khi khớp tốt (thích nghi với thay đổi ánh sáng / góc nhìn nhẹ)
      if (r.best > adapt) {
        patchStats(d, W, r.bx - half, r.by - half, n, cur);
        for (let k = 0; k < n * n; k++) tpl[k] = (1 - rate) * tpl[k] + rate * cur[k];
        let e = 0; for (let k = 0; k < n * n; k++) e += tpl[k] * tpl[k];
        te = Math.sqrt(e);
      }
    } else lost++;
    out.push({ x: px, y: py, score: Math.max(0, r.best) });
    if (onProgress && f % 8 === 0) onProgress(f / frames.length);
  }
  out.lost = lost;
  return out;
}

/** Làm mượt nhẹ (nhị thức 1-2-1 hai lượt) rồi rút gọn đường đi bằng RDP */
export function simplifyPath(pts, tol = 0.6) {
  const sm = pts.map((p) => ({ ...p }));
  for (let pass = 0; pass < 2; pass++) {
    const prev = sm.map((p) => ({ x: p.x, y: p.y }));
    for (let i = 1; i < sm.length - 1; i++) {
      sm[i].x = 0.25 * prev[i - 1].x + 0.5 * prev[i].x + 0.25 * prev[i + 1].x;
      sm[i].y = 0.25 * prev[i - 1].y + 0.5 * prev[i].y + 0.25 * prev[i + 1].y;
    }
  }
  const keep = new Uint8Array(sm.length);
  keep[0] = keep[sm.length - 1] = 1;
  const rec = (a, b) => {
    if (b <= a + 1) return;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const k = (sm[i].t - sm[a].t) / Math.max(1e-9, sm[b].t - sm[a].t);
      const ix = sm[a].x + (sm[b].x - sm[a].x) * k, iy = sm[a].y + (sm[b].y - sm[a].y) * k;
      const d = Math.hypot(sm[i].x - ix, sm[i].y - iy);
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; rec(a, mi); rec(mi, b); }
  };
  rec(0, sm.length - 1);
  return sm.filter((_, i) => keep[i]);
}

/** Rút gọn một chuỗi số theo thời gian bằng Ramer–Douglas–Peucker: trả về [{t,v}] */
export function simplifySeries(ts, vs, tol) {
  const n = ts.length;
  if (n < 3) return ts.map((t, i) => ({ t, v: vs[i] }));
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const rec = (a, b) => {
    if (b <= a + 1) return;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const k = (ts[i] - ts[a]) / Math.max(1e-9, ts[b] - ts[a]);
      const d = Math.abs(vs[i] - (vs[a] + (vs[b] - vs[a]) * k));
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; rec(a, mi); rec(mi, b); }
  };
  rec(0, n - 1);
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push({ t: ts[i], v: vs[i] });
  return out;
}

/**
 * Chọn điểm neo thứ hai: thử 8 hướng quanh `start` ở khoảng cách `dist`, lấy nơi có độ lệch chuẩn (hoa văn) lớn nhất
 * trong khung đầu; ưu tiên hướng ngang khi ngang bằng. Trả về [x,y] hoặc null nếu không đủ hoa văn.
 */
export function pickAnchor(frame, start, size, dist) {
  const n = Math.max(9, size | 1), half = n >> 1, { w, h, d } = frame;
  const tmp = new Float32Array(n * n);
  let best = null, bestE = 0;
  for (const ang of [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
    const x = Math.round(start[0] + dist * Math.cos(ang)), y = Math.round(start[1] + dist * Math.sin(ang));
    if (x - half < 0 || y - half < 0 || x + half >= w || y + half >= h) continue;
    // hoa văn × ưu tiên chỗ còn nhiều khoảng trống tới mép (cảnh phóng to / xoay sẽ đẩy điểm neo ra xa tâm)
    const room = Math.min(1, Math.min(x, w - 1 - x, y, h - 1 - y) / (0.5 * Math.min(w, h)));
    const raw = patchStats(d, w, x - half, y - half, n, tmp);
    if (raw <= 10 * n) continue; // quá phẳng (độ lệch chuẩn mức xám < ~10)
    const e = raw * (Math.abs(Math.sin(ang)) < 0.01 ? 1.15 : 1) * (0.05 + room * room);
    if (e > bestE) { bestE = e; best = [x, y]; }
  }
  return best; 
}

/**
 * Từ đường đi của điểm chính A và điểm neo phụ B (mỗi phần tử {x,y,score}) tính xoay + phóng so với khung đầu:
 * [{rot (rad, + = theo chiều kim đồng hồ trên ảnh), scale}]. Góc được "mở" liên tục (không nhảy ±π); khung B mất dấu giữ giá trị trước.
 */
export function similarityFromAnchors(A, B, { w = 0, h = 0, margin = 0 } = {}) {
  // điểm sát mép khung (trong `margin` px) coi như mất dấu: mẫu bị cắt nên khớp sai, giữ giá trị trước
  const edge = (p) => margin > 0 && (p.x < margin || p.y < margin || p.x > w - 1 - margin || p.y > h - 1 - margin);
  const out = [], v0x = B[0].x - A[0].x, v0y = B[0].y - A[0].y, L0 = Math.hypot(v0x, v0y) || 1, a0 = Math.atan2(v0y, v0x);
  let prevRot = 0, prevScale = 1;
  for (let i = 0; i < A.length; i++) {
    if (B[i].score < 0.45 || A[i].score < 0.45 || edge(B[i]) || edge(A[i])) { out.push({ rot: prevRot, scale: prevScale, held: true }); continue; }
    const vx = B[i].x - A[i].x, vy = B[i].y - A[i].y;
    let r = Math.atan2(vy, vx) - a0;
    while (r - prevRot > Math.PI) r -= 2 * Math.PI;
    while (r - prevRot < -Math.PI) r += 2 * Math.PI;
    const sc = Math.hypot(vx, vy) / L0;
    out.push({ rot: r, scale: sc }); prevRot = r; prevScale = sc;
  }
  return out;
}

/** Chọn điểm có nhiều hoa văn nhất trong hộp bán kính rad quanh p (ưu tiên gần p); null nếu quanh đó toàn vùng phẳng */
export function pickNear(frame, p, size, rad) {
  const n = Math.max(9, size | 1), half = n >> 1, { w, h, d } = frame;
  const tmp = new Float32Array(n * n);
  let best = null, bestE = 0;
  for (let dy = -rad; dy <= rad; dy += 3) for (let dx = -rad; dx <= rad; dx += 3) {
    const x = Math.round(p[0] + dx), y = Math.round(p[1] + dy);
    if (x - half < 0 || y - half < 0 || x + half >= w || y + half >= h) continue;
    const raw = patchStats(d, w, x - half, y - half, n, tmp);
    if (raw <= 10 * n) continue;
    const e = raw * (1 - 0.4 * Math.hypot(dx, dy) / (rad * 1.5));
    if (e > bestE) { bestE = e; best = [x, y]; }
  }
  return best;
}

/** Video bên dưới clip phủ tại thời điểm bắt đầu của nó */
export function findTarget(P, overlay) {
  const vt = visualTracks(P);
  const oi = vt.findIndex((t) => t.clips.includes(overlay));
  const t0 = overlay.start + 1e-3;
  const cands = [];
  vt.forEach((tr, i) => {
    for (const c of tr.clips) if (c !== overlay && c.type === 'video' && c.start <= t0 && clipEnd(c) > t0) cands.push({ c, i });
  });
  if (!cands.length) return null;
  const below = cands.filter((x) => x.i > oi).sort((a, b) => a.i - b.i);
  return (below[0] || cands.sort((a, b) => b.i - a.i)[0]).c;
}

/**
 * Bám vật thể cho clip phủ `overlayId`: vị trí hiện tại của nó trên video bên dưới là điểm bắt đầu.
 * size: cạnh patch theo tỉ lệ chiều rộng khung (0.04 … 0.4).
 */
export async function trackOverlay(overlayId, { size = 0.14, rotate = false, zoom = false, perspective = false, spread = 0.2, onProgress, signal } = {}) {
  const P = state.project;
  const f = findClip(P, overlayId);
  if (!f) return null;
  const ov = f.clip;
  if (ov.type === 'audio') { toast('Chọn chữ, nhãn dán hoặc ảnh đặt trên video để bám', 'warn'); return null; }
  const vc = findTarget(P, ov);
  if (!vc) { toast('Không có video nằm bên dưới clip này tại điểm bắt đầu', 'warn'); return null; }
  const media = P.media[vc.mediaId];
  const blob = runtime.get(vc.mediaId)?.blob;
  if (!media || !blob) { toast('Không đọc được video nguồn', 'warn'); return null; }
  const mw = media.width, mh = media.height, W = P.width, H = P.height;
  const T0 = ov.start, T1 = Math.min(clipEnd(ov), clipEnd(vc));
  if (T1 - T0 < 0.1) { toast('Đoạn chồng giữa clip và video quá ngắn', 'warn'); return null; }
  // điểm bắt đầu: tâm clip phủ → toạ độ khung gốc của video
  const p0 = [W / 2 + propValue(ov, 'x', 0), H / 2 + propValue(ov, 'y', 0)];
  const [u0, v0] = projectToUV(vc, mw, mh, W, H, Math.max(0, T0 - vc.start), p0[0], p0[1]);
  if (u0 < 0 || u0 > 1 || v0 < 0 || v0 > 1) { toast('Clip nằm ngoài khung video – hãy đặt nó lên vật cần bám', 'warn'); return null; }

  const sa = sourceTime(vc, T0), sb = sourceTime(vc, T1);
  const from = Math.min(sa, sb), to = Math.max(sa, sb);
  const gh = Math.max(16, Math.round((GW * mh) / mw));
  const grays = [];
  const canvas = document.createElement('canvas');
  await eachFrame(blob, { from, to, signal }, async (fr) => {
    const ts = fr.timestamp / 1e6;
    if (ts < from - 1e-3 || ts > to + 1e-3) { fr.close(); return; }
    await frameToCanvas(fr, GW, gh, canvas);
    fr.close();
    const px = canvas.getContext('2d').getImageData(0, 0, GW, gh).data;
    const d = new Uint8Array(GW * gh);
    for (let i = 0, k = 0; k < d.length; i += 4, k++) d[k] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    grays.push({ w: GW, h: gh, d, t: timelineTime(vc, ts) });
    onProgress?.(Math.min(0.5, 0.5 * (ts - from) / Math.max(0.1, to - from)));
  });
  grays.sort((a, b) => a.t - b.t);
  if (grays.length < 3) { toast('Không đọc đủ khung hình để bám', 'warn'); return null; }
  const patch = Math.round(size * GW);
  if (perspective) {
    const r = await trackPerspective(P, ov, vc, grays, { mw, mh, W, H, gh, u0, v0, patch, spread, T0, onProgress, signal });
    if (r) return r;
    // không đủ 4 điểm neo → rơi về bám thường (r === null đã báo toast)
  }
  const wantSim = rotate || zoom;
  const pts = trackPoints(grays, [u0 * GW, v0 * gh], patch, {
    signal, onProgress: (x) => onProgress?.(0.5 + (wantSim ? 0.25 : 0.5) * x),
  });
  // điểm neo thứ hai → xoay + phóng
  let sim = null, simNote = '', anchorInfo = null;
  if (wantSim) {
    const b0 = pickAnchor(grays[0], [u0 * GW, v0 * gh], patch, 0.24 * GW);
    if (!b0) simNote = ' Không tìm được điểm neo phụ đủ hoa văn nên chỉ bám vị trí.';
    else {
      const ptsB = trackPoints(grays, b0, patch, { signal, onProgress: (x) => onProgress?.(0.75 + 0.25 * x) });
      const lostB = (100 * ptsB.lost) / ptsB.length;
      anchorInfo = { b0, lostB: Math.round(lostB), scores: ptsB.map((q) => +q.score.toFixed(2)), pos: ptsB.map((q) => [Math.round(q.x), Math.round(q.y)]) };
      if (lostB > 40) simNote = ` Điểm neo phụ mất dấu ${Math.round(lostB)}% nên bỏ qua xoay / phóng.`;
      else sim = similarityFromAnchors(pts, ptsB, { w: GW, h: gh, margin: (patch >> 1) + 4 });
    }
  }
  const path = pts.map((p, i) => {
    const T = grays[i].t;
    const [X, Y] = uvToProject(vc, mw, mh, W, H, Math.max(0, T - vc.start), p.x / GW, p.y / gh);
    return { t: T - ov.start, x: X - W / 2, y: Y - H / 2 };
  });
  path[0].t = Math.max(0, path[0].t);
  const keys = simplifyPath(path);
  ov.keyframes ||= {};
  ov.keyframes.x = []; ov.keyframes.y = [];
  for (const k of keys) {
    const t = Math.max(0, +k.t.toFixed(3));
    ov.keyframes.x.push({ t, v: +k.x.toFixed(2), e: 'linear' });
    ov.keyframes.y.push({ t, v: +k.y.toFixed(2), e: 'linear' });
  }
  // xoay / phóng: thêm phần xoay / phóng của chính clip video (nếu nó có keyframe) rồi cộng vào giá trị gốc của clip phủ
  ov.trackBase ||= { rotation: ov.transform?.rotation ?? 0, scale: ov.transform?.scale ?? 1 };
  const tsAll = grays.map((g) => Math.max(0, +(g.t - ov.start).toFixed(3)));
  const writeSeries = (prop, vals, tol, round) => {
    const ser = simplifySeries(tsAll, vals, tol);
    ov.keyframes[prop] = ser.map((k) => ({ t: k.t, v: +k.v.toFixed(round), e: 'linear' }));
  };
  let rotKeys = 0, scaleKeys = 0;
  if (sim) {
    const g0 = vgeo(vc, mw, mh, W, H, Math.max(0, grays[0].t - vc.start));
    const flipSign = g0.fx * g0.fy < 0 ? -1 : 1;
    const rels = grays.map((g) => { const gt = vgeo(vc, mw, mh, W, H, Math.max(0, g.t - vc.start)); return { dr: ((gt.rot - g0.rot) * 180) / Math.PI, ds: gt.w / g0.w }; });
    if (rotate) { writeSeries('rotation', sim.map((q, i) => ov.trackBase.rotation + flipSign * (q.rot * 180) / Math.PI + rels[i].dr), 0.15, 3); rotKeys = ov.keyframes.rotation.length; ov.trackRot = true; }
    if (zoom) { writeSeries('scale', sim.map((q, i) => ov.trackBase.scale * q.scale * rels[i].ds), 0.004, 4); scaleKeys = ov.keyframes.scale.length; ov.trackZoom = true; }
  }
  if (!(sim && rotate) && ov.trackRot) { delete ov.keyframes.rotation; delete ov.trackRot; }  // lần bám trước có xoay, lần này không → gỡ
  if (!(sim && zoom) && ov.trackZoom) { delete ov.keyframes.scale; delete ov.trackZoom; }
  if (!ov.trackRot && !ov.trackZoom) delete ov.trackBase;
  if (ov.trackPersp) { ov.effects = (ov.effects || []).filter((e) => e.type !== 'perspwarp'); delete ov.trackPersp; }
  commit('Bám vật thể');
  select([ov.id]);
  const lostPct = Math.round((100 * pts.lost) / pts.length);
  const extra = (rotKeys ? `, xoay ${rotKeys} keyframe` : '') + (scaleKeys ? `, phóng ${scaleKeys} keyframe` : '');
  toast((lostPct > 25 ? `Đã bám, nhưng mất dấu ${lostPct}% số khung – thử tăng kích thước vùng bám hoặc chọn vật có hoa văn rõ hơn`
    : `Đã bám vật thể: ${keys.length} keyframe từ ${grays.length} khung${lostPct ? ` (mất dấu ${lostPct}%)` : ''}${extra}`) + simNote, lostPct > 25 || simNote ? 'warn' : 'ok');
  onProgress?.(1);
  return { keys: keys.length, frames: grays.length, lostPct, rotKeys, scaleKeys, simNote, anchorInfo };
}


/** Bám phối cảnh: 4 điểm quanh tâm clip phủ → homography từng khung → x / y / xoay / phóng của clip + hiệu ứng perspwarp. Trả null nếu không đủ điểm neo. */
async function trackPerspective(P, ov, vc, grays, { mw, mh, W, H, gh, u0, v0, patch, spread, T0, onProgress, signal }) {
  const c0 = [u0 * GW, v0 * gh], d = spread * GW, dy = d * 0.8;
  const refs = [[-d, -dy], [d, -dy], [d, dy], [-d, dy]].map(([ox, oy]) => pickNear(grays[0], [c0[0] + ox, c0[1] + oy], patch, Math.round(0.08 * GW)));
  if (refs.some((q) => !q)) { toast('Quanh clip không đủ hoa văn để bám phối cảnh (cần 4 vùng có chi tiết) – dùng bám thường', 'warn'); return null; }
  const tracks = [];
  for (let i = 0; i < 4; i++) tracks.push(trackPoints(grays, refs[i], patch, { adapt: 0.55, rate: 0.3, signal, onProgress: (x) => onProgress?.(0.5 + 0.45 * ((i + x) / 4)) }));
  const lost = tracks.map((q) => Math.round((100 * q.lost) / q.length));
  const local0 = Math.max(0, grays[0].t - vc.start);
  const p0 = [W / 2 + propValue(ov, 'x', 0), H / 2 + propValue(ov, 'y', 0)]; // tâm clip phủ lúc bắt đầu (pixel dự án)
  const toProj = (pt, local) => uvToProject(vc, mw, mh, W, H, local, pt.x / GW, pt.y / gh);
  const src = refs.map((q) => { const [X, Y] = uvToProject(vc, mw, mh, W, H, local0, q[0] / GW, q[1] / gh); return [X - p0[0], Y - p0[1]]; });
  const edge = (pt, m) => pt.x < m || pt.y < m || pt.x > GW - 1 - m || pt.y > gh - 1 - m;
  const m = (patch >> 1) + 1; // điểm dính sát mép = patch bị kẹp, không còn tin được
  let prev = { tx: 0, ty: 0, theta: 0, s: 1, a: 0, b: 0, hx: 0, hy: 0 }, heldN = 0;
  const rows = grays.map((g, i) => {
    const ok = tracks.every((q) => q[i].score >= 0.45 && !edge(q[i], m));
    if (ok) {
      const loc = Math.max(0, g.t - vc.start);
      const dst = tracks.map((q) => { const [X, Y] = toProj(q[i], loc); return [X - p0[0], Y - p0[1]]; });
      const H3 = solveHomography(src, dst); const dc = H3 && decomposeHomography(H3);
      if (dc && dc.s > 0.2 && dc.s < 5) { // vòng quay θ mở liên tục (không nhảy ±π)
        while (dc.theta - prev.theta > Math.PI) dc.theta -= 2 * Math.PI; while (dc.theta - prev.theta < -Math.PI) dc.theta += 2 * Math.PI;
        prev = dc; return { ...dc, t: g.t };
      }
    }
    heldN++; return { ...prev, t: g.t, held: true };
  });
  ov.keyframes ||= {};
  ov.trackBase ||= { rotation: ov.transform?.rotation ?? 0, scale: ov.transform?.scale ?? 1 };
  const ts = rows.map((r) => Math.max(0, +(r.t - ov.start).toFixed(3)));
  const wr = (prop, vals, tol, round) => { ov.keyframes[prop] = simplifySeries(ts, vals, tol).map((k) => ({ t: k.t, v: +k.v.toFixed(round), e: 'linear' })); };
  wr('x', rows.map((r) => p0[0] - W / 2 + r.tx), 0.3, 2); wr('y', rows.map((r) => p0[1] - H / 2 + r.ty), 0.3, 2);
  wr('rotation', rows.map((r) => ov.trackBase.rotation + (r.theta * 180) / Math.PI), 0.15, 3); wr('scale', rows.map((r) => ov.trackBase.scale * r.s), 0.004, 4);
  ov.trackRot = true; ov.trackZoom = true; ov.trackPersp = true;
  ov.effects ||= [];
  let fx = ov.effects.find((e) => e.type === 'perspwarp');
  if (!fx) { fx = newEffect('perspwarp', EFFECTS.perspwarp); ov.effects.push(fx); }
  fx.enabled = true; fx.keyframes ||= {};
  const series = { a: rows.map((r) => r.a), b: rows.map((r) => r.b), hx: rows.map((r) => r.hx * H), hy: rows.map((r) => r.hy * H), cx: rows.map((r) => (100 * (p0[0] + r.tx)) / W), cy: rows.map((r) => (100 * (p0[1] + r.ty)) / H) };
  const tols = { a: 0.004, b: 0.004, hx: 0.003, hy: 0.003, cx: 0.05, cy: 0.05 };
  for (const [name, vals] of Object.entries(series)) { fx.params[name] = vals[0]; fx.keyframes[name] = simplifySeries(ts, vals, tols[name]).map((k) => ({ t: k.t, v: +k.v.toFixed(5), e: 'linear' })); }
  commit('Bám phối cảnh'); select([ov.id]);
  const heldPct = Math.round((100 * heldN) / rows.length);
  toast(heldPct > 30 ? `Đã bám phối cảnh nhưng ${heldPct}% khung giữ giá trị cũ (mất dấu điểm) – thử vật có hoa văn rõ hơn` : `Đã bám phối cảnh: ${rows.length} khung${heldPct ? `, ${heldPct}% giữ giá trị cũ` : ''}`, heldPct > 30 ? 'warn' : 'ok');
  onProgress?.(1);
  return { perspective: true, frames: rows.length, lost, heldPct, refs, keys: ov.keyframes.x.length };
}

/** Gỡ bám mặt nạ của clip */
export function removeMaskTrack(id) {
  const f = findClip(state.project, id); if (!f) return;
  delete f.clip.maskKeys; delete f.clip.maskTrack; commit('Gỡ bám mặt nạ');
}

/**
 * Bám MẶT NẠ: mặt nạ (hình hoặc vẽ tay) của chính clip video đi theo một vật trong video. Điểm bắt đầu = tâm mặt nạ.
 * Ghi `clip.maskKeys` (theo thời gian của clip): hình → x, y (+ w, h khi phóng, rotation khi xoay); vẽ tay → dx, dy (+ scale, rot).
 */
export async function trackMask(clipId, { size = 0.14, rotate = false, zoom = false, onProgress, signal } = {}) {
  const P = state.project; const f = findClip(P, clipId); if (!f) return null;
  const clip = f.clip, mk = clip.mask;
  if (clip.type !== 'video') { toast('Bám mặt nạ chỉ dùng cho clip video', 'warn'); return null; }
  if (!mk || mk.type === 'none' || (mk.type === 'poly' && !(mk.points?.length >= 3))) { toast('Clip chưa có mặt nạ – hãy tạo mặt nạ trước rồi đặt nó lên vật cần bám', 'warn'); return null; }
  const media = P.media[clip.mediaId], blob = runtime.get(clip.mediaId)?.blob;
  if (!media || !blob) { toast('Không đọc được video nguồn', 'warn'); return null; }
  const mw = media.width, mh = media.height;
  const cr = clip.crop || { left: 0, right: 0, top: 0, bottom: 0 }, kw = Math.max(1e-6, 1 - cr.left - cr.right), kh = Math.max(1e-6, 1 - cr.top - cr.bottom);
  const fx = clip.transform?.flipX ? -1 : 1, fy = clip.transform?.flipY ? -1 : 1;
  const toSrc = ([mx, my]) => [cr.left + kw * (fx < 0 ? 1 - mx : mx), cr.top + kh * (fy < 0 ? 1 - my : my)]; // uv lớp (hướng màn hình, y xuống) → uv khung gốc
  const toLayer = ([u, v]) => { const a = (u - cr.left) / kw, b = (v - cr.top) / kh; return [fx < 0 ? 1 - a : a, fy < 0 ? 1 - b : b]; };
  const poly = mk.type === 'poly';
  const cen = poly ? [mk.points.reduce((s, q) => s + q[0], 0) / mk.points.length, mk.points.reduce((s, q) => s + q[1], 0) / mk.points.length] : [mk.x ?? 0.5, mk.y ?? 0.5];
  const [u0, v0] = toSrc(cen);
  const T0 = clip.start, T1 = clipEnd(clip);
  const sa = sourceTime(clip, T0), sb = sourceTime(clip, T1), from = Math.min(sa, sb), to = Math.max(sa, sb);
  const gh = Math.max(16, Math.round((GW * mh) / mw)), grays = [], canvas = document.createElement('canvas');
  await eachFrame(blob, { from, to, signal }, async (fr) => {
    const ts = fr.timestamp / 1e6; if (ts < from - 1e-3 || ts > to + 1e-3) { fr.close(); return; }
    await frameToCanvas(fr, GW, gh, canvas); fr.close();
    const px = canvas.getContext('2d').getImageData(0, 0, GW, gh).data, d = new Uint8Array(GW * gh);
    for (let i = 0, k = 0; k < d.length; i += 4, k++) d[k] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    grays.push({ w: GW, h: gh, d, t: timelineTime(clip, ts) - clip.start });
    onProgress?.(Math.min(0.4, 0.4 * (ts - from) / Math.max(0.1, to - from)));
  });
  grays.sort((a, b) => a.t - b.t);
  if (grays.length < 3) { toast('Không đọc đủ khung hình để bám', 'warn'); return null; }
  const patch = Math.round(size * GW);
  const pts = trackPoints(grays, [u0 * GW, v0 * gh], patch, { signal, onProgress: (x) => onProgress?.(0.4 + (rotate || zoom ? 0.3 : 0.55) * x) });
  let sim = null, note = '';
  if (rotate || zoom) {
    const b0 = pickAnchor(grays[0], [u0 * GW, v0 * gh], patch, 0.24 * GW);
    if (!b0) note = ' Không tìm được điểm neo phụ đủ hoa văn nên chỉ bám vị trí.';
    else {
      const pb = trackPoints(grays, b0, patch, { signal, onProgress: (x) => onProgress?.(0.7 + 0.3 * x) });
      if ((100 * pb.lost) / pb.length > 40) note = ' Điểm neo phụ mất dấu nhiều nên bỏ qua xoay / phóng.';
      else sim = similarityFromAnchors(pts, pb, { w: GW, h: gh, margin: (patch >> 1) + 4 });
    }
  }
  const ts = grays.map((g) => Math.max(0, +g.t.toFixed(3)));
  const lay = pts.map((q) => toLayer([q.x / GW, q.y / gh]));
  const keys = {}; const wr = (name, vals, tol, round) => { keys[name] = simplifySeries(ts, vals, tol).map((k) => ({ t: k.t, v: +k.v.toFixed(round), e: 'linear' })); };
  if (poly) {
    wr('dx', lay.map((q) => q[0] - lay[0][0]), 0.0008, 5); wr('dy', lay.map((q) => q[1] - lay[0][1]), 0.0008, 5);
    if (sim && rotate) wr('rot', sim.map((q) => (q.rot * 180) / Math.PI * fx * fy), 0.15, 3);
    if (sim && zoom) wr('scale', sim.map((q) => q.scale), 0.004, 4);
  } else {
    wr('x', lay.map((q) => q[0]), 0.0008, 5); wr('y', lay.map((q) => q[1]), 0.0008, 5);
    // hệ toạ độ mặt nạ: dương = NGƯỢC chiều kim đồng hồ trên màn hình; góc đo trên ảnh dương = theo chiều kim đồng hồ
    if (sim && rotate) wr('rotation', sim.map((q) => (mk.rotation || 0) - (q.rot * 180) / Math.PI * fx * fy), 0.15, 3);
    if (sim && zoom) { wr('w', sim.map((q) => (mk.w ?? 0.5) * q.scale), 0.002, 4); wr('h', sim.map((q) => (mk.h ?? 0.5) * q.scale), 0.002, 4); }
  }
  clip.maskKeys = keys; clip.maskTrack = { poly, rotate: !!(sim && rotate), zoom: !!(sim && zoom) };
  commit('Bám mặt nạ'); select([clip.id]);
  const lostPct = Math.round((100 * pts.lost) / pts.length);
  toast((lostPct > 25 ? `Đã bám mặt nạ, nhưng mất dấu ${lostPct}% số khung – thử tăng kích thước vùng bám` : `Đã bám mặt nạ: ${grays.length} khung${lostPct ? ` (mất dấu ${lostPct}%)` : ''}`) + note, lostPct > 25 || note ? 'warn' : 'ok');
  onProgress?.(1);
  return { frames: grays.length, lostPct, keys: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.length])), note };
}
