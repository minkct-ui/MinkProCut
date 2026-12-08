// Mô hình dữ liệu dự án: dự án → track → clip
import { uid, clamp, lerp, EASINGS, deepClone } from './util.js';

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
    fps: opts.fps || 30,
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
      animIn: { type: 'none', duration: 0.5 }, animOut: { type: 'none', duration: 0.5 }, animLoop: { type: 'none', speed: 1 },
      transitionIn: { type: 'none', duration: 0.6 },
    });
  }
  if (type === 'video' || type === 'audio') {
    Object.assign(base, { volume: 1, fadeIn: 0, fadeOut: 0, muted: false, role: type === 'audio' ? 'music' : 'original' });
  }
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
  for (const t of p.tracks) for (const c of t.clips) d = Math.max(d, clipEnd(c));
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

export function propValue(clip, prop, localT) {
  const keys = clip.keyframes?.[prop];
  const base = prop === 'volume' ? (clip.volume ?? 1) : clip.transform?.[prop];
  if (!keys || !keys.length) return base;
  if (localT <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (localT >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (localT >= a.t && localT <= b.t) {
      const k = (localT - a.t) / Math.max(1e-6, b.t - a.t);
      const e = (EASINGS[a.e] || EASINGS.linear)(k);
      return lerp(a.v, b.v, e);
    }
  }
  return base;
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
export const ANIMS_IN = {
  none: 'Không', fade: 'Mờ dần vào', zoomIn: 'Phóng to vào', zoomOut: 'Thu nhỏ vào', slideLeft: 'Trượt từ phải',
  slideRight: 'Trượt từ trái', slideUp: 'Trượt từ dưới', slideDown: 'Trượt từ trên', spin: 'Xoay vào', pop: 'Bật nảy',
  blur: 'Nhoè vào', typewriter: 'Máy đánh chữ (chữ)', drop: 'Rơi xuống',
};
export const ANIMS_OUT = {
  none: 'Không', fade: 'Mờ dần ra', zoomIn: 'Phóng to ra', zoomOut: 'Thu nhỏ ra', slideLeft: 'Trượt sang trái',
  slideRight: 'Trượt sang phải', slideUp: 'Trượt lên', slideDown: 'Trượt xuống', spin: 'Xoay ra', blur: 'Nhoè ra',
};
export const ANIMS_LOOP = {
  none: 'Không', pulse: 'Nhịp đập', shake: 'Rung', float: 'Bồng bềnh', swing: 'Đung đưa', spin: 'Xoay tròn',
  kenburns: 'Ken Burns (zoom chậm)', heartbeat: 'Tim đập', flicker: 'Nhấp nháy',
};

/** Trả về hệ số biến đổi do hoạt ảnh tại thời điểm local */
export function animModifiers(clip, localT, W, H) {
  const m = { dx: 0, dy: 0, scale: 1, rot: 0, opacity: 1, blur: 0, reveal: 1 };
  const d = clip.duration;
  const ai = clip.animIn, ao = clip.animOut, al = clip.animLoop;
  if (ai && ai.type !== 'none' && localT < ai.duration) {
    const k = clamp(localT / Math.max(0.01, ai.duration), 0, 1);
    applyAnim(m, ai.type, k, true, W, H);
  }
  if (ao && ao.type !== 'none' && localT > d - ao.duration) {
    const k = clamp((d - localT) / Math.max(0.01, ao.duration), 0, 1);
    applyAnim(m, ao.type, k, false, W, H);
  }
  if (al && al.type !== 'none') {
    const s = al.speed || 1, t = localT * s;
    switch (al.type) {
      case 'pulse': m.scale *= 1 + 0.06 * Math.sin(t * Math.PI * 2); break;
      case 'shake': m.dx += Math.sin(t * 53) * 8; m.dy += Math.cos(t * 47) * 8; m.rot += Math.sin(t * 31) * 1.5; break;
      case 'float': m.dy += Math.sin(t * 2) * 18; break;
      case 'swing': m.rot += Math.sin(t * 3) * 8; break;
      case 'spin': m.rot += t * 90; break;
      case 'kenburns': m.scale *= 1 + 0.15 * (localT / Math.max(0.01, d)); break;
      case 'heartbeat': { const p = t % 1; m.scale *= 1 + 0.12 * Math.max(0, Math.sin(p * Math.PI * 4)) * (p < 0.5 ? 1 : 0); break; }
      case 'flicker': m.opacity *= 0.75 + 0.25 * (Math.sin(t * 40) > -0.3 ? 1 : 0); break;
    }
  }
  return m;
}

function applyAnim(m, type, k, isIn, W, H) {
  const e = EASINGS.out(k);
  const inv = 1 - e;
  switch (type) {
    case 'fade': m.opacity *= e; break;
    case 'zoomIn': m.scale *= isIn ? 0.3 + 0.7 * e : 1 + inv * 0.8; m.opacity *= e; break;
    case 'zoomOut': m.scale *= isIn ? 1 + inv * 0.8 : 0.3 + 0.7 * e; m.opacity *= e; break;
    case 'slideLeft': m.dx += (isIn ? 1 : -1) * inv * W * 0.6; m.opacity *= e; break;
    case 'slideRight': m.dx -= (isIn ? 1 : -1) * inv * W * 0.6; m.opacity *= e; break;
    case 'slideUp': m.dy += (isIn ? 1 : -1) * inv * H * 0.5; m.opacity *= e; break;
    case 'slideDown': m.dy -= (isIn ? 1 : -1) * inv * H * 0.5; m.opacity *= e; break;
    case 'spin': m.rot += inv * (isIn ? -180 : 180); m.scale *= 0.4 + 0.6 * e; m.opacity *= e; break;
    case 'pop': m.scale *= EASINGS.back(k); m.opacity *= Math.min(1, k * 3); break;
    case 'blur': m.blur = Math.max(m.blur, inv * 30); m.opacity *= e; break;
    case 'drop': m.dy -= (1 - EASINGS.bounce(k)) * H * 0.4; break;
    case 'typewriter': m.reveal = k; break;
  }
}

/** Mức âm lượng của clip tại thời điểm timeline t (fade + keyframe), chưa có ducking */
export function clipGainAt(clip, t) {
  if (clip.muted) return 0;
  const local = t - clip.start;
  let g = propValue(clip, 'volume', local);
  if (clip.fadeIn > 0 && local < clip.fadeIn) g *= clamp(local / clip.fadeIn, 0, 1);
  if (clip.fadeOut > 0 && local > clip.duration - clip.fadeOut) g *= clamp((clip.duration - local) / clip.fadeOut, 0, 1);
  return Math.max(0, g);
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

export function cloneClip(c) { const n = deepClone(c); n.id = uid('clp'); return n; }

/** Kiểm tra/sửa dự án cũ khi tải */
export function migrateProject(p) {
  p.background ||= { type: 'color', color: '#000000', blur: 40 };
  p.ducking ||= { enabled: true, amount: 12, attack: 0.25 };
  p.markers ||= [];
  for (const t of p.tracks) for (const c of t.clips) {
    const d = createClip(c.type);
    for (const k of Object.keys(d)) if (c[k] === undefined) c[k] = d[k];
    if (c.type === 'text') c.style = Object.assign(DEFAULT_TEXT_STYLE(), c.style);
    if (c.adjust) c.adjust = Object.assign(DEFAULT_ADJUST(), c.adjust);
  }
  return p;
}
