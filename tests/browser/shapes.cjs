const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), SH=await import('/js/core/shapes.js');
  const out={};
  const p=M.createProject(); p.width=320; p.height=180; S.loadProject(p);
  const canvas=document.createElement('canvas'); document.body.append(canvas); const comp=new C.Compositor(canvas); comp.resize(320,180); const gl=comp.gl;
  const px=(x,y)=>{ const pr=S.state.project; comp.render(pr,0.5,{project:pr,videoFor:()=>null}); const a=new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,a); return [...a]; };
  for (const k of Object.keys(SH.SHAPES)) {
    const blob=new Blob([SH.shapeSVG(k,{fill:'#ff0000',stroke:'#0000ff',strokeWidth:0})],{type:'image/svg+xml'});
    const meta=await L.addMedia(blob,{type:'image',name:k});
    p.tracks[0].clips=[]; const c=M.createClip('image',{mediaId:meta.id,duration:2}); c.start=0; c.fit='contain'; p.tracks[0].clips.push(c); S.commit('s');
    out[k]={w:meta.width, center:px(160,90).slice(0,3), corner:px(4,4).slice(0,3)};
  }
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
