// AI đa luồng: bản Windows gửi COOP + COEP (credentialless) qua tauri.conf.json → trang cô lập chéo nguồn → onnxruntime-web chạy nhiều luồng.
// Kiểm: (1) cấu hình Tauri có đủ hai header; (2) với hai header đó trang crossOriginIsolated, loadOrt() chọn > 1 luồng, suy luận đúng kích thước;
// (3) không có header thì 1 luồng (đường rơi về vẫn chạy); (4) đa luồng nhanh hơn rõ rệt khi máy có ≥ 3 nhân (bỏ qua mục này nếu ít nhân).
// (1)–(4) đo đường luồng chính (prefs.aiWorker = false). (5) Mặc định: bể Web Worker (mỗi worker 1 luồng, ô chạy song song) — nhanh hơn
// luồng chính 1 luồng ≥ 25% kể cả KHÔNG cô lập, và giao diện không đơ (khoảng hở lớn nhất giữa hai nhịp hẹn giờ < 400 ms; luồng chính đơ cả giây).
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
const conf = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../src-tauri/tauri.conf.json'), 'utf8'));
const hd = conf.app?.security?.headers || {};
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
ok(hd['Cross-Origin-Opener-Policy'] === 'same-origin' && hd['Cross-Origin-Embedder-Policy'] === 'credentialless', 'tauri.conf.json gửi COOP same-origin + COEP credentialless');
async function run(iso, worker = false) {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    const headers = { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }; if (iso) { headers['cross-origin-opener-policy'] = hd['Cross-Origin-Opener-Policy']; headers['cross-origin-embedder-policy'] = hd['Cross-Origin-Embedder-Policy']; }
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), headers }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async (WORKER) => {
    const P = await import('/js/core/prefs.js'); P.prefs.aiWorker = WORKER; P.prefs.aiEngine = 'cpu';
    const U = await import('/js/tools/upscale.js'), O = await import('/js/tools/onnx.js'); const ort = await O.loadOrt();
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${i * 9},70%,50%)`; g.fillRect(i * 3, (i * 7) % (h - 6), 20, 8); } return c; };
    await U.upscaleCanvas(mk(16, 16)); // nạp mô hình
    if (WORKER) for (let i = 0; i < 300 && (await O.getSession('swin2sr')).parallel < O.poolSize(); i++) await new Promise((r) => setTimeout(r, 200)); // chờ các worker phụ nạp xong
    let gap = 0, last = performance.now(); const iv = setInterval(() => { const n = performance.now(); gap = Math.max(gap, n - last); last = n; }, 20);
    const t = performance.now(); const up = await U.upscaleCanvas(mk(128, 96));
    const secs = (performance.now() - t) / 1000; gap = Math.max(gap, performance.now() - last); clearInterval(iv);
    return { iso: crossOriginIsolated, threads: ort.env.wasm.numThreads, secs, gap: Math.round(gap), out: [up.width, up.height], workers: (await O.getSession('swin2sr')).parallel || 0 };
  }, worker).catch((e) => ({ error: String(e.message || e) }));
  await b.close(); return { ...R, errs };
}
(async () => {
  const one = await run(false), many = await run(true);
  ok(!one.iso && one.threads === 1 && one.out[0] === 256 && one.out[1] === 192 && !one.errs.length, `không có header: 1 luồng vẫn suy luận đúng (${one.secs.toFixed(1)} s)`);
  ok(many.iso && many.threads > 1 && many.out[0] === 256 && many.out[1] === 192 && !many.errs.length, `có header: cô lập chéo nguồn, ${many.threads} luồng, suy luận đúng (${many.secs.toFixed(1)} s)`);
  if (os.cpus().length >= 4) ok(many.secs < one.secs * 0.75, `đa luồng nhanh hơn ≥ 25% (${one.secs.toFixed(1)} s → ${many.secs.toFixed(1)} s, ×${(one.secs / many.secs).toFixed(2)})`);
  else console.log('BỎ QUA so sánh tốc độ (ít hơn 4 nhân)');
  const pool = await run(false, true);
  ok(pool.workers >= 1 && pool.out?.[0] === 256 && pool.out?.[1] === 192 && !pool.errs.length, `bể worker (mặc định, không cần cô lập): ${pool.workers} worker, suy luận đúng (${pool.secs?.toFixed(1)} s) ${pool.error || ''}`);
  ok(pool.gap < 400 && one.gap > 700, `giao diện không đơ khi AI chạy trong worker (khoảng hở lớn nhất ${pool.gap} ms; chạy luồng chính: ${one.gap} ms)`);
  if (os.cpus().length >= 4) ok(pool.secs < one.secs * 0.75, `bể worker nhanh hơn luồng chính 1 luồng ≥ 25% (${one.secs.toFixed(1)} s → ${pool.secs.toFixed(1)} s, ×${(one.secs / pool.secs).toFixed(2)}); luồng chính đa luồng: ${many.secs.toFixed(1)} s`);
  if (bad) { console.log('FAIL'); process.exit(1); } console.log('OK ort_threads');
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1); });
