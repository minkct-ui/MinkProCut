// Thư viện media: nhập file, ảnh thu nhỏ, dạng sóng âm thanh, giải mã audio
import { uid, fileExt, waitEvent } from '../core/util.js';
import { state, bus, toast } from '../core/store.js';
import { dbPut, dbGet, dbDel } from '../core/db.js';
import { perf, audioBudget, stats } from '../core/perf.js';
import { parseCube } from '../render/shaders.js';
import { hdrKind } from '../render/hdr.js';
import { openVideoSource, openAudioSource, hasAudioTrack, decodeAudio, keyframeThumbs, frameToCanvas } from './decoder.js';

export const runtime = new Map(); // id -> { blob, url, img, thumbs, peaks, audioBuffer }
const SR = 48000;
let decodeCtx;
const getDecodeCtx = () => (decodeCtx ||= new OfflineAudioContext(2, 1, SR));
const MAX_TEX = 4096;              // ảnh lớn hơn sẽ được thu nhỏ khi nạp → tiết kiệm RAM + VRAM
const AUTO_WAVE_LIMIT = 700 * 1048576; // file quá lớn: không tự giải mã để vẽ dạng sóng

export function mediaType(file) {
  const t = file.type || '';
  const ext = fileExt(file.name);
  if (t.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'ogv'].includes(ext)) return 'video';
  if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'image';
  if (t.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba'].includes(ext)) return 'audio';
  if (ext === 'cube') return 'lut';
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
  if (meta.type === 'lut') { // LUT màu 3D
    rt.lut = parseCube(await rt.blob.text());
    meta.duration = 0; meta.lutSize = rt.lut.size;
    if (rt.lut.title) meta.title = rt.lut.title;
    return;
  }
  if (meta.type === 'image') {
    rt.img = await loadImage(rt.url);
    meta.width = rt.img.naturalWidth || rt.img.width || 1080;
    meta.height = rt.img.naturalHeight || rt.img.height || 1080;
    meta.duration = Infinity;
    await probeAnimated(meta, rt);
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

/** GIF / WebP / APNG động: giải mã sẵn các khung bằng ImageDecoder (WebView2 / Chromium); lặp vô hạn theo thời gian clip */
const ANIM_MAX_BYTES = 400 * 1048576; // tổng RAM cho các khung đã giải mã
async function probeAnimated(meta, rt) {
  const type = rt.blob.type;
  if (!/^image\/(gif|webp|png|apng|avif)$/.test(type) || typeof ImageDecoder === 'undefined') return;
  let dec = null;
  try {
    if (!(await ImageDecoder.isTypeSupported(type))) return;
    dec = new ImageDecoder({ data: await rt.blob.arrayBuffer(), type });
    await dec.tracks.ready;
    const track = dec.tracks.selectedTrack;
    const n = track?.frameCount || 0;
    if (n < 2 || !track.animated) return;
    const w = meta.width, h = meta.height;
    if (w * h * 4 * n > ANIM_MAX_BYTES) return; // quá nặng → chỉ hiện khung đầu
    const frames = []; let t = 0;
    for (let i = 0; i < n; i++) {
      const { image } = await dec.decode({ frameIndex: i, completeFramesOnly: true });
      const dur = Math.max(0.02, (image.duration || 100000) / 1e6); // GIF không ghi thời lượng → 0,1 giây
      frames.push({ bmp: await createImageBitmap(image), t0: t });
      t += dur;
      image.close();
    }
    rt.frames = frames; rt.animDur = t;
    meta.animated = true; meta.animFrames = n; meta.animDuration = +t.toFixed(3);
  } catch (e) { console.warn('Ảnh động: chỉ hiện khung đầu', e); }
  finally { try { dec?.close(); } catch { /* bỏ qua */ } }
}

// Một số file WebM (ghi âm) có duration = Infinity → tua tới cuối để lấy độ dài
async function fixDuration(el) {
  el.currentTime = 1e7;
  await waitEvent(el, 'timeupdate', 4000);
  const d = el.duration;
  el.currentTime = 0;
  return isFinite(d) ? d : 10;
}

/** Nạp ảnh; ảnh siêu lớn (ảnh điện thoại 50MP…) được thu về tối đa 4096px */
async function loadImage(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  if (Math.max(w, h) <= MAX_TEX) return img;
  const k = MAX_TEX / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  img.src = '';
  return c;
}

async function postProcess(meta, rt) {
  if (meta.type === 'lut') return;
  if (meta.type === 'video') {
    detectHdr(meta, rt).catch(() => {});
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
  if (meta.type === 'video' || meta.type === 'audio') loadWave(meta, rt);
}

/** Dạng sóng: đọc từ bộ đệm IndexedDB, chỉ giải mã khi chưa có */
async function loadWave(meta, rt) {
  const cached = await dbGet('kv', 'peaks:' + meta.id).catch(() => null);
  if (cached) {
    meta.hasAudio = cached.hasAudio;
    if (cached.data) rt.peaks = { data: cached.data, rate: cached.rate };
    bus.emit('thumbs', meta.id);
    return;
  }
  // đường nhẹ: giải mã từng khối và tính đỉnh ngay → RAM không phụ thuộc độ dài file (video 1 giờ vẫn ~vài MB)
  const asrc = meta.type === 'video' ? await openAudioSource(rt.blob) : null;
  if (asrc) {
    try { rt.peaks = await streamPeaks(asrc, meta.duration, 100); meta.hasAudio = true; }
    catch (e) { console.warn('peaks', e); rt.peaks = null; }
  }
  if (!rt.peaks && meta.type === 'video' && (await hasAudioTrack(rt.blob)) === false) { meta.hasAudio = false; rt.noAudio = true; }
  else if (!rt.peaks) {
    if (rt.blob.size > AUTO_WAVE_LIMIT) { meta.hasAudio = meta.type === 'audio' || meta.hasAudio !== false; return; }
    const buf = await ensureAudio(meta.id);
    meta.hasAudio = !!buf;
    if (buf) rt.peaks = computePeaks(buf, 100);
  }
  dbPut('kv', 'peaks:' + meta.id, { hasAudio: !!meta.hasAudio, data: rt.peaks?.data || null, rate: 100 }).catch(() => {});
  bus.emit('thumbs', meta.id);
}

/** HDR (PQ / HLG)? colorSpace của khung giải mã qua WebCodecs không mang thông tin của container, nên hỏi chính <video> (nó đọc được cả hai). */
async function detectHdr(meta, rt) {
  if (typeof VideoFrame !== 'function' || meta.hdr !== undefined) return;
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = rt.url;
  try {
    await waitEvent(v, 'loadeddata', 15000);
    const f = new VideoFrame(v, { timestamp: 0 });
    const k = hdrKind(f.colorSpace); f.close();
    if (k && meta.hdr === undefined) { meta.hdr = k; bus.emit('media'); }
  } finally { v.removeAttribute('src'); v.load(); }
}

async function genThumbs(meta, rt) {
  const n = Math.min(perf.eco ? 16 : 32, Math.max(2, Math.ceil(meta.duration / 2)));
  const h = 64, w = Math.max(1, Math.round((h * meta.width) / Math.max(1, meta.height)));
  const times = Array.from({ length: n }, (_, i) => Math.max(0, Math.min(meta.duration - 0.05, (i + 0.5) * (meta.duration / n))));
  const thumbs = [];
  const add = (src, t, c = document.createElement('canvas')) => {
    if (src) { c.width = w; c.height = h; c.getContext('2d').drawImage(src, 0, 0, w, h); }
    thumbs.push({ t, img: c });
    if (thumbs.length === 1) rt.poster = c.toDataURL('image/jpeg', 0.7);
    rt.thumbs = thumbs;
    if (thumbs.length % 8 === 0) bus.emit('thumbs', meta.id);
  };
  // đường nhanh: chỉ giải mã keyframe (không tạo <video>, không đệm cả file)
  const vsrc = await openVideoSource(rt.blob);
  if (vsrc) {
    try { await keyframeThumbs(vsrc, times, async (f, t) => { if (meta.hdr === undefined) { const k = hdrKind(f.colorSpace); if (k) { meta.hdr = k; bus.emit('media'); } } add(null, t, await frameToCanvas(f, w, h)); }); if (thumbs.length) return; }
    catch (e) { console.warn('thumbs', e); thumbs.length = 0; }
  }
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = rt.url;
  await waitEvent(v, 'loadeddata', 15000);
  for (const t of times) {
    v.currentTime = t;
    await waitEvent(v, 'seeked', 4000);
    add(v, t);
  }
  v.removeAttribute('src'); v.load();
}

/** Dạng sóng tính theo luồng: mỗi 1/rate giây lấy biên độ lớn nhất */
async function streamPeaks(src, duration, rate) {
  const n = Math.ceil((duration || src.duration || 1) * rate) + 1;
  const peaks = new Float32Array(n);
  await decodeAudio(src, 0, 1e9, (planes, frames, t0, sr) => {
    const step = sr / rate;
    for (let j = 0; j < frames; j += 4) {
      const i = Math.floor((t0 * sr + j) / step);
      if (i < 0 || i >= n) continue;
      let m = peaks[i];
      for (const ch of planes) { const v = Math.abs(ch[j]); if (v > m) m = v; }
      peaks[i] = m;
    }
  });
  return { data: peaks, rate };
}

// ---- Bộ đệm âm thanh đã giải mã: giới hạn dung lượng, bỏ bản ít dùng nhất (LRU) ----
const audioLRU = new Map(); // id -> số byte (thứ tự = mức mới dùng)
let decodeChain = Promise.resolve(); // giải mã tuần tự → không bùng RAM khi nhập nhiều file

function touchAudio(id, bytes) {
  audioLRU.delete(id);
  audioLRU.set(id, bytes);
  trimAudio(id);
}

function trimAudio(keep) {
  let total = 0;
  for (const b of audioLRU.values()) total += b;
  for (const [id, b] of audioLRU) {
    if (total <= audioBudget()) break;
    if (id === keep) continue;
    const rt = runtime.get(id);
    if (rt) rt.audioBuffer = null;
    audioLRU.delete(id);
    total -= b;
  }
  stats.audioBytes = total;
}

/** Giải phóng toàn bộ âm thanh đã giải mã (sau khi xuất / phân tích xong) */
export function releaseAudio() {
  for (const id of audioLRU.keys()) { const rt = runtime.get(id); if (rt) rt.audioBuffer = null; }
  audioLRU.clear();
  stats.audioBytes = 0;
}

/** Giải mã âm thanh của media (dùng cho xuất file, dạng sóng, phân tích nhịp…) */
export function ensureAudio(id) {
  const rt = runtime.get(id);
  if (!rt) return Promise.resolve(null);
  if (rt.audioBuffer) { touchAudio(id, audioLRU.get(id) || 0); return Promise.resolve(rt.audioBuffer); }
  if (rt.noAudio) return Promise.resolve(null);
  if (rt.audioPromise) return rt.audioPromise;
  const job = decodeChain.then(async () => {
    try {
      const ab = await rt.blob.arrayBuffer();
      const buf = await getDecodeCtx().decodeAudioData(ab);
      rt.audioBuffer = buf;
      touchAudio(id, buf.length * buf.numberOfChannels * 4);
      return buf;
    } catch { rt.noAudio = true; return null; }
    finally { rt.audioPromise = null; }
  });
  decodeChain = job.catch(() => {});
  rt.audioPromise = job;
  return job;
}

/**
 * Giải phóng media khỏi RAM. hard=false: chỉ bỏ dữ liệu đã giải mã (vẫn hoàn tác được);
 * hard=true: thu hồi URL + xoá khỏi IndexedDB (khi tạo dự án mới).
 */
export function unloadMedia(id, hard = false) {
  const rt = runtime.get(id);
  if (!rt) return;
  if (audioLRU.has(id)) { audioLRU.delete(id); trimAudio(); }
  rt.audioBuffer = null;
  if (!hard) return;
  URL.revokeObjectURL(rt.url);
  rt.thumbs = null; rt.img = null; rt.peaks = null;
  runtime.delete(id);
  if (hard === 'keep') return; // chỉ giải phóng bộ nhớ, giữ dữ liệu trong IndexedDB (dự án gần đây còn dùng)
  dbDel('blobs', id);
  dbDel('kv', 'peaks:' + id);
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
    if (meta.type === 'lut') { try { rt.lut = parseCube(await blob.text()); } catch {} }
    if (meta.type === 'image') {
      try { rt.img = await loadImage(rt.url); await probeAnimated(meta, rt); } catch {}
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
