const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
// Kỳ vọng: ảnh thu nhỏ thật hiện ra (ready > 0); kéo hiệu ứng lên clip → clip có hiệu ứng; kéo lên chỗ trống → lớp điều chỉnh;
// kéo chuyển cảnh lên clip → có transitionIn; kéo bộ lọc lên khung xem trước → clip có filter; kéo chữ → clip chữ
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1600,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200))); pg.on('console',m=>{ if(m.type()==='error') errs.push(m.text().slice(0,160)); });
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
 const clipId=await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false;
   const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const c=document.createElement('canvas'); c.width=1280;c.height=720; const g=c.getContext('2d'); const gr=g.createLinearGradient(0,0,1280,720); gr.addColorStop(0,'#ff7a59'); gr.addColorStop(1,'#3a7bd5'); g.fillStyle=gr; g.fillRect(0,0,1280,720);
   const blob=await new Promise(r=>c.toBlob(r,'image/png')); const m=await L.addMedia(blob,{type:'image',name:'mau.png'});
   const clip=A.addMediaClip(m.id,{}); S.select([clip.id]); return clip.id; });
 const tab=async(t)=>{ await pg.evaluate((t)=>[...document.querySelectorAll('#sidetabs button')].find(b=>b.textContent.includes(t))?.click(),t); await pg.waitForTimeout(2500); };
 const st=()=>pg.evaluate(async(id)=>{ const S=await import('/js/core/store.js'); const all=S.state.project.tracks.flatMap(t=>t.clips.map(c=>({...c,track:t.name}))); const c=all.find(x=>x.id===id); return {fx:c.effects.length, filter:c.filter.id, tr:c.transitionIn?.type, layers:all.filter(x=>x.type==='adjust').length, texts:all.filter(x=>x.type==='text').length, animIn:c.animIn?.type||null, textAnim:(all.find(x=>x.type==='text')||{}).animIn?.type||null, textStyle:JSON.stringify((all.find(x=>x.type==='text')||{}).style||{}).split('').reduce((a,ch)=>(a*31+ch.charCodeAt(0))|0,7)}; },clipId);
 const out={};
 await tab('Hiệu ứng');
 out.thumbs=await pg.evaluate(()=>({tiles:document.querySelectorAll('.thumbtile').length, ready:document.querySelectorAll('.thumbtile .th.ready').length}));
 await pg.screenshot({path:require('os').tmpdir()+'/minkprocut-fx.png'});
 const clipSel=`.clip[data-id="${clipId}"]`;
 await pg.dragAndDrop('.thumbtile >> nth=0', clipSel); await pg.waitForTimeout(300); out.afterDropClip=await st();
 const box=await pg.locator(clipSel).boundingBox();
 await pg.dragAndDrop('.thumbtile >> nth=1', '.tl-row.visual.main', { targetPosition:{x: box.x+box.width+300-(await pg.locator('.tl-row.visual.main').boundingBox()).x, y:20} }); await pg.waitForTimeout(300); out.afterDropLane=await st();
 await tab('Chuyển cảnh'); await pg.dragAndDrop('.thumbtile >> nth=2', clipSel); await pg.waitForTimeout(300); out.afterTransition=await st();
 await tab('Bộ lọc'); await pg.dragAndDrop('.thumbtile >> nth=3', '#stage'); await pg.waitForTimeout(300); out.afterFilterOnStage=await st();
 await tab('Văn bản'); await pg.dragAndDrop('.thumbtile >> nth=0', '.tl-row.visual.main', { targetPosition:{x: 400, y:20} }); await pg.waitForTimeout(300); out.afterText=await st();
 // hoạt ảnh chữ / hiệu ứng chữ: thả lên clip chữ vừa tạo
 const seg=async(t)=>{ await pg.evaluate((t)=>[...document.querySelectorAll('#panel .seg button')].find(b=>b.textContent===t)?.click(),t); await pg.waitForTimeout(2500); };
 const textSel='.clip:has(.clip-label), .clip'; const textId=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips).find(c=>c.type==='text')?.id; });
 const tsel=`.clip[data-id="${textId}"]`;
 await seg('Hoạt ảnh'); await pg.dragAndDrop('.thumbtile >> nth=1', tsel); await pg.waitForTimeout(300); out.afterTextAnim=await st();
 await seg('Hiệu ứng'); await pg.dragAndDrop('.thumbtile >> nth=1', tsel); await pg.waitForTimeout(300); out.afterTextFx=await st();
 // hoạt ảnh clip (Inspector): chọn clip hình rồi kéo ô hoạt ảnh vào chính clip đó
 await pg.evaluate(async(id)=>{ const S=await import('/js/core/store.js'); S.select([id]); },clipId); await pg.waitForTimeout(500);
 await pg.evaluate(()=>[...document.querySelectorAll('#inspector .insp-tabs button')].find(b=>/Hoạt ảnh/.test(b.textContent))?.click()); await pg.waitForTimeout(2500);
 await pg.dragAndDrop('#inspector .thumbtile >> nth=1', clipSel); await pg.waitForTimeout(300); out.afterClipAnim=await st();
 console.log(JSON.stringify({...out,errs})); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
