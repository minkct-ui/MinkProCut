// Dịch phụ đề sang ngôn ngữ khác ngay trên máy (OPUS-MT). Không có cặp trực tiếp thì dịch qua tiếng Anh.
import { state, commit } from '../core/store.js';
import { createTrack, cloneClip } from '../core/model.js';
import { captionLines } from './textedit.js';
import { findClip } from '../core/model.js';

export const TRANSLATE_LANGS = { vi: 'Tiếng Việt', en: 'English', zh: '中文', ja: '日本語', fr: 'Français', de: 'Deutsch', es: 'Español', ru: 'Русский', id: 'Bahasa Indonesia', ko: '한국어 (chỉ làm nguồn)', th: 'ไทย (chỉ làm nguồn)' };
const NO_TARGET = new Set(['ko', 'th']); // chưa có mô hình en→ko / en→th đã chuyển ONNX

/** Danh sách mô hình cần chạy để dịch from → to: [{model, from, to}] (qua tiếng Anh nếu cần) */
export function translationPlan(from, to) {
  if (from === to) return [];
  if (NO_TARGET.has(to)) throw new Error('Chưa hỗ trợ dịch ra ' + TRANSLATE_LANGS[to]);
  const toEn = (x) => `Xenova/opus-mt-${x === 'ja' ? 'ja' : x}-en`;
  const fromEn = (x) => `Xenova/opus-mt-en-${x === 'ja' ? 'jap' : x}`;
  const plan = [];
  if (from !== 'en') plan.push({ model: toEn(from), from, to: 'en' });
  if (to !== 'en') plan.push({ model: fromEn(to), from: 'en', to });
  return plan;
}

let worker = null, seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./translate-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') { if (m.id == null) for (const w of waiting.values()) w.onProgress?.(m); else waiting.get(m.id)?.onProgress?.(m); return; }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.type === 'error') w.reject(new Error(m.message)); else w.resolve(m);
  };
  worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Worker dịch lỗi')); waiting.clear(); worker = null; };
  return worker;
}
export function stopTranslate() { worker?.terminate(); worker = null; for (const w of waiting.values()) w.reject(new DOMException('Đã huỷ', 'AbortError')); waiting.clear(); }

/** Dịch mảng chuỗi (giữ nguyên xuống dòng) theo kế hoạch */
export async function translateTexts(texts, from, to, { onProgress } = {}) {
  const plan = translationPlan(from, to);
  let cur = texts;
  for (const [i, step] of plan.entries()) {
    // dịch từng dòng (mỗi dòng phụ đề là một câu ngắn); dòng nhiều hàng → gộp một dòng cho dịch trơn câu
    const flat = cur.map((t) => t.replace(/\s*\n\s*/g, ' ').trim());
    const res = await new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, { resolve, reject, onProgress: (m) => onProgress?.({ ...m, step: i, steps: plan.length }) });
      getWorker().postMessage({ type: 'run', id, model: step.model, texts: flat.map((t) => t || ' ') });
    });
    cur = res.texts.map((t, k) => (flat[k] ? t : ''));
  }
  return cur;
}

/**
 * Dịch các dòng phụ đề hiện có sang `to`. mode 'new': tạo track phụ đề mới đặt trên track cũ (giữ bản gốc);
 * mode 'replace': thay chữ ngay trên các clip phụ đề.
 */
export async function translateSubtitles({ from, to, mode = 'new', onProgress } = {}) {
  const lines = captionLines();
  if (!lines.length) throw new Error('Chưa có phụ đề để dịch (tạo phụ đề tự động hoặc nhập SRT trước)');
  const out = await translateTexts(lines.map((l) => l.text), from, to, { onProgress });
  const P = state.project;
  if (mode === 'replace') {
    lines.forEach((l, i) => { const f = findClip(P, l.id); if (f && out[i]) f.clip.text = out[i]; });
    commit('Dịch phụ đề');
    return { count: lines.length, mode };
  }
  const tr = createTrack('visual', `Phụ đề (${to})`);
  tr.keep = true;
  const srcTrack = P.tracks.find((t) => t.clips.some((c) => c.id === lines[0].id));
  P.tracks.splice(Math.max(0, P.tracks.indexOf(srcTrack)), 0, tr);
  lines.forEach((l, i) => {
    const f = findClip(P, l.id);
    if (!f || !out[i]) return;
    const c = cloneClip(f.clip);
    c.text = out[i];
    c.name = `Phụ đề (${to})`;
    c.source = 'translate';
    tr.clips.push(c);
  });
  commit('Dịch phụ đề');
  return { count: tr.clips.length, mode };
}
