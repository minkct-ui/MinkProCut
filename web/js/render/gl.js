// Trợ giúp WebGL2: chương trình shader, framebuffer, texture
export const VERT_QUAD = `#version 300 es
in vec2 a_pos;
uniform mat3 u_mat;
out vec2 v_uv;
void main(){ v_uv = a_pos; vec3 p = u_mat * vec3(a_pos, 1.0); gl_Position = vec4(p.xy, 0.0, 1.0); }`;

export const VERT_FULL = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main(){ v_uv = a_pos; gl_Position = vec4(a_pos * 2.0 - 1.0, 0.0, 1.0); }`;

export class Program {
  constructor(gl, vs, fs) {
    this.gl = gl;
    const p = gl.createProgram();
    const v = compile(gl, gl.VERTEX_SHADER, vs);
    const f = compile(gl, gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v); gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    gl.deleteShader(v); gl.deleteShader(f);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p);
      gl.deleteProgram(p);
      throw new Error(log);
    }
    this.p = p;
    this.locs = new Map();
  }
  use() { this.gl.useProgram(this.p); return this; }
  loc(name) {
    if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.p, name));
    return this.locs.get(name);
  }
  /** Đặt uniform theo kiểu suy luận: số → float, mảng 2/3/4 → vec, {i:n} → int, {fv:[...]} → float[] */
  set(u) {
    const gl = this.gl;
    for (const [k, v] of Object.entries(u)) {
      const l = this.loc(k);
      if (l == null || v == null) continue;
      if (typeof v === 'number' || typeof v === 'boolean') gl.uniform1f(l, +v);
      else if (v.i !== undefined) gl.uniform1i(l, v.i);
      else if (v.fv) gl.uniform1fv(l, v.fv);
      else if (v.fv4) gl.uniform4fv(l, v.fv4);
      else if (v.fv3) gl.uniform3fv(l, v.fv3);
      else if (v.m3) gl.uniformMatrix3fv(l, false, v.m3);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
      else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    }
    return this;
  }
  dispose() { this.gl.deleteProgram(this.p); }
}

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(log);
  }
  return s;
}

export class FBO {
  /** hp = true: RGBA16F (nửa độ chính xác float, cần EXT_color_buffer_float) — chỉnh màu nhiều lượt không bể dải, giữ được giá trị ngoài 0…1.
   *  hp = 32: RGBA32F (đọc số liệu chính xác về CPU, vd. mã 10-bit khi xuất) */
  constructor(gl, w, h, hp = false) {
    this.gl = gl; this.w = w; this.h = h; this.hp = hp;
    this.tex = createTexture(gl);
    if (hp === 32) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    else if (hp) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  bind(clear = false) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, this.w, this.h);
    if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  dispose() { this.gl.deleteFramebuffer(this.fb); this.gl.deleteTexture(this.tex); }
}

export function createTexture(gl) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/** Ma trận 3x3 (cột) biến quad đơn vị [0,1]² thành hình chữ nhật xoay trong toạ độ clip */
export function quadMatrix(cx, cy, w, h, rotDeg, W, H) {
  const r = (rotDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  // local = ((ax-0.5)*w, (0.5-ay)*h)  (pixel, trục y hướng xuống)
  // xoay: X = lx*c - ly*s + cx ; Y = lx*s + ly*c + cy
  // clip: x = X/W*2-1 ; y = 1 - Y/H*2
  // X = (a.x-0.5)*w*c - (0.5-a.y)*h*s + cx = a.x*(w c) + a.y*(h s) + [-0.5 w c - 0.5 h s + cx]
  // Y = (a.x-0.5)*w*s + (0.5-a.y)*h*c + cy = a.x*(w s) - a.y*(h c) + [-0.5 w s + 0.5 h c + cy]
  const Xa = w * c, Xb = h * s, Xc = -0.5 * w * c - 0.5 * h * s + cx;
  const Ya = w * s, Yb = -h * c, Yc = -0.5 * w * s + 0.5 * h * c + cy;
  const sx = 2 / W, sy = -2 / H;
  return new Float32Array([
    Xa * sx, Ya * sy, 0,
    Xb * sx, Yb * sy, 0,
    Xc * sx - 1, Yc * sy + 1, 1,
  ]);
}
