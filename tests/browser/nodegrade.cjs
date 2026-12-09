// Chỉnh màu theo node (đồ thị node màu nối tiếp / song song + node trộn + bộ chọn vùng):
//   - mô hình đồ thị: chèn nối tiếp / song song, xoá node tự nối lại, chặn vòng lặp, biên dịch (bắc cầu node tắt)
//   - dựng điểm ảnh bằng WebGL: 1 node ≡ chỉnh màu của clip; 2 node nối tiếp cộng dồn; qualifier chỉ đổi đúng vùng được chọn (+ đảo, + xem mặt nạ)
//   - node song song + trộn (trung bình / cộng / screen / nhân), node tắt = bắc cầu, không rò FBO, không lỗi GL
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const M = await import('/js/core/model.js'), C = await import('/js/render/compositor.js'), N = await import('/js/core/nodes.js'), SH = await import('/js/render/shaders.js');
    const o = {};
    // ---------- mô hình đồ thị ----------
    let g = N.defaultGraph(); const n1 = g.nodes[0];
    const n2 = N.addSerial(g); o.serial = { src: n2.src[0] === n1.id, out: g.out === n2.id, count: g.nodes.length };
    const n3 = N.addSerial(g, n1.id); o.serialMid = { n3src: n3.src[0] === n1.id, n2src: n2.src[0] === n3.id, out: g.out === n2.id };
    N.removeNode(g, n3.id); o.afterRemove = { n2src: n2.src[0] === n1.id, count: g.nodes.length };
    o.cycleBlocked = N.setSrc(g, n1.id, 0, n2.id) === false && n1.src[0] === 'in'; o.selfBlocked = N.canConnect(g, n1.id, n1.id) === false;
    const g2 = N.defaultGraph(); const a = g2.nodes[0]; const par = N.addParallel(g2, a.id);
    const mixer = g2.nodes.find((x) => x.kind === 'mixer'); o.parallel = { mixer: !!mixer, srcs: mixer && mixer.src.length === 2 && mixer.src[0] === a.id && mixer.src[1] === par.id, same: par.src[0] === a.src[0], out: g2.out === mixer.id };
    const par2 = N.addParallel(g2, a.id); o.parallel3 = { reuse: g2.nodes.filter((x) => x.kind === 'mixer').length === 1 && mixer.src.length === 3 && mixer.gains.length === 3 };
    const lay = N.layoutGraph(g2);
    N.removeMixerInput(g2, mixer.id, 2); N.removeMixerInput(g2, mixer.id, 1); o.mixerDissolves = !g2.nodes.some((x) => x.kind === 'mixer') && g2.out === a.id;
    const g3 = N.defaultGraph(); const x1 = g3.nodes[0], x2 = N.addSerial(g3), x3 = N.addSerial(g3); x2.enabled = false;
    const plan = N.compileGraph(g3); o.compile = { steps: plan.steps.length, third: plan.steps[1]?.inputs[0] === x1.id, out: plan.out === x3.id };
    x3.enabled = false; x1.enabled = false; o.compileAllOff = N.compileGraph(g3).out === 'in' && N.compileGraph(g3).steps.length === 0;
    o.compileEmpty = N.compileGraph({ nodes: [], out: 'in' }).out === 'in';
    o.layout = lay.cols >= 3 && lay.rows >= 2;
    o.effectDef = !!SH.EFFECTS.nodegrade && SH.EFFECTS.nodegrade.special === 'nodes';
    // ---------- dựng điểm ảnh ----------
    const canvas = document.createElement('canvas'); document.body.append(canvas); const comp = new C.Compositor(canvas); comp.resize(64, 36); const gl = comp.gl;
    const px = (bg, setup) => { const p = M.createProject(); p.width = 64; p.height = 36; p.background = { type: 'color', color: bg };
      const a = M.createClip('adjust'); a.start = 0; a.duration = 2; setup(a); p.tracks[0].clips.push(a);
      comp.render(p, 1, { project: p, videoFor: () => null }); const q = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(32, 18, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q); return [...q].slice(0, 3); };
    const withGraph = (gr) => (c) => { c.effects = [{ type: 'nodegrade', params: {}, graph: gr }]; };
    const near = (a, b, t = 3) => a.every((v, i) => Math.abs(v - b[i]) <= t);
    const G = (fn) => { const gr = N.defaultGraph(); fn(gr, gr.nodes[0]); return gr; };
    // 1 node ≡ chỉnh màu của clip
    o.ref = px('#808080', (c) => { c.adjust.brightness = 40; c.adjust.saturation = 30; });
    o.oneNode = px('#808080', withGraph(G((g, n) => { n.adjust.brightness = 40; n.adjust.saturation = 30; })));
    o.ref2 = px('#c05030', (c) => { c.adjust.contrast = 25; c.adjust.saturation = -40; c.adjust.exposure = 10; });
    o.oneNode2 = px('#c05030', withGraph(G((g, n) => { n.adjust.contrast = 25; n.adjust.saturation = -40; n.adjust.exposure = 10; })));
    o.none = px('#808080', withGraph(G(() => {})));
    // nối tiếp: hai node +20 sáng = một node +40
    o.refSerial = px('#606060', (c) => { c.adjust.brightness = 40; });
    o.serial2 = px('#606060', withGraph(G((g, n) => { n.adjust.brightness = 20; const m = N.addSerial(g); m.adjust.brightness = 20; })));
    // qualifier theo sắc: giảm bão hoà chỉ màu đỏ
    const keyRed = (n) => { n.adjust.saturation = -100; Object.assign(n.key, { on: true, hue: 0, hueW: 25, hueSoft: 10 }); };
    o.keyRed = px('#ff0000', withGraph(G((g, n) => keyRed(n))));
    o.keyGreenUntouched = px('#00ff00', withGraph(G((g, n) => keyRed(n))));
    o.keyGray = px('#808080', withGraph(G((g, n) => { n.adjust.brightness = 60; Object.assign(n.key, { on: true, hue: 0, hueW: 25, hueSoft: 10 }); }))); // xám không có sắc → không bị chọn
    o.keyInvert = px('#00ff00', withGraph(G((g, n) => { keyRed(n); n.key.invert = true; })));
    // qualifier theo độ sáng: chỉ nâng vùng tối
    const keyDark = (n) => { n.adjust.brightness = 80; Object.assign(n.key, { on: true, hue: 0, hueW: 180, lumLo: 0, lumHi: 0.3, lumSoft: 0.05 }); };
    o.keyDarkHit = px('#181818', withGraph(G((g, n) => keyDark(n))));
    o.keyDarkMiss = px('#c0c0c0', withGraph(G((g, n) => keyDark(n))));
    // theo bão hoà: chỉ làm tối màu RẤT bão hoà
    const keySat = (n) => { n.adjust.exposure = -60; Object.assign(n.key, { on: true, hue: 0, hueW: 180, satLo: 0.8, satHi: 1, satSoft: 0.05 }); };
    o.keySatHit = px('#ff2000', withGraph(G((g, n) => keySat(n))));
    o.keySatMiss = px('#a07060', withGraph(G((g, n) => keySat(n))));
    // xem mặt nạ
    o.showHit = px('#ff0000', withGraph(G((g, n) => { keyRed(n); n.key.show = true; })));
    o.showMiss = px('#0000ff', withGraph(G((g, n) => { keyRed(n); n.key.show = true; })));
    // mức trộn node 50%
    o.mix50 = px('#808080', withGraph(G((g, n) => { n.adjust.brightness = 40; n.mix = 0.5; })));
    o.refBright20 = px('#808080', (c) => { c.adjust.brightness = 20; });
    // song song + trộn
    const parG = (mode, ga, gb) => G((g, n) => { n.adjust.brightness = ga; const p = N.addParallel(g, n.id); p.adjust.brightness = gb; g.nodes.find((x) => x.kind === 'mixer').mode = mode; });
    o.avgOpp = px('#808080', withGraph(parG('avg', 40, -40)));   // +40 và −40 → trung bình ≈ gốc
    o.addSame = px('#404040', withGraph(parG('add', 0, 0)));      // 0x40 + 0x40 = 0x80
    o.screenSame = px('#808080', withGraph(parG('screen', 0, 0))); // 1−(0.5·0.5) = 0.75 → 191
    o.multSame = px('#808080', withGraph(parG('multiply', 0, 0))); // 0.5·0.5 = 0.25 → 64
    o.gainAvg = px('#808080', withGraph(G((g, n) => { n.adjust.brightness = 40; const p = N.addParallel(g, n.id); p.adjust.brightness = 0; const m = g.nodes.find((x) => x.kind === 'mixer'); m.gains = [1, 0]; })));
    // node tắt = bắc cầu
    o.disabled = px('#808080', withGraph(G((g, n) => { n.adjust.brightness = 80; n.enabled = false; })));
    // hiệu ứng tắt / đồ thị hỏng: bỏ qua
    o.cyc = px('#808080', withGraph((() => { const gr = N.defaultGraph(); const a2 = gr.nodes[0], b2 = N.addSerial(gr); a2.src[0] = b2.id; return gr; })()));
    // rò rỉ FBO + lỗi GL
    let acq = 0, rel = 0; const A0 = comp.acquire.bind(comp), R0 = comp.release.bind(comp);
    comp.acquire = () => { acq++; return A0(); }; comp.release = (f) => { rel++; return R0(f); };
    px('#808080', withGraph(parG('avg', 40, -40))); const out1 = acq - rel;
    for (let i = 0; i < 40; i++) px('#808080', withGraph(parG('avg', 40, -40)));
    o.leak = { out1, out41: acq - rel, pool: comp.pool.length, glErr: gl.getError() };
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  const near = (a, b, t = 3) => a.every((v, i) => Math.abs(v - b[i]) <= t);
  chk('chèn node nối tiếp (cuối và giữa)', R.serial.src && R.serial.out && R.serialMid.n3src && R.serialMid.n2src && R.serialMid.out, [R.serial, R.serialMid]);
  chk('xoá node tự nối lại', R.afterRemove.n2src && R.afterRemove.count === 2, R.afterRemove);
  chk('chặn vòng lặp', R.cycleBlocked && R.selfBlocked, [R.cycleBlocked, R.selfBlocked]);
  chk('song song tạo node trộn đúng đầu vào', R.parallel.mixer && R.parallel.srcs && R.parallel.same && R.parallel.out, R.parallel);
  chk('song song lần 2 dùng lại node trộn (3 đầu vào)', R.parallel3.reuse, R.parallel3);
  chk('node trộn còn 1 đầu vào tự gỡ', R.mixerDissolves, R.mixerDissolves);
  chk('biên dịch bắc cầu node tắt', R.compile.steps === 2 && R.compile.third && R.compile.out, R.compile);
  chk('mọi node tắt → đầu ra = ảnh gốc', R.compileAllOff && R.compileEmpty, [R.compileAllOff, R.compileEmpty]);
  chk('bố cục lưới', R.layout, R.layout); chk('hiệu ứng nodegrade có trong danh mục', R.effectDef, R.effectDef);
  chk('node trung tính giữ nguyên màu', near(R.none, [128, 128, 128]), R.none);
  chk('1 node ≡ chỉnh màu của clip (xám)', near(R.oneNode, R.ref) && R.ref[0] > 140, [R.oneNode, R.ref]);
  chk('1 node ≡ chỉnh màu của clip (màu)', near(R.oneNode2, R.ref2), [R.oneNode2, R.ref2]);
  chk('2 node nối tiếp cộng dồn', near(R.serial2, R.refSerial), [R.serial2, R.refSerial]);
  chk('qualifier sắc: đỏ bị chọn → mất bão hoà (xám)', Math.abs(R.keyRed[0] - R.keyRed[1]) < 20 && Math.abs(R.keyRed[1] - R.keyRed[2]) < 20, R.keyRed);
  chk('qualifier sắc: lục không bị đụng', near(R.keyGreenUntouched, [0, 255, 0]), R.keyGreenUntouched);
  chk('qualifier sắc: xám không có sắc → không bị chọn', near(R.keyGray, [128, 128, 128]), R.keyGray);
  chk('qualifier đảo: lục (ngoài vùng đỏ) bị chỉnh', Math.abs(R.keyInvert[0] - R.keyInvert[1]) < 25 && Math.abs(R.keyInvert[1] - R.keyInvert[2]) < 25, R.keyInvert);
  chk('qualifier sáng: vùng tối được nâng, vùng sáng giữ', R.keyDarkHit[0] > 0x18 + 25 && near(R.keyDarkMiss, [192, 192, 192]), [R.keyDarkHit, R.keyDarkMiss]);
  chk('qualifier bão hoà: màu rất bão hoà bị chỉnh, màu nhạt giữ', R.keySatHit[0] < 200 && near(R.keySatMiss, [160, 112, 96], 4), [R.keySatHit, R.keySatMiss]);
  chk('xem mặt nạ: trắng = chọn, đen = không', near(R.showHit, [255, 255, 255]) && near(R.showMiss, [0, 0, 0]), [R.showHit, R.showMiss]);
  chk('mức trộn 50% = nửa hiệu quả', near(R.mix50, R.refBright20, 3), [R.mix50, R.refBright20]);
  chk('trộn trung bình +40/−40 ≈ gốc', near(R.avgOpp, [128, 128, 128], 6), R.avgOpp);
  chk('trộn cộng', near(R.addSame, [128, 128, 128], 3), R.addSame);
  chk('trộn screen', near(R.screenSame, [191, 191, 191], 3), R.screenSame);
  chk('trộn nhân', near(R.multSame, [64, 64, 64], 3), R.multSame);
  chk('hệ số đầu vào (1 : 0) chỉ lấy nhánh 1', near(R.gainAvg, R.ref.map(() => R.gainAvg[0]), 2) && R.gainAvg[0] > 140, R.gainAvg);
  chk('node tắt → giữ nguyên', near(R.disabled, [128, 128, 128]), R.disabled);
  chk('đồ thị có vòng lặp → bỏ qua, không treo', near(R.cyc, [128, 128, 128]), R.cyc);
  chk('không rò FBO (số bộ đệm đang giữ không tăng theo số khung), không lỗi GL', R.leak.glErr === 0 && R.leak.out41 === R.leak.out1 && R.leak.pool < 12, R.leak);
  chk('không có lỗi script', errs.length === 0, errs);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
