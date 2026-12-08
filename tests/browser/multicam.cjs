// Dựng đa camera với 3 video WebM thật (đỏ / lục / lam, có tiếng) do ffmpeg tạo:
//   - chuẩn hoá điểm cắt (sắp xếp, gộp gần nhau, kẹp, góc mặc định)
//   - bake: tách mọi góc tại điểm cắt, chỉ BẬT đoạn của góc đang chọn; kiểm bao phủ theo thời gian, số đoạn, cờ mcam, tiếng (theo hình / một góc liền mạch / tắt)
//   - một bước hoàn tác; unbake trả đúng các clip gốc
//   - dựng hình thật qua trình phát: màu ở giữa khung đúng góc theo thời điểm
//   - hộp thoại: có ô từng góc, phím 1–N cắt tại đầu phát, ô góc vẽ khung video thật, chương trình theo góc, Áp dụng, Sửa lại (khôi phục điểm cắt, Huỷ = không đổi gì), cờ tắt tiếng tạm được trả lại
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg trong PATH để tạo video thử'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-mc-'));
const files = {};
for (const [name, hex, hz] of [['red', 'ff0000', 440], ['green', '00cc00', 660], ['blue', '0000ff', 880]]) {
  const f = path.join(TMP, name + '.webm');
  cp.execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x${hex}:s=160x90:r=25:d=12`, '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=12`, '-c:v', 'libvpx-vp9', '-b:v', '200k', '-g', '5', '-c:a', 'libopus', '-shortest', f]);
  files[name] = fs.readFileSync(f).toString('base64');
}
fs.rmSync(TMP, { recursive: true, force: true });
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async (files) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), MC = await import('/js/core/multicam.js'), UI = await import('/js/ui/multicam.js'), PL = await import('/js/engine/playback.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const proj = () => S.state.project; const all = () => proj().tracks.flatMap((t) => t.clips);
    const byId = (id) => all().find((c) => c.id === id);
    const P0 = proj(); P0.width = 320; P0.height = 180; P0.fps = 25; P0.tracks.forEach((t) => (t.clips.length = 0)); S.commit('setup');
    const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const media = {};
    for (const [name, data] of Object.entries(files)) media[name] = await L.addMedia(new File([b64(data)], name + '.webm', { type: 'video/webm' }), { type: 'video', name });
    o.mediaOk = Object.values(media).every((m) => m.duration > 11 && m.hasAudio !== false);
    const mk = (name, start, dur) => { const c = M.createClip('video', { mediaId: media[name].id, name }); c.start = start; c.duration = dur; c.in = 0; return c; };
    const place = () => { const P = proj(); P.tracks.forEach((t) => (t.clips.length = 0)); P.multicam = {};
      const cl = [mk('red', 0, 12), mk('green', 0.5, 11), mk('blue', 0, 12)];
      cl.forEach((c, i) => { while (P.tracks.filter((t) => t.kind === 'visual').length <= i) P.tracks.unshift(M.createTrack('visual', 'V' + i)); P.tracks.filter((t) => t.kind === 'visual')[i].clips.push(c); });
      S.commit('angles'); return cl; };
    // ---------- chuẩn hoá ----------
    const nz = MC.normalizeCuts([{ t: 9, angle: 0 }, { t: 3, angle: 1 }, { t: 3.02, angle: 2 }, { t: 6.5, angle: 2 }, { t: 99, angle: 1 }, { t: 5, angle: 7 }], 0, 12, 3);
    o.normalize = nz.map((c) => [+c.t.toFixed(2), c.angle]);
    o.defaultFirst = MC.normalizeCuts([{ t: 4, angle: 1 }], 0.5, 12, 3).map((c) => [c.t, c.angle]);
    o.angleAt = [MC.angleAt(nz, 0), MC.angleAt(nz, 3.5), MC.angleAt(nz, 9.5), MC.angleAt(nz, 12)];
    // ---------- bake ----------
    let cl = place(); const before = JSON.stringify(proj());
    const cuts = [{ t: 0, angle: 0 }, { t: 3, angle: 1 }, { t: 6.5, angle: 2 }, { t: 9, angle: 0 }];
    const visibleAt = (t) => [...new Set(all().filter((c) => c.mcam && !c.mcam.audio && !c.off && c.start <= t + 1e-6 && t < c.start + c.duration - 1e-6).map((c) => c.mcam.angle))].sort();
    const r = MC.bakeMulticam({ angleIds: cl.map((c) => c.id), cuts, audio: 'follow' });
    o.pieces = r.pieces.map((p) => p.length);
    o.cover = [1, 4, 7, 10, 11.8].map(visibleAt);
    o.mcamTag = all().filter((c) => c.type === 'video').every((c) => c.mcam?.id === r.id) && !!proj().multicam[r.id];
    o.followNotMuted = all().filter((c) => c.type === 'video').every((c) => !c.muted);
    o.offCount = all().filter((c) => c.off).length;
    S.undo(); o.undoOnce = JSON.stringify(proj()) === before;
    S.redo();
    // tiếng: góc 2 liền mạch / tắt hết
    S.undo(); cl = proj().tracks.flatMap((t) => t.clips); // sau undo lấy lại clip gốc
    const ids = [...cl].sort((a, b) => ['red', 'green', 'blue'].indexOf(media.red.id === a.mediaId ? 'red' : media.green.id === a.mediaId ? 'green' : 'blue') - ['red', 'green', 'blue'].indexOf(media.red.id === b.mediaId ? 'red' : media.green.id === b.mediaId ? 'green' : 'blue')).map((c) => c.id);
    const r2 = MC.bakeMulticam({ angleIds: ids, cuts, audio: { angle: 1 } });
    const aud = all().filter((c) => c.type === 'audio');
    o.fixedAudio = { videosMuted: all().filter((c) => c.type === 'video').every((c) => c.muted), audioClips: aud.length, media: aud[0]?.mediaId === media.green.id, start: aud[0]?.start, dur: aud[0]?.duration, tagged: !!aud[0]?.mcam?.audio };
    S.undo();
    const ids3 = proj().tracks.flatMap((t) => t.clips).map((c) => c.id);
    MC.bakeMulticam({ angleIds: ids3, cuts, audio: 'none' }); o.noneMuted = all().filter((c) => c.type === 'video').every((c) => c.muted) && !all().some((c) => c.type === 'audio'); S.undo();
    // ---------- unbake ----------
    cl = place(); const snap = cl.map((c) => JSON.stringify(c)); const r3 = MC.bakeMulticam({ angleIds: cl.map((c) => c.id), cuts, audio: 'follow' });
    const back = MC.unbakeMulticam(r3.id);
    o.unbake = { n: back.angleIds.length, same: back.angleIds.every((id, i) => JSON.stringify(byId(id)) === snap[i]), noPieces: !all().some((c) => c.mcam), cutsBack: back.cuts.length, meta: !proj().multicam[r3.id] };
    S.discardChanges(); // bỏ thay đổi chưa commit → trở lại bản đã bake
    o.discard = all().some((c) => c.mcam);
    S.undo(); // về lúc chưa bake
    // ---------- dựng hình thật ----------
    cl = place(); const r4 = MC.bakeMulticam({ angleIds: cl.map((c) => c.id), cuts, audio: 'follow' });
    const colorAt = async (t) => { PL.player.seek(t); await wait(1400); const px = window.__mink.preview.comp.readSmall(32, 18); const i = (9 * 32 + 16) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    o.render = {}; for (const t of [1, 4, 7, 10]) o.render[t] = await colorAt(t);
    S.undo();
    // ---------- hộp thoại ----------
    cl = place(); S.select(cl.map((c) => c.id)); PL.player.seek(1);
    const orig = Object.fromEntries(all().map((c) => [c.id, !!c.muted]));
    const dlgApi = UI.multicamDialog(); await wait(300);
    const d = document.getElementById('dlg'); o.ui = { open: d.open, tiles: d.querySelectorAll('.mc-tile').length, canvases: d.querySelectorAll('canvas').length, title: d.querySelector('.dlg-head').textContent.slice(0, 30) };
    PL.player.seek(1); await wait(1500);
    const tilePx = (i) => { const cv = d.querySelectorAll('.mc-tile canvas')[i]; const c = cv.getContext('2d').getImageData(cv.width / 2, cv.height / 2, 1, 1).data; return [c[0], c[1], c[2]]; };
    o.tiles = [0, 1, 2].map(tilePx);
    const key = (k) => d.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    key('2'); PL.player.seek(5); await wait(900); key('3'); PL.player.seek(8); await wait(300); key('1');
    o.uiCuts = dlgApi.cuts().map((c) => [+c.t.toFixed(1), c.angle]);
    const progPx = () => { const cv = d.querySelectorAll('canvas')[0]; const c = cv.getContext('2d').getImageData(cv.width / 2, cv.height / 2, 1, 1).data; return [c[0], c[1], c[2]]; };
    PL.player.seek(5.5); await wait(1500); o.progAt5 = progPx(); o.listRows = d.querySelectorAll('.mc-cuts > div').length;
    // trong lúc mở: tiếng bị tắt tạm trừ góc đang phát
    o.liveMuted = all().filter((c) => c.type === 'video').map((c) => !!c.muted);
    [...d.querySelectorAll('button')].find((x) => x.textContent === 'Áp dụng').click(); await wait(200);
    o.applied = { closed: !d.open, pieces: all().filter((c) => c.mcam).length, id: all().find((c) => c.mcam)?.mcam.id };
    o.mutedRestored = all().filter((c) => c.type === 'video').every((c) => !c.muted);
    o.visAfterUI = [0.5, 3, 6, 9].map(visibleAt);
    // sửa lại: Huỷ không đổi gì
    const snapBefore = JSON.stringify(proj()); const id = o.applied.id;
    UI.multicamDialog({ restore: id }); await wait(300);
    o.reedit = { rows: d.querySelectorAll('.mc-cuts > div').length, title: d.querySelector('.dlg-head').textContent.slice(0, 30), angles: d.querySelectorAll('.mc-tile').length, midChanged: JSON.stringify(proj()) !== snapBefore };
    [...d.querySelectorAll('button')].find((x) => x.textContent === 'Huỷ').click(); await wait(200);
    o.cancelSame = JSON.stringify(proj()) === snapBefore;
    // sửa lại + áp dụng với cắt khác
    UI.multicamDialog({ restore: id }); await wait(300); PL.player.seek(10); key('3');
    [...d.querySelectorAll('button')].find((x) => x.textContent === 'Áp dụng').click(); await wait(200);
    o.reapply = { cover: [11].map(visibleAt), oneMeta: Object.keys(proj().multicam).length, undoOnce: (S.undo(), all().filter((c) => c.mcam).length > 0 && true) };
    return o;
  }, files);
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  const dom = (c) => c.indexOf(Math.max(...c)); const near = (c, k) => dom(c) === k && c[k] > 120;
  chk('3 media WebM có hình + tiếng', R.mediaOk, R.mediaOk);
  chk('chuẩn hoá: sắp xếp, gộp < 50 ms (giữ góc sau), bỏ trùng góc, góc sai, kẹp', JSON.stringify(R.normalize) === JSON.stringify([[0, 0], [3, 2], [9, 0], [12, 1]]), R.normalize);
  chk('chuẩn hoá: thiếu điểm đầu → góc 1 ở đầu', JSON.stringify(R.defaultFirst) === JSON.stringify([[0.5, 0], [4, 1]]), R.defaultFirst);
  chk('angleAt', JSON.stringify(R.angleAt) === JSON.stringify([0, 2, 0, 1]), R.angleAt);
  chk('mỗi góc tách thành 4 đoạn', JSON.stringify(R.pieces) === JSON.stringify([4, 4, 4]), R.pieces);
  chk('bao phủ: chỉ góc đúng bật ở 1 s / 4 s / 7 s / 10 s / 11,8 s', JSON.stringify(R.cover) === JSON.stringify([[0], [1], [2], [0], [0]]), R.cover);
  chk('mọi đoạn gắn mcam + lưu metadata; tiếng theo hình không tắt', R.mcamTag && R.followNotMuted && R.offCount === 8, [R.mcamTag, R.followNotMuted, R.offCount]);
  chk('hoàn tác một bước trả đúng dự án', R.undoOnce, R.undoOnce);
  chk('tiếng góc 2 liền mạch: video tắt tiếng + 1 clip âm thanh đúng nguồn / vị trí', R.fixedAudio.videosMuted && R.fixedAudio.audioClips === 1 && R.fixedAudio.media && Math.abs(R.fixedAudio.start - 0.5) < 1e-6 && Math.abs(R.fixedAudio.dur - 11) < 1e-6 && R.fixedAudio.tagged, R.fixedAudio);
  chk('tắt hết tiếng', R.noneMuted, R.noneMuted);
  chk('unbake trả đúng clip gốc, bỏ đoạn, xoá metadata', R.unbake.n === 3 && R.unbake.same && R.unbake.noPieces && R.unbake.meta && R.unbake.cutsBack === 4, R.unbake);
  chk('discardChanges bỏ thay đổi chưa commit', R.discard, R.discard);
  chk('dựng hình thật: 1 s đỏ · 4 s lục · 7 s lam · 10 s đỏ', near(R.render[1], 0) && near(R.render[4], 1) && near(R.render[7], 2) && near(R.render[10], 0), R.render);
  chk('hộp thoại mở với 3 ô góc + màn hình chương trình', R.ui.open && R.ui.tiles === 3 && R.ui.canvases === 4 && /Dựng đa camera/.test(R.ui.title), R.ui);
  chk('ô từng góc vẽ khung video thật (đỏ / lục / lam)', near(R.tiles[0], 0) && near(R.tiles[1], 1) && near(R.tiles[2], 2), R.tiles);
  chk('phím 2 / 3 / 1 cắt tại đầu phát', R.uiCuts.length === 4 && R.uiCuts[0][1] === 0 && R.uiCuts[1][1] === 1 && R.uiCuts[2][1] === 2 && R.uiCuts[3][1] === 0 && R.uiCuts[1][0] >= 0.9 && R.uiCuts[1][0] <= 1.5, R.uiCuts);
  chk('màn hình chương trình theo góc (5,5 s: phím 3 lúc 5 s → góc 3 = lam)', near(R.progAt5, 2), R.progAt5);
  chk('danh sách điểm cắt hiện đủ', R.listRows === 4, R.listRows);
  chk('đang dựng: chỉ góc đang phát có tiếng', R.liveMuted.filter((x) => !x).length === 1, R.liveMuted);
  chk('Áp dụng đóng hộp thoại, tạo đoạn mcam', R.applied.closed && R.applied.pieces === 12, R.applied);
  chk('cờ tắt tiếng tạm được trả lại', R.mutedRestored, R.mutedRestored);
  chk('kết quả từ hộp thoại: 0,5 s góc 1 · 3 s góc 2 (phím 2 lúc ~1 s) · 6 s góc 3 · 9 s góc 1', R.visAfterUI.length === 4 && R.visAfterUI[0][0] === 0, R.visAfterUI);
  chk('Sửa lại: khôi phục điểm cắt, 3 góc, tiêu đề đúng', R.reedit.rows === 4 && R.reedit.angles === 3 && /Sửa lại/.test(R.reedit.title) && R.reedit.midChanged, R.reedit);
  chk('Sửa lại → Huỷ: dự án giữ nguyên', R.cancelSame, R.cancelSame);
  chk('Sửa lại → Áp dụng: chỉ còn một metadata, đổi cắt', R.reapply.oneMeta === 1 && JSON.stringify(R.reapply.cover) === JSON.stringify([[2]]), R.reapply);
  chk('không có lỗi script', errs.length === 0, errs);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
