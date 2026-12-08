// Tách cảnh tự động: phát hiện điểm chuyển cảnh (cắt cứng) trong video và cắt clip tại đó.
// Giải mã tuần tự một lần (WebCodecs) – chỉ đọc mặt phẳng độ sáng, so sánh lưới 32×18 + histogram
// giữa các khung liên tiếp với ngưỡng thích nghi (bỏ qua chuyển động nhanh, chớp sáng ngắn).
import { state, commit, toast, select } from '../core/store.js';
import { findClip, clipEnd, srcRange, timelineTime } from '../core/model.js';
import { splitAt } from '../core/actions.js';
import { runtime } from '../media/library.js';
import { openVideoSource, softwareDecodable } from '../media/decoder.js';

const GX = 32, GY = 18, BINS = 32;

/** Đặc trưng của khung: lưới độ sáng trung bình + histogram độ sáng */
async function features(frame, buf) {
  const vr = frame.visibleRect;
  const fmt = frame.format;
  const size = frame.allocationSize({ rect: vr });
  if (!buf.b || buf.b.length < size) buf.b = new Uint8Array(size);
  let layout, stride, off, step = 1;
  if (/^(I420|I420A|I422|I444|NV12)$/.test(fmt || '')) {
    layout = await frame.copyTo(buf.b, { rect: vr });
    ({ stride, offset: off } = layout[0]);
  } else { // RGB (hiếm): dùng kênh G làm độ sáng gần đúng
    const n = vr.width * vr.height * 4;
    if (buf.b.length < n) buf.b = new Uint8Array(n);
    layout = await frame.copyTo(buf.b, { rect: vr, format: 'RGBA' }).catch(() => null);
    if (!layout) return null;
    stride = layout[0].stride; off = layout[0].offset + 1; step = 4;
  }
  const W = vr.width, H = vr.height, b = buf.b;
  const grid = new Float32Array(GX * GY), hist = new Float32Array(BINS);
  const cw = W / GX, ch = H / GY;
  let n = 0;
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
    let s = 0, c = 0;
    const x0 = Math.floor(gx * cw), y0 = Math.floor(gy * ch);
    // lấy mẫu 4×4 điểm trong mỗi ô (đủ chính xác, rất nhanh)
    for (let j = 0; j < 4; j++) {
      const row = off + Math.min(H - 1, y0 + Math.floor(((j + 0.5) * ch) / 4)) * stride;
      for (let i = 0; i < 4; i++) {
        const v = b[row + Math.min(W - 1, x0 + Math.floor(((i + 0.5) * cw) / 4)) * step];
        s += v; c++; hist[v >> 3]++; n++;
      }
    }
    grid[gy * GX + gx] = s / c;
  }
  for (let i = 0; i < BINS; i++) hist[i] /= n;
  return { grid, hist };
}

function distance(a, b) {
  let dg = 0, dh = 0;
  for (let i = 0; i < a.grid.length; i++) dg += Math.abs(a.grid[i] - b.grid[i]);
  for (let i = 0; i < BINS; i++) dh += Math.abs(a.hist[i] - b.hist[i]);
  return 0.5 * (dg / a.grid.length / 255) * 100 + 0.5 * (dh / 2) * 100; // 0..100
}

/**
 * Trả về các thời điểm cắt cảnh (giây, theo thời gian của file) trong [from, to).
 * sensitivity: 0.5 (ít cảnh) … 2 (nhạy).
 */
/**
 * Giải mã tuần tự video trong [from, to) (theo giây của file) và gọi handle(frame) cho từng khung.
 * handle chịu trách nhiệm frame.close(). Trả về khi hết hoặc khi signal bị huỷ.
 */
export async function eachFrame(blob, { from = 0, to = Infinity, signal } = {}, handle) {
  const src = await openVideoSource(blob);
  if (!src) throw new Error('Định dạng video này chưa hỗ trợ phân tích nhanh (dùng MP4/MOV/WebM)');
  const sw = await softwareDecodable(src);
  let err = null, wake = null;
  const frames = [];
  const poke = () => { const w = wake; wake = null; w?.(); };
  const dec = new VideoDecoder({ output: (f) => { frames.push(f); poke(); }, error: (e) => { err = e; poke(); } });
  dec.addEventListener?.('dequeue', poke);
  dec.configure({ ...src.config, hardwareAcceleration: sw ? 'prefer-software' : 'no-preference' });
  const it = src.packets(from, 4 * 1048576);
  try {
    let eos = false;
    for (;;) {
      if (signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      if (err) throw err;
      if (frames.length) { await handle(frames.shift()); continue; }
      if (eos) break;
      if (dec.decodeQueueSize > 6) { await new Promise((r) => { wake = r; setTimeout(r, 100); }); continue; }
      const { value, done } = await it.next();
      if (done || value.pts > to + 1) { await dec.flush(); eos = true; continue; }
      dec.decode(new EncodedVideoChunk({ type: value.key ? 'key' : 'delta', timestamp: Math.round(value.pts * 1e6), data: value.data }));
    }
    while (frames.length) await handle(frames.shift());
  } finally {
    it.return?.();
    for (const f of frames) f.close();
    try { dec.close(); } catch {}
  }
}

export async function detectScenes(blob, { from = 0, to = Infinity, sensitivity = 1, minGap = 0.5, onProgress, signal } = {}) {
  const cuts = [];
  const scores = [];
  let prev = null, lastCut = from, nf = 0;
  const buf = {};
  const base = 12 / sensitivity;
  await eachFrame(blob, { from, to, signal }, async (f) => {
    const t = f.timestamp / 1e6;
    if (t < from - 1e-3 || t >= to) { f.close(); return; }
    const ft = await features(f, buf);
    f.close();
    if (!ft) return;
    if (prev) {
      const d = distance(prev, ft);
      // ngưỡng thích nghi: cao hơn hẳn mức thay đổi gần đây (chuyển động nhanh không bị tính là cắt cảnh)
      const recent = scores.slice(-12).sort((x, y) => x - y);
      const med = recent.length ? recent[recent.length >> 1] : 0;
      if (d > base && d > med * 3 + 4 && t - lastCut >= minGap) { cuts.push(t); lastCut = t; }
      scores.push(d);
    }
    prev = ft;
    if (onProgress && ++nf % 15 === 0) onProgress(Math.min(1, (t - from) / Math.max(0.1, Math.min(to, 1e6) - from)));
  });
  onProgress?.(1);
  return cuts;
}

/** Tách các clip video đã chọn tại mọi điểm chuyển cảnh (hoàn tác được bằng Ctrl+Z) */
export async function autoSplitScenes(ids, opts = {}) {
  const P = state.project;
  let total = 0;
  const newSel = [];
  for (const id of ids) {
    const f = findClip(P, id);
    if (!f || f.clip.type !== 'video') continue;
    const { clip, track } = f;
    const [a, b] = srcRange(clip);
    const cuts = await detectScenes(runtime.get(clip.mediaId)?.blob, { ...opts, from: a, to: b });
    let cur = clip;
    newSel.push(clip.id);
    for (const ts of cuts) {
      const t = timelineTime(clip, ts);
      // đặt điểm cắt đúng biên khung hình của dự án
      const fps = P.fps || 30;
      const tt = Math.round(t * fps) / fps;
      if (tt <= cur.start + 0.05 || tt >= clipEnd(cur) - 0.05) continue;
      const r = splitAt(cur, track, tt);
      if (r) { cur = r; total++; newSel.push(r.id); }
    }
  }
  if (total) { commit('Tách cảnh tự động'); select(newSel); toast(`Đã tách thành ${total + 1} cảnh`, 'ok'); }
  else toast('Không phát hiện điểm chuyển cảnh nào (thử tăng độ nhạy)', 'warn');
  return total;
}
