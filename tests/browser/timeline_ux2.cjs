const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
// Kiểm sâu chuyển cảnh ở điểm nối & thẻ hiệu ứng: hoàn tác / làm lại, thu phóng, kéo clip làm mất / hiện điểm nối, xoá clip có chuyển cảnh,
// hình thật tại điểm nối (fade = pha trộn hai clip), thẻ hiệu ứng (hiện, chuột phải xoá), kéo mép clip sát chuyển cảnh vẫn chạy.
const ok=(c,m)=>{ if(!c){ console.log('FAIL',m); process.exitCode=1; } else console.log('OK',m); };
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await b.newContext({viewport:{width:1600,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
 await pg.evaluate(async()=>{ (await import('/js/core/perf.js')).perf.eco=false;
   const S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), A=await import('/js/core/actions.js');
   const ids=[];
   for (const col of ['#ff0000','#0000ff']) { const c=document.createElement('canvas'); c.width=640; c.height=360; const g=c.getContext('2d'); g.fillStyle=col; g.fillRect(0,0,640,360);
     const blob=await new Promise(r=>c.toBlob(r,'image/png')); ids.push((await L.addMedia(blob,{type:'image',name:'m'+col+'.png'})).id); }
   const cl=ids.map(id=>A.addMediaClip(id,{noCommit:true,duration:3})); S.commit('t'); S.select([]); });
 const clips=()=>pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips).map(c=>({id:c.id,start:+c.start.toFixed(2),dur:c.duration,tr:c.transitionIn?.type,trd:c.transitionIn?.duration,fx:c.effects.length})); });
 await pg.waitForTimeout(400);
 // thêm chuyển cảnh fade ở điểm nối
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); const c=S.state.project.tracks.flatMap(t=>t.clips)[1]; c.transitionIn={type:'fade',duration:1,params:{}}; S.commit('Thêm chuyển cảnh'); });
 await pg.waitForTimeout(300);
 ok(await pg.locator('.tr-node').count()===1,'có nút chuyển cảnh');
 if (process.env.SHOT) await pg.screenshot({path:process.env.SHOT, clip:{x:0,y:580,width:900,height:200}});
 // hình thật tại điểm nối: giữa chuyển cảnh = pha trộn đỏ + xanh
 const px=async(t)=>pg.evaluate(async(t)=>{ const P=await import('/js/engine/playback.js'); P.player.seek(t); await new Promise(r=>setTimeout(r,700)); const c=document.getElementById('preview'); const g=document.createElement('canvas'); g.width=c.width; g.height=c.height; const x=g.getContext('2d'); x.drawImage(c,0,0); const d=x.getImageData(g.width>>1,g.height>>1,1,1).data; return [d[0],d[1],d[2]]; },t);
 const before=await px(1.0), mid=await px(3.0), after=await px(5.0);
 ok(before[0]>200&&before[2]<60,'trước chuyển cảnh: đỏ '+before);
 ok(after[2]>200&&after[0]<60,'sau chuyển cảnh: xanh '+after);
 ok(mid[0]>60&&mid[2]>60&&mid[0]<200&&mid[2]<200,'giữa điểm nối: pha trộn hai clip '+mid);
 // hoàn tác / làm lại
 await pg.locator('.clip >> nth=0').click(); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(250);
 ok((await clips())[1].tr==='none'&&await pg.locator('.tr-node').count()===0,'Ctrl+Z gỡ chuyển cảnh và nút biến mất');
 await pg.keyboard.press('Control+Shift+z'); await pg.waitForTimeout(250);
 ok((await clips())[1].tr==='fade'&&await pg.locator('.tr-node').count()===1,'làm lại → chuyển cảnh trở lại');
 // thu phóng: nút rộng theo thời lượng
 const w1=(await pg.locator('.tr-node').boundingBox()).width;
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.zoom*=2; S.bus.emit('zoom'); }); await pg.waitForTimeout(250);
 const w2=(await pg.locator('.tr-node').boundingBox()).width;
 ok(w2>w1*1.7,'phóng to timeline → nút chuyển cảnh rộng ra '+w1.toFixed(0)+' → '+w2.toFixed(0));
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); S.state.zoom/=2; S.bus.emit('zoom'); }); await pg.waitForTimeout(250);
 // kéo clip 2 ra xa → hết liền kề: nút biến mất, thẻ ở đầu clip xuất hiện, chuyển cảnh vẫn nằm trên clip
 const c2=await pg.locator('.clip >> nth=1').boundingBox();
 await pg.mouse.move(c2.x+c2.width/2,c2.y+c2.height/2); await pg.mouse.down(); await pg.mouse.move(c2.x+c2.width/2+120,c2.y+c2.height/2,{steps:6}); await pg.mouse.up(); await pg.waitForTimeout(300);
 const after2=await clips();
 ok(after2[1].start>3.2&&await pg.locator('.tr-node').count()===0&&await pg.locator('.clip .tr-badge').count()===1,'kéo clip ra xa → thẻ ở đầu clip thay cho nút điểm nối '+JSON.stringify(after2[1]));
 await pg.keyboard.press('Control+z'); await pg.waitForTimeout(250);
 ok(await pg.locator('.tr-node').count()===1,'hoàn tác việc kéo → nút điểm nối trở lại');
 // thẻ hiệu ứng
 await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'), A=await import('/js/core/actions.js'), SH=await import('/js/render/shaders.js'); const c=S.state.project.tracks.flatMap(t=>t.clips)[0]; const k=Object.keys(SH.EFFECTS)[0]; c.effects.push(A.newEffect(k,SH.EFFECTS[k])); S.commit('fx'); });
 await pg.waitForTimeout(300);
 ok(await pg.locator('.fx-chip').count()===1,'clip có hiệu ứng hiện một thẻ');
 await pg.locator('.fx-chip').click({button:'right'}); await pg.waitForTimeout(150);
 await pg.locator('.ctxmenu .cm-i', {hasText:'Xoá'}).click(); await pg.waitForTimeout(250);
 ok((await clips())[0].fx===0&&await pg.locator('.fx-chip').count()===0,'chuột phải thẻ → Xoá gỡ hiệu ứng');
 // kéo mép phải clip 1 sát chuyển cảnh vẫn rút ngắn được
 const c1=await pg.locator('.clip >> nth=0').boundingBox(); const d0=(await clips())[0].dur;
 await pg.mouse.move(c1.x+c1.width-3,c1.y+8); await pg.mouse.down(); await pg.mouse.move(c1.x+c1.width-60,c1.y+8,{steps:6}); await pg.mouse.up(); await pg.waitForTimeout(250);
 ok((await clips())[0].dur<d0-0.3,'kéo mép clip (phía trên nút chuyển cảnh) vẫn cắt tỉa được '+d0+' → '+(await clips())[0].dur);
 // xoá clip 2 (có chuyển cảnh): không lỗi, không còn nút
 await pg.locator('.clip >> nth=1').click(); await pg.keyboard.press('Delete'); await pg.waitForTimeout(300);
 ok((await clips()).length===1&&await pg.locator('.tr-node').count()===0&&await pg.locator('.tr-add-node').count()===0,'xoá clip phía sau → không còn nút điểm nối');
 ok(errs.length===0,'không lỗi trang '+errs.join('|'));
 await b.close();
})();
