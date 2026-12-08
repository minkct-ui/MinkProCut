// Cắt – nối: nối clip liền kề, dồn khoảng trống, cắt bỏ đoạn In–Out, làm mượt chỗ nối âm thanh, nối media chưa dùng, menu Cắt/nối + phím tắt
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
  const out = {};
  // dựng dự án: video V (60 s, có tiếng) cắt thành 3 mảnh liền mạch trên track chính; thêm 1 video khác W; 1 nhạc M
  const setup = () => pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), A = await import('/js/core/actions.js');
    const p = M.createProject({ width: 1280, height: 720 });
    p.media.V = { id: 'V', type: 'video', name: 'v.mp4', duration: 60, hasAudio: true, width: 1280, height: 720 };
    p.media.W = { id: 'W', type: 'video', name: 'w.mp4', duration: 20, hasAudio: false, width: 1280, height: 720 };
    p.media.M = { id: 'M', type: 'audio', name: 'm.mp3', duration: 90, hasAudio: true };
    S.loadProject(p);
    const c = A.addMediaClip('V', { start: 0, noCommit: true }); c.duration = 30; c.in = 5;
    c.keyframes = { opacity: [{ t: 0, v: 1, e: 'inOut' }, { t: 30, v: 0.5, e: 'inOut' }] };
    S.commit('t'); return c.id;
  });
  const dump = () => pg.evaluate(async () => { const S = await import('/js/core/store.js'); return S.state.project.tracks.map((t) => ({ k: t.kind, c: t.clips.map((c) => [c.mediaId, +c.start.toFixed(2), +c.duration.toFixed(2), +c.in.toFixed(2), +(c.fadeIn || 0).toFixed(3), +(c.fadeOut || 0).toFixed(3)]) })).filter((t) => t.c.length); });
  const seek = (t) => pg.evaluate(async (t) => { const S = await import('/js/core/store.js'); S.state.time = t; S.bus.emit('time'); }, t);
  await setup();
  // 1) tách ở 10 và 20 → 3 mảnh; đầu phát đúng chỗ cắt → Ctrl+J nối lại từng chỗ
  await seek(10); await pg.keyboard.press('Control+b'); await seek(20); await pg.keyboard.press('Control+b');
  out.split3 = (await dump())[0].c.length;
  await seek(10); await pg.keyboard.press('Control+j'); await pg.waitForTimeout(100);
  out.joinAtPlayhead = (await dump())[0].c.map((c) => c.slice(1, 4));
  // chọn tất cả (2 mảnh) → nối
  await pg.keyboard.press('Control+a'); await pg.keyboard.press('Control+j'); await pg.waitForTimeout(100);
  const d1 = await dump(); out.joinSelected = d1[0].c.map((c) => c.slice(1, 4));
  out.keysKept = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); const c = S.state.project.tracks.flatMap((t) => t.clips)[0]; return c.keyframes.opacity.map((k) => [+k.t.toFixed(2), +k.v.toFixed(2)]); });
  // 2) hai clip khác file hoặc không liền mạch → không nối
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'), A = await import('/js/core/actions.js'), M = await import('/js/core/model.js');
    const main = M.mainTrack(S.state.project); const c = main.clips[0]; A.splitAt(c, main, 12); const r = main.clips[1]; r.in += 3; S.commit('x'); S.select([c.id, r.id]); });
  const n0 = await pg.evaluate(async () => { const { joinSelection } = await import('/js/core/joincut.js'); return joinSelection(); });
  out.refuseGap = n0;
  out.toast = await pg.evaluate(() => document.querySelector('#toasts, .toast')?.textContent || '');
  // 3) dồn khoảng trống: dời mảnh phải ra xa → closeGaps kéo lại
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); const m = M.mainTrack(S.state.project); m.clips[1].start += 5; m.clips[0].start += 2; S.select([]); S.commit('gap'); });
  out.gapsClosed = await pg.evaluate(async () => { const { closeGaps } = await import('/js/core/joincut.js'); return closeGaps(); });
  out.afterGaps = (await dump())[0].c.map((c) => c.slice(1, 3));
  // 4) cắt bỏ đoạn In–Out: thêm nhạc song song; In=5, Out=15 → mọi track bị cắt 10 s, phần sau kéo lên
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'), A = await import('/js/core/actions.js');
    const m = A.addMediaClip('M', { start: 0, noCommit: true }); m.duration = 40; S.state.project.inPoint = 5; S.state.project.outPoint = 15; S.commit('range'); });
  const before = await dump();
  out.rangeRet = await pg.evaluate(async () => { const { removeRange } = await import('/js/core/joincut.js'); return removeRange(); });
  const after = await dump();
  out.beforeAudio = before.find((t) => t.k === 'audio').c.map((c) => c.slice(1, 4));
  out.afterAudio = after.find((t) => t.k === 'audio').c.map((c) => c.slice(1, 4));
  out.afterMain = after.find((t) => t.k !== 'audio').c.map((c) => c.slice(1, 4));
  out.rangeCleared = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); return [S.state.project.inPoint, S.state.project.outPoint]; });
  out.projDur = await pg.evaluate(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); return +M.projectDuration(S.state.project).toFixed(2); });
  // hoàn tác phải khôi phục đủ
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  out.undoRestores = JSON.stringify((await dump()).find((t) => t.k === 'audio').c.map((c) => c.slice(1, 4))) === JSON.stringify(out.beforeAudio);
  // 5) làm mượt chỗ nối âm thanh: clip có tiếng nhận fade, video không tiếng thì bỏ qua
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'); S.select([]); });
  out.smoothed = await pg.evaluate(async () => { const { smoothAudioJoins } = await import('/js/core/joincut.js'); return smoothAudioJoins(); });
  out.fades = (await dump()).flatMap((t) => t.c.map((c) => [c[0], c[4], c[5]]));
  // 6) nối media chưa dùng: V,M đã dùng; W chưa → W vào cuối track chính
  out.appended = await pg.evaluate(async () => { const { appendUnusedMedia } = await import('/js/core/joincut.js'); return appendUnusedMedia(); });
  const d6 = await dump(); const wClip = d6.flatMap((t) => t.c).find((c) => c[0] === 'W'); const mainEnd = Math.max(...d6.find((t) => t.k !== 'audio').c.filter((c) => c[0] !== 'W').map((c) => c[1] + c[2]));
  out.appendAtEnd = wClip && Math.abs(wClip[1] - mainEnd) < 0.02;
  out.appendTwice = await pg.evaluate(async () => { const { appendUnusedMedia } = await import('/js/core/joincut.js'); return appendUnusedMedia(); });
  // 7) menu Cắt/nối + phím tắt có trong bảng phím
  await pg.click('#tCutMenu'); await pg.waitForTimeout(150);
  out.menuItems = await pg.evaluate(() => [...document.querySelectorAll('.cutmenu .cm-i')].map((e) => e.dataset.act));
  out.menuKeys = await pg.evaluate(() => [...document.querySelectorAll('.cutmenu kbd')].map((e) => e.textContent).filter(Boolean).slice(0, 8));
  await pg.screenshot({ path: process.env.SHOT || '/tmp/joincut.png', clip: { x: 0, y: 380, width: 900, height: 520 } });
  await pg.click('.cutmenu [data-act=closeGaps]'); await pg.waitForTimeout(150);
  out.menuClosed = await pg.evaluate(() => !document.querySelector('.cutmenu'));
  out.keysDefs = await pg.evaluate(async () => { const K = await import('/js/ui/shortcuts.js'); return ['joinClips', 'closeGaps', 'removeRange'].map((i) => K.keysOf(i)[0]); });
  out.errs = errs;
  const J = JSON.stringify;
  const checks = {
    split3: out.split3 === 3,
    joinAtPlayhead: J(out.joinAtPlayhead) === J([[0, 10, 5], [10, 20, 15]]),
    joinSelected: J(out.joinSelected) === J([[0, 30, 5]]),
    keysRestored: J(out.keysKept) === J([[0, 1], [30, 0.5]]),
    refuseGap: out.refuseGap === 0 && /không liền mạch/.test(out.toast),
    gaps: out.gapsClosed === 2 && J(out.afterGaps) === J([[0, 12], [12, 18]]),
    rangeAudio: J(out.afterAudio) === J([[0, 5, 0], [5, 25, 15]]),
    rangeMain: J(out.afterMain) === J([[0, 5, 5], [5, 15, 23]]),
    rangeMisc: out.rangeRet === 5 && J(out.rangeCleared) === J([null, null]) && out.projDur === 30,
    undo: out.undoRestores,
    smooth: out.smoothed === 3 && out.fades.every((f) => f[2] === 0.04) && out.fades.filter((f) => f[1] === 0.04).length === 1,
    append: out.appended === 1 && out.appendAtEnd && out.appendTwice === 0,
    menu: out.menuItems.length === 14 && ['audioTool', 'syncAudio', 'multicam'].every((a) => out.menuItems.includes(a)) && out.menuClosed && out.menuKeys.includes('Ctrl+J'),
    keys: J(out.keysDefs) === J(['Ctrl+J', 'Ctrl+Shift+J', 'Ctrl+Shift+X']),
    noErr: out.errs.length === 0,
  };
  const bad = Object.keys(checks).filter((k) => !checks[k]);
  console.log(bad.length ? 'FAIL ' + bad.join(',') + '\n' + J(out) : 'OK joincut ' + Object.keys(checks).length + ' kiểm tra');
  await b.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
