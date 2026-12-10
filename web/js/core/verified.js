// Tải file lớn từ mạng (WASM / dữ liệu) và CHỈ dùng khi khớp SHA-256 ghi sẵn trong mã — chạy được cả trong worker (không đụng DOM).
// Mã JavaScript luôn đóng gói sẵn trong web/vendor; chỉ phần nhị phân lớn mới tải khi dùng, để bộ cài không phình mà vẫn không chạy thứ lạ.

/** Các file tải khi dùng: url → sha256 (hex). Đổi phiên bản thì phải đổi cả mã kiểm. */
export const PINNED = {
  // onnxruntime-web 1.22.0-dev gói trong transformers.js 3.8.1 (Whisper, dịch) — web/vendor/transformers/NOTICE.md
  tfWasm: { url: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/ort-wasm-simd-threaded.jsep.wasm', sha256: 'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39', mb: 21.6 },
  // piper-phonemize (espeak-ng) cho giọng đọc tiếng Việt — web/vendor/piper/NOTICE.md
  phWasm: { url: 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm', sha256: 'b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6', mb: 0.6 },
  phData: { url: 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data', sha256: '29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c', mb: 18.1 },
};

const CACHE = 'minkprocut-pinned-v1';

export async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const inflight = new Map();
/**
 * Trả về ArrayBuffer của file đã kiểm SHA-256. Có trong Cache mà sai mã (hỏng / bị sửa) thì bỏ và tải lại.
 * @param {{url:string, sha256:string}} pin
 */
export function fetchVerified(pin, onProgress) {
  if (inflight.has(pin.url)) return inflight.get(pin.url);
  const p = (async () => {
    let cache = null;
    try { cache = await caches.open(CACHE); } catch { /* không có Cache Storage */ }
    const hit = cache && (await cache.match(pin.url));
    if (hit) {
      const buf = await hit.arrayBuffer();
      if ((await sha256Hex(buf)) === pin.sha256) return buf;
      await cache.delete(pin.url);
    }
    const res = await fetch(pin.url);
    if (!res.ok) throw new Error(`Tải thất bại (HTTP ${res.status}): ${pin.url}`);
    const total = +res.headers.get('content-length') || 0;
    const rd = res.body?.getReader();
    let buf;
    if (rd) {
      const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got, total); }
      const all = new Uint8Array(got); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; }
      buf = all.buffer;
    } else buf = await res.arrayBuffer();
    if ((await sha256Hex(buf)) !== pin.sha256) throw new Error('File tải về không khớp mã SHA-256 ghi sẵn — đã bỏ để an toàn (' + pin.url.split('/').pop() + ')');
    try { await cache?.put(pin.url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })); } catch { /* đầy cache: vẫn dùng được lần này */ }
    return buf;
  })();
  inflight.set(pin.url, p);
  p.catch(() => {}).finally(() => inflight.delete(pin.url));
  return p;
}
