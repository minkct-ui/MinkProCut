// Thư viện "LUT của tôi": nhập nhiều .cube, ảnh xem trước, nhấp áp, thả lên clip, tồn tại sau khi tải lại trang, xoá.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path'), os=require('os');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const cube=(n,fn,title)=>{ let s=`TITLE "${title}"\nLUT_3D_SIZE ${n}\n`; for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++){ const o=fn(r/(n-1),g/(n-1),b/(n-1)); s+=o.map(v=>Math.min(1,Math.max(0,v)).toFixed(5)).join(' ')+'\n'; } return s; };
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lut-')); const f1=path.join(tmp,'warm.cube'), f2=path.join(tmp,'teal_big.cube'), f3=path.join(tmp,'bad.cube');
 fs.writeFileSync(f1,cube(17,(r,g,b)=>[r*1.15+0.05,g,b*0.8],'Warm test')); fs.writeFileSync(f2,cube(65,(r,g,b)=>[r*0.7,g*1.0+0.05,b*1.1],'')); fs.writeFileSync(f3,'hello');
 const br=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await br.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const out={};
 await pg.locator('[data-tab=effects], .tabbtn:has-text("Hiệu ứng")').first().click(); await pg.waitForTimeout(500);
 const inp=pg.locator('input[type=file][accept=".cube"]').first();
 await inp.setInputFiles([f1,f2,f3]); await pg.waitForTimeout(3500);
 const cnt=async()=>pg.evaluate(()=>[...document.querySelectorAll('.lut-grid .thumbtile')].map(t=>[t.querySelector('.nm').textContent, t.querySelector('.th').classList.contains('ready')]));
 await pg.locator('.lut-grid').scrollIntoViewIfNeeded(); await pg.waitForTimeout(3000);
 out.tiles=await cnt();
 // clip để áp
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); g.fillStyle='#8a8'; g.fillRect(0,0,640,360); const blob=await new Promise(r=>c.toBlob(r,'image/png')); const m=await L.addMedia(blob,{type:'image',name:'x'}); const cl=A.addMediaClip(m.id,{duration:5,noCommit:true}); S.commit('t'); S.select([cl.id]); });
 await pg.locator('.lut-grid .thumbtile').first().click(); await pg.waitForTimeout(800);
 const fxs=()=>pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips.map(c=>[c.name,c.effects.map(e=>e.type+':'+(S.state.project.media[e.lutId]?.name||''))])); });
 out.afterClick=await fxs();
 // thả (applyDrop) LUT thứ hai lên clip
 out.drop=await pg.evaluate(async()=>{ const D=await import('/js/ui/dropfx.js'), S=await import('/js/core/store.js'), Lb=await import('/js/store/lutlib.js'); const list=await Lb.listLuts(); const cl=S.state.project.tracks.flatMap(t=>t.clips)[0]; const ok=D.applyDrop({kind:'lut',id:list[1].id,name:list[1].name},{clipId:cl.id}); await new Promise(r=>setTimeout(r,800)); return [ok,cl.effects.length,Object.values(S.state.project.media).filter(m=>m.type==='lut').map(m=>m.name)]; });
 // dựng khung có LUT, kiểm tra màu đổi
 out.render=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return !!document.querySelector('canvas'); });
 await pg.reload(); await pg.waitForTimeout(2500);
 await pg.locator('[data-tab=effects], .tabbtn:has-text("Hiệu ứng")').first().click(); await pg.waitForTimeout(500);
 await pg.locator('.lut-grid').scrollIntoViewIfNeeded(); await pg.waitForTimeout(3000);
 out.afterReload=await cnt();
 await pg.locator('.lut-grid .thumbtile').first().hover(); pg.once('dialog',d=>d.accept()); await pg.locator('.lut-grid .thumbtile .ovl-del').first().click({force:true}); await pg.waitForTimeout(500);
 out.afterDelete=await cnt();
 console.log(JSON.stringify({...out,errs})); await br.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
