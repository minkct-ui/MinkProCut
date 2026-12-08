// Timeline đa track: kéo thả, cắt tỉa, hít dính, chọn vùng, thumbnail & dạng sóng
import { state, bus, commit, touch, select, toast } from '../core/store.js';
import { displayTracks, mainTrack, clipEnd, projectDuration, findClip, isFree, sortTrack, effSpeed, sourceTime, rateAt, srcDir, srcAvail } from '../core/model.js';
import { moveClip, addMediaClip, removeEmptyTracks, enterCompound, bladeAt, compactMain } from '../core/actions.js';
import { runtime, importFiles } from '../media/library.js';
import { player } from '../engine/playback.js';
import { h, clamp, fmtTime } from '../core/util.js';
import { TRANSITIONS } from '../render/shaders.js';
import { icon } from './icons.js';
import { isFxDrag, applyDrop, FX_MIME } from './dropfx.js';
import { dragState } from './thumbtile.js';
import { SPEED_CURVES } from '../core/model.js';
const SPEED_CURVE_NAME = (c) => Object.values(SPEED_CURVES).find((v) => JSON.stringify(v.pts) === JSON.stringify(c.speedCurve))?.name || 'Tuỳ chỉnh';

const HEAD = 176;

export class Timeline {
  constructor(el) {
    this.el = el;
    this.rendered = false;
    bus.on('project', (e) => { if (!e?.live) this.render(); else this.refreshLive(); });
    bus.on('selection', () => this.updateSelection());
    bus.on('time', () => this.updatePlayhead());
    bus.on('thumbs', () => this.render());
    bus.on('zoom', () => this.render());
    el.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const mx = e.clientX - el.getBoundingClientRect().left + el.scrollLeft - HEAD;
        const tAt = mx / state.zoom;
        this.setZoom(state.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
        el.scrollLeft = tAt * state.zoom - (e.clientX - el.getBoundingClientRect().left - HEAD);
      }
    }, { passive: false });
    this.bindFxDrop();
    this.bindSkim();
    this.render();
  }

  /** Trục xem trước (skimming) kiểu CapCut: rê chuột trên timeline → khung xem trước hiện khung hình tại vị trí đó, đầu phát thật giữ nguyên. */
  bindSkim() {
    let real = null, raf = 0, line = null, lastX = 0;
    const end = () => { raf && cancelAnimationFrame(raf); raf = 0; if (real == null) return; state.time = real; real = null; line?.remove(); line = null; player.requestRender(); };
    this.endSkim = end;
    const apply = () => {
      raf = 0;
      if (!state.skim || state.playing) return;
      const r = this.el.getBoundingClientRect();
      if (lastX < r.left + HEAD) { end(); return; }
      const t = clamp(this.x2t(lastX), 0, Math.max(0, projectDuration(state.project)));
      if (real == null) real = state.time;
      state.time = t; player.frame();
      if (!line || !line.isConnected) { line = h('div', { class: 'skim-line' }); this.inner?.append(line); }
      line.style.left = HEAD + t * state.zoom + 'px';
    };
    this.el.addEventListener('mousemove', (e) => { if (e.buttons || !state.skim || state.playing) { if (e.buttons) end(); return; } lastX = e.clientX; if (!raf) raf = requestAnimationFrame(apply); });
    this.el.addEventListener('mouseleave', end);
    for (const ev of ['pointerdown', 'wheel']) this.el.addEventListener(ev, end, true);
    addEventListener('keydown', end, true);
    bus.on('project', () => { if (real != null) end(); });
  }

  /** Kéo hiệu ứng / bộ lọc / chuyển cảnh / chữ từ bảng trái thả lên timeline (lên clip: áp cho clip; lên chỗ trống: tạo lớp / thêm chữ tại điểm thả) */
  bindFxDrop() {
    const clear = () => this.el.querySelectorAll('.fx-drop, .fx-drop-lane, .fx-ghost').forEach((n) => (n.classList.contains('fx-ghost') ? n.remove() : n.classList.remove('fx-drop', 'fx-drop-lane')));
    const pick = (e) => {
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      return { clipEl: els.find((n) => n.classList?.contains('clip') && n.dataset.id), rowEl: els.find((n) => n.classList?.contains('tl-row')) };
    };
    this.el.addEventListener('dragover', (e) => {
      if (!isFxDrag(e)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      const { clipEl, rowEl } = pick(e);
      clear();
      const pl = dragState.payload;
      if (clipEl) clipEl.classList.add('fx-drop');
      else if (rowEl && pl && !['tr', 'textanim', 'vanim', 'textfx'].includes(pl.kind)) {
        rowEl.classList.add('fx-drop-lane');
        const lane = rowEl.querySelector('.tl-lane');
        if (lane) { const g = h('div', { class: 'fx-ghost', style: { left: this.x2t(e.clientX) * state.zoom + 'px', width: 3 * state.zoom + 'px' } }, pl.name || ''); lane.append(g); }
      }
    });
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget)) clear(); });
    this.el.addEventListener('drop', (e) => {
      if (!isFxDrag(e)) return;
      e.preventDefault(); e.stopPropagation();
      let payload = dragState.payload;
      try { payload = JSON.parse(e.dataTransfer.getData(FX_MIME)) || payload; } catch { /* dùng bản lưu */ }
      const { clipEl } = pick(e);
      clear();
      applyDrop(payload, { clipId: clipEl?.dataset.id || null, time: this.x2t(e.clientX) });
    });
    addEventListener('dragend', clear);
  }

  setZoom(z) {
    state.zoom = clamp(z, 5, 400);
    bus.emit('zoom');
  }

  fit() {
    const d = Math.max(5, projectDuration(state.project));
    this.setZoom((this.el.clientWidth - HEAD - 40) / d);
    this.el.scrollLeft = 0;
  }

  x2t(clientX) {
    const r = this.el.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + this.el.scrollLeft - HEAD) / state.zoom);
  }

  render() {
    const p = state.project;
    const z = state.zoom;
    const dur = projectDuration(p);
    const laneW = Math.max(this.el.clientWidth - HEAD, (dur + 20) * z);
    const scrollL = this.el.scrollLeft, scrollT = this.el.scrollTop;
    this.el.innerHTML = '';
    const inner = h('div', { class: 'tl-inner', style: { width: HEAD + laneW + 'px' } });
    // thước thời gian
    const rc = h('canvas', { height: 28 });
    this.rulerCanvas = rc;
    this.drawRuler(rc, laneW);
    rc.addEventListener('pointerdown', (e) => this.scrub(e));
    inner.append(h('div', { class: 'tl-ruler' },
      h('div', { class: 'corner dim small' }, `${p.width}×${p.height} · ${p.fps}fps`), rc));
    const main = mainTrack(p);
    this.rows = [];
    for (const track of displayTracks(p)) {
      const lane = h('div', { class: 'tl-lane' });
      const isMain = track === main;
      const row = h('div', { class: `tl-row ${track.kind} ${isMain ? 'main' : ''}`, 'data-track': track.id },
        this.trackHead(track, isMain), lane);
      lane.addEventListener('pointerdown', (e) => { if (e.target === lane) this.laneDown(e); });
      this.bindDrop(row, track);
      for (const clip of track.clips) lane.append(this.clipEl(clip, track));
      inner.append(row);
      this.rows.push(row);
    }
    inner.append(h('div', { class: 'tl-add' },
      h('span', { class: 'dim small' }, 'Kéo media vào đây · Ctrl + cuộn để thu phóng · kéo vùng trống để chọn nhiều')));
    // vùng In/Out
    if (p.inPoint != null || p.outPoint != null) {
      const a = p.inPoint ?? 0, b = p.outPoint ?? dur;
      inner.append(h('div', { class: 'io-region', style: { left: HEAD + a * z + 'px', width: Math.max(1, (b - a) * z) + 'px' } }));
    }
    for (const m of p.markers) {
      const mk = h('div', { class: 'marker', style: { left: HEAD + m.time * z + 'px', height: '100%', background: m.color } },
        h('span', { title: 'Nhấp: tới mốc · Chuột phải: đổi tên/xoá', onclick: () => player.seek(m.time),
          oncontextmenu: (e) => { e.preventDefault(); this.editMarker(m); } }, '🚩 ' + m.label));
      inner.append(mk);
    }
    this.playhead = h('div', { class: 'playhead' });
    inner.append(this.playhead);
    this.inner = inner;
    this.el.append(inner);
    this.el.scrollLeft = scrollL; this.el.scrollTop = scrollT;
    this.updatePlayhead();
    this.updateSelection();
    document.getElementById('tlInfo').textContent = `${p.tracks.reduce((n, t) => n + t.clips.length, 0)} clip · ${fmtTime(dur, p.fps)}`;
  }

  editMarker(m) {
    const name = prompt('Tên mốc/chương (để trống để xoá):', m.label);
    if (name === null) return;
    const p = state.project;
    if (!name.trim()) p.markers = p.markers.filter((x) => x !== m); else m.label = name.trim();
    commit('Sửa mốc');
  }

  trackHead(track, isMain) {
    const btn = (ic, on, title, fn) => h('button', { class: on ? 'on' : '', title, html: icon(ic, 14), onclick: (e) => { e.stopPropagation(); fn(); commit(title); } });
    const name = h('span', { class: `nm ${isMain ? 'main' : ''}`, title: 'Nhấp đúp để đổi tên', html: icon(isMain ? 'film' : track.kind === 'audio' ? 'music' : 'layers', 13) }, h('span', { class: 'tx' }, track.name));
    name.addEventListener('dblclick', () => {
      const n = prompt('Tên track:', track.name);
      if (n) { track.name = n; commit('Đổi tên track'); }
    });
    return h('div', { class: 'tl-head' }, name,
      track.kind === 'visual' ? btn(track.hidden ? 'eyeOff' : 'eye', track.hidden, track.hidden ? 'Hiện track' : 'Ẩn track', () => { track.hidden = !track.hidden; }) : null,
      btn(track.muted ? 'volumeX' : 'volume', track.muted, track.muted ? 'Bật tiếng track' : 'Tắt tiếng track', () => { track.muted = !track.muted; }),
      btn(track.locked ? 'lock' : 'unlock', track.locked, track.locked ? 'Mở khoá track' : 'Khoá track', () => { track.locked = !track.locked; }));
  }

  drawRuler(c, w) {
    const dpr = devicePixelRatio || 1;
    c.width = Math.min(32000, w) * dpr; c.style.width = w + 'px'; c.height = 28 * dpr; c.style.height = '28px';
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = '#8a93a6'; g.strokeStyle = '#3a4257'; g.font = '10px system-ui';
    const z = state.zoom;
    const steps = [1 / 30, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const major = steps.find((s) => s * z >= 80) || 600;
    const minor = steps.slice().reverse().find((s) => s * z <= 14 && s < major) || major / 5;
    g.beginPath();
    for (let t = 0; t * z < w; t += minor) { const x = Math.round(t * z) + 0.5; g.moveTo(x, 22); g.lineTo(x, 28); }
    g.stroke();
    g.strokeStyle = '#5b6478';
    g.beginPath();
    for (let t = 0; t * z < w; t += major) {
      const x = Math.round(t * z) + 0.5; g.moveTo(x, 12); g.lineTo(x, 28);
      const m = Math.floor(t / 60), s = t % 60;
      g.fillText(major < 1 ? `${m}:${s.toFixed(2).padStart(5, '0')}` : `${m}:${String(Math.floor(s)).padStart(2, '0')}`, x + 3, 11);
    }
    g.stroke();
  }

  clipEl(clip, track) {
    const z = state.zoom;
    const p = state.project;
    const w = Math.max(4, clip.duration * z);
    const voice = clip.type === 'audio' && clip.role === 'voice';
    const el = h('div', { class: `clip ${clip.type} ${voice ? 'voice' : ''} ${clip.muted ? 'muted' : ''} ${clip.off ? 'off' : ''} ${clip.group ? 'grouped' : ''}`, 'data-id': clip.id,
      style: { left: clip.start * z + 'px', width: w + 'px' } });
    const meta = p.media[clip.mediaId];
    const rt = runtime.get(clip.mediaId);
    // dải hình/dạng sóng
    if (rt && (rt.thumbs || rt.peaks)) {
      const cv = h('canvas', { class: 'strip' });
      const cw = Math.min(Math.round(w), 6000);
      const ch = track.kind === 'audio' ? 38 : 50;
      cv.width = cw; cv.height = ch;
      this.drawStrip(cv.getContext('2d'), clip, rt, meta, cw, ch, w);
      el.append(cv);
    }
    let label = clip.name || meta?.name || '';
    if (clip.type === 'text') label = (clip.sticker ? '' : '𝐓 ') + clip.text.replace(/\n/g, ' ');
    if (clip.type === 'adjust') label = '✨ ' + (clip.name || 'Lớp điều chỉnh');
    if (clip.type === 'compound') label = '🧩 ' + (clip.name || 'Clip lồng');
    if (clip.speedCurve) label = `〰 ${SPEED_CURVE_NAME(clip)} · ` + label;
    else if (clip.speed && clip.speed !== 1) label = `${clip.speed}× · ` + label;
    if (clip.reverse) label = '⏪ ' + label;
    if (clip.group) label = '🔗 ' + label;
    el.append(h('div', { class: 'lbl' }, label));
    const badges = [];
    if (clip.effects?.length) badges.push('✨' + clip.effects.length);
    if (clip.filter && clip.filter.id !== 'none') badges.push('🎨');
    if (clip.chroma?.enabled) badges.push('🟩');
    if (clip.mask && clip.mask.type !== 'none') badges.push('◐');
    if (clip.animIn?.type !== 'none' && clip.animIn) badges.push('↘');
    if (clip.role === 'music') badges.push('🎵');
    if (clip.role === 'voice') badges.push('🎙');
    if (badges.length) el.append(h('div', { class: 'badges' }, badges.join(' ')));
    if (clip.transitionIn && clip.transitionIn.type !== 'none') el.append(h('div', { class: 'tr-badge', title: 'Chuyển cảnh: ' + (TRANSITIONS[clip.transitionIn.type]?.name || '') }, '⇋'));
    if (clip.fadeIn > 0) el.append(h('div', { class: 'fade in', style: { width: clip.fadeIn * z + 'px' } }));
    if (clip.fadeOut > 0) el.append(h('div', { class: 'fade out', style: { width: clip.fadeOut * z + 'px' } }));
    const kts = new Set();
    for (const keys of Object.values(clip.keyframes || {})) for (const k of keys) kts.add(k.t);
    for (const t of kts) el.append(h('div', { class: 'kfdot', style: { left: t * z + 'px' } }));
    el.append(h('div', { class: 'trim l' }), h('div', { class: 'trim r' }));
    el.addEventListener('pointerdown', (e) => this.clipDown(e, clip));
    el.addEventListener('dblclick', () => { select(clip.id); if (clip.type === 'compound') return enterCompound(clip.id); bus.emit('focus-inspector'); });
    return el;
  }

  drawStrip(g, clip, rt, meta, cw, ch, fullW) {
    const z = state.zoom * (cw / fullW);
    const sp = clip.speed || 1;
    if (rt.thumbs?.length && clip.type !== 'audio') {
      const th = rt.thumbs[0].img;
      const tw = Math.max(20, (th.width / th.height) * ch);
      for (let x = 0; x < cw; x += tw) {
        const srcT = clip.speedCurve ? sourceTime(clip, clip.start + (x + tw / 2) / z) : clip.in + srcDir(clip) * ((x + tw / 2) / z) * sp;
        let best = rt.thumbs[0];
        for (const t of rt.thumbs) if (Math.abs(t.t - srcT) < Math.abs(best.t - srcT)) best = t;
        g.drawImage(best.img, x, 0, tw, ch);
      }
    }
    if (rt.peaks && (clip.type === 'audio' || (clip.type === 'video' && meta?.hasAudio))) {
      const { data, rate } = rt.peaks;
      const isA = clip.type === 'audio';
      const base = isA ? ch / 2 : ch - 2, amp = isA ? ch / 2 - 2 : ch * 0.3;
      g.fillStyle = isA ? (clip.role === 'voice' ? '#fbbf24cc' : '#5eead4cc') : '#5eead4aa';
      if (!isA) { g.fillStyle = '#0008'; g.fillRect(0, ch - amp - 2, cw, amp + 2); g.fillStyle = '#5eead4bb'; }
      const vol = clip.muted ? 0.15 : Math.min(1.6, clip.volume ?? 1);
      for (let x = 0; x < cw; x++) {
        const cv = clip.speedCurve;
        const srcT = cv ? sourceTime(clip, clip.start + x / z) : clip.in + srcDir(clip) * (x / z) * sp;
        const span = Math.max(1, Math.ceil(((cv ? rateAt(clip, clip.start + x / z) : sp) * rate) / z));
        const i = Math.floor(srcT * rate) - (clip.reverse ? span : 0);
        let v = 0;
        for (let j = 0; j < span; j++) v = Math.max(v, data[i + j] || 0);
        v = Math.min(1, v * vol);
        const hgt = Math.max(0.5, v * amp);
        if (isA) g.fillRect(x, base - hgt, 1, hgt * 2); else g.fillRect(x, base - hgt, 1, hgt);
      }
    }
  }

  refreshLive() {
    // cập nhật nhanh vị trí/kích thước khi chỉnh thuộc tính trực tiếp (không dựng lại DOM)
    for (const t of state.project.tracks) for (const c of t.clips) {
      const el = this.el.querySelector(`.clip[data-id="${c.id}"]`);
      if (el) { el.style.left = c.start * state.zoom + 'px'; el.style.width = Math.max(4, c.duration * state.zoom) + 'px'; }
    }
  }

  updateSelection() {
    const sel = new Set(state.selection);
    for (const el of this.el.querySelectorAll('.clip')) el.classList.toggle('sel', sel.has(el.dataset.id));
  }

  updatePlayhead() {
    if (!this.playhead) return;
    const x = HEAD + state.time * state.zoom;
    this.playhead.style.left = x + 'px';
    const tc = document.getElementById('tcCur');
    if (tc) tc.textContent = fmtTime(state.time, state.project.fps);
    // tự cuộn khi đang phát
    if (state.playing) {
      const vw = this.el.clientWidth;
      if (x - this.el.scrollLeft > vw - 40 || x - this.el.scrollLeft < HEAD) this.el.scrollLeft = x - HEAD - 40;
    }
  }

  scrub(e) {
    const move = (ev) => player.seek(this.x2t(ev.clientX));
    move(e);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  // ---------- Chọn vùng ----------
  laneDown(e) {
    const r0 = this.inner.getBoundingClientRect();
    const x0 = e.clientX, y0 = e.clientY;
    let box = null;
    const move = (ev) => {
      if (!box && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) { box = h('div', { class: 'marquee' }); this.inner.append(box); }
      if (!box) return;
      const l = Math.min(x0, ev.clientX) - r0.left, t = Math.min(y0, ev.clientY) - r0.top;
      Object.assign(box.style, { left: l + 'px', top: t + 'px', width: Math.abs(ev.clientX - x0) + 'px', height: Math.abs(ev.clientY - y0) + 'px' });
      const br = box.getBoundingClientRect();
      const ids = [];
      for (const c of this.el.querySelectorAll('.clip')) {
        const cr = c.getBoundingClientRect();
        if (cr.right > br.left && cr.left < br.right && cr.bottom > br.top && cr.top < br.bottom) ids.push(c.dataset.id);
      }
      select(ids, false);
    };
    const up = (ev) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      if (box) box.remove();
      else { select([]); player.seek(this.x2t(ev.clientX)); }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  snapCandidates(excludeIds) {
    const p = state.project;
    const pts = [0, state.time];
    for (const t of p.tracks) for (const c of t.clips) if (!excludeIds.has(c.id)) pts.push(c.start, clipEnd(c));
    for (const m of p.markers) pts.push(m.time);
    if (p.inPoint != null) pts.push(p.inPoint);
    if (p.outPoint != null) pts.push(p.outPoint);
    return pts;
  }

  snap(times, cands) {
    if (!state.snap) return { d: 0, at: null };
    const th = 8 / state.zoom;
    let best = { d: 0, at: null, dist: th };
    for (const t of times) for (const c of cands) {
      const dist = Math.abs(c - t);
      if (dist < best.dist) best = { d: c - t, at: c, dist };
    }
    return best;
  }

  showSnap(at) {
    this.snapLine?.remove();
    this.snapLine = null;
    if (at == null) return;
    this.snapLine = h('div', { class: 'snapline', style: { left: HEAD + at * state.zoom + 'px' } });
    this.inner.append(this.snapLine);
  }

  // ---------- Kéo / cắt tỉa clip ----------
  clipDown(e, clip) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const f = findClip(state.project, clip.id);
    if (!f) return;
    if (state.tool === 'blade') { // dao cắt (B): tách tại điểm bấm, hít dính với đầu phát
      const r = (this.el.querySelector(`.clip[data-id="${clip.id}"]`) || e.currentTarget).getBoundingClientRect();
      let t = clip.start + (e.clientX - r.left) / state.zoom;
      if (state.snap && Math.abs(t - state.time) * state.zoom < 7) t = state.time;
      bladeAt(clip.id, t); return;
    }
    const isTrim = e.target.classList.contains('trim') ? (e.target.classList.contains('l') ? 'l' : 'r') : null;
    const additive = (e.shiftKey || e.ctrlKey || e.metaKey) && !(e.altKey && e.shiftKey); // Alt+Shift = slide, không phải chọn thêm
    // Shift + kéo mép = cắt ripple; Alt + kéo mép = roll; Alt + kéo thân = slip; Alt+Shift + kéo thân = slide
    if (additive && !isTrim) { select(clip.id, true); return; }
    if (!state.selection.includes(clip.id)) select(clip.id);
    if (f.track.locked) return;
    const hasSrc = clip.type === 'video' || clip.type === 'audio';
    const mode = isTrim ? (e.altKey ? 'roll' : e.shiftKey ? 'ripple' : 'trim') : (e.altKey && e.shiftKey ? 'slide' : e.altKey && hasSrc ? 'slip' : 'move');
    const x0 = e.clientX;
    const p = state.project;
    const clipEls = new Map();
    const moving = isTrim || mode === 'slip' || mode === 'slide' ? [f] : state.selection.map((id) => findClip(p, id)).filter((x) => x && !x.track.locked);
    for (const m of moving) clipEls.set(m.clip.id, this.el.querySelector(`.clip[data-id="${m.clip.id}"]`));
    const orig = new Map(moving.map((m) => [m.clip.id, { start: m.clip.start, duration: m.clip.duration, in: m.clip.in }]));
    if (isTrim) for (const c of f.track.clips) if (!orig.has(c.id)) { orig.set(c.id, { start: c.start, duration: c.duration, in: c.in }); clipEls.set(c.id, this.el.querySelector(`.clip[data-id="${c.id}"]`)); }
    // slide: clip giữ nguyên nội dung, đổi vị trí; clip liền trước kéo dài / co lại, clip liền sau co lại / kéo dài theo
    let slPrev = null, slNext = null;
    if (mode === 'slide') {
      const near = (a, b) => Math.abs(a - b) < 2e-3;
      slPrev = f.track.clips.find((c) => c !== clip && near(c.start + c.duration, clip.start)) || null;
      slNext = f.track.clips.find((c) => c !== clip && near(c.start, clip.start + clip.duration)) || null;
      if (!slPrev && !slNext) return toast('Slide cần clip nằm sát cạnh một clip khác trên cùng track', 'warn');
      for (const c of [slPrev, slNext]) if (c) { orig.set(c.id, { start: c.start, duration: c.duration, in: c.in }); clipEls.set(c.id, this.el.querySelector(`.clip[data-id="${c.id}"]`)); }
    }
    const cands = this.snapCandidates(new Set(moving.map((m) => m.clip.id)));
    let started = false, targetRow = null, newTrackTop = false;
    const meta = p.media[clip.mediaId];
    const fps = p.fps;

    const move = (ev) => {
      const dxp = ev.clientX - x0;
      if (!started && Math.abs(dxp) < 3 && Math.abs(ev.clientY - e.clientY) < 3) return;
      started = true;
      let d = dxp / state.zoom;
      if (mode === 'slide') {
        const o = orig.get(clip.id), minD = 2 / fps;
        const isMedia = (c) => c.type === 'video' || c.type === 'audio';
        let lo = -Infinity, hi = Infinity;
        if (slPrev) {
          const op = orig.get(slPrev.id), m2 = p.media[slPrev.mediaId];
          lo = Math.max(lo, minD - op.duration);
          if (isMedia(slPrev)) hi = Math.min(hi, srcAvail({ in: op.in, reverse: slPrev.reverse }, m2?.duration) / effSpeed(slPrev) - op.duration);
        } else lo = Math.max(lo, -o.start);
        if (slNext) {
          const on = orig.get(slNext.id), m2 = p.media[slNext.mediaId];
          hi = Math.min(hi, on.duration - minD);
          if (isMedia(slNext)) lo = Math.max(lo, -(slNext.reverse ? Math.max(0, (m2?.duration || 0) - on.in) : on.in) / effSpeed(slNext));
        }
        d = clamp(d, Math.min(lo, 0), Math.max(hi, 0));
        clip.start = o.start + d;
        if (slPrev) { const op = orig.get(slPrev.id); slPrev.duration = op.duration + d; }
        if (slNext) {
          const on = orig.get(slNext.id);
          slNext.start = on.start + d; slNext.duration = on.duration - d;
          if (isMedia(slNext)) slNext.in = on.in + srcDir(slNext) * d * effSpeed(slNext);
        }
        for (const c of [clip, slPrev, slNext]) { const el = c && clipEls.get(c.id); if (el) { el.style.left = c.start * state.zoom + 'px'; el.style.width = c.duration * state.zoom + 'px'; } }
        this.showSnap(null);
        touch();
        return;
      }
      if (mode === 'slip') { // trượt nội dung: đổi điểm vào của nguồn, giữ nguyên vị trí và độ dài clip
        const o = orig.get(clip.id);
        const sp = effSpeed(clip), dur = meta?.duration || 0;
        const span = o.duration * sp;
        let ni = o.in - srcDir(clip) * d * sp;
        ni = clip.reverse ? clamp(ni, span, Math.max(span, dur)) : clamp(ni, 0, Math.max(0, dur - span));
        clip.in = ni;
        const el = clipEls.get(clip.id);
        const cv = el.querySelector('canvas.strip');
        if (cv) { const rt = runtime.get(clip.mediaId); if (rt) this.drawStrip(cv.getContext('2d'), clip, rt, meta, cv.width, cv.height, clip.duration * state.zoom); }
        this.showSnap(null);
        touch();
        return;
      }
      if (isTrim) {
        const o = orig.get(clip.id);
        const sp = effSpeed(clip); // đường cong tốc độ co giãn theo clip
        const mediaT = clip.type === 'video' || clip.type === 'audio' || clip.type === 'compound';
        const minD = 2 / fps;
        const availBefore = (c, oo, s2) => (c.reverse ? Math.max(0, (meta?.duration || 0) - oo.in) : oo.in) / s2;
        const availAfter = (c, oo, s2, m2) => srcAvail({ in: oo.in, reverse: c.reverse }, m2.duration) / s2;
        const setLeft = (c, oo, ns, s2) => { c.start = ns; c.duration = oo.duration - (ns - oo.start); if (c.type === 'video' || c.type === 'audio' || c.type === 'compound') c.in = oo.in + srcDir(c) * (ns - oo.start) * s2; };
        const place = (c, ov) => { const el = clipEls.get(c.id); if (el) { el.style.left = c.start * state.zoom + 'px'; el.style.width = c.duration * state.zoom + 'px'; } };
        const neighbors = f.track.clips.filter((c) => c !== clip);
        if (mode === 'roll') {
          // roll: dời điểm nối giữa clip này và clip liền kề (tổng độ dài hai clip không đổi)
          const nb = isTrim === 'r' ? neighbors.find((c) => Math.abs(orig.get(c.id).start - clipEnd(o)) < 1e-3) : neighbors.find((c) => { const oc = orig.get(c.id); return Math.abs(oc.start + oc.duration - o.start) < 1e-3; });
          const on = nb && orig.get(nb.id);
          if (!nb) { this.showSnap(null); return; }
          const nm = p.media[nb.mediaId], nsp = effSpeed(nb);
          const nbMedia = nb.type === 'video' || nb.type === 'audio';
          let lo, hi; // khoảng d cho phép (d > 0: điểm nối dời sang phải)
          if (isTrim === 'r') {
            lo = Math.max(minD - o.duration, nbMedia ? -(nb.reverse ? Math.max(0, (nm?.duration || 0) - on.in) : on.in) / nsp : -Infinity);
            hi = Math.min(mediaT ? availAfter(clip, o, sp, meta) - o.duration : Infinity, on.duration - minD);
          } else {
            lo = Math.max(minD - on.duration, mediaT ? -availBefore(clip, o, sp) : -Infinity);
            hi = Math.min(nbMedia ? availAfter(nb, on, nsp, nm) - on.duration : Infinity, o.duration - minD);
          }
          const edge = isTrim === 'r' ? o.start + o.duration : o.start;
          const sn = this.snap([edge + d], cands); d += sn.d; this.showSnap(sn.at);
          d = clamp(d, Math.min(lo, hi), Math.max(lo, hi));
          if (isTrim === 'r') {
            clip.duration = o.duration + d;
            nb.start = on.start + d; nb.duration = on.duration - d;
            if (nbMedia) nb.in = on.in + srcDir(nb) * d * nsp;
          } else {
            setLeft(clip, o, o.start + d, sp);
            nb.duration = on.duration + d;
          }
          place(clip); place(nb);
          touch();
          return;
        }
        if (mode === 'ripple') {
          // ripple: cắt mép rồi dồn các clip phía sau trên cùng track
          const later = neighbors.filter((c) => orig.get(c.id).start >= clipEnd(o) - 1e-3);
          if (isTrim === 'l') {
            const lo = mediaT ? -availBefore(clip, o, sp) : -Infinity;
            const sn = this.snap([o.start + d], cands); d += sn.d; this.showSnap(sn.at);
            d = clamp(d, lo, o.duration - minD);
            clip.start = o.start; clip.duration = o.duration - d;
            if (mediaT) clip.in = o.in + srcDir(clip) * d * sp;
            for (const c of later) { c.start = orig.get(c.id).start - d; place(c); }
          } else {
            const sn = this.snap([o.start + o.duration + d], cands); d += sn.d; this.showSnap(sn.at);
            let nd = Math.max(minD, o.duration + d);
            if (mediaT && meta) nd = Math.min(nd, availAfter(clip, o, sp, meta));
            clip.duration = nd;
            for (const c of later) { c.start = orig.get(c.id).start + (nd - o.duration); place(c); }
          }
          place(clip);
          touch();
          return;
        }
        if (isTrim === 'l') {
          const prevEnd = Math.max(0, ...neighbors.filter((c) => clipEnd(c) <= o.start + 1e-3).map(clipEnd));
          const sn = this.snap([o.start + d], cands); d += sn.d; this.showSnap(sn.at);
          let ns = clamp(o.start + d, prevEnd, o.start + o.duration - 2 / fps);
          if (mediaT) ns = Math.max(ns, o.start - availBefore(clip, o, sp));
          setLeft(clip, o, ns, sp);
        } else {
          const nextStart = Math.min(Infinity, ...neighbors.filter((c) => c.start >= clipEnd(o) - 1e-3).map((c) => c.start));
          const sn = this.snap([o.start + o.duration + d], cands); d += sn.d; this.showSnap(sn.at);
          let nd = Math.max(2 / fps, o.duration + d);
          if (isFinite(nextStart)) nd = Math.min(nd, nextStart - o.start);
          if (mediaT && meta) nd = Math.min(nd, availAfter(clip, o, sp, meta));
          clip.duration = nd;
        }
        place(clip);
        touch();
        return;
      }
      // di chuyển
      const times = [];
      for (const m of moving) { const o = orig.get(m.clip.id); times.push(o.start + d, o.start + o.duration + d); }
      const sn = this.snap(times, cands); d += sn.d; this.showSnap(sn.at);
      const minStart = Math.min(...moving.map((m) => orig.get(m.clip.id).start));
      if (minStart + d < 0) d = -minStart;
      for (const m of moving) {
        m.clip.start = orig.get(m.clip.id).start + d;
        clipEls.get(m.clip.id).style.left = m.clip.start * state.zoom + 'px';
      }
      // đổi track (chỉ khi kéo 1 clip)
      if (moving.length === 1) {
        const under = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains('tl-row'));
        const rulerBottom = this.el.querySelector('.tl-ruler').getBoundingClientRect().bottom;
        newTrackTop = ev.clientY < rulerBottom + 8 && clip.type !== 'audio';
        for (const r of this.rows) r.classList.remove('drop-target');
        if (under) {
          const tr = p.tracks.find((t) => t.id === under.dataset.track);
          const ok = tr && (tr.kind === 'audio') === (clip.type === 'audio');
          if (ok) { targetRow = under; under.classList.add('drop-target'); const lane = under.querySelector('.tl-lane'); if (clipEls.get(clip.id).parentNode !== lane) lane.append(clipEls.get(clip.id)); }
        }
      }
      touch();
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      this.showSnap(null);
      for (const r of this.rows) r.classList.remove('drop-target');
      if (!started) return;
      if (state.mainMagnet) compactMain();
      if (isTrim) { commit({ roll: 'Roll (dời điểm nối)', ripple: 'Cắt tỉa & dồn' }[mode] || 'Cắt tỉa'); return; }
      if (mode === 'slip') { commit('Slip (trượt nội dung)'); return; }
      if (mode === 'slide') { commit('Slide (dời clip, giữ tổng độ dài)'); return; }
      if (moving.length === 1) {
        const target = newTrackTop ? p.tracks[0] : targetRow ? p.tracks.find((t) => t.id === targetRow.dataset.track) : f.track;
        moveClip(clip.id, target.id, clip.start, { newTrack: newTrackTop });
      } else {
        // kiểm tra chồng lấn khi di chuyển nhiều clip
        let bad = false;
        for (const m of moving) if (!isFree(m.track, m.clip.start, m.clip.duration, m.clip.id) && !moving.some((o) => o.clip !== m.clip && o.track === m.track)) bad = true;
        if (bad) { for (const m of moving) m.clip.start = orig.get(m.clip.id).start; toast('Không thể đặt chồng lên clip khác', 'warn'); }
        for (const m of moving) sortTrack(m.track);
        removeEmptyTracks();
      }
      if (state.mainMagnet) compactMain();
      commit('Di chuyển clip');
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  bindDrop(row, track) {
    row.addEventListener('dragover', (e) => {
      if (e.dataTransfer.types.includes('application/x-mink-media') || e.dataTransfer.types.includes('Files')) {
        e.preventDefault(); row.classList.add('drop-target');
      }
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
    row.addEventListener('drop', async (e) => {
      if (isFxDrag(e)) return; // hiệu ứng / chữ kéo từ bảng trái: để bindFxDrop (ở phần tử timeline) xử lý
      e.preventDefault(); e.stopPropagation();
      row.classList.remove('drop-target');
      const t = this.x2t(e.clientX);
      const id = e.dataTransfer.getData('application/x-mink-media');
      const ids = id ? [id] : (await importFiles([...e.dataTransfer.files])).map((m) => m.id);
      let at = t;
      for (const mid of ids) {
        const meta = state.project.media[mid];
        const compatible = (meta.type === 'audio') === (track.kind === 'audio');
        const c = addMediaClip(mid, { start: at, track: compatible ? track.id : null, overlay: true, noCommit: true });
        if (c) at = clipEnd(c);
      }
      commit('Thả media');
    });
  }
}

export { HEAD };
