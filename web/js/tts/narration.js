// Giọng đọc → timeline: tổng hợp từng câu, ghép, tạo phụ đề đồng bộ chính xác; kịch bản → video
import { synthesize } from './piper.js';
import { normalizeVietnamese, splitSentences, chunkCaption } from './vi-normalize.js';
import { addMedia, floatToWav } from '../media/library.js';
import { state, commit, select } from '../core/store.js';
import { createClip, createTrack, audioTracks, visualTracks, mainTrack, isFree, clipEnd, setKeyframe } from '../core/model.js';
import { placeClip, addTextClip } from '../core/actions.js';

// có thể thay thế khi kiểm thử
export const ttsEngine = { synthesize };

/**
 * @returns {Promise<{meta, duration, captions:[{start,end,text}]}>}
 */
export async function synthesizeScript(text, opts, onProgress) {
  const sentences = splitSentences(text);
  if (!sentences.length) throw new Error('Chưa có nội dung để đọc');
  const parts = [];
  let sr = 22050, t = 0;
  const captions = [];
  const pause = opts.pause ?? 0.25;
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    onProgress?.({ label: `Đang đọc câu ${i + 1}/${sentences.length}…`, loaded: i, total: sentences.length });
    const spoken = opts.normalize !== false ? normalizeVietnamese(s) : s;
    if (!spoken.replace(/[\s\p{P}]/gu, '')) continue;
    const r = await ttsEngine.synthesize(spoken, opts, (p) => onProgress?.(p));
    sr = r.sampleRate;
    const dur = r.samples.length / sr;
    // chia phụ đề thành đoạn ngắn theo tỉ lệ số ký tự
    const chunks = chunkCaption(s, opts.maxWords || 8);
    const totalChars = chunks.reduce((n, c) => n + c.length, 0) || 1;
    let ct = t;
    for (const c of chunks) {
      const d = (dur * c.length) / totalChars;
      captions.push({ start: ct, end: ct + d, text: c });
      ct += d;
    }
    parts.push(r.samples);
    t += dur;
    if (i < sentences.length - 1 && pause > 0) { parts.push(new Float32Array(Math.round(pause * sr))); t += pause; }
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const wav = floatToWav(all, sr);
  const name = `🎙 ${text.trim().slice(0, 28)}${text.trim().length > 28 ? '…' : ''}`;
  const meta = await addMedia(wav, { type: 'audio', name, generated: 'tts', role: 'voice' });
  return { meta, duration: total / sr, captions };
}

function subtitleTrack() {
  const p = state.project;
  let tr = visualTracks(p).find((t) => t.name === 'Phụ đề');
  if (!tr) { tr = createTrack('visual', 'Phụ đề'); tr.keep = true; p.tracks.unshift(tr); }
  return tr;
}

function voiceTrack() {
  const p = state.project;
  let tr = audioTracks(p).find((t) => t.name === 'Giọng đọc');
  if (!tr) { tr = createTrack('audio', 'Giọng đọc'); tr.keep = true; p.tracks.splice(p.tracks.indexOf(audioTracks(p)[0]), 0, tr); }
  return tr;
}

export function placeNarration(res, opts, start) {
  const clip = createClip('audio', { mediaId: res.meta.id, name: res.meta.name });
  clip.start = start; clip.duration = res.meta.duration; clip.role = 'voice';
  const vt = voiceTrack();
  placeClip(clip, isFree(vt, start, clip.duration) ? vt : null);
  const ids = [clip.id];
  if (opts.subtitles) {
    const st = subtitleTrack();
    for (const c of res.captions) {
      const tc = addTextClip(opts.preset || 'subtitle', { text: c.text, start: start + c.start, duration: Math.max(0.2, c.end - c.start), noCommit: true, track: st.id });
      tc.name = 'Phụ đề';
      if (opts.animIn) tc.animIn = { type: opts.animIn, duration: 0.25 };
    }
  }
  return ids;
}

/** Kịch bản → video: mỗi đoạn văn thành một cảnh có hình nền, giọng đọc và phụ đề */
export async function scriptToVideo(script, opts, onProgress) {
  const p = state.project;
  const paras = script.replace(/\r/g, '').split(/\n\s*\n|\n(?=\S)/).map((s) => s.trim()).filter(Boolean);
  if (!paras.length) throw new Error('Kịch bản trống');
  const visuals = opts.mediaIds?.length ? opts.mediaIds : Object.values(p.media).filter((m) => m.type !== 'audio').map((m) => m.id);
  let t = opts.start ?? Math.max(0, ...mainTrack(p).clips.map(clipEnd), 0);
  const main = mainTrack(p);
  for (let i = 0; i < paras.length; i++) {
    onProgress?.({ label: `Cảnh ${i + 1}/${paras.length}`, loaded: i, total: paras.length });
    const res = await synthesizeScript(paras[i], opts, (x) => onProgress?.({ ...x, label: `Cảnh ${i + 1}/${paras.length} · ${x.label || ''}` }));
    const sceneDur = res.duration + (opts.gap ?? 0.4);
    placeNarration(res, opts, t);
    if (visuals.length) {
      const mid = visuals[i % visuals.length];
      const meta = p.media[mid];
      const c = createClip(meta.type, { mediaId: mid, name: meta.name });
      c.start = t; c.duration = meta.type === 'video' ? Math.min(sceneDur, meta.duration) : sceneDur;
      c.fit = 'cover';
      if (meta.type === 'image') {
        const zin = i % 2 === 0;
        setKeyframe(c, 'scale', 0, zin ? 1 : 1.15, 'linear'); setKeyframe(c, 'scale', c.duration, zin ? 1.15 : 1, 'linear');
      }
      if (i > 0 && opts.transition !== 'none') c.transitionIn = { type: opts.transition || 'fade', duration: 0.5 };
      placeClip(c, main);
    }
    t += sceneDur;
  }
  commit('Kịch bản → video');
  select([]);
  return t;
}
