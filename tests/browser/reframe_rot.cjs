// Ổn định bù xoay + đổi khung theo khuôn mặt qua đường DỰ PHÒNG FaceDetector (giả lập). Bài này chặn mô hình MediaPipe đóng gói + CDN
// để buộc rơi về FaceDetector; đường chính (Face Landmarker đóng gói sẵn) được kiểm ở face_local.cjs.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 // FaceDetector giả: tìm vòng tròn vàng (255,238,85) trong ảnh và trả hộp bao
 await ctx.addInitScript(()=>{ window.FaceDetector=class{ constructor(o){ this.o=o; } async detect(c){ const g=c.getContext('2d'); const {width:w,height:h}=c; const d=g.getImageData(0,0,w,h).data; let x0=1e9,y0=1e9,x1=-1,y1=-1; for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){ const i=(y*w+x)*4; if(Math.abs(d[i]-255)<14&&Math.abs(d[i+1]-238)<14&&Math.abs(d[i+2]-85)<22){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } } return x1<0?[]:[{boundingBox:{x:x0,y:y0,width:x1-x0,height:y1-y0}}]; } }; });
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 // (Playwright: route đăng ký SAU được ưu tiên)
 await ctx.route(/^https?:\/\/(?!localhost:8123)/, r=>r.abort()); await ctx.route('http://localhost:8123/vendor/mediapipe/**', r=>r.fulfill({status:404}));
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const A=await pg.evaluate(async()=>{
  const R=await import('/js/tools/reframe.js'); const out={};
  const W=320,H=180,cx=W/2,cy=H/2;
  const tex=(x,y)=>{ const v=128+50*Math.sin(x*0.11)+40*Math.sin(y*0.17+x*0.03)+25*Math.sin((x+y)*0.29)+20*Math.sin(x*0.53-y*0.41); return Math.max(0,Math.min(255,v)); };
  // khung = tex xoay quanh tâm góc θ (rad, + = theo chiều kim đồng hồ trên ảnh) rồi dịch (ox,oy)
  const frame=(th,ox,oy)=>{ const d=new Uint8Array(W*H); const c=Math.cos(th), s=Math.sin(th); for(let y=0;y<H;y++)for(let x=0;x<W;x++){ const px=x-cx-ox, py=y-cy-oy; const sx=px*c+py*s+cx, sy=-px*s+py*c+cy; d[y*W+x]=tex(sx,sy); } return d; };
  const deg=(r)=>r*180/Math.PI;
  for (const a of [0.5,1.5,-2]) { const e=R.estimateShift(frame(0,0,0),frame(a*Math.PI/180,0,0),W,H); const f=R.rigidFit(e.pts,W,H); out['rot'+a]=[+deg(f.rot).toFixed(2),+f.mx.toFixed(2),+f.my.toFixed(2),f.n]; }
  const e2=R.estimateShift(frame(0,0,0),frame(1*Math.PI/180,4,-3),W,H); const f2=R.rigidFit(e2.pts,W,H); out.rotAndShift=[+deg(f2.rot).toFixed(2),+f2.mx.toFixed(2),+f2.my.toFixed(2)];
  // đường rung xoay: ±2° ngẫu nhiên + pan
  let seed=11; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647-0.5; };
  const N=50, frames=[], raw=[]; for(let i=0;i<N;i++){ const r=rnd()*4*Math.PI/180; raw.push(r); frames.push({w:W,h:H,d:frame(r,0,0),t:i/20}); }
  const comp=R.stabilizePath(frames,0.5,{rotate:true});
  const sd=(a)=>{ const m=a.reduce((s,v)=>s+v,0)/a.length; return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/a.length); };
  out.rotStd=[+deg(sd(raw)).toFixed(2), +deg(sd(raw.map((r,i)=>r+comp[i].r))).toFixed(2)];
  const comp0=R.stabilizePath(frames,0.5); out.noRotate=comp0[5].r;
  return out; });
 const B=await pg.evaluate(async()=>{
  const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), Ac=await import('/js/core/actions.js'), R=await import('/js/tools/reframe.js');
  const out={}; out.hasFD=R.hasFaceDetector();
  const tex=document.createElement('canvas'); tex.width=1100; tex.height=800; const tg=tex.getContext('2d'); tg.fillStyle='#456'; tg.fillRect(0,0,1100,800);
  for(let i=0;i<700;i++){ tg.fillStyle=`hsl(${(i*47)%360},60%,${30+(i*13)%40}%)`; tg.fillRect((i*137)%1080,(i*71)%780,10+(i*7)%40,8+(i*11)%30); }
  const c=document.createElement('canvas'); c.width=640; c.height=360; const g=c.getContext('2d');
  const stream=c.captureStream(30); const rec=new MediaRecorder(stream,{mimeType:'video/webm'}); const chunks=[]; rec.ondataavailable=e=>chunks.push(e.data); rec.start();
  let seed=5; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647-0.5; };
  const t0=performance.now();
  while(performance.now()-t0<3500){ const t=(performance.now()-t0)/1000; const jr=rnd()*5*Math.PI/180, jx=rnd()*8, jy=rnd()*6;
    g.save(); g.translate(320+jx,180+jy); g.rotate(jr); g.drawImage(tex,-550,-400); g.restore();
    g.fillStyle='#ffee55'; g.beginPath(); g.arc(80+t*140,180+30*Math.sin(t*2),26,0,7); g.fill(); await new Promise(r=>setTimeout(r,33)); }
  await new Promise(r=>{ rec.onstop=r; rec.stop(); });
  const m=await L.addMedia(new Blob(chunks,{type:'video/webm'}),{type:'video',name:'rot.webm'});
  const cl=Ac.addMediaClip(m.id,{noCommit:true}); S.commit('t'); S.select([cl.id]);
  const r=await R.stabilizeClip(cl.id,{level:'medium',rotate:true}); out.stab=r&&{keys:r.keys,rotKeys:r.rotKeys,maxRot:+r.maxRot.toFixed(2),zoom:+r.zoom.toFixed(3)};
  out.rotKeyframes=(cl.keyframes?.rotation||[]).length; out.scale=cl.transform.scale;
  R.removeStabilize(cl.id); out.afterRemove=[(cl.keyframes?.rotation||[]).length,(cl.keyframes?.x||[]).length,cl.transform.scale];
  const r0=await R.stabilizeClip(cl.id,{level:'medium',rotate:false}); out.noRot=[r0.rotKeys,(cl.keyframes?.rotation||[]).length]; R.removeStabilize(cl.id);
  S.state.project.width=1080; S.state.project.height=1920; S.commit('9:16');
  const rf=await R.autoReframeClip(cl.id,{faces:true}); out.faceReframe=rf&&{keys:rf.keys,faces:rf.faces,finder:rf.finder};
  const xs=(cl.keyframes?.x||[]).map(k=>Math.round(k.v)); out.xs=xs.length>6?[xs[0],xs[Math.floor(xs.length/2)],xs[xs.length-1],xs.length]:xs;
  return out; });
 console.log(JSON.stringify({A,B,errs},null,1));
 const bad=[]; const chk=(c,m)=>{ if(!c) bad.push(m); };
 chk(Math.abs(A['rot0.5'][0]-0.5)<0.15,'rot 0.5°'); chk(Math.abs(A['rot1.5'][0]-1.5)<0.2,'rot 1.5°'); chk(Math.abs(A['rot-2'][0]+2)<0.25,'rot -2°');
 chk(A.rotStd[1]<A.rotStd[0]*0.5,'rung xoay giảm ≥ một nửa'); chk(B.stab&&B.stab.rotKeys>0,'có keyframe xoay'); chk(B.faceReframe&&B.faceReframe.faces>3,'FaceDetector dự phòng thấy mặt'); chk(errs.length===0,'lỗi trang');
 console.log(bad.length?'FAIL reframe_rot: '+bad.join('; '):'OK reframe_rot'); await b.close(); process.exit(bad.length?1:0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,800)); process.exit(1)});
