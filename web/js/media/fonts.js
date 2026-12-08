// Phông chữ riêng do người dùng nhập (.ttf / .otf / .woff / .woff2): lưu trên máy, đóng gói theo file .mink
import { allClips } from '../core/model.js';
import { dbGet, dbPut } from '../core/db.js';
import { FONTS } from '../render/text.js';
import { bus, toast } from '../core/store.js';

export const customFonts = new Map(); // tên → { data: ArrayBuffer, type }

/** Đọc tên họ phông (family) từ bảng 'name' của TTF/OTF; null nếu không đọc được */
export function readFontFamily(buf) {
  try {
    const v = new DataView(buf);
    const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    let base = 0;
    if (tag(0) === 'ttcf') base = v.getUint32(12);
    const n = v.getUint16(base + 4);
    let nameOff = 0;
    for (let i = 0; i < n; i++) { const r = base + 12 + i * 16; if (tag(r) === 'name') { nameOff = v.getUint32(r + 8); break; } }
    if (!nameOff) return null;
    const count = v.getUint16(nameOff + 2), strOff = nameOff + v.getUint16(nameOff + 4);
    let best = null;
    for (let i = 0; i < count; i++) {
      const r = nameOff + 6 + i * 12;
      const plat = v.getUint16(r), id = v.getUint16(r + 6), len = v.getUint16(r + 8), off = v.getUint16(r + 10);
      if (id !== 1 && id !== 16) continue;
      let s = '';
      if (plat === 3 || plat === 0) for (let k = 0; k < len; k += 2) s += String.fromCharCode(v.getUint16(strOff + off + k));
      else for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint8(strOff + off + k));
      if (!s) continue;
      const rank = (id === 16 ? 2 : 1) + (plat === 3 ? 0.5 : 0);
      if (!best || rank > best.rank) best = { s, rank };
    }
    return best?.s || null;
  } catch { return null; }
}

async function register(name, data) {
  const face = new FontFace(name, data.slice(0));
  await face.load();
  document.fonts.add(face);
  if (!FONTS.includes(name)) FONTS.unshift(name);
}

async function persist() {
  const arr = [...customFonts].map(([name, f]) => ({ name, data: f.data }));
  await dbPut('kv', 'customFonts', arr);
}

/** Nhập một file phông; trả về tên họ phông */
export async function importFont(file) {
  const data = await file.arrayBuffer();
  let name = readFontFamily(data) || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  if (!name) name = 'Phông riêng';
  try { await register(name, data); }
  catch { toast('Không đọc được file phông này (chỉ hỗ trợ TTF / OTF / WOFF / WOFF2)', 'error'); return null; }
  customFonts.set(name, { data });
  await persist();
  bus.emit('font-ready');
  toast(`Đã nhập phông “${name}”`, 'ok');
  return name;
}

/** Nạp lại phông đã nhập khi mở app */
export async function restoreFonts() {
  const arr = await dbGet('kv', 'customFonts');
  if (!Array.isArray(arr)) return;
  for (const f of arr) {
    try { await register(f.name, f.data); customFonts.set(f.name, { data: f.data }); } catch (e) { console.warn('font', f.name, e); }
  }
  if (arr.length) bus.emit('font-ready');
}

/** Phông riêng đang được dùng trong dự án (để đóng gói vào .mink) */
export function usedCustomFonts(project) {
  const used = new Set();
  for (const c of allClips(project)) if (c.type === 'text' && customFonts.has(c.style?.fontFamily)) used.add(c.style.fontFamily);
  return [...used];
}

/** Đăng ký phông lấy từ file .mink (không lưu lại nếu đã có) */
export async function adoptFont(name, data) {
  if (customFonts.has(name)) return;
  try { await register(name, data); customFonts.set(name, { data }); await persist(); bus.emit('font-ready'); } catch (e) { console.warn('font', name, e); }
}
