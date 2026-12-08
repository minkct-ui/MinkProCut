// Bộ dựng điều khiển cho bảng thuộc tính
import { h } from '../core/util.js';
import { touch, commit } from '../core/store.js';

export function row(label, ...ctl) {
  return h('div', { class: 'row' }, label != null ? h('label', {}, label) : null, h('div', { class: 'ctl' }, ...ctl));
}

/** Thanh trượt + ô số. set(v) được gọi khi kéo; tự ghi lịch sử khi thả */
export function slider({ label, min, max, step = 1, value, set, kf, scale = 1, unit = '' }) {
  const toUI = (v) => +(v * scale).toFixed(step < 1 ? 2 : 0);
  const r = h('input', { type: 'range', min, max, step, value: toUI(value) });
  const n = h('input', { type: 'number', class: 'num', min, max, step, value: toUI(value), title: unit });
  const apply = (raw, live) => {
    const v = +raw / scale;
    if (!isFinite(v)) return;
    set(v);
    if (live) { n.value = raw; touch(); } else { r.value = raw; commit(label); }
  };
  r.addEventListener('input', () => apply(r.value, true));
  r.addEventListener('change', () => apply(r.value, false));
  n.addEventListener('change', () => apply(n.value, false));
  r.addEventListener('dblclick', () => { /* đặt lại mặc định */ });
  const kids = [r, n];
  if (kf) {
    const b = h('button', { class: `kf ${kf.state}`, title: kf.state === 'on' ? 'Xoá keyframe tại đây' : 'Thêm keyframe tại đầu phát', onclick: kf.toggle }, '◆');
    kids.push(b);
  }
  return row(label, ...kids);
}

export function select({ label, options, value, set, live = false }) {
  const opts = Array.isArray(options) ? options : Object.entries(options);
  const s = h('select', {}, opts.map(([k, l]) => h('option', { value: k, selected: String(k) === String(value) }, l)));
  s.addEventListener('change', () => { set(s.value); live ? touch() : commit(label); });
  return row(label, s);
}

/** Ô chọn có nhóm (optgroup): groups = [[tênNhóm, [[giáTrị, nhãn], …]], …] */
export function selectGroups({ label, groups, value, set }) {
  const s = h('select', {}, groups.map(([g, opts]) => h('optgroup', { label: g }, opts.map(([k, l]) => h('option', { value: k, selected: String(k) === String(value) }, l)))));
  s.addEventListener('change', () => { set(s.value); commit(label); });
  return row(label, s);
}

export function color({ label, value, set }) {
  const c = h('input', { type: 'color', value });
  c.addEventListener('input', () => { set(c.value); touch(); });
  c.addEventListener('change', () => { set(c.value); commit(label); });
  return row(label, c);
}

export function check({ label, value, set, text = '' }) {
  const c = h('input', { type: 'checkbox', checked: !!value });
  c.addEventListener('change', () => { set(c.checked); commit(label); });
  return row(label, h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' } }, c, text));
}

export function textInput({ label, value, set, multiline = false, rows = 3 }) {
  const el = multiline ? h('textarea', { rows }) : h('input', { type: 'text' });
  el.value = value ?? '';
  el.addEventListener('input', () => { set(el.value); touch(); });
  el.addEventListener('change', () => { set(el.value); commit(label); });
  return label ? row(label, el) : el;
}

export function seg({ label, options, value, set }) {
  const box = h('div', { class: 'seg' });
  for (const [k, l] of Object.entries(options)) {
    box.append(h('button', { class: String(k) === String(value) ? 'active' : '', title: l, onclick: () => { set(k); commit(label); } }, l));
  }
  return row(label, box);
}

export function section(title, ...kids) {
  return h('div', {}, h('h4', { style: { margin: '14px 0 8px', fontSize: '11.5px', color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: '.6px' } }, title), ...kids);
}
