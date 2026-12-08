// Gộp biến thể: mỗi họ một ô + nút “▾ +N”; mở ra thấy biến thể (biến thể chỉ khác MÀU hiện thành chấm màu, mở họ này thì đóng họ kia); tìm kiếm cũng gộp theo họ; nhóm “Phổ biến” không gộp; đổi biến thể trong Inspector; chụp ảnh màn hình
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 const out={};
 const tiles=()=>pg.evaluate(()=>document.querySelectorAll('.cat-results .grid > .tile').length);
 const cat=(n)=>pg.evaluate((n)=>{ const b=[...document.querySelectorAll('.catbtn')].find(x=>x.textContent===n); b?.click(); return !!b; },n);
 for (const [tab,label] of [['effects','fx'],['transitions','tr']]) {
   await pg.evaluate((t)=>document.querySelector(`#sidetabs button[data-tab=${t}]`).click(),tab); await pg.waitForSelector('.cat-results .tile',{timeout:20000});
   await cat('Tất cả'); await pg.waitForTimeout(300);
   const o={}; o.tilesAll=await tiles(); o.badges=await pg.evaluate(()=>document.querySelectorAll('.famb').length);
   o.heads=await pg.evaluate(()=>[...document.querySelectorAll('.cat-results h4')].map(h=>h.textContent).slice(0,40));
   // nhóm ảo không gộp
   await cat('Phổ biến'); o.popularBadges=await pg.evaluate(()=>document.querySelectorAll('.famb').length); o.popularTiles=await tiles();
   // mở một họ
   await cat('Tất cả'); const before=await tiles();
   await pg.evaluate(()=>document.querySelector('.famb')?.click()); await pg.waitForTimeout(200);
   o.afterOpen=await tiles(); o.subOpen=await pg.evaluate(()=>!!document.querySelector('.famsub')); o.sub=await pg.evaluate(()=>document.querySelector('.famsub-h')?.textContent);
   o.grewBy=o.afterOpen-before;
   await pg.evaluate(()=>document.querySelector('.famsub-h .btn')?.click()); await pg.waitForTimeout(150); o.afterClose=await tiles();
   // tìm kiếm: phẳng, không nút gộp
   await pg.evaluate(()=>{ const i=document.querySelector('.cat-search'); i.value='neon'; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(300);
   o.searchTiles=await tiles(); o.searchBadges=await pg.evaluate(()=>document.querySelectorAll('.famb').length);
   // tìm kiếm cũng gộp theo họ; accordion; chấm màu
   o.searchOpenOne=await pg.evaluate(()=>{ const bs=[...document.querySelectorAll('.famb')]; bs[0]?.click(); return bs.length; }); await pg.waitForTimeout(200);
   o.acc1=await pg.evaluate(()=>document.querySelectorAll('.famsub').length);
   await pg.evaluate(()=>{ const bs=[...document.querySelectorAll('.famb:not(.on)')]; bs[0]?.click(); }); await pg.waitForTimeout(200);
   o.acc2=await pg.evaluate(()=>document.querySelectorAll('.famsub').length); // vẫn 1: mở họ khác thì đóng họ trước
   await pg.evaluate(()=>{ const i=document.querySelector('.cat-search'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(200);
   await cat('Tất cả'); await pg.waitForTimeout(300);
   o.dotsFound=0; for (let k=0;k<60 && !o.dotsFound;k++){ const r=await pg.evaluate((k)=>{ const bs=[...document.querySelectorAll('.famb')]; const b=bs[k]; if(!b) return -1; if(!b.classList.contains('on')) b.click(); return 1; },k); if(r<0) break; await pg.waitForTimeout(120); o.dotsFound=await pg.evaluate(()=>document.querySelectorAll('.famsub .cdot').length); }
   o.dotTitles=await pg.evaluate(()=>[...document.querySelectorAll('.famsub .cdot')].slice(0,4).map(d=>d.title));
   o.dotApplies=false; if (o.dotsFound) { o.dotApplies=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); const before=JSON.stringify(S.state.project.tracks.map(t=>t.clips.map(c=>[c.effects?.length,c.transitionIn?.type]))); document.querySelector('.famsub .cdot')?.click(); await new Promise(r=>setTimeout(r,150)); return before!==JSON.stringify(S.state.project.tracks.map(t=>t.clips.map(c=>[c.effects?.length,c.transitionIn?.type]))) || 'no-clip-selected(toast)'; }); }
   await pg.evaluate(()=>{ document.querySelector('.famsub-h .btn')?.click(); });
   await pg.evaluate(()=>{ const i=document.querySelector('.cat-search'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); }); await pg.waitForTimeout(200);
   if (label==='fx') { await cat('Màu sắc'); await pg.waitForTimeout(500); await pg.evaluate(()=>{ const bs=[...document.querySelectorAll('.famb')]; bs[2]?.click(); }); await pg.waitForTimeout(400); await pg.evaluate(()=>document.querySelector('.famsub')?.scrollIntoView({block:'center'})); await pg.waitForTimeout(1500);
     await pg.screenshot({path:process.env.SHOT||'/tmp/fam.png'}); }
   out[label]=o;
 }
 // Inspector: đổi biến thể bằng ô chọn gọn
 out.insp=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), M=await import('/js/core/model.js'), {EFFECTS}=await import('/js/render/shaders.js'), {newEffect}=await import('/js/core/actions.js'); const o={};
   const fam=Object.entries(EFFECTS).find(([k,d])=>d.fam===k&&Object.values(EFFECTS).filter(x=>x.fam===k).length>=3); if(!fam) return {err:'no family'}; const [fk,fd]=fam;
   const p=M.createProject({width:640,height:360}); S.loadProject(p); const c=M.createClip('image',{mediaId:'__x'}); c.start=0; c.duration=3; c.effects=[newEffect(fk,fd)]; p.tracks[0].clips=[c]; S.select([c.id]); S.commit('t'); await new Promise(r=>setTimeout(r,300));
   document.querySelectorAll('.tab, .itabs button, #inspector button').forEach(()=>{}); const tabBtn=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Hiệu ứng' && b.closest('#inspector, .inspector, #details, aside, .tabs')); tabBtn?.click(); await new Promise(r=>setTimeout(r,300));
   const sel=document.querySelector('.fx-variant select'); o.fam=fk; o.hasPicker=!!sel; o.options=sel?sel.options.length:0; if(sel){ sel.value=sel.options[1].value; sel.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,300)); o.after=c.effects[0].type; o.changed=o.after!==fk; }
   return o; });
 out.errs=errs; console.log(JSON.stringify(out,null,1)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
