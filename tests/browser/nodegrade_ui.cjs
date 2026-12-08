// Giao diện chỉnh màu theo node trong tab Màu của Inspector: bật, sơ đồ node, thêm nối tiếp / song song, chọn node, đổi cách trộn,
// chỉnh slider của node (ảnh dựng đổi đúng), bật qualifier, xoá node, gỡ; hoàn tác được.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const M = await import('/js/core/model.js'), S = await import('/js/core/store.js'), I = await import('/js/ui/inspector.js'), C = await import('/js/render/compositor.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = S.state.project; P.width = 64; P.height = 36; P.background = { type: 'color', color: '#808080' }; P.tracks.forEach((t) => (t.clips.length = 0));
    const a = M.createClip('adjust'); a.start = 0; a.duration = 2; P.tracks[0].clips.push(a); S.commit('setup'); S.select([a.id]);
    const host = document.createElement('div'); host.id = 'insp-test'; host.style.cssText = 'position:fixed;right:0;top:0;width:340px;height:880px;overflow:auto;z-index:99;background:#111'; document.body.append(host);
    const insp = new I.Inspector(host); insp.tab.adjust = 'color'; const re = () => { insp.render(); };
    const canvas = document.createElement('canvas'); const comp = new C.Compositor(canvas); comp.resize(64, 36); const gl = comp.gl;
    const pix = () => { const p2 = S.state.project; comp.render(p2, 1, { project: p2, videoFor: () => null }); const q = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(32, 18, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q); return [...q].slice(0, 3); };
    const fxOf = () => S.state.project.tracks[0].clips[0].effects.find((e) => e.type === 'nodegrade');
    const sect = () => [...host.querySelectorAll('h4')].find((x) => x.textContent.includes('Chỉnh màu theo node'))?.parentElement;
    const btn = (txt, root = sect()) => [...root.querySelectorAll('button')].find((x) => x.textContent.includes(txt));
    const setRow = (label, v, root = sect()) => { const r = [...root.querySelectorAll('.row')].find((x) => x.querySelector('label')?.textContent.trim() === label); const n = r.querySelector('input.num'); n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };
    re(); o.offBefore = !!btn('Bật chỉnh màu theo node') && !fxOf(); o.base = pix();
    btn('Bật chỉnh màu theo node').click(); re(); await wait(50);
    o.on = !!fxOf() && fxOf().graph.nodes.length === 1; o.svgTexts = [...sect().querySelectorAll('svg text')].map((t) => t.textContent);
    // chỉnh slider của node (hàng “Độ sáng” trong bảng node; có thể trùng nhãn với bộ chỉnh màu clip nên lấy trong khu node)
    setRow('Độ sáng', 40); re(); o.brightNode = fxOf().graph.nodes[0].adjust.brightness; o.clipAdjustUntouched = (S.state.project.tracks[0].clips[0].adjust.brightness || 0) === 0; o.afterBright = pix();
    // thêm nối tiếp
    btn('+ Nối tiếp').click(); re(); const g = fxOf().graph; o.serial = { n: g.nodes.length, out: g.out === g.nodes[1].id, sel: sect().querySelectorAll('svg text').length };
    setRow('Độ sáng', 20); re(); o.afterSerial = pix();
    // thêm song song → có node trộn
    btn('+ Song song').click(); re(); const g2 = fxOf().graph; o.parallel = { mixer: g2.nodes.some((x) => x.kind === 'mixer'), nodes: g2.nodes.length };
    // chọn node trộn trong sơ đồ rồi đổi cách trộn
    const mixTxt = [...sect().querySelectorAll('svg g')].find((gg) => gg.textContent.includes('⊕')); mixTxt.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    o.mixPanel = !![...sect().querySelectorAll('.row label')].find((l) => l.textContent.includes('Cách trộn'));
    const modeSel = [...sect().querySelectorAll('.row')].find((r) => r.querySelector('label')?.textContent.includes('Cách trộn')).querySelector('select'); modeSel.value = 'add'; modeSel.dispatchEvent(new Event('change', { bubbles: true })); re();
    o.mode = fxOf().graph.nodes.find((x) => x.kind === 'mixer').mode;
    o.afterMix = pix();
    // qualifier
    const cor = fxOf().graph.nodes.find((x) => x.kind === 'corrector'); insp.nodeSel = cor.id; re();
    const q = [...sect().querySelectorAll('h4')].find((x) => x.textContent.includes('Chọn vùng')).parentElement; const qchk = q.querySelector('input[type=checkbox]'); qchk.checked = true; qchk.dispatchEvent(new Event('change', { bubbles: true })); re();
    o.keyOn = cor.key.on; o.keySliders = [...sect().querySelectorAll('.row label')].filter((l) => /Sắc tâm|Bão hoà từ|Sáng từ/.test(l.textContent)).length;
    // xoá node + hoàn tác + gỡ
    const before = fxOf().graph.nodes.length; btn('Xoá node').click(); re(); o.deleted = fxOf().graph.nodes.length < before;
    S.undo(); re(); o.undo = fxOf().graph.nodes.length === before;
    btn('Gỡ chỉnh màu theo node').click(); re(); o.removed = !fxOf() && !!btn('Bật chỉnh màu theo node'); o.afterRemove = pix();
    // tab Hiệu ứng hiển thị nodegrade như hiệu ứng thường
    btn('Bật chỉnh màu theo node').click(); insp.tab.adjust = 'fx'; re(); o.fxTab = /Chỉnh màu theo node/.test(host.textContent) && /tab Màu/.test(host.textContent);
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk('ban đầu chưa có node, có nút Bật', R.offBefore, R);
  chk('bật tạo đồ thị 1 node, sơ đồ vẽ Ảnh gốc / Node 1 / Kết quả', R.on && R.svgTexts.length === 3 && R.svgTexts.some((t) => /Node 1/.test(t)), [R.on, R.svgTexts]);
  chk('slider node đổi adjust của node, không đụng adjust của clip', R.brightNode === 40 && R.clipAdjustUntouched, [R.brightNode, R.clipAdjustUntouched]);
  chk('ảnh dựng sáng lên theo node', R.afterBright[0] > R.base[0] + 20, [R.base, R.afterBright]);
  chk('+ Nối tiếp: 2 node, node mới là đầu ra', R.serial.n === 2 && R.serial.out, R.serial);
  chk('nối tiếp cộng dồn (+40 rồi +20 sáng hơn chỉ +40)', R.afterSerial[0] > R.afterBright[0], [R.afterBright, R.afterSerial]);
  chk('+ Song song tạo node trộn', R.parallel.mixer && R.parallel.nodes === 4, R.parallel);
  chk('chọn node trộn hiện bảng “Cách trộn”, đổi được', R.mixPanel && R.mode === 'add', [R.mixPanel, R.mode]);
  chk('trộn cộng làm ảnh sáng hơn', R.afterMix[0] >= R.afterSerial[0], [R.afterSerial, R.afterMix]);
  chk('bật qualifier hiện các thanh chọn vùng', R.keyOn && R.keySliders >= 3, [R.keyOn, R.keySliders]);
  chk('xoá node + hoàn tác', R.deleted && R.undo, [R.deleted, R.undo]);
  chk('gỡ chỉnh màu theo node trả ảnh về gốc', R.removed && Math.abs(R.afterRemove[0] - R.base[0]) <= 2, [R.removed, R.afterRemove, R.base]);
  chk('tab Hiệu ứng hiện mục nodegrade kèm chỉ dẫn', R.fxTab, R.fxTab);
  chk('không có lỗi script', errs.length === 0, errs);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
