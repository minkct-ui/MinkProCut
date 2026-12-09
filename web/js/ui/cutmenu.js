// Menu "Cắt/nối": gom mọi thao tác cắt – nối video & âm thanh vào một chỗ cho gọn
import { h } from '../core/util.js';
import { keysOf, prettyCombo } from './shortcuts.js';

const ITEMS = [
  ['Cắt', [
    ['split', '✂ Tách tại đầu phát', 'split'],
    ['splitAll', '✂ Tách mọi track tại đầu phát', 'splitAll'],
    ['trimLeft', '⇤ Xoá phần bên trái đầu phát', 'trimLeft'],
    ['trimRight', '⇥ Xoá phần bên phải đầu phát', 'trimRight'],
    ['removeRange', '▭ Cắt bỏ đoạn In–Out & dồn lại', 'removeRange'],
  ]],
  ['Nối', [
    ['join', '⧉ Nối clip liền kề (đã chọn / tại đầu phát)', 'joinClips'],
    ['closeGaps', '↔ Dồn khoảng trống', 'closeGaps'],
    ['rippleDelete', '⌫ Xoá clip & dồn lại', 'rippleDelete'],
    ['appendAll', '⇉ Nối tiếp mọi media chưa dùng vào cuối', null],
  ]],
  ['Âm thanh', [
    ['detachAudio', '♪ Tách âm thanh khỏi video', 'detachAudio'],
    ['smooth', '〰 Làm mượt chỗ nối âm thanh (fade 40 ms)', null],
    ['syncAudio', '🔊 Đồng bộ clip đã chọn theo âm thanh (clip đầu = chuẩn)', 'syncAudio'],
    ['multicam', '🎥 Dựng đa camera (các clip video đã chọn là các góc máy)…', 'multicam'],
    ['audioTool', '🎵 Gộp / chia file âm thanh, lưu MP3…', null],
  ]],
];

let cur = null;
export function closeCutMenu() { cur?.remove(); cur = null; removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); }
const away = (e) => { if (cur && !cur.contains(e.target) && !e.target.closest?.('#tCutMenu')) closeCutMenu(); };
const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeCutMenu(); } };

/** @param {HTMLElement} anchor @param {Record<string,Function>} run */
export function openCutMenu(anchor, run) {
  if (cur) return closeCutMenu();
  const keyOf = (id) => (id && keysOf(id)[0] ? prettyCombo(keysOf(id)[0]) : '');
  const menu = h('div', { class: 'cutmenu', role: 'menu' },
    ...ITEMS.flatMap(([title, rows]) => [
      h('div', { class: 'cm-h' }, title),
      ...rows.map(([id, label, act]) => h('button', { class: 'cm-i', role: 'menuitem', 'data-act': id, onclick: () => { closeCutMenu(); run[id]?.(); } },
        h('span', {}, label), h('kbd', {}, keyOf(act))))]));
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, r.left)) + 'px';
  menu.style.top = Math.max(6, r.top - menu.offsetHeight - 6) + 'px';
  cur = menu;
  addEventListener('pointerdown', away, true);
  addEventListener('keydown', esc, true);
}
