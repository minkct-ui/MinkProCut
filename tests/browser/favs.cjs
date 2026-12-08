// Yêu thích (★) và gần đây (🕘) trong tab Hiệu ứng: bấm ☆, nhóm “Yêu thích” có mục, nhấp ô → vào “Gần đây”, còn sau khi tải lại trang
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
 const openFx=async()=>{ await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=effects]').click()); await pg.waitForTimeout(500); };
 const cat=(name)=>pg.evaluate((n)=>{ const b=[...document.querySelectorAll('.catbtn')].find(x=>x.textContent===n); b?.click(); return !!b; },name);
 const tiles=()=>pg.evaluate(()=>[...document.querySelectorAll('.cat-results .tile.thumbtile .nm')].map(x=>x.textContent).slice(0,6));
 await openFx();
 out.cats=await pg.evaluate(()=>[...document.querySelectorAll('.catbtn')].map(x=>x.textContent).slice(0,5));
 await cat('★ Yêu thích'); out.emptyHint=await pg.evaluate(()=>document.querySelector('.cat-results .hint')?.textContent);
 await cat('Tất cả'); await pg.waitForTimeout(200);
 // sao: ô đầu và ô thứ 3
 await pg.evaluate(()=>{ const t=[...document.querySelectorAll('.cat-results .tile.thumbtile')]; t[0].querySelector('.fav').click(); t[2].querySelector('.fav').click(); });
 out.starred=await pg.evaluate(()=>[...document.querySelectorAll('.cat-results .tile.thumbtile .fav.on')].length);
 await cat('★ Yêu thích'); out.fav=await tiles();
 // nhấp một ô ở nhóm Tất cả → Gần đây
 await cat('Tất cả'); const nm=await pg.evaluate(()=>{ const t=document.querySelectorAll('.cat-results .tile.thumbtile')[5]; const n=t.querySelector('.nm').textContent; t.click(); return n; });
 await cat('🕘 Gần đây'); out.recent=[nm,await tiles()];
 // lưu lâu dài
 await pg.reload(); await pg.waitForTimeout(2000); await openFx(); await cat('★ Yêu thích'); out.favAfterReload=await tiles(); await cat('🕘 Gần đây'); out.recentAfterReload=await tiles();
 await pg.screenshot({path:'/tmp/favs.png'});
 out.errs=errs; console.log(JSON.stringify(out)); await b.close();
})();
