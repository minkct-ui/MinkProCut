// Nút Dừng (⏹) và nút nổi “⇤ Về đầu” cho video dài
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const out={};
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); g.fillStyle='#36c'; g.fillRect(0,0,640,360); const blob=await new Promise(r=>c.toBlob(r,'image/png'));
   const m=await L.addMedia(blob,{type:'image',name:'a.png'}); A.addMediaClip(m.id,{duration:240,noCommit:true}); S.commit('t'); });
 await pg.waitForTimeout(500);
 const T=()=>pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return +S.state.time.toFixed(2); });
 const vis=()=>pg.evaluate(()=>!document.getElementById('tlHomeBtn').classList.contains('hidden'));
 out.hasStop=await pg.evaluate(()=>!!document.getElementById('btnStop'));
 // phát từ giây 30 rồi bấm Dừng → quay về 30; bấm lần nữa → 0
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.setTime?.(30) ; S.state.time=30; S.bus.emit('time'); });
 await pg.click('#btnPlay'); await pg.waitForTimeout(1200); out.playing=await pg.evaluate(async()=>(await import('/js/core/store.js')).state.playing); out.tPlaying=await T();
 await pg.click('#btnStop'); await pg.waitForTimeout(300); out.afterStop1=await T(); out.playingAfter=await pg.evaluate(async()=>(await import('/js/core/store.js')).state.playing);
 await pg.click('#btnStop'); await pg.waitForTimeout(300); out.afterStop2=await T();
 // phím Shift+K
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.time=50; S.bus.emit('time'); }); await pg.click('#btnPlay'); await pg.waitForTimeout(800);
 await pg.keyboard.press('Shift+K'); await pg.waitForTimeout(300); out.afterShiftK=await T();
 // video dài: đầu phát xa → nút nổi hiện; bấm → về 0 và cuộn về đầu
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.time=200; S.bus.emit('time'); }); await pg.waitForTimeout(400); out.homeVisibleFar=await vis();
 await pg.click('#tlHomeBtn'); await pg.waitForTimeout(300); out.afterHome=await T(); out.scrollL=await pg.evaluate(()=>document.getElementById('timeline').scrollLeft); out.homeVisibleNear=await vis();
 await pg.screenshot({path:process.env.SHOT||'/tmp/transport.png',clip:{x:0,y:560,width:1500,height:340}});
 out.errs=errs; console.log(JSON.stringify(out));
 const ok=(c,m)=>console.log((c?'OK ':'FAIL ')+m); const J=JSON.stringify;
 ok(out.hasStop&&out.playing&&out.tPlaying>30,'đang phát từ giây 30');
 ok(out.afterStop1===30&&!out.playingAfter,'Dừng lần 1 → về chỗ bắt đầu phát');
 ok(out.afterStop2===0,'Dừng lần 2 → về 0');
 ok(out.afterShiftK===50,'Shift+K dừng và quay về chỗ bắt đầu');
 ok(out.homeVisibleFar&&out.afterHome===0&&out.scrollL===0&&!out.homeVisibleNear,'nút về đầu hiện khi xa, bấm → về 0');
 await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,600)); process.exit(1)});
