const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error','warning'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://app.test/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://app.test/');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), C=await import('/js/render/compositor.js'), S=await import('/js/core/store.js');
  const canvas=document.createElement('canvas'); document.body.append(canvas);
  const comp=new C.Compositor(canvas); comp.resize(640,360);
  const gl=comp.gl; const provider=(p)=>({project:p, videoFor:()=>null});
  const px=(p,t)=>{ S.bumpProjectRev?.(); comp.render(p,t,provider(p)); const a=new Uint8Array(640*360*4); gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.readPixels(0,0,640,360,gl.RGBA,gl.UNSIGNED_BYTE,a); return a; };
  const mk=()=>{ const p=M.createProject({aspect:'16:9'}); p.width=640; p.height=360; return p; };
  const mkText=(over={})=>{ const c=M.createClip('text',{text:'Lồng nhau',duration:4}); c.start=0; Object.assign(c.transform,over); return c; };
  const diff=(a,b)=>{ let n=0,mx=0; for(let i=0;i<a.length;i++){ const d=Math.abs(a[i]-b[i]); if(d>2) n++; if(d>mx) mx=d; } return {pixelsOff:n/4|0, max:mx}; };
  const lit=(a)=>{ let n=0; for(let i=0;i<a.length;i+=4) if(a[i]+a[i+1]+a[i+2]>60) n++; return n; };
  const out={};
  // A: chữ trực tiếp
  const A=mk(); A.tracks[0].clips.push(mkText({x:60,y:-40,rotation:10}));
  // B: chữ trong clip lồng (không biến đổi)
  const B=mk(); { const comp1=M.createClip('compound',{name:'nest'}); comp1.start=0; comp1.duration=4; const inner=M.createTrack('visual','in'); inner.clips.push(mkText({x:60,y:-40,rotation:10})); comp1.inner.tracks=[inner]; B.tracks[0].clips.push(comp1); }
  const a=px(A,1), bb=px(B,1);
  out.litDirect=lit(a); out.litNested=lit(bb); out.direct_vs_nested=diff(a,bb);
  // C: clip lồng bắt đầu muộn, inner.start=0 → hiện ở t=3 (comp.start=2)
  const Cc=mk(); { const k=M.createClip('compound'); k.start=2; k.duration=3; const inner=M.createTrack('visual','in'); const t=mkText({x:60,y:-40,rotation:10}); t.start=0; t.duration=3; inner.clips.push(t); k.inner.tracks=[inner]; Cc.tracks[0].clips.push(k); }
  out.startsLate={ before:lit(px(Cc,1)), during:lit(px(Cc,3)), match:diff(px(Cc,3),a) };
  // D: transform trên clip lồng: scale .5 → ~1/4 điểm sáng; opacity .5
  const D=mk(); { const k=M.createClip('compound'); k.start=0; k.duration=4; k.transform.scale=0.5; const inner=M.createTrack('visual','in'); inner.clips.push(mkText({x:60,y:-40,rotation:10})); k.inner.tracks=[inner]; D.tracks[0].clips.push(k); }
  const d=px(D,1); out.scaleHalf={lit:lit(d), ratio:+(lit(d)/lit(a)).toFixed(2)};
  // E: lồng trong lồng
  const E=mk(); { const k2=M.createClip('compound'); k2.start=0; k2.duration=4; const i2=M.createTrack('visual','i2'); i2.clips.push(mkText({x:60,y:-40,rotation:10})); k2.inner.tracks=[i2];
    const k1=M.createClip('compound'); k1.start=0; k1.duration=4; const i1=M.createTrack('visual','i1'); i1.clips.push(k2); k1.inner.tracks=[i1]; E.tracks[0].clips.push(k1); }
  out.doubleNested=diff(px(E,1),a);
  // F: không có clip lồng → engineProject trả về chính dự án
  out.sameObj = M.engineProject(A)===A;
  // G: thời lượng không bị track ảo làm phình
  const Ex=M.engineProject(B); out.tracksExpanded=Ex.tracks.length; out.durB=M.projectDuration(Ex);
  return out;
 });
 console.log(JSON.stringify(res,null,1)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
