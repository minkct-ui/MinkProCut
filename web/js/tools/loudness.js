// Đo độ to chuẩn phát sóng ITU-R BS.1770-4 / EBU R128: Integrated LUFS, Short-term max, True Peak, LRA.
// Đo theo luồng từng đoạn 10s (RAM cố định dù video dài hàng giờ) và dùng để chuẩn hoá khi xuất
// (YouTube / TikTok / Spotify chuẩn hoá về khoảng -14 LUFS; podcast -16; truyền hình EBU R128 -23).
import { mixAudio } from '../engine/exporter.js';
import { projectDuration } from '../core/model.js';
import { resample } from '../media/decoder.js';

export const LOUDNESS_TARGETS = [
  [null, 'Tắt'],
  [-14, '-14 LUFS · YouTube, TikTok, Facebook, Spotify'],
  [-16, '-16 LUFS · Podcast, Apple'],
  [-23, '-23 LUFS · Truyền hình (EBU R128)'],
];

// Bộ lọc K-weighting (48 kHz) theo BS.1770: kệ cao tần + lọc thông cao RLB
const K1 = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] };
const K2 = { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] };

class Biquad {
  constructor({ b, a }) { this.b = b; this.a = a; this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  run(x, out) {
    const [b0, b1, b2] = this.b, [a1, a2] = this.a;
    let { x1, x2, y1, y2 } = this;
    for (let i = 0; i < x.length; i++) {
      const xi = x[i];
      const y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      out[i] = y;
    }
    Object.assign(this, { x1, x2, y1, y2 });
    return out;
  }
}

/** Bộ đo theo luồng: đưa vào từng khối PCM 48 kHz (các kênh), cuối cùng gọi result() */
export class LoudnessMeter {
  constructor(channels = 2) {
    this.f = Array.from({ length: channels }, () => [new Biquad(K1), new Biquad(K2)]);
    this.sub = []; // năng lượng từng khối 100 ms (tổng các kênh)
    this.acc = 0; this.n = 0;
    this.peak = 0; this.truePeak = 0;
  }
  push(planes) {
    const len = planes[0].length;
    const z = new Float64Array(len);
    planes.forEach((x, c) => {
      const tmp = new Float32Array(len);
      this.f[c][0].run(x, tmp);
      this.f[c][1].run(tmp, tmp);
      for (let i = 0; i < len; i++) z[i] += tmp[i] * tmp[i];
      // đỉnh mẫu + đỉnh thật (lấy mẫu dư 4 lần, BS.1770 phụ lục 2) – chỉ xét khối có thể vượt đỉnh hiện tại
      const BL = 2048, PAD = 32;
      for (let s0 = 0; s0 < len; s0 += BL) {
        const s1 = Math.min(len, s0 + BL);
        let pk = 0;
        for (let i = s0; i < s1; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; }
        if (pk > this.peak) this.peak = pk;
        if (pk * 1.5 <= this.truePeak || pk < 1e-4) continue; // đỉnh giữa các mẫu không vượt quá ~+3.5 dB
        const a = Math.max(0, s0 - PAD), b = Math.min(len, s1 + PAD);
        const os = resample(x.subarray(a, b), 48000, 192000, (s0 - a) / 48000, (s1 - s0) * 4);
        for (let i = 0; i < os.length; i++) { const v = Math.abs(os[i]); if (v > this.truePeak) this.truePeak = v; }
        if (pk > this.truePeak) this.truePeak = pk;
      }
    });
    const B = 4800; // 100 ms
    for (let i = 0; i < len; i++) {
      this.acc += z[i]; this.n++;
      if (this.n === B) { this.sub.push(this.acc / B); this.acc = 0; this.n = 0; }
    }
  }
  result() {
    const L = (ms) => -0.691 + 10 * Math.log10(Math.max(ms, 1e-12));
    const blocks = []; // 400 ms, chồng 75%
    for (let i = 0; i + 4 <= this.sub.length; i++) blocks.push((this.sub[i] + this.sub[i + 1] + this.sub[i + 2] + this.sub[i + 3]) / 4);
    const abs = blocks.filter((m) => L(m) > -70);
    let integrated = -Infinity;
    if (abs.length) {
      const rel = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
      const gated = abs.filter((m) => L(m) > rel);
      if (gated.length) integrated = L(gated.reduce((a, b) => a + b, 0) / gated.length);
    }
    // short-term 3 s (30 khối 100 ms)
    let stMax = -Infinity;
    const st = [];
    for (let i = 0; i + 30 <= this.sub.length; i += 10) {
      let s = 0; for (let j = i; j < i + 30; j++) s += this.sub[j];
      const v = L(s / 30); st.push(v); if (v > stMax) stMax = v;
    }
    // LRA (EBU Tech 3342): phân vị 10–95% của short-term sau cổng tương đối -20 LU
    let lra = 0;
    const stAbs = st.filter((v) => v > -70);
    if (stAbs.length > 2) {
      const relG = 10 * Math.log10(stAbs.reduce((a, v) => a + 10 ** (v / 10), 0) / stAbs.length) - 20;
      const g = stAbs.filter((v) => v > relG).sort((a, b) => a - b);
      if (g.length > 2) lra = g[Math.floor(0.95 * (g.length - 1))] - g[Math.floor(0.1 * (g.length - 1))];
    }
    const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
    return { integrated, shortTermMax: stMax, lra, samplePeak: db(this.peak), truePeak: db(this.truePeak) };
  }
}

/** Đo độ to toàn bộ bản trộn của dự án (theo từng đoạn 10s, bộ đọc âm thanh dùng chung → liền mạch) */
export async function measureProject(project, { t0 = 0, t1 = projectDuration(project), onProgress, signal } = {}) {
  const meter = new LoudnessMeter(2);
  const readers = new Map();
  try {
    for (let a = t0; a < t1 - 1e-6; a += 10) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      const b = Math.min(t1, a + 10);
      const buf = await mixAudio(project, a, b, { readers });
      const n = Math.round((b - a) * 48000);
      meter.push([buf.getChannelData(0).subarray(0, n), buf.getChannelData(1).subarray(0, n)]);
      onProgress?.((b - t0) / Math.max(1e-6, t1 - t0));
    }
  } finally { for (const r of readers.values()) r?.close(); }
  return meter.result();
}

/** Hệ số khuếch đại để đạt mục tiêu, giới hạn đỉnh thật ≤ -1 dBTP (không làm méo tiếng) */
export function gainForTarget(m, target, ceiling = -1) {
  if (target == null || !isFinite(m.integrated)) return 1;
  let gDb = target - m.integrated;
  if (m.truePeak + gDb > ceiling) gDb = ceiling - m.truePeak;
  return 10 ** (Math.max(-30, Math.min(30, gDb)) / 20);
}

export const fmtLufs = (v) => (isFinite(v) ? v.toFixed(1) : '−∞');
