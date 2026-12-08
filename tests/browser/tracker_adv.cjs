// Bám nâng cao: MẶT NẠ và PHỐI CẢNH.
//  A) Lõi homography (tách / dựng lại, DLT) chính xác tới sai số số học.
//  B) Bám mặt nạ: cảnh phẳng có "camera" phóng + xoay + trượt, một thanh sáng nằm trên cảnh. Mặt nạ chữ nhật đặt đúng lên thanh ở khung đầu → trackMask →
//     tại nhiều thời điểm, vùng hiện ra (mặt nạ) có trọng tâm, hướng và diện tích khớp với thanh sáng đo từ ảnh không mặt nạ. Cả mặt nạ vẽ tay (poly).
//  D) Mặt nạ vẽ tay không bị lật dọc (so với mặt nạ hình).
//  C) Bám phối cảnh: mặt phẳng dựng bằng homography đổi theo thời gian (xoay + phóng + nghiêng quanh trục dọc); clip phủ hình chữ nhật đỏ đặt lên phẳng →
//     trackOverlay({perspective:true}) → ảnh dựng của lớp phủ khớp tứ giác thật (IoU cao); gỡ khi bám thường.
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
    const Hm = await import('/js/tools/homography.js'); let worst = 0; let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
    for (let i = 0; i < 100; i++) { const p = { tx: rnd() * 50, ty: rnd() * 50, theta: rnd() * 0.5, s: 0.7 + Math.abs(rnd()), a: rnd() * 0.3, b: rnd() * 0.3, hx: rnd() * 0.004, hy: rnd() * 0.004 };
      const H = Hm.composeHomography(p), d = Hm.decomposeHomography(H); if (!d) { worst = 9; break; }
      for (const k of ['theta', 's', 'a', 'b']) worst = Math.max(worst, Math.abs(d[k] - p[k])); worst = Math.max(worst, Math.abs(d.hx - p.hx) * 100, Math.abs(d.hy - p.hy) * 100);
      const src = [[-60, -40], [60, -40], [60, 40], [-60, 40]], dst = src.map(([x, y]) => Hm.applyH(H, x, y)), H2 = Hm.solveHomography(src, dst);
      for (const [x, y] of [[0, 0], [30, 20], [-50, 35]]) { const u = Hm.applyH(H, x, y), v = Hm.applyH(H2, x, y); worst = Math.max(worst, Math.hypot(u[0] - v[0], u[1] - v[1])); } }
    return { worst };
  });

  const B = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), T = await import('/js/tools/tracker.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const P = S.state.project; P.width = 640; P.height = 360; S.commit('size');
    // mặt phẳng 1400×900, thanh sáng (vàng) nằm tại (650,430) kích thước 150×26
    const plane = document.createElement('canvas'); plane.width = 1400; plane.height = 900; const pgx = plane.getContext('2d'); pgx.fillStyle = '#345'; pgx.fillRect(0, 0, 1400, 900);
    for (let i = 0; i < 2600; i++) { pgx.fillStyle = `hsl(${(i * 47) % 360},28%,${25 + (i * 13) % 30}%)`; pgx.fillRect((i * 137) % 1380, (i * 71) % 880, 8 + (i * 7) % 28, 6 + (i * 11) % 20); }
    const BX = 650, BY = 430, BW = 150, BH = 26;
    pgx.fillStyle = '#ffee40'; pgx.fillRect(BX - BW / 2, BY - BH / 2, BW, BH); for (let q = 0; q < 14; q++) { pgx.fillStyle = q % 2 ? '#ffd020' : '#fff560'; pgx.fillRect(BX - BW / 2 + 4 + ((q * 37) % (BW - 14)), BY - BH / 2 + 3 + ((q * 5) % (BH - 8)), 8, 4); }
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const DUR = 3.6, t0 = performance.now();
    while ((performance.now() - t0) / 1000 < DUR) { const t = (performance.now() - t0) / 1000, k = t / DUR; const phi = (22 * k * Math.PI) / 180, sc = 0.62 + 0.3 * k, cx = BX - 30 + 60 * k, cy = BY + 10 - 20 * k;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, 320, 180); g.translate(160, 90); g.rotate(phi); g.scale(sc, sc); g.translate(-cx, -cy); g.drawImage(plane, 0, 0);
      await new Promise((r) => setTimeout(r, 33)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'scene.webm' });
    const cl = Ac.addMediaClip(m.id, { noCommit: true }); cl.fit = 'fill'; S.commit('v'); S.select([cl.id]);
    const sx = 320 / 640; // thanh ở khung đầu: tâm = (160 + (BX - cx0)·sc0, 90 + (BY - cy0)·sc0) theo ảnh đo được → đo trực tiếp từ ảnh không mặt nạ
    const comp = () => window.__mink.preview.comp;
    const shot = async (t) => { S.setTime(t); await new Promise((r) => setTimeout(r, 900)); return comp().readSmall(160, 90); };
    const bar = (px) => { let n = 0, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0; const pts = [];
      for (let i = 0; i < px.length; i += 4) { if (px[i] > 200 && px[i + 1] > 190 && px[i + 2] < 150) { const k = i / 4, x = k % 160, y = Math.floor(k / 160); pts.push([x, y]); } }
      n = pts.length; if (n < 6) return { n }; for (const [x, y] of pts) { mx += x; my += y; } mx /= n; my /= n; for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
      return { n, mx, my, ang: (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI }; };
    const lit = (px) => { let n = 0, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0; const pts = [];
      for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 40) { const k = i / 4; pts.push([k % 160, Math.floor(k / 160)]); }
      n = pts.length; if (n < 6) return { n }; for (const [x, y] of pts) { mx += x; my += y; } mx /= n; my /= n; for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
      return { n, mx, my, ang: (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI }; };
    const times = [0.15, 1.1, 2.0, 2.9]; o.dur = +cl.duration.toFixed(2);
    const ref = []; for (const t of times) ref.push(bar(await shot(t)));
    o.ref = ref.map((r) => ({ n: r.n, mx: +(r.mx ?? 0).toFixed(1), my: +(r.my ?? 0).toFixed(1), ang: +(r.ang ?? 0).toFixed(1) }));
    // mặt nạ chữ nhật đặt đúng lên thanh ở khung đầu (toạ độ uv của lớp; ảnh readSmall hàng 0 ở DƯỚI → đổi y)
    const r0 = ref[0]; const mk0 = { type: 'rect', x: r0.mx / 160, y: 1 - (r0.my + 0.5) / 90, w: 0.0, h: 0.0, rotation: 0, feather: 0.01, roundness: 0, invert: false };
    const barW = 2 * Math.sqrt(2 * (Math.sqrt(0) || 0)); // không dùng
    // kích thước thanh ở khung đầu theo trục chính (đo từ phương sai: hình chữ nhật dài L có σ² = L²/12)
    const axis = (px, ang) => { const pts = []; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] > 190 && px[i + 2] < 150) { const k = i / 4; pts.push([k % 160, Math.floor(k / 160)]); } const a = (ang * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
      let mx = 0, my = 0; for (const [x, y] of pts) { mx += x; my += y; } mx /= pts.length; my /= pts.length; let u1 = 0, u2 = 0; for (const [x, y] of pts) { const u = (x - mx) * ca + (y - my) * sa, v = -(x - mx) * sa + (y - my) * ca; u1 += u * u; u2 += v * v; }
      return [Math.sqrt((12 * u1) / pts.length), Math.sqrt((12 * u2) / pts.length)]; };
    const px0 = await shot(times[0]); const [Lw, Lh] = axis(px0, r0.ang);
    mk0.w = (Lw * 1.25) / 160; mk0.h = (Lh * 1.8) / 90; mk0.rotation = 0; // ban đầu thanh gần nằm ngang (ang ≈ 0)
    cl.mask = { ...mk0 }; S.commit('mask');
    o.maskInit = { w: +mk0.w.toFixed(3), h: +mk0.h.toFixed(3), ang0: +r0.ang.toFixed(1) };
    o.rect = await T.trackMask(cl.id, { size: 0.12, rotate: true, zoom: true });
    o.rectKeys = cl.maskKeys ? Object.fromEntries(Object.entries(cl.maskKeys).map(([k, v]) => [k, v.length])) : null;
    const got = []; for (const t of times) got.push(lit(await shot(t)));
    o.rectGot = got.map((r) => ({ n: r.n, mx: +(r.mx ?? 0).toFixed(1), my: +(r.my ?? 0).toFixed(1), ang: +(r.ang ?? 0).toFixed(1) }));
    // mặt nạ vẽ tay: đa giác quanh thanh ở khung đầu → dịch + (không xoay) khớp trọng tâm
    const cxm = mk0.x, cym = mk0.y, hw = mk0.w / 2, hh = mk0.h / 2;
    cl.mask = { type: 'poly', points: [[cxm - hw, cym - hh], [cxm + hw, cym - hh], [cxm + hw, cym + hh], [cxm - hw, cym + hh]], feather: 0.01, curve: 0, invert: false }; delete cl.maskKeys; S.commit('poly');
    o.poly = await T.trackMask(cl.id, { size: 0.12, rotate: true, zoom: true });
    const gotP = []; for (const t of times) gotP.push(lit(await shot(t)));
    o.polyGot = gotP.map((r) => ({ n: r.n, mx: +(r.mx ?? 0).toFixed(1), my: +(r.my ?? 0).toFixed(1), ang: +(r.ang ?? 0).toFixed(1) }));
    T.removeMaskTrack(cl.id); o.removed = !cl.maskKeys && !cl.maskTrack;
    return o;
  });

  const C = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), M = await import('/js/core/model.js'), T = await import('/js/tools/tracker.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); P.width = 640; P.height = 360; S.commit('reset');
    // mặt phẳng 800×500 có hoa văn + hình chữ nhật đỏ 160×90 ở giữa
    const plane = document.createElement('canvas'); plane.width = 800; plane.height = 500; const pgx = plane.getContext('2d'); pgx.fillStyle = '#345'; pgx.fillRect(0, 0, 800, 500);
    for (let i = 0; i < 2200; i++) { pgx.fillStyle = `hsl(${60 + ((i * 47) % 200)},30%,${25 + (i * 13) % 32}%)`; pgx.fillRect((i * 137) % 780, (i * 71) % 480, 8 + (i * 7) % 26, 6 + (i * 11) % 18); }
    pgx.fillStyle = '#ff0000'; pgx.fillRect(320, 205, 160, 90);
    const pd = pgx.getImageData(0, 0, 800, 500).data;
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'); const img = g.createImageData(320, 180);
    const Hof = (k) => { const th = (24 * k * Math.PI) / 180, sc = 0.5 + 0.12 * k, h1 = 0.0022 * k, h2 = 0.0012 * k, ct = Math.cos(th) * sc, st = Math.sin(th) * sc;
      // M = T(160,90)·Pm·(R·S)·T(-400,-250)
      const A = [[ct, -st, -ct * 400 + st * 250], [st, ct, -st * 400 - ct * 250], [0, 0, 1]];
      const Pm = [[1, 0, 0], [0, 1, 0], [h1, h2, 1]]; const mul = (X, Y) => X.map((r, i) => [0, 1, 2].map((j) => r[0] * Y[0][j] + r[1] * Y[1][j] + r[2] * Y[2][j]));
      const Tt = [[1, 0, 160], [0, 1, 90], [0, 0, 1]]; return mul(Tt, mul(Pm, A)); };
    const inv3 = (m) => { const [a, b, c1] = m[0], [d, e, f] = m[1], [gg, hh, ii] = m[2]; const det = a * (e * ii - f * hh) - b * (d * ii - f * gg) + c1 * (d * hh - e * gg);
      return [[(e * ii - f * hh) / det, (c1 * hh - b * ii) / det, (b * f - c1 * e) / det], [(f * gg - d * ii) / det, (a * ii - c1 * gg) / det, (c1 * d - a * f) / det], [(d * hh - e * gg) / det, (b * gg - a * hh) / det, (a * e - b * d) / det]]; };
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const DUR = 3.6, t0 = performance.now();
    while ((performance.now() - t0) / 1000 < DUR) { const k = Math.min(1, (performance.now() - t0) / 1000 / DUR), Mi = inv3(Hof(k)); const d = img.data;
      for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) { const w = Mi[2][0] * x + Mi[2][1] * y + Mi[2][2], px = Math.round((Mi[0][0] * x + Mi[0][1] * y + Mi[0][2]) / w), py = Math.round((Mi[1][0] * x + Mi[1][1] * y + Mi[1][2]) / w), o4 = (y * 320 + x) * 4;
        if (px >= 0 && px < 800 && py >= 0 && py < 500) { const q = (py * 800 + px) * 4; d[o4] = pd[q]; d[o4 + 1] = pd[q + 1]; d[o4 + 2] = pd[q + 2]; d[o4 + 3] = 255; } else { d[o4] = d[o4 + 1] = d[o4 + 2] = 0; d[o4 + 3] = 255; } }
      g.putImageData(img, 0, 0); await new Promise((r) => setTimeout(r, 25)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'plane.webm' });
    S.setTime(0); const cl = Ac.addMediaClip(m.id, { noCommit: true }); cl.start = 0; cl.fit = 'fill'; S.commit('v');
    // lớp phủ đỏ đúng cỡ hình chữ nhật ở khung đầu: 160×90 px dự án = 0.25 khung
    const meta = await L.createColorMedia(['#ff0000'], 'ov', 160, 90); const ov = M.createClip('image', { mediaId: meta.id, duration: cl.duration }); ov.start = 0; ov.fit = 'fill'; ov.transform.scale = 0.25;
    const tr = M.createTrack('visual'); P.tracks.unshift(tr); tr.clips.push(ov); S.commit('ov');
    const comp = () => window.__mink.preview.comp;
    const shot = async (t) => { S.setTime(t); await new Promise((r) => setTimeout(r, 800)); return comp().readSmall(160, 90); };
    const redSet = (px) => { const a = new Uint8Array(160 * 90); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] < 70 && px[i + 2] < 70) { a[i / 4] = 1; n++; } return { a, n }; };
    const iou = (A, B) => { let i = 0, u = 0; for (let k = 0; k < A.a.length; k++) { if (A.a[k] && B.a[k]) i++; if (A.a[k] || B.a[k]) u++; } return u ? i / u : 0; };
    const times = [0.2, 1.2, 2.2, 3.0]; o.dur = +cl.duration.toFixed(2);
    const setOp = (v, ov2) => { cl.transform.opacity = v; ov.transform.opacity = ov2; S.commit('op'); };
    setOp(1, 0); const ref = []; for (const t of times) ref.push(redSet(await shot(t)));
    o.refN = ref.map((r) => r.n);
    const measure = async () => { setOp(0, 1); const r = []; for (let i = 0; i < times.length; i++) r.push(+iou(ref[i], redSet(await shot(times[i]))).toFixed(3)); return r; };
    o.plain = await T.trackOverlay(ov.id, { size: 0.12, rotate: true, zoom: true }).then((r) => r && { keys: r.keys, lostB: r.anchorInfo?.lostB });
    o.iouSim = await measure();
    o.persp = await T.trackOverlay(ov.id, { size: 0.09, perspective: true, spread: 0.15 }).then((r) => r && { keys: r.keys, lost: r.lost, held: r.heldPct });
    o.hasFx = (ov.effects || []).some((e) => e.type === 'perspwarp') && !!ov.trackPersp;
    o.fxKeys = Object.fromEntries(Object.entries((ov.effects || []).find((e) => e.type === 'perspwarp')?.keyframes || {}).map(([k, v]) => [k, v.length]));
    o.iouPersp = await measure();
    await T.trackOverlay(ov.id, { size: 0.12 }); o.fxGone = !(ov.effects || []).some((e) => e.type === 'perspwarp') && !ov.trackPersp;
    return o;
  });

  // D) Mặt nạ vẽ tay dùng toạ độ y-XUỐNG như mặt nạ hình: nửa TRÊN đa giác phải hiện ở nửa TRÊN khung (lỗi cũ: bị lật dọc)
  const D = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js');
    const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); S.commit('reset');
    const meta = await L.createColorMedia(['#ff0000'], 'r', 320, 180); const c = M.createClip('image', { mediaId: meta.id, duration: 3 }); c.start = 0; c.fit = 'fill'; P.tracks[0].clips.push(c); S.setTime(0.5);
    const half = async (mk) => { c.mask = mk; S.commit('m'); await new Promise((r) => setTimeout(r, 700)); const px = window.__mink.preview.comp.readSmall(160, 90); let top = 0, bot = 0;
      for (let y = 0; y < 90; y++) for (let x = 0; x < 160; x++) if (px[(y * 160 + x) * 4] > 100) { if (y >= 45) top++; else bot++; } return { top, bot }; }; // readSmall: hàng 0 = đáy khung
    return { poly: await half({ type: 'poly', points: [[0, 0], [1, 0], [1, 0.5], [0, 0.5]], feather: 0.01, curve: 0, invert: false }), rect: await half({ type: 'rect', x: 0.5, y: 0.25, w: 1, h: 0.5, rotation: 0, feather: 0.01, roundness: 0, invert: false }) };
  });

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(A.worst < 1e-6, 'A: homography tách / dựng / DLT chính xác (sai số ' + A.worst + ')');
  if (!B.rect) bad.push('B: trackMask hình trả về null'); else {
    chk(B.ref.every((r) => r.n > 15), 'B: thấy thanh sáng ở mọi thời điểm ' + JSON.stringify(B.ref.map((r) => r.n)));
    chk(B.rectKeys && B.rectKeys.x > 1 && B.rectKeys.rotation > 1 && B.rectKeys.w > 1, 'B: có keyframe x / rotation / w ' + JSON.stringify(B.rectKeys));
    for (let i = 0; i < B.ref.length; i++) { const r = B.ref[i], g = B.rectGot[i];
      chk(Math.hypot(g.mx - r.mx, g.my - r.my) < 10, 'B: trọng tâm vùng mặt nạ gần thanh tại mốc ' + i + ' (lệch ' + Math.hypot(g.mx - r.mx, g.my - r.my).toFixed(1) + ' px / 160)'); }
    const dAng = (a, b) => { let d = a - b; while (d > 90) d -= 180; while (d < -90) d += 180; return Math.abs(d); };
    const last = B.ref.length - 1;
    chk(dAng(B.rectGot[last].ang, B.ref[last].ang) < 9, 'B: hướng mặt nạ xoay theo thanh (mặt nạ ' + B.rectGot[last].ang + '°, thanh ' + B.ref[last].ang + '°)');
    chk(Math.abs(B.ref[last].ang - B.ref[0].ang) > 8, 'B: cảnh có xoay đáng kể (' + B.ref[0].ang + ' → ' + B.ref[last].ang + ')');
    const rs = B.rectGot[last].n / B.rectGot[0].n, rr = B.ref[last].n / B.ref[0].n; chk(rs > rr * 0.65 && rs < rr * 1.5, 'B: diện tích mặt nạ phóng theo cảnh (mặt nạ ×' + rs.toFixed(2) + ', thanh ×' + rr.toFixed(2) + ')'); }
  if (!B.poly) bad.push('B: trackMask vẽ tay trả về null'); else for (let i = 0; i < B.ref.length; i++) { const r = B.ref[i], g = B.polyGot[i]; chk(Math.hypot(g.mx - r.mx, g.my - r.my) < 10, 'B: mặt nạ vẽ tay bám thanh tại mốc ' + i + ' (lệch ' + Math.hypot(g.mx - r.mx, g.my - r.my).toFixed(1) + ' px)'); }
  chk(B.removed, 'B: gỡ bám mặt nạ');
  if (!C.persp) bad.push('C: trackOverlay phối cảnh trả về null (không đủ điểm neo?) ' + JSON.stringify(C)); else {
    chk(C.refN.every((n) => n > 40), 'C: thấy hình chữ nhật đỏ của mặt phẳng ở mọi mốc ' + JSON.stringify(C.refN));
    chk(C.hasFx && C.fxKeys.a > 1, 'C: có hiệu ứng perspwarp có keyframe ' + JSON.stringify(C.fxKeys));
    chk(C.iouPersp.every((v) => v > 0.6), 'C: lớp phủ phối cảnh khớp tứ giác thật (IoU ' + JSON.stringify(C.iouPersp) + ')');
    const last = C.iouPersp.length - 1; chk(C.iouPersp[last] > C.iouSim[last] + 0.05, 'C: phối cảnh tốt hơn bám xoay/phóng thường ở cuối đoạn (' + C.iouPersp[last] + ' vs ' + C.iouSim[last] + ')');
    chk(C.fxGone, 'C: bám thường gỡ perspwarp'); }
  chk(D.poly.top > 5000 && D.poly.bot < 200, 'D: mặt nạ vẽ tay không bị lật dọc ' + JSON.stringify(D.poly)); chk(D.rect.top > 5000 && D.rect.bot < 200, 'D: mặt nạ hình (đối chứng) ' + JSON.stringify(D.rect));
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ A, B, C, D, errs })); console.log(bad.length ? 'FAIL tracker_adv: ' + bad.join('; ') : 'OK tracker_adv'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
