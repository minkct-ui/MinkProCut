// Công cụ khuôn mặt AI trên clip: làm đẹp tự động, khử mắt đỏ, căn chỉnh khuôn mặt.
// Nhận diện bằng MediaPipe Face Landmarker (tools/face.js); mọi thứ chạy trên máy.
//  • Làm đẹp tự động: dò mặt để chỉnh mức trắng da theo độ sáng da thật, rồi thêm hiệu ứng Làm đẹp da + Trắng da.
//  • Khử mắt đỏ: tìm tâm hai mắt (keyframe theo chuyển động), chỉ thêm hiệu ứng khi thật sự có pixel đỏ trong đồng tử.
//  • Chỉnh dáng mặt: Mắt to + Thon mặt (warp quanh điểm mốc: tâm mắt, cằm); vị trí đi theo khuôn mặt bằng keyframe.
//  • Căn chỉnh khuôn mặt: ghi keyframe x/y/xoay/phóng to để mặt luôn ở giữa khung, thẳng đứng, cùng cỡ (hình như "giữ mặt giữa khung").
import { state, commit, toast } from '../core/store.js';
import { findClip, clipEnd, sourceTime, timelineTime, setFxKey } from '../core/model.js';
import { newEffect } from '../core/actions.js';
import { EFFECTS } from '../render/shaders.js';
import { runtime } from '../media/library.js';
import { frameToCanvas } from '../media/decoder.js';
import { eachFrame } from './scenes.js';
import { vgeo, uvToProject } from './tracker.js';
import { gaussSmooth, rdp } from './reframe.js';
import { loadFace, detectFaces, redFraction, skinLuma } from './face.js';

const SCAN_W = 640;
const median = (v) => { const s = [...v].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

function checkClip(id) {
  const f = findClip(state.project, id);
  if (!f || !['video', 'image'].includes(f.clip.type)) { toast('Chọn một clip video hoặc ảnh', 'warn'); return null; }
  const rt = runtime.get(f.clip.mediaId);
  if (f.clip.type === 'video' ? !rt?.blob : !rt?.img) { toast('Không đọc được nguồn của clip', 'warn'); return null; }
  return f.clip;
}

/**
 * Duyệt các khung của clip (ảnh: 1 khung; video: ~fps khung/giây, tối đa `max`) và gọi fn(canvas, tLocal) cho mỗi khung.
 * Trả về mảng kết quả của fn (bỏ null).
 */
export async function scanClip(clip, { fps = 4, max = 240, signal, onProgress, p0 = 0, p1 = 1 } = {}, fn) {
  const media = state.project.media[clip.mediaId], rt = runtime.get(clip.mediaId);
  const mw = media.width, mh = media.height, gh = Math.max(16, Math.round((SCAN_W * mh) / mw));
  const cv = document.createElement('canvas'); cv.width = SCAN_W; cv.height = gh;
  const out = [];
  if (clip.type === 'image') {
    cv.getContext('2d', { willReadFrequently: true }).drawImage(rt.img, 0, 0, SCAN_W, gh);
    const r = await fn(cv, 0); if (r) out.push(r);
    return out;
  }
  const sa = sourceTime(clip, clip.start), sb = sourceTime(clip, clipEnd(clip));
  const from = Math.min(sa, sb), to = Math.max(sa, sb);
  const step = Math.max(1 / fps, (to - from) / max);
  let last = -1;
  await eachFrame(rt.blob, { from, to, signal }, async (fr) => {
    const ts = fr.timestamp / 1e6;
    if (ts < from - 1e-3 || ts > to + 1e-3 || (last >= 0 && Math.abs(ts - last) < step - 1e-3)) { fr.close(); return; }
    last = ts;
    await frameToCanvas(fr, SCAN_W, gh, cv);
    fr.close();
    const r = await fn(cv, Math.max(0, timelineTime(clip, ts) - clip.start));
    if (r) out.push(r);
    onProgress?.(p0 + (p1 - p0) * Math.min(1, (ts - from) / Math.max(0.1, to - from)));
  });
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** Quét khuôn mặt (mặt to nhất mỗi khung). Trả về [{t, face, img?}] */
async function scanFaces(clip, opts, wantImg = false) {
  await loadFace();
  return scanClip(clip, opts, (cv, t) => {
    const faces = detectFaces(cv);
    if (!faces.length) return null;
    return { t, face: faces[0], n: faces.length, img: wantImg ? cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height) : null };
  });
}

function putEffect(clip, type, params) {
  clip.effects ||= [];
  let fx = clip.effects.find((e) => e.type === type);
  if (!fx) { fx = newEffect(type, EFFECTS[type]); clip.effects.push(fx); }
  fx.enabled = true;
  Object.assign(fx.params, params);
  return fx;
}

/** ✨ Làm đẹp tự động: dò mặt → mức trắng da hợp lý → thêm Làm đẹp da + Trắng da (+ khử mắt đỏ tự động nếu muốn) */
export async function autoBeautify(id, { whiten = true, redeye = true, signal, onProgress } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const shots = await scanFaces(clip, { fps: 1, max: 6, signal, onProgress }, true);
  const luma = shots.length ? median(shots.map((s) => skinLuma(s.img, s.face.skin))) : null;
  // da càng tối → nâng nhiều hơn; da đã sáng → nâng ít, tránh cháy
  const amount = luma == null ? 40 : luma < 0.42 ? 58 : luma < 0.55 ? 48 : luma < 0.68 ? 34 : 20;
  putEffect(clip, 'beauty', { soft: 50, whiten: 12, rosy: 12, sharp: 15 });
  if (whiten) putEffect(clip, 'skinwhite', { amount, tone: 55, glowa: 25 });
  if (redeye) putEffect(clip, 'redeye', { amount: 90, sens: 55 });
  commit('Làm đẹp tự động');
  toast(shots.length ? `Đã làm đẹp (tìm thấy khuôn mặt; da ${Math.round(luma * 100)}% sáng → trắng da ${amount}%)` : 'Không thấy khuôn mặt rõ — vẫn áp dụng làm đẹp theo vùng da (bạn có thể chỉnh trong tab Hiệu ứng)', shots.length ? 'ok' : 'warn');
  return { faces: shots.length, luma, amount };
}

/** 👁 Khử mắt đỏ: chỉ thêm hiệu ứng nếu thấy pixel đỏ thật trong đồng tử; vị trí mắt đi theo clip (keyframe) */
export async function removeRedEye(id, { signal, onProgress } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const media = state.project.media[clip.mediaId], W = state.project.width, H = state.project.height;
  const shots = await scanFaces(clip, { fps: 5, max: 200, signal, onProgress }, true);
  if (!shots.length) { toast('Không thấy khuôn mặt nào để khử mắt đỏ', 'warn'); return { faces: 0, red: 0 }; }
  let red = 0;
  const rows = shots.map((s) => {
    // bán kính đồng tử ≈ 0,1 khoảng cách hai mắt (pixel của ảnh quét)
    const eyePx = Math.hypot((s.face.eyes[1].u - s.face.eyes[0].u) * s.img.width, (s.face.eyes[1].v - s.face.eyes[0].v) * s.img.height);
    const rr = Math.max(2, eyePx * 0.12);
    const fr = s.face.eyes.map((e) => redFraction(s.img, e.u * s.img.width, e.v * s.img.height, rr));
    if (Math.max(...fr) > 0.12) red++;
    return { s, fr };
  });
  if (!red) { toast('Không thấy mắt đỏ trong clip (đồng tử không có vùng đỏ rực). Đã không thêm hiệu ứng.', 'warn'); return { faces: shots.length, red: 0 }; }
  const fx = putEffect(clip, 'redeye_pt', { x1: -1, y1: -1, x2: -1, y2: -1 });
  fx.keyframes = {};
  for (const { s } of rows) {
    const [a, b] = s.face.eyes.map((e) => uvToProject(clip, media.width, media.height, W, H, s.t, e.u, e.v));
    // toạ độ hiệu ứng: 0..1 theo khung dự án (y xuống như ảnh)
    for (const [name, v] of [['x1', a[0] / W], ['y1', a[1] / H], ['x2', b[0] / W], ['y2', b[1] / H]]) setFxKey(fx, name, s.t, +v.toFixed(4), 'linear');
  }
  if (clip.type === 'image') for (const n of ['x1', 'y1', 'x2', 'y2']) { fx.params[n] = fx.keyframes[n][0].v; }
  if (clip.type === 'image') delete fx.keyframes;
  commit('Khử mắt đỏ');
  toast(`Đã khử mắt đỏ (${red}/${shots.length} khung có mắt đỏ). Nếu clip đổi vị trí/phóng to sau đó, bấm lại để cập nhật.`, 'ok');
  return { faces: shots.length, red };
}

/**
 * 🎯 Căn chỉnh khuôn mặt: mặt luôn ở giữa khung (x/y), thẳng đứng (xoay) và cùng cỡ (phóng to) — ghi thành keyframe.
 * opts: upright (xoay cho thẳng), size (giữ cùng kích thước), center (đưa về giữa), targetY (0..1, vị trí dọc của giữa hai mắt), follow (độ mượt, giây)
 */
export async function alignFace(id, { upright = true, size = true, center = true, targetY = 0.42, smooth = 0.12, signal, onProgress } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const media = state.project.media[clip.mediaId], W = state.project.width, H = state.project.height;
  const isImg = clip.type === 'image';
  const shots = await scanFaces(clip, { fps: 8, max: 600, signal, onProgress });
  if (!shots.length) { toast('Không thấy khuôn mặt nào để căn chỉnh', 'warn'); return null; }
  // hình học gốc (không keyframe, scale 1, xoay 0) để tính vị trí mặt trong hệ toạ độ clip
  const base = { ...clip, keyframes: {}, transform: { ...clip.transform, x: 0, y: 0, scale: 1, rotation: 0 } };
  const g = vgeo(base, media.width, media.height, W, H, 0);
  const ratio = g.w / (media.width * g.kw); // pixel gốc → pixel dự án ở scale 1
  const rows = shots.map((s) => ({
    t: s.t,
    dx: g.fx * ((s.face.cu - g.cr.left) / g.kw - 0.5) * g.w,
    dy: g.fy * ((s.face.cv - g.cr.top) / g.kh - 0.5) * g.h,
    eye: (s.face.eye / SCAN_W) * media.width * ratio,
    roll: s.face.roll,
  }));
  // làm mượt theo thời gian (khuôn mặt thường dò rung nhẹ)
  const fps = rows.length > 1 && !isImg ? (rows.length - 1) / (rows[rows.length - 1].t - rows[0].t || 1) : 1;
  const sg = Math.max(0, smooth * fps);
  const sm = (k) => gaussSmooth(rows.map((r) => r[k]), sg);
  const dx = sm('dx'), dy = sm('dy'), eye = sm('eye'), roll = sm('roll');
  // video: giữ cỡ mặt trung vị của chính clip; ảnh: đưa về cỡ chuẩn (khoảng cách hai mắt ≈ 22% bề rộng khung) để nhiều ảnh khớp nhau
  const eye0 = isImg ? W * 0.22 : median(rows.map((r) => r.eye));
  const base0 = clip.transform || {};
  const pts = rows.map((r, i) => {
    const rot = upright ? -roll[i] : (base0.rotation || 0);
    const sc = size ? Math.max(0.4, Math.min(4, (base0.scale || 1) * eye0 / Math.max(1e-6, eye[i]))) : (base0.scale || 1);
    const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180);
    const px = sc * (dx[i] * c - dy[i] * s), py = sc * (dx[i] * s + dy[i] * c);
    const tx = center ? W / 2 : W / 2 + (base0.x || 0) + px, ty = center ? H * targetY : H / 2 + (base0.y || 0) + py;
    return { t: r.t, x: tx - W / 2 - px, y: ty - H / 2 - py, scale: sc, rot };
  });
  if (isImg) {
    const p = pts[0];
    clip.transform = { ...clip.transform, x: +p.x.toFixed(2), y: +p.y.toFixed(2), scale: +p.scale.toFixed(4), rotation: +p.rot.toFixed(2) };
    for (const k of ['x', 'y', 'scale', 'rotation']) delete clip.keyframes?.[k];
  } else {
    clip.keyframes ||= {};
    const put = (prop, key, tol, round) => {
      const series = rdp(pts.map((p) => ({ t: p.t, x: p[key], y: 0 })), tol);
      clip.keyframes[prop] = series.map((p) => ({ t: Math.max(0, +p.t.toFixed(3)), v: +p.x.toFixed(round), e: 'linear' }));
    };
    put('x', 'x', 1.5, 1); put('y', 'y', 1.5, 1); put('scale', 'scale', 0.004, 4); put('rotation', 'rot', 0.12, 2);
  }
  commit('Căn chỉnh khuôn mặt');
  toast(`Đã căn chỉnh khuôn mặt (${shots.length} mẫu${size ? ', cùng cỡ' : ''}${upright ? ', thẳng đứng' : ''}). Khi mặt bị che / ra khỏi khung, vị trí gần nhất được giữ.`, 'ok');
  return { samples: shots.length, rows: pts };
}

export function removeFaceAlign(id) {
  const f = findClip(state.project, id); if (!f) return;
  for (const k of ['x', 'y', 'scale', 'rotation']) delete f.clip.keyframes?.[k];
  f.clip.transform = { ...f.clip.transform, x: 0, y: 0, scale: 1, rotation: 0 };
  commit('Bỏ căn chỉnh khuôn mặt');
}

/** 🪄 Chỉnh dáng mặt: Mắt to + Thon mặt / V-line. Hiệu ứng warp lấy vị trí mắt / cằm từ khuôn mặt dò được (keyframe theo thời gian). */
export async function reshapeFace(id, { eyes = 35, slim = 30, signal, onProgress } = {}) {
  const clip = checkClip(id); if (!clip) return null;
  const media = state.project.media[clip.mediaId], W = state.project.width, H = state.project.height;
  const shots = await scanFaces(clip, { fps: 5, max: 200, signal, onProgress });
  if (!shots.length) { toast('Không thấy khuôn mặt nào để chỉnh dáng', 'warn'); return { faces: 0 }; }
  const P2 = (s, u, v) => uvToProject(clip, media.width, media.height, W, H, s.t, u, v);
  const fxE = eyes > 0 ? putEffect(clip, 'bigeyes', { amount: eyes, x1: -1, y1: -1, x2: -1, y2: -1 }) : null;
  const fxS = slim > 0 ? putEffect(clip, 'faceslim', { amount: slim, cx: -1, ey: -1, cy: -1 }) : null;
  if (fxE) fxE.keyframes = {}; if (fxS) fxS.keyframes = {};
  const put = (fx, name, t, v) => setFxKey(fx, name, t, +v.toFixed(4), 'linear');
  for (const s of shots) {
    const f = s.face, [a, b] = f.eyes.map((e) => P2(s, e.u, e.v)), ch = P2(s, f.chin.u, f.chin.v);
    if (fxE) { put(fxE, 'x1', s.t, a[0] / W); put(fxE, 'y1', s.t, a[1] / H); put(fxE, 'x2', s.t, b[0] / W); put(fxE, 'y2', s.t, b[1] / H); }
    if (fxS) { put(fxS, 'cx', s.t, ((a[0] + b[0]) / 2 + ch[0]) / 2 / W); put(fxS, 'ey', s.t, (a[1] + b[1]) / 2 / H); put(fxS, 'cy', s.t, ch[1] / H); }
  }
  if (clip.type === 'image') for (const fx of [fxE, fxS]) { if (!fx) continue; for (const n of Object.keys(fx.keyframes)) fx.params[n] = fx.keyframes[n][0].v; delete fx.keyframes; }
  commit('Chỉnh dáng mặt');
  toast(`Đã chỉnh dáng mặt (${[eyes > 0 && 'mắt to', slim > 0 && 'thon mặt'].filter(Boolean).join(' + ')}). Nếu đổi vị trí / phóng to clip sau đó, bấm lại để cập nhật. Nên đặt mức nhẹ — chỉnh quá tay sẽ méo nền.`, 'ok');
  return { faces: shots.length };
}
