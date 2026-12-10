// Tốc độ khung NTSC (23.976 / 29.97 / 59.94): chuẩn hoá, nhãn, và tệp MP4 xuất ra có đúng
// đơn vị thời gian (30000), đúng số khung, khung khoá ~2 giây/lần (trước đây chỉ khung đầu là khoá
// vì i % (29.97*2) không bao giờ = 0; mp4-muxer còn từ chối frameRate không nguyên).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const ok = (c, m) => console.log((c ? 'OK ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage();
  pg.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
  await ctx.route('http://localhost:8123/**', (r) => {
    const u = new URL(r.request().url()); const f = path.join(WEB, decodeURIComponent(u.pathname));
    if (u.pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' });
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: /\.m?js$/.test(f) ? 'text/javascript' : 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  await pg.goto('http://localhost:8123/?nohome=1');
  const res = await pg.evaluate(async () => {
    const U = await import('/js/core/util.js'), M = await import('/js/core/model.js'), S = await import('/js/core/store.js'), X = await import('/js/engine/exporter.js');
    const MP4 = await import('/vendor/mp4box/mp4box.all.mjs');
    const out = {};
    out.norm = [U.normFps(29.97), U.normFps('23.976'), U.normFps(59.94), U.normFps(25), U.normFps(0), U.normFps(47.952)];
    out.labels = U.FPS_CHOICES.map(U.fpsLabel);
    out.ts = [U.fpsTimescale(30000 / 1001), U.fpsTimescale(24000 / 1001), U.fpsTimescale(25), U.fpsTimescale(12.5)];
    const old = M.createProject(); old.fps = 29.97; M.migrateProject(old); out.migrated = old.fps;
    const p = M.createProject({ fps: 29.97 }); p.width = 320; p.height = 180; S.loadProject(p);
    const c = M.createClip('text', { text: 'NTSC', duration: 5 }); c.start = 0; p.tracks[0].clips.push(c); S.commit('t');
    let r = null;
    for (const codec of ['h264', 'vp9']) {
      r = await X.exportVideo(S.state.project, { width: 320, height: 180, fps: p.fps, bitrate: 400000, format: 'mp4', codec, audio: false, hardware: false, t0: 0, t1: 5 }).catch((e) => { out.err = String(e.message || e); return null; });
      if (r?.blob) { out.codec = codec; break; }
    }
    if (!r?.blob) return out;
    const buf = await r.blob.arrayBuffer(); buf.fileStart = 0;
    const f = MP4.createFile();
    const info = await new Promise((res) => { f.onReady = res; f.appendBuffer(buf); f.flush(); });
    const tr = info.videoTracks[0];
    out.timescale = tr.timescale; out.samples = tr.nb_samples;
    const tk = f.getTrackById(tr.id);
    out.deltas = [...new Set(tk.samples.map((s) => s.duration))];
    out.sync = tk.samples.map((s, i) => (s.is_sync ? i : -1)).filter((i) => i >= 0);
    out.durSec = tr.duration / tr.timescale;
    return out;
  });
  console.log(JSON.stringify(res));
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  ok(near(res.norm[0], 30000 / 1001) && near(res.norm[1], 24000 / 1001) && near(res.norm[2], 60000 / 1001) && res.norm[3] === 25 && res.norm[4] === 30 && near(res.norm[5], 48000 / 1001), 'normFps chuẩn hoá NTSC');
  ok(res.labels.join(',') === '23.976,24,25,29.97,30,50,59.94,60', 'nhãn fps');
  ok(res.ts.join(',') === '30000,24000,25,90000', 'đơn vị thời gian MP4');
  ok(near(res.migrated, 30000 / 1001), 'dự án cũ 29.97 → 30000/1001');
  if (!res.timescale) { ok(false, 'xuất MP4 29.97: ' + (res.err || 'không có tệp')); await b.close(); return; }
  ok(res.timescale === 30000, `timescale MP4 = ${res.timescale}`);
  ok(res.samples === Math.round(5 * 30000 / 1001), `số khung = ${res.samples} (5 s × 29.97)`);
  ok(res.deltas.length === 1 && res.deltas[0] === 1001, `mỗi khung 1001/30000 s (${res.deltas})`);
  ok(res.sync.length >= 3 && res.sync[1] === 60, `khung khoá mỗi 60 khung (${res.sync.slice(0, 4)})`);
  await b.close();
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1); });
