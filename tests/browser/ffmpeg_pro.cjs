// Xuất chuyên nghiệp qua FFmpeg tải riêng (ProRes / DNxHD / DNxHR / 10-bit):
//   - giả lập vỏ Tauri trong trang; lệnh ffmpeg_* chạy FFmpeg THẬT trong Node → kiểm bằng ffprobe (codec, pix_fmt, profile, kích thước, âm thanh)
//   - mọi định dạng trong PRO_PRESETS chạy được; DNxHD cổ điển chỉ 1920×1080 (và báo lỗi rõ ở kích thước khác)
//   - hộp thoại Xuất: chọn “Chuyên nghiệp” hiện hàng định dạng pro + thẻ FFmpeg sẵn sàng, bấm xuất ra file đúng
//   - huỷ giữa chừng: không để lại file tạm; chưa có FFmpeg → thẻ “Tải FFmpeg”, xuất bị chặn
//   - bản web (không Tauri): hiện lệnh FFmpeg để tự chạy, lệnh đúng tham số của định dạng
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'); const cp = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
try { cp.execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); cp.execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch { console.log('SKIP cần ffmpeg + ffprobe trong PATH'); process.exit(0); }
const ALPHAMERGE = (fs.readFileSync(path.resolve(__dirname, '../../src-tauri/ffmpeg_core/src/lib.rs'), 'utf8').match(/ALPHAMERGE_FILTER: &str = "([^"]+)"/) || [])[1];
if (!ALPHAMERGE) { console.log('LỖI không tìm thấy ALPHAMERGE_FILTER trong lõi Rust'); process.exit(1); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mink-ff-'));
const sinks = new Map(); let nextSink = 1; let hasFF = true; let last = null;
const probe = (f) => JSON.parse(cp.execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]).toString());
// phần “máy chủ” giả lập các lệnh Tauri
async function host(cmd, a = {}) {
  switch (cmd) {
    case 'ffmpeg_status': {
      if (!hasFF) return { found: false };
      const enc = cp.execFileSync('ffmpeg', ['-hide_banner', '-encoders']).toString();
      return { found: true, managed: false, path: '/usr/bin/ffmpeg', version: 'ffmpeg thử nghiệm', encoders: { prores: /prores_ks/.test(enc), dnxhd: /dnxhd/.test(enc), x264: /libx264/.test(enc), x265: /libx265/.test(enc) } };
    }
    case 'temp_file': return path.join(TMP, `${Date.now()}-${a.name}`);
    case 'temp_remove': try { fs.unlinkSync(a.path); } catch {} return null;
    case 'sink_open': { const id = nextSink++; sinks.set(id, { fd: fs.openSync(a.path, 'w'), path: a.path }); return id; }
    case 'sink_write': { const s = sinks.get(+a.id); fs.writeSync(s.fd, Buffer.from(a.b64, 'base64'), 0, undefined, +a.pos); return null; }
    case 'sink_close': { const s = sinks.get(+a.id); sinks.delete(+a.id); if (s) { fs.closeSync(s.fd); if (a.remove) fs.unlinkSync(s.path); } return null; }
    case 'ffmpeg_transcode': {
      if (!/ffmpeg_pro|mink-ff-/.test(a.input) && !a.input.startsWith(TMP)) throw 'đầu vào không hợp lệ';
      if (a.matte && !a.matte.startsWith(TMP)) throw 'ma trận alpha không hợp lệ';
      const mt = a.matte ? ['-i', a.matte, '-filter_complex', ALPHAMERGE, '-map', '[v]', '-map', '0:a?'] : []; // y hệt lõi Rust
      const r = cp.spawnSync('ffmpeg', ['-nostdin', '-y', '-hide_banner', '-i', a.input, ...mt, ...a.args, a.output], { encoding: 'utf8' });
      last = { args: a.args, output: a.output, status: r.status };
      if (r.status !== 0) throw 'ffmpeg lỗi: ' + r.stderr.slice(-300);
      return null;
    }
    case 'ffmpeg_cancel': case 'ffmpeg_uninstall': return null;
    default: return null;
  }
}
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const route = (ctx) => ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  const out = { errs: [] };
  // ============ bản “Windows” (Tauri giả lập) ============
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  pg.on('pageerror', (e) => out.errs.push(String(e).slice(0, 200)));
  await pg.exposeFunction('__host', host);
  await pg.exposeFunction('__saveTo', (name) => path.join(TMP, name));
  await pg.addInitScript(() => {
    const listeners = {};
    const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
    window.__TAURI__ = {
      core: { invoke: async (cmd, args, opts) => {
        if (cmd === 'sink_write') return window.__host(cmd, { id: opts.headers['x-sink'], pos: opts.headers['x-pos'], b64: b64(new Uint8Array(args)) });
        if (cmd === 'ffmpeg_transcode') { (listeners['ffmpeg-progress'] || []).forEach((f) => f({ payload: 0.5 })); const r = await window.__host(cmd, args); (listeners['ffmpeg-progress'] || []).forEach((f) => f({ payload: 1 })); return r; }
        return window.__host(cmd, args || {});
      } },
      event: { listen: async (n, f) => { (listeners[n] ||= []).push(f); return () => { listeners[n] = (listeners[n] || []).filter((x) => x !== f); }; } },
      dialog: { save: async (o) => window.__saveTo((window.__saveName || 'out') + '-' + (o.defaultPath || 'x').replace(/[^\w.\-]/g, '_')) },
      opener: { revealItemInDir: async () => {} },
    };
  });
  await ctx.route('http://localhost:8123/**', async (r) => { await r.fallback(); });
  await route(ctx);
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const setup = async (w, h, fps) => pg.evaluate(async ([w, h, fps]) => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const P = S.state.project; P.width = w; P.height = h; P.fps = fps; P.tracks.forEach((t) => (t.clips.length = 0));
    const c = M.createClip('text', { text: 'Pro', duration: 2 }); c.start = 0; P.tracks[0].clips.push(c); S.commit('setup'); window.__t = { S, P };
    return true;
  }, [w, h, fps]);
  await setup(320, 180, 25);
  const run = (preset, extra = {}) => pg.evaluate(async ([preset, extra]) => {
    const F = await import('/js/engine/ffmpeg.js'); const { S } = window.__t; window.__saveName = preset;
    const r = {}; try {
      const res = await F.proExport({ project: JSON.parse(JSON.stringify(S.state.project)), preset, width: extra.width || 320, height: extra.height || 180, fps: extra.fps || 25, hardware: false, t0: 0, t1: extra.t1 || 0.6, baseName: 'p', signal: extra.signal, onProgress: () => {} });
      r.res = res;
    } catch (e) { r.err = String(e.message || e); }
    return r;
  }, [preset, extra]);
  const names = await pg.evaluate(async () => Object.keys((await import('/js/engine/ffmpeg.js')).PRO_PRESETS));
  out.presets = {};
  for (const id of names) {
    const meta = await pg.evaluate(async (id) => { const F = await import('/js/engine/ffmpeg.js'); const p = F.PRO_PRESETS[id]; return { only1080: !!p.only1080, ext: p.ext, bits: p.bits }; }, id);
    if (meta.only1080) continue;
    const r = await run(id);
    if (r.err || !r.res) { out.presets[id] = { err: r.err || 'huỷ' }; continue; }
    const pr = probe(r.res.path); const v = pr.streams.find((s) => s.codec_type === 'video'), a = pr.streams.find((s) => s.codec_type === 'audio');
    out.presets[id] = { codec: v.codec_name, pix: v.pix_fmt, profile: v.profile, w: v.width, h: v.height, fmt: pr.format.format_name, size: fs.statSync(r.res.path).size, audio: a?.codec_name || null, dur: +(+pr.format.duration).toFixed(2) };
  }
  // DNxHD cổ điển: sai kích thước → báo lỗi rõ; đúng 1920×1080 → chạy được
  out.dnxhdWrong = (await run('dnxhd_120')).err;
  { await setup(1920, 1080, 25); const r = await run('dnxhd_120', { width: 1920, height: 1080, t1: 0.4 }); out.dnxhd1080 = r.err ? { err: r.err } : (() => { const v = probe(r.res.path).streams.find((s) => s.codec_type === 'video'); return { codec: v.codec_name, w: v.width, h: v.height, pix: v.pix_fmt }; })();
    const r2 = await run('dnxhd_185x', { width: 1920, height: 1080, t1: 0.4 }); out.dnxhd10 = r2.err ? { err: r2.err } : (() => { const v = probe(r2.res.path).streams.find((s) => s.codec_type === 'video'); return { pix: v.pix_fmt }; })(); }
  await setup(320, 180, 25);
  // ============ ProRes 4444 + alpha: hình ĐỎ bán trong suốt (50%) ở giữa, nền trong suốt ============
  await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), SH = await import('/js/core/shapes.js');
    const P = S.state.project; P.width = 320; P.height = 180; P.fps = 25; P.tracks.forEach((t) => (t.clips.length = 0)); P.background = { type: 'color', color: '#00ff00' }; // nền xanh lục phải bị BỎ khi xuất có alpha
    const m = await L.addMedia(new Blob([SH.shapeSVG('rect', { fill: '#ff0000' })], { type: 'image/svg+xml' }), { type: 'image', name: 'đỏ', generated: 'shape' });
    const c = M.createClip('image', { mediaId: m.id, duration: 2 }); c.start = 0; c.fit = 'contain'; c.transform.scale = 0.5; c.transform.opacity = 0.5; P.tracks[0].clips.push(c); S.commit('alpha');
  });
  { const r = await run('prores_4444a'); out.alphaRun = r.err ? { err: r.err } : (() => {
      const pr = probe(r.res.path); const v = pr.streams.find((s) => s.codec_type === 'video');
      const px = cp.execFileSync('ffmpeg', ['-v', 'error', '-i', r.res.path, '-frames:v', '1', '-vf', 'format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
      const at = (x, y) => { const i = (y * 320 + x) * 4; return { r: px[i], g: px[i + 1], b: px[i + 2], a: px[i + 3] }; };
      return { codec: v.codec_name, pix: v.pix_fmt, audio: !!pr.streams.find((s) => s.codec_type === 'audio'), len: px.length, center: at(160, 90), corner: at(4, 4), edge: at(20, 90), leftover: fs.readdirSync(TMP).filter((f) => /trung-gian/.test(f)).length };
    })(); }
  await setup(320, 180, 25);
  // ============ huỷ giữa chừng: không để lại file tạm / file đích ============
  const tmpBefore = fs.readdirSync(TMP).length;
  out.abort = await pg.evaluate(async () => {
    const F = await import('/js/engine/ffmpeg.js'); const { S } = window.__t; window.__saveName = 'abort'; const ac = new AbortController(); setTimeout(() => ac.abort(), 150);
    try { await F.proExport({ project: JSON.parse(JSON.stringify(S.state.project)), preset: 'prores_hq', width: 320, height: 180, fps: 25, hardware: false, t0: 0, t1: 2, baseName: 'p', signal: ac.signal, onProgress: () => {} }); return 'xong (không huỷ được)'; } catch (e) { return e.name || String(e); }
  });
  out.abortLeft = fs.readdirSync(TMP).filter((f) => /trung-gian/.test(f)).length; // file tạm phải bị xoá hết sau mọi lần xuất
  // ============ hộp thoại Xuất ============
  hasFF = true;
  const ui = await pg.evaluate(async () => {
    const D = await import('/js/ui/dialogs.js'); const r = {}; const wait = (ms) => new Promise((x) => setTimeout(x, ms));
    localStorage.removeItem('mink-export'); window.__saveName = 'ui';
    D.exportDialog(); await wait(300);
    const dlg = document.querySelector('dialog[open]'); const fmt = [...dlg.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'pro'));
    r.hasProOption = !!fmt; fmt.value = 'pro'; fmt.dispatchEvent(new Event('change')); await wait(600);
    r.proRowVisible = !dlg.querySelector('#proRow').classList.contains('hidden'); r.ffBoxVisible = !dlg.querySelector('#ffBox').classList.contains('hidden');
    r.ffText = dlg.querySelector('#ffBox').textContent.slice(0, 160);
    const sel = dlg.querySelector('#proRow select'); sel.value = 'prores_422'; sel.dispatchEvent(new Event('change'));
    const go = [...dlg.querySelectorAll('button')].find((b) => /Bắt đầu xuất/.test(b.textContent)); go.click();
    for (let i = 0; i < 120 && !/Hoàn tất|❌/.test(dlg.textContent); i++) await wait(250);
    r.finalText = (dlg.textContent.match(/(✅ Hoàn tất trong [\d.]+s · ProRes 422 \(\.mov\)|❌.{0,100})/) || [''])[0];
    r.queueHidden = [...dlg.querySelectorAll('button')].find((b) => /Hàng đợi/.test(b.textContent))?.classList.contains('hidden');
    dlg.close(); return r;
  });
  out.ui = ui;
  const uiFile = fs.readdirSync(TMP).find((f) => f.startsWith('ui-')); out.uiFile = uiFile && (() => { const v = probe(path.join(TMP, uiFile)).streams.find((s) => s.codec_type === 'video'); return { codec: v.codec_name, profile: v.profile, pix: v.pix_fmt }; })();
  // chưa có FFmpeg → thẻ tải + xuất bị chặn
  hasFF = false;
  out.noFF = await pg.evaluate(async () => {
    const D = await import('/js/ui/dialogs.js'); const F = await import('/js/engine/ffmpeg.js'); const wait = (ms) => new Promise((x) => setTimeout(x, ms)); const r = {};
    localStorage.setItem('mink-export', JSON.stringify({ format: 'pro', pro: 'prores_hq' }));
    D.exportDialog(); await wait(700); const dlg = document.querySelector('dialog[open]');
    r.card = dlg.querySelector('#ffBox').textContent.slice(0, 80); r.hasInstall = [...dlg.querySelectorAll('#ffBox button')].some((b) => /Tải FFmpeg/.test(b.textContent));
    dlg.close();
    try { await F.proExport({ project: window.__t.S.state.project, preset: 'prores_hq', width: 320, height: 180, fps: 25, t0: 0, t1: 1, baseName: 'x' }); r.blocked = false; } catch (e) { r.blocked = /Chưa có FFmpeg/.test(e.message); }
    r.whyLgpl = F.whyNot('h264_10', { found: true, encoders: { prores: true, dnxhd: true, x264: false, x265: false } }, { width: 320, height: 180 });
    r.whyOk = F.whyNot('prores_hq', { found: true, encoders: { prores: true } }, { width: 320, height: 180 });
    return r;
  });
  hasFF = true;
  await ctx.close();
  // ============ bản web (không Tauri) ============
  const ctx2 = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg2 = await ctx2.newPage(); pg2.on('pageerror', (e) => out.errs.push(String(e).slice(0, 200)));
  await route(ctx2); await pg2.goto('http://localhost:8123/?nohome=1'); await pg2.waitForTimeout(1500);
  out.web = await pg2.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), D = await import('/js/ui/dialogs.js'), F = await import('/js/engine/ffmpeg.js'); const wait = (ms) => new Promise((x) => setTimeout(x, ms));
    const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); const c = M.createClip('text', { text: 'Web', duration: 2 }); c.start = 0; P.tracks[0].clips.push(c); S.commit('setup');
    localStorage.setItem('mink-export', JSON.stringify({ format: 'pro', pro: 'prores_hq' })); D.exportDialog(); await wait(500);
    const dlg = document.querySelector('dialog[open]'); const code = dlg.querySelector('#ffBox code')?.textContent || '';
    const r = { code, cmdFn: F.ffmpegCommand('dnxhr_hqx', 'in.mp4', 'out me.mov'), status: await F.ffmpegStatus() }; dlg.close(); return r;
  });
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  // ---------- kiểm ----------
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  const exp = { prores_proxy: ['prores', 'yuv422p10le', 'Proxy'], prores_lt: ['prores', 'yuv422p10le', 'LT'], prores_422: ['prores', 'yuv422p10le', 'Standard'], prores_hq: ['prores', 'yuv422p10le', 'HQ'], prores_4444: ['prores', 'yuv444p1', '4444'], prores_4444a: ['prores', 'yuva444p1', '4444'],
    dnxhr_lb: ['dnxhd', 'yuv422p', 'DNXHR LB'], dnxhr_sq: ['dnxhd', 'yuv422p', 'DNXHR SQ'], dnxhr_hq: ['dnxhd', 'yuv422p', 'DNXHR HQ'], dnxhr_hqx: ['dnxhd', 'yuv422p10le', 'DNXHR HQX'], dnxhr_444: ['dnxhd', 'yuv444p10le', 'DNXHR 444'],
    h264_10: ['h264', 'yuv420p10le', 'High 10'], hevc_10: ['hevc', 'yuv420p10le', 'Main 10'] };
  for (const [id, [codec, pix, prof]] of Object.entries(exp)) { const r = out.presets[id] || {}; chk(`${id}: ${codec} ${pix} ${prof}`, r.codec === codec && (pix === 'yuv444p1' ? /^yuv444p1[02]le$/.test(r.pix) : pix === 'yuva444p1' ? /^yuva444p1[02]le$/.test(r.pix) : r.pix === pix) && (r.profile || '').toLowerCase().includes(prof.toLowerCase()) && r.w === 320 && r.h === 180 && r.audio && r.dur > 0.4 && r.size > 1000, r); }
  chk('ProRes/DNx vào .mov, 10-bit mp4 vào .mp4', /mov/.test(out.presets.prores_hq.fmt) && /mp4/.test(out.presets.h264_10.fmt), [out.presets.prores_hq.fmt, out.presets.h264_10.fmt]);
  chk('âm thanh PCM trong ProRes/DNx', out.presets.prores_hq.audio === 'pcm_s16le' && out.presets.dnxhr_hq.audio === 'pcm_s16le', out.presets.prores_hq);
  chk('DNxHD cổ điển sai kích thước báo lỗi rõ', /1920×1080/.test(out.dnxhdWrong || ''), out.dnxhdWrong);
  chk('DNxHD 120 đúng 1920×1080 chạy được', out.dnxhd1080.codec === 'dnxhd' && out.dnxhd1080.w === 1920 && out.dnxhd1080.h === 1080 && out.dnxhd1080.pix === 'yuv422p', out.dnxhd1080);
  chk('DNxHD 185x là 10-bit', out.dnxhd10.pix === 'yuv422p10le', out.dnxhd10);
  { const a = out.alphaRun || {}; const c = a.center || {}, k = a.corner || {};
    chk('ProRes 4444 + alpha: file có kênh alpha (yuva444) + tiếng', a.codec === 'prores' && /^yuva444p1[02]le$/.test(a.pix) && a.audio && a.len === 320 * 180 * 4, a);
    chk('alpha: giữa khung ≈ 50%, góc (nền) = 0 dù nền dự án là xanh lục', Math.abs(c.a - 128) < 20 && k.a <= 2, a);
    chk('alpha: màu “thẳng” (đỏ, KHÔNG bị nhân alpha lần hai) và không dính nền xanh lục', c.r > 200 && c.g < 90 && c.b < 90, a);
    chk('alpha: không để lại file tạm (màu + ma trận)', a.leftover === 0, a.leftover); }
  chk('huỷ giữa chừng báo AbortError', /Abort/i.test(out.abort), out.abort);
  chk('không để lại file tạm', out.abortLeft === 0, out.abortLeft);
  chk('hộp thoại có định dạng pro + hàng pro + thẻ FFmpeg', ui.hasProOption && ui.proRowVisible && ui.ffBoxVisible && /FFmpeg sẵn sàng/.test(ui.ffText), ui);
  chk('xuất từ hộp thoại hoàn tất', /Hoàn tất/.test(ui.finalText) && /ProRes 422/.test(ui.finalText), ui);
  chk('file xuất từ hộp thoại là ProRes 422', out.uiFile && out.uiFile.codec === 'prores' && /standard/i.test(out.uiFile.profile) && out.uiFile.pix === 'yuv422p10le', out.uiFile);
  chk('nút Hàng đợi ẩn khi chọn pro', ui.queueHidden === true, ui.queueHidden);
  chk('chưa có FFmpeg: thẻ tải + chặn xuất', /Cần FFmpeg/.test(out.noFF.card) && out.noFF.hasInstall && out.noFF.blocked, out.noFF);
  chk('bản FFmpeg LGPL (thiếu x264) bị báo', /libx264/.test(out.noFF.whyLgpl || '') && out.noFF.whyOk === null, out.noFF);
  chk('bản web: hiện lệnh FFmpeg đúng tham số', /^ffmpeg -i .* -c:v prores_ks -profile:v 3 -pix_fmt yuv422p10le/.test(out.web.code), out.web.code);
  chk('ffmpegCommand quote đường dẫn có khoảng trắng', out.web.cmdFn === 'ffmpeg -i in.mp4 -c:v dnxhd -profile:v dnxhr_hqx -pix_fmt yuv422p10le -c:a pcm_s16le "out me.mov"', out.web.cmdFn);
  chk('bản web: ffmpegStatus báo không có', out.web.status.found === false, out.web.status);
  chk('không có lỗi script', out.errs.length === 0, out.errs);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
