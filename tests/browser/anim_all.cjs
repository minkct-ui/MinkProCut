// Mọi ô hiệu ứng (Hiệu ứng, Chuyển cảnh, Bộ lọc, mẫu chữ, hiệu ứng chữ, hoạt ảnh chữ, hoạt ảnh clip) đều có ảnh ĐỘNG; "Tải tất cả" dựng sẵn và lưu; tải lại trang thì hiện ngay.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false; document.documentElement.dataset.eco='0'; });
 const out={};
 const check=async(name,fn)=>{ await pg.evaluate(fn); await pg.waitForFunction(()=>{const a=document.querySelectorAll('.thumbtile .th').length,r=document.querySelectorAll('.thumbtile .th.ready').length; return a>0 && r>=Math.min(a,6);},null,{timeout:60000}).catch(()=>{});
   out[name]=await pg.evaluate(()=>{ const t=[...document.querySelectorAll('.thumbtile .th.ready')]; return {tiles:document.querySelectorAll('.thumbtile').length, ready:t.length, animated:t.filter(x=>getComputedStyle(x).animationName==='thumbstrip').length, plainTiles:document.querySelectorAll('#panel .tile:not(.thumbtile)').length}; }); };
  await check('effects',()=>document.querySelector('#sidetabs button[data-tab=effects]').click()); await check('transitions',()=>document.querySelector('#sidetabs button[data-tab=transitions]').click()); await check('filters',()=>document.querySelector('#sidetabs button[data-tab=filters]').click()); await check('text_style',()=>document.querySelector('#sidetabs button[data-tab=text]').click());
 await check('sticker',()=>{ document.querySelector('#sidetabs button[data-tab=sticker]').click(); setTimeout(()=>document.querySelector('.thumbtile.stk')?.scrollIntoView({block:'center'}),300); });
 await check('text_fx',()=>{ document.querySelector('#sidetabs button[data-tab=text]').click(); [...document.querySelectorAll('#panel .seg button')].find(b=>b.textContent==='Hiệu ứng').click(); });
 await check('text_anim',()=>{ [...document.querySelectorAll('#panel .seg button')].find(b=>b.textContent==='Hoạt ảnh').click(); });
 // hoạt ảnh clip trong Inspector: tạo clip ảnh rồi mở tab hoạt ảnh
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js'); const c=document.createElement('canvas'); c.width=640;c.height=360; c.getContext('2d').fillRect(0,0,640,360);
   const blob=await new Promise(r=>c.toBlob(r,'image/png')); const m=await L.addMedia(blob,{type:'image',name:'a.png'}); const cl=A.addMediaClip(m.id,{}); S.select([cl.id]); });
 await pg.waitForTimeout(500);
 await check('clip_anim',()=>{ const bt=[...document.querySelectorAll('#inspector .insp-tabs button')].find(b=>/Hoạt ảnh/.test(b.textContent)); bt&&bt.click(); });
 // Tải tất cả
 await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=effects]').click()); await pg.waitForTimeout(500);
 await pg.evaluate(()=>[...document.querySelectorAll('.cat-sample button')].find(b=>b.textContent==='🛒').click()); await pg.waitForTimeout(800);
 await pg.evaluate(()=>[...document.querySelectorAll('#dlg .dlg-foot button')].find(b=>b.textContent.includes('Tải tất cả')).click());
 await pg.waitForFunction(()=>/Đã tải tất cả/.test(document.querySelector('#dlg .dlg-foot')?.textContent||''),null,{timeout:150000}).catch(()=>{});
 out.allStatus=await pg.evaluate(()=>document.querySelector('#dlg .dlg-foot .small')?.textContent);
 out.cached=await pg.evaluate(async()=>{ const { dbKeys }=await import('/js/core/db.js'); return (await dbKeys('kv')).filter(k=>String(k).startsWith('th:')).length; });
 // tải lại: ô phải hiện ngay từ bộ nhớ đệm
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
 const t0=Date.now(); await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=effects]').click());
 await pg.waitForFunction(()=>document.querySelectorAll('.thumbtile .th.ready').length>=6,null,{timeout:20000}).catch(()=>{}); out.reloadReadyMs=Date.now()-t0;
 console.log(JSON.stringify({...out,errs},null,1)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
