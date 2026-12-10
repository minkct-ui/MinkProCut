// Đóng gói dự án + toàn bộ media thành MỘT file .mink (mang sang máy khác vẫn mở được)
import { runtime } from '../media/library.js';
import { customFonts, usedCustomFonts } from '../media/fonts.js';
import { sparseClipReplacer } from './model.js';

const MAGIC = 'MINKPRJ1';

export async function packProject(project) {
  const entries = [];
  const blobs = [];
  let offset = 0;
  for (const id of Object.keys(project.media)) {
    const rt = runtime.get(id);
    if (!rt) continue;
    entries.push({ id, offset, size: rt.blob.size, type: rt.blob.type });
    blobs.push(rt.blob);
    offset += rt.blob.size;
  }
  const fonts = [];
  for (const name of usedCustomFonts(project)) {
    const b = new Blob([customFonts.get(name).data]);
    fonts.push({ name, offset, size: b.size });
    blobs.push(b);
    offset += b.size;
  }
  const header = new TextEncoder().encode(JSON.stringify({ project, entries, fonts }, sparseClipReplacer)); // clip ghi gọn, migrateProject điền lại khi mở
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, header.length, true);
  return new Blob([MAGIC, len, header, ...blobs], { type: 'application/octet-stream' });
}

/**
 * Mở file dự án. `file` là File / Blob, hoặc nguồn đọc theo khúc { size, slice(a,b) → {arrayBuffer(), text()}, readBlob(a,b,type) }
 * (bản Windows mở bằng nhấp đúp: core/native.js openProjectSource — không nạp cả file vào RAM).
 * blobs[id] là Blob, hoặc hàm async trả về Blob (đọc lười từng media khi người gọi cần).
 */
export async function unpackProject(file) {
  const head = new TextDecoder().decode(await file.slice(0, 8).arrayBuffer());
  if (head !== MAGIC) {
    // cũng chấp nhận JSON thuần (không có media)
    const txt = await file.slice(0, file.size).text();
    const j = JSON.parse(txt);
    return { project: j.project || j, blobs: {} };
  }
  const n = new DataView(await file.slice(8, 12).arrayBuffer()).getUint32(0, true);
  const { project, entries, fonts = [] } = JSON.parse(new TextDecoder().decode(await file.slice(12, 12 + n).arrayBuffer()));
  const base = 12 + n;
  const part = (a, b, type) => (file.readBlob ? () => file.readBlob(a, b, type) : file.slice(a, b, type));
  const blobs = {};
  for (const e of entries) blobs[e.id] = part(base + e.offset, base + e.offset + e.size, e.type);
  const fontList = fonts.map((f) => ({ name: f.name, blob: part(base + f.offset, base + f.offset + f.size) }));
  return { project, blobs, fonts: fontList };
}

/** Blob hoặc hàm trả về Blob → Blob */
export const resolveBlob = async (b) => (typeof b === 'function' ? b() : b);
