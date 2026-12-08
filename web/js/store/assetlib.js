// “Kho tài nguyên của tôi”: thư viện âm thanh (sfx) và video / ảnh (vid) lưu lâu dài trong trình duyệt (IndexedDB),
// dùng chung cho mọi dự án. Nhập hàng loạt từ .zip / thư mục (tự phân loại theo đuôi file và tên thư mục con), chống nhập trùng.
// Không có file nào đi kèm ứng dụng: người dùng tự tải kho họ muốn dùng (kèm kiểm tra giấy phép) rồi nhập vào đây.
import { dbGet, dbPut, dbDel } from '../core/db.js';
import { uid } from '../core/util.js';
import { state, commit, toast } from '../core/store.js';
import { addMedia } from '../media/library.js';
import { addMediaClip } from '../core/actions.js';
import { listZip } from './zipread.js';
import { poster } from './overlays.js';
import { importLutFiles } from './lutlib.js';

const LIST = (k) => 'asset:' + k;
export const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|wma)$/i;
export const VIDEO_EXT = /\.(mp4|mov|webm|m4v|mkv|avi)$/i;
export const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const MIMES = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/ogg', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const extOf = (n) => (n.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

export async function listAssets(kind) { return (await dbGet('kv', LIST(kind))) || []; }

/** Phân loại tên file → 'sfx' | 'vid' | 'lut' | null */
export function classify(name) {
  if (AUDIO_EXT.test(name)) return 'sfx';
  if (VIDEO_EXT.test(name) || IMAGE_EXT.test(name)) return 'vid';
  if (/\.cube$/i.test(name)) return 'lut';
  return null;
}

/** Tên nhóm = thư mục con trực tiếp chứa file (hoặc tên zip nếu nằm ở gốc) */
export function groupOf(path, fallback = '') {
  const parts = path.split('/').filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : fallback;
}

async function audioDuration(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const a = new Audio(); a.preload = 'metadata'; a.src = url;
    await new Promise((res) => { a.onloadedmetadata = res; a.onerror = res; setTimeout(res, 4000); });
    return isFinite(a.duration) ? a.duration : 0;
  } finally { URL.revokeObjectURL(url); }
}

/** Gom file từ ô chọn file / thư mục thành danh sách { name(đường dẫn), group, size, get():Promise<Blob> } */
export async function collectItems(files) {
  const items = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const base = f.name.replace(/\.zip$/i, '');
      for (const z of await listZip(f)) items.push({ path: z.name, group: groupOf(z.name, base), size: z.size, get: () => z.read() });
    } else {
      const path = f.webkitRelativePath || f.name;
      items.push({ path, group: groupOf(path, ''), size: f.size, get: async () => f });
    }
  }
  return items;
}

/**
 * Nhập hàng loạt. Trả về { sfx, vid, lut, skipped, dup, failed }. onProgress({done,total,name}).
 * Lưu danh sách mỗi 25 mục để tắt tab giữa chừng vẫn giữ phần đã nhập.
 */
export async function importBundle(files, { onProgress, signal } = {}) {
  const items = (await collectItems(files)).filter((x) => classify(x.path));
  const lists = { sfx: await listAssets('sfx'), vid: await listAssets('vid') };
  const seen = new Set([...lists.sfx, ...lists.vid].map((a) => `${a.group}/${a.file || a.name}/${a.size}`));
  const { listLuts } = await import('./lutlib.js');
  for (const l of await listLuts()) seen.add(`LUT/${l.name}.cube/${l.bytes}`);
  const res = { sfx: 0, vid: 0, lut: 0, dup: 0, failed: 0, total: items.length };
  let done = 0;
  const flush = async () => { await dbPut('kv', LIST('sfx'), lists.sfx); await dbPut('kv', LIST('vid'), lists.vid); };
  for (const it of items) {
    if (signal?.aborted) break;
    const base = it.path.split('/').pop();
    const kind = classify(base);
    onProgress?.({ done, total: items.length, name: base });
    try {
      if (kind === 'lut') {
        const key = `LUT/${base}/${it.size}`;
        if (seen.has(key)) res.dup++;
        else { const blob = await it.get(); const a = await importLutFiles([new File([blob], base)]); if (a.length) { res.lut++; seen.add(key); } else res.failed++; }
      }
      else {
        const key = `${it.group}/${base}/${it.size}`;
        if (seen.has(key)) { res.dup++; }
        else {
          const raw = await it.get();
          const ext = extOf(base);
          const blob = raw.type ? raw : new Blob([raw], { type: MIMES[ext] || '' });
          const id = uid('ast');
          const name = base.replace(/\.[^.]+$/, '');
          if (kind === 'sfx') {
            await dbPut('blobs', 'ast:' + id, blob);
            lists.sfx.push({ id, name, file: base, group: it.group, type: 'audio', size: it.size, mime: blob.type, duration: await audioDuration(blob) });
          } else {
            const type = IMAGE_EXT.test(base) ? 'image' : 'video';
            const { thumb, duration } = await poster(blob, type);
            await dbPut('blobs', 'ast:' + id, blob);
            lists.vid.push({ id, name, file: base, group: it.group, type, size: it.size, mime: blob.type, duration, thumb });
          }
          seen.add(key); res[kind]++;
        }
      }
    } catch (e) { res.failed++; console.warn('nhập kho:', base, e.message); }
    done++;
    if (done % 25 === 0) await flush();
    if (done % 4 === 0) await new Promise((r) => setTimeout(r, 0)); // nhường giao diện
  }
  await flush();
  onProgress?.({ done, total: items.length, name: '' });
  return res;
}

export async function removeAsset(kind, id) {
  await dbDel('blobs', 'ast:' + id);
  await dbPut('kv', LIST(kind), (await listAssets(kind)).filter((a) => a.id !== id));
}
export async function clearAssets(kind) {
  for (const a of await listAssets(kind)) await dbDel('blobs', 'ast:' + a.id);
  await dbPut('kv', LIST(kind), []);
}
export async function assetBlob(id) { return dbGet('blobs', 'ast:' + id); }

/** Thêm tài nguyên vào timeline tại `start` (mặc định đầu phát); media được chép vào dự án một lần */
export async function addAssetClip(kind, id, { start } = {}) {
  const a = (await listAssets(kind)).find((x) => x.id === id);
  const blob = a && await assetBlob(id);
  if (!blob) { toast('Không tìm thấy tài nguyên này trong kho', 'warn'); return null; }
  let m = Object.values(state.project.media).find((x) => x.assetId === id);
  if (!m) { m = await addMedia(blob, { type: a.type, name: a.name }); m.assetId = id; }
  const clip = addMediaClip(m.id, { start: start ?? state.time, noCommit: true });
  if (!clip) return null;
  commit('Thêm từ kho');
  return clip;
}
