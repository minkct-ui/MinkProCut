// Khuôn mặt AI: nhận diện (MediaPipe Face Landmarker, cần Internet lần đầu), căn chỉnh khuôn mặt (kiểm bằng dò lại SAU khi dựng),
// khử mắt đỏ (vẽ đồng tử đỏ rồi đo lại), làm đẹp tự động. Cần ảnh chân dung: FACE_IMG=/đường/dẫn/portrait.jpg (public domain, không nằm trong repo).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const IMG = process.env.FACE_IMG || '/tmp/face2/portrait.jpg';
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
(async () => {
  if (!fs.existsSync(IMG)) { console.log('SKIP: không có ảnh chân dung ' + IMG); process.exit(0); }
  const b64 = fs.readFileSync(IMG).toString('base64');
  const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy; // sandbox: Chromium không tự đọc HTTPS_PROXY
  const b = await chromium.launch({ ...(PROXY ? { proxy: { server: PROXY } } : {}), args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
  const res = await pg.evaluate(async (b64) => {
    const { Compositor } = await import('/js/render/compositor.js'); const M = await import('/js/core/model.js'); const S = await import('/js/core/store.js');
    const { runtime } = await import('/js/media/library.js'); const F = await import('/js/tools/face.js'); const T = await import('/js/tools/facetools.js');
    const out = {};
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const base = await load('data:image/jpeg;base64,' + b64);
    const drawTo = (img, rotDeg = 0, paint) => { const c = document.createElement('canvas'); const r = Math.abs(rotDeg) === 90; c.width = r ? img.height : img.width; c.height = r ? img.width : img.height; const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(rotDeg * Math.PI / 180); g.drawImage(img, -img.width / 2, -img.height / 2); g.setTransform(1, 0, 0, 1, 0, 0); paint?.(g, c); return c; };
    const mount = (cnv, id) => { const p = M.createProject({ width: 640, height: 800 }); p.media[id] = { id, type: 'image', name: id, width: cnv.width, height: cnv.height }; runtime.set(id, { img: cnv });
      const clip = Object.assign(M.createClip('image', { mediaId: id }), { start: 0, duration: 3, fit: 'contain' }); p.tracks[0].clips = [clip]; S.loadProject(p); return { p, clip }; };
    const comp = new Compositor(document.createElement('canvas')); comp.resize(640, 800);
    const shot = (p, t = 0.5) => { comp.render(p, t, { project: p, videoFor: () => null }); const gl = comp.gl, W = 640, H = 800, a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a);
      const c = document.createElement('canvas'); c.width = W; c.height = H; const id = new ImageData(W, H); for (let y = 0; y < H; y++) id.data.set(a.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); c.getContext('2d').putImageData(id, 0, 0); return c; };
    await F.loadFace(); out.model = F.faceState.status;
    // 1) nhận diện ảnh gốc
    const f0 = F.detectFaces(base)[0]; out.found = !!f0; if (!f0) return out;
    out.base = { roll: +f0.roll.toFixed(1), eye: +f0.eye.toFixed(0), cu: +f0.cu.toFixed(3), cv: +f0.cv.toFixed(3) };
    // 2) căn chỉnh ảnh xoay 90° (chân dung nằm ngang) → dựng → dò lại
    for (const rot of [90, -90, 0]) {
      const cnv = drawTo(base, rot); const { p, clip } = mount(cnv, '__r' + rot);
      const pre = F.detectFaces(cnv)[0];
      const r = await T.alignFace(clip.id, {});
      const post = F.detectFaces(shot(p))[0];
      out['align' + rot] = { preRoll: pre ? +pre.roll.toFixed(1) : null, rot: clip.transform.rotation, scale: clip.transform.scale, x: clip.transform.x, y: clip.transform.y, postRoll: post ? +post.roll.toFixed(1) : null, postCu: post ? +post.cu.toFixed(3) : null, postCv: post ? +post.cv.toFixed(3) : null, postEye: post ? +post.eye.toFixed(0) : null };
    }
    // 3) mắt đỏ: vẽ đồng tử đỏ rồi khử
    const red = drawTo(base, 0, (g, c) => { for (const e of f0.eyes) { g.fillStyle = 'rgb(230,25,20)'; g.beginPath(); g.arc(e.u * c.width, e.v * c.height, f0.eye * 0.1 * (c.width / c.width), 0, 7); g.fill(); } });
    const redFrac = (cnv) => { const id = cnv.getContext('2d').getImageData(0, 0, cnv.width, cnv.height); const fa = F.detectFaces(cnv)[0] || f0; return fa.eyes.map((e) => +F.redFraction(id, e.u * cnv.width, e.v * cnv.height, fa.eye * 0.1 * (cnv.width / cnv.width)).toFixed(2)); };
    { const { p, clip } = mount(red, '__red'); const before = shot(p); out.redBefore = redFrac(before);
      const r = await T.removeRedEye(clip.id, {}); const fx = clip.effects?.find((e) => e.type === 'redeye_pt');
      out.redeye = { r, params: fx && fx.params, kf: fx?.keyframes ? Object.keys(fx.keyframes) : null }; const after = shot(p); out.redAfter = redFrac(after); out.redAfterCanvasEye = F.detectFaces(after)[0]?.eyes.map((e) => [+e.u.toFixed(3), +e.v.toFixed(3)]); }
    // ảnh không đỏ → không thêm hiệu ứng
    { const { clip } = mount(drawTo(base), '__nored'); const r = await T.removeRedEye(clip.id, {}); out.noRed = { r, fx: (clip.effects || []).map((e) => e.type) }; }
    // 3b) chỉnh dáng mặt: đo bề rộng hàm + độ mở mắt trước / sau khi dựng
    { const cnv = drawTo(base); const { p, clip } = mount(cnv, '__shape'); const pre = F.detectFaces(shot(p))[0];
      const r = await T.reshapeFace(clip.id, { eyes: 60, slim: 60 }); const imgS = shot(p); const post = F.detectFaces(imgS)[0];
      out.shape = { r, fx: (clip.effects || []).map((e) => e.type), params: Object.fromEntries((clip.effects || []).flatMap((e) => Object.entries(e.params).map(([k, v]) => [e.type + '.' + k, +(+v).toFixed(3)]))),
        jawRatio: post && pre ? +(post.jaw / pre.jaw).toFixed(3) : null, eyeRatio: post && pre ? +(post.eyeH / pre.eyeH).toFixed(3) : null, faceWRatio: post && pre ? +(post.width / pre.width).toFixed(3) : null, errs: [...comp.errors.entries()].map(([k, v]) => k + ':' + String(v).slice(0, 100)) };
      const pre0 = shot(p); window.__shape = imgS.toDataURL('image/jpeg', 0.85); }
    // 4) làm đẹp tự động
    { const { p, clip } = mount(drawTo(base), '__beau'); const a = shot(p); const r = await T.autoBeautify(clip.id, {}); const bimg = shot(p);
      const d = (x, y) => { const A = x.getContext('2d').getImageData(0, 0, 640, 800).data, B = y.getContext('2d').getImageData(0, 0, 640, 800).data; let s = 0; for (let i = 0; i < A.length; i += 4) s += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); return +(s / (A.length / 4) / 3).toFixed(2); };
      const lum = (c) => { const A = c.getContext('2d').getImageData(0, 0, 640, 800).data; let s = 0; for (let i = 0; i < A.length; i += 4) s += 0.299 * A[i] + 0.587 * A[i + 1] + 0.114 * A[i + 2]; return +(s / (A.length / 4)).toFixed(1); };
      out.beauty = { r, fx: clip.effects.map((e) => e.type), diff: d(a, bimg), lumBefore: lum(a), lumAfter: lum(bimg), errs: [...comp.errors.entries()].map(([k, v]) => k + ':' + String(v).slice(0, 120)) };
      window.__shots = { a: a.toDataURL('image/jpeg', 0.8), b: bimg.toDataURL('image/jpeg', 0.8) }; }
    // 6) VIDEO: người đưa mặt di chuyển + nghiêng → căn chỉnh → dò lại từng khung xem mặt có ở giữa / thẳng không
    { const L = await import('/js/media/library.js'); const Ac = await import('/js/core/actions.js'); const R = await import('/js/tools/reframe.js');
      const c = document.createElement('canvas'); c.width = 960; c.height = 540; const g = c.getContext('2d');
      const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
      const t0 = performance.now(); const sc = 0.9, fw = base.width * sc, fh = base.height * sc;
      while (performance.now() - t0 < 3200) { const t = (performance.now() - t0) / 1000; g.fillStyle = '#222'; g.fillRect(0, 0, 960, 540); g.save();
        g.translate(480 + 120 * Math.sin(t * 1.6), 160 + 40 * Math.cos(t * 2)); g.rotate((14 * Math.sin(t * 1.3) * Math.PI) / 180); g.drawImage(base, -fw / 2, -0.17 * fh, fw, fh); g.restore(); await new Promise((r) => setTimeout(r, 33)); }
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      const p = M.createProject({ width: 1080, height: 1920 }); S.loadProject(p);
      const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'face.webm' });
      const cl = Ac.addMediaClip(m.id, { noCommit: true }); S.commit('v'); S.select([cl.id]);
      const t1 = performance.now(); const r = await T.alignFace(cl.id, {}); const ms = Math.round(performance.now() - t1);
      const keys = Object.fromEntries(['x', 'y', 'scale', 'rotation'].map((k) => [k, (cl.keyframes?.[k] || []).length]));
      // dò lại từng khung (dùng chính bộ quét) và đo vị trí/góc SAU khi áp keyframe
      const media = S.state.project.media[cl.mediaId]; const W = p.width, H = p.height; const { uvToProject } = await import('/js/tools/tracker.js'); const { propValue } = M;
      const errs = [], rolls = [], sizes = [];
      await T.scanClip(cl, { fps: 4, max: 20 }, (cv, t) => { const f = F.detectFaces(cv)[0]; if (!f) return null; const q = uvToProject(cl, media.width, media.height, W, H, t, f.cu, f.cv);
        errs.push(Math.hypot(q[0] - W / 2, q[1] - H * 0.42)); rolls.push(f.roll - 0 + propValue(cl, 'rotation', t)); sizes.push(f.eye * propValue(cl, 'scale', t)); return null; });
      const pick = (a) => a.map((v) => +v.toFixed(1));
      out.video = { r: r && { samples: r.samples }, ms, keys, checked: errs.length, maxPosErrPx: +Math.max(...errs).toFixed(1), meanPosErrPx: +(errs.reduce((a, b) => a + b, 0) / errs.length).toFixed(1), rollAfter: pick(rolls), eyeSizes: pick(sizes) }; }
    // 5) giao diện: mục "Khuôn mặt AI" hiện ở tab Cơ bản của clip ảnh
    { const { clip } = mount(drawTo(base), '__ui'); S.select([clip.id]); await new Promise((r) => setTimeout(r, 600));
      out.ui = { btns: [...document.querySelectorAll('.face-btn')].map((x) => x.textContent), hasBg: !![...document.querySelectorAll('button')].find((x) => x.textContent.includes('Xoá phông')) }; }
    return out;
  }, b64);
  if (process.env.OUT) await pg.screenshot({ path: process.env.OUT + '_ui.png' });
  const shots = await pg.evaluate(() => window.__shots);
  if (process.env.OUT) { const sh = await pg.evaluate(() => window.__shape); if (sh) fs.writeFileSync(process.env.OUT + '_shape.jpg', Buffer.from(sh.split(',')[1], 'base64')); }
  if (process.env.OUT && shots) { fs.writeFileSync(process.env.OUT + '_a.jpg', Buffer.from(shots.a.split(',')[1], 'base64')); fs.writeFileSync(process.env.OUT + '_b.jpg', Buffer.from(shots.b.split(',')[1], 'base64')); }
  console.log(JSON.stringify({ ...res, errs }, null, 1)); await b.close(); process.exit(0);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
