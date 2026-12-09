// Worker chạy onnxruntime-web (WASM CPU) ngoài luồng giao diện: khi AI tăng độ phân giải / xoá vật thể chạy, giao diện vẫn mượt
// (chạy trên luồng chính, mỗi ô ~1 giây giao diện đơ hoàn toàn). Đa luồng WASM vẫn dùng được (worker lồng) khi trang được cô lập chéo nguồn.
// Giao thức: { id, type: 'create' | 'run' | 'release', key, bytes?, feeds?, threads? } → { id, ok, out?, error? }
const BASE = new URL('../../vendor/', import.meta.url).href;
let ortP = null;
const sessions = new Map();
const loadOrt = (threads) => (ortP ||= import(BASE + 'onnx/ort.webgpu.min.mjs').then((ort) => {
  ort.env.wasm.wasmPaths = BASE + 'onnx/';
  ort.env.wasm.numThreads = threads || 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  return ort;
}));

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'create') {
      const ort = await loadOrt(m.threads);
      sessions.set(m.key, await ort.InferenceSession.create(m.bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }));
      self.postMessage({ id: m.id, ok: true, threads: ort.env.wasm.numThreads, iso: self.crossOriginIsolated });
    } else if (m.type === 'run') {
      const ort = await loadOrt(), s = sessions.get(m.key);
      if (!s) throw new Error('Chưa nạp mô hình ' + m.key);
      const feeds = {};
      for (const [k, v] of Object.entries(m.feeds)) feeds[k] = new ort.Tensor(v.type, v.data, v.dims);
      const out = await s.run(feeds), res = {}, tr = [];
      for (const [k, t] of Object.entries(out)) { res[k] = { type: t.type, dims: t.dims, data: t.data }; tr.push(t.data.buffer); }
      self.postMessage({ id: m.id, ok: true, out: res }, tr);
    } else if (m.type === 'release') {
      await sessions.get(m.key)?.release?.();
      sessions.delete(m.key);
      self.postMessage({ id: m.id, ok: true });
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) });
  }
};
