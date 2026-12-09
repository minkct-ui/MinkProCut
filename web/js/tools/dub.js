// Lồng tiếng tự động một nút (Việt hoá video nước ngoài): Whisper nhận dạng lời gốc → dịch sang tiếng Việt (OPUS-MT, chạy trên máy)
// → Piper đọc từng câu → khớp thời lượng với câu gốc (đọc nhanh hơn bằng Piper nếu câu dịch dài hơn chỗ trống, không méo giọng) →
// một clip giọng mới trên track “Lồng tiếng” + phụ đề tiếng Việt; tiếng gốc: hạ nhỏ / tắt / giữ nhạc nền (tách giọng bằng Demucs).
// Mọi bước chạy trên máy; lần đầu cần mạng để tải mô hình Whisper / dịch / giọng (sau đó dùng offline).
import { state, commit } from '../core/store.js';
import { findClip, liveClip, srcRange, timelineTime, clipEnd, createClip, createTrack, audioTracks, visualTracks, isFree } from '../core/model.js';
import { placeClip, addTextClip } from '../core/actions.js';
import { addMedia, floatToWav } from '../media/library.js';

/** Các bộ máy (thay được khi kiểm thử): nhận dạng, dịch, đọc */
export const dubEngines = {
  transcribe: async (mediaId, a, b, o) => (await import('./transcribe.js')).transcribeRange(mediaId, a, b, o),
  translate: async (texts, from, to, o) => (await import('./translate.js')).translateTexts(texts, from, to, o),
  synthesize: async (text, o, p) => (await import('../tts/piper.js')).synthesize(text, o, p),
  normalize: async (text) => (await import('../tts/vi-normalize.js')).normalizeVietnamese(text),
  separate: async (clipId, o) => (await import('./demucs.js')).demucsSplit(clipId, o),
};

export const DUB_DEFAULTS = { from: 'en', voiceId: 'vi_VN-vais1000-medium', speed: 1, maxSpeedup: 1.6, original: 'lower', originalVolume: 0.15, subtitles: true, preset: 'subtitle' };

/** Gom từ (theo thời gian nguồn) thành câu để dịch + đọc: ngắt ở dấu câu hoặc khoảng lặng; câu không quá maxSec giây */
export function sentencesOf(words, { maxGap = 0.7, maxSec = 9, maxChars = 160 } = {}) {
  const out = []; let cur = null;
  const flush = () => { if (cur?.parts.length) out.push({ start: cur.start, end: cur.end, text: cur.parts.join(' ').replace(/\s+([,.!?;:…])/g, '$1').trim() }); cur = null; };
  for (const w of words) {
    const t = String(w.text || '').trim(); if (!t) continue;
    if (cur && (w.start - cur.end > maxGap || w.end - cur.start > maxSec || cur.parts.join(' ').length + t.length > maxChars)) flush();
    if (!cur) cur = { start: w.start, end: w.end, parts: [] };
    cur.parts.push(t); cur.end = Math.max(cur.end, w.end);
    if (/[.!?…。！？]$/.test(t)) flush();
  }
  flush();
  return out;
}

/**
 * Xếp lịch đọc: mỗi câu bắt đầu đúng lúc câu gốc bắt đầu; chỗ trống = tới câu kế (hoặc hết clip). Câu dịch dài hơn chỗ trống → đọc nhanh hơn
 * (tối đa maxSpeedup); vẫn dài → lùi câu sau (không chồng tiếng). items: [{ start, slot, dur }] (dur = thời lượng đọc ở tốc độ thường)
 * → [{ start, speed, dur (sau khi tăng tốc) }]
 */
export function scheduleDub(items, { maxSpeedup = 1.6, gap = 0.08 } = {}) {
  const out = []; let free = -Infinity;
  for (const it of items) {
    const start = Math.max(it.start, free + gap);
    const room = Math.max(0.2, it.start + it.slot - start);
    const speed = Math.min(maxSpeedup, Math.max(1, it.dur / room));
    const dur = it.dur / speed;
    out.push({ start, speed, dur });
    free = start + dur;
  }
  return out;
}

function namedTrack(kind, name, top) {
  const p = state.project;
  let tr = (kind === 'audio' ? audioTracks(p) : visualTracks(p)).find((t) => t.name === name);
  if (!tr) {
    tr = createTrack(kind, name); tr.keep = true;
    if (kind === 'audio') p.tracks.splice(p.tracks.indexOf(audioTracks(p)[0]), 0, tr);
    else if (top) p.tracks.unshift(tr); else p.tracks.push(tr);
  }
  return tr;
}

/**
 * Lồng tiếng cho clip video / âm thanh `clipId`. opts: DUB_DEFAULTS + { onProgress(frac, text), signal, sttModel }
 * original: 'lower' (hạ còn originalVolume) | 'mute' (tắt) | 'music' (tách bằng Demucs, giữ nhạc nền, tắt giọng gốc) | 'keep'
 * → { sentences, speedups (số câu phải đọc nhanh), maxSpeed, voiceClipId, subtitleCount }
 */
export async function autoDub(clipId, opts = {}) {
  const o = { ...DUB_DEFAULTS, ...opts }, prog = o.onProgress || (() => {});
  const abort = () => { if (o.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError'); };
  const f = findClip(state.project, clipId);
  if (!f) throw new Error('Không tìm thấy clip');
  const { clip } = f, meta = state.project.media[clip.mediaId];
  if (!meta || (clip.type !== 'video' && clip.type !== 'audio')) throw new Error('Chọn một clip video hoặc âm thanh có lời nói');
  if (meta.hasAudio === false || meta.noAudio) throw new Error('Clip này không có âm thanh');
  // 1. nhận dạng lời gốc
  const [a, b] = srcRange(clip);
  prog(0.02, 'Đang nhận dạng lời gốc (Whisper)…');
  const tr = await dubEngines.transcribe(clip.mediaId, a, b, {
    model: o.sttModel, language: o.from === 'auto' ? 'auto' : o.from, words: true, signal: o.signal,
    onProgress: (p) => prog(0.02 + 0.33 * Math.min(1, (p.doneSec || 0) / Math.max(0.01, p.totalSec || b - a)), 'Đang nhận dạng lời gốc (Whisper)…'),
  });
  abort();
  // về thời gian timeline (đúng cả clip đổi tốc độ / phát ngược)
  const words = tr.words.map((w) => { const s = timelineTime(clip, w.start), e = timelineTime(clip, w.end); return { text: w.text, start: Math.min(s, e), end: Math.max(s, e) }; })
    .filter((w) => w.end > clip.start - 1e-3 && w.start < clipEnd(clip) + 1e-3).sort((x, y) => x.start - y.start);
  const sents = sentencesOf(words);
  if (!sents.length) throw new Error('Không nghe ra lời nói trong clip này');
  // 2. dịch
  let vi = sents.map((s) => s.text);
  if (o.from !== 'vi') {
    if (o.from === 'auto') throw new Error('Hãy chọn ngôn ngữ gốc của video để dịch');
    prog(0.36, `Đang dịch ${sents.length} câu sang tiếng Việt…`);
    vi = await dubEngines.translate(vi, o.from, 'vi', { onProgress: () => prog(0.4, `Đang dịch ${sents.length} câu sang tiếng Việt…`) });
    abort();
  }
  // 3. đọc từng câu ở tốc độ thường, đo thời lượng
  const reads = [];
  for (let i = 0; i < sents.length; i++) {
    abort();
    prog(0.45 + 0.35 * (i / sents.length), `Đang đọc câu ${i + 1}/${sents.length}…`);
    const text = String(vi[i] || '').trim();
    if (!text) { reads.push(null); continue; }
    const r = await dubEngines.synthesize(await dubEngines.normalize(text), { voiceId: o.voiceId, speed: o.speed, speaker: o.speaker || 0 });
    reads.push({ ...r, text, dur: r.samples.length / r.sampleRate });
  }
  const end = clipEnd(clip);
  const idx = reads.map((r, i) => (r ? i : -1)).filter((i) => i >= 0);
  const items = idx.map((i, k) => ({ start: sents[i].start, slot: (k + 1 < idx.length ? sents[idx[k + 1]].start : Math.max(sents[i].end + 0.6, end)) - sents[i].start, dur: reads[i].dur }));
  const plan = scheduleDub(items, { maxSpeedup: o.maxSpeedup });
  // 4. câu phải đọc nhanh: đọc lại bằng Piper với tốc độ cao hơn (giữ cao độ tự nhiên)
  for (let k = 0; k < idx.length; k++) {
    if (plan[k].speed <= 1.02) continue;
    abort();
    prog(0.8 + 0.1 * (k / idx.length), `Đang khớp thời lượng câu ${idx[k] + 1}…`);
    const i = idx[k], r = await dubEngines.synthesize(await dubEngines.normalize(reads[i].text), { voiceId: o.voiceId, speed: o.speed * plan[k].speed, speaker: o.speaker || 0 });
    reads[i] = { ...reads[i], ...r, dur: r.samples.length / r.sampleRate };
    plan[k].dur = reads[i].dur;
  }
  // 5. ghép thành một file giọng, đặt đúng mốc
  const sr = reads[idx[0]].sampleRate, t0 = plan[0].start;
  const totalSec = Math.max(...plan.map((p) => p.start + p.dur)) - t0;
  const all = new Float32Array(Math.ceil(totalSec * sr) + 1);
  idx.forEach((i, k) => { const off = Math.round((plan[k].start - t0) * sr), s = reads[i].samples; all.set(s.subarray(0, Math.min(s.length, all.length - off)), off); });
  prog(0.92, 'Đang đặt giọng lồng tiếng lên timeline…');
  const name = `🌐 Lồng tiếng – ${(clip.name || meta.name || 'clip').replace(/^🌐 Lồng tiếng – /, '')}`;
  const m = await addMedia(floatToWav(all, sr), { type: 'audio', name: name + '.wav', generated: 'dub', role: 'voice' });
  abort();
  const vc = createClip('audio', { mediaId: m.id, name });
  vc.start = t0; vc.duration = m.duration || totalSec; vc.role = 'voice';
  const vt = namedTrack('audio', 'Lồng tiếng');
  placeClip(vc, isFree(vt, vc.start, vc.duration) ? vt : null);
  // 6. phụ đề tiếng Việt theo đúng lúc đọc
  let subs = 0;
  if (o.subtitles) {
    const st = namedTrack('visual', 'Phụ đề (vi)', true);
    idx.forEach((i, k) => {
      const tc = addTextClip(o.preset, { text: reads[i].text, start: plan[k].start, duration: Math.max(0.3, plan[k].dur), noCommit: true, track: st.id });
      tc.name = 'Phụ đề'; tc.source = 'dub'; subs++;
    });
  }
  // 7. tiếng gốc
  const lc = liveClip(state.project, clipId);
  if (o.original === 'lower') lc.volume = Math.min(lc.volume ?? 1, o.originalVolume);
  else if (o.original === 'mute') lc.muted = true;
  commit('Lồng tiếng tự động');
  if (o.original === 'music') {
    prog(0.95, 'Đang tách nhạc nền khỏi giọng gốc (Demucs)…');
    const before = new Set(state.project.tracks.flatMap((t) => t.clips.map((c) => c.id)));
    await dubEngines.separate(clipId, { signal: o.signal, stems: 2 });
    const voice = state.project.tracks.flatMap((t) => t.clips).find((c) => !before.has(c.id) && c.role === 'voice' && c.type === 'audio' && c.id !== vc.id);
    if (voice) { voice.muted = true; commit('Lồng tiếng: tắt giọng gốc, giữ nhạc nền'); }
  }
  prog(1, 'Xong');
  const sp = plan.map((p) => p.speed);
  return { sentences: idx.length, speedups: sp.filter((x) => x > 1.02).length, maxSpeed: Math.max(...sp), voiceClipId: vc.id, subtitleCount: subs };
}
