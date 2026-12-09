// Giao diện AI tăng độ phân giải (tab Cơ bản) và AI xoá vật thể (tab Mặt nạ) trong Inspector: hiện đúng điều kiện, ước tính thời gian,
// bấm chạy → thanh tiến độ → media mới + hoàn tác; nút huỷ; hướng dẫn khi chưa có mặt nạ.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), I = await import('/js/ui/inspector.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const c = document.createElement('canvas'); c.width = 48; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#4a7ab0'; g.fillRect(0, 0, 48, 32); g.fillStyle = '#d33'; g.fillRect(18, 10, 10, 10);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const mi = await L.addMedia(blob, { type: 'image', name: 'a.png' });
    const P = S.state.project; P.width = 48; P.height = 32; P.tracks.forEach((t) => (t.clips.length = 0));
    const ic = M.createClip('image', { mediaId: mi.id, name: 'a' }); ic.start = 0; ic.duration = 2; ic.fit = 'contain'; S.state.project.tracks[0].clips.push(ic); S.commit('img'); S.select([ic.id]);
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;right:0;top:0;width:340px;height:880px;overflow:auto;z-index:99;background:#111'; document.body.append(host);
    const insp = new I.Inspector(host); const cur = () => S.state.project.tracks[0].clips[0];
    const sect = (t) => [...host.querySelectorAll('h4')].find((x) => x.textContent.includes(t))?.parentElement;
    const btnOf = (sec, t) => sec && [...sec.querySelectorAll('button')].find((x) => x.textContent.includes(t));
    // ----- tăng độ phân giải -----
    insp.tab.image = 'basic'; insp.render();
    const up = sect('AI tăng độ phân giải ×2'); o.up = { shown: !!up, hint: up?.querySelector('.hint')?.textContent.slice(0, 120), btn: !!btnOf(up, 'Tăng độ phân giải'), cancelHidden: btnOf(up, 'Huỷ')?.style.display === 'none' };
    btnOf(up, 'Tăng độ phân giải').click(); await wait(100);
    o.up.running = { disabled: btnOf(up, '⏳') ? btnOf(up, '⏳').disabled : null, cancelShown: btnOf(up, 'Huỷ')?.style.display !== 'none' };
    for (let i = 0; i < 400 && cur().mediaId === mi.id; i++) await wait(200);
    const m2 = S.state.project.media[cur().mediaId]; o.up.done = { dims: [m2?.width, m2?.height], generated: m2?.generated, name: cur().name };
    S.undo(); o.up.undone = cur().mediaId === mi.id;
    // ----- xoá vật thể: chưa có mặt nạ -----
    insp.tab.image = 'mask'; insp.render();
    let rm = sect('AI xoá vật thể'); o.rm = { shown: !!rm, noMaskHint: rm?.querySelector('.hint')?.textContent.slice(0, 60), noBtn: !btnOf(rm, 'Xoá vật thể') };
    cur().mask = { type: 'rect', x: 23 / 48, y: 15 / 32, w: 0.3, h: 0.45, rotation: 0, feather: 0.02, roundness: 0, invert: false }; S.commit('mask'); insp.render();
    rm = sect('AI xoá vật thể'); o.rm.btn = !!btnOf(rm, 'Xoá vật thể trong vùng mặt nạ'); o.rm.noStable = ![...rm.querySelectorAll('.row label')].some((l) => l.textContent.includes('Cảnh tĩnh')); // ảnh: không có ô cảnh tĩnh
    btnOf(rm, 'Xoá vật thể trong vùng mặt nạ').click(); await wait(100);
    o.rm.running = btnOf(rm, '⏳')?.disabled ?? null;
    for (let i = 0; i < 400 && cur().mediaId === mi.id; i++) await wait(200);
    o.rm.done = { generated: S.state.project.media[cur().mediaId]?.generated, maskGone: cur().mask.type === 'none', name: cur().name };
    S.undo(); o.rm.undone = cur().mediaId === mi.id && cur().mask.type === 'rect';
    // ----- nút huỷ giữa chừng (video giả: dùng ảnh nhưng huỷ ngay khi bắt đầu) -----
    insp.tab.image = 'basic'; insp.render(); const up2 = sect('AI tăng độ phân giải ×2'); btnOf(up2, 'Tăng độ phân giải').click(); await wait(30); btnOf(up2, 'Huỷ').click();
    for (let i = 0; i < 50 && btnOf(up2, 'Tăng độ phân giải')?.disabled !== false; i++) await wait(200);
    o.cancel = { reEnabled: btnOf(up2, 'Tăng độ phân giải')?.disabled === false, untouched: cur().mediaId === mi.id };
    // ----- clip không phải ảnh/video: không có mục AI -----
    const t = M.createClip('text', { name: 't' }); t.start = 3; t.duration = 1; S.state.project.tracks[0].clips.push(t); S.commit('t'); S.select([t.id]); insp.tab.text = 'basic'; insp.render();
    o.textNo = !sect('AI tăng độ phân giải ×2') && !sect('AI xoá vật thể');
    return o;
  });
  await b.close();
  let ok = true; const failed = []; const chk = (name, cond, info) => { if (!cond) { ok = false; failed.push(name + ' → ' + JSON.stringify(info).slice(0, 220)); } console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk('tab Cơ bản của clip ảnh: mục “AI tăng độ phân giải ×2” có kích thước, ước tính, nút', R.up.shown && /48×32 → 96×64/.test(R.up.hint) && /Ước tính/.test(R.up.hint) && R.up.btn && R.up.cancelHidden, R.up);
  chk('đang chạy: nút bị khoá và hiện nút Huỷ', R.up.running.disabled === true && R.up.running.cancelShown, R.up);
  chk('xong: media mới 96×64 (generated=upscale), tên clip đổi; hoàn tác được', R.up.done.dims[0] === 96 && R.up.done.dims[1] === 64 && R.up.done.generated === 'upscale' && /🔍/.test(R.up.done.name) && R.up.undone, R.up);
  chk('tab Mặt nạ: chưa có mặt nạ → hướng dẫn, không có nút', R.rm.shown && /mặt nạ/i.test(R.rm.noMaskHint) && R.rm.noBtn, R.rm);
  chk('có mặt nạ chữ nhật → nút xoá; ảnh không có ô “Cảnh tĩnh”', R.rm.btn && R.rm.noStable, R.rm);
  chk('xoá vật thể: chạy → media mới (generated=inpaint), bỏ mặt nạ; hoàn tác trả cả mặt nạ', R.rm.running === true && R.rm.done.generated === 'inpaint' && R.rm.done.maskGone && /🧽/.test(R.rm.done.name) && R.rm.undone, R.rm);
  chk('bấm Huỷ: nút bật lại, project không đổi', R.cancel.reEnabled && R.cancel.untouched, R.cancel);
  chk('clip văn bản: không có mục AI', R.textNo, R.textNo);
  chk('không có lỗi trang', errs.length === 0, errs);
  if (!ok) console.log('FAIL ' + 'ai_ui' + ': ' + failed.join(' ¦ '));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL ' + 'ai_ui' + ': ngoại lệ — ' + String(e && e.message || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); process.exit(2); });
