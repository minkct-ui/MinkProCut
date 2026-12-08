const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(m.type()==='error') console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), T=await import('/js/tools/translate.js');
  const p=M.createProject(); S.loadProject(p);
  const st=M.createTrack('visual','Phụ đề'); p.tracks.unshift(st);
  [[0,2,'Xin chào các bạn'],[2,4,'Cảm ơn đã xem, hẹn gặp lại!'],[4,6,'']].forEach(([s,e,t])=>{const c=M.createClip('text',{text:t,duration:e-s}); c.start=s; c.name='Phụ đề'; st.clips.push(c);});
  S.commit('s');
  const prog=[]; const r=await T.translateSubtitles({from:'vi',to:'en',mode:'new',onProgress:(m)=>{ if(prog.length<3||m.phase==='run') prog.push(m.phase+':'+(m.done??Math.round(m.loaded/1e6))); }});
  const P=S.state.project; const tr=P.tracks.find(t=>t.name==='Phụ đề (en)');
  const out={r,prog:prog.slice(-4),tracks:P.tracks.map(t=>t.name),texts:tr?.clips.map(c=>c.text)};
  const r2=await T.translateSubtitles({from:'vi',to:'en',mode:'replace'}); out.replaced=S.state.project.tracks.find(t=>t.name==='Phụ đề').clips.map(c=>c.text);
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
