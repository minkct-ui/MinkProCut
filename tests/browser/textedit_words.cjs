// Chỉnh theo từng từ: phụ đề có mốc từ (words) → bấm từ để bỏ; dòng bị cắt giữa được tách thành mảnh đúng chữ; video/âm thanh cắt đúng đoạn; tách clip phụ đề chia chữ theo từ
const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const WEB=process.env.WEB||path.resolve(__dirname,'../../web');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']}); const ctx=await b.newContext(); const pg=await ctx.newPage();
 const errs=[]; pg.on('pageerror',e=>errs.push(String(e).slice(0,300)));
 await ctx.route('http://localhost:8123/**', r=>{ const u=new URL(r.request().url()); const f=path.join(WEB,decodeURIComponent(u.pathname));
   if(u.pathname==='/') return r.fulfill({contentType:'text/html',body:'<html><body><dialog id=dlg></dialog></body></html>'});
   fs.existsSync(f)&&fs.statSync(f).isFile()? r.fulfill({body:fs.readFileSync(f),contentType:(f.endsWith('.js')||f.endsWith('.mjs'))?'text/javascript':'application/octet-stream'}) : r.fulfill({status:404}); });
 await pg.goto('http://localhost:8123/?nohome=1');
 const res=await pg.evaluate(async()=>{
  const M=await import('/js/core/model.js'), S=await import('/js/core/store.js'), T=await import('/js/tools/textedit.js'), A=await import('/js/core/actions.js');
  const p=M.createProject(); S.loadProject(p);
  const v=M.createClip('video'); v.mediaId='m'; v.start=0; v.duration=10; v.in=0; p.tracks[0].clips.push(v);
  const au=M.createClip('audio'); au.mediaId='m'; au.start=0; au.duration=10; au.in=0; const at=M.createTrack('audio','Âm'); at.clips.push(au); p.tracks.push(at);
  const st=M.createTrack('visual','Phụ đề'); p.tracks.unshift(st);
  // dòng 1: 0..4 "xin chào ừm các bạn" (4 từ, mỗi từ 1s); dòng 2: 5..8 "hôm nay mình làm" (từ 5-6,6-7,7-8,... ) ; dòng 3 không có từ: 8..10 "SRT"
  const W=(arr)=>arr.map(([t,s,e])=>({text:t,start:s,end:e}));
  const mk=(s,e,text,words)=>{ const c=M.createClip('text',{text,duration:e-s}); c.start=s; c.name='Phụ đề'; c.source='whisper'; if(words){c.words=W(words); c.wordsBase=s;} st.clips.push(c); return c; };
  mk(0,4,'xin chào ừm các bạn',[['xin',0,1],['chào',1,2],['ừm',2,3],['các',3,4]]);
  mk(5,8,'hôm nay mình',[['hôm',5,6],['nay',6,7],['mình',7,8]]);
  mk(8,10,'SRT dòng');
  S.commit('setup');
  const out={};
  const lines=T.captionLines(); out.nWords=lines.map(l=>l.words?l.words.length:null);
  out.fillers=[...T.suggestFillerWords(lines)].map(([id,s])=>[...s]);
  const D=await import('/js/ui/dialogs.js'); D.textEditDialog();
  const dl=document.getElementById('dlg');
  const sp=[...dl.querySelectorAll('.wd')]; out.spans=sp.map(x=>x.textContent);
  sp[2].click();          // bỏ "ừm"  (2..3)
  sp[5].click();          // bỏ "nay" (6..7)
  out.info=dl.querySelector('.dim.small').textContent;
  out.cut=[...dl.querySelectorAll('.wd.cut')].map(x=>x.textContent);
  const cutBtn=[...dl.querySelectorAll('button')].find(b=>b.textContent.includes('Cắt')); cutBtn.click();
  const P=S.state.project;
  out.caps=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='text').map(c=>[c.text,+c.start.toFixed(2),+c.duration.toFixed(2),c.words?c.words.length:0]);
  out.video=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='video').map(c=>[+c.start.toFixed(2),+c.duration.toFixed(2),+c.in.toFixed(2)]);
  out.audio=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='audio').map(c=>[+c.start.toFixed(2),+c.duration.toFixed(2),+c.in.toFixed(2)]);
  out.dur=+M.projectDuration(P).toFixed(2);
  // sau cắt: mở lại hộp thoại → từ còn lại đúng mốc
  const lines2=T.captionLines(); out.after=lines2.map(l=>l.words?l.words.map(w=>[w.text,+w.start.toFixed(2),+w.end.toFixed(2)]):null);
  // tách clip phụ đề ở giữa → chữ chia theo từ
  const first=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='text').sort((a,b)=>a.start-b.start)[0]; const tr=P.tracks.find(t=>t.clips.includes(first));
  A.splitAt(first,tr,first.start+1.5); out.split=P.tracks.flatMap(t=>t.clips).filter(c=>c.type==='text').sort((a,b)=>a.start-b.start).map(c=>[c.text,+c.start.toFixed(2),+c.duration.toFixed(2)]);
  S.undo(); out.undoVideo=S.state.project.tracks.flatMap(t=>t.clips).filter(c=>c.type==='video').map(c=>[+c.start.toFixed(2),+c.duration.toFixed(2)]);
  return out;
 });
 res.errs=errs; console.log(JSON.stringify(res)); await b.close();
})().catch(e=>{console.log('FAIL',e.message.slice(0,500)); process.exit(1)});
