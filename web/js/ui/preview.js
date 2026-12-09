// Khung xem trước: bố cục, hộp chọn kéo/xoay/thu phóng trực tiếp, lưới, biểu đồ màu, đo âm lượng
import { state, bus, touch, commit, select, toast } from '../core/store.js';
import { perf } from '../core/perf.js';
import { findClip, visualTracks, setKeyframe, propValue, clipEnd } from '../core/model.js';
import { Compositor } from '../render/compositor.js';
import { player } from '../engine/playback.js';
import { h, clamp } from '../core/util.js';
import { isFxDrag, applyDrop, topVisualClipAt, dropHint, FX_MIME } from './dropfx.js';
import { dragState } from './thumbtile.js';

/** Đặt thuộc tính biến đổi, tôn trọng keyframe nếu thuộc tính đang có keyframe */
export function setProp(clip, prop, v) {
  const local = clamp(state.time - clip.start, 0, clip.duration);
  if (clip.keyframes?.[prop]?.length) setKeyframe(clip, prop, local, v);
  else if (prop === 'volume') clip.volume = v;
  else clip.transform[prop] = v;
}

export class Preview {
  constructor() {
    this.stage = document.getElementById('stage');
    // thả hiệu ứng / bộ lọc / chuyển cảnh / chữ lên khung hình: áp cho clip đang chọn (hoặc clip trên cùng tại đầu phát)
    const target = () => {
      const sel = state.selection.map((id) => findClip(state.project, id)).find((x) => x && x.clip.type !== 'audio');
      return sel?.clip || topVisualClipAt(state.time);
    };
    this.stage.addEventListener('dragover', (e) => {
      if (!isFxDrag(e)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const pl = dragState.payload, c = pl && pl.kind !== 'text' && pl.kind !== 'sticker' ? target() : null;
      this.stage.dataset.drop = dropHint(pl, !!c);
      this.stage.classList.add('fx-drop');
    });
    const endDrop = () => this.stage.classList.remove('fx-drop');
    this.stage.addEventListener('dragleave', (e) => { if (!this.stage.contains(e.relatedTarget)) endDrop(); });
    addEventListener('dragend', endDrop);
    this.stage.addEventListener('drop', (e) => {
      if (!isFxDrag(e)) return;
      e.preventDefault(); e.stopPropagation(); endDrop();
      let pl = dragState.payload;
      try { pl = JSON.parse(e.dataTransfer.getData(FX_MIME)) || pl; } catch { /* dùng bản lưu */ }
      const c = pl && pl.kind !== 'text' && pl.kind !== 'sticker' ? target() : null;
      applyDrop(pl, { clipId: c?.id || null, time: state.time });
    });
    this.frameEl = document.getElementById('frame');
    this.canvas = document.getElementById('preview');
    this.guides = document.getElementById('guides');
    this.overlay = document.getElementById('overlay');
    this.comp = new Compositor(this.canvas);
    this.comp.onAsync = () => player.requestRender(); // khung HDR chuyển xong → dựng lại
    this.comp.onRestored = () => { toast('Đã khôi phục bộ dựng GPU', 'ok'); this.layout(); };
    player.init(this.comp);
    bus.on('perf', () => this.layout());
    new ResizeObserver(() => this.layout()).observe(this.stage);
    let lastDims = '';
    bus.on('project', () => {
      const d = `${state.project.width}x${state.project.height}`;
      if (d !== lastDims) { lastDims = d; this.layout(); }
    });
    bus.on('resize', () => this.layout());
    bus.on('rendered', () => { this.drawOverlay(); this.scopes(); });
    const sc = document.getElementById('histo'); // nhấp vào biểu đồ để đổi kiểu: histogram → waveform → vectorscope
    if (sc) {
      sc.style.cursor = 'pointer'; sc.title = 'Nhấp để đổi kiểu: biểu đồ RGB / waveform / RGB parade / vectorscope';
      sc.addEventListener('click', () => { state.scopeMode = ({ histo: 'wave', wave: 'parade', parade: 'vector', vector: 'histo' })[state.scopeMode || 'histo']; this.lastScope = 0; this.scopes(); });
    }
    bus.on('selection', () => this.drawOverlay());
    bus.on('meter', (pk) => { this.meter.style.height = Math.min(100, Math.sqrt(pk) * 100) + '%'; });
    bus.on('playstate', () => { if (!state.playing) this.meter.style.height = '0'; });
    this.meter = document.querySelector('#meter > div');
    this.overlay.addEventListener('pointerdown', (e) => this.pick(e));
    this.layout();
  }

  layout() {
    const p = state.project;
    const sw = this.stage.clientWidth - 24, sh = this.stage.clientHeight - 24;
    if (sw <= 0 || sh <= 0) return;
    const k = Math.min(sw / p.width, sh / p.height);
    const cw = Math.floor(p.width * k), ch = Math.floor(p.height * k);
    this.frameEl.style.width = cw + 'px';
    this.frameEl.style.height = ch + 'px';
    this.k = k;
    const dpr = devicePixelRatio || 1;
    const q = perf.eco ? Math.min(state.previewQuality, 0.4) : state.previewQuality;
    // độ phân giải dựng = % độ phân giải dự án, không vượt quá kích thước hiển thị (trừ khi chọn 100%)
    const r = q >= 1 ? 1 : Math.max(0.15, Math.min(q, (cw * dpr) / p.width));
    this.comp.resize(p.width * r, p.height * r);
    this.guides.width = cw * dpr; this.guides.height = ch * dpr;
    this.drawGuides();
    player.requestRender();
  }

  drawGuides() {
    const g = this.guides.getContext('2d');
    const W = this.guides.width, H = this.guides.height;
    g.clearRect(0, 0, W, H);
    const mode = state.guides;
    if (mode === 'none') return;
    g.lineWidth = Math.max(1, devicePixelRatio);
    g.strokeStyle = '#ffffff88';
    g.setLineDash([6, 6]);
    if (mode === 'thirds') {
      g.beginPath();
      for (const f of [1 / 3, 2 / 3]) { g.moveTo(W * f, 0); g.lineTo(W * f, H); g.moveTo(0, H * f); g.lineTo(W, H * f); }
      g.stroke();
    } else if (mode === 'safe') {
      g.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9);
      g.strokeStyle = '#facc1588';
      g.strokeRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8);
    } else if (mode === 'center') {
      g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    } else if (mode === 'tiktok') {
      g.setLineDash([]);
      g.fillStyle = '#ef444430';
      g.fillRect(0, 0, W, H * 0.12);
      g.fillRect(0, H * 0.8, W, H * 0.2);
      g.fillRect(W * 0.85, H * 0.35, W * 0.15, H * 0.45);
      g.fillStyle = '#fff';
      g.font = `${12 * devicePixelRatio}px system-ui`;
      g.fillText('Vùng bị giao diện che (TikTok/Reels/Shorts)', 8 * devicePixelRatio, H * 0.12 - 6 * devicePixelRatio);
    }
  }

  /** Chọn clip bằng cách nhấp vào khung hình */
  pick(e) {
    if (e.target !== this.overlay) return;
    const r = this.overlay.getBoundingClientRect();
    const px = (e.clientX - r.left) / this.k, py = (e.clientY - r.top) / this.k;
    const t = state.time;
    for (const track of visualTracks(state.project)) {
      if (track.hidden || track.locked) continue;
      for (const c of track.clips) {
        if (t < c.start || t >= clipEnd(c) || c.type === 'adjust') continue;
        const g = this.comp.geoms.get(c.id);
        if (!g) continue;
        const a = (-g.rot * Math.PI) / 180;
        const dx = px - g.cx, dy = py - g.cy;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(lx) <= Math.abs(g.w) / 2 && Math.abs(ly) <= Math.abs(g.h) / 2) {
          select(c.id);
          requestAnimationFrame(() => this.box?.dispatchEvent(new PointerEvent('pointerdown', e)));
          return;
        }
      }
    }
    select([]);
  }

  drawOverlay() {
    this.updateFitBar();
    const id = state.selection.length === 1 ? state.selection[0] : null;
    const f = id && findClip(state.project, id);
    const g = f && this.comp.geoms.get(id);
    if (!f || !g || f.clip.type === 'audio' || f.clip.type === 'adjust') { this.box?.remove(); this.box = null; return; }
    if (!this.box) {
      // 4 góc = co dãn đều · 4 cạnh = kéo giãn theo một trục · chấm trên = xoay
      this.box = h('div', { class: 'sel-box' },
        ...['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'].map((k) => h('div', { class: 'h ' + k, 'data-h': k })),
        h('div', { class: 'h rot', title: 'Xoay (giữ Shift: nhảy 15°)' }), h('div', { class: 'sel-info' }));
      this.box.addEventListener('pointerdown', (e) => this.drag(e));
      this.box.addEventListener('dblclick', (e) => { if (!e.target.classList.contains('h')) this.applyFit(f.clip, f.clip.fit === 'cover' ? 'contain' : 'cover'); });
      this.overlay.append(this.box);
    }
    const k = this.k;
    Object.assign(this.box.style, {
      left: (g.cx - Math.abs(g.w) / 2) * k + 'px', top: (g.cy - Math.abs(g.h) / 2) * k + 'px',
      width: Math.abs(g.w) * k + 'px', height: Math.abs(g.h) * k + 'px', transform: `rotate(${g.rot}deg)`,
    });
    this.box.dataset.id = id;
    this.box.classList.toggle('tiny', Math.min(Math.abs(g.w), Math.abs(g.h)) * k < 56); // hộp nhỏ: tay cầm cạnh ẩn, chỉ còn 4 góc
    const info = this.box.querySelector('.sel-info');
    if (info) info.textContent = `${Math.round(Math.abs(g.w))}×${Math.round(Math.abs(g.h))}`;
  }

  /** Đặt lại khung cho clip: 'cover' = đầy khung, 'contain' = vừa khung, 'fill' = kéo giãn kín khung; đưa vị trí / tỉ lệ về mặc định */
  applyFit(clip, mode, quiet = false) {
    clip.fit = mode;
    Object.assign(clip.transform, { x: 0, y: 0, scale: 1, rotation: 0, sx: 1, sy: 1 });
    for (const kk of ['x', 'y', 'scale', 'rotation']) if (clip.keyframes?.[kk]) delete clip.keyframes[kk];
    if (!quiet) commit({ cover: 'Đầy khung', contain: 'Vừa khung', fill: 'Kéo giãn kín khung' }[mode] || 'Đặt khung');
  }

  /** Thanh chỉnh khung nhanh (nổi trên khung xem trước) cho các clip hình đang chọn */
  updateFitBar() {
    const items = state.selection.map((id) => findClip(state.project, id)).filter((x) => x && x.clip.type !== 'audio' && x.clip.type !== 'adjust');
    if (!items.length) { this.fitBar?.remove(); this.fitBar = null; return; }
    const canFit = items.some((x) => x.clip.type !== 'text');
    const key = items.map((x) => x.clip.id + ':' + x.clip.fit).join(',');
    if (this.fitBar && this.fitBar.dataset.key === key) return;
    this.fitBar?.remove();
    const run = (mode) => { for (const { clip } of items) { if (mode === 'reset') this.applyFit(clip, clip.fit === 'none' ? 'none' : clip.fit, true); else if (clip.type !== 'text') this.applyFit(clip, mode, true); } commit(mode === 'reset' ? 'Đặt lại biến đổi' : 'Chỉnh khung'); };
    const btn = (mode, label, title) => h('button', { class: 'fb' + (items.length === 1 && items[0].clip.fit === mode ? ' on' : ''), title, onclick: () => run(mode) }, label);
    this.fitBar = h('div', { class: 'fitbar', 'data-key': key },
      canFit ? btn('cover', '▣ Đầy khung', 'Phóng đầy khung hình, cắt phần thừa (mặc định)') : null,
      canFit ? btn('contain', '▢ Vừa khung', 'Hiện trọn ảnh, có thể còn viền') : null,
      canFit ? btn('fill', '⬌ Kéo giãn', 'Kéo giãn ảnh kín khung (méo tỉ lệ)') : null,
      btn('reset', '↺ Đặt lại', 'Đưa vị trí / tỉ lệ / xoay / kéo giãn về mặc định'));
    this.stage.append(this.fitBar);
  }

  drag(e) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const f = findClip(state.project, this.box.dataset.id);
    if (!f) return;
    const clip = f.clip;
    const hk = e.target.dataset?.h || null;
    const mode = e.target.classList.contains('rot') ? 'rot' : hk && hk.length === 2 ? 'corner' : hk ? 'side' : 'move';
    if (clip.type === 'text' && mode === 'side') return;
    try { this.box.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    const local = clamp(state.time - clip.start, 0, clip.duration);
    const r = this.overlay.getBoundingClientRect();
    const g = this.comp.geoms.get(clip.id);
    const cxs = r.left + g.cx * this.k, cys = r.top + g.cy * this.k;
    const x0 = e.clientX, y0 = e.clientY;
    const o = { x: propValue(clip, 'x', local), y: propValue(clip, 'y', local), scale: propValue(clip, 'scale', local), rotation: propValue(clip, 'rotation', local), sx: clip.transform.sx ?? 1, sy: clip.transform.sy ?? 1, gw: Math.abs(g.w), gh: Math.abs(g.h) };
    const d0 = Math.hypot(x0 - cxs, y0 - cys);
    const a0 = Math.atan2(y0 - cys, x0 - cxs);
    const ra = (g.rot * Math.PI) / 180, ux = Math.cos(ra), uy = Math.sin(ra); // trục ngang của hộp (trên màn hình)
    const lx0 = (x0 - cxs) * ux + (y0 - cys) * uy, ly0 = -(x0 - cxs) * uy + (y0 - cys) * ux;
    const W = state.project.width, H = state.project.height;
    let moved = false, raf = 0, last = null;
    const apply = () => {
      raf = 0;
      const ev = last; if (!ev) return;
      if (mode === 'move') {
        let nx = o.x + (ev.clientX - x0) / this.k, ny = o.y + (ev.clientY - y0) / this.k;
        if (!ev.altKey) { // hít vào tâm khung và mép khung (khi chưa xoay)
          const tx = W * 0.012, ty = H * 0.012;
          if (Math.abs(nx) < tx) nx = 0; if (Math.abs(ny) < ty) ny = 0;
          if (Math.abs(g.rot) < 0.5) {
            for (const e2 of [-o.gw / 2, o.gw / 2]) { const t = e2 < 0 ? -W / 2 - e2 : W / 2 - e2; if (Math.abs(nx - t) < tx) nx = t; }
            for (const e2 of [-o.gh / 2, o.gh / 2]) { const t = e2 < 0 ? -H / 2 - e2 : H / 2 - e2; if (Math.abs(ny - t) < ty) ny = t; }
          }
        }
        setProp(clip, 'x', Math.round(nx)); setProp(clip, 'y', Math.round(ny));
      } else if (mode === 'corner') {
        const px = ev.clientX - cxs, py = ev.clientY - cys;
        if (ev.shiftKey && clip.type !== 'text') { // tự do: mỗi trục một tỉ lệ
          const lx = px * ux + py * uy, ly = -px * uy + py * ux;
          clip.transform.sx = clamp(+(o.sx * Math.abs(lx / (Math.abs(lx0) < 4 ? 4 * Math.sign(lx0 || 1) : lx0))).toFixed(3), 0.05, 20);
          clip.transform.sy = clamp(+(o.sy * Math.abs(ly / (Math.abs(ly0) < 4 ? 4 * Math.sign(ly0 || 1) : ly0))).toFixed(3), 0.05, 20);
        } else {
          const d = Math.hypot(px, py);
          let ns = clamp(+(o.scale * (d / Math.max(4, d0))).toFixed(3), 0.02, 20);
          if (Math.abs(ns - 1) < 0.025) ns = 1; // hít về 100%
          setProp(clip, 'scale', ns);
        }
      } else if (mode === 'side') {
        // kéo một cạnh: đổi kích thước theo trục đó, cạnh đối diện đứng yên (giữ Alt: co dãn từ tâm)
        const horiz = hk === 'l' || hk === 'r';
        const sgn = hk === 'r' || hk === 'b' ? 1 : -1;
        const ax = horiz ? ux : -uy, ay = horiz ? uy : ux; // vectơ trục (màn hình)
        const delta = ((ev.clientX - x0) * ax + (ev.clientY - y0) * ay) * sgn / this.k; // px dự án, dương = to ra
        const base = horiz ? o.gw : o.gh;
        const nw = Math.max(8, base + (ev.altKey ? 2 * delta : delta));
        const ratio = nw / base;
        if (horiz) clip.transform.sx = clamp(+(o.sx * ratio).toFixed(3), 0.05, 20); else clip.transform.sy = clamp(+(o.sy * ratio).toFixed(3), 0.05, 20);
        if (!ev.altKey) { const sh = ((nw - base) / 2) * sgn; setProp(clip, 'x', Math.round(o.x + ax * sh)); setProp(clip, 'y', Math.round(o.y + ay * sh)); }
      } else {
        const a = Math.atan2(ev.clientY - cys, ev.clientX - cxs);
        let deg = o.rotation + ((a - a0) * 180) / Math.PI;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        setProp(clip, 'rotation', +deg.toFixed(1));
      }
      moved = true;
      touch();
      player.requestRender();
    };
    const move = (ev) => { last = ev; if (!raf) raf = requestAnimationFrame(apply); }; // gộp theo khung hình → kéo mượt, không dồn việc dựng
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (raf) { cancelAnimationFrame(raf); apply(); }
      if (moved) commit({ move: 'Di chuyển trên khung hình', rot: 'Xoay trên khung hình', side: 'Kéo giãn trên khung hình' }[mode] || 'Co dãn trên khung hình');
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  scopes() {
    if (!state.scopes || perf.eco) return;
    const now = performance.now();
    if (now - (this.lastScope || 0) < 150) return;
    this.lastScope = now;
    const px = this.comp.readSmall(160, 90);
    if (!px) return;
    const c = document.getElementById('histo');
    const mode = state.scopeMode || 'histo';
    const label = document.querySelector('#scopes .scope-label');
    if (label) label.textContent = { histo: 'Biểu đồ RGB', wave: 'Waveform (độ sáng)', parade: 'RGB parade', vector: 'Vectorscope (màu)' }[mode] + ' · nhấp để đổi';
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 110);
    if (mode === 'wave') return drawWaveform(g, px, 160, 90);
    if (mode === 'parade') return drawParade(g, px, 160, 90);
    if (mode === 'vector') return drawVectorscope(g, px);
    const bins = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    for (let i = 0; i < px.length; i += 4) {
      bins[0][px[i]]++; bins[1][px[i + 1]]++; bins[2][px[i + 2]]++;
      bins[3][Math.round(px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722)]++;
    }
    g.globalCompositeOperation = 'lighter';
    const max = Math.max(1, ...bins.slice(0, 3).map((b) => Math.max(...b.slice(2, 254))));
    const cols = ['#ff3b3b', '#3bff6a', '#3b8bff', '#ffffff55'];
    bins.forEach((b, j) => {
      g.fillStyle = cols[j];
      g.beginPath(); g.moveTo(0, 110);
      for (let i = 0; i < 256; i++) g.lineTo(i, 110 - Math.min(110, (b[i] / max) * 105));
      g.lineTo(255, 110); g.fill();
    });
    g.globalCompositeOperation = 'source-over';
  }

  snapshot() {
    return new Promise((res) => this.canvas.toBlob(res, 'image/png'));
  }
}

/** Waveform: mỗi cột ảnh → độ sáng (Rec.709) theo chiều dọc; vùng sáng đậm = nhiều điểm ảnh ở mức đó */
export function waveformData(px, w, h, W = 256, H = 110) {
  const acc = new Float32Array(W * H);
  for (let x = 0; x < w; x++) {
    const X = Math.min(W - 1, Math.floor((x * W) / w));
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      const l = (px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722) / 255;
      acc[(H - 1 - Math.min(H - 1, Math.round(l * (H - 1)))) * W + X] += 1;
    }
  }
  return acc;
}
function drawWaveform(g, px, w, h) {
  const W = 256, H = 110, acc = waveformData(px, w, h, W, H);
  const img = g.createImageData(W, H);
  let max = 1; for (const v of acc) if (v > max) max = v;
  for (let k = 0; k < acc.length; k++) {
    const a = Math.min(1, Math.sqrt(acc[k] / max) * 1.6);
    img.data[k * 4] = 90; img.data[k * 4 + 1] = 255; img.data[k * 4 + 2] = 140; img.data[k * 4 + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = '#ffffff30'; g.lineWidth = 1;
  for (const f of [0, 0.25, 0.5, 0.75, 1]) { const y = Math.round(5 + (1 - f) * 100) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
}

/**
 * RGB parade: ba waveform đặt cạnh nhau (R | G | B), mỗi kênh một vùng rộng ⌊W/3⌋ cột. Dùng để thấy kênh nào lệch
 * (ví dụ nền ngả xanh → vùng B cao hơn R) mà waveform độ sáng không cho thấy. Trả về 3 mảng tích luỹ W3×H.
 */
export function paradeData(px, w, h, W3 = 85, H = 110) {
  const acc = [new Float32Array(W3 * H), new Float32Array(W3 * H), new Float32Array(W3 * H)];
  for (let x = 0; x < w; x++) {
    const X = Math.min(W3 - 1, Math.floor((x * W3) / w));
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) acc[c][(H - 1 - Math.min(H - 1, Math.round((px[i + c] / 255) * (H - 1)))) * W3 + X] += 1;
    }
  }
  return acc;
}
function drawParade(g, px, w, h) {
  const W = 256, H = 110, W3 = 85, acc = paradeData(px, w, h, W3, H);
  const col = [[255, 70, 70], [70, 255, 110], [70, 140, 255]];
  const img = g.createImageData(W, H);
  for (let c = 0; c < 3; c++) {
    let max = 1; for (const v of acc[c]) if (v > max) max = v;
    for (let y = 0; y < H; y++) for (let x = 0; x < W3; x++) {
      const a = Math.min(1, Math.sqrt(acc[c][y * W3 + x] / max) * 1.6);
      if (a <= 0) continue;
      const k = (y * W + c * (W3 + 0) + x) * 4;
      img.data[k] = col[c][0]; img.data[k + 1] = col[c][1]; img.data[k + 2] = col[c][2]; img.data[k + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = '#ffffff30'; g.lineWidth = 1;
  for (const f of [0, 0.25, 0.5, 0.75, 1]) { const y = Math.round(5 + (1 - f) * 100) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.beginPath(); g.moveTo(W3 + 0.5, 0); g.lineTo(W3 + 0.5, H); g.moveTo(2 * W3 + 0.5, 0); g.lineTo(2 * W3 + 0.5, H); g.stroke();
}

/** Vectorscope: Cb/Cr (BT.709) của từng điểm ảnh, tâm = không màu, càng xa tâm càng bão hoà */
export function vectorPoint(r, gg, b) {
  const cb = (-0.1146 * r - 0.3854 * gg + 0.5 * b) / 128, cr = (0.5 * r - 0.4542 * gg - 0.0458 * b) / 128;
  return [cb, cr]; // −1..1
}
function drawVectorscope(g, px) {
  const S = 110, cx = 128, cy = S / 2, R = 50;
  g.strokeStyle = '#ffffff30'; g.lineWidth = 1;
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
  // vạch màu chuẩn: R, G, B, Cy, Mg, Yl (ở 75 % bão hoà)
  const marks = [[255, 0, 0, 'R'], [0, 255, 0, 'G'], [0, 0, 255, 'B'], [0, 255, 255, 'C'], [255, 0, 255, 'M'], [255, 255, 0, 'Y']];
  g.font = '9px sans-serif'; g.fillStyle = '#ffffff90'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [r, gg, b, t] of marks) { const [u, v] = vectorPoint(r, gg, b); g.fillText(t, cx + u * R, cy - v * R); }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < px.length; i += 4) {
    const [u, v] = vectorPoint(px[i], px[i + 1], px[i + 2]);
    g.fillStyle = `rgba(${px[i]},${px[i + 1]},${px[i + 2]},.55)`;
    g.fillRect(Math.round(cx + u * R), Math.round(cy - v * R), 2, 2);
  }
  g.globalCompositeOperation = 'source-over';
}
