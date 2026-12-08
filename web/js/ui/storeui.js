// Hộp thoại “Kho hiệu ứng”: bật / tắt gói, nhập gói .json của riêng bạn.
import { h } from '../core/util.js';
import { toast } from '../core/store.js';
import { openDialog } from './dialogs.js';
import { packs, setEnabled, importPack, removePack } from '../store/store.js';
import { EFFECTS, TRANSITIONS, FILTERS } from '../render/shaders.js';
import { thumbTile } from './thumbtile.js';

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
  openDialog('🛒 Kho hiệu ứng', body, [h('button', { class: 'btn', onclick: () => pick.click() }, '📥 Nhập gói .json'), h('div', { class: 'grow' }), h('button', { class: 'btn primary', onclick: () => document.getElementById('dlg').close() }, 'Xong')], { width: 'min(760px, 94vw)' });
}
