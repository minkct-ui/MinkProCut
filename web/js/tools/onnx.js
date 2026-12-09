// Chạy mô hình ONNX ngay trong ứng dụng (onnxruntime-web: WebGPU nếu GPU thật nhanh hơn, không thì WASM CPU) — dùng cho AI tăng độ phân giải và xoá vật thể.
// Runtime đóng gói sẵn trong web/vendor/onnx. Mô hình: dùng bản trong web/vendor/models nếu có (bản dev / kiểm thử), không thì TẢI KHI DÙNG
// từ Hugging Face (ghim theo commit + so SHA-256 cố định trong mã) rồi giữ trong Cache Storage để lần sau chạy offline. Bộ cài Windows
// không đóng gói mô hình (CI xoá web/vendor/models/*.onnx trước khi build) → nhẹ hơn ~28 MB. Xem web/vendor/models/NOTICE.md.
import { prefs } from '../core/prefs.js';
const BASE = new URL('../../vendor/', import.meta.url).href;

export const MODELS = {
  swin2sr: {
    file: 'models/swin2sr-lightweight-x2.onnx', name: 'Swin2SR lightweight ×2', mb: 8, bytes: 8078888,
    url: 'https://huggingface.co/Xenova/swin2SR-lightweight-x2-64/resolve/92a21aca5713f20faf9a87590cdfbdce2e34112c/onnx/model.onnx',
    sha256: 'c2abbfe0cc8e685b5e11964970f8ebe3d24072e904fd5545a30ac31ec1e110db',
  },
  migan: {
    file: 'models/migan.onnx', name: 'MI-GAN', mb: 28, bytes: 28079181,
    url: 'https://huggingface.co/anyisalin/migan-onnx/resolve/a8be381d5206abb962386d8ef4bd6e08363bb520/onnx/migan_pipeline.onnx',
    sha256: '6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b',
  },
};
export const MODEL_CACHE = 'mink-ai-models-v1';

const ORT_VER = '1.31.1';
const EP_KEY = 'mink.ortEp';
const sessions = new Map(); // khoá → Promise<InferenceSession>
const epOf = new WeakMap(); // phiên → 'webgpu' | 'wasm'
const stats = { loaded: [], runs: 0, ep: null, gpu: null, tune: null, source: {} };
export const onnxStats = stats;

let ortP = null;
/** Nạp onnxruntime-web (bản có WebGPU) một lần. Đa luồng CPU chỉ khi trang được cô lập chéo nguồn (SharedArrayBuffer); không thì 1 luồng. */
export function loadOrt() {
  ortP ||= import(BASE + 'onnx/ort.webgpu.min.mjs').then((ort) => {
    ort.env.wasm.wasmPaths = BASE + 'onnx/';
    ort.env.wasm.numThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    ort.env.wasm.proxy = false;
    ort.env.logLevel = 'error';
    return ort;
  }, (e) => { ortP = null; throw e; });
  return ortP;
}

/** Thông tin GPU cho WebGPU; soft = bộ giả lập bằng CPU (SwiftShader, llvmpipe, Basic Render…) — chậm hơn CPU thường nhiều lần nên không dùng */
export async function gpuInfo() {
  try {
    if (!navigator.gpu) return null;
    const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!a) return null;
    const i = a.info || (await a.requestAdapterInfo?.().catch(() => null)) || {};
    const desc = [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ').trim() || 'GPU';
    return { desc, soft: !!a.isFallbackAdapter || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(desc) };
  } catch { return null; }
}

const readEp = () => { try { return JSON.parse(localStorage.getItem(EP_KEY) || 'null'); } catch { return null; } };
const saveEp = (o) => { try { localStorage.setItem(EP_KEY, JSON.stringify({ ...o, v: ORT_VER, at: Date.now() })); } catch { /* bỏ qua */ } };
/** Xoá kết quả đo đã nhớ (đo lại ở lần chạy AI kế tiếp) */
export function resetEpTune() { try { localStorage.removeItem(EP_KEY); } catch { /* bỏ qua */ } epP = null; }

const createSession = (ort, bytes, ep) => ort.InferenceSession.create(bytes, { executionProviders: ep === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all' });
const maxDiff = (x, y) => { let d = 0; const n = Math.min(x.length, y.length); for (let i = 0; i < n; i += 7) d = Math.max(d, Math.abs(x[i] - y[i])); return d; };

let epP = null, tuned = null; // tuned: { swin2sr: phiên thắng cuộc } để dùng lại, khỏi dựng lần nữa
/**
 * Chọn bộ máy suy luận: 'webgpu' hay 'wasm' (CPU). Tuỳ chọn aiEngine: auto = tự đo (một ô Swin2SR 96×96 trên cả hai, so kết quả
 * giữa GPU và CPU — lệch quá ngưỡng hoặc GPU không nhanh hơn ≥ 20% thì dùng CPU); kết quả nhớ theo từng GPU & phiên bản runtime.
 */
function chooseEp(ort) {
  epP ||= (async () => {
    const mode = prefs.aiEngine || 'auto';
    const g = await gpuInfo(); stats.gpu = g;
    if (mode === 'cpu') return 'wasm';
    if (!g) return 'wasm';
    if (mode === 'gpu') return 'webgpu';
    if (g.soft) { stats.tune = { reason: 'GPU phần mềm (giả lập) — dùng CPU', gpu: g.desc }; return 'wasm'; }
    const c = readEp();
    if (c && c.v === ORT_VER && c.gpu === g.desc) { stats.tune = c; return c.ep; }
    let gs = null, cs = null;
    try {
      const bytes = await modelBytes('swin2sr');
      const feed = () => ({ pixel_values: new ort.Tensor('float32', Float32Array.from({ length: 3 * 96 * 96 }, (_, i) => ((i * 2654435761) >>> 8 & 255) / 255), [1, 3, 96, 96]) });
      const time = async (sess, runs) => { await sess.run(feed()); const t = performance.now(); let out; for (let k = 0; k < runs; k++) out = await sess.run(feed()); return { ms: (performance.now() - t) / runs, out: out.reconstruction.data }; };
      cs = await createSession(ort, bytes, 'wasm'); const cpu = await time(cs, 1);
      gs = await createSession(ort, bytes, 'webgpu');
      const limit = Math.max(15000, cpu.ms * 8); // GPU yếu / driver kém: không để lượt đo kéo dài — quá hạn thì bỏ, dùng CPU
      const gpu = await Promise.race([time(gs, 2), new Promise((r) => setTimeout(() => r(null), limit))]);
      const diff = gpu ? maxDiff(cpu.out, gpu.out) : NaN;
      const ep = gpu && diff < 0.05 && gpu.ms < cpu.ms * 0.8 ? 'webgpu' : 'wasm';
      const res = { ep, gpu: g.desc, cpuMs: Math.round(cpu.ms), gpuMs: gpu ? Math.round(gpu.ms) : null, diff: gpu ? +diff.toFixed(4) : null, ...(gpu ? {} : { reason: `GPU quá chậm (> ${Math.round(limit / 1000)} s cho một ô) — dùng CPU` }) };
      saveEp(res); stats.tune = res;
      tuned = { swin2sr: ep === 'webgpu' ? gs : cs };
      await (ep === 'webgpu' ? cs : gs).release?.().catch(() => {}); // (GPU quá chậm: lượt chạy còn dở bị bỏ, lỗi giải phóng được bỏ qua)
      return ep;
    } catch (e) {
      console.warn('Đo WebGPU thất bại, dùng CPU:', e);
      saveEp({ ep: 'wasm', gpu: g.desc, error: String(e?.message || e).slice(0, 120) });
      stats.tune = { ep: 'wasm', gpu: g.desc, error: String(e?.message || e) };
      for (const x of [gs, cs]) try { await x?.release?.(); } catch { /* bỏ qua */ }
      return 'wasm';
    }
  })();
  return epP;
}

/** Đo ngay (nút “Đo ngay” ở Cài đặt chung → AI): xoá kết quả đã nhớ, đo lại CPU và GPU, trả về số liệu để hiển thị / sao chép */
export async function runTune() {
  resetEpTune();
  const ort = await loadOrt();
  const ep = await chooseEp(ort);
  for (const s of Object.values(tuned || {})) { try { await s.release?.(); } catch { /* bỏ qua */ } }
  tuned = null; stats.ep = ep;
  return { ep, label: engineLabel(), gpu: stats.gpu, tune: stats.tune, mode: prefs.aiEngine || 'auto', threads: ort.env.wasm.numThreads, isolated: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated, ua: navigator.userAgent };
}

/** Nhãn bộ máy đang dùng, để hiện cho người dùng */
export function engineLabel() {
  const g = stats.gpu?.desc;
  return stats.ep === 'webgpu' ? `GPU (WebGPU${g ? ' · ' + g : ''})` : stats.gpu?.soft ? 'CPU (GPU phần mềm bị bỏ qua)' : 'CPU';
}

async function readBody(r, onProgress) {
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total || !onProgress) return new Uint8Array(await r.arrayBuffer());
  const out = new Uint8Array(total); let n = 0; const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.set(value, n); n += value.length; onProgress(Math.min(1, n / total)); }
  return n === total ? out : out.subarray(0, n);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const openCache = () => (typeof caches !== 'undefined' ? caches.open(MODEL_CACHE).catch(() => null) : Promise.resolve(null));
const loadingBytes = new Map();

/**
 * Byte của mô hình `key`: (1) bản đóng gói trong web/vendor/models nếu có; (2) bản đã tải trong Cache Storage; (3) tải từ `url`,
 * so SHA-256 với hằng số trong mã (sai → báo lỗi, không lưu), rồi lưu vào Cache Storage. onProgress(0..1, phase) — phase: 'local' | 'cache' | 'download'.
 */
export function modelBytes(key, onProgress) {
  const m = MODELS[key]; if (!m) throw new Error('Mô hình không có: ' + key);
  if (loadingBytes.has(key)) return loadingBytes.get(key);
  const p = (async () => {
    try {
      const r = await fetch(BASE + m.file);
      if (r.ok) { const b = await readBody(r, onProgress && ((x) => onProgress(x, 'local'))); if (b.length > 1024) { stats.source[key] = 'local'; return b; } }
    } catch { /* không đóng gói sẵn */ }
    const cache = await openCache();
    const hit = cache && (await cache.match(m.url).catch(() => null));
    if (hit) {
      const b = await readBody(hit, onProgress && ((x) => onProgress(x, 'cache')));
      if (b.length === m.bytes) { stats.source[key] = 'cache'; return b; }
      await cache.delete(m.url).catch(() => {});
    }
    let r;
    try { r = await fetch(m.url); } catch (e) { throw new Error(`Chưa tải được mô hình ${m.name} (${m.mb} MB) — cần mạng ở lần dùng đầu tiên. ${e?.message || e}`); }
    if (!r.ok) throw new Error(`Không tải được mô hình ${m.name} (HTTP ${r.status}) — thử lại khi có mạng.`);
    const b = await readBody(r, onProgress && ((x) => onProgress(x, 'download')));
    const sum = hex(await crypto.subtle.digest('SHA-256', b));
    if (sum !== m.sha256) throw new Error(`Mô hình ${m.name} tải về bị hỏng hoặc không đúng bản (SHA-256 không khớp) — không dùng. Thử lại sau.`);
    if (cache) await cache.put(m.url, new Response(b, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(b.length) } })).catch(() => {});
    stats.source[key] = 'download';
    return b;
  })().finally(() => loadingBytes.delete(key));
  loadingBytes.set(key, p);
  return p;
}

/** Chữ hiện trên thanh tiến độ khi nạp / tải mô hình */
export const modelLoadText = (key, p, phase) => {
  const m = MODELS[key], pc = Math.round((p || 0) * 100);
  return phase === 'download' ? `Đang tải mô hình ${m.name} (${m.mb} MB, chỉ lần đầu)… ${pc}%` : `Đang nạp mô hình ${m.name}… ${pc}%`;
};

/** Mô hình nào đã có sẵn trên máy (đóng gói hoặc đã tải) — cho Cài đặt / báo cáo */
export async function modelStatus() {
  const cache = await openCache(); const out = {};
  for (const [k, m] of Object.entries(MODELS)) {
    let local = false;
    try { const r = await fetch(BASE + m.file, { method: 'HEAD' }); local = r.ok && +(r.headers.get('content-length') || m.bytes) > 1024; } catch { /* không có */ }
    const cached = !!(cache && (await cache.match(m.url).catch(() => null)));
    out[k] = { name: m.name, mb: m.mb, local, cached, ready: local || cached };
  }
  return out;
}

/** Xoá các mô hình đã tải (giải phóng ổ đĩa; lần dùng sau sẽ tải lại) */
export async function clearModelCache() { try { return await caches.delete(MODEL_CACHE); } catch { return false; } }

/** Phiên suy luận của mô hình `key` (giữ lại để dùng lần sau). onProgress(0..1) báo tiến độ nạp. */
export function getSession(key, onProgress) {
  const m = MODELS[key]; if (!m) throw new Error('Mô hình không có: ' + key);
  if (!sessions.has(key)) {
    sessions.set(key, (async () => {
      const [ort, bytes] = await Promise.all([loadOrt(), modelBytes(key, onProgress)]);
      const ep = await chooseEp(ort);
      let s = tuned?.[key]; if (s) { delete tuned[key]; epOf.set(s, ep); }
      else {
        try { s = await createSession(ort, bytes, ep); }
        catch (e) { if (ep !== 'webgpu') throw e; console.warn('WebGPU không tạo được phiên, dùng CPU:', e); noGpu('không tạo được phiên: ' + (e?.message || e)); s = await createSession(ort, bytes, 'wasm'); }
        epOf.set(s, stats.ep === 'wasm' ? 'wasm' : ep);
      }
      stats.ep = epOf.get(s);
      stats.loaded.push(key);
      return s;
    })().catch((e) => { sessions.delete(key); throw e; }));
  }
  return sessions.get(key);
}

/** GPU hỏng giữa chừng: nhớ lại để lần sau (và các mô hình khác) dùng thẳng CPU */
function noGpu(why) {
  stats.ep = 'wasm';
  epP = Promise.resolve('wasm');
  saveEp({ ep: 'wasm', gpu: stats.gpu?.desc || '', error: String(why).slice(0, 120) });
}

/** Giải phóng bộ nhớ của mô hình (ví dụ sau khi xong một lần xử lý dài) */
export async function releaseModel(key) {
  const p = sessions.get(key); if (!p) return;
  sessions.delete(key);
  try { await (await p).release?.(); } catch { /* đã giải phóng */ }
}

export async function runModel(key, feeds) {
  const ort = await loadOrt();
  const mk = () => { const t = {}; for (const [k, v] of Object.entries(feeds)) t[k] = new ort.Tensor(v.type, v.data, v.dims); return t; };
  let s = await getSession(key);
  stats.runs++;
  try { return await s.run(mk()); } catch (e) {
    if (epOf.get(s) !== 'webgpu') throw e;
    // GPU lỗi khi chạy (driver, thiếu bộ nhớ, toán tử không hỗ trợ): chuyển sang CPU và chạy lại, không làm hỏng tác vụ của người dùng
    console.warn('WebGPU lỗi khi suy luận, chuyển sang CPU:', e);
    noGpu('lỗi khi chạy: ' + (e?.message || e));
    sessions.delete(key); try { await s.release?.(); } catch { /* bỏ qua */ }
    s = await getSession(key);
    return s.run(mk());
  }
}
