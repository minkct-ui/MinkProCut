// Xoá vật thể ổn định theo thời gian (tools/cleanplate.js + removeObjectClip temporal): video nền hoạ tiết đứng yên, hộp đỏ chạy ngang,
// mặt nạ bám hộp. (1) “nền thật” bật: hộp biến mất ở mọi khung, vùng xoá sai khác nền gốc (video chỉ có nền) chỉ ngang mức nén của phần không bị đụng, tốt hơn AI
// từng khung, hầu như không khung nào cần AI, nhanh hơn; (2) máy quay lia (cả cảnh trôi): khung cho bị loại → AI điền mọi khung, vẫn hết hộp;
// (3) hàm thuần: temporalFill / ringDiff / fillSmallHoles / donorStep.
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg trong PATH để tạo video thử'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-tmp-'));
const mk = (name, geq, box) => { const f = path.join(TMP, name);
  const args = ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `nullsrc=s=192x112:r=10:d=1.6,format=rgb24,geq=${geq}`];
  if (box) args.push('-f', 'lavfi', '-i', 'color=c=red:s=24x24:r=10:d=1.6', '-filter_complex', "[0][1]overlay=x='12+t*100':y=44");
  args.push('-c:v', 'libvpx-vp9', '-crf', '4', '-b:v', '0', '-pix_fmt', 'yuv420p', f); cp.execFileSync('ffmpeg', args); return fs.readFileSync(f).toString('base64'); };
const TEX = "r='128+90*sin(X/3)*cos(Y/4)':g='128+90*cos(X/5+Y/3)':b='100+60*sin((X+Y)/6)'";
const PAN = "r='128+90*sin((X+T*40)/3)*cos(Y/4)':g='128+90*cos((X+T*40)/5+Y/3)':b='100+60*sin((X+T*40+Y)/6)'";
const V = { scene: mk('a.webm', TEX, true), bg: mk('b.webm', TEX, false), pan: mk('c.webm', PAN, true) };
fs.rmSync(TMP, { recursive: true, force: true });
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async (V) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), I = await import('/js/tools/inpaint.js'), C = await import('/js/tools/cleanplate.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // hàm thuần
    { const w = 30, h = 10, img = new Uint8ClampedArray(w * h * 4).fill(200), rem = new Uint8Array(w * h); rem[5 * w + 10] = 1; rem[5 * w + 11] = 1; img[(5 * w + 10) * 4] = 0;
      o.small = { left: C.fillSmallHoles(img, rem, w, h), v: img[(5 * w + 10) * 4] }; o.step = [C.donorStep(100, 1e6, 50e6), C.donorStep(10, 1e3)]; }
    const add = async (b64, name) => { const u8 = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const m = await L.addMedia(new File([u8], name + '.webm', { type: 'video/webm' }), { type: 'video', name }); for (let i = 0; i < 40 && !m.duration; i++) await wait(100); return m; };
    const frameAt = async (id, t) => { const v = document.createElement('video'); v.muted = true; v.src = L.runtime.get(id).url; await new Promise((r) => { v.onloadeddata = r; v.load(); }); v.currentTime = t; await new Promise((r) => (v.onseeked = r));
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
    const ms = await add(V.scene, 'scene'), mb = await add(V.bg, 'bg'), mp = await add(V.pan, 'pan');
    const setup = (mid) => { const P = S.state.project; P.width = 192; P.height = 112; P.fps = 10; P.tracks.forEach((t) => (t.clips.length = 0)); const vc = M.createClip('video', { mediaId: mid, name: 'v' }); vc.start = 0; vc.duration = 1.6; vc.fit = 'contain';
      vc.mask = { type: 'rect', x: 24 / 192, y: 56 / 112, w: 32 / 112, h: 32 / 112, rotation: 0, feather: 0, roundness: 0, invert: false };
      vc.maskKeys = { x: [{ t: 0, v: 24 / 192 }, { t: 1.5, v: 174 / 192 }], y: [{ t: 0, v: 56 / 112 }, { t: 1.5, v: 56 / 112 }] };
      P.tracks[0].clips.push(vc); S.commit('v'); return vc; };
    const TS = [0.15, 0.45, 0.75, 1.05, 1.35];
    const measure = async (outId) => { let err = 0, n = 0, red = 0, base = 0, nb = 0;
      for (const t of TS) { const a = await frameAt(outId, t), g = await frameAt(mb.id, t), bx = 12 + t * 100;
        for (let y = 44; y < 68; y++) for (let x = Math.round(bx) + 2; x < Math.round(bx) + 22; x++) { const i = (y * 192 + x) * 4; for (let c = 0; c < 3; c++) err += Math.abs(a[i + c] - g[i + c]); n++; }
        for (let y = 84; y < 104; y++) for (let x = 20; x < 170; x++) { const i = (y * 192 + x) * 4; for (let c = 0; c < 3; c++) base += Math.abs(a[i + c] - g[i + c]); nb++; }
        for (let i = 0; i < a.length; i += 4) if (a[i] > 236 && a[i + 1] < 50 && a[i + 2] < 50) red++; }
      return { err: err / n / 3, red, base: base / nb / 3 }; };
    let vc = setup(ms.id); let t0 = performance.now();
    const mT = await I.removeObjectClip(vc.id, { temporal: true }); for (let i = 0; i < 30 && !mT.duration; i++) await wait(100);
    o.T = { ...(await measure(mT.id)), secs: (performance.now() - t0) / 1000, st: mT.inpaintStats };
    S.undo(); vc = S.state.project.tracks[0].clips[0]; t0 = performance.now();
    const mA = await I.removeObjectClip(vc.id, { temporal: false }); for (let i = 0; i < 30 && !mA.duration; i++) await wait(100);
    o.A = { ...(await measure(mA.id)), secs: (performance.now() - t0) / 1000 };
    o.orig = await measure(ms.id);
    // máy quay lia → khung cho bị loại
    vc = setup(mp.id); const mPn = await I.removeObjectClip(vc.id, { temporal: true }); for (let i = 0; i < 30 && !mPn.duration; i++) await wait(100);
    let red = 0; for (const t of TS) { const a = await frameAt(mPn.id, t); for (let i = 0; i < a.length; i += 4) if (a[i] > 236 && a[i + 1] < 50 && a[i + 2] < 50) red++; }
    o.pan = { st: mPn.inpaintStats, red };
    return o;
  }, V);
  console.log(`   nền thật: lỗi ${R.T.err.toFixed(1)} · ${R.T.secs.toFixed(1)} s · ${JSON.stringify(R.T.st)}\n   chỉ AI: lỗi ${R.A.err.toFixed(1)} · nén (ngoài vùng) ${R.T.base.toFixed(1)} · ${R.A.secs.toFixed(1)} s · chưa xoá: lỗi ${R.orig.err.toFixed(1)}`);
  ok(R.small.left === 0 && R.small.v === 200 && R.step[0] === 2 && R.step[1] === 1, 'hàm thuần: lấp lỗ nhỏ từ lân cận, bước khung cho theo ngân sách bộ nhớ ' + JSON.stringify([R.small, R.step]));
  ok(R.orig.red > 1500 && R.T.red < 30, 'nền thật: hộp đỏ biến mất ở mọi khung đo (' + R.orig.red + ' → ' + R.T.red + ' điểm đỏ)');
  ok(R.T.err <= R.T.base * 1.15 && R.T.err < R.A.err * 0.8, `vùng xoá bằng nền thật sai khác nền gốc ngang phần không bị đụng (do nén: ${R.T.base.toFixed(1)}) — ${R.T.err.toFixed(1)}, AI từng khung: ${R.A.err.toFixed(1)}`);
  ok(R.T.st.temporal && R.T.st.realFraction > 0.9 && R.T.st.aiFrames <= 3, 'hầu hết vùng xoá lấy từ nền thật, gần như không cần AI: ' + JSON.stringify(R.T.st));
  ok(R.T.secs < R.A.secs, `nhanh hơn AI từng khung (${R.T.secs.toFixed(1)} s so với ${R.A.secs.toFixed(1)} s)`);
  ok(R.pan.st.aiFrames >= R.pan.st.frames - 2 && R.pan.st.realFraction < 0.2 && R.pan.red < 40, 'máy quay lia: khung cho bị loại → AI điền, vẫn hết hộp đỏ: ' + JSON.stringify(R.pan));
  ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} mục hỏng` : '\nTất cả đạt'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
