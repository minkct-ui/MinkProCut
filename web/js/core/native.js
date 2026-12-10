// Tích hợp ứng dụng Windows (Tauri): hộp thoại lưu file gốc, ghi thẳng xuống ổ đĩa theo luồng
import { downloadBlob } from './util.js';

const T = () => window.__TAURI__;
export const isDesktop = () => !!T()?.core;

export const FILE_TYPES = {
  mp4: { desc: 'Video MP4', mime: 'video/mp4', ext: 'mp4' },
  webm: { desc: 'Video WebM', mime: 'video/webm', ext: 'webm' },
  wav: { desc: 'Âm thanh WAV', mime: 'audio/wav', ext: 'wav' },
  mp3: { desc: 'Âm thanh MP3', mime: 'audio/mpeg', ext: 'mp3' },
  m4a: { desc: 'Âm thanh AAC (.m4a)', mime: 'audio/mp4', ext: 'm4a' },
  weba: { desc: 'Âm thanh Opus (.weba)', mime: 'audio/webm', ext: 'weba' },
  png: { desc: 'Ảnh PNG', mime: 'image/png', ext: 'png' },
  gif: { desc: 'Ảnh động GIF', mime: 'image/gif', ext: 'gif' },
  zip: { desc: 'Chuỗi ảnh PNG (zip)', mime: 'application/zip', ext: 'zip' },
  mink: { desc: 'Dự án MinkProCut', mime: 'application/octet-stream', ext: 'mink' },
  srt: { desc: 'Phụ đề SRT', mime: 'text/plain', ext: 'srt' },
  vtt: { desc: 'Phụ đề WebVTT', mime: 'text/vtt', ext: 'vtt' },
};

const safeName = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'MinkProCut';

/**
 * Hỏi nơi lưu và mở file để ghi theo luồng (không giữ cả video trong RAM).
 * Trả về sink { name, path, write(data, position), close(), abort() },
 * null nếu người dùng huỷ, hoặc undefined nếu môi trường không hỗ trợ (dùng bộ nhớ).
 */
export async function pickSaveTarget(baseName, type) {
  const ft = FILE_TYPES[type];
  const name = `${safeName(baseName)}.${ft.ext}`;
  if (isDesktop()) {
    const path = await T().dialog.save({ defaultPath: name, filters: [{ name: ft.desc, extensions: [ft.ext] }] });
    if (!path) return null;
    return openSinkAt(path);
  }
  if (window.showSaveFilePicker) {
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: ft.desc, accept: { [ft.mime]: ['.' + ft.ext] } }] });
    } catch (e) {
      if (e.name === 'AbortError') return null;
      return undefined;
    }
    const ws = await handle.createWritable();
    return queuedSink(handle.name, null,
      (data, position) => ws.write({ type: 'write', position, data }),
      () => ws.close(),
      () => ws.abort());
  }
  return undefined;
}

/** Mở file (đường dẫn đã được phép ghi) để ghi theo luồng (bản Windows) */
export async function openSinkAt(path) {
  const invoke = T().core.invoke;
  const id = await invoke('sink_open', { path });
  return queuedSink(path.split(/[\\/]/).pop(), path,
    // gửi dữ liệu nhị phân thô qua IPC (không mã hoá JSON) → nhanh, ít RAM
    (data, pos) => invoke('sink_write', data, { headers: { 'x-sink': String(id), 'x-pos': String(pos) } }),
    () => invoke('sink_close', { id, remove: false }),
    () => invoke('sink_close', { id, remove: true }));
}

/** Hộp thoại Lưu chỉ để lấy đường dẫn (file do chương trình khác — ví dụ FFmpeg — ghi). Trả về đường dẫn, hoặc null nếu huỷ (bản Windows) */
export async function pickSavePath(baseName, ext, desc) {
  if (!isDesktop()) return null;
  return (await T().dialog.save({ defaultPath: `${safeName(baseName)}.${ext}`, filters: [{ name: desc, extensions: [ext] }] })) || null;
}

function queuedSink(name, path, writeFn, closeFn, removeFn) {
  let q = Promise.resolve();
  let err = null;
  let pending = 0;
  return {
    name, path,
    get pending() { return pending; },
    write(data, pos) {
      const copy = data.slice(); // bộ ghép kênh có thể tái dùng vùng nhớ
      pending += copy.byteLength;
      q = q.then(() => (err ? null : writeFn(copy, pos))).catch((e) => { err = e; }).finally(() => { pending -= copy.byteLength; });
    },
    /** Chờ khi hàng đợi ghi quá lớn (ổ đĩa chậm) để RAM không phình */
    async drain(limit = 64 * 1048576) { while (pending > limit) await q; },
    async close() { await q; await closeFn(); if (err) throw err; },
    async abort() { await q.catch(() => {}); try { await (removeFn || closeFn)(); } catch {} },
  };
}

/** Lưu một Blob nhỏ/vừa (dự án, WAV, PNG, phụ đề) */
export async function saveBlob(blob, baseName, type) {
  if (isDesktop()) {
    const sink = await pickSaveTarget(baseName, type);
    if (!sink) return null;
    const CH = 8 * 1048576;
    for (let o = 0; o < blob.size; o += CH) {
      sink.write(new Uint8Array(await blob.slice(o, o + CH).arrayBuffer()), o);
      await sink.drain(32 * 1048576);
    }
    await sink.close();
    return sink;
  }
  downloadBlob(blob, `${safeName(baseName)}.${FILE_TYPES[type].ext}`);
  return { name: `${safeName(baseName)}.${FILE_TYPES[type].ext}` };
}

/** Mở thư mục chứa file vừa xuất (bản Windows) */
export async function revealFile(path) {
  if (!isDesktop() || !path) return;
  try { await T().opener.revealItemInDir(path); } catch (e) { console.warn(e); }
}

/**
 * Nguồn đọc theo khúc cho file .mink ở đường dẫn `path` (bản Windows): đọc phần đầu + từng media qua lệnh `read_project_range`,
 * thay vì nạp cả file (có thể vài GB) vào RAM rồi chép qua IPC như `read_project`.
 */
export async function openProjectSource(path) {
  const invoke = T().core.invoke;
  const size = await invoke('project_size', { path });
  const CH = 32 * 1048576;
  const read = async (a, b) => new Uint8Array(await invoke('read_project_range', { path, offset: a, len: Math.max(0, b - a) }));
  const src = {
    name: path.split(/[\\/]/).pop(), size,
    slice: (a, b) => ({ arrayBuffer: async () => (await read(a, Math.min(b, size))).buffer, text: async () => new TextDecoder().decode(await read(a, Math.min(b, size))) }),
    /** Blob của [a, b) ghép từ các khúc 32 MB (Chromium giữ Blob lớn ở tiến trình trình duyệt / ổ đĩa, không ở bộ nhớ trang) */
    async readBlob(a, b, type = '') {
      const parts = [];
      for (let o = a; o < b; o += CH) parts.push(new Blob([await read(o, Math.min(b, o + CH))]));
      return new Blob(parts, { type });
    },
  };
  return src;
}