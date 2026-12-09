// Phím tắt / thao tác CapCut bổ sung (1.16.0): A / B (công cụ chọn / dao cắt), P (nam châm track chính), ~ (liên kết hình-tiếng),
// Enter / Ctrl+Enter trên phụ đề (tách / gộp dòng), Thay clip (Replace). Phím được gõ thật vào trang.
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
  const R = {};
  const ev = (fn, arg) => pg.evaluate(fn, arg);
  const setup = () => ev(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); P.width = 640; P.height = 360;
    const m1 = await L.createColorMedia(['#ff0000'], 'đỏ', 320, 180), m2 = await L.createColorMedia(['#00ff00'], 'xanh', 320, 180);
    window.__m = [m1.id, m2.id];
    const mk = (start, dur) => { const c = M.createClip('image', { mediaId: m1.id, duration: dur }); c.start = start; c.fit = 'fill'; return c; };
    window.__mk = mk; return true;
  });
  await setup();
  const key = async (k) => { await pg.locator('body').click({ position: { x: 5, y: 5 }, force: true }).catch(() => {}); await pg.keyboard.press(k); await pg.waitForTimeout(120); };

  // ---- A / B ----
  R.tool0 = await ev(() => window.__mink.state.tool);
  await key('b'); R.toolB = await ev(() => window.__mink.state.tool); R.bodyCls = await ev(() => document.body.classList.contains('tool-blade'));
  await ev(async () => { const S = await import('/js/core/store.js'); const P = S.state.project; const c = window.__mk(0, 6); P.tracks[0].clips.push(c); S.state.zoom = 100; S.setTime(5.5); S.select([]); S.commit('c'); window.__cid = c.id; });
  await pg.waitForTimeout(400);
  const bx = await pg.locator('.clip[data-id]').first().boundingBox();
  await pg.mouse.click(bx.x + 2.5 * 100, bx.y + bx.height / 2); await pg.waitForTimeout(300);
  R.bladeSplit = await ev(() => window.__mink.state.project.tracks[0].clips.map((c) => [+c.start.toFixed(2), +c.duration.toFixed(2)]));
  // hít dính với đầu phát: đặt đầu phát 4.0 → bấm gần 4.03
  await ev(async () => { const S = await import('/js/core/store.js'); S.setTime(4.0); }); await pg.waitForTimeout(200);
  const bx2 = await pg.locator('.clip[data-id]').nth(1).boundingBox();
  await pg.mouse.click(bx2.x + (4.03 - 2.5) * 100, bx2.y + bx2.height / 2); await pg.waitForTimeout(300);
  R.bladeSnap = await ev(() => window.__mink.state.project.tracks[0].clips.map((c) => [+c.start.toFixed(2), +c.duration.toFixed(2)]));
  await key('a'); R.toolA = await ev(() => window.__mink.state.tool);
  await key('a'); // vẫn chọn
  // chế độ chọn: bấm clip chỉ chọn, không cắt
  const bx3 = await pg.locator('.clip[data-id]').first().boundingBox(); await pg.mouse.click(bx3.x + 50, bx3.y + bx3.height / 2); await pg.waitForTimeout(200);
  R.afterSelectClick = await ev(() => window.__mink.state.project.tracks[0].clips.length);

  // ---- P: nam châm track chính ----
  await ev(async () => { const S = await import('/js/core/store.js'); const P = S.state.project; P.tracks[0].clips.length = 0; const a = window.__mk(1, 2), b2 = window.__mk(4, 2), c = window.__mk(8, 2); P.tracks[0].clips.push(a, b2, c); S.select([]); S.commit('m'); window.__ids = [a.id, b2.id, c.id]; });
  await key('p'); R.magOn = await ev(() => window.__mink.state.mainMagnet);
  R.compactOnToggle = await ev(() => window.__mink.state.project.tracks[0].clips.map((c) => +c.start.toFixed(2)));
  await ev(async () => { const S = await import('/js/core/store.js'); S.select([window.__ids[1]]); (await import('/js/core/actions.js')).deleteSelection(false); });
  R.afterDelete = await ev(() => window.__mink.state.project.tracks[0].clips.map((c) => +c.start.toFixed(2)));
  // kéo clip cuối ra xa → thả xong tự dồn khít
  await ev(async () => { const S = await import('/js/core/store.js'); S.state.zoom = 60; S.select([]); S.commit('z'); }); await pg.waitForTimeout(300);
  const cb = await pg.locator('.clip[data-id]').nth(1).boundingBox();
  await pg.mouse.move(cb.x + 20, cb.y + cb.height / 2); await pg.mouse.down(); await pg.mouse.move(cb.x + 120, cb.y + cb.height / 2, { steps: 5 }); await pg.mouse.move(cb.x + 260, cb.y + cb.height / 2, { steps: 5 }); await pg.mouse.up(); await pg.waitForTimeout(300);
  R.afterDrag = await ev(() => window.__mink.state.project.tracks[0].clips.map((c) => +c.start.toFixed(2)));
  await key('p'); R.magOff = await ev(() => window.__mink.state.mainMagnet);

  // ---- ~ liên kết ----
  await ev(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0));
    P.media.fake = { id: 'fake', type: 'video', name: 'f', duration: 20, width: 320, height: 180, hasAudio: true };
    const v = M.createClip('video', { mediaId: 'fake', duration: 5 }); v.start = 2; const a = M.createClip('audio', { mediaId: 'fake', duration: 5 }); a.start = 2; const other = M.createClip('audio', { mediaId: 'fake', duration: 5 }); other.start = 20;
    P.tracks[0].clips.push(v); P.tracks[P.tracks.length - 1].clips.push(a, other); S.select([v.id]); window.__link = { v: v.id, a: a.id, o: other.id }; });
  await key('`'); R.linked = await ev(() => { const S = window.__mink.state, L = window.__link; const f = (id) => S.project.tracks.flatMap((t) => t.clips).find((c) => c.id === id); return { gv: f(L.v).group, ga: f(L.a).group, go: f(L.o).group || null }; });
  await key('`'); R.unlinked = await ev(() => { const S = window.__mink.state, L = window.__link; const f = (id) => S.project.tracks.flatMap((t) => t.clips).find((c) => c.id === id); return { gv: f(L.v).group || null, ga: f(L.a).group || null }; });

  // ---- phụ đề: tách / gộp ----
  await ev(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); delete P.media.fake;
    const t = M.createTrack('visual', 'Phụ đề'); P.tracks.unshift(t);
    const c = M.createClip('text', { text: 'xin chào các bạn hôm nay', duration: 4 }); c.start = 1; c.source = 'whisper';
    const ws = ['xin', 'chào', 'các', 'bạn', 'hôm', 'nay'], tm = [[1, 1.4], [1.5, 2], [2.1, 2.4], [2.5, 3], [3.5, 4], [4.2, 4.9]]; c.words = ws.map((w, i) => ({ text: w, start: tm[i][0], end: tm[i][1] })); c.wordsBase = 1;
    t.clips.push(c); S.commit('cap'); S.select([c.id]); window.__cap = c.id; });
  const state = () => ev(() => window.__mink.state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').sort((a, b) => a.start - b.start).map((c) => [c.text, +c.start.toFixed(2), +c.duration.toFixed(2)]));
  // thật sự gõ: mở tab Văn bản, đặt con trỏ sau chữ "bạn", nhấn Enter
  await pg.waitForTimeout(500); await pg.locator('.insp-tabs button', { hasText: 'Văn bản' }).first().click().catch(() => {}); await pg.waitForTimeout(300);
  const ta = pg.locator('.inspector textarea').first(); await ta.click(); await ta.evaluate((el) => { const i = el.value.indexOf('bạn') + 3; el.setSelectionRange(i, i); }); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400);
  R.split = await state();
  // Ctrl+Enter trong ô chữ → gộp lại với dòng sau
  await pg.locator('.inspector textarea').first().click(); await pg.keyboard.press('Control+Enter'); await pg.waitForTimeout(400);
  R.merged = await state();
  R.mergedWords = await ev(() => { const c = window.__mink.state.project.tracks.flatMap((t) => t.clips).find((x) => x.type === 'text'); return { n: c.words?.length, base: c.wordsBase }; });
  // chữ thường (không phải phụ đề): Enter xuống dòng, không tách
  await ev(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); const P = S.state.project; P.tracks = P.tracks.filter((t) => t.name !== 'Phụ đề'); P.tracks.forEach((t) => (t.clips.length = 0)); const c = M.createClip('text', { text: 'Tiêu đề', duration: 3 }); c.start = 0; P.tracks[0].clips.push(c); S.commit('t'); S.select([c.id]); }); await pg.waitForTimeout(400);
  const ta2 = pg.locator('.inspector textarea').first(); await ta2.click(); await pg.keyboard.press('End'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  R.plainText = await ev(() => { const cs = window.__mink.state.project.tracks.flatMap((t) => t.clips); return { n: cs.length, text: cs[0].text }; });

  // ---- Thay clip ----
  R.replace = await ev(async () => { const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), A = await import('/js/core/actions.js'); const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0));
    const c = window.__mk(3, 5); c.effects.push({ id: 'fx1', type: 'blur', enabled: true, intensity: 1, params: {} }); c.transform.x = 40; c.mask = { ...c.mask, type: 'rect' }; P.tracks[0].clips.push(c); S.commit('r');
    const o = {}; o.ok = A.replaceClipMedia(c.id, window.__m[1]);
    o.after = { media: c.mediaId === window.__m[1], start: c.start, dur: c.duration, fx: c.effects.length, x: c.transform.x, mask: c.mask.type, type: c.type };
    // → video ngắn hơn: cắt độ dài; rồi trả về ảnh ngay (không chờ dựng khung)
    P.media.v1 = { id: 'v1', type: 'video', name: 'v', duration: 1.5, width: 320, height: 180, hasAudio: false };
    o.toVideo = A.replaceClipMedia(c.id, 'v1'); o.vid = { type: c.type, dur: c.duration, vol: c.volume, in: c.in };
    o.backImg = A.replaceClipMedia(c.id, window.__m[0]); o.img = { type: c.type, dur: c.duration };
    delete P.media.v1;
    // sai loại: âm thanh ↔ hình
    P.media.au = { id: 'au', type: 'audio', name: 'a', duration: 9 }; o.wrongKind = A.replaceClipMedia(c.id, 'au'); delete P.media.au;
    S.undo(); o.undoOnce = c.mediaId; return o; });

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(R.tool0 === 'select' && R.toolB === 'blade' && R.bodyCls && R.toolA === 'select', 'A / B đổi công cụ ' + JSON.stringify([R.tool0, R.toolB, R.toolA]));
  chk(JSON.stringify(R.bladeSplit) === JSON.stringify([[0, 2.5], [2.5, 3.5]]), 'dao cắt tách tại điểm bấm 2.5s ' + JSON.stringify(R.bladeSplit));
  chk(R.bladeSnap.length === 3 && Math.abs(R.bladeSnap[1][1] - 1.5) < 0.01, 'dao cắt hít dính với đầu phát (4.0) ' + JSON.stringify(R.bladeSnap));
  chk(R.afterSelectClick === 3, 'công cụ chọn: bấm không cắt');
  chk(R.magOn && JSON.stringify(R.compactOnToggle) === JSON.stringify([0, 2, 4]), 'P bật nam châm: dồn khít ngay ' + JSON.stringify(R.compactOnToggle));
  chk(JSON.stringify(R.afterDelete) === JSON.stringify([0, 2]), 'nam châm: xoá clip giữa thì dồn ' + JSON.stringify(R.afterDelete));
  chk(R.afterDrag.length === 2 && Math.abs(R.afterDrag[0]) < 1e-6 && Math.abs(R.afterDrag[1] - 2) < 0.01, 'nam châm: kéo clip ra xa vẫn khít ' + JSON.stringify(R.afterDrag));
  chk(R.magOff === false, 'P tắt nam châm');
  chk(R.linked.gv && R.linked.gv === R.linked.ga && !R.linked.go, '~ liên kết video + tiếng cùng nguồn, không lôi clip khác ' + JSON.stringify(R.linked));
  chk(!R.unlinked.gv && !R.unlinked.ga, '~ lần 2 bỏ liên kết');
  chk(R.split.length === 2 && R.split[0][0] === 'xin chào các bạn' && R.split[1][0] === 'hôm nay', 'Enter tách dòng tại con trỏ ' + JSON.stringify(R.split));
  chk(R.split.length === 2 && R.split[0][1] === 1 && Math.abs(R.split[1][1] - 3.25) < 0.02 && Math.abs(R.split[0][2] + R.split[1][2] - 4) < 0.02, 'thời điểm tách theo ranh giới từ (3.25 giữa “bạn” và “hôm”) ' + JSON.stringify(R.split));
  chk(R.merged.length === 1 && R.merged[0][0] === 'xin chào các bạn hôm nay' && Math.abs(R.merged[0][2] - 4) < 0.02 && R.mergedWords.n === 6, 'Ctrl+Enter gộp lại, giữ mốc từ ' + JSON.stringify([R.merged, R.mergedWords]));
  chk(R.plainText.n === 1 && R.plainText.text === 'Tiêu đề\n', 'chữ thường: Enter chỉ xuống dòng ' + JSON.stringify(R.plainText));
  chk(R.replace.ok && R.replace.after.media && R.replace.after.start === 3 && R.replace.after.dur === 5 && R.replace.after.fx === 1 && R.replace.after.x === 40 && R.replace.after.mask === 'rect', 'Thay clip giữ vị trí / hiệu ứng / mặt nạ ' + JSON.stringify(R.replace.after));
  chk(R.replace.toVideo && R.replace.vid.type === 'video' && Math.abs(R.replace.vid.dur - 1.5) < 1e-3 && R.replace.vid.vol === 1 && R.replace.vid.in === 0, 'ảnh → video ngắn: đổi loại, cắt độ dài ' + JSON.stringify(R.replace.vid));
  chk(R.replace.backImg && R.replace.img.type === 'image', 'video → ảnh'); chk(R.replace.wrongKind === false, 'không thay hình bằng âm thanh');
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ R, errs })); console.log(bad.length ? 'FAIL capcut_keys2: ' + bad.join('; ') : 'OK capcut_keys2'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
