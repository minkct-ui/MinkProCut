// Xuất video: dựng từng khung chính xác + WebCodecs + mux MP4/WebM (không watermark)
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target, StreamTarget as Mp4Stream } from '../../vendor/mp4-muxer/mp4-muxer.mjs';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget, StreamTarget as WebmStream } from '../../vendor/webm-muxer/webm-muxer.mjs';
import { Compositor, clipWindow } from '../render/compositor.js';
import { MediaPool } from './playback.js';
import { ensureAudio, releaseAudio } from '../media/library.js';
import { sourceTime, clipGainAt, duckFactor, voiceIntervals, clipEnd, projectDuration } from '../core/model.js';
import { clamp, waitEvent, sleep } from '../core/util.js';

const SR = 48000;

/** Trộn toàn bộ âm thanh của dự án (offline, chính xác từng mẫu) */
export async function mixAudio(project, t0, t1) {
  const len = Math.max(1, Math.ceil((t1 - t0) * SR));
  const ctx = new OfflineAudioContext(2, len, SR);
  const voice = voiceIntervals(project);
  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'audio' && clip.type !== 'video') continue;
      if (clip.muted || clipEnd(clip) <= t0 || clip.start >= t1) continue;
      const buf = await ensureAudio(clip.mediaId);
      if (!buf) continue;
      const cs = Math.max(clip.start, t0), ce = Math.min(clipEnd(clip), t1);
      const dur = ce - cs;
      if (dur <= 0.001) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = clip.speed || 1;
      const gain = ctx.createGain();
      src.connect(gain).connect(ctx.destination);
      const n = Math.max(2, Math.ceil(dur * 100));
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = cs + (i / (n - 1)) * dur;
        let g = clipGainAt(clip, Math.min(t, clipEnd(clip) - 1e-4));
        if (clip.role === 'music') g *= duckFactor(project, t, voice);
        curve[i] = g;
      }
      gain.gain.setValueCurveAtTime(curve, cs - t0, dur);
      const off = sourceTime(clip, cs);
      if (off >= buf.duration) continue;
      src.start(cs - t0, off, dur * (clip.speed || 1));
    }
  }
  return ctx.startRendering();
}

async function pickVideoCodec(format, w, h, fps, bitrate) {
  const cands = format === 'mp4'
    ? [['avc1.640033', 'avc'], ['avc1.4d0033', 'avc'], ['vp09.00.51.08', 'vp9'], ['av01.0.12M.08', 'av1']]
    : [['vp09.00.51.08', 'V_VP9'], ['vp8', 'V_VP8'], ['av01.0.12M.08', 'V_AV1']];
  for (const [codec, mux] of cands) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: fps, latencyMode: 'quality' };
    if (codec.startsWith('avc')) cfg.avc = { format: 'avc' };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported) return { cfg, mux }; } catch {}
  }
  return null;
}

async function pickAudioCodec(format) {
  const cands = format === 'mp4' ? [['mp4a.40.2', 'aac'], ['opus', 'opus']] : [['opus', 'A_OPUS']];
  for (const [codec, mux] of cands) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 2, bitrate: 192000 };
    try { const r = await AudioEncoder.isConfigSupported(cfg); if (r.supported) return { cfg, mux }; } catch {}
  }
  return null;
}

/** Nhà cung cấp nguồn video riêng cho xuất file (tua chính xác từng khung) */
class ExportProvider {
  constructor(project) { this.project = project; this.pool = new MediaPool({ muted: true }); }
  videoFor(clip) { return this.pool.items.get(clip.id)?.el; }
  /** Chuẩn bị các clip video quanh thời điểm t (nạp trước 2s, giải phóng clip đã qua) */
  async load(t) {
    const waits = [];
    for (const track of this.project.tracks) {
      if (track.kind !== 'visual') continue;
      track.clips.forEach((c, i) => {
        if (c.type !== 'video') return;
        const [s, e] = clipWindow(track, i);
        if (t > e + 0.25) { if (this.pool.items.has(c.id)) this.pool.drop(c.id); return; }
        if (t < s - 2) return;
        const it = this.pool.get(c);
        if (!it) return;
        it.used = performance.now();
        if (it.el.readyState < 2) waits.push(waitEvent(it.el, 'loadeddata', 15000));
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
        const it = this.pool.items.get(c.id);
        if (!it) return;
        const el = it.el;
        const mdur = p.media[c.mediaId]?.duration || el.duration;
        const want = clamp(sourceTime(c, t), 0, Math.max(0, mdur - 0.02)) + 0.0005;
        if (Math.abs(el.currentTime - want) > 0.001 || el.readyState < 2) {
          el.currentTime = want;
          waits.push(waitEvent(el, 'seeked', 5000));
        }
      });
    }
    if (waits.length) await Promise.all(waits);
  }
  dispose() { for (const id of [...this.pool.items.keys()]) this.pool.drop(id); }
}

/**
 * opts: { width, height, fps, bitrate, format:'mp4'|'webm', t0, t1, onProgress(p, info), signal, sink }
 * sink (tuỳ chọn): ghi thẳng xuống ổ đĩa theo luồng → RAM không phụ thuộc độ dài video
 */
export async function exportVideo(project, opts) {
  const { fps, format } = opts;
  const w = Math.round(opts.width / 2) * 2, h = Math.round(opts.height / 2) * 2;
  const t0 = opts.t0 ?? 0, t1 = opts.t1 ?? projectDuration(project);
  if (t1 - t0 <= 0) throw new Error('Dự án trống – chưa có gì để xuất');
  if (!('VideoEncoder' in window)) return exportRealtime(project, { ...opts, width: w, height: h, t0, t1 });

  const vc = await pickVideoCodec(format, w, h, fps, opts.bitrate);
  if (!vc) throw new Error('Trình duyệt không có bộ mã hoá video phù hợp cho định dạng này. Hãy thử WebM hoặc độ phân giải thấp hơn.');
  const ac = opts.audio === false ? null : await pickAudioCodec(format);

  const sink = opts.sink;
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
  let aenc = null, audioDone = t0, sampleIdx = 0;
  if (ac) {
    aenc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { encErr = e; } });
    aenc.configure(ac.cfg);
  }
  const pumpAudio = async (upTo) => {
    while (aenc && audioDone < Math.min(upTo, t1) - 1e-6) {
      const a = audioDone, b = Math.min(t1, a + SEG);
      const buf = await mixAudio(project, a, b);
      const len = Math.min(buf.length, Math.round((b - a) * SR));
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const N = 4096;
      for (let i = 0; i < len; i += N) {
        const n = Math.min(N, len - i);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(((sampleIdx + i) / SR) * 1e6), data });
        aenc.encode(ad); ad.close();
      }
      sampleIdx += len;
      audioDone = b;
    }
  };

  // ----- hình ảnh -----
  const canvas = document.createElement('canvas');
  const comp = new Compositor(canvas);
  comp.resize(w, h);
  const prov = new ExportProvider(project);
  await document.fonts?.ready;
  await prov.preload(t0);
  const total = Math.max(1, Math.round((t1 - t0) * fps));
  const tStart = performance.now();
  try {
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Đã huỷ', 'AbortError');
      if (encErr) throw encErr;
      const t = t0 + i / fps;
      if (aenc && t + 1 > audioDone) await pumpAudio(t + SEG);
      await prov.prepare(t);
      comp.render(project, t, prov);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (venc.encodeQueueSize > 6) await sleep(4);
      if (sink && i % 30 === 0) await sink.drain();
      if (i % 5 === 0) {
        const el = (performance.now() - tStart) / 1000;
        const eta = (el / (i + 1)) * (total - i - 1);
        opts.onProgress?.((i + 1) / total, `Khung ${i + 1}/${total} · còn ~${Math.ceil(eta)} giây · ${vc.cfg.codec}${ac ? ' + ' + ac.cfg.codec : ''}`);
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
    releaseAudio();
    comp.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  const mime = format === 'mp4' ? 'video/mp4' : 'video/webm';
  const blob = sink ? null : new Blob([target.buffer], { type: mime });
  return { blob, sink, mime, codec: vc.cfg.codec, audioCodec: ac?.cfg.codec };
}

/** Dự phòng khi không có WebCodecs: ghi thời gian thực bằng MediaRecorder */
async function exportRealtime(project, opts) {
  const { width: w, height: h, fps, t0, t1 } = opts;
  const canvas = document.createElement('canvas');
  const comp = new Compositor(canvas);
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
