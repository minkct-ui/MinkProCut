// Thao tác kiểu CapCut: Q/W cắt trái/phải đầu phát (dồn khít trên track chính), Ctrl+C rồi Ctrl+Alt+V dán thuộc tính, trục xem trước (rê chuột không đổi đầu phát thật).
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
 const ids=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const mk=async(col)=>{ const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); g.fillStyle=col; g.fillRect(0,0,640,360); const blob=await new Promise(r=>c.toBlob(r,'image/png')); return L.addMedia(blob,{type:'image',name:col}); };
   const a=await mk('#c33'), b=await mk('#3c3'); const c1=A.addMediaClip(a.id,{duration:6,noCommit:true}); const c2=A.addMediaClip(b.id,{duration:4,noCommit:true}); S.commit('t'); return [c1.id,c2.id]; });
 const st=()=>pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips.map(c=>[c.name,+c.start.toFixed(2),+c.duration.toFixed(2),c.effects.length,c.filter.id])); });
 out.start=await st();
 await pg.evaluate(async(id)=>{ const S=await import('/js/core/store.js'); S.select([id]); S.state.time=2; },ids[0]); await pg.waitForTimeout(200);
 await pg.keyboard.press('q'); await pg.waitForTimeout(300); out.afterQ=await st();   // bỏ 0-2s clip 1 → còn 4s, clip 2 lùi về 4
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.time=3; }); await pg.keyboard.press('w'); await pg.waitForTimeout(300); out.afterW=await st();
 // dán thuộc tính
 await pg.evaluate(async(ids)=>{ const S=await import('/js/core/store.js'); const all=S.state.project.tracks.flatMap(t=>t.clips); const [a,b]=[all.find(c=>c.name==='#c33'),all.find(c=>c.name==='#3c3')]; a.filter={id:'fuji',intensity:1}; a.effects.push({id:'x1',type:'glow',enabled:true,intensity:1,params:{}}); S.commit('x'); S.select([a.id]); },ids);
 await pg.keyboard.press('Control+c'); await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); const b=S.state.project.tracks.flatMap(t=>t.clips).find(c=>c.name==='#3c3'); S.select([b.id]); });
 await pg.keyboard.press('Control+Alt+v'); await pg.waitForTimeout(300); out.afterPasteAttr=await st();
 // skim
 const box=await pg.locator('.tl-row').first().boundingBox();
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.time=1; });
 await pg.mouse.move(box.x+400, box.y+20); await pg.mouse.move(box.x+520, box.y+20); await pg.waitForTimeout(400);
 out.skimming=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return { time:+S.state.time.toFixed(2), line:!!document.querySelector('.skim-line') }; });
 await pg.mouse.move(5,5); await pg.waitForTimeout(300);
 out.afterLeave=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return { time:+S.state.time.toFixed(2), line:!!document.querySelector('.skim-line') }; });
 console.log(JSON.stringify({...out,errs})); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
