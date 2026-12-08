// Video / ảnh phủ của người dùng: nhập (ảnh + webm tạo tại chỗ), hiện trong tab Hiệu ứng, nhấp / kéo thả → clip trên cùng, hoà trộn Screen, tắt tiếng; gói “Lớp phủ” có trong danh mục.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path'), os=require('os');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 // tạo file thử: png nền đen chấm sáng + webm 1 giây
 const files=await pg.evaluate(async()=>{
   const c=document.createElement('canvas'); c.width=320;c.height=180; const g=c.getContext('2d'); g.fillStyle='#000'; g.fillRect(0,0,320,180); g.fillStyle='#ffd27a'; g.beginPath(); g.arc(160,90,40,0,7); g.fill();
   const png=await new Promise(r=>c.toBlob(r,'image/png'));
   const stream=c.captureStream(15); const rec=new MediaRecorder(stream,{mimeType:'video/webm'}); const chunks=[]; rec.ondataavailable=e=>chunks.push(e.data); rec.start();
   for(let i=0;i<15;i++){ g.fillStyle='#000'; g.fillRect(0,0,320,180); g.fillStyle='#ff6a3c'; g.beginPath(); g.arc(20+i*18,90,22,0,7); g.fill(); await new Promise(r=>setTimeout(r,70)); }
   await new Promise(r=>{ rec.onstop=r; rec.stop(); });
   const toB64=async(b)=>{ const a=new Uint8Array(await b.arrayBuffer()); let s=''; for(const x of a) s+=String.fromCharCode(x); return btoa(s); };
   return {png:await toB64(png), webm:await toB64(new Blob(chunks,{type:'video/webm'}))}; });
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ovl-')); fs.writeFileSync(path.join(dir,'leak.png'),Buffer.from(files.png,'base64')); fs.writeFileSync(path.join(dir,'sparks.webm'),Buffer.from(files.webm,'base64'));
 await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false; });
 await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=effects]').click()); await pg.waitForTimeout(800);
 const out={};
 out.cats=await pg.evaluate(()=>[...document.querySelectorAll('.catbtn')].map(b=>b.textContent));
 await pg.setInputFiles('#panel input[type=file][accept="video/*,image/*"]',[path.join(dir,'leak.png'),path.join(dir,'sparks.webm')]); await pg.waitForTimeout(2500);
 out.tiles=await pg.evaluate(()=>[...document.querySelectorAll('.tile.ovl .nm')].map(x=>x.textContent));
 await pg.click('.tile.ovl >> nth=0'); await pg.waitForTimeout(800);
 const st=()=>pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); const all=S.state.project.tracks.flatMap((t,i)=>t.clips.map(c=>({i,type:c.type,blend:c.blend,fit:c.fit,muted:c.muted,start:Math.round(c.start*10)/10,name:c.name}))); return all; });
 out.afterClick=await st();
 // kéo thả ô thứ hai lên vùng timeline
 const box=await pg.locator('.tl-row').first().boundingBox();
 await pg.dragAndDrop('.tile.ovl >> nth=1', '.tl-row >> nth=0', { targetPosition:{x:420,y:12} }); await pg.waitForTimeout(1200);
 out.afterDrop=await st();
 // tải lại: danh sách còn (IndexedDB)
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500); await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=effects]').click()); await pg.waitForTimeout(1200);
 out.persisted=await pg.evaluate(()=>document.querySelectorAll('.tile.ovl').length);
 console.log(JSON.stringify({...out,errs},null,1)); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,700)); process.exit(1)});
