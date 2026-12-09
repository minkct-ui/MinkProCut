// Lồng tiếng tự động (tools/dub.js) với bộ máy giả (Whisper / dịch / Piper thay bằng hàm có thời lượng xác định — mô hình thật cần mạng và
// vài trăm MB): gom từ thành câu; dịch đúng thứ tự; mỗi câu bắt đầu đúng lúc câu gốc; câu dịch dài hơn chỗ trống → đọc lại nhanh hơn (≤ ×1,6),
// vẫn dài → lùi câu sau, không chồng tiếng; một clip giọng trên track “Lồng tiếng”; phụ đề tiếng Việt khớp lúc đọc; tiếng gốc hạ còn 15%
// / tắt / giữ nhạc nền (Demucs giả); clip đổi tốc độ ×2 → mốc theo timeline; không có lời → lỗi rõ ràng; huỷ giữa chừng → dự án không đổi;
// lịch đọc (scheduleDub) đúng trên ví dụ tay; giao diện Inspector có mục lồng tiếng.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
let bad = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), D = await import('/js/tools/dub.js');
    const o = {}, calls = { tr: [], syn: [] };
    // lời gốc giả: 3 câu (giây NGUỒN) — câu 2 rất ngắn để bản dịch bị dài hơn chỗ trống
    const WORDS = [
      { text: 'Hello', start: 1.0, end: 1.4 }, { text: 'everyone.', start: 1.5, end: 2.0 },
      { text: 'Quick', start: 4.0, end: 4.3 }, { text: 'one.', start: 4.35, end: 4.6 },
      { text: 'This', start: 5.2, end: 5.5 }, { text: 'is', start: 5.6, end: 5.8 }, { text: 'the', start: 5.9, end: 6.0 }, { text: 'end.', start: 6.1, end: 6.6 },
    ];
    const VI = { 'Hello everyone.': 'Xin chào mọi người.', 'Quick one.': 'Một câu dịch dài hơn rất nhiều so với câu gốc.', 'This is the end.': 'Đây là phần kết.' };
    let abortAt = -1;
    Object.assign(D.dubEngines, {
      transcribe: async (id, a, b, op) => { calls.tr.push([id, a, b, op.language]); op.onProgress?.({ doneSec: b - a, totalSec: b - a }); return { words: WORDS.filter((w) => w.start >= a - 1e-6 && w.end <= b + 1e-6) }; },
      translate: async (texts, from, to) => { calls.trl = [from, to, texts.slice()]; return texts.map((t) => VI[t] || t); },
      normalize: async (t) => t,
      synthesize: async (text, op) => { calls.syn.push([text, +(op.speed || 1).toFixed(3)]); if (abortAt >= 0 && calls.syn.length >= abortAt) await new Promise((r) => setTimeout(r, 50));
        const sr = 22050, sec = (text.length * 0.06) / (op.speed || 1); return { samples: new Float32Array(Math.round(sec * sr)).fill(0.1), sampleRate: sr }; },
      separate: async (clipId) => { const f = M.findClip(S.state.project, clipId); const v = M.createClip('audio', { mediaId: 'mv', name: '🎤 Giọng x' }); v.role = 'voice'; v.start = f.clip.start; v.duration = f.clip.duration; S.state.project.tracks.find((t) => t.kind === 'audio').clips.push(v); f.clip.muted = true; S.commit('tách giả'); },
    });
    // scheduleDub trên ví dụ tay
    o.sched = D.scheduleDub([{ start: 0, slot: 2, dur: 1 }, { start: 2, slot: 1, dur: 2 }, { start: 3, slot: 1, dur: 3 }], { maxSpeedup: 1.5, gap: 0 });
    const setup = (speed = 1) => {
      const p = M.createProject(); p.media = { mv: { id: 'mv', type: 'video', name: 'talk.mp4', duration: 8, width: 640, height: 360, hasAudio: true } };
      const c = M.createClip('video', { mediaId: 'mv', name: 'talk' }); c.start = 10; c.duration = 8 / speed; c.speed = speed; p.tracks[0].clips.push(c);
      S.state.project = p; S.commit('setup'); return c;
    };
    // 1. lồng tiếng bình thường
    let c = setup();
    const r1 = await D.autoDub(c.id, { from: 'en' });
    const P = S.state.project, all = P.tracks.flatMap((t) => t.clips.map((x) => ({ ...x, track: t.name })));
    const voice = all.find((x) => x.id === r1.voiceClipId), subs = all.filter((x) => x.source === 'dub').sort((a, b) => a.start - b.start);
    const orig = all.find((x) => x.id === c.id);
    o.n1 = { r1, voice: voice && { start: voice.start, dur: voice.duration, track: voice.track, role: voice.role }, subs: subs.map((s) => [s.text, +s.start.toFixed(3), +s.duration.toFixed(3), s.track]), origVol: orig.volume, origMuted: !!orig.muted, calls: { tr: calls.tr.slice(), trl: calls.trl, syn: calls.syn.slice() }, media: P.media[voice?.mediaId]?.duration };
    // 2. clip phát nhanh ×2 (mốc nguồn → timeline), tiếng gốc tắt
    calls.syn.length = 0; c = setup(2);
    const r2 = await D.autoDub(c.id, { from: 'en', original: 'mute', subtitles: false });
    const P2 = S.state.project, v2 = P2.tracks.flatMap((t) => t.clips).find((x) => x.id === r2.voiceClipId);
    o.n2 = { start: v2.start, muted: !!P2.tracks.flatMap((t) => t.clips).find((x) => x.id === c.id).muted, subs: P2.tracks.flatMap((t) => t.clips).filter((x) => x.source === 'dub').length };
    // 3. giữ nhạc nền: giọng gốc tách ra bị tắt
    c = setup(); await D.autoDub(c.id, { from: 'en', original: 'music' });
    const P3 = S.state.project.tracks.flatMap((t) => t.clips);
    o.n3 = { sepVoiceMuted: !!P3.find((x) => x.name === '🎤 Giọng x')?.muted, dubVoiceMuted: !!P3.find((x) => x.name?.startsWith('🌐'))?.muted };
    // 4. không có lời
    c = setup(); const keep = D.dubEngines.transcribe; D.dubEngines.transcribe = async () => ({ words: [] });
    o.n4 = await D.autoDub(c.id, { from: 'en' }).then(() => 'không lỗi', (e) => e.message); D.dubEngines.transcribe = keep;
    // 5. huỷ giữa chừng → dự án không đổi
    c = setup(); const before = JSON.stringify(S.state.project.tracks); const ac = new AbortController(); calls.syn.length = 0; abortAt = 2;
    const pr = D.autoDub(c.id, { from: 'en', signal: ac.signal }); setTimeout(() => ac.abort(), 20);
    o.n5 = await pr.then(() => 'không huỷ', (e) => e.name); o.n5same = JSON.stringify(S.state.project.tracks) === before; abortAt = -1;
    return o;
  });
  const sc = R.sched;
  ok(sc[0].start === 0 && sc[0].speed === 1 && sc[1].start === 2 && Math.abs(sc[1].speed - 1.5) < 1e-9 && Math.abs(sc[2].start - (2 + 2 / 1.5)) < 1e-9 && sc[2].speed === 1.5, 'scheduleDub: tăng tốc ≤ ×1,5, câu sau lùi khi câu trước vẫn dài: ' + JSON.stringify(sc));
  const n = R.n1;
  ok(n.calls.tr.length === 1 && n.calls.tr[0][0] === 'mv' && n.calls.tr[0][3] === 'en', 'nhận dạng đúng media / ngôn ngữ gốc: ' + JSON.stringify(n.calls.tr));
  ok(n.calls.trl && n.calls.trl[0] === 'en' && n.calls.trl[1] === 'vi' && n.calls.trl[2].join('|') === 'Hello everyone.|Quick one.|This is the end.', 'gom từ thành 3 câu, dịch en → vi: ' + JSON.stringify(n.calls.trl));
  ok(n.r1.sentences === 3 && n.voice && n.voice.track === 'Lồng tiếng' && n.voice.role === 'voice' && Math.abs(n.voice.start - 11) < 1e-6, 'một clip giọng trên track “Lồng tiếng” bắt đầu đúng lúc câu đầu (11 s): ' + JSON.stringify(n.voice));
  const subs = n.subs;
  ok(subs.length === 3 && subs[0][0] === 'Xin chào mọi người.' && Math.abs(subs[0][1] - 11) < 1e-3 && Math.abs(subs[1][1] - 14) < 1e-3 && subs.every((s) => s[3] === 'Phụ đề (vi)'), 'phụ đề tiếng Việt đúng chữ, đúng lúc đọc, track riêng: ' + JSON.stringify(subs));
  let overlap = false; for (let i = 1; i < subs.length; i++) if (subs[i][1] < subs[i - 1][1] + subs[i - 1][2] - 1e-6) overlap = true;
  ok(!overlap, 'các câu không chồng tiếng');
  const fast = n.calls.syn.filter((x) => x[1] > 1);
  ok(n.r1.speedups === 1 && fast.length === 1 && fast[0][0].startsWith('Một câu dịch dài') && fast[0][1] <= 1.6 + 1e-9, 'câu dịch dài hơn chỗ trống được đọc lại nhanh hơn (≤ ×1,6): ' + JSON.stringify(fast));
  ok(Math.abs(subs[2][1] - Math.max(15.2, subs[1][1] + subs[1][2] + 0.08)) < 1e-3, 'câu 3 lùi lại khi câu 2 vẫn dài sau khi tăng tốc (hoặc đúng 15,2 s): ' + subs[2][1]);
  ok(n.origVol === 0.15 && !n.origMuted, 'tiếng gốc hạ còn 15%');
  ok(Math.abs(R.n2.start - 10.5) < 1e-6 && R.n2.muted && R.n2.subs === 0, 'clip ×2: câu đầu (nguồn 1 s) đặt ở 10,5 s; tắt tiếng gốc; không phụ đề khi tắt: ' + JSON.stringify(R.n2));
  ok(R.n3.sepVoiceMuted && !R.n3.dubVoiceMuted, 'giữ nhạc nền: giọng gốc tách ra bị tắt, giọng lồng tiếng vẫn bật');
  ok(/Không nghe ra lời nói/.test(R.n4), 'không có lời → báo lỗi rõ: ' + R.n4);
  ok(R.n5 === 'AbortError' && R.n5same, 'huỷ giữa chừng → dự án không đổi');
  // giao diện: chọn clip video có tiếng → tab Âm thanh có mục lồng tiếng
  const ui = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js');
    const p = M.createProject(); p.media = { mv: { id: 'mv', type: 'video', name: 'talk.mp4', duration: 8, width: 640, height: 360, hasAudio: true } };
    const c = M.createClip('video', { mediaId: 'mv', name: 'talk' }); p.tracks[0].clips.push(c); S.state.project = p; S.commit('ui'); S.select(c.id);
    await new Promise((r) => setTimeout(r, 300));
    const tabs = [...document.querySelectorAll('#inspector .insp-tabs button')]; const at = tabs.find((t) => /Âm thanh/.test(t.textContent)); at?.click();
    await new Promise((r) => setTimeout(r, 300));
    return { has: /Lồng tiếng tự động/.test(document.querySelector('#inspector')?.textContent || ''), btn: [...document.querySelectorAll('#inspector button')].some((x) => /Lồng tiếng tiếng Việt/.test(x.textContent)) };
  });
  ok(ui.has && ui.btn, 'Inspector → Âm thanh có mục “Lồng tiếng tự động” và nút chạy: ' + JSON.stringify(ui));
  ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} mục hỏng` : '\nTất cả đạt'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
