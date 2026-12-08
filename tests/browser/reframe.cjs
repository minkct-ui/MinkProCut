// Ổn định hình + Tự động đổi khung: (A) lõi thuần túy trên ảnh tổng hợp, (B) trên video webm thật quay từ canvas.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const A=await pg.evaluate(async()=>{
  const R=await import('/js/tools/reframe.js'); const out={};
  const W=320,H=180;
  const tex=(x,y)=>{ const v=128+50*Math.sin(x*0.11)+40*Math.sin(y*0.17+x*0.03)+25*Math.sin((x+y)*0.29)+20*Math.sin(x*0.53-y*0.41); return Math.max(0,Math.min(255,v)); };
  const frame=(ox,oy,blob)=>{ const d=new Uint8Array(W*H); for(let y=0;y<H;y++)for(let x=0;x<W;x++){ let v=tex(x-ox,y-oy); if(blob){ const dx=x-blob[0],dy=y-blob[1]; if(dx*dx+dy*dy<14*14) v=250; } d[y*W+x]=v; } return d; };
  const e1=R.estimateShift(frame(0,0),frame(3,-2),W,H); out.shift_3_m2=[+e1.mx.toFixed(2),+e1.my.toFixed(2),e1.n];
  const e2=R.estimateShift(frame(0,0),frame(-7,5),W,H); out.shift_m7_5=[+e2.mx.toFixed(2),+e2.my.toFixed(2),e2.n];
  const flat=new Uint8Array(W*H).fill(100); const e3=R.estimateShift(flat,flat,W,H); out.flat=[e3.mx,e3.my,e3.n];
  // đường rung: pan chậm + rung ngẫu nhiên
  let seed=7; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647-0.5; };
  const N=60, frames=[], truth=[]; for(let i=0;i<N;i++){ const pan=i*0.6, jx=Math.round(rnd()*10), jy=Math.round(rnd()*8); truth.push([pan+jx,jy]); frames.push({w:W,h:H,d:frame(Math.round(pan)+jx,jy),t:i/20}); }
  const comp=R.stabilizePath(frames,0.5); out.compN=comp.length; out.used=comp.used;
  const std=(a)=>{ const m=a.reduce((s,v)=>s+v,0)/a.length; return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/a.length); };
  const diff=(a)=>a.slice(1).map((v,i)=>v-a[i]);
  const rawY=truth.map(t=>t[1]), fixY=truth.map((t,i)=>t[1]+comp[i].y); out.jitterY_before=+std(diff(rawY)).toFixed(2); out.jitterY_after=+std(diff(fixY)).toFixed(2);
  const rawX=truth.map(t=>t[0]), fixX=truth.map((t,i)=>t[0]+comp[i].x); out.jitterX_before=+std(diff(rawX)).toFixed(2); out.jitterX_after=+std(diff(fixX)).toFixed(2);
  // chủ thể di chuyển từ trái sang phải trên nền phẳng có ít hoa văn
  const bf=[]; for(let i=0;i<40;i++){ bf.push({w:W,h:H,d:frame(0,0,[40+i*6,90]),t:i/12}); }
  const sj=R.subjectTrack(bf); out.subjU=[+sj[1].u.toFixed(2),+sj[20].u.toFixed(2),+sj[39].u.toFixed(2)];
  const cam=R.virtualCamera(sj.map(s=>s.u*1000),100,3); out.cam=[Math.round(cam[0]),Math.round(cam[20]),Math.round(cam[39])];
  return out; });
 const B=await pg.evaluate(async()=>{
  const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), Ac=await import('/js/core/actions.js'), R=await import('/js/tools/reframe.js');
  const out={};
  const tex=document.createElement('canvas'); tex.width=900; tex.height=500; const tg=tex.getContext('2d'); tg.fillStyle='#456'; tg.fillRect(0,0,900,500);
  for(let i=0;i<500;i++){ tg.fillStyle=`hsl(${(i*47)%360},60%,${30+(i*13)%40}%)`; tg.fillRect((i*137)%880,(i*71)%480,10+(i*7)%40,8+(i*11)%30); }
  const c=document.createElement('canvas'); c.width=640; c.height=360; const g=c.getContext('2d');
  const stream=c.captureStream(30); const rec=new MediaRecorder(stream,{mimeType:'video/webm'}); const chunks=[]; rec.ondataavailable=e=>chunks.push(e.data); rec.start();
  let seed=3; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647-0.5; };
  const t0=performance.now(); const jit=[];
  while(performance.now()-t0<3500){ const t=(performance.now()-t0)/1000; const jx=rnd()*14, jy=rnd()*10; jit.push([jx,jy]);
    g.drawImage(tex,-120-t*20+jx,-70+jy); g.fillStyle='#ffee55'; g.beginPath(); g.arc(80+t*140,180+30*Math.sin(t*2),26,0,7); g.fill(); await new Promise(r=>setTimeout(r,33)); }
  await new Promise(r=>{ rec.onstop=r; rec.stop(); });
  const blob=new Blob(chunks,{type:'video/webm'});
  const m=await L.addMedia(blob,{type:'video',name:'shaky.webm'}); out.media=[m.width,m.height,+(m.duration||0).toFixed(2)];
  const cl=Ac.addMediaClip(m.id,{noCommit:true}); S.commit('t'); S.select([cl.id]);
  const t1=performance.now(); const r=await R.stabilizeClip(cl.id,{level:'medium'}); out.stab=r&&{keys:r.keys,zoom:+r.zoom.toFixed(3),rms:+r.rms.toFixed(2),ms:Math.round(performance.now()-t1)};
  out.kx=(cl.keyframes?.x||[]).length; out.scale=cl.transform.scale;
  R.removeStabilize(cl.id); out.afterRemove=[(cl.keyframes?.x||[]).length, cl.transform.scale];
  // đổi khung sang dọc
  S.state.project.width=1080; S.state.project.height=1920; S.commit('9:16');
  const r2=await R.autoReframeClip(cl.id,{}); out.reframe=r2&&{keys:r2.keys,rangeX:Math.round(r2.rangeX)};
  out.fit=cl.fit; const xs=(cl.keyframes?.x||[]).map(k=>Math.round(k.v)); out.xs=xs.length>8?[xs[0],xs[Math.floor(xs.length/2)],xs[xs.length-1],xs.length]:xs;
  return out; });
 console.log(JSON.stringify({A,B,errs},null,1)); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,800)); process.exit(1)});
