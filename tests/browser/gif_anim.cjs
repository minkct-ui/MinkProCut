const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web'); const GIF=Buffer.from('R0lGODlhQABAAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAQABAAAAIaQABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izagUQEAAh+QQBCgABACwAAAAAQABAAIEA/wAAAAAAAAAAAAAIaQABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izagUQEAAh+QQBCgABACwAAAAAQABAAIEAAP8AAAAAAAAAAAAIaQABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izagUQEAA7','base64') /* GIF 64x64, 3 khung đỏ / lục / lam, 0,1 s mỗi khung */;
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error','warning'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   if(u.pathname==='/anim.gif') return r.fulfill({body:GIF,contentType:'image/gif'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), S=await import('/js/core/store.js'), L=await import('/js/media/library.js');
  const blob=await (await fetch('/anim.gif')).blob();
  const p=M.createProject(); p.width=320; p.height=180; S.loadProject(p);
  const meta=await L.addMedia(blob,{type:'image',name:'a.gif'});
  const c=M.createClip('image',{mediaId:meta.id,duration:2}); c.start=0; p.tracks[0].clips.push(c); S.commit('s');
  const canvas=document.createElement('canvas'); document.body.append(canvas); const comp=new C.Compositor(canvas); comp.resize(320,180); const gl=comp.gl;
  const px=(t)=>{ const pr=S.state.project; comp.render(pr,t,{project:pr,videoFor:()=>null}); const a=new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(160,90,1,1,gl.RGBA,gl.UNSIGNED_BYTE,a); return [...a].slice(0,3); };
  return {meta:{animated:meta.animated,frames:meta.animFrames,dur:meta.animDuration,w:meta.width}, t05:px(0.05), t15:px(0.15), t25:px(0.25), t35:px(0.35), t75:px(0.75)};
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
