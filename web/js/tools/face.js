// Nhận diện khuôn mặt chạy trên máy: MediaPipe Face Landmarker (Google, Apache-2.0, ~3,7 MB, 478 điểm gồm cả mống mắt).
// Dùng cho: làm đẹp tự động, khử mắt đỏ theo vị trí mắt, căn chỉnh khuôn mặt. Không gửi hình lên mạng; mô hình tải 1 lần rồi lưu cache.
const VER = '0.10.21';
const TV_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
const CACHE = 'minkprocut-face-v1';

export const faceState = { status: 'idle', error: null }; // idle | loading | ready | error
let P = null, lm = null; const listeners = new Set();
export const onFaceState = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const set = (status, error = null) => { faceState.status = status; faceState.error = error; for (const f of listeners) f(faceState); };

async function modelBytes() {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch {}
  let res = cache && (await cache.match(MODEL_URL));
  if (!res) {
    res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`Tải mô hình thất bại (${res.status})`);
    cache?.put(MODEL_URL, res.clone()).catch(() => {});
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Tải thư viện + mô hình khuôn mặt (1 lần). Gọi nhiều lần an toàn. */
export function loadFace() {
  if (lm) return Promise.resolve(lm);
  if (P) return P;
  set('loading');
  P = (async () => {
    const tv = await import(/* @vite-ignore */ TV_URL);
    const files = await tv.FilesetResolver.forVisionTasks(WASM_URL);
    const buf = await modelBytes();
    lm = await tv.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: buf, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4,
    });
    set('ready');
    return lm;
  })().catch((e) => { P = null; set('error', 'Không tải được mô hình khuôn mặt (cần Internet lần đầu): ' + (e.message || e)); throw e; });
  return P;
}
export const faceReady = () => !!lm;

/** Dò khuôn mặt trong canvas/ảnh. Trả về mảng khuôn mặt đã phân tích (to nhất trước), [] nếu không thấy. */
export function detectFaces(source) {
  if (!lm) return [];
  const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
  try {
    const res = lm.detect(source);
    return (res.faceLandmarks || []).map((pts) => analyseFace(pts, w, h)).filter(Boolean).sort((a, b) => b.width - a.width);
  } catch (e) { console.warn('face', e); return []; }
}

const IRIS_R = 468, IRIS_L = 473; // tâm mống mắt (mắt bên trái / phải của hình)
const mean = (pts, ids) => { let x = 0, y = 0; for (const i of ids) { x += pts[i].x; y += pts[i].y; } return { x: x / ids.length, y: y / ids.length }; };

/**
 * Phân tích 478 điểm (toạ độ 0..1) → thông số dùng được. w,h = kích thước ảnh (để tính góc đúng tỉ lệ).
 * Trả về { eyes:[{u,v},{u,v}] (trái→phải của hình), cu,cv (tâm mặt: giữa hai mắt), roll (độ; + = nghiêng theo chiều kim đồng hồ),
 *   eye (khoảng cách hai mắt, tính bằng pixel ảnh), width (bề rộng mặt, pixel), box:{u0,v0,u1,v1}, skin:[{u,v}...] (điểm trán/má để lấy mẫu da) }
 */
export function analyseFace(pts, w, h) {
  if (!pts || pts.length < 400) return null;
  const hasIris = pts.length >= 478;
  // trái/phải của hình: đặt theo x tăng dần
  let a = hasIris ? { x: pts[IRIS_R].x, y: pts[IRIS_R].y } : mean(pts, [33, 133, 159, 145]);
  let b = hasIris ? { x: pts[IRIS_L].x, y: pts[IRIS_L].y } : mean(pts, [362, 263, 386, 374]);
  if (a.x > b.x) [a, b] = [b, a];
  const dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
  const eye = Math.hypot(dx, dy);
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return {
    eyes: [{ u: a.x, v: a.y }, { u: b.x, v: b.y }],
    cu: (a.x + b.x) / 2, cv: (a.y + b.y) / 2,
    roll: (Math.atan2(dy, dx) * 180) / Math.PI, eye,
    width: Math.hypot((pts[454].x - pts[234].x) * w, (pts[454].y - pts[234].y) * h),
    box: { u0: x0, v0: y0, u1: x1, v1: y1 },
    chin: { u: pts[152].x, v: pts[152].y }, // điểm cằm (thon mặt)
    jaw: Math.hypot((pts[397].x - pts[172].x) * w, (pts[397].y - pts[172].y) * h), // bề rộng hàm (pixel)
    eyeH: (Math.hypot((pts[145].x - pts[159].x) * w, (pts[145].y - pts[159].y) * h) + Math.hypot((pts[374].x - pts[386].x) * w, (pts[374].y - pts[386].y) * h)) / 2, // độ mở mắt (pixel)
    skin: [10, 117, 346, 205, 425].map((i) => ({ u: pts[i].x, v: pts[i].y })), // trán + hai má
  };
}

/** Tỉ lệ điểm ảnh "đỏ rực" trong đĩa bán kính r (pixel) quanh (cx,cy) của một ImageData-like {data,width,height}. */
export function redFraction(img, cx, cy, r) {
  const { data, width, height } = img; let n = 0, red = 0;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(width - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
    const i = (y * width + x) * 4, R = data[i] / 255, G = data[i + 1] / 255, B = data[i + 2] / 255;
    n++; if (R > 0.35 && R - Math.max(G, B) > 0.22 && Math.max(G, B) / R < 0.6) red++;
  }
  return n ? red / n : 0;
}

/** Độ sáng trung bình (0..1) của da quanh các điểm lấy mẫu (để chỉnh mức trắng da hợp lý) */
export function skinLuma(img, skin) {
  const { data, width, height } = img; let s = 0, n = 0;
  for (const p of skin) {
    const cx = Math.round(p.u * width), cy = Math.round(p.v * height), r = Math.max(2, Math.round(width * 0.012));
    for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x++) {
      const i = (y * width + x) * 4; s += (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255; n++;
    }
  }
  return n ? s / n : 0.5;
}
