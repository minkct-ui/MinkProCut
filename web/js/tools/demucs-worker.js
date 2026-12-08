// Worker tách giọng / nhạc (HTDemucs ONNX chạy bằng ONNX Runtime Web). Mô hình (~180 MB) tải 1 lần rồi lưu Cache của trình duyệt.
import { separate, SEG } from './demucs-core.js';

const ORT_VER = '1.18.0';
const ORT_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/esm/ort.min.js`;
const ORT_WASM = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
export const MODEL_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';
const CACHE = 'minkprocut-demucs-v1';

let ortP = null, sessP = null;
const aborts = new Map();

function getOrt() {
  ortP ||= import(/* @vite-ignore */ ORT_URL).then((m) => {
    const ort = m.InferenceSession ? m : m.default;
    ort.env.wasm.wasmPaths = ORT_WASM;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    return ort;
  }).catch((e) => { ortP = null; throw new Error('Không tải được ONNX Runtime (cần Internet lần đầu): ' + e.message); });
  return ortP;
}

async function fetchModel(url, onProgress) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch {}
  const hit = cache && (await cache.match(url));
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được mô hình Demucs (HTTP ${res.status})`);
  const total = +res.headers.get('content-length') || 180e6;
  const rd = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got, total); }
  const all = new Uint8Array(got);
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  try { await cache?.put(url, new Response(all.slice(), { headers: { 'content-type': 'application/octet-stream' } })); } catch {}
  return all;
}

function getSession(onDownload) {
  sessP ||= (async () => {
    const ort = await getOrt();
    const bytes = await fetchModel(MODEL_URL, onDownload);
    return { ort, sess: await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) };
  })().catch((e) => { sessP = null; throw e; });
  return sessP;
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'cancel') { aborts.get(m.id)?.abort(); return; }
  if (m.type !== 'run') return;
  const ac = new AbortController();
  aborts.set(m.id, ac);
  try {
    const { ort, sess } = await getSession((loaded, total) => postMessage({ type: 'progress', id: m.id, phase: 'download', loaded, total }));
    const runModel = async (mix, spec) => {
      const input = new Float32Array(2 * SEG); input.set(mix[0]); input.set(mix[1], SEG);
      const o = await sess.run({ input: new ort.Tensor('float32', input, [1, 2, SEG]), x: new ort.Tensor('float32', spec, [1, 4, 2048, 336]) });
      return { freq: o.output.data, time: o.add_67.data };
    };
    const r = await separate([m.left, m.right], runModel, { signal: ac.signal, onProgress: (p) => postMessage({ type: 'progress', id: m.id, phase: 'run', p }) });
    const out = [...r.vocals, ...r.other];
    postMessage({ type: 'result', id: m.id, vocals: r.vocals, other: r.other }, out.map((a) => a.buffer));
  } catch (err) {
    postMessage({ type: 'error', id: m.id, aborted: err?.name === 'AbortError', message: String(err?.message || err) });
  } finally { aborts.delete(m.id); }
};
