// Hướng dẫn nhanh: mở từ Trợ giúp, đi hết các bước (vùng sáng nằm trong màn hình), phím →/←/Esc, ghi nhớ đã xem.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 await pg.click('#btnHelp'); await pg.waitForTimeout(300); await pg.click('button:has-text("Hướng dẫn nhanh")'); await pg.waitForTimeout(400);
 const steps=[];
 for(let i=0;i<9;i++){ if(i===5) await pg.screenshot({path:'/tmp/tour5.png'}); steps.push(await pg.evaluate(()=>{ const h=document.querySelector('.tour-hole'), c=document.querySelector('.tour-card'); const r=c.getBoundingClientRect(), q=h.getBoundingClientRect(); return { title:c.querySelector('.tour-title').textContent.slice(0,30), card:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)], inView:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight, hole:h.style.display!=='none'?[Math.round(q.width),Math.round(q.height)]:null, overlap:!(r.right<q.left||r.left>q.right||r.bottom<q.top||r.top>q.bottom) && h.style.display!=='none' }; })); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(150); }
 const gone=await pg.evaluate(()=>!document.querySelector('.tour-card')), flag=await pg.evaluate(()=>localStorage.getItem('mink:tour'));
 await pg.screenshot({path:'/tmp/tour_end.png'});
 console.log(JSON.stringify({steps,gone,flag,errs},null,0)); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
