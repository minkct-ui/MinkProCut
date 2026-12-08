// Thẻ “Mẫu dự án dựng sẵn” có ảnh xem trước chuyển động (dùng ở trang chủ và hộp thoại Mẫu)
import { h } from '../core/util.js';
import { thumbURL } from './hoverpreview.js';
import { BUILTIN_TEMPLATES, instantiateBuiltin } from '../tools/builtin_templates.js';

let io = null;
function observer() {
  io ||= new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const card = en.target; io.unobserve(card);
      const { th, tpl } = card._tpl;
      thumbURL('project', tpl.id, tpl).then((r) => {
        if (!r) return;
        th.style.backgroundImage = `url(${r.url})`; th.style.setProperty('--n', r.n);
        th.style.animationDuration = r.dur + 's'; th.style.animationTimingFunction = `steps(${r.n}, jump-none)`;
        th.classList.add('ready');
      });
    }
  }, { rootMargin: '200px' });
  return io;
}

const RATIO = { '16:9': '16 / 9', '9:16': '9 / 16', '1:1': '1 / 1' };

/** @param onUse async (project) => void — nhận dự án mới dựng từ mẫu */
export function templateCard(tpl, onUse) {
  const th = h('div', { class: 'th', style: { aspectRatio: RATIO[tpl.aspect] || '16 / 9' } }, h('span', { class: 'ic' }, '📑'));
  const card = h('button', { class: 'tplcard', style: { '--r': { '16:9': 1.778, '9:16': 0.5625, '1:1': 1 }[tpl.aspect] || 1.778 }, title: tpl.desc, onclick: async () => onUse(await instantiateBuiltin(tpl), tpl) },
    h('div', { class: 'tp-box' }, th, h('span', { class: 'tp-use' }, 'Dùng mẫu')), h('b', {}, tpl.name), h('span', { class: 'dim small' }, `${tpl.aspect} · ${tpl.desc}`));
  card._tpl = { th, tpl };
  observer().observe(card);
  return card;
}

export const templateGrid = (onUse) => h('div', { class: 'tpl-grid' }, ...BUILTIN_TEMPLATES.map((t) => templateCard(t, onUse)));
