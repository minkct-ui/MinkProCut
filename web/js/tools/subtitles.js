// Phụ đề SRT/VTT và chương YouTube
import { fmtSrtTime, fmtTime } from '../core/util.js';
import { clipEnd } from '../core/model.js';

function parseTime(s) {
  const m = s.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/);
  if (!m) return NaN;
  return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000;
}

export function parseSRT(text) {
  const out = [];
  const blocks = text.replace(/\r/g, '').replace(/^WEBVTT.*\n/, '').split(/\n\s*\n/);
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    const start = parseTime(a), end = parseTime(z);
    const txt = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (isFinite(start) && isFinite(end) && txt) out.push({ start, end, text: txt });
  }
  return out;
}

function textClips(project) {
  const clips = [];
  for (const t of project.tracks) if (t.kind === 'visual' && !t.hidden) for (const c of t.clips) if (c.type === 'text' && c.text?.trim() && !c.sticker) clips.push(c);
  return clips.sort((a, b) => a.start - b.start);
}

export function toSRT(project) {
  return textClips(project).map((c, i) => `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(clipEnd(c))}\n${c.text}\n`).join('\n');
}

export function toVTT(project) {
  return 'WEBVTT\n\n' + textClips(project).map((c) => `${fmtSrtTime(c.start, '.')} --> ${fmtSrtTime(clipEnd(c), '.')}\n${c.text}\n`).join('\n');
}

/** Chương YouTube từ các điểm đánh dấu (marker) */
export function toChapters(project) {
  const ms = [...project.markers].sort((a, b) => a.time - b.time);
  if (!ms.length || ms[0].time > 0.5) ms.unshift({ time: 0, label: 'Mở đầu' });
  return ms.map((m) => `${fmtTime(m.time, 30, false)} ${m.label || 'Chương'}`).join('\n');
}
