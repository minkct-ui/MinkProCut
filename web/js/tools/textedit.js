// Chỉnh video bằng văn bản: bỏ một dòng phụ đề = cắt đúng đoạn thời gian đó khỏi mọi track rồi dồn lại
import { state, commit, toast, select } from '../core/store.js';
import { clipEnd, sortTrack, findClip } from '../core/model.js';
import { cloneClip } from '../core/model.js';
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
    const words = captionWords(c);
    out.push({ id: c.id, text: c.text || '', start: c.start, end: clipEnd(c), words: words.length ? words : null });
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

const joinWords = (ws) => ws.map((w) => w.text).join(' ').replace(/\s+([,.!?;:…])/g, '$1');

/** Từng từ (mốc tuyệt đối trên timeline) nằm trong khoảng của dòng phụ đề; i = vị trí trong clip.words */
export function captionWords(clip) {
  if (!clip.words?.length) return [];
  const off = clip.start - (clip.wordsBase ?? clip.start);
  const e = clipEnd(clip);
  return clip.words.map((w, i) => ({ i, text: w.text, start: w.start + off, end: w.end + off }))
    .filter((w) => { const m = (w.start + w.end) / 2; return m >= clip.start - EPS && m < e + EPS; });
}

const FILLER_WORD = /^[\s.,!?…-]*(?:ừm+|ừ+|ờ+|ớ+|ơ+|à+|hm+|hừm+|uh+|um+|er+|erm|ah+)[\s.,!?…-]*$/i;
/** Gợi ý từ đệm ở mức từng từ: trả về Map<idDòng, Set<i>> */
export function suggestFillerWords(lines) {
  const m = new Map();
  for (const l of lines) for (const w of l.words || []) if (FILLER_WORD.test(w.text)) (m.get(l.id) || m.set(l.id, new Set()).get(l.id)).add(w.i);
  return m;
}

/**
 * Cắt theo dòng và / hoặc theo từng từ trong một lần (một bước hoàn tác).
 *  ids   : id dòng phụ đề bỏ cả dòng
 *  words : Map<idDòng, Set<i>> các từ bỏ (i = vị trí trong clip.words)
 * Dòng bị bỏ một phần được tách thành các mảnh chứa phần chữ còn lại; đoạn hình + tiếng của các từ bị bỏ bị cắt khỏi mọi track rồi dồn lại.
 */
export function cutCaptions({ ids = [], words = new Map() } = {}) {
  const P = state.project;
  const ranges = [];
  let nLines = 0, nWords = 0;
  for (const l of captionLines().filter((x) => ids.includes(x.id))) { ranges.push([l.start, l.end]); nLines++; }
  for (const [id, set] of words) {
    if (!set?.size || ids.includes(id)) continue;
    const f = findClip(P, id); if (!f) continue;
    const { clip, track } = f;
    const ws = captionWords(clip);
    // các đoạn từ bị bỏ liên tiếp → khoảng cắt (nối khoảng lặng ngắn phía sau)
    const runs = [];
    for (let k = 0; k < ws.length; k++) {
      if (!set.has(ws[k].i)) continue;
      nWords++;
      let a = ws[k].start, b = ws[k].end;
      while (k + 1 < ws.length && set.has(ws[k + 1].i)) { k++; nWords++; b = ws[k].end; }
      const next = ws[k + 1];
      if (next && next.start - b < 0.3) b = next.start;
      runs.push([a, b]);
    }
    if (!runs.length) continue;
    ranges.push(...runs);
    // mảnh còn lại = khoảng của clip trừ các đoạn cắt
    const pieces = [];
    let cur = clip.start;
    for (const [a, b] of runs) { if (a - cur > 0.02) pieces.push([cur, a]); cur = Math.max(cur, b); }
    if (clipEnd(clip) - cur > 0.02) pieces.push([cur, clipEnd(clip)]);
    const off = clip.start - (clip.wordsBase ?? clip.start);
    const mk = (s, e) => {
      const kept = ws.filter((w) => !set.has(w.i) && (w.start + w.end) / 2 >= s - EPS && (w.start + w.end) / 2 < e + EPS);
      return kept.length ? { s, e, kept } : null;
    };
    const parts = pieces.map(([s, e]) => mk(s, e)).filter(Boolean);
    const all = clip.words;
    track.clips = track.clips.filter((c) => c !== clip);
    for (const p of parts) {
      const c = cloneClip(clip);
      c.start = p.s; c.duration = p.e - p.s; c.text = joinWords(p.kept);
      c.words = p.kept.map((w) => all[w.i]);
      c.wordsBase = c.start - off; // mốc tuyệt đối = w.start + (start - wordsBase) → giữ nguyên độ lệch cũ
      track.clips.push(c);
    }
    sortTrack(track);
  }
  const sec = rippleCutRanges(ranges, { noCommit: true });
  select([]);
  commit('Cắt theo văn bản');
  return { sec, nLines, nWords };
}
