// Cài đặt chung: mở hộp thoại, đổi giá trị, kiểm tra áp dụng (thời lượng ảnh, tỉ lệ dự án mới), còn sau khi tải lại.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const out={};
 await pg.click('#btnGlobal'); await pg.waitForTimeout(300);
 out.rows=await pg.evaluate(()=>[...document.querySelectorAll('#dlg .row label:first-child')].map(l=>l.textContent));
 const num=pg.locator('#dlg input[type=number]').first(); await num.fill('7'); await num.dispatchEvent('change');
 await pg.locator('#dlg select').nth(0).selectOption('9:16'); await pg.locator('#dlg select').nth(2).selectOption('0.75');
 await pg.locator('#dlg input[type=checkbox]').nth(0).uncheck();
 await pg.click('#dlg button:has-text("Xong")'); await pg.waitForTimeout(200);
 out.stored=await pg.evaluate(()=>JSON.parse(localStorage.getItem('mink.prefs')));
 // ảnh mới có thời lượng 7s
 out.imgDur=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const c=document.createElement('canvas'); c.width=64;c.height=64; const blob=await new Promise(r=>c.toBlob(r,'image/png')); const m=await L.addMedia(blob,{type:'image',name:'x'}); const cl=A.addMediaClip(m.id,{noCommit:true}); return cl.duration; });
 pg.once('dialog',d=>d.accept()); await pg.click('#btnNew'); await pg.waitForTimeout(800);
 out.newProject=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return [S.state.project.width,S.state.project.height]; });
 await pg.reload(); await pg.waitForTimeout(2000);
 out.afterReload=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return { snap:S.state.snap, q:S.state.previewQuality, qsel:document.querySelector('#qualitySel').value, tSnap:document.querySelector('#tSnap').classList.contains('on') }; });
 console.log(JSON.stringify({...out,errs}));
 const ok=(c,m)=>console.log((c?'OK ':'FAIL ')+m); const J=JSON.stringify;
 ok(out.rows.includes('Tốc độ khung')&&out.rows.includes('Bộ nhớ ứng dụng'),'hộp Cài đặt chung đủ mục');
 ok(out.stored.imageDur===7&&out.stored.newAspect==='9:16'&&out.stored.quality===0.75&&out.stored.snap===false,'lưu cài đặt vào localStorage');
 ok(out.imgDur===7,'ảnh mới dài 7 s theo cài đặt');
 ok(J(out.newProject)==='[1080,1920]','dự án mới theo tỉ lệ 9:16');
 ok(out.afterReload.snap===false&&out.afterReload.q===0.75&&out.afterReload.qsel==='0.75'&&!out.afterReload.tSnap,'tải lại vẫn giữ cài đặt');
 await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
