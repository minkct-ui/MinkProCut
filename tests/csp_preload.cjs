// Nạp trước (node --require) khi chạy `CSP=1 node tests/run_all.cjs`: gắn đúng CSP của bản Windows (đọc từ src-tauri/tauri.conf.json —
// một nguồn duy nhất) vào mọi phản hồi mà bài kiểm thử tự phục vụ qua context.route / page.route, và in mỗi vi phạm thành dòng
// "CSPVIOLATION …" (run_all coi là FAIL). Nhờ vậy toàn bộ bộ kiểm thử chứng minh CSP không làm hỏng tính năng nào.
const fs = require('fs'), path = require('path');
const conf = JSON.parse(fs.readFileSync(path.join(__dirname, '../src-tauri/tauri.conf.json'), 'utf8'));
const CSP = conf.app?.security?.csp;
if (typeof CSP !== 'string' || !CSP) throw new Error('tauri.conf.json chưa có app.security.csp dạng chuỗi');
const pw = require('playwright');
const report = (t) => { if (/Content Security Policy|Refused to/.test(t)) process.stdout.write('CSPVIOLATION ' + t.slice(0, 400).replace(/\n/g, ' ') + '\n'); };
const wrapRoute = (target) => {
  const orig = target.route.bind(target);
  target.route = (url, handler, opts) => orig(url, (route, req) => {
    const f = route.fulfill.bind(route);
    route.fulfill = (o = {}) => f({ ...o, headers: { ...(o.headers || {}), 'Content-Security-Policy': CSP } });
    return handler(route, req);
  }, opts);
};
const seen = new WeakSet();
const wrapPage = (p) => { if (seen.has(p)) return p; seen.add(p); wrapRoute(p); p.on('console', (m) => report(m.text())); return p; };
const wrapCtx = (c) => {
  if (seen.has(c)) return c; seen.add(c);
  wrapRoute(c);
  const np = c.newPage.bind(c); c.newPage = async (...a) => wrapPage(await np(...a));
  return c;
};
for (const type of [pw.chromium]) {
  const launch = type.launch.bind(type);
  type.launch = async (...a) => {
    const b = await launch(...a);
    const nc = b.newContext.bind(b); b.newContext = async (...x) => wrapCtx(await nc(...x));
    const np = b.newPage.bind(b); b.newPage = async (...x) => { const p = await np(...x); wrapCtx(p.context()); return wrapPage(p); };
    return b;
  };
}
