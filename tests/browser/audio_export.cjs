const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const X=await import('/js/engine/exporter.js');
  const SR=48000, n=SR*3; const buf=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:SR});
  const L=buf.getChannelData(0), R=buf.getChannelData(1); for(let i=0;i<n;i++){ L[i]=0.5*Math.sin(2*Math.PI*440*i/SR); R[i]=0.5*Math.sin(2*Math.PI*880*i/SR); }
  const out=await X.encodeAudioFile(buf,{kbps:128});
  const ac=new AudioContext({sampleRate:SR}); const dec=await ac.decodeAudioData(await out.blob.arrayBuffer());
  const freq=(d)=>{ let z=0; for(let i=SR/2;i<SR;i++) if(d[i-1]<0&&d[i]>=0) z++; return z*2; }; // số lần cắt 0 trong 0,5 s ×2
  return {type:out.type,codec:out.codec,bytes:out.blob.size,dur:+dec.duration.toFixed(2),hzL:freq(dec.getChannelData(0)),hzR:freq(dec.getChannelData(1))};
 });
 console.log(JSON.stringify(res));
 const ok=(c,m)=>console.log((c?'OK ':'FAIL ')+m); const J=JSON.stringify;
 ok(res.bytes>10000&&Math.abs(res.dur-3)<0.1,'xuất âm thanh 3 s');
 ok(Math.abs(res.hzL-440)<=4&&Math.abs(res.hzR-880)<=8,'kênh trái 440 Hz, phải 880 Hz (không đảo kênh)');
 await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,400)); process.exit(1)});
