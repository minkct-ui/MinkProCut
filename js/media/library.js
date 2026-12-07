// Thư viện media: nhập file, ảnh thu nhỏ, dạng sóng âm thanh, giải mã audio
import { uid, fileExt, waitEvent } from '../core/util.js';
import { state, bus, toast } from '../core/store.js';
import { dbPut, dbGet } from '../core/db.js';

export const runtime = new Map(); // id -> { blob, url, img, thumbs, peaks, audioBuffer }
const SR = 48000;
let decodeCtx;
const getDecodeCtx = () => (decodeCtx ||= new OfflineAudioContext(2, 1, SR));

export function mediaType(file) {
  const t = file.type || '';
  const ext = fileExt(file.name);
  if (t.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'ogv'].includes(ext)) return 'video';
  if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'image';
  if (t.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba'].includes(ext)) return 'audio';
  return null;
}

export async function importFiles(files) {
  const out = [];
  for (const f of files) {
    const type = mediaType(f);
    if (!type) { toast(`Không hỗ trợ định dạng: ${f.name}`, 'error'); continue; }
    try { out.push(await addMedia(f, { type, name: f.name })); }
    catch (e) { console.error(e); toast(`Lỗi khi đọc ${f.name}: ${e.message}`, 'error'); }
  }
  return out;
}

/** Thêm media từ Blob (file người dùng, giọng đọc TTS, ghi âm, ảnh tạo ra…) */
export async function addMedia(blob, { type, name, generated, role, id } = {}) {
  id ||= uid('med');
  const meta = { id, type, name: name || 'media', generated: generated || null, size: blob.size, mime: blob.type };
  if (role) meta.role = role;
  const rt = { blob, url: URL.createObjectURL(blob) };
  runtime.set(id, rt);
  await probe(meta, rt);
  state.project.media[id] = meta;
  dbPut('blobs', id, blob);
  bus.emit('media');
  postProcess(meta, rt);
  return meta;
}

async function probe(meta, rt) {
  if (meta.type === 'image') {
    const img = new Image();
    img.src = rt.url;
    await img.decode();
    rt.img = img;
    meta.width = img.naturalWidth || 1080;
    meta.height = img.naturalHeight || 1080;
    meta.duration = Infinity;
  } else if (meta.type === 'video') {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.src = rt.url;
    const ok = await waitEvent(v, 'loadedmetadata', 15000);
    if (!ok) throw new Error('Trình duyệt không đọc được video này (thử MP4 H.264 hoặc WebM)');
    meta.duration = isFinite(v.duration) ? v.duration : await fixDuration(v);
    meta.width = v.videoWidth; meta.height = v.videoHeight;
    v.removeAttribute('src'); v.load();
  } else {
    const a = document.createElement('audio');
    a.preload = 'metadata'; a.src = rt.url;
    const ok = await waitEvent(a, 'loadedmetadata', 15000);
    meta.duration = ok && isFinite(a.duration) ? a.duration : await fixDuration(a);
    meta.hasAudio = true;
  }
}

// Một số file WebM (ghi âm) có duration = Infinity → tua tới cuối để lấy độ dài
async function fixDuration(el) {
  el.currentTime = 1e7;
  await waitEvent(el, 'timeupdate', 4000);
  const d = el.duration;
  el.currentTime = 0;
  return isFinite(d) ? d : 10;
}

async function postProcess(meta, rt) {
  if (meta.type === 'video') {
    genThumbs(meta, rt).then(() => bus.emit('thumbs', meta.id)).catch(() => {});
  }
  if (meta.type === 'image') {
    const c = document.createElement('canvas');
    const h = 64, w = Math.max(1, Math.round((h * meta.width) / meta.height));
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(rt.img, 0, 0, w, h);
    rt.thumbs = [{ t: 0, img: c }];
    rt.poster = c.toDataURL('image/jpeg', 0.7);
    bus.emit('thumbs', meta.id);
  }
  if (meta.type === 'video' || meta.type === 'audio') {
    ensureAudio(meta.id).then((buf) => {
      meta.hasAudio = !!buf;
      if (buf) rt.peaks = computePeaks(buf, 100);
      bus.emit('thumbs', meta.id);
    });
  }
}

async function genThumbs(meta, rt) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = rt.url;
  await waitEvent(v, 'loadeddata', 15000);
  const n = Math.min(40, Math.max(2, Math.ceil(meta.duration / 2)));
  const h = 64, w = Math.max(1, Math.round((h * meta.width) / Math.max(1, meta.height)));
  rt.thumbs = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(meta.duration - 0.05, (i + 0.5) * (meta.duration / n));
    v.currentTime = Math.max(0, t);
    await waitEvent(v, 'seeked', 4000);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    rt.thumbs.push({ t, img: c });
    if (i === 0) rt.poster = c.toDataURL('image/jpeg', 0.7);
    if (i % 8 === 7) bus.emit('thumbs', meta.id);
  }
  v.removeAttribute('src'); v.load();
}

/** Giải mã âm thanh của media (dùng cho xuất file, dạng sóng, phân tích nhịp…) */
export function ensureAudio(id) {
  const rt = runtime.get(id);
  if (!rt) return Promise.resolve(null);
  if (rt.audioPromise) return rt.audioPromise;
  rt.audioPromise = (async () => {
    try {
      const ab = await rt.blob.arrayBuffer();
      const buf = await getDecodeCtx().decodeAudioData(ab);
      rt.audioBuffer = buf;
      return buf;
    } catch { return null; }
  })();
  return rt.audioPromise;
}

export function computePeaks(buf, rate = 100) {
  const n = Math.ceil(buf.duration * rate);
  const peaks = new Float32Array(n);
  const step = buf.sampleRate / rate;
  const chs = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i * step), e = Math.min(buf.length, Math.floor((i + 1) * step));
    let m = 0;
    for (const ch of chs) for (let j = s; j < e; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; }
    peaks[i] = m;
  }
  return { data: peaks, rate };
}

/** Khôi phục blob media từ IndexedDB khi mở lại dự án */
export async function restoreMedia(project) {
  const missing = [];
  for (const meta of Object.values(project.media)) {
    if (runtime.has(meta.id)) continue;
    const blob = await dbGet('blobs', meta.id);
    if (!blob) { missing.push(meta.name); continue; }
    const rt = { blob, url: URL.createObjectURL(blob) };
    runtime.set(meta.id, rt);
    if (meta.type === 'image') {
      const img = new Image(); img.src = rt.url;
      try { await img.decode(); } catch {}
      rt.img = img;
    }
    postProcess(meta, rt);
  }
  bus.emit('media');
  return missing;
}

/** Tạo ảnh nền màu / gradient làm media */
export async function createColorMedia(colors, name, w = 1920, h = 1080, angle = 135) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (colors.length === 1) g.fillStyle = colors[0];
  else {
    const a = (angle * Math.PI) / 180, r = Math.hypot(w, h) / 2;
    const gr = g.createLinearGradient(w / 2 - Math.cos(a) * r, h / 2 - Math.sin(a) * r, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
    colors.forEach((col, i) => gr.addColorStop(i / (colors.length - 1), col));
    g.fillStyle = gr;
  }
  g.fillRect(0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return addMedia(blob, { type: 'image', name, generated: 'color' });
}

/** Ghi AudioBuffer ra WAV 16-bit */
export function audioBufferToWav(buf) {
  const nCh = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
  const dv = new DataView(new ArrayBuffer(44 + len * nCh * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + len * nCh * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nCh, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * nCh * 2, true); dv.setUint16(32, nCh * 2, true);
  dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, len * nCh * 2, true);
  const chs = []; for (let c = 0; c < nCh; c++) chs.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < nCh; c++) {
    const s = Math.max(-1, Math.min(1, chs[c][i]));
    dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Blob([dv.buffer], { type: 'audio/wav' });
}

export function floatToWav(samples, sr) {
  const ctx = getDecodeCtx();
  const buf = ctx.createBuffer(1, Math.max(1, samples.length), sr);
  buf.copyToChannel(samples, 0);
  return audioBufferToWav(buf);
}
