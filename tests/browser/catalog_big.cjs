// Kho lớn (~1100 hiệu ứng, ~340 chuyển cảnh, ~390 bộ lọc): tab mở nhanh, đếm ô từng nhóm, tìm kiếm, chỉ dựng ảnh thu nhỏ khi cuộn tới, người dùng cũ tự nhận gói mới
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
 const open=async(tab)=>{ const t0=Date.now(); await pg.evaluate((t)=>document.querySelector(`#sidetabs button[data-tab=${t}]`).click(),tab); await pg.waitForSelector('.cat-results .tile',{timeout:20000}); return Date.now()-t0; };
 const cat=(name)=>pg.evaluate((n)=>{ const b=[...document.querySelectorAll('.catbtn')].find(x=>x.textContent===n); b?.click(); return !!b; },name);
 const count=()=>pg.evaluate(()=>document.querySelectorAll('.cat-results .tile').length);
 const cats=()=>pg.evaluate(()=>[...document.querySelectorAll('.catbtn')].map(x=>x.textContent));
 for (const [tab,label] of [['effects','fx'],['transitions','tr'],['filters','flt']]) {
   out[label]={ openMs: await open(tab) }; await cat('Tất cả'); await pg.waitForTimeout(300);
   out[label].all=await count(); out[label].cats=await cats();
   out[label].thumbDom=await pg.evaluate(()=>document.querySelectorAll('.cat-results canvas, .cat-results img').length);
   // kích thước từng nhóm
   out[label].perCat={}; for (const c of out[label].cats.slice(0,40)) { if (/★|🕘|Tất cả/.test(c)) continue; await cat(c); out[label].perCat[c]=await count(); }
 }
 // tìm kiếm
 await open('effects'); await cat('Tất cả');
 const s=await pg.evaluate(()=>{ const i=document.querySelector('.cat-search input, input[type=search], .catsearch input'); return !!i; }); out.hasSearch=s;
 if (s) { await pg.evaluate(()=>{ const i=document.querySelector('.cat-search input, input[type=search], .catsearch input'); i.value='tim'; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(300); out.searchTim=await count(); }
 // cuộn tới cuối danh sách “Tất cả”: không lỗi
 await pg.evaluate(()=>{ const i=document.querySelector('.cat-search input, input[type=search], .catsearch input'); if(i){ i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); } }); await pg.waitForTimeout(300);
 const t0=Date.now(); await pg.evaluate(async()=>{ const el=document.querySelector('.cat-results'); const sc=el.closest('.panel-body')||el; for(let i=0;i<30;i++){ el.scrollTop=el.scrollHeight*(i/30); sc.scrollTop=sc.scrollHeight*(i/30); await new Promise(r=>setTimeout(r,60)); } }); out.scrollMs=Date.now()-t0;
 out.thumbsBuilt=await pg.evaluate(()=>document.querySelectorAll('.cat-results .tile canvas, .cat-results .tile img').length);
 // người dùng cũ: danh sách bật chỉ có 8 gói cũ, đã tắt một gói → vào bản mới: gói mới bật, gói đã tắt vẫn tắt
 await pg.evaluate(async()=>{ const { dbPut }=await import('/js/core/db.js'); await dbPut('kv','store:enabled',['glitchretro','lightart','overlays','transpack','filterpack']); const { dbDel }=await import('/js/core/db.js'); await dbDel('kv','store:seen'); });
 await pg.reload(); await pg.waitForTimeout(2500);
 out.legacy=await pg.evaluate(async()=>{ const { packs }=await import('/js/store/store.js'); const on=[...packs.values()].filter(p=>p.enabled).map(p=>p.meta.id); return { on:on.length, disabledStay:['warpmotion','particles','framescolor'].every(id=>!packs.get(id).enabled), newOn:['neonlight','transmore','filterpack2'].every(id=>packs.get(id).enabled) }; });
 out.errs=errs; console.log(JSON.stringify(out,null,1)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
