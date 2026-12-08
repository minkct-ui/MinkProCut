// Bù rolling-shutter.
//  A) Shader `rsfix`: ảnh có vạch đứng bị xiên sẵn (hàng dưới lệch phải, như khi nội dung chuyển sang phải) → sx đúng làm vạch thẳng lại.
//  B) Lõi ước lượng (rollingShutterKeys): vận tốc giả → sx / sy đúng dấu và độ lớn, kẹp ±25 %.
//  C) Tích hợp: video quay từ canvas mô phỏng rolling-shutter THẬT (từng dải hàng chụp ở thời điểm muộn dần khi cảnh trượt sang phải) →
//     stabilizeClip({rollingShutter:true}) thêm hiệu ứng rsfix đứng đầu, keyframe sx dương, cỡ đúng với tốc độ trượt; tắt → gỡ hiệu ứng.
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

  // ---------- A: shader ----------
  const A = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), M = await import('/js/core/model.js'), Act = await import('/js/core/actions.js'), SH = await import('/js/render/shaders.js');
    const o = {}; await (async () => { (await import('/js/core/perf.js')).perf.eco = false; })();
    const P = S.state.project; P.width = 640; P.height = 360; S.commit('size');
    const SX = 4; // % bề rộng trên cả chiều cao
    const mk = (shearPx) => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 640, 360);
      g.fillStyle = '#ff0000'; for (let y = 0; y < 360; y++) g.fillRect(Math.round(320 + shearPx * (y - 180) / 360) - 3, y, 6, 1); return c; };
    const toMedia = async (cv, name) => { const blob = await new Promise((r) => cv.toBlob(r, 'image/png')); return L.addMedia(blob, { type: 'image', name }); };
    const m = await toMedia(mk(0.01 * SX * 640), 'sheared'); // hàng dưới lệch phải: +0,04·640 = 25,6 px trên cả chiều cao
    const cl = Act.addMediaClip(m.id, { noCommit: true }); cl.fit = 'fill'; cl.duration = 2; S.commit('clip');
    const lineX = async () => { await new Promise((r) => setTimeout(r, 500)); const px = window.__mink.preview.comp.readSmall(160, 90); const xs = [];
      for (let y = 8; y < 82; y++) { let best = -1, bx = -1; for (let x = 0; x < 160; x++) { const v = px[(y * 160 + x) * 4]; if (v > best) { best = v; bx = x; } } xs.push(bx); } // readPixels: hàng 0 ở dưới → thứ tự không quan trọng cho độ trải
      return { min: Math.min(...xs), max: Math.max(...xs) }; };
    o.before = await lineX();
    cl.effects ||= []; const fx = Act.newEffect('rsfix', SH.EFFECTS.rsfix); fx.params.sx = SX; cl.effects.push(fx); S.commit('rsfix');
    o.after = await lineX();
    fx.params.sx = -SX; S.commit('rsfix-');
    o.wrongSign = await lineX();
    return o;
  });

  // ---------- B: lõi ước lượng ----------
  const B = await pg.evaluate(async () => {
    const R = await import('/js/tools/reframe.js'); const o = {};
    const n = 30, mkF = (dts) => Array.from({ length: n }, (_, i) => ({ t: i * dts, ts: i * dts, w: 320, h: 180 }));
    const frames = mkF(0.05); // lấy mẫu 20 fps, nguồn 30 fps → mỗi khung nguồn = 2/3 bước lấy mẫu
    const comp = frames.map(() => ({ vx: 6, vy: -3 })); // pixel ảnh xám mỗi bước lấy mẫu
    const k = R.rollingShutterKeys(comp, frames, { readout: 0.5, srcFps: 30, smooth: 0.1 });
    o.sx = +k[10].sx.toFixed(3); o.sy = +k[10].sy.toFixed(3); // kỳ vọng: 100·0,5·(6·(1/30)/0,05)/320 = 0,625 ; sy = 100·0,5·(−3·(2/3))/180 = −0,556
    const big = R.rollingShutterKeys(frames.map(() => ({ vx: 400, vy: 0 })), frames, { readout: 1, srcFps: 30, smooth: 0.1 }); o.clamp = big[5].sx;
    const half = R.rollingShutterKeys(comp, frames, { readout: 0.25, srcFps: 30, smooth: 0.1 }); o.halfReadout = +half[10].sx.toFixed(3);
    return o;
  });

  // ---------- C: video mô phỏng rolling-shutter ----------
  const C = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), R = await import('/js/tools/reframe.js');
    const o = {};
    const tex = document.createElement('canvas'); tex.width = 1800; tex.height = 360; const tg = tex.getContext('2d'); tg.fillStyle = '#456'; tg.fillRect(0, 0, 1800, 360);
    for (let i = 0; i < 1400; i++) { tg.fillStyle = `hsl(${(i * 47) % 360},60%,${30 + (i * 13) % 40}%)`; tg.fillRect((i * 137) % 1780, (i * 71) % 340, 10 + (i * 7) % 40, 8 + (i * 11) % 30); }
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const V = 300, RHO = 0.6, FT = 1 / 30; // cảnh trượt sang phải 300 px/giây; cảm biến đọc hết khung trong 0,6 chu kỳ
    const STRIPS = 45, SH = 360 / STRIPS, t0 = performance.now();
    while (performance.now() - t0 < 3500) { const t = (performance.now() - t0) / 1000;
      for (let s = 0; s < STRIPS; s++) { const ty = t + (s / STRIPS) * RHO * FT; const off = V * ty; g.drawImage(tex, 600 - off, s * SH, 640, SH, 0, s * SH, 640, SH); } // dải dưới chụp muộn hơn → nội dung đã trượt xa hơn
      await new Promise((r) => setTimeout(r, 33)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'rs.webm' });
    o.mediaFps = m.fps ?? null;
    const cl = Ac.addMediaClip(m.id, { noCommit: true }); S.commit('v'); S.select([cl.id]);
    const r = await R.stabilizeClip(cl.id, { level: 'medium', rotate: false, rollingShutter: true, readout: 0.6 });
    const fx = (cl.effects || []).find((e) => e.type === 'rsfix');
    o.hasFx = !!fx; o.fxFirst = cl.effects?.[0]?.type === 'rsfix'; o.rsKeys = r?.rsKeys;
    const sk = fx?.keyframes?.sx || []; const vals = sk.map((k) => k.v).sort((a, b) => a - b);
    o.sxMedian = vals.length ? +vals[vals.length >> 1].toFixed(3) : null; o.nSx = sk.length;
    o.sxExpected = +(100 * 0.6 * (V * FT) / 640).toFixed(3); // ≈ 0,94 %; cảnh trượt sang PHẢI nên sx phải DƯƠNG
    o.syMax = Math.max(0, ...(fx?.keyframes?.sy || []).map((k) => Math.abs(k.v)));
    await R.stabilizeClip(cl.id, { level: 'medium', rotate: false, rollingShutter: false });
    o.removedWhenOff = !(cl.effects || []).some((e) => e.type === 'rsfix') && !cl.stabRS;
    await R.stabilizeClip(cl.id, { level: 'medium', rotate: false, rollingShutter: true, readout: 0.6 }); R.removeStabilize(cl.id);
    o.removedOnUndo = !(cl.effects || []).some((e) => e.type === 'rsfix');
    return o;
  });

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  const spread = (x) => x.max - x.min;
  chk(spread(A.before) >= 5, 'A: ảnh gốc phải xiên rõ (trải ' + spread(A.before) + ' px ở 160 px)'); chk(spread(A.after) <= 1, 'A: sau rsfix vạch phải thẳng (trải ' + spread(A.after) + ' px)'); chk(spread(A.wrongSign) >= spread(A.before) + 3, 'A: sx ngược dấu phải xiên thêm');
  chk(Math.abs(B.sx - 0.625) < 0.02, 'B: sx = 0,625 (đo ' + B.sx + ')'); chk(Math.abs(B.sy + 0.556) < 0.02, 'B: sy = −0,556 (đo ' + B.sy + ')'); chk(B.clamp === 25, 'B: kẹp 25 %'); chk(Math.abs(B.halfReadout - B.sx / 2) < 0.01, 'B: sx tỉ lệ thuận hệ số đọc');
  chk(C.hasFx && C.fxFirst, 'C: có hiệu ứng rsfix và đứng đầu chuỗi'); chk(C.nSx >= 2, 'C: có keyframe sx');
  chk(C.sxMedian > 0.7 * C.sxExpected && C.sxMedian < 1.3 * C.sxExpected, 'C: sx dương, trong ±30 % của ' + C.sxExpected + ' (đo ' + C.sxMedian + ')'); chk(C.removedWhenOff, 'C: chạy lại tắt bù → gỡ rsfix'); chk(C.removedOnUndo, 'C: Gỡ ổn định → gỡ rsfix');
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ A, B, C, errs })); console.log(bad.length ? 'FAIL rollingshutter: ' + bad.join('; ') : 'OK rollingshutter'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
