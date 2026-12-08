// Tự đồng bộ clip theo âm thanh: các máy quay / micro ghi CÙNG một sự kiện nhưng bắt đầu lệch nhau → tìm độ lệch rồi dời clip cho khớp.
// Thuật toán: tương quan chéo suy rộng GCC-PHAT (chuẩn hoá pha) trên tín hiệu mono hạ tần số 4 kHz — bền với khác biệt micro, vang, âm lượng.
// Độ chính xác dưới mili-giây (nội suy parabol quanh đỉnh). Đưa kèm độ tin cậy (đỉnh so với đỉnh phụ lớn nhất) để từ chối khi hai clip không chung âm thanh.
import { runtime, ensureAudio } from '../media/library.js';
import { openAudioSource, decodeAudio } from '../media/decoder.js';

export const SYNC_RATE = 4000;
export const SYNC_WINDOW = 120; // giây âm thanh lấy từ mỗi clip
export const MIN_CONFIDENCE = 1.6; // đỉnh chính ≥ 1,6 × đỉnh phụ

/** FFT cơ số 2 tại chỗ (re, im: Float64Array độ dài luỹ thừa của 2) */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (inverse ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Bỏ thành phần một chiều + tiền nhấn nhẹ (làm phẳng phổ cho PHAT) */
function prep(x) {
  let mean = 0; for (let i = 0; i < x.length; i++) mean += x[i]; mean /= Math.max(1, x.length);
  const o = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) o[i] = x[i] - mean - (i ? 0.9 * (x[i - 1] - mean) : 0);
  return o;
}

/**
 * Độ lệch giữa hai tín hiệu cùng tần số lấy mẫu `rate`: sự kiện xuất hiện ở thời điểm u trong `a` thì xuất hiện ở u + lag trong `b`.
 * → { lag (giây), confidence (đỉnh chính / đỉnh phụ), peak (0..1: mức đồng pha) }. maxLag giới hạn vùng tìm (giây).
 */
export function gccPhat(a, b, rate = SYNC_RATE, maxLag = Infinity) {
  const need = a.length + b.length;
  let N = 1; while (N < need) N <<= 1;
  const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  ar.set(prep(a)); br.set(prep(b));
  fft(ar, ai); fft(br, bi);
  for (let k = 0; k < N; k++) { // R = conj(A)·B, chuẩn hoá pha
    const re = ar[k] * br[k] + ai[k] * bi[k], im = ar[k] * bi[k] - ai[k] * br[k];
    const m = Math.hypot(re, im) + 1e-9;
    ar[k] = re / m; ai[k] = im / m;
  }
  fft(ar, ai, true);
  const L = Math.min(Math.floor(maxLag * rate), Math.max(a.length, b.length) - 1);
  const at = (l) => ar[(l + N) % N]; // lag âm nằm ở cuối mảng
  let best = -Infinity, bi2 = 0;
  for (let l = -L; l <= L; l++) { const v = at(l); if (v > best) { best = v; bi2 = l; } }
  // đỉnh phụ: lớn nhất ngoài ±5 ms quanh đỉnh chính
  const excl = Math.max(2, Math.round(0.005 * rate)); let second = 1e-9;
  for (let l = -L; l <= L; l++) if (Math.abs(l - bi2) > excl) { const v = Math.abs(at(l)); if (v > second) second = v; }
  // nội suy parabol dưới mẫu
  const y0 = at(bi2 - 1), y1 = at(bi2), y2 = at(bi2 + 1), den = y0 - 2 * y1 + y2;
  const frac = Math.abs(den) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den)) : 0;
  return { lag: (bi2 + frac) / rate, confidence: best / second, peak: best };
}

/** Mono hạ tần số từ các khối PCM: trung bình cộng các kênh rồi lấy trung bình mỗi nhóm mẫu (lọc thấp thô, đủ cho PHAT) */
export class Downmixer {
  constructor(t0, dur, rate = SYNC_RATE) { this.t0 = t0; this.rate = rate; this.out = new Float32Array(Math.max(1, Math.round(dur * rate))); this.cnt = new Uint16Array(this.out.length); }
  push(planes, frames, startSec, sr) {
    const ratio = sr / this.rate;
    for (let j = 0; j < frames; j++) {
      const i = Math.floor(((startSec - this.t0) * sr + j) / ratio);
      if (i < 0 || i >= this.out.length) continue;
      let v = 0; for (let c = 0; c < planes.length; c++) v += planes[c][j];
      this.out[i] += v / planes.length; this.cnt[i]++;
    }
  }
  result() { for (let i = 0; i < this.out.length; i++) if (this.cnt[i]) this.out[i] /= this.cnt[i]; return this.out; }
}

/** Tín hiệu mono (4 kHz) của đoạn nguồn [from, from+dur) của một media; null nếu media không có âm thanh */
export async function monoOfMedia(mediaId, from, dur, rate = SYNC_RATE) {
  const rt = runtime.get(mediaId);
  if (!rt) return null;
  const dm = new Downmixer(from, dur, rate);
  if (!rt.audioBuffer) {
    let src = null;
    try { src = await openAudioSource(rt.blob); } catch {}
    if (src) {
      try { await decodeAudio(src, from, from + dur, (planes, frames, t0, sr) => dm.push(planes, frames, t0, sr)); return dm.result(); } catch (e) { console.warn('đồng bộ: giải mã theo luồng lỗi, thử cả file', e); }
    }
  }
  const buf = rt.audioBuffer || await ensureAudio(mediaId);
  if (!buf) return null;
  const sr = buf.sampleRate, planes = [];
  for (let c = 0; c < buf.numberOfChannels; c++) planes.push(buf.getChannelData(c));
  const a = Math.max(0, Math.floor(from * sr)), b = Math.min(buf.length, Math.ceil((from + dur) * sr));
  const dm2 = new Downmixer(from, dur, rate);
  const CH = 1 << 16;
  for (let i = a; i < b; i += CH) { const n = Math.min(CH, b - i); dm2.push(planes.map((p) => p.subarray(i, i + n)), n, i / sr, sr); }
  return dm2.result();
}

/**
 * Cần dời clip `clip` bao nhiêu để âm thanh của nó khớp với clip tham chiếu `ref`?
 * → { start (vị trí bắt đầu mới trên timeline), delta, confidence, ok } ; null nếu thiếu âm thanh.
 * Chỉ dùng phần clip đang dùng (từ `in`, tối đa `window` giây); clip đổi tốc độ không đồng bộ được.
 */
export async function syncOffset(ref, clip, { window = SYNC_WINDOW, rate = SYNC_RATE, maxLag = window } = {}) {
  if ((ref.speed || 1) !== 1 || (clip.speed || 1) !== 1) throw new Error('Clip đổi tốc độ không đồng bộ theo âm thanh được — đặt lại tốc độ 1× trước');
  const dr = Math.min(window, ref.duration), dc = Math.min(window, clip.duration);
  const [a, b] = await Promise.all([monoOfMedia(ref.mediaId, ref.in || 0, dr, rate), monoOfMedia(clip.mediaId, clip.in || 0, dc, rate)]);
  if (!a || !b) return null;
  const r = gccPhat(a, b, rate, maxLag);
  // sự kiện ở u (tính từ đầu đoạn lấy của ref) xuất hiện ở u + lag trong clip → clip phải bắt đầu sớm hơn lag
  const start = ref.start - r.lag;
  return { start, delta: start - clip.start, confidence: r.confidence, peak: r.peak, ok: r.confidence >= MIN_CONFIDENCE };
}
