// Bù rung thạch (jello) theo hàng.
//  A) Lõi ước lượng (jelloKeys): cảnh tĩnh có vân, mỗi khung mỗi dải hàng bị lệch khác nhau (3 sóng cos ngang + 3 dọc, ngẫu nhiên mỗi khung) →
//     hệ số ước lượng tương quan mạnh với hệ số thật; máy lia đều (xiên tuyến tính không đổi) KHÔNG bị tính là thạch.
//  B) Shader `jellofix`: ảnh có vạch đứng bị lệch theo hàng (3 sóng) → áp đúng hệ số làm vạch thẳng lại; sai dấu thì tệ hơn.
//  C) Tích hợp: video quay từ canvas có lệch từng dải theo sóng ngẫu nhiên → stabilizeClip({jello:true}) thêm hiệu ứng jellofix đứng sau rsfix (nếu có),
//     keyframe 6 hệ số cỡ đúng; tắt → gỡ; gỡ ổn định → gỡ.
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
    const J = await import('/js/tools/jello.js'); const o = {};
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const W = 160, H = 90, N = 40;
    const waves = Array.from({ length: 30 }, () => ({ fx: 0.05 + rnd() * 0.5, fy: 0.05 + rnd() * 0.5, ph: rnd() * 6.28, a: 6 + rnd() * 9 }));
    const tex = (x, y) => { let v = 128; for (const w of waves) v += w.a * Math.sin(x * w.fx + y * w.fy * 0.7 + w.ph); return Math.max(0, Math.min(255, v)); };
    const build = (coefX, coefY, panPx = 0, shearPx = 0) => { const d = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) { const s = (y + 0.5) / H; const wx = J.evalCos(coefX, s) + panPx + shearPx * (s - 0.5), wy = J.evalCos(coefY, s);
        for (let x = 0; x < W; x++) d[y * W + x] = tex(x - wx, y - wy); } return { d, w: W, h: H }; };
    // thạch ngẫu nhiên mỗi khung: biên độ 2,5 px ngang (≈1,6 % bề rộng), 1,5 px dọc
    const truth = [], frames = [];
    for (let i = 0; i < N; i++) { const cx = [1, 2, 3].map((k) => (rnd() * 2 - 1) * 2.5 / k), cy = [1, 2, 3].map((k) => (rnd() * 2 - 1) * 1.5 / k);
      truth.push({ ax: cx.map((v) => 100 * v / W), ay: cy.map((v) => 100 * v / H) }); const g = build(cx, cy); frames.push({ t: i / 30, ...g }); }
    const t0 = performance.now(); const est = J.jelloKeys(frames); o.ms = Math.round(performance.now() - t0);
    let sxy = 0, sxx = 0, syy = 0; for (let i = 6; i < N; i++) for (const key of ['ax', 'ay']) for (let k = 0; k < 3; k++) { const e = est[i][key][k], t = truth[i][key][k]; sxy += e * t; sxx += e * e; syy += t * t; }
    o.corr = +(sxy / Math.sqrt(sxx * syy)).toFixed(3); o.slope = +(sxy / syy).toFixed(3); o.n = est.length;
    // máy lia đều: cả khung dịch 3 px mỗi khung + xiên tuyến tính không đổi (rsfix lo) → không có thạch → hệ số ≈ 0
    const pan = Array.from({ length: 20 }, (_, i) => ({ t: i / 30, ...build([0, 0, 0], [0, 0, 0], 3 * i, 2.5) }));
    const ep = J.jelloKeys(pan); let mx = 0; for (let i = 4; i < ep.length; i++) for (const key of ['ax', 'ay']) for (const v of ep[i][key]) mx = Math.max(mx, Math.abs(v));
    o.panMax = +mx.toFixed(3); o.truthRms = +Math.sqrt(syy / (34 * 6)).toFixed(3);
    // phép chiếu cos tự nhất quán
    const a = [0.7, -0.4, 0.2]; const Wv = Array.from({ length: J.JELLO_BANDS }, (_, bd) => J.evalCos(a, (bd + 0.5) / J.JELLO_BANDS)); o.proj = J.projectCos(Wv).map((v) => +v.toFixed(3));
    return o;
  });

  const B = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Act = await import('/js/core/actions.js'), SH = await import('/js/render/shaders.js'), FX = await import('/js/render/fxlib.js'), J = await import('/js/tools/jello.js');
    const o = {}; (await import('/js/core/perf.js')).perf.eco = false;
    const P = S.state.project; P.width = 640; P.height = 360; S.commit('size');
    const AX = [2.5, -1.4, 0.8]; // % bề rộng (≈ 16 px · 9 · 5 trên 640)
    const mk = () => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#ff0000';
      for (let y = 0; y < 360; y++) { const s = (y + 0.5) / 360; g.fillRect(Math.round(320 + 6.4 * J.evalCos(AX, s)) - 3, y, 6, 1); } return c; }; // nội dung đẩy sang phải W% → vạch lệch +W
    const blob = await new Promise((r) => mk().toBlob(r, 'image/png')); const m = await L.addMedia(blob, { type: 'image', name: 'wobble' });
    const cl = Act.addMediaClip(m.id, { noCommit: true }); cl.fit = 'fill'; cl.duration = 2; S.commit('clip');
    const spread = async () => { await new Promise((r) => setTimeout(r, 500)); const px = window.__mink.preview.comp.readSmall(160, 90); const xs = [];
      for (let y = 8; y < 82; y++) { let best = -1, bx = -1; for (let x = 0; x < 160; x++) { const v = px[(y * 160 + x) * 4]; if (v > best) { best = v; bx = x; } } xs.push(bx); } return Math.max(...xs) - Math.min(...xs); };
    o.before = await spread();
    cl.effects ||= []; const fx = Act.newEffect('jellofix', SH.EFFECTS.jellofix); AX.forEach((v, i) => { fx.params['ax' + (i + 1)] = v; }); cl.effects.push(fx); S.commit('fx');
    o.after = await spread();
    AX.forEach((v, i) => { fx.params['ax' + (i + 1)] = -v; }); S.commit('fx-'); o.wrongSign = await spread();
    o.nParams = SH.EFFECTS.jellofix.params.length;
    return o;
  });

  const C = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), R = await import('/js/tools/reframe.js');
    const o = {};
    const tex = document.createElement('canvas'); tex.width = 900; tex.height = 360; const tg = tex.getContext('2d'); tg.fillStyle = '#456'; tg.fillRect(0, 0, 900, 360);
    for (let i = 0; i < 1100; i++) { tg.fillStyle = `hsl(${(i * 47) % 360},60%,${30 + (i * 13) % 40}%)`; tg.fillRect((i * 137) % 880, (i * 71) % 340, 10 + (i * 7) % 40, 8 + (i * 11) % 30); }
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
    const stream = c.captureStream(30); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const STRIPS = 45, SH = 360 / STRIPS, t0 = performance.now(); let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const AMP = 6; // px (≈ 0,94 % bề rộng) cho sóng 1
    while (performance.now() - t0 < 4000) { const co = [1, 2, 3].map((k) => (rnd() * 2 - 1) * AMP / k);
      for (let s = 0; s < STRIPS; s++) { const sf = (s + 0.5) / STRIPS; let w = 0; co.forEach((a, k) => { w += a * Math.cos((k + 1) * Math.PI * sf); }); g.drawImage(tex, 130 - w, s * SH, 640, SH, 0, s * SH, 640, SH); } // nội dung dịch +w
      await new Promise((r) => setTimeout(r, 33)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'jello.webm' });
    const cl = Ac.addMediaClip(m.id, { noCommit: true }); S.commit('v'); S.select([cl.id]);
    const r = await R.stabilizeClip(cl.id, { level: 'light', rotate: false, rollingShutter: true, readout: 0.5, jello: true });
    const fx = (cl.effects || []).find((e) => e.type === 'jellofix');
    o.hasFx = !!fx; o.order = (cl.effects || []).map((e) => e.type); o.jelKeys = r?.jelKeys;
    const vals = []; for (const n of ['ax1', 'ay1']) for (const k of fx?.keyframes?.[n] || []) vals.push(Math.abs(k.v)); vals.sort((a, b) => a - b);
    o.ax1Keys = (fx?.keyframes?.ax1 || []).length; o.p90 = vals.length ? +vals[Math.floor(vals.length * 0.9)].toFixed(3) : null; o.expectedAmp = +(100 * AMP / 640).toFixed(2); // ≈ 0,94 %
    await R.stabilizeClip(cl.id, { level: 'light', rotate: false, rollingShutter: false, jello: false });
    o.removedWhenOff = !(cl.effects || []).some((e) => e.type === 'jellofix') && !cl.stabJello;
    await R.stabilizeClip(cl.id, { level: 'light', rotate: false, jello: true }); R.removeStabilize(cl.id);
    o.removedOnUndo = !(cl.effects || []).some((e) => e.type === 'jellofix');
    return o;
  });

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(A.n === 40, 'A: đủ 40 khung'); chk(A.corr > 0.75, 'A: ước lượng tương quan hệ số thật (' + A.corr + ')'); chk(A.slope > 0.5 && A.slope < 1.4, 'A: biên độ ước lượng ≈ thật (độ dốc ' + A.slope + ')');
  chk(A.panMax < 0.25 * A.truthRms, 'A: lia đều + xiên tuyến tính không bị tính là thạch (max ' + A.panMax + ' vs rms thạch ' + A.truthRms + ')');
  chk(A.proj && Math.abs(A.proj[0] - 0.7) < 0.08 && Math.abs(A.proj[1] + 0.4) < 0.08 && Math.abs(A.proj[2] - 0.2) < 0.08, 'A: phép chiếu cos ' + JSON.stringify(A.proj)); chk(A.ms < 8000, 'A: nhanh (' + A.ms + ' ms)');
  chk(B.nParams === 6, 'B: 6 tham số'); chk(B.before >= 8, 'B: ảnh gốc lệch theo hàng (' + B.before + ')'); chk(B.after <= Math.max(2, B.before * 0.25), 'B: áp hệ số đúng làm vạch thẳng (' + B.after + ' vs ' + B.before + ')'); chk(B.wrongSign > B.after + 3, 'B: sai dấu thì tệ hơn (' + B.wrongSign + ')');
  chk(C.hasFx && C.order[C.order.indexOf('jellofix') - 1] === 'rsfix', 'C: có jellofix đứng sau rsfix ' + JSON.stringify(C.order)); chk(C.jelKeys > 12, 'C: có keyframe (' + C.jelKeys + ')');
  chk(C.p90 > 0.3 * C.expectedAmp && C.p90 < 3 * C.expectedAmp, 'C: biên độ keyframe cỡ đúng (p90 ' + C.p90 + ', kỳ vọng ~' + C.expectedAmp + ')'); chk(C.removedWhenOff && C.removedOnUndo, 'C: tắt / gỡ ổn định → gỡ hiệu ứng');
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ A, B, C, errs })); console.log(bad.length ? 'FAIL jello: ' + bad.join('; ') : 'OK jello'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
