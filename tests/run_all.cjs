// Chạy tất cả kịch bản trong tests/browser/ và gom kết quả thành một bảng + một mã thoát (0 = đạt hết).
//   node tests/run_all.cjs                  chạy hết (tuần tự, hoặc JOBS=3 để chạy song song)
//   node tests/run_all.cjs smoke joincut    chỉ chạy các bài có tên này
//   SKIP=face,kho node tests/run_all.cjs    bỏ qua một số bài
// Phân loại từng bài:
//   PASS (assert)    in ra dòng "OK …"            — bài có assert tự kiểm
//   PASS (chỉ lỗi)   thoát 0, không "FAIL", mảng "errs" rỗng — bài cũ chưa có assert: chỉ chứng minh không lỗi trang, KHÔNG chứng minh kết quả đúng
//   FAIL             mã thoát ≠ 0, có dòng "FAIL …", "errs" không rỗng, hoặc quá thời gian
//   SKIP             cần điều kiện không có (Internet / ảnh chân dung / chỉ để xem ảnh) — lý do ghi trong bảng
// Biến môi trường: CSP=1 (chạy dưới CSP của bản Windows, vi phạm = hỏng), ONLINE=1 (chạy cả bài cần Internet), FACE_IMG (ảnh chân dung cho face*.cjs), JOBS (số bài chạy song song, mặc định 1), TIMEOUT (giây mỗi bài, mặc định 420; anim_all ×4, store_compile ×3), JSON (đường dẫn ghi kết quả JSON).
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'browser');
const ALWAYS_SKIP = {
  store_sheet: 'chỉ dựng ảnh để xem bằng mắt, không kiểm tra gì',
};
// Bài cần Internet (tải mô hình hàng trăm MB): chỉ chạy khi ONLINE=1
const NEED_NET = { translate_ui: 'cần Internet để tải mô hình OPUS-MT (ONLINE=1)', vendor_ai: 'cần Internet để tải mô hình Whisper / Piper / OPUS-MT (ONLINE=1)' };
// CSP=1: chạy mọi bài dưới CSP của bản Windows (tests/csp_preload.cjs); vi phạm CSP = hỏng
const CSP_ON = process.env.CSP === '1';
const NEED_IMG = ['face'];
// Bài rất nặng (hàng trăm ô ảnh động / hàng nghìn shader trên SwiftShader): nhân thời gian chờ. anim_all mất ~6,5 phút trên máy 4 lõi, quá 7 phút trên runner 2 lõi của CI.
const SLOW = { anim_all: 4, store_compile: 3 };
const all = fs.readdirSync(DIR).filter((f) => f.endsWith('.cjs')).map((f) => f.slice(0, -4)).sort();
const only = process.argv.slice(2);
const userSkip = new Set((process.env.SKIP || '').split(',').filter(Boolean));
const names = only.length ? only : all;
const JOBS = Math.max(1, +process.env.JOBS || 1), TMO = (+process.env.TIMEOUT || 420) * 1000;
// Bài đo THỜI GIAN (so tốc độ, chờ có giới hạn) hỏng chập chờn khi chạy song song với bài khác vì tranh CPU → luôn chạy riêng, sau khi các bài song song đã xong.
const SOLO = new Set(['ort_threads', 'interp']);
const hasImg = process.env.FACE_IMG && fs.existsSync(process.env.FACE_IMG);

function skipReason(n) {
  if (!all.includes(n)) return 'không có file tests/browser/' + n + '.cjs';
  if (userSkip.has(n)) return 'bỏ qua theo SKIP=';
  if (ALWAYS_SKIP[n]) return ALWAYS_SKIP[n];
  if (NEED_NET[n] && process.env.ONLINE !== '1') return NEED_NET[n];
  if (NEED_IMG.includes(n) && !hasImg) return 'cần FACE_IMG (ảnh chân dung, ví dụ https://storage.googleapis.com/mediapipe-assets/portrait.jpg)';
  return null;
}
function classify(code, out, timedOut) {
  if (timedOut) return { s: 'FAIL', why: 'quá thời gian' };
  if (/^CSPVIOLATION/m.test(out)) return { s: 'FAIL', why: (out.match(/^CSPVIOLATION.*$/m) || [''])[0].slice(0, 300) };
  if (/^FAIL/m.test(out)) return { s: 'FAIL', why: (out.match(/^FAIL.*$/m) || [''])[0].slice(0, 300) };
  if (/^SKIP/m.test(out)) return { s: 'SKIP', why: (out.match(/^SKIP.*$/m) || [''])[0].slice(0, 200) };
  if (code !== 0) return { s: 'FAIL', why: 'mã thoát ' + code + ' · ' + out.trim().split('\n').slice(-2).join(' | ').slice(0, 300) };
  if (/^pageerror/m.test(out)) return { s: 'FAIL', why: (out.match(/^pageerror.*$/m) || [''])[0].slice(0, 300) };
  if (/"errs"\s*:\s*\[\s*"/.test(out)) return { s: 'FAIL', why: 'errs không rỗng: ' + (out.match(/"errs"\s*:\s*\[[^\]]{0,240}/) || [''])[0] };
  if (/^OK /m.test(out)) return { s: 'PASS', kind: 'assert', why: (out.match(/^OK .*$/m) || [''])[0].slice(0, 120) };
  return { s: 'PASS', kind: 'errors-only', why: '' };
}
function run(name) {
  return new Promise((resolve) => {
    const t0 = Date.now(); let out = '', timedOut = false;
    const p = spawn(process.execPath, [...(CSP_ON ? ['--require', path.join(__dirname, 'csp_preload.cjs')] : []), path.join(DIR, name + '.cjs')], { env: { ...process.env, NODE_PATH: process.env.NODE_PATH || '' }, cwd: path.join(__dirname, '..') });
    const to = setTimeout(() => { timedOut = true; p.kill('SIGKILL'); }, TMO * (SLOW[name] || 1));
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { clearTimeout(to); resolve({ name, ...classify(code, out, timedOut), sec: +((Date.now() - t0) / 1000).toFixed(1), tail: out.trim().split('\n').slice(-3).join('\n').slice(0, 600) }); });
  });
}
(async () => {
  const results = []; const queue = names.filter((n) => JOBS === 1 || !SOLO.has(n)); const solo = JOBS === 1 ? [] : names.filter((n) => SOLO.has(n));
  const worker = async () => {
    for (let n; (n = queue.shift());) {
      const sk = skipReason(n);
      if (sk) { results.push({ name: n, s: 'SKIP', why: sk, sec: 0 }); console.log('SKIP', n, '·', sk); continue; }
      const r = await run(n); results.push(r);
      console.log(r.s === 'FAIL' ? 'FAIL' : r.s === 'SKIP' ? 'SKIP' : 'PASS', n.padEnd(18), (r.kind === 'assert' ? '[assert]   ' : r.kind === 'errors-only' ? '[chỉ lỗi]  ' : '').padEnd(11), r.sec + 's', r.s === 'FAIL' ? '· ' + r.why : '');
    }
  };
  await Promise.all(Array.from({ length: JOBS }, worker));
  if (solo.length) { queue.push(...solo); await worker(); } // một mình, không có bài nào chạy cùng
  results.sort((a, b) => a.name.localeCompare(b.name));
  const c = (f) => results.filter(f).length;
  const summary = { total: results.length, pass: c((r) => r.s === 'PASS'), passAssert: c((r) => r.kind === 'assert'), passErrorsOnly: c((r) => r.kind === 'errors-only'), fail: c((r) => r.s === 'FAIL'), skip: c((r) => r.s === 'SKIP') };
  console.log('\n' + JSON.stringify(summary));
  console.log(`Tổng ${summary.total}: đạt ${summary.pass} (có assert ${summary.passAssert}, chỉ kiểm lỗi trang ${summary.passErrorsOnly}), hỏng ${summary.fail}, bỏ qua ${summary.skip}`);
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify({ summary, results }, null, 1));
  for (const r of results.filter((x) => x.s === 'FAIL')) console.log('\n--- ' + r.name + ' ---\n' + (r.tail || r.why));
  process.exit(summary.fail ? 1 : 0);
})();
