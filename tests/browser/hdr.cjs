// HDR → SDR (video HLG / PQ, BT.2020 10-bit): 
//   - công thức tham chiếu khớp các mốc chuẩn (PQ 58% ≈ 203 nit, 75% ≈ 1000 nit; HLG 75% ≈ 203 nit)
//   - nhận diện khi nhập: meta.hdr = 'pq' | 'hlg', video SDR không bị gắn
//   - bộ chuyển GPU (YUV 10-bit thô → tone-map) khớp công thức tham chiếu trên dải xám và một màu có sắc, cả PQ lẫn HLG, cả đường readPixels lẫn canvas
//   - khung xem trước (bộ dựng hình) dùng bộ chuyển; tắt (clip.hdr.off) thì trở về chuyển đổi của Chromium (khác hẳn)
//   - xuất file: ExportProvider chuyển HDR → SDR; kết quả giải mã lại khớp khung xem trước
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg trong PATH để tạo video HDR thử'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-hdr-'));
const files = {};
const mk = (name, trc, prim, cs, geq) => {
  const f = path.join(TMP, name + '.webm');
  cp.execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=320x90:r=25:d=2,format=yuv420p10le,geq=${geq},setparams=color_primaries=${prim}:color_trc=${trc}:colorspace=${cs}:range=tv`, '-c:v', 'libvpx-vp9', '-profile:v', '2', '-pix_fmt', 'yuv420p10le', '-b:v', '4M', '-g', '5',
    '-color_primaries', prim, '-color_trc', trc, '-colorspace', cs, '-color_range', 'tv', '-t', '2', f]);
  const tag = cp.execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=color_transfer', '-of', 'default=nw=1:nk=1', f]).toString().trim();
  if (tag !== trc) { console.log(`SKIP ffmpeg (${cp.execFileSync('ffmpeg', ['-version']).toString().split('\n')[0]}) không ghi được thẻ màu ${trc} vào WebM (đọc lại: ${tag})`); process.exit(0); }
  files[name] = fs.readFileSync(f).toString('base64');
};
const RAMP = "lum='64+X/W*876':cb=512:cr=512";
mk('pq', 'smpte2084', 'bt2020', 'bt2020nc', RAMP); mk('hlg', 'arib-std-b67', 'bt2020', 'bt2020nc', RAMP); mk('sdr', 'bt709', 'bt709', 'bt709', RAMP);
mk('pqc', 'smpte2084', 'bt2020', 'bt2020nc', "lum='300+X/W*400':cb=640:cr=420"); // màu có sắc ở độ sáng vừa
let PROBE = ''; try { PROBE = cp.execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=pix_fmt,color_space,color_transfer,color_primaries,color_range,profile', '-of', 'compact', path.join(TMP, 'pq.webm')]).toString().trim() + ' | ' + cp.execFileSync('ffmpeg', ['-version']).toString().split('\n')[0]; } catch (e) { PROBE = 'ffprobe lỗi'; }
fs.rmSync(TMP, { recursive: true, force: true });
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1300, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  pg.on('console', (m) => { if (m.type() === 'warning' && /HDR/.test(m.text())) errs.push('warn: ' + m.text().slice(0, 160)); });
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  if (process.env.HDR_DUMP) await pg.evaluate(() => { window.__dump = 1; });
  const R = await pg.evaluate(async (files) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), H = await import('/js/render/hdr.js'), C = await import('/js/render/compositor.js'), X = await import('/js/engine/exporter.js'), PL = await import('/js/engine/playback.js');
    (await import('/js/core/perf.js')).perf.eco = false;
    const o = {}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // ---------- mốc chuẩn của công thức tham chiếu ----------
    const pqNits = (e) => { const m1 = 2610 / 16384, m2 = 2523 / 4096 * 128, c1 = 3424 / 4096, c2 = 2413 / 4096 * 32, c3 = 2392 / 4096 * 32, p = Math.pow(e, 1 / m2); return 10000 * Math.pow(Math.max(p - c1, 0) / (c2 - c3 * p), 1 / m1); };
    o.pq = [pqNits(0.5081), pqNits(0.58), pqNits(0.7518)].map((v) => +v.toFixed(0));
    const hp = { trc: 'hlg', peak: 1000, white: 203, sat: 1, method: 'mobius' };
    o.hlgWhite = H.tonemapRef([0.75, 0.75, 0.75], { ...hp, method: 'clip' })[0]; // trắng chuẩn HLG (75%) = 203 nit → khi không nén = trắng SDR (255)
    o.hlgWhiteMobius = H.tonemapRef([0.75, 0.75, 0.75], hp)[0];
    o.pqBlack = H.tonemapRef([0, 0, 0], { ...hp, trc: 'pq' })[0];
    o.mobius = [H.mobius(0.2, 4.9), +H.mobius(1, 4.9).toFixed(3), +H.mobius(4.9, 4.9).toFixed(3)];
    // ---------- nhập: nhận diện HDR ----------
    const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const media = {};
    for (const [name, data] of Object.entries(files)) media[name] = await L.addMedia(new File([b64(data)], name + '.webm', { type: 'video/webm' }), { type: 'video', name });
    for (let i = 0; i < 300 && !(media.pq.hdr && media.hlg.hdr && media.pqc.hdr); i++) await wait(100); // runner CI chậm: đợi tới 30 s
    if (!(media.pq.hdr && media.hlg.hdr)) { try { const v = document.createElement('video'); v.muted = true; v.src = L.runtime.get(media.pq.id).url; await new Promise((r) => { v.onloadeddata = r; v.onerror = r; v.load(); }); const f = new VideoFrame(v, { timestamp: 0 }); o.diag = { fmt: f.format, cs: f.colorSpace && JSON.parse(JSON.stringify(f.colorSpace)), rs: v.readyState, ua: navigator.userAgent.slice(-40) }; f.close(); } catch (e) { o.diag = { err: String(e).slice(0, 200) }; } }
    o.detect = { pq: media.pq.hdr, hlg: media.hlg.hdr, pqc: media.pqc.hdr, sdr: media.sdr.hdr ?? null };
    // ---------- bộ chuyển GPU vs tham chiếu ----------
    const vid = async (name) => { const v = document.createElement('video'); v.muted = true; v.src = L.runtime.get(media[name].id).url; await new Promise((r) => { v.onloadeddata = r; v.load(); }); v.currentTime = 0.4; await new Promise((r) => (v.onseeked = r)); return v; };
    const conv = H.sharedConverter(); o.convOk = !!conv;
    const lim = (v, bits = 10) => v; // tín hiệu limited-range đã là mã 10-bit
    const refFor = (kind, yCode, cbCode, crCode) => { // E' từ YUV (BT.2020 NCL, limited 10-bit) rồi tonemapRef
      const y = (yCode - 64) / 876, cb = (cbCode - 512) / 896, cr = (crCode - 512) / 896;
      const rgb = [y + 1.4746 * cr, y - 0.16455312684366 * cb - 0.57135312684366 * cr, y + 1.8814 * cb].map((v) => Math.min(1, Math.max(0, v)));
      return H.tonemapRef(rgb, { trc: kind, peak: 1000, white: 203, sat: 1, method: 'mobius' });
    };
    o.conv = {};
    for (const [name, kind, mode] of [['pq', 'pq', 'gray'], ['hlg', 'hlg', 'gray'], ['pqc', 'pq', 'color']]) {
      const v = await vid(name); const vf = new VideoFrame(v, { timestamp: 0 });
      const info = { format: vf.format, cs: vf.colorSpace && { p: vf.colorSpace.primaries, t: vf.colorSpace.transfer, m: vf.colorSpace.matrix } };
      const w = vf.visibleRect.width, h = vf.visibleRect.height, buf = new Uint8Array(w * h * 4);
      const params = { trc: kind, peak: 1000, white: 203, sat: 1, method: 'mobius' };
      await conv.toRgba(vf, params, buf);
      const cvs = await conv.toCanvas(vf, params); const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const x2 = c2.getContext('2d', { willReadFrequently: true }); x2.drawImage(cvs, 0, 0);
      const xs = [6, 40, 80, 120, 160, 200, 240, 280]; let worst = 0, worstCanvas = 0; const rows = [];
      for (const xx of xs) {
        const yCode = mode === 'gray' ? 64 + (xx + 0.5) / w * 876 : 300 + (xx + 0.5) / w * 400, cbc = mode === 'gray' ? 512 : 640, crc = mode === 'gray' ? 512 : 420;
        const ref = refFor(kind, yCode, cbc, crc); const i = (45 * w + xx) * 4; const got = [buf[i], buf[i + 1], buf[i + 2]];
        const cp = x2.getImageData(xx, 45, 1, 1).data;
        worst = Math.max(worst, ...ref.map((r, k) => Math.abs(r - got[k]))); worstCanvas = Math.max(worstCanvas, ...ref.map((r, k) => Math.abs(r - cp[k])));
        rows.push([xx, ref.join(','), got.join(',')]);
      }
      // Chromium tự đổi (cắt vùng sáng) để so sánh
      const cx = document.createElement('canvas'); cx.width = w; cx.height = h; const xc = cx.getContext('2d', { willReadFrequently: true }); xc.drawImage(v, 0, 0);
      const chroma = [200, 240, 280].map((xx) => xc.getImageData(xx, 45, 1, 1).data[0]); const ours = [200, 240, 280].map((xx) => buf[(45 * w + xx) * 4]);
      o.conv[name] = { info, worst, worstCanvas, rows: rows.slice(0, 3), chromium: chroma, ours };
      vf.close();
    }
    // ---------- khung xem trước ----------
    const P = S.state.project; P.width = 320; P.height = 90; P.fps = 25; P.tracks.forEach((t) => (t.clips.length = 0));
    const clip = M.createClip('video', { mediaId: media.pq.id, name: 'pq' }); clip.start = 0; clip.duration = 2; clip.in = 0; P.tracks[0].clips.push(clip); S.commit('hdr');
    const canvas = document.createElement('canvas'); document.body.append(canvas); const comp = new C.Compositor(canvas); comp.resize(320, 90); const gl = comp.gl;
    let rerender = 0; comp.onAsync = () => { rerender++; };
    const prov = { project: S.state.project, videoFor: (c) => PL.player.pool.get(c)?.el };
    const sample = async (xs) => { PL.player.seek(0.4); for (let i = 0; i < 60; i++) { await wait(100); comp.render(S.state.project, 0.4, prov); const q = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(160, 45, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q); if (rerender > 0 && (q[0] || q[1] || q[2])) break; } const out = []; for (const x of xs) { const q = new Uint8Array(4); gl.readPixels(x, 45, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q); out.push([q[0], q[1], q[2]]); } return out; };
    const xs = [40, 120, 160, 200];
    const on = await sample(xs);
    o.preview = { on, ref: xs.map((x) => refFor('pq', 64 + (x + 0.5) / 320 * 876, 512, 512)[0]), rerender };
    clip.hdr = { off: true }; S.commit('off'); rerender = 0;
    const off = await sample(xs); o.preview.off = off.map((q) => q[0]);
    delete clip.hdr; S.commit('on');
    // ---------- xuất file ----------
    const out = await X.exportVideo(JSON.parse(JSON.stringify(S.state.project)), { width: 320, height: 90, fps: 25, bitrate: 4e6, format: 'webm', codec: 'vp9', hardware: false, t0: 0, t1: 1 });
    const url = URL.createObjectURL(out.blob); const v2 = document.createElement('video'); v2.muted = true; v2.src = url; await new Promise((r) => { v2.onloadeddata = r; v2.load(); }); v2.currentTime = 0.4; await new Promise((r) => (v2.onseeked = r));
    const c3 = document.createElement('canvas'); c3.width = 320; c3.height = 90; const x3 = c3.getContext('2d', { willReadFrequently: true }); x3.drawImage(v2, 0, 0);
    o.export = { got: xs.map((x) => x3.getImageData(x, 45, 1, 1).data[0]), ok: out.bytes ?? out.blob.size };
    if (window.__dump) { const ab = new Uint8Array(await out.blob.arrayBuffer()); let s = ''; for (let i = 0; i < ab.length; i += 8192) s += String.fromCharCode(...ab.subarray(i, i + 8192)); o.dump = btoa(s); }
    // ---------- giao diện Inspector ----------
    const I = await import('/js/ui/inspector.js');
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;right:0;top:0;width:340px;height:780px;overflow:auto;z-index:99;background:#111'; document.body.append(host);
    const insp = new I.Inspector(host); insp.tab.video = 'color';
    const sect = () => [...host.querySelectorAll('h4')].find((x) => x.textContent.includes('HDR → SDR'))?.parentElement;
    const rowIn = (label) => [...sect().querySelectorAll('.row')].find((r) => r.querySelector('label')?.textContent.trim() === label);
    const cur = () => S.state.project.tracks[0].clips[0];
    S.select([cur().id]); insp.render();
    if (!sect()) return { ...o, uiMissing: { hdr: media.pq.hdr, clipMedia: cur().mediaId === media.pq.id, diag: o.diag, detect: o.detect } };
    o.ui = { shown: true, title: sect().querySelector('h4')?.textContent, rows: [...sect().querySelectorAll('.row label')].map((l) => l.textContent.trim()) };
    const cb = rowIn('Chuyển HDR → SDR').querySelector('input[type=checkbox]'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); insp.render();
    o.ui.off = { flag: cur().hdr?.off === true, rowsLeft: [...sect().querySelectorAll('.row label')].map((l) => l.textContent.trim()) };
    const cb2 = rowIn('Chuyển HDR → SDR').querySelector('input[type=checkbox]'); cb2.checked = true; cb2.dispatchEvent(new Event('change', { bubbles: true })); insp.render();
    o.ui.backOn = { cleared: cur().hdr === undefined, rows: [...sect().querySelectorAll('.row label')].length };
    const n = rowIn('Trắng chuẩn (nit)').querySelector('input.num'); n.value = 300; n.dispatchEvent(new Event('change', { bubbles: true })); insp.render();
    o.ui.white = cur().hdr?.white;
    const sm = rowIn('Cách nén sáng').querySelector('select'); sm.value = 'clip'; sm.dispatchEvent(new Event('change', { bubbles: true })); o.ui.method = cur().hdr?.method;
    S.undo(); S.undo(); // hoàn tác được
    o.ui.undone = cur().hdr?.method !== 'clip';
    // clip SDR: không có mục HDR
    cur().mediaId = media.sdr.id; delete cur().hdr; S.commit('sdr'); S.select([cur().id]); insp.render(); o.ui.sdrShown = !!sect();
    return o;
  }, files);
  await b.close();
  if (R.dump) { fs.writeFileSync(process.env.HDR_DUMP, Buffer.from(R.dump, 'base64')); delete R.dump; }
  let ok = true; const failed = []; const chk = (name, cond, info) => { if (!cond) { ok = false; failed.push(name + ' → ' + JSON.stringify(info).slice(0, 220)); } console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk('PQ: 50,8% ≈ 100 nit · 58% ≈ 203 nit · 75,2% ≈ 1000 nit', Math.abs(R.pq[0] - 100) < 2 && Math.abs(R.pq[1] - 203) < 3 && Math.abs(R.pq[2] - 1000) < 8, R.pq);
  chk('HLG 75% = trắng chuẩn (255 khi không nén; mobius hạ nhẹ xuống 215–240), PQ 0 = đen', R.hlgWhite >= 253 && R.hlgWhiteMobius >= 215 && R.hlgWhiteMobius <= 240 && R.pqBlack === 0, [R.hlgWhite, R.hlgWhiteMobius, R.pqBlack]);
  chk('mobius: giữ vùng tối, 1 → <1, đỉnh → 1', R.mobius[0] === 0.2 && R.mobius[1] < 1 && R.mobius[1] > 0.7 && Math.abs(R.mobius[2] - 1) < 0.01, R.mobius);
  chk('nhận diện khi nhập: pq / hlg / pq, SDR không gắn', R.detect.pq === 'pq' && R.detect.hlg === 'hlg' && R.detect.pqc === 'pq' && R.detect.sdr === null, R.detect);
  chk('có bộ chuyển GPU', R.convOk, R.convOk);
  for (const n of ['pq', 'hlg', 'pqc']) {
    const c = R.conv[n];
    chk(`${n}: VideoFrame I420P10 + colorSpace HDR BT.2020`, c.info.format === 'I420P10' && /2020/.test(c.info.cs.p), c.info);
    chk(`${n}: GPU (readPixels) khớp tham chiếu, sai lệch ≤ 3`, c.worst <= 3, c);
    chk(`${n}: GPU (canvas) khớp tham chiếu, sai lệch ≤ 3`, c.worstCanvas <= 3, c);
  }
  chk('pq: ta giữ được chi tiết vùng sáng mà Chromium cắt (200/240/280 khác nhau)', R.conv.pq.ours[0] < R.conv.pq.ours[1] || R.conv.pq.ours[1] < R.conv.pq.ours[2] || R.conv.pq.ours[0] !== R.conv.pq.chromium[0], [R.conv.pq.ours, R.conv.pq.chromium]);
  chk('xem trước dùng bộ chuyển: khớp tham chiếu ± 6', R.preview.on.every((q, i) => Math.abs(q[0] - R.preview.ref[i]) <= 6) && R.preview.rerender > 0, R.preview);
  chk('tắt HDR → SDR của clip trả về chuyển đổi của Chromium (khác hẳn ở vùng tối-giữa)', R.preview.off.some((v, i) => Math.abs(v - R.preview.on[i][0]) > 15), [R.preview.on, R.preview.off]);
  chk('xuất file: giải mã lại khớp khung xem trước ± 10', R.export.got.every((v, i) => Math.abs(v - R.preview.on[i][0]) <= 10), R.export);
  if (R.uiMissing) { chk('Inspector: mục HDR có hiện', false, R.uiMissing); console.log('FAIL hdr: mục HDR không hiện ' + JSON.stringify(R.uiMissing) + ' ffprobe: ' + PROBE); process.exit(1); }
  chk('Inspector: mục “HDR → SDR (PQ / HDR10)” hiện với clip HDR, có các điều khiển', R.ui.shown && /PQ/.test(R.ui.title) && ['Chuyển HDR → SDR', 'Cách nén sáng', 'Trắng chuẩn (nit)', 'Đỉnh sáng (nit)', 'Độ bão hoà (%)'].every((l) => R.ui.rows.includes(l)), R.ui);
  chk('Inspector: tắt → clip.hdr.off, ẩn thanh trượt; bật lại → dọn sạch clip.hdr', R.ui.off.flag && R.ui.off.rowsLeft.length === 2 && R.ui.backOn.cleared && R.ui.backOn.rows === 6, R.ui);
  chk('Inspector: đổi trắng chuẩn / cách nén ghi vào clip.hdr, hoàn tác được', R.ui.white === 300 && R.ui.method === 'clip' && R.ui.undone, R.ui);
  chk('Inspector: clip SDR không có mục HDR', R.ui.sdrShown === false, R.ui);
  chk('không có lỗi / cảnh báo HDR', errs.length === 0, errs);
  if (!ok) console.log('FAIL ' + 'hdr' + ': ' + failed.join(' ¦ '));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FAIL ' + 'hdr' + ': ngoại lệ — ' + String(e && e.message || e).split('\n').slice(0, 3).join(' | ').slice(0, 400)); process.exit(2); });
