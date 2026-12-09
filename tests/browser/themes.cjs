// Chủ đề giao diện: áp từng chủ đề, đo tương phản chữ (WCAG) trên nền thật của bảng, chụp ảnh (SHOTS=thư-mục để lưu).
// Kỳ vọng: không lỗi trang; chữ chính ≥ 4.5:1, chữ mờ ≥ 3:1, chữ trên nút chính ≥ 3:1 (chữ đậm cỡ lớn), mọi chủ đề đổi được và khôi phục.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 860 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
  const keys = await pg.evaluate(async () => Object.keys((await import('/js/ui/theme.js')).THEMES));
  const lumOf = `const lum=(c)=>{const f=(x)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);};
    const rgb=(s)=>{const m=s.match(/[\\d.]+/g).map(Number);return m;};
    const over=(fg,bg)=>{const a=fg[3]??1;return [0,1,2].map(i=>fg[i]*a+bg[i]*(1-a));};
    const cr=(a,b)=>{const x=lum(a)+.05,y=lum(b)+.05;return x>y?x/y:y/x;};`;
  const out = []; let bad = 0;
  for (const k of keys) {
    const r = await pg.evaluate(async ([k, lumOf]) => {
      const T = await import('/js/ui/theme.js'); T.setAppearance({ theme: k, accent: null, radius: null });
      await new Promise((r) => setTimeout(r, 120));
      eval(lumOf.replace(/const /g, 'var '));
      const cs = getComputedStyle(document.documentElement);
      const base = rgb(getComputedStyle(document.body).backgroundColor || 'rgb(0,0,0)');
      const bgv = (n) => { const c = rgb(cs.getPropertyValue('--' + n).trim().startsWith('#') ? hexToRgb(cs.getPropertyValue('--' + n).trim()) : cs.getPropertyValue('--' + n).trim()); return c; };
      function hexToRgb(h) { h = h.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16); return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`; }
      const flat = (n, under) => { const c = bgv(n); return over(c.length === 3 ? [...c, 1] : c, under); };
      const bg = flat('bg', [255, 255, 255]); const panel = flat('panel', bg); const panel2 = flat('panel2', panel);
      const text = bgv('text'), dim = bgv('dim'); const acc = bgv('accent');
      const btn = document.querySelector('.btn.primary'); const bc = btn ? rgb(getComputedStyle(btn).color) : null;
      const grad = btn ? getComputedStyle(btn).backgroundImage : '';
      const stops = (grad.match(/rgba?\([^)]+\)/g) || []).map(rgb);
      const btnBg = stops.length ? stops[0] : acc;
      return { k, text: +cr(text, panel).toFixed(2), dim: +cr(dim, panel).toFixed(2), dim2: +cr(dim, panel2).toFixed(2), btn: bc ? +cr(bc, btnBg.slice(0, 3)).toFixed(2) : null, btnBg2: stops.length > 1 ? +cr(bc, stops[stops.length - 1].slice(0, 3)).toFixed(2) : null, theme: document.documentElement.dataset.theme };
    }, [k, lumOf]);
    const fails = []; if (r.text < 4.5) fails.push('text'); if (r.dim < 3) fails.push('dim'); if (r.btn != null && r.btn < 3) fails.push('btn'); if (r.btnBg2 != null && r.btnBg2 < 2.2) fails.push('btn2');
    if (r.theme !== k) fails.push('apply'); if (fails.length) bad++;
    out.push({ ...r, fails: fails.join(',') });
    if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(process.env.SHOTS, k + '.png') }); }
  }
  await pg.evaluate(async () => { (await import('/js/ui/theme.js')).setAppearance({ theme: 'dark' }); localStorage.removeItem('mink-appearance'); });
  console.table(out);
  console.log(JSON.stringify({ themes: keys.length, bad, errs }));
  await b.close();
  if (errs.length || bad) { console.log('FAIL'); process.exit(1); }
  console.log('OK themes', keys.length);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });
