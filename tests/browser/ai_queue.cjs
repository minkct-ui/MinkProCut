// Hàng đợi AI chạy nền (core/aiqueue.js + chip trạng thái + Inspector):
// (1) việc chạy lần lượt, việc sau "đang chờ"; cùng khoá không chạy hai lần; (2) huỷ việc đang chờ bỏ ngay, huỷ việc đang chạy báo signal;
// (3) chip trên thanh trên cùng hiện số việc + %, bấm ra danh sách có nút huỷ; (4) Inspector vẽ lại (đổi chọn clip) giữa chừng → nút mới vẫn hiện tiến độ;
// (5) hoàn tác trong lúc AI chạy (project bị thay) → kết quả vẫn ghi đúng vào clip của project hiện tại (liveClip), không ghi vào bản cũ;
//     clip bị xoá trong lúc chạy → báo lỗi rõ, không hỏng project.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.resolve(__dirname, '../../web');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await ctx.route('http://localhost:8123/**', (r) => { const u = new URL(r.request().url()); const p = u.pathname === '/' ? '/index.html' : u.pathname; const f = path.join(WEB, decodeURIComponent(p));
    fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  await pg.goto('http://localhost:8123/?nohome=1'); await pg.waitForFunction(() => window.__mink, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(800);
  const R = await pg.evaluate(async () => {
    const Q = await import('/js/core/aiqueue.js'), S = await import('/js/core/store.js'), M = await import('/js/core/model.js'), L = await import('/js/media/library.js'), I = await import('/js/ui/inspector.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const o = {};
    // giả lập việc AI: chạy theo bước, tôn trọng signal
    const fake = (ms, log, name) => async ({ signal, onProgress }) => { log.push('start ' + name); for (let i = 1; i <= 10; i++) { await wait(ms / 10); if (signal.aborted) throw new DOMException('huỷ', 'AbortError'); onProgress(i / 10, `bước ${i}`); } log.push('end ' + name); return name + ' xong'; };
    // (1)(2)
    const log = [];
    const a = Q.enqueue({ key: 'a', label: 'Việc A', run: fake(600, log, 'A') }), a2 = Q.enqueue({ key: 'a', label: 'Việc A lần 2', run: fake(10, log, 'A2') });
    const bJ = Q.enqueue({ key: 'b', label: 'Việc B', run: fake(300, log, 'B') }), c = Q.enqueue({ key: 'c', label: 'Việc C', run: fake(300, log, 'C') });
    await wait(250);
    const chip = document.getElementById('aiChip');
    o.mid = { aState: a.state, bState: bJ.state, same: a === a2, chip: chip?.textContent, chipShown: chip?.style.display !== 'none' };
    chip.click(); await wait(150);
    const pop = document.querySelector('.ai-pop'); o.pop = { shown: pop?.style.display !== 'none', rows: pop?.querySelectorAll('.ai-job').length, cancelBtns: pop?.querySelectorAll('.ai-job button').length, text: pop?.textContent.slice(0, 200) };
    Q.cancelJob(c.id); o.cQueuedCancel = c.state;
    const ra = await a.promise; await wait(60); o.bRunning = bJ.state; Q.cancelJob(bJ.id);
    try { await bJ.promise; o.bRes = 'resolved'; } catch (e) { o.bRes = e.name; }
    o.order = log.slice(); o.ra = ra; o.final = [a.state, bJ.state, c.state];
    await Q.idle(); await wait(150); o.chipDone = chip.textContent;
    // (4)(5) Inspector + project
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32; cv.getContext('2d').fillRect(0, 0, 8, 8);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png')); const mi = await L.addMedia(blob, { type: 'image', name: 'q.png' });
    S.state.project.tracks.forEach((t) => (t.clips.length = 0));
    const ic = M.createClip('image', { mediaId: mi.id, name: 'q' }); ic.start = 0; ic.duration = 2; S.state.project.tracks[0].clips.push(ic); S.commit('img');
    const tc = M.createClip('text', { name: 't' }); tc.start = 3; tc.duration = 1; S.state.project.tracks[0].clips.push(tc); S.commit('t'); S.select([ic.id]);
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;right:0;top:0;width:340px;height:880px;overflow:auto;z-index:99;background:#111'; document.body.append(host);
    const insp = new I.Inspector(host); insp.tab.image = 'basic'; insp.render();
    const btnIn = (t) => [...host.querySelectorAll('button')].find((x) => x.textContent.includes(t));
    // việc "AI" giả gắn đúng khoá của nút tăng độ phân giải, cuối việc ghi kết quả như công cụ thật (liveClip + commit)
    const upKey = 'upscale:' + ic.id;
    const j = Q.enqueue({ key: upKey, label: 'Tăng độ phân giải (giả)', run: async (x) => { await fake(900, [], 'U')(x); const c2 = M.liveClip(S.state.project, ic.id); c2.name = 'ĐÃ XỬ LÝ'; S.commit('ai'); } });
    await wait(300);
    S.select([tc.id]); insp.render(); S.select([ic.id]); insp.render(); await wait(200); // vẽ lại giữa chừng
    const runBtn = btnIn('⏳'); o.redraw = { running: !!runBtn, disabled: runBtn?.disabled, cancel: btnIn('Huỷ')?.style.display !== 'none', bar: runBtn?.nextElementSibling?.nextElementSibling?.classList.contains('progress') && runBtn.nextElementSibling.nextElementSibling.style.display !== 'none' };
    S.undo(); // project bị thay bằng bản trước (vẫn còn clip ảnh)
    await j.promise.catch(() => {}); await wait(150);
    const live = M.findClip(S.state.project, ic.id)?.clip; o.live = { state: j.state, name: live?.name, btnBack: !!btnIn('Tăng độ phân giải ×2') && !btnIn('⏳') };
    S.undo(); o.undoAi = M.findClip(S.state.project, ic.id)?.clip.name;
    // clip bị xoá trong lúc chạy
    const k = Q.enqueue({ key: 'del', label: 'Việc trên clip bị xoá', run: async (x) => { await fake(300, [], 'D')(x); M.liveClip(S.state.project, tc.id).name = 'x'; S.commit('x'); } });
    await wait(50); S.state.project.tracks[0].clips = S.state.project.tracks[0].clips.filter((c) => c.id !== tc.id); S.commit('xoá');
    try { await k.promise; o.del = 'resolved'; } catch (e) { o.del = e.message; }
    o.delState = k.state; o.clipsLeft = S.state.project.tracks[0].clips.length;
    return o;
  });
  await b.close();
  let ok = true; const chk = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? 'OK  ' : 'LỖI') + ' ' + name + (cond ? '' : '  → ' + JSON.stringify(info))); };
  chk('chạy lần lượt: A đang chạy, B chờ; bấm lại cùng khoá trả về đúng việc cũ', R.mid.aState === 'running' && R.mid.bState === 'queued' && R.mid.same, R.mid);
  chk('chip trên thanh trên cùng: hiện “🧠 3 việc · x%”', R.mid.chipShown && /🧠 3 việc · \d+%/.test(R.mid.chip), R.mid);
  chk('bấm chip: danh sách 3 việc, mỗi việc có nút huỷ', R.pop.shown && R.pop.rows === 3 && R.pop.cancelBtns === 3, R.pop);
  chk('huỷ việc đang chờ: bỏ ngay, không bao giờ chạy', R.cQueuedCancel === 'cancelled' && !R.order.includes('start C'), R);
  chk('huỷ việc đang chạy: dừng ở bước kế, promise báo AbortError', R.bRunning === 'running' && R.bRes === 'AbortError' && R.final.join() === 'done,cancelled,cancelled' && !R.order.includes('end B'), R);
  chk('thứ tự: A xong rồi B mới bắt đầu; kết quả A trả về', R.order.indexOf('end A') < R.order.indexOf('start B') && R.ra === 'A xong', R.order);
  chk('hết việc: chip báo Xong', /Xong/.test(R.chipDone), R.chipDone);
  chk('Inspector vẽ lại giữa chừng: nút mới vẫn hiện ⏳ + nút Huỷ + thanh tiến độ', R.redraw.running && R.redraw.disabled && R.redraw.cancel && R.redraw.bar, R.redraw);
  chk('hoàn tác trong lúc chạy: kết quả ghi vào clip của project hiện tại; nút trở lại bình thường', R.live.state === 'done' && R.live.name === 'ĐÃ XỬ LÝ' && R.live.btnBack, R.live);
  chk('Ctrl+Z bỏ được kết quả AI', R.undoAi === 'q', R.undoAi);
  chk('clip bị xoá trong lúc chạy: báo lỗi rõ ràng, project không hỏng', R.delState === 'error' && /bị xoá/.test(R.del) && R.clipsLeft === 1, R);
  chk('không có lỗi trang', !errs.length, errs);
  console.log(ok ? 'OK ai_queue' : 'HỎNG ai_queue'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
