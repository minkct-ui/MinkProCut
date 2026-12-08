// Kho hiệu ứng: các “gói” JSON (hiệu ứng GLSL, chuyển cảnh GLSL, bộ lọc chỉnh màu) nạp lúc chạy vào bảng hiệu ứng.
// Gói đi kèm nằm ở web/store/packs/*.json (danh sách trong store/index.json); người dùng có thể nhập thêm gói .json của riêng mình.
// Định dạng gói (xem docs/KHO_HIEU_UNG.md):
//   { id, name, desc, author, license, prefix, effects:{key:{name,cat,icon,params?,glsl}}, transitions:{…}, filters:{key:{name,cat,p,st?,ht?}} }
import { EFFECTS, TRANSITIONS, FILTERS, TRANSITION_CATS } from '../render/shaders.js';
import { EFFECT_CAT_ORDER } from '../render/fxlib.js';
import { TRANS_LIB } from '../render/fxtrans.js';
import { dbGet, dbPut, dbDel } from '../core/db.js';
import { bus } from '../core/store.js';

export const packs = new Map();   // id → { meta, data, enabled, ids: {effects:[], transitions:[], filters:[]}, builtin }
const ID_RE = /^[a-z0-9_]{1,40}$/;
const MAX_GLSL = 24000;

function clean(pack) {
  if (!pack || typeof pack !== 'object') throw new Error('Gói không hợp lệ');
  if (!ID_RE.test(pack.id || '')) throw new Error('id gói phải là chữ thường / số / gạch dưới');
  if (!ID_RE.test(pack.prefix || pack.id)) throw new Error('prefix không hợp lệ');
  for (const kind of ['effects', 'transitions']) {
    for (const [k, d] of Object.entries(pack[kind] || {})) {
      if (!ID_RE.test(k)) throw new Error(`${kind}.${k}: id không hợp lệ`);
      if (d.use) { // biến thể: dùng lại GLSL của mục khác trong cùng gói, chỉ đổi giá trị mặc định
        if (!pack[kind]?.[d.use]?.glsl) throw new Error(`${kind}.${k}: “use” trỏ tới mục không có GLSL`);
        continue;
      }
      if (typeof d.glsl !== 'string' || d.glsl.length > MAX_GLSL) throw new Error(`${kind}.${k}: thiếu / quá dài GLSL`);
      if (kind === 'effects' && !/vec4\s+effect\s*\(/.test(d.glsl)) throw new Error(`${k}: GLSL cần hàm vec4 effect(vec2 uv)`);
      if (kind === 'transitions' && !/vec4\s+transition\s*\(/.test(d.glsl)) throw new Error(`${k}: GLSL cần hàm vec4 transition(vec2 uv)`);
    }
  }
  return pack;
}

/** Biến thể (`use` + `def`): mượn GLSL + tham số của mục gốc, đổi giá trị mặc định theo `def` {tênThamSố: giá trị} */
function resolve(pack, kind, d) {
  if (!d.use) return d;
  const base = pack[kind][d.use];
  const def = d.def || {};
  return { ...base, ...d, glsl: base.glsl, params: (base.params || []).map((p) => (p.name in def ? { ...p, def: def[p.name] } : p)) };
}

/** Thêm các mục của gói vào bảng toàn cục; trả về các id đã thêm */
function register(pack) {
  const pre = (pack.prefix || pack.id) + '_';
  const ids = { effects: [], transitions: [], filters: [] };
  for (const [k, d0] of Object.entries(pack.effects || {})) {
    const d = resolve(pack, 'effects', d0);
    const id = pre + k; if (EFFECTS[id]) continue;
    const cat = d.cat || 'Kho';
    EFFECTS[id] = { name: d.name, icon: d.icon || '✨', cat, params: d.params || [], glsl: d.glsl, pack: pack.id, fam: pre + (d0.use || k) };
    if (!EFFECT_CAT_ORDER.includes(cat)) EFFECT_CAT_ORDER.splice(Math.max(0, EFFECT_CAT_ORDER.indexOf('Pro')), 0, cat);
    ids.effects.push(id);
  }
  for (const [k, d0] of Object.entries(pack.transitions || {})) {
    const d = resolve(pack, 'transitions', d0);
    const id = pre + k; if (TRANSITIONS[id]) continue;
    const cat = d.cat || 'Kho';
    TRANSITIONS[id] = { name: d.name, icon: d.icon || '✨', cat, glsl: TRANS_LIB + d.glsl, ...(d.params ? { params: d.params } : {}), pack: pack.id, fam: pre + (d0.use || k) };
    (TRANSITION_CATS[cat] ||= []).push(id);
    ids.transitions.push(id);
  }
  for (const [k, d] of Object.entries(pack.filters || {})) {
    const id = pre + k; if (FILTERS[id]) continue;
    FILTERS[id] = { name: d.name, cat: d.cat || 'Kho', p: d.p || {}, ...(d.st ? { st: d.st } : {}), ...(d.ht ? { ht: d.ht } : {}), pack: pack.id };
    ids.filters.push(id);
  }
  return ids;
}

function unregister(ids) {
  for (const id of ids.effects) delete EFFECTS[id];
  for (const id of ids.transitions) { delete TRANSITIONS[id]; for (const l of Object.values(TRANSITION_CATS)) { const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); } }
  for (const id of ids.filters) delete FILTERS[id];
}

const count = (d) => ({ effects: Object.keys(d.effects || {}).length, transitions: Object.keys(d.transitions || {}).length, filters: Object.keys(d.filters || {}).length });

// Các gói đi kèm có từ bản ≤ 1.8.0: người dùng cũ có thể đã tắt chúng, nên không tự bật lại.
const LEGACY_BUILTIN = ['glitchretro', 'lightart', 'warpmotion', 'particles', 'framescolor', 'overlays', 'transpack', 'filterpack'];
async function enabledSet(builtinIds) {
  const saved = await dbGet('kv', 'store:enabled');
  if (!saved) { await dbPut('kv', 'store:seen', builtinIds); return new Set(builtinIds); } // lần đầu: bật hết gói đi kèm
  const seen = new Set((await dbGet('kv', 'store:seen')) || LEGACY_BUILTIN);
  const en = new Set(saved);
  const fresh = builtinIds.filter((id) => !seen.has(id)); // gói mới xuất hiện ở bản cập nhật → bật một lần
  if (fresh.length) { fresh.forEach((id) => en.add(id)); await dbPut('kv', 'store:enabled', [...en]); await dbPut('kv', 'store:seen', builtinIds); }
  return en;
}
const saveEnabled = () => dbPut('kv', 'store:enabled', [...packs.values()].filter((p) => p.enabled).map((p) => p.meta.id));

/** Nạp danh sách gói đi kèm + gói người dùng, bật các gói đã chọn. Gọi trước khi mở dự án. */
export async function initStore() {
  let index = [];
  try { index = await (await fetch('store/index.json', { cache: 'no-cache' })).json(); } catch { /* chạy file:// hoặc không có kho */ }
  const userIds = (await dbGet('kv', 'store:user')) || [];
  const en = await enabledSet(index.map((e) => e.id));
  await Promise.all(index.map(async (e) => {
    try {
      const data = clean(await (await fetch(`store/packs/${e.file}`)).json());
      packs.set(data.id, { meta: { ...e, ...pick(data) }, data, enabled: false, ids: null, builtin: true });
    } catch (err) { console.warn('Gói lỗi', e.id, err.message); }
  }));
  for (const id of userIds) {
    const data = await dbGet('kv', 'pack:' + id);
    if (data) try { packs.set(id, { meta: pick(clean(data)), data, enabled: false, ids: null, builtin: false }); } catch { /* bỏ qua */ }
  }
  for (const p of packs.values()) if (en.has(p.meta.id)) { p.ids = register(p.data); p.enabled = true; }
  bus.emit('store');
}
const pick = (d) => ({ id: d.id, name: d.name, desc: d.desc, author: d.author, license: d.license, icon: d.icon, ...count(d) });

export async function setEnabled(id, on) {
  const p = packs.get(id); if (!p || p.enabled === on) return;
  if (on) p.ids = register(p.data); else { unregister(p.ids); p.ids = null; }
  p.enabled = on;
  await saveEnabled();
  bus.emit('store');
}

/** Nhập gói từ file .json của người dùng */
export async function importPack(file) {
  const data = clean(JSON.parse(await file.text()));
  if (packs.has(data.id)) throw new Error(`Đã có gói “${data.id}”`);
  await dbPut('kv', 'pack:' + data.id, data);
  const ids = (await dbGet('kv', 'store:user')) || [];
  await dbPut('kv', 'store:user', [...ids, data.id]);
  const p = { meta: pick(data), data, enabled: true, ids: register(data), builtin: false };
  packs.set(data.id, p);
  await saveEnabled();
  bus.emit('store');
  return p;
}

export async function removePack(id) {
  const p = packs.get(id); if (!p || p.builtin) return;
  if (p.ids) unregister(p.ids);
  packs.delete(id);
  await dbDel('kv', 'pack:' + id);
  await dbPut('kv', 'store:user', ((await dbGet('kv', 'store:user')) || []).filter((x) => x !== id));
  await saveEnabled();
  bus.emit('store');
}
