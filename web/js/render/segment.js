// Tách nền AI: MediaPipe Selfie Segmenter (Google, Apache-2.0, mô hình ~250 KB) chạy trên máy bằng WASM.
// Trả về ma trận "độ chắc là người" 256×256 (0..255) để bộ dựng dùng làm alpha. Không gửi hình lên mạng.
const VER = '0.10.21';
const TV_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const CACHE = 'minkprocut-seg-v1';
export const SEG = 256;

export const segState = { status: 'idle', error: null }; // idle | loading | ready | error
let segP = null, seg = null, small = null, sctx = null, listeners = new Set();
export const onSegState = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const set = (status, error = null) => { segState.status = status; segState.error = error; for (const f of listeners) f(segState); };

async function modelBytes() {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch {}
  let res = cache && (await cache.match(MODEL_URL));
  if (!res) {
    res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`Tải mô hình thất bại (${res.status})`);
    cache?.put(MODEL_URL, res.clone()).catch(() => {});
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Tải thư viện + mô hình (1 lần, rồi lưu cache). Gọi nhiều lần an toàn. */
export function loadSegmenter() {
  if (seg) return Promise.resolve(seg);
  if (segP) return segP;
  set('loading');
  segP = (async () => {
    const tv = await import(/* @vite-ignore */ TV_URL);
    const files = await tv.FilesetResolver.forVisionTasks(WASM_URL);
    const buf = await modelBytes();
    seg = await tv.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: buf, delegate: 'CPU' },
      runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true,
    });
    set('ready');
    return seg;
  })().catch((e) => { segP = null; set('error', 'Không tải được mô hình tách nền (cần Internet lần đầu): ' + (e.message || e)); throw e; });
  return segP;
}

export const segmenterReady = () => !!seg;

/**
 * Tách người khỏi nền cho một nguồn ảnh (video/ảnh/canvas/ImageBitmap/VideoFrame).
 * Trả về Uint8Array SEG×SEG (0 = nền, 255 = người) hoặc null nếu mô hình chưa sẵn sàng.
 * `rgba` {data,w,h}: nguồn là bộ đệm RGBA thô (khi xuất file bằng bộ giải mã phần mềm).
 */
export function segment(source, rgba) {
  if (!seg) return null;
  if (!small) { small = document.createElement('canvas'); small.width = small.height = SEG; sctx = small.getContext('2d', { willReadFrequently: false }); }
  try {
    if (rgba) {
      const tmp = segment.tmp ||= document.createElement('canvas');
      if (tmp.width !== rgba.w || tmp.height !== rgba.h) { tmp.width = rgba.w; tmp.height = rgba.h; }
      tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.data.buffer, rgba.data.byteOffset, rgba.w * rgba.h * 4), rgba.w, rgba.h), 0, 0);
      sctx.drawImage(tmp, 0, 0, SEG, SEG);
    } else sctx.drawImage(source, 0, 0, SEG, SEG);
    const res = seg.segment(small);
    // selfie_segmenter: 1 lớp "người" (hoặc 2 lớp nền/người) → lấy lớp người
    const masks = res.confidenceMasks || [];
    const m = masks[masks.length > 1 ? 1 : 0];
    const f = m.getAsFloat32Array();
    const out = new Uint8Array(SEG * SEG);
    const n = Math.min(out.length, f.length);
    for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(255, Math.round(f[i] * 255)));
    res.close?.();
    return out;
  } catch (e) { console.warn('segment', e); return null; }
}
