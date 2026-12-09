// AI WebGPU: (1) có adapter nhưng là GPU phần mềm (SwiftShader) → tự bỏ qua, dùng CPU, có ghi lý do; (2) aiEngine='gpu' ép WebGPU → phiên chạy, kết quả khớp CPU (≤ 0,05);
// (3) lỗi giữa chừng khi chạy trên GPU → tự chuyển CPU và vẫn ra kết quả, nhớ lại không dùng GPU nữa; (4) không có navigator.gpu → CPU; (5) aiEngine='cpu' → CPU.
// Lưu ý: GPU thật cần đo trên máy có GPU — bài này kiểm đường chọn / rơi về, không kiểm tốc độ GPU.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
async function page(init) {
  const b = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  if (init) await pg.addInitScript(init);
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  return { b, pg, errs };
}
const tile = (n) => `(async()=>{ const O=await import('/js/tools/onnx.js'); const d=new Float32Array(3*${n}*${n}); for(let i=0;i<d.length;i++) d[i]=((i*2654435761)>>>8&255)/255;
  const r=await O.runModel('swin2sr',{pixel_values:{type:'float32',data:d,dims:[1,3,${n},${n}]}}); return {ep:O.onnxStats.ep, tune:O.onnxStats.tune, gpu:O.onnxStats.gpu, label:O.engineLabel(), dims:r.reconstruction.dims, head:Array.from(r.reconstruction.data.slice(0,64)), stored:localStorage.getItem('mink.ortEp')}; })()`;
(async () => {
  // (1) tự động: GPU phần mềm bị bỏ qua
  let { b, pg, errs } = await page();
  const A = await pg.evaluate(tile(32));
  ok(A.gpu && A.gpu.soft, 'nhận ra adapter WebGPU là phần mềm: ' + (A.gpu && A.gpu.desc));
  ok(A.ep === 'wasm' && /phần mềm/.test(A.tune?.reason || ''), 'chế độ tự động: GPU phần mềm → dùng CPU (' + A.label + ')');
  ok(A.dims.join() === '1,3,64,64', 'suy luận CPU ra đúng kích thước ' + A.dims);
  // nút “Đo ngay” trong Cài đặt chung → AI: ra số liệu (container: GPU phần mềm → CPU) và có nút sao chép
  await pg.click('#btnGlobal'); await pg.waitForTimeout(500);
  await pg.locator('#dlg button', { hasText: 'Đo ngay' }).click(); await pg.waitForFunction(() => document.querySelector('.ai-bench')?.dataset.json, null, { timeout: 60000 });
  const bench = await pg.evaluate(() => ({ text: document.querySelector('.ai-bench').innerText, json: JSON.parse(document.querySelector('.ai-bench').dataset.json), copy: !!document.querySelector('.ai-bench button') }));
  ok(/phần mềm/.test(bench.text) && bench.json.ep === 'wasm' && bench.copy, 'nút “Đo ngay” hiện số liệu và nút sao chép: ' + bench.text.replace(/\n/g, ' | '));
  await b.close(); ok(!errs.length, 'không lỗi trang (1)');
  // (2) ép GPU: so với CPU
  ({ b, pg, errs } = await page(() => localStorage.setItem('mink.prefs', JSON.stringify({ aiEngine: 'gpu' }))));
  const G = await pg.evaluate(tile(16));
  ok(G.ep === 'webgpu', 'aiEngine=gpu → chạy bằng WebGPU (' + G.label + ')');
  await b.close();
  ({ b, pg, errs } = await page(() => localStorage.setItem('mink.prefs', JSON.stringify({ aiEngine: 'cpu' }))));
  const C = await pg.evaluate(tile(16));
  ok(C.ep === 'wasm', 'aiEngine=cpu → CPU');
  let d = 0; for (let i = 0; i < 64; i++) d = Math.max(d, Math.abs(G.head[i] - C.head[i]));
  ok(d < 0.05, 'kết quả GPU khớp CPU (lệch lớn nhất ' + d.toFixed(5) + ')');
  await b.close(); ok(!errs.length, 'không lỗi trang (2) ' + errs.join('|'));
  // (3) GPU lỗi khi chạy → rơi về CPU
  ({ b, pg, errs } = await page(() => localStorage.setItem('mink.prefs', JSON.stringify({ aiEngine: 'gpu' }))));
  const F = await pg.evaluate(`(async()=>{ const O=await import('/js/tools/onnx.js'); const ort=await O.loadOrt(); const orig=ort.InferenceSession.prototype.run; let thrown=0;
    ort.InferenceSession.prototype.run=function(...a){ if(!thrown){ thrown++; return Promise.reject(new Error('GPU mất thiết bị (giả lập)')); } return orig.apply(this,a); };
    const d=new Float32Array(3*16*16).fill(0.5); const r=await O.runModel('swin2sr',{pixel_values:{type:'float32',data:d,dims:[1,3,16,16]}});
    return {thrown, ep:O.onnxStats.ep, dims:r.reconstruction.dims, stored:JSON.parse(localStorage.getItem('mink.ortEp')||'null')}; })()`);
  ok(F.thrown === 1 && F.ep === 'wasm' && F.dims.join() === '1,3,32,32', 'GPU lỗi khi chạy → tự chuyển CPU và vẫn ra kết quả ' + JSON.stringify({ ep: F.ep, dims: F.dims }));
  ok(F.stored && F.stored.ep === 'wasm' && /lỗi/.test(F.stored.error || ''), 'đã nhớ không dùng GPU: ' + JSON.stringify(F.stored));
  await b.close();
  // (4) không có WebGPU
  ({ b, pg, errs } = await page(() => { Object.defineProperty(navigator, 'gpu', { value: undefined }); localStorage.setItem('mink.prefs', JSON.stringify({ aiEngine: 'gpu' })); }));
  const N = await pg.evaluate(tile(16));
  ok(N.ep === 'wasm' && !N.gpu, 'không có navigator.gpu → CPU, không lỗi'); await b.close();
  // (5) tự động với GPU “thật” nhưng quá chậm (giả danh adapter, thực chạy bằng SwiftShader ≈ 100× chậm hơn CPU): lượt đo quá hạn → CPU, nhớ kết quả
  ({ b, pg, errs } = await page(() => {
    const real = navigator.gpu.requestAdapter.bind(navigator.gpu);
    navigator.gpu.requestAdapter = async (o) => { const a = await real(o); return a && new Proxy(a, { get: (t, k) => (k === 'info' ? { vendor: 'nvidia', architecture: 'ampere', device: 'rtx-giả', description: '' } : k === 'isFallbackAdapter' ? false : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }); };
  }));
  const t0 = Date.now(); const S = await pg.evaluate(tile(16));
  ok(S.gpu && !S.gpu.soft && S.ep === 'wasm' && /quá chậm/.test(S.tune?.reason || ''), 'GPU “thật” quá chậm → đo quá hạn, dùng CPU (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s) ' + JSON.stringify(S.tune));
  ok(JSON.parse(S.stored || 'null')?.ep === 'wasm', 'kết quả đo được nhớ'); await b.close();
  process.exit(bad ? 1 : 0);
})();
