// Bộ mã hoá GIF tự viết (không thư viện): bảng màu chung bằng median-cut, dither có thứ tự (Bayer),
// chỉ ghi vùng thay đổi giữa hai khung (pixel không đổi → màu trong suốt) nên file nhẹ.

/** Dựng bảng màu ≤ n màu từ các mẫu RGBA (Uint8ClampedArray). Trả về Uint8Array RGB n×3 */
export function buildPalette(samples, n = 255) {
  const hist = new Uint32Array(32768); // 5 bit mỗi kênh
  for (let i = 0; i < samples.length; i += 4) hist[((samples[i] >> 3) << 10) | ((samples[i + 1] >> 3) << 5) | (samples[i + 2] >> 3)]++;
  let boxes = [];
  const all = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) all.push(k);
  if (!all.length) return new Uint8Array(n * 3);
  const mkBox = (idx) => {
    let rmin = 31, rmax = 0, gmin = 31, gmax = 0, bmin = 31, bmax = 0, cnt = 0;
    for (const k of idx) {
      const r = k >> 10, g = (k >> 5) & 31, b = k & 31;
      if (r < rmin) rmin = r; if (r > rmax) rmax = r; if (g < gmin) gmin = g; if (g > gmax) gmax = g; if (b < bmin) bmin = b; if (b > bmax) bmax = b;
      cnt += hist[k];
    }
    return { idx, rmin, rmax, gmin, gmax, bmin, bmax, cnt };
  };
  boxes.push(mkBox(all));
  while (boxes.length < n) {
    // chọn hộp có (số mẫu × kích thước) lớn nhất và còn tách được
    let bi = -1, bs = 0;
    boxes.forEach((b, i) => { if (b.idx.length < 2) return; const sz = Math.max(b.rmax - b.rmin, b.gmax - b.gmin, b.bmax - b.bmin) + 1; const s = b.cnt * sz; if (s > bs) { bs = s; bi = i; } });
    if (bi < 0) break;
    const b = boxes[bi];
    const dr = b.rmax - b.rmin, dg = b.gmax - b.gmin, db = b.bmax - b.bmin;
    const ch = dg >= dr && dg >= db ? 1 : dr >= db ? 0 : 2;
    const key = (k) => (ch === 0 ? k >> 10 : ch === 1 ? (k >> 5) & 31 : k & 31);
    b.idx.sort((a, c) => key(a) - key(c));
    let half = b.cnt / 2, acc = 0, cut = 1;
    for (let i = 0; i < b.idx.length - 1; i++) { acc += hist[b.idx[i]]; cut = i + 1; if (acc >= half) break; }
    boxes.splice(bi, 1, mkBox(b.idx.slice(0, cut)), mkBox(b.idx.slice(cut)));
  }
  const pal = new Uint8Array(n * 3);
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0, c = 0;
    for (const k of b.idx) { const w = hist[k]; r += (k >> 10) * w; g += ((k >> 5) & 31) * w; bl += (k & 31) * w; c += w; }
    pal[i * 3] = Math.min(255, Math.round((r / c) * 8 + 4)); pal[i * 3 + 1] = Math.min(255, Math.round((g / c) * 8 + 4)); pal[i * 3 + 2] = Math.min(255, Math.round((bl / c) * 8 + 4));
  });
  return pal; // các ô thừa (nếu < n hộp) để đen
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export class GifEncoder {
  /**
   * palette: RGB (≤255 màu hữu dụng); màu thứ 255 dành cho "trong suốt".
   * dither: 0 (không) … 1 (mạnh) — dither có thứ tự nên vùng tĩnh luôn cho cùng kết quả giữa các khung
   */
  constructor(w, h, palette, { loop = 0, dither = 0.6 } = {}) {
    this.w = w; this.h = h; this.dither = dither;
    this.parts = [];
    this.pal = new Uint8Array(256 * 3);
    this.pal.set(palette.subarray(0, 255 * 3));
    this.nUse = Math.floor(palette.length / 3);
    // bảng tra: màu 15 bit → chỉ số gần nhất
    this.lut = new Uint8Array(32768);
    const pr = [], pg = [], pb = [];
    for (let i = 0; i < Math.min(255, this.nUse); i++) { pr.push(this.pal[i * 3]); pg.push(this.pal[i * 3 + 1]); pb.push(this.pal[i * 3 + 2]); }
    for (let k = 0; k < 32768; k++) {
      const r = ((k >> 10) << 3) + 4, g = (((k >> 5) & 31) << 3) + 4, b = ((k & 31) << 3) + 4;
      let best = 0, bd = 1e9;
      for (let i = 0; i < pr.length; i++) { const d = (pr[i] - r) ** 2 * 2 + (pg[i] - g) ** 2 * 4 + (pb[i] - b) ** 2 * 3; if (d < bd) { bd = d; best = i; } }
      this.lut[k] = best;
    }
    this.prev = null; this.pending = null;
    const hd = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, w & 255, w >> 8, h & 255, h >> 8, 0xf7, 0, 0];
    this.parts.push(new Uint8Array(hd), this.pal);
    this.parts.push(new Uint8Array([0x21, 0xff, 0x0b, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, loop & 255, loop >> 8, 0]));
  }

  /** RGBA → chỉ số bảng màu */
  quantize(rgba) {
    const { w, h, lut, dither } = this;
    const out = new Uint8Array(w * h);
    const amp = dither * 12;
    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p++) {
        const o = p * 4;
        let r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
        if (amp) { const t = (BAYER[((y & 3) << 2) | (x & 3)] / 15 - 0.5) * amp; r += t; g += t; b += t; r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b; }
        out[p] = lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
      }
    }
    return out;
  }

  /** Thêm một khung (RGBA w×h), delayCs = thời gian hiển thị tính bằng 1/100 giây */
  addFrame(rgba, delayCs) {
    const idx = this.quantize(rgba);
    if (!this.prev) { this.flush(); this.pending = { x: 0, y: 0, w: this.w, h: this.h, data: idx, delay: delayCs, first: true }; this.prev = idx; return; }
    const { w, h, prev } = this;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (idx[p] !== prev[p]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { this.pending.delay += delayCs; return; } // giống hệt khung trước: kéo dài thời gian hiển thị
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const data = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const p = (y0 + y) * w + x0 + x;
      data[y * bw + x] = idx[p] === prev[p] ? 255 : idx[p];
    }
    this.flush();
    this.pending = { x: x0, y: y0, w: bw, h: bh, data, delay: delayCs };
    this.prev = idx;
  }

  flush() {
    const f = this.pending;
    if (!f) return;
    const d = Math.max(2, Math.min(65535, Math.round(f.delay)));
    const hasT = !f.first;
    this.parts.push(new Uint8Array([0x21, 0xf9, 4, (1 << 2) | (hasT ? 1 : 0), d & 255, d >> 8, 255, 0]));
    this.parts.push(new Uint8Array([0x2c, f.x & 255, f.x >> 8, f.y & 255, f.y >> 8, f.w & 255, f.w >> 8, f.h & 255, f.h >> 8, 0]));
    this.parts.push(new Uint8Array([8]));
    this.parts.push(lzw(f.data));
    this.pending = null;
  }

  finish() {
    this.flush();
    this.parts.push(new Uint8Array([0x3b]));
    return new Blob(this.parts, { type: 'image/gif' });
  }
}

/** LZW kiểu GIF (mã khởi đầu 8 bit), trả về chuỗi các sub-block đã đóng gói + block kết thúc */
function lzw(data) {
  const minCode = 8, clear = 256, eoi = 257;
  const out = [];
  let buf = [], cur = 0, bits = 0;
  const emit = (code, size) => {
    cur |= code << bits; bits += size;
    while (bits >= 8) { buf.push(cur & 255); cur >>= 8; bits -= 8; }
  };
  let size = minCode + 1, next = 258;
  const dict = new Map();
  emit(clear, size);
  let prefix = data[0];
  for (let i = 1; i < data.length; i++) {
    const c = data[i];
    const key = (prefix << 8) | c;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix, size);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << size) && size < 12) size++;
    } else { emit(clear, size); dict.clear(); size = minCode + 1; next = 258; }
    prefix = c;
  }
  emit(prefix, size);
  emit(eoi, size);
  if (bits > 0) buf.push(cur & 255);
  for (let i = 0; i < buf.length; i += 255) { const n = Math.min(255, buf.length - i); out.push(n, ...buf.slice(i, i + n)); }
  out.push(0);
  return new Uint8Array(out);
}
