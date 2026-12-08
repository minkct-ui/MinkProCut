// Chỉnh video bằng văn bản: bỏ một dòng phụ đề = cắt đúng đoạn thời gian đó khỏi mọi track rồi dồn lại
import { state, commit, toast, select } from '../core/store.js';
import { clipEnd, sortTrack } from '../core/model.js';
import { splitAt, removeEmptyTracks } from '../core/actions.js';

const EPS = 1e-3;

/** Gộp các khoảng [a,b] chồng / sát nhau, bỏ khoảng quá ngắn */
export function mergeRanges(ranges, minLen = 0.02) {
  const r = ranges.filter(([a, b]) => b - a >= minLen).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const x of r) {
    const l = out[out.length - 1];
    if (l && x[0] <= l[1] + EPS) l[1] = Math.max(l[1], x[1]); else out.push(x);
  }
  return out;
}

/**
 * Cắt các khoảng thời gian (giây trên timeline) khỏi mọi track không khoá và dồn phần sau lại.
 * Clip nằm giữa khoảng cắt bị tách rồi bỏ phần trong khoảng; clip nằm trọn trong khoảng bị xoá.
 * Trả về tổng số giây đã cắt. Không tự commit khi opts.noCommit.
 */
export function rippleCutRanges(ranges, opts = {}) {
  const P = state.project;
  const rs = mergeRanges(ranges);
  if (!rs.length) return 0;
  const gmap = new Map();
  for (const track of P.tracks) {
    if (track.locked) continue;
    // 1) tách tại mọi biên khoảng cắt (từ phải sang trái để các mốc còn đúng)
    for (const [a, b] of [...rs].reverse()) {
      for (const t of [b, a]) {
        for (const clip of [...track.clips]) if (t > clip.start + EPS && t < clipEnd(clip) - EPS) splitAt(clip, track, t, gmap);
      }
    }
    // 2) bỏ clip nằm trong khoảng cắt, dồn clip phía sau
    const shift = (t) => { let s = 0; for (const [a, b] of rs) { if (t >= b - EPS) s += b - a; else break; } return s; };
    const kept = [];
    for (const c of track.clips) {
      const s = c.start, e = clipEnd(c);
      const inside = rs.some(([a, b]) => s >= a - EPS && e <= b + EPS);
      if (inside) continue;
      c.start = Math.max(0, s - shift(s + EPS));
      kept.push(c);
    }
    track.clips = kept;
    sortTrack(track);
  }
  // marker nằm trong khoảng cắt bị bỏ, marker phía sau dồn lại
  if (Array.isArray(P.markers)) {
    P.markers = P.markers.filter((m) => !rs.some(([a, b]) => m.time >= a - EPS && m.time < b - EPS));
    for (const m of P.markers) { let s = 0; for (const [a, b] of rs) { if (m.time >= b - EPS) s += b - a; else break; } m.time = Math.max(0, m.time - s); }
  }
  removeEmptyTracks();
  const total = rs.reduce((n, [a, b]) => n + (b - a), 0);
  if (!opts.noCommit) commit('Cắt theo văn bản');
  return total;
}

/** Danh sách dòng phụ đề (clip chữ) theo thứ tự thời gian, dùng cho giao diện chỉnh bằng văn bản */
export function captionLines() {
  const P = state.project;
  const out = [];
  for (const t of P.tracks) for (const c of t.clips) {
    if (c.type !== 'text' || t.kind === 'audio') continue;
    if (c.source !== 'whisper' && c.name !== 'Phụ đề' && t.name !== 'Phụ đề') continue;
    out.push({ id: c.id, text: c.text || '', start: c.start, end: clipEnd(c) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Xoá các dòng phụ đề (theo id) cùng đoạn hình / tiếng tương ứng */
export function deleteCaptionLines(ids) {
  const lines = captionLines().filter((l) => ids.includes(l.id));
  if (!lines.length) return 0;
  // phụ đề liền nhau: nối khoảng trống ngắn giữa hai dòng bị xoá để không còn mẩu lặng cụt
  const sorted = lines.sort((a, b) => a.start - b.start);
  const ranges = sorted.map((l) => [l.start, l.end]);
  for (let i = 0; i < ranges.length - 1; i++) if (ranges[i + 1][0] - ranges[i][1] < 0.3) ranges[i][1] = ranges[i + 1][0];
  const sec = rippleCutRanges(ranges);
  select([]);
  toast(`Đã cắt ${lines.length} dòng · ${sec.toFixed(1)} giây`, 'ok');
  return sec;
}

const FILLER = /^(?:[\s.,!?…-]*(?:ừm+|ừ+|ờ+|ớ+|ơ+|à+|ạ|ha+|hm+|hừm+|ừmm*|uh+|um+|er+|ah+|erm|like|you know|kiểu như|thì là|tức là|nói chung là|cái này)[\s.,!?…-]*)+$/i;
/**
 * Gợi ý dòng nên bỏ: toàn từ đệm ("ừm, à, ờ, uh…") và dòng lặp y hệt dòng liền trước (nói lại).
 * Trả về mảng id.
 */
export function suggestRemovable(lines) {
  const ids = [];
  let prev = '';
  for (const l of lines) {
    const t = (l.text || '').replace(/\s+/g, ' ').trim();
    const norm = t.toLowerCase().replace(/[.,!?…]/g, '').trim();
    if (!norm || FILLER.test(t) || (norm === prev && norm.length > 2)) ids.push(l.id);
    prev = norm;
  }
  return ids;
}
