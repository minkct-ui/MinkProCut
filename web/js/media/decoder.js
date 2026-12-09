// Giải mã video tuần tự bằng WebCodecs (dùng cho xuất file và tạo proxy).
// Tua <video> từng khung buộc trình duyệt giải mã lại từ keyframe gần nhất cho MỖI khung → rất chậm, tốn CPU.
// Ở đây: tách gói (demux) MP4/MOV/WebM trực tiếp từ file, đọc dữ liệu theo từng cửa sổ nhỏ (không nạp cả file
// vào RAM), giải mã liên tục một lần (GPU nếu có) và giữ tối đa vài khung trong bộ nhớ.
// mp4box (~350 KB) chỉ nạp khi mở file MP4 / MOV đầu tiên (tải trì hoãn, không làm chậm lúc mở ứng dụng)
let MB = null, mbP = null;
const loadMp4box = () => (mbP ||= import('../../vendor/mp4box/mp4box.all.mjs').then((m) => (MB = m), (e) => { mbP = null; throw e; }));

const WINDOW = 4 * 1048576; // cửa sổ đọc file

async function readRange(blob, a, b) {
  return new Uint8Array(await blob.slice(a, Math.min(b, blob.size)).arrayBuffer());
}

/** Đọc tuần tự theo cửa sổ: mỗi lần chỉ giữ ≤ 4 MB dữ liệu thô */
class WindowReader {
  constructor(blob, win = WINDOW) { this.blob = blob; this.win = win; this.start = 0; this.bytes = new Uint8Array(0); }
  async ensure(pos, len) {
    if (pos >= this.start && pos + len <= this.start + this.bytes.length) return;
    if (pos >= this.blob.size) { this.start = pos; this.bytes = new Uint8Array(0); return; }
    this.start = pos;
    this.bytes = await readRange(this.blob, pos, pos + Math.max(this.win, len));
  }
  /** Trả về view (không sao chép) – chỉ hợp lệ tới lần đọc kế tiếp */
  async get(pos, len) {
    await this.ensure(pos, len);
    const o = pos - this.start;
    return this.bytes.subarray(o, o + len);
  }
  release() { this.bytes = new Uint8Array(0); }
}

// =====================================================================================
// MP4 / MOV (mp4box.js chỉ đọc phần chỉ mục 'moov'; dữ liệu khung đọc theo nhu cầu)
// =====================================================================================
async function openMp4(blob) {
  await loadMp4box();
  const boxes = [];
  let pos = 0;
  while (pos + 8 <= blob.size && boxes.length < 64) {
    const h = await readRange(blob, pos, pos + 16);
    const dv = new DataView(h.buffer);
    let size = dv.getUint32(0);
    const type = String.fromCharCode(h[4], h[5], h[6], h[7]);
    if (size === 1) size = Number(dv.getBigUint64(8));
    else if (size === 0) size = blob.size - pos;
    if (size < 8) break;
    boxes.push({ type, pos, size });
    pos += size;
  }
  const moov = boxes.find((b) => b.type === 'moov');
  if (!moov || moov.size > 256 * 1048576) return null;
  // ghép các hộp không phải dữ liệu (ftyp, moov…) – offset mẫu trong stco là tuyệt đối nên không cần vị trí thật
  const parts = [];
  for (const b of boxes) if (b.type === 'ftyp' || b.type === 'moov') parts.push(await readRange(blob, b.pos, b.pos + b.size));
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const ab = all.buffer;
  ab.fileStart = 0;
  const file = MB.createFile();
  let info = null;
  file.onReady = (i) => { info = i; };
  file.onError = () => {};
  file.appendBuffer(ab);
  file.flush();
  info ||= file.getInfo();
  if (!info) return null;
  return { video: mp4Video(file, info, blob), audio: mp4Audio(file, info, blob), audioTrack: !!info.audioTracks?.length };
}

/** Bảng mẫu của một track → danh sách gói theo thứ tự giải mã */
function mp4Samples(file, id, ts) {
  const trak = file.getTrackById(id);
  let shift = 0;
  const e0 = trak.edts?.elst?.entries?.find((e) => e.media_time >= 0);
  if (e0) shift = e0.media_time / ts;
  const raw = trak.samples;
  const samples = new Array(raw.length);
  const sync = [];
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i];
    samples[i] = { off: s.offset, size: s.size, pts: s.cts / ts - shift, dur: s.duration / ts, key: !!s.is_sync };
    if (s.is_sync) sync.push(i);
  }
  return { trak, samples, sync };
}

function mp4Packets(blob, samples, sync) {
  return async function* (t, win) {
    let k = 0;
    for (let i = 0; i < samples.length; i++) if (samples[i].pts <= t + 1e-4) k = i; // mẫu cần hiển thị
    let start = sync.length ? sync[0] : 0;
    for (const si of sync) { if (si <= k) start = si; else break; }
    const rd = new WindowReader(blob, win);
    try {
      for (let i = start; i < samples.length; i++) {
        const s = samples[i];
        yield { pts: s.pts, dur: s.dur, key: s.key, data: await rd.get(s.off, s.size) };
      }
    } finally { rd.release(); }
  };
}

function mp4Video(file, info, blob) {
  const vt = info.videoTracks?.[0];
  if (!vt) return null;
  // video xoay (quay dọc trên điện thoại): để <video> xử lý xoay cho đúng
  const m = vt.matrix;
  if (m && (m[1] !== 0 || m[3] !== 0 || m[0] < 0 || m[4] < 0)) return null;
  const { trak, samples, sync } = mp4Samples(file, vt.id, vt.timescale);
  if (!samples.length || !sync.length) return null;
  const entry = trak.mdia.minf.stbl.stsd.entries[0];
  let description;
  const dbox = entry.avcC || entry.hvcC || entry.av1C;
  if (dbox) {
    const ds = new MB.DataStream(undefined, 0, MB.Endianness.BIG_ENDIAN);
    dbox.write(ds);
    description = new Uint8Array(ds.buffer, 8); // bỏ phần đầu hộp (size + type)
  }
  return {
    config: { codec: vt.codec, codedWidth: vt.video.width, codedHeight: vt.video.height, description },
    width: vt.video.width, height: vt.video.height,
    packets: mp4Packets(blob, samples, sync),
  };
}

function mp4Audio(file, info, blob) {
  const at = info.audioTracks?.[0];
  if (!at || !/^mp4a\.40\./.test(at.codec)) return null; // AAC (phổ biến nhất); loại khác dùng cách cũ
  const { trak, samples } = mp4Samples(file, at.id, at.timescale);
  const entry = trak.mdia.minf.stbl.stsd.entries[0];
  const dsi = entry.esds?.esd?.descs?.[0]?.descs?.[0]?.data;
  if (!samples.length) return null;
  const all = samples.map((_, i) => i);
  return {
    config: { codec: at.codec, sampleRate: at.audio.sample_rate, numberOfChannels: at.audio.channel_count, description: dsi ? new Uint8Array(dsi) : undefined },
    duration: samples[samples.length - 1].pts + samples[samples.length - 1].dur,
    packets: mp4Packets(blob, samples, all),
  };
}

// =====================================================================================
// WebM / Matroska (bộ phân tích EBML tối giản: chỉ đọc phần đầu + Cues, rồi duyệt Cluster tuần tự)
// =====================================================================================
const ID = {
  EBML: 0x1a45dfa3, Segment: 0x18538067, SeekHead: 0x114d9b74, Seek: 0x4dbb, SeekID: 0x53ab, SeekPos: 0x53ac,
  Info: 0x1549a966, TimecodeScale: 0x2ad7b1, Tracks: 0x1654ae6b, TrackEntry: 0xae, TrackNumber: 0xd7, TrackType: 0x83,
  CodecID: 0x86, CodecPrivate: 0x63a2, Video: 0xe0, PixelWidth: 0xb0, PixelHeight: 0xba,
  Cues: 0x1c53bb6b, CuePoint: 0xbb, CueTime: 0xb3, CueTrackPositions: 0xb7, CueTrack: 0xf7, CueClusterPos: 0xf1,
  Audio: 0xe1, SamplingFrequency: 0xb5, Channels: 0x9f,
  Cluster: 0x1f43b675, Timecode: 0xe7, SimpleBlock: 0xa3, BlockGroup: 0xa0, Block: 0xa1, ReferenceBlock: 0xfb,
};
const MASTER = new Set([ID.Segment, ID.SeekHead, ID.Seek, ID.Info, ID.Tracks, ID.TrackEntry, ID.Video, ID.Audio, ID.Cues, ID.CuePoint, ID.CueTrackPositions, ID.Cluster, ID.BlockGroup]);

function readVint(b, o, keepMarker) {
  const first = b[o];
  if (first === undefined) return null;
  let len = 1, mask = 0x80;
  while (len <= 8 && !(first & mask)) { len++; mask >>= 1; }
  if (len > 8) return null;
  let v = keepMarker ? first : first & (mask - 1);
  let allOnes = (first & (mask - 1)) === mask - 1;
  for (let i = 1; i < len; i++) { v = v * 256 + b[o + i]; if (b[o + i] !== 0xff) allOnes = false; }
  return { v, len, unknown: !keepMarker && allOnes };
}
const readUint = (b) => { let v = 0; for (const x of b) v = v * 256 + x; return v; };
const readStr = (b) => String.fromCharCode(...b).replace(/\0+$/, '');

/** Đọc một phần tử tại pos → { id, size (null nếu không rõ), dataPos } */
async function element(rd, pos) {
  const h = await rd.get(pos, 12);
  if (h.length < 2) return null;
  const id = readVint(h, 0, true);
  if (!id) return null;
  const sz = readVint(h, id.len, false);
  if (!sz) return null;
  return { id: id.v, size: sz.unknown ? null : sz.v, dataPos: pos + id.len + sz.len };
}

async function openWebm(blob) {
  const rd = new WindowReader(blob);
  const ebml = await element(rd, 0);
  if (!ebml || ebml.id !== ID.EBML) return null;
  const seg = await element(rd, ebml.dataPos + ebml.size);
  if (!seg || seg.id !== ID.Segment) return null;
  const segData = seg.dataPos;
  const segEnd = seg.size == null ? blob.size : Math.min(blob.size, segData + seg.size);
  let scale = 1e6, cuesPos = null, firstCluster = null;
  const tracks = [];
  let cur = null, seekId = null;
  // duyệt phần đầu Segment tới Cluster đầu tiên
  let pos = segData;
  const ends = []; // [endPos, id]
  while (pos < segEnd) {
    while (ends.length && pos >= ends[ends.length - 1][0]) ends.pop();
    const el = await element(rd, pos);
    if (!el) break;
    if (el.id === ID.Cluster) { firstCluster = pos; break; }
    if (MASTER.has(el.id)) {
      if (el.id === ID.TrackEntry) { cur = { w: 0, h: 0 }; tracks.push(cur); }
      ends.push([el.size == null ? segEnd : el.dataPos + el.size, el.id]);
      pos = el.dataPos;
      continue;
    }
    const size = el.size ?? 0;
    if (size <= 64 * 1024) {
      const d = await rd.get(el.dataPos, size);
      switch (el.id) {
        case ID.TimecodeScale: scale = readUint(d); break;
        case ID.TrackNumber: cur && (cur.num = readUint(d)); break;
        case ID.TrackType: cur && (cur.type = readUint(d)); break;
        case ID.CodecID: cur && (cur.codec = readStr(d)); break;
        case ID.CodecPrivate: cur && (cur.priv = d.slice()); break;
        case ID.PixelWidth: cur && (cur.w = readUint(d)); break;
        case ID.PixelHeight: cur && (cur.h = readUint(d)); break;
        case ID.SamplingFrequency: cur && (cur.rate = d.length === 4 ? new DataView(d.buffer, d.byteOffset).getFloat32(0) : new DataView(d.buffer, d.byteOffset).getFloat64(0)); break;
        case ID.Channels: cur && (cur.ch = readUint(d)); break;
        case ID.SeekID: seekId = readUint(d); break;
        case ID.SeekPos: if (seekId === ID.Cues) cuesPos = segData + readUint(d); break;
      }
    }
    pos = el.dataPos + size;
  }
  if (firstCluster == null) return null;
  const vt = tracks.find((t) => t.type === 1);
  const at = tracks.find((t) => t.type === 2);
  // Cues: vị trí Cluster theo thời gian → tua nhanh không cần đọc cả file
  const cues = [];
  if (cuesPos != null && cuesPos < blob.size) {
    const c = await element(rd, cuesPos);
    if (c && c.id === ID.Cues && c.size != null && c.size < 32 * 1048576) {
      const d = await readRange(blob, c.dataPos, c.dataPos + c.size);
      parseCues(d, scale, vt?.num ?? at?.num, segData, cues);
    }
  }
  rd.release();
  const packets = (num) => async function* (t, win) {
    let start = firstCluster;
    for (const q of cues) { if (q.t <= t + 1e-4) start = q.pos; else break; }
    yield* webmBlocks(blob, start, segEnd, scale, num, win);
  };
  let video = null, audio = null;
  if (vt) {
    const config = webmConfig(vt);
    if (config && vt.codec === 'V_VP9' && !vt.priv) config.codec = await vp9CodecFromFirstFrame(blob, firstCluster, vt.num) || config.codec;
    if (config) video = { config, width: vt.w, height: vt.h, packets: packets(vt.num) };
  }
  if (at && (at.codec === 'A_OPUS' || at.codec === 'A_VORBIS')) {
    const config = { codec: at.codec === 'A_OPUS' ? 'opus' : 'vorbis', sampleRate: Math.round(at.rate || 48000), numberOfChannels: at.ch || 1 };
    if (at.priv) config.description = at.priv;
    audio = { config, packets: packets(at.num) };
  }
  return { video, audio, audioTrack: !!at };
}

function parseCues(d, scale, track, segData, out) {
  let p = 0, point = null;
  const walk = (end) => {
    while (p < end) {
      const id = readVint(d, p, true); if (!id) return;
      const sz = readVint(d, p + id.len, false); if (!sz) return;
      const dp = p + id.len + sz.len, de = dp + sz.v;
      if (id.v === ID.CuePoint) { point = { t: 0, pos: null, track: null }; p = dp; walk(de); if (point.pos != null && (point.track == null || point.track === track)) out.push({ t: point.t, pos: point.pos }); }
      else if (id.v === ID.CueTrackPositions) { p = dp; walk(de); }
      else {
        const v = readUint(d.subarray(dp, de));
        if (id.v === ID.CueTime && point) point.t = (v * scale) / 1e9;
        else if (id.v === ID.CueTrack && point) point.track = v;
        else if (id.v === ID.CueClusterPos && point && point.pos == null) point.pos = segData + v;
      }
      p = de;
    }
  };
  walk(d.length);
  out.sort((a, b) => a.t - b.t);
}

async function* webmBlocks(blob, start, segEnd, scale, track, win) {
  const rd = new WindowReader(blob, win);
  let pos = start, clusterTs = 0;
  try {
    while (pos < segEnd) {
      const el = await element(rd, pos);
      if (!el) return;
      if (el.id === ID.Cluster || el.id === ID.Segment) { pos = el.dataPos; continue; } // đi vào trong (kể cả kích thước không rõ)
      const size = el.size ?? 0;
      if (el.size == null) return;
      if (el.id === ID.Timecode) clusterTs = readUint(await rd.get(el.dataPos, size));
      else if (el.id === ID.SimpleBlock || el.id === ID.BlockGroup) {
        let bp = el.dataPos, bsize = size, key = false, simple = el.id === ID.SimpleBlock;
        if (!simple) { // BlockGroup: tìm Block + ReferenceBlock
          let gp = el.dataPos, ref = false, blk = null;
          const ge = el.dataPos + size;
          while (gp < ge) {
            const g = await element(rd, gp);
            if (!g || g.size == null) break;
            if (g.id === ID.Block) blk = g;
            if (g.id === ID.ReferenceBlock) ref = true;
            gp = g.dataPos + g.size;
          }
          if (!blk) { pos = el.dataPos + size; continue; }
          bp = blk.dataPos; bsize = blk.size; key = !ref;
        }
        const h = await rd.get(bp, Math.min(bsize, 12));
        const tn = readVint(h, 0, false);
        if (tn && tn.v === track) {
          const rel = (h[tn.len] << 8) | h[tn.len + 1];
          const flags = h[tn.len + 2];
          if (simple) key = !!(flags & 0x80);
          if (flags & 0x06) throw new Error('WebM lacing chưa hỗ trợ');
          { // khối không lacing (MediaRecorder, ffmpeg, trình duyệt đều ghi như vậy)
            const hl = tn.len + 3;
            const pts = ((clusterTs + (rel > 32767 ? rel - 65536 : rel)) * scale) / 1e9;
            yield { pts, dur: 0, key, data: await rd.get(bp + hl, bsize - hl) };
          }
        }
      }
      pos = el.dataPos + size;
    }
  } finally { rd.release(); }
}

function webmConfig(t) {
  const base = { codedWidth: t.w, codedHeight: t.h };
  const hex = (n) => n.toString(16).padStart(2, '0');
  switch (t.codec) {
    case 'V_VP8': return { ...base, codec: 'vp8' };
    case 'V_VP9': {
      let profile = 0, level = 10, depth = 8;
      if (t.priv) { // CodecPrivate VP9: các mục ID(1) LEN(1) VALUE
        for (let i = 0; i + 2 < t.priv.length; i += 2 + t.priv[i + 1]) {
          const v = t.priv[i + 2];
          if (t.priv[i] === 1) profile = v; else if (t.priv[i] === 2) level = v; else if (t.priv[i] === 3) depth = v;
        }
      }
      return { ...base, codec: `vp09.${String(profile).padStart(2, '0')}.${String(level).padStart(2, '0')}.${String(depth).padStart(2, '0')}` };
    }
    case 'V_AV1': {
      if (!t.priv || t.priv.length < 4) return { ...base, codec: 'av01.0.08M.08' };
      const p = t.priv[1] >> 5, lvl = t.priv[1] & 31, tier = t.priv[2] >> 7 ? 'H' : 'M';
      const depth = (t.priv[2] >> 6) & 1 ? ((t.priv[2] >> 5) & 1 ? 12 : 10) : 8;
      return { ...base, codec: `av01.${p}.${String(lvl).padStart(2, '0')}${tier}.${String(depth).padStart(2, '0')}`, description: t.priv };
    }
    case 'V_MPEG4/ISO/AVC':
      if (!t.priv || t.priv.length < 4) return null;
      return { ...base, codec: `avc1.${hex(t.priv[1])}${hex(t.priv[2])}${hex(t.priv[3])}`, description: t.priv };
    default: return null;
  }
}

/** VP9 không có CodecPrivate: đọc profile từ tiêu đề khung đầu tiên */
async function vp9CodecFromFirstFrame(blob, start, track) {
  for await (const p of webmBlocks(blob, start, blob.size, 1e6, track)) {
    const b = p.data[0];
    const profile = ((b >> 4) & 1) | (((b >> 5) & 1) << 1);
    return `vp09.0${profile}.10.${profile >= 2 ? 10 : '08'}`;
  }
  return null;
}

// =====================================================================================
// Mở nguồn + kiểm tra bộ giải mã
// =====================================================================================
const sources = new Map(); // blob -> Promise<{video, audio}>

function openMedia(blob) {
  if (!('VideoDecoder' in window) || !blob) return Promise.resolve(null);
  let p = sources.get(blob);
  if (!p) {
    p = (async () => {
      const head = await readRange(blob, 0, 12);
      const isMp4 = String.fromCharCode(head[4], head[5], head[6], head[7]) === 'ftyp';
      const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
      const m = isMp4 ? await openMp4(blob) : isWebm ? await openWebm(blob) : null;
      if (!m) return null;
      if (m.video) {
        const cfg = { ...m.video.config, optimizeForLatency: true, hardwareAcceleration: 'no-preference' };
        if (!cfg.description) delete cfg.description;
        const r = await VideoDecoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
        m.video = r.supported ? { ...m.video, config: cfg } : null;
      }
      if (m.audio) {
        const cfg = { ...m.audio.config };
        if (!cfg.description) delete cfg.description;
        const r = await AudioDecoder.isConfigSupported(cfg).catch(() => ({ supported: false }));
        m.audio = r.supported ? { ...m.audio, config: cfg } : null;
      }
      return m;
    })().catch((e) => { console.warn('demux', e); return null; });
    sources.set(blob, p);
    if (sources.size > 32) sources.delete(sources.keys().next().value);
  }
  return p;
}

/** Máy có giải mã phần mềm cho codec này không (HEVC thường chỉ có qua GPU) */
export async function softwareDecodable(src) {
  if (!src) return false;
  if (src._sw === undefined) {
    const r = await VideoDecoder.isConfigSupported({ ...src.config, hardwareAcceleration: 'prefer-software' }).catch(() => ({ supported: false }));
    src._sw = !!r.supported;
  }
  return src._sw;
}

/** Nguồn video để giải mã tuần tự; null nếu không hỗ trợ (khi đó dùng <video> như cũ) */
export const openVideoSource = async (blob) => (await openMedia(blob))?.video || null;
/** Nguồn âm thanh để giải mã theo đoạn; null nếu không hỗ trợ (khi đó giải mã cả file như cũ) */
export const openAudioSource = async (blob) => (await openMedia(blob))?.audio || null;
/** File có track âm thanh không: true/false, hoặc null nếu không đọc được cấu trúc file */
export const hasAudioTrack = async (blob) => { const m = await openMedia(blob); return m ? m.audioTrack : null; };
export function forgetSource(blob) { sources.delete(blob); }

/**
 * Giải mã âm thanh trong khoảng [a, b) giây, gửi từng khối PCM cho onData(planes, frames, startSec, sampleRate).
 * Bộ nhớ chỉ phụ thuộc kích thước khối, không phụ thuộc độ dài file.
 */
export async function decodeAudio(src, a, b, onData) {
  let err = null, wake = null;
  const poke = () => { const w = wake; wake = null; w?.(); };
  const dec = new AudioDecoder({
    output: (ad) => {
      try {
        const n = ad.numberOfFrames, ch = ad.numberOfChannels, planes = [];
        for (let c = 0; c < ch; c++) {
          const arr = new Float32Array(n);
          ad.copyTo(arr, { planeIndex: c, format: 'f32-planar' });
          planes.push(arr);
        }
        onData(planes, n, ad.timestamp / 1e6, ad.sampleRate);
      } catch (e) { err = e; }
      ad.close();
      poke();
    },
    error: (e) => { err = e; poke(); },
  });
  dec.addEventListener?.('dequeue', poke);
  dec.configure(src.config);
  const it = src.packets(Math.max(0, a - 0.2), 1048576); // lùi 0.2s: bộ giải mã AAC/Opus cần vài khung mồi
  try {
    for (;;) {
      if (err) throw err;
      if (dec.decodeQueueSize > 16) { await new Promise((r) => { wake = r; setTimeout(r, 100); }); continue; }
      const { value, done } = await it.next();
      if (done || value.pts >= b + 0.05) break;
      if (value.pts + 0.25 < a - 0.2) continue;
      dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(value.pts * 1e6), data: value.data }));
    }
    await dec.flush();
    if (err) throw err;
  } finally {
    it.return?.();
    try { dec.close(); } catch {}
  }
}

/**
 * Đọc âm thanh liên tục theo thời gian tăng dần (dùng khi xuất: mỗi đoạn 10s nối liền mạch, không "tách").
 * Vị trí mẫu được đếm liên tục từ mốc đầu tiên nên không bị sai số làm tròn 1ms của WebM.
 * Chỉ giữ ~1s âm thanh trước điểm đang đọc → RAM rất nhỏ dù file dài hàng giờ.
 */
export class AudioReader {
  constructor(src) {
    this.src = src;
    this.sr = src.config.sampleRate;
    this.ch = Math.min(2, src.config.numberOfChannels || 1);
    this.dec = null;
  }
  restart(t) {
    this.close();
    this.chunks = []; this.next = null; this.eos = false; this.err = null; this.pending = [];
    this.dec = new AudioDecoder({
      output: (ad) => {
        try {
          const n = ad.numberOfFrames, planes = [];
          for (let c = 0; c < this.ch; c++) {
            const arr = new Float32Array(n);
            ad.copyTo(arr, { planeIndex: Math.min(c, ad.numberOfChannels - 1), format: 'f32-planar' });
            planes.push(arr);
          }
          const ts = ad.timestamp / 1e6;
          // liền mạch: bỏ qua sai lệch nhỏ của timestamp, chỉ đồng bộ lại khi lệch > 30ms
          if (this.next == null || Math.abs(ts - this.next) > 0.03) this.next = ts;
          this.chunks.push({ t: this.next, n, planes });
          this.next += n / this.sr;
        } catch (e) { this.err = e; }
        ad.close();
        this.poke();
      },
      error: (e) => { this.err = e; this.poke(); },
    });
    this.dec.addEventListener?.('dequeue', () => this.poke());
    this.dec.configure(this.src.config);
    this.it = this.src.packets(Math.max(0, t - 0.2), 1048576);
  }
  poke() { const w = this.wake; this.wake = null; w?.(); }
  get start() { return this.chunks?.length ? this.chunks[0].t : Infinity; }
  get end() { return this.next ?? -Infinity; }

  /** Trả về các kênh PCM (tần số gốc) cho khoảng [a, b); phần ngoài file là im lặng */
  async read(a, b) {
    if (!this.dec || a < this.start - 1e-3 && this.start > 0.25 || a > this.end + 2) this.restart(a);
    while (!this.eos && this.end < b) {
      if (this.err) throw this.err;
      // chờ đầu ra bằng sự kiện (không flush giữa chừng: flush làm mất trạng thái chồng khung của AAC/Opus)
      if (this.dec.decodeQueueSize > 6) { await new Promise((r) => { this.wake = r; setTimeout(r, 50); }); continue; }
      const { value, done } = await this.it.next();
      if (done) { await this.dec.flush(); this.eos = true; break; }
      this.dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(value.pts * 1e6), data: value.data }));
    }
    if (this.err) throw this.err;
    const sr = this.sr, len = Math.max(1, Math.round((b - a) * sr));
    const out = Array.from({ length: this.ch }, () => new Float32Array(len));
    for (const c of this.chunks) {
      const i0 = Math.round((c.t - a) * sr);
      const from = Math.max(0, -i0), to = Math.min(c.n, len - i0);
      if (to <= from) continue;
      for (let k = 0; k < this.ch; k++) out[k].set(c.planes[k].subarray(from, to), i0 + from);
    }
    // bỏ dữ liệu đã qua (giữ 1s để đoạn sau có phần đệm cho bộ lọc)
    while (this.chunks.length && this.chunks[0].t + this.chunks[0].n / sr < a - 1) this.chunks.shift();
    return out;
  }
  close() {
    this.it?.return?.();
    if (this.dec) { try { this.dec.close(); } catch {} this.dec = null; }
    this.chunks = [];
  }
}

/**
 * Đổi tần số mẫu chất lượng cao (sinc cửa sổ Lanczos, 32 nhánh, có lọc chống răng cưa).
 * Hệ số lọc tính sẵn cho 512 pha → nhanh (chỉ còn nhân-cộng).
 * src: kênh PCM bắt đầu tại thời điểm (start - pad); trả về len mẫu ở tần số outRate bắt đầu tại start.
 */
const PHASES = 512;
const kernels = new Map();
function kernelTable(cut) {
  const key = cut.toFixed(6);
  let k = kernels.get(key);
  if (k) return k;
  const A = 16, half = Math.ceil(A / cut), taps = half * 2;
  const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  const w = new Float32Array((PHASES + 1) * taps);
  for (let ph = 0; ph <= PHASES; ph++) {
    const frac = ph / PHASES;
    let sum = 0;
    for (let t = 0; t < taps; t++) {
      const x = (frac + half - 1 - t) * cut; // khoảng cách tới mẫu j = c - half + 1 + t
      const v = Math.abs(x) < A ? sinc(x) * sinc(x / A) : 0;
      w[ph * taps + t] = v; sum += v;
    }
    for (let t = 0; t < taps; t++) w[ph * taps + t] /= sum || 1;
  }
  k = { w, half, taps };
  kernels.set(key, k);
  return k;
}

export function resample(src, inRate, outRate, pad, len) {
  const out = new Float32Array(len);
  const ratio = inRate / outRate;
  const { w, half, taps } = kernelTable(Math.min(1, outRate / inRate));
  const N = src.length;
  for (let n = 0; n < len; n++) {
    const pos = pad * inRate + n * ratio;
    const c = Math.floor(pos);
    const base = Math.round((pos - c) * PHASES) * taps;
    const j0 = c - half + 1;
    let acc = 0;
    if (j0 >= 0 && j0 + taps <= N) for (let t = 0; t < taps; t++) acc += src[j0 + t] * w[base + t];
    else for (let t = 0; t < taps; t++) { const j = j0 + t; if (j >= 0 && j < N) acc += src[j] * w[base + t]; }
    out[n] = acc;
  }
  return out;
}

/**
 * Ảnh thu nhỏ từ keyframe (mỗi ảnh chỉ giải mã 1 gói) – nhanh và nhẹ hơn nhiều so với tua <video>.
 * draw(frame, t) được gọi cho từng thời điểm; frame tự đóng sau đó.
 */
export async function keyframeThumbs(src, times, draw) {
  let err = null;
  const outs = [];
  const dec = new VideoDecoder({ output: (f) => outs.push(f), error: (e) => { err = e; } });
  dec.configure(src.config);
  try {
    let lastPts = null;
    for (const t of times) {
      let pk = null;
      const it = src.packets(t, 256 * 1024); // cửa sổ đọc nhỏ: chỉ cần 1 keyframe
      for await (const p of it) { if (p.key) { pk = { ...p, data: p.data.slice() }; break; } }
      it.return?.();
      if (!pk) continue;
      if (pk.pts === lastPts) { /* cùng keyframe với ảnh trước: dùng lại */ }
      else {
        dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: Math.round(pk.pts * 1e6), data: pk.data }));
        await dec.flush();
        if (err) throw err;
        lastPts = pk.pts;
      }
      const f = outs[outs.length - 1];
      if (f) await draw(f, t);
      while (outs.length > 1) outs.shift().close();
    }
  } finally {
    for (const f of outs) f.close();
    try { dec.close(); } catch {}
  }
}

/**
 * Đọc khung theo thời gian tăng dần. frameAt(t) trả về VideoFrame hiển thị tại t (thuộc sở hữu của reader,
 * không đóng). Lùi thời gian hoặc nhảy xa > 3s sẽ tự tua lại từ keyframe.
 */
export class FrameReader {
  /** software: giải mã bằng CPU (khung nằm trong RAM → chép RGBA được, không bị Chromium tạo bản đệm ẩn) */
  constructor(src, { software = false } = {}) {
    this.src = software ? { ...src, config: { ...src.config, hardwareAcceleration: 'prefer-software' } } : src;
    this.software = software;
    this.cur = null; this.out = []; this.err = null;
    this.wake = null;
    this.dec = new VideoDecoder({
      output: (f) => { this.out.push(f); this.out.sort((a, b) => a.timestamp - b.timestamp); this.poke(); },
      error: (e) => { this.err = e; this.poke(); },
    });
    this.dec.addEventListener?.('dequeue', () => this.poke());
    this.it = null;
    this.decoded = 0;
  }
  poke() { const w = this.wake; this.wake = null; w?.(); }
  waitEvent() { return new Promise((r) => { this.wake = r; setTimeout(r, 200); }); }

  restart(t) {
    if (this.dec.state === 'configured') this.dec.reset();
    this.dec.configure(this.src.config);
    this.it?.return?.();
    this.it = this.src.packets(Math.max(0, t));
    this.eos = false; this.flushed = false; this.needKey = true;
    for (const f of this.out) f.close();
    this.out = [];
    this.cur?.close(); this.cur = null;
    this.restarts = (this.restarts || 0) + 1;
  }

  promote(us) {
    while (this.out.length && this.out[0].timestamp <= us) { this.cur?.close(); this.cur = this.out.shift(); }
    if (!this.cur && this.out.length) this.cur = this.out.shift(); // t trước khung đầu tiên
  }

  /** Khung ngay sau khung hiện tại (đã giải mã trước), hoặc null — dùng để nội suy khung khi làm chậm. Hợp lệ đến lần frameAt kế tiếp. */
  peekNext() { return this.cur && this.out.length ? this.out[0] : null; }

  async frameAt(t) {
    if (this.err) throw this.err;
    const us = Math.round(t * 1e6) + 500;
    if (!this.it || (this.cur && us < this.cur.timestamp - 1000) || (this.cur && t * 1e6 - this.cur.timestamp > 3e6)) this.restart(t);
    for (let guard = 0; guard < 100000; guard++) {
      this.promote(us);
      if (this.err) throw this.err;
      if (this.cur && this.out.length) return this.cur; // đã có khung sau t → khung hiện tại là đúng
      if (this.eos) {
        if (!this.flushed) { this.flushed = true; await this.dec.flush(); continue; }
        if (this.cur) return this.cur;
        throw new Error('Không giải mã được khung nào');
      }
      if (this.dec.decodeQueueSize >= 4 || this.out.length >= 4) { await this.waitEvent(); continue; }
      const { value, done } = await this.it.next();
      if (done) { this.eos = true; continue; }
      if (this.needKey && !value.key) continue;
      this.needKey = false;
      this.dec.decode(new EncodedVideoChunk({
        type: value.key ? 'key' : 'delta',
        timestamp: Math.round(value.pts * 1e6),
        duration: value.dur ? Math.round(value.dur * 1e6) : undefined,
        data: value.data,
      }));
      this.decoded++;
    }
    throw new Error('Giải mã bị treo');
  }

  close() {
    this.it?.return?.();
    for (const f of this.out) f.close();
    this.out = [];
    this.cur?.close(); this.cur = null;
    try { this.dec.close(); } catch {}
  }
}

/**
 * Đọc khung theo thời gian GIẢM dần (phát ngược). Giải mã xuôi một cửa sổ ~N khung kết thúc tại t rồi giữ lại,
 * các yêu cầu lùi tiếp theo trúng bộ đệm → mỗi GOP chỉ giải mã ~GOP²/(2N) khung thay vì GOP²/2.
 */
export class ReverseFrameReader {
  constructor(src, opts = {}) {
    this.inner = new FrameReader(src, opts);
    this.software = this.inner.software;
    this.win = []; // [{ts, frame}] tăng dần theo ts
    this.lo = 0; this.hi = 0; // khoảng giây mà cửa sổ phủ
    this.N = opts.window || 24;
    this.step = 1 / (opts.fps || 30);
  }
  get restarts() { return this.inner.restarts; }
  get decoded() { return this.inner.decoded; }
  clear() { for (const w of this.win) w.frame.close(); this.win = []; this.after?.close(); this.after = null; this._cur = null; }
  /** Khung ngay SAU khung hiện tại theo thời gian nguồn (không phải theo hướng phát) — để nội suy khung cả khi phát ngược. Hợp lệ đến lần frameAt kế tiếp. */
  peekNext() {
    const i = this._cur ? this.win.findIndex((w) => w.frame === this._cur) : -1;
    if (i < 0) return null;
    return i + 1 < this.win.length ? this.win[i + 1].frame : this.after || null;
  }
  lookup(t) {
    const us = Math.round(t * 1e6) + 500;
    let r = null;
    for (const w of this.win) { if (w.ts <= us) r = w; else break; }
    return r;
  }
  async frameAt(t) {
    if (this.win.length && t >= this.lo && t <= this.hi) { const w = this.lookup(t); if (w) { this._cur = w.frame; return w.frame; } }
    // dựng lại cửa sổ [t - N·step, t]
    this.clear();
    const lo = Math.max(0, t - this.N * this.step);
    let last = -1;
    for (let x = lo; x < t + this.step * 0.5; x += this.step) {
      const x2 = Math.min(x, t);
      const f = await this.inner.frameAt(x2);
      if (f.timestamp !== last) { this.win.push({ ts: f.timestamp, frame: new VideoFrame(f) }); last = f.timestamp; }
      if (x2 >= t) break;
    }
    const f = await this.inner.frameAt(t);
    if (f.timestamp !== last) this.win.push({ ts: f.timestamp, frame: new VideoFrame(f) });
    const nx = this.inner.peekNext(); // khung sau t (đã giải mã sẵn): giữ một bản cho nội suy
    this.after?.close(); this.after = nx ? new VideoFrame(nx) : null;
    this.lo = this.win.length ? Math.min(lo, this.win[0].ts / 1e6) : lo;
    this.hi = t;
    const w = this.lookup(t) || this.win[this.win.length - 1];
    this._cur = w.frame;
    return w.frame;
  }
  close() { this.clear(); this.inner.close(); }
}

// =====================================================================================
// Thu nhỏ VideoFrame → canvas nhỏ, tự chuyển YUV→RGB.
// (drawImage/createImageBitmap(VideoFrame) của Chromium giữ lại một bản RGBA cỡ gốc tới khi GC chạy
//  → ~8 MB/khung 1080p "kẹt" lại; cách này chỉ dùng 1 bộ đệm tái sử dụng.)
// =====================================================================================
let scratch = null;
export async function frameToCanvas(frame, w, h, canvas = document.createElement('canvas')) {
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  const fmt = frame.format;
  const vr = frame.visibleRect || { x: 0, y: 0, width: frame.codedWidth, height: frame.codedHeight };
  const size = frame.allocationSize({ rect: vr });
  const yuv = /^(I420|I420A|I422|I444|NV12)$/.test(fmt || '');
  const rgb = /^(RGBA|RGBX|BGRA|BGRX)$/.test(fmt || '');
  if (!yuv && !rgb) { g.drawImage(frame, 0, 0, w, h); return canvas; }
  if (!scratch || scratch.length < size) scratch = new Uint8Array(size);
  const layout = await frame.copyTo(scratch, { rect: vr });
  const img = g.createImageData(w, h);
  const out = img.data, W = vr.width, H = vr.height;
  const sx = W / w, sy = H / h;
  const bx = Math.max(1, Math.floor(sx / 2)), by = Math.max(1, Math.floor(sy / 2)); // lấy trung bình vùng nhỏ → ảnh mịn
  if (rgb) {
    const { offset, stride } = layout[0];
    const bgr = fmt[0] === 'B';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = Math.min(W - 1, Math.floor((x + 0.5) * sx)), py = Math.min(H - 1, Math.floor((y + 0.5) * sy));
      const i = offset + py * stride + px * 4, o = (y * w + x) * 4;
      out[o] = scratch[i + (bgr ? 2 : 0)]; out[o + 1] = scratch[i + 1]; out[o + 2] = scratch[i + (bgr ? 0 : 2)]; out[o + 3] = 255;
    }
  } else {
    const cs = frame.colorSpace || {};
    const full = !!cs.fullRange;
    const bt709 = cs.matrix ? cs.matrix === 'bt709' : H >= 720;
    const [kr, kb] = bt709 ? [0.2126, 0.0722] : [0.299, 0.114];
    const kg = 1 - kr - kb;
    const Y = layout[0];
    const nv12 = fmt === 'NV12';
    const U = layout[1], V = nv12 ? layout[1] : layout[2];
    const cw = fmt === 'I444' ? 1 : 2, ch = fmt === 'I420' || fmt === 'I420A' || nv12 ? 2 : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = Math.min(W - bx, Math.floor((x + 0.5) * sx - bx / 2)), py = Math.min(H - by, Math.floor((y + 0.5) * sy - by / 2));
      let ys = 0;
      for (let j = 0; j < by; j++) { const row = Y.offset + (Math.max(0, py) + j) * Y.stride + Math.max(0, px); for (let i = 0; i < bx; i++) ys += scratch[row + i]; }
      ys /= bx * by;
      const cx = Math.floor((Math.max(0, px) + bx / 2) / cw), cy = Math.floor((Math.max(0, py) + by / 2) / ch);
      const u = nv12 ? scratch[U.offset + cy * U.stride + cx * 2] : scratch[U.offset + cy * U.stride + cx];
      const v = nv12 ? scratch[V.offset + cy * V.stride + cx * 2 + 1] : scratch[V.offset + cy * V.stride + cx];
      const yy = full ? ys / 255 : (ys - 16) / 219, pb = full ? (u - 128) / 255 : (u - 128) / 224, pr = full ? (v - 128) / 255 : (v - 128) / 224;
      const r = yy + 2 * (1 - kr) * pr, b = yy + 2 * (1 - kb) * pb, gg = (yy - kr * r - kb * b) / kg;
      const o = (y * w + x) * 4;
      out[o] = r * 255; out[o + 1] = gg * 255; out[o + 2] = b * 255; out[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}
