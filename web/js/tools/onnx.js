// Chạy mô hình ONNX ngay trong ứng dụng (onnxruntime-web: WebGPU nếu GPU thật nhanh hơn, không thì WASM CPU) — dùng cho AI tăng độ phân giải và xoá vật thể.
// Runtime và mô hình đóng gói sẵn trong web/vendor/ (không cần mạng, không gửi gì đi). Xem web/vendor/onnx/NOTICE.md, web/vendor/models/NOTICE.md.
import { prefs } from '../core/prefs.js';
const BASE = new URL('../../vendor/', import.meta.url).href;

export const MODELS = {
  swin2sr: { file: 'models/swin2sr-lightweight-x2.onnx', name: 'Swin2SR lightweight ×2', mb: 8 },
  migan: { file: 'models/migan.onnx', name: 'MI-GAN', mb: 28 },
};

const ORT_VER = '1.31.1';
const EP_KEY = 'mink.ortEp';
const sessions = new Map(); // khoá → Promise<InferenceSession>
const epOf = new WeakMap(); // phiên → 'webgpu' | 'wasm'
const stats = { loaded: [], runs: 0, ep: null, gpu: null, tune: null };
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
      const bytes = await fetchBytes(BASE + MODELS.swin2sr.file);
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
