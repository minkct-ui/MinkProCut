// Hộp thoại “Kho hiệu ứng”: bật / tắt gói, nhập gói .json của riêng bạn.
import { EMOJI_GROUPS } from '../core/emojis.js';
import { BUILTIN_TEMPLATES } from '../tools/builtin_templates.js';
import { h } from '../core/util.js';
import { toast } from '../core/store.js';
import { openDialog } from './dialogs.js';
import { packs, setEnabled, importPack, removePack } from '../store/store.js';
import { EFFECTS, TRANSITIONS, FILTERS } from '../render/shaders.js';
import { thumbTile } from './thumbtile.js';
import { thumbURL } from './hoverpreview.js';
import { TEXT_PRESETS, TEXT_FX_PACKS } from '../core/textpresets.js';
import { TEXT_ANIM_IN, TEXT_ANIM_LOOP, groupAnims } from '../core/textanim.js';
import { clipAnimGroups } from '../core/clipanim.js';

/** Mọi mục có ảnh minh họa động: [loại, id, định nghĩa] */
function allItems() {
  const out = [];
  for (const [id, d] of Object.entries(EFFECTS)) if (id !== 'lut' && id !== 'custom' && id !== 'nodegrade') out.push(['fx', id, d]);
  for (const [id, d] of Object.entries(TRANSITIONS)) out.push(['tr', id, d]);
  for (const [id, d] of Object.entries(FILTERS)) if (id !== 'none') out.push(['filter', id, d]);
  for (const [id, d] of Object.entries(TEXT_PRESETS)) out.push(['text', id, d]);
  for (const [id, d] of Object.entries(TEXT_FX_PACKS)) out.push(['textfx', id, d]);
  for (const slot of ['animIn', 'animOut', 'animLoop']) {
    for (const [, list] of groupAnims(slot === 'animLoop' ? TEXT_ANIM_LOOP : TEXT_ANIM_IN)) for (const [id] of list) out.push(['textanim', id, { slot }]);
    for (const [, list] of clipAnimGroups(slot, { text: false })) for (const [id] of list) out.push(['vanim', id, { slot }]);
  }
  for (const t of BUILTIN_TEMPLATES) out.push(['project', t.id, t]);
  for (const list of Object.values(EMOJI_GROUPS)) for (const e of list) out.push(['sticker', e, {}]);
  return out;
}

export function storeDialog() {
  const body = h('div', { class: 'store' });
  const pick = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
  pick.addEventListener('change', async () => {
    const f = pick.files[0]; pick.value = '';
    if (!f) return;
    try { const p = await importPack(f); toast(`Đã nhập gói “${p.meta.name}”`, 'ok'); draw(); } catch (e) { toast('Không nhập được gói: ' + e.message, 'warn', 7000); }
  });
  const refreshPanel = () => document.querySelector('#sidetabs button.active')?.click();

  function samples(p) {
    const src = { effects: [EFFECTS, 'fx'], transitions: [TRANSITIONS, 'tr'], filters: [FILTERS, 'filter'] };
    const out = [];
    for (const [k, [tbl, kind]] of Object.entries(src)) for (const id of (p.ids?.[k] || []).slice(0, 4)) if (tbl[id] && out.length < 4) out.push(thumbTile({ kind, id, def: tbl[id], name: tbl[id].name, icon: tbl[id].icon, preview: false }));
    return out;
  }

  function draw() {
    const list = [...packs.values()];
    body.replaceChildren(
      h('div', { class: 'hint' }, 'Mỗi gói là một file JSON gồm hiệu ứng / chuyển cảnh viết bằng GLSL và bộ lọc màu. Bật gói để thêm vào các tab Hiệu ứng, Chuyển cảnh, Bộ lọc. Bạn có thể nhập gói của riêng mình (xem docs/KHO_HIEU_UNG.md).'),
      h('div', { class: 'store-grid' }, list.map((p) => h('div', { class: 'store-card' + (p.enabled ? ' on' : '') },
        h('div', { class: 'store-head' }, h('span', { class: 'store-ic' }, p.meta.icon || '📦'), h('div', {}, h('b', {}, p.meta.name), h('div', { class: 'dim small' }, [p.meta.effects && `${p.meta.effects} hiệu ứng`, p.meta.transitions && `${p.meta.transitions} chuyển cảnh`, p.meta.filters && `${p.meta.filters} bộ lọc`].filter(Boolean).join(' · ')))),
        h('div', { class: 'dim small store-desc' }, p.meta.desc || ''),
        p.enabled ? h('div', { class: 'store-prev grid sm' }, samples(p)) : null,
        h('div', { class: 'store-foot' },
          h('span', { class: 'dim small' }, `${p.meta.author || ''} · ${p.meta.license || ''}`),
          h('div', { class: 'grow' }),
          !p.builtin ? h('button', { class: 'btn small', onclick: async () => { if (confirm('Xoá gói này?')) { await removePack(p.meta.id); draw(); refreshPanel(); } } }, 'Xoá') : null,
          h('button', { class: 'btn small ' + (p.enabled ? '' : 'primary'), onclick: async () => { await setEnabled(p.meta.id, !p.enabled); draw(); refreshPanel(); } }, p.enabled ? 'Tắt gói' : '⬇ Bật gói'))))),
      list.length ? null : h('div', { class: 'hint' }, 'Chưa có gói nào (kho chỉ hoạt động khi chạy từ máy chủ web hoặc bản cài đặt).'),
      pick);
  }
  draw();
  // Tải tất cả: bật mọi gói rồi dựng sẵn (và lưu) ảnh minh họa động của MỌI hiệu ứng, để mở tab nào cũng hiện ngay
  const status = h('span', { class: 'dim small' });
  let stop = false;
  const all = h('button', { class: 'btn primary', title: 'Bật mọi gói và dựng sẵn ảnh minh họa động cho tất cả hiệu ứng', onclick: async () => {
    if (all.disabled) return;
    all.disabled = true; stop = false;
    for (const p of packs.values()) if (!p.enabled) await setEnabled(p.meta.id, true);
    draw(); refreshPanel();
    const items = allItems(); let n = 0;
    for (const [kind, id, def] of items) {
      if (stop) break;
      await thumbURL(kind, id, def);
      status.textContent = `Đang dựng ảnh minh họa ${++n}/${items.length}…`;
    }
    status.textContent = stop ? 'Đã dừng (phần đã dựng được giữ lại).' : `✓ Đã tải tất cả: ${items.length} mục đều có ảnh động.`;
    all.disabled = false; refreshPanel();
  } }, '⬇ Tải tất cả');
  const d = openDialog('🛒 Kho hiệu ứng', body, [all, status, h('div', { class: 'grow' }), h('button', { class: 'btn', onclick: () => pick.click() }, '📥 Nhập gói .json'), h('button', { class: 'btn', onclick: () => document.getElementById('dlg').close() }, 'Đóng')], { width: 'min(760px, 94vw)', onClose: () => { stop = true; } });
}
