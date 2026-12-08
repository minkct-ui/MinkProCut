// Hộp thoại Dựng đa camera: ô xem mọi góc máy cùng lúc + màn hình chương trình; nhấn phím 1–9 (hoặc nhấp ô góc) để cắt sang góc đó tại đầu phát.
// Cách dùng: đặt các góc máy lên các track (chồng nhau, nên đã đồng bộ), chọn chúng rồi mở hộp thoại; phát và bấm số theo hình; Áp dụng.
import { state, toast, touch, discardChanges, scopeDepth } from '../core/store.js';
import { h, fmtTime } from '../core/util.js';
import { findClip, clipEnd } from '../core/model.js';
import { selectedClips, syncByAudio } from '../core/actions.js';
import { bakeMulticam, unbakeMulticam, normalizeCuts, angleAt, anglesSpan, MAX_ANGLES } from '../core/multicam.js';
import { player } from '../engine/playback.js';
import { openDialog } from './dialogs.js';

const TILE_W = 192, TILE_H = 108;

/** opts.restore = id lần dựng cũ cần sửa lại */
export function multicamDialog(opts = {}) {
  if (scopeDepth()) return toast('Hãy thoát khỏi clip lồng trước khi dựng đa camera', 'warn');
  let angleIds, cuts = [], audio = 'follow', restored = false;
  if (opts.restore) {
    const r = unbakeMulticam(opts.restore);
    if (!r) return toast('Không tìm thấy dữ liệu đa camera để sửa lại', 'warn');
    ({ angleIds, cuts, audio } = r); restored = true; touch();
  } else {
    const sel = selectedClips((c) => c.type === 'video');
    if (sel.length < 2) return toast('Chọn 2 clip video trở lên (mỗi clip là một góc máy, đặt chồng nhau trên các track)', 'warn');
    angleIds = sel.map((x) => x.clip.id).slice(0, MAX_ANGLES);
  }
  const clips = () => angleIds.map((id) => findClip(state.project, id)?.clip).filter(Boolean);
  const origMuted = new Map(clips().map((c) => [c.id, c.muted]));
  const restoreMuted = () => { for (const c of clips()) if (origMuted.has(c.id)) c.muted = origMuted.get(c.id); };
  let span = anglesSpan(clips());
  const norm = () => normalizeCuts(cuts, span[0], span[1], angleIds.length);
  let applied = false, raf = 0, alive = true;

  // ---- giao diện ----
  const mkCanvas = (w, hh) => h('canvas', { width: w, height: hh, style: { width: w + 'px', height: hh + 'px', background: '#000', borderRadius: '6px', display: 'block' } });
  const prog = mkCanvas(TILE_W * 2 + 8, TILE_H * 2 + 8);
  const tiles = angleIds.map((id, i) => {
    const cv = mkCanvas(TILE_W, TILE_H);
    const box = h('div', { class: 'mc-tile', 'data-angle': i, title: `Cắt sang góc ${i + 1} (phím ${i + 1})`, style: { position: 'relative', cursor: 'pointer', border: '2px solid transparent', borderRadius: '8px', padding: '2px' }, onclick: () => cutTo(i) },
      cv, h('div', { style: { position: 'absolute', left: '8px', top: '6px', background: '#000a', color: '#fff', borderRadius: '4px', padding: '0 6px', fontSize: '12px', fontWeight: 700 } }, String(i + 1)));
    return { box, cv, ctx: cv.getContext('2d') };
  });
  const progCtx = prog.getContext('2d');
  const timeEl = h('span', { class: 'dim', style: { fontVariantNumeric: 'tabular-nums' } });
  const progLabel = h('div', { style: { fontWeight: 600, margin: '4px 0' } });
  const scrub = h('input', { type: 'range', min: 0, max: 1, step: 0.01, style: { flex: 1 } });
  scrub.addEventListener('input', () => player.seek(+scrub.value));
  const playBtn = h('button', { class: 'btn small', onclick: () => player.toggle() }, '▶ / ⏸');
  const cutList = h('div', { class: 'mc-cuts', style: { maxHeight: '120px', overflow: 'auto', fontSize: '12px' } });
  const renderCuts = () => {
    const nc = norm();
    cutList.replaceChildren(...nc.map((c, i) => h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '2px 0' } },
      h('span', { style: { width: '64px', fontVariantNumeric: 'tabular-nums', cursor: 'pointer' }, title: 'Nhảy tới', onclick: () => player.seek(c.t) }, fmtTime(c.t, state.project.fps, false)),
      h('span', { style: { flex: 1 } }, `→ Góc ${c.angle + 1}`),
      i === 0 ? h('span', { class: 'dim' }, 'đầu') : h('button', { class: 'kbd-x', title: 'Xoá điểm cắt', onclick: () => { cuts = cuts.filter((x) => Math.abs(x.t - c.t) > 0.05); renderCuts(); } }, '×'))));
  };
  const cutTo = (i) => {
    if (i >= angleIds.length) return;
    const t = Math.min(Math.max(state.time, span[0]), span[1]);
    cuts = cuts.filter((c) => Math.abs(c.t - t) > 0.05);
    cuts.push({ t, angle: i });
    renderCuts();
  };
  const audioSel = h('select', {}, [['follow', 'Tiếng theo hình (mỗi máy một mic)'], ...angleIds.map((_, i) => [`a${i}`, `Chỉ giữ tiếng của góc ${i + 1} (liền mạch)`]), ['none', 'Tắt hết tiếng các góc']]
    .map(([k, l]) => h('option', { value: k, selected: (typeof audio === 'object' ? 'a' + audio.angle : audio) === k }, l)));
  audioSel.addEventListener('change', () => { const v = audioSel.value; audio = v === 'follow' || v === 'none' ? v : { angle: +v.slice(1) }; });
  const syncBtn = h('button', { class: 'btn small', title: 'Tìm độ lệch bằng âm thanh chung rồi dời các góc cho khớp (góc 1 là chuẩn)', onclick: async () => {
    syncBtn.disabled = true;
    try { const sel = angleIds.slice(); const r = await syncByAudio(sel); span = anglesSpan(clips()); scrub.min = span[0]; scrub.max = span[1]; renderCuts(); if (!r.length) toast('Không có gì để đồng bộ', 'info'); }
    finally { syncBtn.disabled = false; }
  } }, '🔊 Đồng bộ theo âm thanh trước');
  const body = h('div', {},
    h('div', { class: 'hint' }, `Phát video rồi nhấn phím 1–${angleIds.length} (hoặc nhấp ô góc máy) để cắt sang góc đó ngay tại đầu phát. Có thể tạm dừng, tua rồi cắt tiếp; điểm cắt sửa được trong danh sách.`),
    h('div', { style: { display: 'flex', gap: '12px', alignItems: 'flex-start', flexWrap: 'wrap', margin: '8px 0' } },
      h('div', {}, progLabel, prog),
      h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${angleIds.length > 4 ? 3 : 2}, ${TILE_W + 8}px)`, gap: '6px' } }, tiles.map((t) => t.box))),
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0' } }, playBtn, scrub, timeEl),
    h('div', { class: 'row' }, h('label', {}, 'Âm thanh'), h('div', { class: 'ctl' }, audioSel)),
    h('div', { style: { fontWeight: 600, margin: '8px 0 2px' } }, 'Điểm cắt'), cutList,
    h('div', { style: { marginTop: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap' } }, syncBtn,
      h('button', { class: 'btn small', onclick: () => { cuts = []; renderCuts(); } }, 'Xoá hết điểm cắt')));
  scrub.min = span[0]; scrub.max = span[1];

  const cleanup = () => { alive = false; cancelAnimationFrame(raf); player.pause(); restoreMuted(); d.onkeydown = null; };
  const apply = h('button', { class: 'btn primary', onclick: () => {
    restoreMuted();
    const r = bakeMulticam({ angleIds, cuts: norm(), audio });
    if (!r) return;
    applied = true; d.close();
    toast(`Đã dựng đa camera: ${r.cuts.length} đoạn cắt giữa ${angleIds.length} góc máy`, 'ok');
  } }, 'Áp dụng');
  const d = openDialog(restored ? 'Sửa lại đa camera' : 'Dựng đa camera', body, [h('div', { class: 'grow' }), h('button', { class: 'btn', onclick: () => d.close() }, 'Huỷ'), apply], {
    width: 'min(900px, 96vw)',
    onClose: () => { cleanup(); if (!applied && restored) discardChanges(); },
  });
  d.onkeydown = (e) => {
    if (e.target.closest?.('select,input[type=text]')) return;
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); cutTo(+e.key - 1); }
    else if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); player.toggle(); }
  };
  renderCuts();
  if (state.time < span[0] || state.time > span[1]) player.seek(span[0]);

  // ---- vòng vẽ: ô từng góc + màn hình chương trình ----
  const drawVideo = (ctx, el, w, hh) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, hh);
    if (!el || el.readyState < 2 || !el.videoWidth) return;
    const k = Math.min(w / el.videoWidth, hh / el.videoHeight), dw = el.videoWidth * k, dh = el.videoHeight * k;
    ctx.drawImage(el, (w - dw) / 2, (hh - dh) / 2, dw, dh);
  };
  const loop = () => {
    if (!alive) return;
    const cl = clips(), t = state.time, nc = norm(), act = angleAt(nc, t);
    // tiếng theo góc đang phát (chỉ để nghe lúc dựng; trả lại khi đóng)
    cl.forEach((c, i) => { const want = audio === 'none' ? true : audio === 'follow' ? i !== act : i !== audio.angle; if (c.muted !== want) { c.muted = want; } });
    cl.forEach((c, i) => { drawVideo(tiles[i].ctx, player.pool.get(c)?.el, TILE_W, TILE_H); tiles[i].box.style.borderColor = i === act ? '#34d399' : 'transparent'; });
    drawVideo(progCtx, cl[act] ? player.pool.get(cl[act])?.el : null, prog.width, prog.height);
    progLabel.textContent = `Chương trình · góc ${act + 1}`;
    timeEl.textContent = `${fmtTime(t, state.project.fps, false)} / ${fmtTime(span[1], state.project.fps, false)}`;
    if (document.activeElement !== scrub) scrub.value = t;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return { cuts: () => norm(), cutTo, angleIds };
}
