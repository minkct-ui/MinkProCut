// Mặt nạ vẽ tay: TAY CẦM BEZIER RIÊNG từng điểm + KEYFRAME điểm.
//  A) traceMask: điểm không tay cầm giống hệt bản cũ (Catmull-Rom theo curve); tay cầm riêng uốn đúng đường Bezier; nội suy / chèn / xoá keyframe điểm.
//  B) Dựng WebGL: hình vuông có tay cầm RA phía trên đẩy cạnh trên phình lên (nhiều điểm sáng hơn, vùng phía trên cạnh có điểm sáng); keyframe điểm: hình dời ngang theo thời gian.
//  C) Giao diện: chọn điểm → Mượt (tạo tay cầm) → kéo tay cầm bằng chuột → điểm có tay cầm riêng, mặt nạ đổi; Thêm keyframe điểm / kéo điểm ở thời điểm khác tự tạo keyframe; Góc nhọn / Tự động.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1500);

  const AB = await pg.evaluate(async () => {
    const MP = await import('/js/core/maskpath.js'), S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'); (await import('/js/core/perf.js')).perf.eco = false;
    const o = {};
    // ---- A: đường Bezier ----
    const rec = () => { const ops = []; return { ops, moveTo: (...a) => ops.push(['M', ...a]), lineTo: (...a) => ops.push(['L', ...a]), bezierCurveTo: (...a) => ops.push(['B', ...a]), closePath: () => ops.push(['Z']) }; };
    // bản cũ (tham chiếu) của đường cong tự động
    const oldTrace = (g, pts, w, h, curve) => { const n = pts.length; g.moveTo(pts[0][0] * w, pts[0][1] * h); if (!curve || n < 3) { for (let i = 1; i < n; i++) g.lineTo(pts[i][0] * w, pts[i][1] * h); g.closePath(); return; } const k = curve / 6;
      for (let i = 0; i < n; i++) { const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]; g.bezierCurveTo((p1[0] + (p2[0] - p0[0]) * k) * w, (p1[1] + (p2[1] - p0[1]) * k) * h, (p2[0] - (p3[0] - p1[0]) * k) * w, (p2[1] - (p3[1] - p1[1]) * k) * h, p2[0] * w, p2[1] * h); } g.closePath(); };
    const sq = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
    for (const curve of [0, 0.6]) { const a = rec(), c = rec(); oldTrace(a, sq, 100, 50, curve); MP.traceMask(c, sq, 100, 50, curve); o['compat' + curve] = JSON.stringify(a.ops) === JSON.stringify(c.ops) || JSON.stringify(a.ops.map((x) => x.map((v) => (typeof v === 'number' ? +v.toFixed(6) : v)))) === JSON.stringify(c.ops.map((x) => x.map((v) => (typeof v === 'number' ? +v.toFixed(6) : v)))); }
    const ex = sq.map((p) => p.slice()); ex[0] = [0.2, 0.2, 0, 0, 0.1, -0.15]; ex[1] = [0.8, 0.2, -0.1, -0.15, 0, 0]; const e = rec(); MP.traceMask(e, ex, 100, 50, 0);
    const b0 = e.ops[1]; // đoạn 0→1: điều khiển 1 = điểm0 + out, điều khiển 2 = điểm1 + in
    o.bez = { type: b0[0], c1: [+b0[1].toFixed(2), +b0[2].toFixed(2)], c2: [+b0[3].toFixed(2), +b0[4].toFixed(2)], end: [b0[5], b0[6]], seg2: e.ops[2][0] };
    const lerpd = MP.lerpPoint([0, 0], [1, 1, 0.2, 0.2, 0.4, 0.4], 0.5); o.lerp = lerpd.map((v) => +v.toFixed(3));
    const mk = { points: sq.map((p) => p.slice()), pointKeys: undefined };
    MP.upsertPointKey(mk, 0, sq); const moved = sq.map(([x, y]) => [x + 0.2, y]); MP.upsertPointKey(mk, 2, moved);
    const mid = MP.maskPointsAt(mk, 1), clampL = MP.maskPointsAt(mk, -1), clampR = MP.maskPointsAt(mk, 9); o.keys = { n: mk.pointKeys.length, midX: +mid[0][0].toFixed(3), l: +clampL[0][0].toFixed(3), r: +clampR[0][0].toFixed(3) };
    MP.upsertPointKey(mk, 2.005, moved.map(([x, y]) => [x + 0.1, y])); o.merged = mk.pointKeys.length; // < 0.02 s → thay, không thêm
    MP.insertPointAll(mk, 2, [0.5, 0.9], mk.pointKeys[0]); o.insert = mk.pointKeys.map((k) => k.points.length); MP.removePointAll(mk, 2); o.removeAll = mk.pointKeys.map((k) => k.points.length);
    // ---- B: dựng WebGL ----
    const meta = await L.createColorMedia(['#ff0000'], 'r', 320, 180); const P = S.state.project; P.width = 640; P.height = 360; P.tracks.forEach((t) => (t.clips.length = 0));
    const c = M.createClip('image', { mediaId: meta.id, duration: 4 }); c.start = 0; c.fit = 'fill'; P.tracks[0].clips.push(c); S.commit('c'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const grab = async (t) => { S.setTime(t); await wait(700); const px = window.__mink.preview.comp.readSmall(160, 90); let n = 0, sx = 0, minY = 999; for (let i = 0; i < px.length; i += 4) if (px[i] > 100) { const k = i / 4, x = k % 160, y = 89 - Math.floor(k / 160); n++; sx += x; if (y < minY) minY = y; } return { n, cx: n ? sx / n : 0, top: minY }; }; // y đổi sang hướng xuống
    c.mask = { type: 'poly', points: sq.map((p) => p.slice()), feather: 0, curve: 0, invert: false }; S.commit('m'); o.plain = await grab(0.5);
    c.mask.points = ex.map((p) => p.slice()); c.mask.points[0] = [0.2, 0.2, 0, 0, 0.0, -0.25]; c.mask.points[1] = [0.8, 0.2, 0.0, -0.25, 0, 0]; S.commit('m'); o.bulge = await grab(0.5);
    // keyframe điểm: t=0 hình vuông trái, t=2 hình vuông dời phải 0.3
    delete c.mask.pointKeys; c.mask.points = sq.map((p) => p.slice()); MP.upsertPointKey(c.mask, 0, sq); MP.upsertPointKey(c.mask, 2, sq.map(([x, y]) => [x + 0.2, y])); S.commit('keys');
    o.k0 = await grab(0.02); o.k1 = await grab(1.0); o.k2 = await grab(2.0); o.k3 = await grab(3.5);
    return o;
  });
  const dd = (a, b) => Math.abs(a - b);
  const C = await (async () => {
    // ---- C: giao diện ----
    await pg.evaluate(async () => {
      const S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js');
      const P = S.state.project; P.tracks.forEach((t) => (t.clips.length = 0)); const meta = await L.createColorMedia(['#3355ff'], 'b', 320, 180);
      const c = M.createClip('image', { mediaId: meta.id, duration: 4 }); c.start = 0; c.fit = 'fill'; P.tracks[0].clips.push(c);
      c.mask = { type: 'poly', points: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]], feather: 0, curve: 0, invert: false }; S.commit('ui'); S.select([c.id]); window.__cid = c.id; S.setTime(0.5);
    });
    await pg.waitForTimeout(500);
    await pg.locator('.insp-tabs button', { hasText: 'Mặt nạ' }).first().click(); await pg.waitForTimeout(400);
    const box = async () => { const l = pg.locator('.inspector canvas[width]').first(); await l.scrollIntoViewIfNeeded(); return l.boundingBox(); };
    const at = async (x, y) => { const r = await box(); return [r.x + x * r.width, r.y + y * r.height]; };
    const mask = () => pg.evaluate(() => { const S = window.__mink.state; const c = S.project.tracks.flatMap((t) => t.clips).find((x) => x.id === window.__cid); return JSON.parse(JSON.stringify(c.mask)); });
    const o = {};
    let [x, y] = await at(0.25, 0.25); await pg.mouse.click(x, y); await pg.waitForTimeout(250);                       // chọn điểm 0
    await pg.locator('button', { hasText: 'Mượt' }).first().click(); await pg.waitForTimeout(400);                    // tạo tay cầm
    o.afterSmooth = (await mask()).points[0];
    // kéo tay cầm RA của điểm 0 (vị trí = điểm + out)
    const hp = o.afterSmooth; [x, y] = await at(hp[0] + hp[4], hp[1] + hp[5]); await pg.mouse.move(x, y); await pg.mouse.down(); const [x2, y2] = await at(hp[0] + hp[4] + 0.1, hp[1] + hp[5] - 0.12);
    await pg.mouse.move((x + x2) / 2, (y + y2) / 2, { steps: 3 }); await pg.mouse.move(x2, y2, { steps: 3 }); await pg.mouse.up(); await pg.waitForTimeout(400);
    o.afterDrag = (await mask()).points[0];
    // Góc nhọn → tay cầm 0; Tự động → bỏ tay cầm riêng
    await pg.locator('button', { hasText: 'Góc nhọn' }).first().click(); await pg.waitForTimeout(300); o.corner = (await mask()).points[0];
    await pg.locator('button', { hasText: 'Tự động' }).first().click(); await pg.waitForTimeout(300); o.auto = (await mask()).points[0];
    // keyframe điểm: thêm tại 0.5s, đổi giờ sang 2s, kéo điểm 2 → tự tạo keyframe thứ 2
    await pg.locator('button', { hasText: 'Thêm keyframe ở đầu phát' }).first().click(); await pg.waitForTimeout(300); o.k1 = (await mask()).pointKeys?.map((k) => k.t);
    await pg.evaluate(async () => { const S = await import('/js/core/store.js'); S.setTime(2); }); await pg.waitForTimeout(500);
    [x, y] = await at(0.75, 0.75); await pg.mouse.move(x, y); await pg.mouse.down(); const [x3, y3] = await at(0.9, 0.6); await pg.mouse.move((x + x3) / 2, (y + y3) / 2, { steps: 3 }); await pg.mouse.move(x3, y3, { steps: 3 }); await pg.mouse.up(); await pg.waitForTimeout(400);
    const mk2 = await mask(); o.k2 = mk2.pointKeys?.map((k) => k.t); o.k2pt = mk2.pointKeys?.[1]?.points[2]?.map((v) => +v.toFixed(2)); o.k1pt = mk2.pointKeys?.[0]?.points[2]?.map((v) => +v.toFixed(2));
    return o;
  })();

  const bad = []; const chk = (c, m) => { if (!c) bad.push(m); };
  chk(AB.compat0, 'A: đường thẳng như bản cũ'); chk(AB['compat0.6'], 'A: đường cong tự động y như bản cũ');
  chk(AB.bez.type === 'B' && dd(AB.bez.c1[0], 30) < 0.01 && dd(AB.bez.c1[1], 2.5) < 0.01 && dd(AB.bez.c2[0], 70) < 0.01 && dd(AB.bez.c2[1], 2.5) < 0.01, 'A: tay cầm riêng thành điều khiển Bezier ' + JSON.stringify(AB.bez));
  chk(AB.lerp.join() === [0.5, 0.5, 0.1, 0.1, 0.2, 0.2].join(), 'A: nội suy điểm + tay cầm ' + AB.lerp);
  chk(AB.keys.n === 2 && dd(AB.keys.midX, 0.3) < 1e-6 && dd(AB.keys.l, 0.2) < 1e-6 && dd(AB.keys.r, 0.4) < 1e-6, 'A: nội suy keyframe điểm ' + JSON.stringify(AB.keys));
  chk(AB.merged === 2, 'A: keyframe cách < 0,02 s được gộp'); chk(AB.insert.every((n) => n === 5) && AB.removeAll.every((n) => n === 4), 'A: chèn / xoá điểm ở mọi keyframe ' + JSON.stringify([AB.insert, AB.removeAll]));
  chk(AB.plain.n > 4000 && AB.bulge.n > AB.plain.n * 1.04, 'B: tay cầm đẩy cạnh trên phình ra (' + AB.plain.n + ' → ' + AB.bulge.n + ')');
  chk(AB.bulge.top < AB.plain.top - 3, 'B: điểm sáng cao nhất nhô lên trên cạnh (' + AB.plain.top + ' → ' + AB.bulge.top + ')');
  chk(AB.k0.n > 4000 && dd(AB.k1.cx - AB.k0.cx, 0.1 * 160) < 4 && dd(AB.k2.cx - AB.k0.cx, 0.2 * 160) < 4 && dd(AB.k3.cx, AB.k2.cx) < 3, 'B: keyframe điểm — hình dời theo thời gian (cx ' + [AB.k0.cx, AB.k1.cx, AB.k2.cx, AB.k3.cx].map((v) => v.toFixed(1)) + ')');
  chk(C.afterSmooth?.length === 6 && Math.abs(C.afterSmooth[4]) > 0.02, 'C: “Mượt” tạo tay cầm riêng ' + JSON.stringify(C.afterSmooth));
  chk(C.afterDrag?.length === 6 && C.afterDrag[4] > (C.afterSmooth?.[4] ?? 0) + 0.05 && C.afterDrag[5] < (C.afterSmooth?.[5] ?? 0) - 0.05, 'C: kéo tay cầm RA bằng chuột ' + JSON.stringify([C.afterSmooth, C.afterDrag]));
  chk(C.afterDrag && Math.abs(C.afterDrag[2] + C.afterDrag[4]) < 0.01 && Math.abs(C.afterDrag[3] + C.afterDrag[5]) < 0.01, 'C: tay cầm VÀO đối xứng khi kéo ' + JSON.stringify(C.afterDrag));
  chk(C.corner?.length === 6 && C.corner.slice(2).every((v) => v === 0), 'C: Góc nhọn'); chk(C.auto?.length === 2, 'C: Tự động bỏ tay cầm riêng');
  chk(C.k1?.length === 1 && C.k2?.length === 2, 'C: keyframe điểm: thêm + kéo ở thời điểm khác tự tạo thêm ' + JSON.stringify([C.k1, C.k2]));
  chk(C.k2pt && C.k1pt && C.k2pt[0] > C.k1pt[0] + 0.1, 'C: hai keyframe có hình khác nhau ' + JSON.stringify([C.k1pt, C.k2pt]));
  chk(errs.length === 0, 'lỗi trang: ' + errs.join(' | '));
  console.log(JSON.stringify({ AB, C, errs })); console.log(bad.length ? 'FAIL maskbezier: ' + bad.join('; ') : 'OK maskbezier'); await b.close(); if (bad.length) process.exit(1);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 800)); process.exit(1); });
