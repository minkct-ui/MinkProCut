// Hộp thoại: xuất video, cài đặt dự án, giao diện (theme), trợ giúp
import { toSRT } from '../tools/subtitles.js';
import { state, commit, toast, bus, scopeDepth } from '../core/store.js';
import { h, fmtTime } from '../core/util.js';
import { pickSaveTarget, saveBlob, revealFile, isDesktop } from '../core/native.js';
import { PRO_PRESETS, DEFAULT_PRO, ffmpegStatus, ffmpegInstall, ffmpegCancel, ffmpegUninstall, ffmpegCommand, whyNot, proExport } from '../engine/ffmpeg.js';
import { projectDuration, ASPECTS } from '../core/model.js';
import { exportVideo, exportImages, mixAudio, codecSupport, encodeAudioFile, tenBitIntermediateOk } from '../engine/exporter.js';
import { queue, addJob, removeJob, clearFinished, runQueue, stopQueue, isRunning } from '../engine/exportqueue.js';
import { LOUDNESS_TARGETS, measureProject, gainForTarget } from '../tools/loudness.js';
import { audioBufferToWav } from '../media/library.js';
import { changeAspect, exitCompound } from '../core/actions.js';
import { player } from '../engine/playback.js';
import { captionLines, cutCaptions, suggestRemovable, suggestFillerWords } from '../tools/textedit.js';
import { templateGrid } from './tplcards.js';
import { listTemplates, saveTemplate, deleteTemplate, instantiateTemplate } from '../tools/templates.js';
import { THEMES, ACCENTS, appearance, setAppearance } from './theme.js';
import { perf, setPerf } from '../core/perf.js';
import { mascot, icon } from './icons.js';
import { startTour } from './tour.js';
import { prefs, setPref, resetPrefs, PREF_DEFAULTS } from '../core/prefs.js';
import { dbKeys, dbDel } from '../core/db.js';
import { SHORTCUT_DEFS, keysOf, comboOf, setKeys, resetKeys, applyPreset, prettyCombo } from './shortcuts.js';

const dlg = () => document.getElementById('dlg');

export function openDialog(title, body, foot = [], { onClose, width } = {}) {
  const d = dlg();
  d.innerHTML = '';
  d.style.width = width || '';
  const close = h('button', { class: 'ibtn', title: 'Đóng', html: icon('x', 18), onclick: () => d.close() });
  d.append(h('div', { class: 'dlg-head' }, title, close), h('div', { class: 'dlg-body' }, body), foot.length ? h('div', { class: 'dlg-foot' }, foot) : '');
  d.onclose = () => onClose?.();
  d.showModal();
  return d;
}

// ---------- Xuất video ----------
const CODEC_NAMES = { h264: 'H.264 (tương thích nhất)', hevc: 'H.265/HEVC (nhẹ hơn ~40%)', av1: 'AV1 (nhẹ nhất, mới)', vp9: 'VP9' };
const CODEC_RATE = { h264: 1, hevc: 0.6, av1: 0.55, vp9: 0.7 }; // cùng chất lượng, codec mới cần ít bitrate hơn
// Thiết lập sẵn theo nền tảng (tham khảo khuyến nghị tải lên của từng nền tảng)
const PRESETS = {
  custom: { name: 'Tuỳ chỉnh' },
  tiktok: { name: 'TikTok · Reels · Shorts', res: '1080', fps: 30, quality: 'high', format: 'mp4', codec: 'h264', aspect: 'dọc 9:16', loud: -14 },
  yt1080: { name: 'YouTube 1080p', res: '1080', fps: 'project', quality: 'high', format: 'mp4', codec: 'h264', loud: -14 },
  yt4k: { name: 'YouTube 4K (HEVC/AV1 nếu có)', res: '2160', fps: 'project', quality: 'high', format: 'mp4', codec: ['hevc', 'av1', 'h264'], loud: -14 },
  facebook: { name: 'Facebook', res: '1080', fps: 30, quality: 'medium', format: 'mp4', codec: 'h264', loud: -14 },
  zalo: { name: 'Zalo / Messenger (nhẹ, gửi nhanh)', res: '720', fps: 30, quality: 'medium', format: 'mp4', codec: 'h264' },
  archive: { name: 'Lưu trữ chất lượng cao', res: 'project', fps: 'project', quality: 'max', format: 'mp4', codec: ['hevc', 'av1', 'h264'] },
  web: { name: 'Web (WebM nhẹ)', res: '1080', fps: 30, quality: 'medium', format: 'webm', codec: ['av1', 'vp9'] },
};

export function exportDialog() {
  while (scopeDepth()) exitCompound(); // luôn xuất cả dự án, không phải riêng bên trong clip lồng
  const p = state.project;
  const dur = projectDuration(p);
  if (dur <= 0) return toast('Timeline trống – hãy thêm media trước', 'warn');
  const short = Math.min(p.width, p.height);
  const res = [['project', `Gốc dự án (${p.width}×${p.height})`], ['480', '480p'], ['720', '720p HD'], ['1080', '1080p Full HD'], ['1440', '2K'], ['2160', '4K UHD']];
  const saved = (() => { try { return JSON.parse(localStorage.getItem('mink-export')) || {}; } catch { return {}; } })();
  const loudOpts = LOUDNESS_TARGETS.map(([v, l]) => [v == null ? 'off' : v, l]);
  const o = Object.assign({ loud: p.master?.loudness == null ? 'off' : p.master.loudness, preset: 'custom', res: short >= 1080 ? '1080' : 'project', fps: p.fps, quality: 'high', format: 'mp4', codec: 'h264', gpu: true, range: 'all', customMbps: 12, audioKbps: 192, srt: false, pro: DEFAULT_PRO, bits: 8 }, saved, { range: 'all' });
  if (!PRO_PRESETS[o.pro]) o.pro = DEFAULT_PRO;
  let support = null; // { h264: 'gpu'|'cpu'|null, ... }
  const sels = {};
  const mk = (label, opts, key) => {
    const s = h('select', {}, opts.map(([k, l]) => h('option', { value: k, selected: String(k) === String(o[key]) }, l)));
    s.addEventListener('change', () => { o[key] = s.value; if (key !== 'preset' && key !== 'range') { o.preset = 'custom'; sels.preset.value = 'custom'; } if (key === 'format') { fillCodecs(); onFormat(); } if (key === 'quality') syncFormat(); info(); });
    sels[key] = s;
    return h('div', { class: 'row' }, h('label', {}, label), h('div', { class: 'ctl' }, s));
  };
  const codecRow = mk('Codec', [], 'codec');
  const fillCodecs = () => {
    const list = o.format === 'mp4' ? ['h264', 'hevc', 'av1'] : ['vp9', 'av1'];
    if (!list.includes(o.codec)) o.codec = list[0];
    sels.codec.replaceChildren(...list.map((k) => {
      const st = support?.[o.format]?.[k];
      const tag = !support ? '' : st === 'gpu' ? ' · GPU' : st === 'cpu' ? ' · CPU' : ' · máy chưa hỗ trợ';
      return h('option', { value: k, selected: k === o.codec, disabled: support && !st }, CODEC_NAMES[k] + tag);
    }));
  };
  const sizeOf = () => {
    if (o.res === 'project') return [p.width, p.height];
    const k = +o.res / short;
    return [Math.round((p.width * k) / 2) * 2, Math.round((p.height * k) / 2) * 2];
  };
  const bitrate = () => {
    if (o.quality === 'custom') return Math.round(Math.max(0.5, +o.customMbps || 12) * 1e6);
    const [w, hh] = sizeOf();
    const bpp = { low: 0.05, medium: 0.08, high: 0.12, max: 0.2 }[o.quality] || 0.12;
    return Math.round(w * hh * o.fps * bpp * (CODEC_RATE[o.codec] || 1));
  };
  let ffStatus = null; // trạng thái FFmpeg (bản Windows)
  const infoEl = h('div', { class: 'hint' });
  const warnEl = h('div', { class: 'hint warn hidden' });
  const range = () => (o.range === 'io' && (p.inPoint != null || p.outPoint != null) ? [p.inPoint ?? 0, p.outPoint ?? dur] : [0, dur]);
  const info = () => {
    const [w, hh] = sizeOf(); const [a, b] = range();
    if (o.format === 'pro') {
      const pr = PRO_PRESETS[o.pro];
      infoEl.textContent = `${w}×${hh} · ${o.fps} fps · ${pr.label} (.${pr.ext}, ${pr.bits}-bit) · ${fmtTime(b - a, o.fps)} · ${pr.note}`;
      const bad = whyNot(o.pro, ffStatus, { width: w, height: hh });
      warnEl.classList.toggle('hidden', !bad);
      if (bad) warnEl.textContent = '⚠️ ' + bad;
      return;
    }
    if (o.format === 'gif' || o.format === 'png') {
      const fr = Math.max(1, Math.round((b - a) * o.fps));
      infoEl.textContent = `${w}×${hh} · ${o.fps} fps · ${fr} khung · ${o.format === 'gif' ? `GIF động (không có âm thanh)${fr > 300 ? ' – khá dài, file sẽ nặng' : ''}` : 'mỗi khung một ảnh PNG, nén vào một file .zip'}`;
      warnEl.classList.add('hidden');
      return;
    }
    infoEl.textContent = `${w}×${hh} · ${o.fps} fps · ${o.codec.toUpperCase()}${+o.bits === 10 ? ' 10-bit' : ''} ~${(bitrate() / 1e6).toFixed(1)} Mbps · ${fmtTime(b - a, o.fps)} · dung lượng ước tính ~${(((bitrate() + (+o.audioKbps || 192) * 1000) * (b - a)) / 8 / 1048576).toFixed(0)} MB`;
    const pr = PRESETS[o.preset];
    const vertical = p.height > p.width;
    if (pr?.aspect && !vertical) {
      warnEl.classList.remove('hidden');
      warnEl.replaceChildren(`⚠️ ${pr.name} hiển thị đẹp nhất ở khung ${pr.aspect}. Dự án đang ${p.width}×${p.height}. `,
        h('button', { class: 'btn small', onclick: () => { const [w2, h2] = ASPECTS['9:16']; changeAspect(w2, h2); dlg().close(); exportDialog(); } }, 'Đổi sang 9:16'));
    } else warnEl.classList.add('hidden');
  };
  const applyPreset = (k) => {
    const pr = PRESETS[k];
    o.preset = k;
    if (k === 'custom') return info();
    o.res = pr.res; o.fps = pr.fps === 'project' ? Math.min(60, p.fps) : pr.fps; o.quality = pr.quality; o.format = pr.format;
    if (pr.loud) { o.loud = pr.loud; sels.loud.value = String(pr.loud); }
    const want = [].concat(pr.codec);
    o.codec = want.find((c) => !support || support[o.format]?.[c]) || want[want.length - 1];
    for (const key of ['res', 'fps', 'quality', 'format']) sels[key].value = String(o[key]);
    fillCodecs(); syncFormat(); info();
  };
  const customIn = h('input', { type: 'number', min: 0.5, max: 200, step: 0.5, value: o.customMbps });
  customIn.addEventListener('input', () => { o.customMbps = +customIn.value; info(); });
  const customRow = h('div', { class: 'row' + (o.quality === 'custom' ? '' : ' hidden'), id: 'customBitrateRow' }, h('label', {}, 'Bitrate (Mbps)'), h('div', { class: 'ctl' }, customIn));
  const hasText = p.tracks.some((t) => t.clips.some((c) => c.type === 'text' && !c.sticker && c.text?.trim()));
  const srtChk = h('input', { type: 'checkbox', checked: !!o.srt });
  srtChk.addEventListener('change', () => { o.srt = srtChk.checked; });
  const presetRow = mk('Nền tảng', Object.entries(PRESETS).map(([k, v]) => [k, v.name]), 'preset');
  sels.preset.addEventListener('change', () => applyPreset(sels.preset.value));
  const gpu = h('input', { type: 'checkbox', checked: o.gpu !== false });
  gpu.addEventListener('change', () => { o.gpu = gpu.checked; });
  const prog = h('div', { class: 'progress' }, h('div'));
  const status = h('div', { class: 'dim small' }, 'Sẵn sàng. Video xuất KHÔNG có watermark.');
  const work = h('div', { class: 'mascot-card hidden' }, mascot('doc', 90));
  const qualityRow = mk('Chất lượng', [['low', 'Thấp (nhẹ)'], ['medium', 'Trung bình'], ['high', 'Cao (khuyên dùng)'], ['max', 'Rất cao'], ['custom', 'Tuỳ chỉnh bitrate…']], 'quality');
  const audioRow = mk('Âm thanh', [[128, 'AAC 128 kbps'], [192, 'AAC 192 kbps (khuyên dùng)'], [256, 'AAC 256 kbps'], [320, 'AAC 320 kbps']], 'audioKbps');
  const loudRow = mk('Độ to âm thanh', loudOpts, 'loud');
  const bitsRow = mk('Độ sâu màu', [[8, '8-bit (phát được ở mọi nơi)'], [10, '10-bit (mịn, không bể dải trời / vùng tối)']], 'bits');
  const bitsHint = h('div', { class: 'hint' }, '10-bit: dựng 16-bit float rồi mã hoá 10-bit thật (WebM: VP9 Profile 2 bằng CPU, chạy mọi máy; MP4: HEVC Main10 / AV1 10-bit nếu GPU có). Điện thoại / web cũ có thể không phát được — dùng cho lưu trữ, hậu kỳ, YouTube.');
  bitsRow.append(bitsHint);
  const gpuRow = h('div', { class: 'row' }, h('label', {}, 'Tăng tốc'), h('div', { class: 'ctl' }, h('label', { class: 'check' }, gpu, ' Dùng GPU (mã hoá phần cứng) khi máy hỗ trợ – nhanh hơn, CPU mát hơn')));
  const srtRow = hasText ? h('div', { class: 'row' }, h('label', {}, 'Phụ đề'), h('div', { class: 'ctl' }, h('label', { class: 'check' }, srtChk, ' Xuất kèm file phụ đề .srt (từ các clip chữ)'))) : null;
  const isImg = () => o.format === 'gif' || o.format === 'png';
  const isPro = () => o.format === 'pro';
  // ----- xuất chuyên nghiệp: ProRes / DNxHR / 10-bit qua FFmpeg tải riêng -----
  const proSel = h('select', {}, [...new Set(Object.values(PRO_PRESETS).map((x) => x.group))].map((g) => h('optgroup', { label: g },
    Object.entries(PRO_PRESETS).filter(([, x]) => x.group === g).map(([k, x]) => h('option', { value: k, selected: k === o.pro }, `${x.label} — ${x.note}`)))));
  proSel.addEventListener('change', () => { o.pro = proSel.value; info(); });
  const proRow = h('div', { class: 'row hidden', id: 'proRow' }, h('label', {}, 'Định dạng pro'), h('div', { class: 'ctl' }, proSel));
  const ffBox = h('div', { class: 'card hidden', id: 'ffBox', style: { margin: '8px 0' } });
  const ffProg = h('div', { class: 'progress hidden' }, h('div'));
  let ffBusy = false;
  const renderFF = () => {
    ffBox.classList.toggle('hidden', !isPro());
    if (!isPro()) return;
    const note = h('div', { class: 'dim small', style: { marginTop: '4px' } }, 'Định dạng 10/12-bit: dựng 16-bit float, trung gian WebM VP9 10-bit thật (không qua 8-bit) rồi FFmpeg chuyển mã — mịn, không bể dải khi chỉnh màu tiếp. Máy không dựng được 16-bit thì trung gian 8-bit như cũ. Vẫn là SDR BT.709 (chưa xuất HDR PQ / HLG).');
    if (!isDesktop()) {
      const deepPro = PRO_PRESETS[o.pro].bits >= 10 && !PRO_PRESETS[o.pro].alpha;
      const cmd = ffmpegCommand(o.pro, `${p.name}-trung-gian.${deepPro ? 'webm' : 'mp4'}`, `${p.name}.${PRO_PRESETS[o.pro].ext}`);
      ffBox.replaceChildren(h('div', { style: { fontWeight: 600 } }, 'Bản web: dựng sẵn MP4 chất lượng cao, bạn tự chuyển mã'),
        h('div', { class: 'dim small' }, 'Trình duyệt không chạy được FFmpeg. Bấm “Bắt đầu xuất” để lưu MP4 trung gian, rồi chạy lệnh (cần FFmpeg cài trên máy; bản Windows của MinkProCut tự tải và chạy giúp):'),
        h('code', { style: { display: 'block', userSelect: 'all', wordBreak: 'break-all', padding: '6px', margin: '6px 0' } }, cmd),
        h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(cmd).then(() => toast('Đã chép lệnh', 'ok')) }, 'Chép lệnh'), note);
      return;
    }
    if (!ffStatus) { ffBox.replaceChildren(h('div', { class: 'dim small' }, 'Đang kiểm tra FFmpeg…')); return; }
    if (ffStatus.found) {
      const e = ffStatus.encoders || {};
      ffBox.replaceChildren(
        h('div', { style: { fontWeight: 600 } }, `✅ FFmpeg sẵn sàng${ffStatus.managed ? ' (đã tải bởi ứng dụng)' : ' (của hệ thống)'}`),
        h('div', { class: 'dim small' }, `${ffStatus.version || ''} · ProRes ${e.prores ? '✓' : '✗'} · DNxHD/HR ${e.dnxhd ? '✓' : '✗'} · H.264 ${e.x264 ? '✓' : '✗'} · HEVC ${e.x265 ? '✓' : '✗'}`),
        ffStatus.managed ? h('button', { class: 'btn small', style: { marginTop: '4px' }, onclick: async () => { try { await ffmpegUninstall(); } catch (er) { toast(String(er), 'warn'); } refreshFF(); } }, 'Gỡ FFmpeg đã tải') : '', note);
      return;
    }
    const inst = h('button', { class: 'btn small primary', disabled: ffBusy, onclick: async () => {
      ffBusy = true; ffProg.classList.remove('hidden'); renderFF();
      try {
        await ffmpegInstall((e) => {
          const k = e.total ? e.done / e.total : 0;
          ffProg.firstChild.style.width = k * 100 + '%';
          const label = { checksum: 'Lấy mã kiểm tra', download: `Đang tải FFmpeg… ${(e.done / 1048576).toFixed(0)}${e.total ? ' / ' + (e.total / 1048576).toFixed(0) : ''} MB`, verify: 'Kiểm tra toàn vẹn (SHA-256)…', extract: 'Đang giải nén…' }[e.stage] || e.stage;
          ffMsg.textContent = label;
        });
        toast('Đã cài FFmpeg', 'ok');
      } catch (er) { toast('Không cài được FFmpeg: ' + (er?.message || er), 'warn'); }
      ffBusy = false; ffProg.classList.add('hidden'); refreshFF();
    } }, '⬇ Tải FFmpeg (~180 MB)');
    const ffMsg = h('div', { class: 'dim small' });
    ffBox.replaceChildren(h('div', { style: { fontWeight: 600 } }, 'Cần FFmpeg để xuất ProRes / DNxHD / 10-bit'),
      h('div', { class: 'dim small' }, 'FFmpeg không nằm trong bộ cài. Bấm tải một lần (bản Windows từ BtbN, có kiểm tra SHA-256), lưu riêng trong dữ liệu ứng dụng, chạy như tiến trình riêng. FFmpeg bản này theo giấy phép GPL của chính nó — xem THIRD_PARTY_NOTICES.'),
      h('div', { style: { display: 'flex', gap: '6px', margin: '6px 0' } }, inst, ffBusy ? h('button', { class: 'btn small', onclick: () => ffmpegCancel() }, 'Huỷ tải') : ''),
      ffMsg, ffProg, note);
  };
  const refreshFF = async () => { ffStatus = isDesktop() ? await ffmpegStatus() : { web: true }; renderFF(); info(); };
  /** Ẩn các hàng chỉ dành cho video khi chọn GIF / chuỗi ảnh; hàng riêng cho định dạng pro */
  const syncFormat = () => {
    const img = isImg(), pro = isPro();
    for (const r of [codecRow, audioRow, gpuRow, srtRow, bitsRow]) r?.classList.toggle('hidden', img || pro);
    loudRow.classList.toggle('hidden', img);
    qualityRow.classList.toggle('hidden', pro);
    proRow.classList.toggle('hidden', !pro);
    renderFF();
    customRow.classList.toggle('hidden', img || pro || o.quality !== 'custom');
    qualityRow.querySelector('label').textContent = o.format === 'gif' ? 'Bảng màu GIF' : 'Chất lượng';
  };
  const onFormat = () => {
    if (o.format === 'gif') { // GIF nặng theo số điểm ảnh × số khung: mặc định nhỏ và thưa
      if (o.res === 'project' || +o.res > 720) { o.res = '480'; sels.res.value = '480'; }
      if (+o.fps > 20) { o.fps = 15; sels.fps.value = '15'; }
      if (o.quality === 'custom') { o.quality = 'high'; sels.quality.value = 'high'; }
    }
    syncFormat();
    if (isPro() && !ffStatus) refreshFF();
  };
  // ----- hàng đợi xuất -----
  const queueBox = h('div', { class: 'card hidden', style: { margin: '8px 0' } });
  const renderQueue = () => {
    queueBox.classList.toggle('hidden', !queue.length);
    const rows = queue.map((j) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', padding: '3px 0' } },
      h('span', { style: { width: '16px' } }, { wait: '⏳', run: '⚙️', done: '✅', error: '⚠️' }[j.status]),
      h('div', { style: { flex: 1, minWidth: 0 } }, h('div', {}, j.label), h('div', { class: 'dim small', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, j.status === 'run' ? `${Math.round(j.progress * 100)}% · ${j.msg}` : j.msg)),
      j.status === 'run' ? '' : h('button', { class: 'kbd-x', title: 'Bỏ khỏi hàng đợi', onclick: () => removeJob(j.id) }, '×')));
    queueBox.replaceChildren(h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, `Hàng đợi xuất (${queue.length})`), ...rows,
      h('div', { style: { display: 'flex', gap: '6px', marginTop: '6px' } },
        isRunning() ? h('button', { class: 'btn small danger', onclick: stopQueue }, '■ Dừng')
          : h('button', { class: 'btn small primary', disabled: !queue.some((j) => j.status === 'wait'), onclick: () => runQueue() }, '▶ Chạy hàng đợi'),
        h('button', { class: 'btn small', onclick: clearFinished }, 'Dọn việc đã xong')));
  };
  const offQ = bus.on('queue', () => { if (!queueBox.isConnected) { offQ?.(); return; } renderQueue(); });
  const body = h('div', {},
    presetRow,
    mk('Định dạng', [['mp4', 'MP4'], ['webm', 'WebM'], ['gif', 'GIF động'], ['png', 'Chuỗi ảnh PNG (.zip)'], ['pro', 'Chuyên nghiệp: ProRes · DNxHD/HR · 10-bit (FFmpeg)']], 'format'),
    proRow, ffBox,
    codecRow,
    mk('Độ phân giải', res, 'res'),
    mk('Khung hình/giây', [[10, '10 (GIF)'], [12, '12'], [15, '15'], [20, '20'], [24, '24'], [25, '25'], [30, '30'], [50, '50'], [60, '60']], 'fps'),
    qualityRow,
    customRow,
    bitsRow,
    audioRow,
    mk('Phạm vi', [['all', 'Toàn bộ'], ['io', 'Vùng In/Out']], 'range'),
    loudRow,
    gpuRow,
    srtRow,
    warnEl, infoEl, queueBox, work, prog, status);
  fillCodecs();
  if (o.preset !== 'custom') sels.preset.value = o.preset;
  syncFormat(); renderQueue();
  info();
  // dò codec máy hỗ trợ (GPU/CPU) – chạy nền, không chặn hộp thoại
  Promise.all([codecSupport('mp4'), codecSupport('webm')]).then(([mp4, webm]) => {
    support = { mp4, webm };
    if (!support[o.format]?.[o.codec]) o.codec = o.format === 'mp4' ? 'h264' : 'vp9';
    fillCodecs(); info();
  }).catch(() => {});
  if (isPro()) refreshFF();
  let ctrl = null;
  const go = h('button', { class: 'btn primary', html: icon('download', 16) + '<span>Bắt đầu xuất</span>' });
  const cancel = h('button', { class: 'btn', onclick: () => { if (ctrl) ctrl.abort(); else dlg().close(); } }, 'Huỷ');
  // trộn âm thanh + chuẩn hoá độ to (nếu bật) dùng chung cho WAV và AAC
  const mixForAudio = async () => {
    status.textContent = 'Đang trộn âm thanh…';
    const [a, b] = range();
    const buf = await mixAudio(p, a, b);
    if (o.loud !== 'off') {
      status.textContent = 'Đang đo độ to (LUFS)…';
      const g = gainForTarget(await measureProject(p, { t0: a, t1: b }), +o.loud);
      for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i] * g)); }
    }
    return buf;
  };
  const extra = [
    h('button', { class: 'btn ghost', title: 'Chỉ xuất âm thanh WAV (không nén)', onclick: async () => {
      const r = await saveBlob(audioBufferToWav(await mixForAudio()), p.name, 'wav');
      status.textContent = r ? `✅ Đã xuất ${r.name}` : 'Đã huỷ.';
    } }, '🎵 Chỉ WAV'),
    h('button', { class: 'btn ghost', title: 'Chỉ xuất âm thanh MP3 (phát được trên mọi thiết bị)', onclick: async () => {
      try {
        const { encodeMp3 } = await import('../tools/audiofile.js');
        const blob = await encodeMp3(await mixForAudio(), { kbps: +o.audioKbps || 192, onProgress: (f) => { status.textContent = `Đang mã hoá MP3… ${Math.round(f * 100)}%`; } });
        const r = await saveBlob(blob, p.name, 'mp3');
        status.textContent = r ? `✅ Đã xuất ${r.name}` : 'Đã huỷ.';
      } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
    } }, '🎵 Chỉ MP3'),
    h('button', { class: 'btn ghost', title: 'Chỉ xuất âm thanh nén AAC (.m4a), nhẹ hơn WAV nhiều', onclick: async () => {
      try {
        const out = await encodeAudioFile(await mixForAudio(), { kbps: +o.audioKbps || 192 });
        const r = await saveBlob(out.blob, p.name, out.type);
        status.textContent = r ? `✅ Đã xuất ${r.name}${out.type === 'weba' ? ' (máy không có AAC nên dùng Opus)' : ''}` : 'Đã huỷ.';
      } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
    } }, '🎵 Chỉ AAC'),
    h('button', { class: 'btn ghost', title: 'Ảnh khung hiện tại (làm thumbnail)', onclick: async () => {
      const blob = await window.__mink.preview.snapshot();
      await saveBlob(blob, `${p.name}-${state.time.toFixed(2)}s`, 'png');
    } }, '🖼 Ảnh khung'),
  ];
  /** Xuất ProRes / DNxHD / 10-bit: bản Windows chuyển mã bằng FFmpeg; bản web lưu MP4 trung gian + đưa lệnh FFmpeg */
  const goPro = async () => {
    const [w, hh] = sizeOf(); const [a, b] = range();
    const pr = PRO_PRESETS[o.pro];
    const onProgress = (k, msg) => { prog.firstChild.style.width = k * 100 + '%'; status.textContent = msg; };
    const bad = whyNot(o.pro, ffStatus, { width: w, height: hh });
    if (bad) { toast(bad, 'warn'); go.disabled = false; return; }
    if (isDesktop() && !ffStatus?.found) { toast('Hãy bấm “Tải FFmpeg” trước', 'warn'); go.disabled = false; return; }
    ctrl = new AbortController();
    const t0 = performance.now();
    let sink;
    try {
      const deep = !isDesktop() && pr.bits >= 10 && !pr.alpha && (await tenBitIntermediateOk(w, hh, +o.fps));
      if (!isDesktop()) {
        sink = await pickSaveTarget(`${p.name}-trung-gian`, deep ? 'webm' : 'mp4');
        if (sink === null) return;
      }
      work.classList.remove('hidden');
      bus.emit('export', true);
      const proj = JSON.parse(JSON.stringify(p));
      const common = { width: w, height: hh, fps: +o.fps, t0: a, t1: b, signal: ctrl.signal, onProgress, loudness: o.loud === 'off' ? null : +o.loud, hardware: o.gpu !== false };
      let name, path;
      if (isDesktop()) {
        const r = await proExport({ ...common, project: proj, preset: o.pro, baseName: `${p.name}-${pr.label.replace(/[^A-Za-z0-9]+/g, '-')}`, dur: b - a });
        if (!r) return;
        ({ name, path } = r);
        status.textContent = `✅ Hoàn tất trong ${((performance.now() - t0) / 1000).toFixed(1)}s · ${pr.label} (.${pr.ext})${r.tenBit ? ' · dựng 10-bit thật' : ''}`;
      } else {
        const bitrate = Math.min(200e6, Math.max(20e6, Math.round(w * hh * +o.fps * 0.5)));
        const fmt = deep ? 'webm' : 'mp4';
        const out = await exportVideo(proj, { ...common, bitrate, format: fmt, codec: deep ? 'vp9' : 'h264', tenBit: deep, audioBitrate: 320000, sink });
        name = sink?.name || 'trung-gian.' + fmt;
        if (out.blob) { const r = await saveBlob(out.blob, `${p.name}-trung-gian`, fmt); name = r?.name || name; }
        status.textContent = `✅ Đã lưu ${deep ? 'WebM 10-bit' : 'MP4'} trung gian (${name}). Chạy lệnh FFmpeg ở trên để chuyển sang ${pr.label}.`;
      }
      prog.firstChild.style.width = '100%';
      const openBtn = path && isDesktop() ? h('button', { class: 'btn small', onclick: () => revealFile(path) }, '📂 Mở thư mục') : '';
      work.replaceChildren(mascot('mung', 100), h('div', {}, h('b', {}, 'Xuất xong! 🎉'), h('div', { class: 'dim small' }, name || ''), openBtn));
      toast('Đã xuất xong!', 'ok');
    } catch (e) {
      console.error(e);
      work.replaceChildren(mascot('loi', 90));
      status.textContent = e.name === 'AbortError' || /huỷ|cancel/i.test(e.message || '') ? 'Đã huỷ.' : '❌ ' + (e.message || e);
    } finally { go.disabled = false; ctrl = null; bus.emit('export', false); }
  };
  go.addEventListener('click', async () => {
    go.disabled = true; player.pause();
    p.master = { ...(p.master || {}), loudness: o.loud === 'off' ? null : +o.loud };
    try { localStorage.setItem('mink-export', JSON.stringify({ preset: o.preset, res: o.res, fps: o.fps, quality: o.quality, format: o.format, codec: o.codec, gpu: o.gpu, customMbps: o.customMbps, audioKbps: o.audioKbps, srt: o.srt, pro: o.pro, bits: +o.bits })); } catch {}
    if (isPro()) return goPro();
    // chọn nơi lưu trước: video được ghi thẳng xuống ổ đĩa trong lúc xuất (không giữ trong RAM)
    let sink;
    if (!isImg()) {
      try { sink = await pickSaveTarget(p.name, o.format); }
      catch (e) { console.warn(e); sink = undefined; }
      if (sink === null) { go.disabled = false; return; }
    }
    ctrl = new AbortController();
    work.classList.remove('hidden');
    const [w, hh] = sizeOf(); const [a, b] = range();
    const t0 = performance.now();
    bus.emit('export', true); // giải phóng bộ nhớ của khung xem trước trong lúc xuất
    try {
      const img = isImg();
      const out = img ? await exportImages(JSON.parse(JSON.stringify(p)), {
        kind: o.format, width: w, height: hh, fps: +o.fps, t0: a, t1: b, quality: o.quality === 'custom' ? 'high' : o.quality, signal: ctrl.signal,
        onProgress: (k, msg) => { prog.firstChild.style.width = k * 100 + '%'; status.textContent = msg; },
      }) : await exportVideo(JSON.parse(JSON.stringify(p)), {
        width: w, height: hh, fps: +o.fps, bitrate: bitrate(), format: o.format, codec: o.codec, hardware: o.gpu !== false, tenBit: +o.bits === 10,
        loudness: o.loud === 'off' ? null : +o.loud, audioBitrate: (+o.audioKbps || 192) * 1000,
        t0: a, t1: b, signal: ctrl.signal, sink,
        onProgress: (k, msg) => { prog.firstChild.style.width = k * 100 + '%'; status.textContent = msg; },
      });
      if (!img && o.srt && hasText) { try { await saveBlob(new Blob([toSRT(p)], { type: 'text/plain' }), p.name, 'srt'); } catch (e) { console.warn(e); } }
      let name = sink?.name;
      if (out.blob) { const r = await saveBlob(out.blob, p.name, img ? out.ext : o.format); name = r?.name; }
      prog.firstChild.style.width = '100%';
      const openBtn = sink?.path && isDesktop() ? h('button', { class: 'btn small', onclick: () => revealFile(sink.path) }, '📂 Mở thư mục') : '';
      work.replaceChildren(mascot('mung', 100), h('div', {}, h('b', {}, 'Xuất xong! 🎉'), h('div', { class: 'dim small' }, name || ''), openBtn));
      const secs = (performance.now() - t0) / 1000;
      const ld = out.loudness ? ` · âm thanh ${out.loudness.measured.toFixed(1)} → ${out.loudness.target} LUFS` : '';
      status.textContent = img ? `✅ Hoàn tất ${out.frames} khung trong ${secs.toFixed(1)}s · ${(out.blob.size / 1048576).toFixed(1)} MB` : `✅ Hoàn tất trong ${secs.toFixed(1)}s (${((b - a) / secs).toFixed(1)}× thời gian thực) · ${out.codecName.toUpperCase()}${out.bitDepth === 10 ? ' 10-bit' : ''} ${out.gpu ? 'GPU' : 'CPU'}${out.audioCodec ? ' + ' + out.audioCodec : ''}${ld}${sink ? ' · ghi trực tiếp xuống ổ đĩa' : ''}`;
      toast(img ? 'Đã xuất xong!' : 'Đã xuất video!', 'ok');
    } catch (e) {
      console.error(e);
      work.replaceChildren(mascot('loi', 90));
      status.textContent = e.name === 'AbortError' ? 'Đã huỷ.' : '❌ ' + e.message;
    } finally { go.disabled = false; ctrl = null; bus.emit('export', false); }
  });
  const addQ = h('button', { class: 'btn', title: 'Thêm cấu hình hiện tại vào hàng đợi để chạy sau, lần lượt', onclick: async () => {
    p.master = { ...(p.master || {}), loudness: o.loud === 'off' ? null : +o.loud };
    const [w, hh] = sizeOf(); const [a, b] = range();
    const img = isImg();
    const fileBase = `${p.name}-${img ? o.format : o.format}-${w}x${hh}${o.range === 'io' ? '-io' : ''}`;
    let sink;
    if (!img) { try { sink = await pickSaveTarget(fileBase, o.format); } catch (e) { console.warn(e); } if (sink === null) return; }
    const proj = JSON.parse(JSON.stringify(p));
    const opts = img ? { width: w, height: hh, fps: +o.fps, t0: a, t1: b, quality: o.quality === 'custom' ? 'high' : o.quality }
      : { width: w, height: hh, fps: +o.fps, bitrate: bitrate(), format: o.format, codec: o.codec, hardware: o.gpu !== false, tenBit: +o.bits === 10, loudness: o.loud === 'off' ? null : +o.loud, audioBitrate: (+o.audioKbps || 192) * 1000, t0: a, t1: b };
    addJob({ name: p.name, fileBase, format: o.format, project: proj, opts, sink, label: `${o.format.toUpperCase()} · ${w}×${hh} · ${o.fps}fps · ${fmtTime(b - a, o.fps)}` });
    toast('Đã thêm vào hàng đợi', 'ok');
  } }, '➕ Hàng đợi');
  const syncQ = () => addQ.classList.toggle('hidden', isPro());
  sels.format.addEventListener('change', syncQ); syncQ();
  openDialog('Xuất video', body, [...extra, h('div', { class: 'grow' }), addQ, cancel, go]);
}

// ---------- Cài đặt dự án ----------
export function settingsDialog() {
  const p = state.project;
  const o = { w: p.width, h: p.height, fps: p.fps, name: p.name };
  const num = (key, label) => { const i = h('input', { type: 'number', value: o[key], min: 16, max: 7680, step: 2 }); i.addEventListener('change', () => { o[key] = +i.value; }); return h('div', { class: 'row' }, h('label', {}, label), h('div', { class: 'ctl' }, i)); };
  const name = h('input', { type: 'text', value: p.name });
  name.addEventListener('input', () => { o.name = name.value; });
  const fps = h('select', {}, [24, 25, 30, 50, 60].map((f) => h('option', { value: f, selected: f === p.fps }, f + ' fps')));
  fps.addEventListener('change', () => { o.fps = +fps.value; });
  const presets = h('div', { class: 'grid sm' }, Object.entries(ASPECTS).map(([k, [w, hh]]) => h('div', { class: 'tile', onclick: () => { o.w = w; o.h = hh; body.querySelectorAll('input[type=number]')[0].value = w; body.querySelectorAll('input[type=number]')[1].value = hh; } }, k)));
  const body = h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Tên dự án'), h('div', { class: 'ctl' }, name)), presets, num('w', 'Rộng (px)'), num('h', 'Cao (px)'),
    h('div', { class: 'row' }, h('label', {}, 'Tốc độ khung'), h('div', { class: 'ctl' }, fps)));
  const ok = h('button', { class: 'btn primary', onclick: () => {
    p.name = o.name || p.name; p.fps = o.fps;
    if (o.w !== p.width || o.h !== p.height) changeAspect(o.w, o.h); else commit('Cài đặt dự án');
    dlg().close();
  } }, 'Lưu');
  openDialog('Cài đặt dự án', body, [h('button', { class: 'btn', onclick: () => dlg().close() }, 'Huỷ'), ok]);
}

// ---------- Cài đặt chung (global settings) ----------
export function globalSettingsDialog() {
  const body = h('div', {});
  const row = (label, ctl, hint) => h('div', { class: 'row' }, h('label', {}, label), h('div', { class: 'ctl' }, ctl), hint ? h('div', { class: 'hint' }, hint) : null);
  const num = (key, min, max, step = 0.1, unit = 's') => { const i = h('input', { type: 'number', value: prefs[key], min, max, step }); i.addEventListener('change', () => { const v = Math.min(max, Math.max(min, +i.value || PREF_DEFAULTS[key])); i.value = v; setPref(key, v); }); return h('span', {}, i, ' ' + unit); };
  const chk = (key, text) => { const i = h('input', { type: 'checkbox', checked: !!prefs[key] }); i.addEventListener('change', () => setPref(key, i.checked)); return h('label', { class: 'chk' }, i, ' ' + text); };
  const sel = (key, opts, cast = (x) => x) => { const s = h('select', {}, opts.map(([v, l]) => h('option', { value: v, selected: String(prefs[key]) === String(v) }, l))); s.addEventListener('change', () => setPref(key, cast(s.value))); return s; };
  const cacheBtn = h('button', { class: 'btn small', onclick: async () => {
    const ks = (await dbKeys('kv').catch(() => [])).filter((k) => String(k).startsWith('th:'));
    for (const k of ks) await dbDel('kv', k);
    toast(`Đã xoá ${ks.length} ảnh xem trước đã nhớ (sẽ dựng lại khi cần)`, 'ok');
  } }, 'Xoá bộ nhớ đệm ảnh xem trước');
  body.append(
    h('h4', {}, 'Thêm vào timeline'),
    row('Ảnh', num('imageDur', 0.5, 60)), row('Chữ', num('textDur', 0.5, 60)), row('Nhãn dán', num('stickerDur', 0.5, 60)), row('Chuyển cảnh mới', num('transDur', 0.1, 3)),
    h('h4', {}, 'Dự án mới'),
    row('Tỉ lệ khung', sel('newAspect', [['auto', 'Giữ tỉ lệ đang chọn'], ...Object.keys(ASPECTS).map((k) => [k, k])])),
    row('Tốc độ khung', sel('fps', [24, 25, 30, 50, 60].map((f) => [f, f + ' fps']), Number)),
    h('h4', {}, 'Khi mở ứng dụng'),
    row('Hít dính', chk('snap', 'Bật hít dính (N)')), row('Trục xem trước', chk('skim', 'Bật skimming (S)')),
    row('Chất lượng xem trước', sel('quality', [[0.25, '25%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']], Number)),
    h('h4', {}, 'Dựng hình'),
    row('Độ chính xác dựng', sel('renderPrecision', [['auto', '16-bit float (mịn, không bể dải)'], ['8', '8-bit (ít bộ nhớ GPU nhất)']]),
      '16-bit: các lượt chỉnh màu / mờ / hoà trộn giữ độ mịn, không bể dải ở trời và vùng tối; bật được chỉnh màu node tuyến tính. Tốn gấp đôi bộ nhớ GPU cho bộ đệm dựng; tự về 8-bit ở chế độ tiết kiệm hoặc khi GPU không hỗ trợ. Áp dụng ngay.'),
    h('h4', {}, 'AI (tăng độ phân giải, xoá vật thể)'),
    row('Bộ máy xử lý', h('span', {}, sel('aiEngine', [['auto', 'Tự chọn nhanh nhất (đo GPU / CPU)'], ['gpu', 'Luôn dùng GPU (WebGPU)'], ['cpu', 'Chỉ dùng CPU']]), ' ', h('button', { class: 'btn small', title: 'Đo ngay tốc độ CPU và GPU trên máy này (vài giây đến vài chục giây) rồi chọn bộ máy nhanh hơn', onclick: async (e) => {
      const b = e.currentTarget, out = b.closest('.row').querySelector('.ai-bench'); b.disabled = true; b.textContent = '⏳ Đang đo…'; out.textContent = '';
      try {
        const O = await import('../tools/onnx.js'); const r = await O.runTune(), t = r.tune || {};
        out.textContent = `GPU: ${r.gpu?.desc || 'không có WebGPU'}${r.gpu?.soft ? ' (phần mềm)' : ''}\n` + (t.cpuMs != null ? `CPU ${t.cpuMs} ms · GPU ${t.gpuMs ?? 'quá chậm'} ms${t.gpuMs ? ` (×${(t.cpuMs / t.gpuMs).toFixed(2)})` : ''} · lệch ${t.diff ?? '—'}\n` : '') + `→ Dùng: ${r.label}${t.reason ? ' — ' + t.reason : ''}${t.error ? ' — lỗi: ' + t.error : ''}`;
        out.dataset.json = JSON.stringify({ gpu: r.gpu, tune: r.tune, ep: r.ep, threads: r.threads, isolated: r.isolated, ua: r.ua });
        const cp = h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(out.dataset.json); toast('Đã sao chép số đo', 'ok'); } }, '⧉ Sao chép số đo');
        out.append(document.createElement('br'), cp);
      } catch (err) { out.textContent = 'Đo thất bại: ' + (err.message || err); }
      b.disabled = false; b.textContent = '⏱ Đo ngay';
    } }, '⏱ Đo ngay')), h('div', { class: 'ai-bench hint', style: { whiteSpace: 'pre-line' } })),
    row('Mô hình AI', aiModelsRow()),
    h('h4', {}, 'Ảnh & video mới thêm vào'),
    row('Ảnh / video mới đặt vào khung', sel('defaultFit', [['cover', 'Đầy khung (mặc định)'], ['contain', 'Vừa khung'], ['fill', 'Kéo giãn']])),
    h('h4', {}, 'Lưu & bộ nhớ'),
    row('Tự lưu sau khi dừng chỉnh', sel('autosaveMs', [[800, '0,8 giây'], [3000, '3 giây'], [15000, '15 giây'], [60000, '1 phút']], Number)),
    h('div', { class: 'hint' }, 'Dự án đang làm luôn tự lưu trong trình duyệt; “Lưu file” để xuất .mink mang đi nơi khác.'),
    row('Bộ nhớ đệm', cacheBtn));
  openDialog('Cài đặt chung', body, [h('button', { class: 'btn', onclick: () => { resetPrefs(); dlg().close(); toast('Đã đặt lại cài đặt chung', 'ok'); } }, '↺ Mặc định'), h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Xong')]);
}

/** “📊 Đo hiệu năng máy này”: chạy báo cáo (tools/benchmark.js), hiện tóm tắt, sao chép / lưu JSON để gửi lại cho người phát triển */
function perfReportRow() {
  const out = h('div', { class: 'perf-report hint', style: { whiteSpace: 'pre-line' } });
  const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
  let ac = null;
  const btn = h('button', { class: 'btn small', title: 'Đo giải mã / mã hoá H.264 1080p và 4K, dựng + xuất một dự án mẫu, RAM — mất khoảng 10–60 giây, không đụng dự án đang mở', onclick: async () => {
    if (ac) { ac.abort(); return; }
    ac = new AbortController(); btn.textContent = '✖ Huỷ đo'; bar.style.display = ''; out.textContent = '';
    try {
      const B = await import('../tools/benchmark.js');
      const r = await B.runPerfReport({ signal: ac.signal, onProgress: (p, t) => { bar.firstChild.style.width = (p * 100).toFixed(0) + '%'; out.textContent = t; } });
      const json = JSON.stringify(r, null, 1);
      out.textContent = B.summarize(r); out.dataset.json = json;
      out.append(document.createElement('br'),
        h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(json); toast('Đã sao chép báo cáo hiệu năng', 'ok'); } }, '⧉ Sao chép báo cáo'), ' ',
        h('button', { class: 'btn small', onclick: () => saveBlob(new Blob([json], { type: 'application/json' }), 'MinkProCut-hieu-nang', 'json') }, '💾 Lưu file .json'));
    } catch (e) { out.textContent = e?.name === 'AbortError' ? 'Đã huỷ đo' : 'Đo thất bại: ' + (e.message || e); }
    ac = null; btn.textContent = '📊 Đo hiệu năng máy này'; bar.style.display = 'none';
  } }, '📊 Đo hiệu năng máy này');
  return h('div', {}, h('div', { class: 'row' }, h('label', {}, 'Báo cáo hiệu năng'), h('div', { class: 'ctl' }, btn)), bar, out,
    h('div', { class: 'hint' }, 'Đo ngay trên máy này rồi gửi file / nội dung báo cáo cho người phát triển để tối ưu đúng chỗ. Báo cáo chỉ có thông số máy và số đo — không có nội dung dự án.'));
}

/** Dòng “Mô hình AI” trong Cài đặt chung: mô hình nào đã có trong máy (đóng gói / đã tải), tải trước, xoá bản đã tải */
function aiModelsRow() {
  const box = h('div', { class: 'ai-models hint', style: { whiteSpace: 'pre-line' } }, 'Đang kiểm tra…');
  const refresh = async () => {
    const O = await import('../tools/onnx.js'); const st = await O.modelStatus();
    box.textContent = Object.values(st).map((m) => `${m.ready ? '✔' : '○'} ${m.name} (${m.mb} MB) — ${m.local ? 'đóng gói sẵn' : m.cached ? 'đã tải về máy' : 'chưa tải (tải khi dùng lần đầu)'}`).join('\n');
    box.dataset.json = JSON.stringify(st);
    const missing = Object.entries(st).filter(([, m]) => !m.ready).map(([k]) => k), cached = Object.values(st).some((m) => m.cached);
    if (missing.length) box.append(document.createElement('br'), h('button', { class: 'btn small', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { for (const k of missing) await O.modelBytes(k, (p, ph) => { b.textContent = '⏳ ' + O.modelLoadText(k, p, ph); }); toast('Đã tải xong mô hình AI', 'ok'); }
      catch (err) { toast(err.message || String(err), 'error'); }
      refresh();
    } }, `⬇ Tải trước (${missing.reduce((n, k) => n + st[k].mb, 0)} MB)`));
    if (cached) box.append(' ', h('button', { class: 'btn small', title: 'Xoá mô hình đã tải để giải phóng ổ đĩa; lần dùng sau sẽ tải lại', onclick: async () => { await O.clearModelCache(); toast('Đã xoá mô hình AI đã tải', 'ok'); refresh(); } }, '🗑 Xoá bản đã tải'));
  };
  refresh().catch((e) => { box.textContent = 'Không kiểm tra được: ' + (e.message || e); });
  return box;
}

// ---------- Giao diện ----------
export function appearanceDialog() {
  const body = h('div', {});
  const render = () => {
    body.innerHTML = '';
    body.append(h('h4', { style: { margin: '0 0 10px' } }, 'Chủ đề'));
    body.append(h('div', { class: 'theme-grid' }, Object.entries(THEMES).map(([k, t]) => {
      const [bg, a, b] = t.preview;
      const pv = h('div', { class: 'pv', style: { background: bg } },
        h('i', { style: { left: '6px', top: '6px', width: '30%', bottom: '6px', background: t.light ? '#ffffffaa' : '#ffffff14' } }),
        h('i', { style: { left: '42%', top: '8px', right: '8px', height: '22px', background: `linear-gradient(135deg, ${a}, ${b})` } }),
        h('i', { style: { left: '42%', top: '36px', width: '35%', height: '8px', background: a, opacity: 0.8 } }));
      return h('div', { class: 'theme-card' + (appearance.theme === k ? ' active' : ''), onclick: () => { setAppearance({ theme: k, radius: null }); render(); } }, pv, `${t.icon} ${t.name}`);
    })));
    body.append(h('h4', {}, 'Màu nhấn'));
    body.append(h('div', { class: 'swatches' }, ACCENTS.map(([n, c]) => h('button', { class: 'swatch' + (c ? '' : ' auto') + ((appearance.accent || null) === c ? ' active' : ''), title: n, style: c ? { background: c } : {}, onclick: () => { setAppearance({ accent: c }); render(); } }))));
    const th = THEMES[appearance.theme];
    const r = h('input', { type: 'range', min: 0, max: 24, value: appearance.radius ?? th.radius ?? 10 });
    const rv = h('span', { class: 'dim small' }, r.value + 'px');
    r.addEventListener('input', () => { rv.textContent = r.value + 'px'; setAppearance({ radius: +r.value }); });
    body.append(h('h4', {}, 'Bố cục'), h('div', { class: 'row' }, h('label', {}, 'Bo góc'), h('div', { class: 'ctl' }, r, rv)));
    const dens = h('div', { class: 'seg' }, [['compact', 'Gọn'], ['normal', 'Vừa'], ['comfy', 'Thoáng']].map(([k, l]) => h('button', { class: appearance.density === k ? 'active' : '', onclick: () => { setAppearance({ density: k }); render(); } }, l)));
    body.append(h('div', { class: 'row' }, h('label', {}, 'Mật độ'), h('div', { class: 'ctl' }, dens)));
    const tg = (label, key) => { const c = h('input', { type: 'checkbox', checked: !!appearance[key] }); c.addEventListener('change', () => setAppearance({ [key]: c.checked })); return h('label', { class: 'row', style: { cursor: 'pointer' } }, c, label); };
    body.append(tg('Hiện linh vật Mink', 'mascot'), tg('Giảm chuyển động', 'reduceMotion'));
    // ---- Hiệu năng ----
    body.append(h('h4', {}, 'Hiệu năng'));
    const eco = h('input', { type: 'checkbox', checked: perf.eco });
    eco.addEventListener('change', () => setPerf({ eco: eco.checked }));
    body.append(h('label', { class: 'row', style: { cursor: 'pointer' } }, eco, h('span', {}, '🍃 Chế độ tiết kiệm tài nguyên ', h('span', { class: 'dim small' }, '(xem trước 30fps & độ phân giải thấp, tắt nền mờ/hiệu ứng giao diện, giảm bộ đệm – hợp máy yếu, laptop chạy pin)'))));
    const useProxy = h('input', { type: 'checkbox', checked: perf.useProxy !== false });
    useProxy.addEventListener('change', () => setPerf({ useProxy: useProxy.checked }));
    body.append(h('label', { class: 'row', style: { cursor: 'pointer' } }, useProxy, h('span', {}, '⚡ Xem trước bằng Proxy ', h('span', { class: 'dim small' }, '(bản nháp 540p cho video nặng: tua & phát mượt, xuất vẫn dùng file gốc)'))));
    const autoProxy = h('input', { type: 'checkbox', checked: !!perf.autoProxy });
    autoProxy.addEventListener('change', () => { setPerf({ autoProxy: autoProxy.checked }); if (autoProxy.checked) bus.emit('media'); });
    body.append(h('label', { class: 'row', style: { cursor: 'pointer' } }, autoProxy, h('span', {}, 'Tự tạo Proxy cho video ≥ 1080p khi nhập ', h('span', { class: 'dim small' }, '(chạy nền lần lượt từng file; hoặc bấm ⚡ trên từng video trong thư viện)'))));
    const fpsSel = h('div', { class: 'seg' }, [[30, '30'], [60, '60'], [120, '120']].map(([k, l]) => h('button', { class: (perf.maxPreviewFps || 60) === k ? 'active' : '', onclick: () => { setPerf({ maxPreviewFps: k }); render(); } }, l)));
    body.append(h('div', { class: 'row' }, h('label', {}, 'FPS xem trước tối đa'), h('div', { class: 'ctl' }, fpsSel)));
    body.append(perfReportRow());
  };
  render();
  openDialog(h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' }, html: icon('brush', 18) + 'Giao diện' }), body,
    [h('button', { class: 'btn', onclick: () => { setAppearance({ theme: 'dark', accent: null, radius: null, density: 'normal', reduceMotion: false, mascot: true }); render(); } }, 'Mặc định'),
      h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Xong')], { width: 'min(700px, 94vw)' });
}

// ---------- Trợ giúp ----------
export function helpDialog() {
  const sc = SHORTCUT_DEFS.map((d) => [keysOf(d.id).map(prettyCombo).join(' hoặc ') || '—', d.label]);
  const pro = ['79 hiệu ứng video chia nhóm (Glitch, Retro, Ánh sáng, Nghệ thuật, Méo, Thời tiết…) + 135 chuyển cảnh (9 nhóm: Glitch & TV, Biến dạng, Ánh sáng & màu, Thiên nhiên…), có ô tìm kiếm', '58 mẫu chữ theo nhóm + 31 hoạt ảnh chữ theo từng ký tự (20 vào/ra + 11 lặp), chữ cong, khối 3D, viền kép, glitch RGB', 'Giọng đọc tiếng Việt AI miễn phí, chạy offline, không giới hạn ký tự', 'Phụ đề tự động khớp từng câu + karaoke sáng theo lời',
    'Kịch bản → video tự động (giọng + hình nền + phụ đề + chuyển cảnh)', 'Tự giảm nhạc nền khi có giọng nói (ducking)', 'Xoá khoảng lặng tự động (jump cut)',
    'Dò nhịp & cắt clip theo nhịp nhạc', 'Tự viết hiệu ứng bằng GLSL', 'Lớp điều chỉnh, 12 chế độ hoà trộn, mặt nạ, chroma key', 'Biểu đồ màu RGB, vùng an toàn TikTok',
    'Đổi giọng (14 kiểu), đo & chuẩn hoá độ to LUFS (BS.1770)', 'Khử ồn AI ngay trên máy (RNNoise / GTCRN)', 'Đường cong tốc độ (speed ramp) – hình và tiếng theo đường cong', 'Phát ngược clip (cả âm thanh)', 'Keyframe ◆ cho tham số hiệu ứng', 'Phụ đề tự động bằng Whisper chạy trên máy (tab Văn bản)', 'Tách nền AI giữ lại người, không cần phông xanh (tab Mặt nạ & Tách nền)',
    'Nhóm clip Ctrl+G · ripple (Shift+kéo mép) / roll (Alt+kéo mép) / slip (Alt+kéo thân) / slide (Alt+Shift+kéo thân) · phím tắt đổi được · nhập phông riêng · keyframe Bezier · mặt nạ vẽ tự do · EQ & nén âm thanh · xuất GIF / PNG / hàng đợi', 'Bám vật thể: chữ / nhãn dán tự đi theo vật trên video (tab Cơ bản → Bám vật thể) · Bỏ giọng / chỉ giữ giọng nhanh cho bài stereo (Công cụ Pro)', 'Hoạt ảnh vào/ra/lặp cho video–ảnh (39 vào, 39 ra, 26 lặp) + xem trước động khi rê chuột', 'Ghi màn hình / webcam (kèm micro) thêm thẳng vào timeline',
    'Clip ghép (Alt+G), tách giọng / nhạc nền bằng AI (Demucs), vang (reverb), xuất âm thanh riêng', 'Đường cong màu, cân bằng màu 3 vùng, HSL theo 8 dải màu', 'Scopes waveform / RGB parade / vectorscope, khớp màu 2 clip', 'Chỉnh video bằng văn bản (bỏ dòng phụ đề = cắt đoạn), dịch phụ đề trên máy, GIF / WebP động, 15 hình vẽ vector, mẫu dự án (nút “Mẫu”)',
    'LUT màu .cube chuẩn DaVinci/Premiere', 'Tách cảnh tự động', 'Proxy 540p: video 1080p/4K tua mượt trên máy yếu',
    'Xuất MP4/WebM tới 4K 60fps không watermark, mã hoá GPU, H.264/HEVC/AV1, bitrate & âm thanh tuỳ chỉnh, xuất kèm SRT/VTT/chương YouTube', 'Lưu dự án + media thành 1 file .mink'];
  openDialog('Trợ giúp & phím tắt', h('div', {},
    h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '12px' } }, mascot('dau', 80),
      h('div', {}, h('b', {}, 'MinkProCut – biên tập video miễn phí, riêng tư'), h('div', { class: 'hint' }, 'Mọi xử lý diễn ra trong trình duyệt của bạn. Không tải video lên máy chủ, không tài khoản, không watermark.'))),
    h('h4', {}, 'Phím tắt'),
    h('div', { class: 'shortcuts' }, sc.map(([k, d]) => h('div', {}, h('span', {}, d), h('span', { class: 'kbd' }, k)))),
    h('h4', {}, 'Tính năng Pro (miễn phí)'),
    h('ul', { class: 'feature-list' }, pro.map((x) => h('li', {}, x)))), [h('button', { class: 'btn', onclick: () => { dlg().close(); startTour(); } }, '🧭 Hướng dẫn nhanh'), h('button', { class: 'btn', onclick: () => shortcutDialog() }, '⌨ Tuỳ chỉnh phím tắt…'), h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Đã hiểu')]);
}

/** Hộp thoại đổi phím tắt: bấm vào một phím để thay, “＋” để thêm phím, “×” để gỡ */
export function shortcutDialog() {
  const list = h('div', { class: 'shortcuts edit' });
  let capturing = null;
  const stop = () => { capturing?.off(); capturing = null; };
  const capture = (id, idx, chip) => {
    stop();
    chip.textContent = 'Nhấn phím… (Esc: huỷ)';
    chip.classList.add('cap');
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { stop(); render(); return; }
      const c = comboOf(e);
      if (!c) return; // mới nhấn phím bổ trợ
      const cur = [...keysOf(id)];
      if (idx == null) cur.push(c); else cur[idx] = c;
      const other = SHORTCUT_DEFS.find((d) => d.id !== id && keysOf(d.id).includes(c));
      setKeys(id, [...new Set(cur)]);
      if (other) toast(`“${prettyCombo(c)}” đã chuyển từ “${other.label}” sang đây`, 'warn');
      stop(); render();
    };
    addEventListener('keydown', onKey, true);
    capturing = { off: () => removeEventListener('keydown', onKey, true) };
  };
  const render = () => {
    list.replaceChildren(...SHORTCUT_DEFS.map((d) => {
      const keys = keysOf(d.id);
      const chips = keys.map((k, i) => {
        const chip = h('button', { class: 'kbd chip', title: 'Bấm để đổi phím này' }, prettyCombo(k));
        chip.onclick = () => capture(d.id, i, chip);
        const x = h('button', { class: 'kbd-x', title: 'Gỡ phím này', onclick: () => { setKeys(d.id, keys.filter((_, j) => j !== i)); render(); } }, '×');
        return h('span', { class: 'chipwrap' }, chip, x);
      });
      const add = h('button', { class: 'kbd chip add', title: 'Thêm phím' }, '＋');
      add.onclick = () => capture(d.id, null, add);
      return h('div', {}, h('span', {}, d.label), h('span', { class: 'keys' }, ...chips, add));
    }));
  };
  render();
  openDialog('Tuỳ chỉnh phím tắt', h('div', {}, h('div', { class: 'hint', style: { marginBottom: '8px' } }, 'Bấm vào phím cần đổi rồi nhấn tổ hợp mới. Phím trùng sẽ được chuyển từ chức năng cũ sang chức năng này. Lưu tự động trên máy này.'), list),
    [h('button', { class: 'btn', title: 'Bảng phím CapCut Desktop (mặc định)', onclick: () => { resetKeys(); render(); toast('Đã dùng bộ phím CapCut', 'ok'); } }, 'Bộ phím CapCut'),
      h('button', { class: 'btn', title: 'S = tách clip, Ctrl+D = nhân bản (bản cũ)', onclick: () => { applyPreset('classic'); render(); toast('Đã dùng bộ phím cũ của MinkProCut', 'ok'); } }, 'Bộ phím cũ'),
      h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Xong')], { onClose: stop, width: '560px' });
}

// ---------- Chỉnh video bằng văn bản ----------
/** Danh sách dòng phụ đề: tích chọn dòng muốn bỏ → cắt đúng đoạn hình + tiếng đó khỏi dự án và dồn lại */
export function textEditDialog() {
  const lines = captionLines();
  if (!lines.length) { toast('Chưa có phụ đề. Tạo phụ đề tự động (tab Chữ) hoặc nhập SRT trước, rồi bỏ những dòng / từ không muốn giữ.', 'warn'); return; }
  const chosen = new Set();            // dòng bỏ cả dòng (dòng không có mốc từng từ)
  const chosenW = new Map();           // idDòng -> Set<i> từ bỏ
  const info = h('div', { class: 'dim small' });
  const list = h('div', { style: { maxHeight: '52vh', overflow: 'auto', display: 'grid', gap: '2px' } });
  const btn = h('button', { class: 'btn primary', disabled: true }, '✂ Cắt phần đã chọn');
  const rows = new Map();              // idDòng -> { cb, paint }
  const wordSet = (id) => chosenW.get(id) || chosenW.set(id, new Set()).get(id);
  const refresh = () => {
    let sec = lines.filter((l) => chosen.has(l.id)).reduce((n, l) => n + (l.end - l.start), 0), nw = 0;
    for (const l of lines) { const set = chosenW.get(l.id); if (!set?.size) continue; for (const w of l.words) if (set.has(w.i)) { nw++; sec += w.end - w.start; } }
    const total = chosen.size + nw;
    info.textContent = total ? `Đã chọn ${chosen.size} dòng${nw ? ` + ${nw} từ` : ''} · khoảng ${sec.toFixed(1)} giây sẽ bị cắt` : `${lines.length} dòng · tích dòng, hoặc bấm từng từ để bỏ`;
    btn.disabled = !total;
  };
  const tools = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '6px 0' } },
    h('button', { class: 'btn small', title: 'Dòng chỉ gồm từ đệm (ừm, à, ờ, uh…) và dòng lặp y hệt dòng trước', onclick: () => {
      const ids = suggestRemovable(lines); for (const id of ids) rows.get(id)?.set(true);
      toast(ids.length ? `Đã chọn ${ids.length} dòng thừa — xem lại rồi bấm Cắt` : 'Không thấy dòng từ đệm / lặp nào', ids.length ? 'ok' : 'info');
    } }, '✨ Chọn dòng thừa (ừm, à, lặp)'),
    lines.some((l) => l.words) ? h('button', { class: 'btn small', title: 'Từng từ đệm (ừm, à, ờ, uh…) nằm giữa câu', onclick: () => {
      const m = suggestFillerWords(lines); let n = 0;
      for (const [id, set] of m) for (const i of set) { rows.get(id)?.setWord(i, true); n++; }
      toast(n ? `Đã chọn ${n} từ đệm — xem lại rồi bấm Cắt` : 'Không thấy từ đệm nào', n ? 'ok' : 'info');
    } }, '✨ Chọn từ đệm (ừm, à…)') : null,
    h('button', { class: 'btn small', onclick: () => { for (const r of rows.values()) r.set(false); } }, 'Bỏ chọn hết'));
  for (const l of lines) {
    const cb = h('input', { type: 'checkbox' });
    const txt = h('span', { style: { flex: 1, cursor: 'pointer', lineHeight: '1.7' }, title: l.words ? 'Bấm từng từ để bỏ từ đó · bấm giờ bên trái để nhảy tới' : 'Nhấp để nghe / xem đoạn này', onclick: () => { if (!l.words) player.seek(l.start); } });
    const spans = new Map();
    if (l.words) {
      for (const w of l.words) {
        const sp = h('span', { class: 'wd', title: `${w.text} · ${w.start.toFixed(2)}s`, onclick: (e) => { e.preventDefault(); setWord(w.i, !wordSet(l.id).has(w.i)); } }, w.text);
        spans.set(w.i, sp); txt.append(sp, ' ');
      }
    } else txt.textContent = l.text.replace(/\n/g, ' ');
    const paintWord = (i) => { const sp = spans.get(i); const on = chosenW.get(l.id)?.has(i); sp.classList.toggle('cut', !!on); };
    const setWord = (i, on) => {
      const set = wordSet(l.id); on ? set.add(i) : set.delete(i);
      paintWord(i);
      const all = l.words.every((w) => set.has(w.i)); cb.checked = all; cb.indeterminate = !all && set.size > 0;
      refresh();
    };
    const set = (on) => {
      if (l.words) { for (const w of l.words) { const s = wordSet(l.id); on ? s.add(w.i) : s.delete(w.i); paintWord(w.i); } cb.checked = on; cb.indeterminate = false; refresh(); return; }
      on ? chosen.add(l.id) : chosen.delete(l.id); cb.checked = on;
      txt.style.textDecoration = on ? 'line-through' : ''; txt.style.opacity = on ? '.45' : '';
      refresh();
    };
    cb.addEventListener('change', () => set(cb.checked));
    rows.set(l.id, { cb, set, setWord });
    list.append(h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '3px 4px' } },
      cb, h('span', { class: 'dim small', style: { width: '48px', fontVariantNumeric: 'tabular-nums', cursor: 'pointer' }, title: 'Nhảy tới dòng này', onclick: (e) => { e.preventDefault(); player.seek(l.start); } }, fmtTime(l.start, 30, false)), txt));
  }
  btn.addEventListener('click', () => {
    const { sec, nLines, nWords } = cutCaptions({ ids: [...chosen], words: chosenW });
    toast(`Đã cắt ${nLines ? nLines + ' dòng' : ''}${nLines && nWords ? ' + ' : ''}${nWords ? nWords + ' từ' : ''} · ${sec.toFixed(1)} giây`, 'ok');
    dlg().close();
  });
  refresh();
  return openDialog('✂ Chỉnh video bằng văn bản',
    h('div', {}, h('div', { class: 'hint' }, 'Phụ đề tạo tự động có mốc từng từ: bấm vào từ muốn bỏ (gạch ngang), hoặc tích cả dòng. Phụ đề nhập từ SRT chỉ cắt được theo dòng. Đoạn hình và tiếng ở đúng khoảng thời gian bị bỏ sẽ cắt khỏi mọi track và phần sau tự dồn lại (hoàn tác bằng Ctrl+Z). Muốn sửa chữ thì chọn dòng phụ đề trên timeline.'), tools, info, list),
    [btn, h('button', { class: 'btn', onclick: () => dlg().close() }, 'Đóng')], { width: '560px' });
}

// ---------- Mẫu dự án ----------
/** onUse(project): bên gọi thay dự án hiện tại bằng dự án sinh từ mẫu */
export async function templatesDialog(onUse) {
  const list = h('div', { style: { display: 'grid', gap: '6px', maxHeight: '45vh', overflow: 'auto' } });
  const nameIn = h('input', { type: 'text', placeholder: 'Tên mẫu (vd. Intro kênh, Phụ đề + logo)', style: { flex: 1 } });
  const saveBtn = h('button', { class: 'btn primary' }, '💾 Lưu dự án hiện tại làm mẫu');
  const draw = async () => {
    const all = await listTemplates();
    list.replaceChildren(...(all.length ? all.map((t) => h('div', { class: 'card', style: { display: 'flex', gap: '8px', alignItems: 'center' } },
      h('div', { style: { flex: 1 } }, h('b', {}, t.name), h('div', { class: 'dim small' }, `${t.width}×${t.height} · ${t.fps} fps · ${t.clips} lớp · ${new Date(t.created).toLocaleDateString('vi-VN')}`)),
      h('button', { class: 'btn small primary', onclick: async () => {
        if (!confirm('Dùng mẫu này? Dự án hiện tại sẽ bị thay thế (hãy “Lưu file” trước nếu cần).')) return;
        try { const p = await instantiateTemplate(t.id); dlg().close(); await onUse(p); toast(`Đã tạo dự án từ mẫu “${t.name}”`, 'ok'); }
        catch (e) { toast(e.message, 'error'); }
      } }, 'Dùng'),
      h('button', { class: 'btn small', title: 'Xoá mẫu', onclick: async () => { if (confirm(`Xoá mẫu “${t.name}”?`)) { await deleteTemplate(t.id); draw(); } } }, '🗑')))
      : [h('div', { class: 'hint' }, 'Chưa có mẫu nào. Dựng sẵn chữ, nhãn dán, hình vẽ, lớp điều chỉnh rồi lưu lại để dùng cho các video sau.')]));
  };
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const r = await saveTemplate(nameIn.value.trim() || `Mẫu ${new Date().toLocaleDateString('vi-VN')}`);
      toast(`Đã lưu mẫu “${r.name}” (${r.clips} lớp${r.dropped ? `, bỏ ${r.dropped} clip video / âm thanh / ảnh nhập` : ''})`, 'ok');
      nameIn.value = ''; await draw();
    } catch (e) { toast('Không lưu được mẫu: ' + e.message, 'error'); }
    saveBtn.disabled = false;
  });
  await draw();
  return openDialog('📑 Mẫu dự án',
    h('div', {}, h('h4', { style: { margin: '0 0 8px' } }, 'Mẫu dựng sẵn'),
      templateGrid(async (p, tpl) => { dlg().close(); await onUse(p); toast(`Đã tạo dự án từ mẫu “${tpl.name}” — ${tpl.layers.some((L) => L.t === 'slot') ? 'chọn từng “Ô nội dung” rồi dùng “Thay clip” để điền nội dung' : 'thả clip của bạn vào track “Video chính”'}`, 'ok', 6000); }),
      h('h4', { style: { margin: '16px 0 6px' } }, 'Mẫu của bạn'), h('div', { class: 'hint' }, 'Mẫu giữ khung hình, tốc độ khung, chữ, nhãn dán, hình vẽ, lớp điều chỉnh và hiệu ứng. Video, âm thanh và ảnh bạn nhập không nằm trong mẫu (bạn thêm lại cho từng video). Phông chữ tự cài không đi kèm mẫu.'),
      h('div', { style: { display: 'flex', gap: '8px', margin: '10px 0' } }, nameIn, saveBtn), list),
    [h('button', { class: 'btn', onclick: () => dlg().close() }, 'Đóng')], { width: 'min(760px, 94vw)' });
}
