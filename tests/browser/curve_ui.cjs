const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,300)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body style="margin:0"><div id=root></div></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 await pg.evaluate(async()=>{ const C=await import('/js/ui/controls.js'), K=await import('/js/core/curves.js'); window.cur=K.defaultCurves(); window.log=[];
   document.getElementById('root').append(C.curveEditor({get:()=>window.cur,onChange:()=>{},onCommit:()=>window.log.push(JSON.stringify(window.cur.m))})); });
 const box=await pg.locator('canvas').boundingBox(); const S=220-16, X=(x)=>box.x+8+x*S, Y=(y)=>box.y+8+(1-y)*S;
 // thêm điểm ở giữa rồi kéo lên (0.5,0.5)->(0.5,0.75)
 await pg.mouse.move(X(.5),Y(.5)); await pg.mouse.down(); await pg.mouse.move(X(.5),Y(.75),{steps:5}); await pg.mouse.up();
 let st=await pg.evaluate(()=>({m:window.cur.m.map(p=>p.map(v=>+v.toFixed(2))),commits:window.log.length}));
 // kéo điểm đầu lên (chỉ đổi y)
 await pg.mouse.move(X(0),Y(0)); await pg.mouse.down(); await pg.mouse.move(X(.3),Y(.2),{steps:4}); await pg.mouse.up();
 const st2=await pg.evaluate(()=>window.cur.m.map(p=>p.map(v=>+v.toFixed(2))));
 // nhấp đúp xoá điểm giữa
 await pg.mouse.dblclick(X(.5),Y(.75));
 const st3=await pg.evaluate(()=>window.cur.m.map(p=>p.map(v=>+v.toFixed(2))));
 // đổi kênh đỏ & thêm điểm
 await pg.getByText('Đỏ',{exact:true}).click(); await pg.mouse.move(X(.5),Y(.5)); await pg.mouse.down(); await pg.mouse.move(X(.5),Y(.3),{steps:3}); await pg.mouse.up();
 const st4=await pg.evaluate(()=>({r:window.cur.r.map(p=>p.map(v=>+v.toFixed(2))),m:window.cur.m.length}));
 console.log(JSON.stringify({afterAdd:st,afterDragEnd:st2,afterDblclick:st3,red:st4})); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
