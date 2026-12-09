// Bộ nạp MediaPipe Tasks Vision dùng chung cho Khuôn mặt AI (face.js), Tách nền (segment.js) và Đổi khung theo mặt (reframe.js).
// Ưu tiên bản ĐÓNG GÓI SẴN trong web/vendor/mediapipe/ (chạy được khi không có mạng, không phụ thuộc CDN); nếu thiếu file
// (ví dụ bản cắt gọn) thì rơi về jsDelivr / Google Storage như trước và lưu cache trình duyệt.
// Chỉ đóng gói bản WASM SIMD (mọi WebView2 / Chromium hiện hành đều có); máy không có SIMD sẽ tự rơi về CDN.
export const MP_VER = '0.10.21';
const LOCAL = new URL('../../vendor/mediapipe/', import.meta.url).href;
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;

let visionP = null;
export const mediapipeSource = { src: null }; // 'local' | 'cdn' (để kiểm thử / chẩn đoán)

/** Nạp thư viện + bộ WASM: { tv, files } */
export function loadVision() {
  if (visionP) return visionP;
  visionP = (async () => {
    const attempt = async (base) => {
      const tv = await import(/* @vite-ignore */ `${base}/vision_bundle.mjs`);
      const files = await tv.FilesetResolver.forVisionTasks(`${base}/wasm`);
      return { tv, files };
    };
    try {
      // kiểm tra nhanh file WASM cục bộ có tồn tại không (import lỗi sẽ không nói rõ)
      const head = await fetch(`${LOCAL}wasm/vision_wasm_internal.wasm`, { method: 'HEAD' });
      if (!head.ok) throw new Error('thiếu WASM cục bộ');
      const r = await attempt(LOCAL.replace(/\/$/, ''));
      mediapipeSource.src = 'local';
      return r;
    } catch (e) {
      console.warn('MediaPipe cục bộ không dùng được, rơi về CDN:', e.message || e);
      const r = await attempt(CDN);
      mediapipeSource.src = 'cdn';
      return r;
    }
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
