// Dọn bộ nhớ ứng dụng (core/storage.js):
//   A. lúc khởi động: xoá blob media mồ côi + proxy + dạng sóng của nó; giữ media của dự án đang làm, dự án gần đây, kho tài nguyên (ast:), mẫu (<mẫu>:…)
//   B. nút “Dọn” trong Cài đặt chung khi đang làm việc: KHÔNG xoá media vừa xoá khỏi thư viện (Ctrl+Z còn cần); hoàn tác vẫn có file
//   C. đang có phiên thứ hai (tab khác) → không dọn
//   D. Cài đặt chung hiện dòng dung lượng
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('OK', m); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  pg.on('dialog', (d) => d.accept());
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  // gieo dữ liệu
  await pg.evaluate(async () => {
    const D = await import('/js/core/db.js'), M = await import('/js/core/model.js');
    const blob = (n) => new Blob([new Uint8Array(n)]);
    const cur = M.createProject(); cur.media = { med_used: { id: 'med_used', type: 'image', name: 'u.png', width: 8, height: 8, duration: Infinity } };
    const rec = M.createProject(); rec.media = { med_recent: { id: 'med_recent', type: 'image', name: 'r.png' } };
    rec.tracks[0].clips.push(Object.assign(M.createClip('image', { mediaId: 'med_recent', duration: 1 }), { start: 0 }));
    await D.dbPut('projects', 'current', cur);
    await D.dbPut('projects', 'recent:' + rec.id, { project: rec, modified: Date.now(), clips: 1, duration: 1 });
    for (const [k, n] of [['med_used', 10], ['med_recent', 10], ['med_orphan', 5000], ['px:med_orphan', 3000], ['px:med_used', 7], ['ast:x', 9], ['lut:y', 9], ['ovl:z', 9], ['tpl_1:med_q', 9]]) await D.dbPut('blobs', k, blob(n));
    await D.dbPut('kv', 'peaks:med_orphan', { data: null });
  });
  await pg.reload(); await pg.waitForTimeout(2000);
  const A = await pg.evaluate(async () => {
    const D = await import('/js/core/db.js');
    const keys = (await D.dbKeys('blobs')).map(String).sort();
    return { keys, peaks: !!(await D.dbGet('kv', 'peaks:med_orphan')) };
  });
  ok(!A.keys.includes('med_orphan') && !A.keys.includes('px:med_orphan') && !A.peaks, 'A: khởi động dọn blob mồ côi + proxy + dạng sóng của nó');
  ok(['med_used', 'med_recent', 'px:med_used', 'ast:x', 'lut:y', 'ovl:z', 'tpl_1:med_q'].every((k) => A.keys.includes(k)), 'A: giữ media dự án đang làm / gần đây, proxy còn dùng, kho tài nguyên, LUT, video phủ, mẫu · ' + A.keys.join(','));

  const B = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), D = await import('/js/core/db.js'), G = await import('/js/core/storage.js');
    const cv = document.createElement('canvas'); cv.width = cv.height = 4; const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const m = await L.addMedia(blob, { type: 'image', name: 'moi.png' }); S.commit('nhập');
    await new Promise((r) => setTimeout(r, 200));
    delete S.state.project.media[m.id]; S.commit('Xoá media');
    await new Promise((r) => setTimeout(r, 1500)); // chờ tự lưu: bản trong DB không còn media này, chỉ lịch sử hoàn tác còn
    const inDb = !!(await D.dbGet('projects', 'current'))?.media?.[m.id];
    const g = await G.collectGarbage({ live: S.liveMediaMaps(), selfHolds: true });
    const kept = !!(await D.dbGet('blobs', m.id));
    S.undo();
    return { inDb, kept, back: !!S.state.project.media[m.id], removed: g.removed, skipped: g.skipped || null };
  });
  ok(!B.inDb && !B.skipped && B.kept && B.back, `B: dọn khi đang làm việc giữ file mà Ctrl+Z còn cần (đã dọn ${B.removed}, ${B.skipped || 'không bỏ qua'})`);

  const pg2 = await ctx.newPage(); await pg2.goto('http://localhost:8123/?nohome=1'); await pg2.waitForTimeout(1500);
  const C = await pg.evaluate(async () => {
    const D = await import('/js/core/db.js'), G = await import('/js/core/storage.js');
    await D.dbPut('blobs', 'med_orphan2', new Blob([new Uint8Array(4)]));
    const g = await G.collectGarbage({ live: [], selfHolds: true });
    return { skipped: g.skipped || null, still: !!(await D.dbGet('blobs', 'med_orphan2')) };
  });
  ok(C.skipped && C.still, 'C: có phiên thứ hai đang mở → không dọn · ' + C.skipped);
  await pg2.close(); await pg.waitForTimeout(300);

  await pg.evaluate(async () => { (await import('/js/ui/dialogs.js')).globalSettingsDialog(); });
  await pg.waitForFunction(() => /Đang dùng/.test(document.querySelector('.storage-info')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const D = await pg.evaluate(() => document.querySelector('.storage-info')?.textContent || '');
  ok(/Đang dùng .*(KB|MB|GB)/.test(D) && /med_orphan2|1 file không còn dùng/.test(D), 'D: Cài đặt chung hiện dung lượng + số file có thể dọn · ' + D);
  await pg.locator('button', { hasText: 'Dọn file không còn dùng' }).click(); await pg.waitForTimeout(800);
  const E = await pg.evaluate(async () => !!(await (await import('/js/core/db.js')).dbGet('blobs', 'med_orphan2')));
  ok(!E, 'D: nút “Dọn” xoá file mồ côi khi chỉ còn một phiên');
  ok(errs.length === 0, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
})();
