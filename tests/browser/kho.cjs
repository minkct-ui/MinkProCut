// Kho tài nguyên: nhập .zip (có thư mục con, mục nén deflate + stored, zip64 không cần), phân loại âm thanh / video / ảnh / LUT, chống trùng,
// lọc theo nhóm, thêm vào timeline bằng nhấp và kéo thả, còn sau khi tải lại, xoá.
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path'), os=require('os'), cp=require('child_process');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
const MIME={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kho-')); const src=path.join(tmp,'src'); fs.mkdirSync(path.join(src,'Video ngang'),{recursive:true}); fs.mkdirSync(path.join(src,'Âm thanh'),{recursive:true}); fs.mkdirSync(path.join(src,'LUT'),{recursive:true}); fs.mkdirSync(path.join(src,'__MACOSX'),{recursive:true});
 const py=`
import wave,struct,math,sys,os
def tone(p,f,sec=0.6):
    w=wave.open(p,'w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050)
    w.writeframes(b''.join(struct.pack('<h',int(8000*math.sin(2*math.pi*f*i/22050))) for i in range(int(22050*sec)))); w.close()
s=sys.argv[1]; tone(os.path.join(s,'Âm thanh','Whoosh Boom.wav'),220); tone(os.path.join(s,'Âm thanh','Ding.wav'),880,0.3)
open(os.path.join(s,'LUT','warm.cube'),'w').write('LUT_3D_SIZE 2\\n'+'\\n'.join(' '.join(str(min(1,x*1.1)) for x in (r,g,b)) for b in (0,1) for g in (0,1) for r in (0,1)))
open(os.path.join(s,'readme.txt'),'w').write('bỏ qua')
open(os.path.join(s,'__MACOSX','junk.wav'),'w').write('x')`;
 fs.writeFileSync(path.join(tmp,'mk.py'),py); cp.execSync(`python3 -I ${path.join(tmp,'mk.py')} ${src}`);
 const br=await chromium.launch({args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const ctx=await br.newContext({viewport:{width:1500,height:900}}); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,200)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); let p=u.pathname==='/'?'/index.html':u.pathname; const f=path.join(WEB,decodeURIComponent(p));
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:MIME[path.extname(f)]||'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
 // video webm + png tạo trong trình duyệt rồi ghi vào thư mục nguồn
 const files=await pg.evaluate(async()=>{ const c=document.createElement('canvas'); c.width=320;c.height=180; const g=c.getContext('2d'); g.fillStyle='#246'; g.fillRect(0,0,320,180);
   const png=await new Promise(r=>c.toBlob(r,'image/png')); const stream=c.captureStream(15); const rec=new MediaRecorder(stream,{mimeType:'video/webm'}); const ch=[]; rec.ondataavailable=e=>ch.push(e.data); rec.start();
   for(let i=0;i<12;i++){ g.fillStyle='#246'; g.fillRect(0,0,320,180); g.fillStyle='#fa0'; g.fillRect(i*20,60,40,40); await new Promise(r=>setTimeout(r,70)); } await new Promise(r=>{ rec.onstop=r; rec.stop(); });
   const b64=async(b)=>{ const a=new Uint8Array(await b.arrayBuffer()); let s=''; for(const x of a) s+=String.fromCharCode(x); return btoa(s); }; return {png:await b64(png), webm:await b64(new Blob(ch,{type:'video/webm'}))}; });
 fs.writeFileSync(path.join(src,'Video ngang','clip1.webm'),Buffer.from(files.webm,'base64')); fs.writeFileSync(path.join(src,'Video ngang','poster.png'),Buffer.from(files.png,'base64'));
 const zip=path.join(tmp,'Kho.zip'); cp.execSync(`cd ${src} && python3 -c "
import zipfile,os,sys
z=zipfile.ZipFile('${zip}','w')
for root,_,fs_ in os.walk('.'):
    for f in fs_:
        p=os.path.join(root,f); z.write(p, p[2:], compress_type=zipfile.ZIP_STORED if f.endswith('.webm') else zipfile.ZIP_DEFLATED)
z.close()"`);
 const out={};
 await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=kho]').click()); await pg.waitForTimeout(600);
 out.links=await pg.evaluate(()=>[...document.querySelectorAll('.kho-links a')].map(a=>a.href.slice(0,50)));
 const inp=pg.locator('input[type=file][accept*=".zip"]').first(); await inp.setInputFiles(zip); await pg.waitForTimeout(6000);
 out.status=await pg.evaluate(()=>document.querySelector('.kho-actions').parentElement.textContent.match(/Đã nhập[^.]*/)?.[0]);
 out.lists=await pg.evaluate(async()=>{ const A=await import('/js/store/assetlib.js'), L=await import('/js/store/lutlib.js'); const s=await A.listAssets('sfx'), v=await A.listAssets('vid'); return { sfx:s.map(a=>[a.name,a.group,+a.duration.toFixed(2)]), vid:v.map(a=>[a.name,a.group,a.type]), luts:(await L.listLuts()).length }; });
 // nhập lại: phải bỏ qua trùng
 await inp.setInputFiles(zip); await pg.waitForTimeout(3000);
 out.again=await pg.evaluate(()=>document.querySelector('.kho-actions').parentElement.textContent.match(/Đã nhập[^\n]*?(?=Lưu ý|Trong kho)/)?.[0]);
 out.rows=await pg.locator('.kho-row').count();
 // nhấp một dòng âm thanh → clip audio trên timeline
 await pg.locator('.kho-row').first().click(); await pg.waitForTimeout(800);
 out.afterClick=await pg.evaluate(async()=>{ const S=await import('/js/core/store.js'); return S.state.project.tracks.flatMap(t=>t.clips.map(c=>[c.type,c.name,+c.duration.toFixed(2)])); });
 // chuyển sang Video & ảnh, thả (applyDrop) clip video
 await pg.locator('.seg button:has-text("Video & ảnh")').click(); await pg.waitForTimeout(500);
 out.tiles=await pg.locator('.tile.ovl').count(); out.chips=await pg.locator('.kho-chips .chip').allTextContents();
 out.dropRes=await pg.evaluate(async()=>{ const D=await import('/js/ui/dropfx.js'), A=await import('/js/store/assetlib.js'), S=await import('/js/core/store.js'); const v=(await A.listAssets('vid')).find(a=>a.type==='video'); const ok=D.applyDrop({kind:'asset',id:v.id,k:'vid',name:v.name},{time:3}); await new Promise(r=>setTimeout(r,1200)); return [ok,S.state.project.tracks.flatMap(t=>t.clips.map(c=>[c.type,c.name,+c.start.toFixed(2)]))]; });
 await pg.reload(); await pg.waitForTimeout(2000); await pg.evaluate(()=>document.querySelector('#sidetabs button[data-tab=kho]').click()); await pg.waitForTimeout(800);
 out.afterReload=await pg.locator('.kho-row').count();
 console.log(JSON.stringify({...out,errs},null,0)); await br.close(); process.exit(0);
})().catch(e=>{console.log('FAIL',e.message.slice(0,800)); process.exit(1)});
