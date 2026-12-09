// Báo cáo hiệu năng một chạm (Giao diện → Hiệu năng → “📊 Đo hiệu năng máy này”): đo trên CHÍNH máy người dùng, không đụng dự án đang mở.
// Gồm: thông tin máy (CPU, RAM, GPU WebGL / WebGPU, cô lập chéo nguồn), mã hoá / giải mã H.264 1080p và 4K (khung tổng hợp), dựng + xuất
// một dự án mẫu (chữ + lớp điều chỉnh có hiệu ứng) qua đúng đường xuất thật (exportVideo, có số ms từng công đoạn), RAM JS đỉnh,
// và số liệu lần xuất thật gần nhất (exporter ghi vào localStorage). Kết quả là JSON để người dùng sao chép / lưu file gửi lại.
import { exportVideo, pickVideoCodec } from '../engine/exporter.js';
import { createProject, createTrack, createClip } from '../core/model.js';
import { newEffect } from '../core/actions.js';
import { EFFECTS } from '../render/shaders.js';
import { perf } from '../core/perf.js';

export const LAST_EXPORT_KEY = 'mink.lastExport';
const round = (x, d = 1) => (x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Thông tin máy (không gửi đi đâu; chỉ nằm trong báo cáo người dùng tự sao chép) */
export async function machineInfo() {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2');
  let webgl = null;
  if (gl) {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    webgl = {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      floatRender: !!gl.getExtension('EXT_color_buffer_float'),
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  let webgpu = null;
  try { const { gpuInfo } = await import('./onnx.js'); webgpu = await gpuInfo(); } catch { /* không có */ }
  const ua = navigator.userAgentData;
  let platform = null;
  try { platform = ua?.getHighEntropyValues ? await ua.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'model']) : null; } catch { /* bỏ qua */ }
  return {
    userAgent: navigator.userAgent, platform, cores: navigator.hardwareConcurrency || null, memoryGB: navigator.deviceMemory || null,
    screen: { w: screen.width, h: screen.height, dpr: devicePixelRatio }, webgl, webgpu,
    isolated: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated, tauri: !!window.__TAURI_INTERNALS__, eco: !!perf.eco,
  };
}

/** Khung tổng hợp có chuyển động + chi tiết (để bộ mã hoá làm việc thật, không phải ảnh phẳng) */
function drawSynth(g, w, h, i) {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, `hsl(${(i * 3) % 360},70%,45%)`); gr.addColorStop(1, `hsl(${(i * 3 + 160) % 360},70%,35%)`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const s = Math.max(8, Math.round(w / 64));
  for (let k = 0; k < 120; k++) {
    const x = ((k * 97 + i * (5 + (k % 7))) % (w + s)) - s, y = ((k * 53 + i * (k % 5)) % (h + s)) - s;
    g.fillStyle = `hsla(${(k * 37) % 360},80%,${40 + (k % 4) * 10}%,0.8)`; g.fillRect(x, y, s * (1 + (k % 3)), s);
  }
  g.fillStyle = '#fff'; g.font = `bold ${Math.round(h / 10)}px sans-serif`; g.fillText('MinkProCut ' + i, w * 0.1, h * 0.5);
}

/** Mã hoá rồi giải mã `frames` khung H.264 cỡ w×h — đo khung/giây và có dùng phần cứng hay không */
export async function codecBench(w, h, frames = 60, signal) {
  const vc = await pickVideoCodec('mp4', w, h, 30, w * h * 6, 'h264', true);
  if (!vc) return { w, h, error: 'không có bộ mã hoá H.264' };
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d');
  const chunks = []; let decoderConfig = null, err = null;
  const enc = new VideoEncoder({ output: (c, m) => { if (m?.decoderConfig) decoderConfig = m.decoderConfig; chunks.push(c); }, error: (e) => { err = e; } });
  enc.configure(vc.cfg);
  // vẽ trước khung (không tính vào thời gian mã hoá)
  const bitmaps = [];
  for (let i = 0; i < Math.min(frames, 30); i++) { drawSynth(g, w, h, i); bitmaps.push(cv.transferToImageBitmap()); }
  let t = performance.now();
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const f = new VideoFrame(bitmaps[i % bitmaps.length], { timestamp: Math.round((i * 1e6) / 30), duration: 33333 });
    enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
    while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1));
  }
  await enc.flush(); enc.close();
  const encMs = performance.now() - t;
  for (const b of bitmaps) b.close();
  if (err) return { w, h, error: 'mã hoá lỗi: ' + (err.message || err) };
  // giải mã
  const dcfg = { ...decoderConfig, hardwareAcceleration: 'prefer-hardware' };
  let hw = false;
  try { hw = !!(await VideoDecoder.isConfigSupported(dcfg)).supported; } catch { /* không hỗ trợ */ }
  if (!hw) delete dcfg.hardwareAcceleration;
  let out = 0; err = null;
  const dec = new VideoDecoder({ output: (f) => { out++; f.close(); }, error: (e) => { err = e; } });
  dec.configure(dcfg);
  t = performance.now();
  for (const c of chunks) { dec.decode(c); while (dec.decodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1)); }
  await dec.flush(); dec.close();
  const decMs = performance.now() - t;
  return {
    w, h, frames, encoder: vc.name + (vc.gpu ? ' (GPU)' : ' (CPU)'), encodeFps: round((frames * 1000) / encMs), decoderHw: hw,
    decodeFps: err ? null : round((out * 1000) / decMs), decodeError: err ? String(err.message || err) : undefined, kbps: Math.round(chunks.reduce((n, c) => n + c.byteLength, 0) * 8 / (frames / 30) / 1000),
  };
}

/** Dự án mẫu cố định (giống nhau trên mọi máy để so được): nền màu, 4 lớp chữ có viền / bóng / chuyển động, 1 lớp điều chỉnh có 3 hiệu ứng + màu */
export function benchProject(w, h, seconds) {
  const p = createProject({ width: w, height: h, fps: 30 });
  p.background = { type: 'color', color: '#203040', blur: 0 };
  p.tracks = [createTrack('visual', 'Chữ')];
  for (let k = 0; k < 4; k++) {
    const c = createClip('text', { text: 'MinkProCut ' + (k + 1), duration: seconds, style: { fontSize: 140 - k * 20, strokeWidth: 6, strokeColor: '#000000', shadowBlur: 20, color: ['#ffffff', '#facc15', '#22d3ee', '#f472b6'][k] } });
    c.start = 0; c.transform.y = (k - 1.5) * 0.2; c.animLoop = { type: 'none', speed: 1 };
    c.keyframes = { x: [{ t: 0, v: -0.2 }, { t: seconds, v: 0.2 }], rotation: [{ t: 0, v: -5 }, { t: seconds, v: 5 }] };
    p.tracks[0].clips.push(c);
  }
  const adj = createClip('adjust', { duration: seconds, name: 'Hiệu ứng' }); adj.start = 0;
  adj.adjust.contrast = 15; adj.adjust.saturation = 20; adj.adjust.vignette = 30;
  for (const id of ['glow', 'rgbsplit', 'grain']) if (EFFECTS[id]) adj.effects.push(newEffect(id, EFFECTS[id]));
  const t2 = createTrack('visual', 'Hiệu ứng'); t2.clips.push(adj); p.tracks.push(t2);
  return p;
}

/** Xuất dự án mẫu qua đường xuất thật (không lưu file) — số ms trung bình mỗi khung theo công đoạn */
export async function exportBench(w, h, seconds, signal) {
  const project = benchProject(w, h, seconds);
  const r = await exportVideo(project, { format: 'mp4', fps: 30, width: w, height: h, bitrate: w * h * 6, audio: false, signal, noRecord: true });
  const n = Math.round(seconds * 30), per = (ms) => round(ms / n, 2);
  return {
    w, h, frames: n, seconds: round(r.seconds, 2), fps: round(n / r.seconds), realtime: round(seconds / r.seconds, 2), codec: r.codecName + (r.gpu ? ' (GPU)' : ' (CPU)'),
    msPerFrame: { decode: per(r.prof.decode), render: per(r.prof.render), frame: per(r.prof.frame), encodeWait: per(r.prof.encodeWait) },
  };
}

const heap = () => performance.memory?.usedJSHeapSize || null;

/** Chạy toàn bộ báo cáo. onProgress(0..1, chữ) */
export async function runPerfReport({ onProgress = () => {}, signal, quick = false } = {}) {
  const started = new Date().toISOString(), t0 = performance.now();
  let peak = heap() || 0; const tick = setInterval(() => { peak = Math.max(peak, heap() || 0); }, 100);
  const steps = [
    ['Thông tin máy', async () => ({ machine: await machineInfo() })],
    ['Mã hoá / giải mã H.264 1080p', async () => ({ codec1080: await codecBench(1920, 1080, 90, signal) })],
    ['Mã hoá / giải mã H.264 4K', async () => ({ codec4k: await codecBench(3840, 2160, 45, signal) })],
    ['Dựng + xuất dự án mẫu 1080p', async () => ({ export1080: await exportBench(1920, 1080, 3, signal) })],
    ['Dựng + xuất dự án mẫu 4K', async () => ({ export4k: await exportBench(3840, 2160, 1.5, signal) })],
  ].filter(([n]) => !quick || !/4K/.test(n)); // quick: bỏ phần 4K (kiểm thử / máy rất yếu)
  const report = { kind: 'minkprocut-perf-report', version: 1, started, quick, heapStartMB: round((heap() || 0) / 1048576) };
  try {
    for (let i = 0; i < steps.length; i++) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      onProgress(i / steps.length, steps[i][0] + '…');
      try { Object.assign(report, await steps[i][1]()); } catch (e) {
        if (e?.name === 'AbortError') throw e;
        report.errors = [...(report.errors || []), `${steps[i][0]}: ${e?.message || e}`];
      }
    }
  } finally { clearInterval(tick); }
  try { report.lastExport = JSON.parse(localStorage.getItem(LAST_EXPORT_KEY) || 'null'); } catch { report.lastExport = null; }
  report.heapPeakMB = peak ? round(peak / 1048576) : null;
  report.totalSeconds = round((performance.now() - t0) / 1000, 1);
  onProgress(1, 'Xong');
  return report;
}

/** Ghi lại số liệu một lần xuất thật (exporter gọi sau mỗi lần xuất xong) — để báo cáo có cả dự án thật của người dùng */
export function recordExport(info) {
  try { localStorage.setItem(LAST_EXPORT_KEY, JSON.stringify({ ...info, at: new Date().toISOString() })); } catch { /* đầy / bị chặn */ }
}

/** Tóm tắt dễ đọc cho người dùng */
export function summarize(r) {
  const L = [];
  const m = r.machine || {};
  L.push(`Máy: ${m.cores || '?'} luồng CPU · RAM ${m.memoryGB ? '≥ ' + m.memoryGB + ' GB' : '?'} · GPU ${m.webgl?.renderer || '?'}${m.webgpu ? '' : ' · không có WebGPU'}${m.isolated ? ' · đa luồng AI: có' : ''}`);
  for (const [k, lab] of [['codec1080', '1080p'], ['codec4k', '4K']]) {
    const c = r[k]; if (!c) continue;
    L.push(c.error ? `Mã hoá ${lab}: ${c.error}` : `H.264 ${lab}: mã hoá ${c.encodeFps} khung/s (${c.encoder}) · giải mã ${c.decodeFps ?? 'lỗi'} khung/s${c.decoderHw ? ' (GPU)' : ''}`);
  }
  for (const [k, lab] of [['export1080', '1080p'], ['export4k', '4K']]) {
    const e = r[k]; if (!e) continue;
    const ms = e.msPerFrame;
    L.push(`Xuất dự án mẫu ${lab}: ${e.fps} khung/s (×${e.realtime} thời gian thực, ${e.codec}) — mỗi khung: dựng trên GPU + lấy khung ${round(ms.render + ms.frame, 2)} ms · chờ mã hoá ${ms.encodeWait} ms · giải mã ${ms.decode} ms`); // GPU chạy bất đồng bộ: thời gian dựng thật dồn vào bước lấy khung
  }
  if (r.lastExport) { const x = r.lastExport; L.push(`Lần xuất thật gần nhất: ${x.width}×${x.height} ${x.frames} khung trong ${x.seconds} s (${x.fps} khung/s, ${x.codec})`); }
  if (r.heapPeakMB) L.push(`RAM JS đỉnh khi đo: ${r.heapPeakMB} MB`);
  if (r.errors?.length) L.push('Lỗi: ' + r.errors.join(' · '));
  return L.join('\n');
}
