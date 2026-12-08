// "Hướng dẫn nhanh" kiểu CapCut: làm mờ màn hình, khoét sáng từng vùng và giải thích đúng thao tác ở vùng đó (nhập → timeline → cắt → chữ/hiệu ứng → màu → xuất).
import { h } from '../core/util.js';

export const TOUR_STEPS = [
  { sel: '#sidetabs', title: '1 · Nhập media & mọi công cụ', text: 'Cột trái là các tab: Media, Âm thanh, Chữ, Nhãn dán, Hiệu ứng, Chuyển cảnh, Bộ lọc… Vào Media bấm “Nhập” hoặc kéo thả file video / ảnh / nhạc vào cửa sổ.' },
  { sel: '#panel', title: '2 · Kéo thả như CapCut', text: 'Ô hiệu ứng, bộ lọc, chuyển cảnh, chữ, nhãn dán, video phủ và LUT đều KÉO THẢ được lên clip, lên timeline hoặc lên khung xem trước. Rê chuột lên ô để xem thử chuyển động.' },
  { sel: '#timeline', title: '3 · Timeline', text: 'Nhấp một clip để chọn, kéo để di chuyển, kéo mép để cắt ngắn. Track trên cùng nằm trên cùng. Giữ Ctrl + lăn chuột để phóng to / thu nhỏ, Shift+Z để vừa khung.' },
  { sel: '#tSkim', title: '4 · Trục xem trước (skimming)', text: 'Rê chuột trên timeline để lướt xem khung hình mà không đổi vị trí đầu phát — y hệt CapCut. Bật / tắt bằng nút này hoặc phím S (như CapCut).' },
  { sel: '#tSplit', title: '5 · Cắt nhanh', text: 'Đặt đầu phát rồi bấm S để tách. Q = xoá phần bên trái đầu phát (dồn khít lại), W = xoá phần bên phải. Ctrl+C rồi Ctrl+Alt+V để dán riêng thuộc tính (hiệu ứng, màu, hoạt ảnh) sang clip khác.' },
  { sel: '#inspector', title: '6 · Chi tiết clip', text: 'Chọn clip để chỉnh ở đây: Hình ảnh, Hoạt ảnh, Màu (có nút ✨ Tự động chỉnh màu), Hiệu ứng, Tốc độ, Âm thanh. Bấm biểu tượng ◆ cạnh thanh trượt để tạo keyframe.' },
  { sel: '.viewer', alt: '#stage', title: '7 · Khung xem trước', text: 'Kéo clip trực tiếp trên khung để dời / xoay / phóng. Thả hiệu ứng lên đây để tạo lớp hiệu ứng. Dùng Space để phát / dừng, ← → để nhích từng khung.' },
  { sel: '#btnExport', title: '8 · Xuất video', text: 'Chọn độ phân giải, fps, H.264 / HEVC / AV1 rồi xuất MP4 hoặc WebM — không watermark. Lưu dự án (.mink) để làm tiếp lần sau; Trang chủ cũng giữ dự án gần đây.' },
  { sel: '#btnHelp', title: '9 · Phím tắt & trợ giúp', text: 'Mọi phím tắt xem và đổi được ở đây. Muốn xem lại hướng dẫn này: Trợ giúp → “Hướng dẫn nhanh”, hoặc nút ở Trang chủ.' },
];

let cur = null;
export function endTour() { cur?.(); cur = null; }
export function tourDone() { try { return localStorage.getItem('mink:tour') === '1'; } catch { return false; } }

export function startTour(steps = TOUR_STEPS) {
  endTour();
  const veil = h('div', { class: 'tour-veil' }), hole = h('div', { class: 'tour-hole' });
  const title = h('b', { class: 'tour-title' }), text = h('div', { class: 'tour-text' }), count = h('span', { class: 'dim small' });
  const back = h('button', { class: 'btn small', onclick: () => go(i - 1) }, '‹ Trước');
  const next = h('button', { class: 'btn small primary', onclick: () => (i >= steps.length - 1 ? finish() : go(i + 1)) }, 'Tiếp ›');
  const skip = h('button', { class: 'btn small ghost', onclick: () => finish() }, 'Bỏ qua');
  const card = h('div', { class: 'tour-card', role: 'dialog', 'aria-label': 'Hướng dẫn nhanh' }, title, text, h('div', { class: 'tour-foot' }, count, h('span', { class: 'grow' }), skip, back, next));
  document.body.append(veil, hole, card);
  let i = 0;
  const target = (s) => document.querySelector(s.sel) || (s.alt && document.querySelector(s.alt)) || null;
  const place = () => {
    const s = steps[i], el = target(s);
    title.textContent = s.title; text.textContent = s.text; count.textContent = `${i + 1} / ${steps.length}`;
    back.disabled = i === 0; next.textContent = i >= steps.length - 1 ? 'Xong ✓' : 'Tiếp ›';
    const vw = innerWidth, vh = innerHeight;
    let r = el?.getBoundingClientRect();
    if (r && (r.width < 4 || r.height < 4)) r = null;
    if (r) { const pad = 6; hole.style.cssText = `display:block;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`; veil.style.display = 'none'; }
    else { hole.style.display = 'none'; veil.style.display = 'block'; }
    const cw = Math.min(340, vw - 24), ch = card.offsetHeight || 170;
    let x = 12, y = 12;
    if (r) { // đặt thẻ ở phía có nhiều chỗ hơn
      const right = vw - r.right, left = r.left, below = vh - r.bottom, above = r.top;
      if (below >= ch + 20) { x = r.left; y = r.bottom + 14; } else if (above >= ch + 20) { x = r.left; y = r.top - ch - 14; }
      else if (right >= cw + 20) { x = r.right + 14; y = Math.max(12, r.top); } else if (left >= cw + 20) { x = r.left - cw - 14; y = Math.max(12, r.top); }
      else { x = (vw - cw) / 2; y = (vh - ch) / 2; }
    } else { x = (vw - cw) / 2; y = (vh - ch) / 2; }
    card.style.width = cw + 'px';
    card.style.left = Math.max(12, Math.min(vw - cw - 12, x)) + 'px'; card.style.top = Math.max(12, Math.min(vh - ch - 12, y)) + 'px';
  };
  const go = (n) => { i = Math.max(0, Math.min(steps.length - 1, n)); place(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); i >= steps.length - 1 ? finish() : go(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(i - 1); }
  };
  const onResize = () => place();
  document.addEventListener('keydown', onKey, true); addEventListener('resize', onResize);
  const finish = () => { try { localStorage.setItem('mink:tour', '1'); } catch { /* bỏ qua */ } endTour(); };
  cur = () => { document.removeEventListener('keydown', onKey, true); removeEventListener('resize', onResize); veil.remove(); hole.remove(); card.remove(); };
  place(); requestAnimationFrame(place);
}
