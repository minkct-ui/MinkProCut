// Hộp thoại: xuất video, cài đặt dự án, giao diện (theme), trợ giúp
import { state, commit, toast } from '../core/store.js';
import { h, fmtTime } from '../core/util.js';
import { pickSaveTarget, saveBlob, revealFile, isDesktop } from '../core/native.js';
import { projectDuration, ASPECTS } from '../core/model.js';
import { exportVideo, mixAudio } from '../engine/exporter.js';
import { audioBufferToWav } from '../media/library.js';
import { changeAspect } from '../core/actions.js';
import { player } from '../engine/playback.js';
import { THEMES, ACCENTS, appearance, setAppearance } from './theme.js';
import { perf, setPerf } from '../core/perf.js';
import { mascot, icon } from './icons.js';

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
export function exportDialog() {
  const p = state.project;
  const dur = projectDuration(p);
  if (dur <= 0) return toast('Timeline trống – hãy thêm media trước', 'warn');
  const short = Math.min(p.width, p.height);
  const res = [['project', `Gốc dự án (${p.width}×${p.height})`], ['480', '480p'], ['720', '720p HD'], ['1080', '1080p Full HD'], ['1440', '2K'], ['2160', '4K UHD']];
  const o = { res: short >= 1080 ? '1080' : 'project', fps: p.fps, quality: 'high', format: 'mp4', range: 'all' };
  const mk = (label, opts, key) => {
    const s = h('select', {}, opts.map(([k, l]) => h('option', { value: k, selected: String(k) === String(o[key]) }, l)));
    s.addEventListener('change', () => { o[key] = s.value; info(); });
    return h('div', { class: 'row' }, h('label', {}, label), h('div', { class: 'ctl' }, s));
  };
  const sizeOf = () => {
    if (o.res === 'project') return [p.width, p.height];
    const k = +o.res / short;
    return [Math.round((p.width * k) / 2) * 2, Math.round((p.height * k) / 2) * 2];
  };
  const bitrate = () => {
    const [w, hh] = sizeOf();
    const bpp = { low: 0.05, medium: 0.08, high: 0.12, max: 0.2 }[o.quality];
    return Math.round(w * hh * o.fps * bpp);
  };
  const infoEl = h('div', { class: 'hint' });
  const range = () => (o.range === 'io' && (p.inPoint != null || p.outPoint != null) ? [p.inPoint ?? 0, p.outPoint ?? dur] : [0, dur]);
  const info = () => {
    const [w, hh] = sizeOf(); const [a, b] = range();
    infoEl.textContent = `${w}×${hh} · ${o.fps} fps · ~${(bitrate() / 1e6).toFixed(1)} Mbps · ${fmtTime(b - a, o.fps)} · dung lượng ước tính ~${(((bitrate() + 192000) * (b - a)) / 8 / 1048576).toFixed(0)} MB`;
  };
  const prog = h('div', { class: 'progress' }, h('div'));
  const status = h('div', { class: 'dim small' }, 'Sẵn sàng. Video xuất KHÔNG có watermark.');
  const work = h('div', { class: 'mascot-card hidden' }, mascot('doc', 90));
  const body = h('div', {},
    mk('Định dạng', [['mp4', 'MP4 (H.264/AAC – phổ biến nhất)'], ['webm', 'WebM (VP9/Opus)']], 'format'),
    mk('Độ phân giải', res, 'res'),
    mk('Khung hình/giây', [[24, '24'], [25, '25'], [30, '30'], [50, '50'], [60, '60']], 'fps'),
    mk('Chất lượng', [['low', 'Thấp (nhẹ)'], ['medium', 'Trung bình'], ['high', 'Cao (khuyên dùng)'], ['max', 'Rất cao']], 'quality'),
    mk('Phạm vi', [['all', 'Toàn bộ'], ['io', 'Vùng In/Out']], 'range'),
    infoEl, work, prog, status);
  info();
  let ctrl = null;
  const go = h('button', { class: 'btn primary', html: icon('download', 16) + '<span>Bắt đầu xuất</span>' });
  const cancel = h('button', { class: 'btn', onclick: () => { if (ctrl) ctrl.abort(); else dlg().close(); } }, 'Huỷ');
  const extra = [
    h('button', { class: 'btn ghost', title: 'Chỉ xuất âm thanh', onclick: async () => {
      status.textContent = 'Đang trộn âm thanh…';
      const [a, b] = range();
      const buf = await mixAudio(p, a, b);
      const r = await saveBlob(audioBufferToWav(buf), p.name, 'wav');
      status.textContent = r ? `✅ Đã xuất ${r.name}` : 'Đã huỷ.';
    } }, '🎵 Chỉ WAV'),
    h('button', { class: 'btn ghost', title: 'Ảnh khung hiện tại (làm thumbnail)', onclick: async () => {
      const blob = await window.__mink.preview.snapshot();
      await saveBlob(blob, `${p.name}-${state.time.toFixed(2)}s`, 'png');
    } }, '🖼 Ảnh khung'),
  ];
  go.addEventListener('click', async () => {
    go.disabled = true; player.pause();
    // chọn nơi lưu trước: video được ghi thẳng xuống ổ đĩa trong lúc xuất (không giữ trong RAM)
    let sink;
    try { sink = await pickSaveTarget(p.name, o.format); }
    catch (e) { console.warn(e); sink = undefined; }
    if (sink === null) { go.disabled = false; return; }
    ctrl = new AbortController();
    work.classList.remove('hidden');
    const [w, hh] = sizeOf(); const [a, b] = range();
    const t0 = performance.now();
    try {
      const out = await exportVideo(JSON.parse(JSON.stringify(p)), {
        width: w, height: hh, fps: +o.fps, bitrate: bitrate(), format: o.format, t0: a, t1: b, signal: ctrl.signal, sink,
        onProgress: (k, msg) => { prog.firstChild.style.width = k * 100 + '%'; status.textContent = msg; },
      });
      let name = sink?.name;
      if (out.blob) { const r = await saveBlob(out.blob, p.name, o.format); name = r?.name; }
      prog.firstChild.style.width = '100%';
      const openBtn = sink?.path && isDesktop() ? h('button', { class: 'btn small', onclick: () => revealFile(sink.path) }, '📂 Mở thư mục') : '';
      work.replaceChildren(mascot('mung', 100), h('div', {}, h('b', {}, 'Xuất xong! 🎉'), h('div', { class: 'dim small' }, name || ''), openBtn));
      status.textContent = `✅ Hoàn tất trong ${((performance.now() - t0) / 1000).toFixed(1)}s · ${out.codec}${out.audioCodec ? ' + ' + out.audioCodec : ''}${sink ? ' · ghi trực tiếp xuống ổ đĩa' : ''}`;
      toast('Đã xuất video!', 'ok');
    } catch (e) {
      console.error(e);
      work.replaceChildren(mascot('loi', 90));
      status.textContent = e.name === 'AbortError' ? 'Đã huỷ.' : '❌ ' + e.message;
    } finally { go.disabled = false; ctrl = null; }
  });
  openDialog('Xuất video', body, [...extra, h('div', { class: 'grow' }), cancel, go]);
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
    const fpsSel = h('div', { class: 'seg' }, [[30, '30'], [60, '60'], [120, '120']].map(([k, l]) => h('button', { class: (perf.maxPreviewFps || 60) === k ? 'active' : '', onclick: () => { setPerf({ maxPreviewFps: k }); render(); } }, l)));
    body.append(h('div', { class: 'row' }, h('label', {}, 'FPS xem trước tối đa'), h('div', { class: 'ctl' }, fpsSel)));
  };
  render();
  openDialog(h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' }, html: icon('brush', 18) + 'Giao diện' }), body,
    [h('button', { class: 'btn', onclick: () => { setAppearance({ theme: 'dark', accent: null, radius: null, density: 'normal', reduceMotion: false, mascot: true }); render(); } }, 'Mặc định'),
      h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Xong')], { width: 'min(700px, 94vw)' });
}

// ---------- Trợ giúp ----------
export function helpDialog() {
  const sc = [['Space', 'Phát / dừng'], ['← / →', 'Lùi / tiến 1 khung'], ['Shift + ← / →', 'Lùi / tiến 1 giây'], ['Home / End', 'Về đầu / cuối'],
    ['S hoặc Ctrl+B', 'Tách clip'], ['Delete', 'Xoá'], ['Shift+Delete', 'Xoá & dồn'], ['Ctrl+D', 'Nhân bản'], ['Ctrl+C / Ctrl+V', 'Sao chép / dán'],
    ['Ctrl+Z / Ctrl+Shift+Z', 'Hoàn tác / làm lại'], ['Ctrl+A', 'Chọn tất cả'], ['M', 'Thêm mốc'], ['I / O', 'Điểm In / Out'], ['N', 'Bật/tắt hít dính'],
    ['+ / -', 'Phóng to / thu nhỏ timeline'], ['Shift+Z', 'Vừa khung timeline'], ['Ctrl+E', 'Xuất video'], ['Ctrl+S', 'Lưu file dự án'], ['J / K / L', 'Lùi 5s / dừng / tiến 5s'], ['? hoặc F1', 'Trợ giúp']];
  const pro = ['Giọng đọc tiếng Việt AI miễn phí, chạy offline, không giới hạn ký tự', 'Phụ đề tự động khớp từng câu + karaoke sáng theo lời',
    'Kịch bản → video tự động (giọng + hình nền + phụ đề + chuyển cảnh)', 'Tự giảm nhạc nền khi có giọng nói (ducking)', 'Xoá khoảng lặng tự động (jump cut)',
    'Dò nhịp & cắt clip theo nhịp nhạc', 'Tự viết hiệu ứng bằng GLSL', 'Lớp điều chỉnh, 12 chế độ hoà trộn, mặt nạ, chroma key', 'Biểu đồ màu RGB, vùng an toàn TikTok',
    'Đổi giọng (14 kiểu), chuẩn hoá âm lượng', 'Xuất MP4/WebM tới 4K 60fps không watermark, xuất SRT/VTT/chương YouTube', 'Lưu dự án + media thành 1 file .mink'];
  openDialog('Trợ giúp & phím tắt', h('div', {},
    h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '12px' } }, mascot('dau', 80),
      h('div', {}, h('b', {}, 'MinkProCut – biên tập video miễn phí, riêng tư'), h('div', { class: 'hint' }, 'Mọi xử lý diễn ra trong trình duyệt của bạn. Không tải video lên máy chủ, không tài khoản, không watermark.'))),
    h('h4', {}, 'Phím tắt'),
    h('div', { class: 'shortcuts' }, sc.map(([k, d]) => h('div', {}, h('span', {}, d), h('span', { class: 'kbd' }, k)))),
    h('h4', {}, 'Tính năng Pro (miễn phí)'),
    h('ul', { class: 'feature-list' }, pro.map((x) => h('li', {}, x)))), [h('button', { class: 'btn primary', onclick: () => dlg().close() }, 'Đã hiểu')]);
}
