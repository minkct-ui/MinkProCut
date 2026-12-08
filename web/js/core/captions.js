// Thao tác trên phụ đề / dòng chữ (kiểu CapCut): Enter = tách dòng tại con trỏ, Ctrl+Enter = gộp với dòng kế.
import { state, commit, select, toast } from './store.js';
import { findClip, clipEnd, sortTrack } from './model.js';
import { splitAt } from './actions.js';
import { captionWords } from '../tools/textedit.js';

/** Là clip phụ đề (do nhận dạng giọng nói / nhập SRT tạo) — chỉ loại này Enter mới tách dòng, chữ tiêu đề thường vẫn xuống dòng bình thường */
export const isCaption = (clip, track) => clip.type === 'text' && (clip.source === 'whisper' || clip.name === 'Phụ đề' || track?.name === 'Phụ đề');

const tokens = (s) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Tách một clip chữ thành hai dòng tại ký tự `idx` của văn bản. Thời điểm cắt: ranh giới từ nếu có mốc từng từ (nhận dạng giọng nói), không thì theo tỉ lệ số ký tự.
 * Trả về clip bên phải (mới) hoặc null.
 */
export function splitCaption(clipId, idx) {
  const f = findClip(state.project, clipId);
  if (!f || f.clip.type !== 'text') return null;
  if (f.track.locked) { toast('Track đang khoá', 'warn'); return null; }
  const c = f.clip, text = c.text || '';
  const L = text.slice(0, idx).trim(), R = text.slice(idx).trim();
  if (!L || !R) { toast('Đặt con trỏ giữa hai phần chữ để tách dòng', 'warn'); return null; }
  let t;
  const ws = captionWords(c), nL = tokens(L).length;
  if (ws.length && ws.length === tokens(text).length && nL >= 1 && nL < ws.length) t = (ws[nL - 1].end + ws[nL].start) / 2;
  else t = c.start + (c.duration * L.length) / (L.length + R.length);
  const pad = Math.min(0.05, c.duration / 4);
  t = Math.max(c.start + pad, Math.min(clipEnd(c) - pad, t));
  const right = splitAt(c, f.track, t);
  if (!right) { toast('Dòng quá ngắn để tách', 'warn'); return null; }
  c.text = L; right.text = R;
  commit('Tách dòng phụ đề');
  select([right.id]);
  return right;
}

/** Gộp các clip chữ đang chọn (cùng track) thành một dòng; chỉ chọn một dòng thì gộp với dòng liền sau nó (dòng cuối: với dòng liền trước). Trả về clip gộp hoặc null. */
export function mergeCaptions() {
  const p = state.project;
  let items = state.selection.map((id) => findClip(p, id)).filter((f) => f && f.clip.type === 'text');
  if (!items.length) { toast('Chọn các dòng chữ / phụ đề cần gộp', 'warn'); return null; }
  const track = items[0].track;
  if (track.locked) { toast('Track đang khoá', 'warn'); return null; }
  if (items.some((f) => f.track !== track)) { toast('Các dòng cần gộp phải nằm cùng một track', 'warn'); return null; }
  sortTrack(track);
  if (items.length === 1) {
    const i = track.clips.indexOf(items[0].clip), nx = track.clips.slice(i + 1).find((c) => c.type === 'text'), pv = track.clips.slice(0, i).reverse().find((c) => c.type === 'text');
    const other = nx || pv; // gộp với dòng sau; dòng cuối thì gộp với dòng trước
    if (!other) { toast('Không có dòng chữ liền kề để gộp', 'warn'); return null; }
    items = [items[0], { clip: other, track }];
  }
  const cl = items.map((f) => f.clip).sort((a, b) => a.start - b.start);
  const first = cl[0];
  const end = Math.max(...cl.map(clipEnd));
  const words = cl.flatMap((c) => captionWords(c).map((w) => ({ text: w.text, start: w.start, end: w.end })));
  first.text = cl.map((c) => (c.text || '').trim()).filter(Boolean).join(' ');
  first.duration = end - first.start;
  if (words.length) { first.words = words; first.wordsBase = first.start; }
  const gone = new Set(cl.slice(1));
  track.clips = track.clips.filter((c) => !gone.has(c));
  commit('Gộp dòng phụ đề');
  select([first.id]);
  toast(`Đã gộp ${cl.length} dòng`, 'ok');
  return first;
}
