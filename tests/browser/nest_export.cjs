const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), A=await import('/js/core/actions.js'), X=await import('/js/engine/exporter.js');
  const out={};
  const p=M.createProject(); p.width=320; p.height=180; p.fps=10; S.loadProject(p);
  const mk=(txt,x,start,dur)=>{ const c=M.createClip('text',{text:txt,duration:dur}); c.start=start; c.transform.x=x; return c; };
  const a=mk('Một',-60,0,3), bb=mk('Hai',60,1,3); p.tracks[0].clips.push(a); const t2=M.createTrack('visual','L2'); p.tracks.unshift(t2); t2.clips.push(bb);
  S.commit('s'); S.select([a.id,bb.id]); A.makeCompound();
  out.duration=M.projectDuration(S.state.project);
  const k=S.state.project.tracks.flatMap(t=>t.clips).find(c=>c.type==='compound'); out.k=[k.start,k.duration];
  const r1=await X.exportVideo(S.state.project,{width:320,height:180,fps:10,bitrate:500000,format:'webm',codec:'vp9',audio:false,hardware:false,t0:0,t1:out.duration}).catch(e=>{out.err=String(e.message||e)});
  const blob=r1?.blob; out.blobSize=blob?.size; out.type=blob?.type; out.codec=r1?.codec; out.seconds=r1?.seconds;
  if(blob){ const v=document.createElement('video'); v.muted=true; v.src=URL.createObjectURL(blob); await new Promise((r,j)=>{v.onloadedmetadata=r; v.onerror=()=>j(new Error('decode')); }); out.vidW=v.videoWidth;
   v.currentTime=2; await new Promise(r=>v.onseeked=r); const cv=document.createElement('canvas'); cv.width=320; cv.height=180; const g=cv.getContext('2d'); g.drawImage(v,0,0);
   const d=g.getImageData(0,0,320,180).data; let left=0,right=0; for(let y=0;y<180;y++)for(let x=0;x<320;x++){const i=(y*320+x)*4; if(d[i]+d[i+1]+d[i+2]>200){ if(x<160) left++; else right++; }} out.litLeft=left; out.litRight=right; }
  // clip lồng bị cắt đầu rồi mở ra
  S.select([k.id]); k.in=1; k.duration=2; S.commit('trim'); S.select([k.id]); A.breakCompound();
  out.afterTrimBreak=S.state.project.tracks.map(t=>t.clips.map(c=>[c.text,+c.start.toFixed(2),+c.duration.toFixed(2)]));
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
