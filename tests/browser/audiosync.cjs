// Tự đồng bộ theo âm thanh (GCC-PHAT): 
//   - lõi: độ lệch dương / âm / một phần chồng lấp, có nhiễu + lọc + khác âm lượng → sai số < 1 ms; hai tín hiệu không liên quan → độ tin cậy thấp
//   - đường dẫn thật: 3 file WAV (48 kHz stereo, 44.1 kHz mono, nhiễu không liên quan) → media → clip → syncByAudio:
//     clip lệch được dời đúng (kể cả clip đã cắt đầu `in` ≠ 0), clip chuẩn đứng yên, clip không liên quan KHÔNG bị dời, clip cùng nhóm đi theo, hoàn tác 1 bước
//   - không để clip âm (dời cả nhóm sang phải); clip đổi tốc độ bị từ chối rõ ràng
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForTimeout(1200);
  const R = await pg.evaluate(async () => {
    const A = await import('/js/tools/audiosync.js'), L = await import('/js/media/library.js'), S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), X = await import('/js/core/actions.js');
    const o = {};
    // PRNG có hạt giống
    const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // “tiếng nói” giả: nhiễu đã lọc, điều biến theo đường bao ngẫu nhiên chậm + vài tiếng vỗ tay
    const world = (seconds, sr, seed) => { const r = rng(seed), n = Math.round(seconds * sr), x = new Float32Array(n); let lp = 0, env = 0, tgt = 0; const f = 0.25;
      for (let i = 0; i < n; i++) { if (i % Math.round(sr * 0.15) === 0) tgt = r() < 0.35 ? 0 : r(); env += (tgt - env) * 0.002; lp += (r() * 2 - 1 - lp) * f; x[i] = lp * env * 1.4; }
      for (let k = 0; k < 6; k++) { const at = Math.round((2 + k * seconds / 7 + r()) * sr); for (let j = 0; j < 200 && at + j < n; j++) x[at + j] += (r() * 2 - 1) * Math.exp(-j / 40) * 0.8; }
      return x; };
    const resample = (x, sr1, sr2) => { const n = Math.floor(x.length * sr2 / sr1), y = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * sr1 / sr2, k = Math.floor(p), f = p - k; y[i] = (x[k] || 0) * (1 - f) + (x[k + 1] || 0) * f; } return y; };
    // ---------- lõi GCC-PHAT ----------
    const RATE = 4000, W = world(40, RATE, 7);
    const shifted = (x, d) => { const n = x.length, k = Math.round(d * RATE), y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = x[i - k] || 0; return y; };
    const noisy = (x, seed) => { const r = rng(seed), y = new Float32Array(x.length); let lp = 0; for (let i = 0; i < x.length; i++) { lp += (x[i] - lp) * 0.6; y[i] = lp * 0.3 + (r() - 0.5) * 0.02; } return y; };
    const cases = {};
    for (const d of [1.2345, -3.3, 0, 7.25, -0.0125]) { const g = A.gccPhat(W, noisy(shifted(W, d), 3), RATE, 20); cases[d] = { err: +(Math.abs(g.lag - d) * 1000).toFixed(3), conf: +g.confidence.toFixed(1) }; }
    o.core = cases;
    // chỉ chồng lấp một phần: y = x[10 s .. 30 s]
    const part = W.slice(10 * RATE, 30 * RATE); const gp = A.gccPhat(W, noisy(part, 5), RATE, 30); o.partial = { lag: +gp.lag.toFixed(4), conf: +gp.confidence.toFixed(1) };
    const un = A.gccPhat(W, world(40, RATE, 99), RATE, 20); o.unrelated = { conf: +un.confidence.toFixed(2), ok: un.confidence >= A.MIN_CONFIDENCE };
    // đồng bộ chính xác dưới mẫu: lệch 0.37 mẫu
    o.minConf = A.MIN_CONFIDENCE;
    // ---------- đường dẫn thật ----------
    const proj = () => S.state.project; proj().tracks.forEach((t) => (t.clips.length = 0)); S.commit('setup');
    const SRA = 48000, SRB = 44100, LEN = 40;
    const w48 = world(LEN + 10, SRA, 11);            // “thế giới” (thời gian thực) dài 50 s ở 48 kHz
    const mkBuf = (data, sr, ch) => { const buf = new AudioBuffer({ length: data.length, numberOfChannels: ch, sampleRate: sr }); for (let c = 0; c < ch; c++) buf.copyToChannel(c ? data.map((v) => v * 0.9) : data, c); return buf; };
    const sl = (x, sr, from, dur) => x.slice(Math.round(from * sr), Math.round((from + dur) * sr));
    // A: bắt đầu ghi tại t=0 (stereo 48k, 30 s); B: bắt đầu tại t=2.5 (mono 44.1k, nhiễu nhẹ, nhỏ hơn); C: không liên quan
    const A_ = mkBuf(sl(w48, SRA, 0, 30), SRA, 2);
    const B_ = mkBuf(noisy2(resample(sl(w48, SRA, 2.5, 30), SRA, SRB)), SRB, 1);
    function noisy2(x) { const r = rng(21), y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * 0.35 + (r() - 0.5) * 0.01; return y; }
    const C_ = mkBuf(world(30, SRA, 555), SRA, 1);
    const addWav = async (buf, name) => { const blob = L.audioBufferToWav(buf); return L.addMedia(new File([blob], name + '.wav', { type: 'audio/wav' }), { type: 'audio', name }); };
    const mA = await addWav(A_, 'camA'), mB = await addWav(B_, 'camB'), mC = await addWav(C_, 'camC');
    const mkClip = (m, start, inn, dur, extra = {}) => { const c = M.createClip('audio', { mediaId: m.id, name: m.name }); c.start = start; c.in = inn; c.duration = dur; Object.assign(c, extra); return c; };
    const trk = (i) => { const P = proj(); while (P.tracks.filter((t) => t.kind === 'audio').length <= i) P.tracks.push(M.createTrack('audio', 'A' + i)); return P.tracks.filter((t) => t.kind === 'audio')[i]; };
    const byId = (id) => proj().tracks.flatMap((t) => t.clips).find((c) => c.id === id);
    const cA = mkClip(mA, 5, 0, 30), cB = mkClip(mB, 11, 1, 25), cC = mkClip(mC, 3, 0, 20), cD = mkClip(mB, 11, 1, 25, { group: 'g1' }); cB.group = 'g1';
    trk(0).clips.push(cA); trk(1).clips.push(cB); trk(2).clips.push(cC); trk(3).clips.push(cD); S.commit('clips');
    S.select([cA.id, cB.id, cC.id]);
    const before = { A: cA.start, B: cB.start, C: cC.start, D: cD.start };
    const res = await X.syncByAudio();
    const get = (id) => res.find((r) => r.id === id);
    o.res = { B: get(cB.id) && { ok: get(cB.id).ok, delta: +get(cB.id).delta.toFixed(4), conf: +get(cB.id).confidence.toFixed(1) }, C: get(cC.id) && { ok: get(cC.id).ok, conf: +get(cC.id).confidence.toFixed(2) } };
    o.after = { A: cA.start, B: +cB.start.toFixed(4), C: cC.start, D: +cD.start.toFixed(4) };
    o.before = before;
    // kỳ vọng: B có in=1 → khung nguồn 1 s của B = thời gian thực 3.5 s → trên timeline = A.start + 3.5 = 8.5
    S.undo(); o.undone = { B: byId(cB.id).start, D: byId(cD.id).start, A: byId(cA.id).start };
    S.redo();
    // clip âm: kéo A sang đầu timeline rồi đẩy B về trước
    // ---------- đổi tốc độ → từ chối ----------
    const cE = mkClip(mB, 30, 0, 10, { speed: 2 }); trk(4).clips.push(cE); S.commit('e'); S.select([cA.id, cE.id]);
    const r2 = await X.syncByAudio(); o.speed = r2[0] ? { ok: r2[0].ok, why: r2[0].why } : { none: true };
    // ---------- không dời sang âm ----------
    proj().tracks.forEach((t) => (t.clips.length = 0)); S.commit('reset');
    const b3 = mkClip(await addWav(mkBuf(sl(w48, SRA, 0, 30), SRA, 1), 'camB0'), 0, 0, 30); // B0 bắt đầu thật ở t=0 như A
    const a3 = mkClip(await addWav(mkBuf(sl(w48, SRA, 4, 25), SRA, 1), 'camA4'), 2, 0, 25); // A4 bắt đầu thật tại t=4 → muốn khớp b3: a3.start = b3.start + 4
    trk(0).clips.push(b3); trk(1).clips.push(a3); S.commit('neg'); S.select([a3.id, b3.id]); // chuẩn = a3 (bắt đầu 4 s sau b3) → b3 phải ở a3.start − 4 = −2 → nâng cả nhóm +2
    const r3 = await X.syncByAudio();
    const na = byId(a3.id), nb = byId(b3.id); o.neg = { a: +na.start.toFixed(4), b: +nb.start.toFixed(4), gap: +(na.start - nb.start).toFixed(4), n: r3.length, ok: r3.length === 1 && r3.every((r) => r.ok) };
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  for (const [d, v] of Object.entries(R.core)) chk(`lõi: độ lệch ${d} s sai số ${v.err} ms, tin cậy ${v.conf}×`, v.err < 1 && v.conf > 3, v);
  chk('lõi: chồng lấp một phần (y = x[10..30 s]) → lag −10 s', Math.abs(R.partial.lag + 10) < 0.001 && R.partial.conf > 3, R.partial);
  chk('lõi: hai tín hiệu không liên quan → tin cậy thấp', !R.unrelated.ok, R.unrelated);
  chk('B (mono 44,1 kHz, đã cắt in=1 s) dời tới 5 + 3,5 = 8,5 s (sai số < 2 ms)', R.res.B?.ok && Math.abs(R.after.B - 8.5) < 0.002, [R.res.B, R.after]);
  chk('clip chuẩn A đứng yên', R.after.A === R.before.A, [R.before, R.after]);
  chk('clip không liên quan C bị từ chối và không dời', R.res.C && !R.res.C.ok && R.after.C === R.before.C, [R.res.C, R.after.C]);
  chk('clip cùng nhóm D đi theo B cùng độ lệch', Math.abs((R.after.D - R.before.D) - (R.after.B - R.before.B)) < 0.001, [R.before, R.after]);
  chk('hoàn tác 1 bước trả B và D về chỗ cũ', R.undone.B === R.before.B && R.undone.D === R.before.D, [R.undone, R.before]);
  chk('clip đổi tốc độ bị từ chối kèm lý do', R.speed && !R.speed.ok && /tốc độ/.test(R.speed.why || ''), R.speed);
  chk('không để clip âm: cả nhóm nâng sang phải, khoảng cách đúng 4 s', R.neg.ok && R.neg.b >= 0 && Math.abs(R.neg.gap - 4) < 0.002, R.neg);
  chk('không có lỗi script', errs.length === 0, errs);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
