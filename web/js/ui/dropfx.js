// Thả hiệu ứng / bộ lọc / chuyển cảnh / mẫu chữ / nhãn dán (kéo từ bảng bên trái) lên clip, timeline hoặc khung xem trước — giống cách CapCut hoạt động.
import { state, commit, toast, select, bus } from '../core/store.js';
import { findClip, clipEnd } from '../core/model.js';
import { EFFECTS, FILTERS, TRANSITIONS } from '../render/shaders.js';
import { newEffect, addAdjustLayer, addTextClip, addSticker } from '../core/actions.js';
import { dragState } from './thumbtile.js';
import { addOverlayClip } from '../store/overlays.js';
import { prefs } from '../core/prefs.js';
import { lutEffect } from '../store/lutlib.js';
import { addAssetClip } from '../store/assetlib.js';
import { TEXT_FX_PACKS } from '../core/textpresets.js';

export const FX_MIME = 'application/x-mink-fx';
export const isFxDrag = (e) => e.dataTransfer?.types?.includes(FX_MIME);
const NEEDS_CLIP = new Set(['tr']);
const KIND_LABEL = { fx: 'hiệu ứng', filter: 'bộ lọc', tr: 'chuyển cảnh', text: 'chữ', sticker: 'nhãn dán', textanim: 'hoạt ảnh chữ', vanim: 'hoạt ảnh', textfx: 'hiệu ứng chữ', overlay: 'video phủ', lut: 'LUT', asset: 'tài nguyên' };

/** Gợi ý ngắn khi đang kéo qua vùng thả */
export function dropHint(payload, overClip) {
  if (!payload) return '';
  if (['tr', 'textanim', 'vanim', 'textfx'].includes(payload.kind)) return overClip ? `Thả để áp ${KIND_LABEL[payload.kind]} cho clip` : 'Thả lên một clip'
  if (payload.kind === 'tr') return overClip ? 'Thả để áp chuyển cảnh vào đầu clip' : 'Thả lên một clip';
  if (payload.kind === 'text' || payload.kind === 'sticker' || payload.kind === 'overlay' || payload.kind === 'asset') return `Thả để thêm ${KIND_LABEL[payload.kind]} tại đây`;
  return overClip ? `Thả để áp ${KIND_LABEL[payload.kind]} cho clip` : `Thả để tạo lớp ${KIND_LABEL[payload.kind]} 3 giây`;
}

/**
 * Thực hiện thả. target = { clipId?, time? }. Trả về true nếu đã áp dụng.
 * Lên clip: áp trực tiếp cho clip đó. Lên chỗ trống: hiệu ứng / bộ lọc thành "lớp điều chỉnh" 3 giây tại điểm thả; chữ / nhãn dán thêm tại điểm thả.
 */
export function applyDrop(payload, target = {}) {
  if (!payload) return false;
  const time = Math.max(0, target.time ?? state.time);
  const f = target.clipId ? findClip(state.project, target.clipId) : null;
  const clip = f?.clip;
  const visual = clip && clip.type !== 'audio';
  if (f?.track.locked) { toast('Track đang khoá', 'warn'); return false; }
  const { kind, id } = payload;
  if (kind === 'fx') {
    const def = EFFECTS[id]; if (!def) return false;
    if (clip && !visual) { toast('Hiệu ứng hình chỉ áp được cho video, ảnh, chữ', 'warn'); return false; }
    if (visual) { clip.effects.push(newEffect(id, def)); commit('Thêm hiệu ứng'); select(clip.id); toast(`Đã thêm “${def.name}”`, 'ok'); return true; }
    addAdjustLayer({ effect: newEffect(id, def), name: def.icon + ' ' + def.name, start: time });
    return true;
  }
  if (kind === 'filter') {
    const def = FILTERS[id]; if (!def) return false;
    if (clip && (!visual || clip.type === 'text')) { toast('Bộ lọc áp được cho video, ảnh hoặc lớp điều chỉnh', 'warn'); return false; }
    if (clip) { clip.filter = { id, intensity: 1 }; commit('Bộ lọc'); select(clip.id); toast(`Đã áp “${def.name}”`, 'ok'); return true; }
    addAdjustLayer({ filter: { id, intensity: 1 }, name: '🎨 ' + def.name, start: time });
    return true;
  }
  if (kind === 'tr') {
    const def = TRANSITIONS[id]; if (!def) return false;
    if (!visual) { toast('Hãy thả chuyển cảnh lên một clip hình (áp vào đầu clip đó)', 'warn'); return false; }
    clip.transitionIn = { type: id, duration: clip.transitionIn?.duration > 0.1 ? clip.transitionIn.duration : prefs.transDur, params: clip.transitionIn?.type === id ? clip.transitionIn.params || {} : {} };
    commit('Chuyển cảnh'); select(clip.id); state.selTr = clip.id; state.lastTransition = id;
    bus.emit('selection'); bus.emit('insp-open', { tab: 'trans', find: 'Chuyển cảnh' });
    toast(`Đã áp “${def.name}” — kéo hai mép để đổi thời lượng, Delete để xoá`, 'ok');
    return true;
  }
  if (kind === 'textanim' || kind === 'vanim') { // hoạt ảnh: thả lên clip chữ (textanim) hoặc clip hình (vanim)
    const slot = payload.slot || 'animIn';
    if (!clip || (kind === 'textanim' ? clip.type !== 'text' : clip.type === 'text' || clip.type === 'audio')) { toast(kind === 'textanim' ? 'Hãy thả hoạt ảnh chữ lên một clip chữ' : 'Hãy thả hoạt ảnh lên một clip video / ảnh', 'warn'); return false; }
    clip[slot] = slot === 'animLoop' ? { type: id, speed: 1 } : { type: id, duration: Math.min(0.8, Math.max(0.3, clip.duration / 3)), ...(kind === 'textanim' ? { by: 'char' } : {}) };
    commit('Hoạt ảnh'); select(clip.id); toast(`Đã áp “${payload.name}”`, 'ok'); return true;
  }
  if (kind === 'textfx') {
    if (!clip || clip.type !== 'text') { toast('Hãy thả hiệu ứng chữ lên một clip chữ', 'warn'); return false; }
    const fx = TEXT_FX_PACKS[id]; if (!fx) return false;
    Object.assign(clip.style, fx.style); commit('Hiệu ứng chữ'); select(clip.id); toast(`Đã áp “${fx.name}”`, 'ok'); return true;
  }
  if (kind === 'lut') {
    if (clip && (!visual || clip.type === 'text')) { toast('LUT áp được cho video, ảnh hoặc lớp điều chỉnh', 'warn'); return false; }
    lutEffect(id).then((r) => {
      if (!r) return;
      if (clip) { clip.effects.push({ ...r.effect, id: r.effect.id + clip.id }); commit('Áp LUT'); select(clip.id); toast(`Đã áp ${r.name.slice(2)}`, 'ok'); }
      else addAdjustLayer({ effect: r.effect, name: r.name, start: time });
    });
    return true;
  }
  if (kind === 'asset') { addAssetClip(payload.k, id, { start: time }); return true; }
  if (kind === 'overlay') { addOverlayClip(id, { start: time }); return true; }
  if (kind === 'text') { addTextClip(id, { start: time }); return true; }
  if (kind === 'sticker') { addSticker(id, { start: time }); return true; }
  return false;
}

/** Clip hình nằm trên cùng tại thời điểm t (để thả lên khung xem trước) */
export function topVisualClipAt(t) {
  for (const tr of state.project.tracks) {
    if (tr.kind !== 'visual' || tr.hidden) continue;
    for (const c of tr.clips) if (c.type !== 'audio' && t >= c.start && t < clipEnd(c)) return c;
  }
  return null;
}

export { dragState };
