// Bộ nạp MediaPipe Tasks Vision dùng chung cho Khuôn mặt AI (face.js), Tách nền (segment.js) và Đổi khung theo mặt (reframe.js).
// Thư viện + WASM: chỉ dùng bản ĐÓNG GÓI SẴN trong web/vendor/mediapipe/ (không còn tải mã từ CDN).
// Mô hình (dữ liệu, không phải mã): file cục bộ trước, thiếu thì tải từ Google Storage (loadModelBytes).
// Chỉ đóng gói bản WASM SIMD (mọi WebView2 / Chromium hiện hành đều có).
export const MP_VER = '0.10.21';
const LOCAL = new URL('../../vendor/mediapipe/', import.meta.url).href;

let visionP = null;
export const mediapipeSource = { src: null }; // 'local' | 'cdn' (để kiểm thử / chẩn đoán)

/** Nạp thư viện + bộ WASM: { tv, files } */
export function loadVision() {
  if (visionP) return visionP;
  visionP = (async () => {
    // chỉ dùng bản ĐÓNG GÓI SẴN: không còn rơi về import() thư viện từ CDN (mã chạy từ xa, không kiểm được toàn vẹn, bị CSP chặn)
    const head = await fetch(`${LOCAL}wasm/vision_wasm_internal.wasm`, { method: 'HEAD' }).catch(() => null);
    if (!head?.ok) throw new Error('Thiếu thư viện MediaPipe đóng gói sẵn (web/vendor/mediapipe) — hãy cài lại ứng dụng');
    const base = LOCAL.replace(/\/$/, '');
    const tv = await import(/* @vite-ignore */ `${base}/vision_bundle.mjs`);
    const files = await tv.FilesetResolver.forVisionTasks(`${base}/wasm`);
    mediapipeSource.src = 'local';
    return { tv, files };
  })().catch((e) => { visionP = null; throw e; });
  return visionP;
}

/** Tải mô hình: file cục bộ trước, rồi CDN (có lưu cache trình duyệt). */
export async function loadModelBytes(file, cdnUrl, cacheName) {
  try {
    const r = await fetch(`${LOCAL}${file}`);
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
  } catch { /* rơi về CDN */ }
  let cache = null;
  try { cache = await caches.open(cacheName); } catch { /* không có Cache API */ }
  let res = cache && (await cache.match(cdnUrl));
  if (!res) {
    res = await fetch(cdnUrl);
    if (!res.ok) throw new Error(`Tải mô hình thất bại (${res.status})`);
    cache?.put(cdnUrl, res.clone()).catch(() => {});
  }
  return new Uint8Array(await res.arrayBuffer());
}
