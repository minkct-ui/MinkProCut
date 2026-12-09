// Xuất 10-bit thật + nguồn 10-bit đi thẳng vào bộ dựng 16-bit (engine/exporter.js tenBit, compositor.readYuv10, ExportProvider.deep):
// (1) xuất WebM 10-bit: codec VP9 Profile 2 (vp09.02…), giải mã lại ra khung I420P10, dải mờ mịn có > 400 mức Y (8-bit tối đa ~220)
// (2) màu đúng: Y / Cb / Cr 10-bit khớp bản 8-bit (×4) trong vài mã
// (3) dùng chính file 10-bit đó làm nguồn: bộ cấp khung đưa YUV thô (deepFrames > 0), xuất 10-bit lại vẫn giữ > 400 mức;
//     tắt 16-bit (prefs.renderPrecision = '8') thì nguồn đi đường RGBA 8-bit (deepFrames = 0)
// (4) MP4 10-bit: có HEVC Main10 / AV1 10-bit (GPU) thì xuất được, không có thì báo lỗi rõ gợi ý WebM
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForFunction(() => window.__mink, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
  const R = await pg.evaluate(async () => {
    const M = await import('/js/core/model.js'), E = await import('/js/engine/exporter.js'), L = await import('/js/media/library.js'), D = await import('/js/media/decoder.js');
    const PR = await import('/js/core/prefs.js'), PF = await import('/js/core/perf.js'); PF.perf.eco = false; PR.prefs.renderPrecision = 'auto';
    const o = {}, W = 512, H = 64;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#000000'); gr.addColorStop(1, '#ffffff'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c83c28'; g.fillRect(0, 0, 40, 16); // ô màu để kiểm Cb / Cr
    const img = await L.addMedia(await new Promise((r) => cv.toBlob(r, 'image/png')), { type: 'image', name: 'ramp.png' });
    const proj = () => { const p = M.createProject(); p.width = W; p.height = H; p.fps = 10; p.tracks[0].clips.length = 0; return p; };
    // dải 8-bit kéo giãn ×2 theo chiều ngang + làm mờ → giá trị trung gian chỉ 16-bit giữ được
    const p = proj(); const c = M.createClip('image', { mediaId: img.id }); c.start = 0; c.duration = 1; c.fit = 'fill';
    c.effects = [{ type: 'blur', enabled: true, intensity: 1, params: { radius: 6 } }, { type: 'nodegrade', params: {}, graph: (() => { const N = { nodes: [{ id: 'n1', kind: 'corrector', name: 'n', src: ['in'], enabled: true, mix: 1, adjust: { contrast: -40 } }], out: 'n1' }; return N; })() }];
    p.tracks[0].clips.push(c);
    const decodeFirst = async (blob) => {
      const src = await D.openVideoSource(blob); if (!src) return { err: 'không mở được' };
      const rd = new D.FrameReader(src, { software: true }); const f = await rd.frameAt(0.25);
      if (!f) { rd.close(); return { err: 'không giải mã được' }; }
      const raw = new Uint8Array(f.allocationSize()); const lay = await f.copyTo(raw); const fmt = f.format;
      const deep = fmt.includes('P10'), arr = deep ? new Uint16Array(raw.buffer) : raw, step = deep ? 2 : 1;
      const row = (pl, y, w) => { const { offset, stride } = lay[pl]; const r = []; for (let x = 0; x < w; x++) r.push(arr[(offset + y * stride) / step + x]); return r; };
      const yRow = row(0, 48, W), cbRow = row(1, 4, W / 2), crRow = row(2, 4, W / 2);
      rd.close();
      // chuẩn hoá theo dải (đầy / giới hạn) mà khung tự báo → so được 8-bit với 10-bit
      const full = !!f.colorSpace?.fullRange, mx = deep ? 1023 : 255, s = deep ? 4 : 1;
      const ny = (v) => (full ? v / mx : (v - 16 * s) / (219 * s)), nc = (v) => (full ? (v - 128 * s) / mx : (v - 128 * s) / (224 * s));
      return { fmt, full, matrix: f.colorSpace?.matrix, codec: src.config.codec, levels: new Set(yRow).size, y: [yRow[100], yRow[300], yRow[480]].map((v) => +ny(v).toFixed(4)), cb: +nc(cbRow[8]).toFixed(4), cr: +nc(crRow[8]).toFixed(4) };
    };
    const ex = async (pp, opts) => { try { const r = await E.exportVideo(pp, { width: W, height: H, fps: 10, bitrate: 20e6, format: 'webm', audio: false, noRecord: true, ...opts }); return { r, dec: await decodeFirst(r.blob) }; } catch (e) { return { error: String(e.message || e) }; } };
    const e10 = await ex(p, { tenBit: true });
    o.e10 = { error: e10.error, codec: e10.r?.codec, bits: e10.r?.bitDepth, dec: e10.dec };
    const e8 = await ex(p, {});
    o.e8 = { error: e8.error, codec: e8.r?.codec, bits: e8.r?.bitDepth, dec: e8.dec };
    // giá trị đúng: dựng lại đúng khung bằng bộ dựng 16-bit rồi tính Y'CbCr BT.709 từ RGB
    { const C = await import('/js/render/compositor.js'); const cc = document.createElement('canvas'); const comp = new C.Compositor(cc, { hiPrec: true }); comp.resize(W, H);
      comp.render(p, 0.25, { project: p, videoFor: () => null }); const gl = comp.gl; const px = (x, y) => { const q = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(x, H - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q); return [q[0] / 255, q[1] / 255, q[2] / 255]; };
      const Y = ([r, g2, b2]) => 0.2126 * r + 0.7152 * g2 + 0.0722 * b2;
      const red = [px(16, 8), px(17, 8), px(16, 9), px(17, 9)].reduce((a, v) => a.map((x, i) => x + v[i] / 4), [0, 0, 0]);
      o.expect = { y: [100, 300, 480].map((x) => +Y(px(x, 48)).toFixed(4)), cb: +((red[2] - Y(red)) / 1.8556).toFixed(4), cr: +((red[0] - Y(red)) / 1.5748).toFixed(4) }; }
    // (3) nguồn 10-bit
    if (e10.r) {
      const vm = await L.addMedia(new File([e10.r.blob], 'ten.webm', { type: 'video/webm' }), { type: 'video', name: 'ten.webm' });
      const p3 = proj(); const vc = M.createClip('video', { mediaId: vm.id }); vc.start = 0; vc.duration = 0.9; vc.fit = 'fill'; vc.muted = true; p3.tracks[0].clips.push(vc);
      const again = await ex(p3, { tenBit: true }); o.again = { error: again.error, deep: again.r?.deepFrames, dec: again.dec, fast: again.r?.decode };
      PR.prefs.renderPrecision = '8';
      const flat = await ex(p3, {}); o.flat8 = { error: flat.error, deep: flat.r?.deepFrames, dec: flat.dec };
      PR.prefs.renderPrecision = 'auto';
    }
    // (4) MP4 10-bit
    const m10 = await E.pickVideoCodec('mp4', W, H, 10, 8e6, 'hevc', true, true, true);
    o.mp4 = { avail: m10 ? m10.cfg.codec : null };
    const em = await ex(p, { tenBit: true, format: 'mp4' }); o.mp4.error = em.error; o.mp4.codec = em.r?.codec;
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk(`xuất WebM 10-bit: ${R.e10.codec}, giải mã lại ra ${R.e10.dec?.fmt}`, !R.e10.error && /^vp09\.02\./.test(R.e10.codec) && R.e10.bits === 10 && R.e10.dec?.fmt === 'I420P10', R.e10);
  chk(`dải mờ mịn: 10-bit có ${R.e10.dec?.levels} mức Y trên một hàng, 8-bit chỉ ${R.e8.dec?.levels}`, R.e10.dec?.levels > 400 && R.e8.dec?.levels < 256, { e10: R.e10.dec, e8: R.e8.dec });
  const d = (a, b2) => Math.abs(a - b2);
  chk(`màu đúng (BT.709 dải giới hạn): Y' ${R.e10.dec?.y} ≈ ${R.expect.y}; Cb/Cr ô đỏ ${R.e10.dec?.cb}/${R.e10.dec?.cr} ≈ ${R.expect.cb}/${R.expect.cr}`,
    R.e10.dec && R.e10.dec.y.every((v, i) => d(v, R.expect.y[i]) <= 0.01) && d(R.e10.dec.cb, R.expect.cb) <= 0.015 && d(R.e10.dec.cr, R.expect.cr) <= 0.015, { e10: R.e10.dec, expect: R.expect });
  chk(`nguồn 10-bit: YUV thô vào thẳng bộ dựng 16-bit (${R.again?.deep} khung), xuất lại vẫn ${R.again?.dec?.levels} mức`, !R.again?.error && R.again?.deep > 0 && R.again?.dec?.levels > 400, R.again);
  chk(`tắt 16-bit: nguồn 10-bit đi đường 8-bit (${R.flat8?.deep} khung thô, ${R.flat8?.dec?.levels} mức)`, !R.flat8?.error && R.flat8?.deep === 0 && R.flat8?.dec?.levels < 256, R.flat8);
  chk(R.mp4.avail ? `MP4 10-bit có bộ mã hoá (${R.mp4.avail}) → xuất được` : 'MP4 10-bit: máy không có HEVC/AV1 10-bit → báo lỗi rõ, gợi ý WebM', R.mp4.avail ? !R.mp4.error : /WebM/.test(R.mp4.error || ''), R.mp4);
  chk('không có lỗi trang', !errs.length, errs);
  console.log(ok ? 'OK export10' : 'HỎNG export10'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
