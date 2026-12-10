// Trang chủ kiểu CapCut: “Tạo dự án”, lối tắt tính năng, dự án gần đây (kèm ảnh nhỏ). Dự án gần đây lưu trong IndexedDB (kho 'projects', khoá 'recent:<id>').
import { dbGet, dbPut, dbDel, dbKeys } from '../core/db.js';
import { h, fmtTime } from '../core/util.js';
import { mascot } from './icons.js';
import { startTour, tourDone } from './tour.js';
import { templateGrid } from './tplcards.js';
import { projectDuration } from '../core/model.js';

const MAX_RECENT = 8;
const KEY = (id) => 'recent:' + id;
let ctx = null, el = null;

const clipCount = (p) => p.tracks.reduce((n, t) => n + t.clips.length, 0);

function snapshot() {
  try {
    const src = document.getElementById('preview'); if (!src?.width) return null;
    const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * src.height / src.width) || 180;
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return null; }
}

/** Ghi dự án vào danh sách gần đây (bỏ qua dự án trống) */
export async function saveRecent(project) {
  if (!project?.tracks || !clipCount(project)) return false;
  const thumb = snapshot() || (await dbGet('projects', KEY(project.id)))?.thumb || null;
  await dbPut('projects', KEY(project.id), { project, thumb, modified: Date.now(), clips: clipCount(project), duration: projectDuration(project) });
  // chỉ nạp cả danh sách khi thật sự phải cắt bớt (trước đây mỗi lần tự lưu đều đọc lại mọi dự án gần đây)
  const n = (await dbKeys('projects')).filter((k) => String(k).startsWith('recent:')).length;
  if (n <= MAX_RECENT) return true;
  const all = await listRecent();
  for (const r of all.slice(MAX_RECENT)) await deleteRecent(r.project.id, true);
  return true;
}

// Tự lưu gọi rất dày (0,8 s sau mỗi lần dừng chỉnh); danh sách gần đây (kèm ảnh nhỏ JPEG) chỉ cần cập nhật thưa:
// tối đa một lần / RECENT_EVERY, và ngay khi rời dự án (đổi dự án, mở trang chủ, ẩn / đóng cửa sổ) qua flushRecent().
const RECENT_EVERY = 30000;
let pendingRecent = null, lastRecent = 0, recentTimer = 0;
export function saveRecentSoon(project) {
  pendingRecent = project;
  clearTimeout(recentTimer);
  recentTimer = setTimeout(flushRecent, Math.max(0, lastRecent + RECENT_EVERY - Date.now()));
}
export async function flushRecent() {
  clearTimeout(recentTimer);
  const p = pendingRecent; pendingRecent = null;
  if (!p) return;
  if (await saveRecent(p)) lastRecent = Date.now(); // dự án trống không chiếm lượt 30 s
}

export async function listRecent() {
  const keys = (await dbKeys('projects')).filter((k) => String(k).startsWith('recent:'));
  const rows = (await Promise.all(keys.map((k) => dbGet('projects', k)))).filter((r) => r?.project);
  return rows.sort((a, b) => b.modified - a.modified);
}

/** Xoá khỏi danh sách; dọn các file media không còn dự án nào dùng */
export async function deleteRecent(id, quiet) {
  const rec = await dbGet('projects', KEY(id));
  await dbDel('projects', KEY(id));
  if (!rec) return;
  const others = await listRecent();
  const cur = ctx?.current?.();
  const used = new Set([...others.flatMap((r) => Object.keys(r.project.media)), ...(cur ? Object.keys(cur.media) : [])]);
  for (const mid of Object.keys(rec.project.media)) if (!used.has(mid)) { dbDel('blobs', mid); dbDel('kv', 'peaks:' + mid); }
  if (!quiet) renderHome();
}

const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'vừa xong'; if (s < 3600) return Math.round(s / 60) + ' phút trước'; if (s < 86400) return Math.round(s / 3600) + ' giờ trước';
  return Math.round(s / 86400) + ' ngày trước';
};

/** @param c { replaceProject(p), newProject(), current(), openFile(), templates(), goTab(id), store(), loadSaved(p) } */
export function initHome(c) {
  ctx = c;
  document.querySelector('.brand')?.addEventListener('click', () => openHome());
  document.querySelector('.brand')?.setAttribute('title', 'Trang chủ');
}

export function closeHome() { el?.remove(); el = null; document.body.classList.remove('home-open'); }

export async function openHome() {
  if (el) return;
  await flushRecent();
  el = h('div', { id: 'home', class: 'home' });
  document.body.append(el); document.body.classList.add('home-open');
  await renderHome();
}

async function renderHome() {
  if (!el) return;
  const recents = await listRecent();
  const cur = ctx.current();
  const go = async (fn) => { closeHome(); await fn(); };
  const card = (ic, title, sub, fn) => h('button', { class: 'hm-card', onclick: () => go(fn) }, h('span', { class: 'hm-ic' }, ic), h('b', {}, title), h('span', { class: 'dim small' }, sub));
  const nav = (label, active, fn) => h('button', { class: 'hm-nav' + (active ? ' on' : ''), onclick: fn }, label);
  const continueCard = cur && clipCount(cur) ? h('button', { class: 'hm-proj hm-cont', onclick: () => closeHome() },
    h('div', { class: 'hm-th', style: { backgroundImage: recents.find((r) => r.project.id === cur.id)?.thumb ? `url(${recents.find((r) => r.project.id === cur.id).thumb})` : '' } }, h('span', { class: 'hm-badge' }, 'Đang mở')),
    h('b', {}, cur.name), h('span', { class: 'dim small' }, `${clipCount(cur)} clip · ${fmtTime(projectDuration(cur), cur.fps || 30, false)}`)) : null;
  const projCard = (r) => h('div', { class: 'hm-proj', tabindex: 0, onclick: () => go(async () => { await ctx.replaceProject(structuredClone(r.project)); }) },
    h('div', { class: 'hm-th', style: { backgroundImage: r.thumb ? `url(${r.thumb})` : '' } }, r.thumb ? null : mascot('ngu', 56),
      h('button', { class: 'hm-del', title: 'Xoá khỏi danh sách', onclick: (e) => { e.stopPropagation(); if (confirm(`Xoá “${r.project.name}” khỏi danh sách gần đây? (Không xoá file .mink đã lưu)`)) deleteRecent(r.project.id); } }, '✕')),
    h('b', {}, r.project.name), h('span', { class: 'dim small' }, `${ago(r.modified)} · ${r.clips} clip · ${fmtTime(r.duration, r.project.fps || 30, false)}`));
  const others = recents.filter((r) => !cur || r.project.id !== cur.id);
  el.replaceChildren(
    h('aside', { class: 'hm-side' },
      h('div', { class: 'hm-brand' }, mascot('dau', 36), h('b', {}, 'MinkProCut')),
      nav('🏠  Trang chủ', true, () => {}),
      nav('📑  Mẫu dự án', false, () => go(ctx.templates)),
      nav('🛒  Kho hiệu ứng', false, () => go(ctx.store)),
      nav('📦  Kho tài nguyên (nhạc, video)', false, () => go(() => ctx.goTab('kho'))),
      nav('📂  Mở file dự án', false, () => go(ctx.openFile)),
      h('div', { class: 'grow' }),
      nav('🧭  Hướng dẫn nhanh' + (tourDone() ? '' : '  •'), false, () => { closeHome(); setTimeout(() => startTour(), 250); }),
      cur ? nav('↩  Quay lại dự án đang mở', false, () => closeHome()) : null),
    h('main', { class: 'hm-main' },
      h('button', { class: 'hm-create', onclick: () => go(ctx.newProject) }, h('span', { class: 'hm-plus' }, '+'), h('span', {}, 'Tạo dự án'), h('span', { class: 'hm-mink' }, mascot('mung', 150))),
      h('div', { class: 'hm-cards' },
        card('💬', 'Phụ đề tự động', 'Nhận dạng giọng nói ngay trên máy', () => ctx.goTab('text')),
        card('🎙', 'Giọng đọc AI', 'Văn bản → giọng tiếng Việt', () => ctx.goTab('tts')),
        card('✨', 'Kho hiệu ứng', 'Hiệu ứng, chuyển cảnh, bộ lọc', ctx.store),
        card('🖥', 'Ghi màn hình', 'Ghi màn hình / webcam', () => ctx.goTab('media'))),
      h('h3', { class: 'hm-h' }, 'Mẫu'),
      h('div', { class: 'hm-tpl' }, templateGrid((p, tpl) => go(() => ctx.useTemplate(p, tpl)))),
      h('h3', { class: 'hm-h' }, 'Dự án'),
      h('div', { class: 'hm-grid' }, continueCard, ...others.map(projCard),
        !continueCard && !others.length ? h('div', { class: 'hm-empty' }, mascot('nghi', 90), h('span', { class: 'dim' }, 'Chưa có dự án nào. Bấm “Tạo dự án” để bắt đầu nhé!')) : null)));
}
