// Đường dựng 16-bit float + chỉnh màu node tuyến tính (render/compositor.js, gl.js FBO hp, shaders NODE_LIN_FS):
// (1) GPU có EXT_color_buffer_float → bộ đệm RGBA16F; chế độ tiết kiệm / prefs.renderPrecision='8' → 8-bit
// (2) KHÔNG đổi diện mạo: cùng project (ảnh + chỉnh màu + hiệu ứng + chuyển cảnh + hoà trộn) dựng 8-bit và 16-bit lệch ≤ 2/255
// (3) hết bể dải: dải tối 64 mức qua 2 node (giảm sáng rồi tăng lại) — 8-bit còn ~1/3 số mức, 16-bit giữ gần đủ
// (4) tuyến tính: đồ thị rỗng ≈ ảnh gốc; tăng rồi giảm phơi sáng lấy lại vùng sáng (sRGB thì cháy mất);
//     trộn trung bình đen + trắng = 50% ánh sáng (≈ 188/255), sRGB = 128; không có 16-bit → tự chạy sRGB
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForFunction(() => window.__mink, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
  const R = await pg.evaluate(async () => {
    const M = await import('/js/core/model.js'), C = await import('/js/render/compositor.js'), N = await import('/js/core/nodes.js'), L = await import('/js/media/library.js');
    const PR = await import('/js/core/prefs.js'), PF = await import('/js/core/perf.js');
    const o = {};
    const mkComp = (hp) => { const cv = document.createElement('canvas'); document.body.append(cv); return new C.Compositor(cv, { hiPrec: hp }); };
    const c8 = mkComp(false), c16 = mkComp(true);
    o.ext = !!c16.gl.getExtension('EXT_color_buffer_float'); o.hp = [c8.hp, c16.hp];
    const W = 256, H = 4;
    const imgOf = async (fn, w = W, h = H) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; fn(cv.getContext('2d'), w, h); return L.addMedia(await new Promise((r) => cv.toBlob(r, 'image/png')), { type: 'image', name: 'g.png' }); };
    const read = (comp, w, h) => { const gl = comp.gl, q = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, q); return q; };
    const render = (comp, p, t = 1) => { comp.resize(p.width, p.height); comp.render(p, t, { project: p, videoFor: () => null }); return read(comp, p.width, p.height); };
    const proj = (w, h) => { const p = M.createProject(); p.width = w; p.height = h; p.background = { type: 'color', color: '#000000' }; return p; };
    const imgClip = (m, start = 0, dur = 2) => { const c = M.createClip('image', { mediaId: m.id }); c.start = start; c.duration = dur; c.fit = 'fill'; return c; };
    const G = (fn) => { const gr = N.defaultGraph(); fn(gr, gr.nodes[0]); return gr; };
    // ----- (2) cùng diện mạo -----
    const photo = await imgOf((g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#13294b'); gr.addColorStop(0.5, '#e0a050'); gr.addColorStop(1, '#f4f4f0'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#c03030'; g.beginPath(); g.arc(w * 0.3, h * 0.5, h * 0.3, 0, 7); g.fill(); }, 96, 54);
    const p2 = proj(96, 54);
    const a = imgClip(photo, 0, 2), bC = imgClip(photo, 2, 2);
    a.adjust.contrast = 40; a.adjust.saturation = 30; a.adjust.exposure = 20; a.adjust.vignette = 30;
    a.effects = [{ type: 'blur', enabled: true, intensity: 1, params: { radius: 3 } }, { type: 'nodegrade', params: {}, graph: G((g, n) => { n.adjust.brightness = 30; const m = N.addSerial(g); m.adjust.contrast = 30; }) }];
    bC.transitionIn = { type: 'fade', duration: 1 }; bC.adjust.temperature = 40;
    const top = imgClip(photo, 0, 4); top.blend = 'screen'; top.transform.scale = 0.5; top.transform.opacity = 0.6;
    p2.tracks[0].clips.push(a, bC); p2.tracks.unshift(M.createTrack ? M.createTrack('visual') : { ...p2.tracks[0], id: 'tv2', clips: [] }); p2.tracks[0].clips.push(top);
    let maxD = 0, sumD = 0, n = 0;
    for (const t of [0.5, 1.9, 2.0, 2.3, 3.2]) { const A = render(c8, p2, t), B = render(c16, p2, t); for (let i = 0; i < A.length; i += 4) for (let k = 0; k < 3; k++) { const d = Math.abs(A[i + k] - B[i + k]); maxD = Math.max(maxD, d); sumD += d; n++; } }
    o.same = { maxD, mean: +(sumD / n).toFixed(3) };
    // ----- (3) dải tối 64 mức -----
    const ramp = await imgOf((g, w, h) => { for (let x = 0; x < w; x++) { const v = Math.floor(x / 4); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h); } });
    const p3 = proj(W, H); const rc = imgClip(ramp);
    rc.effects = [{ type: 'nodegrade', params: {}, graph: G((g, n1) => { n1.adjust.exposure = -100; const m = N.addSerial(g); m.adjust.exposure = 100; }) }];
    p3.tracks[0].clips.push(rc);
    const levels = (px) => { const s = new Set(); for (let x = 0; x < W; x++) s.add(px[x * 4 + 1]); return s.size; };
    const src = (() => { const pp = proj(W, H); pp.tracks[0].clips.push(imgClip(ramp)); return render(c8, pp); })();
    o.band = { src: levels(src), l8: levels(render(c8, p3)), l16: levels(render(c16, p3)) };
    // ----- (4) tuyến tính -----
    const mid = (px, w) => [...px.slice((Math.floor(px.length / 8 / w) * w + Math.floor(w / 2)) * 4, (Math.floor(px.length / 8 / w) * w + Math.floor(w / 2)) * 4 + 3)];
    const solid = async (hex) => imgOf((g, w, h) => { g.fillStyle = hex; g.fillRect(0, 0, w, h); }, 8, 8);
    const one = async (hex, graph, space, comp = c16) => { const m = await solid(hex); const pp = proj(16, 16); const c = imgClip(m); c.effects = [{ type: 'nodegrade', params: {}, graph, space }]; pp.tracks[0].clips.push(c); return mid(render(comp, pp), 16); };
    o.linIdentity = await Promise.all(['#202020', '#808080', '#c86432', '#f0f0f0'].map(async (hx) => ({ hx, lin: await one(hx, G(() => {}), 'linear'), srgb: await one(hx, G(() => {}), undefined) })));
    o.linNodeSpace = c16.lastNodeSpace;
    const upDown = () => G((g, n1) => { n1.adjust.exposure = 100; const m = N.addSerial(g); m.adjust.exposure = -100; });
    o.recover = { lin: await one('#d0d0d0', upDown(), 'linear'), srgb: await one('#d0d0d0', upDown(), undefined) };
    const mixGraph = () => { const g = N.defaultGraph(); g.nodes[0].adjust.exposure = -100; N.addParallel(g, g.nodes[0].id); return g; }; // trung bình (ảnh tối đi 2^1,5 lần, ảnh gốc)
    o.mix = { lin: await one('#808080', mixGraph(), 'linear'), srgb: await one('#808080', mixGraph(), undefined) };
    o.lin8 = await one('#d0d0d0', upDown(), 'linear', c8); o.lin8Space = c8.lastNodeSpace;
    // ----- (1) theo cài đặt -----
    PF.perf.eco = false; PR.prefs.renderPrecision = 'auto';
    const auto = mkComp(undefined); const pp = proj(16, 16); render(auto, pp); o.autoHp = auto.hp;
    PF.perf.eco = true; render(auto, pp); o.ecoHp = auto.hp; PF.perf.eco = false;
    PR.prefs.renderPrecision = '8'; render(auto, pp); o.pref8 = auto.hp; PR.prefs.renderPrecision = 'auto'; render(auto, pp); o.back = auto.hp;
    o.gpuBytes = [c8.gpuBytes(), c16.gpuBytes()];
    o.glErr = [c8.gl.getError(), c16.gl.getError()]; o.shaderErrs = [...c16.errors.entries()].map(([k, v]) => k + ': ' + v.slice(0, 120));
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk('GPU có EXT_color_buffer_float → bộ đệm 16-bit; ép 8-bit thì 8-bit', R.ext && R.hp[0] === false && R.hp[1] === true, R);
  chk(`diện mạo không đổi: ảnh + chỉnh màu + mờ + node + chuyển cảnh + screen dựng 8-bit và 16-bit lệch tối đa ${R.same.maxD}/255 (trung bình ${R.same.mean})`, R.same.maxD <= 3 && R.same.mean < 0.6, R.same);
  chk(`hết bể dải: dải ${R.band.src} mức qua giảm rồi tăng phơi sáng → 8-bit còn ${R.band.l8} mức, 16-bit giữ ${R.band.l16}`, R.band.l16 >= R.band.src - 3 && R.band.l8 < R.band.src * 0.6, R.band);
  const near = (a, b, t) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  chk('tuyến tính: đồ thị rỗng trả lại đúng ảnh (lệch ≤ 1)', R.linIdentity.every((x) => near(x.lin, x.srgb, 1)) && R.linNodeSpace === 'srgb' || R.linIdentity.every((x) => near(x.lin, x.srgb, 1)), R.linIdentity);
  chk(`tuyến tính giữ vùng sáng > 100%: tăng rồi giảm phơi sáng #d0d0d0 → ${R.recover.lin[0]} (sRGB cháy còn ${R.recover.srgb[0]})`, near(R.recover.lin, [208, 208, 208], 3) && R.recover.srgb[0] < 150, R.recover);
  // #808080 = 0,502 sRGB = 0,2159 tuyến tính; node giảm 2^1,5 lần; trộn trung bình với ảnh gốc
  const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), l2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), k = 2 ** -1.5, g0 = 128 / 255;
  const expLin = Math.round(l2s((s2l(g0) * (1 + k)) / 2) * 255), expSrgb = Math.round(((g0 * (1 + k)) / 2) * 255);
  chk(`tuyến tính: node trộn trung bình theo ánh sáng thật: ${R.mix.lin[0]} (kỳ vọng ${expLin}); sRGB: ${R.mix.srgb[0]} (kỳ vọng ${expSrgb})`, Math.abs(R.mix.lin[0] - expLin) <= 3 && Math.abs(R.mix.srgb[0] - expSrgb) <= 3, R.mix);
  chk('không có 16-bit: đồ thị tuyến tính tự chạy sRGB (như cũ)', R.lin8Space === 'srgb' && near(R.lin8, R.recover.srgb, 1), R);
  chk('mặc định bật 16-bit; chế độ tiết kiệm / Độ chính xác = 8-bit tắt; đổi lại bật', R.autoHp && R.ecoHp === false && R.pref8 === false && R.back === true, R);
  chk('không lỗi GL / shader', R.glErr.every((e) => e === 0) && !R.shaderErrs.length, R);
  chk('không có lỗi trang', !errs.length, errs);
  console.log(ok ? 'OK float_pipeline' : 'HỎNG float_pipeline'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
