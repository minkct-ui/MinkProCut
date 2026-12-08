// Xoá vật thể bằng AI (MI-GAN qua onnxruntime-web): vùng mặt nạ (chữ nhật xoay / elip / vẽ tay / crop / bám vật) vẽ đúng,
// ảnh: vật biến mất (sai số trong vùng so với nền thật thấp, ngoài vùng không đổi một điểm ảnh), hoàn tác;
// video: vật di chuyển (mặt nạ bám vật) biến mất ở MỌI khung; làm mượt theo thời gian; thiếu mặt nạ thì báo lỗi; huỷ giữa chừng.
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg trong PATH để tạo video thử'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-inp-')); const vf = path.join(TMP, 'v.webm');
cp.execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'nullsrc=s=160x96:r=10:d=0.6,format=rgb24,geq=r=1.5*X:g=2.5*Y:b=128', '-f', 'lavfi', '-i', 'color=c=red:s=24x24:r=10:d=0.6',
  '-filter_complex', "[0][1]overlay=x='10+t*100':y=36", '-c:v', 'libvpx-vp9', '-b:v', '3M', '-pix_fmt', 'yuv420p', vf]);
const VID = fs.readFileSync(vf).toString('base64'); fs.rmSync(TMP, { recursive: true, force: true });
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async (VID) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), I = await import('/js/tools/inpaint.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const px = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
    const white = (d, w, x, y) => d[(Math.round(y) * w + Math.round(x)) * 4] > 127;
    const count = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 127) n++; return n; };
    // ---------- 1. vùng mặt nạ ----------
    const W = 200, H = 100, mk = (type, extra = {}) => M.createClip('image', { mediaId: 'x' }) && Object.assign(M.createClip('image', { mediaId: 'x' }), { fit: 'contain', mask: { type, x: 0.5, y: 0.5, w: 0.4, h: 0.2, rotation: 0, feather: 0, roundness: 0, invert: false, ...extra } });
    const rect = mk('rect'), d1 = px(I.maskRegion(rect, 0, W, H));
    o.rect = { area: count(d1), expect: 80 * 20, centre: white(d1, W, 100, 50), edgeIn: white(d1, W, 62, 50), edgeOut: white(d1, W, 55, 50), above: white(d1, W, 100, 30) };
    const rot = mk('rect', { rotation: 90 }), d2 = px(I.maskRegion(rot, 0, W, H));
    o.rot = { area: count(d2), tallIn: white(d2, W, 100, 15), wideOut: white(d2, W, 140, 50) }; // 80×20 xoay 90° → cao 80 (hết chiều cao ảnh? H=100 nên cao 80 rộng 20)
    const ell = mk('ellipse'), d3 = px(I.maskRegion(ell, 0, W, H));
    o.ell = { area: count(d3), expect: Math.PI * 40 * 10, corner: white(d3, W, 62, 41) };
    const poly = mk('poly', { points: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.75]] }), d4 = px(I.maskRegion(poly, 0, W, H));
    o.poly = { area: count(d4), expect: 0.5 * 100 * 50, inside: white(d4, W, 100, 40), outside: white(d4, W, 55, 70) };
    const crop = mk('rect'); crop.crop = { left: 0.5, right: 0, top: 0, bottom: 0 }; const d5 = px(I.maskRegion(crop, 0, W, H));
    o.crop = { centreAt: white(d5, W, 150, 50), left: white(d5, W, 100, 50), area: count(d5) }; // lớp cắt rộng 100 → mặt nạ 40% × 100 = 40 px, tâm ở 100+50
    const keyed = mk('rect'); keyed.maskKeys = { x: [{ t: 0, v: 0.2 }, { t: 1, v: 0.8 }], y: [{ t: 0, v: 0.5 }, { t: 1, v: 0.5 }] }; const d6 = px(I.maskRegion(keyed, 0.5, W, H));
    o.keyed = { atMid: white(d6, W, 100, 50), atStart: white(d6, W, 40, 50) };
    const polyK = mk('poly', { points: [[0.2, 0.4], [0.3, 0.4], [0.3, 0.6], [0.2, 0.6]] }); polyK.maskKeys = { dx: [{ t: 0, v: 0 }, { t: 1, v: 0.5 }], dy: [{ t: 0, v: 0 }, { t: 1, v: 0 }] }; const d7 = px(I.maskRegion(polyK, 1, W, H));
    o.polyKeyed = { moved: white(d7, W, 150, 50), old: white(d7, W, 50, 50) };
    o.hasRegion = [I.hasRemoveRegion(rect), I.hasRemoveRegion(mk('none')), I.hasRemoveRegion(mk('linear')), I.hasRemoveRegion(mk('poly', { points: [] }))];
    // ---------- 2. ảnh: vật đỏ trên nền có vân ----------
    const bg = (c, w, h) => { const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3a6ea5'); gr.addColorStop(1, '#a5d6a7'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3; for (let i = -h; i < w; i += 18) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); } };
    const clean = document.createElement('canvas'); clean.width = 192; clean.height = 128; bg(clean, 192, 128);
    const scene = document.createElement('canvas'); scene.width = 192; scene.height = 128; scene.getContext('2d').drawImage(clean, 0, 0); const sg = scene.getContext('2d'); sg.fillStyle = '#d32f2f'; sg.fillRect(78, 48, 36, 36);
    const P0 = S.state.project; P0.width = 192; P0.height = 128; P0.fps = 10; P0.tracks.forEach((t) => (t.clips.length = 0));
    const blob = await new Promise((r) => scene.toBlob(r, 'image/png')); const mi = await L.addMedia(blob, { type: 'image', name: 'scene.png' });
    const ic = M.createClip('image', { mediaId: mi.id, name: 'scene' }); ic.start = 0; ic.duration = 2; ic.fit = 'contain'; ic.mask = { type: 'rect', x: 96 / 192, y: 66 / 128, w: 0.25, h: 0.375, rotation: 0, feather: 0.02, roundness: 0, invert: false };
    S.state.project.tracks[0].clips.push(ic); S.commit('img');
    const pre = performance.now(); let lastP = -1; const m2 = await I.removeObjectClip(ic.id, { onProgress: (p) => { lastP = p; } }); o.imgSecs = (performance.now() - pre) / 1000;
    const c1 = S.state.project.tracks[0].clips[0];
    const out = document.createElement('canvas'); out.width = m2.width; out.height = m2.height; out.getContext('2d').drawImage(L.runtime.get(m2.id).img, 0, 0);
    const od = px(out), cd = px(clean), sd = px(scene);
    let errIn = 0, errScene = 0, nIn = 0, outsideDiff = 0, nOut = 0;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 192; x++) { const i = (y * 192 + x) * 4, inside = x >= 80 && x < 112 && y >= 50 && y < 82, far = x < 62 || x >= 130 || y < 30 || y >= 102;
      if (inside) { nIn++; for (let c = 0; c < 3; c++) { errIn += Math.abs(od[i + c] - cd[i + c]); errScene += Math.abs(sd[i + c] - cd[i + c]); } }
      if (far) { nOut++; for (let c = 0; c < 3; c++) outsideDiff += Math.abs(od[i + c] - sd[i + c]); } }
    o.img = { dims: [m2.width, m2.height], generated: m2.generated, errIn: errIn / nIn / 3, errScene: errScene / nIn / 3, outsideDiff, nOut, maskCleared: c1.mask.type === 'none', replaced: c1.mediaId === m2.id, name: c1.name, lastP, orig: !!S.state.project.media[mi.id] };
    S.undo(); const c1b = S.state.project.tracks[0].clips[0]; o.img.undone = c1b.mediaId === mi.id && c1b.mask.type === 'rect';
    // làm mượt theo thời gian: prev = kết quả trước, blend 1 → vùng điền giống hệt
    const msk = I.maskRegion(c1b, 0, 192, 128), r1 = await I.inpaintCanvas(scene, msk), r2 = await I.inpaintCanvas(scene, msk, { prev: { canvas: r1, blend: 1 } }), a1 = px(r1), a2 = px(r2);
    let dd = 0; for (let y = 52; y < 80; y++) for (let x = 82; x < 110; x++) for (let c = 0; c < 3; c++) dd = Math.max(dd, Math.abs(a1[(y * 192 + x) * 4 + c] - a2[(y * 192 + x) * 4 + c]));
    o.temporal = { maxDiff: dd }; o.emptyMask = (await I.inpaintCanvas(scene, I.maskRegion(Object.assign(M.createClip('image', { mediaId: 'x' }), { mask: { type: 'none' } }), 0, 192, 128))) === null;
    // ---------- 3. lỗi dễ hiểu ----------
    const nm = M.createClip('image', { mediaId: mi.id, name: 'nomask' }); nm.start = 3; nm.duration = 1; S.state.project.tracks[0].clips.push(nm); S.commit('nm');
    o.noMask = await I.removeObjectClip(nm.id).then(() => 'không lỗi', (e) => e.message);
    // ---------- 4. video: hộp đỏ chạy ngang, mặt nạ bám vật ----------
    const u8 = Uint8Array.from(atob(VID), (c) => c.charCodeAt(0)); const mv = await L.addMedia(new File([u8], 'v.webm', { type: 'video/webm' }), { type: 'video', name: 'v' });
    for (let i = 0; i < 30 && !mv.duration; i++) await wait(100);
    const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); P.width = 160; P.height = 96; P.fps = 10;
    const vc = M.createClip('video', { mediaId: mv.id, name: 'v' }); vc.start = 0; vc.duration = 0.6; vc.fit = 'contain';
    vc.mask = { type: 'rect', x: 0.14, y: 0.5, w: 0.26, h: 0.4, rotation: 0, feather: 0.02, roundness: 0, invert: false };
    vc.maskKeys = { x: [{ t: 0, v: 22 / 160 }, { t: 0.5, v: 72 / 160 }], y: [{ t: 0, v: 0.5 }, { t: 0.5, v: 0.5 }] };
    S.state.project.tracks[0].clips.push(vc); S.commit('vid');
    const red = async (id, t) => { const v = document.createElement('video'); v.muted = true; v.src = L.runtime.get(id).url; await new Promise((r) => { v.onloadeddata = r; v.load(); }); v.currentTime = t; await new Promise((r) => (v.onseeked = r));
      const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); const d = px(c); let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 100 && d[i + 2] < 100) n++; return n; };
    const ts = [0.03, 0.13, 0.23, 0.33, 0.43, 0.53];
    const before = []; for (const t of ts) before.push(await red(mv.id, t));
    const t1 = performance.now(); const vp = []; const m3 = await I.removeObjectClip(vc.id, { onProgress: (p) => vp.push(p) });
    for (let i = 0; i < 30 && !m3.duration; i++) await wait(100);
    const after = []; for (const t of ts) after.push(await red(m3.id, t));
    const cv2 = S.state.project.tracks[0].clips.find((c) => c.id === vc.id);
    o.vid = { before, after, dims: [m3.width, m3.height], dur: m3.duration, secs: (performance.now() - t1) / 1000, steps: vp.length, lastP: vp.at(-1), replaced: cv2.mediaId === m3.id, maskGone: cv2.mask.type === 'none' && !cv2.maskKeys };
    // ---------- 5. huỷ giữa chừng ----------
    S.undo(); const ac = new AbortController(); const keep = S.state.project.tracks[0].clips.find((c) => c.id === vc.id).mediaId;
    o.abort = await I.removeObjectClip(vc.id, { signal: ac.signal, onProgress: (p) => { if (p > 0.3) ac.abort(); } }).then(() => 'xong', (e) => e.name);
    o.abortUntouched = S.state.project.tracks[0].clips.find((c) => c.id === vc.id).mediaId === keep;
    return o;
  }, VID);
  await b.close();
  let ok = true; const failed = []; const chk = (name, cond, info) => { if (!cond) { ok = false; failed.push(name + ' → ' + JSON.stringify(info).slice(0, 220)); } console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  console.log(`   (ảnh: ${R.imgSecs.toFixed(1)} s · lỗi trong vùng ${R.img.errIn.toFixed(1)} so với ${R.img.errScene.toFixed(1)} khi chưa xoá · video 6 khung: ${R.vid.secs.toFixed(1)} s)`);
  chk('vùng chữ nhật: đúng diện tích và vị trí', Math.abs(R.rect.area - R.rect.expect) < R.rect.expect * 0.03 && R.rect.centre && R.rect.edgeIn && !R.rect.edgeOut && !R.rect.above, R.rect);
  chk('vùng chữ nhật xoay 90°: thành cột dọc', R.rot.tallIn && !R.rot.wideOut && Math.abs(R.rot.area - 1600) < 60, R.rot);
  chk('vùng elip: diện tích π·a·b, góc ngoài không dính', Math.abs(R.ell.area - R.ell.expect) < R.ell.expect * 0.04 && !R.ell.corner, R.ell);
  chk('vùng vẽ tay (tam giác): đúng diện tích', Math.abs(R.poly.area - R.poly.expect) < R.poly.expect * 0.04 && R.poly.inside && !R.poly.outside, R.poly);
  chk('vùng theo crop: nằm trong phần ảnh còn lại', R.crop.centreAt && !R.crop.left && R.crop.area > 0, R.crop);
  chk('bám vật (maskKeys x): vùng đi theo thời gian', R.keyed.atMid && !R.keyed.atStart && R.polyKeyed.moved && !R.polyKeyed.old, [R.keyed, R.polyKeyed]);
  chk('hasRemoveRegion: rect ✓ / không mặt nạ ✗ / linear ✗ / vẽ tay trống ✗', JSON.stringify(R.hasRegion) === '[true,false,false,false]', R.hasRegion);
  chk('ảnh: media mới cùng cỡ, đánh dấu generated, bỏ mặt nạ, bản gốc còn, hoàn tác được', R.img.dims[0] === 192 && R.img.dims[1] === 128 && R.img.generated === 'inpaint' && R.img.maskCleared && R.img.replaced && R.img.orig && R.img.undone && R.img.lastP === 1, R.img);
  chk('ảnh: vật đỏ biến mất — sai số trong vùng < 25 và < 1/3 lúc chưa xoá', R.img.errIn < 25 && R.img.errIn < R.img.errScene / 3, R.img);
  chk('ảnh: ngoài vùng (cách ≥ 12 px) không đổi một điểm ảnh', R.img.outsideDiff === 0, R.img);
  chk('làm mượt theo thời gian (blend 1) → vùng điền giống hệt khung trước; mặt nạ rỗng → null', R.temporal.maxDiff === 0 && R.emptyMask, [R.temporal, R.emptyMask]);
  chk('thiếu mặt nạ → báo lỗi dễ hiểu', /mặt nạ/.test(R.noMask), R.noMask);
  chk('video: hộp đỏ có ở khung gốc (~576 điểm) và hết ở MỌI khung sau khi xoá', R.vid.before.filter((n) => n > 300).length >= 5 && R.vid.after.every((n) => n < 30), R.vid);
  chk('video: cùng cỡ & độ dài, clip trỏ media mới, bỏ mặt nạ + maskKeys, tiến độ theo khung', R.vid.dims[0] === 160 && R.vid.dims[1] === 96 && Math.abs(R.vid.dur - 0.6) < 0.2 && R.vid.replaced && R.vid.maskGone && R.vid.lastP === 1 && R.vid.steps >= 6, R.vid);
  chk('huỷ giữa chừng → AbortError, project không đổi', R.abort === 'AbortError' && R.abortUntouched, [R.abort, R.abortUntouched]);
  chk('không có lỗi trang', errs.length === 0, errs);
  if (!ok) console.log('FAIL ' + 'inpaint_ai' + ': ' + failed.join(' ¦ '));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL ' + 'inpaint_ai' + ': ngoại lệ — ' + String(e && e.message || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); process.exit(2); });
