// Khởi động MinkProCut
import { state, bus, commit, undo, redo, canUndo, canRedo, loadProject, select, toast, rootProject, scopeTrail, liveMediaMaps } from './core/store.js';
import { createProject, migrateProject, projectDuration, ASPECTS } from './core/model.js';
import { dbGet, dbPut } from './core/db.js';
import { $, h, fmtTime } from './core/util.js';
import { mergeCaptions } from './core/captions.js';
import { saveBlob, isDesktop, openProjectSource } from './core/native.js';
import { importFiles, restoreMedia, runtime, unloadMedia, releaseAudio } from './media/library.js';
import { requestProxy, restoreProxies, proxyWorthy, removeProxy } from './media/proxy.js';
import {
  splitAtPlayhead, trimToPlayhead, pasteAttributes, deleteSelection, duplicateSelection, copySelection, paste, detachAudio, freezeFrame, addMarker,
  setInOut, selectAll, changeAspect, addMediaClip, groupSelection, ungroupSelection, makeCompound, breakCompound, setTool, toggleMainMagnet, toggleLink, enterCompound, exitCompound, toggleCompoundEdit, syncByAudio,
  cutSelection, toggleClipOff, toggleLockTrack, splitAllTracks, nudgeVolume, jumpCut, jumpMarker, addColorMarker, rangeFromSelection,
} from './core/actions.js';
import { joinSelection, closeGaps, removeRange, smoothAudioJoins, appendUnusedMedia } from './core/joincut.js';
import { audioToolDialog } from './ui/audiotool.js';
import { openCutMenu } from './ui/cutmenu.js';
import { multicamDialog } from './ui/multicam.js';
import { packProject, unpackProject, resolveBlob } from './core/projectfile.js';
import { matchAction } from './ui/shortcuts.js';
import { adoptFont, restoreFonts } from './media/fonts.js';
import { player } from './engine/playback.js';
import { Preview } from './ui/preview.js';
import { Timeline } from './ui/timeline.js';
import { Inspector } from './ui/inspector.js';
import { Panels, importSRTFile, TABS } from './ui/panels.js';
import { prefs } from './core/prefs.js';
import { exportDialog, globalSettingsDialog, settingsDialog, helpDialog, appearanceDialog, templatesDialog } from './ui/dialogs.js';
import { applyTheme } from './ui/theme.js';
import { initStore } from './store/store.js';
import { initHome, openHome, closeHome, saveRecent, saveRecentSoon, flushRecent } from './ui/home.js';
import { storeDialog } from './ui/storeui.js';
import { hydrateIcons, icon, mascot } from './ui/icons.js';
import { perf, setPerf, applyPerf, stats, memoryMB } from './core/perf.js';

applyTheme();
applyPerf();
hydrateIcons();

// ---------- Thông báo ----------
bus.on('toast', ({ msg, type, ms }) => {
  const pose = type === 'error' ? 'loi' : type === 'ok' ? 'mung' : null;
  const el = h('div', { class: `toast ${type}` }, pose ? mascot(pose, 34) : null, h('span', {}, msg));
  $('#toasts').append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 300); }, ms);
});
// Lỗi bất ngờ: ghi lại + báo nhẹ nhàng, không làm sập ứng dụng (dự án vẫn được tự lưu)
let lastErrToast = 0;
const reportError = (err) => {
  console.error(err);
  const msg = String(err?.message || err || '');
  if (!msg || /ResizeObserver|AbortError|Đã huỷ/.test(msg)) return;
  if (performance.now() - lastErrToast < 8000) return;
  lastErrToast = performance.now();
  toast('Có lỗi nhỏ đã được xử lý: ' + msg.slice(0, 120), 'warn', 5000);
};
addEventListener('error', (e) => reportError(e.error || e.message));
addEventListener('unhandledrejection', (e) => { e.preventDefault(); reportError(e.reason); });

// ---------- Thành phần giao diện ----------
let preview;
try { preview = new Preview(); }
catch (e) { toast('Trình duyệt không hỗ trợ WebGL2 – hãy dùng Chrome/Edge/Firefox mới nhất', 'error', 15000); throw e; }
const timeline = new Timeline($('#timeline'));
new Inspector($('#inspector'));
const panels = new Panels($('#sidetabs'), $('#panel'));
window.__mink = { state, preview, player, timeline, panels, commit, select };

// ---------- Thanh trên ----------
const aspectSel = $('#aspectSel');
for (const k of Object.keys(ASPECTS)) aspectSel.append(h('option', { value: k }, `${k} · ${ASPECTS[k].join('×')}`));
aspectSel.append(h('option', { value: 'custom' }, 'Tuỳ chỉnh…'));
aspectSel.addEventListener('change', () => {
  if (aspectSel.value === 'custom') { settingsDialog(); return syncTop(); }
  const [w, hh] = ASPECTS[aspectSel.value];
  changeAspect(w, hh);
});
const projName = $('#projName');
projName.addEventListener('change', () => { rootProject().name = projName.value.trim() || 'Dự án mới'; state.project.name = projName.value.trim() || 'Dự án mới'; commit('Đổi tên'); });
projName.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') projName.blur(); });

function syncTop() {
  const p = state.project;
  projName.value = p.name;
  const k = Object.entries(ASPECTS).find(([, [w, hh]]) => w === p.width && hh === p.height)?.[0];
  if (!k && ![...aspectSel.options].some((o) => o.value === 'cur')) aspectSel.append(h('option', { value: 'cur' }, `${p.width}×${p.height}`));
  aspectSel.value = k || 'cur';
  $('#tcDur').textContent = fmtTime(projectDuration(p), p.fps);
  $('#btnUndo').disabled = !canUndo();
  $('#btnRedo').disabled = !canRedo();
  document.title = `${p.name} – MinkProCut`;
}
bus.on('project', (e) => { if (!e?.live) syncTop(); });
bus.on('history', syncTop);

$('#btnUndo').onclick = () => undo();
$('#btnRedo').onclick = () => redo();
$('#btnExport').onclick = () => exportDialog();
$('#btnSettings').onclick = () => settingsDialog();
$('#btnHelp').onclick = () => helpDialog();
$('#btnGlobal').onclick = () => globalSettingsDialog();
$('#tSnap').classList.toggle('on', prefs.snap); $('#tSkim').classList.toggle('on', prefs.skim);
$('#qualitySel').value = String(prefs.quality);
$('#btnTheme').onclick = () => appearanceDialog();
/** Thay dự án đang mở bằng dự án p: dọn media / âm thanh / proxy của dự án cũ */
async function replaceProject(p) {
  await flushRecent(); // dự án cũ vào danh sách gần đây với trạng thái mới nhất
  for (const id of [...runtime.keys()]) { removeProxy(id); unloadMedia(id, 'keep'); }
  releaseAudio();
  preview.comp.trim();
  await restoreMedia(p);
  loadProject(p);
  player.seek(0);
  timeline.fit?.();
  bus.emit('media');
}
const newAspect = () => (prefs.newAspect !== 'auto' && prefs.newAspect in ASPECTS ? prefs.newAspect : aspectSel.value in ASPECTS ? aspectSel.value : '16:9');
$('#btnNew').onclick = async () => {
  if (!confirm('Tạo dự án mới? Dự án hiện tại sẽ bị thay thế (hãy “Lưu file” trước nếu cần).')) return;
  await replaceProject(createProject({ aspect: newAspect() }));
};
$('#btnTemplates').onclick = () => templatesDialog(replaceProject);
initHome({
  replaceProject: async (p) => { migrateProject(p); await replaceProject(p); },
  newProject: () => replaceProject(createProject({ aspect: newAspect() })),
  current: () => state.project,
  openFile: () => $('#projInput').click(),
  templates: () => templatesDialog(replaceProject),
  useTemplate: async (p, tpl) => { await replaceProject(p); toast(`Đã tạo dự án từ mẫu “${tpl.name}” — ${tpl.layers.some((L) => L.t === 'slot') ? 'chọn từng “Ô nội dung” trên timeline rồi dùng mục “Thay clip” để điền video / ảnh của bạn' : 'thả clip của bạn vào track “Video chính”'}, sửa chữ ở khung xem trước`, 'ok', 6500); },
  store: () => storeDialog(),
  goTab: (id) => panels.show(id),
});
$('#btnOpen').onclick = () => $('#projInput').click();
$('#btnSave').onclick = async () => {
  toast('Đang đóng gói dự án…');
  const root = rootProject(); // đang sửa bên trong clip lồng vẫn lưu cả dự án
  const blob = await packProject(root);
  const r = await saveBlob(blob, root.name, 'mink');
  if (r) toast(`Đã lưu ${r.name} · ${(blob.size / 1048576).toFixed(1)} MB (dự án + media)`, 'ok');
};
$('#projInput').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) openProjectFile(f);
});
async function openProjectFile(f) {
  try {
    const { project, blobs, fonts = [] } = await unpackProject(f);
    for (const ft of fonts) await adoptFont(ft.name, await (await resolveBlob(ft.blob)).arrayBuffer());
    for (const [id, b] of Object.entries(blobs)) { runtime.delete(id); await dbPut('blobs', id, await resolveBlob(b)); } // từng media một: RAM chỉ cỡ một khúc
    migrateProject(project);
    await flushRecent();
    await restoreMedia(project);
    await restoreProxies(project);
    loadProject(project);
    player.seek(0);
    timeline.fit();
    toast(`Đã mở “${project.name}”`, 'ok');
  } catch (err) { console.error(err); toast('Không mở được file dự án: ' + err.message, 'error'); }
}

// Bản Windows: mở file .mink khi nhấp đúp (lúc khởi động hoặc khi ứng dụng đang chạy)
async function openProjectPath(path) {
  try {
    await openProjectFile(await openProjectSource(path)); // đọc theo khúc, không nạp cả file .mink vào RAM
  } catch (e) { toast('Không mở được file dự án: ' + (e.message || e), 'error'); }
}
if (isDesktop()) {
  document.documentElement.dataset.desktop = '1';
  window.__TAURI__.event.listen('open-file', (e) => openProjectPath(e.payload));
}
$('#fileInput').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  const metas = await importFiles(files);
  if (metas.length) toast(`Đã nhập ${metas.length} file`, 'ok');
  const clipsable = metas.filter((m) => m.type !== 'lut');
  if (clipsable.length && !state.project.tracks.some((t) => t.clips.length)) {
    for (const m of clipsable) addMediaClip(m.id, { noCommit: true });
    commit('Thêm media');
    timeline.fit();
  }
});
$('#srtInput').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSRTFile(f); });

// ---------- Điều khiển phát ----------
const frameDur = () => 1 / state.project.fps;
$('#btnPlay').onclick = () => player.toggle();
$('#btnStop').onclick = () => player.stop();
$('#btnStart').onclick = () => { player.seek(0); tlHome(); };
// Nút nổi “Về đầu” trên timeline: video dài, đã cuộn / đầu phát ở xa → một cú bấm quay lại đầu
const tlWrap = $('#timelineWrap'), tlEl = $('#timeline');
const tlHomeBtn = document.createElement('button');
tlHomeBtn.id = 'tlHomeBtn'; tlHomeBtn.className = 'btn small tl-home hidden'; tlHomeBtn.title = 'Về đầu video (Home)'; tlHomeBtn.textContent = '⇤ Về đầu';
tlWrap.append(tlHomeBtn);
function tlHome() { if (tlEl) tlEl.scrollLeft = 0; }
const tlHomeUpd = () => tlHomeBtn.classList.toggle('hidden', !(tlEl && (tlEl.scrollLeft > 240 || state.time * state.zoom > tlEl.clientWidth * 1.2)));
tlHomeBtn.onclick = () => { player.seek(0); tlHome(); tlHomeUpd(); };
tlEl?.addEventListener('scroll', tlHomeUpd, { passive: true });
bus.on('time', tlHomeUpd);
$('#btnEnd').onclick = () => player.seek(projectDuration(state.project));
$('#btnPrevFrame').onclick = () => player.seek(state.time - frameDur());
$('#btnNextFrame').onclick = () => player.seek(state.time + frameDur());
$('#btnLoop').onclick = (e) => { state.loop = !state.loop; e.currentTarget.classList.toggle('on', state.loop); };
bus.on('playstate', () => { $('#btnPlay').innerHTML = icon(state.playing ? 'pause' : 'play', 18); });
$('#qualitySel').onchange = (e) => { state.previewQuality = +e.target.value; preview.layout(); };
$('#guidesSel').onchange = (e) => { state.guides = e.target.value; preview.drawGuides(); };
$('#btnScopes').onclick = (e) => { state.scopes = !state.scopes; e.currentTarget.classList.toggle('on', state.scopes); $('#scopes').classList.toggle('hidden', !state.scopes); player.requestRender(); };
$('#btnSnapshot').onclick = async () => saveBlob(await preview.snapshot(), `${state.project.name}-${state.time.toFixed(2)}s`, 'png');
$('#btnFull').onclick = () => { const st = $('#stage'); document.fullscreenElement ? document.exitFullscreen() : st.requestFullscreen?.(); };

// ---------- Thanh công cụ timeline ----------
$('#tSplit').onclick = splitAtPlayhead;
$('#tDelete').onclick = () => { if (timeline.removeTransition?.()) return; deleteSelection(false); };
$('#tSelAll')?.addEventListener('click', () => (state.selection.length ? select([]) : selectAll()));
bus.on('open-tab', (id) => panels.show(id));
$('#tRipple').onclick = () => deleteSelection(true);
$('#tDup').onclick = duplicateSelection;
const cutRemove = () => { const t = removeRange(); if (t != null) player.seek(t); };
$('#tCutMenu').onclick = (e) => openCutMenu(e.currentTarget, {
  split: splitAtPlayhead, splitAll: splitAllTracks, trimLeft: () => trimToPlayhead('left'), trimRight: () => trimToPlayhead('right'),
  join: joinSelection, closeGaps, removeRange: cutRemove, rippleDelete: () => deleteSelection(true), detachAudio, smooth: () => smoothAudioJoins(), appendAll: appendUnusedMedia, audioTool: audioToolDialog, syncAudio: () => syncByAudio(), multicam: () => multicamDialog(),
});
$('#tFreeze').onclick = () => freezeFrame((c) => player.pool.get(c)?.el);
$('#tDetach').onclick = detachAudio;
$('#tGroup').onclick = groupSelection;
$('#tUngroup').onclick = ungroupSelection;
$('#tCompound').onclick = makeCompound;
$('#tUncompound').onclick = breakCompound;
$('#tEditCompound').onclick = toggleCompoundEdit;
$('#tToolSel').onclick = () => setTool('select');
$('#tToolBlade').onclick = () => setTool('blade');
$('#tMainMagnet').onclick = toggleMainMagnet;
$('#tLink').onclick = toggleLink;
const syncTools = () => {
  $('#tToolSel').classList.toggle('on', state.tool !== 'blade'); $('#tToolBlade').classList.toggle('on', state.tool === 'blade');
  $('#tMainMagnet').classList.toggle('on', !!state.mainMagnet); document.body.classList.toggle('tool-blade', state.tool === 'blade');
};
bus.on('tool', syncTools); syncTools();
// thanh “đang sửa bên trong clip lồng”
const scopeBar = $('#scopeBar');
function syncScope() {
  const tr = scopeTrail();
  scopeBar.hidden = !tr.length;
  document.body.classList.toggle('in-scope', tr.length > 0);
  if (!tr.length) { scopeBar.textContent = ''; return; }
  scopeBar.replaceChildren(
    h('span', { class: 'sc-ic' }, '🧩'), h('b', {}, 'Đang sửa bên trong:'),
    h('span', { class: 'sc-trail' }, ['Dự án', ...tr.map((x) => x.name)].join('  ›  ')),
    h('span', { class: 'dim small' }, 'Hoàn tác / làm lại chỉ tác động bên trong · Lưu / xuất vẫn là cả dự án'),
    h('button', { class: 'btn small primary', onclick: () => exitCompound() }, '↩ Thoát (Ctrl+Alt+Enter)'),
  );
}
bus.on('scope', () => { player.pause(); syncScope(); });
syncScope();
$('#tMarker').onclick = () => addMarker();
$('#tIn').onclick = () => setInOut('in');
$('#tOut').onclick = () => setInOut('out');
$('#tClearIO').onclick = () => setInOut('clear');
$('#tSkim').onclick = (e) => { state.skim = !state.skim; e.currentTarget.classList.toggle('on', state.skim); timeline.endSkim?.(); toast(state.skim ? 'Trục xem trước: BẬT — rê chuột trên timeline để xem khung hình' : 'Trục xem trước: TẮT'); };
$('#tSnap').onclick = (e) => { state.snap = !state.snap; e.currentTarget.classList.toggle('on', state.snap); };
const zoomEl = $('#tZoom');
zoomEl.oninput = () => timeline.setZoom(+zoomEl.value);
bus.on('zoom', () => { zoomEl.value = state.zoom; });
$('#tZoomIn').onclick = () => timeline.setZoom(state.zoom * 1.3);
$('#tZoomOut').onclick = () => timeline.setZoom(state.zoom / 1.3);
$('#tFit').onclick = () => timeline.fit();

// ---------- Kéo đổi chiều cao timeline ----------
$('#hsplit').addEventListener('pointerdown', (e) => {
  const y0 = e.clientY;
  const h0 = $('#timelineWrap').getBoundingClientRect().height;
  const move = (ev) => document.body.style.setProperty('--tl-h', Math.max(140, Math.min(innerHeight - 260, h0 - (ev.clientY - y0))) + 'px');
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});

// ---------- Kéo thả file vào cửa sổ ----------
let dragDepth = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer.types.includes('Files')) { dragDepth++; $('#dropzone').classList.remove('hidden'); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropzone').classList.add('hidden'); } });
addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async (e) => {
  dragDepth = 0; $('#dropzone').classList.add('hidden');
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  const files = [...e.dataTransfer.files];
  const proj = files.find((f) => f.name.endsWith('.mink'));
  if (proj) { const dt = new DataTransfer(); dt.items.add(proj); $('#projInput').files = dt.files; $('#projInput').dispatchEvent(new Event('change')); return; }
  const metas = (await importFiles(files)).filter((m) => m.type !== 'lut');
  if (metas.length) {
    for (const m of metas) addMediaClip(m.id, { noCommit: true });
    commit('Thả media');
    toast(`Đã thêm ${metas.length} file vào timeline`, 'ok');
  }
});

// ---------- Điện thoại: thanh dưới (Xem / Công cụ / Chi tiết / Thêm) ----------
{
  const nav = $('#mnav');
  const setMV = (v) => {
    document.body.dataset.mv = v;
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.mv || '') === v && b.id !== 'mAdd'));
  };
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'mAdd') { $('#fileInput').click(); return; }
    const v = b.dataset.mv || '';
    setMV(v && document.body.dataset.mv === v ? '' : v);
  });
  // chọn clip khi đang mở bảng Công cụ → tự chuyển sang Chi tiết là gây khó chịu; chỉ đóng bảng khi bắt đầu phát
  bus.on('playstate', () => { if (state.playing && document.body.dataset.mv) setMV(''); });
}

// ---------- Phím tắt (đổi được trong Trợ giúp → Phím tắt) ----------
const RUN = {
  play: () => player.toggle(), pause: () => player.pause(),
  frameBack: () => player.seek(state.time - frameDur()), frameFwd: () => player.seek(state.time + frameDur()),
  secBack: () => player.seek(state.time - 1), secFwd: () => player.seek(state.time + 1),
  back5: () => player.seek(state.time - 5), fwd5: () => player.seek(state.time + 5),
  stop: () => player.stop(), home: () => { player.seek(0); tlHome(); }, end: () => player.seek(projectDuration(state.project)),
  split: splitAtPlayhead, delete: () => { if (timeline.removeTransition?.()) return; deleteSelection(false); }, rippleDelete: () => deleteSelection(true),
  duplicate: duplicateSelection, copy: copySelection, paste, pasteAttr: pasteAttributes, trimLeft: () => trimToPlayhead('left'), trimRight: () => trimToPlayhead('right'), selectAll, deselect: () => select([]),
  group: groupSelection, ungroup: ungroupSelection, compound: makeCompound, uncompound: breakCompound, editCompound: toggleCompoundEdit, toolSelect: () => setTool('select'), toolBlade: () => setTool('blade'), mainMagnet: toggleMainMagnet, linkClips: toggleLink, mergeCaptions: () => mergeCaptions(), undo, redo,
  marker: () => addMarker(), markIn: () => setInOut('in'), markOut: () => setInOut('out'),
  snap: () => $('#tSnap').click(), skim: () => $('#tSkim').click(), zoomIn: () => timeline.setZoom(state.zoom * 1.3), zoomOut: () => timeline.setZoom(state.zoom / 1.3),
  fit: () => timeline.fit(), export: exportDialog, save: () => $('#btnSave').click(), help: helpDialog,
  // bảng phím CapCut
  joinClips: joinSelection, closeGaps, removeRange: cutRemove, syncAudio: () => syncByAudio(), multicam: () => multicamDialog(),
  cut: cutSelection, toggleOff: toggleClipOff, lockTrack: toggleLockTrack, splitAll: splitAllTracks, detachAudio,
  volUp: () => nudgeVolume(0.1), volDn: () => nudgeVolume(-0.1),
  prevCut: () => jumpCut(-1, (t) => player.seek(t)), nextCut: () => jumpCut(1, (t) => player.seek(t)),
  nextMarker: () => jumpMarker(1, (t) => player.seek(t)), prevMarker: () => jumpMarker(-1, (t) => player.seek(t)),
  markerColor: addColorMarker, rangeSel: rangeFromSelection, clearRange: () => setInOut('clear'),
  speedPanel: () => bus.emit('insp-open', { tab: 'basic', find: 'Tốc độ' }), curvePanel: () => bus.emit('insp-open', { tab: 'basic', find: 'Tốc độ' }),
  kfPanel: () => bus.emit('insp-open', { tab: 'basic', find: 'Biến đổi' }),
  tabNext: () => { const ids = TABS.map((t) => t[0]); panels.show(ids[(ids.indexOf(state.activeTab) + 1) % ids.length]); },
  importMedia: () => $('#fileInput').click(), newProject: () => $('#btnNew').click(), goHome: () => openHome(),
};
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
  if ($('#dlg').open) return;
  const id = matchAction(e);
  if (!id || !RUN[id]) return;
  e.preventDefault();
  RUN[id]();
});

// Ghi IndexedDB thất bại (thường do ổ đĩa đầy): báo ngay, mỗi loại tối đa một lần / 30 giây
let dbErrAt = { blobs: 0, projects: 0 };
addEventListener('mink-db-error', (e) => {
  const { store, error } = e.detail || {}, now = Date.now();
  if (now - (dbErrAt[store] || 0) < 30000) return;
  dbErrAt[store] = now;
  const full = error?.name === 'QuotaExceededError' || /quota|space/i.test(error?.message || '');
  const why = full ? 'ổ đĩa / bộ nhớ ứng dụng đã đầy' : (error?.message || 'lỗi không rõ');
  if (store === 'blobs') toast(`⚠️ Không lưu được file media vào bộ nhớ ứng dụng (${why}). File vẫn dùng được trong phiên này nhưng sẽ mất khi mở lại — hãy bấm Lưu dự án (.mink) và giải phóng ổ đĩa.`, 'error', 12000);
  else if (store === 'projects') toast(`⚠️ Tự lưu thất bại (${why}). Hãy bấm Lưu dự án (.mink) để không mất việc.`, 'error', 12000);
});

// ---------- Tự động lưu ----------
let autosaveTimer = 0;
const autosave = () => { clearTimeout(autosaveTimer); autosaveTimer = setTimeout(() => { const root = rootProject(); dbPut('projects', 'current', root); saveRecentSoon(root); }, prefs.autosaveMs); };
addEventListener('pagehide', () => { flushRecent(); });
bus.on('project', (e) => { if (!e?.live) autosave(); });
bus.on('media', autosave);
// Proxy tự động: video ≥ 1080p được tạo bản nháp 540p chạy nền (bật sẵn trên máy yếu)
bus.on('media', () => {
  if (!perf.autoProxy) return;
  for (const m of Object.values(state.project.media)) if (proxyWorthy(m) && !m.proxy && runtime.has(m.id)) requestProxy(m.id);
});

(async function boot() {
  await restoreFonts();
  await initStore().catch((e) => console.warn('Kho hiệu ứng:', e));
  const saved = await dbGet('projects', 'current');
  if (saved?.tracks) {
    migrateProject(saved);
    const missing = await restoreMedia(saved);
    await restoreProxies(saved);
    loadProject(saved);
    if (missing.length) toast(`Thiếu ${missing.length} file media (đã bị xoá khỏi bộ nhớ trình duyệt)`, 'warn', 6000);
    else if (Object.keys(saved.media).length) toast(`Đã khôi phục “${saved.name}”`, 'ok');
  } else {
    loadProject(state.project);
  }
  syncTop();
  // dọn file media không còn dự án nào dùng (xoá khỏi thư viện, dự án đã rời danh sách gần đây…) — lúc này lịch sử hoàn tác còn trống
  try {
    const { collectGarbage, holdAppLock, fmtBytes } = await import('./core/storage.js');
    const g = await collectGarbage({ live: liveMediaMaps() });
    holdAppLock();
    if (g.removed) console.info(`Dọn bộ nhớ: ${g.removed} file media không còn dùng (${fmtBytes(g.bytes)})`);
  } catch (e) { console.warn('Dọn bộ nhớ:', e); }
  let openedFile = false;
  if (isDesktop()) {
    const path = await window.__TAURI__.core.invoke('take_open_file').catch(() => null);
    if (path) { await openProjectPath(path); openedFile = true; }
  }
  if (saved?.tracks) saveRecent(saved);
  if (!openedFile && !new URLSearchParams(location.search).has('nohome')) openHome(); // trang chủ khi khởi động, như CapCut
  document.fonts?.ready.then(() => player.requestRender());
  document.fonts?.addEventListener?.('loadingdone', () => player.requestRender());
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
})();

// ---------- Giám sát tài nguyên & tiết kiệm ----------
const chip = $('#perfChip');
function updateChip() {
  const heap = memoryMB();
  const audio = stats.audioBytes / 1048576;
  const gpu = preview.comp.gpuBytes() / 1048576;
  const total = Math.round((heap || 0) + audio + gpu);
  const fps = state.playing ? stats.fps : null;
  const ms = stats.renderMs;
  const lvl = ms > 40 || total > 1500 ? 'bad' : ms > 20 || total > 900 ? 'warn' : '';
  chip.className = 'perfchip' + (perf.eco ? ' eco' : '');
  chip.innerHTML = `<span class="dot ${lvl}"></span>${perf.eco ? '🍃 Tiết kiệm · ' : ''}${fps != null ? fps + ' fps · ' : ''}${ms.toFixed(1)} ms · Bộ nhớ ~${total} MB`;
  chip.title = `Thời gian dựng mỗi khung: ${ms.toFixed(1)} ms\n` +
    `Bộ nhớ ước tính của dự án: ~${total} MB\n  • Dữ liệu JS: ${heap ?? '?'} MB\n  • Âm thanh đã giải mã: ${audio.toFixed(0)} MB\n  • Texture/khung GPU: ${gpu.toFixed(0)} MB\n` +
    (perf.eco ? 'Đang bật chế độ TIẾT KIỆM (xem trước 30fps, độ phân giải thấp, tắt hiệu ứng giao diện).\nNhấn để tắt.' : 'Nhấn để bật chế độ tiết kiệm tài nguyên (máy yếu / laptop dùng pin).');
}
chip.onclick = () => { setPerf({ eco: !perf.eco }); updateChip(); toast(perf.eco ? '🍃 Đã bật chế độ tiết kiệm tài nguyên' : 'Đã tắt chế độ tiết kiệm', 'ok'); };
bus.on('perf', updateChip);
let chipTimer = setInterval(updateChip, 1000);
updateChip();

// Thu nhỏ / ẩn cửa sổ: dừng phát, ngừng cập nhật, trả bộ nhớ đệm sau 30 giây
let hiddenTimer = null;
// Trong lúc xuất: trả lại bộ nhớ của khung xem trước (video đang mở, texture GPU) cho quá trình xuất
let exporting = false;
bus.on('export', (on) => {
  exporting = on;
  if (on) {
    player.pause();
    for (const id of [...player.pool.items.keys()]) player.pool.drop(id);
    preview.comp.trim();
  } else player.requestRender();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    player.pause();
    flushRecent();
    clearInterval(chipTimer);
    if (!exporting) hiddenTimer = setTimeout(() => { if (!exporting) { releaseAudio(); preview.comp.gc(0); } }, 30000);
  } else {
    clearTimeout(hiddenTimer);
    chipTimer = setInterval(updateChip, 1000);
    player.requestRender();
  }
});
