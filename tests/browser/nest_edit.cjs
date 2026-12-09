// Sửa TRỰC TIẾP bên trong clip lồng (nhấp đúp / Ctrl+Alt+Enter): timeline hiện các track bên trong, hoàn tác riêng, thoát = một bước hoàn tác của dự án gốc.
//   - vào: scopeDepth 1, track + thời gian bên trong (clip con bắt đầu từ 0), thanh “Đang sửa bên trong” hiện
//   - sửa: tách clip con, thêm clip con dài hơn nội dung cũ, undo/redo chỉ tác động bên trong; xem trước hiển thị nội dung bên trong
//   - lưu / xuất dùng cả dự án gốc (rootProject; exportDialog tự thoát)
//   - thoát: clip lồng dài ra theo nội dung, mọi sửa nằm trong clip lồng của dự án gốc; MỘT lần hoàn tác trả hết
//   - lồng 2 tầng: vào – tạo clip lồng con – vào tiếp – thoát hai lần, cấu trúc đúng; loadProject gỡ phạm vi
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), A = await import('/js/core/actions.js'), D = await import('/js/ui/dialogs.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = S.state.project; P.width = 640; P.height = 360; P.tracks.forEach((t) => (t.clips.length = 0));
    const mk = (txt, x, y, start, dur) => { const c = M.createClip('text', { text: txt, duration: dur }); c.start = start; c.transform.x = x; c.transform.y = y; return c; };
    const A1 = mk('Một', -150, -80, 1, 4), B1 = mk('Hai', 120, 60, 2, 3);
    P.tracks[0].clips.push(A1); const t2 = M.createTrack('visual', 'Lớp 2'); P.tracks.unshift(t2); t2.clips.push(B1); S.commit('setup');
    S.select([A1.id, B1.id]); A.makeCompound();
    let K = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.type === 'compound'); const kid = K.id;
    o.k0 = { start: K.start, dur: K.duration, inner: K.inner.tracks.length };
    const rootBefore = JSON.stringify(S.state.project);
    // ---- vào ----
    S.setTime(2.5); S.select([kid]); A.enterCompound();
    o.depth = S.scopeDepth(); o.isView = S.state.project._scope === kid;
    const inner = S.state.project.tracks; o.innerTracks = inner.length; o.innerStarts = inner.flatMap((t) => t.clips.map((c) => +c.start.toFixed(3))).sort();
    o.time = +S.state.time.toFixed(3); // đầu phát gốc 2.5 − K.start(1) = 1.5
    await wait(100); const bar = document.getElementById('scopeBar'); o.bar = !bar.hidden && /Đang sửa bên trong/.test(bar.textContent); o.bodyCls = document.body.classList.contains('in-scope');
    o.tlRows = document.querySelectorAll('#timeline .tl-row, #timeline .track').length;
    // ---- sửa bên trong ----
    const innerA = inner.flatMap((t) => t.clips).find((c) => c.text === 'Một'); S.setTime(2); S.select([innerA.id]); A.splitAtPlayhead();
    o.afterSplit = S.state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').length;
    S.undo(); o.afterUndo = S.state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').length; o.undoStillInScope = S.scopeDepth() === 1;
    S.redo(); o.afterRedo = S.state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').length;
    // clip mới vượt quá nội dung cũ (cũ dài 4s → thêm 4.5–6.5)
    const N = mk('Mới', 0, 0, 4.5, 2); S.state.project.tracks.find((t) => t.kind === 'visual').clips.push(N); S.commit('thêm bên trong');
    const innerB = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.text === 'Hai'); innerB.transform.x = -200; S.commit('dời');
    // xem trước hiển thị nội dung bên trong (khung ở thời gian 5 chỉ có chữ “Mới” — chỉ có ở bên trong)
    S.setTime(5.2); await wait(900); const comp = window.__mink.preview.comp; const px = comp.readSmall(160, 90); let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 120) lit++; o.previewLit = lit;
    // lưu / gốc
    const root = S.rootProject(); o.rootIsReal = root !== S.state.project && root.tracks.some((t) => t.clips.some((c) => c.type === 'compound')) && !root._scope;
    o.rootHasEdits = root.tracks.flatMap((t) => t.clips).find((c) => c.type === 'compound').inner.tracks.flatMap((t) => t.clips).some((c) => c.text === 'Mới');
    // ---- xuất tự thoát ----
    D.exportDialog(); await wait(200); o.exportExits = S.scopeDepth() === 0; document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    // vào lại, thoát bằng exitCompound
    S.select([kid]); A.enterCompound(); S.select([]); o.reenter = S.scopeDepth() === 1; A.exitCompound();
    K = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.id === kid);
    o.k1 = { start: K.start, dur: +K.duration.toFixed(3), texts: K.inner.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').map((c) => c.text).sort() };
    o.depthAfter = S.scopeDepth();
    // MỘT lần hoàn tác trả hết
    S.undo(); K = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.id === kid);
    o.afterOuterUndo = { dur: +K.duration.toFixed(3), texts: K.inner.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').length, same: JSON.stringify(S.state.project) === rootBefore };
    S.redo(); K = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.id === kid); o.afterOuterRedo = +K.duration.toFixed(3);
    // gốc dựng ra có chữ “Mới” ở thời gian 1 + 4.5 = 5.5
    S.setTime(5.8); await wait(900); const px2 = window.__mink.preview.comp.readSmall(160, 90); let lit2 = 0; for (let i = 0; i < px2.length; i += 4) if (px2[i] + px2[i + 1] + px2[i + 2] > 120) lit2++; o.rootLit = lit2;
    // ---- hai tầng ----
    S.select([kid]); A.enterCompound(); S.select(S.state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').slice(0, 2).map((c) => c.id)); A.makeCompound();
    const k2 = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.type === 'compound'); o.k2 = !!k2;
    S.select([k2.id]); A.enterCompound(); o.depth2 = S.scopeDepth(); o.trail = S.scopeTrail().length;
    A.exitCompound(); o.depthMid = S.scopeDepth(); A.exitCompound(); o.depthEnd = S.scopeDepth();
    K = S.state.project.tracks.flatMap((t) => t.clips).find((c) => c.id === kid); o.nested = K.inner.tracks.flatMap((t) => t.clips).some((c) => c.type === 'compound' && c.inner.tracks.flatMap((t) => t.clips).length >= 1);
    // loadProject gỡ phạm vi
    S.select([kid]); A.enterCompound(); const was = S.scopeDepth(); const np = M.createProject(); S.loadProject(np); o.loadClears = was === 1 && S.scopeDepth() === 0 && S.state.project === np;
    return o;
  });
  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(R.k0.inner >= 2, 'tạo clip lồng có ≥ 2 track bên trong');
  chk(R.depth === 1 && R.isView, 'vào được clip lồng (depth ' + R.depth + ')');
  chk(R.innerStarts.every((s) => s < 3) && R.innerStarts.includes(0) && R.innerStarts.includes(1), 'thời gian bên trong tính từ 0 ' + JSON.stringify(R.innerStarts));
  chk(Math.abs(R.time - 1.5) < 0.02, 'đầu phát đổi sang thời gian bên trong (' + R.time + ')');
  chk(R.bar && R.bodyCls, 'thanh “Đang sửa bên trong” hiện');
  chk(R.afterSplit === R.afterUndo + 1 && R.afterRedo === R.afterSplit && R.undoStillInScope, 'hoàn tác / làm lại hoạt động bên trong ' + [R.afterSplit, R.afterUndo, R.afterRedo]);
  chk(R.previewLit > 20, 'xem trước hiện nội dung bên trong (' + R.previewLit + ' px sáng)');
  chk(R.rootIsReal && R.rootHasEdits, 'rootProject = dự án gốc và đã chứa sửa đổi');
  chk(R.exportExits, 'mở hộp thoại xuất tự thoát khỏi clip lồng');
  chk(R.reenter && R.depthAfter === 0, 'vào lại / thoát lại');
  chk(R.k1.texts.includes('Mới') && R.k1.dur > R.k0.dur + 1.4, 'clip lồng tự dài ra theo nội dung mới (' + R.k0.dur + ' → ' + R.k1.dur + ')');
  chk(R.afterOuterUndo.same && R.afterOuterUndo.dur === +R.k0.dur.toFixed(3), 'MỘT lần hoàn tác ở dự án gốc trả hết ' + JSON.stringify(R.afterOuterUndo));
  chk(Math.abs(R.afterOuterRedo - R.k1.dur) < 1e-3, 'làm lại khôi phục');
  chk(R.rootLit > 20, 'dự án gốc dựng ra chữ mới (' + R.rootLit + ')');
  chk(R.k2 && R.depth2 === 2 && R.trail === 2 && R.depthMid === 1 && R.depthEnd === 0 && R.nested, 'lồng 2 tầng: vào / ra / cấu trúc ' + JSON.stringify([R.depth2, R.trail, R.depthMid, R.depthEnd, R.nested]));
  chk(R.loadClears, 'loadProject gỡ phạm vi');
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ R, errs })); console.log(bad.length ? 'FAIL nest_edit: ' + bad.join('; ') : 'OK nest_edit'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
