// Xem trước động khi rê chuột lên ô hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ / hoạt ảnh.
// Dùng MỘT bộ dựng WebGL nhỏ riêng (thẻ canvas 256×144) với cảnh mẫu vẽ bằng code; chỉ chạy khi đang rê chuột.
import { Compositor } from '../render/compositor.js';
import { createProject, createClip } from '../core/model.js';
import { runtime } from '../media/library.js';
import { TEXT_PRESETS } from '../core/textpresets.js';
import { TEXT_ANIM_LOOP } from '../core/textanim.js';
import { newEffect } from '../core/actions.js';
import { EFFECTS } from '../render/shaders.js';
import { h } from '../core/util.js';
import { buildTemplate, drawBackground, drawSlot, slotLayers } from '../tools/builtin_templates.js';

const W = 1280, H = 720, RW = 256, RH = 144;
let comp = null, box = null, canvas = null, label = null, raf = 0, timer = 0, cur = null, failed = false;

// Mọi ảnh thu nhỏ dùng CHUNG một cảnh mẫu có nhân vật (linh vật Mink) như CapCut dùng ảnh người mẫu,
// để người mới nhìn là biết hiệu ứng làm gì: cảnh A (nền tím-hồng, Mink chào) và cảnh B (nền xanh ngọc, Mink mừng) cho chuyển cảnh.
const MASCOT_SRC = { a: 'assets/mascot/mink_chao.webp', b: 'assets/mascot/mink_mung.webp' };
const mascotImg = {};
let userImg = null; // ảnh mẫu do người dùng chọn (thay cho linh vật), lưu trong IndexedDB kv 'sampleImage'
const sampleReady = import('../core/db.js').then(({ dbGet }) => dbGet('kv', 'sampleImage')).then(async (blob) => {
  if (blob) { try { userImg = await createImageBitmap(blob); } catch { /* bỏ qua */ } }
  const { dbGet } = await import('../core/db.js'); sampleTag = userImg ? (await dbGet('kv', 'sampleTag')) || 'u' : 'mink';
}).catch(() => {});
const mascotReady = Promise.all(Object.entries(MASCOT_SRC).map(([k, src]) => new Promise((res) => {
  const im = new Image(); im.onload = () => { mascotImg[k] = im; res(); }; im.onerror = () => res(); im.src = src;
})));

function userScene(kind) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const g = c.getContext('2d');
  const r = Math.max(640 / userImg.width, 360 / userImg.height), w = userImg.width * r, hh = userImg.height * r;
  if (kind === 'b') { g.filter = 'hue-rotate(150deg) saturate(1.15)'; g.translate(640, 0); g.scale(-1, 1); } // cảnh B: cùng ảnh, đổi màu + lật gương để thấy rõ chuyển cảnh
  g.drawImage(userImg, (640 - w) / 2, (360 - hh) / 2, w, hh);
  return c;
}

function scene(kind) {
  if (userImg) return userScene(kind);
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  const g = c.getContext('2d');
  const A = kind === 'a';
  const sky = g.createLinearGradient(0, 0, 640, 360);
  if (A) { sky.addColorStop(0, '#4c1d95'); sky.addColorStop(0.5, '#c026d3'); sky.addColorStop(1, '#fb7185'); }
  else { sky.addColorStop(0, '#064e3b'); sky.addColorStop(0.5, '#0891b2'); sky.addColorStop(1, '#38bdf8'); }
  g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
  // chi tiết nền để hiệu ứng (méo, mờ, glitch…) dễ nhìn thấy: dải sáng chéo, chấm sáng, sàn kẻ ô
  g.save(); g.globalAlpha = 0.14; g.fillStyle = '#fff';
  for (let i = -2; i < 9; i++) { g.beginPath(); g.moveTo(i * 90, 0); g.lineTo(i * 90 + 38, 0); g.lineTo(i * 90 - 150, 360); g.lineTo(i * 90 - 188, 360); g.fill(); }
  g.restore();
  for (let i = 0; i < 34; i++) { const x = (i * 97 + (A ? 20 : 60)) % 640, y = (i * 53) % 220, r = 2 + (i % 4); g.fillStyle = `rgba(255,255,255,${0.35 + (i % 3) * 0.2})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  g.fillStyle = A ? '#2e1065' : '#042f2e'; g.fillRect(0, 290, 640, 70);
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2;
  for (let x = -200; x <= 840; x += 70) { g.beginPath(); g.moveTo(320 + (x - 320) * 0.3, 290); g.lineTo(x, 360); g.stroke(); }
  for (let y = 300; y < 360; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(640, y); g.stroke(); }
  // chữ “MINK” lớn phía sau nhân vật (để thấy hiệu ứng lên chữ / cạnh sắc)
  g.font = '900 120px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.2)'; g.fillText('MINK', A ? 190 : 450, 190);
  const im = mascotImg[kind];
  if (im) { const h = 330, w = im.width * h / im.height; g.drawImage(im, (A ? 380 : 260) - w / 2, 360 - h + 8, w, h); }
  return c;
}

function ensure() {
  if (comp || failed) return !failed;
  try {
    canvas = document.createElement('canvas');
    comp = new Compositor(canvas);
    comp.resize(RW, RH);
    label = h('div', { class: 'pv-label' });
    box = h('div', { class: 'hover-preview' }, canvas, label);
    document.body.append(box);
    return true;
  } catch (e) { failed = true; console.warn('xem trước động tắt:', e.message); return false; }
}

const img = (id, start, dur, extra = {}) => Object.assign(createClip('image', { mediaId: id }), { start, duration: dur, fit: 'cover' }, extra);

/** Mẫu dự án dựng sẵn: dựng đúng dự án (khung hình riêng), phát từ đầu đến hết rồi lặp */
function buildProjectPreview(tpl) {
  const mid = '__tpl_' + tpl.id;
  if (!runtime.get(mid)) runtime.set(mid, { img: drawBackground(tpl, 640, Math.round(640 * ({ '16:9': 9 / 16, '9:16': 16 / 9, '1:1': 1 }[tpl.aspect] || 9 / 16))) });
  const slotIds = slotLayers(tpl).map((L, i) => {
    const sid = `__tpl_${tpl.id}_slot${i}`;
    if (!runtime.get(sid)) runtime.set(sid, { img: drawSlot(L, 640, Math.round(640 * ({ '16:9': 9 / 16, '9:16': 16 / 9, '1:1': 1 }[tpl.aspect] || 9 / 16))) });
    return sid;
  });
  const p = buildTemplate(tpl, mid, slotIds); p.fps = 30;
  const fh = 200, fw = Math.round(fh * p.width / p.height);
  const fonts = new Set(); for (const t of p.tracks) for (const c of t.clips) if (c.type === 'text' && c.style.fontFamily) fonts.add(c.style.fontFamily);
  return { p, mapT: (e) => e, size: [fw, fh], len: tpl.dur, fonts: [...fonts] };
}

/** Dựng dự án mẫu + hàm thời gian cho từng loại ô */
function build(kind, id, def) {
  if (kind === 'project') return buildProjectPreview(def);
  const p = createProject({ width: W, height: H });
  p.fps = 30;
  const tr = p.tracks[0];
  let loop = 2.4, mapT = (e) => e;
  if (kind === 'fx') {
    const c = img('__pv_a', 0, 4);
    if (id !== 'custom' && def) c.effects = [newEffect(id, def)];
    tr.clips = [c];
    mapT = (e) => e % 3;
  } else if (kind === 'lut') { // LUT trong thư viện: ảnh mẫu qua LUT, đứng yên (cường độ 100%)
    const c = img('__pv_a', 0, 4);
    c.effects = [{ ...newEffect('lut', EFFECTS.lut), lutId: 'lutlib:' + id }];
    tr.clips = [c];
    mapT = () => 1;
  } else if (kind === 'filter') {
    const c = img('__pv_a', 0, 4);
    tr.clips = [c];
    mapT = (e, clip = c) => { const k = e % 2.4; clip.filter = { id, intensity: k < 0.5 ? 0 : k < 1.0 ? (k - 0.5) / 0.5 : 1 }; return 0; };
  } else if (kind === 'tr') {
    const a = img('__pv_a', 0, 1.2), b = img('__pv_b', 1.2, 1.2);
    b.transitionIn = { type: id, duration: 1.0, params: {} };
    tr.clips = [a, b];
    mapT = (e) => 0.45 + (e % 2.2) * 0.85; // 0.45 → 2.3 (A → chuyển → B)
  } else if (kind === 'text' || kind === 'textanim' || kind === 'textfx') {
    const bg = img('__pv_a', 0, 5);
    bg.adjust.brightness = -45; bg.adjust.saturation = -30; // nền tối hơn để chữ sáng màu vẫn đọc được
    const pr = TEXT_PRESETS[kind === 'text' ? id : 'title'] || TEXT_PRESETS.subtitle;
    const prs = kind === 'textfx' ? { ...pr, style: { ...pr.style, ...(def?.style || {}) } } : pr;
    const t = createClip('text', { text: kind === 'text' ? (pr.text && pr.text.length < 18 ? pr.text : 'Mink Pro Cut') : 'Mink Pro', style: { ...prs.style }, duration: 4 });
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
    } else if (kind === 'textfx') {
      t.animLoop = { type: Object.keys(TEXT_ANIM_LOOP)[0], speed: 1 }; // chữ nhún nhẹ để thấy hiệu ứng “sống”
      mapT = (e) => e % 3.2;
    } else mapT = (e) => e % 3.2;
    t.transform.y = 0;
    p.tracks.splice(0, 0, { id: 'trk_pv', kind: 'visual', name: 't', muted: false, hidden: false, locked: false, clips: [t] });
    tr.clips = [bg];
  } else if (kind === 'sticker') { // nhãn dán emoji: bật ra (pop) rồi lơ lửng như khi thêm vào dự án
    const bg = img('__pv_a', 0, 5);
    bg.adjust.brightness = -40; bg.adjust.saturation = -25;
    const t = createClip('text', { text: id, duration: 3, style: { fontSize: 230, bold: false, strokeWidth: 0 } });
    t.sticker = true; t.start = 0; t.animIn = { type: 'pop', duration: 0.45 }; t.animLoop = { type: 'float', speed: 1 };
    p.tracks.splice(0, 0, { id: 'trk_pv', kind: 'visual', name: 't', muted: false, hidden: false, locked: false, clips: [t] });
    tr.clips = [bg];
    mapT = (e) => e % 3;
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

// ---------- Ảnh thu nhỏ ĐỘNG cho ô hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ (giống CapCut) ----------
// Dựng đúng hiệu ứng lên cảnh mẫu chung bằng cùng bộ dựng WebGL, chụp N khung rải đều một vòng lặp rồi ghép thành dải ảnh (sprite);
// ô hiển thị dải ảnh đó bằng CSS steps() nên chạy liên tục mà gần như không tốn GPU. Làm lười (chỉ khi ô hiện ra), mỗi lần một ô.
const THUMB_N = 8, TW = 192, TH = 120;
const LOOP = { fx: 3, filter: 2.4, tr: 2.2, text: 3.2, textanim: 3.2, textfx: 3.2, vanim: 3, sticker: 3, lut: 2 }; // độ dài vòng lặp mô phỏng (giây)
const thumbCache = new Map(), thumbPending = new Map();
const THUMB_VER = 'v1';
let sampleTag = 'mink'; // đổi khi người dùng đổi ảnh mẫu → bỏ ảnh đã lưu
const thumbQueue = [];
let thumbBusy = false;

function thumbKey(kind, id, def) { return `${kind}:${id}:${kind === 'project' ? JSON.stringify(def.layers).length : def?.slot || ''}`; }

function pumpThumbs() {
  if (thumbBusy) return;
  const job = thumbQueue.shift();
  if (!job) return;
  thumbBusy = true;
  setTimeout(async () => {
    await Promise.all([mascotReady, sampleReady]);
    let res = null;
    try {
      if (ensure()) {
        if (!runtime.get('__pv_a')) { runtime.set('__pv_a', { img: scene('a') }); runtime.set('__pv_b', { img: scene('b') }); }
        if (job.def?.prepare) await job.def.prepare();
        const b = build(job.kind, job.id, job.def);
        if (b.fonts) await Promise.all(b.fonts.map((f) => document.fonts?.load(`700 40px "${f}"`).catch(() => {})));
        const fw = b.size ? b.size[0] : TW, fh = b.size ? b.size[1] : TH; // mẫu dự án có khung hình riêng (dọc / vuông / ngang)
        if (b.size) comp.resize(fw, fh);
        const sheet = document.createElement('canvas'); sheet.width = fw * THUMB_N; sheet.height = fh;
        const g = sheet.getContext('2d');
        const len = b.len ?? LOOP[job.kind] ?? 3;
        const sw = RH * (TW / TH); // cắt hai bên để vừa tỉ lệ 16:10 của ô
        for (let i = 0; i < THUMB_N; i++) {
          const t = b.mapT(len * i / (THUMB_N - 1) * (job.kind === 'project' ? 0.88 : 0.97));
          comp.render(b.p, t, { project: b.p, videoFor: () => null });
          if (b.size) g.drawImage(canvas, i * fw, 0, fw, fh); else g.drawImage(canvas, (RW - sw) / 2, 0, sw, RH, i * TW, 0, TW, TH);
        }
        if (b.size) comp.resize(RW, RH);
        res = { url: sheet.toDataURL('image/jpeg', 0.8), n: THUMB_N, dur: Math.max(1.2, len * 0.6) };
      }
    } catch (e) { console.warn('ảnh thu nhỏ:', e.message); }
    thumbCache.set(job.key, res);
    if (res) import('../core/db.js').then(({ dbPut }) => dbPut('kv', 'th:' + THUMB_VER + ':' + sampleTag + ':' + job.key, res));
    job.resolve(res);
    thumbBusy = false;
    pumpThumbs();
  }, 0);
}

/** Trả về Promise<{url, n, dur} | null>: dải n khung (ngang) của ảnh thu nhỏ động; kết quả được nhớ lại */
export function thumbURL(kind, id, def) {
  const key = thumbKey(kind, id, def);
  if (thumbCache.has(key)) return Promise.resolve(thumbCache.get(key));
  if (thumbPending.has(key)) return thumbPending.get(key);
  const pr = (async () => {
    // ảnh đã dựng lần trước nằm trong IndexedDB → hiện ngay, khỏi dựng lại
    await sampleReady;
    const { dbGet } = await import('../core/db.js');
    const saved = await dbGet('kv', 'th:' + THUMB_VER + ':' + sampleTag + ':' + key).catch(() => null);
    if (saved?.url) { thumbCache.set(key, saved); return saved; }
    return new Promise((resolve) => { thumbQueue.push({ kind, id, def, key, resolve }); pumpThumbs(); });
  })().finally(() => thumbPending.delete(key));
  thumbPending.set(key, pr);
  return pr;
}

/** Đổi ảnh mẫu dùng cho mọi ảnh minh họa (null = trở về linh vật mặc định) */
export async function setSampleImage(file) {
  const { dbPut, dbDel, dbKeys } = await import('../core/db.js');
  if (file) { userImg = await createImageBitmap(file); sampleTag = 'u' + Date.now(); await dbPut('kv', 'sampleImage', file); await dbPut('kv', 'sampleTag', sampleTag); } else { userImg = null; sampleTag = 'mink'; await dbDel('kv', 'sampleImage'); }
  for (const k of await dbKeys('kv')) if (String(k).startsWith('th:') && !String(k).includes(':' + sampleTag + ':')) dbDel('kv', k); // dọn ảnh của ảnh mẫu cũ
  thumbCache.clear(); thumbQueue.length = 0;
  runtime.delete('__pv_a'); runtime.delete('__pv_b');
}
