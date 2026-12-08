// Khử ồn AI ngay trên máy (không gửi lên mạng): RNNoise (Xiph, mạng GRU – nhanh) hoặc GTCRN (2024, chất lượng cao cho giọng nói).
// Xử lý theo từng đoạn 20s trong OfflineAudioContext + AudioWorklet (WASM) → RAM cố định dù clip dài hàng giờ.
// Mỗi đoạn chạy "mồi" 1s âm thanh phía trước để trạng thái mạng nơ-ron liền mạch, nối bằng crossfade 20ms.
import { state, commit, toast } from '../core/store.js';
import { findClip, srcSpan, srcRange, createClip } from '../core/model.js';
import { runtime, ensureAudio, addMedia } from '../media/library.js';
import { openAudioSource, AudioReader, resample } from '../media/decoder.js';
import { placeClip } from '../core/actions.js';

const BASE = new URL('../../vendor/noise-suppressor/', import.meta.url).href;
const SR = 48000;
const CHUNK = 20, PRE = 1, XF = 0.02;

export const DENOISE_MODELS = {
  rnnoise: { name: '⚡ RNNoise', hint: 'Mạng GRU của Xiph – lọc tiếng quạt, xe cộ, ù nền; rất nhẹ.' },
  gtcrn: { name: '🎙 GTCRN', hint: 'Mô hình 2024 cho tiếng nói rất ồn (quán xá, gió, đường phố). Chậm hơn ~3×.' },
};

let lib = null;
const wasm = {};
async function load(model) {
  lib ||= await import(BASE + 'index.js');
  if (!wasm[model]) {
    wasm[model] = model === 'gtcrn'
      ? await lib.loadGtcrn({ url: BASE + 'gtcrn.wasm' })
      : await lib.loadRnnoise({ url: BASE + 'rnnoise.wasm', simdUrl: BASE + 'rnnoise_simd.wasm' });
  }
  return wasm[model];
}

/** Độ trễ (mẫu @48kHz) của từng mô hình – đo bằng tương quan chéo trong bài kiểm thử */
export const LATENCY = { rnnoise: 990, gtcrn: 1530 };

/** Bộ đọc PCM 48 kHz cho một media: luồng WebCodecs (video/MP4/WebM) hoặc AudioBuffer đã giải mã */
export async function pcmSource(mediaId) {
  const rt = runtime.get(mediaId);
  const src = rt?.blob ? await openAudioSource(rt.blob).catch(() => null) : null;
  if (src) {
    const rd = new AudioReader(src);
    const pad = 0.01;
    return {
      ch: rd.ch,
      async read(a, n) { // n mẫu @48k bắt đầu tại a (giây nguồn)
        const b = a + n / SR;
        const planes = await rd.read(Math.max(0, a - pad), b + pad);
        const lead = a - Math.max(0, a - pad);
        return planes.map((p) => (rd.sr === SR && Math.abs(lead * SR - Math.round(lead * SR)) < 1e-6
          ? p.slice(Math.round(lead * SR), Math.round(lead * SR) + n)
          : resample(p, rd.sr, SR, lead, n)));
      },
      close() { rd.close(); },
    };
  }
  const buf = await ensureAudio(mediaId);
  if (!buf) return null;
  const ch = Math.min(2, buf.numberOfChannels), sr = buf.sampleRate;
  return {
    ch,
    async read(a, n) {
      const out = [];
      for (let c = 0; c < ch; c++) {
        const d = buf.getChannelData(c);
        if (sr === SR) { const o = new Float32Array(n), i0 = Math.round(a * SR); for (let i = Math.max(0, -i0); i < n && i0 + i < d.length; i++) o[i] = d[i0 + i]; out.push(o); continue; }
        const s0 = Math.max(0, Math.floor((a - 0.01) * sr)), s1 = Math.min(d.length, Math.ceil((a + n / SR + 0.01) * sr));
        out.push(resample(d.subarray(s0, Math.max(s0, s1)), sr, SR, a - s0 / sr, n));
      }
      return out;
    },
    close() {},
  };
}

/** Chạy mô hình trên các kênh (48 kHz) – trả về các kênh đã khử ồn, đã bù độ trễ */
async function runModel(model, planes, bin) {
  const lat = LATENCY[model], n = planes[0].length, ch = planes.length;
  const ctx = new OfflineAudioContext(ch, n + lat, SR);
  await ctx.audioWorklet.addModule(BASE + (model === 'gtcrn' ? 'gtcrn' : 'rnnoise') + '/workletProcessor.js');
  const inb = ctx.createBuffer(ch, n + lat, SR);
  planes.forEach((p, c) => inb.copyToChannel(p, c));
  const src = ctx.createBufferSource();
  src.buffer = inb;
  const Node = model === 'gtcrn' ? lib.GtcrnWorkletNode : lib.RnnoiseWorkletNode;
  const node = new Node(ctx, { maxChannels: ch, wasmBinary: bin.slice(0) });
  // chờ WASM trong worklet nạp xong (bản vá trong vendor gửi "ready"), nếu không bản dựng offline sẽ ra im lặng
  await new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('Mô hình khử ồn không khởi động được')), 15000);
    node.port.onmessage = (e) => { if (e.data === 'ready') { clearTimeout(to); res(); } };
  });
  src.connect(node).connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  node.destroy?.();
  return Array.from({ length: ch }, (_, c) => out.getChannelData(c).slice(lat, lat + n));
}

/**
 * Khử ồn đoạn nguồn [a, a+dur) của media → Blob WAV 16-bit 48 kHz.
 * strength 0..1: trộn lại một phần tiếng gốc để giữ không khí tự nhiên.
 */
export async function denoiseRange(mediaId, a, dur, { model = 'rnnoise', strength = 1, chunk = CHUNK, onProgress, signal } = {}) {
  const bin = await load(model);
  const pcm = await pcmSource(mediaId);
  if (!pcm) throw new Error('Không đọc được âm thanh của clip');
  const ch = pcm.ch, total = Math.max(1, Math.round(dur * SR));
  const parts = [];
  let tail = null; // phần XF cuối đoạn trước để crossfade
  const xf = Math.round(XF * SR);
  try {
    for (let done = 0; done < total;) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      const n = Math.min(Math.round(chunk * SR), total - done);
      const pre = Math.min(Math.round(PRE * SR), Math.round((a * SR) + done)); // không mồi trước 0
      const extra = done + n < total ? xf : 0;
      const t0 = a + (done - pre) / SR;
      const input = await pcm.read(t0, pre + n + extra);
      const den = await runModel(model, input, bin);
      const out = den.map((d, c) => {
        const o = d.subarray(pre, pre + n + extra);
        if (strength < 1) { const s = input[c].subarray(pre, pre + n + extra); for (let i = 0; i < o.length; i++) o[i] = strength * o[i] + (1 - strength) * s[i]; }
        if (tail) for (let i = 0; i < xf && i < o.length; i++) { const w = (i + 0.5) / xf; o[i] = o[i] * w + tail[c][i] * (1 - w); }
        return o;
      });
      tail = extra ? out.map((o) => o.slice(n)) : null;
      parts.push(toPcm16(out, n));
      done += n;
      onProgress?.(done / total);
    }
  } finally { pcm.close(); }
  return new Blob([wavHeader(total, ch, SR), ...parts], { type: 'audio/wav' });
}

function toPcm16(planes, n) {
  const ch = planes.length, out = new Int16Array(n * ch);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, planes[c][i]));
    out[i * ch + c] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out.buffer;
}

function wavHeader(n, ch, sr) {
  const dv = new DataView(new ArrayBuffer(44));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  return dv.buffer;
}

/** Khử ồn clip (hoàn tác được): video → thêm clip âm thanh sạch & tắt tiếng gốc; audio → thay nguồn */
export async function denoiseClip(clipId, opts = {}) {
  const f = findClip(state.project, clipId);
  if (!f) return;
  const { clip } = f;
  const meta = state.project.media[clip.mediaId];
  if (clip.type === 'video' && meta?.noAudio) return toast('Video này không có âm thanh', 'warn');
  const wav = await denoiseRange(clip.mediaId, srcRange(clip)[0], srcSpan(clip), opts);
  const m = await addMedia(wav, { type: 'audio', name: `🎧 Khử ồn – ${clip.name || meta?.name || 'âm thanh'}.wav`, generated: 'denoise', role: 'voice' });
  if (clip.type === 'video') {
    clip.muted = true;
    const ac = createClip('audio', { mediaId: m.id, name: '🎧 ' + (clip.name || meta?.name || 'Khử ồn') });
    Object.assign(ac, { start: clip.start, duration: clip.duration, in: clip.reverse ? srcSpan(clip) : 0, reverse: clip.reverse || undefined, speed: clip.speed || 1, volume: clip.volume ?? 1, fadeIn: clip.fadeIn || 0, fadeOut: clip.fadeOut || 0, role: 'voice' });
    if (clip.speedCurve) ac.speedCurve = clip.speedCurve.map((p) => [...p]);
    if (clip.keyframes?.volume?.length) ac.keyframes = { volume: clip.keyframes.volume.map((k) => ({ ...k })) };
    placeClip(ac, null);
  } else {
    clip.mediaId = m.id; clip.in = clip.reverse ? srcSpan(clip) : 0;
    if (!/^🎧/.test(clip.name || '')) clip.name = '🎧 ' + (clip.name || meta?.name || '');
  }
  commit('Khử ồn AI');
  toast('Đã khử ồn – bản gốc vẫn còn trong thư viện (Ctrl+Z để hoàn tác)', 'ok');
}
