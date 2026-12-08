// Mẫu dự án: lưu "khung" của dự án (chữ, nhãn dán, hình vẽ, lớp điều chỉnh, hiệu ứng, bố cục track…) để dùng lại.
// Clip video / âm thanh và ảnh người dùng nhập KHÔNG nằm trong mẫu (nặng và là nội dung riêng của từng video);
// mẫu chỉ giữ media do chương trình tạo (hình vẽ, nhãn dán, nền màu).
import { state } from '../core/store.js';
import { createProject, createTrack } from '../core/model.js';
import { deepClone, uid } from '../core/util.js';
import { dbGet, dbPut, dbDel } from '../core/db.js';

const KEY = 'templates';
const keepMedia = (m) => m && m.type === 'image' && ['shape', 'sticker', 'color'].includes(m.generated);

export async function listTemplates() { return (await dbGet('kv', KEY)) || []; }

/** Lưu dự án hiện tại thành mẫu. Trả về { id, name, clips, dropped } */
export async function saveTemplate(name) {
  const p = deepClone(state.project);
  let dropped = 0;
  for (const t of p.tracks) {
    t.clips = t.clips.filter((c) => {
      const ok = c.type === 'text' || c.type === 'adjust' || (c.type === 'image' && keepMedia(p.media[c.mediaId])) || c.type === 'compound';
      if (!ok) dropped++;
      return ok;
    });
  }
  // track rỗng (không đánh dấu keep) bỏ đi; luôn còn ít nhất track hình + track tiếng
  p.tracks = p.tracks.filter((t) => t.clips.length || t.keep || t.name === 'Video chính' || t.kind === 'audio');
  if (!p.tracks.some((t) => t.kind === 'visual')) p.tracks.unshift(createTrack('visual', 'Video chính'));
  if (!p.tracks.some((t) => t.kind === 'audio')) p.tracks.push(createTrack('audio', 'Âm thanh'));
  const used = new Set();
  for (const t of p.tracks) for (const c of t.clips) { if (c.mediaId) used.add(c.mediaId); for (const it of c.inner?.tracks || []) for (const ic of it.clips) if (ic.mediaId) used.add(ic.mediaId); }
  const media = {};
  const id = uid('tpl');
  for (const mid of used) {
    const m = p.media[mid];
    if (!m) continue;
    const blob = await dbGet('blobs', mid);
    if (!blob) continue;
    media[mid] = m;
    await dbPut('blobs', `${id}:${mid}`, blob);
  }
  p.media = media;
  p.markers = []; p.inPoint = null; p.outPoint = null;
  const entry = { id, name: name || 'Mẫu mới', created: Date.now(), width: p.width, height: p.height, fps: p.fps, clips: p.tracks.reduce((n, t) => n + t.clips.length, 0), project: p, mediaIds: Object.keys(media) };
  await dbPut('kv', KEY, [...(await listTemplates()), entry]);
  return { id, name: entry.name, clips: entry.clips, dropped };
}

export async function deleteTemplate(id) {
  const all = await listTemplates();
  const t = all.find((x) => x.id === id);
  if (!t) return;
  for (const mid of t.mediaIds || []) await dbDel('blobs', `${id}:${mid}`);
  await dbPut('kv', KEY, all.filter((x) => x.id !== id));
}

/** Tạo dự án mới từ mẫu: sao media sang id mới (dự án không dùng chung blob với mẫu) */
export async function instantiateTemplate(id) {
  const t = (await listTemplates()).find((x) => x.id === id);
  if (!t) throw new Error('Không tìm thấy mẫu');
  const p = deepClone(t.project);
  const base = createProject({ width: p.width, height: p.height, fps: p.fps });
  p.id = base.id; p.name = t.name;
  const map = {};
  const media = {};
  for (const mid of t.mediaIds || []) {
    const blob = await dbGet('blobs', `${id}:${mid}`);
    if (!blob) continue;
    const nid = uid('med');
    map[mid] = nid;
    media[nid] = { ...p.media[mid], id: nid };
    await dbPut('blobs', nid, blob);
  }
  p.media = media;
  const fix = (c) => { if (c.mediaId) c.mediaId = map[c.mediaId] || c.mediaId; for (const it of c.inner?.tracks || []) for (const ic of it.clips) fix(ic); };
  for (const tr of p.tracks) for (const c of tr.clips) fix(c);
  return p;
}
