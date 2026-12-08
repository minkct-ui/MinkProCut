const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,300)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), K=await import('/js/core/curves.js');
  const canvas=document.createElement('canvas'); document.body.append(canvas);
  const comp=new C.Compositor(canvas); comp.resize(64,36); const gl=comp.gl;
  const run=(curves)=>{ const p=M.createProject(); p.width=64; p.height=36; p.background={type:'color',color:'#808080'};
    const a=M.createClip('adjust'); a.start=0; a.duration=2; if(curves) a.adjust.curves=curves; p.tracks[0].clips.push(a);
    comp.render(p,1,{project:p,videoFor:()=>null}); const px=new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(32,18,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); return [...px].slice(0,3); };
  const id=K.defaultCurves(), lift=K.defaultCurves(), inv=K.defaultCurves(), rOnly=K.defaultCurves(), s=K.defaultCurves();
  lift.m=[[0,0],[0.5,0.75],[1,1]]; inv.m=[[0,1],[1,0]]; rOnly.r=[[0,0],[0.5,0.25],[1,1]];
  s.m=[[0,0],[0.25,0.15],[0.75,0.85],[1,1]]; // chữ S
  const f=K.curveFn(lift.m);
  return { none:run(null), identity:run(id), lift:run(lift), liftExpect:Math.round(f(128/255)*255), invert:run(inv), redDown:run(rOnly), sCurveMid:run(s),
    mono:[0.1,0.3,0.5,0.9].map(x=>+K.curveFn([[0,0],[0.2,0.6],[0.6,0.65],[1,1]])(x).toFixed(3)) };
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
