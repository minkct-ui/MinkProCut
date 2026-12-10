// Nạp transformers.js ĐÓNG GÓI SẴN (web/vendor/transformers) cho worker Whisper / dịch.
// Phần JS (thư viện + “keo” WASM .mjs) nằm trong bộ cài; tệp WASM 21,6 MB tải khi dùng lần đầu và chỉ dùng khi khớp SHA-256 (core/verified.js).
import { PINNED, fetchVerified } from '../core/verified.js';

const VENDOR = new URL('../../vendor/transformers/', import.meta.url).href;
let tfP = null;

export function getTF(what = 'thư viện AI', onProgress) {
  tfP ||= (async () => {
    const [m, wasm] = await Promise.all([
      import(VENDOR + 'transformers.min.js'),
      fetchVerified(PINNED.tfWasm, onProgress),
    ]);
    const w = m.env.backends.onnx.wasm;
    w.wasmPaths = { mjs: VENDOR + 'ort-wasm-simd-threaded.jsep.mjs' }; // keo JS lấy từ bộ cài, không từ CDN
    w.wasmBinary = wasm;                                                // nhị phân đã kiểm SHA-256
    w.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    m.env.allowLocalModels = false;
    m.env.useBrowserCache = true;
    return m;
  })().catch((e) => { tfP = null; throw new Error(`Không nạp được ${what} (lần đầu cần Internet để tải phần WASM): ${e.message}`); });
  return tfP;
}
