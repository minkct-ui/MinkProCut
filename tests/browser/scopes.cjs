const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
// Kỳ vọng (tự đối chiếu ở cuối): vòng kiểu histo → wave → parade → vector; parade với clip đỏ thuần: kênh R sáng ở hàng trên cùng, G và B ở hàng dưới cùng.
// Kỳ vọng cũ: clip đỏ thuần → waveform có điểm ở hàng ≈ 86 (độ sáng 21 %), vectorscope có điểm gần (117,5) (hướng đỏ), vùng trống (150,75) = 0, nhãn đổi theo kiểu
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 await pg.evaluate(async()=>{ const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), L=await import('/js/media/library.js');
   const meta=await L.createColorMedia(['#ff0000'],'r',320,180); const p=S.state.project; const c=M.createClip('image',{mediaId:meta.id,duration:3}); c.start=0; c.fit='fill'; p.tracks[0].clips.push(c); S.commit('s'); });
 await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false; });
 await pg.click('#btnScopes'); await pg.waitForTimeout(600);
 const label=()=>pg.evaluate(()=>document.querySelector('#scopes .scope-label').textContent);
 const alphaAt=(x,y)=>pg.evaluate(([x,y])=>{ const g=document.getElementById('histo').getContext('2d'); const d=g.getImageData(x-2,y-2,5,5).data; let m=0; for(let i=3;i<d.length;i+=4) m=Math.max(m,d[i]); return m; },[x,y]);

 const rectA=(x,y,w,h)=>pg.evaluate(([x,y,w,h])=>{ const g=document.getElementById('histo').getContext('2d'); const d=g.getImageData(x,y,w,h).data; let m=0; for(let i=3;i<d.length;i+=4) m=Math.max(m,d[i]); return m; },[x,y,w,h]); // tránh vạch lưới (hàng 5, 30, 55, 80, 105)
 const out={mode0:await label()};
 await pg.click('#histo'); await pg.waitForTimeout(400); out.mode1=await label(); out.waveRow86=await alphaAt(128,86); out.waveRow20=await alphaAt(128,20);
 await pg.click('#histo'); await pg.waitForTimeout(400); out.modeP=await label();
 out.parR_top=await rectA(30,0,25,3); out.parG_top=await rectA(115,0,25,3); out.parB_top=await rectA(200,0,25,3);
 out.parR_bot=await rectA(30,107,25,3); out.parG_bot=await rectA(115,107,25,3); out.parB_bot=await rectA(200,107,25,3);
 await pg.click('#histo'); await pg.waitForTimeout(400); out.mode2=await label(); out.vecRed=await alphaAt(117,5); out.vecEmptySpot=await alphaAt(150,75);
 const bad=[]; const chk=(c,m)=>{ if(!c) bad.push(m); };
 chk(/waveform/i.test(out.mode1),'mode1 waveform'); chk(/parade/i.test(out.modeP),'mode parade'); chk(/vectorscope/i.test(out.mode2),'mode vector');
 chk(out.parR_top>100,'R top'); chk(out.parG_top===0,'G top trống'); chk(out.parB_top===0,'B top trống');
 chk(out.parR_bot===0,'R bottom trống'); chk(out.parG_bot>100,'G bottom'); chk(out.parB_bot>100,'B bottom');
 chk(out.waveRow86>100,'waveform hàng 86'); chk(out.vecRed>100,'vectorscope đỏ'); chk(out.vecEmptySpot===0,'vectorscope vùng trống'); chk(errs.length===0,'lỗi trang');
 console.log(JSON.stringify({...out,errs})); console.log(bad.length?'FAIL scopes: '+bad.join('; '):'OK scopes '+Object.keys(out).length+' kiểm tra'); await b.close(); if(bad.length) process.exit(1);
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
