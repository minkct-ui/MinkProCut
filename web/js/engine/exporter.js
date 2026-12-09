// Xuất video: dựng từng khung chính xác + WebCodecs + mux MP4/WebM (không watermark)
import { hasAudioFx, buildAudioFx, applyAudioFx } from './audiofx.js';
// Bộ đóng gói MP4 / WebM (~130 KB) chỉ nạp khi xuất (tải trì hoãn)
const loadMuxers = () => Promise.all([import('../../vendor/mp4-muxer/mp4-muxer.mjs'), import('../../vendor/webm-muxer/webm-muxer.mjs')])
  .then(([a, b]) => ({ Mp4Muxer: a.Muxer, Mp4Target: a.ArrayBufferTarget, Mp4Stream: a.StreamTarget, WebmMuxer: b.Muxer, WebmTarget: b.ArrayBufferTarget, WebmStream: b.StreamTarget }));
import { Compositor, clipWindow } from '../render/compositor.js';
import { MediaPool } from './playback.js';
import { ensureAudio, releaseAudio, runtime } from '../media/library.js';
import { openVideoSource, openAudioSource, hasAudioTrack, softwareDecodable, AudioReader, resample, FrameReader, ReverseFrameReader } from '../media/decoder.js';
import { engineProject, sourceTime, clipGainAt, duckFactor, voiceIntervals, clipEnd, projectDuration, rateAt } from '../core/model.js';
import { clamp, waitEvent, sleep } from '../core/util.js';
import { reversedBuffer, reverseArray } from '../media/reverse.js';
import { hdrKind, hdrParams, sharedConverter, hdrSupported, isDeep, copyRaw } from '../render/hdr.js';
import { mixFactor, blockFlow, grayOf, packFlow, FLOW_W, FLOW_H } from '../tools/interp.js';

const SR = 48000;

/**
 * Trộn âm thanh của dự án trong [t0, t1) (offline, chính xác từng mẫu).
 * readers: Map clip.id → AudioReader giữ qua nhiều lần gọi (xuất theo từng đoạn 10s liền mạch).
 */
export async function mixAudio(project, t0, t1, { streaming = true, readers } = {}) {
  project = engineProject(project);
  const own = !readers;
  readers ||= new Map();
  const len = Math.max(1, Math.ceil((t1 - t0) * SR));
  const ctx = new OfflineAudioContext(2, len, SR);
  const voice = voiceIntervals(project);
  try {
  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'audio' && clip.type !== 'video') continue;
      if (clip.muted || clip.off || clipEnd(clip) <= t0 || clip.start >= t1) continue;
      const cs = Math.max(clip.start, t0), ce = Math.min(clipEnd(clip), t1);
      const dur = ce - cs;
      if (dur <= 0.001) continue;
      const speed = clip.speed || 1;
      // chỉ giải mã đúng đoạn cần (vài giây) thay vì cả file → RAM khi xuất video dài luôn thấp
      let buf = null, off = sourceTime(clip, cs);
      const rt = runtime.get(clip.mediaId);
      if (streaming && !rt?.audioBuffer) {
        let rd = readers.get(clip.id);
        if (rd === undefined) {
          const asrc = await openAudioSource(rt?.blob);
          rd = asrc ? new AudioReader(asrc) : null;
          readers.set(clip.id, rd);
        }
        if (rd) {
          try {
            const PAD = 0.01, sa = sourceTime(clip, cs), sb = sourceTime(clip, ce);
            let planes = await rd.read(Math.min(sa, sb) - PAD, Math.max(sa, sb) + PAD);
            if (clip.reverse) planes = planes.map(reverseArray); // phát ngược: đảo mẫu rồi phát xuôi
            if (speed === 1 && !clip.speedCurve) { // khớp lưới mẫu 48kHz của dự án, lọc sinc chất lượng cao
              const n = Math.round(dur * SR);
              buf = new AudioBuffer({ length: n, numberOfChannels: planes.length, sampleRate: SR });
              planes.forEach((pl, c) => buf.copyToChannel(rd.sr === SR ? pl.subarray(Math.round(PAD * SR), Math.round(PAD * SR) + n) : resample(pl, rd.sr, SR, PAD, n), c));
              off = 0;
            } else {
              buf = new AudioBuffer({ length: planes[0].length, numberOfChannels: planes.length, sampleRate: rd.sr });
              planes.forEach((pl, c) => buf.copyToChannel(pl, c));
              off = PAD;
            }
          } catch (e) { console.warn('AudioReader → giải mã cả file', e); rd.close(); readers.set(clip.id, null); buf = null; off = sourceTime(clip, cs); }
        }
      }
      if (!buf && clip.type === 'video' && (await hasAudioTrack(rt?.blob)) === false) continue; // video không có tiếng
      if (!buf) {
        buf = await ensureAudio(clip.mediaId);
        if (buf && clip.reverse) { buf = reversedBuffer(buf); off = buf.duration - sourceTime(clip, cs); }
      }
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (clip.speedCurve && buf.sampleRate) { // đường cong tốc độ: tự động hoá playbackRate (vị trí nguồn = tích phân tốc độ)
        const m = Math.max(2, Math.ceil(dur * 200));
        const rates = new Float32Array(m);
        for (let i = 0; i < m; i++) rates[i] = rateAt(clip, cs + (i / (m - 1)) * dur);
        src.playbackRate.setValueCurveAtTime(rates, cs - t0, dur);
      } else src.playbackRate.value = clip.speed || 1;
      const gain = ctx.createGain();
      src.connect(gain);
      if (hasAudioFx(clip)) { const fx = buildAudioFx(ctx); applyAudioFx(fx, clip); gain.connect(fx.in); fx.out.connect(ctx.destination); }
      else gain.connect(ctx.destination);
      const n = Math.max(2, Math.ceil(dur * 100));
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = cs + (i / (n - 1)) * dur;
        let g = clipGainAt(clip, Math.min(t, clipEnd(clip) - 1e-4));
        if (clip.role === 'music') g *= duckFactor(project, t, voice);
        curve[i] = g;
      }
      gain.gain.setValueCurveAtTime(curve, cs - t0, dur);
      if (off >= buf.duration) continue;
      const lead = off < 0 ? -off / speed : 0; // phát ngược: nguồn ngắn hơn clip chút → lùi điểm bắt đầu thay vì lỗi offset âm
      src.start(Math.max(0, cs - t0 + lead), Math.max(0, off), clip.speedCurve ? Math.abs(sourceTime(clip, ce) - sourceTime(clip, cs)) + 0.02 : dur * speed);
    }
  }
  return await ctx.startRendering();
  } finally {
    if (own) for (const rd of readers.values()) rd?.close();
  }
}

// Danh sách codec theo lựa chọn; mỗi codec thử GPU (phần cứng) trước rồi tới phần mềm
const CODECS = {
  h264: [['avc1.640034', 'avc'], ['avc1.640033', 'avc'], ['avc1.4d0033', 'avc'], ['avc1.42e01f', 'avc']],
  hevc: [['hvc1.1.6.L153.B0', 'hevc'], ['hvc1.1.6.L150.B0', 'hevc'], ['hvc1.1.6.L123.B0', 'hevc']],
  av1: [['av01.0.13M.08', 'av1'], ['av01.0.12M.08', 'av1'], ['av01.0.08M.08', 'av1']],
  vp9: [['vp09.00.51.08', 'vp9'], ['vp09.00.41.08', 'vp9']],
};
// 10-bit (Main10 / Profile 2): khung I420P10 dựng thẳng từ bộ đệm 16-bit
const CODECS10 = {
  hevc: [['hvc1.2.4.L153.B0', 'hevc'], ['hvc1.2.4.L150.B0', 'hevc'], ['hvc1.2.4.L123.B0', 'hevc']],
  av1: [['av01.0.13M.10', 'av1'], ['av01.0.12M.10', 'av1'], ['av01.0.08M.10', 'av1']],
  vp9: [['vp09.02.51.10', 'vp9'], ['vp09.02.41.10', 'vp9'], ['vp09.02.31.10', 'vp9'], ['vp09.02.10.10', 'vp9']],
};
const WEBM_MUX = { vp9: 'V_VP9', av1: 'V_AV1', vp8: 'V_VP8' };
export const COLOR_709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

/** Thử mã hoá 1 khung thật: một số GPU báo "hỗ trợ" nhưng lỗi khi tạo bộ mã hoá → phát hiện sớm */
async function probeEncoder(cfg, tenBit = false) {
  let ok = true, got = 0;
  const enc = new VideoEncoder({ output: () => { got++; }, error: () => { ok = false; } });
  try {
    enc.configure(cfg);
    let f;
    if (tenBit) { // khung 10-bit thật: bộ mã hoá nhận cấu hình 10-bit nhưng có thể từ chối khung I420P10
      const w = cfg.width, h = cfg.height, a = new Uint16Array(w * h + 2 * (w >> 1) * (h >> 1)).fill(512);
      f = new VideoFrame(a, { format: 'I420P10', codedWidth: w, codedHeight: h, timestamp: 0, colorSpace: COLOR_709 });
    } else {
      const c = new OffscreenCanvas(cfg.width, cfg.height);
      c.getContext('2d').fillRect(0, 0, 1, 1);
      f = new VideoFrame(c, { timestamp: 0 });
    }
    enc.encode(f, { keyFrame: true }); f.close();
    await enc.flush();
  } catch { ok = false; }
  try { enc.close(); } catch {}
  return ok && (!tenBit || got > 0);
}

/** Chọn codec video. pref: 'h264' | 'hevc' | 'av1' | 'vp9'; hardware: ưu tiên GPU */
export async function pickVideoCodec(format, w, h, fps, bitrate, pref = 'h264', hardware = true, probe = true, tenBit = false) {
  const TABLE = tenBit ? CODECS10 : CODECS;
  const order = tenBit ? (format === 'mp4' ? [pref, 'hevc', 'av1', 'vp9'] : [pref, 'vp9', 'av1']) : format === 'mp4' ? [pref, 'h264', 'hevc', 'av1', 'vp9'] : [pref, 'vp9', 'av1'];
  const tried = new Set();
  for (const name of order) {
    if (tried.has(name) || !TABLE[name] || (format === 'webm' && !WEBM_MUX[name])) continue;
    tried.add(name);
    for (const accel of hardware ? ['prefer-hardware', 'no-preference'] : ['prefer-software', 'no-preference']) {
      for (const [codec, mux] of TABLE[name]) {
        const cfg = { codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'quality', bitrateMode: 'variable', hardwareAcceleration: accel };
        if (name === 'h264') cfg.avc = { format: 'avc' };
        if (name === 'hevc') cfg.hevc = { format: 'hevc' };
        let r;
        try { r = await VideoEncoder.isConfigSupported(cfg); } catch { continue; }
        if (!r?.supported) continue;
        if (probe && (accel === 'prefer-hardware' || tenBit) && !(await probeEncoder(cfg, tenBit))) continue;
        return { cfg, mux: format === 'mp4' ? mux : WEBM_MUX[name], name, gpu: accel === 'prefer-hardware', tenBit };
      }
    }
  }
  return null;
}

/** GPU dựng được 16-bit float (điều kiện để xuất 10-bit thật) */
export function canRender16() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); const ok = !!gl?.getExtension('EXT_color_buffer_float'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}

/** Trung gian cho FFmpeg giữ được 10-bit thật: WebM VP9 Profile 2 (CPU, có trên mọi bản Chromium / WebView2) khi GPU dựng được 16-bit */
export async function tenBitIntermediateOk(w, h, fps) {
  return canRender16() && !!(await pickVideoCodec('webm', w, h, fps, 50e6, 'vp9', false, true, true));
}

/** Codec nào máy này mã hoá được (để hiện trong hộp thoại xuất) */
export async function codecSupport(format, w = 1920, h = 1080, fps = 30, tenBit = false) {
  const out = {};
  for (const name of format === 'mp4' ? (tenBit ? ['hevc', 'av1'] : ['h264', 'hevc', 'av1']) : ['vp9', 'av1']) {
    const r = await pickVideoCodec(format, w, h, fps, 8e6, name, true, tenBit, tenBit);
    out[name] = r && r.name === name ? (r.gpu ? 'gpu' : 'cpu') : null;
  }
  return out;
}

/** Chờ bộ mã hoá rút bớt hàng đợi (sự kiện dequeue) – không dùng setTimeout nên không bị chậm khi thu nhỏ cửa sổ */
function encoderRoom(enc, max) {
  if (enc.encodeQueueSize <= max) return null;
  return new Promise((resolve) => {
    const done = () => { enc.removeEventListener?.('dequeue', check); clearTimeout(tm); resolve(); };
    const check = () => { if (enc.encodeQueueSize <= max || enc.state !== 'configured') done(); };
    enc.addEventListener?.('dequeue', check);
    const tm = setTimeout(done, 250); // an toàn nếu trình duyệt cũ không có sự kiện dequeue
  });
}

async function pickAudioCodec(format, bitrate = 192000) {
  const cands = format === 'mp4' ? [['mp4a.40.2', 'aac'], ['opus', 'opus']] : [['opus', 'A_OPUS']];
  for (const [codec, mux] of cands) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate };
    try { const r = await AudioEncoder.isConfigSupported(cfg); if (r.supported) return { cfg, mux }; } catch {}
  }
  return null;
}

/**
 * Mã hoá AudioBuffer (đã trộn, 48 kHz) thành file âm thanh rời: AAC trong .m4a, hoặc Opus trong WebM âm thanh (.weba) nếu máy không có bộ mã hoá AAC.
 * Trả về { blob, type: 'm4a' | 'weba', codec }
 */
export async function encodeAudioFile(buf, { kbps = 192 } = {}) {
  if (!('AudioEncoder' in window)) throw new Error('Trình duyệt này không có bộ mã hoá âm thanh (WebCodecs)');
  const bitrate = kbps * 1000;
  let pick = null;
  for (const [codec, mux, type] of [['mp4a.40.2', 'aac', 'm4a'], ['opus', 'A_OPUS', 'weba']]) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate };
    try { const r = await AudioEncoder.isConfigSupported(cfg); if (r.supported) { pick = { cfg, mux, type, codec }; break; } } catch {}
  }
  if (!pick) throw new Error('Máy này không có bộ mã hoá AAC hay Opus');
  const { Mp4Muxer, Mp4Target, WebmMuxer, WebmTarget } = await loadMuxers();
  const target = pick.type === 'm4a' ? new Mp4Target() : new WebmTarget();
  const muxer = pick.type === 'm4a'
    ? new Mp4Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', audio: { codec: pick.mux, numberOfChannels: 2, sampleRate: SR } })
    : new WebmMuxer({ target, firstTimestampBehavior: 'offset', audio: { codec: pick.mux, numberOfChannels: 2, sampleRate: SR } });
  let err = null;
  const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { err = e; } });
  enc.configure(pick.cfg);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, N = 4096;
  for (let i = 0; i < buf.length; i += N) {
    if (err) break;
    const n = Math.min(N, buf.length - i), data = new Float32Array(n * 2);
    data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
    enc.encode(ad); ad.close();
    if (enc.encodeQueueSize > 64) await sleep(1);
  }
  await enc.flush(); enc.close();
  if (err) throw new Error('Lỗi mã hoá âm thanh: ' + (err.message || err));
  muxer.finalize();
  return { blob: new Blob([target.buffer], { type: pick.type === 'm4a' ? 'audio/mp4' : 'audio/webm' }), type: pick.type, codec: pick.codec };
}

/**
 * Nhà cung cấp nguồn video cho xuất file.
 * Đường nhanh: giải mã tuần tự bằng WebCodecs (mỗi khung giải mã đúng 1 lần, GPU nếu có).
 * Dự phòng: tua <video> chính xác từng khung (định dạng lạ, video xoay, codec không hỗ trợ).
 */
class ExportProvider {
  constructor(project, { fastDecode = true } = {}) {
    this.project = engineProject(project);
    this.pool = new MediaPool({ muted: true, original: true });
    this.fast = fastDecode;
    this.readers = new Map(); // clip.id -> FrameReader | null (null = dùng <video>)
    this.opening = new Map();
    this.frames = new Map(); // clip.id -> VideoFrame hoặc { data (RGBA), w, h, stamp } hoặc { yuv (thô 10-bit / HDR), hdr, w, h, stamp } của khung hiện tại
    this.raw = new Map(); this.deep = false; // deep: bộ dựng 16-bit nhận YUV thô (exporter bật khi comp.hp)
    this.rgba = new Map();   // clip.id -> bộ đệm RGBA tái sử dụng
    this.copyOk = true;
    this.stats = { fast: 0, fallback: 0, interp: 0, cuts: 0 };
    this.nextInfo = new Map(); // clip.id -> { entry, f, cut, flow } khung kế tiếp để nội suy (clip.interp)
    this.rgbaNext = new Map(); this.grayMemo = new Map(); this.pairMemo = new Map();
  }
  frameNext(clip) { return this.nextInfo.get(clip.id); }
  videoFor(clip) { return this.pool.items.get(clip.id)?.el; }
  frameFor(clip) { return this.frames.get(clip.id); }

  async openReader(clip) {
    if (this.readers.has(clip.id)) return this.readers.get(clip.id);
    if (!this.opening.has(clip.id)) {
      this.opening.set(clip.id, (async () => {
        let rd = null;
        if (this.fast && (clip.speed || 1) > 0) {
          const src = await openVideoSource(runtime.get(clip.mediaId)?.blob);
          if (src) { try { const o = { software: await softwareDecodable(src), fps: this.project.fps }; rd = clip.reverse ? new ReverseFrameReader(src, o) : new FrameReader(src, o); } catch (e) { console.warn(e); } }
        }
        this.readers.set(clip.id, rd);
        this.opening.delete(clip.id);
        rd ? this.stats.fast++ : this.stats.fallback++;
        return rd;
      })());
    }
    return this.opening.get(clip.id);
  }

  /**
   * Khung giải mã bằng CPU: chép sang RGBA vào bộ đệm dùng lại rồi tải lên GPU.
   * (texImage2D(VideoFrame) của Chromium tạo bản đệm ẩn ~500 MB khi xuất 1080p – cách này chỉ ~8 MB/clip)
   */
  async present(id, rd, f, clip) {
    // video HDR (HLG / PQ): tự chuyển về SDR bằng dữ liệu YUV thô (Chromium tự đổi sẽ cắt vùng sáng)
    const kind = this.project.media?.[clip?.mediaId]?.hdr || hdrKind(f.colorSpace); // khung của VideoDecoder không mang colorSpace của container → dựa vào nhận diện lúc nhập
    const hp = clip && kind ? hdrParams(clip, { hdr: kind }) : null;
    // bộ dựng 16-bit: video 10/12-bit (và HDR) đưa YUV thô thẳng cho GPU → không qua RGBA 8-bit (tách nền AI cần RGBA nên giữ đường cũ)
    if (this.deep && (hp || isDeep(f)) && hdrSupported(f) && !clip?.bgremove?.enabled) {
      const prev = this.frames.get(id);
      if (prev && prev.stamp === f.timestamp) return;
      try {
        const raw = await copyRaw(f, this.raw.get(id)?.buf); this.raw.set(id, raw);
        this.frames.set(id, { yuv: raw, hdr: hp, w: raw.w, h: raw.h, stamp: f.timestamp }); this.stats.deep = (this.stats.deep || 0) + 1;
        return;
      } catch (e) { console.warn('YUV thô lỗi, dùng đường 8-bit', e); this.deep = false; }
    }
    if (hp && this.hdrOk !== false && hdrSupported(f)) {
      const prev = this.frames.get(id);
      if (prev && prev.stamp === f.timestamp) return;
      const vr = f.visibleRect, w = vr.width, h = vr.height;
      let buf = this.rgba.get(id);
      if (!buf || buf.length !== w * h * 4) { buf = new Uint8Array(w * h * 4); this.rgba.set(id, buf); }
      try {
        const cv = sharedConverter(); if (!cv) throw new Error('không có bộ chuyển HDR');
        await cv.toRgba(f, hp, buf);
        this.frames.set(id, { data: buf, w, h, stamp: f.timestamp }); this.stats.hdr = (this.stats.hdr || 0) + 1;
        return;
      } catch (e) { console.warn('HDR → SDR lỗi, dùng chuyển đổi của trình duyệt', e); this.hdrOk = false; }
    }
    if (!rd.software || !this.copyOk) { this.frames.set(id, f); return; }
    const prev = this.frames.get(id);
    if (prev && prev.stamp === f.timestamp) return;
    const vr = f.visibleRect, w = vr.width, h = vr.height;
    let buf = this.rgba.get(id);
    if (!buf || buf.length !== w * h * 4) { buf = new Uint8Array(w * h * 4); this.rgba.set(id, buf); }
    try {
      await f.copyTo(buf, { format: 'RGBA', colorSpace: 'srgb' });
      this.frames.set(id, { data: buf, w, h, stamp: f.timestamp });
    } catch (e) { // trình duyệt cũ chưa hỗ trợ chuyển định dạng khi chép
      console.warn('copyTo RGBA', e); this.copyOk = false; this.frames.set(id, f);
    }
  }

  /**
   * Nội suy khung (clip.interp): khung ngay sau khung hiện tại + vị trí f giữa hai khung; 'flow' thêm vector chuyển động theo khối.
   * Cắt cảnh cứng giữa hai khung → không nội suy.
   */
  async prepareNext(c, rd, cur, want) {
    const id = c.id;
    this.nextInfo.delete(id);
    if (!c.interp || c.interp === 'off' || !rd.peekNext) return;
    const nxt = rd.peekNext();
    if (!nxt) return;
    const f = mixFactor(want, cur.timestamp / 1e6, nxt.timestamp / 1e6, 0.25);
    if (!(f > 0.002)) return;
    // khung kế tiếp: RGBA (giải mã CPU) hoặc chính VideoFrame
    let entry = nxt;
    if (rd.software && this.copyOk) {
      const vr = nxt.visibleRect, w = vr.width, h = vr.height;
      let buf = this.rgbaNext.get(id);
      if (!buf || buf.length !== w * h * 4) { buf = new Uint8Array(w * h * 4); this.rgbaNext.set(id, buf); }
      try { await nxt.copyTo(buf, { format: 'RGBA', colorSpace: 'srgb' }); entry = { data: buf, w, h, stamp: nxt.timestamp }; } catch { return; }
    }
    // chuyển động / phát hiện cắt: tính một lần cho mỗi cặp khung nguồn
    const pk = cur.timestamp + '|' + nxt.timestamp;
    let pair = this.pairMemo.get(id);
    if (!pair || pair.key !== pk) {
      const g = this.grayMemo.get(id);
      const curEntry = this.frames.get(id);
      const gA = g && g.ts === cur.timestamp ? g.gray : await grayOf(curEntry && (curEntry.data || curEntry.displayWidth) ? curEntry : cur);
      const gB = await grayOf(entry);
      this.grayMemo.set(id, { ts: nxt.timestamp, gray: gB });
      const fl = blockFlow(gA, gB, FLOW_W, FLOW_H);
      pair = { key: pk, cut: fl.cut, flow: c.interp === 'flow' && !fl.cut ? packFlow(fl) : null };
      this.pairMemo.set(id, pair);
      if (fl.cut) this.stats.cuts++;
    }
    this.stats.interp++;
    this.nextInfo.set(id, { entry, f, cut: pair.cut, flow: pair.flow });
  }

  dropClip(id) {
    this.nextInfo.delete(id); this.rgbaNext.delete(id); this.grayMemo.delete(id); this.pairMemo.delete(id);
    this.rgba.delete(id);
    const rd = this.readers.get(id);
    if (rd) rd.close();
    this.readers.delete(id);
    this.frames.delete(id);
    if (this.pool.items.has(id)) this.pool.drop(id);
  }

  /** Chuẩn bị các clip video quanh thời điểm t (mở trước 2s, giải phóng clip đã qua) */
  async load(t) {
    const waits = [];
    for (const track of this.project.tracks) {
      if (track.kind !== 'visual') continue;
      track.clips.forEach((c, i) => {
        if (c.type !== 'video') return;
        const [s, e] = clipWindow(track, i);
        if (t > e + 0.25) { if (this.readers.has(c.id) || this.pool.items.has(c.id)) this.dropClip(c.id); return; }
        if (t < s - 2) return;
        waits.push(this.openReader(c).then((rd) => {
          if (rd) return;
          const it = this.pool.get(c);
          if (!it) return;
          it.used = performance.now();
          if (it.el.readyState < 2) return waitEvent(it.el, 'loadeddata', 15000);
        }));
      });
    }
    if (waits.length) await Promise.all(waits);
  }
  async preload(t0) { await this.load(t0); }
  async prepare(t) {
    await this.load(t);
    const waits = [];
    const p = this.project;
    for (const track of p.tracks) {
      if (track.kind !== 'visual') continue;
      track.clips.forEach((c, i) => {
        if (c.type !== 'video') return;
        const [s, e] = clipWindow(track, i);
        if (t < s || t >= e) return;
        const mdur = p.media[c.mediaId]?.duration;
        const rd = this.readers.get(c.id);
        if (rd) {
          const want = clamp(sourceTime(c, t), 0, Math.max(0, (mdur || 1e9) - 0.001));
          waits.push(rd.frameAt(want).then(async (f) => { await this.present(c.id, rd, f, c); await this.prepareNext(c, rd, f, want); }, (err) => {
            // giải mã lỗi giữa chừng → chuyển clip này sang đường dự phòng
            console.warn('decoder → fallback', err);
            rd.close(); this.readers.set(c.id, null); this.frames.delete(c.id);
            this.stats.fast--; this.stats.fallback++;
            return this.prepare(t);
          }));
          return;
        }
        const it = this.pool.items.get(c.id);
        if (!it) return;
        const el = it.el;
        const want = clamp(sourceTime(c, t), 0, Math.max(0, (mdur || el.duration) - 0.02)) + 0.0005;
        if (Math.abs(el.currentTime - want) > 0.001 || el.readyState < 2) {
          el.currentTime = want;
          waits.push(waitEvent(el, 'seeked', 5000));
        }
      });
    }
    if (waits.length) await Promise.all(waits);
  }
  dispose() {
    for (const id of [...new Set([...this.readers.keys(), ...this.pool.items.keys()])]) this.dropClip(id);
  }
}

/**
 * opts: { width, height, fps, bitrate, format:'mp4'|'webm', t0, t1, onProgress(p, info), signal, sink, alphaMode?:'color'|'matte' }
 * sink (tuỳ chọn): ghi thẳng xuống ổ đĩa theo luồng → RAM không phụ thuộc độ dài video
 */
export async function exportVideo(project, opts) {
  project = engineProject(project);
  const { fps, format } = opts;
  if (project.tracks.some((t) => t.clips.some((c) => c.bgremove?.enabled))) { // tách nền AI: nạp mô hình trước khi dựng khung
    opts.onProgress?.(0, 'Đang nạp mô hình tách nền…');
    const { loadSegmenter } = await import('../render/segment.js');
    await loadSegmenter().catch((e) => { throw new Error('Không nạp được mô hình tách nền AI: ' + (e.message || e)); });
  }
  const w = Math.round(opts.width / 2) * 2, h = Math.round(opts.height / 2) * 2;
  const t0 = opts.t0 ?? 0, t1 = opts.t1 ?? projectDuration(project);
  if (t1 - t0 <= 0) throw new Error('Dự án trống – chưa có gì để xuất');
  if (!('VideoEncoder' in window)) return exportRealtime(project, { ...opts, width: w, height: h, t0, t1 });

  let loudnessInfo = null;
  const tenBit = !!opts.tenBit && !opts.post;
  const vc = await pickVideoCodec(format, w, h, fps, opts.bitrate, opts.codec || (format === 'mp4' ? (tenBit ? 'hevc' : 'h264') : 'vp9'), opts.hardware !== false, true, tenBit);
  if (!vc) throw new Error(tenBit
    ? (format === 'mp4' ? 'Máy này không có bộ mã hoá 10-bit cho MP4 (HEVC Main10 / AV1 10-bit cần GPU hỗ trợ). Chọn WebM: VP9 10-bit chạy bằng CPU trên mọi máy.' : 'Trình duyệt không mã hoá được VP9 / AV1 10-bit.')
    : 'Trình duyệt không có bộ mã hoá video phù hợp cho định dạng này. Hãy thử WebM hoặc độ phân giải thấp hơn.');
  const ac = opts.audio === false ? null : await pickAudioCodec(format, opts.audioBitrate || 192000);

  const sink = opts.sink;
  const { Mp4Muxer, Mp4Target, Mp4Stream, WebmMuxer, WebmTarget, WebmStream } = await loadMuxers();
  const onData = (data, position) => sink.write(data, position);
  const target = sink
    ? (format === 'mp4' ? new Mp4Stream({ onData, chunked: true, chunkSize: 8 * 1048576 }) : new WebmStream({ onData, chunked: true, chunkSize: 8 * 1048576 }))
    : (format === 'mp4' ? new Mp4Target() : new WebmTarget());
  const muxer = format === 'mp4'
    ? new Mp4Muxer({ target, fastStart: sink ? false : 'in-memory', firstTimestampBehavior: 'offset',
        video: { codec: vc.mux, width: w, height: h, frameRate: fps },
        audio: ac ? { codec: ac.mux, numberOfChannels: 2, sampleRate: SR } : undefined })
    : new WebmMuxer({ target, firstTimestampBehavior: 'offset',
        video: { codec: vc.mux, width: w, height: h, frameRate: fps },
        audio: ac ? { codec: ac.mux, numberOfChannels: 2, sampleRate: SR } : undefined });

  let encErr = null;
  const venc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { encErr = e; } });
  venc.configure(vc.cfg);

  // ----- âm thanh: trộn & mã hoá từng đoạn 10s xen kẽ với hình → RAM ổn định với video dài -----
  const SEG = 10;
  const audioReaders = new Map();
  // chuẩn hoá độ to (LUFS): đo trước toàn bộ bản trộn (nhanh, RAM cố định) rồi nhân hệ số khi mã hoá
  let masterGain = 1;
  if (ac && opts.loudness != null) {
    const { measureProject, gainForTarget, fmtLufs } = await import('../tools/loudness.js');
    const m = await measureProject(project, { t0, t1, signal: opts.signal, onProgress: (k) => opts.onProgress?.(0, `Đang đo độ to (LUFS)… ${Math.round(k * 100)}%`) });
    masterGain = gainForTarget(m, opts.loudness);
    opts.onProgress?.(0, `Độ to gốc ${fmtLufs(m.integrated)} LUFS → mục tiêu ${opts.loudness} LUFS (${(20 * Math.log10(masterGain)).toFixed(1)} dB)`);
    loudnessInfo = { measured: m.integrated, truePeak: m.truePeak, target: opts.loudness, gainDb: 20 * Math.log10(masterGain) };
  }
  let aenc = null, audioDone = t0, sampleIdx = 0;
  if (ac) {
    aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { encErr = e; } });
    aenc.configure(ac.cfg);
  }
  const pumpAudio = async (upTo) => {
    while (aenc && audioDone < Math.min(upTo, t1) - 1e-6) {
      const a = audioDone, b = Math.min(t1, a + SEG);
      const buf = await mixAudio(project, a, b, { readers: audioReaders });
      for (const [id, rd] of audioReaders) { // đóng bộ đọc của clip đã qua
        const c = project.tracks.flatMap((t) => t.clips).find((x) => x.id === id);
        if (!c || clipEnd(c) <= b) { rd?.close(); audioReaders.delete(id); }
      }
      const len = Math.min(buf.length, Math.round((b - a) * SR));
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const N = 4096;
      for (let i = 0; i < len; i += N) {
        const n = Math.min(N, len - i);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
        if (masterGain !== 1) for (let j = 0; j < data.length; j++) data[j] = Math.max(-1, Math.min(1, data[j] * masterGain));
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((sampleIdx + i) / SR) * 1e6), data });
        aenc.encode(ad); ad.close();
      }
      sampleIdx += len;
      audioDone = b;
    }
  };

  // ----- hình ảnh -----
  const canvas = document.createElement('canvas');
  const comp = new Compositor(canvas, tenBit ? { hiPrec: true } : {}); comp.syncOnly = true;
  if (tenBit && !comp.hp) { comp.gl.getExtension('WEBGL_lose_context')?.loseContext(); throw new Error('GPU này không dựng được 16-bit (thiếu EXT_color_buffer_float) nên không xuất 10-bit được'); }
  if (opts.alphaMode) { comp.transparentBg = true; comp.alphaOut = opts.alphaMode; comp.keepFinal = tenBit; } // 'color' | 'matte': xuất có alpha (nền trong suốt) theo 2 lượt
  // renderWidth/renderHeight + post: dựng ở một cỡ rồi cho `post(canvas, i, t)` đổi thành ảnh cỡ w×h trước khi mã hoá (AI tăng độ phân giải, xoá vật thể…)
  comp.resize(opts.post ? Math.round((opts.renderWidth || w) / 2) * 2 : w, opts.post ? Math.round((opts.renderHeight || h) / 2) * 2 : h);
  const prov = new ExportProvider(project, { fastDecode: opts.fastDecode !== false });
  prov.deep = comp.hp; // nguồn 10/12-bit + HDR: YUV thô thẳng vào bộ đệm 16-bit
  const yuvBuf = tenBit ? new Uint16Array(w * h + 2 * (w >> 1) * (h >> 1)) : null;
  await document.fonts?.ready;
  await prov.preload(t0);
  const total = Math.max(1, Math.round((t1 - t0) * fps));
  const label = `${vc.name.toUpperCase()}${tenBit ? ' 10-bit' : ''} ${vc.gpu ? '(GPU)' : '(CPU)'}${ac ? ' + ' + ac.mux.toUpperCase().replace('A_', '') : ''}`;
  const tStart = performance.now();
  const prof = { audio: 0, decode: 0, render: 0, frame: 0, encodeWait: 0 }; // thời gian từng công đoạn (ms)
  try {
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      if (encErr) throw encErr;
      const t = t0 + i / fps;
      let q = performance.now();
      if (aenc && t + 1 > audioDone) await pumpAudio(t + SEG);
      prof.audio += performance.now() - q; q = performance.now();
      await prov.prepare(t);
      prof.decode += performance.now() - q; q = performance.now();
      comp.render(project, t, prov);
      prof.render += performance.now() - q; q = performance.now();
      const ts = { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) };
      const frame = tenBit ? new VideoFrame(comp.readYuv10(yuvBuf), { format: 'I420P10', codedWidth: w, codedHeight: h, colorSpace: COLOR_709, ...ts })
        : new VideoFrame(opts.post ? await opts.post(canvas, i, t) : canvas, ts);
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      prof.frame += performance.now() - q; q = performance.now();
      const room = encoderRoom(venc, 4);
      if (room) await room;
      prof.encodeWait += performance.now() - q;
      if (sink && i % 30 === 0) await sink.drain();
      if (i % 5 === 0) {
        const el = (performance.now() - tStart) / 1000;
        const eta = (el / (i + 1)) * (total - i - 1);
        const speed = (i + 1) / fps / Math.max(0.001, el);
        opts.onProgress?.((i + 1) / total, `Khung ${i + 1}/${total} · ${speed.toFixed(1)}× thời gian thực · còn ~${Math.ceil(eta)} giây · ${label}`);
      }
    }
    await pumpAudio(t1);
    if (aenc) { await aenc.flush(); aenc.close(); aenc = null; }
    await venc.flush();
    if (encErr) throw encErr;
    muxer.finalize();
    if (sink) await sink.close();
  } catch (e) {
    if (sink) await sink.abort();
    throw e;
  } finally {
    try { venc.close(); } catch {}
    try { aenc?.close(); } catch {}
    prov.dispose();
    for (const rd of audioReaders.values()) rd?.close();
    releaseAudio();
    comp.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const mime = format === 'mp4' ? 'video/mp4' : 'video/webm';
  const blob = sink ? null : new Blob([target.buffer], { type: mime });
  const secs = (performance.now() - tStart) / 1000;
  if (!opts.noRecord && !opts.post) { // số liệu lần xuất thật gần nhất → “Báo cáo hiệu năng” (không có nội dung dự án)
    const per = (ms) => Math.round((ms / total) * 100) / 100, clips = project.tracks.reduce((n, t) => n + t.clips.length, 0);
    import('../tools/benchmark.js').then((B) => B.recordExport({ width: w, height: h, fps, frames: total, seconds: Math.round(secs * 100) / 100, codec: label, tracks: project.tracks.length, clips,
      effects: project.tracks.reduce((n, t) => n + t.clips.reduce((k, c) => k + (c.effects?.length || 0), 0), 0), msPerFrame: { audio: per(prof.audio), decode: per(prof.decode), render: per(prof.render), frame: per(prof.frame), encodeWait: per(prof.encodeWait) } })).catch(() => {});
  }
  return { blob, sink, mime, codec: vc.cfg.codec, bitDepth: tenBit ? 10 : 8, deepFrames: prov.stats.deep || 0, audioCodec: ac?.cfg.codec, gpu: vc.gpu, codecName: vc.name, decode: prov.stats, prof, loudness: loudnessInfo, seconds: (performance.now() - tStart) / 1000 };
}

/** Dự phòng khi không có WebCodecs: ghi thời gian thực bằng MediaRecorder */
async function exportRealtime(project, opts) {
  project = engineProject(project);
  const { width: w, height: h, fps, t0, t1 } = opts;
  const canvas = document.createElement('canvas');
  const comp = new Compositor(canvas); comp.syncOnly = true;
  comp.resize(w, h);
  const prov = new ExportProvider(project);
  await prov.preload(t0);
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const actx = new AudioContext();
  const dest = actx.createMediaStreamDestination();
  const buf = await mixAudio(project, t0, t1);
  const src = actx.createBufferSource(); src.buffer = buf; src.connect(dest);
  stream.addTrack(dest.stream.getAudioTracks()[0]);
  const mime = ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: opts.bitrate });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  rec.start(500);
  const total = Math.round((t1 - t0) * fps);
  const startWall = performance.now();
  src.start();
  for (let i = 0; i < total; i++) {
    if (opts.signal?.aborted) break;
    const t = t0 + i / fps;
    await prov.prepare(t);
    comp.render(project, t, prov);
    track.requestFrame?.();
    const due = startWall + (i + 1) * (1000 / fps);
    const wait = due - performance.now();
    if (wait > 0) await sleep(wait);
    if (i % 5 === 0) opts.onProgress?.((i + 1) / total, `Ghi thời gian thực (trình duyệt không hỗ trợ WebCodecs) · ${i + 1}/${total}`);
  }
  rec.stop();
  await done;
  actx.close();
  prov.dispose();
  return { blob: new Blob(chunks, { type: mime || 'video/webm' }), codec: mime || 'webm' };
}

// ---------- Xuất ảnh động GIF / chuỗi ảnh PNG (.zip) ----------
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Ghi ZIP kiểu "store" (không nén – PNG vốn đã nén): trả về Blob */
export function zipStore(entries) {
  const parts = [], central = [];
  let offset = 0;
  const enc = new TextEncoder();
  const dt = new Date();
  const dosTime = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1);
  const dosDate = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
  for (const { name, data } of entries) {
    const nm = enc.encode(name);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + data.length;
  }
  const csize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/**
 * Xuất GIF hoặc chuỗi PNG: opts = { kind: 'gif' | 'png', width, height, fps, t0, t1, quality, signal, onProgress }
 * GIF: dựng ~12 khung mẫu để lập bảng màu chung, rồi dựng toàn bộ khung và mã hoá từng khung (bộ nhớ thấp).
 */
export async function exportImages(project, opts) {
  project = engineProject(project);
  const { kind, fps } = opts;
  if (project.tracks.some((t) => t.clips.some((c) => c.bgremove?.enabled))) {
    opts.onProgress?.(0, 'Đang nạp mô hình tách nền…');
    const { loadSegmenter } = await import('../render/segment.js');
    await loadSegmenter().catch((e) => { throw new Error('Không nạp được mô hình tách nền AI: ' + (e.message || e)); });
  }
  const w = Math.max(2, Math.round(opts.width)), h = Math.max(2, Math.round(opts.height));
  const t0 = opts.t0 ?? 0, t1 = opts.t1 ?? projectDuration(project);
  if (t1 - t0 <= 0) throw new Error('Dự án trống – chưa có gì để xuất');
  const total = Math.max(1, Math.round((t1 - t0) * fps));
  if (kind === 'gif' && total > 1500) throw new Error(`GIF quá dài (${total} khung). Hãy rút ngắn, giảm khung hình/giây hoặc dùng vùng In/Out`);
  const canvas = document.createElement('canvas');
  const comp = new Compositor(canvas); comp.syncOnly = true;
  comp.resize(w, h);
  const prov = new ExportProvider(project, { fastDecode: opts.fastDecode !== false });
  await document.fonts?.ready;
  await prov.preload(t0);
  const rd = new OffscreenCanvas(w, h);
  const g = rd.getContext('2d', { willReadFrequently: true });
  const grab = async (i, read = true) => {
    if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
    const t = t0 + i / fps;
    await prov.prepare(t);
    comp.render(project, t, prov);
    g.drawImage(canvas, 0, 0);
    return read ? g.getImageData(0, 0, w, h).data : null;
  };
  const tStart = performance.now();
  try {
    if (kind === 'gif') {
      const { GifEncoder, buildPalette } = await import('../tools/gif.js');
      const nS = Math.min(total, 12);
      const sample = [];
      for (let s = 0; s < nS; s++) {
        const d = await grab(Math.floor((s * total) / nS));
        const step = Math.max(1, Math.floor((w * h) / 12000)); // ~12 nghìn điểm mỗi khung mẫu
        for (let p = 0; p < w * h; p += step) sample.push(d[p * 4], d[p * 4 + 1], d[p * 4 + 2], 255);
        opts.onProgress?.(0.05 * ((s + 1) / nS), `Lập bảng màu… ${s + 1}/${nS}`);
      }
      const q = opts.quality || 'high';
      const pal = buildPalette(Uint8ClampedArray.from(sample), q === 'low' ? 64 : q === 'medium' ? 128 : 255);
      const enc = new GifEncoder(w, h, pal, { loop: 0, dither: q === 'low' ? 0 : q === 'medium' ? 0.4 : 0.7 });
      for (let i = 0; i < total; i++) {
        enc.addFrame(await grab(i), 100 / fps);
        if (i % 3 === 0) {
          const el = (performance.now() - tStart) / 1000;
          opts.onProgress?.(0.05 + 0.95 * ((i + 1) / total), `Khung ${i + 1}/${total} · còn ~${Math.ceil((el / (i + 1)) * (total - i - 1))} giây`);
        }
      }
      return { blob: enc.finish(), mime: 'image/gif', ext: 'gif', frames: total, seconds: (performance.now() - tStart) / 1000 };
    }
    // PNG
    const entries = [];
    const pad = String(total).length < 4 ? 4 : String(total).length;
    for (let i = 0; i < total; i++) {
      await grab(i, false);
      const blob = await rd.convertToBlob({ type: 'image/png' });
      entries.push({ name: `frame_${String(i + 1).padStart(pad, '0')}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      if (i % 3 === 0) opts.onProgress?.((i + 1) / total, `Khung ${i + 1}/${total}`);
    }
    return { blob: zipStore(entries), mime: 'application/zip', ext: 'zip', frames: total, seconds: (performance.now() - tStart) / 1000 };
  } finally {
    prov.dispose();
    releaseAudio();
    comp.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
