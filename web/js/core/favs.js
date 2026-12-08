// Yêu thích (★) và dùng gần đây (🕘) cho các ô hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ. Lưu trên máy này (localStorage).
const KEY = 'mink.favs';
let data = { fav: {}, rec: {} };
try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (d && typeof d === 'object') data = { fav: d.fav || {}, rec: d.rec || {} }; } catch { /* dữ liệu hỏng → bắt đầu lại */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* bỏ qua */ } };

export const MAX_RECENT = 24;
export const getFavs = (tab) => data.fav[tab] || [];
export const getRecent = (tab) => data.rec[tab] || [];
export const isFav = (tab, id) => getFavs(tab).includes(id);

export function toggleFav(tab, id) {
  const l = (data.fav[tab] ||= []);
  const i = l.indexOf(id);
  if (i >= 0) l.splice(i, 1); else l.unshift(id);
  save();
  return i < 0;
}

export function pushRecent(tab, id) {
  const l = (data.rec[tab] ||= []);
  const i = l.indexOf(id);
  if (i >= 0) l.splice(i, 1);
  l.unshift(id);
  if (l.length > MAX_RECENT) l.length = MAX_RECENT;
  save();
}

export function clearRecent(tab) { delete data.rec[tab]; save(); }
