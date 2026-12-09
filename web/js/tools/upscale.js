// AI tăng độ phân giải ×2 (Swin2SR lightweight, chạy trên máy bằng onnxruntime-web: WebGPU nếu GPU thật nhanh hơn, không thì WASM CPU — không cần mạng; xem tools/onnx.js).
// Ảnh được chia ô 96×96 (lõi 64 + viền 16 mỗi bên bị bỏ đi để không lộ đường nối), suy luận từng ô rồi ghép.
// Clip video: dựng lại từng khung qua exportVideo (có `post` hook) → mã hoá → thêm thành media mới, giữ nguyên tiếng.
// GIỚI HẠN THẬT (đo ở container, CPU một luồng; GPU thật thường nhanh hơn — app tự đo, xem docs/BAN_GIAO.md) → khoảng 4–5 nghìn điểm ảnh gốc mỗi giây. Ảnh 640×360 ≈ 1 phút; video 30 khung/giây thì RẤT chậm
// (mỗi khung 320×180 ≈ 13 giây). Dùng cho ảnh và đoạn video ngắn / nhỏ; luôn có thanh tiến độ, ước lượng thời gian và nút huỷ.
import { state, commit } from '../core/store.js';
import { findClip, liveClip, srcRange, createClip, createProject } from '../core/model.js';
import { runtime, addMedia } from '../media/library.js';
import { runModel, getSession, modelLoadText } from './onnx.js';

export const UP = { scale: 2, tile: 96, margin: 16 };
export const upscaleStats = { pxPerSec: 4000 }; // cập nhật theo tốc độ đo được
const ceil8 = (n) => Math.ceil(n / 8) * 8;

/** Ước lượng giây cần để tăng độ phân giải `frames` khung cỡ w×h (tính cả phần ô thừa ở viền) */
export function estimateUpscale(w, h, frames = 1) {
  const M = UP.margin, tw = Math.min(UP.tile, ceil8(w + 2 * M)), th = Math.min(UP.tile, ceil8(h + 2 * M));
  const tiles = Math.ceil(w / (tw - 2 * M)) * Math.ceil(h / (th - 2 * M));
  return (tiles * tw * th * frames) / upscaleStats.pxPerSec;
}

/**
 * Tăng độ phân giải ×2 cho một canvas / ảnh. → canvas 2w×2h.
 * opts: { onProgress(0..1), signal, onTile }
 */
export async function upscaleCanvas(src, { onProgress, signal } = {}) {
  const w = src.naturalWidth || src.videoWidth || src.width, h = src.naturalHeight || src.videoHeight || src.height;
  if (!w || !h) throw new Error('Ảnh rỗng');
  const sc = UP.scale, M = UP.margin;
  const rd = document.createElement('canvas'); rd.width = w; rd.height = h;
  const rg = rd.getContext('2d', { willReadFrequently: true }); rg.drawImage(src, 0, 0);
  const img = rg.getImageData(0, 0, w, h).data;
  const TW = Math.min(UP.tile, ceil8(w + 2 * M)), TH = Math.min(UP.tile, ceil8(h + 2 * M)), CW = TW - 2 * M, CH = TH - 2 * M;
  const out = document.createElement('canvas'); out.width = w * sc; out.height = h * sc;
  const og = out.getContext('2d', { willReadFrequently: true });
  const oimg = og.createImageData(w * sc, h * sc), od = oimg.data;
  const nx = Math.ceil(w / CW), ny = Math.ceil(h / CH), total = nx * ny; let done = 0;
  const sess = await getSession('swin2sr');
  const tiles = []; for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) tiles.push([tx * CW, ty * CH]);
  const tStart = performance.now(); let next = 0;
  const one = async (cx, cy) => { // lõi bắt đầu tại (cx,cy); ô đọc từ (cx−M, cy−M), toạ độ kẹp vào ảnh
    const ox = cx - M, oy = cy - M, input = new Float32Array(3 * TW * TH);
    for (let y = 0; y < TH; y++) {
      const sy = Math.min(h - 1, Math.max(0, oy + y));
      for (let x = 0; x < TW; x++) {
        const sx = Math.min(w - 1, Math.max(0, ox + x)), i = (sy * w + sx) * 4, k = y * TW + x;
        input[k] = img[i] / 255; input[TW * TH + k] = img[i + 1] / 255; input[2 * TW * TH + k] = img[i + 2] / 255;
      }
    }
    const res = (await runModel('swin2sr', { pixel_values: { type: 'float32', data: input, dims: [1, 3, TH, TW] } })).reconstruction;
    const d = res.data, OW = TW * sc, OH = TH * sc;
    const cw = Math.min(CW, w - cx), ch = Math.min(CH, h - cy);
    for (let y = 0; y < ch * sc; y++) for (let x = 0; x < cw * sc; x++) {
      const si = (M * sc + y) * OW + (M * sc + x), di = ((cy * sc + y) * w * sc + (cx * sc + x)) * 4;
      for (let c = 0; c < 3; c++) { const v = d[c * OW * OH + si]; od[di + c] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255); }
      od[di + 3] = 255;
    }
    done++; onProgress?.(done / total);
  };
  // các ô độc lập: chạy song song trên bể worker (sess.parallel; chạy luồng chính thì 1), nhường giao diện giữa các ô
  const lane = async () => {
    while (next < tiles.length) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      const [cx, cy] = tiles[next++];
      await one(cx, cy);
      if (!sess.worker) await new Promise((r) => setTimeout(r, 0));
    }
  };
  await Promise.all(Array.from({ length: Math.min(tiles.length, sess.parallel || 1) }, lane));
  const rate = (total * TW * TH) / ((performance.now() - tStart) / 1000); if (isFinite(rate) && rate > 0) upscaleStats.pxPerSec = upscaleStats.pxPerSec * 0.5 + rate * 0.5;
  if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
  // kênh alpha (nếu có điểm trong suốt): nội suy hai tuyến — mạng không xử lý alpha
  let hasAlpha = false; for (let i = 3; i < img.length; i += 4) if (img[i] < 255) { hasAlpha = true; break; }
  if (hasAlpha) {
    const ac = document.createElement('canvas'); ac.width = w; ac.height = h; const ag = ac.getContext('2d', { willReadFrequently: true });
    const ai = ag.createImageData(w, h); for (let i = 0; i < w * h; i++) { ai.data[i * 4] = ai.data[i * 4 + 1] = ai.data[i * 4 + 2] = img[i * 4 + 3]; ai.data[i * 4 + 3] = 255; } ag.putImageData(ai, 0, 0);
    const bc = document.createElement('canvas'); bc.width = w * sc; bc.height = h * sc; const bg = bc.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(ac, 0, 0, w * sc, h * sc);
    const ad = bg.getImageData(0, 0, w * sc, h * sc).data; for (let i = 0; i < w * sc * h * sc; i++) od[i * 4 + 3] = ad[i * 4];
  }
  og.putImageData(oimg, 0, 0);
  return out;
}

const compensateFit = (clip, k) => { // fit 'none' = kích thước gốc của media → bù để clip hiện ra cùng cỡ
  if (['contain', 'cover', 'fill'].includes(clip.fit)) return;
  if (clip.transform) clip.transform.scale = (clip.transform.scale ?? 1) * k;
  for (const kf of clip.keyframes?.scale || []) if (typeof kf.v === 'number') kf.v *= k;
};
const blobOf = (cv, type = 'image/png') => new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Không tạo được ảnh'))), type));

/**
 * Tăng độ phân giải ×2 cho clip ảnh hoặc video. Media mới được thêm vào thư viện, clip trỏ sang media mới (bản gốc vẫn còn; Ctrl+Z hoàn tác).
 * opts: { onProgress(frac, text), signal }
 */
export async function upscaleClip(clipId, opts = {}) {
  const f = findClip(state.project, clipId);
  if (!f) throw new Error('Không tìm thấy clip');
  const { clip } = f, meta = state.project.media[clip.mediaId], rt = runtime.get(clip.mediaId);
  if (!meta || !rt) throw new Error('Clip chưa có media');
  const name = (clip.name || meta.name || 'clip').replace(/^🔍 ×2 – /, '');
  const prog = opts.onProgress || (() => {});
  await getSession('swin2sr', (p, ph) => prog(0, modelLoadText('swin2sr', p, ph)));
  if (clip.type === 'image') {
    const cv = await upscaleCanvas(rt.img, { signal: opts.signal, onProgress: (p) => prog(p, `Ô ảnh ${Math.round(p * 100)}%`) });
    const m = await addMedia(await blobOf(cv), { type: 'image', name: `🔍 ×2 – ${name}.png`, generated: 'upscale' });
    const c = liveClip(state.project, clipId);
    c.mediaId = m.id; compensateFit(c, 0.5);
    c.name = '🔍 ×2 – ' + name;
    commit('Tăng độ phân giải AI');
    return m;
  }
  if (clip.type !== 'video') throw new Error('Chỉ tăng độ phân giải được cho clip ảnh hoặc video');
  const { exportVideo } = await import('../engine/exporter.js');
  const sw = Math.round((meta.width || 0) / 2) * 2, sh = Math.round((meta.height || 0) / 2) * 2;
  if (!sw || !sh) throw new Error('Không biết kích thước video');
  const [a, b] = srcRange(clip), fps = Math.max(1, Math.min(60, Math.round(opts.fps || state.project.fps || 30)));
  const tp = createProject({ width: sw, height: sh, fps }); tp.media = { [meta.id]: meta };
  const tc = createClip('video', { mediaId: meta.id, name });
  Object.assign(tc, { start: 0, duration: Math.max(0.05, b - a), in: a, speed: 1, fit: 'fill', muted: false, volume: 1 });
  tp.tracks[0].clips.push(tc);
  const sc = document.createElement('canvas'); sc.width = sw; sc.height = sh; const sg = sc.getContext('2d', { willReadFrequently: true });
  const bitrate = Math.round(Math.min(40e6, Math.max(4e6, sw * sh * 4 * fps * 0.12)));
  let frames = 0; const total = Math.max(1, Math.round((b - a) * fps)), t0 = performance.now();
  const run = (format, codec) => exportVideo(tp, {
    width: sw * 2, height: sh * 2, renderWidth: sw, renderHeight: sh, fps, bitrate, format, codec, hardware: false, signal: opts.signal, loudness: undefined,
    post: async (canvas) => { sg.drawImage(canvas, 0, 0, sw, sh); const up = await upscaleCanvas(sc, { signal: opts.signal }); frames++;
      const el = (performance.now() - t0) / 1000; prog(frames / total, `Khung ${frames}/${total} · còn ~${Math.ceil((el / frames) * (total - frames))} giây`); return up; },
    onProgress: () => {},
  });
  // MP4/H.264 chỉ khi chính trình duyệt này cũng phát được (nếu không, media mới sẽ không xem được) và có bộ mã hoá; ngược lại WebM/VP9
  const canMp4 = !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"');
  let res, fmt = canMp4 ? 'mp4' : 'webm';
  try { res = await run(fmt, fmt === 'mp4' ? 'h264' : 'vp9'); }
  catch (e) { if (e?.name === 'AbortError' || fmt === 'webm') throw e; frames = 0; fmt = 'webm'; res = await run('webm', 'vp9'); }
  if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
  const m = await addMedia(new File([res.blob], `🔍 ×2 – ${name}.${fmt}`, { type: res.mime }), { type: 'video', name: `🔍 ×2 – ${name}.${fmt}`, generated: 'upscale' });
  const c = liveClip(state.project, clipId), rev = c.reverse ? b - a : 0;
  c.mediaId = m.id; c.in = rev; c.name = '🔍 ×2 – ' + name;
  compensateFit(c, 0.5);
  commit('Tăng độ phân giải AI');
  return m;
}
