const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
// Kỳ vọng: sau khi khớp, màu trung bình của clip đích (dựng qua WebGL) gần màu trung bình của clip mẫu (sai số vài đơn vị)
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300))); pg.on('console',m=>{ if(m.type()==='error') console.log('[page]',m.text().slice(0,200)); });
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), CM=await import('/js/tools/colormatch.js');
  const p=M.createProject(); p.width=320; p.height=180; S.loadProject(p);
  const mA=await L.createColorMedia(['#d8a070','#805030'],'ấm',320,180,0), mB=await L.createColorMedia(['#3050b0','#102040'],'lạnh',320,180,0);
  const A=M.createClip('image',{mediaId:mA.id,duration:2}), B=M.createClip('image',{mediaId:mB.id,duration:2}); A.start=0; B.start=2; A.fit=B.fit='stretch';
  p.tracks[0].clips.push(A,B); S.commit('s');
  const canvas=document.createElement('canvas'); document.body.append(canvas); const comp=new C.Compositor(canvas); comp.resize(320,180); const gl=comp.gl;
  const mean=(t)=>{ const pr=S.state.project; comp.render(pr,t,{project:pr,videoFor:()=>null}); const a=new Uint8Array(320*180*4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,a); const s=[0,0,0]; for(let i=0;i<a.length;i+=4){s[0]+=a[i];s[1]+=a[i+1];s[2]+=a[i+2];} return s.map(v=>Math.round(v/(a.length/4))); };
  const out={ref:mean(1), targetBefore:mean(3)};
  CM.matchClipColor(A.id,B.id);
  out.targetAfter=mean(3); out.curvesSet=!!S.state.project.tracks[0].clips[1].adjust.curves;
  out.maxErr=Math.max(...out.ref.map((v,i)=>Math.abs(v-out.targetAfter[i])));
  // thống kê thuần
  out.pure=CM.matchCurves({mean:[.5,.5,.5],std:[.1,.1,.1]},{mean:[.6,.5,.4],std:[.2,.1,.05]}).r.map(p=>p.map(v=>+v.toFixed(2)));
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
