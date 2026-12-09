// Các tab bên trái: thư viện, chữ, nhãn dán, giọng AI, âm thanh, hiệu ứng, chuyển cảnh, bộ lọc, công cụ Pro
import { state, bus, commit, toast, select } from '../core/store.js';
import { autoSplitScenes } from '../tools/scenes.js';
import { LOUDNESS_TARGETS, measureProject, gainForTarget, fmtLufs } from '../tools/loudness.js';
import { requestProxy, cancelProxy, removeProxy, proxyJobs, proxyWorthy } from '../media/proxy.js';
import { h, fmtTime } from '../core/util.js';
import { saveBlob } from '../core/native.js';
import { importFiles, runtime, createColorMedia, addMedia, unloadMedia } from '../media/library.js';
import { addMediaClip, addTextClip, TEXT_PRESETS, addSticker, addAdjustLayer, newEffect, selectedClips, changeAspect } from '../core/actions.js';
import { EFFECTS, TRANSITIONS, FILTERS, TRANSITION_CATS, POPULAR_TRANSITIONS } from '../render/shaders.js';
import { POPULAR_EFFECTS, EFFECT_CAT_ORDER } from '../render/fxlib.js';
import { TEXT_CATS, TEXT_FX_PACKS } from '../core/textpresets.js';
import { TEXT_ANIM_IN, TEXT_ANIM_LOOP, groupAnims } from '../core/textanim.js';
import { catalog } from './catalog.js';
import { ASPECTS, findClip } from '../core/model.js';
import { VI_VOICES, speakersOf, isVoiceCached, systemVoicePreview, clearVoiceCache } from '../tts/piper.js';
import { synthesizeScript, placeNarration, scriptToVideo } from '../tts/narration.js';
import { parseSRT, toSRT, toVTT, toChapters } from '../tools/subtitles.js';
import { syncClipsToBeats, beatMarkers, autoKenBurns, transitionAll, normalizeClips } from '../tools/pro.js';
import { player } from '../engine/playback.js';
import { textEditDialog } from './dialogs.js';
import { prefs } from '../core/prefs.js';
import { thumbTile, makeDraggable } from './thumbtile.js';
import { SHAPES, shapeSVG } from '../core/shapes.js';
import { TRANSLATE_LANGS, translateSubtitles, stopTranslate } from '../tools/translate.js';
import { icon, mascot, MASCOT } from './icons.js';
import { toggleRecording, recordSupport } from './recorder.js';
import { EMOJI_GROUPS } from '../core/emojis.js';
import { listOverlays, importOverlays, removeOverlay, addOverlayClip } from '../store/overlays.js';
import { listAssets, importBundle, removeAsset, clearAssets, assetBlob, addAssetClip } from '../store/assetlib.js';
import { listLuts, importLutFiles, removeLut, ensureLut, lutEffect } from '../store/lutlib.js';
import { enqueue, cancelJob } from '../core/aiqueue.js';
import { WHISPER_MODELS, WHISPER_LANGS, autoSubtitles, stopTranscribe } from '../tools/transcribe.js';

// Các tab chia nhóm theo luồng làm việc: nhập → thêm nội dung → hiệu chỉnh → công cụ
export const TAB_GROUPS = [
  ['Nhập', [['media', 'film', 'Media'], ['audio', 'music', 'Âm thanh'], ['kho', 'folder', 'Kho']]],
  ['Thêm', [['text', 'type', 'Văn bản'], ['sticker', 'sticker', 'Nhãn dán']]],
  ['Hiệu chỉnh', [['effects', 'sparkles', 'Hiệu ứng'], ['transitions', 'transition', 'Chuyển cảnh'], ['filters', 'palette', 'Bộ lọc']]],
  ['Công cụ', [['tts', 'mic', 'Giọng AI'], ['pro', 'wand', 'Pro']]],
];
export const TABS = TAB_GROUPS.flatMap(([, list]) => list);

const ttsState = { text: 'Xin chào các bạn! Chào mừng đến với MinkProCut – trình biên tập video miễn phí. Hôm nay là ngày 25/12/2026, nhiệt độ khoảng 28°C.', voiceId: VI_VOICES[0].id, speaker: 0, speed: 1, expressive: 1, pause: 0.25, subtitles: true, preset: 'tiktok', maxWords: 6, normalize: true };

export class Panels {
  constructor(tabsEl, panelEl) {
    this.tabsEl = tabsEl; this.el = panelEl;
    for (const [, list] of TAB_GROUPS) {
      for (const [id, ic, label] of list) {
        const b = h('button', { 'data-tab': id, title: label, html: icon(ic, 20) + `<span>${label}</span>`, class: id === 'pro' ? 'pro' : '' });
        b.addEventListener('click', () => this.show(id));
        tabsEl.append(b);
      }
    }
    bus.on('media', () => { if (['media', 'audio'].includes(state.activeTab)) this.show(state.activeTab); });
    bus.on('thumbs', () => { if (state.activeTab === 'media') this.refreshThumbs(); });
    bus.on('proxy', () => { if (state.activeTab === 'media') this.show('media'); });
    bus.on('proxy-progress', (id) => {
      const b = this.el.querySelector(`.px.run[data-px="${id}"]`);
      if (b) b.textContent = Math.round((proxyJobs.get(id)?.progress || 0) * 100) + '%';
    });
    const next = document.getElementById('tabNext');
    const prev = document.getElementById('tabPrev');
    const sync = () => {
      const m = tabsEl.scrollWidth - tabsEl.clientWidth - tabsEl.scrollLeft;
      next.style.visibility = m > 4 ? 'visible' : 'hidden';
      if (prev) prev.style.visibility = tabsEl.scrollLeft > 4 ? 'visible' : 'hidden';
    };
    next?.addEventListener('click', () => tabsEl.scrollBy({ left: tabsEl.clientWidth * 0.7, behavior: 'smooth' }));
    prev?.addEventListener('click', () => tabsEl.scrollBy({ left: -tabsEl.clientWidth * 0.7, behavior: 'smooth' }));
    // lăn chuột trên thanh tab → cuộn ngang (cả hai chiều)
    tabsEl.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); tabsEl.scrollBy({ left: e.deltaY }); } }, { passive: false });
    tabsEl.addEventListener('scroll', sync); new ResizeObserver(sync).observe(tabsEl);
    this.show('media');
  }

  show(id) {
    state.activeTab = id;
    for (const b of this.tabsEl.children) b.classList.toggle('active', !!b.dataset.tab && b.dataset.tab === id);
    if (this.mDown) { this.el.removeEventListener('pointerdown', this.mDown); this.mDown = null; this.el.onmouseenter = this.el.onmouseleave = null; this.mHover = false; }
    if (id !== 'media') this.mSel = new Set();
    this.el.innerHTML = '';
    this.el.classList.remove('has-cat');
    this['p_' + id]?.(this.el);
    const cw = this.el.querySelector('.cat-wrap'); // còn nội dung phía dưới danh mục (vd. phụ đề) → cả bảng cuộn, danh mục có chiều cao cố định
    if (cw && cw.nextElementSibling) { this.el.classList.remove('has-cat'); cw.classList.add('fixed'); }
    this.tabsEl.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---------- Media ----------
  p_media(el) {
    el.append(h('h3', {}, 'Thư viện media'));
    const box = h('div', { class: 'import-box', onclick: () => document.getElementById('fileInput').click() },
      h('b', {}, '＋ Nhập video, ảnh, nhạc'), h('span', { class: 'dim small' }, 'hoặc kéo thả file vào đây / vào timeline'));
    el.append(box);
    el.append(this.recordBox());
    const items = Object.values(state.project.media).filter((m) => m.type !== 'lut');
    if (!items.length) el.append(h('div', { class: 'mascot-card' }, mascot('chao', 120), h('b', {}, 'Xin chào, mình là Mink!'), 'Thả video, ảnh hoặc nhạc vào để bắt đầu nhé. Mọi thứ xử lý ngay trên máy bạn – riêng tư & miễn phí.'));
    const grid = h('div', { class: 'media-grid' });
    for (const m of items) grid.append(this.mediaItem(m));
    this.mSel = new Set([...(this.mSel || [])].filter((id) => state.project.media[id]));
    if (items.length) el.append(this.mediaBar(grid, items));
    el.append(grid);
    this.bindMediaSelect(el, grid, items);
    el.append(h('h4', {}, 'Nền màu & gradient'));
    const bgs = [['#000000'], ['#ffffff'], ['#0f172a', '#1e293b'], ['#22d3ee', '#8b5cf6'], ['#f472b6', '#facc15'], ['#16a34a', '#0ea5e9'], ['#dc2626', '#facc15'], ['#fb923c', '#c084fc'], ['#111827', '#4c1d95', '#db2777']];
    el.append(h('div', { class: 'grid sm' }, bgs.map((cols) => h('div', { class: 'tile', title: 'Thêm nền', onclick: async () => {
      const p = state.project;
      const m = await createColorMedia(cols, cols.length > 1 ? 'Gradient' : 'Màu ' + cols[0], p.width, p.height);
      addMediaClip(m.id);
    } }, h('div', { class: 'sw', style: { background: cols.length > 1 ? `linear-gradient(135deg, ${cols.join(',')})` : cols[0], border: '1px solid var(--line2)' } })))));
  }

  /** Ghi màn hình / webcam (kèm micro) */
  recordBox() {
    const sup = recordSupport();
    const mic = h('input', { type: 'checkbox', checked: this.recMic !== false });
    mic.addEventListener('change', () => { this.recMic = mic.checked; });
    const btn = (kind, text, title) => {
      const b = h('button', { class: 'btn small', title, disabled: !sup[kind] }, text);
      b.addEventListener('click', () => toggleRecording(kind, { mic: mic.checked, onChange: (on) => { b.textContent = on ? '⏹ Dừng' : text; b.classList.toggle('danger', on); } }));
      return b;
    };
    return h('div', { class: 'rec-box' },
      h('div', { class: 'rec-btns' }, btn('screen', '🖥 Ghi màn hình', 'Chọn màn hình / cửa sổ / thẻ để ghi'), btn('cam', '📷 Ghi webcam', 'Ghi hình từ webcam')),
      h('label', { class: 'rec-mic' }, mic, ' Ghi kèm micro'),
      sup.screen ? null : h('div', { class: 'hint' }, 'Ghi màn hình cần trình duyệt/ứng dụng hỗ trợ — nếu nút bị khoá, hãy dùng bản Chrome/Edge mới.'));
  }

  /** Thanh chọn nhiều cho thư viện media: chọn tất cả, bỏ chọn, thêm hàng loạt vào timeline */
  mediaBar(grid, items) {
    const cnt = h('span', { class: 'cnt' });
    const sync = () => {
      const n = this.mSel.size;
      for (const it of grid.children) it.classList.toggle('msel', this.mSel.has(it.dataset.media));
      cnt.textContent = n ? `Đã chọn ${n}/${items.length}` : `${items.length} file · Ctrl/Shift + nhấp hoặc kéo vùng trống để chọn nhiều`;
      addBtn.disabled = !n; addBtn.textContent = n ? `＋ Thêm ${n} vào timeline` : '＋ Thêm vào timeline';
      clr.disabled = !n;
    };
    this.syncMSel = sync;
    const all = h('button', { class: 'btn small', title: 'Chọn tất cả (Ctrl+A khi rê chuột trên thư viện)', onclick: () => { this.mSel = new Set(items.map((m) => m.id)); sync(); } }, '☑ Chọn tất cả');
    const clr = h('button', { class: 'btn small', onclick: () => { this.mSel.clear(); sync(); } }, 'Bỏ chọn');
    const addBtn = h('button', { class: 'btn small primary', title: 'Thêm lần lượt, nối tiếp nhau trên track chính', onclick: () => {
      const ids = items.filter((m) => this.mSel.has(m.id)).map((m) => m.id);
      if (!ids.length) return;
      const made = ids.map((id) => addMediaClip(id, { noCommit: true })).filter(Boolean);
      commit('Thêm nhiều media');
      select(made.map((c) => c.id));
      toast(`Đã thêm ${made.length} clip vào timeline`, 'ok');
    } }, '＋ Thêm vào timeline');
    queueMicrotask(sync);
    return h('div', { class: 'media-bar' }, all, clr, addBtn, cnt);
  }

  /** Nhấp / Ctrl / Shift để chọn; kéo trên vùng trống để tô chọn; Ctrl+A khi rê chuột trên thư viện */
  bindMediaSelect(el, grid, items) {
    const order = () => [...grid.children].map((n) => n.dataset.media);
    grid.addEventListener('click', (e) => {
      const it = e.target.closest('.media-item'); if (!it || e.target.closest('button')) return;
      const id = it.dataset.media;
      if (e.shiftKey && this.mAnchor) {
        const o = order(), a = o.indexOf(this.mAnchor), b = o.indexOf(id);
        if (a >= 0 && b >= 0) for (const k of o.slice(Math.min(a, b), Math.max(a, b) + 1)) this.mSel.add(k);
      } else if (e.ctrlKey || e.metaKey) { this.mSel.has(id) ? this.mSel.delete(id) : this.mSel.add(id); this.mAnchor = id; }
      else if (this.mSel.size === 1 && this.mSel.has(id)) this.mSel.clear();
      else { this.mSel = new Set([id]); this.mAnchor = id; }
      this.syncMSel?.();
    });
    const down = (e) => {
      if (e.button !== 0 || (e.target !== grid && e.target !== el)) return;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const base = additive ? new Set(this.mSel) : new Set();
      const gr = () => grid.getBoundingClientRect();
      const ox = e.clientX - gr().left, oy = e.clientY - gr().top;
      let box = null;
      const move = (ev) => {
        const r = gr(), cx = ev.clientX - r.left, cy = ev.clientY - r.top;
        if (!box && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
        if (!box) { box = h('div', { class: 'mmarquee' }); grid.append(box); }
        Object.assign(box.style, { left: Math.min(ox, cx) + 'px', top: Math.min(oy, cy) + 'px', width: Math.abs(cx - ox) + 'px', height: Math.abs(cy - oy) + 'px' });
        const br = box.getBoundingClientRect(), sel = new Set(base);
        for (const it of grid.querySelectorAll('.media-item')) { const q = it.getBoundingClientRect(); if (q.right > br.left && q.left < br.right && q.bottom > br.top && q.top < br.bottom) sel.add(it.dataset.media); }
        this.mSel = sel; this.syncMSel?.();
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); box?.remove(); if (!box && !additive) { this.mSel.clear(); this.syncMSel?.(); } };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
    this.mDown = down;
    el.addEventListener('pointerdown', down);
    el.onmouseenter = () => { this.mHover = true; }; el.onmouseleave = () => { this.mHover = false; };
    if (!this.mKeyBound) {
      this.mKeyBound = true;
      document.addEventListener('keydown', (e) => {
        if (!this.mHover || state.activeTab !== 'media' || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a') return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
        e.preventDefault(); e.stopPropagation();
        this.mSel = new Set(Object.values(state.project.media).filter((m) => m.type !== 'lut').map((m) => m.id)); this.syncMSel?.();
      }, true);
    }
  }

  mediaItem(m) {
    const rt = runtime.get(m.id);
    const kind = { video: '🎬', image: '🖼', audio: '🎵' }[m.type];
    const th = h('div', { class: 'thumb', style: rt?.poster ? { backgroundImage: `url(${rt.poster})` } : {} }, rt?.poster ? '' : kind);
    const el = h('div', { class: 'media-item', draggable: true, 'data-media': m.id, title: `${m.name}\nNhấp đúp để thêm vào timeline` },
      th, h('span', { class: 'kind' }, m.generated === 'tts' ? '🎙 AI' : kind),
      m.type !== 'image' ? h('span', { class: 'dur' }, fmtTime(m.duration, 30, false)) : null,
      h('button', { class: 'add', title: 'Thêm vào timeline', onclick: (e) => { e.stopPropagation(); addMediaClip(m.id); } }, '＋'),
      this.proxyBadge(m),
      h('div', { class: 'meta' }, m.name));
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-mink-media', m.id); e.dataTransfer.effectAllowed = 'copy';
      if (this.mSel?.size > 1 && this.mSel.has(m.id)) e.dataTransfer.setData('application/x-mink-media-multi', JSON.stringify([...this.mSel])); // kéo cả nhóm đã chọn
    });
    el.addEventListener('dblclick', () => addMediaClip(m.id));
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const used = state.project.tracks.some((t) => t.clips.some((c) => c.mediaId === m.id));
      if (confirm(used ? `“${m.name}” đang được dùng. Xoá khỏi thư viện và timeline?` : `Xoá “${m.name}” khỏi thư viện?`)) {
        for (const t of state.project.tracks) t.clips = t.clips.filter((c) => c.mediaId !== m.id);
        cancelProxy(m.id);
        delete state.project.media[m.id];
        unloadMedia(m.id);
        commit('Xoá media');
        bus.emit('media');
      }
    });
    return el;
  }

  /** Nhãn Proxy: P = đã có bản nháp nhẹ; % = đang tạo; ⚡ = bấm để tạo */
  proxyBadge(m) {
    if (!proxyWorthy(m)) return null;
    const job = proxyJobs.get(m.id);
    const rt = runtime.get(m.id);
    if (rt?.proxyUrl) return h('button', { class: 'px ok', title: 'Đã có bản nháp 540p: xem trước mượt, xuất vẫn dùng file gốc.\nBấm để xoá bản nháp', onclick: (e) => { e.stopPropagation(); removeProxy(m.id); } }, 'P');
    if (job) return h('button', { class: 'px run', 'data-px': m.id, title: 'Đang tạo bản nháp (proxy)… bấm để huỷ', onclick: (e) => { e.stopPropagation(); cancelProxy(m.id); } }, Math.round(job.progress * 100) + '%');
    return h('button', { class: 'px', title: 'Tạo bản nháp 540p (Proxy) để xem trước mượt trên máy yếu', onclick: (e) => { e.stopPropagation(); requestProxy(m.id); } }, '⚡');
  }

  refreshThumbs() {
    for (const el of this.el.querySelectorAll('.media-item')) {
      const rt = runtime.get(el.dataset.media);
      const th = el.querySelector('.thumb');
      if (rt?.poster && !th.style.backgroundImage) { th.style.backgroundImage = `url(${rt.poster})`; th.textContent = ''; }
    }
  }

  // ---------- Văn bản ----------
  p_text(el) {
    el.append(h('h3', {}, 'Văn bản & phụ đề'));
    const mode = this.textMode || 'style';
    const seg = h('div', { class: 'seg wide' }, [['style', 'Mẫu chữ'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh']].map(([k, l]) =>
      h('button', { class: k === mode ? 'active' : '', onclick: () => { this.textMode = k; this.show('text'); } }, l)));
    el.append(seg);
    if (mode === 'fx') return this.textFxPanel(el);
    if (mode === 'anim') return this.textAnimPanel(el);
    el.append(h('div', { class: 'hint' }, 'Nhấp một mẫu để thêm chữ tại đầu phát, hoặc kéo thả vào timeline. Mẫu có sẵn hoạt ảnh sẽ tự chạy.'));
    catalog(el, {
      id: 'text', entries: Object.entries(TEXT_PRESETS), cats: TEXT_CATS, catOf: (k, pr) => pr.cat, placeholder: 'Tìm mẫu chữ…', preview: (k, pr) => ['text', k, pr, pr.name],
      tile: (k, pr) => thumbTile({ kind: 'text', id: k, def: pr, name: pr.name, icon: 'Aa', title: pr.name + ' · kéo thả lên timeline', onclick: () => addTextClip(k) }),
    });
    el.append(h('h4', {}, 'Phụ đề'));
    el.append(this.autoSubBox());
    el.append(h('button', { class: 'btn block', onclick: () => document.getElementById('srtInput').click() }, '📥 Nhập phụ đề SRT/VTT'));
    el.append(h('button', { class: 'btn block', onclick: () => textEditDialog() }, '✂ Chỉnh video bằng văn bản (bỏ dòng = cắt đoạn)'));
    el.append(this.translateBox());
    el.append(h('div', { class: 'hint' }, 'Mẹo: tab “Giọng AI” tự tạo phụ đề khớp từng câu với giọng đọc.'));
  }

  /** Phụ đề tự động bằng Whisper (chạy trên máy) */
  autoSubBox() {
    const st = (this.subState ||= { model: 'Xenova/whisper-small', language: 'vi', maxWords: 7, preset: 'subtitle' });
    const selOf = (opts, key) => { const s = h('select', {}, Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: k === st[key] }, l))); s.addEventListener('change', () => { st[key] = s.value; }); return s; };
    const models = Object.fromEntries(Object.entries(WHISPER_MODELS).map(([k, m]) => [k, `${m.name} (${m.size})`]));
    const presets = Object.fromEntries(Object.entries(TEXT_PRESETS).filter(([, p]) => ['Phụ đề', 'Cơ bản'].includes(p.cat)).map(([k, p]) => [k, p.name]));
    const words = h('input', { type: 'range', min: 3, max: 14, step: 1, value: st.maxWords });
    const wv = h('span', { class: 'dim small', style: { width: '30px', textAlign: 'right' } }, st.maxWords);
    words.addEventListener('input', () => { st.maxWords = +words.value; wv.textContent = words.value; });
    const prog = h('div', { class: 'progress hidden' }, h('div'));
    const status = h('div', { class: 'dim small' });
    let ac = null;
    const btn = h('button', { class: 'btn primary block' }, '🎤 Tạo phụ đề tự động');
    btn.addEventListener('click', async () => {
      if (ac) { ac.abort(); stopTranscribe(); return; }
      const sel = selectedClips((c) => (c.type === 'video' || c.type === 'audio'));
      const P = state.project;
      const ids = sel.length ? sel.map((x) => x.clip.id) : P.tracks.flatMap((t) => t.clips).filter((c) => (c.type === 'video' || c.type === 'audio') && !c.muted).map((c) => c.id);
      if (!ids.length) return toast('Chưa có clip video / âm thanh nào để nhận dạng', 'warn');
      ac = new AbortController();
      btn.textContent = '⏹ Dừng'; prog.classList.remove('hidden');
      status.textContent = `Đang chuẩn bị (${ids.length} clip${sel.length ? ' đã chọn' : ''})…`;
      try {
        // qua hàng đợi AI nền: hiện trên chip trạng thái, chạy lần lượt với các việc AI khác
        const sig = ac.signal;
        const job = enqueue({ key: 'subs', label: '🎤 Phụ đề tự động', quiet: true, run: ({ signal, onProgress: qp }) => { signal.addEventListener('abort', () => { ac?.abort(); stopTranscribe(); }); return autoSubtitles(ids, { ...st, signal: sig, onProgress: (p) => {
          qp(p.phase === 'run' ? p.doneSec / Math.max(1, p.totalSec) : 0, p.phase === 'download' ? 'Đang tải mô hình Whisper (chỉ lần đầu)…' : 'Đang nhận dạng giọng nói…');
          const who = p.clips > 1 ? `Clip ${p.clipIndex + 1}/${p.clips} · ` : '';
          if (p.phase === 'download' && p.total) {
            status.textContent = `${who}Tải mô hình ${(p.loaded / 1048576).toFixed(1)}/${(p.total / 1048576).toFixed(1)} MB (chỉ lần đầu)`;
            prog.firstChild.style.width = (p.loaded / p.total) * 100 + '%';
          } else if (p.phase === 'run') {
            status.textContent = `${who}Đang nhận dạng ${fmtTime(p.doneSec, 30, false)} / ${fmtTime(p.totalSec, 30, false)}…`;
            prog.firstChild.style.width = Math.max(5, (p.doneSec / Math.max(1, p.totalSec)) * 100) + '%';
          }
        } }); } });
        sig.addEventListener('abort', () => cancelJob(job.id));
        const r = await job.promise;
        status.textContent = `✅ Đã tạo ${r.count} dòng phụ đề${r.fallback ? ' (mốc theo câu, không theo từng từ)' : ''}`;
        toast(`Đã tạo ${r.count} dòng phụ đề – chỉnh chữ bằng cách chọn dòng trên timeline`, 'ok');
      } catch (e) {
        if (e.name === 'AbortError') status.textContent = 'Đã dừng.';
        else { status.textContent = '⚠ ' + e.message; toast(e.message, 'error'); }
      }
      ac = null; btn.textContent = '🎤 Tạo phụ đề tự động'; prog.classList.add('hidden');
    });
    return h('div', { class: 'card' },
      h('div', { class: 'hint' }, 'Nhận dạng giọng nói ngay trên máy (Whisper) rồi đặt thành các dòng phụ đề đúng mốc thời gian. Chọn clip trên timeline, hoặc để trống để làm cho mọi clip. Lần đầu cần Internet để tải mô hình, sau đó dùng offline.'),
      h('div', { class: 'row' }, h('label', {}, 'Mô hình'), h('div', { class: 'ctl' }, selOf(models, 'model'))),
      h('div', { class: 'row' }, h('label', {}, 'Ngôn ngữ'), h('div', { class: 'ctl' }, selOf(WHISPER_LANGS, 'language'))),
      h('div', { class: 'row' }, h('label', {}, 'Kiểu phụ đề'), h('div', { class: 'ctl' }, selOf(presets, 'preset'))),
      h('div', { class: 'row' }, h('label', {}, 'Số từ/dòng'), h('div', { class: 'ctl' }, words, wv)),
      btn, prog, status);
  }

  /** Dịch phụ đề sang ngôn ngữ khác (OPUS-MT chạy trên máy) */
  translateBox() {
    const st = (this.trState ||= { from: 'vi', to: 'en', mode: 'new' });
    const selOf = (opts, key) => { const s = h('select', {}, Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: k === st[key] }, l))); s.addEventListener('change', () => { st[key] = s.value; }); return s; };
    const targets = Object.fromEntries(Object.entries(TRANSLATE_LANGS).filter(([k]) => !['ko', 'th'].includes(k)));
    const prog = h('div', { class: 'progress hidden' }, h('div'));
    const status = h('div', { class: 'dim small' });
    let busy = false;
    const btn = h('button', { class: 'btn block' }, '🌐 Dịch phụ đề');
    btn.addEventListener('click', async () => {
      if (busy) { stopTranslate(); return; }
      if (st.from === st.to) return toast('Ngôn ngữ nguồn và đích đang giống nhau', 'warn');
      busy = true; btn.textContent = '⏹ Dừng'; prog.classList.remove('hidden'); status.textContent = 'Đang chuẩn bị…';
      try {
        const r = await translateSubtitles({ ...st, onProgress: (m) => {
          const step = m.steps > 1 ? `Bước ${m.step + 1}/${m.steps} (qua tiếng Anh) · ` : '';
          if (m.phase === 'download') { status.textContent = `${step}Tải mô hình dịch ${(m.loaded / 1048576).toFixed(1)}/${(m.total / 1048576).toFixed(1)} MB (chỉ lần đầu)`; prog.firstChild.style.width = (m.loaded / m.total) * 100 + '%'; }
          else { status.textContent = `${step}Đang dịch ${m.done}/${m.total} dòng…`; prog.firstChild.style.width = (m.done / m.total) * 100 + '%'; }
        } });
        status.textContent = `✅ Đã dịch ${r.count} dòng`;
        toast(st.mode === 'replace' ? `Đã dịch ${r.count} dòng phụ đề (thay chữ gốc)` : `Đã dịch ${r.count} dòng sang track phụ đề mới`, 'ok');
      } catch (e) {
        if (e.name === 'AbortError') status.textContent = 'Đã dừng.';
        else { status.textContent = '⚠ ' + e.message; toast(e.message, 'error'); }
      }
      busy = false; btn.textContent = '🌐 Dịch phụ đề'; prog.classList.add('hidden');
    });
    return h('div', { class: 'card' },
      h('div', { class: 'hint' }, 'Dịch các dòng phụ đề hiện có (bản máy dịch, nên đọc lại trước khi xuất). Mỗi chiều tải mô hình ~80–110 MB một lần; cặp không có mô hình trực tiếp sẽ dịch qua tiếng Anh nên kém chính xác hơn.'),
      h('div', { class: 'row' }, h('label', {}, 'Từ'), h('div', { class: 'ctl' }, selOf(TRANSLATE_LANGS, 'from'))),
      h('div', { class: 'row' }, h('label', {}, 'Sang'), h('div', { class: 'ctl' }, selOf(targets, 'to'))),
      h('div', { class: 'row' }, h('label', {}, 'Kết quả'), h('div', { class: 'ctl' }, selOf({ new: 'Tạo track phụ đề mới (giữ bản gốc)', replace: 'Thay chữ trên phụ đề hiện có' }, 'mode'))),
      btn, prog, status);
  }

  selectedTexts() {
    const sel = selectedClips((c) => c.type === 'text');
    if (!sel.length) toast('Hãy chọn một clip chữ trên timeline trước', 'warn');
    return sel;
  }

  /** Gói hiệu ứng trang trí chữ: viền kép, khối 3D, bóng dài, glitch, chữ rỗng, chữ cong… */
  textFxPanel(el) {
    el.append(h('div', { class: 'hint' }, 'Chọn clip chữ trên timeline rồi nhấp một hiệu ứng. Tinh chỉnh chi tiết ở bảng bên phải → tab “Chữ”.'));
    el.append(h('div', { class: 'grid' }, Object.entries(TEXT_FX_PACKS).map(([k, fx]) =>
      thumbTile({ kind: 'textfx', id: k, def: fx, name: fx.name, icon: '✨', onclick: () => {
        const sel = this.selectedTexts(); if (!sel.length) return;
        for (const { clip } of sel) Object.assign(clip.style, fx.style);
        commit('Hiệu ứng chữ'); toast(`Đã áp “${fx.name}”`, 'ok'); bus.emit('selection');
      } }))));
  }

  /** Thư viện hoạt ảnh chữ theo ký tự: vào / ra / lặp */
  textAnimPanel(el) {
    const slot = this.animSlot || 'animIn';
    el.append(h('div', { class: 'seg wide' }, [['animIn', 'Vào'], ['animOut', 'Ra'], ['animLoop', 'Lặp']].map(([k, l]) =>
      h('button', { class: k === slot ? 'active' : '', onclick: () => { this.animSlot = k; this.show('text'); } }, l))));
    el.append(h('div', { class: 'hint' }, 'Chọn clip chữ trên timeline rồi nhấp một hoạt ảnh. Chữ chạy lần lượt từng ký tự (đổi “Chạy theo: từ / cả dòng” ở bảng bên phải → tab “Hoạt ảnh”).'));
    const T = slot === 'animLoop' ? TEXT_ANIM_LOOP : TEXT_ANIM_IN;
    for (const [cat, list] of groupAnims(T)) {
      el.append(h('h4', {}, cat));
      el.append(h('div', { class: 'grid' }, list.map(([id, name]) => thumbTile({ kind: 'textanim', id, def: { slot }, name, icon: '🔤', onclick: () => {
        const sel = this.selectedTexts(); if (!sel.length) return;
        for (const { clip } of sel) {
          clip[slot] = slot === 'animLoop' ? { type: id, speed: 1 } : { type: id, duration: Math.min(0.8, Math.max(0.3, clip.duration / 3)), by: clip[slot]?.by || 'char' };
        }
        commit('Hoạt ảnh chữ'); toast(`Đã áp “${name}”`, 'ok'); bus.emit('selection');
      } }))));
    }
    el.append(h('button', { class: 'btn small block', style: { marginTop: '12px' }, onclick: () => {
      const sel = this.selectedTexts(); if (!sel.length) return;
      for (const { clip } of sel) clip[slot] = slot === 'animLoop' ? { type: 'none', speed: 1 } : { type: 'none', duration: 0.5 };
      commit('Bỏ hoạt ảnh chữ'); bus.emit('selection');
    } }, '⊘ Bỏ hoạt ảnh này'));
  }

  // ---------- Nhãn dán ----------
  p_sticker(el) {
    el.append(h('h3', {}, 'Nhãn dán'));
    el.append(h('h4', {}, 'Mink – linh vật MinkProCut'));
    const poses = [['chao', 'Chào'], ['mung', 'Ăn mừng'], ['doc', 'Soi kỹ'], ['nghi', 'Đứng yên'], ['loi', 'Thắc mắc'], ['ngu', 'Buồn ngủ'], ['dau', 'Tai nghe']];
    el.append(h('div', { class: 'grid sm mink-stickers' }, poses.map(([k, l]) => h('div', { class: 'tile', title: 'Thêm nhãn dán Mink', onclick: () => this.addMinkSticker(k, l) },
      h('img', { src: MASCOT[k], alt: l, draggable: false }), l))));
    el.append(h('h4', {}, 'Hình vẽ vector'));
    el.append(this.shapeBox());
    for (const [g, list] of Object.entries(EMOJI_GROUPS)) {
      el.append(h('h4', {}, g));
      el.append(h('div', { class: 'grid sm stk-grid' }, list.map((e) => thumbTile({ kind: 'sticker', id: e, def: {}, name: e, icon: e, title: `Thêm nhãn dán ${e}`, onclick: () => addSticker(e) }))));
    }
  }

  /** Hình vẽ vector: chọn màu / viền rồi nhấp để thêm; SVG nên phóng to vẫn nét */
  shapeBox() {
    const st = (this.shapeState ||= { fill: '#ffffff', stroke: '#000000', strokeWidth: 0 });
    const colorIn = (key) => { const i = h('input', { type: 'color', value: st[key] }); i.addEventListener('input', () => { st[key] = i.value; grid.replaceWith(grid = mkGrid()); }); return i; };
    const sw = h('input', { type: 'range', min: 0, max: 60, step: 2, value: st.strokeWidth });
    sw.addEventListener('input', () => { st.strokeWidth = +sw.value; grid.replaceWith(grid = mkGrid()); });
    const mkGrid = () => h('div', { class: 'grid sm' }, Object.entries(SHAPES).map(([k, s]) => h('div', {
      class: 'tile', title: s.name, onclick: () => this.addShape(k),
      html: shapeSVG(k, st).replace('width="1024" height="1024"', 'width="40" height="40"'),
    })));
    let grid = mkGrid();
    return h('div', {},
      h('div', { class: 'row' }, h('label', {}, 'Màu nền'), h('div', { class: 'ctl' }, colorIn('fill'))),
      h('div', { class: 'row' }, h('label', {}, 'Màu viền'), h('div', { class: 'ctl' }, colorIn('stroke'))),
      h('div', { class: 'row' }, h('label', {}, 'Độ dày viền'), h('div', { class: 'ctl' }, sw)),
      grid,
      h('div', { class: 'hint' }, 'Hình là ảnh SVG: kéo to vẫn nét. Muốn đổi màu hình đã thêm thì thêm lại hình mới với màu khác. Mẹo: hạ độ mờ để làm nền chữ, hoặc dùng “Khung viền” làm khung cho ảnh.'));
  }

  async addShape(kind) {
    const st = this.shapeState;
    const blob = new Blob([shapeSVG(kind, st)], { type: 'image/svg+xml' });
    const m = await addMedia(blob, { type: 'image', name: SHAPES[kind].name, generated: 'shape' });
    const c = addMediaClip(m.id, { overlay: true, duration: 3, noCommit: true, start: state.time });
    if (!c) return;
    const p = state.project;
    c.transform.scale = 0.4; // clip ảnh vừa khung (contain) nên 1 = chạm cạnh ngắn của khung hình
    const tr = p.tracks.find((t) => t.clips.includes(c));
    if (tr === p.tracks.filter((t) => t.kind === 'visual').at(-1)) {
      tr.clips = tr.clips.filter((x) => x !== c);
      const { placeClip } = await import('../core/actions.js');
      placeClip(c, null, { forceNew: true, trackName: 'Hình vẽ' });
    }
    commit('Thêm hình vẽ'); select(c.id);
  }

  async addMinkSticker(pose, label) {
    const blob = await (await fetch(MASCOT[pose])).blob();
    const m = await addMedia(blob, { type: 'image', name: `Mink – ${label}`, generated: 'sticker' });
    const c = addMediaClip(m.id, { overlay: true, duration: 3, noCommit: true, start: state.time });
    if (c) {
      const p = state.project;
      c.transform.scale = 0.38; c.transform.x = p.width * 0.28; c.transform.y = p.height * 0.18;
      c.animIn = { type: 'pop', duration: 0.45 }; c.animLoop = { type: 'float', speed: 1 };
      // đưa lên lớp trên cùng thay vì track chính
      const tr = p.tracks.find((t) => t.clips.includes(c));
      if (tr === p.tracks.filter((t) => t.kind === 'visual').at(-1)) {
        tr.clips = tr.clips.filter((x) => x !== c);
        const { placeClip } = await import('../core/actions.js');
        placeClip(c, null, { forceNew: true, trackName: 'Nhãn dán' });
      }
      commit('Thêm nhãn dán Mink'); select(c.id);
    }
  }

  // ---------- Giọng đọc AI ----------
  p_tts(el) {
    const s = ttsState;
    el.append(h('h3', {}, 'Giọng đọc tiếng Việt AI ', h('span', { class: 'pro-tag' }, 'MIỄN PHÍ')));
    el.append(h('div', { class: 'hint' }, 'Chạy ngay trong trình duyệt bằng mô hình Piper – không cần tài khoản, không giới hạn ký tự. Lần đầu tải mô hình (~30–60 MB), sau đó dùng offline.'));
    const ta = h('textarea', { rows: 7, placeholder: 'Nhập nội dung cần đọc…' });
    ta.value = s.text;
    ta.addEventListener('input', () => { s.text = ta.value; cnt.textContent = `${ta.value.length} ký tự`; });
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    const cnt = h('div', { class: 'dim small', style: { textAlign: 'right' } }, `${s.text.length} ký tự`);
    el.append(ta, cnt);
    const voiceSel = h('select', {}, VI_VOICES.map((v) => h('option', { value: v.id, selected: v.id === s.voiceId }, `${v.name} (${v.size})`)));
    const spkRow = h('div', { class: 'row hidden' }, h('label', {}, 'Người đọc'), h('div', { class: 'ctl' }));
    const loadSpk = async () => {
      spkRow.classList.add('hidden');
      try {
        const sp = await speakersOf(s.voiceId);
        if (sp.length > 1) {
          const ss = h('select', {}, sp.map((x) => h('option', { value: x.sid, selected: x.sid === s.speaker }, `Giọng #${x.sid + 1} (${x.name})`)));
          ss.addEventListener('change', () => { s.speaker = +ss.value; });
          spkRow.lastChild.replaceChildren(ss);
          spkRow.classList.remove('hidden');
        } else s.speaker = 0;
      } catch { /* chưa có mạng */ }
    };
    voiceSel.addEventListener('change', () => { s.voiceId = voiceSel.value; s.speaker = 0; loadSpk(); cacheInfo(); });
    el.append(h('div', { class: 'row' }, h('label', {}, 'Giọng'), h('div', { class: 'ctl' }, voiceSel)), spkRow);
    loadSpk();
    const rng = (label, key, min, max, step, fmt) => {
      const r = h('input', { type: 'range', min, max, step, value: s[key] });
      const v = h('span', { class: 'dim small', style: { width: '44px', textAlign: 'right' } }, fmt(s[key]));
      r.addEventListener('input', () => { s[key] = +r.value; v.textContent = fmt(s[key]); });
      return h('div', { class: 'row' }, h('label', {}, label), h('div', { class: 'ctl' }, r, v));
    };
    el.append(rng('Tốc độ đọc', 'speed', 0.5, 2, 0.05, (x) => x.toFixed(2) + '×'),
      rng('Biểu cảm', 'expressive', 0.3, 1.6, 0.05, (x) => Math.round(x * 100) + '%'),
      rng('Nghỉ giữa câu', 'pause', 0, 1.5, 0.05, (x) => x.toFixed(2) + 's'));
    const chk = (label, key) => { const c = h('input', { type: 'checkbox', checked: s[key] }); c.addEventListener('change', () => { s[key] = c.checked; }); return h('label', { class: 'row', style: { cursor: 'pointer' } }, c, label); };
    el.append(chk('Chuẩn hoá tiếng Việt (đọc số, ngày, giờ, đơn vị, viết tắt)', 'normalize'), chk('Tự tạo phụ đề khớp giọng đọc', 'subtitles'));
    const pre = h('select', {}, Object.entries(TEXT_PRESETS).filter(([, p]) => ['Phụ đề', 'Cơ bản'].includes(p.cat)).map(([k, p]) => h('option', { value: k, selected: k === s.preset }, p.name)));
    pre.addEventListener('change', () => { s.preset = pre.value; });
    el.append(h('div', { class: 'row' }, h('label', {}, 'Kiểu phụ đề'), h('div', { class: 'ctl' }, pre)), rng('Số từ/dòng', 'maxWords', 2, 16, 1, (x) => x));
    const prog = h('div', { class: 'progress hidden' }, h('div'));
    const status = h('div', { class: 'dim small' });
    const work = h('div', { class: 'mascot-card hidden' }, mascot('doc', 80), h('b', {}, 'Mink đang đọc…'));
    const btn = h('button', { class: 'btn primary block', onclick: async () => {
      btn.disabled = true; prog.classList.remove('hidden'); work.classList.remove('hidden');
      try {
        const res = await synthesizeScript(s.text, s, (p) => {
          status.textContent = p.label + (p.total > 1000 ? ` ${(p.loaded / 1048576).toFixed(1)}/${(p.total / 1048576).toFixed(1)} MB` : '');
          prog.firstChild.style.width = (p.total ? (p.loaded / p.total) * 100 : 50) + '%';
        });
        placeNarration(res, s, state.time);
        commit('Thêm giọng đọc AI');
        toast(`Đã tạo giọng đọc ${res.duration.toFixed(1)} giây${s.subtitles ? ` + ${res.captions.length} dòng phụ đề` : ''}`, 'ok');
        status.textContent = '✅ Xong!';
        cacheInfo();
      } catch (e) {
        console.error(e);
        status.textContent = '❌ ' + e.message;
        toast('Không tạo được giọng: ' + e.message, 'error', 7000);
      } finally { btn.disabled = false; prog.classList.add('hidden'); work.classList.add('hidden'); }
    } }, '🎙 Tạo giọng & thêm vào timeline');
    el.append(h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
      h('button', { class: 'btn', title: 'Nghe nhanh bằng giọng có sẵn của hệ điều hành (không xuất được)', onclick: () => { if (!systemVoicePreview(s.text.slice(0, 300), s.speed)) toast('Máy chưa có giọng hệ thống tiếng Việt – hãy dùng nút Tạo giọng', 'warn'); } }, '🔈 Nghe nhanh')), btn, prog, status, work);
    const cacheEl = h('div', { class: 'hint' });
    const cacheInfo = async () => {
      const lines = await Promise.all(VI_VOICES.map(async (v) => `${(await isVoiceCached(v.id)) ? '✅' : '⬇️'} ${v.id}`));
      cacheEl.innerHTML = 'Mô hình trên máy:<br>' + lines.join('<br>');
    };
    cacheInfo();
    el.append(h('h4', {}, 'Bộ nhớ đệm'), cacheEl, h('button', { class: 'btn small', onclick: async () => { await clearVoiceCache(); cacheInfo(); toast('Đã xoá mô hình giọng đã tải'); } }, 'Xoá mô hình đã tải'));
  }

  // ---------- Âm thanh ----------
  p_audio(el) {
    el.append(h('h3', {}, 'Âm thanh & lồng tiếng'));
    const recBtn = h('button', { class: 'btn primary block' }, '⏺ Ghi âm lồng tiếng (vừa xem vừa nói)');
    const info = h('div', { class: 'dim small' });
    let rec = null;
    recBtn.addEventListener('click', async () => {
      if (rec) { rec.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        const chunks = [];
        rec = new MediaRecorder(stream);
        const t0 = state.time; const w0 = performance.now();
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          player.pause();
          clearInterval(iv); rec = null;
          recBtn.textContent = '⏺ Ghi âm lồng tiếng (vừa xem vừa nói)';
          const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });
          const m = await addMedia(blob, { type: 'audio', name: `🎤 Ghi âm ${new Date().toLocaleTimeString('vi')}`, generated: 'record', role: 'voice' });
          addMediaClip(m.id, { start: t0 });
          toast('Đã thêm bản ghi âm vào timeline', 'ok');
        };
        rec.start(200);
        player.play();
        recBtn.textContent = '⏹ Dừng ghi';
        const iv = setInterval(() => { info.textContent = `🔴 Đang ghi ${((performance.now() - w0) / 1000).toFixed(1)}s`; }, 100);
      } catch (e) { toast('Không truy cập được micro: ' + e.message, 'error'); rec = null; }
    });
    el.append(recBtn, info, h('div', { class: 'hint' }, 'Bản ghi đặt đúng vị trí đầu phát lúc bắt đầu và được gắn vai trò “Giọng nói” để tự giảm nhạc nền.'));
    el.append(h('h4', {}, 'Âm thanh trong thư viện'));
    const list = Object.values(state.project.media).filter((m) => m.type === 'audio');
    if (!list.length) el.append(h('div', { class: 'hint' }, 'Chưa có. Nhập file nhạc (MP3, WAV, M4A…) ở tab Media.'));
    const grid = h('div', { class: 'media-grid' });
    for (const m of list) grid.append(this.mediaItem(m));
    el.append(grid);
  }

  // ---------- Kho tài nguyên (âm thanh / video / LUT nhập hàng loạt, dùng cho mọi dự án) ----------
  p_kho(el) {
    const KHO_LINKS = [
      ['🔊 Kho nhạc & hiệu ứng âm thanh', 'https://drive.google.com/drive/folders/1z4Kmtr1ilK7KvKCyXIVYa0wbzwQulaFI?usp=sharing'],
      ['🎬 Kho video (ngang, đường phố, nền xanh, nền…)', 'https://drive.google.com/drive/folders/1DzMRH9tuJe5acz1WIFx21bSsEPQnJ4uY?usp=sharing'],
      ['📚 Trang tổng hợp (atplink.com/tailieucapcut)', 'https://atplink.com/tailieucapcut'],
    ];
    const st = (this.khoState ||= { kind: 'sfx', q: '', group: '', limit: 120 });
    el.append(h('h3', {}, 'Kho tài nguyên'));
    el.append(h('div', { class: 'hint' }, 'Tải kho miễn phí về một lần, nhập vào đây là dùng được ở MỌI dự án (lưu trong trình duyệt, không tải lên đâu). Ứng dụng chạy trên web nên không tự kéo được file từ Google Drive của người khác — bạn chỉ cần 2 bước:'));
    el.append(h('div', { class: 'kho-steps' },
      h('b', {}, '1. Tải kho: '), 'mở link, bấm chuột phải thư mục → ', h('b', {}, 'Tải xuống'), ' (Drive tự nén thành file .zip; kho lớn có thể chia nhiều file .zip).',
      h('div', { class: 'kho-links' }, KHO_LINKS.map(([t, u]) => h('a', { class: 'btn small', href: u, target: '_blank', rel: 'noopener noreferrer' }, t))),
      h('b', {}, '2. Nhập: '), 'bấm “Nhập cả kho” rồi chọn các file .zip vừa tải (hoặc thả vào khung này). Nhạc, video, ảnh, LUT .cube tự được xếp đúng chỗ theo tên thư mục.'));
    const zipIn = h('input', { type: 'file', accept: '.zip,audio/*,video/*,image/*,.cube', multiple: true, hidden: true });
    const dirIn = h('input', { type: 'file', multiple: true, hidden: true });
    dirIn.setAttribute('webkitdirectory', ''); dirIn.setAttribute('directory', '');
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const status = h('div', { class: 'dim small' });
    let abort = null;
    const cancel = h('button', { class: 'btn small', style: { display: 'none' }, onclick: () => abort?.abort() }, 'Dừng');
    const run = async (files) => {
      if (!files.length || abort) return;
      abort = new AbortController(); bar.style.display = ''; cancel.style.display = '';
      try {
        const r = await importBundle(files, { signal: abort.signal, onProgress: ({ done, total, name }) => {
          bar.firstChild.style.width = (total ? (done / total) * 100 : 0).toFixed(1) + '%';
          status.textContent = total ? `Đang nhập ${done}/${total}${name ? ' · ' + name : ''}` : '';
        } });
        const msg = `Đã nhập ${r.sfx} âm thanh, ${r.vid} video/ảnh, ${r.lut} LUT` + (r.dup ? ` · bỏ qua ${r.dup} file trùng` : '') + (r.failed ? ` · ${r.failed} file lỗi` : '') + (r.total === 0 ? ' — không thấy file nhạc / video / ảnh / .cube nào' : '');
        status.textContent = msg; toast(msg, r.failed || !r.total ? 'warn' : 'ok', 6000);
      } catch (e) { console.error(e); status.textContent = 'Lỗi: ' + (e.message || e); toast('Nhập kho thất bại: ' + (e.message || e), 'error', 6000); }
      abort = null; bar.style.display = 'none'; cancel.style.display = 'none'; draw();
    };
    zipIn.addEventListener('change', () => { const f = [...zipIn.files]; zipIn.value = ''; run(f); });
    dirIn.addEventListener('change', () => { const f = [...dirIn.files]; dirIn.value = ''; run(f); });
    el.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); el.classList.add('kho-drop'); } });
    el.addEventListener('dragleave', (e) => { if (e.target === el) el.classList.remove('kho-drop'); });
    el.addEventListener('drop', (e) => { el.classList.remove('kho-drop'); if (e.dataTransfer?.files?.length) { e.preventDefault(); e.stopPropagation(); run([...e.dataTransfer.files]); } });
    el.append(zipIn, dirIn, h('div', { class: 'kho-actions' },
      h('button', { class: 'btn primary', onclick: () => zipIn.click() }, '📥 Nhập cả kho (.zip / file)'),
      h('button', { class: 'btn', onclick: () => dirIn.click() }, '📁 Nhập từ thư mục'), cancel), bar, status);
    el.append(h('div', { class: 'hint' }, 'Lưu ý bản quyền: một số kho “chia sẻ miễn phí” gồm nhạc / video lấy từ thư viện trả phí hoặc từ YouTube. Dùng để học và luyện tập thì ổn; trước khi đăng công khai hay kiếm tiền, hãy kiểm tra giấy phép của từng file.'));
    // ---- thư viện ----
    const seg2 = h('div', { class: 'seg' });
    const search = h('input', { type: 'search', placeholder: 'Tìm trong kho…', value: st.q, style: { width: '100%' } });
    const chips = h('div', { class: 'kho-chips' });
    const list = h('div', {});
    const more = h('button', { class: 'btn small block', style: { display: 'none' }, onclick: () => { st.limit += 150; draw(); } }, 'Hiện thêm…');
    const clear = h('button', { class: 'btn small', onclick: async () => { if (confirm(st.kind === 'sfx' ? 'Xoá TOÀN BỘ âm thanh trong kho?' : 'Xoá TOÀN BỘ video / ảnh trong kho?')) { await clearAssets(st.kind); draw(); } } }, '🗑 Xoá cả mục này');
    let audioEl = null, playing = null;
    const stopAudio = () => { if (audioEl) { audioEl.pause(); URL.revokeObjectURL(audioEl.src); audioEl = null; } playing?.classList.remove('on'); playing = null; };
    const fmt = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
    async function draw() {
      stopAudio();
      const all = await listAssets(st.kind);
      seg2.replaceChildren(...[['sfx', '🔊 Âm thanh'], ['vid', '🎬 Video & ảnh']].map(([k, t]) => h('button', { class: st.kind === k ? 'on' : '', onclick: () => { st.kind = k; st.group = ''; st.limit = 120; draw(); } }, t)));
      const groups = [...new Set(all.map((a) => a.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
      chips.replaceChildren(...(groups.length > 1 ? ['', ...groups].map((g) => h('button', { class: 'chip' + (st.group === g ? ' on' : ''), onclick: () => { st.group = g; st.limit = 120; draw(); } }, g || 'Tất cả')) : []));
      const q = st.q.trim().toLowerCase();
      const items = all.filter((a) => (!st.group || a.group === st.group) && (!q || a.name.toLowerCase().includes(q)));
      const shown = items.slice(0, st.limit);
      if (!all.length) { list.replaceChildren(h('div', { class: 'hint' }, 'Chưa có gì. Làm theo 2 bước phía trên để nhập kho.')); more.style.display = 'none'; return; }
      const asDrag = (node, a) => makeDraggable(node, { kind: 'asset', id: a.id, k: st.kind, name: a.name });
      const del = (a) => h('button', { class: 'ovl-del', title: 'Xoá khỏi kho', onclick: async (e) => { e.stopPropagation(); await removeAsset(st.kind, a.id); draw(); } }, '✕');
      if (st.kind === 'sfx') {
        list.className = 'kho-list';
        list.replaceChildren(...shown.map((a) => {
          const play = h('button', { class: 'kho-play', title: 'Nghe thử' }, '▶');
          play.onclick = async (e) => {
            e.stopPropagation();
            if (playing === play) { stopAudio(); return; }
            stopAudio();
            const b = await assetBlob(a.id); if (!b) return;
            audioEl = new Audio(URL.createObjectURL(b)); audioEl.onended = stopAudio; playing = play; play.classList.add('on'); audioEl.play().catch(() => stopAudio());
          };
          const row = h('div', { class: 'kho-row', title: `${a.name}${a.group ? ' · ' + a.group : ''} — nhấp để thêm tại đầu phát, hoặc kéo thả xuống timeline`, onclick: () => addAssetClip('sfx', a.id) },
            play, h('span', { class: 'nm' }, a.name), h('span', { class: 'dim small' }, fmt(a.duration)), del(a));
          return asDrag(row, a);
        }));
      } else {
        list.className = 'grid ovl-grid';
        list.replaceChildren(...shown.map((a) => asDrag(h('div', { class: 'tile ovl', title: `${a.name}${a.group ? ' · ' + a.group : ''}${a.duration ? ' · ' + fmt(a.duration) : ''} — nhấp để thêm, hoặc kéo thả`, onclick: () => addAssetClip('vid', a.id) },
          h('div', { class: 'th', style: { backgroundImage: `url(${a.thumb})` } }), h('span', { class: 'nm' }, a.name), del(a)), a)));
      }
      more.style.display = items.length > shown.length ? '' : 'none';
      more.textContent = `Hiện thêm… (${items.length - shown.length} mục nữa)`;
      clear.style.display = '';
      // đếm
      status.dataset.count = `${all.length}`;
    }
    search.addEventListener('input', () => { st.q = search.value; st.limit = 120; draw(); });
    el.append(h('h4', {}, 'Trong kho của tôi'), seg2, search, chips, list, more, h('div', { style: { marginTop: '8px' } }, clear));
    draw();
  }

  // ---------- Hiệu ứng ----------
  p_effects(el) {
    el.append(h('h3', {}, 'Hiệu ứng ', h('span', { class: 'dim small' }, `${Object.keys(EFFECTS).length - 3} hiệu ứng · ${new Set(Object.entries(EFFECTS).map(([k, d]) => d.fam || k)).size - 3} kiểu`)));
    el.append(h('div', { class: 'hint' }, 'Kéo hiệu ứng thả lên clip (hoặc lên timeline để tạo lớp hiệu ứng 3 giây), hoặc nhấp để thêm vào clip đang chọn. Rê chuột để xem chuyển động.'));
    el.append(h('button', { class: 'btn small block', onclick: () => addAdjustLayer() }, '＋ Lớp điều chỉnh trống'));
    catalog(el, {
      id: 'effects', family: (k, d) => d.fam, apply: (k, d) => this.applyEffect(k, d), entries: Object.entries(EFFECTS), cats: EFFECT_CAT_ORDER, virtual: { 'Phổ biến': POPULAR_EFFECTS }, defaultCat: 'Phổ biến',
      catOf: (k, d) => d.cat, placeholder: 'Tìm hiệu ứng… (vd: glitch, neon, mưa)', preview: (k, d) => (k === 'lut' ? null : ['fx', k, d, d.name]),
      tile: (k, d) => (k === 'lut'
        ? h('div', { class: 'tile', title: 'Nhập file .cube (LUT 3D từ DaVinci Resolve, Premiere, Photoshop…)', onclick: () => this.importLut() }, h('span', { class: 'ic' }, d.icon), d.name)
        : thumbTile({ kind: 'fx', id: k, def: d, name: d.name, icon: d.icon, onclick: () => this.applyEffect(k, d) })),
    });
    this.overlaySection(el);
    this.lutSection(el);
    const luts = Object.values(state.project.media).filter((m) => m.type === 'lut');
    if (luts.length) {
      el.append(h('h4', {}, 'LUT đã nhập'));
      el.append(h('div', { class: 'grid' }, luts.map((m) => h('div', { class: 'tile', title: `${m.name} · ${m.lutSize}³`, onclick: () => this.applyLut(m) }, h('span', { class: 'ic' }, '🎨'), m.title || m.name.replace(/\.cube$/i, '')))));
    }
  }

  /** Video / ảnh phủ do người dùng tự nhập (nền đen, hoà trộn Screen): kéo thả hoặc nhấp để thêm vào timeline */
  overlaySection(el) {
    const grid = h('div', { class: 'grid ovl-grid' });
    const pick = h('input', { type: 'file', accept: 'video/*,image/*', multiple: true, hidden: true });
    const draw = async () => {
      const list = await listOverlays();
      grid.replaceChildren(...(list.length ? list.map((o) => {
        const t = h('div', { class: 'tile ovl', title: `${o.name}${o.duration ? ` · ${o.duration.toFixed(1)}s` : ''} — nhấp để thêm tại đầu phát, hoặc kéo thả lên timeline`, onclick: () => addOverlayClip(o.id) },
          h('div', { class: 'th', style: { backgroundImage: `url(${o.thumb})` } }), h('span', { class: 'nm' }, o.name),
          h('button', { class: 'ovl-del', title: 'Xoá khỏi danh sách', onclick: async (e) => { e.stopPropagation(); if (confirm(`Xoá “${o.name}” khỏi danh sách video phủ?`)) { await removeOverlay(o.id); draw(); } } }, '✕'));
        return makeDraggable(t, { kind: 'overlay', id: o.id, name: o.name });
      }) : [h('div', { class: 'hint' }, 'Chưa có. Tải video / ảnh phủ (nền đen: light leak, pháo hoa, hạt bụi, lửa…) từ nguồn bạn tin cậy rồi nhập vào đây. Kiểm tra giấy phép của từng nguồn trước khi dùng.')]));
    };
    pick.addEventListener('change', async () => { const a = await importOverlays([...pick.files]); pick.value = ''; if (a.length) toast(`Đã nhập ${a.length} video / ảnh phủ`, 'ok'); draw(); });
    el.append(h('h4', {}, 'Video phủ của tôi'), pick, grid, h('button', { class: 'btn small block', onclick: () => pick.click() }, '＋ Nhập video / ảnh phủ…'));
    draw();
  }

  /** “LUT của tôi”: thư viện LUT lưu lâu dài, ảnh xem trước thật, nhấp hoặc kéo thả để áp */
  lutSection(el) {
    const grid = h('div', { class: 'grid lut-grid' });
    const pick = h('input', { type: 'file', accept: '.cube', multiple: true, hidden: true });
    const draw = async () => {
      const list = await listLuts();
      grid.replaceChildren(...(list.length ? list.map((o) => {
        const nm = o.title || o.name;
        const t = thumbTile({ kind: 'lut', id: o.id, def: { prepare: () => ensureLut(o.id) }, name: nm, icon: '🎨', title: `${nm} · ${o.size}³ — nhấp để áp cho clip đang chọn, hoặc kéo thả lên clip / timeline`, onclick: () => this.applyLibLut(o.id) });
        t.append(h('button', { class: 'ovl-del', title: 'Xoá khỏi thư viện', onclick: async (e) => { e.stopPropagation(); if (confirm(`Xoá LUT “${nm}” khỏi thư viện?`)) { await removeLut(o.id); draw(); } } }, '✕'));
        return t;
      }) : [h('div', { class: 'hint' }, 'Chưa có LUT nào. Nhập nhiều file .cube một lần (LUT log→rec709 của ARRI, LUT phim, LUT Resolve…). LUT được lưu trong trình duyệt, lần sau mở lại vẫn còn.')]));
    };
    pick.addEventListener('change', async () => { const a = await importLutFiles([...pick.files]); pick.value = ''; if (a.length) toast(`Đã nhập ${a.length} LUT vào thư viện`, 'ok'); draw(); });
    el.append(h('h4', {}, 'LUT của tôi'), pick, grid, h('button', { class: 'btn small block', onclick: () => pick.click() }, '＋ Nhập LUT (.cube, chọn nhiều file)…'));
    draw();
  }

  async applyLibLut(id) {
    const r = await lutEffect(id); if (!r) return;
    const vis = selectedClips((c) => c.type !== 'audio');
    if (vis.length) {
      for (const { clip } of vis) clip.effects.push({ ...r.effect, id: r.effect.id + clip.id });
      commit('Áp LUT'); toast(`Đã áp ${r.name.slice(2)} cho ${vis.length} clip`, 'ok'); bus.emit('selection');
    } else addAdjustLayer({ effect: r.effect, name: r.name });
  }

  /** Nhập LUT .cube rồi áp ngay cho clip đang chọn (hoặc tạo lớp điều chỉnh) */
  importLut() {
    const inp = h('input', { type: 'file', accept: '.cube', multiple: true });
    inp.addEventListener('change', async () => {
      const metas = await importFiles([...inp.files]);
      const luts = metas.filter((m) => m.type === 'lut');
      if (luts.length) { this.applyLut(luts[0]); if (state.activeTab === 'effects') this.show('effects'); }
    });
    inp.click();
  }

  applyLut(m) {
    const fx = { ...newEffect('lut', EFFECTS.lut), lutId: m.id };
    const name = m.title || m.name.replace(/\.cube$/i, '');
    const vis = selectedClips((c) => c.type !== 'audio');
    if (vis.length) {
      for (const { clip } of vis) clip.effects.push({ ...fx, id: fx.id + clip.id });
      commit('Áp LUT');
      toast(`Đã áp LUT “${name}” cho ${vis.length} clip`, 'ok');
      bus.emit('selection');
    } else addAdjustLayer({ effect: fx, name: '🎨 ' + name });
  }

  applyEffect(k, d) {
    const vis = selectedClips((c) => c.type !== 'audio');
    if (vis.length) {
      for (const { clip } of vis) clip.effects.push(newEffect(k, d));
      commit('Thêm hiệu ứng');
      toast(`Đã thêm “${d.name}” cho ${vis.length} clip`, 'ok');
      bus.emit('selection');
    } else addAdjustLayer({ effect: newEffect(k, d), name: d.icon + ' ' + d.name });
  }

  // ---------- Chuyển cảnh ----------
  p_transitions(el) {
    el.append(h('h3', {}, 'Chuyển cảnh ', h('span', { class: 'dim small' }, `${Object.keys(TRANSITIONS).length} chuyển cảnh · ${new Set(Object.entries(TRANSITIONS).map(([k, d]) => d.fam || k)).size} kiểu`)));
    el.append(h('div', { class: 'hint' }, 'Kéo chuyển cảnh thả lên clip phía SAU điểm nối, hoặc chọn clip rồi nhấp. Hoặc áp cho tất cả điểm nối.'));
    this.lastTransition ||= 'fade';
    catalog(el, {
      id: 'transitions', family: (k, t) => t.fam, apply: (k, t) => this.applyTransition(k, t), entries: Object.entries(TRANSITIONS), cats: Object.keys(TRANSITION_CATS), virtual: { 'Phổ biến': POPULAR_TRANSITIONS }, defaultCat: 'Phổ biến', catOf: (k, t) => t.cat, placeholder: 'Tìm chuyển cảnh… (vd: glitch, lửa, tim)', preview: (k, t) => ['tr', k, t, t.name],
      tile: (k, t) => thumbTile({ kind: 'tr', id: k, def: t, name: t.name, icon: t.icon, badge: t.params?.length ? h('span', { class: 'tile-dot', title: 'Có tuỳ chọn màu / cường độ' }) : null, onclick: () => this.applyTransition(k, t) }),
    });
    el.append(h('button', { class: 'btn block', style: { marginTop: '12px' }, onclick: () => transitionAll(this.lastTransition) }, '⇋ Áp chuyển cảnh vừa chọn cho mọi điểm nối'));
  }

  /** Áp một chuyển cảnh cho (các) clip đang chọn */
  applyTransition(k, t) {
    this.lastTransition = k; state.lastTransition = k;
    const vis = selectedClips((c) => c.type !== 'audio' && c.transitionIn);
    if (!vis.length) return toast('Hãy chọn một clip (clip phía sau điểm nối) hoặc kéo chuyển cảnh thả lên clip', 'warn');
    for (const { clip } of vis) clip.transitionIn = { type: k, duration: clip.transitionIn?.duration > 0.1 ? clip.transitionIn.duration : prefs.transDur, params: clip.transitionIn?.type === k ? clip.transitionIn.params || {} : {} };
    commit('Chuyển cảnh');
    toast(t.params?.length ? `Đã áp “${t.name}” — đổi màu / cường độ ở tab “Chuyển cảnh” bên phải` : `Đã áp “${t.name}”`, 'ok');
  }

  // ---------- Bộ lọc ----------
  p_filters(el) {
    el.append(h('h3', {}, 'Bộ lọc màu'));
    el.append(h('div', { class: 'hint' }, 'Kéo bộ lọc thả lên clip (hoặc lên timeline để tạo lớp bộ lọc), hoặc nhấp để áp cho clip đang chọn. Chỉnh cường độ ở bảng bên phải.'));
    const FCAT = {
      'Phim & điện ảnh': ['cinematic', 'kodak', 'fuji', 'vintage', 'polaroid', 'retro80', 'drama', 'hdr', 'lomo'],
      'Màu sắc': ['vivid', 'warm', 'cool', 'sunset', 'golden', 'pastel', 'mint', 'forest', 'neon', 'cyber'],
      'Đen trắng & mờ': ['bw', 'noir', 'sepia', 'bleach', 'matte', 'moon'],
      'Người & món ăn': ['portrait', 'korea', 'food', 'landscape'],
    };
    const catOf = (k) => Object.entries(FCAT).find(([, l]) => l.includes(k))?.[0] || FILTERS[k]?.cat || 'Khác';
    catalog(el, {
      id: 'filters', entries: Object.entries(FILTERS).filter(([k]) => k !== 'none'), cats: [...new Set([...Object.keys(FCAT), ...Object.values(FILTERS).map((f) => f.cat).filter(Boolean), 'Khác'])], catOf, placeholder: 'Tìm bộ lọc…', preview: (k, f) => ['filter', k, f, f.name],
      tile: (k, f) => thumbTile({ kind: 'filter', id: k, def: f, name: f.name, icon: '🎨', onclick: () => {
        const vis = selectedClips((c) => c.type !== 'audio' && c.type !== 'text');
        if (vis.length) { for (const { clip } of vis) clip.filter = { id: k, intensity: 1 }; commit('Bộ lọc'); toast(`Đã áp “${f.name}”`, 'ok'); }
        else addAdjustLayer({ filter: { id: k, intensity: 1 }, name: '🎨 ' + f.name });
      } }),
    });
  }

  // ---------- Công cụ Pro ----------
  p_pro(el) {
    el.append(h('h3', {}, 'Công cụ Pro ', h('span', { class: 'pro-tag' }, 'MIỄN PHÍ')));
    // Kịch bản → video
    const card1 = h('div', { class: 'card' }, h('b', {}, '📝 Kịch bản → Video tự động'),
      h('div', { class: 'hint' }, 'Dán kịch bản (mỗi đoạn = 1 cảnh). Mink tự đọc bằng giọng AI, ghép ảnh/video trong thư viện làm nền (có Ken Burns), chèn phụ đề & chuyển cảnh.'));
    const ta = h('textarea', { rows: 6, placeholder: 'Đoạn 1: Giới thiệu…\n\nĐoạn 2: Nội dung chính…\n\nĐoạn 3: Kêu gọi đăng ký kênh!' });
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    const st = h('div', { class: 'dim small' });
    const pb = h('div', { class: 'progress hidden' }, h('div'));
    const go = h('button', { class: 'btn primary block', onclick: async () => {
      go.disabled = true; pb.classList.remove('hidden');
      try {
        const end = await scriptToVideo(ta.value, { ...ttsState, transition: 'fade' }, (p) => { st.textContent = p.label || ''; pb.firstChild.style.width = (p.total ? (p.loaded / p.total) * 100 : 40) + '%'; });
        st.textContent = `✅ Xong – video dài ${fmtTime(end, 30, false)}`;
        toast('Đã dựng video từ kịch bản!', 'ok');
      } catch (e) { st.textContent = '❌ ' + e.message; toast(e.message, 'error', 6000); }
      finally { go.disabled = false; pb.classList.add('hidden'); }
    } }, '✨ Dựng video từ kịch bản');
    card1.append(ta, h('div', { class: 'hint' }, 'Dùng giọng, tốc độ & kiểu phụ đề đang chọn ở tab “Giọng AI”.'), go, pb, st);
    el.append(card1);

    // Nhịp nhạc
    const card2 = h('div', { class: 'card' }, h('b', {}, '🥁 Tự động cắt theo nhịp nhạc'),
      h('div', { class: 'hint' }, '1) Chọn clip nhạc trên timeline → Dò nhịp. 2) Khớp các clip trên track chính vào nhịp.'));
    let everyN = 1;
    const nSel = h('select', {}, [1, 2, 4, 8].map((n) => h('option', { value: n }, `Mỗi clip ${n} nhịp`)));
    nSel.addEventListener('change', () => { everyN = +nSel.value; });
    card2.append(h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
      h('button', { class: 'btn small', onclick: () => {
        const a = selectedClips((c) => c.type === 'audio' || c.type === 'video')[0];
        if (!a) return toast('Chọn một clip nhạc trước', 'warn');
        beatMarkers(a.clip.id);
      } }, 'Dò nhịp'), nSel, h('button', { class: 'btn small primary', onclick: () => syncClipsToBeats(everyN) }, 'Khớp clip theo nhịp'),
      h('button', { class: 'btn small', onclick: () => { state.project.markers = state.project.markers.filter((m) => !m.beat); commit('Xoá mốc nhịp'); } }, 'Xoá mốc nhịp')));
    el.append(card2);

    el.append(h('div', { class: 'card' }, h('b', {}, '🎞️ Chuyển động & bố cục'),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } },
        h('button', { class: 'btn small', onclick: autoKenBurns }, 'Ken Burns cho mọi ảnh'),
        h('button', { class: 'btn small', onclick: () => transitionAll('fade') }, 'Hoà tan mọi điểm nối')),
      h('div', { class: 'hint' }, 'Đổi khung hình nhanh (giữ bố cục, tự bật nền mờ):'),
      h('div', { class: 'grid sm' }, ['16:9', '9:16', '1:1', '4:5'].map((a) => h('div', { class: 'tile', onclick: () => {
        const [w, hh] = ASPECTS[a]; changeAspect(w, hh); state.project.background.type = 'blur'; commit('Nền mờ'); document.getElementById('aspectSel').value = a;
      } }, a)))));

    // Tách cảnh tự động
    const sens = h('select', {}, [[0.6, 'Ít nhạy (chỉ cắt rõ)'], [1, 'Vừa (khuyên dùng)'], [1.8, 'Rất nhạy']].map(([v, l]) => h('option', { value: v, selected: v === 1 }, l)));
    const scSt = h('div', { class: 'dim small' });
    el.append(h('div', { class: 'card' }, h('b', {}, '✂️ Tách cảnh tự động'),
      h('div', { class: 'hint' }, 'Phát hiện các điểm chuyển cảnh trong video dài (vlog, phim, video tải về) và cắt sẵn thành từng cảnh để sắp xếp, xoá nhanh.'),
      h('div', { class: 'row' }, h('label', {}, 'Độ nhạy'), h('div', { class: 'ctl' }, sens)),
      h('button', { class: 'btn small primary', onclick: async (e) => {
        const ids = selectedClips((c) => c.type === 'video').map((x) => x.clip.id);
        if (!ids.length) return toast('Chọn clip video cần tách cảnh trên timeline', 'warn');
        const btn = e.currentTarget; btn.disabled = true;
        try { await autoSplitScenes(ids, { sensitivity: +sens.value, onProgress: (k) => { scSt.textContent = `Đang phân tích… ${Math.round(k * 100)}%`; } }); scSt.textContent = ''; }
        catch (err) { scSt.textContent = '❌ ' + err.message; }
        finally { btn.disabled = false; }
      } }, 'Tách cảnh clip đã chọn'), scSt));

    // Đo độ to chuẩn phát sóng
    const loudOut = h('div', { class: 'loud-grid hidden' });
    const loudSt = h('div', { class: 'dim small' });
    const tgt = h('select', {}, LOUDNESS_TARGETS.map(([v, l]) => h('option', { value: v ?? 'off', selected: (state.project.master?.loudness ?? null) === v }, l)));
    tgt.addEventListener('change', () => { state.project.master = { ...(state.project.master || {}), loudness: tgt.value === 'off' ? null : +tgt.value }; commit('Mục tiêu độ to'); });
    el.append(h('div', { class: 'card' }, h('b', {}, '📈 Độ to chuẩn LUFS (EBU R128)'),
      h('div', { class: 'hint' }, 'Đo Integrated LUFS, Short-term, True Peak, LRA của bản trộn cuối. Khi xuất, âm thanh tự chuẩn hoá về mục tiêu – nền tảng sẽ không bóp nhỏ video của bạn.'),
      h('div', { class: 'row' }, h('label', {}, 'Mục tiêu'), h('div', { class: 'ctl' }, tgt)),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
        h('button', { class: 'btn small primary', onclick: async (e) => {
          const btn = e.currentTarget; btn.disabled = true;
          try {
            const m = await measureProject(state.project, { onProgress: (k) => { loudSt.textContent = `Đang đo… ${Math.round(k * 100)}%`; } });
            const t = state.project.master?.loudness;
            const cell = (label, v, unit, warn) => h('div', { class: 'lg' + (warn ? ' warn' : '') }, h('span', {}, label), h('b', {}, v + ' ' + unit));
            loudOut.replaceChildren(
              cell('Integrated', fmtLufs(m.integrated), 'LUFS', t != null && Math.abs(m.integrated - t) > 1),
              cell('Short-term max', fmtLufs(m.shortTermMax), 'LUFS'),
              cell('True Peak', fmtLufs(m.truePeak), 'dBTP', m.truePeak > -1),
              cell('Dải động (LRA)', m.lra.toFixed(1), 'LU'));
            loudOut.classList.remove('hidden');
            loudSt.textContent = t == null ? 'Gợi ý: chọn mục tiêu -14 LUFS cho YouTube/TikTok.' : `Khi xuất sẽ chỉnh ${(20 * Math.log10(gainForTarget(m, t))).toFixed(1)} dB để đạt ${t} LUFS (giới hạn đỉnh -1 dBTP).`;
          } catch (err) { loudSt.textContent = '❌ ' + err.message; }
          finally { btn.disabled = false; }
        } }, 'Đo độ to dự án'),
        h('button', { class: 'btn small', onclick: () => {
          const ids = selectedClips((c) => c.type === 'audio' || c.type === 'video').map((x) => x.clip.id);
          if (!ids.length) return toast('Chọn các clip cần cân bằng độ to', 'warn');
          normalizeClips(ids, state.project.master?.loudness ?? -14);
        } }, 'Cân bằng các clip đã chọn')),
      loudOut, loudSt));

    el.append(h('div', { class: 'card' }, h('b', {}, '💬 Phụ đề & chương'),
      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } },
        h('button', { class: 'btn small', onclick: () => document.getElementById('srtInput').click() }, 'Nhập SRT'),
        h('button', { class: 'btn small', onclick: () => saveBlob(new Blob([toSRT(state.project)], { type: 'text/plain' }), state.project.name, 'srt') }, 'Xuất SRT'),
        h('button', { class: 'btn small', onclick: () => saveBlob(new Blob([toVTT(state.project)], { type: 'text/vtt' }), state.project.name, 'vtt') }, 'Xuất VTT'),
        h('button', { class: 'btn small', onclick: async () => { const t = toChapters(state.project); try { await navigator.clipboard.writeText(t); toast('Đã chép chương YouTube vào bộ nhớ tạm', 'ok'); } catch { prompt('Chương YouTube:', t); } } }, 'Chép chương YouTube')),
      h('div', { class: 'hint' }, 'Chương YouTube lấy từ các mốc 🚩 (phím M) trên timeline.')));

    el.append(h('div', { class: 'card' }, h('b', {}, '🧪 Khác'),
      h('ul', { class: 'hint feature-list' },
        h('li', {}, 'Hiệu ứng GLSL tự viết: tab Hiệu ứng → “GLSL tuỳ chỉnh”.'),
        h('li', {}, 'Biểu đồ màu RGB: nút 📊 dưới khung xem trước.'),
        h('li', {}, 'Đổi giọng / xoá khoảng lặng / chuẩn hoá: chọn clip âm thanh → bảng phải.'),
        h('li', {}, 'Lưu cả dự án + media thành 1 file .mink để mang sang máy khác.'))));
  }
}

export async function importSRTFile(file) {
  const subs = parseSRT(await file.text());
  if (!subs.length) return toast('Không đọc được phụ đề trong file', 'error');
  const p = state.project;
  const { createTrack } = await import('../core/model.js');
  const tr = createTrack('visual', 'Phụ đề'); tr.keep = true;
  p.tracks.unshift(tr);
  for (const s of subs) addTextClip('subtitle', { text: s.text, start: s.start, duration: Math.max(0.2, s.end - s.start), noCommit: true, track: tr.id });
  commit('Nhập phụ đề');
  toast(`Đã nhập ${subs.length} dòng phụ đề`, 'ok');
}

export { findClip, importFiles };
