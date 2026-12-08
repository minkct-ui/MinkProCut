// Giao diện điện thoại (390×800, cảm ứng): không tràn ngang, thanh dưới 4 nút, bảng Công cụ / Chi tiết trượt lên và đóng lại, nút Thêm mở chọn file; máy tính để bàn không bị ảnh hưởng
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const route=(ctx)=>ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 const errs=[]; const out={};
 const ctx=await b.newContext({viewport:{width:390,height:800},deviceScaleFactor:2,hasTouch:true,isMobile:true}); const pg=await ctx.newPage(); pg.on('pageerror',e=>errs.push(String(e).slice(0,200))); await route(ctx);
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 const box=(s)=>pg.evaluate((s)=>{ const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return { w:Math.round(r.width), h:Math.round(r.height), top:Math.round(r.top), bottom:Math.round(r.bottom), display:cs.display }; },s);
 out.overflow=await pg.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 out.mnav=await box('#mnav'); out.timeline=await box('#timelineWrap'); out.viewer=await box('.viewer'); out.tools0=(await box('.toolpanel')).display;
 await pg.tap('#mnav button[data-mv=tools]'); await pg.waitForTimeout(300); out.tools1=await box('.toolpanel');
 await pg.tap('#mnav button[data-mv=detail]'); await pg.waitForTimeout(300); out.detail=[(await box('.toolpanel')).display,(await box('.inspector')).display];
 await pg.tap('#mnav button[data-mv=detail]'); await pg.waitForTimeout(200); out.closed=[(await box('.toolpanel')).display,(await box('.inspector')).display];
 const fc=pg.waitForEvent('filechooser',{timeout:3000}).then(()=>true,()=>false); await pg.tap('#mAdd'); out.addOpensPicker=await fc;
 out.btnSize=(await box('#tSplit')).h;
 await ctx.close();
 const c2=await b.newContext({viewport:{width:1500,height:900}}); const p2=await c2.newPage(); p2.on('pageerror',e=>errs.push(String(e).slice(0,200))); await route(c2);
 await p2.goto('http://localhost:8123/?nohome=1'); await p2.waitForTimeout(1500);
 out.desktopMnav=await p2.evaluate(()=>getComputedStyle(document.querySelector('#mnav')).display);
 out.desktopCols=await p2.evaluate(()=>getComputedStyle(document.querySelector('.workspace')).gridTemplateColumns.split(' ').length);
 out.errs=errs; console.log(JSON.stringify(out)); await b.close();
})();
