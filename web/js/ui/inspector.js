// Bảng thuộc tính bên phải: chỉnh clip đang chọn (biến đổi, keyframe, màu, hiệu ứng, chữ, âm thanh…)
import { state, bus, commit, touch, select, toast } from '../core/store.js';
import {
  findClip, propValue, setKeyframe, srcSpan, srcRange, srcAvail, effSpeed, setSpeedCurve, curveAt, SPEED_CURVES, removeKeyframe, hasKeyAt, fxValue, fxHasKeys, hasFxKeyAt, setFxKey, removeFxKey, ANIMS_IN, ANIMS_OUT, ANIMS_LOOP, clipEnd, DEFAULT_ADJUST,
} from '../core/model.js';
import { clipAnimGroups } from '../core/clipanim.js';
import { attachHover } from './hoverpreview.js';
import { segState, onSegState, loadSegmenter } from '../render/segment.js';
import { EFFECTS, FILTERS, TRANSITIONS, BLEND_MODES, ADJUST_KEYS, ADJUST_LABELS, CUSTOM_GLSL_TEMPLATE } from '../render/shaders.js';
import { FONTS } from '../render/text.js';
import { importFont } from '../media/fonts.js';
import { h, clamp, debounce, EASING_LABELS } from '../core/util.js';
import { slider, select as sel, selectGroups, color, check, textInput, seg, section, row } from './controls.js';
import { TEXT_ANIM_IN, TEXT_ANIM_LOOP, groupAnims, isTextAnim } from '../core/textanim.js';
import { setProp } from './preview.js';
import { selectedClips, deleteSelection } from '../core/actions.js';
import { removeSilence, beatMarkers, normalizeClips, voiceChange, stemSplit, transitionAll } from '../tools/pro.js';
import { VOICE_FX } from '../tools/audio-tools.js';
import { denoiseClip, DENOISE_MODELS } from '../tools/denoise.js';
import { mascot, icon } from './icons.js';
import { player } from '../engine/playback.js';
import { trackOverlay, findTarget } from '../tools/tracker.js';
const trackPrefs = { size: 0.14 };

const TABS = {
  video: [['basic', 'Cơ bản'], ['audio', 'Âm thanh'], ['color', 'Màu'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh'], ['trans', 'Chuyển cảnh'], ['mask', 'Mặt nạ & Tách nền']],
  image: [['basic', 'Cơ bản'], ['color', 'Màu'], ['fx', 'Hiệu ứng'], ['anim', 'Hoạt ảnh'], ['trans', 'Chuyển cảnh'], ['mask', 'Mặt nạ & Tách nền']],
  text: [['text', 'Văn bản'], ['basic', 'Cơ bản'], ['anim', 'Hoạt ảnh'], ['fx', 'Hiệu ứng'], ['color', 'Màu'], ['trans', 'Chuyển cảnh']],
  audio: [['audio', 'Âm thanh'], ['voice', 'Đổi giọng'], ['protools', 'Công cụ Pro']],
  adjust: [['color', 'Màu'], ['fx', 'Hiệu ứng'], ['basic', 'Cơ bản'], ['anim', 'Hoạt ảnh']],
};

export class Inspector {
  constructor(el) {
    this.el = el;
    this.tab = {};
    bus.on('selection', () => this.render());
    bus.on('project', (e) => { if (!e?.live) this.render(); });
    bus.on('focus-inspector', () => this.el.scrollTop = 0);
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
    body.append(h('div', { class: 'mascot-card' }, mascot('nghi', 110), h('b', {}, 'Chưa chọn clip nào'), 'Nhấp vào một clip trên timeline hoặc trên khung hình để chỉnh sửa.'));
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
    this.el.append(h('div', { class: 'insp-head' }, h('div', { class: 'insp-title' }, h('span', { class: 'pro-tag' }, 'Dự án'), p.name)), body);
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
    if (clip.type !== 'adjust') {
      b.append(section('Biến đổi',
        this.tslider(clip, 'x', 'Vị trí X', -p.width, p.width),
        this.tslider(clip, 'y', 'Vị trí Y', -p.height, p.height),
        this.tslider(clip, 'scale', 'Tỉ lệ (%)', 1, 500, 1, 100),
        this.tslider(clip, 'rotation', 'Xoay (°)', -360, 360),
        this.tslider(clip, 'opacity', 'Độ mờ đục (%)', 0, 100, 1, 100),
        row('Lật', h('button', { class: 'btn small' + (clip.transform.flipX ? ' primary' : ''), onclick: () => { clip.transform.flipX = !clip.transform.flipX; commit('Lật'); } }, '⇋ Ngang'),
          h('button', { class: 'btn small' + (clip.transform.flipY ? ' primary' : ''), onclick: () => { clip.transform.flipY = !clip.transform.flipY; commit('Lật'); } }, '⇵ Dọc'),
          h('button', { class: 'btn small', title: 'Đặt lại vị trí/tỉ lệ/xoay', onclick: () => { Object.assign(clip.transform, { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }); clip.keyframes = {}; commit('Đặt lại'); } }, '↺ Đặt lại'))));
      this.kfEase(b, clip);
      this.trackSection(b, clip);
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
  }

  /** Bám vật thể: clip phủ đi theo điểm của video bên dưới */
  trackSection(b, clip) {
    if (clip.type === 'audio' || clip.type === 'adjust') return;
    const tgt = findTarget(state.project, clip);
    const st = trackPrefs;
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    const btn = h('button', { class: 'btn block', disabled: !tgt, onclick: async () => {
      btn.disabled = true; bar.style.display = '';
      try { await trackOverlay(clip.id, { size: st.size, onProgress: (p) => { bar.firstChild.style.width = (p * 100).toFixed(1) + '%'; btn.textContent = `⏳ Đang bám… ${Math.round(p * 100)}%`; } }); }
      catch (e) { console.error(e); toast('Bám vật thể thất bại: ' + (e.message || e), 'error'); }
      btn.disabled = false; btn.textContent = '🎯 Bám vật thể'; bar.style.display = 'none';
    } }, '🎯 Bám vật thể');
    b.append(section('Bám vật thể',
      slider({ label: 'Vùng bám (% khung)', min: 4, max: 40, scale: 100, value: st.size, set: (v) => { st.size = v; } }),
      btn, bar,
      h('div', { class: 'hint' }, tgt
        ? 'Đặt tâm clip này lên đúng điểm cần bám trên video (ở khung đầu của clip). “Vùng bám” nên nằm GỌN trong vật, không lấn ra nền (vật có hoa văn/tương phản rõ thì bám tốt nhất). Bấm → clip đi theo suốt đoạn chồng lên video, ghi thành keyframe X/Y (sửa được). Chỉ bám vị trí, không bám xoay/phóng to; vật bị che hoặc ra khỏi khung sẽ mất dấu.'
        : 'Đặt clip này chồng lên một clip video ở track bên dưới để dùng chức năng này.')));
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
        const s = h('select', { title: `Nội suy từ ${k.t.toFixed(2)}s`, style: { fontSize: '11px', padding: '2px' } },
          Object.entries(EASING_LABELS).map(([e, l]) => h('option', { value: e, selected: e === k.e }, `${k.t.toFixed(1)}s · ${l}`)));
        s.addEventListener('change', () => { k.e = s.value; commit('Easing'); });
        return s;
      }))));
    }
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
      const y2v = (y) => 10 ** (1 - (2 * y) / H), v2y = (v) => ((1 - Math.log10(Math.max(0.1, Math.min(10, v)))) * H) / 2;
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
    b.append(section('Âm lượng',
      this.audioVolume(clip),
      slider({ label: 'Mờ vào (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeIn, set: (v) => { clip.fadeIn = v; } }),
      slider({ label: 'Mờ ra (giây)', min: 0, max: Math.min(10, clip.duration / 2), step: 0.1, value: clip.fadeOut, set: (v) => { clip.fadeOut = v; } }),
      check({ label: 'Tắt tiếng', value: clip.muted, set: (v) => { clip.muted = v; } }),
      seg({ label: 'Vai trò', options: { voice: '🎙 Giọng nói', music: '🎵 Nhạc nền', original: 'Âm gốc', sfx: 'Hiệu ứng' }, value: clip.role, set: (v) => { clip.role = v; } }),
      h('div', { class: 'hint' }, 'Vai trò dùng cho tự động giảm nhạc nền khi có giọng nói (Ducking).')));
    if (clip.type === 'audio') this.speedSection(b, clip);
    if (clip.type === 'video') this.proAudio(b, clip);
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
    b.append(section('Chỉnh màu',
      ...ADJUST_KEYS.map((k) => slider({ label: ADJUST_LABELS[k], min: -100, max: 100, value: clip.adjust?.[k] || 0, set: (v) => { clip.adjust[k] = v; } })),
      h('button', { class: 'btn small', onclick: () => { clip.adjust = DEFAULT_ADJUST(); commit('Đặt lại màu'); } }, '↺ Đặt lại màu')));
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
      if (!def.special || def.special === 'lut') box.append(this.fxSlider(clip, fx, def, 'intensity', 'Cường độ (%)', 0, 100, 1, 100));
      for (const p of def.params) {
        if (p.type === 'color') box.append(color({ label: p.label, value: fx.params[p.name] ?? p.def, set: (v) => { fx.params[p.name] = v; } }));
        else box.append(this.fxSlider(clip, fx, def, p.name, p.label, p.min, p.max, p.step || 1, 1));
      }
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
        const s = h('select', { title: `Nội suy từ ${k.t.toFixed(2)}s`, style: { fontSize: '11px', padding: '2px' } },
          Object.entries(EASING_LABELS).map(([e, l]) => h('option', { value: e, selected: e === k.e }, `${k.t.toFixed(1)}s · ${l}`)));
        s.addEventListener('change', () => { k.e = s.value; commit('Easing'); });
        return s;
      }))));
    }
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
    const tile = (id, name) => { const t = h('div', { class: 'tile' + (cur?.type === id ? ' active' : ''), onclick: () => apply(id), title: name }, name); if (id !== 'none') t._pv = ['vanim', id, { slot }, name]; return t; };
    grid.append(h('div', { class: 'grid' }, tile('none', 'Không')));
    for (const [g, list] of clipAnimGroups(slot, { text: false })) grid.append(h('h4', {}, g), h('div', { class: 'grid' }, list.map(([id, name]) => tile(id, name))));
    attachHover(grid);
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
    b.append(sel({ label: 'Chuyển cảnh', options: [['none', 'Không'], ...Object.entries(TRANSITIONS).map(([k, t]) => [k, `${t.icon} ${t.name}`])], value: tr.type, set: (v) => { tr.type = v; tr.params = {}; } }));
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

  tab_mask(b, clip) {
    const m = clip.mask;
    b.append(section('Mặt nạ',
      seg({ label: 'Hình', options: { none: 'Không', rect: '▭', ellipse: '◯', linear: '⎯', band: '☰' }, value: m.type, set: (v) => { m.type = v; } }),
      ...(m.type === 'none' ? [] : [
        slider({ label: 'Tâm X (%)', min: 0, max: 100, scale: 100, value: m.x, set: (v) => { m.x = v; } }),
        slider({ label: 'Tâm Y (%)', min: 0, max: 100, scale: 100, value: m.y, set: (v) => { m.y = v; } }),
        m.type !== 'linear' ? slider({ label: 'Rộng (%)', min: 1, max: 200, scale: 100, value: m.w, set: (v) => { m.w = v; } }) : null,
        m.type !== 'linear' ? slider({ label: 'Cao (%)', min: 1, max: 200, scale: 100, value: m.h, set: (v) => { m.h = v; } }) : null,
        slider({ label: 'Xoay (°)', min: -180, max: 180, value: m.rotation, set: (v) => { m.rotation = v; } }),
        slider({ label: 'Làm mềm (%)', min: 0, max: 50, scale: 100, value: m.feather, set: (v) => { m.feather = v; } }),
        m.type === 'rect' ? slider({ label: 'Bo góc (%)', min: 0, max: 100, scale: 100, value: m.roundness, set: (v) => { m.roundness = v; } }) : null,
        check({ label: 'Đảo ngược', value: m.invert, set: (v) => { m.invert = v; } }),
      ])));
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
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    b.append(ta);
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
