// Lưu trữ cục bộ bằng IndexedDB (media + dự án) – không cần máy chủ
const DB_NAME = 'minkprocut';
const STORES = ['blobs', 'projects', 'kv'];
let dbp;

function open() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

/** Ghi; trả về true/false. Lỗi (ổ đầy, hết hạn mức của WebView2…) không ném ra nhưng phát sự kiện `mink-db-error` để giao diện báo cho người dùng —
 * trước đây chỉ ghi console, người dùng chỉ biết khi mở lại thấy “Thiếu N file media”. */
export const dbPut = (store, key, val) => tx(store, 'readwrite', (s) => s.put(val, key)).then(() => true, (e) => {
  console.warn('dbPut', e);
  dispatchEvent(new CustomEvent('mink-db-error', { detail: { store, key, error: e } }));
  return false;
});
export const dbGet = (store, key) => tx(store, 'readonly', (s) => s.get(key)).catch(() => undefined);
export const dbDel = (store, key) => tx(store, 'readwrite', (s) => s.delete(key)).catch(() => undefined);
export const dbKeys = (store) => tx(store, 'readonly', (s) => s.getAllKeys()).catch(() => []);
