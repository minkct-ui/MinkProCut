// Mã AI đóng gói sẵn, không tải JavaScript từ mạng (cần Internet cho mô hình + WASM có kiểm SHA-256; không có mạng → SKIP):
//   A. Giọng đọc Piper: onnxruntime đóng gói (web/vendor/onnx) + piper-phonemize WASM/dữ liệu đã kiểm SHA-256 → ra mẫu âm thanh
//   B. Whisper (tiny): transformers.js đóng gói (web/vendor/transformers) + WASM đã kiểm SHA-256 → nhận dạng chạy hết
//   C. Dịch OPUS-MT vi→en dùng cùng bộ nạp
//   D. Demucs (worker): onnxruntime đóng gói nạp được trong worker (DEMUCS=1 để chạy cả mô hình 180 MB)
//   E. Không có request .js / .mjs nào ra ngoài localhost; WASM sai mã SHA-256 bị từ chối
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('OK', m); };
(async () => {
  const net = await fetch('https://huggingface.co/api/models/Xenova/whisper-tiny', { signal: AbortSignal.timeout(8000) }).then((r) => r.ok).catch(() => false);
  if (!net) { console.log('SKIP cần Internet (Hugging Face / jsDelivr)'); return; }
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await b.newContext({ ignoreHTTPSErrors: true }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  const ext = []; ctx.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://localhost') && !u.startsWith('blob:') && !u.startsWith('data:')) ext.push(u); });
  // máy chủ HTTP thật (không dùng page.route): Playwright không chặn được request của worker lồng trong worker,
  // nên luồng phụ (pthread) của onnxruntime trong worker Whisper / dịch / Demucs sẽ không nạp được qua page.route
  const http = require('http');
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    const hd = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };
    if (!f.startsWith(WEB) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, hd); return res.end(); }
    res.writeHead(200, { ...hd, 'Content-Type': MIME[path.extname(f)] || (f.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream') }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const BASE = `http://localhost:${srv.address().port}`;
  await pg.goto(BASE + '/?nohome=1'); await pg.waitForTimeout(1500);
  pg.on('console', (m) => { if (/^\[ai\]/.test(m.text())) console.log(m.text().slice(0, 200)); });
  // mỗi bước một lần evaluate, có giới hạn thời gian → biết ngay bước nào treo
  const R = {};
  const step = async (k, ms, fn, arg) => {
    const t0 = Date.now();
    R[k] = await Promise.race([pg.evaluate(fn, arg).catch((e) => ({ err: String(e.message || e).slice(0, 300) })), new Promise((r) => setTimeout(() => r({ err: `quá ${ms / 1000} s` }), ms))]);
    console.log(`[${k}] ${((Date.now() - t0) / 1000).toFixed(1)} s · ${JSON.stringify(R[k]).slice(0, 200)}`);
  };
  await step('A', 300000, async () => {
    const P = await import('/js/tts/piper.js');
    let last = 0;
    const r = await P.synthesize('Xin chào các bạn', { voiceId: 'vi_VN-vivos-x_low' }, (p) => { if (p?.loaded && p.loaded - last > 5e6) { last = p.loaded; console.log('[ai] Piper tải ' + (p.loaded / 1e6).toFixed(0) + ' MB'); } });
    let e = 0; for (let i = 0; i < r.samples.length; i += 10) e += r.samples[i] * r.samples[i];
    return { n: r.samples.length, sr: r.sampleRate, energy: e > 0.01 };
  });
  await step('B', 300000, async () => {
    const w = new Worker('/js/tools/whisper-worker.js', { type: 'module' });
    const sr = 16000, pcm = new Float32Array(sr * 2); for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i / 8) * 0.05 * Math.sin(i / 4000);
    let last = 0;
    const r = await new Promise((res) => {
      w.onmessage = (e) => { const m = e.data; if (m.type === 'progress' && m.loaded - last > 5e6) { last = m.loaded; console.log('[ai] Whisper tải ' + (m.loaded / 1e6).toFixed(0) + ' MB'); } if (m.type === 'result') res({ ok: true, keys: Object.keys(m).join(',') }); else if (m.type === 'error') res({ err: m.message }); };
      w.onerror = (e) => res({ err: 'worker: ' + (e.message || 'lỗi') });
      w.postMessage({ type: 'run', id: 1, model: 'Xenova/whisper-tiny', audio: pcm, language: 'en', words: false });
    });
    w.terminate();
    return r;
  });
  await step('C', 300000, async () => { const T = await import('/js/tools/translate.js'); return T.translateTexts(['Xin chào các bạn'], 'vi', 'en'); });
  await step('D', process.env.DEMUCS ? 1500000 : 30000, async (demucsFull) => {
    const w = new Worker('/js/tools/demucs-worker.js', { type: 'module' });
    let o = await new Promise((res) => { w.onerror = (e) => res({ err: 'worker: ' + (e.message || 'lỗi nạp') }); setTimeout(() => res({ loaded: true }), 1500); });
    if (demucsFull && o.loaded) {
      const SEG = 343980, L = new Float32Array(SEG), Rr = new Float32Array(SEG); for (let i = 0; i < SEG; i++) { L[i] = Math.sin(i / 20) * 0.3; Rr[i] = L[i]; }
      o = await new Promise((res) => { w.onmessage = (e) => { if (e.data.type === 'result') res({ loaded: true, full: true, stems: Object.keys(e.data).join(',') }); if (e.data.type === 'error') res({ err: e.data.message }); }; w.postMessage({ type: 'run', id: 1, left: L, right: Rr }); });
    }
    w.terminate();
    return o;
  }, !!process.env.DEMUCS);
  await step('Ebad', 60000, async () => {
    try { const V = await import('/js/core/verified.js'); await V.fetchVerified({ ...V.PINNED.phWasm, sha256: '0'.repeat(64), url: V.PINNED.phWasm.url + '?x' }); return 'nhận nhầm'; } catch (e) { return /SHA-256/.test(e.message) ? 'từ chối' : String(e.message); }
  });
  const extJs = ext.filter((u) => /\.(m?js)(\?|$)/.test(new URL(u).pathname));
  ok(R.A?.n > 5000 && R.A.energy, 'A: Piper tạo giọng bằng ORT + phiên âm đóng gói · ' + JSON.stringify(R.A).slice(0, 200));
  ok(R.B?.ok, 'B: Whisper (transformers.js đóng gói) chạy hết · ' + JSON.stringify(R.B).slice(0, 200));
  ok(Array.isArray(R.C) && /hello/i.test(R.C[0] || ''), 'C: dịch vi→en · ' + JSON.stringify(R.C).slice(0, 120));
  ok(R.D?.loaded && !R.D.err, 'D: worker Demucs nạp onnxruntime đóng gói' + (R.D?.full ? ' + tách nguồn chạy hết (' + R.D.stems + ')' : '') + ' · ' + JSON.stringify(R.D));
  ok(extJs.length === 0, 'E: không tải JavaScript từ mạng · ' + (extJs.join(' ') || 'ra ngoài: ' + [...new Set(ext.map((u) => new URL(u).host))].join(', ')));
  ok(R.Ebad === 'từ chối', 'E: WASM sai mã SHA-256 bị từ chối · ' + R.Ebad);
  ok(errs.length === 0, 'không lỗi trang ' + errs.join(' | '));
  await b.close(); srv.closeAllConnections?.(); srv.close();
})();
