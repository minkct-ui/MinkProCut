// AI tăng độ phân giải ×2 (Swin2SR qua onnxruntime-web): chất lượng thật (PSNR so với ảnh gốc độ phân giải cao tốt hơn nội suy hai tuyến),
// ảnh có alpha, clip ảnh (media mới, bù kích thước khi fit='none', hoàn tác), clip video (khung ×2, GIỮ tiếng, đúng độ dài), huỷ giữa chừng, ước lượng thời gian.
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg trong PATH để tạo video thử'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-up-')); const vf = path.join(TMP, 'v.webm');
cp.execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=32x24:r=10:d=1', '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-c:v', 'libvpx-vp9', '-b:v', '1M', '-c:a', 'libopus', '-shortest', vf]);
const VID = fs.readFileSync(vf).toString('base64'); fs.rmSync(TMP, { recursive: true, force: true });
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async (VID) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), U = await import('/js/tools/upscale.js'), O = await import('/js/tools/onnx.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // ----- ảnh thử có chi tiết (chữ, đường chéo, vân) ở 160×112, thu nhỏ còn 80×56 -----
    const hi = document.createElement('canvas'); hi.width = 160; hi.height = 112; const g = hi.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#e8e2d0'; g.fillRect(0, 0, 160, 112); g.fillStyle = '#203a5c'; g.font = 'bold 34px sans-serif'; g.fillText('Mink', 8, 44); g.font = '16px serif'; g.fillText('ProCut 1.16', 10, 70);
    g.strokeStyle = '#a33'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(90 + i * 12, 10); g.lineTo(150, 40 + i * 12); g.stroke(); }
    g.fillStyle = '#2a7'; for (let x = 0; x < 150; x += 6) g.fillRect(x, 90, 3, 14);
    const lo = document.createElement('canvas'); lo.width = 80; lo.height = 56; const lg = lo.getContext('2d', { willReadFrequently: true }); lg.imageSmoothingQuality = 'high'; lg.drawImage(hi, 0, 0, 80, 56);
    const psnr = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = a[i + c] - b[i + c]; s += d * d; } const mse = s / (a.length / 4 * 3); return 10 * Math.log10(255 * 255 / Math.max(mse, 1e-9)); };
    const px = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
    const t0 = performance.now(); let lastP = 0, calls = 0;
    const up = await U.upscaleCanvas(lo, { onProgress: (p) => { lastP = p; calls++; } }); o.secs = (performance.now() - t0) / 1000;
    const bil = document.createElement('canvas'); bil.width = 160; bil.height = 112; const bg = bil.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high'; bg.drawImage(lo, 0, 0, 160, 112);
    o.size = [up.width, up.height]; o.psnrAI = psnr(px(up), px(hi)); o.psnrBilinear = psnr(px(bil), px(hi)); o.progress = { lastP, calls };
    // đường nối giữa hai ô (cột 2·64 = 128): không nhảy bất thường so với cột kề
    const ud = px(up), jump = (x) => { let s = 0; for (let y = 0; y < 112; y++) for (let c = 0; c < 3; c++) s += Math.abs(ud[(y * 160 + x) * 4 + c] - ud[(y * 160 + x - 1) * 4 + c]); return s / 112 / 3; };
    o.seam = { at: jump(128), around: [120, 124, 132, 136].map(jump) };
    // ----- ảnh có alpha: giữ nửa trong suốt -----
    const al = document.createElement('canvas'); al.width = 24; al.height = 16; const ag = al.getContext('2d'); ag.fillStyle = '#c33'; ag.fillRect(0, 0, 24, 16); ag.clearRect(12, 0, 12, 16);
    const aup = await U.upscaleCanvas(al); const ad = px(aup); o.alpha = [ad[(8 * 48 + 6) * 4 + 3], ad[(8 * 48 + 40) * 4 + 3]];
    // ----- ước lượng -----
    o.est = [U.estimateUpscale(80, 56, 1), U.estimateUpscale(640, 360, 1), U.estimateUpscale(640, 360, 10)];
    // ----- clip ảnh -----
    const P0 = S.state.project; P0.width = 320; P0.height = 180; P0.tracks.forEach((t) => (t.clips.length = 0));
    const blob = await new Promise((r) => lo.toBlob(r, 'image/png')); const mi = await L.addMedia(blob, { type: 'image', name: 'lo.png' });
    const ic = M.createClip('image', { mediaId: mi.id, name: 'lo' }); ic.start = 0; ic.duration = 3; ic.fit = 'none'; ic.transform.scale = 1; ic.keyframes = { scale: [{ t: 0, v: 1 }, { t: 2, v: 2 }] }; S.state.project.tracks[0].clips.push(ic); S.commit('img'); o.dbg = { has: !!S.state.project.tracks[0].clips.length, tr: S.state.project.tracks.map((t) => t.kind + ':' + t.clips.length) };
    if (!S.state.project.tracks[0].clips.length) return { fail: 'clip mất', dbg: o.dbg };
    const m2 = await U.upscaleClip(ic.id, { onProgress: () => {} });
    const c1 = S.state.project.tracks[0].clips[0];
    o.img = { media: [m2.width, m2.height], generated: m2.generated, mediaChanged: c1.mediaId === m2.id && c1.mediaId !== mi.id, origKept: !!S.state.project.media[mi.id], scale: c1.transform.scale, kf: c1.keyframes.scale.map((k) => k.v), name: c1.name };
    S.undo(); const c1b = S.state.project.tracks[0].clips[0]; o.img.undone = c1b.mediaId === mi.id && c1b.transform.scale === 1;
    // ----- clip video: 32×24, 10 khung, có tiếng -----
    const u8 = Uint8Array.from(atob(VID), (c) => c.charCodeAt(0)); const mv = await L.addMedia(new File([u8], 'v.webm', { type: 'video/webm' }), { type: 'video', name: 'v' });
    for (let i = 0; i < 30 && !mv.duration; i++) await wait(100);
    S.state.project.fps = 10; S.state.project.tracks.forEach((t) => (t.clips.length = 0));
    const vc = M.createClip('video', { mediaId: mv.id, name: 'v' }); vc.start = 0; vc.duration = 1; vc.fit = 'contain'; S.state.project.tracks[0].clips.push(vc); S.commit('vid');
    o.vid = { src: [mv.width, mv.height, mv.duration, !!mv.hasAudio] };
    let vp = []; const t1 = performance.now();
    const m3 = await U.upscaleClip(vc.id, { onProgress: (p, txt) => vp.push([+p.toFixed(2), txt]) });
    for (let i = 0; i < 60 && (!m3.duration || m3.hasAudio === undefined); i++) await wait(100);
    const cv = S.state.project.tracks[0].clips[0];
    o.vid.out = { w: m3.width, h: m3.height, dur: m3.duration, audio: !!m3.hasAudio, mime: m3.mime, ext: m3.name.split('.').pop(), replaced: cv.mediaId === m3.id, progressSteps: vp.length, lastP: vp.at(-1)?.[0], secs: (performance.now() - t1) / 1000 };
    // khung đầu của video mới: lớn gấp đôi, có nội dung (không đen)
    const pv = document.createElement('video'); pv.muted = true; pv.src = L.runtime.get(m3.id).url; await new Promise((r) => { pv.onloadeddata = r; pv.load(); }); pv.currentTime = 0.3; await new Promise((r) => (pv.onseeked = r));
    const fc = document.createElement('canvas'); fc.width = pv.videoWidth; fc.height = pv.videoHeight; fc.getContext('2d').drawImage(pv, 0, 0); const fd = fc.getContext('2d').getImageData(0, 0, fc.width, fc.height).data; let lum = 0; for (let i = 0; i < fd.length; i += 4) lum += fd[i] + fd[i + 1] + fd[i + 2]; o.vid.out.meanLum = lum / (fd.length / 4 * 3);
    // ----- huỷ giữa chừng: không đụng project -----
    S.undo(); const before = JSON.stringify(S.state.project.tracks[0].clips[0].mediaId);
    const ac = new AbortController(); const pr = U.upscaleClip(vc.id, { signal: ac.signal, onProgress: (p) => { if (p > 0.2) ac.abort(); } });
    o.abort = await pr.then(() => 'xong', (e) => e.name); o.abortUntouched = JSON.stringify(S.state.project.tracks[0].clips[0].mediaId) === before;
    o.runs = O.onnxStats.runs;
    return o;
  }, VID);
  await b.close();
  let ok = true; const failed = []; const chk = (name, cond, info) => { if (!cond) { ok = false; failed.push(name + ' → ' + JSON.stringify(info).slice(0, 220)); } console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  console.log('   (ảnh 80×56: ' + R.secs.toFixed(1) + ' s · PSNR AI ' + R.psnrAI.toFixed(2) + ' dB vs hai tuyến ' + R.psnrBilinear.toFixed(2) + ' dB)');
  chk('ảnh ra đúng ×2 và tiến độ chạy tới 100%', R.size[0] === 160 && R.size[1] === 112 && R.progress.lastP === 1 && R.progress.calls >= 2, [R.size, R.progress]);
  chk('chất lượng: PSNR cao hơn nội suy hai tuyến ít nhất 0,5 dB', R.psnrAI > R.psnrBilinear + 0.5, [R.psnrAI, R.psnrBilinear]);
  chk('đường nối giữa các ô không lộ (bước nhảy tại nối ≤ 2× quanh nó + 3)', R.seam.at <= 2 * Math.max(...R.seam.around) + 3, R.seam);
  chk('alpha được giữ (trái đặc, phải trong suốt)', R.alpha[0] === 255 && R.alpha[1] === 0, R.alpha);
  chk('ước lượng thời gian tăng theo kích thước và số khung', R.est[0] > 0 && R.est[1] > R.est[0] * 10 && Math.abs(R.est[2] / R.est[1] - 10) < 1e-6, R.est);
  chk('clip ảnh: media mới 160×112 (gấp đôi), đánh dấu generated, bản gốc vẫn còn', R.img.media[0] === 160 && R.img.media[1] === 112 && R.img.generated === 'upscale' && R.img.mediaChanged && R.img.origKept, R.img);
  chk('clip ảnh fit=none: scale (cả keyframe) × 0,5 để cùng cỡ hiển thị; hoàn tác được', R.img.scale === 0.5 && R.img.kf[0] === 0.5 && R.img.kf[1] === 1 && R.img.undone, R.img);
  chk('clip video: ra 64×48 (gấp đôi), đủ độ dài, GIỮ tiếng, clip trỏ media mới', R.vid.out.w === 64 && R.vid.out.h === 48 && Math.abs(R.vid.out.dur - 1) < 0.2 && R.vid.out.audio && R.vid.out.replaced, R.vid);
  chk('clip video: có nội dung (không đen), có tiến độ theo khung', R.vid.out.meanLum > 10 && R.vid.out.progressSteps >= 8 && R.vid.out.lastP === 1, R.vid.out);
  chk('huỷ giữa chừng → AbortError, project không đổi', R.abort === 'AbortError' && R.abortUntouched, [R.abort, R.abortUntouched]);
  chk('không có lỗi trang', errs.length === 0, errs);
  if (!ok) console.log('FAIL ' + 'upscale_ai' + ': ' + failed.join(' ¦ '));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL ' + 'upscale_ai' + ': ngoại lệ — ' + String(e && e.message || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); process.exit(2); });
