// Khởi động MinkProCut
import { state, bus, commit, undo, redo, canUndo, canRedo, loadProject, select, toast } from './core/store.js';
import { createProject, migrateProject, projectDuration, ASPECTS } from './core/model.js';
import { dbGet, dbPut, dbDel } from './core/db.js';
import { debounce, $, h, fmtTime, downloadBlob } from './core/util.js';
import { importFiles, restoreMedia, runtime } from './media/library.js';
import {
  splitAtPlayhead, deleteSelection, duplicateSelection, copySelection, paste, detachAudio, freezeFrame, addMarker,
  setInOut, selectAll, changeAspect, addMediaClip,
} from './core/actions.js';
import { packProject, unpackProject } from './core/projectfile.js';
import { player } from './engine/playback.js';
import { Preview } from './ui/preview.js';
import { Timeline } from './ui/timeline.js';
import { Inspector } from './ui/inspector.js';
import { Panels, importSRTFile } from './ui/panels.js';
import { exportDialog, settingsDialog, helpDialog, appearanceDialog } from './ui/dialogs.js';
import { applyTheme } from './ui/theme.js';
import { hydrateIcons, icon, mascot } from './ui/icons.js';

applyTheme();
hydrateIcons();

// ---------- Thông báo ----------
bus.on('toast', ({ msg, type, ms }) => {
  const pose = type === 'error' ? 'loi' : type === 'ok' ? 'mung' : null;
  const el = h('div', { class: `toast ${type}` }, pose ? mascot(pose, 34) : null, h('span', {}, msg));
  $('#toasts').append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 300); }, ms);
});
addEventListener('error', (e) => console.error(e.error || e.message));
addEventListener('unhandledrejection', (e) => console.error(e.reason));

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
projName.addEventListener('change', () => { state.project.name = projName.value.trim() || 'Dự án mới'; commit('Đổi tên'); });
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
$('#btnTheme').onclick = () => appearanceDialog();
$('#btnNew').onclick = async () => {
  if (!confirm('Tạo dự án mới? Dự án hiện tại sẽ bị thay thế (hãy “Lưu file” trước nếu cần).')) return;
  for (const id of Object.keys(state.project.media)) dbDel('blobs', id);
  runtime.clear();
  loadProject(createProject({ aspect: aspectSel.value in ASPECTS ? aspectSel.value : '16:9' }));
  player.seek(0);
  bus.emit('media');
};
$('#btnOpen').onclick = () => $('#projInput').click();
$('#btnSave').onclick = async () => {
  toast('Đang đóng gói dự án…');
  const blob = await packProject(state.project);
  downloadBlob(blob, `${state.project.name}.mink`);
  toast(`Đã lưu ${(blob.size / 1048576).toFixed(1)} MB (dự án + media)`, 'ok');
};
$('#projInput').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const { project, blobs } = await unpackProject(f);
    for (const [id, b] of Object.entries(blobs)) { runtime.delete(id); await dbPut('blobs', id, b); }
    migrateProject(project);
    await restoreMedia(project);
    loadProject(project);
    player.seek(0);
    timeline.fit();
    toast(`Đã mở “${project.name}”`, 'ok');
  } catch (err) { console.error(err); toast('Không mở được file dự án: ' + err.message, 'error'); }
});
$('#fileInput').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  const metas = await importFiles(files);
  if (metas.length) toast(`Đã nhập ${metas.length} file`, 'ok');
  if (metas.length && !state.project.tracks.some((t) => t.clips.length)) {
    for (const m of metas) addMediaClip(m.id, { noCommit: true });
    commit('Thêm media');
    timeline.fit();
  }
});
$('#srtInput').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSRTFile(f); });

// ---------- Điều khiển phát ----------
const frameDur = () => 1 / state.project.fps;
$('#btnPlay').onclick = () => player.toggle();
$('#btnStart').onclick = () => player.seek(0);
$('#btnEnd').onclick = () => player.seek(projectDuration(state.project));
$('#btnPrevFrame').onclick = () => player.seek(state.time - frameDur());
$('#btnNextFrame').onclick = () => player.seek(state.time + frameDur());
$('#btnLoop').onclick = (e) => { state.loop = !state.loop; e.currentTarget.classList.toggle('on', state.loop); };
bus.on('playstate', () => { $('#btnPlay').innerHTML = icon(state.playing ? 'pause' : 'play', 18); });
$('#qualitySel').onchange = (e) => { state.previewQuality = +e.target.value; preview.layout(); };
$('#guidesSel').onchange = (e) => { state.guides = e.target.value; preview.drawGuides(); };
$('#btnScopes').onclick = (e) => { state.scopes = !state.scopes; e.currentTarget.classList.toggle('on', state.scopes); $('#scopes').classList.toggle('hidden', !state.scopes); player.requestRender(); };
$('#btnSnapshot').onclick = async () => downloadBlob(await preview.snapshot(), `${state.project.name}-${state.time.toFixed(2)}s.png`);
$('#btnFull').onclick = () => { const st = $('#stage'); document.fullscreenElement ? document.exitFullscreen() : st.requestFullscreen?.(); };

// ---------- Thanh công cụ timeline ----------
$('#tSplit').onclick = splitAtPlayhead;
$('#tDelete').onclick = () => deleteSelection(false);
$('#tRipple').onclick = () => deleteSelection(true);
$('#tDup').onclick = duplicateSelection;
$('#tFreeze').onclick = () => freezeFrame((c) => player.pool.get(c)?.el);
$('#tDetach').onclick = detachAudio;
$('#tMarker').onclick = () => addMarker();
$('#tIn').onclick = () => setInOut('in');
$('#tOut').onclick = () => setInOut('out');
$('#tClearIO').onclick = () => setInOut('clear');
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
  const metas = await importFiles(files);
  if (metas.length) {
    for (const m of metas) addMediaClip(m.id, { noCommit: true });
    commit('Thả media');
    toast(`Đã thêm ${metas.length} file vào timeline`, 'ok');
  }
});

// ---------- Phím tắt ----------
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
  if ($('#dlg').open) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  const run = (fn) => { e.preventDefault(); fn(); };
  if (k === ' ') return run(() => player.toggle());
  if (mod && k === 'z') return run(() => (e.shiftKey ? redo() : undo()));
  if (mod && k === 'y') return run(redo);
  if (mod && k === 'd') return run(duplicateSelection);
  if (mod && k === 'c') return run(copySelection);
  if (mod && k === 'v') return run(paste);
  if (mod && k === 'a') return run(selectAll);
  if (mod && k === 'e') return run(exportDialog);
  if (mod && k === 's') return run(() => $('#btnSave').click());
  if (mod && k === 'b') return run(splitAtPlayhead);
  if (mod) return;
  if (k === 's') return run(splitAtPlayhead);
  if (k === 'delete' || k === 'backspace') return run(() => deleteSelection(e.shiftKey));
  if (k === 'arrowleft') return run(() => player.seek(state.time - (e.shiftKey ? 1 : frameDur())));
  if (k === 'arrowright') return run(() => player.seek(state.time + (e.shiftKey ? 1 : frameDur())));
  if (k === 'home') return run(() => player.seek(0));
  if (k === 'end') return run(() => player.seek(projectDuration(state.project)));
  if (k === 'm') return run(() => addMarker());
  if (k === 'i') return run(() => setInOut('in'));
  if (k === 'o') return run(() => setInOut('out'));
  if (k === 'n') return run(() => $('#tSnap').click());
  if (k === '+' || k === '=') return run(() => timeline.setZoom(state.zoom * 1.3));
  if (k === '-') return run(() => timeline.setZoom(state.zoom / 1.3));
  if (k === 'z' && e.shiftKey) return run(() => timeline.fit());
  if (k === 'escape') return run(() => select([]));
  if (k === 'j') return run(() => player.seek(state.time - 5));
  if (k === 'l') return run(() => player.seek(state.time + 5));
  if (k === 'k') return run(() => player.pause());
  if (k === '?' || k === 'f1') return run(helpDialog);
});

// ---------- Tự động lưu ----------
const autosave = debounce(() => dbPut('projects', 'current', state.project), 800);
bus.on('project', (e) => { if (!e?.live) autosave(); });
bus.on('media', autosave);

(async function boot() {
  const saved = await dbGet('projects', 'current');
  if (saved?.tracks) {
    migrateProject(saved);
    const missing = await restoreMedia(saved);
    loadProject(saved);
    if (missing.length) toast(`Thiếu ${missing.length} file media (đã bị xoá khỏi bộ nhớ trình duyệt)`, 'warn', 6000);
    else if (Object.keys(saved.media).length) toast(`Đã khôi phục “${saved.name}”`, 'ok');
  } else {
    loadProject(state.project);
  }
  syncTop();
  document.fonts?.ready.then(() => player.requestRender());
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
})();
