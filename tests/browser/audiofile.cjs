// Công cụ file âm thanh: gộp 2 file (nối thẳng / khoảng lặng / chồng mờ) → MP3, chia (mỗi N giây, theo khoảng lặng, theo mốc) → .zip,
// thêm vào timeline, nút "Chỉ MP3" trong hộp thoại xuất. Dùng file WAV sinh bằng mã + giải mã MP3 thật bằng Chromium.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function wav(sec, hz, sr = 44100) {
  const n = Math.floor(sec * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / sr) * 12000), 44 + i * 2);
  return b;
}
// tone 2 s + lặng 2 s + tone 2 s + lặng 2 s + tone 2 s (để thử chia theo khoảng lặng)
function wavGaps(sr = 22050) {
  const seg = [1, 0, 1, 0, 1], n = 2 * sr * seg.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(seg[Math.floor(i / (2 * sr))] ? Math.round(Math.sin((2 * Math.PI * 330 * i) / sr) * 12000) : 0, 44 + i * 2);
  return b;
}
function unzip(buf) { const out = []; let o = 0; while (buf.readUInt32LE(o) === 0x04034b50) { const sz = buf.readUInt32LE(o + 18), nl = buf.readUInt16LE(o + 26), el = buf.readUInt16LE(o + 28); const name = buf.toString('utf8', o + 30, o + 30 + nl); out.push({ name, data: buf.subarray(o + 30 + nl + el, o + 30 + nl + el + sz) }); o += 30 + nl + el + sz; } return out; }
const isMp3 = (b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-'));
  const fA = path.join(tmp, 'a.wav'), fB = path.join(tmp, 'b.wav'), fG = path.join(tmp, 'gaps.wav');
  fs.writeFileSync(fA, wav(3, 440)); fs.writeFileSync(fB, wav(2, 880)); fs.writeFileSync(fG, wavGaps());
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(2000);
  const out = {};
  const openTool = async () => { await pg.click('#tCutMenu'); await pg.click('.cutmenu [data-act=audioTool]'); await pg.waitForSelector('#dlg[open] .at-body'); };
  const items = () => pg.$$eval('#dlg .at-item .nm', (e) => e.map((x) => x.textContent));
  const dur = (buf) => pg.evaluate(async (arr) => { const c = new AudioContext(); const a = await c.decodeAudioData(new Uint8Array(arr).buffer); return { d: +a.duration.toFixed(2), ch: a.numberOfChannels, sr: a.sampleRate, rms: [0.1, 0.5, 0.9].map((u) => { const x = a.getChannelData(0), i = Math.floor(u * x.length); let s = 0; for (let k = i; k < i + 2000; k++) s += x[k] * x[k]; return +Math.sqrt(s / 2000).toFixed(3); }) }; }, [...buf]);
  const download = async (clickSel) => { const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 60000 }), pg.click(clickSel)]); const f = path.join(tmp, 'dl-' + Date.now() + '-' + dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), data: fs.readFileSync(f) }; };
  const btn = (txt) => `#dlg .btn:has-text("${txt}")`;

  // ---- GỘP ----
  await openTool();
  await pg.setInputFiles('#dlg input[type=file]', [fA, fB]); await pg.waitForFunction(() => document.querySelectorAll('#dlg .at-item').length === 2, null, { timeout: 15000 });
  out.items = await items();
  // đảo thứ tự bằng ↓ ở dòng 1 rồi đảo lại
  await pg.click('#dlg .at-item:nth-child(1) .ibtn[title=Xuống]'); out.swapped = await items(); await pg.click('#dlg .at-item:nth-child(1) .ibtn[title=Xuống]'); out.restored = await items();
  let f = await download(btn('Gộp & lưu file'));
  out.mp3 = { name: f.name, isMp3: isMp3(f.data), size: f.data.length, ...(await dur(f.data)) };
  // khoảng lặng 1 s
  await pg.fill('#dlg input[type=number] >> nth=0', '1'); await pg.dispatchEvent('#dlg input[type=number] >> nth=0', 'change'); await pg.waitForTimeout(150);
  f = await download(btn('Gộp & lưu file')); out.gap = (await dur(f.data)).d;
  // chồng mờ 1 s (gap 0)
  await pg.fill('#dlg input[type=number] >> nth=0', '0'); await pg.dispatchEvent('#dlg input[type=number] >> nth=0', 'change'); await pg.waitForTimeout(100);
  await pg.fill('#dlg input[type=number] >> nth=1', '1'); await pg.dispatchEvent('#dlg input[type=number] >> nth=1', 'change'); await pg.waitForTimeout(150);
  f = await download(btn('Gộp & lưu file')); out.xfade = (await dur(f.data)).d;
  // WAV
  await pg.selectOption('#dlg select >> nth=1', 'wav'); await pg.waitForTimeout(100);
  await pg.fill('#dlg input[type=number] >> nth=1', '0'); await pg.dispatchEvent('#dlg input[type=number] >> nth=1', 'change'); await pg.waitForTimeout(100);
  f = await download(btn('Gộp & lưu file')); out.wav = { name: f.name, riff: f.data.toString('latin1', 0, 4), ...(await dur(f.data)) };
  // thêm vào timeline
  await pg.click(btn('Gộp & thêm vào timeline')); await pg.waitForFunction(() => /Đã thêm/.test(document.querySelector('#dlg .at-status')?.textContent || ''), null, { timeout: 20000 });
  out.timeline = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); return S.state.project.tracks.flatMap((t) => t.clips).map((c) => [c.type, +c.duration.toFixed(2)]); });
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);

  // ---- CHIA ----
  await openTool();
  await pg.click('#dlg .at-tabs .btn:nth-child(2)'); await pg.waitForTimeout(150);
  await pg.setInputFiles('#dlg input[type=file]', [fA]); await pg.waitForFunction(() => /3\.0|0:03/.test(document.querySelector('#dlg')?.textContent || ''), null, { timeout: 15000 });
  await pg.selectOption('#dlg select >> nth=1', 'mp3').catch(() => {});
  // mỗi 1 giây → 3 phần
  await pg.fill('#dlg input[type=number] >> nth=0', '1'); await pg.dispatchEvent('#dlg input[type=number] >> nth=0', 'change'); await pg.waitForTimeout(200);
  out.everyParts = (await pg.$$('#dlg .at-list .at-item')).length;
  f = await download(btn('Chia & lưu .zip'));
  const z = unzip(f.data); out.zip = { name: f.name, entries: z.map((e) => [e.name, isMp3(e.data)]) };
  out.zipDurs = []; for (const e of z) out.zipDurs.push((await dur(e.data)).d);
  // theo mốc
  await pg.selectOption('#dlg .row:has(label:text("Cách chia")) select', 'points'); await pg.waitForTimeout(150);
  await pg.fill('#dlg input[type=text]', '0:01, 2.5'); await pg.dispatchEvent('#dlg input[type=text]', 'change'); await pg.waitForTimeout(200);
  out.pointParts = await pg.$$eval('#dlg .at-list .at-item span.dim', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ')));
  // đếm đều
  await pg.selectOption('#dlg .row:has(label:text("Cách chia")) select', 'count'); await pg.waitForTimeout(150);
  await pg.fill('#dlg input[type=number] >> nth=0', '2'); await pg.dispatchEvent('#dlg input[type=number] >> nth=0', 'change'); await pg.waitForTimeout(200);
  out.countParts = (await pg.$$('#dlg .at-list .at-item')).length;
  // thêm các phần vào timeline
  const before = await pg.evaluate(async () => { const S = await import('/js/core/store.js'); return S.state.project.tracks.flatMap((t) => t.clips).length; });
  await pg.click(btn('Thêm các phần vào timeline')); await pg.waitForFunction(() => /Đã thêm 2 clip/.test(document.querySelector('#dlg .at-status')?.textContent || ''), null, { timeout: 20000 });
  out.addedParts = (await pg.evaluate(async () => { const S = await import('/js/core/store.js'); return S.state.project.tracks.flatMap((t) => t.clips).length; })) - before;
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  // theo khoảng lặng (gọi thẳng module): 3 đoạn tiếng, 2 khoảng lặng 2 s → 3 phần, điểm cắt ≈ 3 s và 7 s
  out.silence = await pg.evaluate(async (b64) => {
    const { splitPlan, decodeFile } = await import('/js/tools/audiofile.js');
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const buf = await decodeFile(new File([bin], 'g.wav', { type: 'audio/wav' }));
    const plan = splitPlan(buf, 'silence', { minSilence: 1, minPart: 0 });
    return plan.map(([a, c]) => [+a.toFixed(1), +c.toFixed(1)]);
  }, fs.readFileSync(fG).toString('base64'));

  // ---- Nút "Chỉ MP3" ở hộp thoại xuất ----
  await pg.evaluate(async () => { const S = await import('/js/core/store.js'); S.state.project.name = 'Du an thu'; });
  await pg.click('#btnExport'); await pg.waitForSelector('#dlg[open]'); await pg.waitForTimeout(300);
  out.exportBtn = await pg.$$eval('#dlg .btn', (e) => e.map((x) => x.textContent).filter((t) => /Chỉ/.test(t)));
  f = await download('#dlg .btn:has-text("Chỉ MP3")');
  out.exportMp3 = { name: f.name, isMp3: isMp3(f.data), size: f.data.length, d: (await dur(f.data)).d };
  out.errs = errs;
  const J = JSON.stringify;
  const checks = {
    items: J(out.items) === J(['a.wav', 'b.wav']) && J(out.swapped) === J(['b.wav', 'a.wav']) && J(out.restored) === J(out.items),
    mp3: out.mp3.isMp3 && /\.mp3$/.test(out.mp3.name) && Math.abs(out.mp3.d - 5) < 0.15 && out.mp3.sr > 0 && out.mp3.rms[0] > 0.05 && out.mp3.rms[2] > 0.05,
    gap: Math.abs(out.gap - 6) < 0.15, xfade: Math.abs(out.xfade - 4) < 0.15,
    wav: out.wav.riff === 'RIFF' && /\.wav$/.test(out.wav.name) && Math.abs(out.wav.d - 5) < 0.05,
    timeline: out.timeline.some((c) => c[0] === 'audio' && Math.abs(c[1] - 5) < 0.05),
    every: out.everyParts === 3 && out.zip.entries.length === 3 && out.zip.entries.every((e) => e[1] && /_0[1-3]\.mp3$/.test(e[0])) && out.zipDurs.every((d) => Math.abs(d - 1) < 0.12),
    points: out.pointParts.length === 3, count: out.countParts === 2, addedParts: out.addedParts === 2,
    silence: out.silence.length === 3 && Math.abs(out.silence[0][1] - 3) < 0.4 && Math.abs(out.silence[1][1] - 7) < 0.4,
    exportMp3: out.exportBtn.some((t) => /MP3/.test(t)) && out.exportMp3.isMp3 && /\.mp3$/.test(out.exportMp3.name) && out.exportMp3.d > 3,
    noErr: out.errs.length === 0,
  };
  const bad = Object.keys(checks).filter((k) => !checks[k]);
  console.log(bad.length ? 'FAIL ' + bad.join(',') + '\n' + J(out) : 'OK audiofile ' + Object.keys(checks).length + ' kiểm tra');
  await pg.screenshot({ path: process.env.SHOT || '/tmp/audiofile.png' });
  await b.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
