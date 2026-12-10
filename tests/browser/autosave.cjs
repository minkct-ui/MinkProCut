// Tự lưu nhẹ: bản “current” vẫn ghi sau mỗi lần dừng chỉnh, còn danh sách gần đây (kèm ảnh JPEG) tối đa 1 lần / 30 s
// và cập nhật ngay khi rời dự án (mở trang chủ, đổi dự án). Không nạp lại mọi dự án gần đây ở mỗi lần tự lưu.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('OK', m); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), D = await import('/js/core/db.js'), P = await import('/js/core/prefs.js'), H = await import('/js/ui/home.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    P.setPref('autosaveMs', 300);
    // 5 dự án gần đây khác để thấy chi phí đọc
    for (let i = 0; i < 5; i++) { const p = M.createProject(); p.tracks[0].clips.push(M.createClip('text', { text: 'x', duration: 1 })); await D.dbPut('projects', 'recent:' + p.id, { project: p, modified: i, clips: 1, duration: 1 }); }
    let gets = 0, recentPuts = 0;
    const og = IDBObjectStore.prototype.get, op = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.get = function (k) { if (this.name === 'projects') gets++; return og.call(this, k); };
    IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'projects' && String(k).startsWith('recent:')) recentPuts++; return op.call(this, v, k); };
    const tr = S.state.project.tracks[0];
    for (let i = 0; i < 6; i++) { const c = M.createClip('text', { text: 'c' + i, duration: 1 }); c.start = i; tr.clips.push(c); S.commit('thêm ' + i); await wait(450); }
    await wait(300);
    const cur = await D.dbGet('projects', 'current');
    const o = { gets, recentPuts, currentClips: cur.tracks.flatMap((t) => t.clips).length };
    // rời dự án: mở trang chủ → danh sách gần đây có trạng thái mới nhất
    const c = M.createClip('text', { text: 'cuối', duration: 1 }); c.start = 9; tr.clips.push(c); S.commit('cuối'); await wait(450);
    await H.openHome();
    const rec = await D.dbGet('projects', 'recent:' + S.state.project.id);
    o.recentClipsAfterHome = rec?.clips;
    IDBObjectStore.prototype.get = og; IDBObjectStore.prototype.put = op;
    return o;
  });
  ok(R.currentClips === 6, 'bản “current” tự lưu sau mỗi lần dừng chỉnh (' + R.currentClips + ' clip)');
  ok(R.recentPuts === 1, '6 lần tự lưu → ghi danh sách gần đây đúng 1 lần (' + R.recentPuts + ')');
  ok(R.gets <= 3, 'không nạp lại mọi dự án gần đây ở mỗi lần tự lưu (đọc ' + R.gets + ' lần; trước đây ~6 × 6)');
  ok(R.recentClipsAfterHome === 7, 'mở trang chủ → dự án gần đây cập nhật ngay (' + R.recentClipsAfterHome + ' clip)');
  ok(errs.length === 0, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
})();
