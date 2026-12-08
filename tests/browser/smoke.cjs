const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.wasm':'application/wasm'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200)); }); pg.on('pageerror',e=>errs.push('PAGEERR '+String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 await pg.click('#btnTemplates'); await pg.waitForTimeout(500); const dlgTxt=await pg.evaluate(()=>document.getElementById('dlg').innerText.slice(0,120)); await pg.keyboard.press('Escape');
 // mở tab Chữ rồi Nhãn dán để dựng panel mới
 const tabs=await pg.evaluate(()=>[...document.querySelectorAll('#sidetabs button')].map(b=>b.textContent.trim()));
 for (const t of ['Nhãn dán','Văn bản']) { await pg.evaluate((t)=>[...document.querySelectorAll('#sidetabs button')].find(b=>b.textContent.includes(t))?.click(),t); await pg.waitForTimeout(400); }
 const panelTxt=await pg.evaluate(()=>document.body.innerText.includes('Dịch phụ đề'));
 await pg.evaluate(()=>[...document.querySelectorAll('#sidetabs button')].find(b=>b.textContent.includes('Nhãn dán'))?.click()); await pg.waitForTimeout(400);
 const shapes=await pg.evaluate(()=>document.querySelectorAll('svg path').length);
 console.log(JSON.stringify({dlgTxt,tabs,panelTxt,shapes,errs})); await pg.screenshot({path:require('os').tmpdir()+'/minkprocut-smoke.png'}); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
