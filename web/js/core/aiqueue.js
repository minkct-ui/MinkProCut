// Hàng đợi việc AI chạy nền: tăng độ phân giải, xoá vật thể, lồng tiếng, tách giọng, phụ đề…
// Mỗi việc chạy lần lượt (một việc một lúc, vì mỗi việc đã dùng hết bể worker / GPU). Suy luận nằm trong Web Worker nên
// giao diện vẫn dựng được trong lúc chờ; kết quả được ghi vào project HIỆN TẠI khi xong (xem liveClip).
// Trạng thái phát qua bus 'aiqueue' → nút trong Inspector (vẽ lại bất cứ lúc nào vẫn thấy tiến độ) + chip trên thanh trên cùng.
import { bus, toast } from './store.js';

/** @typedef {{ id:number, key:string, label:string, state:'queued'|'running'|'done'|'error'|'cancelled', p:number, text:string,
 *  ac:AbortController, promise:Promise<any>, result?:any, error?:any, t0:number, t1?:number }} AiJob */

/** @type {AiJob[]} */
export const jobs = [];
let seq = 0, running = null, pending = false;
const KEEP_MS = 6000; // việc đã xong còn hiện trong danh sách một lúc

function emit(now = false) {
  if (now) { pending = false; bus.emit('aiqueue', jobs); return; }
  if (pending) return;
  pending = true; setTimeout(() => { if (pending) { pending = false; bus.emit('aiqueue', jobs); } }, 80);
}

const isActive = (j) => j.state === 'queued' || j.state === 'running';
/** Việc đang chờ / đang chạy có khoá `key` (mỗi nút một khoá, ví dụ 'upscale:<clipId>') */
export const activeJob = (key) => jobs.find((j) => j.key === key && isActive(j)) || null;
export const activeJobs = () => jobs.filter(isActive);

/**
 * Thêm việc vào hàng đợi. run({ signal, onProgress(frac, text) }) → Promise. Cùng khoá đang chạy/chờ thì trả lại việc cũ.
 * opts.quiet: không tự toast khi xong / lỗi (nơi gọi tự báo).
 * @returns {AiJob}
 */
export function enqueue({ key, label, run, quiet = false }) {
  const old = key && activeJob(key);
  if (old) return old;
  /** @type {AiJob} */
  const job = { id: ++seq, key: key || 'job' + seq, label, state: 'queued', p: 0, text: running ? 'Đang chờ việc trước xong…' : '', ac: new AbortController(), t0: Date.now(), quiet };
  job.promise = new Promise((res, rej) => { job._res = res; job._rej = rej; });
  job.promise.catch(() => {});
  job.run = run;
  jobs.push(job); emit(true);
  queueMicrotask(pump);
  return job;
}

/** Huỷ một việc (đang chờ: bỏ ngay; đang chạy: báo signal, việc tự dừng ở mốc kế tiếp) */
export function cancelJob(id) {
  const j = jobs.find((x) => x.id === id);
  if (!j || !isActive(j)) return;
  j.ac.abort();
  if (j.state === 'queued') settle(j, 'cancelled', new DOMException('Đã huỷ', 'AbortError'));
  else { j.text = 'Đang huỷ…'; emit(true); }
}

function settle(j, st, val) {
  j.state = st; j.t1 = Date.now();
  if (st === 'done') { j.p = 1; j.result = val; j._res(val); } else { j.error = val; j._rej(val); }
  emit(true);
  setTimeout(() => { const i = jobs.indexOf(j); if (i >= 0 && !isActive(j)) { jobs.splice(i, 1); emit(); } }, KEEP_MS);
}

async function pump() {
  if (running) return;
  const j = jobs.find((x) => x.state === 'queued');
  if (!j) return;
  running = j; j.state = 'running'; j.text = ''; emit(true);
  try {
    const r = await j.run({ signal: j.ac.signal, onProgress: (p, txt) => { if (Number.isFinite(p)) j.p = Math.max(0, Math.min(1, p)); if (txt != null) j.text = txt; emit(); } });
    if (j.ac.signal.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    settle(j, 'done', r);
    if (!j.quiet) toast(typeof r === 'string' ? r : '✅ Xong: ' + j.label, 'ok');
  } catch (e) {
    const ab = e?.name === 'AbortError';
    settle(j, ab ? 'cancelled' : 'error', e);
    if (!j.quiet) { if (ab) toast('Đã huỷ “' + j.label + '” — project không thay đổi', 'warn'); else { console.error(e); toast('Thất bại (' + j.label + '): ' + (e?.message || e), 'error'); } }
  } finally {
    running = null;
    queueMicrotask(pump);
  }
}

/** Chờ hàng đợi trống (dùng cho kiểm thử) */
export async function idle() { while (activeJobs().length) await Promise.allSettled(activeJobs().map((j) => j.promise)); }
