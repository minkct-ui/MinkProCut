// Bộ nhớ ứng dụng (IndexedDB của WebView2): đo dung lượng và dọn file media không còn dự án nào dùng.
// Khoá trong kho 'blobs':
//   <mediaId>            file media của dự án (đang làm / gần đây)            ← chỉ loại này được dọn
//   px:<mediaId>         bản proxy của media                                   ← dọn khi media không còn được dùng
//   ast:… lut:… ovl:…    kho tài nguyên / LUT / video phủ của người dùng       ← không bao giờ đụng tới
//   <mẫu>:<mediaId>      media của mẫu dự án người dùng lưu                     ← không bao giờ đụng tới
// “Được dùng” = có trong thư viện media (project.media) của: dự án đang làm (bản trong DB + bản đang mở + mọi tầng clip lồng),
// mọi dự án gần đây, và mọi ảnh chụp trong lịch sử hoàn tác / làm lại (để Ctrl+Z sau khi dọn vẫn còn file).
import { dbKeys, dbGet, dbDel } from './db.js';

const LOCK = 'mink-app';

/** Giữ khoá chia sẻ suốt đời trang: phiên khác (tab khác của bản web) biết trang này còn sống thì không dọn */
export function holdAppLock() {
  navigator.locks?.request(LOCK, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {});
}

/** Số phiên khác đang mở (0 nếu không đo được) */
async function otherSessions(selfHolds) {
  try {
    const q = await navigator.locks.query();
    return Math.max(0, (q.held || []).filter((l) => l.name === LOCK).length - (selfHolds ? 1 : 0));
  } catch { return 0; }
}

/** Tập id media đang được dùng. `live` = các thư viện media đang mở trong phiên (dự án gốc, ảnh chụp hoàn tác…) */
export async function referencedMediaIds(live = []) {
  const used = new Set();
  const add = (media) => { for (const k of Object.keys(media || {})) used.add(k); };
  for (const m of live) add(m);
  add((await dbGet('projects', 'current'))?.media);
  for (const k of await dbKeys('projects')) if (String(k).startsWith('recent:')) add((await dbGet('projects', k))?.project?.media);
  return used;
}

/**
 * Dọn file media mồ côi. Trả về { removed, bytes, skipped }.
 * `live`: thư viện media đang mở (bắt buộc truyền khi gọi lúc đang làm việc). `selfHolds`: trang này đã giữ khoá chia sẻ chưa.
 * Không dọn nếu có phiên khác đang mở (bản web nhiều tab) — tab kia có thể vừa nhập file mà chưa kịp tự lưu.
 */
export async function collectGarbage({ live = [], selfHolds = false, dryRun = false } = {}) {
  if (await otherSessions(selfHolds)) return { removed: 0, bytes: 0, skipped: 'Đang mở MinkProCut ở nơi khác — đóng bớt rồi thử lại' };
  const used = await referencedMediaIds(live);
  let removed = 0, bytes = 0;
  for (const k of await dbKeys('blobs')) {
    const key = String(k);
    let id = key;
    if (key.startsWith('px:')) id = key.slice(3);
    else if (key.includes(':')) continue; // kho tài nguyên, LUT, video phủ, mẫu dự án: không phải media dự án
    if (used.has(id)) continue;
    const b = await dbGet('blobs', key);
    bytes += b?.size || 0; removed++;
    if (!dryRun) { await dbDel('blobs', key); if (id === key) await dbDel('kv', 'peaks:' + id); }
  }
  return { removed, bytes };
}

/** { usage, quota } byte (null nếu không đo được) */
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { usage: e.usage ?? null, quota: e.quota ?? null }; } catch { return { usage: null, quota: null }; }
}

export const fmtBytes = (n) => (n == null ? '?' : n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(0) + ' MB' : Math.round(n / 1024) + ' KB');
