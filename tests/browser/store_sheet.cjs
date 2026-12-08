// Dựng bảng ảnh xem thử (contact sheet) cho các hiệu ứng / chuyển cảnh của Kho để kiểm bằng mắt.
//   IMG=sky (ảnh bầu trời xanh để thử hiệu ứng đổi trời) · IDS="nl_sparkle,nl_neonframe" hoặc RE="^nl_" (biểu thức chính quy) · KIND=fx|tr · T=thời điểm giây (mặc định 1.1) · OUT=/đường/dẫn.png · LIMIT=48 · COLS=6
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1400,height:800}}); const pg=await ctx.newPage();
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 const cfg={ ids:(process.env.IDS||'').split(',').filter(Boolean), re:process.env.RE||'', kind:process.env.KIND||'fx', t:+(process.env.T||1.1), img:process.env.IMG||'', limit:+(process.env.LIMIT||48), cols:+(process.env.COLS||6) };
 const res=await pg.evaluate(async(cfg)=>{
  const { Compositor }=await import('/js/render/compositor.js'); const M=await import('/js/core/model.js'); const { runtime }=await import('/js/media/library.js'); const { newEffect }=await import('/js/core/actions.js');
  const { EFFECTS, TRANSITIONS }=await import('/js/render/shaders.js');
  const mkImg=(w,h,fn)=>{ const c=document.createElement('canvas'); c.width=w;c.height=h; fn(c.getContext('2d')); return c; };
  const A=mkImg(640,360,g=>{ const gr=g.createLinearGradient(0,0,640,360); gr.addColorStop(0,'#3b82f6'); gr.addColorStop(.5,'#f5d0a9'); gr.addColorStop(1,'#7c3aed'); g.fillStyle=gr; g.fillRect(0,0,640,360);
    g.fillStyle='#1e293b'; g.fillRect(0,250,640,110); g.fillStyle='#fbbf24'; g.beginPath(); g.arc(500,100,46,0,7); g.fill(); g.fillStyle='#fff'; g.font='bold 80px sans-serif'; g.fillText('MINK',150,190); g.fillStyle='#ef4444'; g.fillRect(60,60,90,90); });
  const SKY=mkImg(640,360,g=>{ const gr=g.createLinearGradient(0,0,0,360); gr.addColorStop(0,'#2f7de1'); gr.addColorStop(.6,'#9ccbf5'); gr.addColorStop(.62,'#2f6b3a'); gr.addColorStop(1,'#1d3d24'); g.fillStyle=gr; g.fillRect(0,0,640,360); g.fillStyle='#fff'; for(const [x,y,r] of [[120,70,40],[170,80,50],[430,50,36],[480,65,46]]){ g.beginPath(); g.arc(x,y,r,0,7); g.fill(); } g.fillStyle='#8b5a2b'; g.fillRect(300,200,30,70); });
  const B=mkImg(640,360,g=>{ g.fillStyle='#10b981'; g.fillRect(0,0,640,360); g.fillStyle='#fff'; g.fillRect(200,100,240,160); g.fillStyle='#111'; g.font='bold 60px sans-serif'; g.fillText('CUT',240,210); });
  runtime.set('__a',{img:cfg.img==='sky'?SKY:A}); runtime.set('__b',{img:B});
  const W=240,H=135; const cv=document.createElement('canvas'); const comp=new Compositor(cv); comp.resize(W,H);
  const mk=(id)=>Object.assign(M.createClip('image',{mediaId:id}),{start:0,duration:3,fit:'cover'});
  const tbl=cfg.kind==='tr'?TRANSITIONS:EFFECTS; let ids=cfg.ids.length?cfg.ids:Object.keys(tbl).filter(k=>tbl[k].pack&&(!cfg.re||new RegExp(cfg.re).test(k)));
  if (ids.length>cfg.limit) { const step=ids.length/cfg.limit; ids=Array.from({length:cfg.limit},(_,i)=>ids[Math.floor(i*step)]); }
  const rows=Math.ceil(ids.length/cfg.cols); const sheet=document.createElement('canvas'); sheet.width=cfg.cols*W; sheet.height=rows*(H+16); const sg=sheet.getContext('2d'); sg.fillStyle='#111'; sg.fillRect(0,0,sheet.width,sheet.height); sg.font='11px sans-serif';
  ids.forEach((id,i)=>{ const p=M.createProject({width:1280,height:720}); const def=tbl[id]; if(!def){ return; }
    if (cfg.kind==='tr') { const a=mk('__a'); a.duration=1.2; const b2=mk('__b'); b2.start=1.2; b2.duration=1.2; b2.transitionIn={type:id,duration:1.0,params:{}}; p.tracks[0].clips=[a,b2]; comp.render(p,0.7+cfg.t*0.5,{project:p,videoFor:()=>null}); }
    else { const cl=mk('__a'); cl.effects=[newEffect(id,def)]; p.tracks[0].clips=[cl]; comp.render(p,cfg.t,{project:p,videoFor:()=>null}); }
    const x=(i%cfg.cols)*W, y=Math.floor(i/cfg.cols)*(H+16); sg.drawImage(cv,x,y+16,W,H); sg.fillStyle='#fff'; sg.fillText((def.name||id).slice(0,34)+' · '+id.slice(0,18),x+3,y+11); });
  return sheet.toDataURL('image/png'); }, cfg);
 fs.writeFileSync(process.env.OUT||'/tmp/sheet.png', Buffer.from(res.split(',')[1],'base64')); console.log('ok',process.env.OUT||'/tmp/sheet.png'); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
