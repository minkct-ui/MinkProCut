// Mô hình dữ liệu dự án: dự án → track → clip
import { prefs } from './prefs.js';
import { uid, clamp, lerp, EASINGS, easeFn, deepClone, normFps } from './util.js';
import { ANIMS_IN, ANIMS_OUT, ANIMS_LOOP, applyInOut, applyLoop } from './clipanim.js';

export const ASPECTS = {
  '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080],
  '4:5': [1080, 1350], '4:3': [1440, 1080], '21:9': [2560, 1080], '3:4': [1080, 1440],
};

export function createProject(opts = {}) {
  const [w, h] = ASPECTS[opts.aspect || '16:9'];
  return {
    version: 1,
    id: uid('prj'),
    name: opts.name || 'Dự án mới',
    width: opts.width || w,
    height: opts.height || h,
    fps: normFps(opts.fps || prefs.fps),
    background: { type: 'color', color: '#000000', blur: 40 },
    ducking: { enabled: true, amount: 12, attack: 0.25 },
    media: {},
    tracks: [createTrack('visual', 'Video chính'), createTrack('audio', 'Âm thanh')],
    markers: [],
    inPoint: null,
    outPoint: null,
  };
}

export function createTrack(kind, name) {
  return { id: uid('trk'), kind, name: name || (kind === 'audio' ? 'Âm thanh' : 'Lớp phủ'), muted: false, hidden: false, locked: false, clips: [] };
}

export const DEFAULT_TRANSFORM = () => ({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, flipX: false, flipY: false });

export const DEFAULT_ADJUST = () => ({
  exposure: 0, brightness: 0, contrast: 0, saturation: 0, vibrance: 0, temperature: 0, tint: 0, hue: 0,
  highlights: 0, shadows: 0, fade: 0, vignette: 0, grain: 0, sharpen: 0,
});

export const DEFAULT_TEXT_STYLE = () => ({
  fontFamily: 'Be Vietnam Pro', fontSize: 80, color: '#ffffff', bold: true, italic: false, align: 'center',
  lineHeight: 1.2, letterSpacing: 0, boxWidth: 90,
  strokeColor: '#000000', strokeWidth: 0,
  shadowColor: '#000000', shadowBlur: 0, shadowX: 0, shadowY: 0, shadowOpacity: 0.6,
  bgColor: '#000000', bgOpacity: 0, bgPadding: 20, bgRadius: 16,
  gradient: false, gradientColor: '#22d3ee',
  highlight: false, highlightColor: '#facc15', highlightMode: 'word',
  uppercase: false,
  hollow: false, outline2Width: 0, outline2Color: '#ffffff', extrude: 0, extrudeColor: '#000000', echo: 0, split: 0, curve: 0,
});

export function createClip(type, opts = {}) {
  const base = {
    id: uid('clp'), type, start: 0, duration: 5, in: 0, speed: 1,
    name: opts.name || '',
  };
  if (type !== 'audio') {
    Object.assign(base, {
      transform: DEFAULT_TRANSFORM(), keyframes: {}, fit: 'contain', blend: 'normal',
      crop: { left: 0, right: 0, top: 0, bottom: 0 },
      adjust: DEFAULT_ADJUST(), filter: { id: 'none', intensity: 1 },
      effects: [],
      chroma: { enabled: false, color: '#00ff00', similarity: 0.35, smoothness: 0.08, spill: 0.5 },
      mask: { type: 'none', x: 0.5, y: 0.5, w: 0.6, h: 0.6, rotation: 0, feather: 0.05, roundness: 0, invert: false },
      bgremove: { enabled: false, threshold: 0.5, softness: 0.25, invert: false },
      animIn: { type: 'none', duration: 0.5 }, animOut: { type: 'none', duration: 0.5 }, animLoop: { type: 'none', speed: 1 },
      transitionIn: { type: 'none', duration: 0.6 },
    });
  }
  if (type === 'video' || type === 'audio' || type === 'compound') {
    Object.assign(base, { volume: 1, fadeIn: 0, fadeOut: 0, muted: false, role: type === 'audio' ? 'music' : 'original' });
  }
  if (type === 'compound') { base.fit = 'none'; base.inner = { tracks: [] }; }
  if (type === 'text') {
    base.text = opts.text ?? 'Nhập văn bản';
    base.style = Object.assign(DEFAULT_TEXT_STYLE(), opts.style || {});
    base.fit = 'none';
    base.duration = opts.duration ?? 3;
  }
  if (type === 'adjust') {
    base.fit = 'none';
    base.duration = opts.duration ?? 3;
  }
  const { style, text, ...rest } = opts;
  return Object.assign(base, rest);
}

export const clipEnd = (c) => c.start + c.duration;

export function projectDuration(p) {
  let d = 0;
  for (const t of p.tracks) if (!t.engineOnly) for (const c of t.clips) d = Math.max(d, clipEnd(c));
  return d;
}

export function findClip(p, id) {
  for (const track of p.tracks) {
    const clip = track.clips.find((c) => c.id === id);
    if (clip) return { clip, track };
  }
  return null;
}

export function sortTrack(track) { track.clips.sort((a, b) => a.start - b.start); }

export const visualTracks = (p) => p.tracks.filter((t) => t.kind === 'visual');
export const audioTracks = (p) => p.tracks.filter((t) => t.kind === 'audio');

/** Track hiển thị theo thứ tự: track hình (trên→dưới), rồi track âm thanh */
export function displayTracks(p) { return [...visualTracks(p), ...audioTracks(p)]; }

export function mainTrack(p) {
  const v = visualTracks(p);
  return v[v.length - 1];
}

export function trackAcceptsClip(track, clip) {
  return track.kind === 'audio' ? clip.type === 'audio' : clip.type !== 'audio';
}

export function isFree(track, start, dur, ignoreId) {
  const end = start + dur;
  return !track.clips.some((c) => c.id !== ignoreId && c.start < end - 1e-4 && clipEnd(c) > start + 1e-4);
}

/** Thời gian nguồn (giây trong file media) tại thời điểm timeline t */
// ---------- Tốc độ & đường cong tốc độ (speed ramp) ----------
// clip.speedCurve: [[u, v], …] – u: vị trí trong clip (0..1 theo thời lượng trên timeline), v: hệ số tốc độ.
// Tốc độ thực = clip.speed × v(u). Vị trí nguồn = tích phân tốc độ (tính chính xác cho đường gấp khúc).
export const SPEED_CURVES = {
  rampUp: { name: 'Tăng tốc dần', pts: [[0, 0.5], [1, 3]] },
  rampDown: { name: 'Giảm tốc dần', pts: [[0, 3], [1, 0.5]] },
  hero: { name: 'Anh hùng', pts: [[0, 2.5], [0.33, 2.5], [0.43, 0.3], [0.6, 0.3], [0.7, 2.5], [1, 2.5]] },
  bullet: { name: 'Viên đạn', pts: [[0, 1], [0.3, 1], [0.4, 0.15], [0.65, 0.15], [0.75, 1], [1, 1]] },
  burst: { name: 'Lướt nhanh', pts: [[0, 0.6], [0.4, 0.6], [0.5, 5], [0.6, 0.6], [1, 0.6]] },
  flashIn: { name: 'Vào nhanh', pts: [[0, 4], [0.25, 4], [0.4, 1], [1, 1]] },
  flashOut: { name: 'Ra nhanh', pts: [[0, 1], [0.6, 1], [0.75, 4], [1, 4]] },
  montage: { name: 'Dựng nhịp', pts: [[0, 1], [0.2, 3], [0.4, 0.5], [0.6, 3], [0.8, 0.5], [1, 1]] },
};

export function curveAt(pts, u) {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    if (u <= x1) { const [x0, y0] = pts[i - 1]; return y0 + ((y1 - y0) * (u - x0)) / Math.max(1e-9, x1 - x0); }
  }
  return pts[pts.length - 1][1];
}

/** ∫₀ᵘ v(x) dx (chính xác: hình thang trên từng đoạn) */
export function curveIntegral(pts, u) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1] = pts[i];
    if (u <= x0) break;
    const xe = Math.min(u, x1);
    acc += ((y0 + curveAt(pts, xe)) / 2) * (xe - x0);
  }
  return acc;
}

/** Tốc độ trung bình của clip (đổi giữa thời lượng nguồn và thời lượng trên timeline) */
export const effSpeed = (clip) => (clip.speed || 1) * (clip.speedCurve ? curveIntegral(clip.speedCurve, 1) : 1);
/** Độ dài đoạn nguồn mà clip sử dụng */
export const srcSpan = (clip) => clip.duration * effSpeed(clip);
/** Tốc độ tức thời tại thời điểm t của timeline */
export const rateAt = (clip, t) => (clip.speed || 1) * (clip.speedCurve ? curveAt(clip.speedCurve, (t - clip.start) / Math.max(1e-6, clip.duration)) : 1);

// Phát ngược: clip.reverse = true → clip.in là điểm nguồn TẠI ĐẦU clip (đầu cao của đoạn), nguồn chạy lùi theo thời gian.
export const srcDir = (clip) => (clip.reverse ? -1 : 1);
/** Đoạn nguồn clip dùng: [thấp, cao] */
export function srcRange(clip) {
  const span = srcSpan(clip);
  return clip.reverse ? [clip.in - span, clip.in] : [clip.in, clip.in + span];
}
/** Độ dài nguồn còn lại (giây) tính từ điểm vào theo hướng phát – để giới hạn kéo dài clip */
export const srcAvail = (clip, mediaDur) => (clip.reverse ? clip.in : Math.max(0, (mediaDur || 0) - clip.in));

export function sourceTime(clip, t) {
  const dir = srcDir(clip);
  if (!clip.speedCurve) return clip.in + dir * (t - clip.start) * (clip.speed || 1);
  const D = Math.max(1e-6, clip.duration);
  const u = Math.max(0, Math.min(1, (t - clip.start) / D));
  return clip.in + dir * ((clip.speed || 1) * D * curveIntegral(clip.speedCurve, u) + Math.max(0, t - clip.start - D) * rateAt(clip, clip.start + D));
}

/** Ngược lại: thời điểm trên timeline ứng với vị trí nguồn ts (chia đôi – hàm đơn điệu) */
export function timelineTime(clip, ts) {
  const dir = srcDir(clip);
  if (!clip.speedCurve) return clip.start + dir * (ts - clip.in) / (clip.speed || 1);
  let lo = clip.start, hi = clip.start + clip.duration;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if ((sourceTime(clip, m) - ts) * dir < 0) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

/** Cắt đường cong theo khoảng [u0, u1] rồi giãn về [0, 1] (dùng khi tách clip) */
export function subCurve(pts, u0, u1) {
  const w = Math.max(1e-9, u1 - u0);
  const out = [[0, curveAt(pts, u0)]];
  for (const [x, y] of pts) if (x > u0 + 1e-9 && x < u1 - 1e-9) out.push([(x - u0) / w, y]);
  out.push([1, curveAt(pts, u1)]);
  return out;
}

/** Đặt (hoặc bỏ) đường cong tốc độ, giữ nguyên đoạn nguồn đang dùng */
export function setSpeedCurve(clip, pts) {
  const span = srcSpan(clip);
  clip.speedCurve = pts ? pts.map(([x, y]) => [x, y]) : null;
  if (!pts) delete clip.speedCurve;
  clip.duration = span / effSpeed(clip);
}

// ---------- Keyframes ----------
export const KF_PROPS = ['x', 'y', 'scale', 'rotation', 'opacity', 'volume'];

/** Nội suy danh sách keyframe [{t, v, e}] tại localT; không có keyframe → base */
export function evalKeys(keys, localT, base) {
  if (!keys || !keys.length) return base;
  if (localT <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (localT >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (localT >= a.t && localT <= b.t) {
      const k = (localT - a.t) / Math.max(1e-6, b.t - a.t);
      const e = easeFn(a.e)(k);
      return lerp(a.v, b.v, e);
    }
  }
  return base;
}

export function propValue(clip, prop, localT) {
  const base = prop === 'volume' ? (clip.volume ?? 1) : clip.transform?.[prop];
  return evalKeys(clip.keyframes?.[prop], localT, base);
}

// ---- Keyframe cho tham số hiệu ứng: fx.keyframes = { intensity: [...], <tênThamSố>: [...] } (thời gian tính từ đầu clip) ----
export const fxBase = (fx, def, name) => (name === 'intensity' ? (fx.intensity ?? 1) : (fx.params?.[name] ?? def?.params?.find((p) => p.name === name)?.def));
export const fxValue = (fx, def, name, localT) => evalKeys(fx.keyframes?.[name], localT, fxBase(fx, def, name));
export const fxHasKeys = (fx) => !!fx.keyframes && Object.values(fx.keyframes).some((k) => k.length);
export const hasFxKeyAt = (fx, name, localT) => !!fx.keyframes?.[name]?.some((k) => Math.abs(k.t - localT) < 0.02);
export function setFxKey(fx, name, localT, value, ease = 'inOut') {
  fx.keyframes ||= {};
  const keys = (fx.keyframes[name] ||= []);
  const t = Math.round(localT * 1000) / 1000;
  const ex = keys.find((k) => Math.abs(k.t - t) < 0.02);
  if (ex) ex.v = value; else keys.push({ t, v: value, e: ease });
  keys.sort((a, b) => a.t - b.t);
}
export function removeFxKey(fx, name, localT) {
  const keys = fx.keyframes?.[name];
  if (!keys) return;
  const i = keys.findIndex((k) => Math.abs(k.t - localT) < 0.02);
  if (i >= 0) keys.splice(i, 1);
  if (!keys.length) delete fx.keyframes[name];
  if (!Object.keys(fx.keyframes).length) delete fx.keyframes;
}
/** Giá trị đã nội suy của mọi tham số tại localT: { k: cường độ, params } */
export function fxResolve(fx, def, localT) {
  if (!fx.keyframes) return { k: fx.intensity ?? 1, params: fx.params };
  const params = { ...fx.params };
  for (const name of Object.keys(fx.keyframes)) if (name !== 'intensity') params[name] = fxValue(fx, def, name, localT);
  return { k: fxValue(fx, def, 'intensity', localT), params };
}

export function setKeyframe(clip, prop, localT, value, ease = 'inOut') {
  clip.keyframes ||= {};
  const keys = (clip.keyframes[prop] ||= []);
  const t = Math.round(localT * 1000) / 1000;
  const ex = keys.find((k) => Math.abs(k.t - t) < 0.02);
  if (ex) ex.v = value;
  else keys.push({ t, v: value, e: ease });
  keys.sort((a, b) => a.t - b.t);
}

export function removeKeyframe(clip, prop, localT) {
  const keys = clip.keyframes?.[prop];
  if (!keys) return;
  const i = keys.findIndex((k) => Math.abs(k.t - localT) < 0.02);
  if (i >= 0) keys.splice(i, 1);
  if (!keys.length) delete clip.keyframes[prop];
}

export const hasKeyAt = (clip, prop, localT) => !!clip.keyframes?.[prop]?.some((k) => Math.abs(k.t - localT) < 0.02);

// ---------- Hoạt ảnh vào/ra/lặp ----------
// Bảng hoạt ảnh nằm trong clipanim.js (40 kiểu vào, 39 kiểu ra, 26 kiểu lặp)
export { ANIMS_IN, ANIMS_OUT, ANIMS_LOOP };

/** Trả về hệ số biến đổi do hoạt ảnh tại thời điểm local */
export function animModifiers(clip, localT, W, H) {
  const m = { dx: 0, dy: 0, scale: 1, sx: 1, sy: 1, rot: 0, opacity: 1, blur: 0, reveal: 1, fx: null };
  const d = clip.duration;
  const ai = clip.animIn, ao = clip.animOut, al = clip.animLoop;
  if (ai && ai.type !== 'none' && localT < ai.duration) {
    applyInOut(m, ai.type, clamp(localT / Math.max(0.01, ai.duration), 0, 1), true, W, H);
  }
  if (ao && ao.type !== 'none' && localT > d - ao.duration) {
    applyInOut(m, ao.type, clamp((d - localT) / Math.max(0.01, ao.duration), 0, 1), false, W, H);
  }
  if (al && al.type !== 'none') applyLoop(m, al.type, al.speed || 1, localT, d, W, H);
  return m;
}

/** Mức âm lượng của clip tại thời điểm timeline t (fade + keyframe), chưa có ducking */
export function clipGainAt(clip, t) {
  if (clip.muted || clip.off) return 0;
  if (clip.win && (t < clip.win[0] || t >= clip.win[1])) return 0; // clip con của clip lồng: chỉ có tiếng trong phạm vi clip lồng
  const local = t - clip.start;
  let g = propValue(clip, 'volume', local);
  if (clip.fadeIn > 0 && local < clip.fadeIn) g *= clamp(local / clip.fadeIn, 0, 1);
  if (clip.fadeOut > 0 && local > clip.duration - clip.fadeOut) g *= clamp((clip.duration - local) / clip.fadeOut, 0, 1);
  if (clip.cfade) for (const f of clip.cfade) { // mờ vào / ra của các clip lồng chứa clip này
    const lt = t - f.s;
    if (f.fi > 0 && lt < f.fi) g *= clamp(lt / f.fi, 0, 1);
    if (f.fo > 0 && lt > f.d - f.fo) g *= clamp((f.d - lt) / f.fo, 0, 1);
  }
  return Math.max(0, g * (clip.gainMul ?? 1));
}

export const hasAudio = (p, clip) =>
  (clip.type === 'audio' || clip.type === 'video') && p.media[clip.mediaId]?.hasAudio !== false;

/** Hệ số giảm nhạc nền tự động (ducking) tại t */
export function duckFactor(p, t, voiceIntervals) {
  const dk = p.ducking;
  if (!dk?.enabled || !voiceIntervals.length) return 1;
  const low = Math.pow(10, -(dk.amount || 12) / 20);
  const a = dk.attack || 0.25;
  let w = 0;
  for (const [s, e] of voiceIntervals) {
    if (t >= s - a && t <= e + a) {
      let k = 1;
      if (t < s) k = 1 - (s - t) / a;
      else if (t > e) k = 1 - (t - e) / a;
      w = Math.max(w, k);
      if (w >= 1) break;
    }
  }
  return 1 - w * (1 - low);
}

export function voiceIntervals(p) {
  const iv = [];
  for (const tr of p.tracks) {
    if (tr.kind !== 'audio' || tr.muted) continue;
    for (const c of tr.clips) if (c.role === 'voice' && !c.muted) iv.push([c.start, clipEnd(c)]);
  }
  for (const tr of p.tracks) {
    if (tr.kind !== 'visual' || tr.muted) continue;
    for (const c of tr.clips) if (c.type === 'video' && c.role === 'voice' && !c.muted) iv.push([c.start, clipEnd(c)]);
  }
  iv.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const x of iv) {
    const l = merged[merged.length - 1];
    if (l && x[0] <= l[1] + 0.05) l[1] = Math.max(l[1], x[1]); else merged.push([...x]);
  }
  return merged;
}

export function cloneClip(c) { const n = deepClone(c); n.id = uid('clp'); delete n.group; return n; }

/** Các clip cùng nhóm (kể cả chính nó); clip không thuộc nhóm → chỉ chính nó */
export function groupMembers(p, clip) {
  if (!clip?.group) return clip ? [clip] : [];
  const out = [];
  for (const t of p.tracks) for (const c of t.clips) if (c.group === clip.group) out.push(c);
  return out;
}

/** Kiểm tra/sửa dự án cũ khi tải */
// ---------- Ghi gọn (tệp .mink) ----------
// Bỏ thuộc tính clip trùng giá trị mặc định khi ghi tệp; migrateProject điền lại khi mở. Clip văn bản mặc định ~1,5 KB → vài trăm byte.
const clipDefaultJson = new Map();
function clipDefaults(type) {
  let d = clipDefaultJson.get(type);
  if (!d) {
    const a = createClip(type), b = createClip(type); // thuộc tính sinh ngẫu nhiên (id…) khác nhau giữa hai lần → không coi là mặc định
    d = new Map();
    for (const k of Object.keys(a)) { const ja = JSON.stringify(a[k]); if (k !== 'id' && k !== 'type' && ja !== undefined && ja === JSON.stringify(b[k])) d.set(k, ja); }
    clipDefaultJson.set(type, d);
  }
  return d;
}
/** replacer cho JSON.stringify: clip (kể cả clip con trong clip lồng) chỉ giữ thuộc tính khác mặc định */
export function sparseClipReplacer(key, v) {
  if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.id === 'string' && typeof v.type === 'string' && typeof v.start === 'number' && 'duration' in v) {
    const d = clipDefaults(v.type), o = {};
    for (const k of Object.keys(v)) { const dj = d.get(k); if (dj === undefined || JSON.stringify(v[k]) !== dj) o[k] = v[k]; }
    return o;
  }
  return v;
}

export function migrateProject(p) {
  p.background ||= { type: 'color', color: '#000000', blur: 40 };
  p.ducking ||= { enabled: true, amount: 12, attack: 0.25 };
  p.markers ||= [];
  p.media ||= {};
  p.fps = normFps(p.fps); // 29.97 gõ tay / dự án cũ → 30000/1001
  for (const m of Object.values(p.media)) if (m.type === 'image' && m.duration == null) m.duration = Infinity; // JSON (.mink) ghi Infinity thành null
  for (const c of allClips(p)) { // kể cả clip con bên trong clip lồng
    const d = createClip(c.type);
    for (const k of Object.keys(d)) if (c[k] === undefined) c[k] = d[k];
    if (c.type === 'text') c.style = Object.assign(DEFAULT_TEXT_STYLE(), c.style);
    if (c.adjust) c.adjust = Object.assign(DEFAULT_ADJUST(), c.adjust);
  }
  return p;
}


// ---------- Clip lồng nhau (compound) ----------
// clip.type === 'compound' chứa clip.inner = { tracks } theo thời gian nội bộ (bắt đầu từ 0). Bên trong clip lồng, thời gian nội bộ x ↔
// thời gian timeline t = clip.start + (x − clip.in). Các engine (phát, xuất, trộn âm) không biết gì về clip lồng: chúng nhận một "dự án
// mở rộng" trong đó mỗi clip con được sao chép sang track ảo (engineOnly) với mốc thời gian tuyệt đối. Compositor vẽ clip lồng bằng cách
// dựng các track con vào một ảnh riêng rồi vẽ như một lớp bình thường. Dự án không có clip lồng → trả về chính nó, không tốn gì.
let projRev = 0;
export const bumpProjectRev = () => { projRev++; };
const expandCache = new WeakMap();
const MAX_NEST = 4;

export const hasCompound = (p) => p.tracks.some((t) => t.clips.some((c) => c.type === 'compound'));

/** Dự án mở rộng (idempotent; lưu đệm theo bản sửa dự án) */
export function engineProject(p) {
  if (!p || p._expanded) return p;
  const hit = expandCache.get(p);
  if (hit && hit.rev === projRev) return hit.value;
  let value = p;
  if (hasCompound(p)) {
    const extra = [], compoundTracks = new Map();
    const expandIn = (tracks, depth, ctx) => {
      for (const tr of tracks) {
        for (const c of tr.clips) {
          if (c.type !== 'compound') continue;
          // c (đã ở thời gian tuyệt đối) → track con ảo
          const win = [Math.max(c.start, ctx.win[0]), Math.min(c.start + c.duration, ctx.win[1])];
          const gainMul = (ctx.gainMul ?? 1) * (c.muted ? 0 : (c.volume ?? 1));
          const cfade = [...(ctx.cfade || []), { s: c.start, d: c.duration, fi: c.fadeIn || 0, fo: c.fadeOut || 0 }];
          const vtracks = [];
          for (const it of c.inner?.tracks || []) {
            const vt = { ...it, id: `${c.id}/${it.id}`, engineOnly: true, owner: c.id, muted: ctx.muted || c.muted || it.muted, clips: [] };
            for (const ic of it.clips) {
              const v = { ...ic, id: `${c.id}/${ic.id}`, start: c.start + ic.start - (c.in || 0), win, gainMul, cfade: [...cfade] };
              if (ic.win) v.win = [Math.max(win[0], ic.win[0]), Math.min(win[1], ic.win[1])];
              vt.clips.push(v);
            }
            vtracks.push(vt);
          }
          compoundTracks.set(c.id, vtracks);
          extra.push(...vtracks);
          if (depth < MAX_NEST) expandIn(vtracks, depth + 1, { win, gainMul, cfade, muted: ctx.muted || c.muted });
        }
      }
    };
    expandIn(p.tracks, 0, { win: [-Infinity, Infinity], gainMul: 1, muted: false });
    value = { ...p, tracks: [...p.tracks, ...extra], compoundTracks, _expanded: true };
  }
  expandCache.set(p, { rev: projRev, value });
  return value;
}

/** Gỡ mọi clip (kể cả bên trong clip lồng) thoả `pred`; trả về số clip đã gỡ */
export function removeClipsDeep(p, pred) {
  let n = 0;
  for (const t of p.tracks) {
    const before = t.clips.length;
    t.clips = t.clips.filter((c) => !pred(c));
    n += before - t.clips.length;
    for (const c of t.clips) if (c.type === 'compound' && c.inner) n += removeClipsDeep(c.inner, pred);
  }
  return n;
}

/** Mọi clip kể cả clip con bên trong clip lồng (để quét phông chữ, media đang dùng…) */
export function* allClips(p) {
  for (const t of p.tracks) for (const c of t.clips) {
    yield c;
    if (c.type === 'compound') yield* allClips(c.inner || { tracks: [] });
  }
}
