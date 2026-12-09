// Bám vật thể: lõi thuần (xoay + phóng từ hai điểm neo, khớp với phép biến đổi đồng dạng đã biết) và tích hợp
// (video quay từ canvas có nền xoay + phóng + trượt → clip phủ ghi keyframe x/y/rotation/scale đúng giá trị).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);

  const A = await pg.evaluate(async () => {
    const T = await import('/js/tools/tracker.js'); const o = {};
    const W = 320, H = 180, cx = W / 2, cy = H / 2;
    const tex = (x, y) => Math.max(0, Math.min(255, 128 + 50 * Math.sin(x * 0.11) + 40 * Math.sin(y * 0.17 + x * 0.03) + 25 * Math.sin((x + y) * 0.29) + 20 * Math.sin(x * 0.53 - y * 0.41)));
    // khung i: điểm q của khung 0 → c0 + s·R(θ)(q − c0) + (ox,oy)   (c0 = tâm ảnh)
    const frame = (th, s, ox, oy) => { const d = new Uint8Array(W * H), c = Math.cos(th), sn = Math.sin(th);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const px = (x - cx - ox) / s, py = (y - cy - oy) / s; d[y * W + x] = tex(px * c + py * sn + cx, -px * sn + py * c + cy); } return d; };
    const N = 40, frames = [], truth = [];
    for (let i = 0; i < N; i++) { const k = i / (N - 1), th = (25 * Math.PI / 180) * k, s = 1 + 0.5 * k, ox = 12 * k, oy = -6 * k; truth.push({ th, s }); frames.push({ w: W, h: H, d: frame(th, s, ox, oy), t: i / 20 }); }
    const start = [cx, cy], size = 31;
    const b0 = T.pickAnchor(frames[0], start, size, 0.3 * W); o.anchor = b0;
    const pa = T.trackPoints(frames, start, size), pb = T.trackPoints(frames, b0, size);
    const sim = T.similarityFromAnchors(pa, pb);
    let er = 0, es = 0; for (let i = 0; i < N; i++) { er = Math.max(er, Math.abs((sim[i].rot - truth[i].th) * 180 / Math.PI)); es = Math.max(es, Math.abs(sim[i].scale / truth[i].s - 1)); }
    o.maxRotErrDeg = +er.toFixed(2); o.maxScaleErr = +es.toFixed(3); o.endRotDeg = +(sim[N - 1].rot * 180 / Math.PI).toFixed(2); o.endScale = +sim[N - 1].scale.toFixed(3);
    // góc "mở" liên tục: quay 200° qua ±180° không bị nhảy
    const fakeA = [], fakeB = []; for (let i = 0; i < 40; i++) { const a = (200 * Math.PI / 180) * i / 39; fakeA.push({ x: 0, y: 0, score: 1 }); fakeB.push({ x: 50 * Math.cos(a), y: 50 * Math.sin(a), score: 1 }); }
    o.unwrapEndDeg = +(T.similarityFromAnchors(fakeA, fakeB)[39].rot * 180 / Math.PI).toFixed(1);
    // điểm neo mất dấu → giữ giá trị trước
    const lostB = fakeB.map((p, i) => ({ ...p, score: i === 20 ? 0.1 : 1 })); const hs = T.similarityFromAnchors(fakeA, lostB); o.heldFlag = !!hs[20].held && Math.abs(hs[20].rot - hs[19].rot) < 1e-9;
    // ảnh phẳng → không có điểm neo
    o.flatAnchor = T.pickAnchor({ w: W, h: H, d: new Uint8Array(W * H).fill(90) }, start, size, 0.3 * W);
    const ser = T.simplifySeries([0, 1, 2, 3, 4], [0, 1, 2, 3, 4], 0.01); o.simplifyLine = ser.length;
    return o;
  });

  const B = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), M = await import('/js/core/model.js'), T = await import('/js/tools/tracker.js');
    const o = {};
    const tex = document.createElement('canvas'); tex.width = 1400; tex.height = 1000; const tg = tex.getContext('2d'); tg.fillStyle = '#456'; tg.fillRect(0, 0, 1400, 1000);
    for (let i = 0; i < 1100; i++) { tg.fillStyle = `hsl(${(i * 47) % 360},60%,${30 + (i * 13) % 40}%)`; tg.fillRect((i * 137) % 1380, (i * 71) % 980, 10 + (i * 7) % 40, 8 + (i * 11) % 30); }
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const ROT = 8, SC = 0.15; // độ/giây, tỉ lệ/giây
    const t0 = performance.now();
    while (performance.now() - t0 < 3500) { const t = (performance.now() - t0) / 1000; g.fillStyle = '#000'; g.fillRect(0, 0, 640, 360);
      g.save(); g.translate(320 + 25 * t, 180); g.rotate((ROT * t * Math.PI) / 180); g.scale(1 + SC * t, 1 + SC * t); g.drawImage(tex, -700, -500); g.restore(); await new Promise((r) => setTimeout(r, 33)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'rs.webm' });
    const P = S.state.project; const cl = Ac.addMediaClip(m.id, { noCommit: true }); cl.fit = 'fill'; S.commit('v');
    const meta = await L.createColorMedia(['#00ff00'], 'ov', 100, 100); const ov = M.createClip('image', { mediaId: meta.id, duration: 3 }); ov.start = 0; ov.fit = 'fill';
    const tr = M.createTrack('visual'); P.tracks.unshift(tr); tr.clips.push(ov); S.commit('ov');
    const r0 = await T.trackOverlay(ov.id, { size: 0.16 }); o.posOnly = r0 && { keys: r0.keys, rot: r0.rotKeys, sc: r0.scaleKeys }; o.noRotKeys = !(ov.keyframes?.rotation?.length) && !(ov.keyframes?.scale?.length);
    const r = await T.trackOverlay(ov.id, { size: 0.16, rotate: true, zoom: true }); o.full = r && { keys: r.keys, rot: r.rotKeys, sc: r.scaleKeys, note: r.simNote, lost: r.lostPct, anchor: r.anchorInfo && { b0: r.anchorInfo.b0, lostB: r.anchorInfo.lostB } };
    const rk = ov.keyframes?.rotation || [], sk = ov.keyframes?.scale || [], xk = ov.keyframes?.x || [];
    o.maxRotErr = Math.max(0, ...rk.map((k) => Math.abs(k.v - ROT * k.t))); o.maxScaleErr = Math.max(0, ...sk.map((k) => Math.abs(k.v - (1 + SC * k.t))));
    o.endRot = rk.length ? +rk[rk.length - 1].v.toFixed(1) : null; o.endTime = rk.length ? rk[rk.length - 1].t : null; o.endScale = sk.length ? +sk[sk.length - 1].v.toFixed(3) : null; o.nx = xk.length;
    o.xGrow = xk.length ? xk[xk.length - 1].v > xk[0].v + 20 : false; // vật trượt sang phải
    const r2 = await T.trackOverlay(ov.id, { size: 0.16 }); o.afterOff = { rotKeys: (ov.keyframes?.rotation || []).length, scKeys: (ov.keyframes?.scale || []).length, base: ov.transform.rotation };
    return o;
  });

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(A.maxRotErrDeg < 1.5, 'lõi: sai số xoay < 1,5° (đo ' + A.maxRotErrDeg + ')'); chk(A.maxScaleErr < 0.03, 'lõi: sai số phóng < 3% (đo ' + A.maxScaleErr + ')');
  chk(Math.abs(A.unwrapEndDeg - 200) < 0.5, 'góc mở liên tục 200°'); chk(A.heldFlag, 'điểm neo mất dấu giữ giá trị'); chk(A.flatAnchor === null, 'ảnh phẳng không có neo'); chk(A.simplifyLine === 2, 'RDP đường thẳng còn 2 điểm');
  chk(B.posOnly && B.posOnly.rot === 0 && B.posOnly.sc === 0 && B.noRotKeys, 'bám vị trí đơn thuần không tạo keyframe xoay / phóng');
  chk(B.full && B.full.rot > 1 && B.full.sc > 1, 'có keyframe xoay + phóng: ' + JSON.stringify(B.full));
  chk(B.maxRotErr < 3.5, 'video: sai số xoay < 3,5° (đo ' + (B.maxRotErr && B.maxRotErr.toFixed(2)) + ')'); chk(B.maxScaleErr < 0.07, 'video: sai số phóng < 0,07 (đo ' + (B.maxScaleErr && B.maxScaleErr.toFixed(3)) + ')');
  chk(B.xGrow, 'vị trí đi theo vật trượt sang phải'); chk(B.afterOff.rotKeys === 0 && B.afterOff.scKeys === 0 && B.afterOff.base === 0, 'chạy lại không bật xoay / phóng → gỡ keyframe, trả giá trị gốc: ' + JSON.stringify(B.afterOff));
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ A, B, errs })); console.log(bad.length ? 'FAIL tracker: ' + bad.join('; ') : 'OK tracker'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
