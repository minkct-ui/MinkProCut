// Phát lại xem trước: đồng bộ video/audio với đồng hồ timeline, định tuyến âm thanh qua WebAudio
import { hasAudioFx, buildAudioFx, applyAudioFx } from './audiofx.js';
import { state, bus, setTime } from '../core/store.js';
import { engineProject, projectDuration, sourceTime, rateAt, clipGainAt, duckFactor, voiceIntervals, clipEnd } from '../core/model.js';
import { runtime } from '../media/library.js';
import { clipWindow } from '../render/compositor.js';
import { clamp } from '../core/util.js';
import { ensureAudio } from '../media/library.js';
import { reversedBuffer } from '../media/reverse.js';
import { onSegState } from '../render/segment.js';
import { StillInterp } from '../tools/interp_still.js';
import { previewFpsCap, noteFrame, perf } from '../core/perf.js';

// Số phần tử video/audio giải mã tối đa giữ cùng lúc (mỗi phần tử giữ bộ giải mã + bộ đệm khung)
const MAX_LIVE = () => (perf.eco ? 6 : 12);

export class MediaPool {
  constructor(opts = {}) {
    this.items = new Map(); // clipId -> {el, mediaId, gain, src}
    this.audio = opts.audio || null; // { ctx, master }
    this.muted = !!opts.muted;
    this.onSeeked = opts.onSeeked;
    this.original = !!opts.original; // true: luôn dùng file gốc (khi xuất)
  }
  /** URL nguồn: bản nháp proxy khi xem trước (nếu có và đang bật), file gốc khi xuất */
  urlFor(rt) { return (!this.original && perf.useProxy !== false && rt.proxyUrl) || rt.url; }
  get(clip) {
    let it = this.items.get(clip.id);
    const rt = runtime.get(clip.mediaId);
    if (it && it.mediaId === clip.mediaId && rt && it.url === this.urlFor(rt)) return it;
    if (it) this.drop(clip.id);
    const meta = state.project.media[clip.mediaId];
    if (!rt || !meta) return null;
    const el = document.createElement(meta.type === 'video' ? 'video' : 'audio');
    el.preload = 'auto';
    el.playsInline = true;
    el.crossOrigin = 'anonymous';
    const url = this.urlFor(rt);
    el.src = url;
    el.muted = this.muted;
    if ('preservesPitch' in el) el.preservesPitch = true;
    if (this.onSeeked) el.addEventListener('seeked', this.onSeeked);
    if (meta.type === 'video') el.addEventListener('loadeddata', () => this.onSeeked?.());
    it = { el, mediaId: clip.mediaId, url, used: performance.now() };
    this.items.set(clip.id, it);
    this.connect(it);
    this.evict(clip.id);
    return it;
  }
  connect(it) {
    if (!this.audio || it.gain || this.muted) return;
    try {
      const { ctx, master } = this.audio;
      it.src = ctx.createMediaElementSource(it.el);
      it.gain = ctx.createGain();
      it.gain.gain.value = 0;
      it.src.connect(it.gain).connect(master);
    } catch (e) { console.warn('audio route', e); }
  }
  setAudio(audio) { this.audio = audio; for (const it of this.items.values()) this.connect(it); }
  drop(id) {
    const it = this.items.get(id);
    if (!it) return;
    it.el.pause(); it.el.removeAttribute('src'); it.el.load();
    try { it.src?.disconnect(); it.gain?.disconnect(); it.fx?.out.disconnect(); } catch {}
    this.items.delete(id);
  }
  prune(project) {
    const live = new Set();
    for (const t of engineProject(project).tracks) for (const c of t.clips) live.add(c.id);
    for (const id of [...this.items.keys()]) if (!live.has(id)) this.drop(id);
  }
  /** Giữ số phần tử media trong giới hạn: bỏ phần tử lâu không dùng nhất */
  evict(keep) {
    if (this.items.size <= MAX_LIVE()) return;
    const order = [...this.items.entries()].filter(([id]) => id !== keep).sort((a, b) => a[1].used - b[1].used);
    for (const [id] of order) { if (this.items.size <= MAX_LIVE()) break; this.drop(id); }
  }
  pauseAll() { for (const it of this.items.values()) if (!it.el.paused) it.el.pause(); }
}

class Player {
  init(compositor) {
    this.comp = compositor;
    this.pool = new MediaPool({ onSeeked: () => this.requestRender() });
    this.still = new StillInterp(() => this.requestRender());
    // Làm mượt slow-motion khi xem trước: lúc tạm dừng / tua dùng khung kế tiếp THẬT (giống xuất file, kể cả clip phát ngược); lúc đang phát xuôi compositor tự trộn khung trước–hiện tại
    this.provider = { get project() { return state.project; }, videoFor: (clip) => this.pool.get(clip)?.el,
      frameNext: (clip) => { if (state.playing || !clip.interp || clip.interp === 'off' || clip.type !== 'video') return undefined; const r = this.still.get(clip, sourceTime(clip, state.time)); return r === undefined ? { pending: true } : r || { none: true }; } };
    this.pending = false;
    this.lastScopes = 0;
    this.rev = new Map(); // clipId → nguồn âm thanh phát ngược {src, gain, endT, tStart}
    bus.on('project', () => {
      this.pool.prune(state.project);
      { const ids = new Set(); for (const t of engineProject(state.project).tracks) for (const c of t.clips) ids.add(c.id); this.still.prune(ids); }
      const live = new Set();
      for (const t of engineProject(state.project).tracks) for (const c of t.clips) if (c.reverse) live.add(c.id);
      for (const id of [...this.rev.keys()]) if (!live.has(id)) this.stopRev(id);
      this.requestRender();
    });
    onSegState(() => this.requestRender()); // mô hình tách nền vừa tải xong → dựng lại khung
    bus.on('proxy', () => this.requestRender()); // get() tự đổi sang proxy/gốc khi URL thay đổi
    bus.on('perf', () => this.requestRender());
    bus.on('time', () => { if (!state.playing) this.requestRender(); });
    this.requestRender();
  }

  ensureAudio() {
    if (this.audio) { if (this.audio.ctx.state === 'suspended') this.audio.ctx.resume(); return this.audio; }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const master = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(analyser).connect(ctx.destination);
    this.audio = { ctx, master, analyser, buf: new Float32Array(1024) };
    this.pool.setAudio(this.audio);
    return this.audio;
  }

  play() {
    if (state.playing) return;
    this.ensureAudio();
    const dur = projectDuration(state.project);
    if (dur <= 0) return;
    const out = state.project.outPoint;
    if (state.time >= (out ?? dur) - 0.01) setTime(state.project.inPoint ?? 0);
    state.playing = true;
    this.startedAt = state.time; // để nút Dừng quay về đúng chỗ bắt đầu phát
    this.t0 = state.time;
    this.n0 = performance.now();
    bus.emit('playstate');
    this.loop();
  }

  pause() {
    if (!state.playing) return;
    state.playing = false;
    this.pool.pauseAll();
    for (const id of [...this.rev.keys()]) this.stopRev(id);
    bus.emit('playstate');
    this.requestRender();
  }

  toggle() { state.playing ? this.pause() : this.play(); }

  /** Dừng như đầu băng: đang phát → dừng và quay về chỗ bắt đầu phát; đã dừng → về đầu (hoặc điểm In) */
  stop() {
    const back = state.playing ? (this.startedAt ?? 0) : (state.project.inPoint ?? 0);
    this.pause();
    this.seek(back);
  }

  seek(t) {
    const was = state.playing;
    setTime(clamp(t, 0, Math.max(projectDuration(state.project), 0)));
    if (was) { this.t0 = state.time; this.n0 = performance.now(); }
  }

  requestRender() {
    if (this.pending || state.playing) return;
    this.pending = true;
    requestAnimationFrame(() => { this.pending = false; this.frame(); });
  }

  loop() {
    if (!state.playing) return;
    const now = performance.now();
    let t = this.t0 + (now - this.n0) / 1000;
    const p = state.project;
    const end = p.outPoint ?? projectDuration(p);
    if (t >= end) {
      if (state.loop) { t = p.inPoint ?? 0; this.t0 = t; this.n0 = now; }
      else { setTime(end); this.pause(); return; }
    }
    // giới hạn khung/giây xem trước: màn 120–165Hz không phải dựng gấp 4–5 lần
    const minGap = 1000 / previewFpsCap(p.fps) - 1.5;
    if (now - (this.lastFrameAt || 0) >= minGap) {
      this.lastFrameAt = now;
      state.time = t;
      bus.emit('time');
      this.frame();
    }
    requestAnimationFrame(() => this.loop());
  }

  /** Đồng bộ các phần tử media với thời gian t */
  sync(t) {
    const p = engineProject(state.project);
    const playing = state.playing;
    const voice = voiceIntervals(p);
    const actx = this.audio?.ctx;
    for (const track of p.tracks) {
      track.clips.forEach((clip, idx) => {
        if (clip.type !== 'video' && clip.type !== 'audio') return;
        const visual = track.kind === 'visual' && !track.hidden;
        const [ws, we] = track.kind === 'visual' ? clipWindow(track, idx) : [clip.start, clipEnd(clip)];
        const pre = playing ? 1.5 : 0;
        const inRange = t >= ws - pre && t < we;
        const it = this.pool.items.get(clip.id) || (inRange ? this.pool.get(clip) : null);
        if (!it) return;
        const el = it.el;
        const meta = p.media[clip.mediaId];
        if (!inRange) {
          this.stopRev(clip.id);
          if (!el.paused) el.pause();
          if (it.gain) it.gain.gain.value = 0;
          // ở xa đầu phát → trả bộ giải mã cho hệ thống
          if (t > we + 3 || t < ws - 6) this.pool.drop(clip.id);
          return;
        }
        it.used = performance.now();
        const mdur = meta?.duration || el.duration || 0;
        const desired = clamp(sourceTime(clip, Math.max(t, ws)), 0, Math.max(0, mdur - 0.03));
        if (t < ws) { // chuẩn bị trước
          if (!el.seeking && Math.abs(el.currentTime - desired) > 0.05) el.currentTime = desired;
          if (!el.paused) el.pause();
          return;
        }
        const needAudio = track.kind === 'audio' || clip.type === 'video';
        if (!visual && track.kind === 'visual' && !needAudio) return;
        const rate = clamp(rateAt(clip, t), 0.0625, 16); // đường cong tốc độ: đổi tốc độ phát theo từng khung
        if (clip.reverse) { // <video> không phát lùi được: tua đến đúng khung ở mỗi lần dựng, âm thanh phát từ bản đảo
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - desired) > 0.5 / p.fps && !el.seeking) el.currentTime = desired;
          this.syncRev(clip, t, desired, rate, playing && needAudio && (it.gain ? true : !!this.audio) && !track.muted && !clip.muted && meta?.hasAudio !== false,
            () => { let g = clipGainAt(clip, clamp(t, clip.start, clipEnd(clip) - 1e-3)); if (t < clip.start || t >= clipEnd(clip)) g = 0; if (clip.role === 'music') g *= duckFactor(p, t, voice); return g; });
          return;
        }
        this.stopRev(clip.id);
        if (Math.abs(el.playbackRate - rate) > rate * 0.02) el.playbackRate = rate;
        if (playing) {
          if (el.paused) { el.currentTime = desired; el.play().catch(() => {}); }
          else if (Math.abs(el.currentTime - desired) > 0.3 * rate) el.currentTime = desired;
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - desired) > 0.5 / p.fps && !el.seeking) el.currentTime = desired;
        }
        if (it.gain && actx) {
          let g = track.muted ? 0 : clipGainAt(clip, clamp(t, clip.start, clipEnd(clip) - 1e-3));
          if (t < clip.start || t >= clipEnd(clip)) g = 0; // phần chồng chuyển cảnh: không phát tiếng
          if (clip.role === 'music') g *= duckFactor(p, t, voice);
          it.gain.gain.setTargetAtTime(playing ? g : 0, actx.currentTime, 0.015);
          this.routeFx(it, clip);
        }
      });
    }
  }

  /** Nối / gỡ chuỗi EQ–nén của clip tuỳ theo clip có bật chỉnh âm hay không (holder có .gain và .fx) */
  routeFx(holder, clip) {
    const a = this.audio;
    if (!a || !holder.gain) return;
    const want = hasAudioFx(clip);
    try {
      if (want && !holder.fx) {
        holder.fx = buildAudioFx(a.ctx);
        holder.gain.disconnect(); holder.gain.connect(holder.fx.in); holder.fx.out.connect(a.master);
      } else if (!want && holder.fx) {
        holder.gain.disconnect(); holder.fx.out.disconnect(); holder.fx = null; holder.gain.connect(a.master);
      }
      if (holder.fx) applyAudioFx(holder.fx, clip);
    } catch (e) { console.warn('audio fx', e); }
  }

  stopRev(id) {
    const r = this.rev?.get(id);
    if (!r) return;
    try { r.src.stop(); r.src.disconnect(); r.gain.disconnect(); r.fx?.out.disconnect(); } catch {}
    this.rev.delete(id);
  }

  /** Âm thanh của clip phát ngược: phát bản đảo của AudioBuffer, định vị lại khi nhảy đầu phát */
  syncRev(clip, t, desired, rate, active, gainFn) {
    const ctx = this.audio?.ctx;
    if (!active || !ctx) { this.stopRev(clip.id); return; }
    const rt = runtime.get(clip.mediaId);
    const buf = rt?.audioBuffer;
    if (!buf) { // chưa giải mã → giải mã nền rồi lần sau mới có tiếng
      if (!rt || rt.revDecoding) return;
      rt.revDecoding = true;
      ensureAudio(clip.mediaId).finally(() => { rt.revDecoding = false; });
      return;
    }
    let r = this.rev.get(clip.id);
    // đầu phát lệch khỏi vị trí dự kiến (tua / vòng lặp) → bắt đầu lại
    if (r && Math.abs(r.srcAt - (t - r.tAt) * r.rate - desired) > 0.25) { this.stopRev(clip.id); r = null; }
    if (!r) {
      const rb = reversedBuffer(buf);
      const src = ctx.createBufferSource();
      src.buffer = rb;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.audio.master);
      const off = clamp(rb.duration - desired, 0, Math.max(0, rb.duration - 0.01));
      src.start(0, off);
      r = { src, gain, rate, srcAt: desired, tAt: t };
      this.rev.set(clip.id, r);
    } else if (Math.abs(r.rate - rate) > rate * 0.02) { // đổi tốc độ giữa chừng: cập nhật điểm gốc
      r.srcAt = r.srcAt - (t - r.tAt) * r.rate; r.tAt = t; r.rate = rate;
      r.src.playbackRate.value = rate;
    }
    r.gain.gain.setTargetAtTime(gainFn(), ctx.currentTime, 0.015);
    this.routeFx(r, clip);
  }

  frame() {
    if (!this.comp) return;
    const t = state.time;
    this.sync(t);
    const r0 = performance.now();
    try { this.comp.render(state.project, t, this.provider); }
    catch (e) { console.error(e); }
    noteFrame(performance.now() - r0);
    bus.emit('rendered');
    if (this.audio && state.playing) {
      const a = this.audio;
      a.analyser.getFloatTimeDomainData(a.buf);
      let pk = 0;
      for (let i = 0; i < a.buf.length; i++) pk = Math.max(pk, Math.abs(a.buf[i]));
      bus.emit('meter', pk);
    }
  }
}

export const player = new Player();
