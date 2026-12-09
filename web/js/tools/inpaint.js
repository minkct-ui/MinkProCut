// Xoá vật thể bằng AI (MI-GAN, Picsart AI Research) chạy trên máy qua onnxruntime-web — không cần mạng.
// Vùng cần xoá = hình mặt nạ của chính clip (chữ nhật / elip / vẽ tay, kể cả mặt nạ đã "bám vật" theo thời gian → xoá vật di chuyển).
// Mỗi khung: lấy vùng quanh vật + chút bối cảnh (≤ 512 px) → MI-GAN điền → dán lại CHỈ trong vùng cần xoá (phần còn lại giữ nguyên từng điểm ảnh).
// GIỚI HẠN THẬT: mô hình điền ảnh tĩnh từng khung, không biết chuyển động → video có thể nhấp nháy (tuỳ chọn “cảnh tĩnh” làm mượt theo thời gian),
// vật lớn trên nền phức tạp cho kết quả nhìn ra; không "dựng lại" thứ bị che hoàn toàn. Khoảng 2–4 giây mỗi khung trên CPU một luồng.
import { state, commit } from '../core/store.js';
import { findClip, liveClip, srcRange, createClip, createProject, evalKeys, timelineTime } from '../core/model.js';
import { runtime, addMedia } from '../media/library.js';
import { maskPointsAt, traceMask } from '../core/maskpath.js';
import { runModel, getSession, modelLoadText } from './onnx.js';
import { temporalFill, donorStep, fillSmallHoles } from './cleanplate.js';

export const INPAINT = { maxSide: 512, align: 64, dilate: 6, feather: 3 };
export const INPAINT_TYPES = ['rect', 'ellipse', 'poly'];
const ceilTo = (n, k) => Math.max(k, Math.ceil(n / k) * k);
const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** Có vùng xoá hợp lệ không (mặt nạ hình chữ nhật / elip / vẽ tay)? */
export const hasRemoveRegion = (clip) => INPAINT_TYPES.includes(clip?.mask?.type) && (clip.mask.type !== 'poly' || (clip.mask.points?.length || 0) >= 3 || (clip.mask.pointKeys?.[0]?.points?.length || 0) >= 3);

/**
 * Vẽ vùng mặt nạ của clip tại thời điểm `local` (giây từ đầu clip) lên canvas w×h = ảnh NGUỒN (trắng = cần xoá, đen = giữ).
 * Theo đúng cách bộ dựng hình hiểu mặt nạ: toạ độ theo khung đã cắt (crop), bám vật `clip.maskKeys`, xoay, hình vẽ tay có tay cầm Bezier.
 * `aspect` = tỉ lệ rộng/cao của lớp khi hiển thị (mặc định theo ảnh nguồn đã cắt; fit='fill' thì theo khung dự án).
 */
export function maskRegion(clip, local, w, h, { aspect } = {}) {
  const out = cv(w, h), g = out.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const mk = clip.mask;
  if (!mk || !INPAINT_TYPES.includes(mk.type)) return out;
  const cr = clip.crop || { left: 0, right: 0, top: 0, bottom: 0 };
  const lw = Math.max(1, Math.round(w * (1 - cr.left - cr.right))), lh = Math.max(1, Math.round(h * (1 - cr.top - cr.bottom)));
  const asp = aspect || (clip.fit === 'fill' ? state.project.width / state.project.height : lw / lh);
  const layer = cv(lw, lh), lg = layer.getContext('2d');
  lg.fillStyle = '#fff';
  const k = clip.maskKeys;
  if (mk.type === 'poly') {
    const pts = maskPointsAt(mk, local);
    if (pts.length >= 3) {
      lg.save();
      if (k) {
        const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length * lw, cy = pts.reduce((a, q) => a + q[1], 0) / pts.length * lh;
        const dx = evalKeys(k.dx, local, 0) * lw, dy = evalKeys(k.dy, local, 0) * lh, rot = (evalKeys(k.rot, local, 0) * Math.PI) / 180, sc = evalKeys(k.scale, local, 1);
        lg.translate(cx + dx, cy + dy); lg.rotate(rot); lg.scale(sc, sc); lg.translate(-cx, -cy);
      }
      lg.beginPath(); traceMask(lg, pts, lw, lh, mk.curve || 0); lg.fill();
      lg.restore();
    }
  } else {
    const ev = (key, base) => (k ? evalKeys(k[key], local, base) : base);
    const x = ev('x', mk.x ?? 0.5), y = ev('y', mk.y ?? 0.5), mw = ev('w', mk.w ?? 0.5), mh = ev('h', mk.h ?? 0.5), rot = ev('rotation', mk.rotation || 0);
    const hx = mw * 0.5 * asp * lh, hy = mh * 0.5 * lh; // nửa kích thước tính bằng điểm ảnh (đơn vị của shader: chiều cao = 1, chiều rộng nhân tỉ lệ)
    lg.save(); lg.translate(x * lw, y * lh); lg.rotate((-rot * Math.PI) / 180); lg.beginPath();
    if (mk.type === 'ellipse') lg.ellipse(0, 0, Math.max(0.5, hx), Math.max(0.5, hy), 0, 0, Math.PI * 2);
    else { const r = Math.min(hx, hy) * (mk.roundness || 0); lg.roundRect ? lg.roundRect(-hx, -hy, hx * 2, hy * 2, r) : lg.rect(-hx, -hy, hx * 2, hy * 2); }
    lg.fill(); lg.restore();
  }
  g.drawImage(layer, Math.round(cr.left * w), Math.round(cr.top * h), lw, lh);
  return out;
}

function bboxOf(data, w, h, thr = 127) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** Nở mặt nạ ~r điểm ảnh (làm mờ rồi ngưỡng) để phủ cả viền / bóng đổ của vật */
function dilate(mask, r) {
  if (r <= 0) return mask;
  const o = cv(mask.width, mask.height), g = o.getContext('2d', { willReadFrequently: true });
  g.filter = `blur(${Math.max(0.5, r / 1.6)}px)`; g.drawImage(mask, 0, 0); g.filter = 'none';
  const im = g.getImageData(0, 0, o.width, o.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] > 14 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return o;
}

/**
 * Điền vùng mặt nạ (trắng) của `src` bằng MI-GAN. → canvas mới cùng cỡ; ngoài vùng giữ nguyên. Trả về null nếu mặt nạ rỗng.
 * opts: { dilate, feather, signal, prev: {canvas, blend} } (prev: làm mượt theo khung trước trong vùng điền)
 */
export async function inpaintCanvas(src, mask, opts = {}) {
  const w = src.width, h = src.height;
  const mg = dilate(mask, opts.dilate ?? INPAINT.dilate), md = mg.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const bb = bboxOf(md, w, h); if (!bb) return null;
  if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
  const bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0, pad = Math.max(24, Math.round(Math.max(bw, bh) * 0.75));
  const cx0 = Math.max(0, bb.x0 - pad), cy0 = Math.max(0, bb.y0 - pad), cx1 = Math.min(w, bb.x1 + pad), cy1 = Math.min(h, bb.y1 + pad), cw = cx1 - cx0, ch = cy1 - cy0;
  const sc = Math.min(2, INPAINT.maxSide / Math.max(cw, ch)); // thu nhỏ nếu vùng lớn hơn 512, phóng tối đa ×2 nếu nhỏ
  const tw = ceilTo(Math.min(INPAINT.maxSide, Math.round(cw * sc)), INPAINT.align), th = ceilTo(Math.min(INPAINT.maxSide, Math.round(ch * sc)), INPAINT.align);
  const ic = cv(tw, th), ig = ic.getContext('2d', { willReadFrequently: true }); ig.imageSmoothingQuality = 'high'; ig.drawImage(src, cx0, cy0, cw, ch, 0, 0, tw, th);
  const mc = cv(tw, th), mgc = mc.getContext('2d', { willReadFrequently: true }); mgc.drawImage(mg, cx0, cy0, cw, ch, 0, 0, tw, th);
  const id = ig.getImageData(0, 0, tw, th).data, mdat = mgc.getImageData(0, 0, tw, th).data, n = tw * th;
  const img = new Uint8Array(3 * n), msk = new Uint8Array(n);
  for (let i = 0; i < n; i++) { img[i] = id[i * 4]; img[n + i] = id[i * 4 + 1]; img[2 * n + i] = id[i * 4 + 2]; msk[i] = mdat[i * 4] > 127 ? 0 : 255; } // MI-GAN: 0 = chỗ cần điền, 255 = giữ
  await getSession('migan');
  const res = (await runModel('migan', { image: { type: 'uint8', data: img, dims: [1, 3, th, tw] }, mask: { type: 'uint8', data: msk, dims: [1, 1, th, tw] } })).result.data;
  const rc = cv(tw, th), rg = rc.getContext('2d'), ri = rg.createImageData(tw, th);
  for (let i = 0; i < n; i++) { ri.data[i * 4] = res[i]; ri.data[i * 4 + 1] = res[n + i]; ri.data[i * 4 + 2] = res[2 * n + i]; ri.data[i * 4 + 3] = 255; } rg.putImageData(ri, 0, 0);
  // dán lại: chỉ trong vùng mặt nạ (đã nở), mép làm mềm
  const fill = cv(cw, ch), fg = fill.getContext('2d', { willReadFrequently: true }); fg.imageSmoothingQuality = 'high'; fg.drawImage(rc, 0, 0, cw, ch);
  const fd = fg.getImageData(0, 0, cw, ch);
  if (opts.prev?.canvas && opts.prev.canvas.width === w && opts.prev.canvas.height === h) { // làm mượt theo thời gian trong vùng điền
    const pd = opts.prev.canvas.getContext('2d', { willReadFrequently: true }).getImageData(cx0, cy0, cw, ch).data, a = opts.prev.blend ?? 0.5;
    for (let i = 0; i < fd.data.length; i += 4) for (let c = 0; c < 3; c++) fd.data[i + c] = Math.round(fd.data[i + c] * (1 - a) + pd[i + c] * a);
  }
  const soft = cv(w, h), sg = soft.getContext('2d', { willReadFrequently: true }); sg.filter = `blur(${opts.feather ?? INPAINT.feather}px)`; sg.drawImage(mg, 0, 0); sg.filter = 'none';
  const sd = sg.getImageData(0, 0, w, h).data;
  const out = cv(w, h), og = out.getContext('2d', { willReadFrequently: true }); og.drawImage(src, 0, 0);
  const od = og.getImageData(0, 0, w, h);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const gi = ((cy0 + y) * w + cx0 + x) * 4, a = md[gi] > 127 ? 1 : sd[gi] / 255; // trong vùng: 1; ngoài vùng: chỉ phần mép mờ
    if (a <= 0.004) continue;
    const fi = (y * cw + x) * 4;
    for (let c = 0; c < 3; c++) od.data[gi + c] = Math.round(od.data[gi + c] * (1 - a) + fd.data[fi + c] * a);
  }
  og.putImageData(od, 0, 0);
  return out;
}

const blobOf = (c, type = 'image/png') => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Không tạo được ảnh'))), type));

/**
 * Xoá vật thể trong vùng mặt nạ của clip ảnh / video. Media mới được thêm vào thư viện, clip trỏ sang media mới và bỏ mặt nạ
 * (bản gốc vẫn còn; Ctrl+Z hoàn tác). opts: { onProgress(frac, text), signal, stable (làm mượt theo thời gian), fps }
 */
export async function removeObjectClip(clipId, opts = {}) {
  const f = findClip(state.project, clipId);
  if (!f) throw new Error('Không tìm thấy clip');
  const { clip } = f, meta = state.project.media[clip.mediaId], rt = runtime.get(clip.mediaId);
  if (!meta || !rt) throw new Error('Clip chưa có media');
  if (!hasRemoveRegion(clip)) throw new Error('Hãy vẽ mặt nạ (chữ nhật / elip / vẽ tay) quanh vật cần xoá trước');
  const name = (clip.name || meta.name || 'clip').replace(/^🧽 /, ''), prog = opts.onProgress || (() => {});
  const finish = (m, newIn) => {
    const c = liveClip(state.project, clipId);
    c.mediaId = m.id; c.in = newIn; c.name = '🧽 ' + name;
    c.mask = { ...c.mask, type: 'none' }; delete c.maskKeys; delete c.maskTrack;
    commit('Xoá vật thể AI');
  };
  await getSession('migan', (p, ph) => prog(0, modelLoadText('migan', p, ph)));
  if (clip.type === 'image') {
    const w = rt.img.naturalWidth || rt.img.width, h = rt.img.naturalHeight || rt.img.height;
    const s = cv(w, h); s.getContext('2d').drawImage(rt.img, 0, 0);
    const out = (await inpaintCanvas(s, maskRegion(clip, 0, w, h), { signal: opts.signal })) || s;
    if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    prog(1, 'Xong');
    const m = await addMedia(await blobOf(out), { type: 'image', name: `🧽 ${name}.png`, generated: 'inpaint' });
    finish(m, 0); return m;
  }
  if (clip.type !== 'video') throw new Error('Chỉ xoá vật thể được trong clip ảnh hoặc video');
  const { exportVideo } = await import('../engine/exporter.js');
  const sw = Math.round((meta.width || 0) / 2) * 2, sh = Math.round((meta.height || 0) / 2) * 2;
  if (!sw || !sh) throw new Error('Không biết kích thước video');
  const [a, b] = srcRange(clip), fps = Math.max(1, Math.min(60, Math.round(opts.fps || state.project.fps || 30)));
  const tp = createProject({ width: sw, height: sh, fps }); tp.media = { [meta.id]: meta };
  const tc = createClip('video', { mediaId: meta.id, name });
  Object.assign(tc, { start: 0, duration: Math.max(0.05, b - a), in: a, speed: 1, fit: 'fill', muted: false, volume: 1 });
  tp.tracks[0].clips.push(tc);
  const sc = cv(sw, sh), sg = sc.getContext('2d', { willReadFrequently: true });
  const total = Math.max(1, Math.round((b - a) * fps)), t0 = performance.now(); let frames = 0, prev = null;
  const localAt = (t) => Math.max(0, timelineTime(clip, a + t) - clip.start);
  // ---- nền thật từ khung khác (mặc định bật): lượt 1 gom vùng quanh vật của các khung làm “khung cho” ----
  const tmp = opts.temporal !== false ? await collectDonors(tp, clip, { sw, sh, fps, total, localAt, signal: opts.signal, prog }) : null;
  const st = { holes: 0, real: 0, ai: 0 };
  const bitrate = Math.round(Math.min(40e6, Math.max(4e6, sw * sh * fps * 0.12)));
  const canMp4 = !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"');
  const run = (format, codec) => exportVideo(tp, {
    width: sw, height: sh, fps, bitrate, format, codec, hardware: false, signal: opts.signal, onProgress: () => {},
    post: async (canvas, i, t) => {
      sg.drawImage(canvas, 0, 0, sw, sh);
      let mask = maskRegion(clip, localAt(t), sw, sh); // thời điểm tương ứng trong clip gốc (có tốc độ / phát ngược)
      if (tmp) { // điền bằng điểm ảnh thật của khung khác; chỉ phần chưa bao giờ lộ nền mới cần AI
        const R = tmp.R, cur = sg.getImageData(R.x, R.y, R.w, R.h), bits = cropBits(dilate(mask, INPAINT.dilate), R);
        const donors = tmp.frames.filter((d) => d.i !== i).map((d) => ({ img: d.img, mask: d.mask, dist: d.i - i }));
        const r = temporalFill(cur.data, bits, R.w, R.h, donors, { maxDonors: 64 });
        st.holes += r.holes; st.real += r.filled;
        let left = r.holes - r.filled;
        if (left && left <= 64 && r.filled) left = fillSmallHoles(r.out, r.remain, R.w, R.h); // vài điểm sót: lấp từ lân cận, khỏi gọi AI
        if (r.filled) { cur.data.set(r.out); sg.putImageData(cur, R.x, R.y); }
        mask = left > 0 ? bitsToMask(r.remain, R, sw, sh) : null;
      }
      const filled = mask ? await inpaintCanvas(sc, mask, { signal: opts.signal, dilate: tmp ? 2 : undefined, prev: opts.stable ? { canvas: prev, blend: 0.5 } : null }) : null;
      if (filled) st.ai++;
      frames++; const el = (performance.now() - t0) / 1000;
      prog((tmp ? 0.3 : 0) + (tmp ? 0.7 : 1) * (frames / total), `Khung ${frames}/${total}${tmp ? ` · nền thật ${st.holes ? Math.round((100 * st.real) / st.holes) : 100}% · AI ${st.ai} khung` : ''} · còn ~${Math.ceil((el / frames) * (total - frames))} giây`);
      if (tmp && !filled) { prev = null; return sc; }
      if (!filled) { prev = null; return canvas; }
      prev = filled; return filled;
    },
  });
  let res, fmt = canMp4 ? 'mp4' : 'webm';
  try { res = await run(fmt, fmt === 'mp4' ? 'h264' : 'vp9'); }
  catch (e) { if (e?.name === 'AbortError' || fmt === 'webm') throw e; frames = 0; prev = null; fmt = 'webm'; res = await run('webm', 'vp9'); }
  if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
  const m = await addMedia(new File([res.blob], `🧽 ${name}.${fmt}`, { type: res.mime }), { type: 'video', name: `🧽 ${name}.${fmt}`, generated: 'inpaint' });
  finish(m, clip.reverse ? b - a : 0);
  m.inpaintStats = { frames: total, aiFrames: st.ai, realFraction: st.holes ? st.real / st.holes : null, temporal: !!tmp };
  return m;
}

/** Cắt vùng R của mặt nạ (canvas trắng/đen) → Uint8Array 0/1 */
function cropBits(mask, R) {
  const d = mask.getContext('2d', { willReadFrequently: true }).getImageData(R.x, R.y, R.w, R.h).data, out = new Uint8Array(R.w * R.h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] > 127 ? 1 : 0;
  return out;
}
/** Ngược lại: bit trong vùng R → canvas mặt nạ cỡ khung */
function bitsToMask(bits, R, w, h) {
  const c = cv(w, h), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const im = g.createImageData(R.w, R.h);
  for (let i = 0; i < bits.length; i++) { const v = bits[i] ? 255 : 0; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, R.x, R.y); return c;
}

/**
 * Lượt 1 của “nền thật”: vùng R = hợp mọi mặt nạ (đã nở) + vành đai; dựng lại clip (không mã hoá cỡ thật) và giữ ảnh vùng R + mặt nạ
 * của một số khung (bước nhảy theo ngân sách bộ nhớ) làm khung cho. → { R, frames: [{ i, img, mask }] } hoặc null nếu mặt nạ rỗng.
 */
async function collectDonors(tp, clip, { sw, sh, fps, total, localAt, signal, prog }) {
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const d = dilate(maskRegion(clip, localAt(i / fps), sw, sh), INPAINT.dilate).getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
    const bb = bboxOf(d, sw, sh); if (!bb) continue;
    x0 = Math.min(x0, bb.x0); y0 = Math.min(y0, bb.y0); x1 = Math.max(x1, bb.x1); y1 = Math.max(y1, bb.y1);
  }
  if (x1 < 0) return null;
  const pad = 14, R = { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad) };
  R.w = Math.min(sw, x1 + pad) - R.x; R.h = Math.min(sh, y1 + pad) - R.y;
  const step = donorStep(total, R.w * R.h * 5), frames = [];
  const g = cv(sw, sh).getContext('2d', { willReadFrequently: true }), tiny = cv(64, 64);
  const { exportVideo } = await import('../engine/exporter.js');
  await exportVideo(tp, {
    width: 64, height: 64, renderWidth: sw, renderHeight: sh, fps, bitrate: 2e5, format: 'webm', codec: 'vp9', hardware: false, audio: false, signal, onProgress: () => {},
    post: async (canvas, i, t) => {
      if (i % step === 0) {
        g.drawImage(canvas, 0, 0, sw, sh);
        frames.push({ i, img: g.getImageData(R.x, R.y, R.w, R.h).data, mask: cropBits(dilate(maskRegion(clip, localAt(t), sw, sh), INPAINT.dilate), R) });
      }
      prog(0.3 * ((i + 1) / total), `Đang gom nền thật từ các khung… ${i + 1}/${total}`);
      return tiny;
    },
  });
  return { R, frames, step };
}
