// Chạy mô hình ONNX ngay trong ứng dụng (onnxruntime-web, WASM CPU) — dùng cho AI tăng độ phân giải và xoá vật thể.
// Runtime và mô hình đóng gói sẵn trong web/vendor/ (không cần mạng, không gửi gì đi). Xem web/vendor/onnx/NOTICE.md, web/vendor/models/NOTICE.md.
const BASE = new URL('../../vendor/', import.meta.url).href;

export const MODELS = {
  swin2sr: { file: 'models/swin2sr-lightweight-x2.onnx', name: 'Swin2SR lightweight ×2', mb: 8 },
  migan: { file: 'models/migan.onnx', name: 'MI-GAN', mb: 28 },
};

let ortP = null;
/** Nạp onnxruntime-web một lần. Đa luồng chỉ khi trang được cô lập chéo nguồn (SharedArrayBuffer); không thì 1 luồng. */
export function loadOrt() {
  ortP ||= import(BASE + 'onnx/ort.wasm.min.mjs').then((ort) => {
    ort.env.wasm.wasmPaths = BASE + 'onnx/';
    ort.env.wasm.numThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    ort.env.wasm.proxy = false;
    ort.env.logLevel = 'error';
    return ort;
  }, (e) => { ortP = null; throw e; });
  return ortP;
}

const sessions = new Map(); // khoá → Promise<InferenceSession>
const stats = { loaded: [], runs: 0 };
export const onnxStats = stats;

async function fetchBytes(url, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Không tải được mô hình (${r.status}): ${url}`);
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total || !onProgress) return new Uint8Array(await r.arrayBuffer());
  const out = new Uint8Array(total); let n = 0; const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.set(value, n); n += value.length; onProgress(Math.min(1, n / total)); }
  return n === total ? out : out.subarray(0, n);
}

/** Phiên suy luận của mô hình `key` (giữ lại để dùng lần sau). onProgress(0..1) báo tiến độ nạp. */
export function getSession(key, onProgress) {
  const m = MODELS[key]; if (!m) throw new Error('Mô hình không có: ' + key);
  if (!sessions.has(key)) {
    sessions.set(key, (async () => {
      const [ort, bytes] = await Promise.all([loadOrt(), fetchBytes(BASE + m.file, onProgress)]);
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      stats.loaded.push(key);
      return s;
    })().catch((e) => { sessions.delete(key); throw e; }));
  }
  return sessions.get(key);
}

/** Giải phóng bộ nhớ của mô hình (ví dụ sau khi xong một lần xử lý dài) */
export async function releaseModel(key) {
  const p = sessions.get(key); if (!p) return;
  sessions.delete(key);
  try { await (await p).release?.(); } catch { /* đã giải phóng */ }
}

export async function runModel(key, feeds) {
  const [ort, s] = await Promise.all([loadOrt(), getSession(key)]);
  const t = {}; for (const [k, v] of Object.entries(feeds)) t[k] = new ort.Tensor(v.type, v.data, v.dims);
  stats.runs++;
  return s.run(t);
}
