// Công cụ âm thanh "Pro": dò nhịp, phát hiện khoảng lặng, chuẩn hoá âm lượng, đổi giọng
import { audioBufferToWav } from '../media/library.js';

function mono(buf) {
  const n = buf.length, out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / buf.numberOfChannels; }
  return out;
}

/** Dò nhịp (onset) bằng thông lượng năng lượng dải trầm + ngưỡng thích nghi. Trả về mảng giây + BPM ước lượng */
export function detectBeats(buf, { sensitivity = 1, minGap = 0.28, from = 0, to = Infinity } = {}) {
  const x = mono(buf), sr = buf.sampleRate;
  // lọc thông thấp đơn giản để nhấn trống
  const lp = new Float32Array(x.length);
  let y = 0; const a = Math.exp((-2 * Math.PI * 180) / sr);
  for (let i = 0; i < x.length; i++) { y = (1 - a) * x[i] + a * y; lp[i] = y; }
  const hop = 512, win = 1024;
  const s0 = Math.floor(from * sr), s1 = Math.min(x.length, Math.floor((isFinite(to) ? to : buf.duration) * sr));
  const env = [];
  for (let i = s0; i + win < s1; i += hop) {
    let eL = 0, eF = 0;
    for (let j = 0; j < win; j += 2) { eL += lp[i + j] * lp[i + j]; eF += x[i + j] * x[i + j]; }
    env.push(Math.sqrt(eL / win) * 0.7 + Math.sqrt(eF / win) * 0.3);
  }
  const flux = env.map((v, i) => Math.max(0, v - (env[i - 1] ?? v)));
  const W = 43; // ~0.5 s
  const beats = [];
  let last = -1e9;
  for (let i = 1; i < flux.length - 1; i++) {
    let m = 0, sq = 0, n = 0;
    for (let j = Math.max(0, i - W); j < Math.min(flux.length, i + W); j++) { m += flux[j]; sq += flux[j] * flux[j]; n++; }
    m /= n; const sd = Math.sqrt(Math.max(0, sq / n - m * m));
    const th = m + sd * (1.6 / sensitivity);
    const t = from + (i * hop) / sr;
    if (flux[i] > th && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1] && t - last >= minGap) { beats.push(t); last = t; }
  }
  // BPM từ trung vị khoảng cách
  let bpm = 0;
  if (beats.length > 4) {
    const d = beats.slice(1).map((b, i) => b - beats[i]).sort((p, q) => p - q);
    let med = d[Math.floor(d.length / 2)];
    while (med < 0.33) med *= 2;
    while (med > 1.0) med /= 2;
    bpm = Math.round(60 / med);
  }
  return { beats, bpm };
}

/** Phát hiện các đoạn có tiếng (ngược với khoảng lặng) trong [from,to] (giây nguồn) */
export function detectSpeech(buf, { thresholdDb = -40, minSilence = 0.45, padding = 0.12, from = 0, to = Infinity } = {}) {
  const x = mono(buf), sr = buf.sampleRate;
  const hop = Math.floor(sr * 0.02);
  const th = Math.pow(10, thresholdDb / 20);
  const s0 = Math.floor(from * sr), s1 = Math.min(x.length, Math.floor((isFinite(to) ? to : buf.duration) * sr));
  const loud = [];
  for (let i = s0; i < s1; i += hop) {
    let e = 0; const n = Math.min(hop, s1 - i);
    for (let j = 0; j < n; j++) e += x[i + j] * x[i + j];
    loud.push(Math.sqrt(e / Math.max(1, n)) > th);
  }
  const segs = [];
  let start = -1;
  loud.forEach((l, i) => {
    const t = from + (i * hop) / sr;
    if (l && start < 0) start = t;
    if (!l && start >= 0) { segs.push([start, t]); start = -1; }
  });
  if (start >= 0) segs.push([start, from + (loud.length * hop) / sr]);
  // gộp các đoạn cách nhau ít hơn minSilence, thêm đệm
  const out = [];
  for (const [s, e] of segs) {
    const l = out[out.length - 1];
    if (l && s - l[1] < minSilence) l[1] = e; else out.push([s, e]);
  }
  const end = Math.min(to, buf.duration);
  return out.filter(([s, e]) => e - s > 0.08).map(([s, e]) => [Math.max(from, s - padding), Math.min(end, e + padding)])
    .reduce((acc, seg) => { const l = acc[acc.length - 1]; if (l && seg[0] <= l[1]) l[1] = seg[1]; else acc.push(seg); return acc; }, []);
}

/** Đo độ lớn (RMS dB) và đỉnh để chuẩn hoá */
export function loudness(buf) {
  const x = mono(buf);
  let sq = 0, pk = 0;
  for (let i = 0; i < x.length; i++) { sq += x[i] * x[i]; pk = Math.max(pk, Math.abs(x[i])); }
  const rms = Math.sqrt(sq / Math.max(1, x.length));
  return { rmsDb: 20 * Math.log10(rms + 1e-9), peak: pk };
}

/** Hệ số khuếch đại để đạt mức RMS mục tiêu mà không vỡ tiếng */
export function normalizeGain(buf, targetDb = -16) {
  const { rmsDb, peak } = loudness(buf);
  let g = Math.pow(10, (targetDb - rmsDb) / 20);
  if (peak * g > 0.98) g = 0.98 / Math.max(peak, 1e-6);
  return Math.max(0.05, Math.min(g, 8));
}

// ---------- Đổi giọng ----------
/** Co giãn thời gian giữ cao độ (WSOLA đơn giản) */
function timeStretch(x, ratio) {
  const N = 1024, Hs = 256, Ha = Hs * ratio, tol = 128;
  const outLen = Math.ceil(x.length / ratio) + N;
  const out = new Float32Array(outLen), norm = new Float32Array(outLen);
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  let prevEnd = 0;
  for (let k = 0, outPos = 0; ; k++, outPos += Hs) {
    let pos = Math.round(k * Ha);
    if (pos + N + tol >= x.length) break;
    if (k > 0) { // tìm độ lệch khớp nhất với phần tiếp nối tự nhiên
      let best = 0, bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 4) {
        const p = pos + d; if (p < 0) continue;
        let c = 0;
        for (let j = 0; j < N / 2; j += 8) c += x[p + j] * x[prevEnd + j];
        if (c > bestC) { bestC = c; best = d; }
      }
      pos += best;
    }
    for (let j = 0; j < N; j++) { out[outPos + j] += x[pos + j] * win[j]; norm[outPos + j] += win[j]; }
    prevEnd = pos + Hs;
  }
  for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) out[i] /= norm[i];
  return out.subarray(0, Math.ceil(x.length / ratio));
}

function resample(x, factor) { // factor >1 → ngắn hơn (cao giọng)
  const n = Math.floor(x.length / factor), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * factor, i0 = Math.floor(p), f = p - i0; out[i] = x[i0] * (1 - f) + (x[i0 + 1] ?? 0) * f; }
  return out;
}

export function pitchShift(x, semitones) {
  if (!semitones) return x;
  const f = Math.pow(2, semitones / 12);
  return resample(timeStretch(x, 1 / f), f);
}

export const VOICE_FX = {
  chipmunk: { name: '🐿️ Sóc chuột', pitch: 7 }, kid: { name: '🧒 Trẻ con', pitch: 4 }, female: { name: '👩 Giọng nữ hoá', pitch: 3 },
  male: { name: '👨 Giọng nam hoá', pitch: -3 }, deep: { name: '🗿 Trầm sâu', pitch: -6 }, monster: { name: '👹 Quái vật', pitch: -9, dist: 0.5 },
  robot: { name: '🤖 Người máy', ring: 55 }, radio: { name: '📻 Radio cũ', band: [400, 3000], dist: 0.3 },
  phone: { name: '☎️ Điện thoại', band: [500, 2600] }, echo: { name: '🏔️ Tiếng vọng', echo: [0.28, 0.45] },
  hall: { name: '⛪ Hội trường', reverb: 2.6 }, megaphone: { name: '📢 Loa phóng thanh', band: [600, 4000], dist: 0.6 },
  alien: { name: '👽 Người ngoài hành tinh', pitch: 5, ring: 30 }, whisper: { name: '🤫 Thì thầm', whisper: true },
};

/** Áp hiệu ứng đổi giọng lên AudioBuffer → Blob WAV */
export async function applyVoiceFx(buf, fxId) {
  const fx = VOICE_FX[fxId];
  const sr = buf.sampleRate;
  let x = mono(buf);
  if (fx.pitch) x = pitchShift(x, fx.pitch);
  if (fx.ring) for (let i = 0; i < x.length; i++) x[i] *= Math.sin((2 * Math.PI * fx.ring * i) / sr) * 0.7 + 0.3 * Math.sign(Math.sin((2 * Math.PI * fx.ring * i) / sr));
  if (fx.whisper) { for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.abs(x[i]) * 1.4; }
  const extra = fx.echo ? fx.echo[0] * 4 : fx.reverb ? fx.reverb : 0;
  const len = x.length + Math.ceil(extra * sr);
  const ctx = new OfflineAudioContext(1, len, sr);
  const b = ctx.createBuffer(1, x.length, sr); b.copyToChannel(x, 0);
  const src = ctx.createBufferSource(); src.buffer = b;
  let node = src;
  if (fx.band) {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = fx.band[0];
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = fx.band[1];
    node.connect(hp); hp.connect(lp); node = lp;
  }
  if (fx.dist) {
    const ws = ctx.createWaveShaper(); const k = fx.dist * 50; const c = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const v = (i / 1023) * 2 - 1; c[i] = ((1 + k) * v) / (1 + k * Math.abs(v)); }
    ws.curve = c; node.connect(ws); node = ws;
  }
  const out = ctx.createGain(); out.gain.value = 0.9;
  node.connect(out); out.connect(ctx.destination);
  if (fx.echo) {
    const d = ctx.createDelay(2); d.delayTime.value = fx.echo[0];
    const fb = ctx.createGain(); fb.gain.value = fx.echo[1];
    node.connect(d); d.connect(fb); fb.connect(d); d.connect(ctx.destination);
  }
  if (fx.reverb) {
    const conv = ctx.createConvolver(); const L = Math.floor(fx.reverb * sr); const ir = ctx.createBuffer(2, L, sr);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3); }
    conv.buffer = ir; const wet = ctx.createGain(); wet.gain.value = 0.35; node.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
  }
  src.start();
  const rendered = await ctx.startRendering();
  // chống vỡ tiếng
  const d = rendered.getChannelData(0);
  let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
  if (pk > 0.99) for (let i = 0; i < d.length; i++) d[i] *= 0.99 / pk;
  return audioBufferToWav(rendered);
}

/**
 * Tách nhanh theo kênh giữa (không AI): giọng hát/nói thường được trộn chính giữa (L = R) còn nhạc cụ thì dàn trái–phải.
 *  - 'removeVoice': trừ phần giữa (trên 150 Hz) khỏi hai kênh → bản phối bỏ giọng (karaoke), vẫn giữ trầm & độ rộng stereo.
 *  - 'keepVoice'  : chỉ giữ phần giữa, lọc dải 150 Hz–7 kHz → thiên về giọng (nhạc cụ đặt giữa như bass/trống vẫn lọt vào).
 * Chỉ hiệu quả với bản stereo thật; nguồn mono không tách được.
 */
export async function centerSplit(buf, mode) {
  if (buf.numberOfChannels < 2) throw new Error('Nguồn là mono nên không tách được theo kênh giữa');
  const sr = buf.sampleRate, n = buf.length;
  const l = buf.getChannelData(0), r = buf.getChannelData(1);
  const mid = new Float32Array(n);
  for (let i = 0; i < n; i++) mid[i] = 0.5 * (l[i] + r[i]);
  // lọc pha bằng 0 (chạy xuôi rồi chạy ngược) để phần giữa sau lọc trùng pha với tín hiệu gốc → trừ mới triệt tiêu sạch
  const filt = async (x) => {
    const ctx = new OfflineAudioContext(1, n, sr);
    const mb = ctx.createBuffer(1, n, sr); mb.copyToChannel(x, 0);
    const src = ctx.createBufferSource(); src.buffer = mb;
    let node = src;
    // Q của lowpass/highpass trong WebAudio tính bằng dB: -3 dB tương ứng Butterworth phẳng (0,707)
    const chain = (type, f) => { const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = -3.0103; node.connect(bq); node = bq; };
    chain('highpass', 150); chain('highpass', 150);
    if (mode === 'keepVoice') { chain('lowpass', 7000); chain('lowpass', 7000); }
    node.connect(ctx.destination);
    src.start();
    return Float32Array.from((await ctx.startRendering()).getChannelData(0));
  };
  const fwd = await filt(mid);
  fwd.reverse();
  const m = await filt(fwd);
  m.reverse();
  const out = new OfflineAudioContext(mode === 'keepVoice' ? 1 : 2, n, sr).createBuffer(mode === 'keepVoice' ? 1 : 2, n, sr);
  if (mode === 'keepVoice') out.copyToChannel(m, 0);
  else {
    const a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) { a[i] = l[i] - m[i]; b[i] = r[i] - m[i]; }
    out.copyToChannel(a, 0); out.copyToChannel(b, 1);
  }
  let pk = 0;
  for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); }
  if (pk > 0.99 || (pk > 0 && pk < 0.2)) { const g = 0.9 / pk; for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= g; } }
  return audioBufferToWav(out);
}
