// “Video phủ của tôi”: người dùng tự nhập video / ảnh phủ (light leak, pháo hoa, hạt bụi… nền đen) tải từ nguồn họ tin cậy.
// Lưu trong trình duyệt (IndexedDB: kv 'overlay:list' + blobs 'ovl:<id>'), thêm vào timeline với chế độ hoà trộn Màn hình (Screen) để nền đen biến mất.
import { dbGet, dbPut, dbDel } from '../core/db.js';
import { uid } from '../core/util.js';
import { state, commit, select, toast } from '../core/store.js';
import { addMedia } from '../media/library.js';
import { addMediaClip } from '../core/actions.js';

const LIST = 'overlay:list';
export async function listOverlays() { return (await dbGet('kv', LIST)) || []; }

/** Ảnh nhỏ đại diện (khung đầu / giữa video) */
export async function poster(file, type) {
  const url = URL.createObjectURL(file);
  try {
    const c = document.createElement('canvas'); c.width = 192; c.height = 108; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 192, 108);
    let src, w, h, dur = 0;
    if (type === 'video') {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Không đọc được video')); setTimeout(() => rej(new Error('Hết thời gian đọc video')), 15000); });
      dur = isFinite(v.duration) ? v.duration : 0;
      v.currentTime = Math.min(1, dur / 3 || 0); await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); });
      src = v; w = v.videoWidth; h = v.videoHeight;
    } else { src = await createImageBitmap(file); w = src.width; h = src.height; }
    const k = Math.min(192 / w, 108 / h); g.drawImage(src, (192 - w * k) / 2, (108 - h * k) / 2, w * k, h * k);
    return { thumb: c.toDataURL('image/jpeg', 0.7), duration: dur };
  } finally { URL.revokeObjectURL(url); }
}

export async function importOverlays(files) {
  const list = await listOverlays(); const added = [];
  for (const f of files) {
    const type = f.type.startsWith('video/') ? 'video' : f.type.startsWith('image/') ? 'image' : null;
    if (!type) { toast(`Bỏ qua “${f.name}” (chỉ nhận video / ảnh)`, 'warn'); continue; }
    try {
      const { thumb, duration } = await poster(f, type);
      const id = uid('ovl');
      await dbPut('blobs', 'ovl:' + id, f);
      const e = { id, name: f.name.replace(/\.[^.]+$/, ''), type, thumb, duration, size: f.size, mime: f.type };
      list.push(e); added.push(e);
    } catch (e) { toast(`Không nhập được “${f.name}”: ${e.message}`, 'warn', 6000); }
  }
  await dbPut('kv', LIST, list);
  return added;
}

export async function removeOverlay(id) {
  await dbDel('blobs', 'ovl:' + id);
  await dbPut('kv', LIST, (await listOverlays()).filter((o) => o.id !== id));
}

/** Thêm vào timeline tại `start`: lớp trên cùng, hoà trộn Screen, lấp đầy khung, tắt tiếng */
export async function addOverlayClip(id, { start } = {}) {
  const e = (await listOverlays()).find((o) => o.id === id);
  const blob = e && await dbGet('blobs', 'ovl:' + id);
  if (!blob) { toast('Không tìm thấy video phủ này', 'warn'); return null; }
  const m = await addMedia(blob, { type: e.type, name: e.name });
  const clip = addMediaClip(m.id, { overlay: true, start: start ?? state.time, duration: e.type === 'image' ? 4 : undefined, noCommit: true });
  if (!clip) return null;
  clip.blend = 'screen'; clip.fit = 'cover'; clip.name = '🎞 ' + e.name;
  if (clip.type === 'video') { clip.volume = 0; clip.muted = true; }
  commit('Thêm video phủ'); select(clip.id);
  toast(`Đã thêm “${e.name}” (hoà trộn Màn hình — nền đen sẽ trong suốt)`, 'ok', 5000);
  return clip;
}
