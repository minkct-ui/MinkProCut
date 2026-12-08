const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,400)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), K=await import('/js/core/curves.js');
  const canvas=document.createElement('canvas'); document.body.append(canvas);
  const comp=new C.Compositor(canvas); comp.resize(64,36); const gl=comp.gl;
  const run=(bg,patch)=>{ const p=M.createProject(); p.width=64; p.height=36; p.background={type:'color',color:bg};
    const a=M.createClip('adjust'); a.start=0; a.duration=2; Object.assign(a.adjust,patch||{}); p.tracks[0].clips.push(a);
    comp.render(p,1,{project:p,videoFor:()=>null}); const px=new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(32,18,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); return [...px].slice(0,3); };
  const hsl=(i,v)=>{ const a=K.defaultHsl(); a[i]=Object.assign({h:0,s:0,l:0},v); return {hsl:a}; };
  const wh=(z,v)=>{ const w=K.defaultWheels(); w[z]=v; return {wheels:w}; };
  return {
   redToOrange: run('#ff0000',hsl(0,{h:100})),   expectOrange:'≈[255,127,0]',
   greenUntouched: run('#00ff00',hsl(0,{h:100})),
   grayUntouched: run('#808080',hsl(0,{h:100,s:100,l:100})),
   redDesat: run('#ff0000',hsl(0,{s:-100})),
   redDarker: run('#ff0000',hsl(0,{l:-100})),
   midRedTint: run('#808080',wh('mids',{h:0,s:100,l:0})), expectTint:'≈[196,94,94]',
   shadowsLift: run('#202020',wh('shadows',{h:0,s:0,l:100})),
   highsDown: run('#e0e0e0',wh('highs',{h:0,s:0,l:-100})),
   none: run('#808080',{})
  };
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
