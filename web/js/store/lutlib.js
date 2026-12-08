// “LUT của tôi”: thư viện LUT 3D (.cube) lưu lâu dài trong trình duyệt (IndexedDB: kv 'lut:list' + blobs 'lut:<id>'),
// có ảnh xem trước dựng bằng chính LUT trên cảnh mẫu. Nhấp / kéo thả để áp; LUT được chép vào dự án khi dùng nên file dự án vẫn tự đủ.
import { dbGet, dbPut, dbDel } from '../core/db.js';
import { uid } from '../core/util.js';
import { state, toast } from '../core/store.js';
import { runtime, addMedia } from '../media/library.js';
import { parseCube, EFFECTS } from '../render/shaders.js';
import { newEffect } from '../core/actions.js';

const LIST = 'lut:list';
export const lutRtId = (id) => 'lutlib:' + id;
export async function listLuts() { return (await dbGet('kv', LIST)) || []; }

/** Đảm bảo LUT đã được đọc vào runtime (để dựng ảnh xem trước / áp thử) */
export async function ensureLut(id) {
  const key = lutRtId(id);
  if (runtime.get(key)?.lut) return true;
  const blob = await dbGet('blobs', 'lut:' + id);
  if (!blob) return false;
  runtime.set(key, { lut: parseCube(await blob.text()) });
  return true;
}

/** Nhập nhiều file .cube (chọn cả thư mục LUT một lần) */
export async function importLutFiles(files) {
  const list = await listLuts(); const added = [];
  for (const f of files) {
    if (!/\.cube$/i.test(f.name)) continue;
    try {
      const lut = parseCube(await f.text());
      const id = uid('lut');
      await dbPut('blobs', 'lut:' + id, f);
      const e = { id, name: f.name.replace(/\.cube$/i, ''), title: lut.title || '', size: lut.size, bytes: f.size };
      list.push(e); added.push(e);
    } catch (err) { toast(`Không nhập được “${f.name}”: ${err.message}`, 'warn', 6000); }
  }
  await dbPut('kv', LIST, list);
  return added;
}

export async function removeLut(id) {
  await dbDel('blobs', 'lut:' + id);
  runtime.delete?.(lutRtId(id));
  await dbPut('kv', LIST, (await listLuts()).filter((o) => o.id !== id));
}

/** Đưa LUT vào dự án (một lần cho mỗi LUT) và trả về hiệu ứng 'lut' sẵn sàng gắn vào clip */
export async function lutEffect(id) {
  const e = (await listLuts()).find((o) => o.id === id);
  const blob = e && await dbGet('blobs', 'lut:' + id);
  if (!blob) { toast('Không tìm thấy LUT này trong thư viện', 'warn'); return null; }
  let m = Object.values(state.project.media).find((x) => x.type === 'lut' && x.libId === id);
  if (!m) { m = await addMedia(new File([blob], e.name + '.cube'), { type: 'lut', name: e.name + '.cube' }); m.libId = id; }
  return { effect: { ...newEffect('lut', EFFECTS.lut), lutId: m.id }, name: '🎨 ' + (e.title || e.name) };
}
