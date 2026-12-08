// Khớp màu giữa các clip: chuyển thống kê màu (trung bình + độ lệch chuẩn từng kênh RGB, kiểu Reinhard) của clip đích về clip mẫu,
// kết quả ghi thành đường cong màu R/G/B của clip đích nên chỉnh tiếp được trong Inspector.
import { state, commit, toast } from '../core/store.js';
import { findClip } from '../core/model.js';
import { runtime } from '../media/library.js';
import { defaultCurves } from '../core/curves.js';

/** Trung bình / độ lệch chuẩn từng kênh (0..1) của dữ liệu RGBA; bỏ điểm gần trong suốt */
export function rgbStats(data) {
  const n = [0, 0, 0], s = [0, 0, 0], q = [0, 0, 0];
  let cnt = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    cnt++;
    for (let c = 0; c < 3; c++) { const v = data[i + c] / 255; s[c] += v; q[c] += v * v; }
  }
  if (!cnt) return null;
  return { mean: s.map((x) => x / cnt), std: q.map((x, c) => Math.sqrt(Math.max(0, x / cnt - (s[c] / cnt) ** 2))) };
}

/** Đường cong R/G/B đưa thống kê `from` về `to`: y = gain·x + offset (gain bị chặn 0,5–2 để khỏi bệt màu) */
export function matchCurves(from, to, steps = 5) {
  const cv = defaultCurves();
  const names = ['r', 'g', 'b'];
  for (let c = 0; c < 3; c++) {
    const gain = Math.min(2, Math.max(0.5, (to.std[c] + 0.02) / (from.std[c] + 0.02))); // +0,02: ảnh gần một màu thì chỉ dịch trung bình, không phóng đại
    const off = to.mean[c] - from.mean[c] * gain;
    cv[names[c]] = Array.from({ length: steps }, (_, i) => { const x = i / (steps - 1); return [x, Math.min(1, Math.max(0, gain * x + off))]; });
  }
  return cv;
}

/** Lấy một khung đại diện của clip (ảnh, hoặc khung xem nhanh gần điểm vào nhất của video) về canvas nhỏ */
function sampleClip(clip) {
  const rt = runtime.get(clip.mediaId);
  let src = null;
  if (clip.type === 'image') src = rt?.img;
  else if (clip.type === 'video' && rt?.thumbs?.length) {
    src = rt.thumbs.reduce((b, t) => (Math.abs(t.t - (clip.in || 0)) < Math.abs(b.t - (clip.in || 0)) ? t : b)).img;
  }
  if (!src) return null;
  const W = 96, H = 54, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, W, H);
  return rgbStats(g.getImageData(0, 0, W, H).data);
}

/** Khớp màu clip đích theo clip mẫu */
export function matchClipColor(refId, targetId) {
  const a = findClip(state.project, refId), b = findClip(state.project, targetId);
  if (!a || !b) return;
  const ra = sampleClip(a.clip), rb = sampleClip(b.clip);
  if (!ra || !rb) return toast('Chưa lấy được khung hình của clip (video cần tải xong ảnh xem nhanh, hoặc dùng clip ảnh / video)', 'warn');
  b.clip.adjust.curves = matchCurves(rb, ra);
  commit('Khớp màu theo clip mẫu');
  toast('Đã khớp màu: xem đường cong R / G / B ở tab Màu của clip đích, kéo chỉnh nếu chưa ưng', 'ok');
}
