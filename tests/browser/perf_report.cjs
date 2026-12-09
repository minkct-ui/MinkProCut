// Báo cáo hiệu năng một chạm (tools/benchmark.js + Giao diện → Hiệu năng): (1) xuất thật một dự án nhỏ → exporter ghi số liệu
// lần xuất gần nhất (không có nội dung dự án); (2) runPerfReport (quick: bỏ 4K) ra đủ phần: máy, mã hoá / giải mã H.264 1080p,
// dựng + xuất dự án mẫu có ms từng công đoạn, RAM, lần xuất gần nhất; dự án đang mở không đổi; (3) nút trong hộp thoại hiện tóm tắt
// + sao chép / lưu; (4) huỷ giữa chừng.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 850 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), E = await import('/js/engine/exporter.js'), B = await import('/js/tools/benchmark.js');
    const o = {};
    // 1. xuất thật → ghi lại
    localStorage.removeItem(B.LAST_EXPORT_KEY);
    const p = M.createProject({ width: 320, height: 180, fps: 30 }); const c = M.createClip('text', { text: 'Bí mật dự án', duration: 1 }); c.start = 0; p.tracks[0].clips.push(c);
    await E.exportVideo(p, { format: 'mp4', fps: 30, width: 320, height: 180, bitrate: 1e6, audio: false });
    await new Promise((r) => setTimeout(r, 300));
    const raw = localStorage.getItem(B.LAST_EXPORT_KEY); o.last = JSON.parse(raw || 'null'); o.leak = /Bí mật/.test(raw || '');
    // 2. báo cáo
    const before = JSON.stringify(S.state.project); const t = performance.now(); const steps = [];
    const r = await B.runPerfReport({ quick: true, onProgress: (k, s) => steps.push(s) });
    o.rep = r; o.sec = (performance.now() - t) / 1000; o.steps = steps; o.same = JSON.stringify(S.state.project) === before; o.sum = B.summarize(r);
    o.storedAfter = localStorage.getItem(B.LAST_EXPORT_KEY) === raw; // xuất mẫu của báo cáo không ghi đè lần xuất thật
    // 4. huỷ
    const ac = new AbortController(); const pr = B.runPerfReport({ quick: true, signal: ac.signal }); setTimeout(() => ac.abort(), 200);
    o.abort = await pr.then(() => 'không huỷ', (e) => e.name);
    return o;
  });
  ok(R.last && R.last.width === 320 && R.last.frames === 30 && R.last.clips === 1 && R.last.msPerFrame && R.last.msPerFrame.render >= 0, 'xuất thật → ghi số liệu lần xuất gần nhất: ' + JSON.stringify(R.last));
  ok(!R.leak, 'số liệu ghi lại không chứa nội dung dự án (chữ trong clip)');
  const r = R.rep;
  ok(r.kind === 'minkprocut-perf-report' && r.machine && r.machine.cores > 0 && r.machine.webgl && r.machine.webgl.renderer, 'có thông tin máy: ' + JSON.stringify({ cores: r.machine.cores, gl: r.machine.webgl?.renderer, isolated: r.machine.isolated }));
  ok(r.codec1080 && r.codec1080.encodeFps > 0 && r.codec1080.decodeFps > 0, 'mã hoá / giải mã H.264 1080p: ' + JSON.stringify(r.codec1080));
  ok(r.export1080 && r.export1080.frames === 90 && r.export1080.fps > 0 && r.export1080.msPerFrame.render > 0, 'dựng + xuất dự án mẫu 1080p có ms từng công đoạn: ' + JSON.stringify(r.export1080));
  ok(!r.codec4k && !r.export4k && r.quick, 'quick bỏ phần 4K');
  ok(r.lastExport && r.lastExport.width === 320 && R.storedAfter, 'báo cáo có lần xuất thật gần nhất; xuất mẫu của báo cáo không ghi đè');
  ok(R.same, 'dự án đang mở không đổi');
  ok(!r.errors, 'không lỗi bước nào ' + JSON.stringify(r.errors || ''));
  ok(/H\.264 1080p: mã hoá/.test(R.sum) && /Xuất dự án mẫu 1080p/.test(R.sum), 'tóm tắt dễ đọc:\n' + R.sum);
  ok(R.abort === 'AbortError', 'huỷ giữa chừng → AbortError');
  console.log('   (báo cáo quick mất ' + R.sec.toFixed(1) + ' s trong SwiftShader)');
  // 3. nút trong hộp thoại Giao diện → Hiệu năng
  await pg.evaluate(async () => { (await import('/js/ui/dialogs.js')).appearanceDialog(); });
  await pg.waitForTimeout(400);
  const has = await pg.locator('#dlg button', { hasText: 'Đo hiệu năng máy này' }).count();
  ok(has === 1, 'hộp thoại Giao diện có nút “📊 Đo hiệu năng máy này”');
  ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} mục hỏng` : '\nTất cả đạt'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
