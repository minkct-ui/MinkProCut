const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://app.test/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://app.test/');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), S=await import('/js/core/store.js'), A=await import('/js/core/actions.js');
  const canvas=document.createElement('canvas'); document.body.append(canvas);
  const comp=new C.Compositor(canvas); comp.resize(640,360); const gl=comp.gl;
  const px=(t)=>{ const p=S.state.project; comp.render(p,t,{project:p,videoFor:()=>null}); const a=new Uint8Array(640*360*4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(0,0,640,360,gl.RGBA,gl.UNSIGNED_BYTE,a); return a; };
  const diff=(a,b)=>{ let n=0; for(let i=0;i<a.length;i++) if(Math.abs(a[i]-b[i])>2) n++; return n/4|0; };
  const p=M.createProject(); p.width=640; p.height=360; S.loadProject(p);
  const mk=(txt,x,y,start,dur)=>{ const c=M.createClip('text',{text:txt,duration:dur}); c.start=start; c.transform.x=x; c.transform.y=y; return c; };
  const t1=p.tracks[0]; const A1=mk('Một',-150,-80,1,4), B1=mk('Hai',120,60,2,3);
  t1.clips.push(A1); const t2=M.createTrack('visual','Lớp 2'); p.tracks.unshift(t2); t2.clips.push(B1);
  const au=M.createClip('audio'); au.start=1.5; au.duration=2; au.mediaId='x'; p.tracks[p.tracks.length-1].clips.push(au);
  S.commit('setup');
  const before=px(3), snap=p.tracks.map(t=>({k:t.kind,c:t.clips.map(c=>[c.type,+c.start.toFixed(3),+c.duration.toFixed(3)])}));
  S.select([A1.id,B1.id,au.id]); A.makeCompound();
  const P2=S.state.project; const comps=P2.tracks.flatMap(t=>t.clips).filter(c=>c.type==='compound');
  const out={ compounds:comps.length, kStart:comps[0]?.start, kDur:comps[0]?.duration, innerTracks:comps[0]?.inner.tracks.length, remainingClips:P2.tracks.flatMap(t=>t.clips).length };
  out.afterMakeVsBefore=diff(before,px(3));
  // mờ đục clip lồng 50% → sáng hơn nền đen giảm ~một nửa
  comps[0].transform.opacity=0.5; S.commit('op'); const half=px(3); let s0=0,s1=0; for(let i=0;i<before.length;i+=4){s0+=before[i]+before[i+1]+before[i+2]; s1+=half[i]+half[i+1]+half[i+2];} out.opacityRatio=+(s1/s0).toFixed(2);
  comps[0].transform.opacity=1; S.commit('op');
  // âm thanh qua engineProject
  const E=M.engineProject(S.state.project); const va=E.tracks.filter(t=>t.engineOnly).flatMap(t=>t.clips).find(c=>c.type==='audio'); out.audioVirtual={start:va.start,win:va.win};
  // undo/redo
  S.undo(); out.afterUndoCompounds=S.state.project.tracks.flatMap(t=>t.clips).filter(c=>c.type==='compound').length; S.redo();
  // mở ra
  S.select([comps[0].id]); const cid=S.state.project.tracks.flatMap(t=>t.clips).find(c=>c.type==='compound').id; S.select([cid]); A.breakCompound();
  const P3=S.state.project; out.afterBreak=P3.tracks.map(t=>({k:t.kind,c:t.clips.map(c=>[c.type,+c.start.toFixed(3),+c.duration.toFixed(3)])}));
  out.breakVsBefore=diff(before,px(3)); out.snapBefore=snap; 
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
