const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
// Kỳ vọng (assert): chuyển cảnh nằm ở điểm nối (nút .tr-node), kéo mép đổi thời lượng, Delete xoá chuyển cảnh (không xoá clip),
// kéo chuyển cảnh thả gần điểm nối áp đúng clip phía sau, chuột phải mở menu; ảnh mới mặc định đầy khung;
// kéo cạnh hộp chọn → kéo giãn tự do (transform.sx); tô chọn / Shift+nhấp chọn dải / chọn tất cả; media chọn nhiều + thêm hàng loạt; tab có nút ‹.
const ok=(c,m)=>{ if(!c){ console.log('FAIL',m); process.exitCode=1; } else console.log('OK',m); };
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1600,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
 const ids=await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false;
   const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const out=[];
   for (const col of ['#ff7a59','#3a7bd5','#22c55e']) { const c=document.createElement('canvas'); c.width=720; c.height=1280; const g=c.getContext('2d'); g.fillStyle=col; g.fillRect(0,0,720,1280); g.fillStyle='#fff'; g.fillRect(100,100,200,200);
     const blob=await new Promise(r=>c.toBlob(r,'image/png')); const m=await L.addMedia(blob,{type:'image',name:'a'+col+'.png'}); out.push(m.id); }
   const cl=out.map(id=>A.addMediaClip(id,{noCommit:true})); S.commit('t'); S.select([cl[0].id]);
   return {media:out, clips:cl.map(c=>c.id)}; });
 const q=(f)=>pg.evaluate(f);
 await pg.waitForTimeout(500);
 // 1. mặc định đầy khung
 ok(await q(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips).every(c=>c.fit==='cover'); }),'ảnh mới mặc định đầy khung (cover)');
 // 2. điểm nối: add-node → thêm chuyển cảnh
 const nAdd=await pg.locator('.tr-add-node').count(); ok(nAdd===2,'2 điểm nối có nút thêm chuyển cảnh ('+nAdd+')');
 await pg.locator('.tr-add-node >> nth=0').dispatchEvent('pointerdown',{button:0,bubbles:true}); await pg.waitForTimeout(300);
 ok(await pg.locator('.tr-node').count()===1,'sau khi thêm: có nút chuyển cảnh ở điểm nối');
 const d0=await q(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips)[1].transitionIn; });
 ok(d0.type!=='none','clip phía sau có transitionIn '+d0.type);
 // 3. kéo mép → đổi thời lượng
 const nb=await pg.locator('.tr-node').boundingBox();
 await pg.mouse.move(nb.x+nb.width-3, nb.y+nb.height/2); await pg.mouse.down(); await pg.mouse.move(nb.x+nb.width+40, nb.y+nb.height/2,{steps:5}); await pg.mouse.up(); await pg.waitForTimeout(200);
 const d1=await q(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips)[1].transitionIn.duration; });
 ok(d1>d0.duration+0.05,'kéo mép tăng thời lượng '+d0.duration+' → '+d1);
 // 4. Delete xoá chuyển cảnh, giữ clip
 await pg.locator('.tr-node').click(); await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
 const r4=await q(async()=>{ const S=await import('/js/core/store.js'); const cs=S.state.project.tracks.flatMap(t=>t.clips); return {n:cs.length, tr:cs[1].transitionIn.type}; });
 ok(r4.n===3&&r4.tr==='none','Delete xoá chuyển cảnh, không xoá clip '+JSON.stringify(r4));
 // 5. kéo chuyển cảnh từ kho thả gần điểm nối
 await pg.evaluate(()=>[...document.querySelectorAll('#sidetabs button')].find(b=>b.textContent.includes('Chuyển cảnh'))?.click()); await pg.waitForTimeout(2000);
 const jx=await pg.locator('.tr-add-node >> nth=1').boundingBox();
 await pg.dragAndDrop('.thumbtile >> nth=1','.tl-row.visual.main',{targetPosition:{x:jx.x+10-(await pg.locator('.tl-row.visual.main').boundingBox()).x+3,y:20}}); await pg.waitForTimeout(300);
 const r5=await q(async()=>{ const S=await import('/js/core/store.js'); const cs=S.state.project.tracks.flatMap(t=>t.clips); return cs.map(c=>c.transitionIn.type); });
 ok(r5[2]!=='none'&&r5[1]==='none','thả gần điểm nối thứ 2 → áp cho clip thứ 3 '+JSON.stringify(r5));
 // 6. chuột phải mở menu
 await pg.locator('.tr-node').click({button:'right'}); await pg.waitForTimeout(150);
 ok(await pg.locator('.ctxmenu .cm-i').count()>=4,'chuột phải chuyển cảnh mở menu'); await pg.keyboard.press('Escape');
 await pg.locator('.clip >> nth=0').click({button:'right'}); await pg.waitForTimeout(150);
 ok(await pg.locator('.ctxmenu .cm-i').count()>=8,'chuột phải clip mở menu'); await pg.keyboard.press('Escape');
 // 7. kéo giãn cạnh hộp chọn
 await q(async()=>{ const S=await import('/js/core/store.js'); S.select([S.state.project.tracks.flatMap(t=>t.clips)[0].id]); (await import('/js/engine/playback.js')).player.seek(0.5); });
 await pg.waitForTimeout(600);
 const hb=await pg.locator('.sel-box .h.r').boundingBox(); ok(!!hb,'có tay cầm cạnh phải');
 await pg.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2); await pg.mouse.down(); await pg.mouse.move(hb.x-60,hb.y+hb.height/2,{steps:6}); await pg.mouse.up(); await pg.waitForTimeout(300);
 const sx=await q(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips)[0].transform.sx; });
 ok(sx&&sx<0.95,'kéo cạnh phải vào → sx='+sx);
 await pg.screenshot({path:require('os').tmpdir()+'/minkprocut-ux.png'});
 // thanh chỉnh khung
 await pg.locator('.fitbar .fb', {hasText:'Vừa khung'}).click(); await pg.waitForTimeout(200);
 const fb=await q(async()=>{ const S=await import('/js/core/store.js'); const c=S.state.project.tracks.flatMap(t=>t.clips)[0]; return {fit:c.fit,sx:c.transform.sx}; });
 ok(fb.fit==='contain'&&fb.sx===1,'nút Vừa khung đặt contain và xoá kéo giãn '+JSON.stringify(fb));
 // 8. chọn nhiều
 await pg.keyboard.press('Control+a'); await pg.waitForTimeout(100);
 ok((await q(async()=>(await import('/js/core/store.js')).state.selection.length))===3,'Ctrl+A chọn cả 3 clip');
 await pg.keyboard.press('Escape'); await pg.locator('.clip >> nth=0').click(); await pg.locator('.clip >> nth=2').click({modifiers:['Shift']});
 ok((await q(async()=>(await import('/js/core/store.js')).state.selection.length))===3,'Shift+nhấp chọn dải 3 clip');
 await pg.keyboard.press('Escape'); await q(async()=>(await import('/js/core/store.js')).select([]));
 const tb=await pg.locator('.tl-row.visual.main').boundingBox(), c0=await pg.locator('.clip >> nth=0').boundingBox(), c2=await pg.locator('.clip >> nth=2').boundingBox();
 await pg.mouse.move(c2.x+c2.width+60, tb.y+tb.height+30); await pg.mouse.down(); await pg.mouse.move(c0.x+10, tb.y+10,{steps:8}); await pg.mouse.up(); await pg.waitForTimeout(200);
 const ms=await q(async()=>(await import('/js/core/store.js')).state.selection.length); ok(ms>=3,'tô vùng bắt đầu từ dưới track chọn được '+ms+' clip');
 // 9. media chọn nhiều
 await pg.evaluate(()=>[...document.querySelectorAll('#sidetabs button')].find(b=>b.textContent.includes('Media')||b.dataset.tab==='media')?.click()); await pg.waitForTimeout(500);
 await pg.locator('.media-bar button',{hasText:'Chọn tất cả'}).click(); await pg.waitForTimeout(100);
 ok(await pg.locator('.media-item.msel').count()===3,'Chọn tất cả media');
 await pg.locator('.media-bar .primary').click(); await pg.waitForTimeout(300);
 ok((await q(async()=>(await import('/js/core/store.js')).state.project.tracks.flatMap(t=>t.clips).length))===6,'Thêm 3 media đã chọn vào timeline (6 clip)');
 // 10. tab ‹
 await pg.evaluate(()=>{ const t=document.getElementById('sidetabs'); t.scrollLeft=300; }); await pg.waitForTimeout(300);
 ok(await pg.evaluate(()=>getComputedStyle(document.getElementById('tabPrev')).visibility==='visible'),'nút ‹ hiện khi đã cuộn');
 await pg.click('#tabPrev'); await pg.waitForTimeout(700);
 ok(await pg.evaluate(()=>document.getElementById('sidetabs').scrollLeft<300),'nút ‹ cuộn về đầu');
 ok(errs.length===0,'không lỗi trang '+errs.join('|'));
 await b.close();
})();
