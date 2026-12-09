// HDR → SDR: video HDR (HLG / PQ, BT.2020, thường là clip quay bằng điện thoại) nếu để Chromium tự đổi sang sRGB thì vùng sáng bị CẮT (trắng bệch)
// và màu nhạt. Ở đây ta lấy dữ liệu YUV thô 10-bit của VideoFrame (copyTo không đổi màu), giải mã đường truyền HLG / PQ ra ánh sáng tuyến tính,
// ép dải sáng vào SDR bằng đường cong mobius (giữ nguyên vùng tối–giữa, nén mềm vùng sáng), đổi gam màu BT.2020 → BT.709, rồi mã hoá sRGB.
// KHÔNG phải quy trình HDR đầu cuối: bộ dựng hình và file xuất vẫn là SDR 8-bit (xem CHANGELOG / BANG_DOI_CHIEU).
const PQ = { m1: 2610 / 16384, m2: (2523 / 4096) * 128, c1: 3424 / 4096, c2: (2413 / 4096) * 32, c3: (2392 / 4096) * 32 };

/** 'pq' | 'hlg' | null theo colorSpace của VideoFrame */
export function hdrKind(cs) {
  const t = cs?.transfer;
  if (t === 'pq' || t === 'smpte2084') return 'pq';
  if (t === 'hlg' || t === 'arib-std-b67') return 'hlg';
  return null;
}

export const HDR_DEFAULTS = { peak: 1000, white: 203, sat: 1, method: 'mobius' };
/** Thông số chuyển đổi của một clip (null = không chuyển: media không phải HDR hoặc người dùng tắt) */
export function hdrParams(clip, meta) {
  const kind = meta?.hdr;
  if (!kind || clip?.hdr?.off) return null;
  const c = clip?.hdr || {};
  return { trc: kind, peak: c.peak ?? HDR_DEFAULTS.peak, white: c.white ?? HDR_DEFAULTS.white, sat: c.sat ?? HDR_DEFAULTS.sat, method: c.method ?? HDR_DEFAULTS.method };
}
export const hdrKey = (p) => p ? `${p.trc}|${p.peak}|${p.white}|${p.sat}|${p.method}` : '';

// ---------- tham chiếu JS (kiểm thử + tài liệu cho shader) ----------
const pqEotf = (e) => { const p = Math.pow(Math.max(e, 0), 1 / PQ.m2); return 10000 * Math.pow(Math.max(p - PQ.c1, 0) / (PQ.c2 - PQ.c3 * p), 1 / PQ.m1); }; // cd/m²
const HLG = { a: 0.17883277, b: 0.28466892, c: 0.55991073 };
const hlgInv = (e) => (e <= 0.5 ? (e * e) / 3 : (Math.exp((e - HLG.c) / HLG.a) + HLG.b) / 12);
export function mobius(x, peak, j = 0.5) {
  if (peak <= 1.0001 || x <= j) return x;
  const a = (-j * j * (peak - 1)) / (j * j - 2 * j + peak), b = (j * j - 2 * j * peak + peak) / (peak - 1);
  return (((b * b + 2 * b * j + j * j) / (b - a)) * (x + a)) / (x + b);
}
const M2020_TO_709 = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]];
const srgbOetf = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
/** Từ tín hiệu phi tuyến RGB (E' 0..1, BT.2020) → sRGB 8-bit [r,g,b] */
export function tonemapRef(rgb, p) {
  let lin;
  if (p.trc === 'pq') lin = rgb.map((e) => pqEotf(e) / p.white);
  else { const s = rgb.map(hlgInv), ys = 0.2627 * s[0] + 0.678 * s[1] + 0.0593 * s[2]; lin = s.map((v) => (1000 * Math.pow(ys, 0.2) * v) / p.white); }
  let c = M2020_TO_709.map((r) => r[0] * lin[0] + r[1] * lin[1] + r[2] * lin[2]).map((v) => Math.max(v, 0));
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  if (p.method === 'mobius') {
    const peak = Math.max(1.0001, p.peak / p.white), yo = mobius(y, peak);
    c = c.map((v) => (y > 1e-6 ? (v * yo) / y : v));
    const over = Math.max(...c);
    if (over > 1) { const t = Math.min(1, (over - 1) / (over - yo)); c = c.map((v) => v + t * (yo - v)); }
    const yy = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    c = c.map((v) => yy + (v - yy) * p.sat);
  }
  return c.map((v) => Math.round(Math.min(1, Math.max(0, srgbOetf(Math.min(1, Math.max(0, v))))) * 255));
}

// ---------- bộ chuyển đổi GPU ----------
const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D u_y, u_u, u_v;
uniform ivec2 u_dim, u_cdim;
uniform vec2 u_sub;            // hệ số lấy mẫu con của chroma (1 hoặc 2)
uniform float u_bits, u_full, u_matrix, u_trc, u_peak, u_white, u_sat, u_method, u_flip;
out vec4 o;
float pqEotf(float e){ const float m1 = 0.1593017578125, m2 = 78.84375, c1 = 0.8359375, c2 = 18.8515625, c3 = 18.6875;
  float p = pow(max(e, 0.0), 1.0 / m2); return 10000.0 * pow(max(p - c1, 0.0) / (c2 - c3 * p), 1.0 / m1); }
vec3 hlgInv(vec3 e){ const float a = 0.17883277, b = 0.28466892, c = 0.55991073;
  return mix(e * e / 3.0, (exp((e - c) / a) + b) / 12.0, step(0.5, e)); }
float mobius(float x, float peak){ const float j = 0.5; if (peak <= 1.0001 || x <= j) return x;
  float a = -j * j * (peak - 1.0) / (j * j - 2.0 * j + peak), b = (j * j - 2.0 * j * peak + peak) / (peak - 1.0);
  return ((b * b + 2.0 * b * j + j * j) / (b - a)) * (x + a) / (x + b); }
vec3 srgb(vec3 x){ x = clamp(x, 0.0, 1.0); return mix(12.92 * x, 1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, x)); }
float fetch(usampler2D t, ivec2 p, ivec2 d){ return float(texelFetch(t, clamp(p, ivec2(0), d - 1), 0).r); }
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  if (u_flip > 0.5) px.y = u_dim.y - 1 - px.y;
  // chroma: nội suy hai tuyến giữa các mẫu (tâm mẫu chroma nằm giữa các điểm ảnh luma — kiểu "left" của đa số video)
  vec2 cp = (vec2(px) + 0.5) / u_sub - 0.5; ivec2 c0 = ivec2(floor(cp)); vec2 f = cp - vec2(c0);
  float y = fetch(u_y, px, u_dim);
  float cb = mix(mix(fetch(u_u, c0, u_cdim), fetch(u_u, c0 + ivec2(1, 0), u_cdim), f.x), mix(fetch(u_u, c0 + ivec2(0, 1), u_cdim), fetch(u_u, c0 + ivec2(1, 1), u_cdim), f.x), f.y);
  float cr = mix(mix(fetch(u_v, c0, u_cdim), fetch(u_v, c0 + ivec2(1, 0), u_cdim), f.x), mix(fetch(u_v, c0 + ivec2(0, 1), u_cdim), fetch(u_v, c0 + ivec2(1, 1), u_cdim), f.x), f.y);
  float s = exp2(u_bits - 8.0);
  float yn, cbn, crn;
  if (u_full > 0.5) { float mx = exp2(u_bits) - 1.0; yn = y / mx; cbn = cb / mx - 0.5; crn = cr / mx - 0.5; }
  else { yn = (y - 16.0 * s) / (219.0 * s); cbn = (cb - 128.0 * s) / (224.0 * s); crn = (cr - 128.0 * s) / (224.0 * s); }
  vec3 e = u_matrix > 0.5 ? vec3(yn + 1.4746 * crn, yn - 0.16455312684366 * cbn - 0.57135312684366 * crn, yn + 1.8814 * cbn)
                          : vec3(yn + 1.5748 * crn, yn - 0.1873 * cbn - 0.4681 * crn, yn + 1.8556 * cbn);
  e = clamp(e, 0.0, 1.0);
  if (u_trc > 1.5) { o = vec4(e, 1.0); return; } // SDR 10/12-bit: chỉ đổi YUV → RGB, giữ đủ độ mịn (đích RGBA16F)
  vec3 lin;
  if (u_trc < 0.5) lin = vec3(pqEotf(e.r), pqEotf(e.g), pqEotf(e.b)) / u_white;
  else { vec3 sc = hlgInv(e); float ys = dot(sc, vec3(0.2627, 0.678, 0.0593)); lin = 1000.0 * pow(ys, 0.2) * sc / u_white; }
  mat3 m = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187); // BT.2020 → BT.709 (cột trước)
  vec3 c = max(m * lin, 0.0);
  float yl = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (u_method < 0.5) {
    float yo = mobius(yl, max(1.0001, u_peak / u_white));
    c = yl > 1e-6 ? c * (yo / yl) : c;
    float over = max(max(c.r, c.g), c.b);
    if (over > 1.0) { float t = clamp((over - 1.0) / (over - yo), 0.0, 1.0); c = mix(c, vec3(yo), t); }
    float yy = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = vec3(yy) + (c - vec3(yy)) * u_sat;
  }
  o = vec4(srgb(c), 1.0);
}`;

const LAYOUTS = { // format → [bit, chroma ngang, chroma dọc]
  I420: [8, 2, 2], I422: [8, 2, 1], I444: [8, 1, 1], I420P10: [10, 2, 2], I422P10: [10, 2, 1], I444P10: [10, 1, 1], I420P12: [12, 2, 2], I422P12: [12, 2, 1], I444P12: [12, 1, 1],
};
export const hdrSupported = (frame) => !!LAYOUTS[frame?.format];

/** Khung có bit sâu hơn 8 (10 / 12-bit) */
export const isDeep = (frame) => (LAYOUTS[frame?.format]?.[0] || 8) > 8;

/** Chép dữ liệu YUV thô của VideoFrame (không đổi màu) → { buf, layout, format, w, h, colorSpace }. reuse: bộ đệm dùng lại nếu đủ lớn */
export async function copyRaw(frame, reuse) {
  if (!LAYOUTS[frame.format]) throw new Error('Định dạng điểm ảnh chưa hỗ trợ: ' + frame.format);
  const n = frame.allocationSize();
  const buf = reuse && reuse.length === n ? reuse : new Uint8Array(n);
  const layout = await frame.copyTo(buf);
  const vr = frame.visibleRect, cs = frame.colorSpace || {};
  return { buf, layout, format: frame.format, w: vr.width, h: vr.height, colorSpace: { matrix: cs.matrix, primaries: cs.primaries, transfer: cs.transfer, fullRange: cs.fullRange } };
}

/**
 * Đổi YUV thô → RGB bằng GPU trong một ngữ cảnh WebGL2 có sẵn (của bộ dựng hình hoặc riêng).
 * params: thông số HDR (tone-map về SDR) hoặc null = SDR (chỉ đổi ma trận màu). Kết quả ghi vào framebuffer đang gắn; caller lo viewport / đích.
 */
export class YuvToRgb {
  constructor(gl) {
    this.gl = gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.tex = [0, 1, 2].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; });
    this.vao = gl.createVertexArray();
    this.loc = {}; for (const n of ['u_y', 'u_u', 'u_v', 'u_dim', 'u_cdim', 'u_sub', 'u_bits', 'u_full', 'u_matrix', 'u_trc', 'u_peak', 'u_white', 'u_sat', 'u_method', 'u_flip']) this.loc[n] = gl.getUniformLocation(p, n);
  }

  /** Tải 3 mặt phẳng lên GPU rồi vẽ một tam giác phủ đích. flip=true: hàng đầu ảnh ở hàng đáy gl. Giữ nguyên trạng thái GL của caller (chương trình, VAO, texture unit 0–2, unpack). */
  draw(raw, params, flip) {
    const fmt = LAYOUTS[raw.format];
    if (!fmt) throw new Error('Định dạng điểm ảnh chưa hỗ trợ: ' + raw.format);
    const gl = this.gl, [bits, sx, sy] = fmt, { buf, layout, w, h } = raw, cw = Math.ceil(w / sx), ch = Math.ceil(h / sy);
    const bytes = bits > 8 ? 2 : 1;
    const keep = { prog: gl.getParameter(gl.CURRENT_PROGRAM), vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING), unit: gl.getParameter(gl.ACTIVE_TEXTURE),
      flipY: gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre: gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL), align: gl.getParameter(gl.UNPACK_ALIGNMENT), blend: gl.isEnabled(gl.BLEND) };
    const bound = [0, 1, 2].map((i) => { gl.activeTexture(gl.TEXTURE0 + i); return gl.getParameter(gl.TEXTURE_BINDING_2D); });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.disable(gl.BLEND);
    [[w, h], [cw, ch], [cw, ch]].forEach(([pw, ph], i) => {
      const { offset, stride } = layout[i];
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]);
      if (bytes === 2) {
        const arr = new Uint16Array(buf.buffer, buf.byteOffset + offset, (stride / 2) * (ph - 1) + pw);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, stride / 2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, pw, ph, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, arr);
      } else { // 8-bit: nới lên 16-bit chặt (không dùng ROW_LENGTH)
        const arr = new Uint16Array(pw * ph);
        for (let r = 0; r < ph; r++) { const o = offset + r * stride; for (let c = 0; c < pw; c++) arr[r * pw + c] = buf[o + c]; }
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, pw, ph, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, arr);
      }
    });
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    const cs = raw.colorSpace || {}, L = this.loc;
    gl.uniform1i(L.u_y, 0); gl.uniform1i(L.u_u, 1); gl.uniform1i(L.u_v, 2);
    gl.uniform2i(L.u_dim, w, h); gl.uniform2i(L.u_cdim, cw, ch); gl.uniform2f(L.u_sub, sx, sy);
    gl.uniform1f(L.u_bits, bits); gl.uniform1f(L.u_full, cs.fullRange ? 1 : 0);
    gl.uniform1f(L.u_matrix, /2020/.test(cs.matrix || '') || /2020/.test(cs.primaries || '') ? 1 : 0);
    gl.uniform1f(L.u_trc, !params ? 2 : params.trc === 'pq' ? 0 : 1);
    if (params) { gl.uniform1f(L.u_peak, params.peak); gl.uniform1f(L.u_white, params.white); gl.uniform1f(L.u_sat, params.sat); gl.uniform1f(L.u_method, params.method === 'clip' ? 1 : 0); }
    gl.uniform1f(L.u_flip, flip ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // trả trạng thái
    [0, 1, 2].forEach((i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, bound[i]); });
    gl.activeTexture(keep.unit); gl.useProgram(keep.prog); gl.bindVertexArray(keep.vao);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, keep.flipY); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, keep.pre); gl.pixelStorei(gl.UNPACK_ALIGNMENT, keep.align);
    if (keep.blend) gl.enable(gl.BLEND);
    return { w, h };
  }
}

/** Bộ chuyển HDR → SDR 8-bit dùng ngữ cảnh WebGL2 riêng (đường cũ: bộ dựng hình không có 16-bit, hoặc xuất PNG / thumbnail) */
export class HdrConverter {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL2 không khả dụng');
    this.yuv = new YuvToRgb(gl);
  }

  /** Chép dữ liệu YUV thô của khung rồi vẽ vào canvas nội bộ. flip=true: hàng đầu ảnh nằm ở hàng đáy gl (dùng khi readPixels). → { w, h } */
  async draw(frame, params, flip) {
    const raw = await copyRaw(frame);
    if (this.canvas.width !== raw.w || this.canvas.height !== raw.h) { this.canvas.width = raw.w; this.canvas.height = raw.h; }
    this.gl.viewport(0, 0, raw.w, raw.h);
    return this.yuv.draw(raw, params, flip);
  }

  /** Chuyển khung HDR → RGBA 8-bit (SDR) vào `out` (hàng trên cùng trước, như copyTo RGBA). out phải có w·h·4 byte */
  async toRgba(frame, params, out) {
    const { w, h } = await this.draw(frame, params, true);
    this.gl.readPixels(0, 0, w, h, this.gl.RGBA, this.gl.UNSIGNED_BYTE, out);
    return { w, h };
  }
  /** Chuyển khung HDR → canvas nội bộ (đứng thẳng; dùng ngay để tải lên texture, canvas sẽ bị ghi đè ở lần gọi sau) */
  async toCanvas(frame, params) { await this.draw(frame, params, false); return this.canvas; }
}

let shared = null;
/** Bộ chuyển dùng chung; null nếu WebGL2 không dùng được */
export function sharedConverter() {
  if (shared === null) { try { shared = new HdrConverter(); } catch (e) { console.warn('HDR:', e); shared = false; } }
  return shared || null;
}
