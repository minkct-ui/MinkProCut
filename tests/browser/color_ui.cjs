const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body><div id=inspector></div></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), I=await import('/js/ui/inspector.js');
  const p=M.createProject(); S.loadProject(p);
  const c=M.createClip('text',{text:'x',duration:3}); p.tracks[0].clips.push(c); S.commit('s');
  const insp=new I.Inspector(document.getElementById('inspector'));
  S.select([c.id]); insp.tab.text='color'; insp.render();
  const out={}; const el=document.getElementById('inspector');
  out.sections=[...el.querySelectorAll('.section h4, .section > .title, h3, h4')].map(x=>x.textContent).slice(0,12);
  out.hasSel=!!el.querySelector('select');
  const find=(t)=>[...el.querySelectorAll('h4')].find(x=>x.textContent.includes(t)).parentElement;
  const setv=(inp,v)=>{ inp.value=v; inp.dispatchEvent(new Event('change',{bubbles:true})); };
  const w=find('Cân bằng màu 3 vùng'); const nums=[...w.querySelectorAll('input.num')]; setv(nums[0],200); setv(nums[1],40); setv(nums[5],-30);
  const hs=find('HSL theo dải màu'); const sel=hs.querySelector('select'); sel.value='5'; sel.dispatchEvent(new Event('change'));
  const hn=[...hs.querySelectorAll('input.num')]; setv(hn[0],20); setv(hn[1],-50);
  out.wheels=JSON.stringify(c.adjust.wheels); out.hsl5=JSON.stringify(S.state.project.tracks[0].clips[0].adjust.hsl[5]); out.hsl0=JSON.stringify(c.adjust.hsl[0]);
  out.bandOpts=sel.options.length;
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
