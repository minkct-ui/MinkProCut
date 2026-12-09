// Mô hình khuôn mặt ĐÓNG GÓI SẴN: chạy hoàn toàn OFFLINE (mọi yêu cầu ra ngoài localhost đều bị chặn) rồi kiểm tra
//  1) Face Landmarker + Selfie Segmenter nạp từ web/vendor/mediapipe/ (nguồn "local"), không có yêu cầu mạng nào bị chặn;
//  2) nhận diện được khuôn mặt trong ảnh chân dung;
//  3) Đổi khung theo khuôn mặt (autoReframeClip faces:true) dùng bộ "landmarker" và bám theo mặt đang di chuyển.
// Cần ảnh chân dung: FACE_IMG=/đường/dẫn/portrait.jpg (vd https://storage.googleapis.com/mediapipe-assets/portrait.jpg, không nằm trong repo).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const IMG = process.env.FACE_IMG || '/tmp/claude-0/s/846645581540/scratchpad/face/portrait.jpg';
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
(async () => {
  if (!fs.existsSync(IMG)) { console.log('SKIP face_local: thiếu FACE_IMG (ảnh chân dung)'); return; }
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = [], blocked = [];
  pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route(/^https?:\/\/(?!localhost:8123)/, (r) => { blocked.push(r.request().url()); r.abort(); }); // OFFLINE
  await ctx.route('http://localhost:8123/**', (r) => {
    const u = new URL(r.request().url()); if (u.pathname === '/__portrait.jpg') return r.fulfill({ body: fs.readFileSync(IMG), contentType: 'image/jpeg' });
    const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const out = await pg.evaluate(async () => {
    const o = {};
    const F = await import('/js/tools/face.js'), SG = await import('/js/render/segment.js'), MP = await import('/js/tools/mediapipe.js');
    const img = new Image(); img.src = '/__portrait.jpg'; await img.decode();
    o.imgSize = [img.naturalWidth, img.naturalHeight];
    await F.loadFace(); o.faceSrc = MP.mediapipeSource.src; o.faceReady = F.faceReady();
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = Math.round(640 * img.naturalHeight / img.naturalWidth); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const faces = F.detectFaces(cv); o.faces = faces.length; o.faceWidthPx = faces[0] ? Math.round(faces[0].width) : 0;
    await SG.loadSegmenter(); o.segStatus = SG.segState.status;
    // video: ảnh chân dung (thu nhỏ) trượt ngang qua khung 640×360 trong 3 giây
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), R = await import('/js/tools/reframe.js');
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
    const sh = 900, sw = sh * img.naturalWidth / img.naturalHeight; // phóng ảnh để mặt rộng ~170 px trong khung 640×360 (mặt quá nhỏ thì không dò được)
    const fcu = faces[0].cu, fcv = faces[0].cv; // tâm mặt (0..1) trong ảnh
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const t0 = performance.now();
    while (performance.now() - t0 < 3500) { const t = (performance.now() - t0) / 1000; g.fillStyle = '#222'; g.fillRect(0, 0, 640, 360); const fx = 130 + t * 110; g.drawImage(img, fx - fcu * sw, 180 - fcv * sh, sw, sh); await new Promise((r) => setTimeout(r, 33)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'face.webm' });
    const cl = Ac.addMediaClip(m.id, { noCommit: true }); S.commit('t'); S.select([cl.id]);
    S.state.project.width = 1080; S.state.project.height = 1920; S.commit('9:16');
    const rf = await R.autoReframeClip(cl.id, { faces: true });
    o.reframe = rf && { keys: rf.keys, faces: rf.faces, finder: rf.finder };
    const xs = (cl.keyframes?.x || []).map((k) => Math.round(k.v)); o.xFirst = xs[0]; o.xLast = xs[xs.length - 1]; o.nx = xs.length;
    return o;
  });
  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(out.faceSrc === 'local', 'nguồn MediaPipe phải là local'); chk(out.faceReady, 'Face Landmarker sẵn sàng'); chk(out.faces >= 1, 'thấy ≥1 khuôn mặt trong ảnh');
  chk(out.segStatus === 'ready', 'Selfie Segmenter sẵn sàng'); chk(blocked.length === 0, 'không được có yêu cầu ra ngoài: ' + blocked.slice(0, 3).join(' '));
  chk(out.reframe && out.reframe.finder === 'landmarker', 'đổi khung dùng landmarker'); chk(out.reframe && out.reframe.faces > 3, 'thấy mặt ở nhiều khung video');
  chk(out.nx >= 2 && out.xLast < out.xFirst - 50, 'khung đi theo mặt sang phải (x giảm)'); chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ ...out, blocked: blocked.length, errs }));
  console.log(bad.length ? 'FAIL face_local: ' + bad.join('; ') : 'OK face_local'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
