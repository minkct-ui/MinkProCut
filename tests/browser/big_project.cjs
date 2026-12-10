// Dự án lớn (2000 clip): lịch sử chia sẻ chuỗi clip không đổi → giữ đủ 120 bước hoàn tác (trước đây ~10 vì mỗi bước
// chép nguyên 2,7 MB), hoàn tác / làm lại đúng; timeline chỉ dựng clip trong vùng nhìn, cuộn tới đâu dựng tới đó,
// kéo khung chọn vẫn chọn được clip chưa dựng; commit / touch đủ nhanh.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const ok = (c, m) => console.log((c ? 'OK ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
  await ctx.route('http://localhost:8123/**', (r) => {
    const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js');
    const out = {};
    const P = M.createProject(); S.loadProject(P);
    while (P.tracks.filter((t) => t.kind === 'visual').length < 5) P.tracks.unshift(M.createTrack('visual', 'L'));
    const vis = P.tracks.filter((t) => t.kind === 'visual');
    for (let i = 0; i < 2000; i++) { const c = M.createClip('text', { text: 'c' + i, duration: 2 }); c.start = Math.floor(i / 5) * 2.5; vis[i % 5].clips.push(c); } // khe 0,5 s giữa các clip để kéo khung chọn
    S.commit('setup'); await new Promise((r) => setTimeout(r, 200));
    const tl = document.getElementById('timeline');
    out.domClips = tl.querySelectorAll('.clip').length;
    // 130 lần sửa (mỗi lần 1 clip, rải khắp dự án)
    const target = (k) => vis[k % 5].clips[(k * 37) % 400];
    const ts = [];
    for (let k = 0; k < 130; k++) { target(k).text = 'sửa' + k; const t0 = performance.now(); S.commit('sửa ' + k); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b); out.commitMed = +ts[65].toFixed(1);
    const t1 = performance.now(); S.touch(); out.touchMs = +(performance.now() - t1).toFixed(1);
    // hoàn tác hết
    let n = 0; const wrong = [];
    while (S.undo()) {
      n++;
      const k = 130 - n; // bước vừa bỏ là lần sửa k → clip đó phải trở về giá trị trước
      if (n <= 5) { const v = S.state.project.tracks.filter((t) => t.kind === 'visual')[k % 5].clips[(k * 37) % 400].text; const prevK = [...Array(k).keys()].reverse().find((j) => (j % 5 === k % 5) && ((j * 37) % 400 === (k * 37) % 400)); const exp = prevK != null ? 'sửa' + prevK : 'c' + (((k * 37) % 400) * 5 + (k % 5)); if (v !== exp) wrong.push([k, v, exp]); }
    }
    out.undoSteps = n; out.wrong = wrong;
    const vis2 = S.state.project.tracks.filter((t) => t.kind === 'visual');
    out.oldestText = vis2[(130 - n) % 5].clips[((130 - n) * 37) % 400].text;
    out.clipsAfterUndo = vis2.reduce((s, t) => s + t.clips.length, 0);
    let r = 0; while (S.redo()) r++;
    out.redoSteps = r;
    out.afterRedo = S.state.project.tracks.filter((t) => t.kind === 'visual')[129 % 5].clips[(129 * 37) % 400].text;
    await new Promise((res) => setTimeout(res, 100));
    // cuộn tới cuối: clip ở cuối được dựng, clip đầu thì không
    const lastClip = S.state.project.tracks.find((t) => t.kind === 'visual').clips.at(-1);
    tl.scrollLeft = lastClip.start * S.state.zoom; await new Promise((res) => setTimeout(res, 150));
    out.lastRendered = !!tl.querySelector(`.clip[data-id="${lastClip.id}"]`);
    out.firstGone = !tl.querySelector(`.clip[data-id="${S.state.project.tracks.find((t) => t.kind === 'visual').clips[0].id}"]`);
    out.domAfterScroll = tl.querySelectorAll('.clip').length;
    tl.scrollLeft = 0; await new Promise((res) => setTimeout(res, 150));
    // tệp .mink ghi gọn: mở lại (migrateProject điền mặc định) phải ra đúng dự án
    const PF = await import('/js/core/projectfile.js');
    const root = S.rootProject(); root.tracks.find((t) => t.kind === 'visual').clips[3].style.size = 77;
    const blob = await PF.packProject(root);
    const { project: back } = await PF.unpackProject(new File([blob], 'x.mink'));
    M.migrateProject(back);
    const srt = (v) => Array.isArray(v) ? v.map(srt) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, srt(v[k])])) : v;
    const norm = (x) => JSON.stringify(srt(x.tracks));
    out.minkSame = norm(back) === norm(JSON.parse(JSON.stringify(root)));
    out.minkKB = Math.round(blob.size / 1024); out.fullKB = Math.round(JSON.stringify(root).length / 1024);
    return out;
  });
  // kéo khung chọn từ vùng trống của track trên cùng, quét ngang rộng rồi tự cuộn → chọn được cả clip chưa dựng lúc bắt đầu kéo
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'); S.state.zoom = 60; S.bus.emit('zoom'); });
  const box = await pg.evaluate(() => { const r = document.querySelector('#timeline .tl-row .tl-lane').getBoundingClientRect(); const t = document.getElementById('timeline').getBoundingClientRect(); return { y: r.top + r.height / 2, x0: t.left + 180, x1: t.right - 5 }; });
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'); S.select([]); });
  // bắt đầu kéo ở khe trống giữa clip 1 và 2 của track trên cùng
  const gx = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); const t = document.getElementById('timeline'); return t.getBoundingClientRect().left + 176 + 2.25 * S.state.zoom - t.scrollLeft; });
  await pg.mouse.move(gx, box.y); await pg.mouse.down();
  await pg.mouse.move(box.x0 + 300, box.y, { steps: 5 }); await pg.mouse.move(box.x1, box.y, { steps: 5 });
  await pg.waitForTimeout(1500); // tự cuộn sang phải
  const sel1 = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); const tl = document.getElementById('timeline'); const rendered = new Set([...tl.querySelectorAll('.clip')].map((e) => e.dataset.id)); return { n: S.state.selection.length, notRendered: S.state.selection.filter((id) => !rendered.has(id)).length, scrolled: tl.scrollLeft }; });
  await pg.mouse.up(); await pg.waitForTimeout(200);
  const sel2 = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); const tl = document.getElementById('timeline'); return { n: S.state.selection.length, domSel: tl.querySelectorAll('.clip.sel').length }; });
  console.log(JSON.stringify({ R, sel1, sel2, errs }));
  ok(R.domClips < 400, `chỉ dựng ${R.domClips} / 2000 clip trên timeline`);
  ok(R.undoSteps >= 120, `giữ ${R.undoSteps} bước hoàn tác (tối đa 120)`);
  ok(!R.wrong.length, 'hoàn tác trả đúng giá trị từng bước');
  ok(R.clipsAfterUndo === 2000, 'hoàn tác không làm mất clip');
  ok(R.redoSteps === R.undoSteps && R.afterRedo === 'sửa129', 'làm lại về đúng trạng thái cuối');
  ok(R.commitMed < 120, `commit trung vị ${R.commitMed} ms`);
  ok(R.touchMs < 30, `touch ${R.touchMs} ms`);
  ok(R.lastRendered && R.firstGone && R.domAfterScroll < 400, 'cuộn tới cuối: dựng clip ở cuối, bỏ clip ở đầu');
  ok(sel1.scrolled > 0 && sel1.n > 0, `kéo khung chọn có tự cuộn (chọn ${sel1.n})`);
  ok(sel2.n > 0 && sel2.domSel > 0, `thả chuột: còn chọn ${sel2.n} clip, ${sel2.domSel} clip hiện đang đánh dấu`);
  ok(R.minkSame && R.minkKB * 2 < R.fullKB, `.mink ghi gọn ${R.minkKB} KB (đầy đủ ${R.fullKB} KB), mở lại đúng`);
  ok(!errs.length, 'không lỗi trang');
  await b.close();
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1); });
