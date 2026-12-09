// Proxy Mode: tạo bản nháp 540p (keyframe dày) cho video nặng → xem trước, tua, phát mượt trên máy yếu.
// Khi xuất file luôn dùng video gốc nên chất lượng không đổi.
// Bản nháp được ghi dạng MP4 phân mảnh theo từng khối nhỏ (không giữ cả file trong RAM) và lưu vào IndexedDB.

import { state, bus, toast } from '../core/store.js';
import { dbPut, dbGet, dbDel } from '../core/db.js';
import { runtime } from './library.js';
import { openVideoSource, openAudioSource, softwareDecodable, AudioReader, resample } from './decoder.js';

const SHORT = 540;     // cạnh ngắn của bản nháp
const GOP = 10;        // keyframe mỗi 10 khung → tua cực nhanh
const SR = 48000;

const queue = [];
let running = null;
export const proxyJobs = new Map(); // mediaId -> { progress, ctrl }

/** Video này có nên làm proxy không (đủ lớn và đọc được bằng bộ giải mã nhanh) */
export function proxyWorthy(meta) {
  return meta?.type === 'video' && Math.min(meta.width || 0, meta.height || 0) > SHORT + 60;
}

/** Thêm vào hàng đợi (tạo lần lượt từng file để máy không bị quá tải) */
export function requestProxy(id) {
  if (runtime.get(id)?.proxyUrl || proxyJobs.has(id) || queue.includes(id)) return;
  queue.push(id);
  proxyJobs.set(id, { progress: 0, ctrl: new AbortController() });
  bus.emit('proxy', id);
  pump();
}

export function cancelProxy(id) {
  const j = proxyJobs.get(id);
  if (!j) return;
  j.ctrl.abort();
  const i = queue.indexOf(id);
  if (i >= 0) { queue.splice(i, 1); proxyJobs.delete(id); bus.emit('proxy', id); }
}

async function pump() {
  if (running || !queue.length) return;
  const id = queue.shift();
  running = id;
  const job = proxyJobs.get(id);
  const meta = state.project.media[id];
  try {
    const blob = await buildProxy(id, (k) => { job.progress = k; bus.emit('proxy-progress', id); }, job.ctrl.signal);
    if (blob) await attachProxy(id, blob, true);
  } catch (e) {
    if (e.name !== 'AbortError') { console.warn('proxy', e); toast(`Không tạo được proxy cho “${meta?.name || id}”: ${e.message}`, 'warn'); }
  } finally {
    proxyJobs.delete(id);
    running = null;
    bus.emit('proxy', id);
    pump();
  }
}

/** Gắn proxy vào media (và lưu IndexedDB để lần sau mở dự án có ngay) */
async function attachProxy(id, blob, save) {
  const rt = runtime.get(id);
  const meta = state.project.media[id];
  if (!rt || !meta) return;
  if (rt.proxyUrl) URL.revokeObjectURL(rt.proxyUrl);
  rt.proxyBlob = blob;
  rt.proxyUrl = URL.createObjectURL(blob);
  meta.proxy = true;
  if (save) await dbPut('blobs', 'px:' + id, blob).catch(() => {});
  bus.emit('proxy', id);
}

/** Khôi phục proxy đã lưu khi mở lại dự án */
export async function restoreProxies(project) {
  for (const meta of Object.values(project.media)) {
    if (!meta.proxy || runtime.get(meta.id)?.proxyUrl) continue;
    const b = await dbGet('blobs', 'px:' + meta.id).catch(() => null);
    if (b) await attachProxy(meta.id, b, false); else delete meta.proxy;
  }
}

export async function removeProxy(id) {
  const rt = runtime.get(id);
  if (rt?.proxyUrl) URL.revokeObjectURL(rt.proxyUrl);
  if (rt) { rt.proxyUrl = null; rt.proxyBlob = null; }
  const meta = state.project.media[id];
  if (meta) delete meta.proxy;
  await dbDel('blobs', 'px:' + id).catch(() => {});
  bus.emit('proxy', id);
}

// ---------------------------------------------------------------------------------------
// Thu nhỏ khung bằng WebGL (mipmap → ảnh mịn, không răng cưa)
// ---------------------------------------------------------------------------------------
class Scaler {
  constructor(w, h) {
    this.canvas = new OffscreenCanvas(w, h);
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 không khả dụng');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      out vec2 uv; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); uv = vec2(p.x, 1.0-p.y); gl_Position = vec4(p*2.0-1.0, 0, 1); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision mediump float; in vec2 uv; uniform sampler2D t; out vec4 o; void main(){ o = texture(t, uv); }`));
    gl.linkProgram(p);
    gl.useProgram(p);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.viewport(0, 0, w, h);
    this.buf = null;
  }
  /** VideoFrame (CPU) → chép RGBA vào bộ đệm dùng lại → texture → vẽ thu nhỏ */
  async draw(frame) {
    const gl = this.gl;
    const vr = frame.visibleRect, n = vr.width * vr.height * 4;
    if (!this.buf || this.buf.length !== n) this.buf = new Uint8Array(n);
    let src = this.buf;
    try { await frame.copyTo(this.buf, { format: 'RGBA', colorSpace: 'srgb' }); }
    catch { src = frame; } // trình duyệt cũ: tải thẳng khung
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (src === frame) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, vr.width, vr.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.buf = null; }
}

async function pickEncoders(w, h, fps) {
  let video = null;
  for (const codec of ['avc1.4d401f', 'avc1.42e01f', 'avc1.640028']) {
    const cfg = { codec, width: w, height: h, bitrate: 2_500_000, framerate: fps, latencyMode: 'realtime', avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(cfg).catch(() => ({})))?.supported) { video = cfg; break; }
  }
  let audio = null;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate: 128000 };
    if ((await AudioEncoder.isConfigSupported(cfg).catch(() => ({})))?.supported) { audio = { cfg, mux }; break; }
  }
  return { video, audio };
}

/** Tạo bản nháp. Trả về Blob MP4 hoặc null nếu video không cần/không thể làm proxy */
export async function buildProxy(id, onProgress, signal) {
  const { Muxer, StreamTarget } = await import('../../vendor/mp4-muxer/mp4-muxer.mjs'); // tải trì hoãn
  const rt = runtime.get(id);
  const meta = state.project.media[id];
  if (!rt || !meta) return null;
  const src = await openVideoSource(rt.blob);
  if (!src) throw new Error('định dạng này chưa hỗ trợ giải mã nhanh');
  const sw = await softwareDecodable(src);
  const k = SHORT / Math.min(src.width, src.height);
  if (k >= 0.9) return null;
  const w = Math.round((src.width * k) / 2) * 2, h = Math.round((src.height * k) / 2) * 2;
  const fps = Math.min(60, Math.max(15, Math.round(meta.fps || 30)));
  const enc = await pickEncoders(w, h, fps);
  if (!enc.video) throw new Error('máy không có bộ mã hoá H.264');
  const asrc = enc.audio ? await openAudioSource(rt.blob) : null;

  const parts = []; // các khối đã ghi (Blob: dữ liệu nằm ngoài bộ nhớ JS)
  let written = 0;
  const target = new StreamTarget({
    onData: (data, pos) => {
      if (pos !== written) throw new Error('ghi không tuần tự');
      parts.push(new Blob([data.slice()]));
      written += data.byteLength;
    },
    chunked: true, chunkSize: 4 * 1048576,
  });
  const muxer = new Muxer({
    target, fastStart: 'fragmented', minFragmentDuration: 1,
    video: { codec: 'avc', width: w, height: h, frameRate: fps },
    audio: asrc ? { codec: enc.audio.mux, numberOfChannels: 2, sampleRate: SR } : undefined,
  });
  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => { try { muxer.addVideoChunk(c, m); } catch (e) { err = e; } }, error: (e) => { err = e; } });
  venc.configure(enc.video);
  let aenc = null, areader = null, audioDone = 0, sampleIdx = 0;
  if (asrc) {
    aenc = new AudioEncoder({ output: (c, m) => { try { muxer.addAudioChunk(c, m); } catch (e) { err = e; } }, error: (e) => { err = e; } });
    aenc.configure(enc.audio.cfg);
    areader = new AudioReader(asrc);
  }
  const dur = meta.duration || 0;
  const pumpAudio = async (upTo) => {
    while (aenc && audioDone < Math.min(upTo, dur) - 1e-6) {
      const a = audioDone, b = Math.min(dur, a + 5), PAD = 0.01;
      const planes = await areader.read(a - PAD, b + PAD);
      const n = Math.round((b - a) * SR);
      const chs = planes.map((p) => (areader.sr === SR ? p.subarray(Math.round(PAD * SR), Math.round(PAD * SR) + n) : resample(p, areader.sr, SR, PAD, n)));
      const L = chs[0], R = chs[1] || chs[0];
      for (let i = 0; i < n; i += 4096) {
        const m = Math.min(4096, n - i), data = new Float32Array(m * 2);
        data.set(L.subarray(i, i + m), 0); data.set(R.subarray(i, i + m), m);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(((sampleIdx + i) / SR) * 1e6), data });
        aenc.encode(ad); ad.close();
      }
      sampleIdx += n; audioDone = b;
    }
  };

  // giải mã tuần tự toàn bộ video, mỗi khung ra → thu nhỏ → mã hoá
  const scaler = new Scaler(w, h);
  const frames = [];
  let wake = null;
  const poke = () => { const f = wake; wake = null; f?.(); };
  const dec = new VideoDecoder({ output: (f) => { frames.push(f); poke(); }, error: (e) => { err = e; poke(); } });
  dec.addEventListener?.('dequeue', poke);
  dec.configure({ ...src.config, hardwareAcceleration: sw ? 'prefer-software' : 'no-preference' });
  const it = src.packets(0);
  let eos = false, count = 0, lastTs = -1;
  const wait = () => new Promise((r) => { wake = r; setTimeout(r, 100); });
  const encodeFrame = async (f) => {
    const ts = count === 0 ? 0 : Math.max(lastTs + 1, f.timestamp);
    lastTs = ts;
    if (aenc && ts / 1e6 + 1 > audioDone) await pumpAudio(ts / 1e6 + 5);
    await scaler.draw(f);
    const fdur = f.duration;
    f.close();
    const vf = new VideoFrame(scaler.canvas, { timestamp: ts, duration: fdur || Math.round(1e6 / fps) });
    venc.encode(vf, { keyFrame: count % GOP === 0 });
    vf.close();
    count++;
    while (venc.encodeQueueSize > 3) await new Promise((r) => { const d = () => { venc.removeEventListener?.('dequeue', d); r(); }; venc.addEventListener?.('dequeue', d); setTimeout(d, 50); });
    if (count % 15 === 0) onProgress?.(Math.min(0.99, ts / 1e6 / Math.max(0.1, dur)));
  };
  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      if (err) throw err;
      if (frames.length) { await encodeFrame(frames.shift()); continue; }
      if (eos) break;
      if (dec.decodeQueueSize > 4) { await wait(); continue; }
      const { value, done } = await it.next();
      if (done) { await dec.flush(); eos = true; continue; }
      dec.decode(new EncodedVideoChunk({ type: value.key ? 'key' : 'delta', timestamp: Math.round(value.pts * 1e6), data: value.data }));
    }
    while (frames.length) await encodeFrame(frames.shift());
    await pumpAudio(dur);
    await venc.flush();
    if (aenc) await aenc.flush();
    if (err) throw err;
    muxer.finalize();
    onProgress?.(1);
    return new Blob(parts, { type: 'video/mp4' });
  } finally {
    it.return?.();
    for (const f of frames) f.close();
    for (const c of [dec, venc, aenc]) { try { c?.close(); } catch {} }
    areader?.close();
    scaler.dispose();
  }
}
