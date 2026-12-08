// Bộ dựng điều khiển cho bảng thuộc tính
import { h } from '../core/util.js';
import { touch, commit } from '../core/store.js';
import { CURVE_CHANNELS, curveFn, defaultCurves, curvesActive } from '../core/curves.js';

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

/**
 * Bộ chỉnh đường cong màu: kéo điểm, nhấp vào đường để thêm điểm, nhấp đúp để xoá điểm.
 * get() trả về đối tượng curves hiện tại (tạo mới nếu chưa có), onChange() báo thay đổi tạm, onCommit() khi thả chuột.
 */
export function curveEditor({ get, onChange, onCommit, size = 220 }) {
  let ch = 'm';
  const cv = h('canvas', { width: size, height: size, style: { width: size + 'px', height: size + 'px', background: '#0b0d12', borderRadius: '8px', touchAction: 'none', cursor: 'crosshair', display: 'block', margin: '6px auto' } });
  const colors = { m: '#e5e7eb', r: '#f87171', g: '#4ade80', b: '#60a5fa' };
  const pad = 8, S = size - pad * 2;
  const toPx = ([x, y]) => [pad + x * S, pad + (1 - y) * S];
  const fromPx = (px, py) => [Math.min(1, Math.max(0, (px - pad) / S)), Math.min(1, Math.max(0, 1 - (py - pad) / S))];
  const pts = () => { const c = get(); return c[ch]; };
  function draw() {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, size, size);
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const v = pad + (S * i) / 4; g.beginPath(); g.moveTo(v, pad); g.lineTo(v, pad + S); g.moveTo(pad, v); g.lineTo(pad + S, v); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(pad, pad + S); g.lineTo(pad + S, pad); g.stroke();
    const f = curveFn(pts());
    g.strokeStyle = colors[ch]; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 64; i++) { const x = i / 64, [px, py] = toPx([x, f(x)]); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.stroke();
    for (const p of pts()) { const [px, py] = toPx(p); g.fillStyle = '#0b0d12'; g.strokeStyle = colors[ch]; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); g.stroke(); }
  }
  let drag = -1;
  const near = (e) => { const r = cv.getBoundingClientRect(), k = size / r.width, px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k; const P = pts(); let best = -1, bd = 12; P.forEach((p, i) => { const [qx, qy] = toPx(p); const d = Math.hypot(qx - px, qy - py); if (d < bd) { bd = d; best = i; } }); return { i: best, px, py }; };
  cv.addEventListener('pointerdown', (e) => {
    const P = pts(); const n = near(e);
    if (n.i < 0) { // thêm điểm mới
      const q = fromPx(n.px, n.py); P.push(q); P.sort((a, b) => a[0] - b[0]); drag = P.indexOf(q);
    } else drag = n.i;
    cv.setPointerCapture(e.pointerId); onChange?.(); draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (drag < 0) return;
    const P = pts(), r = cv.getBoundingClientRect(), k = size / r.width;
    const q = fromPx((e.clientX - r.left) * k, (e.clientY - r.top) * k);
    if (drag === 0 || drag === P.length - 1) q[0] = P[drag][0]; // hai đầu chỉ đổi độ cao
    else q[0] = Math.min(P[drag + 1][0] - 0.01, Math.max(P[drag - 1][0] + 0.01, q[0]));
    P[drag] = q; onChange?.(); draw();
  });
  const up = () => { if (drag >= 0) { drag = -1; onCommit?.(); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('dblclick', (e) => { const n = near(e), P = pts(); if (n.i > 0 && n.i < P.length - 1) { P.splice(n.i, 1); onChange?.(); draw(); onCommit?.(); } });
  const tabs = h('div', { style: { display: 'flex', gap: '4px', justifyContent: 'center' } }, Object.entries(CURVE_CHANNELS).map(([k, name]) => {
    const b = h('button', { class: 'btn small' + (k === ch ? ' primary' : ''), onclick: () => { ch = k; [...tabs.children].forEach((x) => x.classList.remove('primary')); b.classList.add('primary'); draw(); } }, name);
    return b;
  }));
  const reset = h('button', { class: 'btn small', onclick: () => { const c = get(); Object.assign(c, defaultCurves()); onChange?.(); draw(); onCommit?.(); } }, '↺ Đặt lại đường cong');
  draw();
  return h('div', {}, tabs, cv, h('div', { style: { textAlign: 'center' } }, reset));
}
export { curvesActive };
