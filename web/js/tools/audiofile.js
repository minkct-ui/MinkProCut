// Công cụ file âm thanh: gộp nhiều file thành một, chia một file thành nhiều file, mã hoá WAV / MP3 / AAC
import { audioBufferToWav } from '../media/library.js';
import { detectSpeech } from './audio-tools.js';

const SR = 44100;

// ---------- MP3 (lamejs, LGPL-3.0, nạp bằng thẻ <script> riêng khi cần) ----------
let lamePromise = null;
export function loadLame() {
  if (typeof globalThis.lamejs?.Mp3Encoder === 'function') return Promise.resolve(globalThis.lamejs);
  lamePromise ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('../../vendor/lamejs/lame.min.js', import.meta.url).href;
    s.onload = () => (typeof globalThis.lamejs?.Mp3Encoder === 'function' ? res(globalThis.lamejs) : rej(new Error('Không nạp được bộ mã hoá MP3')));
    s.onerror = () => { lamePromise = null; rej(new Error('Không nạp được bộ mã hoá MP3 (vendor/lamejs)')); };
    document.head.append(s);
  });
  return lamePromise;
}

const toInt16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return o; };

/** AudioBuffer → Blob MP3 (CBR). kbps: 96–320. Mã hoá từng đoạn và nhường luồng giao diện giữa các đoạn. */
export async function encodeMp3(buf, { kbps = 192, onProgress } = {}) {
  const lame = await loadLame();
  const ch = buf.numberOfChannels > 1 ? 2 : 1;
  const enc = new lame.Mp3Encoder(ch, buf.sampleRate, kbps);
  const L = toInt16(buf.getChannelData(0)), R = ch === 2 ? toInt16(buf.getChannelData(1)) : null;
  const parts = [], BLOCK = 1152 * 40;
  for (let i = 0; i < L.length; i += BLOCK) {
    const out = ch === 2 ? enc.encodeBuffer(L.subarray(i, i + BLOCK), R.subarray(i, i + BLOCK)) : enc.encodeBuffer(L.subarray(i, i + BLOCK));
    if (out.length) parts.push(out);
    if ((i / BLOCK) % 25 === 24) { onProgress?.(i / L.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  const end = enc.flush();
  if (end.length) parts.push(end);
  return new Blob(parts, { type: 'audio/mpeg' });
}

/** Mã hoá theo định dạng: 'wav' | 'mp3' | 'm4a'. Trả { blob, type } (type dùng cho saveBlob). */
export async function encodeAs(buf, fmt, { kbps = 192, onProgress } = {}) {
  if (fmt === 'mp3') return { blob: await encodeMp3(buf, { kbps, onProgress }), type: 'mp3' };
  if (fmt === 'm4a') { const { encodeAudioFile } = await import('../engine/exporter.js'); return encodeAudioFile(buf, { kbps }); }
  return { blob: audioBufferToWav(buf), type: 'wav' };
}

// ---------- Gộp / cắt ----------
/** Ghép nhiều AudioBuffer nối tiếp thành một (đổi tốc độ lấy mẫu + mono→stereo tự động). gap: khoảng lặng giữa các file (giây); crossfade: chồng mờ (giây). */
export async function concatAudio(bufs, { gap = 0, crossfade = 0, sampleRate = SR } = {}) {
  if (!bufs.length) throw new Error('Chưa có file nào để gộp');
  const xf = Math.max(0, Math.min(crossfade, ...bufs.map((b) => b.duration / 2)));
  let t = 0; const slots = [];
  for (const b of bufs) { slots.push(t); t += b.duration + gap - xf; }
  const total = Math.max(...bufs.map((b, i) => slots[i] + b.duration));
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * sampleRate)), sampleRate);
  bufs.forEach((b, i) => {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.connect(g); g.connect(ctx.destination);
    const s = slots[i], e = s + b.duration;
    if (xf > 0 && i > 0) { g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(1, s + xf); }
    if (xf > 0 && i < bufs.length - 1) { g.gain.setValueAtTime(1, e - xf); g.gain.linearRampToValueAtTime(0, e); }
    src.start(s);
  });
  return ctx.startRendering();
}

/** Cắt đoạn [t0, t1) của AudioBuffer thành AudioBuffer mới */
export function sliceAudio(buf, t0, t1) {
  const sr = buf.sampleRate, a = Math.max(0, Math.round(t0 * sr)), b = Math.min(buf.length, Math.round(t1 * sr));
  const n = Math.max(1, b - a);
  const out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(a, a + n), c);
  return out;
}

/**
 * Kế hoạch chia file → danh sách [bắt đầu, kết thúc] (giây).
 * mode 'points': cắt tại các mốc `points` (giây) · 'every': mỗi `every` giây · 'count': chia đều thành `count` phần ·
 * 'silence': cắt giữa các khoảng lặng dài ≥ `minSilence` (đoạn nào ngắn hơn `minPart` được gộp vào đoạn liền kề).
 */
export function splitPlan(buf, mode, o = {}) {
  const D = buf.duration;
  let cuts = [];
  if (mode === 'points') cuts = (o.points || []).filter((t) => t > 0.05 && t < D - 0.05);
  else if (mode === 'every') { const e = Math.max(0.5, +o.every || 60); for (let t = e; t < D - 0.25; t += e) cuts.push(t); }
  else if (mode === 'count') { const n = Math.max(1, Math.floor(+o.count || 2)); for (let i = 1; i < n; i++) cuts.push((D * i) / n); }
  else if (mode === 'silence') {
    const speech = detectSpeech(buf, { thresholdDb: o.thresholdDb ?? -45, minSilence: o.minSilence ?? 1.0, padding: 0 });
    for (let i = 0; i + 1 < speech.length; i++) cuts.push((speech[i][1] + speech[i + 1][0]) / 2);
  }
  cuts = [...new Set(cuts.map((t) => +t.toFixed(3)))].sort((a, b) => a - b);
  const bounds = [0, ...cuts, D], out = [];
  for (let i = 0; i + 1 < bounds.length; i++) out.push([bounds[i], bounds[i + 1]]);
  const minPart = o.minPart ?? (mode === 'silence' ? 3 : 0);
  for (let i = out.length - 1; i > 0; i--) if (out[i][1] - out[i][0] < minPart) { out[i - 1][1] = out[i][1]; out.splice(i, 1); }
  if (out.length > 1 && out[0][1] - out[0][0] < minPart) { out[1][0] = 0; out.shift(); }
  return out;
}

/** Giải mã một File (mp3, wav, m4a, video…) thành AudioBuffer */
export async function decodeFile(file) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  try { return await ctx.decodeAudioData(await file.arrayBuffer()); } finally { ctx.close?.(); }
}
