// Bộ dựng khung hình bằng WebGL2: ghép lớp, hiệu ứng, chuyển cảnh, chế độ hoà trộn
import { traceMask, maskPointsAt } from '../core/maskpath.js';
import { Program, FBO, VERT_QUAD, VERT_FULL, createTexture, quadMatrix } from './gl.js';
import {
  LAYER_FS, COPY_FS, STRAIGHT_FS, MATTE_FS, INTERP_FS, BLUR_FS, LUT_FS, GRADE_FS, NODE_FS, MIXER_FS, NODE_LIN_FS, MIXER_LIN_FS, TO_LINEAR_FS, FROM_LINEAR_FS, YUV10_Y_FS, YUV10_C_FS, BLEND_FS, BLEND_INDEX, EFFECTS, TRANSITIONS,
  buildEffectSource, effectUniforms, gradeUniforms, buildTransitionSource, transitionUniforms,
} from './shaders.js';
import { rasterizeText } from './text.js';
import { segment, loadSegmenter, segmenterReady, SEG } from './segment.js';
import { runtime } from '../media/library.js';
import { propValue, animModifiers, clipEnd, fxResolve, engineProject, evalKeys } from '../core/model.js';
import { hexToRgb, clamp } from '../core/util.js';
import { compileGraph } from '../core/nodes.js';
import { hdrParams, hdrKey, sharedConverter, YuvToRgb, copyRaw, hdrSupported } from './hdr.js';
import { prefs as prefsRef } from '../core/prefs.js';
import { perf as perfRef } from '../core/perf.js';

/** Khoảng thời gian clip cần hiển thị (gồm phần chồng lấn chuyển cảnh) */
export function clipWindow(track, idx) {
  const c = track.clips[idx];
  let s = c.start, e = clipEnd(c);
  const tr = c.transitionIn;
  const prev = track.clips[idx - 1];
  const prevAdj = prev && Math.abs(clipEnd(prev) - c.start) < 0.05;
  if (tr && tr.type !== 'none' && prevAdj) s -= Math.min(tr.duration, c.duration, prev.duration) / 2;
  const next = track.clips[idx + 1];
  if (next && next.transitionIn?.type !== 'none' && Math.abs(next.start - e) < 0.05) e += Math.min(next.transitionIn.duration, next.duration, c.duration) / 2;
  return [s, e];
}

/** Xác định nội dung track tại t: một clip, hoặc chuyển cảnh giữa hai clip */
export function trackItemAt(track, t) {
  const cl = track.clips;
  for (let i = 0; i < cl.length; i++) {
    const c = cl[i];
    const tr = c.transitionIn;
    if (!tr || tr.type === 'none') continue;
    const prev = cl[i - 1];
    const adj = prev && Math.abs(clipEnd(prev) - c.start) < 0.05;
    if (adj) {
      const d = Math.min(tr.duration, c.duration, prev.duration);
      if (t >= c.start - d / 2 && t < c.start + d / 2) return { from: prev, to: c, p: (t - (c.start - d / 2)) / d, type: tr.type, params: tr.params };
    } else {
      const d = Math.min(tr.duration, c.duration);
      if (t >= c.start && t < c.start + d) return { from: null, to: c, p: (t - c.start) / d, type: tr.type, params: tr.params };
    }
  }
  for (const c of cl) if (t >= c.start && t < clipEnd(c)) return { clip: c };
  return null;
}

export class Compositor {
  /** opts.hiPrec: true / false = ép độ chính xác; bỏ trống = theo cài đặt (prefs.renderPrecision) và chế độ tiết kiệm */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.hpOpt = opts.hiPrec;
    const gl = canvas.getContext('webgl2', { alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw new Error('Trình duyệt không hỗ trợ WebGL2');
    this.gl = gl;
    this.progs = new Map();
    this.errors = new Map();
    this.textures = new Map();
    this.pool = [];
    this.geoms = new Map();
    this.rw = 0; this.rh = 0;
    this.frameNo = 0;
    this.lost = false;
    // Mất ngữ cảnh GPU (driver reset, máy ngủ…): dựng lại tài nguyên thay vì treo
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.initGL(); this.onRestored?.(); });
    this.initGL();
  }

  /** Tạo (hoặc tạo lại sau khi mất ngữ cảnh) toàn bộ tài nguyên GPU */
  initGL() {
    const gl = this.gl;
    // RGBA16F làm đích dựng được khi có EXT_color_buffer_float (hầu hết GPU / WebView2); không có thì vẫn 8-bit như cũ
    this.hpOK = !!gl.getExtension('EXT_color_buffer_float');
    this.hp = false; this.syncPrecision();
    this.progs.clear(); this.errors.clear(); this.textures.clear(); this.pool = [];
    this.accum = null; this.small = null;
    const rw = this.rw, rh = this.rh;
    this.rw = 0; this.rh = 0;
    if (rw) this.resize(rw, rh);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  resize(rw, rh) {
    rw = Math.max(2, Math.round(rw)); rh = Math.max(2, Math.round(rh));
    if (rw === this.rw && rh === this.rh) return;
    this.rw = rw; this.rh = rh;
    this.canvas.width = rw; this.canvas.height = rh;
    for (const f of this.pool) f.dispose();
    this.pool = [];
    this.accum?.dispose();
    this.accum = null;
  }

  acquire() { return this.pool.pop() || new FBO(this.gl, this.rw, this.rh, this.hp); }
  release(f) { if (f && f.w === this.rw && f.h === this.rh && f.hp === this.hp) this.pool.push(f); else f?.dispose(); }

  /**
   * Bật / tắt đường dựng 16-bit float. Bộ đệm trung gian (pool, accum) là RGBA16F; mọi shader được bọc để kẹp đầu ra về 0…1
   * (nhìn y hệt 8-bit, chỉ mịn hơn: không bể dải sau nhiều lượt chỉnh màu / mờ / hoà trộn). Riêng các lượt "raw:" (chỉnh màu
   * tuyến tính) giữ giá trị > 1. Đổi chế độ → bỏ bộ đệm + shader đã biên dịch.
   */
  syncPrecision() {
    const want = this.hpOK && (this.hpOpt ?? (prefsRef.renderPrecision !== '8' && !perfRef.eco));
    if (want === this.hp) return;
    this.hp = want;
    for (const f of this.pool) f.dispose();
    this.pool = []; this.accum?.dispose(); this.accum = null;
    for (const p of this.progs.values()) p?.dispose();
    this.progs.clear(); this.errors.clear();
  }

  prog(key, fsFn, vs = VERT_FULL) {
    if (this.progs.has(key)) return this.progs.get(key);
    let p = null;
    try { p = new Program(this.gl, vs, this.hp && !key.startsWith('raw:') ? clampWrap(fsFn()) : fsFn()); this.errors.delete(key); }
    catch (e) { this.errors.set(key, String(e.message || e)); console.warn('Shader', key, e.message); }
    this.progs.set(key, p);
    return p;
  }

  dropProgram(key) { const p = this.progs.get(key); p?.dispose(); this.progs.delete(key); this.errors.delete(key); }

  // ---------- texture nguồn ----------
  sourceTexture(clip, t, provider, rsText, reveal) {
    const gl = this.gl;
    let key, el, w, h, need = false, stamp;
    if (clip.type === 'compound') return this.compoundTexture(clip, t, provider);
    if (clip.type === 'text') {
      const local = clamp(t - clip.start, 0, clip.duration);
      const r = rasterizeText(clip, local, rsText, provider.project.width, reveal);
      key = 't:' + clip.id; el = r.canvas; w = r.w; h = r.h; stamp = r.key;
    } else if (clip.type === 'image') {
      const rt = runtime.get(clip.mediaId);
      const src = rt?.img;
      if (!src || src.complete === false) return null;
      key = 'm:' + clip.mediaId; el = src; w = el.naturalWidth || el.width; h = el.naturalHeight || el.height; stamp = 1;
      if (rt.frames) { // ảnh động: chọn khung theo thời gian của clip, lặp lại
        const lt = (((t - clip.start) % rt.animDur) + rt.animDur) % rt.animDur;
        let i = 0;
        for (let lo = 0, hi = rt.frames.length - 1; lo <= hi;) { const mid = (lo + hi) >> 1; if (rt.frames[mid].t0 <= lt) { i = mid; lo = mid + 1; } else hi = mid - 1; }
        el = rt.frames[i].bmp; w = el.width; h = el.height; stamp = 'a' + i;
      }
    } else if (clip.type === 'video') {
      key = 'v:' + clip.id;
      const vf = provider.frameFor?.(clip); // VideoFrame từ bộ giải mã tuần tự (khi xuất file)
      if (vf?.yuv) return this.yuvTexture(clip, key, vf, provider); // YUV thô 10/12-bit hoặc HDR → RGBA16F ngay trên GPU này
      if (vf?.data) { // điểm ảnh RGBA đã chép sẵn (xuất file)
        let tx = this.textures.get(key);
        if (!tx) { tx = { tex: createTexture(gl), stamp: null, w: 0, h: 0 }; this.textures.set(key, tx); }
        tx.used = this.frameNo;
        if (tx.stamp !== 'r' + vf.stamp) {
          gl.bindTexture(gl.TEXTURE_2D, tx.tex);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, vf.w, vf.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, vf.data);
          tx.stamp = 'r' + vf.stamp;
        }
        tx.w = vf.w; tx.h = vf.h; tx.src = null; tx.rgba = vf;
        return this.interpTexture(clip, tx, provider) || tx;
      }
      if (vf) {
        el = vf; w = vf.displayWidth; h = vf.displayHeight; stamp = 'f' + vf.timestamp;
      } else {
        el = provider.videoFor(clip);
        if (!el) return null;
        w = el.videoWidth; h = el.videoHeight;
        // dùng kích thước gốc (bản nháp proxy nhỏ hơn nhưng bố cục phải giữ nguyên)
        const meta = provider.project.media?.[clip.mediaId];
        if (meta?.width && w > 0 && Math.abs(meta.width / meta.height - w / h) < 0.02) { w = meta.width; h = meta.height; }
        const ready = el.readyState >= 2 && !el.seeking && w > 0;
        stamp = ready ? `${el.currentTime}|${w}` : null;
        if (!ready) { const ex = this.textures.get(key); if (ex) ex.used = this.frameNo; return ex && ex.w ? ex : null; }
        const hp = hdrParams(clip, meta);
        if (hp) { const r = this.hdrVideoTexture(key, el, w, h, stamp, hp); if (r !== undefined) return r; }
      }
    } else return null;
    let tx = this.textures.get(key);
    if (!tx) { tx = { tex: createTexture(gl), stamp: null, w: 0, h: 0 }; this.textures.set(key, tx); }
    tx.used = this.frameNo;
    if (tx.stamp !== stamp) need = true;
    if (need) {
      gl.bindTexture(gl.TEXTURE_2D, tx.tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
        tx.stamp = stamp;
      } catch (e) { console.warn('upload', e); }
    }
    tx.w = w; tx.h = h; tx.src = el; tx.rgba = null;
    if (clip.type === 'video' && clip.interp) return this.interpTexture(clip, tx, provider) || tx;
    return tx;
  }

  /** Đổi YUV thô vào texture của `tx` (FBO riêng, RGBA16F khi bật 16-bit) — không qua 8-bit ở bước nào */
  yuvInto(tx, raw, hdr) {
    const gl = this.gl;
    if (!tx.fbo || tx.fbo.w !== raw.w || tx.fbo.h !== raw.h || tx.fbo.hp !== this.hp) {
      tx.fbo?.dispose(); tx.fbo = new FBO(gl, raw.w, raw.h, this.hp); tx.tex = tx.fbo.tex;
    }
    const keepFb = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT);
    tx.fbo.bind(false);
    (this.yuvConv ||= new YuvToRgb(gl)).draw(raw, hdr, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, keepFb); gl.viewport(vp[0], vp[1], vp[2], vp[3]);
    tx.w = raw.w; tx.h = raw.h;
  }

  yuvTexture(clip, key, vf, provider) {
    let tx = this.textures.get(key);
    if (tx && !tx.yuv) { this.dropTexture(key); tx = null; }
    if (!tx) { tx = { tex: null, fbo: null, stamp: null, w: 0, h: 0, yuv: true }; this.textures.set(key, tx); }
    tx.used = this.frameNo;
    const st = vf.stamp + '|' + hdrKey(vf.hdr) + '|' + this.hp;
    if (tx.stamp !== st) { this.yuvInto(tx, vf.yuv, vf.hdr); tx.stamp = st; }
    tx.src = null; tx.rgba = null;
    return this.interpTexture(clip, tx, provider) || tx;
  }

  /**
   * Video HDR trong khung xem trước: chuyển bất đồng bộ (VideoFrame → YUV thô → tone-map) rồi tải lên texture; trong lúc chờ giữ khung cũ.
   * Trả về texture, null (chưa có khung nào → chưa vẽ clip), hoặc undefined (không chuyển được → dùng đường thường).
   */
  hdrVideoTexture(key, el, w, h, stamp, hp) {
    if (this.syncOnly) return undefined; // xuất file: không chờ bất đồng bộ (đường nhanh đã chuyển HDR ở bộ cấp khung)
    const gl = this.gl;
    let tx = this.textures.get(key);
    if (tx?.hdrFail) return undefined;
    if (!tx) { tx = { tex: createTexture(gl), stamp: null, w: 0, h: 0 }; this.textures.set(key, tx); }
    tx.used = this.frameNo;
    const want = stamp + '|' + hdrKey(hp);
    if (tx.stamp !== want && !tx.busy) {
      const cv = sharedConverter();
      let vf = null;
      try { if (!cv) throw new Error('không có bộ chuyển HDR'); vf = new VideoFrame(el, { timestamp: 0 }); } catch (e) { tx.hdrFail = true; console.warn('HDR xem trước:', e); return undefined; }
      tx.busy = true;
      if (this.hp && hdrSupported(vf)) { // 16-bit: YUV thô → RGBA16F ngay trong ngữ cảnh này (không ép về 8-bit)
        copyRaw(vf).then((raw) => {
          if (this.lost || gl.isContextLost()) return;
          if (!tx.yuv) { if (!tx.fbo) gl.deleteTexture(tx.tex); tx.fbo = null; tx.yuv = true; }
          this.yuvInto(tx, raw, hp); tx.stamp = want; tx.w = w; tx.h = h; tx.src = el; tx.rgba = null;
        }).catch((e) => { tx.hdrFail = true; console.warn('HDR xem trước:', e); })
          .finally(() => { try { vf.close(); } catch {} tx.busy = false; this.onAsync?.(); });
        tx.src = el; tx.rgba = null;
        return tx.w ? tx : null;
      }
      cv.toCanvas(vf, hp).then((canvas) => {
        if (tx.yuv) return; // đã chuyển sang đường 16-bit
        gl.bindTexture(gl.TEXTURE_2D, tx.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        tx.stamp = want; tx.w = w; tx.h = h; tx.src = el; tx.rgba = null;
      }).catch((e) => { tx.hdrFail = true; console.warn('HDR xem trước:', e); })
        .finally(() => { try { vf.close(); } catch {} tx.busy = false; this.onAsync?.(); });
    }
    tx.src = el; tx.rgba = null;
    return tx.w ? tx : null;
  }

  /** Texture 1×1 trắng gắn vào unit 1 khi không có mặt nạ (sampler luôn phải trỏ vào texture hợp lệ) */
  bgDefault(gl) {
    if (!this._bgDef || this._bgDefGl !== gl) {
      const t = createTexture(gl);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this._bgDef = { tex: t }; this._bgDefGl = gl;
    }
    return this._bgDef;
  }

  /** Texture R8 512×512 của mặt nạ vẽ tay (đa giác + làm mềm); null nếu chưa đủ 3 điểm */
  polyMask(clip, local = 0) {
    const mk = clip.mask;
    const pts = mk?.type === 'poly' ? maskPointsAt(mk, local) : null;
    if (!pts || pts.length < 3) return null;
    const gl = this.gl;
    const key = 'pm:' + clip.id;
    const stamp = JSON.stringify(pts) + '|' + (mk.feather ?? 0.02) + '|' + (mk.curve || 0);
    let m = this.textures.get(key);
    if (!m) { m = { tex: createTexture(gl), stamp: null, w: 256, h: 256 }; this.textures.set(key, m); }
    m.used = this.frameNo;
    if (m.stamp !== stamp) {
      const N = 512;
      const cv = this._pmCanvas ||= Object.assign(document.createElement('canvas'), { width: N, height: N });
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.clearRect(0, 0, N, N);
      g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
      const f = Math.max(0, (mk.feather ?? 0.02) * N * 0.5);
      g.filter = f > 0.3 ? `blur(${f.toFixed(1)}px)` : 'none';
      g.fillStyle = '#fff';
      g.beginPath();
      traceMask(g, pts, N, N, mk.curve || 0);
      g.fill();
      g.filter = 'none';
      const d = g.getImageData(0, 0, N, N).data;
      const out = new Uint8Array(N * N);
      for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // hàng 0 = đỉnh ảnh, khớp toạ độ y-xuống của điểm mặt nạ
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, out);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      m.stamp = stamp; m.w = N; m.h = N;
    }
    return m;
  }

  /** Ma trận alpha "tách nền AI" của clip tại khung hiện tại (texture R8 256×256), hoặc null nếu chưa sẵn sàng */
  bgMask(clip, tx) {
    const gl = this.gl;
    if (!segmenterReady()) { loadSegmenter().catch(() => {}); return null; }
    const key = 'bg:' + clip.id;
    let m = this.textures.get(key);
    if (!m) { m = { tex: createTexture(gl), stamp: null, w: SEG, h: SEG, prev: null }; this.textures.set(key, m); }
    m.used = this.frameNo;
    if (m.stamp !== tx.stamp && (tx.src || tx.rgba)) {
      let out = segment(tx.src, tx.rgba);
      if (out) {
        if (clip.type === 'video' && m.prev) for (let i = 0; i < out.length; i++) out[i] = (out[i] * 0.7 + m.prev[i] * 0.3 + 0.5) | 0; // làm mịn theo thời gian, bớt nhấp nháy viền
        m.prev = out;
        gl.bindTexture(gl.TEXTURE_2D, m.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SEG, SEG, 0, gl.RED, gl.UNSIGNED_BYTE, out);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        m.stamp = tx.stamp;
      }
    }
    return m.stamp != null ? m : null;
  }

  dropTexture(key) {
    const t = this.textures.get(key);
    if (!t) return;
    if (t.fbo) t.fbo.dispose(); else this.gl.deleteTexture(t.tex);
    t.hist?.prev?.dispose(); t.hist?.cur?.dispose();
    this.textures.delete(key);
  }

  /** Giải phóng texture không dùng trong `idle` khung gần nhất → VRAM luôn thấp dù dự án dài */
  gc(idle = 90) {
    for (const [k, t] of this.textures) if (this.frameNo - (t.used ?? 0) > idle) this.dropTexture(k);
  }

  /** Ước tính bộ nhớ GPU đang dùng (byte) */
  gpuBytes() {
    let n = 0;
    for (const t of this.textures.values()) n += (t.w || 0) * (t.h || 0) * 4;
    n += (this.pool.length + (this.accum ? 1 : 0)) * this.rw * this.rh * (this.hp ? 8 : 4);
    return n;
  }

  /** Giải phóng toàn bộ bộ nhớ GPU (khi xuất xong hoặc thu nhỏ cửa sổ) */
  trim() {
    for (const k of [...this.textures.keys()]) this.dropTexture(k);
    for (const f of this.pool) f.dispose();
    this.pool = [];
    this.small?.dispose(); this.small = null;
    this.y10?.dispose(); this.c10?.dispose(); this.y10 = this.c10 = null; this.f10 = null; this.finalFbo?.dispose(); this.finalFbo = null;
  }

  // ---------- hình học ----------
  geometry(clip, t, tx, W, H, anim) {
    const local = clamp(t - clip.start, 0, clip.duration);
    const cr = clip.crop || { left: 0, right: 0, top: 0, bottom: 0 };
    const cw = Math.max(1, tx.w * (1 - cr.left - cr.right));
    const ch = Math.max(1, tx.h * (1 - cr.top - cr.bottom));
    let sx = 1, sy = 1;
    if (clip.fit === 'contain') sx = sy = Math.min(W / cw, H / ch);
    else if (clip.fit === 'cover') sx = sy = Math.max(W / cw, H / ch);
    else if (clip.fit === 'fill') { sx = W / cw; sy = H / ch; }
    const sc = propValue(clip, 'scale', local) * anim.scale;
    return {
      cx: W / 2 + propValue(clip, 'x', local) + anim.dx,
      cy: H / 2 + propValue(clip, 'y', local) + anim.dy,
      w: cw * sx * sc * (anim.sx ?? 1) * (clip.transform?.sx ?? 1), h: ch * sy * sc * (anim.sy ?? 1) * (clip.transform?.sy ?? 1), // transform.sx/sy: co dãn tự do theo từng trục
      rot: propValue(clip, 'rotation', local) + anim.rot,
      opacity: clamp(propValue(clip, 'opacity', local) * anim.opacity, 0, 1),
      crop: [cr.left, cr.bottom, 1 - cr.right, 1 - cr.top],
    };
  }

  /** Vẽ clip (không hiệu ứng) vào framebuffer đang bind */
  drawLayer(clip, t, provider, W, H, anim, blend) {
    const r = this.drawLayerRaw(clip, t, provider, W, H, anim, blend);
    if (this.pendingRelease) { this.release(this.pendingRelease); this.pendingRelease = null; } // ảnh dựng của clip lồng đã dùng xong
    return r;
  }

  /** Clip lồng: dựng các track con (đã đặt theo thời gian tuyệt đối) vào một ảnh trong suốt, trả về như một texture nguồn */
  // ---------- nội suy khung cho slow-motion (clip.interp = 'blend' | 'flow') ----------
  /** Tải một khung (RGBA đã chép hoặc VideoFrame) vào texture khoá `key` */
  entryTexture(key, e) {
    const gl = this.gl;
    let tx = this.textures.get(key);
    if (!tx) { tx = { tex: createTexture(gl), stamp: null, w: 0, h: 0 }; this.textures.set(key, tx); }
    tx.used = this.frameNo;
    const stamp = e.data ? 'r' + e.stamp : 'f' + e.timestamp;
    if (tx.stamp !== stamp) {
      gl.bindTexture(gl.TEXTURE_2D, tx.tex);
      if (e.data) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, e.w, e.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, e.data); tx.w = e.w; tx.h = e.h; }
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, e); tx.w = e.displayWidth; tx.h = e.displayHeight; }
      tx.stamp = stamp;
    }
    return tx;
  }

  /** Vẽ khung trung gian vào FBO của clip và trả về texture nguồn thay cho khung gốc; null → dùng khung gốc */
  interpTexture(clip, txA, provider) {
    if (!clip.interp || clip.interp === 'off' || !txA?.w) return null;
    // tạo FBO / vẽ nội suy làm đổi framebuffer đang dựng (hàm tạo FBO trả về mặc định) → luôn khôi phục khi ra
    const gl = this.gl, fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    try { return this._interpTexture(clip, txA, provider); }
    finally { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, this.rw, this.rh); }
  }

  _interpTexture(clip, txA, provider) {
    if (!clip.interp || clip.interp === 'off' || !txA?.w) return null;
    const gl = this.gl;
    let ta, tb, f, flow = null;
    const nx = provider.frameNext?.(clip);
    if (nx) { // xuất file: có khung kế tiếp thật từ bộ giải mã
      if (!(nx.f > 0.002) || nx.cut || !nx.entry) return null;
      ta = txA; tb = this.entryTexture('vb:' + clip.id, nx.entry); f = nx.f;
      if (clip.interp === 'flow' && nx.flow) flow = nx.flow;
    } else { // xem trước: không có khung kế tiếp → trộn khung trước với khung hiện tại (trễ một khung nguồn), chỉ khi đang phát
      const el = provider.videoFor?.(clip);
      if (!el || el.paused || el.seeking) { const k = this.textures.get('i:' + clip.id); if (k?.hist) k.hist.ok = false; return null; }
      const key = 'i:' + clip.id;
      let out = this.textures.get(key);
      if (!out || out.fbo.w !== txA.w || out.fbo.h !== txA.h) {
        if (out) this.dropTexture(key);
        const fbo = new FBO(gl, txA.w, txA.h);
        out = { tex: fbo.tex, fbo, w: txA.w, h: txA.h, stamp: null, hist: { prev: null, cur: null, stamp: null, dt: 0.04, ok: false }, src: null, rgba: null };
        this.textures.set(key, out);
      }
      out.used = this.frameNo;
      out.hist ||= { prev: null, cur: null, stamp: null, dt: 0.04, ok: false }; // cùng khoá 'i:' được dùng cả cho đường có khung kế tiếp thật (xuất / tạm dừng) → có thể chưa có bản lưu
      // khung THẬT đổi khi nào: requestVideoFrameCallback báo mediaTime của khung vừa được trình chiếu
      // (khoá texture của <video> dựa vào currentTime nên đổi ở mọi lần dựng, không dùng được để biết khung mới)
      if (!el.__rvfc) {
        if (typeof el.requestVideoFrameCallback !== 'function') return null;
        el.__rvfc = { t: -1 };
        const cb = (now, m) => { el.__rvfc.t = m.mediaTime; el.requestVideoFrameCallback(cb); };
        el.requestVideoFrameCallback(cb);
      }
      const hs = out.hist, tNow = el.currentTime, mt = el.__rvfc.t;
      if (mt < 0) return null;
      if (hs.stamp !== mt) {
        const fine = hs.cur && hs.stamp != null && mt > hs.stamp && mt - hs.stamp < 0.25;
        if (fine) { const t = hs.prev; hs.prev = hs.cur; hs.cur = t; hs.dt = Math.max(1 / 120, mt - hs.stamp); hs.ok = true; } else { hs.ok = false; }
        hs.cur ||= new FBO(gl, txA.w, txA.h);
        // chép khung hiện tại vào bản lưu (để lần đổi khung sau dùng làm "khung trước")
        const keep = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: 1 }, [txA.tex], hs.cur);
        gl.bindFramebuffer(gl.FRAMEBUFFER, keep); gl.viewport(0, 0, this.rw, this.rh);
        hs.stamp = mt;
        if (!hs.prev) hs.prev = new FBO(gl, txA.w, txA.h);
      }
      if (!hs.ok) return null;
      f = Math.max(0, Math.min(1, (tNow - mt) / hs.dt));
      if (f >= 0.999) return null;
      ta = { tex: hs.prev.tex }; tb = { tex: hs.cur.tex };
      return this.drawInterp(clip, out, ta, tb, f, null);
    }
    const key = 'i:' + clip.id;
    let out = this.textures.get(key);
    if (!out || out.fbo.w !== txA.w || out.fbo.h !== txA.h) {
      if (out) this.dropTexture(key);
      const fbo = new FBO(gl, txA.w, txA.h);
      out = { tex: fbo.tex, fbo, w: txA.w, h: txA.h, stamp: null, src: null, rgba: null };
      this.textures.set(key, out);
    }
    out.used = this.frameNo;
    return this.drawInterp(clip, out, ta, tb, f, flow);
  }

  /** Texture RGBA32F chứa vector chuyển động + độ tin cậy (lấy mẫu gần nhất). Không có flow → texture 1×1 rỗng (sampler luôn phải trỏ vào texture hợp lệ). */
  flowTexture(clip, flow) {
    const gl = this.gl, key = 'if:' + clip.id;
    let t = this.textures.get(key);
    if (!t) {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      t = { tex, w: 0, h: 0, stamp: null }; this.textures.set(key, t);
    }
    t.used = this.frameNo;
    const stamp = flow ? flow.arr : 'none';
    if (t.stamp !== stamp) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      if (flow) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, flow.gx, flow.gy, 0, gl.RGBA, gl.FLOAT, flow.arr);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      t.stamp = stamp; t.w = flow ? flow.gx : 1; t.h = flow ? flow.gy : 1;
    }
    return t.tex;
  }

  drawInterp(clip, out, ta, tb, f, flow) {
    const gl = this.gl;
    const prog = this.prog('interp', () => INTERP_FS);
    if (!prog) return null;
    const keep = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    out.fbo.bind(false);
    prog.use().set({ u_res: [out.w, out.h], u_a: { i: 0 }, u_b: { i: 1 }, u_flow: { i: 2 }, u_f: f, u_useFlow: flow ? 1 : 0, u_grid: flow ? [flow.gx, flow.gy] : [1, 1] });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ta.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tb.tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.flowTexture(clip, flow));
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, keep); gl.viewport(0, 0, this.rw, this.rh);
    out.w = out.fbo.w; out.h = out.fbo.h;
    return out;
  }

  compoundTexture(clip, t, provider) {
    const gl = this.gl, project = this.curProject;
    const tracks = project?.compoundTracks?.get(clip.id);
    if (!tracks) return null;
    const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const outer = this.accum;
    const inner = this.acquire(); inner.bind(true);
    this.accum = inner;
    this.nest = (this.nest || 0) + 1;
    try { if (this.nest <= 6) this.renderTracks(tracks.filter((x) => x.kind === 'visual'), t, provider); }
    finally { this.nest--; this.accum = outer; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, this.rw, this.rh);
    this.pendingRelease = inner;
    return { tex: inner.tex, w: this.W, h: this.H, src: null, rgba: null };
  }

  drawLayerRaw(clip, t, provider, W, H, anim, blend) {
    const gl = this.gl;
    const local = clamp(t - clip.start, 0, clip.duration);
    const sc = Math.abs(propValue(clip, 'scale', local) * anim.scale) || 1;
    const rsText = clamp((this.rw / W) * sc, 0.1, 4);
    const tx = this.sourceTexture(clip, t, provider, rsText, anim.reveal);
    if (!tx || !tx.w) return false;
    const g = this.geometry(clip, t, tx, W, H, anim);
    this.geoms.set(clip.id, g);
    if (g.opacity <= 0.001) return true;
    const br = clip.bgremove?.enabled && clip.type !== 'text' ? this.bgMask(clip, tx) : null;
    const pm = this.polyMask(clip, local);
    const bgThr = clip.bgremove?.threshold ?? 0.5, bgSoft = Math.max(0.02, clip.bgremove?.softness ?? 0.25);
    const p = this.prog('layer', () => LAYER_FS, VERT_QUAD).use();
    const gu = gradeUniforms(clip.adjust, clip.filter);
    const ck = clip.chroma || {};
    let mk = clip.mask || { type: 'none' };
    // bám mặt nạ: giá trị theo thời gian (clip.maskKeys) thay cho giá trị tĩnh; mặt nạ vẽ tay: dịch / xoay / phóng quanh trọng tâm
    const mkk = clip.maskKeys; let pmt = [0, 0, 0, 1], pmc = [0.5, 0.5];
    if (mkk && mk.type !== 'none') {
      if (mk.type === 'poly') {
        { const pp = maskPointsAt(mk, local); if (pp.length) pmc = [pp.reduce((a, q) => a + q[0], 0) / pp.length, pp.reduce((a, q) => a + q[1], 0) / pp.length]; }
        pmt = [evalKeys(mkk.dx, local, 0), evalKeys(mkk.dy, local, 0), (evalKeys(mkk.rot, local, 0) * Math.PI) / 180, evalKeys(mkk.scale, local, 1)];
      } else mk = { ...mk, x: evalKeys(mkk.x, local, mk.x ?? 0.5), y: evalKeys(mkk.y, local, mk.y ?? 0.5), w: evalKeys(mkk.w, local, mk.w ?? 0.5), h: evalKeys(mkk.h, local, mk.h ?? 0.5), rotation: evalKeys(mkk.rotation, local, mk.rotation || 0) };
    }
    const mtypes = { none: 0, rect: 1, ellipse: 2, linear: 3, band: 4 };
    p.set({
      u_mat: { m3: quadMatrix(g.cx, g.cy, g.w, g.h, g.rot, W, H) },
      u_tex: { i: 0 }, u_crop: g.crop, u_flip: [clip.transform?.flipX ? 1 : 0, clip.transform?.flipY ? 1 : 0],
      u_opacity: g.opacity, u_texel: [1 / tx.w, 1 / tx.h], u_res: [this.rw, this.rh], u_time: local,
      u_doGrade: gu.any ? 1 : 0, ...gu.u,
      u_chroma: ck.enabled ? 1 : 0, u_key: hexToRgb(ck.color || '#00ff00'), u_sim: ck.similarity ?? 0.35, u_smooth: ck.smoothness ?? 0.08, u_spill: ck.spill ?? 0.5,
      u_maskType: mtypes[mk.type] || 0, u_mask: [mk.x ?? 0.5, mk.y ?? 0.5, mk.w ?? 0.5, mk.h ?? 0.5],
      u_maskRot: mk.rotation || 0, u_maskFeather: mk.feather ?? 0.02, u_maskRound: mk.roundness || 0, u_maskInv: mk.invert ? 1 : 0,
      u_size: [g.w, g.h],
      u_pm: { i: 2 }, u_pmp: [pm ? 1 : 0, clip.mask?.invert ? 1 : 0], u_pmt: pmt, u_pmc: pmc,
      u_bg: { i: 1 }, u_bgp: [br ? 1 : 0, bgThr - bgSoft / 2, bgThr + bgSoft / 2], u_bgInv: clip.bgremove?.invert ? 1 : 0,
    });
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, (br || this.bgDefault(gl)).tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, (pm || this.bgDefault(gl)).tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tx.tex);
    if (blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    return true;
  }

  fullPass(prog, uniforms, textures, target, blend = false) {
    const gl = this.gl;
    if (target) target.bind(false); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.rw, this.rh); }
    prog.use().set({ u_res: [this.rw, this.rh], ...uniforms });
    textures.forEach((tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); });
    if (blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  blur(src, radius) {
    if (radius <= 0.01) return src;
    const p = this.prog('blur', () => BLUR_FS);
    const r = radius * (this.rw / this.W);
    let cur = src;
    // nhiều lượt cho bán kính lớn → mượt hơn
    const passes = r > 24 ? 2 : 1;
    for (let i = 0; i < passes; i++) {
      const a = this.acquire(); a.bind(true);
      this.fullPass(p, { u_tex: { i: 0 }, u_dir: [1, 0], u_radius: r / passes }, [cur.tex], a);
      if (cur !== src || i > 0) this.release(cur);
      const b = this.acquire(); b.bind(true);
      this.fullPass(p, { u_tex: { i: 0 }, u_dir: [0, 1], u_radius: r / passes }, [a.tex], b);
      this.release(a);
      cur = b;
    }
    this.release(src);
    return cur;
  }

  /** Áp chuỗi hiệu ứng lên FBO, trả về FBO kết quả */
  applyEffects(src, effects, localT) {
    let cur = src;
    for (const fx of effects) {
      if (fx.enabled === false) continue;
      const def = EFFECTS[fx.type];
      if (!def) continue;
      const { k, params: prm } = fxResolve(fx, def, localT); // keyframe tham số hiệu ứng (nếu có)
      if (k <= 0.001) continue; // cường độ 0 → bỏ qua lượt dựng (tiết kiệm GPU)
      if (def.special === 'blur') { cur = this.blur(cur, (prm?.radius ?? 14) * k); continue; }
      if (def.special === 'lut') { cur = this.applyLut(cur, fx, k); continue; }
      if (def.special === 'nodes') { cur = this.applyNodes(cur, fx, localT); continue; }
      const key = def.custom ? 'fx:custom:' + hash(fx.code || '') : 'fx:' + fx.type;
      const p = this.prog(key, () => buildEffectSource(def, def.custom ? fx.code : undefined));
      if (!p) continue;
      const out = this.acquire(); out.bind(true);
      this.fullPass(p, { u_tex: { i: 0 }, u_time: localT, u_intensity: k, ...effectUniforms(def, prm) }, [cur.tex], out);
      this.release(cur);
      cur = out;
    }
    return cur;
  }

  /**
   * Chỉnh màu theo node: dựng đồ thị (đã biên dịch thành các bước theo thứ tự phụ thuộc). Mỗi node ra một FBO; FBO được giải phóng ngay
   * khi bước cuối cùng dùng nó xong, nên node song song chỉ giữ thêm vài bộ đệm.
   */
  applyNodes(src, fx, localT) {
    let plan;
    try { plan = compileGraph(fx.graph); } catch { return src; } // đồ thị hỏng (vòng lặp) → bỏ qua
    if (!plan.steps.length) return src;
    // không gian tuyến tính: chỉ khi đường dựng 16-bit bật (8-bit thì vùng tối bể dải) — không có thì chạy sRGB như cũ
    const lin = fx.space === 'linear' && this.hp;
    this.lastNodeSpace = lin ? 'linear' : 'srgb';
    let input = src;
    if (lin) { input = this.acquire(); input.bind(true); this.fullPass(this.prog('raw:tolin', () => TO_LINEAR_FS), { u_tex: { i: 0 } }, [src.tex], input); }
    const res = new Map([['in', input]]);
    const refs = { ...plan.refs };
    const dec = (id) => { if (id === 'in') return; if (--refs[id] <= 0 && id !== plan.out) { this.release(res.get(id)); res.delete(id); } };
    for (const { node, inputs } of plan.steps) {
      const out = this.acquire(); out.bind(true);
      if (node.kind === 'mixer') {
        const p = lin ? this.prog('raw:node:mixer:lin', () => MIXER_LIN_FS) : this.prog('node:mixer', () => MIXER_FS);
        const texs = inputs.map((id) => res.get(id).tex);
        while (texs.length < 4) texs.push(texs[0]);
        const gain = [1, 1, 1, 1]; inputs.forEach((_, i) => { gain[i] = node.gains?.[i] ?? 1; });
        this.fullPass(p, { u_t0: { i: 0 }, u_t1: { i: 1 }, u_t2: { i: 2 }, u_t3: { i: 3 }, u_n: inputs.length, u_mode: ['avg', 'add', 'screen', 'multiply'].indexOf(node.mode || 'avg'), u_gain: { fv: gain } }, texs, out);
      } else {
        const p = lin ? this.prog('raw:node:grade:lin', () => NODE_LIN_FS) : this.prog('node:grade', () => NODE_FS);
        const kq = node.key || {};
        const gu = gradeUniforms(node.adjust, null);
        this.fullPass(p, {
          u_tex: { i: 0 }, u_time: localT, u_mix: node.mix ?? 1, ...gu.u,
          u_qa: [kq.hue ?? 0, clamp(kq.hueW ?? 30, 0, 180), kq.hueSoft ?? 20, kq.on ? 1 : 0],
          u_qb: [kq.satLo ?? 0, kq.satHi ?? 1, kq.satSoft ?? 0.1, kq.invert ? 1 : 0],
          u_qc: [kq.lumLo ?? 0, kq.lumHi ?? 1, kq.lumSoft ?? 0.1, kq.show ? 1 : 0],
        }, [res.get(inputs[0]).tex], out);
      }
      res.set(node.id, out);
      inputs.forEach(dec);
    }
    const final = res.get(plan.out);
    if (!lin) { this.release(src); return final; }
    const out = this.acquire(); out.bind(true);
    this.fullPass(this.prog('fromlin', () => FROM_LINEAR_FS), { u_tex: { i: 0 } }, [final.tex], out);
    if (final !== input) this.release(final);
    this.release(input); this.release(src);
    return out;
  }

  /** Áp LUT 3D (.cube) – texture 3D tạo một lần, dùng lại mọi khung */
  applyLut(src, fx, k) {
    const lut = runtime.get(fx.lutId)?.lut;
    if (!lut) return src;
    const gl = this.gl;
    const key = 'lut:' + fx.lutId;
    let tx = this.textures.get(key);
    if (!tx) {
      const n = lut.size, rgba = new Float32Array(n * n * n * 4);
      for (let i = 0; i < n * n * n; i++) { rgba[i * 4] = lut.data[i * 3]; rgba[i * 4 + 1] = lut.data[i * 3 + 1]; rgba[i * 4 + 2] = lut.data[i * 3 + 2]; rgba[i * 4 + 3] = 1; }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, rgba);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, p, v);
      gl.bindTexture(gl.TEXTURE_3D, null);
      tx = { tex, stamp: 1, w: n * n, h: n * 2 };
      this.textures.set(key, tx);
    }
    tx.used = this.frameNo;
    const p = this.prog('lut', () => LUT_FS);
    if (!p) return src;
    const out = this.acquire(); out.bind(true);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, tx.tex);
    this.fullPass(p, { u_tex: { i: 0 }, u_lut: { i: 1 }, u_intensity: k, u_size: lut.size, u_dmin: lut.dmin, u_dmax: lut.dmax }, [src.tex], out);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, null); gl.activeTexture(gl.TEXTURE0);
    this.release(src);
    return out;
  }

  /** Dựng một clip vào FBO riêng (kèm hiệu ứng) */
  layerFBO(clip, t, provider, W, H) {
    const local = clamp(t - clip.start, 0, clip.duration);
    const anim = animModifiers(clip, local, W, H);
    const f = this.acquire(); f.bind(true);
    this.drawLayer(clip, t, provider, W, H, anim, false);
    let fx = clip.effects || [];
    if (anim.fx) fx = [...fx, ...anim.fx];
    if (anim.blur > 0.1) fx = [...fx, { type: 'blur', params: { radius: anim.blur } }];
    return this.applyEffects(f, fx, local);
  }

  composite(layer, blend = 'normal', opacity = 1) {
    if (blend === 'normal' || !(blend in BLEND_INDEX)) {
      this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: opacity }, [layer.tex], this.accum, true);
      return;
    }
    const out = this.acquire(); out.bind(true);
    this.fullPass(this.prog('blend', () => BLEND_FS), { u_base: { i: 0 }, u_top: { i: 1 }, u_mode: BLEND_INDEX[blend] }, [this.accum.tex, layer.tex], out);
    this.release(this.accum);
    this.accum = out;
  }

  transition(item, t, provider, W, H) {
    const a = item.from ? this.layerFBO(item.from, t, provider, W, H) : (() => { const f = this.acquire(); f.bind(true); return f; })();
    const b = this.layerFBO(item.to, t, provider, W, H);
    const def = TRANSITIONS[item.type] || TRANSITIONS.fade;
    const p = this.prog('tr:' + item.type, () => buildTransitionSource(def));
    const out = this.acquire(); out.bind(true);
    if (p) this.fullPass(p, { u_from: { i: 0 }, u_to: { i: 1 }, progress: clamp(item.p, 0, 1), u_time: t, ...transitionUniforms(def, item.params) }, [a.tex, b.tex], out);
    this.release(a); this.release(b);
    this.composite(out, item.to.blend || 'normal');
    this.release(out);
  }

  adjustLayer(clip, t) {
    const local = clamp(t - clip.start, 0, clip.duration);
    const anim = animModifiers(clip, local, this.W, this.H);
    const op = clamp(propValue(clip, 'opacity', local) * anim.opacity, 0, 1);
    const gu = gradeUniforms(clip.adjust, clip.filter);
    let cur = this.accum;
    const before = this.acquire(); before.bind(true);
    this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: 1 }, [cur.tex], before);
    if (gu.any) {
      const out = this.acquire(); out.bind(true);
      this.fullPass(this.prog('grade', () => GRADE_FS), { u_tex: { i: 0 }, u_mix: 1, u_time: local, ...gu.u }, [cur.tex], out);
      cur = out;
    } else {
      const out = this.acquire(); out.bind(true);
      this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: 1 }, [cur.tex], out);
      cur = out;
    }
    let fx = clip.effects || [];
    if (anim.fx) fx = [...fx, ...anim.fx];
    if (anim.blur > 0.1) fx = [...fx, { type: 'blur', params: { radius: anim.blur } }];
    cur = this.applyEffects(cur, fx, local);
    // trộn theo độ mờ đục của lớp điều chỉnh
    const res = this.acquire(); res.bind(true);
    this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: 1 - op }, [before.tex], res, true);
    this.fullPass(this.prog('copy', () => COPY_FS), { u_tex: { i: 0 }, u_opacity: op }, [cur.tex], res, true);
    this.release(before); this.release(cur); this.release(this.accum);
    this.accum = res;
  }

  background(project, t, provider) {
    const bg = project.background || {};
    const gl = this.gl;
    const [r, g, b] = hexToRgb(bg.color || '#000000');
    this.accum.bind(false);
    if (this.transparentBg) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; } // xuất có alpha: bỏ màu nền / nền mờ
    gl.clearColor(r, g, b, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (bg.type !== 'blur') return;
    const vt = project.tracks.filter((x) => x.kind === 'visual' && !x.hidden);
    const main = vt[vt.length - 1];
    const it = main && trackItemAt(main, t);
    const clip = it?.clip || it?.to;
    if (!clip || (clip.type !== 'video' && clip.type !== 'image')) return;
    const ghost = { ...clip, fit: 'cover', transform: { ...clip.transform, x: 0, y: 0, scale: 1.05, rotation: 0, opacity: 1 }, keyframes: {}, mask: { type: 'none' }, animIn: null, animOut: null, animLoop: null };
    const f = this.acquire(); f.bind(true);
    this.drawLayer(ghost, t, provider, this.W, this.H, { dx: 0, dy: 0, scale: 1, rot: 0, opacity: 1, reveal: 1 }, false);
    this.geoms.delete(clip.id);
    const bl = this.blur(f, bg.blur ?? 40);
    this.composite(bl);
    this.release(bl);
  }

  /**
   * Dựng khung hình tại thời điểm t.
   * provider: { project, videoFor(clip) }
   */
  render(project, t, provider) {
    project = engineProject(project);
    this.curProject = project;
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return;
    this.syncPrecision();
    this.frameNo++;
    if (this.frameNo % 60 === 0) this.gc();
    this.W = project.width; this.H = project.height;
    this.geoms.clear();
    if (!this.accum) this.accum = this.acquire();
    this.background(project, t, provider);
    this.renderTracks(project.tracks.filter((x) => x.kind === 'visual' && !x.engineOnly), t, provider);
    // xuất ra màn hình
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.rw, this.rh);
    // alphaOut (chỉ khi xuất có alpha, cần transparentBg): 'color' = màu thẳng không alpha, 'matte' = ma trận alpha dạng ảnh xám
    const fs = this.alphaOut === 'matte' ? MATTE_FS : this.alphaOut === 'color' ? STRAIGHT_FS : COPY_FS;
    this.fullPass(this.prog(this.alphaOut ? 'alpha:' + this.alphaOut : 'copy', () => fs), { u_tex: { i: 0 }, u_opacity: 1 }, [this.accum.tex], null);
    // xuất 10-bit có alpha: giữ cả lượt cuối (màu thẳng / ma trận alpha) ở 16-bit cho readYuv10
    if (this.alphaOut && this.hp && this.keepFinal) {
      if (!this.finalFbo || this.finalFbo.w !== this.rw || this.finalFbo.h !== this.rh) { this.finalFbo?.dispose(); this.finalFbo = new FBO(gl, this.rw, this.rh, true); }
      this.fullPass(this.prog('alpha:' + this.alphaOut, () => fs), { u_tex: { i: 0 }, u_opacity: 1 }, [this.accum.tex], this.finalFbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /** Ghép các track hình (trên → dưới) vào this.accum tại thời điểm t */
  renderTracks(vt, t, provider) {
    for (let i = vt.length - 1; i >= 0; i--) {
      const track = vt[i];
      if (track.hidden) continue;
      const item = trackItemAt(track, t);
      if (!item) continue;
      if (item.clip?.off || item.to?.off) continue; // clip đang tắt (phím V)
      if (item.to) { this.transition(item, t, provider, this.W, this.H); continue; }
      const clip = item.clip;
      if (clip.type === 'adjust') { this.adjustLayer(clip, t); continue; }
      const local = clamp(t - clip.start, 0, clip.duration);
      const anim = animModifiers(clip, local, this.W, this.H);
      const hasFx = (clip.effects || []).some((e) => e.enabled !== false) || anim.blur > 0.1 || !!anim.fx;
      if (!hasFx && (clip.blend || 'normal') === 'normal') {
        this.accum.bind(false);
        this.drawLayer(clip, t, provider, this.W, this.H, anim, true);
      } else {
        const l = this.layerFBO(clip, t, provider, this.W, this.H);
        this.composite(l, clip.blend);
        this.release(l);
      }
    }
  }

  /** Đọc ảnh thu nhỏ của khung hiện tại (cho biểu đồ màu) */
  readSmall(w = 160, h = 90) {
    const gl = this.gl;
    if (!this.accum) return null;
    if (!this.small || this.small.w !== w) { this.small?.dispose(); this.small = new FBO(gl, w, h); }
    this.small.bind(true);
    this.prog('copy', () => COPY_FS).use().set({ u_tex: { i: 0 }, u_opacity: 1, u_res: [w, h] });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.accum.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return px;
  }

  /**
   * Khung vừa dựng → I420P10 (Y, Cb, Cr 10-bit BT.709 giới hạn) vào `out` (Uint16Array w·h·1,5), không qua 8-bit. Cần bộ đệm 16-bit (this.hp).
   * Trả về out (tạo mới nếu không truyền).
   */
  readYuv10(out) {
    const gl = this.gl, w = this.rw, h = this.rh, cw = w >> 1, ch = h >> 1;
    if (!this.accum || !this.hp) throw new Error('Cần đường dựng 16-bit để xuất 10-bit');
    const yw = Math.ceil(w / 4), cw4 = Math.ceil(cw / 4);
    const y = this.y10 && this.y10.w === yw && this.y10.h === h ? this.y10 : (this.y10?.dispose(), this.y10 = new FBO(gl, yw, h, 32));
    const c = this.c10 && this.c10.w === cw4 && this.c10.h === ch * 2 ? this.c10 : (this.c10?.dispose(), this.c10 = new FBO(gl, cw4, ch * 2, 32));
    const keep = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    out ||= new Uint16Array(w * h + 2 * cw * ch);
    const rd = (fbo, n) => { const need = fbo.w * fbo.h * 4; if (!this.f10 || this.f10.length < need) this.f10 = new Float32Array(need); fbo.bind(false); gl.readPixels(0, 0, fbo.w, fbo.h, gl.RGBA, gl.FLOAT, this.f10); return this.f10; };
    const srcTex = (this.alphaOut && this.keepFinal && this.finalFbo ? this.finalFbo : this.accum).tex;
    this.fullPass(this.prog('raw:yuv10y', () => YUV10_Y_FS), { u_tex: { i: 0 }, u_size: [w, h] }, [srcTex], y);
    let f = rd(y);
    for (let r = 0, s = yw * 4; r < h; r++) { const o = r * w, i = r * s; for (let x = 0; x < w; x++) out[o + x] = f[i + x]; }
    this.fullPass(this.prog('raw:yuv10c', () => YUV10_C_FS), { u_tex: { i: 0 }, u_size: [w, h], u_ch: ch }, [srcTex], c);
    f = rd(c);
    const base = w * h;
    for (let r = 0, s = cw4 * 4; r < ch * 2; r++) { const o = base + r * cw, i = r * s; for (let x = 0; x < cw; x++) out[o + x] = f[i + x]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, keep);
    return out;
  }

  /** Thử biên dịch GLSL tuỳ chỉnh, trả về lỗi (nếu có) */
  testCustom(code) {
    const key = 'fx:custom:' + hash(code);
    this.prog(key, () => buildEffectSource(EFFECTS.custom, code));
    return this.errors.get(key) || null;
  }
}

/**
 * Bọc fragment shader: main() gốc đổi tên, main() mới gọi nó rồi kẹp outColor về 0…1 (NaN → 0). Bộ đệm RGBA8 tự kẹp khi ghi;
 * RGBA16F thì không, nên phải kẹp tay để kết quả mọi hiệu ứng / chuyển cảnh y hệt bản 8-bit.
 */
export function clampWrap(src) {
  const re = /void\s+main\s*\(\s*\)/g;
  if ((src.match(re) || []).length !== 1 || !/\boutColor\b/.test(src)) return src;
  return src.replace(re, 'void mink_main()') + '\nvoid main(){ mink_main(); vec4 c = outColor; outColor = any(isnan(c)) ? vec4(0.0) : clamp(c, 0.0, 1.0); }\n';
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
