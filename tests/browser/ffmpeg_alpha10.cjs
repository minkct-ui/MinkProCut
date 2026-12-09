// Chuỗi xuất ProRes 4444 + alpha 10-bit thật, chạy FFmpeg THẬT (bỏ qua nếu máy không có ffmpeg):
// trình duyệt dựng 2 lượt 10-bit (màu thẳng + ma trận alpha, WebM VP9 Profile 2) → FFmpeg ghép bằng đúng bộ lọc của lõi Rust
// (ALPHAMERGE10_FILTER: alphamerge của FFmpeg chỉ giữ 8-bit nên ghép bằng mergeplanes) + tham số preset prores_4444a → đọc lại kênh alpha: chỗ trong suốt ≈ 0, chỗ đặc ≈ 1, viền mềm có nhiều mức trung gian;
// màu chỗ đặc đúng (không bị nhân alpha / sai dải). Kiểm luôn ffprobe: yuv420p10le, nhãn BT.709 dải tv.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const has = (exe) => { try { execFileSync(exe, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };
(async () => {
  if (!has('ffmpeg') || !has('ffprobe')) { console.log('SKIP ffmpeg_alpha10 · cần ffmpeg + ffprobe trong PATH'); process.exit(0); }
  const rs = fs.readFileSync(path.resolve(__dirname, '../../src-tauri/ffmpeg_core/src/lib.rs'), 'utf8');
  const FILTER = rs.match(/ALPHAMERGE10_FILTER: &str = "([^"]+)"/)[1]; // ma trận .webm 10-bit → matte_filter() chọn bộ lọc này
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext(); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForFunction(() => window.__mink, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
  const R = await pg.evaluate(async () => {
    const M = await import('/js/core/model.js'), E = await import('/js/engine/exporter.js'), L = await import('/js/media/library.js'), F = await import('/js/engine/ffmpeg.js');
    const W = 256, H = 64;
    // ảnh trong suốt: trái đặc màu cam, giữa dải alpha 1 → 0,75 dài 200 px (8-bit chỉ có ~64 mức), phải trong suốt; làm mờ nhẹ (tính bằng float)
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(28, 0, 228, 0); gr.addColorStop(0, 'rgba(230,120,40,1)'); gr.addColorStop(1, 'rgba(230,120,40,0.75)');
    g.fillStyle = 'rgb(230,120,40)'; g.fillRect(0, 0, 28, H); g.fillStyle = gr; g.fillRect(28, 0, 200, H);
    const img = await L.addMedia(await new Promise((r) => cv.toBlob(r, 'image/png')), { type: 'image', name: 'a.png' });
    const p = M.createProject(); p.width = W; p.height = H; p.fps = 10; p.tracks[0].clips.length = 0;
    const c = M.createClip('image', { mediaId: img.id }); c.start = 0; c.duration = 0.5; c.fit = 'fill'; p.tracks[0].clips.push(c);
    c.effects = [{ type: 'blur', enabled: true, intensity: 1, params: { radius: 3 } }];
    const b64 = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
    const ok10 = await E.tenBitIntermediateOk(W, H, 10);
    const base = { width: W, height: H, fps: 10, bitrate: 20e6, format: 'webm', codec: 'vp9', tenBit: ok10, noRecord: true };
    const col = await E.exportVideo(p, { ...base, alphaMode: 'color' });
    const mat = await E.exportVideo(p, { ...base, alphaMode: 'matte', audio: false });
    return { ok10, bits: [col.bitDepth, mat.bitDepth], color: await b64(col.blob), matte: await b64(mat.blob), args: F.PRO_PRESETS.prores_4444a.args };
  });
  await b.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha10-'));
  const fc = path.join(dir, 'color.webm'), fm = path.join(dir, 'matte.webm'), out = path.join(dir, 'out.mov');
  fs.writeFileSync(fc, Buffer.from(R.color, 'base64')); fs.writeFileSync(fm, Buffer.from(R.matte, 'base64'));
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,color_range,color_space,codec_name,profile', '-of', 'json', fc]).toString()).streams[0];
  // y hệt lõi Rust: ffmpeg -i màu -i ma_trận -filter_complex ALPHAMERGE -map [v] -map 0:a? <args preset> out
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', fc, '-i', fm, '-filter_complex', FILTER, '-map', '[v]', '-map', '0:a?', ...R.args, out]);
  const oprobe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=pix_fmt,codec_name,profile', '-of', 'json', out]).toString()).streams[0];
  // kênh alpha 16-bit + màu RGB 16-bit của khung đầu
  const raw = (vf, fmt) => execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-frames:v', '1', '-vf', vf, '-f', 'rawvideo', '-pix_fmt', fmt, '-']);
  const A = raw('format=yuva444p16le,extractplanes=a', 'gray16le'), RGB = raw('format=rgba64le', 'rgba64le');
  const W = 256, row = 32, a = (x) => A.readUInt16LE((row * W + x) * 2) / 65535, rgb = (x) => [0, 1, 2].map((k) => RGB.readUInt16LE((row * W + x) * 8 + k * 2) / 65535);
  const soft = new Set(); for (let x = 50; x < 210; x++) soft.add(A.readUInt16LE((row * W + x) * 2) >> 6);
  fs.rmSync(dir, { recursive: true, force: true });
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk(`trình duyệt dựng 2 lượt 10-bit (màu + ma trận), ffprobe: ${probe.codec_name} ${probe.profile} ${probe.pix_fmt} ${probe.color_space}/${probe.color_range}`, R.ok10 && R.bits.every((x) => x === 10) && probe.pix_fmt === 'yuv420p10le', { R: { ok10: R.ok10, bits: R.bits }, probe });
  chk(`FFmpeg ghép alpha → ${oprobe.codec_name} ${oprobe.profile} ${oprobe.pix_fmt}`, /prores/.test(oprobe.codec_name) && /yuva444p1[02]le/.test(oprobe.pix_fmt), oprobe);
  chk(`alpha: đặc ${a(8).toFixed(3)} ≈ 1, giữa dải ${a(128).toFixed(3)} ≈ 0,87, trong suốt ${a(252).toFixed(3)} ≈ 0`, a(8) > 0.98 && Math.abs(a(128) - 0.875) < 0.03 && a(252) < 0.03, { solid: a(8), mid: a(128), clear: a(252) });
  chk(`dải alpha mềm có ${soft.size} mức 10-bit (8-bit tối đa ~${Math.round(0.25 * 255 * 160 / 200)} trên đoạn này)`, soft.size > 100, soft.size);
  const want = [230, 120, 40].map((v) => v / 255), got = rgb(8);
  chk(`màu chỗ đặc đúng: ${got.map((v) => Math.round(v * 255))} ≈ 230,120,40`, got.every((v, i) => Math.abs(v - want[i]) < 0.03), got);
  chk('không có lỗi trang', !errs.length, errs);
  console.log(ok ? 'OK ffmpeg_alpha10' : 'HỎNG ffmpeg_alpha10'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
