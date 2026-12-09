import { bakeCurves, bakeWheels, bakeHsl } from '../core/curves.js';
// Thư viện shader: lớp (layer), chỉnh màu, bộ lọc, hiệu ứng, chuyển cảnh, hoà trộn
import { EXTRA_EFFECTS, EXTRA_TRANSITIONS, EFFECT_CAT_OVERRIDE } from './fxlib.js';
import { MORE_TRANSITIONS, TRANSITION_CATS, POPULAR_TRANSITIONS } from './fxtrans.js';
export { TRANSITION_CATS, POPULAR_TRANSITIONS };
export const HEAD = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_res;
uniform float u_time;
float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(rand(i), rand(i+vec2(1,0)), u.x), mix(rand(i+vec2(0,1)), rand(i+vec2(1,1)), u.x), u.y); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y); float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0*d + e)), d / (q.x + e), q.x); }
vec3 hsv2rgb(vec3 c){ vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y); }
vec4 unpremul(vec4 c){ return c.a > 0.0001 ? vec4(c.rgb / c.a, c.a) : vec4(0.0); }
vec4 premul(vec4 c){ return vec4(c.rgb * c.a, c.a); }
`;

// u_g: 0 exposure,1 brightness,2 contrast,3 saturation,4 vibrance,5 temperature,6 tint,7 hue,
//      8 highlights,9 shadows,10 fade,11 vignette,12 grain,13 sharpen,14 shadowTintAmt,15 highTintAmt
export const GRADE = `
uniform float u_g[16];
uniform vec3 u_shadowTint;
uniform vec3 u_highTint;
uniform vec4 u_cv[65];
uniform float u_cvOn;
uniform vec4 u_wh[3];
uniform float u_whOn;
uniform vec3 u_hsl[8];
uniform float u_hslOn;
const float HSL_HUE[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 280.0, 320.0);
vec4 cvAt(float x){ float f = clamp(x, 0.0, 1.0) * 64.0; int i = int(floor(f)); int j = min(i + 1, 64); return mix(u_cv[i], u_cv[j], f - float(i)); }
vec3 grade(vec3 c, vec2 uv){
  c *= pow(2.0, u_g[0] * 1.5);
  c += u_g[1] * 0.25;
  c = (c - 0.5) * (1.0 + u_g[2]) + 0.5;
  c.r += u_g[5] * 0.12; c.b -= u_g[5] * 0.12; c.g += u_g[6] * 0.10;
  float l = luma(c);
  c += u_g[9] * 0.3 * (1.0 - smoothstep(0.0, 0.55, l));
  c += u_g[8] * 0.3 * smoothstep(0.45, 1.0, l);
  if (abs(u_g[7]) > 0.001) { vec3 h = rgb2hsv(clamp(c, 0.0, 1.0)); h.x = fract(h.x + u_g[7] * 0.5); c = hsv2rgb(h); }
  l = luma(c);
  c = mix(vec3(l), c, 1.0 + u_g[3]);
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + u_g[4] * (1.0 - clamp(mx - mn, 0.0, 1.0)));
  l = clamp(luma(c), 0.0, 1.0);
  c += (u_shadowTint - 0.5) * u_g[14] * (1.0 - l) * 0.8;
  c += (u_highTint - 0.5) * u_g[15] * l * 0.8;
  if (u_whOn > 0.5) { // cân bằng màu 3 vùng: tối cộng, giữa nhân, sáng nhân
    float lw = clamp(luma(c), 0.0, 1.0);
    float wS = (1.0 - lw) * (1.0 - lw), wM = 4.0 * lw * (1.0 - lw), wH = lw * lw;
    c += wS * (u_wh[0].rgb * 0.5 + u_wh[0].a * 0.3);
    c *= vec3(1.0) + wM * (u_wh[1].rgb * 0.8 + u_wh[1].a * 0.5);
    c *= vec3(1.0) + wH * (u_wh[2].rgb * 0.8 + u_wh[2].a * 0.5);
  }
  if (u_hslOn > 0.5) { // HSL theo 8 dải màu
    vec3 hv = rgb2hsv(clamp(c, 0.0, 1.0));
    float hd = hv.x * 360.0, dh = 0.0, ds = 0.0, dl = 0.0;
    for (int i = 0; i < 8; i++) {
      float d = abs(hd - HSL_HUE[i]); d = min(d, 360.0 - d);
      float w = max(0.0, 1.0 - d / 45.0);
      dh += w * u_hsl[i].x; ds += w * u_hsl[i].y; dl += w * u_hsl[i].z;
    }
    float sat = smoothstep(0.04, 0.3, hv.y); // vùng xám không bị ảnh hưởng
    hv.x = fract(hv.x + dh * sat * (30.0 / 360.0));
    hv.z = clamp(hv.z * (1.0 + dl * sat * 0.6), 0.0, 1.0);
    c = hsv2rgb(hv);
    c = mix(vec3(luma(c)), c, clamp(1.0 + ds * sat, 0.0, 3.0)); // bão hoà: trộn về độ sáng cảm nhận (đỏ giảm bão hoà → xám, không phải trắng)
  }
  if (u_cvOn > 0.5) { // đường cong màu: từng kênh rồi đường cong sáng chung
    vec3 cc = clamp(c, 0.0, 1.0);
    vec3 t = vec3(cvAt(cc.r).r, cvAt(cc.g).g, cvAt(cc.b).b);
    c = vec3(cvAt(t.r).a, cvAt(t.g).a, cvAt(t.b).a);
  }
  c = c * (1.0 - u_g[10] * 0.35) + u_g[10] * 0.12;
  float v = smoothstep(0.25, 0.95, length((uv - 0.5) * vec2(1.25, 1.0)) * 1.3);
  c = u_g[11] >= 0.0 ? c * (1.0 - u_g[11] * v) : mix(c, vec3(1.0), -u_g[11] * v);
  c += (rand(uv * u_res + fract(u_time) * 91.7) - 0.5) * u_g[12] * 0.25;
  return clamp(c, 0.0, 1.0);
}
`;

export const LAYER_FS = HEAD + GRADE + `
uniform sampler2D u_tex;
uniform vec4 u_crop;
uniform vec2 u_flip;
uniform float u_opacity;
uniform vec2 u_texel;
uniform float u_doGrade;
uniform float u_chroma;
uniform vec3 u_key;
uniform float u_sim, u_smooth, u_spill;
uniform float u_maskType;
uniform vec4 u_mask;
uniform float u_maskRot, u_maskFeather, u_maskRound, u_maskInv;
uniform vec2 u_size;
uniform sampler2D u_bg; uniform vec3 u_bgp; uniform float u_bgInv;
uniform sampler2D u_pm; uniform vec2 u_pmp; // mặt nạ vẽ tay: x = bật, y = đảo ngược
uniform vec4 u_pmt; uniform vec2 u_pmc; // bám mặt nạ vẽ tay: (dịch x, dịch y, xoay rad theo chiều kim đồng hồ, phóng) quanh trọng tâm u_pmc (toạ độ 0..1, y xuống)
vec2 chromaVec(vec3 c){ return vec2(-0.1687*c.r - 0.3313*c.g + 0.5*c.b, 0.5*c.r - 0.4187*c.g - 0.0813*c.b); }
float maskAlpha(vec2 uv){
  if (u_maskType < 0.5) return 1.0;
  float asp = u_size.x / max(u_size.y, 1.0);
  vec2 p = uv - vec2(u_mask.x, 1.0 - u_mask.y);
  p.x *= asp;
  float r = -u_maskRot * 0.0174533; float cr = cos(r), sr = sin(r);
  p = vec2(p.x*cr - p.y*sr, p.x*sr + p.y*cr);
  vec2 hs = u_mask.zw * 0.5 * vec2(asp, 1.0);
  float d;
  if (u_maskType < 1.5) { float rr = u_maskRound * min(hs.x, hs.y); vec2 q = abs(p) - hs + rr; d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rr; }
  else if (u_maskType < 2.5) { d = (length(p / max(hs, vec2(1e-4))) - 1.0) * min(hs.x, hs.y); }
  else if (u_maskType < 3.5) { d = p.y; }
  else { d = abs(p.y) - hs.y; }
  float f = max(u_maskFeather, 0.002);
  float a = 1.0 - smoothstep(-f, f, d);
  return u_maskInv > 0.5 ? 1.0 - a : a;
}
void main(){
  vec2 uv = v_uv;
  if (u_flip.x > 0.5) uv.x = 1.0 - uv.x;
  if (u_flip.y > 0.5) uv.y = 1.0 - uv.y;
  vec2 tuv = mix(u_crop.xy, u_crop.zw, uv);
  vec4 c = texture(u_tex, tuv);
  if (abs(u_g[13]) > 0.001) {
    vec4 b = (texture(u_tex, tuv + vec2(u_texel.x, 0.0)) + texture(u_tex, tuv - vec2(u_texel.x, 0.0))
            + texture(u_tex, tuv + vec2(0.0, u_texel.y)) + texture(u_tex, tuv - vec2(0.0, u_texel.y))) * 0.25;
    c = clamp(c + (c - b) * u_g[13] * 3.0, 0.0, 1.0);
  }
  c = unpremul(c);
  if (u_chroma > 0.5) {
    float d = distance(chromaVec(c.rgb), chromaVec(u_key));
    float a = smoothstep(u_sim * 0.5, u_sim * 0.5 + u_smooth * 0.5 + 0.001, d);
    c.a *= a;
    float sp = 1.0 - smoothstep(u_sim * 0.5, u_sim * 0.5 + 0.25, d);
    c.rgb = mix(c.rgb, vec3(luma(c.rgb)), sp * u_spill);
  }
  if (u_bgp.x > 0.5) {
    float bm = texture(u_bg, tuv).r;
    if (u_bgInv > 0.5) bm = 1.0 - bm;
    c.a *= smoothstep(u_bgp.y, u_bgp.z, bm);
  }
  if (u_doGrade > 0.5) c.rgb = grade(c.rgb, v_uv);
  if (u_pmp.x > 0.5) {
    vec2 pq = vec2(v_uv.x, 1.0 - v_uv.y);
    if (u_pmt.x != 0.0 || u_pmt.y != 0.0 || u_pmt.z != 0.0 || u_pmt.w != 1.0) { // mặt nạ đã bị dời: lấy mẫu ngược
      float asp = u_size.x / max(u_size.y, 1.0); vec2 r = (pq - u_pmc - u_pmt.xy) * vec2(asp, 1.0);
      float cs = cos(-u_pmt.z), sn = sin(-u_pmt.z); r = vec2(r.x * cs - r.y * sn, r.x * sn + r.y * cs) / max(u_pmt.w, 1e-3);
      pq = u_pmc + r / vec2(asp, 1.0);
    }
    float pm = pq.x < 0.0 || pq.x > 1.0 || pq.y < 0.0 || pq.y > 1.0 ? 0.0 : texture(u_pm, pq).r;
    c.a *= u_pmp.y > 0.5 ? 1.0 - pm : pm;
  }
  c.a *= maskAlpha(v_uv) * u_opacity;
  outColor = vec4(clamp(c.rgb, 0.0, 1.0) * c.a, c.a);
}`;

/** Nội suy khung (slow-motion): trộn A và B tại f, tuỳ chọn kéo theo vector chuyển động theo khối (u_flow: texture RG32F gx×gy, hàng 0 ở TRÊN ảnh, vx / vy chuẩn hoá) */
export const INTERP_FS = HEAD + `
uniform sampler2D u_a; uniform sampler2D u_b; uniform sampler2D u_flow; uniform float u_f; uniform float u_useFlow; uniform vec2 u_grid;
// vector chuyển động (hệ toạ độ uv) của khối chứa điểm p, định nghĩa trong toạ độ của khung A
vec3 flowAt(vec2 p){
  ivec2 g = ivec2(u_grid + 0.5);
  ivec2 ix = clamp(ivec2(int(p.x * u_grid.x), int((1.0 - p.y) * u_grid.y)), ivec2(0), g - 1);
  vec3 t = texelFetch(u_flow, ix, 0).rgb;
  return vec3(t.x, -t.y, t.z); // trục y của ảnh hướng xuống, của uv hướng lên; z = độ tin cậy
}
void main(){
  vec2 p = v_uv, v = vec2(0.0); float conf = 1.0;
  if (u_useFlow > 0.5) {
    // tìm điểm p của khung A sao cho p + f·v(p) = v_uv (lặp điểm bất động; vật chuyển động nên vector phải tra ở chỗ vật ĐANG Ở trong A)
    for (int i = 0; i < 3; i++) { v = flowAt(p).xy; p = v_uv - u_f * v; }
    vec3 t = flowAt(p); v = t.xy; conf = t.z;
  }
  vec4 A = texture(u_a, p);
  vec4 B = texture(u_b, p + v);
  vec4 o = mix(A, B, u_f);
  if (u_useFlow > 0.5) {
    // che khuất / vector sai: hai mẫu đã dịch theo chuyển động vẫn khác hẳn nhau VÀ khối khớp kém → không trộn (gây bóng mờ), lấy khung gần hơn tại chỗ không dịch
    float d = length(A.rgb - B.rgb);
    float bad = smoothstep(0.4, 0.8, d) * (1.0 - smoothstep(0.15, 0.4, conf));
    vec4 near = u_f < 0.5 ? texture(u_a, v_uv) : texture(u_b, v_uv);
    o = mix(o, near, bad);
  }
  outColor = o;
}`;

export const COPY_FS = HEAD + `
uniform sampler2D u_tex; uniform float u_opacity;
void main(){ outColor = texture(u_tex, v_uv) * u_opacity; }`;

/** Xuất nền trong suốt: màu "thẳng" (chia ngược alpha, alpha = 1) hoặc ma trận alpha (xám = alpha). Dựng theo 2 lượt rồi FFmpeg ghép bằng alphamerge. */
export const STRAIGHT_FS = HEAD + `
uniform sampler2D u_tex; uniform float u_opacity;
void main(){ vec4 c = texture(u_tex, v_uv); outColor = vec4(c.a > 0.0 ? clamp(c.rgb / c.a, 0.0, 1.0) : vec3(0.0), 1.0); }`;
export const MATTE_FS = HEAD + `
uniform sampler2D u_tex; uniform float u_opacity;
void main(){ float a = texture(u_tex, v_uv).a; outColor = vec4(a, a, a, 1.0); }`;

export const SOLID_FS = HEAD + `
uniform vec4 u_color;
void main(){ outColor = u_color; }`;

export const BLUR_FS = HEAD + `
uniform sampler2D u_tex; uniform vec2 u_dir; uniform float u_radius;
void main(){
  vec4 s = vec4(0.0); float ws = 0.0;
  for (int i = -12; i <= 12; i++) {
    float x = float(i) / 12.0; float w = exp(-x * x * 2.5);
    s += texture(u_tex, v_uv + u_dir * x * u_radius / u_res) * w; ws += w;
  }
  outColor = s / ws;
}`;

// Pass chỉnh màu toàn khung (dùng cho lớp điều chỉnh)
export const GRADE_FS = HEAD + GRADE + `
uniform sampler2D u_tex; uniform float u_mix;
void main(){
  vec4 o = texture(u_tex, v_uv);
  vec4 c = unpremul(o);
  if (abs(u_g[13]) > 0.001) {
    vec2 t = 1.0 / u_res;
    vec4 b = (texture(u_tex, v_uv + vec2(t.x,0)) + texture(u_tex, v_uv - vec2(t.x,0)) + texture(u_tex, v_uv + vec2(0,t.y)) + texture(u_tex, v_uv - vec2(0,t.y))) * 0.25;
    c.rgb = clamp(c.rgb + (c.rgb - unpremul(b).rgb) * u_g[13] * 3.0, 0.0, 1.0);
  }
  c.rgb = grade(c.rgb, v_uv);
  outColor = mix(o, premul(c), u_mix);
}`;

// Chỉnh màu theo node: một node màu = bộ chỉnh màu đầy đủ (GRADE) + bộ chọn vùng (qualifier: sắc · bão hoà · độ sáng) + mức trộn
//   u_qa = (sắc tâm °, nửa độ rộng °, độ mềm °, bật) · u_qb = (bão hoà từ, đến, mềm, đảo) · u_qc = (sáng từ, đến, mềm, xem mặt nạ)
export const NODE_FS = HEAD + GRADE + `
uniform sampler2D u_tex; uniform float u_mix;
uniform vec4 u_qa, u_qb, u_qc;
float band(float x, float lo, float hi, float soft){ return smoothstep(lo - soft, lo, x) * (1.0 - smoothstep(hi, hi + soft, x)); }
void main(){
  vec4 o = texture(u_tex, v_uv);
  vec4 s = unpremul(o);
  vec3 c = s.rgb;
  float key = 1.0;
  if (u_qa.w > 0.5) {
    vec3 hv = rgb2hsv(clamp(c, 0.0, 1.0));
    float hd = abs(hv.x * 360.0 - u_qa.x); hd = min(hd, 360.0 - hd);
    float kh = (1.0 - smoothstep(u_qa.y, u_qa.y + max(u_qa.z, 0.5), hd)) * smoothstep(0.02, 0.1, hv.y); // vùng xám không có sắc → không chọn theo sắc
    if (u_qa.y >= 179.5) kh = 1.0; // dải sắc phủ hết vòng màu: bỏ khoá sắc (cho phép chọn thuần theo bão hoà / sáng)
    key = kh * band(hv.y, u_qb.x, u_qb.y, max(u_qb.z, 1e-3)) * band(luma(c), u_qc.x, u_qc.y, max(u_qc.z, 1e-3));
    if (u_qb.w > 0.5) key = 1.0 - key;
  }
  if (u_qc.w > 0.5) { outColor = vec4(vec3(key) * s.a, s.a); return; } // xem mặt nạ (trắng = được chọn)
  if (abs(u_g[13]) > 0.001) {
    vec2 t = 1.0 / u_res;
    vec4 b = (texture(u_tex, v_uv + vec2(t.x,0)) + texture(u_tex, v_uv - vec2(t.x,0)) + texture(u_tex, v_uv + vec2(0,t.y)) + texture(u_tex, v_uv - vec2(0,t.y))) * 0.25;
    c = clamp(c + (c - unpremul(b).rgb) * u_g[13] * 3.0, 0.0, 1.0);
  }
  vec3 g = grade(c, v_uv);
  outColor = premul(vec4(mix(s.rgb, g, clamp(key * u_mix, 0.0, 1.0)), s.a));
}`;

/**
 * Chỉnh màu theo node trong không gian TUYẾN TÍNH (scene-linear, gam Rec.709/sRGB): ảnh đổi sang ánh sáng tuyến tính trước đồ thị, mỗi node
 * giữ giá trị > 1 (vùng cháy sáng lấy lại được ở node sau), đổi về sRGB ở cuối. Phơi sáng / trộn / làm mờ đúng vật lý; tương phản xoay quanh
 * xám 18%. Thao tác "theo cảm nhận" (đường cong, HSL, xoay sắc, chọn vùng theo sắc / sáng, trọng số vùng tối / sáng) tính trên giá trị sRGB
 * tương ứng nên vẫn dễ chỉnh như cũ. Chỉ dùng khi đường dựng 16-bit float bật (8-bit thì vùng tối bể dải nặng).
 */
export const LIN_FNS = `
vec3 s2l(vec3 c){ return mix(c / 12.92, pow((max(c, 0.0) + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 l2s(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
`;
export const TO_LINEAR_FS = HEAD + LIN_FNS + `
uniform sampler2D u_tex;
void main(){ vec4 s = unpremul(texture(u_tex, v_uv)); outColor = premul(vec4(s2l(clamp(s.rgb, 0.0, 1.0)), s.a)); }`;
export const FROM_LINEAR_FS = HEAD + LIN_FNS + `
uniform sampler2D u_tex;
void main(){ vec4 s = unpremul(texture(u_tex, v_uv)); outColor = premul(vec4(clamp(l2s(s.rgb), 0.0, 1.0), s.a)); }`;
function linearize(src, pairs) {
  for (const [a, b, all] of pairs) {
    if (!src.includes(a)) { console.warn('Shader tuyến tính: không tìm thấy', a); continue; }
    src = all ? src.split(a).join(b) : src.replace(a, b);
  }
  return src;
}
export const NODE_LIN_FS = linearize(NODE_FS.replace(HEAD, HEAD + LIN_FNS), [
  ['c = (c - 0.5) * (1.0 + u_g[2]) + 0.5;', 'c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(1.0 + u_g[2]));'],
  ['float l = luma(c);', 'float l = luma(l2s(c));'],
  ['rgb2hsv(clamp(c, 0.0, 1.0))', 'rgb2hsv(clamp(l2s(c), 0.0, 1.0))', true],
  ['c = hsv2rgb(h);', 'c = s2l(hsv2rgb(h));'],
  ['c = hsv2rgb(hv);', 'c = s2l(hsv2rgb(hv));'],
  ['l = clamp(luma(c), 0.0, 1.0);', 'l = clamp(luma(l2s(c)), 0.0, 1.0);'],
  ['float lw = clamp(luma(c), 0.0, 1.0);', 'float lw = clamp(luma(l2s(c)), 0.0, 1.0);'],
  ['vec3 cc = clamp(c, 0.0, 1.0);', 'vec3 cc = clamp(l2s(c), 0.0, 1.0);'],
  ['c = vec3(cvAt(t.r).a, cvAt(t.g).a, cvAt(t.b).a);', 'c = s2l(vec3(cvAt(t.r).a, cvAt(t.g).a, cvAt(t.b).a));'],
  ['return clamp(c, 0.0, 1.0);', 'return max(c, 0.0);'],
  ['band(luma(c), u_qc.x', 'band(luma(l2s(c)), u_qc.x'],
  ['c = clamp(c + (c - unpremul(b).rgb) * u_g[13] * 3.0, 0.0, 1.0);', 'c = max(c + (c - unpremul(b).rgb) * u_g[13] * 3.0, 0.0);'],
]);

// Node trộn: tối đa 4 đầu vào, hệ số u_gain[i]; u_mode 0 trung bình có trọng số · 1 cộng · 2 screen · 3 nhân
export const MIXER_FS = HEAD + `
uniform sampler2D u_t0, u_t1, u_t2, u_t3;
uniform float u_n, u_mode; uniform float u_gain[4];
void main(){
  vec4 a[4];
  a[0] = unpremul(texture(u_t0, v_uv)); a[1] = unpremul(texture(u_t1, v_uv)); a[2] = unpremul(texture(u_t2, v_uv)); a[3] = unpremul(texture(u_t3, v_uv));
  int n = int(u_n + 0.5);
  vec3 r = vec3(0.0); float al = 0.0, wsum = 0.0;
  if (u_mode > 2.5) r = vec3(1.0); else if (u_mode > 1.5) r = vec3(1.0);
  for (int i = 0; i < 4; i++) {
    if (i >= n) break;
    float g = u_gain[i];
    if (u_mode < 0.5) { r += a[i].rgb * g; wsum += g; }
    else if (u_mode < 1.5) r += a[i].rgb * g;
    else if (u_mode < 2.5) r *= (1.0 - clamp(a[i].rgb * g, 0.0, 1.0));
    else r *= mix(vec3(1.0), a[i].rgb, clamp(g, 0.0, 1.0));
    al = max(al, a[i].a);
  }
  if (u_mode < 0.5) r /= max(wsum, 1e-4);
  else if (u_mode > 1.5 && u_mode < 2.5) r = 1.0 - r;
  outColor = premul(vec4(clamp(r, 0.0, 1.0), al));
}`;

export const BLEND_MODES = {
  normal: 'Bình thường', multiply: 'Nhân (Multiply)', screen: 'Màn hình (Screen)', overlay: 'Phủ (Overlay)',
  softlight: 'Ánh sáng dịu', hardlight: 'Ánh sáng gắt', add: 'Cộng sáng (Add)', lighten: 'Làm sáng', darken: 'Làm tối',
  difference: 'Khác biệt', colordodge: 'Né màu', colorburn: 'Đốt màu',
};

export const BLEND_FS = HEAD + `
uniform sampler2D u_base; uniform sampler2D u_top; uniform float u_mode;
vec3 blendf(vec3 b, vec3 s, float m){
  if (m < 0.5) return s;
  if (m < 1.5) return b * s;
  if (m < 2.5) return 1.0 - (1.0 - b) * (1.0 - s);
  if (m < 3.5) return mix(2.0*b*s, 1.0 - 2.0*(1.0-b)*(1.0-s), step(0.5, b));
  if (m < 4.5) return mix(2.0*b*s + b*b*(1.0-2.0*s), sqrt(b)*(2.0*s-1.0) + 2.0*b*(1.0-s), step(0.5, s));
  if (m < 5.5) return mix(2.0*b*s, 1.0 - 2.0*(1.0-b)*(1.0-s), step(0.5, s));
  if (m < 6.5) return min(b + s, 1.0);
  if (m < 7.5) return max(b, s);
  if (m < 8.5) return min(b, s);
  if (m < 9.5) return abs(b - s);
  if (m < 10.5) return min(b / max(1.0 - s, 0.001), 1.0);
  return 1.0 - min((1.0 - b) / max(s, 0.001), 1.0);
}
void main(){
  vec4 B = texture(u_base, v_uv); vec4 S = texture(u_top, v_uv);
  vec3 b = unpremul(B).rgb; vec3 s = unpremul(S).rgb;
  vec3 r = blendf(b, s, u_mode);
  // công thức hoà trộn chuẩn W3C với alpha
  vec3 c = S.a * (1.0 - B.a) * s + S.a * B.a * r + (1.0 - S.a) * B.a * b;
  float a = S.a + B.a * (1.0 - S.a);
  outColor = vec4(c, a);
}`;
export const BLEND_INDEX = Object.fromEntries(Object.keys(BLEND_MODES).map((k, i) => [k, i]));

// ================== BỘ LỌC MÀU (preset chỉnh màu) ==================
// Giá trị theo thang -100..100 cộng vào chỉnh màu của clip, nhân với cường độ
export const FILTERS = {
  none: { name: 'Gốc', p: {} },
  vivid: { name: 'Sống động', p: { saturation: 30, contrast: 15, vibrance: 25 } },
  cinematic: { name: 'Điện ảnh', p: { contrast: 18, saturation: -12, fade: 6 }, st: ['#00a0a0', 35], ht: ['#ff9a3c', 28] },
  vintage: { name: 'Cổ điển', p: { saturation: -25, fade: 30, temperature: 18, vignette: 30, grain: 20 }, st: ['#3a5a7a', 18], ht: ['#ffd9a0', 22] },
  bw: { name: 'Đen trắng', p: { saturation: -100, contrast: 20 } },
  noir: { name: 'Noir', p: { saturation: -100, contrast: 50, vignette: 45, exposure: -10 } },
  sepia: { name: 'Nâu đỏ', p: { saturation: -100, contrast: 5 }, st: ['#5a3a1e', 45], ht: ['#d8b07e', 60] },
  warm: { name: 'Ấm áp', p: { temperature: 35, tint: 5, vibrance: 10 } },
  cool: { name: 'Lạnh', p: { temperature: -35, tint: -3 } },
  sunset: { name: 'Hoàng hôn', p: { temperature: 40, tint: 10, saturation: 15 }, ht: ['#ff7e5f', 35] },
  moon: { name: 'Ánh trăng', p: { temperature: -40, exposure: -15, saturation: -30 }, st: ['#1e2a5a', 35] },
  kodak: { name: 'Phim Kodak', p: { contrast: 10, temperature: 15, saturation: 10, grain: 10 }, ht: ['#ffe0a0', 18] },
  fuji: { name: 'Phim Fuji', p: { tint: -10, saturation: 5 }, st: ['#2e6b5a', 25], ht: ['#f0f0d0', 12] },
  matte: { name: 'Mờ sương', p: { fade: 45, contrast: -15, saturation: -15 } },
  cyber: { name: 'Cyberpunk', p: { contrast: 22, saturation: 20 }, st: ['#00e5ff', 45], ht: ['#ff2bd6', 45] },
  neon: { name: 'Neon đêm', p: { exposure: -10, saturation: 40, contrast: 25 }, st: ['#3b0a7a', 40] },
  pastel: { name: 'Hồng pastel', p: { fade: 20, tint: 15, saturation: -10 }, ht: ['#ffc0d9', 40] },
  mint: { name: 'Xanh mint', p: { temperature: -10, tint: -15, fade: 10 }, ht: ['#b9fbc0', 30] },
  korea: { name: 'Hàn Quốc', p: { exposure: 10, contrast: -10, saturation: -5, fade: 15 }, ht: ['#fff1f6', 18] },
  food: { name: 'Ẩm thực', p: { saturation: 25, temperature: 15, contrast: 10, vibrance: 20 } },
  landscape: { name: 'Phong cảnh', p: { vibrance: 40, contrast: 15, highlights: -20, shadows: 20 } },
  portrait: { name: 'Chân dung', p: { highlights: -10, shadows: 12, temperature: 8, vibrance: -5 } },
  drama: { name: 'Kịch tính', p: { contrast: 40, saturation: -20, vignette: 40, highlights: -20 } },
  hdr: { name: 'HDR', p: { shadows: 50, highlights: -50, contrast: 20, vibrance: 30, sharpen: 30 } },
  polaroid: { name: 'Polaroid', p: { fade: 25, temperature: 10, tint: -5, vignette: 20 }, st: ['#304060', 22], ht: ['#fff0c0', 22] },
  lomo: { name: 'Lomo', p: { saturation: 30, contrast: 30, vignette: 70 } },
  retro80: { name: 'Retro 80s', p: { grain: 25, fade: 15 }, st: ['#4b1d6b', 40], ht: ['#ffb347', 35] },
  forest: { name: 'Rừng xanh', p: { tint: -12, saturation: 10, shadows: 10 }, st: ['#1d4d2b', 30] },
  golden: { name: 'Giờ vàng', p: { temperature: 30, exposure: 5, highlights: 10 }, ht: ['#ffcf70', 40] },
  bleach: { name: 'Tẩy màu', p: { saturation: -45, contrast: 35, highlights: 10 } },
};

export const ADJUST_KEYS = ['exposure', 'brightness', 'contrast', 'saturation', 'vibrance', 'temperature', 'tint', 'hue',
  'highlights', 'shadows', 'fade', 'vignette', 'grain', 'sharpen'];
export const ADJUST_LABELS = {
  exposure: 'Phơi sáng', brightness: 'Độ sáng', contrast: 'Tương phản', saturation: 'Bão hoà', vibrance: 'Sống động',
  temperature: 'Nhiệt độ màu', tint: 'Sắc thái', hue: 'Xoay màu (Hue)', highlights: 'Vùng sáng', shadows: 'Vùng tối',
  fade: 'Bạc màu', vignette: 'Tối góc', grain: 'Hạt nhiễu', sharpen: 'Độ nét',
};

/** Ghép chỉnh màu của clip + bộ lọc → uniform */
export function gradeUniforms(adjust, filter) {
  const f = FILTERS[filter?.id] || FILTERS.none;
  const k = filter?.intensity ?? 1;
  const g = new Array(16).fill(0);
  let any = false;
  ADJUST_KEYS.forEach((key, i) => {
    const v = ((adjust?.[key] || 0) + (f.p[key] || 0) * k) / 100;
    g[i] = v;
    if (Math.abs(v) > 1e-4) any = true;
  });
  const hx = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  let st = [0.5, 0.5, 0.5], ht = [0.5, 0.5, 0.5];
  if (f.st) { st = hx(f.st[0]); g[14] = (f.st[1] / 100) * k; any = true; }
  if (f.ht) { ht = hx(f.ht[0]); g[15] = (f.ht[1] / 100) * k; any = true; }
  const cv = bakeCurves(adjust?.curves), wh = bakeWheels(adjust?.wheels), hs = bakeHsl(adjust?.hsl);
  if (cv || wh || hs) any = true;
  return { any, u: { u_g: { fv: g }, u_shadowTint: st, u_highTint: ht, u_cvOn: cv ? 1 : 0, u_whOn: wh ? 1 : 0, u_hslOn: hs ? 1 : 0,
    ...(cv ? { u_cv: { fv4: cv } } : {}), ...(wh ? { u_wh: { fv4: wh } } : {}), ...(hs ? { u_hsl: { fv3: hs } } : {}) } };
}

// ================== HIỆU ỨNG ==================
// Mỗi hiệu ứng: thân GLSL định nghĩa vec4 effect(vec2 uv); tham số ánh xạ vào p0..p5 (gói trong Kho chỉ ≤ 4), màu vào c0,c1
export const FX_HEAD = HEAD + `
uniform sampler2D u_tex;
uniform float u_intensity;
uniform float p0, p1, p2, p3, p4, p5;
uniform vec3 c0, c1;
vec4 tex(vec2 uv){ return texture(u_tex, uv); }
`;
export const FX_MAIN = `
void main(){ vec4 o = texture(u_tex, v_uv); vec4 e = effect(v_uv); outColor = mix(o, e, clamp(u_intensity, 0.0, 1.0)); }`;

const P = (name, label, min, max, def, step = 1) => ({ name, label, min, max, def, step });
const C = (name, label, def) => ({ name, label, type: 'color', def });

export const EFFECTS = {
  blur: { name: 'Làm mờ', cat: 'Cơ bản', icon: '🌫️', special: 'blur', params: [P('radius', 'Bán kính', 0, 80, 14)] },
  glitch: { name: 'Glitch số', cat: 'Retro', icon: '📺', params: [P('amount', 'Mức', 0, 100, 50), P('speed', 'Tốc độ', 1, 30, 10)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0; float t = floor(u_time * speed);
  float line = floor(uv.y * 24.0);
  float blk = step(1.0 - a * 0.6, rand(vec2(t, line)));
  vec2 u = uv + vec2((rand(vec2(t + 3.0, line)) - 0.5) * 0.15 * a * blk, 0.0);
  float off = 0.012 * a * (0.5 + rand(vec2(t, 7.0)));
  vec4 c = tex(u); c.r = tex(u + vec2(off, 0.0)).r; c.b = tex(u - vec2(off, 0.0)).b;
  if (rand(vec2(t, floor(uv.y * 90.0))) > 1.0 - a * 0.05) c.rgb = c.a - c.rgb;
  return c;
}` },
  rgbsplit: { name: 'Tách màu RGB', cat: 'Retro', icon: '🌈', params: [P('amount', 'Độ lệch', 0, 100, 30), P('angle', 'Góc', 0, 360, 0)], glsl: `
vec4 effect(vec2 uv){
  float r = angle * 0.0174533; vec2 d = vec2(cos(r), sin(r)) * amount * 0.0006;
  vec4 c = tex(uv); return vec4(tex(uv + d).r, c.g, tex(uv - d).b, max(c.a, max(tex(uv+d).a, tex(uv-d).a)));
}` },
  vhs: { name: 'Băng VHS', cat: 'Retro', icon: '📼', params: [P('amount', 'Mức', 0, 100, 60), P('lines', 'Vạch quét', 0, 100, 50)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0;
  float j = (noise(vec2(u_time * 8.0, uv.y * 30.0)) - 0.5) * 0.012 * a;
  float wob = sin(uv.y * 3.0 + u_time * 2.0) * 0.002 * a;
  vec2 u = uv + vec2(j + wob, 0.0);
  vec4 c = tex(u);
  c.r = tex(u + vec2(0.004 * a, 0.0)).r; c.b = tex(u - vec2(0.004 * a, 0.0)).b;
  float sl = sin(uv.y * u_res.y * 1.5) * 0.5 + 0.5;
  c.rgb *= 1.0 - sl * lines / 100.0 * 0.25;
  c.rgb += (rand(uv * u_res + u_time) - 0.5) * 0.12 * a * c.a;
  float band = smoothstep(0.0, 0.02, abs(fract(uv.y - u_time * 0.15) - 0.5));
  c.rgb += (1.0 - band) * 0.15 * a * c.a;
  c.rgb = mix(c.rgb, vec3(luma(c.rgb)) * vec3(1.05, 1.0, 0.9), 0.25 * a);
  return c;
}` },
  pixelate: { name: 'Khảm điểm ảnh', cat: 'Nghệ thuật', icon: '🟪', params: [P('size', 'Kích thước ô', 2, 120, 24)], glsl: `
vec4 effect(vec2 uv){ vec2 s = vec2(size) / u_res; return tex((floor(uv / s) + 0.5) * s); }` },
  grain: { name: 'Hạt phim', cat: 'Retro', icon: '🎞️', params: [P('amount', 'Mức', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); c.rgb += (rand(uv * u_res + fract(u_time * 13.1) * 100.0) - 0.5) * amount / 100.0 * 0.45 * c.a; return c; }` },
  oldfilm: { name: 'Phim cũ', cat: 'Retro', icon: '🎬', params: [P('amount', 'Mức', 0, 100, 70)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0;
  vec2 u = uv + vec2(0.0, (rand(vec2(floor(u_time * 12.0), 1.0)) - 0.5) * 0.004 * a);
  vec4 c = tex(u); vec3 s = vec3(luma(c.rgb)) * vec3(1.07, 0.92, 0.72);
  c.rgb = mix(c.rgb, s, a);
  float fl = 1.0 + (rand(vec2(floor(u_time * 18.0), 3.0)) - 0.5) * 0.18 * a; c.rgb *= fl;
  float x = rand(vec2(floor(u_time * 10.0), 9.0));
  float sc = step(0.9985, 1.0 - abs(uv.x - x) * 0.6) * step(0.4, rand(vec2(floor(u_time * 10.0), 2.0)));
  c.rgb = mix(c.rgb, vec3(0.95) * c.a, sc * a * 0.7);
  c.rgb += (rand(uv * u_res + u_time) - 0.5) * 0.15 * a * c.a;
  float v = smoothstep(0.3, 0.9, length(uv - 0.5) * 1.3); c.rgb *= 1.0 - v * 0.6 * a;
  return c;
}` },
  mirror: { name: 'Gương', cat: 'Méo', icon: '🪞', params: [P('mode', 'Kiểu (0 ngang, 1 dọc, 2 bốn ô)', 0, 2, 0)], glsl: `
vec4 effect(vec2 uv){
  vec2 u = uv;
  if (mode < 0.5 || mode > 1.5) u.x = u.x > 0.5 ? 1.0 - u.x : u.x;
  if (mode > 0.5) u.y = u.y < 0.5 ? 1.0 - u.y : u.y;
  return tex(u);
}` },
  kaleido: { name: 'Kính vạn hoa', cat: 'Nghệ thuật', icon: '🔯', params: [P('segments', 'Số cánh', 2, 16, 6), P('spin', 'Tốc độ xoay', 0, 100, 10)], glsl: `
vec4 effect(vec2 uv){
  vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  float r = length(p); float a = atan(p.y, p.x) + u_time * spin * 0.01;
  float seg = 6.2831853 / segments; a = mod(a, seg); a = abs(a - seg * 0.5);
  vec2 q = vec2(cos(a), sin(a)) * r; q.x /= u_res.x / u_res.y;
  return tex(fract(q + 0.5));
}` },
  sketch: { name: 'Phác hoạ chì', cat: 'Nghệ thuật', icon: '✏️', params: [P('strength', 'Độ đậm nét', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec2 t = 1.0 / u_res;
  float tl = luma(tex(uv + t * vec2(-1, 1)).rgb), tc = luma(tex(uv + t * vec2(0, 1)).rgb), tr = luma(tex(uv + t * vec2(1, 1)).rgb);
  float ml = luma(tex(uv + t * vec2(-1, 0)).rgb), mr = luma(tex(uv + t * vec2(1, 0)).rgb);
  float bl = luma(tex(uv + t * vec2(-1, -1)).rgb), bc = luma(tex(uv + t * vec2(0, -1)).rgb), br = luma(tex(uv + t * vec2(1, -1)).rgb);
  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br, gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  float e = clamp(length(vec2(gx, gy)) * strength / 20.0, 0.0, 1.0);
  float a = tex(uv).a; return vec4(vec3(1.0 - e) * a, a);
}` },
  neonedge: { name: 'Viền neon', cat: 'Ánh sáng', icon: '💡', params: [P('strength', 'Độ sáng', 0, 100, 60), C('color', 'Màu', '#22d3ee')], glsl: `
vec4 effect(vec2 uv){
  vec2 t = 1.5 / u_res;
  float gx = luma(tex(uv + vec2(t.x, 0)).rgb) - luma(tex(uv - vec2(t.x, 0)).rgb);
  float gy = luma(tex(uv + vec2(0, t.y)).rgb) - luma(tex(uv - vec2(0, t.y)).rgb);
  float e = clamp(length(vec2(gx, gy)) * strength / 6.0, 0.0, 1.0);
  vec4 c = tex(uv); return vec4(c.rgb * 0.15 + color * e, c.a);
}` },
  comic: { name: 'Truyện tranh', cat: 'Nghệ thuật', icon: '💥', params: [P('levels', 'Số mức màu', 2, 10, 4)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = unpremul(tex(uv)); vec3 q = floor(c.rgb * levels + 0.5) / levels;
  vec2 t = 1.0 / u_res;
  float e = abs(luma(tex(uv + vec2(t.x, 0)).rgb) - luma(tex(uv - vec2(t.x, 0)).rgb)) + abs(luma(tex(uv + vec2(0, t.y)).rgb) - luma(tex(uv - vec2(0, t.y)).rgb));
  q *= 1.0 - smoothstep(0.08, 0.2, e);
  return premul(vec4(q, c.a));
}` },
  shake: { name: 'Rung máy quay', cat: 'Chuyển động', icon: '📳', params: [P('amount', 'Biên độ', 0, 100, 40), P('speed', 'Tốc độ', 1, 40, 15)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0 * 0.03;
  vec2 o = vec2(noise(vec2(u_time * speed, 1.0)) - 0.5, noise(vec2(u_time * speed, 7.0)) - 0.5) * 2.0 * a;
  return tex((uv - 0.5) / (1.0 + a * 2.0) + 0.5 + o);
}` },
  zoompulse: { name: 'Nhịp phóng to', cat: 'Chuyển động', icon: '💓', params: [P('amount', 'Biên độ', 0, 100, 30), P('bpm', 'Nhịp/phút', 40, 200, 120)], glsl: `
vec4 effect(vec2 uv){
  float ph = fract(u_time * bpm / 60.0); float k = exp(-ph * 6.0) * amount / 100.0 * 0.25;
  return tex((uv - 0.5) / (1.0 + k) + 0.5);
}` },
  wave: { name: 'Gợn sóng', cat: 'Méo', icon: '🌊', params: [P('amp', 'Biên độ', 0, 100, 30), P('freq', 'Tần số', 1, 60, 12), P('speed', 'Tốc độ', 0, 20, 4)], glsl: `
vec4 effect(vec2 uv){ return tex(uv + vec2(sin(uv.y * freq + u_time * speed), cos(uv.x * freq + u_time * speed)) * amp * 0.0003); }` },
  heat: { name: 'Sóng nhiệt', cat: 'Méo', icon: '♨️', params: [P('amount', 'Mức', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){ float n = noise(uv * vec2(20.0, 30.0) + vec2(0.0, -u_time * 4.0)); return tex(uv + vec2(n - 0.5) * amount * 0.0003); }` },
  swirl: { name: 'Xoáy', cat: 'Méo', icon: '🌀', params: [P('strength', 'Lực xoáy', -100, 100, 50), P('radius', 'Bán kính', 5, 100, 50)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p); float R = radius / 100.0;
  if (r < R) { float k = (R - r) / R; float a = k * k * strength * 0.08; float s = sin(a), c = cos(a); p = vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
  return tex(p / asp + 0.5);
}` },
  fisheye: { name: 'Mắt cá', cat: 'Méo', icon: '🐟', params: [P('amount', 'Độ cong', -100, 100, 50)], glsl: `
vec4 effect(vec2 uv){ vec2 p = uv - 0.5; float r = length(p); float k = amount / 100.0; vec2 q = p * (1.0 - k * 0.5 + k * r * r * 2.0) ; return tex(q + 0.5); }` },
  lightleak: { name: 'Ánh sáng lọt', cat: 'Ánh sáng', icon: '🌅', params: [P('amount', 'Mức', 0, 100, 60), P('speed', 'Tốc độ', 0, 20, 3), C('color', 'Màu', '#ff8a3c')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv);
  vec2 p = vec2(0.2 + 0.6 * sin(u_time * speed * 0.1), 0.8 + 0.2 * cos(u_time * speed * 0.13));
  float d = length((uv - p) * vec2(0.8, 1.6)); float l = exp(-d * 2.6) * amount / 100.0;
  float d2 = length((uv - vec2(1.0 - p.x, 0.1)) * vec2(1.4, 0.8)); l += exp(-d2 * 3.5) * amount / 100.0 * 0.6;
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - color * l * c.a);
  return c;
}` },
  glow: { name: 'Phát sáng', cat: 'Ánh sáng', icon: '✨', params: [P('amount', 'Độ sáng', 0, 100, 60), P('radius', 'Toả rộng', 1, 30, 10), P('threshold', 'Ngưỡng', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec3 g = vec3(0.0); float ws = 0.0;
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.39996; float r = sqrt(float(i) / 24.0) * radius;
    vec2 o = vec2(cos(a), sin(a)) * r * 2.0 / u_res;
    vec3 s = tex(uv + o).rgb; float b = max(luma(s) - threshold / 100.0, 0.0);
    g += s * b; ws += 1.0;
  }
  c.rgb += g / ws * amount / 100.0 * 4.0;
  return c;
}` },
  halftone: { name: 'Chấm bán sắc', cat: 'Nghệ thuật', icon: '⚫', params: [P('size', 'Kích thước chấm', 3, 40, 10)], glsl: `
vec4 effect(vec2 uv){
  vec2 px = uv * u_res; float a = 0.785; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 q = R * px; vec2 cell = (floor(q / size) + 0.5) * size; vec2 cuv = (transpose(R) * cell) / u_res;
  vec4 c = tex(cuv); float l = luma(c.rgb);
  float d = length(q - cell) / (size * 0.5); float dt = 1.0 - smoothstep(sqrt(1.0 - l) - 0.08, sqrt(1.0 - l) + 0.08, d);
  float a2 = tex(uv).a; return vec4(vec3(1.0 - dt) * a2, a2);
}` },
  thermal: { name: 'Ảnh nhiệt', cat: 'Nghệ thuật', icon: '🌡️', params: [], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float l = luma(unpremul(c).rgb);
  vec3 a = vec3(0.0, 0.0, 0.5), b = vec3(0.0, 0.9, 1.0), d = vec3(1.0, 1.0, 0.0), e = vec3(1.0, 0.0, 0.0);
  vec3 r = l < 0.33 ? mix(a, b, l / 0.33) : l < 0.66 ? mix(b, d, (l - 0.33) / 0.33) : mix(d, e, (l - 0.66) / 0.34);
  return vec4(r * c.a, c.a);
}` },
  nightvision: { name: 'Nhìn đêm', cat: 'Nghệ thuật', icon: '🟢', params: [P('amount', 'Nhiễu', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float l = luma(c.rgb) * 1.6 + (rand(uv * u_res + u_time) - 0.5) * amount / 100.0 * 0.4;
  l *= 0.85 + 0.15 * sin(uv.y * u_res.y * 0.8);
  float v = 1.0 - smoothstep(0.35, 0.75, length(uv - 0.5)); return vec4(vec3(0.1, 1.0, 0.2) * l * v, c.a);
}` },
  invert: { name: 'Âm bản', cat: 'Cơ bản', icon: '🔄', params: [], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); return vec4(c.a - c.rgb, c.a); }` },
  duotone: { name: 'Song sắc', cat: 'Nghệ thuật', icon: '🎨', params: [C('color', 'Màu tối', '#1e1b4b'), C('color2', 'Màu sáng', '#f472b6')], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = luma(unpremul(c).rgb); return vec4(mix(color, color2, l) * c.a, c.a); }` },
  snow: { name: 'Tuyết rơi', cat: 'Thời tiết', icon: '❄️', params: [P('density', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float s = 0.0; vec2 asp = vec2(u_res.x / u_res.y, 1.0);
  for (int i = 0; i < 4; i++) {
    float L = float(i) + 1.0; float sc = 8.0 + L * 7.0;
    vec2 p = uv * asp * sc; p.y += u_time * speed / 40.0 * (1.0 + L * 0.4) * sc * 0.08; p.x += sin(u_time * 0.7 + L * 2.0 + p.y * 0.3) * 0.4;
    vec2 id = floor(p); vec2 f = fract(p) - 0.5; float r = rand(id + L * 13.0);
    if (r < density / 100.0 * 0.6) { vec2 o = vec2(rand(id + 1.3) - 0.5, rand(id + 4.1) - 0.5) * 0.6; s += smoothstep(0.08 / L + 0.03, 0.0, length(f - o)) * (1.2 - L * 0.2); }
  }
  c.rgb = c.rgb + vec3(clamp(s, 0.0, 1.0)); c.a = max(c.a, clamp(s, 0.0, 1.0)); c.rgb = min(c.rgb, vec3(c.a));
  return c;
}` },
  rain: { name: 'Mưa', cat: 'Thời tiết', icon: '🌧️', params: [P('density', 'Mật độ', 0, 100, 60), P('speed', 'Tốc độ', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); c.rgb *= 0.85; float s = 0.0;
  for (int i = 0; i < 3; i++) {
    float L = float(i) + 1.0; vec2 p = uv * vec2(60.0 + L * 30.0, 4.0 + L);
    p.y += u_time * speed / 10.0 * (2.0 + L); p.x += p.y * 0.08;
    vec2 id = floor(p); vec2 f = fract(p);
    if (rand(id + L * 7.0) < density / 100.0 * 0.35) s += smoothstep(0.08, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.7, f.y) * (1.0 - f.y) * 1.5;
  }
  c.rgb = min(c.rgb + vec3(0.7, 0.8, 0.9) * s * 0.5, vec3(max(c.a, s * 0.5))); c.a = max(c.a, s * 0.5);
  return c;
}` },
  bokeh: { name: 'Bokeh lấp lánh', cat: 'Ánh sáng', icon: '🔆', params: [P('amount', 'Mật độ', 0, 100, 50), C('color', 'Màu', '#ffd27a')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float s = 0.0;
  for (int i = 0; i < 18; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 18.0) break;
    vec2 p = vec2(rand(vec2(fi, 1.0)), rand(vec2(fi, 2.0)));
    p += vec2(sin(u_time * 0.3 + fi), cos(u_time * 0.25 + fi * 1.7)) * 0.05;
    float r = 0.03 + rand(vec2(fi, 3.0)) * 0.06; float d = length((uv - p) * asp);
    s += smoothstep(r, r * 0.8, d) * (0.35 + 0.25 * sin(u_time * 2.0 + fi));
  }
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - color * s * 0.8); return c;
}` },
  hearts: { name: 'Tim bay', cat: 'Thời tiết', icon: '💖', params: [P('amount', 'Mật độ', 0, 100, 50), C('color', 'Màu', '#ff4d8d')], glsl: `
float heart(vec2 p){ p.y -= 0.25; p.x = abs(p.x); float a = atan(p.x, p.y) / 3.1416; float r = length(p);
  float h = abs(a); float d = (13.0 * h - 22.0 * h * h + 10.0 * h * h * h) / (6.0 - 5.0 * h); return r - d * 0.45; }
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float s = 0.0;
  for (int i = 0; i < 20; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 20.0) break;
    float sp = 0.05 + rand(vec2(fi, 5.0)) * 0.1; float y = fract(rand(vec2(fi, 6.0)) + u_time * sp) * 1.3 - 0.15;
    vec2 p = vec2(rand(vec2(fi, 7.0)) + sin(u_time + fi) * 0.03, y);
    float sz = 0.03 + rand(vec2(fi, 8.0)) * 0.04;
    s = max(s, smoothstep(0.01, -0.01, heart((uv - p) * asp / sz) * sz));
  }
  c.rgb = mix(c.rgb, color, s); c.a = max(c.a, s); return c;
}` },
  zoomblur: { name: 'Zoom mờ tốc độ', cat: 'Chuyển động', icon: '💨', params: [P('strength', 'Độ mạnh', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){
  vec4 s = vec4(0.0); vec2 d = (uv - 0.5) * strength / 100.0 * 0.15;
  for (int i = 0; i < 16; i++) s += tex(uv - d * float(i) / 16.0);
  return s / 16.0;
}` },
  tiltshift: { name: 'Tilt-shift (mô hình)', cat: 'Cơ bản', icon: '🏙️', params: [P('blur', 'Độ mờ', 0, 30, 10), P('focus', 'Vị trí nét', 0, 100, 50), P('width', 'Vùng nét', 5, 80, 20)], glsl: `
vec4 effect(vec2 uv){
  float d = abs((1.0 - uv.y) - focus / 100.0); float k = smoothstep(width / 200.0, width / 200.0 + 0.2, d) * blur;
  vec4 s = vec4(0.0); float ws = 0.0;
  for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) / 16.0) * k; s += tex(uv + vec2(cos(a), sin(a)) * r / u_res * 2.0); ws += 1.0; }
  vec4 c = s / ws; vec4 u = unpremul(c); u.rgb = mix(vec3(luma(u.rgb)), u.rgb, 1.25); return premul(clamp(u, 0.0, 1.0));
}` },
  strobe: { name: 'Chớp sáng', cat: 'Ánh sáng', icon: '⚡', params: [P('bpm', 'Nhịp/phút', 30, 300, 120), P('strength', 'Độ mạnh', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); float ph = fract(u_time * bpm / 60.0); c.rgb += vec3(exp(-ph * 10.0) * strength / 100.0) * c.a; return c; }` },
  letterbox: { name: 'Viền điện ảnh', cat: 'Cơ bản', icon: '🎦', params: [P('amount', 'Độ dày', 0, 40, 12)], glsl: `
vec4 effect(vec2 uv){ float b = amount / 100.0; return (uv.y < b || uv.y > 1.0 - b) ? vec4(0.0, 0.0, 0.0, 1.0) : tex(uv); }` },
  spotlight: { name: 'Đèn sân khấu', cat: 'Ánh sáng', icon: '🔦', params: [P('size', 'Kích thước', 5, 100, 40), P('move', 'Di chuyển', 0, 100, 30)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = vec2(0.5 + sin(u_time * 0.8) * move / 250.0, 0.5 + cos(u_time * 0.6) * move / 400.0);
  float d = length((uv - p) * asp); float l = smoothstep(size / 100.0, size / 100.0 * 0.6, d);
  vec4 c = tex(uv); c.rgb *= 0.15 + l * 1.05; return c;
}` },
  prism: { name: 'Lăng kính', cat: 'Ánh sáng', icon: '🔺', params: [P('amount', 'Mức', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){
  vec2 d = (uv - 0.5) * amount / 100.0 * 0.04; vec4 c = tex(uv);
  return vec4(tex(uv + d).r, tex(uv).g, tex(uv - d).b, c.a);
}` },
  posterize: { name: 'Áp phích', cat: 'Nghệ thuật', icon: '🖼️', params: [P('levels', 'Số mức', 2, 16, 5)], glsl: `
vec4 effect(vec2 uv){ vec4 c = unpremul(tex(uv)); return premul(vec4(floor(c.rgb * levels) / (levels - 1.0), c.a)); }` },
  popart: { name: 'Pop Art 4 ô', cat: 'Nghệ thuật', icon: '🟨', params: [], glsl: `
vec4 effect(vec2 uv){
  vec2 q = fract(uv * 2.0); vec2 id = floor(uv * 2.0); vec4 c = tex(q); float l = luma(unpremul(c).rgb);
  vec3 a = id.x < 0.5 ? (id.y < 0.5 ? vec3(1.0, 0.9, 0.1) : vec3(0.1, 0.8, 1.0)) : (id.y < 0.5 ? vec3(1.0, 0.2, 0.6) : vec3(0.4, 1.0, 0.3));
  vec3 r = mix(a * 0.25, a, step(0.45, l)); return vec4(r, 1.0);
}` },
  rgbshake: { name: 'Rung RGB nhịp', cat: 'Chuyển động', icon: '🎵', params: [P('bpm', 'Nhịp/phút', 40, 200, 120), P('amount', 'Biên độ', 0, 100, 50)], glsl: `
vec4 effect(vec2 uv){
  float ph = fract(u_time * bpm / 60.0); float k = exp(-ph * 8.0) * amount / 100.0;
  vec2 u = (uv - 0.5) / (1.0 + k * 0.08) + 0.5; vec2 d = vec2(0.02 * k, 0.0);
  vec4 c = tex(u); return vec4(tex(u + d).r, c.g, tex(u - d).b, c.a);
}` },
  lut: { name: 'LUT màu (.cube)', cat: 'Pro', icon: '🎨', special: 'lut', params: [] },
  nodegrade: { name: 'Chỉnh màu theo node', cat: 'Pro', icon: '🎛', special: 'nodes', params: [] },
  custom: { name: 'GLSL tuỳ chỉnh', cat: 'Pro', icon: '🧪', custom: true, params: [P('p0', 'Tham số A', 0, 100, 50), P('p1', 'Tham số B', 0, 100, 50), C('color', 'Màu', '#ffffff')] },
};

export const CUSTOM_GLSL_TEMPLATE = `// Viết hàm effect(uv) trả về màu (premultiplied).
// Có sẵn: tex(uv), u_time (giây), u_res (px), p0, p1 (0..100), color (vec3),
// rand(), noise(), luma(), rgb2hsv(), hsv2rgb()
vec4 effect(vec2 uv){
  vec2 p = uv - 0.5;
  float w = sin(length(p) * (10.0 + p0) - u_time * 4.0) * p1 * 0.0004;
  vec4 c = tex(uv + normalize(p + 1e-5) * w);
  c.rgb = mix(c.rgb, c.rgb * color, 0.3);
  return c;
}`;

/** Dựng mã fragment shader cho hiệu ứng: ánh xạ tên tham số → p0..p3, c0..c1 */
export function buildEffectSource(def, customCode) {
  let defines = '';
  let fi = 0, ci = 0;
  for (const p of def.params) {
    if (p.type === 'color') defines += `#define ${p.name} c${ci++}\n`;
    else if (p.name !== `p${fi}`) defines += `#define ${p.name} p${fi++}\n`; else fi++;
  }
  return FX_HEAD + defines + (customCode ?? def.glsl) + FX_MAIN;
}

export function effectUniforms(def, params) {
  const u = { p0: 0, p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, c0: [1, 1, 1], c1: [1, 1, 1] };
  let fi = 0, ci = 0;
  for (const p of def.params) {
    const v = params?.[p.name] ?? p.def;
    if (p.type === 'color') { const n = parseInt(String(v).slice(1), 16); u[`c${ci++}`] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
    else u[`p${fi++}`] = +v;
  }
  return u;
}

// ================== CHUYỂN CẢNH ==================
export const TR_HEAD = HEAD + `
uniform sampler2D u_from, u_to; uniform float progress;
uniform vec3 u_tc0, u_tc1, u_tc2; uniform float u_tp0, u_tp1, u_tp2, u_tp3;
vec4 getFromColor(vec2 uv){ return (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? vec4(0.0) : texture(u_from, uv); }
vec4 getToColor(vec2 uv){ return (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? vec4(0.0) : texture(u_to, uv); }
float ease(float t){ return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }
`;
export const TR_MAIN = `
void main(){ outColor = transition(v_uv); }`;

/** Chuyển cảnh có tuỳ chọn: def.params = [{name,label,min,max,def,step} | {name,label,type:'color',def}] (tối đa 4 số + 3 màu).
 *  Tên tham số được #define thành u_tp0.. / u_tc0.. nên đừng dùng cùng tên cho biến cục bộ. */
export function buildTransitionSource(def) {
  let defines = '', fi = 0, ci = 0;
  for (const p of def.params || []) defines += p.type === 'color' ? `#define ${p.name} u_tc${ci++}\n` : `#define ${p.name} u_tp${fi++}\n`;
  return TR_HEAD + defines + def.glsl + TR_MAIN;
}
export function transitionUniforms(def, params) {
  const u = {}; let fi = 0, ci = 0;
  for (const p of def.params || []) {
    const v = params?.[p.name] ?? p.def;
    if (p.type === 'color') { const n = parseInt(String(v).slice(1), 16) || 0; u[`u_tc${ci++}`] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
    else u[`u_tp${fi++}`] = +v;
  }
  return u;
}

export const TRANSITIONS = {
  fade: { name: 'Hoà tan', icon: '◐', glsl: `vec4 transition(vec2 uv){ return mix(getFromColor(uv), getToColor(uv), progress); }` },
  fadeblack: { name: 'Qua màn đen', icon: '⬛', glsl: `vec4 transition(vec2 uv){ vec4 b = vec4(0,0,0,1); return progress < 0.5 ? mix(getFromColor(uv), b, progress * 2.0) : mix(b, getToColor(uv), progress * 2.0 - 1.0); }` },
  fadewhite: { name: 'Lóe trắng', icon: '⬜', glsl: `vec4 transition(vec2 uv){ vec4 b = vec4(1.0); return progress < 0.5 ? mix(getFromColor(uv), b, progress * 2.0) : mix(b, getToColor(uv), progress * 2.0 - 1.0); }` },
  slideleft: { name: 'Trượt trái', icon: '⬅️', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.x > 1.0 - p ? getToColor(uv - vec2(1.0 - p, 0.0)) : getFromColor(uv); }` },
  slideright: { name: 'Trượt phải', icon: '➡️', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.x < p ? getToColor(uv + vec2(1.0 - p, 0.0)) : getFromColor(uv); }` },
  slideup: { name: 'Trượt lên', icon: '⬆️', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.y < p ? getToColor(uv + vec2(0.0, 1.0 - p)) : getFromColor(uv); }` },
  slidedown: { name: 'Trượt xuống', icon: '⬇️', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.y > 1.0 - p ? getToColor(uv - vec2(0.0, 1.0 - p)) : getFromColor(uv); }` },
  pushleft: { name: 'Đẩy sang trái', icon: '⏪', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.x < 1.0 - p ? getFromColor(uv + vec2(p, 0.0)) : getToColor(uv - vec2(1.0 - p, 0.0)); }` },
  pushup: { name: 'Đẩy lên', icon: '⏫', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); return uv.y > p ? getFromColor(uv - vec2(0.0, p)) : getToColor(uv + vec2(0.0, 1.0 - p)); }` },
  wipeleft: { name: 'Quét trái', icon: '◀', glsl: `vec4 transition(vec2 uv){ return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.02, 0.02, uv.x - 1.0 + progress * 1.04 - 0.02)); }` },
  wiperight: { name: 'Quét phải', icon: '▶', glsl: `vec4 transition(vec2 uv){ return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.02, 0.02, progress * 1.04 - 0.02 - uv.x)); }` },
  wipeup: { name: 'Quét lên', icon: '▲', glsl: `vec4 transition(vec2 uv){ return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.02, 0.02, progress * 1.04 - 0.02 - uv.y)); }` },
  wipediag: { name: 'Quét chéo', icon: '◢', glsl: `vec4 transition(vec2 uv){ float d = (uv.x + uv.y) * 0.5; return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.03, 0.03, progress * 1.06 - 0.03 - d)); }` },
  circleopen: { name: 'Mở tròn', icon: '⭕', glsl: `vec4 transition(vec2 uv){ vec2 a = vec2(u_res.x / u_res.y, 1.0); float r = length((uv - 0.5) * a); float R = ease(progress) * length(a * 0.5) * 1.05; return mix(getToColor(uv), getFromColor(uv), smoothstep(R - 0.01, R + 0.01, r)); }` },
  circleclose: { name: 'Đóng tròn', icon: '🔘', glsl: `vec4 transition(vec2 uv){ vec2 a = vec2(u_res.x / u_res.y, 1.0); float r = length((uv - 0.5) * a); float R = (1.0 - ease(progress)) * length(a * 0.5) * 1.05; return mix(getFromColor(uv), getToColor(uv), smoothstep(R - 0.01, R + 0.01, r)); }` },
  diamond: { name: 'Kim cương', icon: '🔷', glsl: `vec4 transition(vec2 uv){ float d = abs(uv.x - 0.5) + abs(uv.y - 0.5); return mix(getToColor(uv), getFromColor(uv), smoothstep(-0.02, 0.02, d - progress * 1.05)); }` },
  heart: { name: 'Trái tim', icon: '❤️', glsl: `
float hs(vec2 p){ p = (p - vec2(0.5, 0.4)) * vec2(1.0, -1.0) * 1.6; p.y += 0.25; p.x = abs(p.x); float v = p.x * p.x + p.y * p.y - 0.3; return v * v * v - p.x * p.x * p.y * p.y * p.y; }
vec4 transition(vec2 uv){ vec2 a = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * a / max(ease(progress) * 2.2, 0.001) + 0.5; float m = max(step(hs(vec2(p.x, 1.0 - p.y)), 0.0), smoothstep(0.85, 1.0, progress)); return mix(getFromColor(uv), getToColor(uv), m); }` },
  clock: { name: 'Kim đồng hồ', icon: '🕐', glsl: `vec4 transition(vec2 uv){ vec2 p = uv - 0.5; float a = atan(p.x, p.y) / 6.2831853 + 0.5; return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.005, 0.005, progress - a)); }` },
  zoomin: { name: 'Phóng to', icon: '🔍', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); vec4 a = getFromColor((uv - 0.5) / (1.0 + p * 2.0) + 0.5); vec4 b = getToColor((uv - 0.5) * (1.0 + (1.0 - p) * 0.6) + 0.5); return mix(a, b, smoothstep(0.3, 0.8, p)); }` },
  zoomout: { name: 'Thu nhỏ', icon: '🔎', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); vec4 a = getFromColor((uv - 0.5) * (1.0 + p * 1.5) + 0.5); vec4 b = getToColor((uv - 0.5) / (1.0 + (1.0 - p) * 0.8) + 0.5); return mix(a, b, smoothstep(0.3, 0.8, p)); }` },
  spin: { name: 'Xoay vòng', icon: '🔃', glsl: `vec4 transition(vec2 uv){ float p = ease(progress); vec2 a = vec2(u_res.x / u_res.y, 1.0); vec2 q = (uv - 0.5) * a; float ang = p * 6.2831853; float s = 1.0 + sin(p * 3.1416) * 1.5;
  q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q * s; vec2 u = q / a + 0.5; return mix(getFromColor(u), getToColor(u), smoothstep(0.4, 0.6, p)); }` },
  blur: { name: 'Mờ nhoè', icon: '💫', glsl: `vec4 transition(vec2 uv){ float k = sin(progress * 3.1416) * 0.025; vec4 a = vec4(0.0), b = vec4(0.0);
  for (int i = 0; i < 16; i++) { float an = float(i) * 2.39996; vec2 o = vec2(cos(an), sin(an)) * k * sqrt(float(i) / 16.0); a += getFromColor(uv + o); b += getToColor(uv + o); }
  return mix(a, b, smoothstep(0.2, 0.8, progress)) / 16.0; }` },
  glitch: { name: 'Glitch', icon: '👾', glsl: `vec4 transition(vec2 uv){ float k = sin(progress * 3.1416); float t = floor(progress * 20.0);
  float sh = (rand(vec2(t, floor(uv.y * 20.0))) - 0.5) * 0.3 * k * step(0.5, rand(vec2(t, floor(uv.y * 10.0) + 3.0)));
  vec2 u = uv + vec2(sh, 0.0); vec4 a = progress < 0.5 ? getFromColor(u) : getToColor(u);
  vec4 r = progress < 0.5 ? getFromColor(u + vec2(0.02 * k, 0.0)) : getToColor(u + vec2(0.02 * k, 0.0));
  vec4 b = progress < 0.5 ? getFromColor(u - vec2(0.02 * k, 0.0)) : getToColor(u - vec2(0.02 * k, 0.0)); return vec4(r.r, a.g, b.b, a.a); }` },
  pixelize: { name: 'Vỡ điểm ảnh', icon: '🧩', glsl: `vec4 transition(vec2 uv){ float k = sin(progress * 3.1416); float s = max(1.0, floor(k * 60.0)); vec2 c = s / u_res; vec2 u = k > 0.01 ? (floor(uv / c) + 0.5) * c : uv; return mix(getFromColor(u), getToColor(u), smoothstep(0.4, 0.6, progress)); }` },
  dissolve: { name: 'Tan rã', icon: '🌪️', glsl: `vec4 transition(vec2 uv){ float n = noise(uv * 30.0) * 0.6 + rand(uv) * 0.4; return mix(getFromColor(uv), getToColor(uv), step(n, progress * 1.1 - 0.05)); }` },
  ripple: { name: 'Gợn nước', icon: '💧', glsl: `vec4 transition(vec2 uv){ vec2 d = uv - 0.5; float l = length(d); float k = sin(progress * 3.1416); vec2 o = d / max(l, 1e-4) * sin(l * 40.0 - progress * 30.0) * 0.03 * k; return mix(getFromColor(uv + o), getToColor(uv + o), smoothstep(0.3, 0.7, progress)); }` },
  crosswarp: { name: 'Cong vênh', icon: '〰️', glsl: `vec4 transition(vec2 uv){ float x = smoothstep(0.0, 1.0, progress * 2.0 + uv.x - 1.0); return mix(getFromColor((uv - 0.5) * (1.0 - x) + 0.5), getToColor((uv - 0.5) * x + 0.5), x); }` },
  dreamy: { name: 'Mộng mơ', icon: '☁️', glsl: `vec4 transition(vec2 uv){ float k = sin(progress * 3.1416); vec2 o = vec2(0.0, sin(uv.x * 10.0 + progress * 10.0) * 0.03 * k); return mix(getFromColor(uv + o), getToColor(uv - o), progress); }` },
  flash: { name: 'Lóe sáng nhanh', icon: '📸', glsl: `vec4 transition(vec2 uv){ vec4 c = progress < 0.5 ? getFromColor(uv) : getToColor(uv); return c + vec4(vec3(exp(-abs(progress - 0.5) * 12.0)), 0.0); }` },
  blinds: { name: 'Rèm cửa', icon: '🪟', glsl: `vec4 transition(vec2 uv){ return fract(uv.x * 10.0) < progress ? getToColor(uv) : getFromColor(uv); }` },
  squares: { name: 'Ô vuông', icon: '🔲', glsl: `vec4 transition(vec2 uv){ vec2 g = floor(uv * vec2(16.0, 9.0)); float r = rand(g); return mix(getFromColor(uv), getToColor(uv), step(r, progress)); }` },
};

// LUT 3D (.cube): tra màu bằng texture 3D, nội suy ba chiều trên GPU
export const LUT_FS = HEAD + `
precision highp sampler3D;
uniform sampler2D u_tex;
uniform sampler3D u_lut;
uniform float u_intensity, u_size;
uniform vec3 u_dmin, u_dmax;
void main(){
  vec4 c = unpremul(texture(u_tex, v_uv));
  vec3 x = clamp((c.rgb - u_dmin) / max(u_dmax - u_dmin, vec3(1e-5)), 0.0, 1.0);
  vec3 g = texture(u_lut, x * ((u_size - 1.0) / u_size) + 0.5 / u_size).rgb;
  outColor = premul(vec4(mix(c.rgb, g, clamp(u_intensity, 0.0, 1.0)), c.a));
}`;

/** Đọc file .cube (Adobe/Resolve) → { size, data: Float32Array RGB, dmin, dmax, title } */
export function parseCube(text) {
  let size = 0, title = '', dmin = [0, 0, 0], dmax = [1, 1, 1];
  const vals = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const up = line.toUpperCase();
    if (up.startsWith('TITLE')) { title = line.replace(/^TITLE\s*/i, '').replace(/^"|"$/g, ''); continue; }
    if (up.startsWith('LUT_1D_SIZE')) throw new Error('LUT 1D chưa hỗ trợ – hãy dùng LUT 3D');
    if (up.startsWith('LUT_3D_SIZE')) { size = parseInt(line.split(/\s+/)[1], 10); continue; }
    if (up.startsWith('DOMAIN_MIN')) { dmin = line.split(/\s+/).slice(1, 4).map(Number); continue; }
    if (up.startsWith('DOMAIN_MAX')) { dmax = line.split(/\s+/).slice(1, 4).map(Number); continue; }
    if (/^[A-Z_]/.test(up)) continue; // từ khoá khác (LUT_3D_INPUT_RANGE…)
    const p = line.split(/\s+/);
    if (p.length >= 3) vals.push(+p[0], +p[1], +p[2]);
  }
  if (!size || size < 2 || size > 128) throw new Error('Không thấy LUT_3D_SIZE hợp lệ');
  if (vals.length < size * size * size * 3) throw new Error(`Thiếu dữ liệu: cần ${size ** 3} dòng màu`);
  return { size, data: new Float32Array(vals.slice(0, size ** 3 * 3)), dmin, dmax, title };
}

// ---- Gộp thư viện mở rộng (fxlib.js): thêm hiệu ứng/chuyển cảnh và gán nhóm ----
for (const [k, v] of Object.entries(EFFECT_CAT_OVERRIDE)) if (EFFECTS[k]) EFFECTS[k].cat = v;
// Hiệu ứng 'Pro' (LUT, GLSL) luôn đứng cuối: chèn hiệu ứng mới trước chúng
{
  const pro = { lut: EFFECTS.lut, nodegrade: EFFECTS.nodegrade, custom: EFFECTS.custom };
  delete EFFECTS.lut; delete EFFECTS.nodegrade; delete EFFECTS.custom;
  Object.assign(EFFECTS, EXTRA_EFFECTS, pro);
}
Object.assign(TRANSITIONS, EXTRA_TRANSITIONS, MORE_TRANSITIONS);
for (const [cat, ids] of Object.entries(TRANSITION_CATS)) for (const id of ids) if (TRANSITIONS[id]) TRANSITIONS[id].cat = cat;
for (const t of Object.values(TRANSITIONS)) t.cat ||= 'Hiệu ứng';

/**
 * Xuất 10-bit: đọc bộ đệm dựng 16-bit → mã Y'CbCr BT.709 giới hạn (64–940 / 64–960) 10-bit. Mỗi điểm ảnh đích chứa 4 mẫu liền nhau
 * (đọc về CPU bằng RGBA32F là ra đúng thứ tự hàng), hàng 0 = hàng trên cùng của ảnh.
 */
export const YUV10_Y_FS = HEAD + `
uniform sampler2D u_tex; uniform vec2 u_size;
void main(){
  vec2 fc = floor(gl_FragCoord.xy); vec4 r;
  for (int k = 0; k < 4; k++) {
    float x = min(fc.x * 4.0 + float(k), u_size.x - 1.0);
    vec3 c = clamp(texture(u_tex, vec2((x + 0.5) / u_size.x, 1.0 - (fc.y + 0.5) / u_size.y)).rgb, 0.0, 1.0);
    r[k] = clamp(floor(64.0 + 876.0 * dot(c, vec3(0.2126, 0.7152, 0.0722)) + 0.5), 0.0, 1023.0);
  }
  outColor = r;
}`;
/** Chroma 4:2:0: trung bình 2×2 (lấy mẫu song tuyến đúng góc chung của 4 điểm ảnh); nửa dưới đích = Cb, nửa trên = Cr */
export const YUV10_C_FS = HEAD + `
uniform sampler2D u_tex; uniform vec2 u_size; uniform float u_ch;
void main(){
  vec2 fc = floor(gl_FragCoord.xy); bool isV = fc.y >= u_ch; float cy = isV ? fc.y - u_ch : fc.y; vec4 r;
  for (int k = 0; k < 4; k++) {
    float cx = fc.x * 4.0 + float(k);
    vec2 uv = vec2(min(2.0 * cx + 1.0, u_size.x - 0.5) / u_size.x, 1.0 - min(2.0 * cy + 1.0, u_size.y - 0.5) / u_size.y);
    vec3 c = clamp(texture(u_tex, uv).rgb, 0.0, 1.0); float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float v = isV ? 512.0 + 896.0 * (c.r - y) / 1.5748 : 512.0 + 896.0 * (c.b - y) / 1.8556;
    r[k] = clamp(floor(v + 0.5), 0.0, 1023.0);
  }
  outColor = r;
}`;

/** Node trộn trong không gian tuyến tính: không kẹp trên (cộng / trung bình giữ vùng sáng > 1) */
export const MIXER_LIN_FS = MIXER_FS.replace('outColor = premul(vec4(clamp(r, 0.0, 1.0), al));', 'outColor = premul(vec4(max(r, 0.0), al));');
