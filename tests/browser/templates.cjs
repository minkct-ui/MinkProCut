// Mẫu dựng sẵn: trang chủ hiện lưới mẫu có ảnh động; bấm một mẫu → dự án mới đúng khung hình, có chữ / nhãn dán / hiệu ứng / nền; khung hình dựng được (không trống).
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/'); await pg.waitForTimeout(2500);
 await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false; document.documentElement.dataset.eco='0'; });
 const out={};
 await pg.waitForFunction(()=>document.querySelectorAll('.tplcard .th.ready').length>=8,null,{timeout:90000}).catch(()=>{});
 out.cards=await pg.evaluate(()=>({n:document.querySelectorAll('.tplcard').length, ready:document.querySelectorAll('.tplcard .th.ready').length, animated:[...document.querySelectorAll('.tplcard .th.ready')].filter(x=>getComputedStyle(x).animationName==='thumbstrip').length}));
 const names=await pg.evaluate(()=>[...document.querySelectorAll('.tplcard b')].map(x=>x.textContent));
 out.created=[];
 for (const nm of names) {
   if (!(await pg.$('#home'))) await pg.evaluate(async()=>{ (await import('/js/ui/home.js')).openHome(); }); await pg.waitForTimeout(600);
   await pg.evaluate((nm)=>[...document.querySelectorAll('.tplcard')].find(c=>c.querySelector('b').textContent===nm).click(),nm); await pg.waitForTimeout(1200);
   const r=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); const p=S.state.project; const all=p.tracks.flatMap(t=>t.clips.map(c=>({...c,tn:t.name})));
     S.state.time=2.0; (await import('/js/core/store.js')).bus.emit('time'); await new Promise(r=>setTimeout(r,500));
     const cv=document.getElementById('preview'); const g=document.createElement('canvas'); g.width=64;g.height=36; const x=g.getContext('2d'); x.drawImage(cv,0,0,64,36); const d=x.getImageData(0,0,64,36).data; let lum=0,mn=255,mx=0; for(let i=0;i<d.length;i+=4){const l=(d[i]+d[i+1]+d[i+2])/3; lum+=l; mn=Math.min(mn,l); mx=Math.max(mx,l);} 
     return {name:p.name, wh:p.width+'x'+p.height, tracks:p.tracks.map(t=>t.name), texts:all.filter(c=>c.type==='text').length, fx:all.filter(c=>c.type==='adjust').length, bg:all.filter(c=>c.tn==='Nền').length, media:Object.keys(p.media).length, lum:Math.round(lum/(d.length/4)), range:Math.round(mx-mn)}; });
   out.created.push(r);
 }
 console.log(JSON.stringify({...out,errs},null,1)); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
