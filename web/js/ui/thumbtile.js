// Ô hiệu ứng kiểu CapCut: ảnh thu nhỏ thật (dựng bằng chính hiệu ứng), tên ở dưới, nút "+" khi rê chuột, KÉO THẢ được lên clip / timeline / khung xem trước.
import { h } from '../core/util.js';
import { thumbURL } from './hoverpreview.js';

let io = null;
function observer() {
  io ||= new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const tile = en.target; io.unobserve(tile);
      const t = tile._thumb; if (!t) continue;
      thumbURL(t.kind, t.id, t.def).then((r) => {
        if (!r) return;
        // dải r.n khung chạy vòng bằng CSS steps(); ô đứng yên ở khung giữa nếu bật chế độ tiết kiệm
        t.th.style.backgroundImage = `url(${r.url})`;
        t.th.style.setProperty('--n', r.n);
        t.th.style.animationDuration = r.dur + 's';
        t.th.style.animationTimingFunction = `steps(${r.n}, jump-none)`;
        t.th.classList.add('ready');
      });
    }
  }, { rootMargin: '160px' });
  return io;
}

/** Dữ liệu đang kéo (dragover không đọc được dataTransfer nên giữ ở biến toàn cục) */
export const dragState = { payload: null };

/**
 * @param {object} o  kind ('fx'|'filter'|'tr'|'text'|'textanim'|'vanim'|'sticker'), id, def, name, icon, title, onclick, badge
 */
export function thumbTile(o) {
  const th = h('div', { class: 'th' }, h('span', { class: 'ic' }, o.icon || '✨'));
  const tile = h('div', { class: 'tile thumbtile' + (o.kind === 'sticker' ? ' stk' : ''), title: o.title || o.name, draggable: 'true', onclick: o.onclick },
    th, h('span', { class: 'nm' }, o.name), o.badge || null, h('span', { class: 'add', 'aria-hidden': 'true' }, '+'));
  tile._pv = o.preview === false ? null : [o.kind, o.id, o.def, o.name];
  tile._thumb = { kind: o.kind, id: o.id, def: o.def, th };
  makeDraggable(tile, { kind: o.kind, id: o.id, slot: o.def?.slot, name: o.name }, th);
  if (o.kind !== 'raw') observer().observe(tile);
  return tile;
}

/** Cho phép kéo một phần tử như hiệu ứng: payload = { kind, id, slot?, name } (kind: fx | filter | tr | text | sticker | textanim | vanim) */
export function makeDraggable(el, payload, dragImage = el) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    dragState.payload = payload;
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/x-mink-fx', JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.name || '');
    try { e.dataTransfer.setDragImage(dragImage, dragImage.offsetWidth / 2, dragImage.offsetHeight / 2); } catch { /* bỏ qua */ }
    document.body.classList.add('dragging-fx');
  });
  el.addEventListener('dragend', () => { dragState.payload = null; document.body.classList.remove('dragging-fx'); });
  return el;
}
