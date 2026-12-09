// Làm mượt slow-motion (nội suy khung).
//  A) Lõi thuần: blockFlow tìm đúng dịch chuyển đã biết, phát hiện cắt cảnh, interpolateGray gần khung thật ở giữa hơn pha khung thường, mixFactor.
//  B) Xuất thật: video nguồn 10 khung/giây (hộp đỏ có vân trượt ngang trên nền có vân) → xuất 30 khung/giây ở 3 chế độ (Tắt / Pha khung / Theo chuyển động):
//     - Tắt: vị trí hộp đi theo bậc thang (3 khung giống nhau rồi nhảy);
//     - Theo chuyển động: bước dịch đều, hộp vẫn đỏ đậm (không bóng mờ); Pha khung: bước đều nhưng hộp nhạt hơn (bóng mờ).
//  C) Clip phát ngược + Theo chuyển động: xuất ra hộp chạy ngược với bước đều.
//  E) Xem trước khi tạm dừng / tua (xuôi và ngược): StillInterp có khung kế tiếp thật + vector chuyển động.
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
  if (process.env.SHOT) await pg.evaluate(() => { window.__shot = true; });

  const A = await pg.evaluate(async () => {
    const I = await import('/js/tools/interp.js'); const o = {};
    const W = I.FLOW_W, H = I.FLOW_H;
    const tex = (x, y) => Math.max(0, Math.min(255, 128 + 60 * Math.sin(x * 0.45) + 45 * Math.sin(y * 0.6 + x * 0.1) + 30 * Math.sin((x + y) * 0.9)));
    const frame = (ox, oy) => { const d = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = tex(x - ox, y - oy); return d; };
    const fa = frame(0, 0), fb = frame(3, -2);
    const fl = I.blockFlow(fa, fb, W, H);
    let sx = 0, sy = 0, n = 0; for (let k = 0; k < fl.vx.length; k++) if (fl.conf[k] > 0.3) { sx += fl.vx[k]; sy += fl.vy[k]; n++; }
    o.meanVx = +(sx / Math.max(1, n)).toFixed(2); o.meanVy = +(sy / Math.max(1, n)).toFixed(2); o.goodBlocks = n; o.totalBlocks = fl.vx.length; o.cut = fl.cut;
    { const f2 = I.blockFlow(fa, frame(2.5, 0), W, H); const vs = []; for (let k = 0; k < f2.vx.length; k++) if (f2.conf[k] > 0.3) vs.push(f2.vx[k]); vs.sort((x, y) => x - y); o.subpixelVx = +vs[vs.length >> 1].toFixed(2);
      // (trung vị vì vài khối mép bị nhầm do vân tuần hoàn; dịch 2,5 px: vector nguyên chỉ ra 2 hoặc 3.) fit lấy từ dịch nguyên (3,−2): khớp gần như hoàn hảo
      const fs2 = fl.fit ? [...fl.fit].sort((x, y) => x - y) : null; o.fit = fs2 ? +fs2[fs2.length >> 1].toFixed(2) : null; }
    const truth = frame(1.5, -1), blend = new Uint8Array(W * H); for (let i = 0; i < blend.length; i++) blend[i] = (fa[i] + fb[i]) >> 1;
    const mid = I.interpolateGray(fa, fb, W, H, fl, 0.5);
    const err = (u) => { let e = 0; for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) e += Math.abs(u[y * W + x] - truth[y * W + x]); return e / ((W - 8) * (H - 8)); };
    o.errBlend = +err(blend).toFixed(2); o.errFlow = +err(mid).toFixed(2);
    // cắt cảnh: hai khung khác hẳn nhau
    const other = new Uint8Array(W * H); for (let i = 0; i < other.length; i++) other[i] = (i * 7919) % 256;
    o.cutDetected = I.blockFlow(fa, other, W, H).cut;
    o.mix = [I.mixFactor(0.05, 0, 0.1), I.mixFactor(0.1, 0, 0.1), I.mixFactor(0.5, 0, 0.1), I.mixFactor(0.05, 0, 1.0)];
    const pk = I.packFlow(fl); o.pack = [pk.gx, pk.gy, pk.arr.length];
    return o;
  });

  const B = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), Ac = await import('/js/core/actions.js'), X = await import('/js/engine/exporter.js');
    const o = {};
    // nguồn 10 fps: hộp đỏ có vân ngẫu nhiên, 30 px mỗi khung nguồn, trên nền có vân
    const bg = document.createElement('canvas'); bg.width = 320; bg.height = 180; const bgc = bg.getContext('2d');
    for (let i = 0; i < 500; i++) { bgc.fillStyle = `hsl(${(i * 47) % 360},25%,${25 + (i * 13) % 30}%)`; bgc.fillRect((i * 37) % 310, (i * 53) % 170, 8 + (i * 7) % 16, 6 + (i * 5) % 12); }
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
    const stream = c.captureStream(); const rec = new MediaRecorder(stream, { mimeType: 'video/webm' }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const STEP = 30, FRAMES = 8;
    for (let k = 0; k < FRAMES; k++) { g.drawImage(bg, 0, 0); const x = 20 + k * STEP;
      g.fillStyle = '#ff0000'; g.fillRect(x, 60, 44, 56); for (let q = 0; q < 26; q++) { g.fillStyle = q % 2 ? '#ffee00' : '#7a0000'; g.fillRect(x + ((q * 17) % 36), 60 + ((q * 29) % 48), 4 + (q % 4), 4 + ((q * 3) % 5)); } // vân không tuần hoàn
      await new Promise((r) => setTimeout(r, 100)); }
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const m = await L.addMedia(new Blob(chunks, { type: 'video/webm' }), { type: 'video', name: 'box.webm' });
    o.srcDur = +m.duration.toFixed(2);
    const p = S.state.project; p.width = 320; p.height = 180; p.fps = 30; S.commit('size');
    const cl = Ac.addMediaClip(m.id, { noCommit: true }); cl.fit = 'fill'; cl.speed = 1; S.commit('clip');
    const dur = Math.min(0.6, cl.duration);
    const measure = async (blob) => { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob); await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = () => j(new Error('decode')); });
      const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const cg = cv.getContext('2d', { willReadFrequently: true }); const xs = [], full = [];
      for (let k = 0; k < Math.round(dur * 30) - 1; k++) { v.currentTime = (k + 0.5) / 30; await new Promise((r) => (v.onseeked = r)); cg.drawImage(v, 0, 0); const d = cg.getImageData(0, 0, 320, 180).data;
        let sx = 0, n = 0, strong = 0; for (let y = 55; y < 125; y += 2) for (let x = 0; x < 320; x++) { const i = (y * 320 + x) * 4; const w = Math.max(0, d[i] - Math.max(d[i + 1], d[i + 2]) - 60); if (w > 0) { sx += x * w; n += w; } if (d[i] > 225 && d[i + 1] < 35 && d[i + 2] < 35) strong++; }
        xs.push(n ? sx / n : null); full.push(strong); } // trọng tâm theo độ đỏ (tuyến tính với mức trộn) + số điểm đỏ ĐẬM (đo độ nét / bóng mờ)
      if (window.__shot) { const mont = document.createElement('canvas'); mont.width = 320 * 3; mont.height = 180 * 2; const mg = mont.getContext('2d'); for (let k = 0; k < 6; k++) { v.currentTime = (k + 0.5) / 30; await new Promise((r) => (v.onseeked = r)); mg.drawImage(v, (k % 3) * 320, Math.floor(k / 3) * 180); } window.__shotData = (window.__shotData || {}); window.__shotData[window.__mode] = mont.toDataURL('image/png'); }
      return { xs, full }; };
    for (const mode of ['off', 'blend', 'flow']) {
      window.__mode = mode; if (mode === 'off') delete cl.interp; else cl.interp = mode; S.commit('interp');
      const r = await X.exportVideo(S.state.project, { width: 320, height: 180, fps: 30, bitrate: 4e6, format: 'webm', codec: 'vp9', audio: false, hardware: false, t0: 0, t1: dur }).catch((e) => ({ err: String(e.message || e) }));
      if (!r.blob) { o[mode] = { err: r.err }; continue; }
      const mm = await measure(r.blob); const d = []; for (let i = 1; i < mm.xs.length; i++) if (mm.xs[i] != null && mm.xs[i - 1] != null) d.push(mm.xs[i] - mm.xs[i - 1]);
      const mean = d.reduce((s, v) => s + v, 0) / d.length, sd = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / d.length);
      o[mode] = { n: mm.xs.length, meanStep: +mean.toFixed(2), sdStep: +sd.toFixed(2), cv: +(sd / Math.max(0.01, Math.abs(mean))).toFixed(2), strongMean: +(mm.full.reduce((s, v) => s + v, 0) / mm.full.length).toFixed(0), steps: d.slice(0, 9).map((v) => +v.toFixed(1)) };
      o[mode].stats = r.stats || null;
    }
    // clip phát ngược + interp: không lỗi
    cl.interp = 'flow'; cl.reverse = true; cl.in = Math.max(0, o.srcDur - 0.02); cl.duration = Math.min(cl.duration, cl.in / (cl.speed || 1)); S.commit('rev'); // phát ngược: clip.in = điểm nguồn Ở ĐẦU clip (đầu cao)
    const rr = await X.exportVideo(S.state.project, { width: 320, height: 180, fps: 30, bitrate: 2e6, format: 'webm', codec: 'vp9', audio: false, hardware: false, t0: 0, t1: dur }).catch((e) => ({ err: String(e.message || e) }));
    o.reverseOk = !!rr.blob && rr.blob.size > 500; o.reverseErr = rr.err || null;
    if (rr.blob) { // phát ngược + Theo chuyển động: hộp chạy NGƯỢC (sang trái) với bước đều, không giật bậc thang
      const mm = await measure(rr.blob); const d = []; for (let i = 1; i < mm.xs.length; i++) if (mm.xs[i] != null && mm.xs[i - 1] != null) d.push(mm.xs[i] - mm.xs[i - 1]);
      const mean = d.reduce((s, v) => s + v, 0) / Math.max(1, d.length), sd = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, d.length));
      o.reverseFlow = { n: d.length, meanStep: +mean.toFixed(2), cv: +(sd / Math.max(0.01, Math.abs(mean))).toFixed(2), stats: rr.stats || null };
    }
    // xem trước khi tạm dừng (tua): khung kế tiếp THẬT + chuyển động, cả xuôi lẫn ngược
    const stillCheck = async (rev) => {
      cl.reverse = rev; cl.interp = 'flow'; cl.speed = 1; cl.in = rev ? Math.max(0, o.srcDur - 0.02) : 0; cl.duration = Math.min(0.6, Math.max(0.2, cl.in || o.srcDur)); S.commit('still'); (await import('/js/core/perf.js')).perf.eco = false;
      S.setTime(0.15); await new Promise((r) => setTimeout(r, 2500));
      const it = window.__mink.player.still.items.get(cl.id); const res = it && it.res;
      return { has: !!res, f: res ? +res.f.toFixed(3) : null, cut: res ? res.cut : null, flow: !!(res && res.flow) };
    };
    o.stillFwd = await stillCheck(false); o.stillRev = await stillCheck(true);
    // xem trước: phát chậm 0,25× có Pha khung → đường trộn khung trước / khung hiện tại chạy, không lỗi, khung không đen
    cl.reverse = false; cl.in = 0; cl.interp = 'blend'; cl.speed = 0.25; cl.duration = 2.4; S.commit('slow'); (await import('/js/core/perf.js')).perf.eco = false;
    S.setTime(0.2); const pl = window.__mink.player; pl.play(); await new Promise((r) => setTimeout(r, 1800));
    const comp = window.__mink.preview.comp;
    // máy chậm / chạy song song (CI): chờ có giới hạn tới khi khung đầu giải mã xong và đường trộn khung đã có bản lưu — KHÔNG hạ ngưỡng kiểm bên dưới
    const litNow = () => { const q = comp.readSmall(160, 90); let n = 0; if (q) for (let i = 0; i < q.length; i += 4) if (q[i] + q[i + 1] + q[i + 2] > 60) n++; return n; };
    for (let w = 0; w < 32 && !(comp.textures.get('i:' + cl.id)?.hist && litNow() > 3000); w++) await new Promise((r) => setTimeout(r, 250));
    const ent = comp.textures.get('i:' + cl.id); o.previewEntry = !!ent; o.previewHist = ent?.hist ? { ok: ent.hist.ok, dt: +ent.hist.dt.toFixed(3) } : null; o.previewShown = [];
    for (let q = 0; q < 6; q++) { await new Promise((r) => setTimeout(r, 60)); const e2 = comp.textures.get('i:' + cl.id); o.previewShown.push(e2?.hist ? +e2.hist.stamp.toFixed(3) : null); }
    const px = comp.readSmall(160, 90); let lit = 0; if (px) for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) lit++; o.previewLit = lit;
    pl.pause(); o.timeAfter = +S.state.time.toFixed(2);
    return o;
  });

  if (process.env.SHOT) { const sd = await pg.evaluate(() => window.__shotData || {}); for (const [k, v] of Object.entries(sd)) fs.writeFileSync(process.env.SHOT + '_' + k + '.png', Buffer.from(v.split(',')[1], 'base64')); }
  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(Math.abs(A.meanVx - 3) < 0.4 && Math.abs(A.meanVy + 2) < 0.4, 'A: flow ≈ (3,−2) (đo ' + A.meanVx + ',' + A.meanVy + ')'); chk(A.goodBlocks > A.totalBlocks * 0.6, 'A: đa số khối khớp tốt');
  chk(Math.abs(A.subpixelVx - 2.5) < 0.2, 'A: vector dưới pixel (dịch 2,5 → đo ' + A.subpixelVx + ')'); chk(A.fit > 0.9, 'A: độ khớp (fit) ≈ 1 khi dịch nguyên khớp hoàn hảo (' + A.fit + ')');
  chk(A.cut === false && A.cutDetected === true, 'A: phát hiện cắt cảnh'); chk(A.errFlow < A.errBlend * 0.6, 'A: nội suy chuyển động gần khung thật hơn pha khung (' + A.errFlow + ' vs ' + A.errBlend + ')');
  chk(A.mix[0] === 0.5 && A.mix[1] === 1 && A.mix[2] === 1 && A.mix[3] === 0, 'A: mixFactor'); chk(A.pack[0] === 32 && A.pack[1] === 18 && A.pack[2] === 32 * 18 * 4, 'A: packFlow 32×18×4 phần tử');
  for (const m of ['off', 'blend', 'flow']) chk(B[m] && !B[m].err && B[m].n >= 10, 'B: xuất ' + m + ' ' + JSON.stringify(B[m] && B[m].err));
  if (B.off && B.flow && !B.off.err && !B.flow.err) {
    chk(B.off.cv > 1.0, 'B: Tắt → bước nhảy bậc thang (cv ' + B.off.cv + ')'); chk(B.flow.cv < 0.7, 'B: Theo chuyển động → bước đều (cv ' + B.flow.cv + ')');
    chk(B.flow.strongMean >= 0.65 * B.off.strongMean, 'B: Theo chuyển động giữ hộp đỏ đậm (' + B.flow.strongMean + ' vs ' + B.off.strongMean + ')'); chk(B.flow.strongMean >= 1.25 * B.blend.strongMean, 'B: Pha khung bóng mờ hơn Theo chuyển động (' + B.blend.strongMean + ' vs ' + B.flow.strongMean + ')'); chk(B.blend.cv < B.off.cv * 0.7, 'B: Pha khung bớt bậc thang so với Tắt (cv ' + B.blend.cv + ' vs ' + B.off.cv + ')');
  }
  chk(B.previewEntry && B.previewHist, 'D: xem trước chạy đường trộn khung (có bản lưu khung trước)'); chk(B.previewHist && B.previewHist.dt > 0.05 && B.previewHist.dt < 0.2, 'D: dt giữa hai khung nguồn ≈ 0,1 s (đo ' + (B.previewHist && B.previewHist.dt) + ')'); chk(B.previewLit > 3000, 'D: khung xem trước không đen (' + B.previewLit + ' điểm sáng)'); chk(B.timeAfter > 0.2, 'D: phát chạy tiếp được');
  chk(B.reverseFlow && B.reverseFlow.n >= 8 && B.reverseFlow.meanStep < -3 && B.reverseFlow.cv < 0.75, 'C: phát ngược + Theo chuyển động → hộp chạy ngược, bước đều ' + JSON.stringify(B.reverseFlow));
  chk(B.stillFwd && B.stillFwd.has && B.stillFwd.f > 0 && B.stillFwd.f < 1 && B.stillFwd.flow, 'E: xem trước tạm dừng (xuôi) có khung kế tiếp thật + chuyển động ' + JSON.stringify(B.stillFwd)); chk(B.stillRev && B.stillRev.has && B.stillRev.f > 0 && B.stillRev.f < 1 && B.stillRev.flow, 'E: xem trước tạm dừng (ngược) có khung kế tiếp thật + chuyển động ' + JSON.stringify(B.stillRev));
  chk(B.reverseOk, 'C: clip phát ngược + interp xuất không lỗi ' + B.reverseErr); chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ A, B, errs })); console.log(bad.length ? 'FAIL interp: ' + bad.join('; ') : 'OK interp'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
