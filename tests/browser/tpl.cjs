const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(['error'].includes(m.type())) console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body><dialog id=dlg></dialog></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), L=await import('/js/media/library.js'), SH=await import('/js/core/shapes.js'), T=await import('/js/tools/templates.js'), D=await import('/js/core/db.js');
  const p=M.createProject(); p.width=720; p.height=1280; p.fps=24; S.loadProject(p);
  const shape=await L.addMedia(new Blob([SH.shapeSVG('star',{fill:'#ff0'})],{type:'image/svg+xml'}),{type:'image',name:'star',generated:'shape'});
  const user=await L.addMedia(new Blob([SH.shapeSVG('rect',{})],{type:'image/svg+xml'}),{type:'image',name:'ảnh người dùng'});
  const txt=M.createClip('text',{text:'Tiêu đề',duration:3}); txt.start=1;
  const sc=M.createClip('image',{mediaId:shape.id,duration:3}); const uc=M.createClip('image',{mediaId:user.id,duration:5});
  const vid=M.createClip('video'); vid.mediaId='nope'; vid.duration=4;
  p.tracks[0].clips.push(vid,uc); const ov=M.createTrack('visual','Lớp phủ'); ov.clips.push(txt,sc); p.tracks.unshift(ov); S.commit('s');
  const r=await T.saveTemplate('Mẫu thử'); const list=await T.listTemplates();
  const np=await T.instantiateTemplate(r.id);
  const out={saved:r, listLen:list.length, tplMedia:list[0].mediaIds.length, size:[np.width,np.height,np.fps], tracks:np.tracks.map(t=>[t.name,t.clips.map(c=>c.type)]), mediaKeys:Object.keys(np.media).length, oldId:np.id!==p.id};
  const mid=Object.keys(np.media)[0]; out.blobCopied=!!(await D.dbGet('blobs',mid)); out.mediaRemap=np.tracks.flatMap(t=>t.clips).filter(c=>c.mediaId).every(c=>np.media[c.mediaId]);
  await T.deleteTemplate(r.id); out.afterDelete=(await T.listTemplates()).length; out.tplBlobGone=!(await D.dbGet('blobs',`${r.id}:${list[0].mediaIds[0]}`));
  return out;
 });
 console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
