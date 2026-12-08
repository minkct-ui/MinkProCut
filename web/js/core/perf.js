// Hiệu năng: chế độ tiết kiệm, giới hạn khung hình xem trước, giám sát tài nguyên
import { bus } from './store.js';

const KEY = 'mink-perf';
const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

export const perf = Object.assign(
  { eco: lowEnd, monitor: true, maxPreviewFps: 60, useProxy: true, autoProxy: lowEnd },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(),
);

export function setPerf(patch) {
  Object.assign(perf, patch);
  try { localStorage.setItem(KEY, JSON.stringify(perf)); } catch {}
  applyPerf();
  bus.emit('perf');
}

export function applyPerf() {
  document.documentElement.dataset.eco = perf.eco ? '1' : '0';
}

/** Số khung/giây tối đa khi phát xem trước */
export function previewFpsCap(projectFps) {
  const want = Math.max(24, projectFps || 30);
  return Math.min(want, perf.eco ? 30 : perf.maxPreviewFps || 60);
}

/** Ngân sách bộ nhớ cho âm thanh đã giải mã (byte) */
export const audioBudget = () => (perf.eco ? 160 : 448) * 1024 * 1024;

// ---- thống kê thời gian thực ----
export const stats = { fps: 0, renderMs: 0, frames: 0, last: performance.now(), audioBytes: 0 };

export function noteFrame(ms) {
  stats.renderMs = stats.renderMs * 0.9 + ms * 0.1;
  stats.frames++;
  const now = performance.now();
  if (now - stats.last >= 1000) {
    stats.fps = Math.round((stats.frames * 1000) / (now - stats.last));
    stats.frames = 0; stats.last = now;
  }
}

export function memoryMB() {
  const m = performance.memory;
  return m ? Math.round(m.usedJSHeapSize / 1048576) : null;
}
