// Hàng đợi xuất: xếp nhiều lần xuất (khác định dạng / độ phân giải / phạm vi) rồi chạy lần lượt
import { exportVideo, exportImages } from './exporter.js';
import { saveBlob } from '../core/native.js';
import { bus } from '../core/store.js';

export const queue = [];
let running = false, ctrl = null;
let nextId = 1;

/** job: { name, format, project (bản sao), opts, sink?, label } */
export function addJob(job) {
  const j = { id: nextId++, status: 'wait', progress: 0, msg: 'Đang chờ', ...job };
  queue.push(j);
  bus.emit('queue');
  return j;
}
export function removeJob(id) {
  const i = queue.findIndex((j) => j.id === id);
  if (i >= 0 && queue[i].status !== 'run') { queue.splice(i, 1); bus.emit('queue'); }
}
export function clearFinished() {
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].status === 'done' || queue[i].status === 'error') queue.splice(i, 1);
  bus.emit('queue');
}
export const isRunning = () => running;
export function stopQueue() { ctrl?.abort(); }

async function runJob(job, signal) {
  const onProgress = (k, msg) => { job.progress = k; job.msg = msg || ''; bus.emit('queue'); };
  if (job.format === 'gif' || job.format === 'png') {
    const out = await exportImages(job.project, { ...job.opts, kind: job.format, signal, onProgress });
    const r = await saveBlob(out.blob, job.fileBase, out.ext);
    job.msg = `Xong ${out.frames} khung · ${r?.name || ''}`;
  } else {
    const out = await exportVideo(job.project, { ...job.opts, sink: job.sink, signal, onProgress });
    let name = job.sink?.name;
    if (out.blob) { const r = await saveBlob(out.blob, job.fileBase, job.format); name = r?.name; }
    job.msg = `Xong trong ${out.seconds.toFixed(1)}s · ${name || ''}`;
  }
}

/** Chạy lần lượt các việc đang chờ; việc lỗi không chặn các việc sau */
export async function runQueue() {
  if (running) return;
  running = true; ctrl = new AbortController();
  try {
    for (const job of queue) {
      if (job.status !== 'wait') continue;
      if (ctrl.signal.aborted) break;
      job.status = 'run'; job.progress = 0; job.msg = 'Đang xuất…'; bus.emit('queue'); bus.emit('export', true);
      try { await runJob(job, ctrl.signal); job.status = 'done'; job.progress = 1; }
      catch (e) { job.status = 'error'; job.msg = e.name === 'AbortError' ? 'Đã huỷ' : '❌ ' + (e.message || e); console.warn(e); }
      bus.emit('queue'); bus.emit('export', false);
    }
  } finally { running = false; ctrl = null; bus.emit('queue'); }
}
