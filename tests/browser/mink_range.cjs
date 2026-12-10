// Bản Windows: mở .mink bằng nhấp đúp đọc THEO KHÚC (project_size + read_project_range), không nạp cả file vào RAM qua read_project.
// Vỏ Tauri giả lập trong trang: file .mink nằm trong bộ nhớ trang, mọi lệnh invoke được ghi lại.
//   A. sự kiện open-file → dự án mở đủ media, byte media trong IndexedDB khớp bản gốc; KHÔNG gọi read_project; mỗi khúc ≤ 32 MB
//   B. readBlob ghép nhiều khúc nhỏ khớp từng byte; JSON thuần (không có media) vẫn mở được qua nguồn theo khúc
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('OK', m); };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 860 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.addInitScript(() => {
    const listeners = {}; window.__files = {}; window.__calls = [];
    window.__TAURI__ = {
      core: { invoke: async (cmd, a = {}) => {
        window.__calls.push({ cmd, len: a.len ?? null });
        const f = window.__files[a.path];
        if (cmd === 'project_size') return f.size;
        if (cmd === 'read_project_range') { if (a.len > 64 * 1048576) throw new Error('Khúc đọc quá lớn'); return f.slice(a.offset, a.offset + a.len).arrayBuffer(); }
        if (cmd === 'read_project') return f.arrayBuffer();
        return null;
      } },
      event: { listen: async (ev, cb) => { listeners[ev] = cb; return () => {}; }, emit: (ev, payload) => listeners[ev]?.({ payload }) },
    };
  });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);
  const R = await pg.evaluate(async () => {
    const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), PF = await import('/js/core/projectfile.js'), D = await import('/js/core/db.js'), N = await import('/js/core/native.js');
    const o = {};
    // dự án có 2 ảnh: một ảnh nhiễu lớn (PNG nén kém → vài MB) và một ảnh nhỏ
    const mk = async (w, noise) => { const c = document.createElement('canvas'); c.width = w; c.height = w; const g = c.getContext('2d'); const im = g.createImageData(w, w); for (let i = 0; i < im.data.length; i++) im.data[i] = noise ? (Math.random() * 256) | 0 : 120; g.putImageData(im, 0, 0); return new Promise((r) => c.toBlob(r, 'image/png')); };
    const big = await mk(1400, true), small = await mk(16, false);
    const m1 = await L.addMedia(big, { type: 'image', name: 'lon.png' }), m2 = await L.addMedia(small, { type: 'image', name: 'nho.png' });
    const p = S.state.project; p.name = 'Dự án thử khúc';
    for (const m of [m1, m2]) { const c = M.createClip('image', { mediaId: m.id, duration: 2 }); c.start = p.tracks[0].clips.length * 2; p.tracks[0].clips.push(c); }
    S.commit('dựng');
    const file = await PF.packProject(S.rootProject());
    o.fileMB = +(file.size / 1048576).toFixed(1);
    window.__files['C:\\\\Users\\\\a\\\\thu.mink'] = file;
    // thay bằng dự án trống rồi mở lại qua sự kiện nhấp đúp
    S.loadProject(M.createProject());
    for (const id of [m1.id, m2.id]) await D.dbDel('blobs', id);
    window.__calls.length = 0;
    window.__TAURI__.event.emit('open-file', 'C:\\\\Users\\\\a\\\\thu.mink');
    for (let i = 0; i < 100 && S.state.project.name !== 'Dự án thử khúc'; i++) await new Promise((r) => setTimeout(r, 100));
    o.opened = S.state.project.name === 'Dự án thử khúc';
    o.clips = S.state.project.tracks.flatMap((t) => t.clips).length;
    const eq = async (x, y) => { if (!x || x.size !== y.size) return false; const [a, b2] = [new Uint8Array(await x.arrayBuffer()), new Uint8Array(await y.arrayBuffer())]; for (let i = 0; i < a.length; i++) if (a[i] !== b2[i]) return false; return true; };
    o.bigSame = await eq(await D.dbGet('blobs', m1.id), big); o.smallSame = await eq(await D.dbGet('blobs', m2.id), small);
    o.calls = window.__calls.map((c) => c.cmd);
    o.maxLen = Math.max(...window.__calls.filter((c) => c.cmd === 'read_project_range').map((c) => c.len));
    o.readWhole = o.calls.includes('read_project');
    // B: nhiều khúc nhỏ
    const src = await N.openProjectSource('C:\\\\Users\\\\a\\\\thu.mink');
    window.__calls.length = 0;
    const part = await (async () => { const CH0 = 1 << 20; const parts = []; for (let a = 1000; a < 1000 + 3.5 * CH0; a += CH0) parts.push(new Uint8Array(await src.slice(a, Math.min(1000 + 3.5 * CH0, a + CH0)).arrayBuffer())); return new Blob(parts); })();
    o.sliceSame = await eq(part, file.slice(1000, 1000 + 3.5 * 1048576));
    o.readBlobSame = await eq(await src.readBlob(5, file.size - 7), file.slice(5, file.size - 7));
    window.__files['C:\\\\x\\\\j.mink'] = new Blob([JSON.stringify({ project: M.createProject({ fps: 25 }) })]);
    const j = await PF.unpackProject(await N.openProjectSource('C:\\\\x\\\\j.mink'));
    o.json = j.project.fps === 25 && Object.keys(j.blobs).length === 0;
    return o;
  });
  ok(R.opened && R.clips === 2, `A: nhấp đúp mở dự án (${R.fileMB} MB) đủ ${R.clips} clip`);
  ok(R.bigSame && R.smallSame, 'A: media trong IndexedDB khớp từng byte bản gốc');
  ok(!R.readWhole && R.calls.includes('project_size') && R.maxLen <= 32 * 1048576, `A: không đọc cả file (read_project), chỉ đọc theo khúc ≤ 32 MB (lớn nhất ${(R.maxLen / 1048576).toFixed(2)} MB, ${R.calls.filter((c) => c === 'read_project_range').length} khúc)`);
  ok(R.sliceSame && R.readBlobSame, 'B: đọc theo khúc ghép lại khớp từng byte');
  ok(R.json, 'B: file JSON thuần vẫn mở được');
  ok(errs.length === 0, 'không lỗi trang ' + errs.join(' | '));
  await b.close();
})();
