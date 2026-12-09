// Menu chuột phải dùng chung (timeline, thư viện media…). items: [{ label, kbd?, fn, danger?, disabled?, hint? } | '-' | { title }]
import { h } from '../core/util.js';

let cur = null;
export function closeCtx() {
  cur?.remove(); cur = null;
  removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); removeEventListener('blur', closeCtx); removeEventListener('wheel', closeCtx, true);
}
const away = (e) => { if (cur && !cur.contains(e.target)) closeCtx(); };
const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeCtx(); } };

export function openCtx(x, y, items) {
  closeCtx();
  const rows = items.filter(Boolean).map((it) => {
    if (it === '-') return h('div', { class: 'cm-sep' });
    if (it.title) return h('div', { class: 'cm-h' }, it.title);
    return h('button', { class: 'cm-i' + (it.danger ? ' danger' : ''), role: 'menuitem', disabled: !!it.disabled, title: it.hint || '', onclick: () => { closeCtx(); it.fn?.(); } },
      h('span', {}, it.label), h('kbd', {}, it.kbd || ''));
  });
  const menu = h('div', { class: 'cutmenu ctxmenu', role: 'menu' }, ...rows);
  document.body.append(menu);
  menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, x)) + 'px';
  menu.style.top = Math.max(6, Math.min(innerHeight - menu.offsetHeight - 6, y)) + 'px';
  cur = menu;
  addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); addEventListener('blur', closeCtx); addEventListener('wheel', closeCtx, true);
}
