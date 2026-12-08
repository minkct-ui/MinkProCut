// Tách giọng / nhạc bằng AI (HTDemucs, Meta, MIT): phần xử lý tín hiệu thuần JS, không phụ thuộc ONNX Runtime
// nên chạy được trong Worker lẫn Node để kiểm thử. Mô hình ONNX nhận đầu vào (sóng âm, phổ) và trả về (phổ, sóng âm) của 4 nguồn
// [trống, bass, khác, giọng]; STFT / iSTFT làm ở đây đúng theo demucs.htdemucs (n_fft 4096, hop 1024, "complex as channels").

export const SR = 44100;
export const SEG = 343980;          // 7,8 s: độ dài đoạn mô hình được huấn luyện
export const NFFT = 4096, HOP = 1024, BINS = 2048, FRAMES = 336; // = ceil(SEG / HOP)
const PAD = (HOP >> 1) * 3;
export const OVERLAP = 0.25;
export const SOURCES = ['drums', 'bass', 'other', 'vocals'];

// ---- FFT phức radix-2 (N = 4096) ----
const REV = new Uint16Array(NFFT), COS = new Float32Array(NFFT / 2), SIN = new Float32Array(NFFT / 2), WIN = new Float32Array(NFFT);
{
  const bits = Math.log2(NFFT);
  for (let i = 0; i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); REV[i] = r; }
  for (let i = 0; i < NFFT / 2; i++) { COS[i] = Math.cos((2 * Math.PI * i) / NFFT); SIN[i] = Math.sin((2 * Math.PI * i) / NFFT); }
  for (let i = 0; i < NFFT; i++) WIN[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT); // Hann tuần hoàn
}
function fft(re, im, inverse) {
  const n = NFFT;
  for (let i = 0; i < n; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  const sg = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let s = 0; s < n; s += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const wr = COS[w], wi = sg * SIN[w];
        const a = s + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
}

const reflect = (i, n) => { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i; return i; };

/** Phổ "complex as channels" của một đoạn stereo đúng SEG mẫu → Float32Array [1,4,BINS,FRAMES] (kênh: L-thực, L-ảo, R-thực, R-ảo) */
export function specInput(chans) {
  const T = SEG, le = FRAMES, len1 = T + 2 * PAD + (le * HOP - T);
  const out = new Float32Array(4 * BINS * FRAMES);
  const re = new Float32Array(NFFT), im = new Float32Array(NFFT), sc = 1 / Math.sqrt(NFFT);
  for (let c = 0; c < 2; c++) {
    const x = chans[c];
    for (let f = 0; f < FRAMES; f++) {
      const start = (f + 2) * HOP; // bỏ 2 khung đầu như demucs (z[..., 2:2+le])
      for (let i = 0; i < NFFT; i++) {
        const k = reflect(start + i - NFFT / 2, len1);           // đệm phản xạ lần 2 (center=True)
        re[i] = x[reflect(k - PAD, T)] * WIN[i]; im[i] = 0;      // đệm phản xạ lần 1
      }
      fft(re, im, false);
      for (let b = 0; b < BINS; b++) {
        out[((c * 2) * BINS + b) * FRAMES + f] = re[b] * sc;
        out[((c * 2 + 1) * BINS + b) * FRAMES + f] = im[b] * sc;
      }
    }
  }
  return out;
}

/** iSTFT của phổ (kênh L/R, thực/ảo) cộng từ danh sách nguồn `srcs` của đầu ra mô hình [1,S,4,BINS,FRAMES] → 2 kênh × SEG mẫu */
export function specToWave(spec, srcs) {
  const S = 4;
  const nfr = FRAMES + 4, L = HOP * (nfr - 1) + NFFT;
  const res = [new Float32Array(SEG), new Float32Array(SEG)];
  const re = new Float32Array(NFFT), im = new Float32Array(NFFT), sc = Math.sqrt(NFFT);
  const acc = new Float32Array(L), env = new Float32Array(L);
  for (let i = 0; i < nfr; i++) for (let j = 0; j < NFFT; j++) env[i * HOP + j] += WIN[j] * WIN[j];
  for (let c = 0; c < 2; c++) {
    acc.fill(0);
    for (let f = 0; f < nfr; f++) {
      re.fill(0); im.fill(0);
      const t = f - 2; // 2 khung đệm 0 mỗi đầu
      if (t >= 0 && t < FRAMES) {
        for (let b = 0; b < BINS; b++) {
          let r = 0, q = 0;
          for (const s of srcs) {
            r += spec[(((s * 4) + c * 2) * BINS + b) * FRAMES + t];
            q += spec[(((s * 4) + c * 2 + 1) * BINS + b) * FRAMES + t];
          }
          re[b] = r * sc; im[b] = q * sc;
        }
        im[0] = 0;
        for (let b = 1; b < BINS; b++) { re[NFFT - b] = re[b]; im[NFFT - b] = -im[b]; } // đối xứng Hermite; bin Nyquist = 0 (demucs đệm 0)
        fft(re, im, true);
        const base = f * HOP;
        for (let j = 0; j < NFFT; j++) acc[base + j] += (re[j] / NFFT) * WIN[j];
      }
    }
    const o = res[c], from = NFFT / 2 + PAD;
    for (let i = 0; i < SEG; i++) o[i] = acc[from + i] / Math.max(env[from + i], 1e-11);
  }
  return res;
}

/**
 * Tách cả bản nhạc. pcm = [L, R] @44,1 kHz (mono thì truyền hai lần cùng một mảng).
 * runModel(mix:[Float32Array,Float32Array](SEG mẫu), spec:Float32Array) → { freq: Float32Array[1,4,4,BINS,FRAMES], time: Float32Array[1,4,2,SEG] }
 * Các đoạn chồng 25 % và cộng bằng trọng số tam giác như demucs.apply_model.
 * Trả về { vocals:[L,R], other:[L,R] } (other = trống + bass + còn lại); với opts.stems = true trả về cả 4 nguồn { drums, bass, other, vocals } (other = nhạc cụ còn lại).
 */
export async function separate(pcm, runModel, opts = {}) {
  // đệm phản xạ hai đầu bài: mép đoạn demucs tái tạo kém hơn một chút và đầu / cuối bài không có đoạn chồng để bù
  const n0 = pcm[0].length, EDGE = Math.min(4096, n0 - 1);
  if (EDGE < 1) return separateRaw(pcm, runModel, opts);
  const padded = pcm.map((x) => {
    const o = new Float32Array(n0 + 2 * EDGE);
    for (let i = 0; i < EDGE; i++) { o[i] = x[EDGE - i]; o[EDGE + n0 + i] = x[n0 - 2 - i]; }
    o.set(x, EDGE);
    return o;
  });
  const r = await separateRaw(padded, runModel, opts);
  const out = {};
  for (const k of Object.keys(r)) out[k] = r[k].map((x) => x.slice(EDGE, EDGE + n0));
  return out;
}

async function separateRaw(pcm, runModel, { onProgress, signal, stems = false } = {}) {
  const N = pcm[0].length;
  const stride = Math.floor(SEG * (1 - OVERLAP));
  const nSeg = Math.max(1, Math.ceil(Math.max(0, N - SEG) / stride) + 1);
  const mk2 = () => [new Float32Array(N), new Float32Array(N)];
  const acc = stems ? { drums: mk2(), bass: mk2(), other: mk2(), vocals: mk2() } : { vocals: mk2(), other: mk2() };
  const sw = new Float32Array(N);
  const tri = new Float32Array(SEG);
  for (let i = 0; i < SEG; i++) tri[i] = Math.min(i + 1, SEG - i) / (SEG >> 1);
  for (let k = 0; k < nSeg; k++) {
    if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const off = k * stride, len = Math.min(SEG, N - off);
    const mix = [new Float32Array(SEG), new Float32Array(SEG)];
    for (let c = 0; c < 2; c++) mix[c].set(pcm[c].subarray(off, off + len));
    const { freq, time } = await runModel(mix, specInput(mix));
    // nguồn trong mô hình: 0 drums, 1 bass, 2 other, 3 vocals
    const groups = stems ? { drums: [0], bass: [1], other: [2], vocals: [3] } : { vocals: [3], other: [0, 1, 2] };
    for (const [name, idx] of Object.entries(groups)) {
      const wv = specToWave(freq, idx);
      for (let c = 0; c < 2; c++) {
        const dst = acc[name][c];
        for (let i = 0; i < len; i++) {
          let t = 0;
          for (const j of idx) t += time[(j * 2 + c) * SEG + i];
          dst[off + i] += tri[i] * (wv[c][i] + t);
        }
      }
    }
    for (let i = 0; i < len; i++) sw[off + i] += tri[i];
    onProgress?.((k + 1) / nSeg);
  }
  for (const arr of Object.values(acc)) for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) arr[c][i] /= sw[i] || 1;
  return acc;
}
