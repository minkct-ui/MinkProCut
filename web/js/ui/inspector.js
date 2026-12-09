// Bảng thuộc tính bên phải: chỉnh clip đang chọn (biến đổi, keyframe, màu, hiệu ứng, chữ, âm thanh…)
import { state, bus, commit, touch, select, toast } from '../core/store.js';
import { enqueue, activeJob, cancelJob, jobs as aiJobs } from '../core/aiqueue.js';
import {
  findClip, propValue, setKeyframe, srcSpan, srcRange, srcAvail, effSpeed, setSpeedCurve, curveAt, SPEED_CURVES, removeKeyframe, hasKeyAt, fxValue, fxHasKeys, hasFxKeyAt, setFxKey, removeFxKey, ANIMS_IN, ANIMS_OUT, ANIMS_LOOP, clipEnd, DEFAULT_ADJUST, ASPECTS, projectDuration,
} from '../core/model.js';
import { clipAnimGroups } from '../core/clipanim.js';

import { thumbTile } from './thumbtile.js';
import { segState, onSegState, loadSegmenter } from '../render/segment.js';
import { EFFECTS, FILTERS, TRANSITIONS, BLEND_MODES, ADJUST_KEYS, ADJUST_LABELS, CUSTOM_GLSL_TEMPLATE } from '../render/shaders.js';
import { FONTS } from '../render/text.js';
import { importFont } from '../media/fonts.js';
import { h, clamp, debounce, EASING_LABELS, easeFn, fmtTime } from '../core/util.js';
import { slider, select as sel, selectGroups, color, check, textInput, seg, section, row, curveEditor } from './controls.js';
import { traceMask, handlesOf, maskPointsAt, upsertPointKey, removePointKey, insertPointAll, removePointAll } from '../core/maskpath.js';
import { defaultCurves, defaultHsl, defaultWheels, HSL_BANDS, WHEEL_ZONES } from '../core/curves.js';
import { defaultGraph, defaultKey, nodeById, canConnect, addSerial, addParallel, removeNode, removeMixerInput, setSrc, layoutGraph, MIXER_MODES, MAX_MIXER_INPUTS, MAX_NODES } from '../core/nodes.js';
import { TEXT_ANIM_IN, TEXT_ANIM_LOOP, groupAnims, isTextAnim } from '../core/textanim.js';
import { setProp } from './preview.js';
import { selectedClips, deleteSelection, breakCompound, enterCompound, replaceClipMedia } from '../core/actions.js';
import { removeSilence, beatMarkers, normalizeClips, voiceChange, stemSplit, transitionAll } from '../tools/pro.js';
import { VOICE_FX } from '../tools/audio-tools.js';
import { denoiseClip, DENOISE_MODELS } from '../tools/denoise.js';
import { demucsSplit, DEMUCS_MODEL_SIZE } from '../tools/demucs.js';
import { matchClipColor, autoEnhanceClip } from '../tools/colormatch.js';
import { mascot, icon } from './icons.js';
import { multicamDialog } from './multicam.js';
import { hdrParams, HDR_DEFAULTS } from '../render/hdr.js';
import { upscaleClip, estimateUpscale } from '../tools/upscale.js';
import { removeObjectClip, hasRemoveRegion } from '../tools/inpaint.js';
import { player } from '../engine/playback.js';
import { trackOverlay, findTarget, trackMask, removeMaskTrack } from '../tools/tracker.js';
import { stabilizeClip, removeStabilize, autoReframeClip, STAB_LEVELS } from '../tools/reframe.js';
import { runtime, importFiles } from '../media/library.js';
import { isCaption, splitCaption, mergeCaptions } from '../core/captions.js';
import { autoBeautify, removeRedEye, alignFace, removeFaceAlign, reshapeFace } from '../tools/facetools.js';
import { faceState, onFaceState, loadFace } from '../tools/face.js';
import { defaultAudioFx, defaultReverb, AUDIO_FX_PRESETS } from '../engine/audiofx.js';
const trackPrefs = { size: 0.14, rotate: false, zoom: false, perspective: false, spread: 0.15, maskRotate: true, maskZoom: true };

/** Họ biến thể: mục có `fam` thuộc họ đó; mục không có `fam` tự là một họ. */
const famOf = (tbl, id) => tbl[id]?.fam || id;
const siblingsOf = (tbl, id) => { const f = famOf(tbl, id); return Object.entries(tbl).filter(([k, d]) => (d.fam || k) === f).sort((a, b) => (a[0] === f ? -1 : b[0] === f ? 1 : 0)); };
const familyRoots = (tbl) => Object.entries(tbl).filter(([k, d]) => !d.fam || d.fam === k);
/** Ô chọn "Biến thể" gọn: chỉ hiện khi họ có ≥ 2 mục. */
function variantPicker(tbl, id, onPick) {
  const sib = siblingsOf(tbl, id); if (sib.length < 2) return null;
  const s = h('select', { title: 'Đổi sang biến thể khác cùng họ (màu / hướng / mức) mà không cần tìm lại trong danh sách' }, sib.map(([k, d]) => h('option', { value: k, selected: k === id }, (k === famOf(tbl, id) ? '● ' : '') + d.name)));
  s.addEventListener('change', () => onPick(s.value));
  return h('div', { class: 'fx-variant' }, row(`Biến thể (${sib.length})`, s));
}
const facePrefs = { eyes: 35, slim: 30, upright: true, size: true, center: true, targetY: 0.42, whiten: true, redeye: true };
const motionPrefs = { level: 'medium', follow: 0.6, rotate: true, faces: true, rs: false, jello: false, readout: 0.5 };

const TABS = {
  video: [['basic', 'Cơ bản'], ['audio', 'Âm thanh'], ['color', 'Màu'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh'], ['trans', 'Chuyển cảnh'], ['mask', 'Mặt nạ & Tách nền']],
  image: [['basic', 'Cơ bản'], ['color', 'Màu'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh'], ['trans', 'Chuyển cảnh'], ['mask', 'Mặt nạ & Tách nền']],
  text: [['text', 'Văn bản'], ['basic', 'Cơ bản'], ['anim', 'Hoạt ảnh'], ['fx', 'Hiệu ứng'], ['color', 'Màu'], ['trans', 'Chuyển cảnh']],
  audio: [['audio', 'Âm thanh'], ['voice', 'Đổi giọng'], ['protools', 'Công cụ Pro']],
  compound: [['basic', 'Cơ bản'], ['audio', 'Âm thanh'], ['color', 'Màu'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh'], ['trans', 'Chuyển cảnh']],
  adjust: [['color', 'Màu'], ['fx', 'Hiệu ứng'], ['basic', 'Cơ bản'], ['anim', 'Hoạt ảnh']],
};

export class Inspector {
  constructor(el) {
    this.el = el;
    this.tab = {};
    bus.on('selection', () => this.render());
    bus.on('project', (e) => { if (!e?.live) this.render(); });
    bus.on('focus-inspector', () => this.el.scrollTop = 0);
    // Ctrl+R (Tốc độ) / Alt+K (Keyframe): mở đúng tab + cuộn tới mục
    bus.on('insp-open', ({ tab, find }) => {
      const it = selectedClips()[0];
      if (!it) return toast('Chọn một clip trước', 'warn');
      if ((TABS[it.clip.type] || TABS.video).some(([k]) => k === tab)) this.tab[it.clip.type] = tab;
      this.render();
      const sec = [...this.el.querySelectorAll('.insp-body h4, .insp-body .card')].find((n) => n.textContent.trim().toLowerCase().startsWith(find.toLowerCase()));
      sec?.scrollIntoView({ block: 'start' });
    });
    const onTime = debounce(() => { if (!state.playing && this.hasKf()) this.render(); }, 120);
    bus.on('time', onTime);
    this.render();
  }

  hasKf() {
    const f = state.selection.length === 1 && findClip(state.project, state.selection[0]);
    return f && (Object.keys(f.clip.keyframes || {}).length > 0 || (f.clip.effects || []).some(fxHasKeys));
  }

  render() {
    const st = this.el.querySelector('.insp-body')?.scrollTop || 0;
    this.el.innerHTML = '';
    const items = selectedClips();
    if (!items.length) return this.renderProject();
    if (items.length > 1) return this.renderMulti(items);
    const { clip, track } = items[0];
    const tabs = TABS[clip.type] || TABS.video;
    let tab = this.tab[clip.type];
    if (!tabs.some(([k]) => k === tab)) tab = this.tab[clip.type] = tabs[0][0];
    const typeName = { video: 'Video', image: 'Ảnh', text: clip.sticker ? 'Nhãn dán' : 'Văn bản', audio: 'Âm thanh', adjust: 'Lớp điều chỉnh' }[clip.type];
    const head = h('div', { class: 'insp-head' },
      h('div', { class: 'insp-title' }, h('span', { class: 'pro-tag' }, typeName), h('span', {}, clip.name || state.project.media[clip.mediaId]?.name || clip.text?.slice(0, 30) || '')),
      h('div', { class: 'insp-tabs' }, tabs.map(([k, l]) => h('button', { class: k === tab ? 'active' : '', onclick: () => { this.tab[clip.type] = k; this.render(); } }, l))));
    const body = h('div', { class: 'insp-body' });
    const fn = this['tab_' + tab];
    if (fn) fn.call(this, body, clip, track);
    if (track.locked) body.prepend(h('div', { class: 'hint' }, '🔒 Track đang khoá – mở khoá ở đầu track để chỉnh trên timeline.'));
    this.el.append(head, body);
    body.scrollTop = st;
  }

  renderProject() {
    const p = state.project;
    const body = h('div', { class: 'insp-body' });
    // Cột “Chi tiết” kiểu CapCut: thông tin dự án + nút Sửa đổi (khi chưa chọn clip nào)
    const aspect = Object.entries(ASPECTS).find(([, [w, hh]]) => w === p.width && hh === p.height)?.[0] || `${p.width}:${p.height}`;
    const nClips = p.tracks.reduce((n, t) => n + t.clips.length, 0);
    const detail = (k, v) => h('div', { class: 'dt-row' }, h('span', { class: 'dt-k' }, k), h('span', { class: 'dt-v' }, v));
    body.append(h('div', { class: 'details' },
      detail('Tên', p.name || 'Dự án mới'),
      detail('Lưu tại', 'Tự động trong trình duyệt / ứng dụng · “Lưu file” để xuất .mink'),
      detail('Tỉ lệ khung', aspect),
      detail('Độ phân giải', `${p.width}×${p.height}`),
      detail('Tốc độ khung', `${p.fps || 30}fps`),
      detail('Thời lượng', fmtTime(projectDuration(p), p.fps || 30, false)),
      detail('Số clip / media', `${nClips} / ${Object.keys(p.media).length}`),
      h('button', { class: 'btn small dt-edit', onclick: () => document.getElementById('btnSettings')?.click() }, 'Sửa đổi')));
    body.append(h('div', { class: 'hint' }, 'Nhấp vào một clip trên timeline hoặc trên khung hình để chỉnh sửa clip đó.'));
    body.append(section('Nền dự án',
      seg({ label: 'Kiểu nền', options: { color: 'Màu trơn', blur: 'Làm mờ video' }, value: p.background.type, set: (v) => { p.background.type = v; } }),
      color({ label: 'Màu nền', value: p.background.color, set: (v) => { p.background.color = v; } }),
      p.background.type === 'blur' ? slider({ label: 'Độ mờ nền', min: 5, max: 120, value: p.background.blur, set: (v) => { p.background.blur = v; } }) : null,
      h('div', { class: 'hint' }, 'Nền làm mờ tự lấp đầy khoảng đen khi đổi khung 16:9 ↔ 9:16 (giống “Canvas mờ”).')));
    body.append(section('Tự động giảm nhạc nền (Ducking) · Pro',
      check({ label: 'Bật', value: p.ducking.enabled, set: (v) => { p.ducking.enabled = v; }, text: 'Hạ nhạc khi có giọng nói' }),
      slider({ label: 'Mức giảm (dB)', min: 3, max: 30, value: p.ducking.amount, set: (v) => { p.ducking.amount = v; } }),
      slider({ label: 'Độ mượt (giây)', min: 0.05, max: 1.5, step: 0.05, value: p.ducking.attack, set: (v) => { p.ducking.attack = v; } }),
      h('div', { class: 'hint' }, 'Clip có vai trò “Giọng nói” (giọng AI, ghi âm) sẽ tự làm nhỏ các clip “Nhạc nền”.')));
    this.el.append(h('div', { class: 'insp-head' }, h('div', { class: 'insp-title' }, h('span', { class: 'pro-tag' }, 'Chi tiết'))), body);
  }

  renderMulti(items) {
    const body = h('div', { class: 'insp-body' });
    body.append(h('div', { class: 'mascot-card' }, mascot('doc', 90), h('b', {}, `Đã chọn ${items.length} clip`), 'Chỉnh hàng loạt:'));
    const visual = items.filter((x) => x.clip.type !== 'audio');
    const media = items.filter((x) => x.clip.type === 'audio' || x.clip.type === 'video');
    if (visual.length) {
      body.append(sel({ label: 'Bộ lọc', options: Object.entries(FILTERS).map(([k, f]) => [k, f.name]), value: 'none', set: (v) => { for (const { clip } of visual) clip.filter = { id: v, intensity: 1 }; } }));
      body.append(sel({ label: 'Chuyển cảnh', options: [['none', 'Không'], ...Object.entries(TRANSITIONS).map(([k, t]) => [k, t.name])], value: 'none', set: (v) => { for (const { clip } of visual) if (clip.transitionIn) clip.transitionIn = { type: v, duration: 0.6 }; } }));
      body.append(sel({ label: 'Hoạt ảnh vào', options: ANIMS_IN, value: 'none', set: (v) => { for (const { clip } of visual) if (clip.animIn) clip.animIn = { type: v, duration: 0.5 }; } }));
    }
    if (media.length) {
      body.append(slider({ label: 'Âm lượng', min: 0, max: 200, value: 1, scale: 100, set: (v) => { for (const { clip } of media) clip.volume = v; } }));
      body.append(row(null, h('button', { class: 'btn small', onclick: () => normalizeClips(media.map((x) => x.clip.id)) }, 'Chuẩn hoá độ to (-14 LUFS)')));
    }
    const vis2 = visual.filter((x) => x.clip.type === 'video' || x.clip.type === 'image');
    if (vis2.length === 2 && vis2.length === items.length) {
      const nm = (x) => x.clip.name || state.project.media[x.clip.mediaId]?.name || 'clip';
      body.append(section('Khớp màu giữa 2 clip',
        h('button', { class: 'btn block', onclick: () => matchClipColor(vis2[0].clip.id, vis2[1].clip.id) }, `🎨 Đưa “${nm(vis2[1])}” về màu của “${nm(vis2[0])}”`),
        h('button', { class: 'btn block', onclick: () => matchClipColor(vis2[1].clip.id, vis2[0].clip.id) }, `🎨 Đưa “${nm(vis2[0])}” về màu của “${nm(vis2[1])}”`),
        h('div', { class: 'hint' }, 'Chuyển thống kê màu (trung bình và độ tương phản từng kênh) của clip này về clip kia, ghi thành đường cong màu để chỉnh tiếp. Hợp để làm đồng đều màu giữa các cảnh quay khác máy / khác ánh sáng; không thay được chỉnh màu tay khi cảnh khác hẳn nội dung.')));
    }
    body.append(row(null, h('button', { class: 'btn small danger', onclick: () => deleteSelection() }, 'Xoá tất cả')));
    this.el.append(h('div', { class: 'insp-head' }, h('div', { class: 'insp-title' }, h('span', { class: 'pro-tag' }, 'Nhiều clip'))), body);
  }

  // ---------- helpers ----------
  local(clip) { return clamp(state.time - clip.start, 0, clip.duration); }
  kf(clip, prop) {
    const local = this.local(clip);
    const has = !!clip.keyframes?.[prop]?.length;
    const on = hasKeyAt(clip, prop, local);
    return {
      state: on ? 'on' : has ? 'has' : '',
      toggle: () => {
        if (state.time < clip.start || state.time > clipEnd(clip)) { player.seek(clip.start); }
        const l = this.local(clip);
        if (hasKeyAt(clip, prop, l)) removeKeyframe(clip, prop, l);
        else setKeyframe(clip, prop, l, propValue(clip, prop, l));
        commit('Keyframe');
      },
    };
  }
  tslider(clip, prop, label, min, max, step = 1, scale = 1) {
    return slider({ label, min, max, step, scale, value: propValue(clip, prop, this.local(clip)), set: (v) => setProp(clip, prop, v), kf: this.kf(clip, prop) });
  }

  // ---------- tabs ----------
  tab_basic(b, clip) {
    const p = state.project;
    if (clip.type === 'compound') {
      const n = (clip.inner?.tracks || []).reduce((a, t) => a + t.clips.length, 0);
      b.append(section('Clip lồng',
        h('div', { class: 'hint' }, `Gồm ${n} clip trên ${(clip.inner?.tracks || []).length} track. Hiệu ứng, màu, hoà trộn, độ mờ đục và hoạt ảnh ở đây áp lên cả khối như một lớp.`),
        h('button', { class: 'btn block primary', onclick: () => enterCompound(clip.id) }, '✏ Sửa bên trong (nhấp đúp / Ctrl+Alt+Enter)'),
        h('button', { class: 'btn block', onclick: () => breakCompound() }, '🧩 Mở clip lồng (trả các clip về timeline)'),
        h('div', { class: 'hint' }, '“Sửa bên trong” mở timeline của riêng clip lồng, có hoàn tác riêng; “Mở clip lồng” trả các clip về dự án (gom lại bằng Alt+G).')));
    }
    if (clip.mcam?.id && !clip.mcam.audio) {
      b.append(section('Đa camera',
        h('div', { class: 'hint' }, `Đoạn này là góc ${clip.mcam.angle + 1} của một lần dựng đa camera. Đoạn đang tắt (mờ) là lúc chương trình ở góc khác — bật / tắt từng đoạn bằng phím V, hoặc cắt lại toàn bộ.`),
        h('button', { class: 'btn block primary', onclick: () => multicamDialog({ restore: clip.mcam.id }) }, '🎥 Sửa lại điểm cắt đa camera')));
    }
    if (clip.type !== 'adjust') {
      b.append(section('Biến đổi',
        this.tslider(clip, 'x', 'Vị trí X', -p.width, p.width),
        this.tslider(clip, 'y', 'Vị trí Y', -p.height, p.height),
        this.tslider(clip, 'scale', 'Tỉ lệ (%)', 1, 500, 1, 100),
        this.tslider(clip, 'rotation', 'Xoay (°)', -360, 360),
        slider({ label: 'Kéo giãn ngang (%)', min: 5, max: 400, step: 1, value: clip.transform.sx ?? 1, scale: 100, set: (v) => { clip.transform.sx = v; } }),
        slider({ label: 'Kéo giãn dọc (%)', min: 5, max: 400, step: 1, value: clip.transform.sy ?? 1, scale: 100, set: (v) => { clip.transform.sy = v; } }),
        this.tslider(clip, 'opacity', 'Độ mờ đục (%)', 0, 100, 1, 100),
        row('Lật', h('button', { class: 'btn small' + (clip.transform.flipX ? ' primary' : ''), onclick: () => { clip.transform.flipX = !clip.transform.flipX; commit('Lật'); } }, '⇋ Ngang'),
          h('button', { class: 'btn small' + (clip.transform.flipY ? ' primary' : ''), onclick: () => { clip.transform.flipY = !clip.transform.flipY; commit('Lật'); } }, '⇵ Dọc'),
          h('button', { class: 'btn small', title: 'Đặt lại vị trí/tỉ lệ/xoay', onclick: () => { Object.assign(clip.transform, { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, sx: 1, sy: 1 }); clip.keyframes = {}; commit('Đặt lại'); } }, '↺ Đặt lại'))));
      this.kfEase(b, clip);
      if (clip.type === 'video' || clip.type === 'image') this.replaceSection(b, clip);
      this.trackSection(b, clip);
      if (clip.type === 'video' || clip.type === 'image') this.faceSection(b, clip);
      if (clip.type === 'video') this.motionSection(b, clip);
      if (clip.type !== 'text') {
        b.append(section('Khung & hoà trộn',
          seg({ label: 'Vừa khung', options: { contain: 'Vừa', cover: 'Lấp đầy', fill: 'Kéo giãn', none: 'Gốc' }, value: clip.fit, set: (v) => { clip.fit = v; } }),
          sel({ label: 'Hoà trộn', options: BLEND_MODES, value: clip.blend, set: (v) => { clip.blend = v; } })));
        b.append(section('Cắt khung (crop)',
          ...['left', 'right', 'top', 'bottom'].map((k) => slider({ label: { left: 'Trái', right: 'Phải', top: 'Trên', bottom: 'Dưới' }[k] + ' (%)', min: 0, max: 45, value: clip.crop[k], scale: 100, set: (v) => { clip.crop[k] = v; } }))));
      } else b.append(section('Hoà trộn', sel({ label: 'Hoà trộn', options: BLEND_MODES, value: clip.blend, set: (v) => { clip.blend = v; } })));
    } else {
      b.append(this.tslider(clip, 'opacity', 'Cường độ lớp (%)', 0, 100, 1, 100));
      b.append(h('div', { class: 'hint' }, 'Lớp điều chỉnh áp màu & hiệu ứng cho MỌI lớp nằm bên dưới trong khoảng thời gian của nó.'));
    }
    if (clip.type === 'video') this.speedSection(b, clip);
    b.append(section('Thời lượng', slider({ label: 'Độ dài (giây)', min: 0.1, max: 120, step: 0.1, value: clip.duration, set: (v) => {
      let d = v;
      if (clip.type === 'video') { const m = state.project.media[clip.mediaId]; d = Math.min(d, srcAvail(clip, m.duration) / effSpeed(clip)); }
      clip.duration = d;
    } })));
    this.aiUpscaleSection(b, clip);
  }

  /** Việc AI chạy lâu, qua hàng đợi nền (core/aiqueue.js): nút + nút huỷ + thanh tiến độ + dòng trạng thái.
   *  `key` gắn nút với việc: Inspector vẽ lại (đổi clip, sửa thông số…) thì nút mới vẫn hiện đúng tiến độ của việc đang chạy.
   *  run({signal, onProgress}) → chuỗi trả về (nếu có) được dùng làm thông báo khi xong. */
  aiJob(label, run, key = label, quiet = false) {
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const status = h('div', { class: 'hint' });
    const stop = h('button', { class: 'btn block', style: { display: 'none' } }, '✖ Huỷ');
    const btn = h('button', { class: 'btn block primary' }, label);
    let seen = null;
    const paint = () => {
      const j = activeJob(key);
      if (j) {
        seen = j.id; btn.disabled = true; bar.style.display = ''; stop.style.display = '';
        btn.textContent = j.state === 'queued' ? '⏳ Đang chờ…' : `⏳ ${Math.round(j.p * 100)}%`;
        bar.firstChild.style.width = (j.p * 100).toFixed(1) + '%'; status.textContent = j.text || '';
        return;
      }
      btn.disabled = false; btn.textContent = label; bar.style.display = 'none'; stop.style.display = 'none';
      const done = seen && aiJobs.find((x) => x.id === seen);
      if (done) {
        seen = null; status.textContent = '';
        if (done.state === 'done') import('../tools/onnx.js').then((O) => { if (O.onnxStats.ep && status.isConnected) status.textContent = 'Xong · chạy bằng ' + O.engineLabel(); });
      }
    };
    const off = bus.on('aiqueue', () => { if (!btn.isConnected) off(); else paint(); });
    stop.onclick = () => { const j = activeJob(key); if (j) cancelJob(j.id); };
    btn.onclick = () => { enqueue({ key, label, run, quiet }); paint(); };
    paint();
    return [btn, stop, bar, status];
  }

  /** Lồng tiếng tự động (Việt hoá): Whisper → dịch → giọng Piper khớp thời lượng → track “Lồng tiếng” + phụ đề tiếng Việt */
  dubSection(b, clip) {
    if (clip.type !== 'video' && clip.type !== 'audio') return;
    const o = (this.dubOpts ||= { from: 'en', original: 'lower', subtitles: true, voiceId: 'vi_VN-vais1000-medium' });
    const LANGS = [['en', 'English'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['ru', 'Русский'], ['id', 'Bahasa Indonesia'], ['th', 'ไทย'], ['vi', 'Tiếng Việt (chỉ đọc lại)']];
    b.append(section('🌐 Lồng tiếng tự động (Việt hoá) · AI',
      sel({ label: 'Ngôn ngữ gốc', options: LANGS, value: o.from, set: (v) => { o.from = v; } }),
      sel({ label: 'Giọng đọc', options: [['vi_VN-vais1000-medium', 'VAIS1000 – rõ, tự nhiên'], ['vi_VN-25hours_single-low', '25hours – nhẹ & nhanh'], ['vi_VN-vivos-x_low', 'VIVOS']], value: o.voiceId, set: (v) => { o.voiceId = v; } }),
      sel({ label: 'Tiếng gốc', options: [['lower', 'Hạ nhỏ (15%)'], ['music', 'Giữ nhạc nền, bỏ giọng gốc (Demucs)'], ['mute', 'Tắt hẳn'], ['keep', 'Giữ nguyên']], value: o.original, set: (v) => { o.original = v; } }),
      check({ label: 'Phụ đề', value: o.subtitles, text: 'Thêm phụ đề tiếng Việt theo đúng lúc đọc', set: (v) => { o.subtitles = v; } }),
      ...this.aiJob('🌐 Lồng tiếng tiếng Việt', async ({ signal, onProgress }) => {
        const { autoDub } = await import('../tools/dub.js');
        const r = await autoDub(clip.id, { ...o, signal, onProgress });
        return `Đã lồng tiếng ${r.sentences} câu${r.speedups ? ` · ${r.speedups} câu đọc nhanh hơn (tối đa ×${r.maxSpeed.toFixed(2)}) để khớp thời lượng` : ''}`;
      }, 'dub:' + clip.id),
      h('div', { class: 'hint' }, 'Nhận dạng lời gốc (Whisper) → dịch sang tiếng Việt (OPUS-MT) → giọng Piper đọc từng câu đúng lúc câu gốc bắt đầu; câu dài hơn chỗ trống thì đọc nhanh hơn (tối đa ×1,6, không méo giọng). Tất cả chạy trên máy; lần đầu tải mô hình (Whisper + dịch + giọng, vài trăm MB). Bản dịch máy và nhận dạng có thể sai — xem lại phụ đề trước khi đăng. Ctrl+Z hoàn tác.')));
  }

  /** AI tăng độ phân giải ×2 cho clip ảnh / video (Swin2SR, chạy trên máy) */
  aiUpscaleSection(b, clip) {
    if (clip.type !== 'image' && clip.type !== 'video') return;
    const meta = state.project.media[clip.mediaId]; if (!meta?.width || !meta?.height) return;
    const fps = state.project.fps || 30, frames = clip.type === 'video' ? Math.max(1, Math.round(srcSpan(clip) * fps)) : 1;
    const est = estimateUpscale(Math.round(meta.width / 2) * 2, Math.round(meta.height / 2) * 2, frames);
    const fmt = (sec) => (sec < 90 ? `~${Math.ceil(sec)} giây` : sec < 5400 ? `~${Math.ceil(sec / 60)} phút` : `~${(sec / 3600).toFixed(1)} giờ`);
    b.append(section('AI tăng độ phân giải ×2',
      h('div', { class: 'hint' }, `${meta.width}×${meta.height} → ${meta.width * 2}×${meta.height * 2}${clip.type === 'video' ? ` · ${frames} khung` : ''}. Ước tính ${fmt(est)} trên máy này.${est > 600 ? ' ⚠ Rất lâu — nên cắt ngắn clip hoặc dùng ảnh nhỏ hơn.' : ''}`),
      ...this.aiJob('🔍 Tăng độ phân giải ×2', async ({ signal, onProgress }) => { await upscaleClip(clip.id, { signal, onProgress }); return 'Đã tăng độ phân giải ×2 — ' + (clip.name || 'clip'); }, 'upscale:' + clip.id),
      h('div', { class: 'hint' }, 'Mạng Swin2SR lightweight chạy ngay trên máy bằng CPU một luồng (không cần mạng, không gửi dữ liệu đi). Tạo media mới (bản gốc vẫn còn, Ctrl+Z hoàn tác), giữ tiếng của video. Cải thiện độ nét thật nhưng không "bịa" chi tiết đã mất; video dài rất chậm.')));
  }

  /** AI xoá vật thể theo vùng mặt nạ (MI-GAN, chạy trên máy) */
  removeObjectSection(b, clip) {
    if (clip.type !== 'image' && clip.type !== 'video') return;
    const ok = hasRemoveRegion(clip), opt = (this.inpaintOpt ||= { stable: false, temporal: true });
    const frames = clip.type === 'video' ? Math.max(1, Math.round(srcSpan(clip) * (state.project.fps || 30))) : 1;
    b.append(section('AI xoá vật thể',
      h('div', { class: 'hint' }, ok
        ? `Xoá mọi thứ trong vùng mặt nạ đã vẽ${clip.maskKeys ? ' (mặt nạ đang bám vật nên xoá theo vật di chuyển)' : ''}${clip.type === 'video' ? ` · ${frames} khung, mỗi khung ~2–4 giây` : ''}.`
        : 'Chọn hình mặt nạ chữ nhật / elip / vẽ tay (✎) phủ vật cần xoá — với video có thể dùng “Bám mặt nạ theo vật” để mặt nạ đi theo vật. Hình tuyến tính / dải không dùng được.'),
      clip.type === 'video' ? check({ label: 'Nền thật', value: opt.temporal, text: 'Lấy nền thật từ khung trước / sau ở chỗ vật đã đi qua (không nhấp nháy, nhanh hơn; hợp máy quay đứng yên). Chỉ phần chưa bao giờ lộ nền mới dùng AI', set: (v) => { opt.temporal = v; } }) : null,
      clip.type === 'video' ? check({ label: 'Cảnh tĩnh', value: opt.stable, text: 'Làm mượt phần do AI điền theo khung trước (chỉ khi máy quay đứng yên)', set: (v) => { opt.stable = v; } }) : null,
      ...(ok ? this.aiJob('🧽 Xoá vật thể trong vùng mặt nạ', async ({ signal, onProgress }) => {
        const m = await removeObjectClip(clip.id, { signal, onProgress, stable: opt.stable, temporal: opt.temporal });
        const s = m?.inpaintStats;
        return s?.temporal ? `Đã xoá vật thể: ${s.realFraction == null ? '' : Math.round(s.realFraction * 100) + '% vùng xoá lấy từ nền thật · '}AI điền ${s.aiFrames}/${s.frames} khung` : 'Đã xoá vật thể';
      }, 'inpaint:' + clip.id) : []),
      h('div', { class: 'hint' }, 'Mô hình MI-GAN chạy ngay trên máy (CPU, không cần mạng). Tạo media mới, bỏ mặt nạ khỏi clip, bản gốc vẫn còn (Ctrl+Z hoàn tác). Video: mặc định lấy nền thật từ khung khác (vật di chuyển, máy quay đứng yên → gần như không cần AI, không nhấp nháy); máy quay di chuyển / cảnh đổi thì khung khác bị loại và AI điền từng khung (có thể nhấp nháy). Vật lớn trên nền phức tạp sẽ lộ vết; không dựng lại được thứ bị che suốt cả clip.')));
  }

  /** Khuôn mặt AI: làm đẹp tự động, khử mắt đỏ, căn chỉnh khuôn mặt, xoá phông (MediaPipe, chạy trên máy) */
  faceSection(b, clip) {
    const st = facePrefs;
    const prefCheck = (label, text, value, set) => { const c = h('input', { type: 'checkbox', checked: !!value }); c.addEventListener('change', () => set(c.checked)); return row(label, h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, c, text)); };
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const status = h('div', { class: 'hint' });
    const paint = () => { status.textContent = { idle: '', loading: 'Đang tải mô hình khuôn mặt (~3,7 MB, chỉ lần đầu)…', ready: '✅ Mô hình khuôn mặt đã sẵn sàng', error: '⚠ ' + (faceState.error || '') }[faceState.status] || ''; };
    const off = onFaceState(() => { if (!status.isConnected) off(); else paint(); });
    paint();
    const run = (btn, label, fn) => async () => {
      const all = b.querySelectorAll('.face-btn'); all.forEach((x) => { x.disabled = true; }); bar.style.display = '';
      try { await fn((p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ ${Math.round(p * 100)}%`; }); }
      catch (e) { console.error(e); toast(label + ' thất bại: ' + (e.message || e), 'error'); }
      all.forEach((x) => { x.disabled = false; }); btn.textContent = label; bar.style.display = 'none'; player.requestRender();
    };
    const mk = (label, title, fn) => { const x = h('button', { class: 'btn block face-btn', title }, label); x.onclick = run(x, label, fn); return x; };
    const bg = clip.bgremove ||= { enabled: false, threshold: 0.5, softness: 0.25, invert: false };
    b.append(section('Khuôn mặt AI (chạy trên máy)',
      mk('✨ Làm đẹp tự động', 'Dò mặt → chỉnh mức trắng da theo độ sáng da thật → thêm Làm đẹp da + Trắng da (+ khử mắt đỏ tự động)', (p) => autoBeautify(clip.id, { whiten: st.whiten, redeye: st.redeye, onProgress: p })),
      prefCheck('Kèm theo', 'Trắng da', st.whiten, (v) => { st.whiten = v; }),
      prefCheck('', 'Khử mắt đỏ tự động', st.redeye, (v) => { st.redeye = v; }),
      mk('👁 Khử mắt đỏ theo vị trí mắt', 'Tìm tâm hai mắt (theo từng khung) và chỉ xử lý nếu thật sự có pixel đỏ trong đồng tử', (p) => removeRedEye(clip.id, { onProgress: p })),
      mk('🎯 Căn chỉnh khuôn mặt tự động', clip.type === 'image' ? 'Đưa mặt về giữa khung, xoay thẳng, phóng cho vừa' : 'Ghi keyframe x/y/xoay/phóng to: mặt luôn ở giữa khung, thẳng đứng, cùng cỡ', (p) => alignFace(clip.id, { upright: st.upright, size: st.size, center: st.center, targetY: st.targetY, onProgress: p })),
      mk('🪄 Chỉnh dáng mặt (thon mặt + mắt to)', 'Warp quanh khuôn mặt dò được: thu hẹp hàm / cằm và phóng to hai mắt', (p) => reshapeFace(clip.id, { eyes: st.eyes, slim: st.slim, onProgress: p })),
      slider({ label: 'Thon mặt (%)', min: 0, max: 100, value: st.slim, set: (v) => { st.slim = v; } }),
      slider({ label: 'Mắt to (%)', min: 0, max: 100, value: st.eyes, set: (v) => { st.eyes = v; } }),
      prefCheck('Căn chỉnh', 'Xoay cho mặt thẳng đứng', st.upright, (v) => { st.upright = v; }),
      prefCheck('', 'Giữ khuôn mặt cùng kích thước (phóng/thu)', st.size, (v) => { st.size = v; }),
      prefCheck('', 'Đưa mặt về giữa khung', st.center, (v) => { st.center = v; }),
      slider({ label: 'Vị trí dọc của mắt (%)', min: 25, max: 60, scale: 100, value: st.targetY, set: (v) => { st.targetY = v; } }),
      h('button', { class: 'btn small', onclick: () => removeFaceAlign(clip.id) }, '↺ Gỡ căn chỉnh'),
      h('button', { class: 'btn small', title: 'Tải sẵn mô hình khuôn mặt để các nút trên chạy ngay', onclick: () => loadFace().catch(() => {}) }, '⬇ Tải sẵn mô hình'),
      bar, status,
      h('div', { class: 'hint' }, 'Mô hình nhận diện (MediaPipe Face Landmarker) cần Internet ở lần đầu rồi lưu trong máy; hình không bị gửi đi. Làm đẹp & trắng da tác động vùng da theo màu (không chỉ riêng mặt) nên cũng làm đẹp tay/cổ; chỉnh dáng mặt (thon mặt / mắt to) là warp đơn giản quanh điểm mốc — dùng mức nhẹ, nên “Căn chỉnh” trước cho mặt thẳng. Xoá phông: xem mục “Tách nền AI” trong tab Mặt nạ.'),
      h('button', { class: 'btn small' + (bg.enabled ? ' primary' : ''), title: 'Bật/tắt xoá phông (giữ người, bỏ nền) — chỉnh chi tiết ở tab Mặt nạ', onclick: () => { bg.enabled = !bg.enabled; if (bg.enabled) loadSegmenter().catch(() => {}); commit(bg.enabled ? 'Xoá phông' : 'Tắt xoá phông'); } }, '🧑‍🎤 Xoá phông / xoá nền (bật-tắt nhanh)')));
  }

  /** Ổn định hình + Tự động đổi khung (phân tích chuyển động ảnh, không dùng AI) */
  motionSection(b, clip) {
    const st = motionPrefs;
    // ô tích chỉ đổi tuỳ chọn (không tạo bước hoàn tác)
    const prefCheck = (label, text, value, set) => { const c = h('input', { type: 'checkbox', checked: !!value }); c.addEventListener('change', () => set(c.checked)); return row(label, h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer' } }, c, text)); };
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const run = (btn, label, fn) => async () => {
      const all = b.querySelectorAll('.motion-btn'); all.forEach((x) => { x.disabled = true; }); bar.style.display = '';
      try { await fn((p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ Đang phân tích… ${Math.round(p * 100)}%`; }); }
      catch (e) { console.error(e); toast(label + ' thất bại: ' + (e.message || e), 'error'); }
      all.forEach((x) => { x.disabled = false; }); btn.textContent = label; bar.style.display = 'none';
    };
    const b1 = h('button', { class: 'btn block motion-btn' }, '🎥 Ổn định hình');
    b1.onclick = run(b1, '🎥 Ổn định hình', (onProgress) => stabilizeClip(clip.id, { level: st.level, rotate: st.rotate, rollingShutter: st.rs, jello: st.jello, readout: st.readout, onProgress }));
    const b2 = h('button', { class: 'btn block motion-btn' }, '📐 Tự động đổi khung theo chủ thể');
    b2.onclick = run(b2, '📐 Tự động đổi khung theo chủ thể', (onProgress) => autoReframeClip(clip.id, { follow: st.follow, faces: st.faces, onProgress }));
    b.append(section('Ổn định & đổi khung',
      seg({ label: 'Mức ổn định', options: Object.fromEntries(Object.entries(STAB_LEVELS).map(([k, v]) => [k, v.label.split(' (')[0]])), value: st.level, set: (v) => { st.level = v; } }),
      prefCheck('Bù xoay', 'Bù cả nghiêng ngang (xoay) — phóng thêm vài % để che góc', st.rotate, (v) => { st.rotate = v; }),
      prefCheck('Bù méo thạch', 'Bù rolling-shutter: khung bị xiên / lắc như thạch khi quay nhanh (thêm hiệu ứng “Bù rolling-shutter” có keyframe)', st.rs, (v) => { st.rs = v; }),
      prefCheck('Bù rung thạch', 'Bù rung nhanh làm MỖI dải hàng lệch khác nhau trong một khung (3 sóng ngang + 3 sóng dọc, thêm hiệu ứng “Bù rung thạch theo hàng” có keyframe); phân tích thêm vài giây', st.jello, (v) => { st.jello = v; }),
      slider({ label: 'Hệ số đọc cảm biến (%)', min: 10, max: 100, scale: 100, value: st.readout, set: (v) => { st.readout = v; } }),
      b1, clip.stabZoom ? h('button', { class: 'btn small', onclick: () => removeStabilize(clip.id) }, '↺ Gỡ ổn định') : null,
      slider({ label: 'Độ bám chủ thể (%)', min: 10, max: 100, scale: 100, value: st.follow, set: (v) => { st.follow = v; } }),
      prefCheck('Khuôn mặt', 'Ưu tiên bám khuôn mặt (MediaPipe đóng gói sẵn, chạy trên máy, không cần mạng)', st.faces, (v) => { st.faces = v; }),
      b2, bar,
      h('div', { class: 'hint' }, 'Ổn định: bù rung tay bằng cách dịch + phóng nhẹ clip (mất ~2–8% rìa khung); bù dịch chuyển và (nếu bật “Bù xoay”) nghiêng ngang; bật “Bù méo thạch” để giảm xiên / lắc kiểu rolling-shutter (hệ số đọc ~30–80%: điện thoại thường 50–70%; tăng nếu còn xiên, giảm nếu bị xiên ngược). Đổi khung: đổi tỉ lệ dự án trước (vd 9:16), rồi để khung đi theo chủ thể (khuôn mặt nếu bật “Khuôn mặt”, ngược lại chuyển động / vùng nổi bật). Cả hai ghi keyframe X/Y nên chỉnh tay tiếp được và hoàn tác bằng Ctrl+Z.')));
  }

  /** Thay clip: đổi nguồn media nhưng giữ vị trí, hiệu ứng, màu, hoạt ảnh, mặt nạ… */
  replaceSection(b, clip) {
    const isAudio = clip.type === 'audio';
    const list = Object.values(state.project.media).filter((m) => (m.type === 'audio') === isAudio && m.id !== clip.mediaId);
    const selEl = h('select', { style: { flex: '1', minWidth: '0' } }, [h('option', { value: '' }, list.length ? '— chọn media trong thư viện —' : '(thư viện chưa có media khác)'), ...list.map((m) => h('option', { value: m.id }, `${m.name || m.id}${m.duration ? ' · ' + m.duration.toFixed(1) + 's' : ''}`))]);
    const file = h('input', { type: 'file', accept: isAudio ? 'audio/*' : 'video/*,image/*', style: { display: 'none' } });
    file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; const r = await importFiles([f]); if (r[0]) replaceClipMedia(clip.id, r[0].id); };
    b.append(section('Thay clip',
      row('', selEl, h('button', { class: 'btn small primary', onclick: () => { if (selEl.value) replaceClipMedia(clip.id, selEl.value); else toast('Chọn một media trong danh sách', 'warn'); } }, 'Thay')),
      row('', h('button', { class: 'btn small block', onclick: () => file.click() }, '📂 Thay bằng file từ máy…'), file),
      h('div', { class: 'hint' }, 'Giữ nguyên vị trí, độ dài (cắt bớt nếu media mới ngắn hơn), hiệu ứng, màu, hoạt ảnh, mặt nạ, keyframe. Ảnh ↔ video đều được.')));
  }

  /** Bám vật thể: clip phủ đi theo điểm của video bên dưới */
  trackSection(b, clip) {
    if (clip.type === 'audio' || clip.type === 'adjust') return;
    const tgt = findTarget(state.project, clip);
    const st = trackPrefs;
    const checkRow = (label, text, value, set) => { const c = h('input', { type: 'checkbox', checked: !!value }); c.addEventListener('change', () => set(c.checked)); return row(label, h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, c, text)); };
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const btn = h('button', { class: 'btn block', disabled: !tgt, onclick: async () => {
      btn.disabled = true; bar.style.display = '';
      try { await trackOverlay(clip.id, { size: st.size, rotate: st.rotate, zoom: st.zoom, perspective: st.perspective, spread: st.spread, onProgress: (p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ Đang bám… ${Math.round(p * 100)}%`; } }); }
      catch (e) { console.error(e); toast('Bám vật thể thất bại: ' + (e.message || e), 'error'); }
      btn.disabled = false; btn.textContent = '🎯 Bám vật thể'; bar.style.display = 'none';
    } }, '🎯 Bám vật thể');
    b.append(section('Bám vật thể',
      slider({ label: 'Vùng bám (% khung)', min: 4, max: 40, scale: 100, value: st.size, set: (v) => { st.size = v; } }),
      checkRow('Bám xoay', 'Xoay theo vật (dùng thêm một điểm neo phụ)', st.rotate, (v) => { st.rotate = v; }),
      checkRow('Bám phóng to', 'Phóng to / thu nhỏ theo vật khi nó lại gần / ra xa', st.zoom, (v) => { st.zoom = v; }),
      checkRow('Bám phối cảnh', 'Bám 4 vùng quanh clip để clip nghiêng theo mặt phẳng (bảng hiệu, màn hình, tường…); tự bao gồm xoay + phóng', st.perspective, (v) => { st.perspective = v; }),
      st.perspective ? slider({ label: 'Khoảng cách 4 điểm (% khung)', min: 6, max: 35, scale: 100, value: st.spread, set: (v) => { st.spread = v; } }) : null,
      btn, bar,
      h('div', { class: 'hint' }, tgt
        ? (st.perspective ? 'Bám phối cảnh: 4 vùng bám nằm quanh clip, nên cùng nằm trên MỘT mặt phẳng phẳng có hoa văn (vật thể 3D cong hoặc có người đi qua sẽ cho kết quả sai). ' : '') + 'Đặt tâm clip này lên đúng điểm cần bám trên video (ở khung đầu của clip). “Vùng bám” nên nằm GỌN trong vật, không lấn ra nền (vật có hoa văn/tương phản rõ thì bám tốt nhất). Bấm → clip đi theo suốt đoạn chồng lên video, ghi thành keyframe X/Y (sửa được). Bật “Bám xoay” / “Bám phóng to” để clip nghiêng và to nhỏ theo vật (cần thêm một chỗ có hoa văn trong khoảng ~24% bề rộng khung quanh điểm bám; vật xoay quá nhanh hoặc đổi góc nhìn mạnh sẽ kém chính xác). Vật bị che hoặc ra khỏi khung sẽ mất dấu.'
        : 'Đặt clip này chồng lên một clip video ở track bên dưới để dùng chức năng này.')));
  }

  /** Ô chọn kiểu nội suy cho một keyframe (có “Đường cong Bezier…” để tự kéo) */
  easeSelect(k) {
    const isBz = typeof k.e === 'string' && k.e.startsWith('bz:');
    const s = h('select', { title: `Nội suy từ ${k.t.toFixed(2)}s`, style: { fontSize: '11px', padding: '2px' } },
      Object.entries(EASING_LABELS).map(([e, l]) => h('option', { value: e, selected: e === (isBz ? 'bz' : k.e) }, `${k.t.toFixed(1)}s · ${l}`)));
    s.addEventListener('change', () => {
      if (s.value === 'bz') { if (!isBz) k.e = 'bz:0.25,0.1,0.25,1'; this.bzKey = k; } else { k.e = s.value; if (this.bzKey === k) this.bzKey = null; }
      commit('Easing');
    });
    if (isBz) s.addEventListener('focus', () => { this.bzKey = k; });
    return s;
  }

  /** Bộ chỉnh đường cong Bezier cho keyframe đang chọn (kéo hai điểm điều khiển) */
  bezierPanel(owner) {
    const k = this.bzKey;
    const mine = (o) => Object.values(o.keyframes || {}).some((a) => a.includes(k));
    if (!k || !(typeof k.e === 'string' && k.e.startsWith('bz:')) || !mine(owner)) return null;
    const get = () => k.e.slice(3).split(',').map(Number);
    const W = 190, Hh = 150;
    const Ymin = -0.5, Ymax = 1.5;
    const mapY = (y) => 6 + ((Ymax - y) / (Ymax - Ymin)) * (Hh - 12);
    const mapX = (x) => 8 + x * (W - 16);
    const invX = (px) => (px - 8) / (W - 16), invY = (py) => Ymax - ((py - 6) / (Hh - 12)) * (Ymax - Ymin);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', W); svg.setAttribute('height', Hh); svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
    svg.style.cssText = 'background:var(--bg2);border-radius:8px;touch-action:none;display:block;margin:6px auto';
    const mk = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v); svg.append(e); return e; };
    mk('rect', { x: mapX(0), y: mapY(1), width: mapX(1) - mapX(0), height: mapY(0) - mapY(1), fill: 'none', stroke: '#3a4257', 'stroke-dasharray': '3 3' });
    const l1 = mk('line', { stroke: '#8a93a6' }), l2 = mk('line', { stroke: '#8a93a6' });
    const curve = mk('path', { fill: 'none', stroke: '#4cc9f0', 'stroke-width': 2.5 });
    const h1 = mk('circle', { r: 6, fill: '#f472b6', style: 'cursor:grab' }), h2 = mk('circle', { r: 6, fill: '#fbbf24', style: 'cursor:grab' });
    const label = h('div', { class: 'hint', style: { textAlign: 'center' } });
    const draw = () => {
      const [x1, y1, x2, y2] = get();
      l1.setAttribute('x1', mapX(0)); l1.setAttribute('y1', mapY(0)); l1.setAttribute('x2', mapX(x1)); l1.setAttribute('y2', mapY(y1));
      l2.setAttribute('x1', mapX(1)); l2.setAttribute('y1', mapY(1)); l2.setAttribute('x2', mapX(x2)); l2.setAttribute('y2', mapY(y2));
      h1.setAttribute('cx', mapX(x1)); h1.setAttribute('cy', mapY(y1)); h2.setAttribute('cx', mapX(x2)); h2.setAttribute('cy', mapY(y2));
      const f = easeFn(k.e);
      let d = '';
      for (let i = 0; i <= 40; i++) { const t = i / 40; d += (i ? 'L' : 'M') + mapX(t).toFixed(1) + ',' + mapY(f(t)).toFixed(1); }
      curve.setAttribute('d', d);
      label.textContent = `cubic-bezier(${get().map((v) => +v.toFixed(2)).join(', ')})`;
    };
    const drag = (which) => (ev) => {
      ev.preventDefault();
      const r = svg.getBoundingClientRect();
      const move = (e) => {
        const x = clamp(invX(e.clientX - r.left), 0, 1), y = clamp(invY(e.clientY - r.top), -0.8, 1.8);
        const v = get();
        if (which === 1) { v[0] = x; v[1] = y; } else { v[2] = x; v[3] = y; }
        k.e = 'bz:' + v.map((n) => +n.toFixed(3)).join(',');
        draw(); touch();
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); commit('Đường cong Bezier'); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
    h1.addEventListener('pointerdown', drag(1)); h2.addEventListener('pointerdown', drag(2));
    draw();
    const presets = [['Ease', '0.25,0.1,0.25,1'], ['Vào chậm', '0.42,0,1,1'], ['Ra chậm', '0,0,0.58,1'], ['Mượt', '0.42,0,0.58,1'], ['Vượt đà', '0.34,1.56,0.64,1'], ['Bật mạnh', '0.1,0.9,0.2,1'], ['Lùi rồi tới', '0.68,-0.55,0.27,1.55']];
    return h('div', {}, h('div', { class: 'hint', style: { marginTop: '8px' } }, `Đường cong của keyframe ${k.t.toFixed(2)}s → keyframe kế tiếp. Kéo hai chấm để chỉnh.`), svg, label,
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', justifyContent: 'center', margin: '6px 0' } },
        presets.map(([n, v]) => h('button', { class: 'btn small', onclick: () => { k.e = 'bz:' + v; commit('Đường cong Bezier'); } }, n))));
  }

  kfEase(b, clip) {
    const kfs = Object.entries(clip.keyframes || {}).filter(([, v]) => v.length);
    if (!kfs.length) { b.append(h('div', { class: 'hint' }, '◆ Nhấn hình thoi cạnh thuộc tính để tạo keyframe tại đầu phát, di chuyển đầu phát rồi đổi giá trị để tạo chuyển động.')); return; }
    const box = h('div', { class: 'card' }, h('div', { style: { fontWeight: 600, marginBottom: '6px' } }, `◆ Keyframe (${kfs.reduce((n, [, v]) => n + v.length, 0)})`));
    for (const [prop, keys] of kfs) {
      if (keys.length > 6) { // nhiều điểm (vd. do Bám vật thể): gộp thành một ô đặt kiểu nội suy chung
        const s = h('select', { title: 'Đổi kiểu nội suy cho tất cả điểm', style: { fontSize: '11px', padding: '2px' } },
          [h('option', { value: '' }, `${keys.length} điểm · đổi tất cả…`), ...Object.entries(EASING_LABELS).map(([e, l]) => h('option', { value: e }, l))]);
        s.addEventListener('change', () => { if (s.value) { for (const k of keys) k.e = s.value; commit('Easing'); } });
        box.append(row(prop, s));
        continue;
      }
      box.append(row(prop, h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } }, keys.map((k) => {
        return this.easeSelect(k);
      }))));
    }
    const bz = this.bezierPanel(clip);
    if (bz) box.append(bz);
    box.append(h('button', { class: 'btn small danger', onclick: () => { clip.keyframes = {}; commit('Xoá keyframe'); } }, 'Xoá tất cả keyframe'));
    b.append(box);
  }

  /** Ô chọn "Phát ngược": đổi hướng đọc nguồn nhưng giữ nguyên đoạn nguồn đang dùng */
  reverseCheck(clip) {
    return check({ label: 'Phát ngược', value: !!clip.reverse, text: 'Chạy clip từ cuối về đầu (cả âm thanh)', set: (v) => {
      const [lo, hi] = srcRange(clip);
      if (v) clip.reverse = true; else delete clip.reverse;
      clip.in = v ? hi : lo;
    } });
  }

  speedSection(b, clip) {
    const m = state.project.media[clip.mediaId];
    b.append(section('Tốc độ',
      this.reverseCheck(clip),
      slider({ label: clip.speedCurve ? 'Tốc độ nền (×)' : 'Tốc độ (×)', min: 0.1, max: 10, step: 0.05, value: clip.speed || 1, set: (v) => {
        const srcDur = srcSpan(clip);
        clip.speed = v;
        clip.duration = Math.min(srcDur, m ? srcAvail(clip, m.duration) : srcDur) / effSpeed(clip);
      } }),
      h('div', { class: 'grid sm' }, [0.25, 0.5, 1, 1.5, 2, 4].map((s) => h('div', { class: 'tile' + (clip.speed === s ? ' active' : ''), onclick: () => {
        const srcDur = srcSpan(clip); clip.speed = s; clip.duration = srcDur / effSpeed(clip); commit('Tốc độ');
      } }, s + '×')))),
      sel({ label: 'Làm mượt slow-motion', options: { off: 'Tắt', blend: 'Pha khung (nhanh)', flow: 'Theo chuyển động (đẹp nhất)' }, value: clip.interp || 'off', set: (v) => { if (v === 'off') delete clip.interp; else clip.interp = v; } }),
      clip.interp ? h('div', { class: 'hint' }, 'Khi chạy chậm (hoặc xuất ở số khung/giây cao hơn nguồn), sinh khung trung gian giữa hai khung nguồn thay vì lặp khung → bớt giật. “Theo chuyển động” kéo vật theo chuyển động ước lượng nên ít bóng mờ hơn “Pha khung”; cảnh bị cắt cứng được tự bỏ qua. Xuất file dùng khung kế tiếp thật; xem trước chỉ xấp xỉ (trễ một khung nguồn) và chưa bù chuyển động. Chưa hỗ trợ clip phát ngược.') : null,
      this.curveSection(clip));
  }

  /** Đường cong tốc độ (speed ramp): chọn mẫu + kéo các điểm để chỉnh, xem trước ngay */
  curveSection(clip) {
    const box = h('div', { class: 'card speed-curve' });
    const cur = clip.speedCurve;
    const presets = h('div', { class: 'grid sm' }, [
      h('div', { class: 'tile' + (!cur ? ' active' : ''), onclick: () => { setSpeedCurve(clip, null); commit('Bỏ đường cong tốc độ'); } }, 'Không'),
      ...Object.entries(SPEED_CURVES).map(([k, v]) => h('div', {
        class: 'tile' + (cur && JSON.stringify(cur) === JSON.stringify(v.pts) ? ' active' : ''), title: v.name,
        onclick: () => { setSpeedCurve(clip, v.pts); commit('Đường cong tốc độ'); },
      }, [curveSvg(v.pts, 54, 22), h('small', {}, v.name)])),
    ]);
    box.append(h('div', { style: { fontWeight: 600, marginBottom: '6px' } }, '〰 Đường cong tốc độ'), presets);
    if (cur) {
      // trình chỉnh: kéo điểm lên/xuống (tốc độ 0.1×–10×, thang log), nhấp đúp nền để thêm điểm, nhấp đúp điểm để xoá
      const W = 260, H = 110;
      const y2v = (y) => 10 ** (1 - (2 * y) / H);
      const ed = curveSvg(cur, W, H, true);
      ed.classList.add('editor');
      const pts = cur;
      const redraw = () => { const n = curveSvg(pts, W, H, true); ed.replaceChildren(...n.childNodes); bindPts(); };
      const bindPts = () => ed.querySelectorAll('circle').forEach((c, i) => {
        c.onpointerdown = (e) => {
          e.preventDefault(); e.stopPropagation();
          const r = ed.getBoundingClientRect();
          const span = srcSpan(clip);
          const mv = (ev) => {
            const y = clamp(((ev.clientY - r.top) / r.height) * H, 0, H);
            pts[i][1] = +y2v(y).toFixed(3);
            if (i > 0 && i < pts.length - 1) pts[i][0] = clamp((ev.clientX - r.left) / r.width, pts[i - 1][0] + 0.02, pts[i + 1][0] - 0.02);
            clip.duration = span / effSpeed(clip); // giữ đoạn nguồn → độ dài clip thay đổi theo
            redraw(); touch();
          };
          const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); commit('Chỉnh đường cong tốc độ'); };
          addEventListener('pointermove', mv); addEventListener('pointerup', up);
        };
        c.ondblclick = (e) => { e.stopPropagation(); if (i > 0 && i < pts.length - 1) { const span = srcSpan(clip); pts.splice(i, 1); clip.duration = span / effSpeed(clip); commit('Xoá điểm tốc độ'); } };
      });
      ed.ondblclick = (e) => {
        const r = ed.getBoundingClientRect(), u = (e.clientX - r.left) / r.width;
        if (u <= 0.01 || u >= 0.99) return;
        const span = srcSpan(clip);
        pts.push([+u.toFixed(3), +curveAt(pts, u).toFixed(3)]); pts.sort((a, b) => a[0] - b[0]);
        clip.duration = span / effSpeed(clip); commit('Thêm điểm tốc độ');
      };
      bindPts();
      box.append(ed, h('div', { class: 'hint' }, `Kéo điểm lên/xuống để đổi tốc độ · nhấp đúp để thêm/xoá điểm · độ dài clip: ${clip.duration.toFixed(2)}s (nguồn ${srcSpan(clip).toFixed(2)}s). Âm thanh được đổi tốc độ theo đường cong khi xem trước và khi xuất.`));
    }
    return box;
  }

  tab_audio(b, clip) {
    if (clip.type === 'audio') this.replaceSection(b, clip);
    if (clip.type === 'compound') {
      b.append(section('Âm lượng clip lồng',
        slider({ label: 'Âm lượng (%)', min: 0, max: 300, scale: 100, value: clip.volume ?? 1, set: (v) => { clip.volume = v; } }),
        slider({ label: 'Mờ vào (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeIn, set: (v) => { clip.fadeIn = v; } }),
        slider({ label: 'Mờ ra (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeOut, set: (v) => { clip.fadeOut = v; } }),
        check({ label: 'Tắt tiếng', value: clip.muted, set: (v) => { clip.muted = v; } }),
        h('div', { class: 'hint' }, 'Âm lượng và mờ vào / ra nhân với từng clip bên trong. EQ, vang, nén đặt ở từng clip bên trong (mở clip lồng để chỉnh).')));
      return;
    }
    b.append(section('Âm lượng',
      this.audioVolume(clip),
      slider({ label: 'Mờ vào (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeIn, set: (v) => { clip.fadeIn = v; } }),
      slider({ label: 'Mờ ra (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeOut, set: (v) => { clip.fadeOut = v; } }),
      check({ label: 'Tắt tiếng', value: clip.muted, set: (v) => { clip.muted = v; } }),
      seg({ label: 'Vai trò', options: { voice: '🎙 Giọng nói', music: '🎵 Nhạc nền', original: 'Âm gốc', sfx: 'Hiệu ứng' }, value: clip.role, set: (v) => { clip.role = v; } }),
      h('div', { class: 'hint' }, 'Vai trò dùng cho tự động giảm nhạc nền khi có giọng nói (Ducking).')));
    this.audioFxSection(b, clip);
    if (clip.type === 'audio') this.speedSection(b, clip);
    if (clip.type === 'video') this.proAudio(b, clip);
  }

  /** EQ 3 dải + nén + giới hạn đỉnh cho clip (áp cả khi xem trước và khi xuất) */
  audioFxSection(b, clip) {
    const fx = clip.audioFx ||= defaultAudioFx();
    const e = fx.eq, c = fx.comp, l = fx.limiter, rv = fx.reverb ||= defaultReverb();
    b.append(section('Chỉnh âm · EQ, vang & nén',
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '4px 0 8px' } }, Object.entries(AUDIO_FX_PRESETS).map(([k, p]) => h('button', { class: 'btn small', onclick: () => { clip.audioFx = JSON.parse(JSON.stringify(p.fx)); commit('Mẫu chỉnh âm'); } }, p.name))),
      check({ label: 'EQ 3 dải', value: e.on, set: (v) => { e.on = v; } }),
      ...(e.on ? [
        slider({ label: 'Trầm (dB)', min: -15, max: 15, step: 0.5, value: e.low, set: (v) => { e.low = v; } }),
        slider({ label: 'Trung (dB)', min: -15, max: 15, step: 0.5, value: e.mid, set: (v) => { e.mid = v; } }),
        slider({ label: 'Tần số trung (Hz)', min: 300, max: 5000, step: 50, value: e.midF, set: (v) => { e.midF = v; } }),
        slider({ label: 'Cao (dB)', min: -15, max: 15, step: 0.5, value: e.high, set: (v) => { e.high = v; } }),
      ] : []),
      check({ label: 'Vang (reverb)', value: rv.on, set: (v) => { rv.on = v; } }),
      ...(rv.on ? [
        slider({ label: 'Lượng vang (%)', min: 0, max: 100, step: 1, scale: 100, value: rv.mix, set: (v) => { rv.mix = v; } }),
        slider({ label: 'Độ dài vang (giây)', min: 0.3, max: 6, step: 0.1, value: rv.decay, set: (v) => { rv.decay = v; } }),
        slider({ label: 'Độ tối / hút âm cao', min: 0, max: 0.95, step: 0.05, value: rv.damp, set: (v) => { rv.damp = v; } }),
        slider({ label: 'Trễ trước (ms)', min: 0, max: 100, step: 1, scale: 1000, value: rv.pre, set: (v) => { rv.pre = v; } }),
      ] : []),
      check({ label: 'Nén (compressor)', value: c.on, set: (v) => { c.on = v; } }),
      ...(c.on ? [
        slider({ label: 'Ngưỡng (dB)', min: -60, max: 0, step: 1, value: c.threshold, set: (v) => { c.threshold = v; } }),
        slider({ label: 'Tỉ lệ nén (:1)', min: 1, max: 20, step: 0.5, value: c.ratio, set: (v) => { c.ratio = v; } }),
        slider({ label: 'Vào (ms)', min: 1, max: 200, step: 1, scale: 1000, value: c.attack, set: (v) => { c.attack = v; } }),
        slider({ label: 'Nhả (ms)', min: 20, max: 1000, step: 10, scale: 1000, value: c.release, set: (v) => { c.release = v; } }),
        slider({ label: 'Bù âm lượng (dB)', min: 0, max: 18, step: 0.5, value: c.makeup, set: (v) => { c.makeup = v; } }),
      ] : []),
      check({ label: 'Chặn đỉnh (limiter)', value: l.on, set: (v) => { l.on = v; } }),
      ...(l.on ? [slider({ label: 'Trần (dB)', min: -12, max: 0, step: 0.5, value: l.ceiling, set: (v) => { l.ceiling = v; } })] : []),
      h('div', { class: 'hint' }, 'EQ chỉnh trầm / trung / cao; vang tạo không gian phòng / hội trường (đuôi vang bị cắt ở cuối clip); nén làm tiếng đều hơn (giọng nói nên 3–5:1); chặn đỉnh tránh vỡ tiếng. Nghe ngay khi phát và giữ nguyên khi xuất. Chặn đỉnh là dạng mềm (có thể vượt trần khoảng 1 dB).')));
  }

  audioVolume(clip) {
    return slider({ label: 'Âm lượng (%)', min: 0, max: 300, scale: 100, value: propValue(clip, 'volume', this.local(clip)), set: (v) => setProp(clip, 'volume', v), kf: this.kf(clip, 'volume') });
  }

  tab_voice(b, clip) {
    b.append(h('div', { class: 'hint' }, 'Tạo bản âm thanh mới đã đổi giọng (giữ nguyên bản gốc trong thư viện). Xử lý ngay trên máy, không gửi lên mạng.'));
    b.append(h('div', { class: 'grid' }, Object.entries(VOICE_FX).map(([k, fx]) =>
      h('div', { class: 'tile', onclick: async (e) => { e.currentTarget.textContent = '⏳'; await voiceChange(clip.id, k); } }, fx.name))));
  }

  tab_protools(b, clip) { this.proAudio(b, clip); }

  proAudio(b, clip) {
    const dn = { model: 'rnnoise', strength: 1 };
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const btn = h('button', { class: 'btn block primary', onclick: async () => {
      btn.disabled = true; bar.style.display = '';
      try {
        await denoiseClip(clip.id, { ...dn, onProgress: (p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ Đang khử ồn… ${Math.round(p * 100)}%`; } });
      } catch (e) { console.error(e); toast('Khử ồn thất bại: ' + (e.message || e), 'error'); btn.disabled = false; btn.textContent = '🎧 Khử ồn AI'; bar.style.display = 'none'; }
    } }, '🎧 Khử ồn AI');
    b.append(section('Khử ồn AI · Pro',
      seg({ label: 'Mô hình', options: Object.fromEntries(Object.entries(DENOISE_MODELS).map(([k, v]) => [k, v.name])), value: dn.model, set: (v) => { dn.model = v; } }),
      slider({ label: 'Mức khử (%)', min: 30, max: 100, scale: 100, value: dn.strength, set: (v) => { dn.strength = v; } }),
      btn, bar,
      h('div', { class: 'hint' }, 'Mạng nơ-ron chạy ngay trên máy (WASM, không cần mạng, không gửi dữ liệu đi). RNNoise: tiếng quạt, ù, xe cộ – rất nhanh. GTCRN: giọng nói trong môi trường rất ồn. Giảm "Mức khử" để giữ lại chút không khí tự nhiên. Tạo bản âm thanh mới, bản gốc giữ nguyên.')));
    const st = { th: -40, gap: 0.45, pad: 0.12 };
    b.append(section('Xoá khoảng lặng tự động · Pro',
      slider({ label: 'Ngưỡng (dB)', min: -70, max: -15, value: st.th, set: (v) => { st.th = v; } }),
      slider({ label: 'Lặng tối thiểu (s)', min: 0.15, max: 3, step: 0.05, value: st.gap, set: (v) => { st.gap = v; } }),
      slider({ label: 'Đệm (s)', min: 0, max: 0.5, step: 0.01, value: st.pad, set: (v) => { st.pad = v; } }),
      h('button', { class: 'btn block', onclick: () => removeSilence(clip.id, { thresholdDb: st.th, minSilence: st.gap, padding: st.pad }) }, '✂️ Cắt bỏ khoảng lặng & dồn lại')));
    b.append(section('Nhịp nhạc · Pro',
      h('button', { class: 'btn block', onclick: () => beatMarkers(clip.id) }, '🥁 Dò nhịp → thêm mốc trên timeline'),
      h('div', { class: 'hint' }, 'Sau đó vào tab “Công cụ Pro” bên trái → “Khớp clip theo nhịp”.')));
    this.dubSection(b, clip);
    {
      const dst = (this.demucsStems ||= { n: 2 });
      b.append(section('Tách giọng / nhạc nền bằng AI (Demucs) · Pro',
        seg({ label: 'Số nguồn', options: { 2: '2: giọng + nhạc', 4: '4: giọng, trống, bass, khác' }, value: String(dst.n), set: (v) => { dst.n = +v; } }),
        ...this.aiJob('🧠 Tách giọng / nhạc bằng AI', ({ signal, onProgress }) => demucsSplit(clip.id, { signal, stems: dst.n, onProgress: (m) => onProgress(m.p,
          m.phase === 'download' ? `Đang tải mô hình… ${(m.loaded / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} MB (chỉ lần đầu)` : `Đang tách… ${Math.round(m.p * 100)}%`) }), 'demucs:' + clip.id, true),
        h('div', { class: 'hint' }, `Mô hình HTDemucs của Meta chạy ngay trên máy (${DEMUCS_MODEL_SIZE}, tải lần đầu rồi dùng offline). Tạo clip giọng và nhạc nền (hoặc 4 clip: giọng, trống, bass, nhạc cụ khác; clip tối đa 8 phút), sạch hơn nhiều so với tách nhanh, dùng được cả nguồn mono. Chậm hơn thời gian thực trên CPU (bài 3 phút khoảng 8 phút trên CPU 4 nhân), có nút huỷ. Chạy nền: vẫn dựng tiếp được trong lúc tách. Clip gốc chỉ bị tắt tiếng.`)));
    }
    b.append(section('Tách giọng / nhạc nhanh · không AI',
      h('button', { class: 'btn block', onclick: async (e) => { const t = e.currentTarget; t.disabled = true; await stemSplit(clip.id, 'removeVoice'); t.disabled = false; } }, '🎼 Bỏ giọng (karaoke) – giữ phần nhạc'),
      h('button', { class: 'btn block', onclick: async (e) => { const t = e.currentTarget; t.disabled = true; await stemSplit(clip.id, 'keepVoice'); t.disabled = false; } }, '🎤 Chỉ giữ phần giữa (giọng)'),
      h('div', { class: 'hint' }, 'Dựa vào việc giọng thường nằm chính giữa bản stereo: trừ/giữ kênh giữa, giữ nguyên bass. Chỉ hiệu quả với bài stereo thật có giọng ở giữa; nhạc cụ đặt giữa (trống, bass) và vang của giọng vẫn lọt. Chưa phải tách AI (Demucs/Spleeter) nên không sạch bằng. Nguồn mono không tách được.')));
    b.append(section('Âm lượng thông minh',
      h('button', { class: 'btn block', onclick: () => normalizeClips([clip.id]) }, '📏 Chuẩn hoá độ to (-14 LUFS · chuẩn YouTube/TikTok)')));
  }

  tab_color(b, clip) {
    const f = clip.filter || { id: 'none', intensity: 1 };
    b.append(section('Bộ lọc',
      sel({ label: 'Bộ lọc', options: Object.entries(FILTERS).map(([k, x]) => [k, x.name]), value: f.id, set: (v) => { clip.filter = { id: v, intensity: f.intensity ?? 1 }; } }),
      f.id !== 'none' ? slider({ label: 'Cường độ (%)', min: 0, max: 100, scale: 100, value: f.intensity ?? 1, set: (v) => { clip.filter.intensity = v; } }) : null));
    this.hdrSection(b, clip);
    this.colorControls(b, clip, { auto: true });
    this.nodeSection(b, clip);
  }

  /** Video HDR (PQ / HLG): tone-map về SDR. Chỉ hiện khi media được nhận diện là HDR lúc nhập. */
  hdrSection(b, clip) {
    const kind = clip.type === 'video' ? state.project.media[clip.mediaId]?.hdr : null;
    if (!kind) return;
    const hp = hdrParams(clip, { hdr: kind }) || { ...HDR_DEFAULTS, method: clip.hdr?.method ?? HDR_DEFAULTS.method }, on = !clip.hdr?.off;
    const setH = (k, v) => { clip.hdr = { ...(clip.hdr || {}), [k]: v }; };
    b.append(section('HDR → SDR (' + (kind === 'pq' ? 'PQ / HDR10' : 'HLG') + ')',
      h('div', { class: 'hint' }, 'Phát hiện video HDR (BT.2020 10-bit). Bật: ép dải sáng về SDR bằng đường cong mềm, không cắt trắng vùng sáng. Dự án và file xuất vẫn là SDR 8-bit — không xuất được file HDR.'),
      check({ label: 'Chuyển HDR → SDR', value: on, text: 'Tắt = để trình duyệt tự đổi (vùng sáng dễ bị cắt)', set: (v) => { clip.hdr = { ...(clip.hdr || {}), off: !v }; if (v) delete clip.hdr.off; if (!Object.keys(clip.hdr).length) delete clip.hdr; } }),
      on ? sel({ label: 'Cách nén sáng', options: [['mobius', 'Mềm (mobius)'], ['clip', 'Cắt thẳng']], value: hp.method, set: (v) => setH('method', v) }) : null,
      on ? slider({ label: 'Trắng chuẩn (nit)', min: 80, max: 400, value: hp.white, set: (v) => setH('white', v) }) : null,
      on ? slider({ label: 'Đỉnh sáng (nit)', min: 300, max: 4000, value: hp.peak, set: (v) => setH('peak', v) }) : null,
      on ? slider({ label: 'Độ bão hoà (%)', min: 0, max: 200, scale: 100, value: hp.sat, set: (v) => setH('sat', v) }) : null));
  }

  /** Bộ chỉnh màu đầy đủ (sáng, đường cong, 3 vùng, HSL) cho đối tượng có `.adjust`: clip hoặc một node màu */
  colorControls(b, owner, { auto = false } = {}) {
    b.append(section('Chỉnh màu',
      auto ? h('button', { class: 'btn block', title: 'Phân tích khung hình rồi cân sáng, tương phản, bão hoà, cân bằng trắng', onclick: () => autoEnhanceClip(owner.id) }, '✨ Tự động chỉnh màu') : null,
      ...ADJUST_KEYS.map((k) => slider({ label: ADJUST_LABELS[k], min: -100, max: 100, value: owner.adjust?.[k] || 0, set: (v) => { owner.adjust[k] = v; } })),
      h('button', { class: 'btn small', onclick: () => { owner.adjust = DEFAULT_ADJUST(); commit('Đặt lại màu'); } }, '↺ Đặt lại màu')));
    b.append(section('Đường cong màu (curves)',
      curveEditor({ get: () => (owner.adjust.curves ||= defaultCurves()), onChange: () => touch(), onCommit: () => commit('Đường cong màu') }),
      h('div', { class: 'hint' }, 'Chọn kênh Sáng / Đỏ / Lục / Lam. Kéo điểm để uốn đường cong, nhấp vào đường để thêm điểm, nhấp đúp để xoá. Kéo giữa lên = sáng hơn; đường chữ S = tăng tương phản.')));

    // Cân bằng màu 3 vùng: mỗi vùng chọn một sắc (0–360°) + độ mạnh + nâng/hạ độ sáng
    const wheels = () => (owner.adjust.wheels ||= defaultWheels());
    b.append(section('Cân bằng màu 3 vùng',
      ...Object.entries(WHEEL_ZONES).flatMap(([z, name]) => [
        h('div', { class: 'sub' }, name),
        slider({ label: 'Sắc (°)', min: 0, max: 360, value: wheels()[z].h, set: (v) => { wheels()[z].h = v; } }),
        slider({ label: 'Độ mạnh', min: 0, max: 100, value: wheels()[z].s, set: (v) => { wheels()[z].s = v; } }),
        slider({ label: 'Sáng / tối', min: -100, max: 100, value: wheels()[z].l, set: (v) => { wheels()[z].l = v; } }),
      ]),
      h('button', { class: 'btn small', onclick: () => { owner.adjust.wheels = defaultWheels(); commit('Đặt lại cân bằng màu'); } }, '↺ Đặt lại 3 vùng'),
      h('div', { class: 'hint' }, 'Pha màu riêng cho vùng tối / giữa / sáng (vd. tối ngả xanh teal, sáng ngả cam = “teal & orange”). Sắc 0° đỏ · 60° vàng · 120° lục · 180° lơ · 240° lam · 300° tím.')));

    // HSL theo 8 dải màu
    const hsl = () => (owner.adjust.hsl ||= defaultHsl());
    let band = this.hslBand || 0; // nhớ dải đang chọn qua các lần vẽ lại
    const holder = h('div');
    const draw = () => {
      holder.replaceChildren(
        slider({ label: 'Sắc', min: -100, max: 100, value: hsl()[band].h, set: (v) => { hsl()[band].h = v; } }),
        slider({ label: 'Bão hoà', min: -100, max: 100, value: hsl()[band].s, set: (v) => { hsl()[band].s = v; } }),
        slider({ label: 'Độ sáng', min: -100, max: 100, value: hsl()[band].l, set: (v) => { hsl()[band].l = v; } }));
    };
    const bandSel = h('select', {}, HSL_BANDS.map((x, i) => h('option', { value: i }, x.name)));
    bandSel.value = String(band);
    bandSel.addEventListener('change', () => { band = this.hslBand = +bandSel.value; draw(); });
    draw();
    b.append(section('HSL theo dải màu',
      row('Dải màu', bandSel), holder,
      h('button', { class: 'btn small', onclick: () => { owner.adjust.hsl = defaultHsl(); commit('Đặt lại HSL'); } }, '↺ Đặt lại HSL'),
      h('div', { class: 'hint' }, 'Chỉnh riêng một nhóm màu: đổi sắc, tăng / giảm bão hoà hoặc độ sáng chỉ cho màu đó (vd. làm da bớt đỏ, trời xanh sâu hơn, cỏ bớt vàng). Màu khác và vùng xám không bị ảnh hưởng.')));
  }

  /**
   * Chỉnh màu theo node: sơ đồ node (nhấp để chọn) + bảng chỉnh node đang chọn. Dữ liệu nằm ở hiệu ứng `nodegrade` của clip (fx.graph),
   * nên bật / tắt / đổi thứ tự / xoá dùng chung với các hiệu ứng khác ở tab Hiệu ứng.
   */
  nodeSection(b, clip) {
    if (clip.type === 'audio') return;
    const fx = clip.effects.find((e) => e.type === 'nodegrade');
    if (!fx) {
      b.append(section('Chỉnh màu theo node',
        h('div', { class: 'hint' }, 'Nối nhiều node màu nối tiếp hoặc song song (trộn bằng node trộn); mỗi node có đủ bộ chỉnh màu và bộ chọn vùng theo sắc / bão hoà / độ sáng, nên chỉnh riêng da, trời, vùng tối… mà không đụng phần còn lại.'),
        h('button', { class: 'btn block', onclick: () => { clip.effects.push({ type: 'nodegrade', enabled: true, intensity: 1, params: {}, graph: defaultGraph() }); commit('Bật chỉnh màu theo node'); } }, '🎛 Bật chỉnh màu theo node')));
      return;
    }
    const g = (fx.graph ||= defaultGraph());
    if (!this.nodeSel || (this.nodeSel !== 'in' && !nodeById(g, this.nodeSel))) this.nodeSel = g.out;
    const view = h('div'), panel = h('div');
    const NW = 64, NH = 26, GX = 22, GY = 12, PAD = 6;
    const draw = () => {
      const lay = layoutGraph(g);
      const X = (col) => PAD + col * (NW + GX), Y = (row) => PAD + row * (NH + GY);
      const pos = new Map([['in', { x: X(0), y: Y(0) }]]);
      for (const n of g.nodes) { const q = lay.pos.get(n.id); pos.set(n.id, { x: X(q.col), y: Y(q.row) }); }
      const outP = { x: X(lay.cols), y: pos.get(g.out)?.y ?? Y(0) };
      const W = X(lay.cols + 1) - GX + PAD, H = Y(lay.rows) - GY + PAD;
      const NS = 'http://www.w3.org/2000/svg';
      const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', style: `max-height:${Math.max(90, H * 1.6)}px;display:block;background:#0b0d12;border-radius:8px` });
      const edge = (a, b2, dim) => { const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b2.x, y2 = b2.y + NH / 2, mx = (x1 + x2) / 2; svg.append(el('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, fill: 'none', stroke: dim ? '#475569' : '#94a3b8', 'stroke-width': 1.4 })); };
      for (const n of g.nodes) n.src.forEach((sid) => { if (pos.has(sid)) edge(pos.get(sid), pos.get(n.id), n.enabled === false); });
      edge(pos.get(g.out) || pos.get('in'), outP, false);
      const box = (id, p2, label, fill, stroke, onclick, title) => {
        const gEl = el('g', { style: onclick ? 'cursor:pointer' : '' });
        if (title) gEl.append(el('title', {}, title));
        gEl.append(el('rect', { x: p2.x, y: p2.y, width: NW, height: NH, rx: 6, fill, stroke, 'stroke-width': this.nodeSel === id ? 2.4 : 1 }));
        gEl.append(el('text', { x: p2.x + NW / 2, y: p2.y + NH / 2 + 3.5, 'text-anchor': 'middle', fill: '#e5e7eb', 'font-size': 10 }, label));
        if (onclick) gEl.addEventListener('click', onclick);
        svg.append(gEl);
      };
      box('in', pos.get('in'), 'Ảnh gốc', '#1f2937', this.nodeSel === 'in' ? '#fbbf24' : '#475569', null);
      for (const n of g.nodes) {
        const label = (n.kind === 'mixer' ? '⊕ ' : '') + (n.name || '').slice(0, 9) + (n.key?.on ? ' ◐' : '');
        box(n.id, pos.get(n.id), label, n.enabled === false ? '#1b1f27' : n.kind === 'mixer' ? '#3b2a57' : '#1e3a5f', this.nodeSel === n.id ? '#fbbf24' : n.id === g.out ? '#34d399' : '#475569',
          () => { this.nodeSel = n.id; draw(); }, `${n.name}${n.enabled === false ? ' (tắt)' : ''}`);
      }
      box('out', outP, 'Kết quả', '#14532d', '#34d399', null);
      view.replaceChildren(svg);
      drawPanel();
    };
    const drawPanel = () => {
      const n = nodeById(g, this.nodeSel);
      const kids = [];
      if (!n) { panel.replaceChildren(h('div', { class: 'hint' }, 'Chọn một node trong sơ đồ để chỉnh.')); return; }
      kids.push(textInput({ label: 'Tên node', value: n.name, set: (v) => { n.name = v.slice(0, 24); } }));
      kids.push(check({ label: 'Bật', value: n.enabled !== false, text: 'Node đang hoạt động (tắt = bỏ qua)', set: (v) => { n.enabled = v; } }));
      const srcOptions = () => [['in', 'Ảnh gốc'], ...g.nodes.filter((x) => x.id !== n.id && canConnect(g, n.id, x.id)).map((x) => [x.id, x.name])];
      if (n.kind === 'mixer') {
        kids.push(sel({ label: 'Cách trộn', options: Object.entries(MIXER_MODES), value: n.mode || 'avg', set: (v) => { n.mode = v; } }));
        n.src.forEach((sid, i) => {
          kids.push(sel({ label: `Đầu vào ${i + 1}`, options: srcOptions().concat(sid !== 'in' && !srcOptions().some((o) => o[0] === sid) ? [[sid, nodeById(g, sid)?.name || sid]] : []), value: sid, set: (v) => { setSrc(g, n.id, i, v); } }));
          kids.push(slider({ label: `Hệ số ${i + 1} (%)`, min: 0, max: 200, scale: 100, step: 5, value: n.gains[i] ?? 1, set: (v) => { n.gains[i] = v; } }));
          if (n.src.length > 2) kids.push(h('button', { class: 'btn small', onclick: () => { removeMixerInput(g, n.id, i); commit('Bỏ đầu vào node trộn'); } }, `✕ Bỏ đầu vào ${i + 1}`));
        });
        if (n.src.length < MAX_MIXER_INPUTS) kids.push(h('button', { class: 'btn small', onclick: () => { const c = g.nodes.find((x) => x.id !== n.id && !n.src.includes(x.id) && canConnect(g, n.id, x.id)); n.src.push(c ? c.id : 'in'); n.gains.push(1); commit('Thêm đầu vào node trộn'); } }, '+ Thêm đầu vào'));
        panel.replaceChildren(...kids);
        return;
      }
      kids.push(sel({ label: 'Đầu vào', options: srcOptions(), value: n.src[0] ?? 'in', set: (v) => { setSrc(g, n.id, 0, v); } }));
      kids.push(slider({ label: 'Mức trộn (%)', min: 0, max: 100, scale: 100, value: n.mix ?? 1, set: (v) => { n.mix = v; } }));
      const sub = h('div');
      this.colorControls(sub, n);
      kids.push(sub);
      const k = (n.key ||= defaultKey());
      kids.push(section('Chọn vùng (qualifier)',
        check({ label: 'Bật', value: k.on, text: 'Chỉ chỉnh phần được chọn', set: (v) => { k.on = v; } }),
        ...(k.on ? [
          check({ label: 'Xem mặt nạ', value: k.show, text: 'Trắng = được chọn (nhớ tắt khi xong)', set: (v) => { k.show = v; } }),
          check({ label: 'Đảo', value: k.invert, text: 'Chọn phần còn lại', set: (v) => { k.invert = v; } }),
          slider({ label: 'Sắc tâm (°)', min: 0, max: 360, value: k.hue, set: (v) => { k.hue = v; } }),
          slider({ label: 'Độ rộng sắc (°)', min: 0, max: 180, value: k.hueW, set: (v) => { k.hueW = v; } }),
          slider({ label: 'Mềm sắc (°)', min: 0, max: 90, value: k.hueSoft, set: (v) => { k.hueSoft = v; } }),
          slider({ label: 'Bão hoà từ (%)', min: 0, max: 100, scale: 100, value: k.satLo, set: (v) => { k.satLo = v; } }),
          slider({ label: 'Bão hoà đến (%)', min: 0, max: 100, scale: 100, value: k.satHi, set: (v) => { k.satHi = v; } }),
          slider({ label: 'Sáng từ (%)', min: 0, max: 100, scale: 100, value: k.lumLo, set: (v) => { k.lumLo = v; } }),
          slider({ label: 'Sáng đến (%)', min: 0, max: 100, scale: 100, value: k.lumHi, set: (v) => { k.lumHi = v; } }),
          slider({ label: 'Mềm viền chọn (%)', min: 0, max: 50, scale: 100, value: k.lumSoft, set: (v) => { k.lumSoft = v; k.satSoft = v; } }),
          h('div', { class: 'hint' }, 'Đặt độ rộng sắc 180° để bỏ khoá theo sắc và chỉ chọn theo bão hoà / độ sáng (vd. chỉ nâng vùng tối). Vùng xám không có sắc nên không bị chọn theo sắc.'),
        ] : [h('div', { class: 'hint' }, 'Bật để giới hạn chỉnh màu của node này trong một dải sắc / bão hoà / độ sáng (vd. chỉnh riêng da hoặc bầu trời).')])));
      panel.replaceChildren(...kids);
    };
    const sel0 = () => (nodeById(g, this.nodeSel) ? this.nodeSel : g.out);
    const bar = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '6px 0' } },
      h('button', { class: 'btn small', title: 'Chèn node mới ngay sau node đang chọn', onclick: () => { const n = addSerial(g, sel0()); if (n) { this.nodeSel = n.id; commit('Thêm node nối tiếp'); } else toast('Tối đa ' + MAX_NODES + ' node', 'warn'); } }, '+ Nối tiếp'),
      h('button', { class: 'btn small', title: 'Thêm node song song (cùng đầu vào) và gộp bằng node trộn', onclick: () => { const cur = nodeById(g, this.nodeSel); const n = cur && cur.kind === 'corrector' ? addParallel(g, cur.id) : null; if (n) { this.nodeSel = n.id; commit('Thêm node song song'); } else toast('Chọn một node màu để thêm node song song', 'warn'); } }, '+ Song song'),
      h('button', { class: 'btn small', title: 'Dùng node này làm kết quả cuối', onclick: () => { if (nodeById(g, this.nodeSel)) { g.out = this.nodeSel; commit('Đặt node đầu ra'); } } }, '→ Làm đầu ra'),
      h('button', { class: 'btn small danger', onclick: () => { if (nodeById(g, this.nodeSel)) { removeNode(g, this.nodeSel); this.nodeSel = g.out; commit('Xoá node'); } } }, '🗑 Xoá node'));
    draw();
    b.append(section('Chỉnh màu theo node',
      check({ label: 'Bật', value: fx.enabled !== false, text: 'Áp đồ thị node cho clip này', set: (v) => { fx.enabled = v; } }),
      sel({ label: 'Không gian màu', options: [['srgb', 'sRGB (như ảnh hiển thị)'], ['linear', 'Tuyến tính (scene-linear)']], value: fx.space || 'srgb', set: (v) => { fx.space = v === 'linear' ? 'linear' : undefined; } }),
      fx.space === 'linear' ? h('div', { class: 'hint' }, player.comp && !player.comp.hp
        ? '⚠ Đường dựng 16-bit đang tắt (chế độ tiết kiệm hoặc Cài đặt chung → Độ chính xác dựng = 8-bit, hoặc GPU không hỗ trợ) nên đồ thị vẫn chạy trong sRGB.'
        : 'Tuyến tính: phơi sáng, trộn node, làm mờ đúng như ánh sáng thật; node giữ được vùng sáng vượt trắng (> 100%) để node sau kéo lại; tương phản xoay quanh xám 18%. Đường cong, HSL, chọn vùng vẫn tính theo độ sáng nhìn thấy.') : null,
      view, bar, panel,
      h('div', { class: 'hint' }, 'Xanh lá = node đầu ra. Nối tiếp: node sau nhận kết quả node trước. Song song: các nhánh cùng nhận ảnh gốc rồi gộp bằng node trộn. Đồ thị chạy SAU bộ chỉnh màu và bộ lọc ở trên, cùng chỗ với danh sách hiệu ứng (kéo thứ tự ở tab Hiệu ứng).'),
      h('button', { class: 'btn small danger', onclick: () => { clip.effects.splice(clip.effects.indexOf(fx), 1); commit('Gỡ chỉnh màu theo node'); } }, 'Gỡ chỉnh màu theo node')));
  }

  tab_fx(b, clip) {
    if (!clip.effects.length) b.append(h('div', { class: 'hint' }, 'Chưa có hiệu ứng. Chọn ở tab “Hiệu ứng” bên trái (nhấp để thêm vào clip đang chọn).'));
    clip.effects.forEach((fx, i) => {
      const def = EFFECTS[fx.type];
      if (!def) return;
      const box = h('div', { class: 'fx-item' });
      const en = h('input', { type: 'checkbox', checked: fx.enabled !== false, title: 'Bật/tắt' });
      en.addEventListener('change', () => { fx.enabled = en.checked; commit('Bật/tắt hiệu ứng'); });
      const lutMeta = fx.type === 'lut' ? state.project.media[fx.lutId] : null;
      const title = lutMeta ? `${def.icon} LUT: ${lutMeta.title || lutMeta.name.replace(/\.cube$/i, '')}` : def.icon + ' ' + def.name;
      box.append(h('div', { class: 'fx-head' }, en, title, h('div', { class: 'grow' }),
        i > 0 ? h('button', { class: 'ibtn', title: 'Lên', onclick: () => { clip.effects.splice(i - 1, 0, clip.effects.splice(i, 1)[0]); commit('Sắp xếp'); } }, '↑') : null,
        h('button', { class: 'ibtn', title: 'Xoá', onclick: () => { clip.effects.splice(i, 1); commit('Xoá hiệu ứng'); }, html: icon('trash', 15) })));
      { const vp = variantPicker(EFFECTS, fx.type, (k) => { fx.type = k; fx.params = {}; delete fx.keyframes; commit('Đổi biến thể hiệu ứng'); }); if (vp) box.append(vp); }
      if (!def.special || def.special === 'lut') box.append(this.fxSlider(clip, fx, def, 'intensity', 'Cường độ (%)', 0, 100, 1, 100));
      for (const p of def.params) {
        if (p.type === 'color') box.append(color({ label: p.label, value: fx.params[p.name] ?? p.def, set: (v) => { fx.params[p.name] = v; } }));
        else box.append(this.fxSlider(clip, fx, def, p.name, p.label, p.min, p.max, p.step || 1, 1));
      }
      if (def.special === 'nodes') box.append(h('div', { class: 'hint' }, 'Chỉnh sơ đồ node ở tab Màu (mục “Chỉnh màu theo node”). Ở đây bật / tắt, đổi thứ tự hoặc xoá.'));
      if (fxHasKeys(fx)) box.append(this.fxKeyList(clip, fx));
      if (def.custom) this.glslEditor(box, fx);
      b.append(box);
    });
  }

  /** Thanh trượt tham số hiệu ứng có nút ◆ keyframe (nội suy theo thời gian trong clip) */
  fxSlider(clip, fx, def, name, label, min, max, step, scale) {
    const local = this.local(clip);
    const has = !!fx.keyframes?.[name]?.length, on = hasFxKeyAt(fx, name, local);
    const kf = {
      state: on ? 'on' : has ? 'has' : '',
      toggle: () => {
        if (state.time < clip.start || state.time > clipEnd(clip)) player.seek(clip.start);
        const l = this.local(clip);
        if (hasFxKeyAt(fx, name, l)) removeFxKey(fx, name, l); else setFxKey(fx, name, l, fxValue(fx, def, name, l));
        commit('Keyframe hiệu ứng');
      },
    };
    return slider({ label, min, max, step, scale, value: fxValue(fx, def, name, local), kf, set: (v) => {
      const l = this.local(clip);
      if (fx.keyframes?.[name]?.length) setFxKey(fx, name, l, v);
      else if (name === 'intensity') fx.intensity = v;
      else fx.params[name] = v;
    } });
  }

  /** Danh sách keyframe của một hiệu ứng: đổi kiểu nội suy / xoá */
  fxKeyList(clip, fx) {
    const box = h('div', { class: 'card' }, h('div', { style: { fontWeight: 600, marginBottom: '6px', fontSize: '12px' } }, '◆ Keyframe của hiệu ứng'));
    for (const [name, keys] of Object.entries(fx.keyframes)) {
      box.append(row(name === 'intensity' ? 'cường độ' : name, h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } }, keys.map((k) => {
        return this.easeSelect(k);
      }))));
    }
    const bz = this.bezierPanel(fx);
    if (bz) box.append(bz);
    box.append(h('button', { class: 'btn small danger', onclick: () => { delete fx.keyframes; commit('Xoá keyframe hiệu ứng'); } }, 'Xoá keyframe hiệu ứng'));
    return box;
  }

  glslEditor(box, fx) {
    const ta = h('textarea', { class: 'code', spellcheck: false });
    ta.value = fx.code || CUSTOM_GLSL_TEMPLATE;
    const err = h('div', { class: 'err hidden' });
    const run = () => {
      const e = window.__mink.preview.comp.testCustom(ta.value);
      err.classList.toggle('hidden', !e);
      err.textContent = e || '';
      if (!e) { fx.code = ta.value; commit('GLSL'); }
    };
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run();
      e.stopPropagation();
    });
    box.append(h('div', { class: 'hint' }, '🧪 Trình soạn shader GLSL – tự viết hiệu ứng của riêng bạn. Ctrl+Enter để áp dụng.'), ta, err,
      h('button', { class: 'btn small primary', onclick: run }, '▶ Biên dịch & áp dụng'));
    if (!fx.code) fx.code = ta.value;
  }

  /** Hoạt ảnh video/ảnh: lưới ô theo nhóm, rê chuột để xem chạy thử */
  animTiles(b, clip) {
    const slot = this.vSlot || 'animIn';
    const cur = clip[slot];
    b.append(h('div', { class: 'seg wide' }, [['animIn', 'Vào'], ['animOut', 'Ra'], ['animLoop', 'Lặp']].map(([k, l]) =>
      h('button', { class: k === slot ? 'active' : '', onclick: () => { this.vSlot = k; this.render(); } }, `${l}${clip[k]?.type && clip[k].type !== 'none' ? ' •' : ''}`))));
    const apply = (id) => {
      if (id === 'none') clip[slot] = slot === 'animLoop' ? { type: 'none', speed: 1 } : { type: 'none', duration: clip[slot]?.duration || 0.5 };
      else if (slot === 'animLoop') clip[slot] = { type: id, speed: clip[slot]?.speed || 1 };
      else clip[slot] = { type: id, duration: clip[slot]?.duration > 0.1 ? clip[slot].duration : Math.min(0.8, Math.max(0.3, clip.duration / 3)) };
      commit('Hoạt ảnh');
    };
    const grid = h('div', {});
    const tile = (id, name) => {
      if (id === 'none') return h('div', { class: 'tile' + (cur?.type === id || !cur?.type ? ' active' : ''), onclick: () => apply(id), title: name }, name);
      const t = thumbTile({ kind: 'vanim', id, def: { slot }, name, icon: '🎞', onclick: () => apply(id) });
      if (cur?.type === id) t.classList.add('active');
      return t;
    };
    grid.append(h('div', { class: 'grid' }, tile('none', 'Không')));
    for (const [g, list] of clipAnimGroups(slot, { text: false })) grid.append(h('h4', {}, g), h('div', { class: 'grid' }, list.map(([id, name]) => tile(id, name))));
    if (slot === 'animLoop') b.append(slider({ label: 'Tốc độ', min: 0.1, max: 5, step: 0.1, value: cur?.speed || 1, set: (v) => { if (clip.animLoop) clip.animLoop.speed = v; } }));
    else b.append(slider({ label: 'Thời lượng (s)', min: 0.1, max: Math.max(0.2, Math.min(5, clip.duration)), step: 0.05, value: cur?.duration || 0.5, set: (v) => { if (clip[slot]) clip[slot].duration = v; } }));
    b.append(grid);
    b.append(h('div', { class: 'hint' }, 'Rê chuột lên một ô để xem chạy thử; nhấp để áp. Hoạt ảnh “Ra” là bản chạy ngược của “Vào”.'));
  }

  tab_anim(b, clip) {
    const isText = clip.type === 'text';
    if (!isText) return this.animTiles(b, clip);
    // Chữ: thêm nhóm hoạt ảnh theo từng ký tự; các hoạt ảnh chung vẫn dùng được (áp cả khối chữ)
    const groupsFor = (general, T) => {
      const base = Object.entries(general).filter(([k]) => isText || k !== 'typewriter');
      if (!isText) return null;
      return [['Cả khối chữ', base], ...groupAnims(T).map(([c, l]) => ['Từng ký tự · ' + c, l])];
    };
    const pick = (label, slot, general, T, extra) => {
      const gr = groupsFor(general, T);
      const cur = clip[slot];
      const ctl = gr ? selectGroups({ label: 'Kiểu', groups: gr, value: cur.type, set: (v) => { cur.type = v; if (isTextAnim(v) && !cur.by) cur.by = 'char'; } })
        : sel({ label: 'Kiểu', options: Object.fromEntries(Object.entries(general).filter(([k]) => k !== 'typewriter')), value: cur.type, set: (v) => { cur.type = v; } });
      b.append(section(label, ctl, ...(extra ? extra(cur) : [])));
    };
    const dur = (cur) => slider({ label: 'Thời lượng (s)', min: 0.1, max: Math.max(0.2, Math.min(5, clip.duration)), step: 0.05, value: cur.duration, set: (v) => { cur.duration = v; } });
    const byCtl = (cur) => (isText && isTextAnim(cur.type) ? seg({ label: 'Chạy theo', options: { char: 'Ký tự', word: 'Từ', all: 'Cả dòng' }, value: cur.by || 'char', set: (v) => { cur.by = v; } }) : null);
    pick('Hoạt ảnh vào', 'animIn', ANIMS_IN, TEXT_ANIM_IN, (cur) => [dur(cur), byCtl(cur)]);
    pick('Hoạt ảnh ra', 'animOut', ANIMS_OUT, TEXT_ANIM_IN, (cur) => [dur(cur), byCtl(cur)]);
    pick('Hoạt ảnh lặp', 'animLoop', ANIMS_LOOP, TEXT_ANIM_LOOP, (cur) => [slider({ label: 'Tốc độ', min: 0.1, max: 5, step: 0.1, value: cur.speed, set: (v) => { cur.speed = v; } })]);
    if (isText) b.append(h('div', { class: 'hint' }, 'Mẹo: kho hoạt ảnh chữ đầy đủ nằm ở tab “Văn bản” → “Hoạt ảnh” bên trái.'));
  }

  tab_trans(b, clip) {
    const tr = clip.transitionIn;
    b.append(h('div', { class: 'hint' }, 'Chuyển cảnh đặt ở ĐẦU clip này. Nếu sát ngay sau một clip khác trên cùng track, hai clip sẽ hoà vào nhau.'));
    const trFam = (k) => famOf(TRANSITIONS, k);
    b.append(sel({ label: 'Chuyển cảnh', options: [['none', 'Không'], ...familyRoots(TRANSITIONS).map(([k, t]) => [k, `${t.icon} ${t.name}`])], value: tr.type === 'none' ? 'none' : trFam(tr.type), set: (v) => { tr.type = v; tr.params = {}; } }));
    if (tr.type !== 'none') { const vp = variantPicker(TRANSITIONS, tr.type, (k) => { tr.type = k; tr.params = {}; commit('Đổi biến thể chuyển cảnh'); }); if (vp) b.append(vp); };
    b.append(slider({ label: 'Thời lượng (s)', min: 0.1, max: 3, step: 0.05, value: tr.duration, set: (v) => { tr.duration = v; } }));
    const def = TRANSITIONS[tr.type];
    if (def?.params?.length) {
      tr.params ||= {};
      b.append(section(`Tuỳ chọn · ${def.name}`,
        ...def.params.map((p) => (p.type === 'color'
          ? color({ label: p.label, value: tr.params[p.name] ?? p.def, set: (v) => { tr.params[p.name] = v; } })
          : slider({ label: p.label, min: p.min, max: p.max, step: p.step || 1, value: tr.params[p.name] ?? p.def, set: (v) => { tr.params[p.name] = v; } }))),
        h('button', { class: 'btn small', onclick: () => { tr.params = {}; commit('Đặt lại tuỳ chọn chuyển cảnh'); } }, '↺ Về mặc định')));
    }
    if (tr.type !== 'none') b.append(h('button', { class: 'btn small', onclick: () => transitionAll(tr.type, tr.duration, tr.params) }, 'Áp dụng cho tất cả điểm nối'));
  }

  /**
   * Vẽ mặt nạ tự do: bấm để thêm điểm, kéo để dời, nhấp đúp (hoặc chuột phải) vào điểm để xoá.
   * Chọn một điểm → hiện TAY CẦM BEZIER riêng của nó (kéo để uốn cong; mặc định đối xứng, giữ Alt để kéo riêng một tay cầm); nút Góc nhọn / Mượt / Tự động.
   * Keyframe điểm: “◆ Keyframe điểm” lưu hình dạng tại đầu phát; có keyframe thì kéo điểm ở thời điểm khác sẽ tự tạo keyframe và hình được nội suy giữa các keyframe.
   */
  polyEditor(clip) {
    const m = clip.mask;
    m.points ||= [];
    const keyed = () => !!m.pointKeys?.length;
    const lt = () => +this.local(clip).toFixed(3);
    let work = keyed() ? maskPointsAt(m, lt()) : m.points;   // mảng điểm đang chỉnh (không keyframe: chính m.points)
    let sel = this.polySel != null && this.polySel < work.length ? this.polySel : -1;
    const sync = () => { if (keyed()) upsertPointKey(m, lt(), work); else m.points = work; };
    const W = 250, ar = (() => { const me = state.project.media[clip.mediaId]; return me?.width ? me.width / me.height : state.project.width / state.project.height; })();
    const Hh = Math.round(W / Math.max(0.3, Math.min(3, ar)));
    const cv = h('canvas', { width: W * 2, height: Hh * 2, style: { width: W + 'px', height: Hh + 'px', borderRadius: '8px', background: '#222', touchAction: 'none', cursor: 'crosshair', display: 'block', margin: '4px auto' } });
    const rt = runtime.get(clip.mediaId);
    const thumb = rt?.thumbs?.[0]?.img || rt?.img || null;
    const draw = () => {
      const g = cv.getContext('2d'); const w = cv.width, hh = cv.height;
      g.clearRect(0, 0, w, hh);
      for (let y = 0; y < hh; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? '#2b3040' : '#232836'; g.fillRect(x, y, 16, 16); }
      if (thumb) g.drawImage(thumb, 0, 0, w, hh);
      const pts = work;
      if (pts.length) {
        g.beginPath();
        if (pts.length > 2) traceMask(g, pts, w, hh, m.curve || 0);
        else pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * hh) : g.moveTo(x * w, y * hh)));
        g.fillStyle = 'rgba(76,201,240,.22)'; if (pts.length > 2) g.fill();
        g.strokeStyle = '#4cc9f0'; g.lineWidth = 3; g.stroke();
        if (sel >= 0 && pts.length > 2) { // tay cầm Bezier của điểm đang chọn
          const hd = handlesOf(pts, sel, m.curve || 0), [px, py] = pts[sel];
          for (const [dx, dy] of [hd.inn, hd.out]) {
            const X = (px + dx) * w, Y = (py + dy) * hh;
            g.beginPath(); g.moveTo(px * w, py * hh); g.lineTo(X, Y); g.strokeStyle = 'rgba(250,204,21,.8)'; g.lineWidth = 2; g.stroke();
            g.beginPath(); g.moveTo(X, Y - 8); g.lineTo(X + 8, Y); g.lineTo(X, Y + 8); g.lineTo(X - 8, Y); g.closePath(); g.fillStyle = hd.explicit ? '#facc15' : '#fff'; g.fill(); g.strokeStyle = '#0b1020'; g.lineWidth = 2; g.stroke();
          }
        }
        pts.forEach(([x, y], i) => { g.beginPath(); g.arc(x * w, y * hh, i === sel ? 10 : 8, 0, 7); g.fillStyle = i === sel ? '#facc15' : i === 0 ? '#f472b6' : '#fff'; g.fill(); g.strokeStyle = '#0b1020'; g.lineWidth = 2; g.stroke(); });
      }
    };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, -0.2, 1.2), clamp((e.clientY - r.top) / r.height, -0.2, 1.2)]; };
    const hit = (e) => { const [x, y] = pos(e); const r = cv.getBoundingClientRect(); let best = -1, bd = 12; work.forEach(([px, py], i) => { const d = Math.hypot((px - x) * r.width, (py - y) * r.height); if (d < bd) { bd = d; best = i; } }); return best; };
    const hitHandle = (e) => {
      if (sel < 0 || work.length < 3) return null;
      const [x, y] = pos(e), r = cv.getBoundingClientRect(), hd = handlesOf(work, sel, m.curve || 0), [px, py] = work[sel];
      for (const [kind, [dx, dy]] of [['out', hd.out], ['inn', hd.inn]]) if (Math.hypot(dx * r.width, dy * r.height) > 14 && Math.hypot((px + dx - x) * r.width, (py + dy - y) * r.height) < 11) return kind; // tay cầm quá ngắn (nằm trên điểm) thì không nhận, để kéo điểm
      return null;
    };
    const setSel = (i) => { sel = i; this.polySel = i; };
    const makeExplicit = (i) => { const hd = handlesOf(work, i, m.curve || 0); const p = work[i]; work[i] = [p[0], p[1], hd.inn[0], hd.inn[1], hd.out[0], hd.out[1]]; return work[i]; };
    const removeAt = (i) => {
      if (keyed()) { removePointAll(m, i); work = maskPointsAt(m, lt()); m.points = m.pointKeys[0].points.map((q) => q.slice()); } else work.splice(i, 1);
      setSel(-1); commit('Xoá điểm mặt nạ');
    };
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); const i = hit(e); if (i >= 0) removeAt(i); });
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const hk = hitHandle(e);
      if (hk) { // kéo tay cầm Bezier
        const i = sel; makeExplicit(i);
        const move = (ev) => {
          const [x, y] = pos(ev), p = work[i], dx = x - p[0], dy = y - p[1];
          if (hk === 'out') { p[4] = dx; p[5] = dy; if (!ev.altKey) { p[2] = -dx; p[3] = -dy; } } else { p[2] = dx; p[3] = dy; if (!ev.altKey) { p[4] = -dx; p[5] = -dy; } }
          sync(); draw(); touch();
        };
        const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); sync(); commit('Kéo tay cầm Bezier'); };
        addEventListener('pointermove', move); addEventListener('pointerup', up);
        return;
      }
      let i = hit(e);
      if (i < 0) { // chèn vào cạnh gần nhất (nếu đã có ≥3 điểm) hoặc nối đuôi
        const [x, y] = pos(e);
        let at = work.length;
        if (work.length >= 3) {
          let bd = Infinity;
          for (let k = 0; k < work.length; k++) {
            const a = work[k], b2 = work[(k + 1) % work.length];
            const vx = b2[0] - a[0], vy = b2[1] - a[1], t = clamp(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1), 0, 1);
            const d = Math.hypot(x - (a[0] + vx * t), y - (a[1] + vy * t));
            if (d < bd) { bd = d; at = k + 1; }
          }
        }
        if (keyed()) { upsertPointKey(m, lt(), work); const cur = m.pointKeys.find((k) => Math.abs(k.t - lt()) < 0.02); insertPointAll(m, at, [x, y], cur); work = maskPointsAt(m, lt()); }
        else work.splice(at, 0, [x, y]);
        i = at;
      }
      setSel(i);
      const move = (ev) => { const [x, y] = pos(ev); const p = work[i]; p[0] = x; p[1] = y; sync(); draw(); touch(); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); sync(); commit('Vẽ mặt nạ'); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      draw(); touch();
    });
    cv.addEventListener('dblclick', (e) => { const i = hit(e); if (i >= 0) removeAt(i); });
    draw();
    // đổi thời gian → hình tại thời điểm mới (khi có keyframe điểm)
    const offT = bus.on('time', () => { if (!cv.isConnected) return offT(); if (keyed()) { work = maskPointsAt(m, lt()); if (sel >= work.length) setSel(-1); draw(); } });
    const setKind = (mode) => {
      if (sel < 0 || work.length < 3) return;
      const p = work[sel];
      if (mode === 'corner') work[sel] = [p[0], p[1], 0, 0, 0, 0];
      else if (mode === 'auto') work[sel] = [p[0], p[1]];
      else { const n = work.length, a = work[(sel - 1 + n) % n], c = work[(sel + 1) % n], dx = (c[0] - a[0]) / 6, dy = (c[1] - a[1]) / 6; work[sel] = [p[0], p[1], -dx, -dy, dx, dy]; }
      sync(); commit('Kiểu điểm mặt nạ');
    };
    const dis = sel < 0 || work.length < 3;
    return [
      h('div', { class: 'hint' }, work.length < 3 ? `Bấm vào khung để đặt điểm (cần ≥ 3 điểm, đang có ${work.length}).` : 'Kéo điểm để chỉnh · bấm lên cạnh để thêm điểm · nhấp đúp hoặc chuột phải vào điểm để xoá · bấm một điểm để hiện tay cầm Bezier của nó (kéo để uốn cong, giữ Alt để kéo riêng một tay cầm).'),
      cv,
      row('Điểm đang chọn', h('button', { class: 'btn small', disabled: dis, onclick: () => setKind('corner') }, 'Góc nhọn'),
        h('button', { class: 'btn small', disabled: dis, onclick: () => setKind('smooth') }, 'Mượt'),
        h('button', { class: 'btn small', disabled: dis, title: 'Bỏ tay cầm riêng, cong theo “Độ cong cạnh” chung', onclick: () => setKind('auto') }, 'Tự động')),
      slider({ label: 'Độ cong cạnh (%)', min: 0, max: 100, scale: 100, value: m.curve || 0, set: (v) => { m.curve = v; } }),
      slider({ label: 'Làm mềm (%)', min: 0, max: 50, scale: 100, value: m.feather, set: (v) => { m.feather = v; } }),
      check({ label: 'Đảo ngược', value: m.invert, set: (v) => { m.invert = v; } }),
      section('Keyframe điểm (hình mặt nạ thay đổi theo thời gian)',
        row('', h('button', { class: 'btn small', disabled: work.length < 3, onclick: () => { upsertPointKey(m, lt(), work); commit('Keyframe điểm mặt nạ'); } }, '◆ Thêm keyframe ở đầu phát'),
          keyed() ? h('button', { class: 'btn small danger', onclick: () => { delete m.pointKeys; commit('Tắt keyframe điểm'); } }, 'Tắt hoạt hoạ') : null),
        keyed() ? row('Các keyframe', ...m.pointKeys.map((k, i) => h('span', { style: { display: 'inline-flex', gap: '2px', marginRight: '6px' } },
          h('button', { class: 'btn small', title: 'Nhảy tới keyframe', onclick: () => player.seek(clip.start + k.t) }, `◆ ${k.t.toFixed(2)}s`),
          h('button', { class: 'btn small danger', title: 'Xoá keyframe này', onclick: () => { removePointKey(m, i); commit('Xoá keyframe điểm'); } }, '×')))) : null,
        h('div', { class: 'hint' }, keyed() ? 'Kéo điểm / tay cầm ở một thời điểm bất kỳ sẽ tự tạo keyframe ở đó; giữa các keyframe hình mặt nạ được nội suy tuyến tính. Thêm / xoá điểm áp cho mọi keyframe.' : 'Đặt hình dạng ở đầu clip rồi bấm “Thêm keyframe”, dời đầu phát, chỉnh hình lại → mặt nạ biến đổi theo thời gian (vd. che một vật đang đổi dạng).')),
      row('', h('button', { class: 'btn small', onclick: () => { delete m.pointKeys; m.points = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]; commit('Mặt nạ mẫu'); } }, '▭ Hình mẫu'),
        h('button', { class: 'btn small danger', onclick: () => { delete m.pointKeys; m.points = []; commit('Xoá mặt nạ'); } }, 'Xoá hết')),
    ];
  }

  tab_mask(b, clip) {
    const m = clip.mask;
    b.append(section('Mặt nạ',
      seg({ label: 'Hình', options: { none: 'Không', rect: '▭', ellipse: '◯', linear: '⎯', band: '☰', poly: '✎' }, value: m.type, set: (v) => { m.type = v; if (v === 'poly') m.points ||= []; } }),
      ...(m.type === 'none' ? [] : m.type === 'poly' ? this.polyEditor(clip) : [
        slider({ label: 'Tâm X (%)', min: 0, max: 100, scale: 100, value: m.x, set: (v) => { m.x = v; } }),
        slider({ label: 'Tâm Y (%)', min: 0, max: 100, scale: 100, value: m.y, set: (v) => { m.y = v; } }),
        m.type !== 'linear' ? slider({ label: 'Rộng (%)', min: 1, max: 200, scale: 100, value: m.w, set: (v) => { m.w = v; } }) : null,
        m.type !== 'linear' ? slider({ label: 'Cao (%)', min: 1, max: 200, scale: 100, value: m.h, set: (v) => { m.h = v; } }) : null,
        slider({ label: 'Xoay (°)', min: -180, max: 180, value: m.rotation, set: (v) => { m.rotation = v; } }),
        slider({ label: 'Làm mềm (%)', min: 0, max: 50, scale: 100, value: m.feather, set: (v) => { m.feather = v; } }),
        m.type === 'rect' ? slider({ label: 'Bo góc (%)', min: 0, max: 100, scale: 100, value: m.roundness, set: (v) => { m.roundness = v; } }) : null,
        check({ label: 'Đảo ngược', value: m.invert, set: (v) => { m.invert = v; } }),
      ])));
    if (clip.type === 'video' && m.type !== 'none') this.maskTrackSection(b, clip);
    this.removeObjectSection(b, clip);
    if (clip.type === 'video' || clip.type === 'image') this.bgRemoveSection(b, clip);
    const c = clip.chroma;
    b.append(section('Tách nền xanh (Chroma key)',
      check({ label: 'Bật', value: c.enabled, set: (v) => { c.enabled = v; } }),
      ...(c.enabled ? [
        color({ label: 'Màu nền', value: c.color, set: (v) => { c.color = v; } }),
        row('Mẫu nhanh', ...['#00ff00', '#00b140', '#0047bb', '#ffffff'].map((col) => h('button', { class: 'swatch', style: { background: col }, onclick: () => { c.color = col; commit('Màu key'); } }))),
        slider({ label: 'Độ tương đồng', min: 1, max: 100, scale: 100, value: c.similarity, set: (v) => { c.similarity = v; } }),
        slider({ label: 'Độ mềm cạnh', min: 0, max: 50, scale: 100, value: c.smoothness, set: (v) => { c.smoothness = v; } }),
        slider({ label: 'Khử viền màu', min: 0, max: 100, scale: 100, value: c.spill, set: (v) => { c.spill = v; } }),
      ] : [])));
  }

  /** Bám mặt nạ: mặt nạ đi theo vật trong chính video (vd. làm mờ biển số xe đang chạy) */
  maskTrackSection(b, clip) {
    const st = trackPrefs;
    const has = !!clip.maskKeys;
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const chk = (text, value, set) => { const c = h('input', { type: 'checkbox', checked: !!value }); c.addEventListener('change', () => set(c.checked)); return row('', h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, c, text)); };
    const btn = h('button', { class: 'btn block', onclick: async () => {
      btn.disabled = true; bar.style.display = '';
      try { await trackMask(clip.id, { size: st.size, rotate: st.maskRotate, zoom: st.maskZoom, onProgress: (p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ Đang bám… ${Math.round(p * 100)}%`; } }); }
      catch (e) { console.error(e); toast('Bám mặt nạ thất bại: ' + (e.message || e), 'error'); }
      btn.disabled = false; btn.textContent = '🎯 Bám mặt nạ theo vật'; bar.style.display = 'none';
    } }, '🎯 Bám mặt nạ theo vật');
    b.append(section('Bám mặt nạ',
      slider({ label: 'Vùng bám (% khung)', min: 4, max: 40, scale: 100, value: st.size, set: (v) => { st.size = v; } }),
      chk('Xoay mặt nạ theo vật (dùng thêm một điểm neo phụ)', st.maskRotate, (v) => { st.maskRotate = v; }),
      chk('Phóng to / thu nhỏ mặt nạ theo vật', st.maskZoom, (v) => { st.maskZoom = v; }),
      btn, bar,
      has ? h('button', { class: 'btn small danger', onclick: () => { removeMaskTrack(clip.id); } }, 'Gỡ bám mặt nạ') : null,
      h('div', { class: 'hint' }, 'Đặt mặt nạ lên đúng vật ở khung ĐẦU của clip, rồi bấm. Tâm mặt nạ là điểm bắt đầu bám; vùng bám nên nằm gọn trong vật. Kết quả ghi thành keyframe (x, y, rộng, cao, xoay hoặc dịch / xoay / phóng của mặt nạ vẽ tay). Xoay / phóng chỉ đúng khi điểm neo phụ nằm trên cùng vật.' + (has ? ' — Đang có dữ liệu bám.' : ''))));
  }

  /** Tách nền AI (người ↔ nền) chạy trên máy, không cần phông xanh */
  bgRemoveSection(b, clip) {
    const r = clip.bgremove ||= { enabled: false, threshold: 0.5, softness: 0.25, invert: false };
    const statusEl = h('div', { class: 'hint' });
    const paint = () => {
      statusEl.textContent = { idle: r.enabled ? 'Đang chuẩn bị mô hình…' : '', loading: 'Đang tải mô hình tách nền (~0,3 MB, chỉ lần đầu)…', ready: '✅ Mô hình đã sẵn sàng', error: '⚠ ' + (segState.error || '') }[segState.status] || '';
    };
    const off = onSegState(() => { if (!statusEl.isConnected) off(); else paint(); });
    paint();
    b.append(section('Tách nền AI (không cần phông xanh)',
      check({ label: 'Bật', value: r.enabled, text: 'Giữ lại người, xoá nền', set: (v) => { r.enabled = v; if (v) loadSegmenter().catch(() => {}); } }),
      ...(r.enabled ? [
        slider({ label: 'Ngưỡng (%)', min: 5, max: 95, scale: 100, value: r.threshold, set: (v) => { r.threshold = v; } }),
        slider({ label: 'Độ mềm viền (%)', min: 2, max: 80, scale: 100, value: r.softness, set: (v) => { r.softness = v; } }),
        check({ label: 'Đảo ngược', value: r.invert, text: 'Giữ nền, xoá người', set: (v) => { r.invert = v; } }),
        statusEl,
        h('div', { class: 'hint' }, 'Mô hình dành cho người (ảnh chân dung, webcam, người đứng giữa khung). Đặt clip khác hoặc nền màu bên dưới để thấy kết quả.'),
      ] : [])));
  }

  tab_text(b, clip) {
    const s = clip.style;
    const ta = textInput({ value: clip.text, set: (v) => { clip.text = v; }, multiline: true, rows: 3 });
    const fc = findClip(state.project, clip.id), cap = fc && isCaption(clip, fc.track);
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter') return;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); clip.text = ta.value; mergeCaptions(); } // Ctrl+Enter: gộp với dòng sau
      else if (cap && !e.shiftKey && !e.altKey) { e.preventDefault(); clip.text = ta.value; splitCaption(clip.id, ta.selectionStart); } // Enter (phụ đề): tách dòng tại con trỏ
    });
    b.append(ta);
    if (cap) b.append(h('div', { class: 'hint' }, 'Phụ đề: Enter = tách dòng tại con trỏ (chia thời gian theo từ) · Shift+Enter = xuống dòng · Ctrl+Enter = gộp với dòng sau.'));
    const fonts = FONTS.map((f) => [f, f]);
    b.append(section('Phông chữ',
      sel({ label: 'Font', options: fonts, value: s.fontFamily, set: (v) => { s.fontFamily = v; document.fonts?.load(`700 40px "${v}"`).then(() => player.requestRender()); } }),
      h('button', { class: 'btn small block', title: 'Nhập file .ttf / .otf / .woff2 từ máy', onclick: () => {
        const inp = h('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2,font/*', style: { display: 'none' } });
        inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const n = await importFont(f); if (n) { s.fontFamily = n; commit('Đổi phông'); } };
        document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
      } }, '＋ Nhập phông riêng (.ttf / .otf)…'),
      slider({ label: 'Cỡ chữ', min: 8, max: 600, value: s.fontSize, set: (v) => { s.fontSize = v; } }),
      color({ label: 'Màu chữ', value: s.color, set: (v) => { s.color = v; } }),
      row('Kiểu', ...[['bold', 'B'], ['italic', 'I'], ['uppercase', 'AA']].map(([k, l]) => h('button', { class: 'btn small' + (s[k] ? ' primary' : ''), onclick: () => { s[k] = !s[k]; commit('Kiểu chữ'); } }, l))),
      seg({ label: 'Căn lề', options: { left: '⟸', center: '≡', right: '⟹' }, value: s.align, set: (v) => { s.align = v; } }),
      slider({ label: 'Giãn dòng', min: 0.6, max: 3, step: 0.05, value: s.lineHeight, set: (v) => { s.lineHeight = v; } }),
      slider({ label: 'Giãn chữ', min: -10, max: 60, value: s.letterSpacing, set: (v) => { s.letterSpacing = v; } }),
      slider({ label: 'Độ rộng hộp (%)', min: 10, max: 100, value: s.boxWidth, set: (v) => { s.boxWidth = v; } })));
    b.append(section('Viền & bóng',
      slider({ label: 'Viền', min: 0, max: 40, value: s.strokeWidth, set: (v) => { s.strokeWidth = v; } }),
      color({ label: 'Màu viền', value: s.strokeColor, set: (v) => { s.strokeColor = v; } }),
      slider({ label: 'Bóng mờ', min: 0, max: 80, value: s.shadowBlur, set: (v) => { s.shadowBlur = v; } }),
      slider({ label: 'Lệch bóng X', min: -40, max: 40, value: s.shadowX, set: (v) => { s.shadowX = v; } }),
      slider({ label: 'Lệch bóng Y', min: -40, max: 40, value: s.shadowY, set: (v) => { s.shadowY = v; } }),
      color({ label: 'Màu bóng', value: s.shadowColor, set: (v) => { s.shadowColor = v; } }),
      slider({ label: 'Độ đậm bóng', min: 0, max: 100, scale: 100, value: s.shadowOpacity, set: (v) => { s.shadowOpacity = v; } })));
    b.append(section('Nền chữ & chuyển màu',
      slider({ label: 'Nền (%)', min: 0, max: 100, scale: 100, value: s.bgOpacity, set: (v) => { s.bgOpacity = v; } }),
      color({ label: 'Màu nền', value: s.bgColor, set: (v) => { s.bgColor = v; } }),
      slider({ label: 'Đệm nền', min: 0, max: 80, value: s.bgPadding, set: (v) => { s.bgPadding = v; } }),
      slider({ label: 'Bo góc nền', min: 0, max: 80, value: s.bgRadius, set: (v) => { s.bgRadius = v; } }),
      check({ label: 'Chuyển màu', value: s.gradient, set: (v) => { s.gradient = v; } }),
      s.gradient ? color({ label: 'Màu thứ 2', value: s.gradientColor, set: (v) => { s.gradientColor = v; } }) : null));
    b.append(section('Hiệu ứng chữ · Pro',
      check({ label: 'Chữ rỗng', value: s.hollow, set: (v) => { s.hollow = v; }, text: 'Chỉ vẽ viền, bỏ phần tô' }),
      slider({ label: 'Cong chữ (%)', min: -100, max: 100, value: s.curve || 0, set: (v) => { s.curve = v; } }),
      slider({ label: 'Khối 3D / bóng dài', min: 0, max: 60, value: s.extrude || 0, set: (v) => { s.extrude = v; } }),
      (s.extrude || 0) > 0 ? color({ label: 'Màu khối', value: s.extrudeColor || '#000000', set: (v) => { s.extrudeColor = v; } }) : null,
      slider({ label: 'Viền kép (độ dày)', min: 0, max: 40, value: s.outline2Width || 0, set: (v) => { s.outline2Width = v; } }),
      (s.outline2Width || 0) > 0 ? color({ label: 'Màu viền ngoài', value: s.outline2Color || '#ffffff', set: (v) => { s.outline2Color = v; } }) : null,
      slider({ label: 'Bóng lặp (số lớp)', min: 0, max: 6, value: s.echo || 0, set: (v) => { s.echo = Math.round(v); } }),
      slider({ label: 'Tách màu glitch', min: 0, max: 30, value: s.split || 0, set: (v) => { s.split = v; } })));
    b.append(section('Karaoke / chữ sáng theo lời · Pro',
      check({ label: 'Bật', value: s.highlight, set: (v) => { s.highlight = v; }, text: 'Tô sáng dần theo thời gian' }),
      s.highlight ? color({ label: 'Màu sáng', value: s.highlightColor, set: (v) => { s.highlightColor = v; } }) : null,
      s.highlight ? seg({ label: 'Bước', options: { word: 'Theo từ', char: 'Theo ký tự' }, value: s.highlightMode, set: (v) => { s.highlightMode = v; } }) : null));
  }
}

// Truy cập nhanh cho lệnh “thêm hiệu ứng vào clip” từ panel
export function selectedVisual() { return selectedClips((c) => c.type !== 'audio'); }
export { select, touch };

/** Vẽ đường cong tốc độ (SVG) – trục dọc thang log 0.1×…10×, đường 1× ở giữa */
function curveSvg(pts, W, H, handles = false) {
  const NS = 'http://www.w3.org/2000/svg';
  const v2y = (v) => ((1 - Math.log10(Math.max(0.1, Math.min(10, v)))) * H) / 2;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e; };
  mk('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, stroke: 'currentColor', 'stroke-opacity': 0.25, 'stroke-dasharray': '3 3' });
  mk('polyline', { points: pts.map(([x, y]) => `${(x * W).toFixed(1)},${v2y(y).toFixed(1)}`).join(' '), fill: 'none', stroke: 'var(--accent, #7c5cff)', 'stroke-width': handles ? 2 : 1.5 });
  if (handles) {
    for (const [x, y] of pts) mk('circle', { cx: x * W, cy: v2y(y), r: 5, fill: 'var(--accent, #7c5cff)', stroke: '#fff', 'stroke-width': 1.5, style: 'cursor:ns-resize' });
    mk('text', { x: 3, y: 10, 'font-size': 9, fill: 'currentColor', 'fill-opacity': 0.6 }).textContent = '10×';
    mk('text', { x: 3, y: H / 2 - 3, 'font-size': 9, fill: 'currentColor', 'fill-opacity': 0.6 }).textContent = '1×';
    mk('text', { x: 3, y: H - 3, 'font-size': 9, fill: 'currentColor', 'fill-opacity': 0.6 }).textContent = '0.1×';
  }
  return svg;
}
