// Hộp thoại "Công cụ file âm thanh": gộp nhiều file thành một · chia một file thành nhiều file · lưu WAV / MP3 / M4A
import { h, fmtTime } from '../core/util.js';
import { state, toast } from '../core/store.js';
import { saveBlob } from '../core/native.js';
import { ensureAudio, addMedia } from '../media/library.js';
import { addMediaClip } from '../core/actions.js';
import { zipStore } from '../engine/exporter.js';
import { openDialog } from './dialogs.js';
import { concatAudio, sliceAudio, splitPlan, encodeAs, decodeFile } from '../tools/audiofile.js';

const FMT = [['mp3', 'MP3'], ['wav', 'WAV (không nén)'], ['m4a', 'M4A (AAC)']];
const baseName = (n) => String(n || 'am-thanh').replace(/\.[^.]+$/, '');
/** "1:30, 3:05.5, 200" → [90, 185.5, 200] */
export function parseTimes(s) {
  return String(s || '').split(/[\s,;]+/).filter(Boolean).map((x) => x.split(':').reduce((a, v) => a * 60 + parseFloat(v), 0)).filter((v) => isFinite(v));
}

export function audioToolDialog() {
  const src = []; // { name, buf }
  const st = { tab: 'merge', fmt: 'mp3', kbps: 192, gap: 0, xf: 0, mode: 'every', every: 60, count: 2, points: '', minSilence: 1.2, thDb: -45, pick: 0 };
  const body = h('div', { class: 'at-body' });
  const status = h('div', { class: 'dim small at-status' });
  const lib = () => Object.values(state.project.media).filter((m) => m.type === 'audio' || (m.type === 'video' && m.hasAudio !== false));

  async function addFiles(files) {
    for (const f of files) {
      try { status.textContent = `Đang đọc ${f.name}…`; src.push({ name: f.name, buf: await decodeFile(f) }); }
      catch { toast(`Không đọc được “${f.name}” (không phải file âm thanh / video?)`, 'warn'); }
    }
    status.textContent = ''; draw();
  }
  async function addLib(id) {
    const m = state.project.media[id]; if (!m) return;
    status.textContent = `Đang giải mã ${m.name}…`;
    const buf = await ensureAudio(id);
    status.textContent = '';
    if (buf) { src.push({ name: m.name, buf }); draw(); } else toast('Media này không có âm thanh đọc được', 'warn');
  }
  const total = () => src.reduce((n, s) => n + s.buf.duration, 0);

  const filePick = h('input', { type: 'file', accept: 'audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac', multiple: true, hidden: true, onchange: (e) => { addFiles([...e.target.files]); e.target.value = ''; } });
  const sourceBar = () => h('div', { class: 'at-add' },
    h('button', { class: 'btn', onclick: () => filePick.click() }, '＋ Thêm file…'),
    (() => {
      const sel = h('select', { title: 'Lấy âm thanh từ media đã nhập trong dự án', onchange: (e) => { if (e.target.value) addLib(e.target.value); e.target.value = ''; } },
        h('option', { value: '' }, '＋ Từ thư viện dự án…'), ...lib().map((m) => h('option', { value: m.id }, m.name)));
      return sel;
    })(),
    src.length ? h('button', { class: 'btn ghost', onclick: () => { src.length = 0; draw(); } }, 'Xoá hết') : '');

  const fmtRow = () => h('div', { class: 'row' },
    h('label', {}, 'Định dạng'), h('select', { onchange: (e) => { st.fmt = e.target.value; draw(); } }, ...FMT.map(([v, l]) => h('option', { value: v, selected: v === st.fmt }, l))),
    st.fmt === 'wav' ? '' : [h('label', {}, 'Chất lượng'), h('select', { onchange: (e) => { st.kbps = +e.target.value; } }, ...[96, 128, 160, 192, 256, 320].map((k) => h('option', { value: k, selected: k === st.kbps }, k + ' kbps')))]);
  const num = (label, key, props = {}, hint = '') => h('div', { class: 'row' }, h('label', {}, label),
    h('input', { type: 'number', value: st[key], ...props, onchange: (e) => { st[key] = +e.target.value; draw(); } }), hint ? h('span', { class: 'dim small' }, hint) : '');

  function mergeTab() {
    const list = src.map((s, i) => h('div', { class: 'at-item' },
      h('span', { class: 'n' }, i + 1), h('span', { class: 'nm', title: s.name }, s.name), h('span', { class: 'dim' }, fmtTime(s.buf.duration, 30, false)),
      h('button', { class: 'ibtn', title: 'Lên', disabled: i === 0, onclick: () => { [src[i - 1], src[i]] = [src[i], src[i - 1]]; draw(); } }, '↑'),
      h('button', { class: 'ibtn', title: 'Xuống', disabled: i === src.length - 1, onclick: () => { [src[i + 1], src[i]] = [src[i], src[i + 1]]; draw(); } }, '↓'),
      h('button', { class: 'ibtn', title: 'Bỏ', onclick: () => { src.splice(i, 1); draw(); } }, '✕')));
    const build = async () => {
      status.textContent = 'Đang ghép…';
      return concatAudio(src.map((s) => s.buf), { gap: st.gap, crossfade: st.xf });
    };
    return h('div', {},
      h('p', { class: 'dim small' }, 'Thêm hai hay nhiều file, sắp thứ tự bằng ↑ ↓, rồi gộp thành MỘT file âm thanh (nối tiếp, có thể chồng mờ giữa các file).'),
      sourceBar(), h('div', { class: 'at-list' }, list.length ? list : h('div', { class: 'dim at-empty' }, 'Chưa có file nào')),
      src.length ? h('div', { class: 'dim small' }, `${src.length} file · tổng ${fmtTime(total() + st.gap * Math.max(0, src.length - 1) - st.xf * Math.max(0, src.length - 1), 30, false)}`) : '',
      num('Khoảng lặng giữa các file (giây)', 'gap', { min: 0, max: 30, step: 0.1 }),
      num('Chồng mờ giữa các file (giây)', 'xf', { min: 0, max: 10, step: 0.1 }, 'crossfade; 0 = nối thẳng'),
      fmtRow(),
      h('div', { class: 'at-act' },
        h('button', { class: 'btn primary', disabled: src.length < 2, onclick: async () => {
          try {
            const buf = await build(); status.textContent = 'Đang mã hoá…';
            const out = await encodeAs(buf, st.fmt, { kbps: st.kbps });
            const r = await saveBlob(out.blob, baseName(src[0].name) + '-gop', out.type);
            status.textContent = r ? `✅ Đã lưu ${r.name}` : 'Đã huỷ.';
          } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
        } }, '💾 Gộp & lưu file'),
        h('button', { class: 'btn', disabled: src.length < 2, title: 'Ghép xong thêm vào thư viện và timeline (tại đầu phát)', onclick: async () => {
          try {
            const buf = await build(); status.textContent = 'Đang mã hoá…';
            const out = await encodeAs(buf, 'wav');
            const meta = await addMedia(out.blob, { type: 'audio', name: baseName(src[0].name) + ' (gộp).wav' });
            addMediaClip(meta.id);
            status.textContent = '✅ Đã thêm vào timeline'; toast('Đã thêm file gộp vào timeline');
          } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
        } }, '➕ Gộp & thêm vào timeline')));
  }

  function splitTab() {
    if (st.pick >= src.length) st.pick = 0;
    const cur = src[st.pick];
    let plan = [];
    if (cur) plan = splitPlan(cur.buf, st.mode, { every: st.every, count: st.count, points: parseTimes(st.points), minSilence: st.minSilence, thresholdDb: st.thDb });
    const modes = [['every', 'Mỗi N giây'], ['count', 'Chia đều thành N phần'], ['points', 'Theo mốc thời gian'], ['silence', 'Tại khoảng lặng']];
    const nm = (i) => `${baseName(cur.name)}_${String(i + 1).padStart(2, '0')}`;
    return h('div', {},
      h('p', { class: 'dim small' }, 'Chọn một file rồi chia thành nhiều file nhỏ (podcast, bản ghi dài, album…). Kết quả lưu gọn trong một file .zip, hoặc thêm thẳng vào timeline.'),
      sourceBar(),
      src.length > 1 ? h('div', { class: 'row' }, h('label', {}, 'File cần chia'), h('select', { onchange: (e) => { st.pick = +e.target.value; draw(); } }, ...src.map((s, i) => h('option', { value: i, selected: i === st.pick }, s.name)))) : '',
      cur ? h('div', { class: 'dim small' }, `${cur.name} · ${fmtTime(cur.buf.duration, 30, false)}`) : h('div', { class: 'dim at-empty' }, 'Chưa có file nào'),
      h('div', { class: 'row' }, h('label', {}, 'Cách chia'), h('select', { onchange: (e) => { st.mode = e.target.value; draw(); } }, ...modes.map(([v, l]) => h('option', { value: v, selected: v === st.mode }, l)))),
      st.mode === 'every' ? num('Độ dài mỗi phần (giây)', 'every', { min: 1, step: 1 }) : '',
      st.mode === 'count' ? num('Số phần', 'count', { min: 2, max: 200, step: 1 }) : '',
      st.mode === 'points' ? h('div', { class: 'row' }, h('label', {}, 'Mốc cắt'), h('input', { type: 'text', value: st.points, placeholder: '1:30, 3:05, 200', style: 'flex:1', onchange: (e) => { st.points = e.target.value; draw(); } }), h('span', { class: 'dim small' }, 'phút:giây hoặc giây, cách nhau bằng dấu phẩy')) : '',
      st.mode === 'silence' ? [num('Khoảng lặng tối thiểu (giây)', 'minSilence', { min: 0.3, step: 0.1 }), num('Ngưỡng lặng (dB)', 'thDb', { min: -80, max: -20, step: 1 }, 'càng âm càng nhạy với tiếng nhỏ')] : '',
      cur ? h('div', { class: 'at-list' }, plan.length > 1 ? plan.map(([a, b], i) => h('div', { class: 'at-item' }, h('span', { class: 'n' }, i + 1), h('span', { class: 'nm' }, nm(i)), h('span', { class: 'dim' }, `${fmtTime(a, 30, false)} → ${fmtTime(b, 30, false)}  (${(b - a).toFixed(1)}s)`))) : h('div', { class: 'dim at-empty' }, 'Chưa có điểm cắt nào theo cách chia này')) : '',
      fmtRow(),
      h('div', { class: 'at-act' },
        h('button', { class: 'btn primary', disabled: !cur || plan.length < 2, onclick: async () => {
          try {
            const files = [];
            for (let i = 0; i < plan.length; i++) {
              status.textContent = `Đang mã hoá phần ${i + 1}/${plan.length}…`;
              const out = await encodeAs(sliceAudio(cur.buf, plan[i][0], plan[i][1]), st.fmt, { kbps: st.kbps });
              files.push({ name: `${nm(i)}.${out.type}`, data: new Uint8Array(await out.blob.arrayBuffer()) });
              await new Promise((r) => setTimeout(r, 0));
            }
            const r = await saveBlob(zipStore(files), baseName(cur.name) + '-chia', 'zip');
            status.textContent = r ? `✅ Đã lưu ${r.name} (${files.length} file)` : 'Đã huỷ.';
          } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
        } }, `💾 Chia & lưu .zip${plan.length > 1 ? ` (${plan.length} file)` : ''}`),
        h('button', { class: 'btn', disabled: !cur || plan.length < 2, title: 'Mỗi phần thành một clip âm thanh mới, xếp nối tiếp từ đầu phát', onclick: async () => {
          try {
            let t = state.time;
            for (let i = 0; i < plan.length; i++) {
              const out = await encodeAs(sliceAudio(cur.buf, plan[i][0], plan[i][1]), 'wav');
              const meta = await addMedia(out.blob, { type: 'audio', name: nm(i) + '.wav' });
              const c = addMediaClip(meta.id, { start: t, noCommit: i < plan.length - 1 });
              t = c.start + c.duration;
            }
            status.textContent = `✅ Đã thêm ${plan.length} clip vào timeline`; toast(`Đã thêm ${plan.length} phần vào timeline`);
          } catch (e) { status.textContent = '⚠ ' + (e.message || e); }
        } }, '➕ Thêm các phần vào timeline')));
  }

  function draw() {
    body.replaceChildren(
      h('div', { class: 'at-tabs' },
        h('button', { class: 'btn' + (st.tab === 'merge' ? ' primary' : ' ghost'), onclick: () => { st.tab = 'merge'; draw(); } }, '🔗 Gộp nhiều file → 1'),
        h('button', { class: 'btn' + (st.tab === 'split' ? ' primary' : ' ghost'), onclick: () => { st.tab = 'split'; draw(); } }, '✂ Chia 1 file → nhiều')),
      st.tab === 'merge' ? mergeTab() : splitTab(), status, filePick);
  }
  draw();
  const d = openDialog('🎵 Công cụ file âm thanh', body, [h('button', { class: 'btn', onclick: () => d.close() }, 'Đóng')], { width: 'min(680px, 94vw)' });
  return d;
}
