// Làm đẹp (beauty/beautyglow/faceclear biên dịch + đổi hình) và "Tự động chỉnh màu" (suggestAdjust sửa ảnh tối/ngả xanh về cân bằng).
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1400,height:800}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 const res=await pg.evaluate(async()=>{
  const { Compositor }=await import('/js/render/compositor.js'); const M=await import('/js/core/model.js'); const { runtime }=await import('/js/media/library.js'); const { newEffect }=await import('/js/core/actions.js');
  const { EFFECTS }=await import('/js/render/shaders.js'); const { suggestAdjust }=await import('/js/tools/colormatch.js');
  const out={};
  // ảnh "da người" có nhiễu để làm mịn thấy được
  const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); g.fillStyle='#caa088'; g.fillRect(0,0,640,360);
  for(let i=0;i<3000;i++){ g.fillStyle=`rgba(${120+Math.random()*80|0},${90+Math.random()*60|0},${70+Math.random()*50|0},.6)`; g.fillRect(Math.random()*640,Math.random()*360,3,3); }
  runtime.set('__a',{img:c});
  const cv=document.createElement('canvas'); const comp=new Compositor(cv); comp.resize(320,180);
  const mk=()=>Object.assign(M.createClip('image',{mediaId:'__a'}),{start:0,duration:3,fit:'cover'});
  const px=()=>{ const gl=comp.gl; const a=new Uint8Array(320*180*4); gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,a); return a; };
  const ref=(()=>{ const p=M.createProject({width:1280,height:720}); p.tracks[0].clips=[mk()]; comp.render(p,0.5,{project:p,videoFor:()=>null}); return px(); })();
  const diff=(a,b)=>{ let s=0; for(let i=0;i<a.length;i+=4) s+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]); return s/(a.length/4)/3; };
  out.cat={}; for (const id of ['beauty','beautyglow','faceclear']) { const def=EFFECTS[id]; if(!def){ out[id]='MISSING'; continue; } out.cat[id]=def.cat;
    const p=M.createProject({width:1280,height:720}); const cl=mk(); cl.effects=[newEffect(id,def)]; p.tracks[0].clips=[cl];
    let err=null; try{ comp.render(p,0.5,{project:p,videoFor:()=>null}); }catch(e){ err=String(e.message).slice(0,200); }
    const ek=[...comp.errors.entries()].filter(([k])=>k.includes(id)).map(([,v])=>String(v).slice(0,300))[0];
    out[id]={ err, ek, diff:+diff(ref,px()).toFixed(2) }; }
  // tự chỉnh màu: ảnh tối, ngả xanh
  const mkData=(r,gc,bl)=>{ const d=new Uint8ClampedArray(96*54*4); for(let i=0;i<d.length;i+=4){ const v=Math.random(); d[i]=r*(0.6+0.8*v); d[i+1]=gc*(0.6+0.8*v); d[i+2]=bl*(0.6+0.8*v); d[i+3]=255; } return d; };
  out.dark=suggestAdjust(mkData(25,35,60)); out.bright=suggestAdjust(mkData(200,200,200)); out.neutral=suggestAdjust(mkData(110,110,110));
  return out; });
 console.log(JSON.stringify({...res,errs},null,1)); await b.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
