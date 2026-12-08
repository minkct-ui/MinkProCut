// Bám vật thể: chữ / nhãn dán / ảnh đặt trên video sẽ đi theo một điểm của video bên dưới.
// Cách làm (không dùng AI): giải mã video thành ảnh xám nhỏ (320 px), lấy mẫu (patch) quanh điểm bắt đầu rồi
// tìm vị trí khớp nhất ở mỗi khung kế tiếp bằng tương quan chuẩn hoá (NCC), cho kết quả dưới điểm ảnh (parabol).
// Kết quả được làm mượt, rút gọn (Ramer–Douglas–Peucker) và ghi thành keyframe x/y của clip phủ.
// Bám cả XOAY và PHÓNG TO: bám thêm một điểm neo thứ hai (cách điểm chính ~24% bề rộng khung, chọn nơi nhiều hoa văn nhất); vectơ nối hai
// điểm cho góc xoay (hiệu góc so với khung đầu) và hệ số phóng (tỉ lệ độ dài so với khung đầu) — phép biến đổi đồng dạng, ghi thành
// keyframe rotation / scale. Điểm neo phụ mất dấu thì giữ giá trị xoay / phóng gần nhất.
import { state, commit, toast, select } from '../core/store.js';
import { findClip, clipEnd, sourceTime, timelineTime, propValue, visualTracks } from '../core/model.js';
import { runtime } from '../media/library.js';
import { frameToCanvas } from '../media/decoder.js';
import { eachFrame } from './scenes.js';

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
export function trackPoints(frames, start, size, { radius = 28, onProgress, signal } = {}) {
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
      if (r.best > 0.8) {
        patchStats(d, W, r.bx - half, r.by - half, n, cur);
        for (let k = 0; k < n * n; k++) tpl[k] = 0.9 * tpl[k] + 0.1 * cur[k];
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
export async function trackOverlay(overlayId, { size = 0.14, rotate = false, zoom = false, onProgress, signal } = {}) {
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
  const wantSim = rotate || zoom;
  const patch = Math.round(size * GW);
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
  commit('Bám vật thể');
  select([ov.id]);
  const lostPct = Math.round((100 * pts.lost) / pts.length);
  const extra = (rotKeys ? `, xoay ${rotKeys} keyframe` : '') + (scaleKeys ? `, phóng ${scaleKeys} keyframe` : '');
  toast((lostPct > 25 ? `Đã bám, nhưng mất dấu ${lostPct}% số khung – thử tăng kích thước vùng bám hoặc chọn vật có hoa văn rõ hơn`
    : `Đã bám vật thể: ${keys.length} keyframe từ ${grays.length} khung${lostPct ? ` (mất dấu ${lostPct}%)` : ''}${extra}`) + simNote, lostPct > 25 || simNote ? 'warn' : 'ok');
  onProgress?.(1);
  return { keys: keys.length, frames: grays.length, lostPct, rotKeys, scaleKeys, simNote, anchorInfo };
}
