// Bảng phím CapCut Desktop (theo PDF người dùng gửi): Ctrl+X, V, Ctrl+L, Ctrl+Shift+B, Ctrl+./Ctrl+, , ↑/↓, Shift+X/Alt+X, Alt+M, Shift+M, Alt+G, Ctrl+D, S, Ctrl+Shift+S, Ctrl+R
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
 const ids=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const mk=async(col)=>{ const c=document.createElement('canvas'); c.width=640;c.height=360; const g=c.getContext('2d'); g.fillStyle=col; g.fillRect(0,0,640,360); const blob=await new Promise(r=>c.toBlob(r,'image/png')); return L.addMedia(blob,{type:'image',name:col}); };
   const a=await mk('#c33'), b=await mk('#3c3'); const c1=A.addMediaClip(a.id,{duration:6,noCommit:true}); const c2=A.addMediaClip(b.id,{duration:4,noCommit:true}); S.commit('t'); return [c1.id,c2.id]; });
 // hàm dựng ở phía Node rồi đưa vào trang qua CDP (không dùng new Function TRONG trang: bị CSP chặn khi chạy run_all với CSP=1)
 const P=async(fn,arg)=>{ await pg.evaluate(async()=>{ window.__S ||= await import('/js/core/store.js'); }); return pg.evaluate(new Function('arg','return ('+fn.toString()+')(window.__S,arg)'),arg); };
 const key=async(k)=>{ await pg.keyboard.press(k); await pg.waitForTimeout(250); };
 const clips=()=>P((S)=>S.state.project.tracks.flatMap(t=>t.clips.map(c=>[c.name,+c.start.toFixed(2),+c.duration.toFixed(2),!!c.off])));
 // Ctrl+B tách, Ctrl+Shift+B tách mọi track
 await P((S,i)=>{ S.select([]); S.state.time=3; },0); await key('Control+Shift+b'); out.splitAll=await clips();
 // Ctrl+X cắt + Ctrl+V dán
 await P((S,i)=>{ const c=S.state.project.tracks[0].clips; S.select([c[0].id]); },0); await key('Control+x'); out.afterCut=await clips(); await key('Control+v'); out.afterPaste=await clips();
 // V tắt/bật clip
 await P((S)=>{ const c=S.state.project.tracks.flatMap(t=>t.clips)[0]; S.select([c.id]); }); await key('v'); out.off=(await clips())[0]; await key('v'); out.on=(await clips())[0];
 // Ctrl+L khoá track
 await key('Control+l'); out.locked=await P((S)=>S.state.project.tracks[0].locked); await key('Control+l'); out.unlocked=await P((S)=>S.state.project.tracks[0].locked);
 // Ctrl+. tăng âm lượng 0,1 dB (clip video/âm thanh) — ảnh không có âm lượng nên kiểm tra riêng bằng clip âm thanh giả
 // ↑ ↓ nhảy điểm cắt
 await P((S)=>{ S.state.time=0; }); await key('ArrowDown'); out.down1=await P((S)=>+S.state.time.toFixed(2)); await key('ArrowDown'); out.down2=await P((S)=>+S.state.time.toFixed(2)); await key('ArrowUp'); out.up=await P((S)=>+S.state.time.toFixed(2));
 // Shift+X vùng theo clip, Alt+X bỏ
 await P((S)=>{ const c=S.state.project.tracks.flatMap(t=>t.clips)[1]; S.select([c.id]); }); await key('Shift+x'); out.range=await P((S)=>[S.state.project.inPoint,S.state.project.outPoint].map(v=>+(+v).toFixed(2))); await key('Alt+x'); out.rangeCleared=await P((S)=>[S.state.project.inPoint,S.state.project.outPoint]);
 // marker: M, Alt+M, Shift+M, Alt+Shift+M
 await P((S)=>{ S.state.time=1; }); await key('m'); await P((S)=>{ S.state.time=2; }); await key('Alt+m'); await P((S)=>{ S.state.time=0; }); await key('Shift+m'); out.m1=await P((S)=>+S.state.time.toFixed(2)); await key('Shift+m'); out.m2=await P((S)=>+S.state.time.toFixed(2)); await key('Alt+Shift+m'); out.m3=await P((S)=>+S.state.time.toFixed(2));
 out.markerColors=await P((S)=>S.state.project.markers.map(m=>m.color));
 // Ctrl+D bỏ chọn, S bật skim (không tách)
 await P((S)=>{ const c=S.state.project.tracks.flatMap(t=>t.clips)[1]; S.select([c.id]); }); await key('Control+d'); out.deselect=await P((S)=>S.state.selection.length);
 const before=(await clips()).length; await key('s'); out.skim=await P((S)=>S.state.skim); out.sNoSplit=(await clips()).length===before; await key('s');
 // Alt+G / Alt+Shift+G compound
 await P((S)=>{ const c=S.state.project.tracks.flatMap(t=>t.clips); S.select([c[0].id,c[1].id]); }); await key('Alt+g'); out.compound=await P((S)=>S.state.project.tracks.flatMap(t=>t.clips).map(c=>c.type)); await key('Alt+Shift+g'); out.uncompound=await P((S)=>S.state.project.tracks.flatMap(t=>t.clips).map(c=>c.type));
 // Ctrl+R mở tab cơ bản (cần clip video; ảnh không có Tốc độ) — chỉ kiểm tra không lỗi
 await key('Control+r');
 // Tab đổi tab bảng tài nguyên
 const t0=await P((S)=>S.state.activeTab); await key('Tab'); out.tab=[t0,await P((S)=>S.state.activeTab)];
 // Bộ phím cũ / CapCut
 out.presets=await pg.evaluate(async()=>{ const K=await import('/js/ui/shortcuts.js'); K.applyPreset('classic'); const a=[K.keysOf('split').join('+'),K.keysOf('skim').join('+')]; K.resetKeys(); return [a,[K.keysOf('split').join('+'),K.keysOf('skim').join('+')]]; });
 out.errs=errs; console.log(JSON.stringify(out)); await b.close();
})();
