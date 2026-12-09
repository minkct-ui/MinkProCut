// Mô hình AI tải khi dùng (bộ cài không đóng gói web/vendor/models/*.onnx): (1) có bản đóng gói → dùng bản đó, không tải;
// (2) không có bản đóng gói → tải từ URL Hugging Face ghim trong onnx.js (giả lập bằng route, trả đúng file), có tiến độ “Đang tải”, kiểm SHA-256,
// lưu Cache Storage, suy luận chạy được; (3) tải lại trang, mạng tắt → dùng bản trong Cache Storage, không gọi mạng; (4) file tải về sai (hỏng)
// → báo lỗi SHA-256, KHÔNG lưu vào cache; (5) mất mạng và chưa có cache → lỗi rõ ràng “cần mạng”; (6) modelStatus / clearModelCache.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
const SWIN = fs.readFileSync(path.join(WEB, 'vendor/models/swin2sr-lightweight-x2.onnx'));
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  let bundled = true, net = 'ok', hits = 0;
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname;
    if (!bundled && /\/vendor\/models\/.*\.onnx$/.test(p)) return r.fulfill({ status: 404 });
    const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await ctx.route('https://huggingface.co/**', (r) => { hits++;
    if (net === 'down') return r.abort('internetdisconnected');
    const body = net === 'corrupt' ? Buffer.concat([SWIN.subarray(0, SWIN.length - 10), Buffer.alloc(10, 7)]) : SWIN;
    r.fulfill({ body, contentType: 'application/octet-stream', headers: { 'access-control-allow-origin': '*', 'content-length': String(body.length) } }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1000);
  const run = `(async()=>{ const O=await import('/js/tools/onnx.js'); const ph=new Set(); let txt='';
    const bytes=await O.modelBytes('swin2sr',(p,phase)=>{ph.add(phase); txt=O.modelLoadText('swin2sr',p,phase);});
    return { n: bytes.length, phases:[...ph], txt, source:O.onnxStats.source.swin2sr }; })()`;
  // (1) có bản đóng gói
  let r = await pg.evaluate(run);
  ok(r.source === 'local' && hits === 0 && r.n === SWIN.length, '(1) có bản đóng gói → dùng luôn, không tải: ' + JSON.stringify(r));
  // (2) không đóng gói → tải
  bundled = false;
  await pg.reload(); await pg.waitForTimeout(800);
  r = await pg.evaluate(run);
  ok(r.source === 'download' && hits === 1 && r.n === SWIN.length && r.phases.includes('download') && /Đang tải mô hình .*8 MB, chỉ lần đầu/.test(r.txt), '(2) không đóng gói → tải 1 lần, có tiến độ: ' + JSON.stringify(r));
  const inf = await pg.evaluate(`(async()=>{ const O=await import('/js/tools/onnx.js'); const d=new Float32Array(3*16*16).fill(0.5);
    const o=await O.runModel('swin2sr',{pixel_values:{type:'float32',data:d,dims:[1,3,16,16]}}); return o.reconstruction.dims.join(); })()`);
  ok(inf === '1,3,32,32', '(2) suy luận chạy được bằng mô hình vừa tải: ' + inf);
  let st = await pg.evaluate(`import('/js/tools/onnx.js').then((O)=>O.modelStatus())`);
  ok(st.swin2sr.cached && !st.swin2sr.local && st.swin2sr.ready && !st.migan.ready, '(6) modelStatus: swin2sr đã tải, MI-GAN chưa: ' + JSON.stringify(st));
  // (3) tải lại trang, mất mạng → dùng cache
  net = 'down'; hits = 0;
  await pg.reload(); await pg.waitForTimeout(800);
  r = await pg.evaluate(run);
  ok(r.source === 'cache' && hits === 0 && r.n === SWIN.length, '(3) offline sau lần tải đầu → dùng bản trong máy: ' + JSON.stringify(r));
  // Cài đặt chung → “Mô hình AI”: trạng thái + nút tải trước / xoá
  await pg.click('#btnGlobal'); await pg.waitForFunction(() => document.querySelector('.ai-models')?.dataset.json, null, { timeout: 15000 });
  const ui = await pg.evaluate(() => ({ t: document.querySelector('.ai-models').innerText, btns: [...document.querySelectorAll('.ai-models button')].map((x) => x.textContent) }));
  ok(/Swin2SR.*đã tải về máy/.test(ui.t) && /MI-GAN.*chưa tải/.test(ui.t) && ui.btns.some((x) => /Tải trước \(28 MB\)/.test(x)) && ui.btns.some((x) => /Xoá bản đã tải/.test(x)), 'Cài đặt chung hiện trạng thái mô hình + nút: ' + ui.t.replace(/\n/g, ' | ') + ' ' + ui.btns.join(','));
  await pg.keyboard.press('Escape');
  // (4) file hỏng → từ chối, không lưu
  await pg.evaluate(`import('/js/tools/onnx.js').then((O)=>O.clearModelCache())`);
  net = 'corrupt';
  await pg.reload(); await pg.waitForTimeout(800);
  let e = await pg.evaluate(`${run}.then(()=>'không lỗi',(e)=>String(e.message||e))`);
  ok(/SHA-256 không khớp/.test(e), '(4) file tải về bị hỏng → báo lỗi SHA-256: ' + e);
  st = await pg.evaluate(`import('/js/tools/onnx.js').then((O)=>O.modelStatus())`);
  ok(!st.swin2sr.cached, '(4) file hỏng không bị lưu vào cache');
  // (5) mất mạng, chưa có cache
  net = 'down';
  e = await pg.evaluate(`${run}.then(()=>'không lỗi',(e)=>String(e.message||e))`);
  ok(/cần mạng ở lần dùng đầu tiên/.test(e), '(5) chưa tải + mất mạng → lỗi rõ ràng: ' + e);
  ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} mục hỏng` : '\nTất cả đạt'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
