// Xem trước động khi rê chuột lên ô hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ / hoạt ảnh.
// Dùng MỘT bộ dựng WebGL nhỏ riêng (thẻ canvas 256×144) với cảnh mẫu vẽ bằng code; chỉ chạy khi đang rê chuột.
import { Compositor } from '../render/compositor.js';
import { createProject, createClip } from '../core/model.js';
import { runtime } from '../media/library.js';
import { TEXT_PRESETS } from '../core/textpresets.js';
import { newEffect } from '../core/actions.js';
import { h } from '../core/util.js';

const W = 1280, H = 720, RW = 256, RH = 144;
let comp = null, box = null, canvas = null, label = null, raf = 0, timer = 0, cur = null, failed = false;

function scene(kind) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const g = c.getContext('2d');
  if (kind === 'a') { // hoàng hôn trên núi
    const sky = g.createLinearGradient(0, 0, 0, 360); sky.addColorStop(0, '#312e81'); sky.addColorStop(0.55, '#db2777'); sky.addColorStop(1, '#fbbf24');
    g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
    g.fillStyle = '#fde68a'; g.beginPath(); g.arc(430, 200, 52, 0, 7); g.fill();
    for (const [col, y, a] of [['#7c3aed', 250, 70], ['#4c1d95', 285, 55], ['#1e1b4b', 320, 40]]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 360);
      for (let x = 0; x <= 640; x += 40) g.lineTo(x, y - Math.abs(Math.sin(x * 0.021 + y)) * a);
      g.lineTo(640, 360); g.fill();
    }
    g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) g.fillRect((i * 97) % 640, (i * 53) % 150, 2, 2);
  } else { // thành phố ban đêm xanh ngọc
    const sky = g.createLinearGradient(0, 0, 0, 360); sky.addColorStop(0, '#022c22'); sky.addColorStop(1, '#0e7490');
    g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
    for (let i = 0; i < 12; i++) {
      const bw = 40 + (i * 37) % 30, bh = 90 + (i * 71) % 160, x = i * 54;
      g.fillStyle = i % 2 ? '#134e4a' : '#164e63'; g.fillRect(x, 360 - bh, bw, bh);
      g.fillStyle = '#fef08a'; for (let y = 360 - bh + 8; y < 350; y += 16) for (let xx = x + 6; xx < x + bw - 6; xx += 12) if ((xx * y) % 5 < 2) g.fillRect(xx, y, 5, 8);
    }
    g.fillStyle = '#a7f3d0'; g.beginPath(); g.arc(120, 70, 30, 0, 7); g.fill();
  }
  return c;
}

function ensure() {
  if (comp || failed) return !failed;
  try {
    canvas = document.createElement('canvas');
    comp = new Compositor(canvas);
    comp.resize(RW, RH);
    runtime.set('__pv_a', { img: scene('a') });
    runtime.set('__pv_b', { img: scene('b') });
    label = h('div', { class: 'pv-label' });
    box = h('div', { class: 'hover-preview' }, canvas, label);
    document.body.append(box);
    return true;
  } catch (e) { failed = true; console.warn('xem trước động tắt:', e.message); return false; }
}

const img = (id, start, dur, extra = {}) => Object.assign(createClip('image', { mediaId: id }), { start, duration: dur, fit: 'cover' }, extra);

/** Dựng dự án mẫu + hàm thời gian cho từng loại ô */
function build(kind, id, def) {
  const p = createProject({ width: W, height: H });
  p.fps = 30;
  const tr = p.tracks[0];
  let loop = 2.4, mapT = (e) => e;
  if (kind === 'fx') {
    const c = img('__pv_a', 0, 4);
    if (id !== 'custom' && def) c.effects = [newEffect(id, def)];
    tr.clips = [c];
    mapT = (e) => e % 3;
  } else if (kind === 'filter') {
    const c = img('__pv_a', 0, 4);
    tr.clips = [c];
    mapT = (e, clip = c) => { const k = e % 2.4; clip.filter = { id, intensity: k < 0.5 ? 0 : k < 1.0 ? (k - 0.5) / 0.5 : 1 }; return 0; };
  } else if (kind === 'tr') {
    const a = img('__pv_a', 0, 1.2), b = img('__pv_b', 1.2, 1.2);
    b.transitionIn = { type: id, duration: 1.0, params: {} };
    tr.clips = [a, b];
    mapT = (e) => 0.45 + (e % 2.2) * 0.85; // 0.45 → 2.3 (A → chuyển → B)
  } else if (kind === 'text' || kind === 'textanim') {
    const bg = img('__pv_a', 0, 5);
    bg.adjust.brightness = -45; bg.adjust.saturation = -30; // nền tối hơn để chữ sáng màu vẫn đọc được
    const pr = TEXT_PRESETS[kind === 'text' ? id : 'title'] || TEXT_PRESETS.subtitle;
    const t = createClip('text', { text: kind === 'text' ? (pr.text && pr.text.length < 18 ? pr.text : 'Mink Pro Cut') : 'Mink Pro', style: { ...pr.style }, duration: 4 });
    t.start = 0;
    t.style.fontSize = Math.round((pr.style.fontSize || 80) * 0.75);
    if (kind === 'text' && pr.animIn) t.animIn = { by: 'char', ...pr.animIn };
    if (kind === 'text' && pr.animLoop) t.animLoop = { ...pr.animLoop };
    if (kind === 'textanim') {
      const { slot } = def;
      if (slot === 'animLoop') t.animLoop = { type: id, speed: 1 };
      else if (slot === 'animOut') t.animOut = { type: id, duration: 0.9, by: 'char' };
      else t.animIn = { type: id, duration: 0.9, by: 'char' };
      t.duration = 2.6;
      mapT = (e) => (slot === 'animLoop' ? e % 2.6 : e % 3.2);
    } else mapT = (e) => e % 3.2;
    t.transform.y = 0;
    p.tracks.splice(0, 0, { id: 'trk_pv', kind: 'visual', name: 't', muted: false, hidden: false, locked: false, clips: [t] });
    tr.clips = [bg];
  } else if (kind === 'vanim') { // hoạt ảnh vào/ra/lặp của video–ảnh
    const { slot } = def;
    const c = img('__pv_a', 0, 2.6, { fit: 'contain' });
    c.transform.scale = 0.62;
    if (slot === 'animLoop') c.animLoop = { type: id, speed: 1 };
    else c[slot] = { type: id, duration: 0.9 };
    const bg = img('__pv_b', 0, 2.6);
    tr.clips = [c];
    p.tracks.push({ id: 'trk_pv2', kind: 'visual', name: 'bg', muted: false, hidden: false, locked: false, clips: [bg] });
    mapT = (e) => e % 3;
  }
  return { p, mapT };
}

function frame(now) {
  if (!cur) return;
  const e = (now - cur.t0) / 1000;
  try {
    const t = cur.mapT(e);
    comp.render(cur.p, t, { project: cur.p, videoFor: () => null });
  } catch (err) { console.warn(err); stop(); return; }
  raf = requestAnimationFrame(frame);
}

export function stop() {
  clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; cur = null;
  if (box) box.style.display = 'none';
}

/** Hiện xem trước cạnh ô `anchor` sau độ trễ ngắn (tránh nháy khi lướt chuột nhanh) */
export function showPreview(kind, id, def, anchor, name) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!ensure()) return;
    // ảnh mẫu có thể đã bị xoá khi mở dự án khác
    if (!runtime.get('__pv_a')) { runtime.set('__pv_a', { img: scene('a') }); runtime.set('__pv_b', { img: scene('b') }); }
    let b;
    try { b = build(kind, id, def); } catch (e) { console.warn(e); return; }
    cur = { ...b, t0: performance.now() };
    label.textContent = name || '';
    box.style.display = 'block';
    const r = anchor.getBoundingClientRect();
    const left = r.right + RW + 36 > window.innerWidth ? Math.max(8, r.left - RW - 24) : r.right + 12; // ô nằm sát mép phải → hiện bên trái
    const top = Math.max(8, Math.min(window.innerHeight - RH - 40, r.top + r.height / 2 - RH / 2));
    box.style.left = left + 'px'; box.style.top = top + 'px';
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }, 140);
}

/** Gắn xem trước cho mọi ô con của `root` có thuộc tính tile._pv = [kind, id, def, name] */
export function attachHover(root) {
  root.addEventListener('mouseover', (e) => {
    const tile = e.target.closest?.('.tile');
    if (!tile || !tile._pv || tile === root._hov) return;
    root._hov = tile;
    showPreview(...tile._pv.slice(0, 3), tile, tile._pv[3]);
  });
  root.addEventListener('mouseleave', () => { root._hov = null; stop(); });
  root.addEventListener('mouseout', (e) => { if (!e.relatedTarget?.closest?.('.tile')) { root._hov = null; stop(); } });
  root.addEventListener('click', () => stop(), true);
}

// ---------- Ảnh thu nhỏ thật cho ô hiệu ứng / chuyển cảnh / bộ lọc / chữ (giống CapCut) ----------
// Dựng đúng hiệu ứng lên cảnh mẫu bằng cùng bộ dựng WebGL, chụp một khung đại diện; làm lười (chỉ khi ô lọt vào màn hình), mỗi lần một ô để không giật.
const THUMB_E = { fx: 1.0, filter: 1.2, tr: 0.88, text: 1.6, textanim: 1.4, vanim: 1.4 }; // thời điểm (giây trong mô phỏng) chụp khung đại diện
const thumbCache = new Map();
const thumbQueue = [];
let thumbBusy = false;

function thumbKey(kind, id, def) { return `${kind}:${id}:${def?.slot || ''}`; }

function pumpThumbs() {
  if (thumbBusy) return;
  const job = thumbQueue.shift();
  if (!job) return;
  thumbBusy = true;
  setTimeout(() => {
    let url = null;
    try {
      if (ensure()) {
        if (!runtime.get('__pv_a')) { runtime.set('__pv_a', { img: scene('a') }); runtime.set('__pv_b', { img: scene('b') }); }
        const b = build(job.kind, job.id, job.def);
        const t = b.mapT(THUMB_E[job.kind] ?? 1);
        comp.render(b.p, t, { project: b.p, videoFor: () => null });
        url = canvas.toDataURL('image/jpeg', 0.82);
      }
    } catch (e) { console.warn('ảnh thu nhỏ:', e.message); }
    thumbCache.set(job.key, url);
    job.resolve(url);
    thumbBusy = false;
    pumpThumbs();
  }, 0);
}

/** Trả về Promise<dataURL | null> của ảnh thu nhỏ; kết quả được nhớ lại */
export function thumbURL(kind, id, def) {
  const key = thumbKey(kind, id, def);
  if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
  return new Promise((resolve) => { thumbQueue.push({ kind, id, def, key, resolve }); pumpThumbs(); });
}
