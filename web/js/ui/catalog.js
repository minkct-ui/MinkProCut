// Bộ chọn danh mục dùng chung cho các tab hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ:
// ô tìm kiếm + thanh nhóm (chip) + lưới. Nhớ nhóm và từ khoá đã chọn cho mỗi tab.
import { h } from '../core/util.js';
import { attachHover, setSampleImage } from './hoverpreview.js';
import { storeDialog } from './storeui.js';
import { getFavs, getRecent, isFav, toggleFav, pushRecent } from '../core/favs.js';

const FAV = '★ Yêu thích', REC = '🕘 Gần đây';

const memory = new Map(); // tabId -> { cat, q }

const norm = (s) => String(s).toLocaleLowerCase('vi').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/**
 * @param {HTMLElement} el   nơi gắn giao diện
 * @param {object} o
 *   id        định danh tab (để nhớ lựa chọn)
 *   entries   [[id, def]]; def.name dùng để tìm
 *   catOf     (id, def) => tên nhóm
 *   cats      thứ tự các nhóm; có thể thêm nhóm ảo qua `virtual`
 *   virtual   { 'Phổ biến': [id, …] }  nhóm ảo (một mục có thể thuộc nhiều nhóm)
 *   tile      (id, def) => HTMLElement
 *   count     hiện số lượng ở chip
 */
/** Nút đổi / đặt lại ảnh mẫu dùng cho mọi ảnh minh họa */
function sampleBtns() {
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const refresh = () => document.querySelector('#sidetabs button.active')?.click();
  pick.addEventListener('change', async () => { const f = pick.files[0]; if (f) { await setSampleImage(f); refresh(); } pick.value = ''; });
  return h('div', { class: 'cat-sample' }, pick,
    h('button', { class: 'ibtn', title: 'Kho hiệu ứng: bật / tắt gói, nhập gói của bạn', onclick: () => storeDialog() }, '🛒'),
    h('button', { class: 'ibtn', title: 'Đổi ảnh mẫu minh họa (dùng ảnh người / cảnh của bạn để xem hiệu ứng rõ hơn)', onclick: () => pick.click() }, '🖼'),
    h('button', { class: 'ibtn', title: 'Dùng lại ảnh mẫu mặc định (linh vật Mink)', onclick: async () => { await setSampleImage(null); refresh(); } }, '↺'));
}

export function catalog(el, o) {
  const mem = memory.get(o.id) || { cat: o.defaultCat || 'Tất cả', q: '' };
  memory.set(o.id, mem);
  const byId = new Map(o.entries);
  const members = (cat) => {
    if (cat === 'Tất cả') return o.entries;
    if (cat === FAV || cat === REC) return (cat === FAV ? getFavs(o.id) : getRecent(o.id)).filter((id) => byId.has(id)).map((id) => [id, byId.get(id)]);
    if (o.virtual?.[cat]) return o.virtual[cat].filter((id) => byId.has(id)).map((id) => [id, byId.get(id)]);
    return o.entries.filter(([id, d]) => o.catOf(id, d) === cat);
  };
  const allCats = ['Tất cả', FAV, REC, ...Object.keys(o.virtual || {}), ...o.cats.filter((c) => !o.virtual?.[c])].filter((c, i, a) => a.indexOf(c) === i && (c === 'Tất cả' || c === FAV || c === REC || members(c).length));

  const input = h('input', { type: 'search', class: 'cat-search', placeholder: o.placeholder || 'Tìm…', value: mem.q, spellcheck: 'false' });
  const chips = h('div', { class: 'cat-side' });
  const res = h('div', { class: 'cat-results' });

  const drawChips = () => {
    chips.replaceChildren(...allCats.map((c) => h('button', { class: 'catbtn' + (c === mem.cat ? ' on' : ''), title: c, onclick: () => { mem.cat = c; drawChips(); drawResults(); res.scrollTop = 0; } }, c)));
  };
  const mk = (id, d) => {
    const t = o.tile(id, d);
    if (o.preview) t._pv = o.preview(id, d);
    if (t.classList?.contains('thumbtile')) {
      // ★ đánh dấu yêu thích; dùng (nhấp hoặc kéo thả) thì vào “Gần đây”
      const star = h('button', { class: 'fav' + (isFav(o.id, id) ? ' on' : ''), title: 'Yêu thích (lưu vào nhóm “★ Yêu thích”)', 'aria-label': 'Yêu thích' }, isFav(o.id, id) ? '★' : '☆');
      star.addEventListener('click', (e) => {
        e.stopPropagation();
        const on = toggleFav(o.id, id);
        star.classList.toggle('on', on); star.textContent = on ? '★' : '☆';
        if (mem.cat === FAV) drawResults();
      });
      t.append(star);
      t.addEventListener('click', () => pushRecent(o.id, id));
      t.addEventListener('dragend', (e) => { if (e.dataTransfer?.dropEffect && e.dataTransfer.dropEffect !== 'none') pushRecent(o.id, id); });
    }
    return t;
  };
  const drawResults = () => {
    const q = norm(mem.q.trim());
    res.replaceChildren();
    const list = (mem.cat === 'Tất cả' ? o.entries : members(mem.cat)).filter(([id, d]) => !q || norm(d.name).includes(q) || norm(id).includes(q));
    if (!list.length) { res.append(h('div', { class: 'hint' }, mem.cat === FAV ? 'Chưa có mục yêu thích — rê chuột lên một ô rồi bấm ☆ ở góc.' : mem.cat === REC ? 'Chưa dùng mục nào — các mục bạn đã nhấp hoặc kéo thả sẽ hiện ở đây.' : 'Không tìm thấy kết quả phù hợp.')); return; }
    if (mem.cat === 'Tất cả' && !q) { // nhóm theo danh mục
      for (const c of allCats.filter((x) => x !== 'Tất cả')) {
        const ms = members(c); if (!ms.length) continue;
        res.append(h('h4', {}, `${c} `, h('span', { class: 'dim' }, `(${ms.length})`)), h('div', { class: 'grid' }, ms.map(([id, d]) => mk(id, d))));
      }
    } else res.append(h('div', { class: 'grid' }, list.map(([id, d]) => mk(id, d))));
  };
  input.addEventListener('input', () => { mem.q = input.value; drawResults(); });
  input.addEventListener('keydown', (e) => e.stopPropagation()); // không kích hoạt phím tắt của trình biên tập
  if (o.preview) attachHover(res);
  // Bố cục kiểu CapCut: cột danh mục dọc bên trái, ô tìm kiếm + lưới bên phải
  el.classList.add('has-cat');
  el.append(h('div', { class: 'cat-wrap' }, chips, h('div', { class: 'cat-main' }, h('div', { class: 'cat-head' }, input, o.sample === false ? null : sampleBtns()), res)));
  drawChips(); drawResults();
}
