// Mẫu dự án DỰNG SẴN (hiện ở trang chủ và hộp thoại “Mẫu”, mỗi mẫu có ảnh xem trước chuyển động).
// Mỗi mẫu = nền gradient + chữ có hoạt ảnh + nhãn dán + lớp hiệu ứng; KHÔNG chứa video / ảnh của ai: người dùng chỉ việc thả clip của mình
// vào track “Video chính” (nằm giữa chữ và nền) và sửa chữ.
import { createProject, createClip } from '../core/model.js';
import { uid } from '../core/util.js';
import { TEXT_PRESETS } from '../core/textpresets.js';
import { EFFECTS } from '../render/shaders.js';

const IN = (type, duration = 0.7, by = 'char') => ({ type, duration, by });

/** layers: t = 'text' | 'sticker' | 'fx'. x, y = tỉ lệ so với khung (y dương = xuống dưới) */
export const BUILTIN_TEMPLATES = [
  { id: 'intro_kenh', name: 'Intro kênh', desc: 'Tên kênh nảy vào + ánh sáng bokeh', aspect: '16:9', dur: 5, bg: { colors: ['#4c1d95', '#be185d', '#f97316'], angle: 120 },
    layers: [
      { t: 'fx', effect: 'bokeh', start: 0, dur: 5 },
      { t: 'text', preset: 'title', text: 'TÊN KÊNH', y: -0.04, start: 0.2, dur: 4.6, style: { fontSize: 240, color: '#ffffff', strokeColor: '#7c1d6f' }, animIn: IN('tx_pop', 0.9), animLoop: { type: 'tx_glowL', speed: 1 } },
      { t: 'text', preset: 'subtitle', text: 'Đăng ký để không bỏ lỡ video mới', y: 0.17, start: 1.1, dur: 3.9, style: { fontSize: 58, strokeWidth: 0, color: '#fde68a' }, animIn: IN('tx_rise', 0.8) },
      { t: 'sticker', emoji: '🔔', x: 0.33, y: -0.2, start: 1.6, dur: 3.4, size: 0.17 },
    ] },
  { id: 'vlog_doc', name: 'Vlog dọc mở đầu', desc: 'Tiêu đề viết tay cho Reels / TikTok / Shorts', aspect: '9:16', dur: 5, bg: { colors: ['#fb923c', '#f43f5e', '#7c3aed'], angle: 80 },
    layers: [
      { t: 'fx', effect: 'lightleak', start: 0, dur: 5 },
      { t: 'text', preset: 'handwritten', text: 'Vlog\nhôm nay', y: -0.28, start: 0.2, dur: 4.6, style: { fontSize: 190 }, animIn: IN('tx_zoom', 0.8), animLoop: { type: 'tx_swingL', speed: 0.8 } },
      { t: 'text', preset: 'box', text: 'Ngày 01 · Đà Lạt', y: 0.05, start: 1.0, dur: 4, style: { fontSize: 56 }, animIn: IN('tx_slideR', 0.6, 'all') },
      { t: 'sticker', emoji: '🌸', x: -0.28, y: 0.28, start: 1.4, dur: 3.6, size: 0.2 },
      { t: 'sticker', emoji: '✨', x: 0.3, y: -0.45, start: 1.8, dur: 3.2, size: 0.14 },
    ] },
  { id: 'tin_nong', name: 'Bản tin nóng', desc: 'Thanh tiêu đề tin tức + tên khách mời', aspect: '16:9', dur: 6, bg: { colors: ['#0f172a', '#1e3a8a', '#0f172a'], angle: 90 },
    layers: [
      { t: 'fx', effect: 'vhs', start: 0, dur: 6, params: { amount: 25 } },
      { t: 'text', preset: 'news', text: 'TIN NÓNG', x: -0.34, y: 0.26, start: 0.2, dur: 5.8, style: { fontSize: 66 }, animIn: IN('tx_slideR', 0.5, 'all') },
      { t: 'text', preset: 'lowerthird', text: 'Tiêu đề bản tin được cập nhật tại đây', x: 0, y: 0.36, start: 0.6, dur: 5.4, style: { fontSize: 50, align: 'center', bgColor: '#111827' }, animIn: IN('tx_slideR', 0.6, 'all') },
      { t: 'text', preset: 'subtitle', text: 'Phóng viên · Nguyễn Văn A', x: 0, y: -0.4, start: 1.2, dur: 4.8, style: { fontSize: 46, strokeWidth: 0, color: '#bfdbfe' }, animIn: IN('tx_rise', 0.6) },
    ] },
  { id: 'san_pham', name: 'Giới thiệu sản phẩm', desc: 'Khung vuông, giá bán và nhãn “MỚI”', aspect: '1:1', dur: 5, bg: { colors: ['#ecfeff', '#a5f3fc', '#67e8f9'], angle: 135 },
    layers: [
      { t: 'fx', effect: 'glow', start: 0, dur: 5, params: { amount: 30 } },
      { t: 'text', preset: 'title', text: 'SẢN PHẨM MỚI', y: -0.34, start: 0.2, dur: 4.6, style: { fontSize: 120, color: '#0e7490', strokeWidth: 0 }, animIn: IN('tx_elastic', 0.9) },
      { t: 'text', preset: 'box', text: 'Chỉ 199.000đ', y: 0.34, start: 0.9, dur: 4, style: { fontSize: 70, color: '#ffffff', bgColor: '#e11d48' }, animIn: IN('tx_pop', 0.7, 'all'), animLoop: { type: 'tx_pulseL', speed: 1 } },
      { t: 'sticker', emoji: '🆕', x: 0.34, y: -0.15, start: 1.3, dur: 3.7, size: 0.22 },
      { t: 'sticker', emoji: '🔥', x: -0.34, y: 0.12, start: 1.6, dur: 3.4, size: 0.18 },
    ] },
  { id: 'karaoke', name: 'Karaoke / lời bài hát', desc: 'Phụ đề sáng theo từng chữ trên nền tối', aspect: '9:16', dur: 6, bg: { colors: ['#020617', '#312e81', '#4c1d95'], angle: 160 },
    layers: [
      { t: 'fx', effect: 'bokeh', start: 0, dur: 6 },
      { t: 'text', preset: 'tiktok', text: 'Chữ sáng theo\ntừng lời hát', y: 0.0, start: 0.3, dur: 5.5, style: { fontSize: 100 }, animIn: IN('tx_rise', 0.7) },
      { t: 'text', preset: 'subtitle', text: '♪ Tên bài hát · Ca sĩ ♪', y: -0.34, start: 0.6, dur: 5.2, style: { fontSize: 50, strokeWidth: 0, color: '#c4b5fd' }, animIn: IN('tx_zoom', 0.8) },
    ] },
  { id: 'cam_on', name: 'Cảm ơn đã xem', desc: 'Màn kết video: đăng ký, thích, chuông', aspect: '16:9', dur: 5, bg: { colors: ['#1e1b4b', '#7e22ce', '#db2777'], angle: 45 },
    layers: [
      { t: 'fx', effect: 'hearts', start: 0, dur: 5 },
      { t: 'text', preset: 'handwritten', text: 'Cảm ơn đã xem!', y: -0.12, start: 0.2, dur: 4.6, style: { fontSize: 170 }, animIn: IN('tx_bounce', 0.9), animLoop: { type: 'tx_wave', speed: 0.8 } },
      { t: 'text', preset: 'box', text: 'ĐĂNG KÝ · THÍCH · CHIA SẺ', y: 0.2, start: 1.0, dur: 4, style: { fontSize: 54, color: '#ffffff', bgColor: '#dc2626' }, animIn: IN('tx_slideR', 0.6, 'all') },
      { t: 'sticker', emoji: '🔔', x: -0.36, y: 0.3, start: 1.6, dur: 3.4, size: 0.18 },
      { t: 'sticker', emoji: '👍', x: 0.36, y: 0.3, start: 1.9, dur: 3.1, size: 0.18 },
    ] },
  { id: 'dien_anh', name: 'Phim điện ảnh', desc: 'Viền đen phim + tiêu đề thanh lịch', aspect: '16:9', dur: 6, bg: { colors: ['#0c0a09', '#1c1917', '#44403c'], angle: 90 },
    layers: [
      { t: 'fx', effect: 'letterbox', start: 0, dur: 6 },
      { t: 'fx', effect: 'oldfilm', start: 0, dur: 6, params: { amount: 35 } },
      { t: 'text', preset: 'elegant', text: 'Khoảnh Khắc', y: -0.03, start: 0.4, dur: 5.4, style: { fontSize: 150 }, animIn: IN('tx_grow', 1.2) },
      { t: 'text', preset: 'subtitle', text: 'MỘT BỘ PHIM CỦA BẠN', y: 0.14, start: 1.4, dur: 4.4, style: { fontSize: 38, strokeWidth: 0, letterSpacing: 12, color: '#d6d3d1' }, animIn: IN('tx_rise', 0.9) },
    ] },
  { id: 'chuc_mung', name: 'Chúc mừng sinh nhật', desc: 'Nền pastel, pháo giấy và tim bay', aspect: '1:1', dur: 5, bg: { colors: ['#fde68a', '#fbcfe8', '#c4b5fd'], angle: 120 },
    layers: [
      { t: 'fx', effect: 'hearts', start: 0, dur: 5 },
      { t: 'text', preset: 'handwritten', text: 'Happy\nBirthday!', y: -0.08, start: 0.2, dur: 4.6, style: { fontSize: 190, color: '#be185d', shadowBlur: 0 }, animIn: IN('tx_bounce', 0.9), animLoop: { type: 'tx_hop', speed: 0.8 } },
      { t: 'text', preset: 'subtitle', text: 'Chúc bạn một ngày thật vui', y: 0.3, start: 1.2, dur: 3.8, style: { fontSize: 54, color: '#7c3aed', strokeWidth: 0 }, animIn: IN('tx_rise', 0.7) },
      { t: 'sticker', emoji: '🎉', x: -0.34, y: -0.36, start: 0.8, dur: 4.2, size: 0.2 },
      { t: 'sticker', emoji: '🎂', x: 0.34, y: 0.34, start: 1.4, dur: 3.6, size: 0.2 },
    ] },
  { id: 'truoc_sau', name: 'Trước / Sau', desc: 'Hai ô video / ảnh cạnh nhau — bấm ô để thay nội dung của bạn', aspect: '16:9', dur: 6, bg: { colors: ['#0f172a', '#312e81', '#0f172a'], angle: 100 },
    layers: [
      { t: 'slot', label: 'TRƯỚC', x: -0.25, y: 0.04, w: 0.46, h: 0.7, round: 0.06, start: 0, dur: 6 },
      { t: 'slot', label: 'SAU', x: 0.25, y: 0.04, w: 0.46, h: 0.7, round: 0.06, start: 0, dur: 6 },
      { t: 'text', preset: 'title', text: 'TRƯỚC', x: -0.25, y: -0.36, start: 0.2, dur: 5.6, style: { fontSize: 74, color: '#fca5a5', strokeWidth: 0 }, animIn: IN('tx_slideR', 0.6, 'all') },
      { t: 'text', preset: 'title', text: 'SAU', x: 0.25, y: -0.36, start: 0.5, dur: 5.3, style: { fontSize: 74, color: '#86efac', strokeWidth: 0 }, animIn: IN('tx_slideR', 0.6, 'all') },
    ] },
  { id: 'phan_ung', name: 'Phản ứng (hình trong hình)', desc: 'Video chính phía trên + ô tròn gương mặt của bạn', aspect: '9:16', dur: 6, bg: { colors: ['#111827', '#7c3aed', '#be185d'], angle: 160 },
    layers: [
      { t: 'slot', label: 'Video chính', x: 0, y: -0.14, w: 0.94, h: 0.52, round: 0.05, start: 0, dur: 6 },
      { t: 'slot', label: 'Bạn', shape: 'ellipse', x: 0.24, y: 0.3, w: 0.42, h: 0.236, start: 0, dur: 6 },
      { t: 'text', preset: 'box', text: 'PHẢN ỨNG', x: -0.2, y: 0.3, start: 0.3, dur: 5.5, style: { fontSize: 70 }, animIn: IN('tx_slideR', 0.6, 'all') },
    ] },
];

/** Vẽ nền gradient của mẫu ra canvas */
export function drawBackground(tpl, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); const a = (tpl.bg.angle * Math.PI) / 180, r = Math.hypot(w, h) / 2;
  const gr = g.createLinearGradient(w / 2 - Math.cos(a) * r, h / 2 - Math.sin(a) * r, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
  tpl.bg.colors.forEach((col, i) => gr.addColorStop(i / (tpl.bg.colors.length - 1), col));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  return c;
}

/** Có bao nhiêu ô nội dung (slot) trong mẫu */
export const slotLayers = (tpl) => tpl.layers.filter((L) => L.t === 'slot');

/** Ảnh giữ chỗ cho một ô nội dung: kích thước bằng khung dự án; phần nhìn thấy là hình chữ nhật (hoặc elip) của ô sau khi phóng. */
export function drawSlot(L, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const sc = Math.max(L.w, L.h);
  const vw = (L.w / sc) * w, vh = (L.h / sc) * h; // vùng nhìn thấy trong ảnh giữ chỗ
  g.fillStyle = '#1f2937'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = Math.max(2, h / 120);
  for (let i = -h; i < w + h; i += Math.max(24, h / 14)) { g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
  const cx = w / 2, cy = h / 2, m = Math.min(vw, vh);
  g.setLineDash([m / 22, m / 30]); g.lineWidth = Math.max(3, m / 90); g.strokeStyle = 'rgba(196,181,253,0.9)';
  if (L.shape === 'ellipse') { g.beginPath(); g.ellipse(cx, cy, vw / 2 * 0.94, vh / 2 * 0.94, 0, 0, Math.PI * 2); g.stroke(); }
  else g.strokeRect(cx - vw / 2 + m * 0.05, cy - vh / 2 + m * 0.05, vw - m * 0.1, vh - m * 0.1);
  g.setLineDash([]);
  g.fillStyle = '#ddd6fe'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${Math.round(m * 0.26)}px sans-serif`; g.fillText('+', cx, cy - m * 0.1);
  g.font = `600 ${Math.round(m * 0.085)}px sans-serif`; g.fillText(L.label || 'Thả nội dung của bạn', cx, cy + m * 0.12);
  g.font = `${Math.round(m * 0.055)}px sans-serif`; g.fillStyle = '#a5b4fc'; g.fillText('bấm → chọn video / ảnh', cx, cy + m * 0.22);
  return c;
}

const fxOf = (type, params = {}) => {
  const d = EFFECTS[type]; const p = {};
  for (const q of d?.params || []) p[q.name] = q.def;
  return { id: uid('fx'), type, enabled: true, intensity: 1, params: { ...p, ...params } };
};

/**
 * Dựng dự án từ mẫu. bgMediaId: id media nền (đã nằm trong runtime hoặc sẽ được thêm vào p.media bởi người gọi).
 * Thứ tự track (trên → dưới): Hiệu ứng · Chữ · Nhãn dán · Video chính (trống, để người dùng thả clip) · Nền · Âm thanh
 */
export function buildTemplate(tpl, bgMediaId, slotMediaIds = []) {
  const p = createProject({ aspect: tpl.aspect, name: tpl.name });
  const { width: W, height: H } = p;
  const sc = Math.min(W, H) / 1080;
  const mk = (name, kind = 'visual') => ({ id: uid('trk'), kind, name, muted: false, hidden: false, locked: false, clips: [] });
  const tMain = mk('Video chính'), tBg = mk('Nền');
  const groups = { fx: [], text: [], stk: [], slot: [] }, names = { fx: 'Hiệu ứng', text: 'Chữ', stk: 'Nhãn dán', slot: 'Ô nội dung' };
  let slotNo = 0;
  // mỗi track chỉ có một clip tại một thời điểm → clip chồng thời gian được xếp sang track kế
  const place = (g, clip) => {
    let tr = groups[g].find((t) => t.clips.every((c) => clip.start >= c.start + c.duration - 1e-6 || clip.start + clip.duration <= c.start + 1e-6));
    if (!tr) { tr = mk(groups[g].length ? `${names[g]} ${groups[g].length + 1}` : names[g]); groups[g].push(tr); }
    tr.clips.push(clip);
  };
  const audio = p.tracks.find((t) => t.kind === 'audio');
  const bg = createClip('image', { mediaId: bgMediaId, name: 'Nền' }); bg.start = 0; bg.duration = tpl.dur; bg.fit = 'cover';
  tBg.clips.push(bg);
  for (const L of tpl.layers) {
    if (L.t === 'fx') {
      const c = createClip('adjust', { duration: L.dur ?? tpl.dur, name: EFFECTS[L.effect]?.name || 'Hiệu ứng' }); c.start = L.start ?? 0;
      c.effects.push(fxOf(L.effect, L.params)); place('fx', c);
    } else if (L.t === 'text') {
      const pr = TEXT_PRESETS[L.preset] || TEXT_PRESETS.subtitle;
      const c = createClip('text', { text: L.text ?? pr.text, style: { ...structuredClone(pr.style), ...(L.style || {}) }, duration: L.dur, name: pr.name });
      c.start = L.start ?? 0; c.style.fontSize = Math.round((L.style?.fontSize ?? pr.style.fontSize ?? 80) * sc);
      c.transform.x = (L.x ?? pr.x ?? 0) * W; c.transform.y = (L.y ?? pr.y ?? 0) * H;
      if (L.animIn) c.animIn = { ...L.animIn }; if (L.animLoop) c.animLoop = { ...L.animLoop };
      place('text', c);
    } else if (L.t === 'sticker') {
      const c = createClip('text', { text: L.emoji, duration: L.dur, name: 'Nhãn dán ' + L.emoji, style: { fontSize: Math.round(Math.min(W, H) * (L.size ?? 0.2)), bold: false, strokeWidth: 0 } });
      c.sticker = true; c.start = L.start ?? 0; c.transform.x = (L.x ?? 0) * W; c.transform.y = (L.y ?? 0) * H;
      c.animIn = { type: 'pop', duration: 0.45 }; c.animLoop = { type: 'float', speed: 1 };
      place('stk', c);
    } else if (L.t === 'slot') {
      // ô nội dung: ảnh giữ chỗ cỡ khung + mặt nạ hình chữ nhật / elip; clip được phóng để vừa ô. Thay clip (giữ mặt nạ, vị trí) = điền ô.
      const sc = Math.max(L.w, L.h);
      const c = createClip('image', { mediaId: slotMediaIds[slotNo++] || bgMediaId, name: `Ô: ${L.label || 'nội dung'}` });
      c.start = L.start ?? 0; c.duration = L.dur ?? tpl.dur; c.fit = 'cover';
      c.transform.scale = sc; c.transform.x = (L.x ?? 0) * W; c.transform.y = (L.y ?? 0) * H;
      Object.assign(c.mask, { type: L.shape === 'ellipse' ? 'ellipse' : 'rect', x: 0.5, y: 0.5, w: L.w / sc, h: L.h / sc, roundness: L.round ?? 0, feather: 0.004 });
      c.slot = { label: L.label || '' };
      place('slot', c);
    }
  }
  p.tracks = [...groups.slot, ...groups.fx, ...groups.text, ...groups.stk, tMain, tBg, audio];
  tMain.keep = true;
  return p;
}

/** Dự án thật từ mẫu: tạo ảnh nền gradient, lưu blob; trả về { project, bgBlob, mediaId } cho người gọi ghi vào DB */
export async function instantiateBuiltin(tpl) {
  const { dbPut } = await import('../core/db.js');
  const w = 1280, h = Math.round(1280 * ({ '16:9': 9 / 16, '9:16': 16 / 9, '1:1': 1 }[tpl.aspect] || 9 / 16));
  const canvas = drawBackground(tpl, w, h);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const id = uid('med');
  await dbPut('blobs', id, blob);
  const slotIds = [];
  const extra = {};
  for (const L of slotLayers(tpl)) {
    const sb = await new Promise((r) => drawSlot(L, w, h).toBlob(r, 'image/png'));
    const sid = uid('med'); await dbPut('blobs', sid, sb); slotIds.push(sid);
    extra[sid] = { id: sid, type: 'image', name: 'Ô: ' + (L.label || 'nội dung'), generated: 'color', size: sb.size, mime: 'image/png', width: w, height: h, duration: Infinity };
  }
  const p = buildTemplate(tpl, id, slotIds);
  p.media[id] = { id, type: 'image', name: 'Nền ' + tpl.name, generated: 'color', size: blob.size, mime: 'image/png', width: w, height: h, duration: Infinity };
  Object.assign(p.media, extra);
  return p;
}
