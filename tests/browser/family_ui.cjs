// Gộp biến thể: mỗi họ một ô + nút “▾ +N”; mở ra thấy biến thể; tìm kiếm hiện phẳng; nhóm “Phổ biến” không gộp; chụp ảnh màn hình
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 const out={};
 const tiles=()=>pg.evaluate(()=>document.querySelectorAll('.cat-results .grid > .tile').length);
 const cat=(n)=>pg.evaluate((n)=>{ const b=[...document.querySelectorAll('.catbtn')].find(x=>x.textContent===n); b?.click(); return !!b; },n);
 for (const [tab,label] of [['effects','fx'],['transitions','tr']]) {
   await pg.evaluate((t)=>document.querySelector(`#sidetabs button[data-tab=${t}]`).click(),tab); await pg.waitForSelector('.cat-results .tile',{timeout:20000});
   await cat('Tất cả'); await pg.waitForTimeout(300);
   const o={}; o.tilesAll=await tiles(); o.badges=await pg.evaluate(()=>document.querySelectorAll('.famb').length);
   o.heads=await pg.evaluate(()=>[...document.querySelectorAll('.cat-results h4')].map(h=>h.textContent).slice(0,40));
   // nhóm ảo không gộp
   await cat('Phổ biến'); o.popularBadges=await pg.evaluate(()=>document.querySelectorAll('.famb').length); o.popularTiles=await tiles();
   // mở một họ
   await cat('Tất cả'); const before=await tiles();
   await pg.evaluate(()=>document.querySelector('.famb')?.click()); await pg.waitForTimeout(200);
   o.afterOpen=await tiles(); o.subOpen=await pg.evaluate(()=>!!document.querySelector('.famsub')); o.sub=await pg.evaluate(()=>document.querySelector('.famsub-h')?.textContent);
   o.grewBy=o.afterOpen-before;
   await pg.evaluate(()=>document.querySelector('.famsub-h .btn')?.click()); await pg.waitForTimeout(150); o.afterClose=await tiles();
   // tìm kiếm: phẳng, không nút gộp
   await pg.evaluate(()=>{ const i=document.querySelector('.cat-search'); i.value='neon'; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(300);
   o.searchTiles=await tiles(); o.searchBadges=await pg.evaluate(()=>document.querySelectorAll('.famb').length);
   await pg.evaluate(()=>{ const i=document.querySelector('.cat-search'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(200);
   if (label==='fx') { await cat('Màu sắc'); await pg.waitForTimeout(500); await pg.evaluate(()=>{ const bs=[...document.querySelectorAll('.famb')]; bs[2]?.click(); }); await pg.waitForTimeout(400); await pg.evaluate(()=>document.querySelector('.famsub')?.scrollIntoView({block:'center'})); await pg.waitForTimeout(1500);
     await pg.screenshot({path:process.env.SHOT||'/tmp/fam.png'}); }
   out[label]=o;
 }
 out.errs=errs; console.log(JSON.stringify(out,null,1)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
