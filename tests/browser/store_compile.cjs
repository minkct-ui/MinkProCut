// Kiểm tra kho hiệu ứng: nạp mọi gói, biên dịch từng shader (hiệu ứng + chuyển cảnh), dựng thử một khung và báo ô nào lỗi / đen / không đổi so với ảnh gốc.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1400,height:800}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2500);
 const res=await pg.evaluate(async(process_selfcheck)=>{
  const { Compositor }=await import('/js/render/compositor.js'); const M=await import('/js/core/model.js'); const { runtime }=await import('/js/media/library.js'); const { newEffect }=await import('/js/core/actions.js');
  const { EFFECTS, TRANSITIONS, FILTERS }=await import('/js/render/shaders.js'); const { packs }=await import('/js/store/store.js');
  if (process_selfcheck) EFFECTS.zz_bad={name:'bad',icon:'x',cat:'Kho',params:[],glsl:'vec4 effect(vec2 uv){ return vec4(undefinedVar); }',pack:'selfcheck'};
  const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); const gr=g.createLinearGradient(0,0,640,360); gr.addColorStop(0,'#ff3b6b'); gr.addColorStop(.5,'#ffd23b'); gr.addColorStop(1,'#2b8cff'); g.fillStyle=gr; g.fillRect(0,0,640,360);
  g.fillStyle='#fff'; g.font='bold 90px sans-serif'; g.fillText('MINK',160,200); g.fillStyle='#000'; g.fillRect(40,40,120,120); g.beginPath(); g.arc(500,120,60,0,7); g.fill();
  runtime.set('__a',{img:c}); const c2=document.createElement('canvas'); c2.width=640;c2.height=360; const g2=c2.getContext('2d'); g2.fillStyle='#10b981'; g2.fillRect(0,0,640,360); g2.fillStyle='#fff'; g2.fillRect(200,100,240,160); runtime.set('__b',{img:c2});
  const cv=document.createElement('canvas'); const comp=new Compositor(cv); comp.resize(320,180);
  const mk=(id)=>Object.assign(M.createClip('image',{mediaId:id}),{start:0,duration:3,fit:'cover'});
  const px=()=>{ const gl=comp.gl; const a=new Uint8Array(320*180*4); gl.readPixels(0,0,320,180,gl.RGBA,gl.UNSIGNED_BYTE,a); return a; };
  const ref=(()=>{ const p=M.createProject({width:1280,height:720}); p.tracks[0].clips=[mk('__a')]; comp.render(p,0.5,{project:p,videoFor:()=>null}); return px(); })();
  const diff=(a,b)=>{ let s=0; for(let i=0;i<a.length;i+=4) s+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]); return s/(a.length/4)/3; };
  const out={ packs:[...packs.keys()], fx:[], tr:[], fails:[], same:[], black:[] };
  for (const [id,def] of Object.entries(EFFECTS)) { if(!def.pack) continue;
    const p=M.createProject({width:1280,height:720}); const cl=mk('__a'); cl.effects=[newEffect(id,def)]; p.tracks[0].clips=[cl];
    let err=null; try{ for (const t of [0.3,1.1]) { comp.render(p,t,{project:p,videoFor:()=>null}); } }catch(e){ err=String(e.message).slice(0,160); }
    const px1=px(); const d=diff(ref,px1); const lum=px1.reduce((s,v,i)=>i%4<3?s+v:s,0)/(px1.length*0.75);
    const ek=[...comp.errors.entries()].filter(([k])=>k.includes(id)).map(([,v])=>v)[0];
    if(err||ek) out.fails.push(['fx',id,(err||ek).slice(0,200)]); else { out.fx.push(id); if(d<0.5) out.same.push(id); if(lum<3) out.black.push(id); } }
  for (const [id,def] of Object.entries(TRANSITIONS)) { if(!def.pack) continue;
    const p=M.createProject({width:1280,height:720}); const a=mk('__a'); a.duration=1.2; const b2=mk('__b'); b2.start=1.2; b2.duration=1.2; b2.transitionIn={type:id,duration:1.0,params:{}}; p.tracks[0].clips=[a,b2];
    let err=null; const frames=[]; try{ for (const t of [0.7,0.95,1.2,1.45,1.7]) { comp.render(p,t,{project:p,videoFor:()=>null}); frames.push(px()); } }catch(e){ err=String(e.message).slice(0,160); }
    const ek=[...comp.errors.entries()].filter(([k])=>k.includes(id)).map(([,v])=>v)[0];
    if(err||ek) out.fails.push(['tr',id,(err||ek).slice(0,200)]); else { out.tr.push(id); const mid=frames.slice(1,4); const dd=Math.max(diff(frames[0],mid[1]),diff(frames[4],mid[1])); if(dd<2) out.same.push('tr:'+id); if(diff(frames[0],frames[4])<2) out.same.push('tr-endsame:'+id); } }
  out.filters=Object.values(FILTERS).filter(f=>f.pack).length;
  return out; }, !!process.env.SELFCHECK);
 const {fx,tr,...rest}=res; console.log(JSON.stringify({...rest,effects:fx.length,transitions:tr.length,errs},null,1).slice(0,9000)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
