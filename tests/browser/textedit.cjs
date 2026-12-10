const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 pg.on('console',m=>{ if(m.type()==='error') console.log('[page]',m.text().slice(0,200)); }); pg.on('pageerror',e=>console.log('pageerror',String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body><dialog id=dlg></dialog></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), T=await import('/js/tools/textedit.js');
  const p=M.createProject(); S.loadProject(p);
  // video 0..10 (một clip), âm thanh 0..10, phụ đề 4 dòng
  const v=M.createClip('video'); v.mediaId='m'; v.start=0; v.duration=10; v.in=0; p.tracks[0].clips.push(v);
  const au=M.createClip('audio'); au.mediaId='m'; au.start=0; au.duration=10; au.in=0; const at=M.createTrack('audio','Âm'); at.clips.push(au); p.tracks.push(at);
  const st=M.createTrack('visual','Phụ đề'); p.tracks.unshift(st);
  const caps=[[0,2,'Một'],[2,4,'Hai'],[4.5,6,'Ba'],[7,9,'Bốn']].map(([s,e,t])=>{const c=M.createClip('text',{text:t,duration:e-s}); c.start=s; c.name='Phụ đề'; c.source='whisper'; st.clips.push(c); return c;});
  p.markers.push({id:'a',time:1,label:'a'},{id:'b',time:5,label:'b'},{id:'c',time:8,label:'c'});
  S.commit('setup');
  const lines=T.captionLines().map(l=>l.text);
  const D=await import('/js/ui/dialogs.js'); D.textEditDialog();
  const dl=document.getElementById('dlg'); const cbs=[...dl.querySelectorAll('input[type=checkbox]')];
  const before=dl.querySelector('.dim.small').textContent; cbs[1].click(); cbs[2].click(); const mid=dl.querySelector('.dim.small').textContent;
  const cutBtn=[...dl.querySelectorAll('button')].find(b=>b.textContent.includes('Cắt')); const dis=cutBtn.disabled; cutBtn.click(); const sec=3.5; const uiNote={rows:cbs.length,before,mid,dis,closed:!dl.open}; // cắt 2..4 và 4.5..6 → nối 4→4.5 thành 2..6
  const P=S.state.project; const dump=(k)=>P.tracks.filter(t=>t.kind===k||t.name==='Phụ đề').flatMap(t=>t.clips.map(c=>[c.type,c.text||'',+c.start.toFixed(2),+c.duration.toFixed(2),+(c.in||0).toFixed(2)]));
  const out={uiNote,lines,sec,dur:+M.projectDuration(P).toFixed(2)};
  out.video=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='video').map(c=>[+c.start.toFixed(2),+c.duration.toFixed(2),+c.in.toFixed(2)]);
  out.audio=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='audio').map(c=>[+c.start.toFixed(2),+c.duration.toFixed(2),+c.in.toFixed(2)]);
  out.caps=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='text').map(c=>[c.text,+c.start.toFixed(2),+c.duration.toFixed(2)]);
  out.markers=P.markers.map(m=>[m.id,m.time]);
  out.filler=T.suggestRemovable([{id:1,text:'Xin chào các bạn'},{id:2,text:'Ừm...'},{id:3,text:'à, ờ'},{id:4,text:'Hôm nay mình làm video'},{id:5,text:'Hôm nay mình làm video'},{id:6,text:'Ừ'},{id:7,text:'Ừ thì mình bắt đầu'}]); // mong đợi [2,3,5,6]
  S.undo(); out.afterUndoVideo=S.state.project.tracks.flatMap(t=>t.clips).filter(c=>c.type==='video').length;
  return out;
 });
 console.log(JSON.stringify(res));
 const ok=(c,m)=>console.log((c?'OK ':'FAIL ')+m); const J=JSON.stringify;
 ok(res.lines.join('|')==='Một|Hai|Ba|Bốn','đọc 4 dòng phụ đề');
 ok(res.uiNote.rows===4&&/2 dòng/.test(res.uiNote.mid)&&res.uiNote.closed,'hộp thoại chọn 2 dòng rồi cắt');
 ok(res.dur===6.5,'thời lượng còn 6.5 s (cắt 2–4 và 4.5–6, gộp thành 2–6)');
 ok(J(res.video)==='[[0,2,0],[2,0.5,4],[2.5,4,6]]'&&J(res.audio)===J(res.video),'video + âm thanh cắt khớp nhau');
 ok(J(res.caps)==='[["Một",0,2],["Bốn",3.5,2]]','phụ đề bị cắt biến mất, phần sau dồn lên');
 ok(J(res.markers)==='[["a",1],["c",4.5]]','điểm đánh dấu trong vùng cắt bị bỏ, phía sau dời theo');
 ok(J(res.filler)==='[2,3,5,6]','gợi ý bỏ từ đệm / câu lặp');
 ok(res.afterUndoVideo===1,'hoàn tác về 1 clip video');
 await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
