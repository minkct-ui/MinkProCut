// Thư viện media và lịch sử hoàn tác (lỗi tìm thấy khi rà soát 10/12/2026):
//   A. nhập file → thêm clip → Ctrl+Z: các file vừa nhập KHÔNG biến khỏi thư viện (trước đây mất hết, vì media nằm trong ảnh chụp hoàn tác)
//   B. sau hoàn tác, ảnh vẫn có thời lượng Infinity (JSON từng biến thành null)
//   C. bên trong clip lồng: hoàn tác rồi nhập file + thêm clip → thoát → dự án gốc có media đó (trước đây clip trỏ tới media không tồn tại)
//   D. hoàn tác thao tác “Xoá media” (chuột phải trong thư viện) trả lại cả media lẫn clip
//   E. xoá media đang dùng bên trong clip lồng: gỡ cả clip con, không để tham chiếu treo
//   F. migrateProject: ảnh có duration null (file .mink cũ) → Infinity; clip con trong clip lồng được bổ sung trường mặc định
//   G. ghi IndexedDB thất bại (ổ đầy) → hiện cảnh báo ngay thay vì chỉ ghi console
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('OK', m); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  pg.on('dialog', (d) => d.accept());
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), A = await import('/js/core/actions.js'), L = await import('/js/media/library.js');
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const all = () => [...M.allClips(S.state.project)];
    S.state.project.tracks.forEach((t) => (t.clips.length = 0)); S.commit('setup');
    const cv = document.createElement('canvas'); cv.width = cv.height = 8; const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    const img = (n) => L.addMedia(blob, { type: 'image', name: n + '.png' });
    // A + B
    const ms = []; for (let i = 0; i < 3; i++) ms.push(await img('a' + i));
    A.addMediaClip(ms[0].id); await wait(50);
    o.A_clipAdded = all().length === 1;
    S.undo();
    o.A_clipsAfterUndo = all().length; o.A_libAfterUndo = ms.filter((m) => S.state.project.media[m.id]).length;
    o.B_dur = S.state.project.media[ms[1].id]?.duration === Infinity;
    S.redo(); o.A_redo = all().length === 1;
    // C
    S.select([all()[0].id]); A.makeCompound();
    const kid = all().find((c) => c.type === 'compound').id;
    S.select([kid]); A.enterCompound();
    const inner0 = S.state.project.tracks.flatMap((t) => t.clips)[0]; inner0.name = 'đổi'; S.commit('sửa'); S.undo();
    const mNew = await img('trong');
    const c = M.createClip('image', { mediaId: mNew.id, duration: 1 }); c.start = 5; S.state.project.tracks.find((t) => t.kind === 'visual').clips.push(c); S.commit('thêm bên trong');
    o.C_rootWhileInside = !!S.rootProject().media[mNew.id]; // tự lưu khi đang ở trong cũng phải có
    A.exitCompound();
    o.C_rootAfterExit = !!S.state.project.media[mNew.id] && JSON.stringify(S.state.project).includes(mNew.id);
    return { o, ids: ms.map((m) => m.id), kid, mNew: mNew.id };
  });
  const o = R.o;
  ok(o.A_clipAdded && o.A_clipsAfterUndo === 0 && o.A_libAfterUndo === 3 && o.A_redo, `A: Ctrl+Z gỡ clip nhưng giữ 3 file trong thư viện (còn ${o.A_libAfterUndo}/3)`);
  ok(o.B_dur, 'B: ảnh vẫn có thời lượng Infinity sau hoàn tác');
  ok(o.C_rootWhileInside, 'C: đang ở trong clip lồng (sau hoàn tác) — dự án gốc đã có file vừa nhập');
  ok(o.C_rootAfterExit, 'C: thoát clip lồng — media vừa nhập còn trong dự án gốc');

  // D + E: chuột phải media “a0” (đang dùng bên trong clip lồng) trong thư viện → Xoá
  await pg.evaluate(() => window.__mink.panels.show('media'));
  await pg.waitForTimeout(300);
  const tile = pg.locator(`.media-item[data-media="${R.ids[0]}"]`);
  const found = await tile.count();
  if (found) { await tile.click({ button: 'right' }); await pg.waitForTimeout(300); }
  const E = await pg.evaluate(async ({ id, kid, found }) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js');
    const o = { found };
    const K = [...M.allClips(S.state.project)].find((c) => c.id === kid);
    o.E_gone = !S.state.project.media[id] && !JSON.stringify(S.state.project.tracks).includes(id) && !!K;
    S.undo();
    o.D_back = !!S.state.project.media[id] && JSON.stringify(S.state.project.tracks).includes(id);
    // F
    const p = M.createProject();
    p.media.x = { id: 'x', type: 'image', name: 'x', duration: null };
    const kc = M.createClip('compound'); kc.inner = { tracks: [{ id: 't', kind: 'visual', clips: [{ id: 'k1', type: 'text', start: 0, duration: 1, text: 'cũ' }] }] };
    p.tracks[0].clips.push(kc);
    M.migrateProject(p);
    const k1 = kc.inner.tracks[0].clips[0];
    o.F_dur = p.media.x.duration === Infinity; o.F_inner = !!k1.transform && !!k1.style;
    return o;
  }, { id: R.ids[0], kid: R.kid, found });
  ok(E.found === 1, 'ô media “a0.png” có trong thư viện');
  ok(E.E_gone, 'E: chuột phải → Xoá media đang dùng trong clip lồng → gỡ cả clip con, không còn tham chiếu');
  ok(E.D_back, 'D: hoàn tác “Xoá media” trả lại media và clip');
  ok(E.F_dur && E.F_inner, 'F: migrateProject sửa thời lượng ảnh null và bổ sung trường cho clip con trong clip lồng');
  // G: ghi IndexedDB thất bại (giả lập ổ đầy) → báo ngay bằng thông báo, không im lặng
  const G = await pg.evaluate(async () => {
    const L = await import('/js/media/library.js'), D = await import('/js/core/db.js');
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (this.name === 'blobs') throw new DOMException('giả lập', 'QuotaExceededError'); return orig.apply(this, a); };
    const cv = document.createElement('canvas'); cv.width = cv.height = 4; const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    await L.addMedia(blob, { type: 'image', name: 'day.png' });
    const r1 = await D.dbPut('blobs', 'x', blob);
    await new Promise((r) => setTimeout(r, 300));
    IDBObjectStore.prototype.put = orig;
    const r2 = await D.dbPut('kv', 'g-test', 1);
    const t = [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ');
    return { r1, r2, toast: /Không lưu được file media/.test(t) && /đầy/.test(t), n: (t.match(/Không lưu được file media/g) || []).length };
  });
  ok(G.r1 === false && G.r2 === true, 'G: dbPut trả về false khi lỗi, true khi thành công');
  ok(G.toast && G.n === 1, 'G: ghi media thất bại (ổ đầy) → hiện cảnh báo đúng một lần');
  ok(errs.length === 0, 'không lỗi trang ' + errs.join(' | '));
  console.log(JSON.stringify({ o, E, G, errs }));
  await b.close();
})();
