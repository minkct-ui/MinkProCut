// Thư viện hiệu ứng & chuyển cảnh mở rộng (kiểu CapCut): chia theo nhóm, mỗi hiệu ứng là một shader GLSL.
// Quy ước giống shaders.js: thân GLSL định nghĩa vec4 effect(vec2 uv); tham số số → p0..p3, màu → c0, c1.
// Chú ý: tên tham số được #define thành p0.., nên đừng dùng cùng tên cho biến cục bộ.
const P = (name, label, min, max, def, step = 1) => ({ name, label, min, max, def, step });
const C = (name, label, def) => ({ name, label, type: 'color', def });

export const EXTRA_EFFECTS = {
  // ================= GLITCH =================
  glitchblock: { name: 'Khối glitch', cat: 'Glitch', icon: '🧱', params: [P('amount', 'Mức', 0, 100, 50), P('speed', 'Tốc độ', 1, 30, 12), P('blocks', 'Số khối', 2, 40, 12)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0; float t = floor(u_time * speed);
  vec2 g = vec2(blocks, blocks * 0.6); vec2 id = floor(uv * g);
  float on = step(1.0 - a * 0.45, rand(id + t));
  vec2 off = (vec2(rand(id + t + 1.7), rand(id + t + 3.1)) - 0.5) * 0.25 * on;
  vec4 c = tex(uv + off); float s = 0.01 * on;
  c.r = tex(uv + off + vec2(s, 0.0)).r; c.b = tex(uv + off - vec2(s, 0.0)).b;
  return c;
}` },
  scanjitter: { name: 'Rung dòng quét', cat: 'Glitch', icon: '📶', params: [P('amount', 'Mức', 0, 100, 40), P('thick', 'Độ dày dòng', 1, 30, 4), P('speed', 'Tốc độ', 1, 30, 12)], glsl: `
vec4 effect(vec2 uv){
  float line = floor(uv.y * u_res.y / max(1.0, thick));
  float j = (rand(vec2(line, floor(u_time * speed))) - 0.5) * 0.06 * amount / 100.0;
  return tex(uv + vec2(j, 0.0));
}` },
  datamosh: { name: 'Vỡ khối nén', cat: 'Glitch', icon: '🧬', params: [P('amount', 'Mức', 0, 100, 50), P('speed', 'Tốc độ', 1, 20, 6)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0; float t = floor(u_time * speed);
  vec2 g = vec2(16.0, 9.0); vec2 id = floor(uv * g); vec2 ctr = (id + 0.5) / g;
  float on = step(1.0 - a * 0.5, rand(id + t));
  vec2 q = mix(uv, ctr + (uv - ctr) * 0.25, on);
  q += on * (vec2(rand(id + t + 2.0), rand(id + t + 5.0)) - 0.5) * 0.12;
  return tex(q);
}` },
  rgbwave: { name: 'Sóng RGB', cat: 'Glitch', icon: '🎚️', params: [P('amount', 'Mức', 0, 100, 40), P('freq', 'Tần số', 1, 40, 10), P('speed', 'Tốc độ', 0, 20, 4)], glsl: `
vec4 effect(vec2 uv){
  float a = amount * 0.0006; float w = sin(uv.y * freq + u_time * speed); vec4 c = tex(uv);
  return vec4(tex(uv + vec2(w * a, 0.0)).r, tex(uv + vec2(w * a * 0.3, 0.0)).g, tex(uv - vec2(w * a, 0.0)).b, c.a);
}` },
  signalloss: { name: 'Mất tín hiệu', cat: 'Glitch', icon: '📡', params: [P('amount', 'Mức', 0, 100, 50)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0; vec4 c = tex(uv);
  float band = step(0.62, noise(vec2(uv.y * 8.0, floor(u_time * 10.0) * 1.3))) * a;
  float n = rand(uv * u_res + u_time);
  c.rgb = mix(c.rgb, vec3(luma(c.rgb)) * (0.6 + 0.6 * n), band);
  c.rgb = mix(c.rgb, vec3(n) * c.a, band * 0.5);
  return c;
}` },

  // ================= RETRO =================
  crt: { name: 'Màn hình CRT', cat: 'Retro', icon: '🖥️', params: [P('curve', 'Độ cong', 0, 100, 40), P('scan', 'Vạch quét', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec2 p = uv - 0.5; float k = curve / 100.0 * 0.25; p *= 1.0 + k * dot(p, p) * 4.0; vec2 u = p / (1.0 + k * 0.5) + 0.5;
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec4 c = tex(u); c.r = tex(u + vec2(0.0015, 0.0)).r; c.b = tex(u - vec2(0.0015, 0.0)).b;
  float sl = 0.5 + 0.5 * sin(u.y * u_res.y * 3.14159);
  c.rgb *= 1.0 - scan / 100.0 * 0.45 * (1.0 - sl);
  float m = mod(floor(u.x * u_res.x), 3.0);
  c.rgb *= vec3(m < 1.0 ? 1.0 : 0.8, (m >= 1.0 && m < 2.0) ? 1.0 : 0.8, m >= 2.0 ? 1.0 : 0.8);
  c.rgb *= (0.6 + 0.4 * smoothstep(0.9, 0.3, length(uv - 0.5) * 1.2)) * (1.12 + 0.03 * sin(u_time * 50.0));
  return c;
}` },
  dvcam: { name: 'Camera DV', cat: 'Retro', icon: '📹', params: [P('amount', 'Mức', 0, 100, 60), P('rec', 'Chấm REC (0/1)', 0, 1, 1)], glsl: `
vec4 effect(vec2 uv){
  float a = amount / 100.0; vec4 c = tex(uv);
  vec4 b = (tex(uv + vec2(0.002, 0.0)) + tex(uv - vec2(0.002, 0.0)) + tex(uv + vec2(0.0, 0.002)) + tex(uv - vec2(0.0, 0.002))) * 0.25;
  c = mix(c, b, 0.5 * a); c.r = tex(uv + vec2(0.0025 * a, 0.0)).r;
  c.rgb += (rand(uv * u_res + u_time) - 0.5) * 0.12 * a * c.a;
  c.rgb = mix(c.rgb, c.rgb * vec3(1.05, 1.0, 0.92), a);
  c.rgb *= 1.0 - smoothstep(0.35, 0.95, length(uv - 0.5) * 1.25) * 0.45 * a;
  vec2 rp = (uv - vec2(0.93, 0.9)) * vec2(u_res.x / u_res.y, 1.0);
  float dt = smoothstep(0.022, 0.016, length(rp)) * step(0.0, sin(u_time * 3.14159)) * step(0.5, rec);
  c.rgb = mix(c.rgb, vec3(1.0, 0.1, 0.1) * c.a, dt);
  return c;
}` },
  filmburn: { name: 'Cháy phim', cat: 'Retro', icon: '🔥', params: [P('amount', 'Mức', 0, 100, 60), P('speed', 'Tốc độ', 1, 20, 4), C('color', 'Màu cháy', '#ff6a1a')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float a = amount / 100.0; float ph = sin(u_time * speed * 0.3) * 0.5 + 0.5;
  float burn = pow(noise(uv * 3.0 + vec2(u_time * 0.5, 0.0)), 2.0) * ph;
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(color * burn * a * 1.5, 0.0, 1.0));
  c.rgb += color * pow(ph, 12.0) * a * 0.4 * c.a;
  return c;
}` },
  dust: { name: 'Bụi & xước phim', cat: 'Retro', icon: '🌫', params: [P('amount', 'Mức', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float a = amount / 100.0; float t = floor(u_time * 12.0);
  vec2 g = uv * vec2(u_res.x / u_res.y, 1.0) * 18.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  vec2 o = vec2(rand(id + t + 3.0), rand(id + t + 9.0)) - 0.5;
  float spot = step(1.0 - 0.04 * a, rand(id + t)) * smoothstep(0.12, 0.0, length(f - o * 0.6));
  float sx = rand(vec2(t, 4.0));
  float sc = step(0.5, rand(vec2(t, 6.0))) * smoothstep(0.0015, 0.0, abs(uv.x - sx)) * a;
  c.rgb = mix(c.rgb, vec3(1.0) * c.a, clamp(spot * 0.8 + sc * 0.6, 0.0, 1.0));
  return c;
}` },

  // ================= ÁNH SÁNG =================
  lensflare: { name: 'Chói ống kính', cat: 'Ánh sáng', icon: '🌞', params: [P('amount', 'Độ sáng', 0, 100, 60), P('speed', 'Tốc độ', 0, 20, 4), C('color', 'Màu', '#ffd9a0')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0);
  vec2 L = vec2(0.5 + 0.35 * sin(u_time * speed * 0.2), 0.6 + 0.2 * cos(u_time * speed * 0.15));
  vec2 d = (uv - L) * asp; float core = exp(-length(d) * 14.0); float g = 0.0;
  for (int i = 0; i < 3; i++) { float k = 0.35 + float(i) * 0.4; vec2 gp = mix(L, vec2(1.0) - L, k); g += smoothstep(0.07 + float(i) * 0.02, 0.0, length((uv - gp) * asp)) * 0.22; }
  float streak = exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 3.0) * 0.5;
  vec3 f = clamp(color * (core + g + streak) * amount / 100.0, 0.0, 1.0);
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - f); return c;
}` },
  godrays: { name: 'Tia sáng', cat: 'Ánh sáng', icon: '🌤️', params: [P('amount', 'Độ sáng', 0, 100, 60), P('reach', 'Độ dài tia', 5, 100, 60), P('lx', 'Vị trí nguồn', 0, 100, 50), P('threshold', 'Ngưỡng', 0, 100, 55)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 Lp = vec2(lx / 100.0, 0.9); vec2 d = (Lp - uv) * reach / 100.0 / 24.0;
  vec3 acc = vec3(0.0); vec2 p = uv; float w = 1.0;
  for (int i = 0; i < 24; i++) { p += d; vec3 s = tex(p).rgb; acc += s * max(luma(s) - threshold / 100.0, 0.0) * w; w *= 0.96; }
  c.rgb += acc / 24.0 * amount / 100.0 * 3.0; return c;
}` },
  sparkle: { name: 'Lấp lánh sao', cat: 'Ánh sáng', icon: '✨', params: [P('amount', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 1, 20, 6), C('color', 'Màu', '#ffffff')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float s = 0.0;
  for (int i = 0; i < 24; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 24.0) break;
    vec2 p = vec2(rand(vec2(fi, 1.3)), rand(vec2(fi, 2.7)));
    float tw = pow(max(0.0, sin(u_time * (1.0 + rand(vec2(fi, 4.0)) * 2.0) * speed / 5.0 + fi * 5.0)), 6.0);
    vec2 d = (uv - p) * asp;
    float crs = exp(-abs(d.x) * 350.0) * exp(-abs(d.y) * 18.0) + exp(-abs(d.y) * 350.0) * exp(-abs(d.x) * 18.0);
    s += (crs * 0.8 + exp(-length(d) * 120.0)) * tw;
  }
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(color * s, 0.0, 1.0)); return c;
}` },
  dreamy: { name: 'Mờ ảo (Dreamy)', cat: 'Ánh sáng', icon: '☁️', params: [P('amount', 'Mức', 0, 100, 60), P('radius', 'Toả rộng', 2, 40, 14)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec4 b = vec4(0.0);
  for (int i = 0; i < 20; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) / 20.0) * radius; b += tex(uv + vec2(cos(a), sin(a)) * r * 2.0 / u_res); }
  b /= 20.0; vec3 s = 1.0 - (1.0 - c.rgb) * (1.0 - b.rgb * 0.9); float k = amount / 100.0;
  c.rgb = mix(c.rgb, s, k); c.rgb = mix(c.rgb, c.rgb * vec3(1.05, 0.98, 1.08), k * 0.5); return c;
}` },
  sunbeam: { name: 'Nắng xuyên cửa sổ', cat: 'Ánh sáng', icon: '🪟', params: [P('amount', 'Mức', 0, 100, 50), P('bands', 'Số dải', 1, 12, 4), C('color', 'Màu', '#ffe9a8')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float d = uv.x * 0.8 + uv.y * 0.6;
  float b = pow(sin(d * bands * 6.2831 + u_time * 0.5) * 0.5 + 0.5, 3.0) * (1.0 - uv.y * 0.6);
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(color * b * amount / 100.0 * 0.6, 0.0, 1.0)); return c;
}` },
  shine: { name: 'Lia sáng', cat: 'Ánh sáng', icon: '💎', params: [P('amount', 'Độ sáng', 0, 100, 60), P('speed', 'Tốc độ', 1, 30, 8), P('width', 'Độ rộng', 2, 60, 15), C('color', 'Màu', '#ffffff')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float d = uv.x + uv.y * 0.4; float pos = fract(u_time * speed / 10.0) * 2.4 - 0.7;
  float b = smoothstep(width / 100.0 * 0.5, 0.0, abs(d - pos));
  c.rgb += color * b * amount / 100.0 * c.a; return c;
}` },
  flicker: { name: 'Nhấp nháy sáng', cat: 'Ánh sáng', icon: '💡', params: [P('amount', 'Mức', 0, 100, 40), P('speed', 'Tốc độ', 1, 30, 10)], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); c.rgb *= 1.0 - amount / 100.0 * 0.5 * step(0.5, rand(vec2(floor(u_time * speed), 1.0))); return c; }` },

  // ================= NGHỆ THUẬT =================
  watercolor: { name: 'Màu nước', cat: 'Nghệ thuật', icon: '🎨', params: [P('amount', 'Độ loang', 0, 100, 60)], glsl: `
vec4 effect(vec2 uv){
  vec2 n = vec2(noise(uv * 40.0), noise(uv * 40.0 + 7.0)) - 0.5; vec2 u = uv + n * 0.012 * amount / 100.0;
  vec4 s = vec4(0.0);
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; float r = sqrt(float(i) / 12.0) * 4.0; s += tex(u + vec2(cos(a), sin(a)) * r / u_res); }
  vec4 c = unpremul(s / 12.0); c.rgb = mix(c.rgb, floor(c.rgb * 6.0 + 0.5) / 6.0, 0.5);
  c.rgb *= 0.94 + 0.06 * noise(uv * u_res * 0.5); return premul(c);
}` },
  oilpaint: { name: 'Sơn dầu', cat: 'Nghệ thuật', icon: '🖌️', params: [P('radius', 'Cỡ nét', 1, 4, 3)], glsl: `
void quad(vec2 uv, vec2 sgn, out vec3 mean, out float vr){
  vec2 t = 1.0 / u_res; vec3 s = vec3(0.0), s2 = vec3(0.0); float n = 0.0;
  for (int j = 0; j <= 4; j++) { for (int i = 0; i <= 4; i++) {
    if (float(i) > radius || float(j) > radius) continue;
    vec3 c = tex(uv + vec2(float(i), float(j)) * sgn * t).rgb; s += c; s2 += c * c; n += 1.0;
  } }
  mean = s / n; vec3 v = s2 / n - mean * mean; vr = v.r + v.g + v.b;
}
vec4 effect(vec2 uv){
  vec3 m0, m1, m2, m3; float v0, v1, v2, v3;
  quad(uv, vec2(-1.0, -1.0), m0, v0); quad(uv, vec2(1.0, -1.0), m1, v1); quad(uv, vec2(-1.0, 1.0), m2, v2); quad(uv, vec2(1.0, 1.0), m3, v3);
  vec3 r = m0; float mv = v0;
  if (v1 < mv) { mv = v1; r = m1; } if (v2 < mv) { mv = v2; r = m2; } if (v3 < mv) { mv = v3; r = m3; }
  return vec4(r, tex(uv).a);
}` },
  emboss: { name: 'Chạm nổi', cat: 'Nghệ thuật', icon: '🪨', params: [P('strength', 'Độ nổi', 0, 100, 50), P('keep', 'Giữ màu gốc (%)', 0, 100, 20)], glsl: `
vec4 effect(vec2 uv){
  vec2 t = 1.5 / u_res; vec4 c = tex(uv);
  float e = (luma(tex(uv + t).rgb) - luma(tex(uv - t).rgb)) * strength / 25.0 + 0.5;
  return vec4(mix(vec3(e) * c.a, c.rgb, keep / 100.0), c.a);
}` },
  crosshatch: { name: 'Đan chéo (bút mực)', cat: 'Nghệ thuật', icon: '🖋️', params: [P('spacing', 'Khoảng nét', 3, 20, 7), C('color', 'Màu mực', '#1b1b1b')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float l = luma(unpremul(c).rgb); vec2 px = uv * u_res; float h = 0.0;
  if (l < 0.8) h += step(mod(px.x + px.y, spacing), 1.0);
  if (l < 0.6) h += step(mod(px.x - px.y, spacing), 1.0);
  if (l < 0.4) h += step(mod(px.x + px.y - spacing * 0.5, spacing), 1.0);
  if (l < 0.2) h += step(mod(px.x - px.y - spacing * 0.5, spacing), 1.0);
  float ink = clamp(h, 0.0, 1.0);
  return vec4(mix(vec3(0.97, 0.95, 0.9), color, ink) * c.a, c.a);
}` },
  hexpixel: { name: 'Ô lục giác', cat: 'Nghệ thuật', icon: '⬢', params: [P('count', 'Số ô', 5, 80, 30)], glsl: `
vec2 hexCenter(vec2 p){
  const vec2 r = vec2(1.0, 1.7320508); const vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h;
  return p - (dot(a, a) < dot(b, b) ? a : b);
}
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); return tex(hexCenter(uv * asp * count) / count / asp); }` },
  colorpop: { name: 'Giữ một màu', cat: 'Nghệ thuật', icon: '🎯', params: [P('range', 'Độ rộng màu', 5, 100, 25), C('color', 'Màu giữ', '#ff2a2a')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec3 u = unpremul(c).rgb; vec3 hv = rgb2hsv(u); vec3 hk = rgb2hsv(color);
  float dh = abs(hv.x - hk.x); dh = min(dh, 1.0 - dh);
  float m = (1.0 - smoothstep(range / 200.0, range / 200.0 + 0.05, dh)) * step(0.12, hv.y);
  return premul(vec4(mix(vec3(luma(u)), u, m), c.a));
}` },

  // ================= MÉO / BIẾN DẠNG =================
  bulge: { name: 'Phồng / Thắt', cat: 'Méo', icon: '🫧', params: [P('strength', 'Lực (âm = thắt)', -100, 100, 60), P('radius', 'Bán kính', 5, 100, 45)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p); float R = radius / 100.0; float s = strength / 100.0;
  if (r < R && r > 1e-5) { float k = r / R; float ex = s >= 0.0 ? 1.0 + s * 1.5 : 1.0 / (1.0 - s * 1.5); p = p / r * R * pow(k, ex); }
  return tex(p / asp + 0.5);
}` },
  ripplering: { name: 'Gợn tròn', cat: 'Méo', icon: '⭕', params: [P('amp', 'Biên độ', 0, 100, 40), P('freq', 'Tần số', 5, 80, 30), P('speed', 'Tốc độ', 0, 20, 6)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p);
  float w = sin(r * freq - u_time * speed) * amp * 0.0006;
  return tex(uv + normalize(p + 1e-5) / asp * w);
}` },
  tile: { name: 'Lát gạch', cat: 'Méo', icon: '🔲', params: [P('count', 'Số ô', 1, 8, 3)], glsl: `
vec4 effect(vec2 uv){ return tex(fract(uv * count)); }` },
  slicesplit: { name: 'Cắt lát lệch', cat: 'Méo', icon: '🍰', params: [P('amount', 'Mức', 0, 100, 40), P('slices', 'Số lát', 2, 40, 10), P('speed', 'Tốc độ', 0, 20, 4)], glsl: `
vec4 effect(vec2 uv){ float k = floor(uv.y * slices); return tex(uv + vec2(sin(u_time * speed + k * 1.7) * amount / 100.0 * 0.08, 0.0)); }` },

  // ================= CHUYỂN ĐỘNG =================
  radialblur: { name: 'Mờ xoay', cat: 'Chuyển động', icon: '🌪️', params: [P('strength', 'Độ mạnh', 0, 100, 40)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; vec4 s = vec4(0.0); float a = strength / 100.0 * 0.15;
  for (int i = 0; i < 16; i++) { float t = (float(i) / 15.0 - 0.5) * a; float cs = cos(t), sn = sin(t); s += tex(vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs) / asp + 0.5); }
  return s / 16.0;
}` },
  motionblur: { name: 'Mờ theo hướng', cat: 'Chuyển động', icon: '➡️', params: [P('strength', 'Độ mạnh', 0, 100, 40), P('angle', 'Góc', 0, 360, 0)], glsl: `
vec4 effect(vec2 uv){
  float r = angle * 0.0174533; vec2 d = vec2(cos(r), sin(r)) * strength / 100.0 * 0.06; vec4 s = vec4(0.0);
  for (int i = 0; i < 16; i++) s += tex(uv + d * (float(i) / 15.0 - 0.5));
  return s / 16.0;
}` },
  trail: { name: 'Vệt bóng ma', cat: 'Chuyển động', icon: '👻', params: [P('dist', 'Khoảng cách', 1, 100, 30), P('angle', 'Góc', 0, 360, 0)], glsl: `
vec4 effect(vec2 uv){
  float r = angle * 0.0174533; vec2 d = vec2(cos(r), sin(r)) * dist / 1000.0; vec4 c = tex(uv); vec4 g = vec4(0.0);
  for (int i = 1; i <= 6; i++) g = max(g, tex(uv - d * float(i)) * (1.0 - float(i) / 7.0) * 0.75);
  return max(c, g);
}` },
  swingcam: { name: 'Lắc máy quay', cat: 'Chuyển động', icon: '🎥', params: [P('amount', 'Góc lắc (°)', 0, 30, 4), P('speed', 'Tốc độ', 1, 20, 4)], glsl: `
vec4 effect(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float a = sin(u_time * speed * 0.5) * amount * 0.01745;
  float cs = cos(a), sn = sin(a); p = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs) / (1.0 + abs(a) * 1.6);
  return tex(p / asp + 0.5);
}` },
  dolly: { name: 'Zoom đẩy chậm', cat: 'Chuyển động', icon: '🔍', params: [P('amount', 'Mức', 0, 100, 40), P('speed', 'Tốc độ', 1, 20, 3)], glsl: `
vec4 effect(vec2 uv){ float s = 1.0 + amount / 100.0 * 0.3 * (0.5 - 0.5 * cos(u_time * speed * 0.5)); return tex((uv - 0.5) / s + 0.5); }` },

  // ================= THỜI TIẾT & HẠT =================
  confetti: { name: 'Pháo giấy', cat: 'Thời tiết', icon: '🎉', params: [P('amount', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 1, 40, 15)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 acc = vec3(0.0); float m = 0.0;
  for (int i = 0; i < 40; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 40.0) break;
    float sp = 0.15 + rand(vec2(fi, 1.0)) * 0.25; float y = 1.1 - fract(rand(vec2(fi, 2.0)) + u_time * sp * speed / 10.0) * 1.3;
    float x = rand(vec2(fi, 3.0)) + sin(u_time * 2.0 + fi) * 0.03;
    vec2 d = (uv - vec2(x, y)) * asp; float ang = u_time * (2.0 + rand(vec2(fi, 4.0)) * 4.0) + fi;
    float cs = cos(ang), sn = sin(ang); d = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    float sz = 0.012 + rand(vec2(fi, 5.0)) * 0.01; float sh = step(abs(d.x), sz) * step(abs(d.y), sz * 0.5);
    acc = mix(acc, hsv2rgb(vec3(rand(vec2(fi, 6.0)), 0.8, 1.0)), sh); m = max(m, sh);
  }
  c.rgb = mix(c.rgb, acc, m); c.a = max(c.a, m); return c;
}` },
  fireflies: { name: 'Đom đóm', cat: 'Thời tiết', icon: '🪲', params: [P('amount', 'Mật độ', 0, 100, 50), C('color', 'Màu', '#d9ff6a')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float s = 0.0;
  for (int i = 0; i < 24; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 24.0) break;
    vec2 p = vec2(rand(vec2(fi, 1.0)), rand(vec2(fi, 2.0))) + vec2(sin(u_time * 0.4 + fi * 2.0), cos(u_time * 0.35 + fi * 3.0)) * 0.08;
    s += exp(-length((uv - p) * asp) * 60.0) * (0.5 + 0.5 * sin(u_time * 3.0 + fi * 4.0));
  }
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(color * s, 0.0, 1.0)); return c;
}` },
  bubbles: { name: 'Bong bóng', cat: 'Thời tiết', icon: '🫧', params: [P('amount', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 1, 40, 12)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float s = 0.0;
  for (int i = 0; i < 18; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 18.0) break;
    float y = fract(rand(vec2(fi, 2.0)) + u_time * (0.04 + rand(vec2(fi, 1.0)) * 0.06) * speed / 10.0) * 1.3 - 0.15;
    vec2 p = vec2(rand(vec2(fi, 3.0)) + sin(u_time + fi) * 0.02, y);
    float r = 0.02 + rand(vec2(fi, 4.0)) * 0.04; float d = length((uv - p) * asp);
    s += smoothstep(0.004, 0.0, abs(d - r)) + smoothstep(r, 0.0, d) * 0.08;
  }
  c.rgb += vec3(0.8, 0.9, 1.0) * clamp(s, 0.0, 1.0) * c.a; return c;
}` },
  fog: { name: 'Sương mù', cat: 'Thời tiết', icon: '🌁', params: [P('amount', 'Độ dày', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 4), C('color', 'Màu', '#dfe6ee')], glsl: `
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; } return v; }
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float f = fbm(uv * vec2(3.0, 2.0) + vec2(u_time * speed * 0.03, 0.0)) * (0.5 + 0.5 * uv.y);
  c.rgb = mix(c.rgb, color * c.a, clamp(f * amount / 100.0 * 1.4, 0.0, 0.85)); return c;
}` },
  sakura: { name: 'Hoa anh đào rơi', cat: 'Thời tiết', icon: '🌸', params: [P('amount', 'Mật độ', 0, 100, 40), P('speed', 'Tốc độ', 1, 40, 12), C('color', 'Màu cánh hoa', '#ffb7d5')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 acc = vec3(0.0); float m = 0.0;
  for (int i = 0; i < 30; i++) {
    float fi = float(i); if (fi > amount / 100.0 * 30.0) break;
    float y = 1.1 - fract(rand(vec2(fi, 2.0)) + u_time * (0.05 + rand(vec2(fi, 1.0)) * 0.08) * speed / 10.0) * 1.3;
    float x = rand(vec2(fi, 3.0)) + sin(u_time * 0.8 + fi * 2.0) * 0.06;
    vec2 d = (uv - vec2(x, y)) * asp; float ang = u_time * (0.8 + rand(vec2(fi, 4.0))) + fi;
    float cs = cos(ang), sn = sin(ang); d = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
    float sz = 0.012 + rand(vec2(fi, 5.0)) * 0.012; float e = (d.x / sz) * (d.x / sz) + (d.y / (sz * 0.6)) * (d.y / (sz * 0.6));
    float sh = smoothstep(1.0, 0.8, e);
    acc = mix(acc, mix(color, vec3(1.0), rand(vec2(fi, 7.0)) * 0.5), sh); m = max(m, sh);
  }
  c.rgb = mix(c.rgb, acc, m); c.a = max(c.a, m); return c;
}` },

  // ================= KHUNG & VIỀN =================
  border: { name: 'Viền màu', cat: 'Khung & viền', icon: '🟦', params: [P('thick', 'Độ dày', 0, 100, 20), C('color', 'Màu viền', '#ffffff')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float e = min(min(uv.x, 1.0 - uv.x) * u_res.x, min(uv.y, 1.0 - uv.y) * u_res.y);
  float th = thick / 100.0 * u_res.y * 0.1; float k = smoothstep(th, th - 1.5, e);
  c.rgb = mix(c.rgb, color, k); c.a = mix(c.a, 1.0, k); return c;
}` },
  roundcorner: { name: 'Bo góc video', cat: 'Khung & viền', icon: '🔳', params: [P('radius', 'Độ bo', 0, 100, 30)], glsl: `
vec4 effect(vec2 uv){
  vec2 p = (uv - 0.5) * u_res; vec2 b = u_res * 0.5; float r = radius / 100.0 * min(u_res.x, u_res.y) * 0.5;
  vec2 q = abs(p) - b + r; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  return tex(uv) * smoothstep(1.0, -1.0, d);
}` },
  glowborder: { name: 'Viền sáng', cat: 'Khung & viền', icon: '🔆', params: [P('amount', 'Độ sáng', 0, 100, 70), P('thick', 'Độ dày', 1, 60, 20), C('color', 'Màu', '#22d3ee')], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); float e = min(min(uv.x, 1.0 - uv.x) * u_res.x, min(uv.y, 1.0 - uv.y) * u_res.y);
  float g = exp(-e / (thick * 0.01 * u_res.y + 1.0)) * amount / 100.0 * (0.8 + 0.2 * sin(u_time * 3.0));
  c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - clamp(color * g, 0.0, 1.0)); return c;
}` },
  frame: { name: 'Khung ảnh', cat: 'Khung & viền', icon: '🖼️', params: [P('thick', 'Độ dày', 1, 100, 25), C('color', 'Màu khung', '#ffffff')], glsl: `
vec4 effect(vec2 uv){
  float m = thick / 100.0 * 0.2; vec2 u = (uv - 0.5) / (1.0 - 2.0 * m) + 0.5;
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(color, 1.0);
  return tex(u);
}` },

  // ================= MÀU ĐỘNG =================
  huecycle: { name: 'Cầu vồng đổi màu', cat: 'Màu động', icon: '🌈', params: [P('amount', 'Mức', 0, 100, 100), P('speed', 'Tốc độ', 0, 40, 6)], glsl: `
vec4 effect(vec2 uv){
  vec4 c = tex(uv); vec3 u = unpremul(c).rgb; vec3 hv = rgb2hsv(u); hv.x = fract(hv.x + u_time * speed * 0.05);
  return premul(vec4(mix(u, hsv2rgb(hv), amount / 100.0), c.a));
}` },
  // ================= LÀM ĐẸP =================
  // Mặt nạ da theo YCbCr (không cần nhận diện khuôn mặt): làm mịn giữ cạnh (bilateral), sáng da, hồng hào, làm nét phần không phải da.
  beauty: { name: 'Làm đẹp da', cat: 'Làm đẹp', icon: '💆', params: [P('soft', 'Mịn da', 0, 100, 55), P('whiten', 'Sáng da', 0, 100, 25), P('rosy', 'Hồng hào', 0, 100, 18), P('sharp', 'Làm nét', 0, 100, 20)], glsl: `
float skinMask(vec3 c){ float cb = 0.5 + dot(c, vec3(-0.168736, -0.331264, 0.5)); float cr = 0.5 + dot(c, vec3(0.5, -0.418688, -0.081312));
  return smoothstep(0.28, 0.33, cb) * smoothstep(0.52, 0.47, cb) * smoothstep(0.49, 0.53, cr) * smoothstep(0.72, 0.67, cr); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 px = 1.0 / u_res; float rad = (1.2 + soft * 0.05) * (u_res.y / 720.0); vec3 acc = c.rgb; float ws = 1.0;
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; float r = rad * (i % 2 == 0 ? 1.0 : 0.55); vec3 s = tex(uv + vec2(cos(a), sin(a)) * px * r).rgb; float d = length(s - c.rgb); float w = exp(-d * d * 70.0); acc += s * w; ws += w; }
  vec3 sm = acc / ws; float sk = skinMask(c.rgb); vec3 col = mix(c.rgb, sm, sk * soft * 0.01);
  col += (vec3(1.0) - col) * 0.32 * whiten * 0.01 * sk; col += vec3(0.06, -0.015, 0.0) * rosy * 0.01 * sk * (1.0 - col.r * 0.4);
  col += (c.rgb - sm) * sharp * 0.03 * (1.0 - sk * 0.8); return vec4(clamp(col, 0.0, 1.0), c.a); }` },
  beautyglow: { name: 'Da rạng rỡ (mịn + bloom)', cat: 'Làm đẹp', icon: '🌟', params: [P('soft', 'Mịn da', 0, 100, 65), P('glowv', 'Toả sáng', 0, 100, 45)], glsl: `
float skinMask(vec3 c){ float cb = 0.5 + dot(c, vec3(-0.168736, -0.331264, 0.5)); float cr = 0.5 + dot(c, vec3(0.5, -0.418688, -0.081312));
  return smoothstep(0.28, 0.33, cb) * smoothstep(0.52, 0.47, cb) * smoothstep(0.49, 0.53, cr) * smoothstep(0.72, 0.67, cr); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 px = 1.0 / u_res; float rad = (1.5 + soft * 0.05) * (u_res.y / 720.0); vec3 acc = c.rgb; float ws = 1.0;
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; float r = rad * (i % 2 == 0 ? 1.0 : 0.55); vec3 s = tex(uv + vec2(cos(a), sin(a)) * px * r).rgb; float d = length(s - c.rgb); float w = exp(-d * d * 60.0); acc += s * w; ws += w; }
  vec3 sm = acc / ws; float sk = skinMask(c.rgb); vec3 col = mix(c.rgb, sm, sk * soft * 0.01);
  vec3 g = vec3(0.0); for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; g += tex(uv + vec2(cos(a), sin(a)) * px * 14.0 * (u_res.y / 720.0)).rgb; } g /= 12.0;
  col += max(g - 0.45, 0.0) * glowv * 0.0045 * (0.4 + sk); col = mix(col, col * vec3(1.04, 1.0, 0.98) + 0.015, 0.5); return vec4(clamp(col, 0.0, 1.0), c.a); }` },
  faceclear: { name: 'Nét mặt rõ (làm nét da + tương phản)', cat: 'Làm đẹp', icon: '🔍', params: [P('amount', 'Mức', 0, 100, 50)], glsl: `
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 px = 1.0 / u_res * (u_res.y / 720.0); vec3 b = (tex(uv + vec2(px.x, 0.0)).rgb + tex(uv - vec2(px.x, 0.0)).rgb + tex(uv + vec2(0.0, px.y)).rgb + tex(uv - vec2(0.0, px.y)).rgb) * 0.25;
  vec3 col = c.rgb + (c.rgb - b) * amount * 0.04; col = (col - 0.5) * (1.0 + amount * 0.0014) + 0.5; return vec4(clamp(col, 0.0, 1.0), c.a); }` },
  // Trắng da: chỉ tác động vùng da (mặt nạ YCbCr), nâng sáng theo đường cong mềm để không cháy, chỉnh tông hồng/trung tính/lạnh.
  skinwhite: { name: 'Trắng da', cat: 'Làm đẹp', icon: '🤍', params: [P('amount', 'Độ trắng', 0, 100, 45), P('tone', 'Tông (lạnh ↔ hồng)', 0, 100, 55), P('glowa', 'Mịn sáng', 0, 100, 25)], glsl: `
float skinMask(vec3 c){ float cb = 0.5 + dot(c, vec3(-0.168736, -0.331264, 0.5)); float cr = 0.5 + dot(c, vec3(0.5, -0.418688, -0.081312));
  return smoothstep(0.28, 0.33, cb) * smoothstep(0.52, 0.47, cb) * smoothstep(0.49, 0.53, cr) * smoothstep(0.72, 0.67, cr); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 u = unpremul(c).rgb; float sk = skinMask(u); vec2 px = 1.0 / u_res * (u_res.y / 720.0);
  vec3 b = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; b += tex(uv + vec2(cos(a), sin(a)) * px * 3.0).rgb; } b /= 8.0;
  vec3 col = mix(u, mix(u, b, 0.6), sk * glowa * 0.01);
  float k = amount * 0.01 * sk; vec3 lift = vec3(1.0) - pow(vec3(1.0) - col, vec3(1.0 + 0.9 * k));
  vec3 tint = mix(vec3(0.96, 1.0, 1.05), vec3(1.05, 0.99, 1.0), tone * 0.01);
  col = mix(col, lift * tint, k > 0.0 ? min(1.0, k * 1.6) : 0.0); col = mix(col, vec3(luma(col)), k * 0.18);
  return premul(vec4(clamp(col, 0.0, 1.0), c.a)); }` },
  // Khử mắt đỏ tự động: tìm điểm ảnh đỏ rực, nhỏ gọn, bao quanh bởi vùng không đỏ (loại môi / áo đỏ lớn) rồi nén kênh đỏ.
  redeye: { name: 'Khử mắt đỏ (tự động)', cat: 'Làm đẹp', icon: '👁️', params: [P('amount', 'Mức khử', 0, 100, 90), P('sens', 'Độ nhạy', 0, 100, 55)], glsl: `
float redness(vec3 c){ float m = max(c.g, c.b); return smoothstep(0.18, 0.42, c.r - m) * smoothstep(0.22, 0.4, c.r) * smoothstep(0.62, 0.38, m / max(c.r, 0.001)); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 u = unpremul(c).rgb; float r0 = redness(u); if (r0 < 0.02) return c;
  float R = u_res.y * (0.012 + (100.0 - sens) * 0.0002); vec2 px = 1.0 / u_res; float ring = 0.0;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; ring += redness(tex(uv + vec2(cos(a), sin(a)) * px * R * 2.4).rgb); } ring /= 8.0;
  float k = r0 * smoothstep(0.55, 0.15, ring) * amount * 0.01;
  vec3 fix = vec3(min(u.r, (u.g + u.b) * 0.5) * 0.55, u.g * 0.8, u.b * 0.8);
  return premul(vec4(mix(u, fix, k), c.a)); }` },
  // Khử mắt đỏ theo điểm chỉ định (x1,y1,x2,y2 ∈ 0..1 trong khung hình; -1 = không dùng). Công cụ "Khuôn mặt AI" tự điền vị trí hai mắt.
  redeye_pt: { name: 'Khử mắt đỏ (theo vị trí mắt)', cat: 'Làm đẹp', icon: '🎯', params: [P('x1', 'Mắt 1 · X', -1, 1, -1, 0.001), P('y1', 'Mắt 1 · Y', -1, 1, -1, 0.001), P('x2', 'Mắt 2 · X', -1, 1, -1, 0.001), P('y2', 'Mắt 2 · Y', -1, 1, -1, 0.001)], glsl: `
float eyeK(vec2 uv, vec2 e, float rad){ if (e.x < 0.0 || e.y < -0.5) return 0.0; vec2 d = (uv - e) * vec2(u_res.x / u_res.y, 1.0); return smoothstep(rad, rad * 0.45, length(d)); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 e1 = vec2(x1, x1 < 0.0 ? -1.0 : 1.0 - y1), e2 = vec2(x2, x2 < 0.0 ? -1.0 : 1.0 - y2);
  float dist = (e1.x < 0.0 || e2.x < 0.0) ? 0.08 : length((e1 - e2) * vec2(u_res.x / u_res.y, 1.0));
  float rad = dist * 0.17; float k = max(eyeK(uv, e1, rad), eyeK(uv, e2, rad)); if (k <= 0.0) return c;
  vec3 u = unpremul(c).rgb; float red = smoothstep(0.04, 0.2, u.r - max(u.g, u.b) * 0.9) ; k *= red;
  vec3 fix = vec3(min(u.r, (u.g + u.b) * 0.5) * 0.5, u.g * 0.8, u.b * 0.8);
  return premul(vec4(mix(u, fix, k), c.a)); }` },
  // Chỉnh dáng mặt (warp theo điểm mốc khuôn mặt): "Khuôn mặt AI" tự điền vị trí mắt / cằm (toạ độ 0..1, y xuống như ảnh).
  bigeyes: { name: 'Mắt to (theo vị trí mắt)', cat: 'Làm đẹp', icon: '👀', params: [P('amount', 'Độ to', 0, 100, 35), P('x1', 'Mắt 1 · X', -1, 1, -1, 0.001), P('y1', 'Mắt 1 · Y', -1, 1, -1, 0.001), P('x2', 'Mắt 2 · X', -1, 1, -1, 0.001), P('y2', 'Mắt 2 · Y', -1, 1, -1, 0.001)], glsl: `
vec2 bulge(vec2 uv, vec2 e, float rad, float k){ if (e.x < 0.0 || e.y < -0.5) return uv; vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - e) * asp; float l = length(d) / rad; if (l >= 1.0) return uv;
  float f = 1.0 - k * pow(1.0 - l * l, 1.6); return e + d / asp * f; }
vec4 effect(vec2 uv){ vec2 e1 = vec2(x1, x1 < 0.0 ? -1.0 : 1.0 - y1), e2 = vec2(x2, x2 < 0.0 ? -1.0 : 1.0 - y2);
  float dist = (x1 < 0.0 || x2 < 0.0) ? 0.1 : length((e1 - e2) * vec2(u_res.x / u_res.y, 1.0)); float rad = dist * 0.36; float k = amount * 0.006;
  vec2 u = bulge(uv, e1, rad, k); u = bulge(u, e2, rad, k); return tex(u); }` },
  faceslim: { name: 'Thon mặt / V-line (theo khuôn mặt)', cat: 'Làm đẹp', icon: '🫦', params: [P('amount', 'Độ thon', 0, 100, 30), P('cx', 'Trục mặt · X', -1, 1, -1, 0.001), P('ey', 'Đường mắt · Y', -1, 1, -1, 0.001), P('cy', 'Cằm · Y', -1, 1, -1, 0.001)], glsl: `
vec4 effect(vec2 uv){ if (cx < 0.0 || cy < 0.0) return tex(uv); float ey1 = 1.0 - ey, cy1 = 1.0 - cy; float L = max(ey1 - cy1, 0.01); // chiều cao từ mắt tới cằm
  float asp = u_res.x / u_res.y; float t = (ey1 - uv.y) / L; // 0 ở đường mắt, 1 ở cằm
  float wy = smoothstep(0.25, 0.75, t) * (1.0 - smoothstep(1.0, 1.35, t)); float dx = (uv.x - cx) * asp; float hw = L * 1.0;
  float wx = 1.0 - smoothstep(hw * 0.7, hw * 1.12, abs(dx)); float k = amount * 0.0036 * wy * wx;
  vec2 u = vec2(cx + (uv.x - cx) * (1.0 + k * (0.6 + abs(dx) / hw)), uv.y); return tex(u); }` },
  perspwarp: { name: 'Phối cảnh mặt phẳng (bám phối cảnh)', cat: 'Méo', icon: '📐', params: [P('a', 'Co giãn lệch (ln tỉ lệ ngang/dọc)', -1, 1, 0, 0.001), P('b', 'Xiên', -2, 2, 0, 0.001), P('hx', 'Phối cảnh ngang (1/chiều cao khung)', -5, 5, 0, 0.0005), P('hy', 'Phối cảnh dọc (1/chiều cao khung)', -5, 5, 0, 0.0005), P('cx', 'Tâm X (% bề rộng khung)', -100, 200, 50, 0.01), P('cy', 'Tâm Y (% chiều cao khung)', -100, 200, 50, 0.01)], glsl: `
// Làm méo lớp (đã đặt đúng vị trí / xoay / phóng) theo phối cảnh của mặt phẳng nghiêng quanh tâm (cx, cy): lấy mẫu p = N·q / (1 + h·q),
// N = [[eᵃ, b],[0, e⁻ᵃ]], q = vị trí điểm xuất ra so với tâm (trục y hướng xuống, đơn vị = chiều cao khung). Do "Bám vật thể → phối cảnh" ghi keyframe.
vec4 effect(vec2 uv){ float asp = u_res.x / u_res.y; vec2 c = vec2(cx * 0.01, cy * 0.01);
  vec2 q = vec2((uv.x - c.x) * asp, (1.0 - uv.y) - c.y);
  float den = 1.0 + hx * q.x + hy * q.y; if (abs(den) < 0.05) return vec4(0.0);
  vec2 p = vec2(exp(a) * q.x + b * q.y, exp(-a) * q.y) / den;
  return tex(vec2(c.x + p.x / asp, 1.0 - (c.y + p.y))); }` },
  jellofix: { name: 'Bù rung thạch theo hàng (jello)', cat: 'Méo', icon: '🫧', params: [P('ax1', 'Lệch ngang, sóng 1 (% bề rộng)', -10, 10, 0, 0.01), P('ax2', 'Lệch ngang, sóng 2', -10, 10, 0, 0.01), P('ax3', 'Lệch ngang, sóng 3', -10, 10, 0, 0.01), P('ay1', 'Lệch dọc, sóng 1 (% chiều cao)', -10, 10, 0, 0.01), P('ay2', 'Lệch dọc, sóng 2', -10, 10, 0, 0.01), P('ay3', 'Lệch dọc, sóng 3', -10, 10, 0, 0.01)], glsl: `
// Rung nhanh làm MỖI dải hàng lệch khác nhau trong một khung (thạch). Độ lệch theo hàng được xấp xỉ bằng 3 sóng cos(kπs), s = vị trí hàng từ trên xuống.
// Bù ngược: lấy mẫu tại vị trí cộng thêm độ lệch của chính hàng đó (nội dung bị đẩy sang phải W thì điểm cần hiển thị nằm ở x + W). Hệ số do Ổn định hình ghi thành keyframe.
vec4 effect(vec2 uv){ float s = 1.0 - uv.y; float pi = 3.14159265;
  float wx = ax1 * cos(pi * s) + ax2 * cos(2.0 * pi * s) + ax3 * cos(3.0 * pi * s);
  float wy = ay1 * cos(pi * s) + ay2 * cos(2.0 * pi * s) + ay3 * cos(3.0 * pi * s);
  return tex(vec2(uv.x + wx * 0.01, uv.y - wy * 0.01)); }` },
  rsfix: { name: 'Bù rolling-shutter (méo thạch)', cat: 'Méo', icon: '🍮', params: [P('sx', 'Xiên ngang (% bề rộng / cả chiều cao)', -30, 30, 0, 0.01), P('sy', 'Co giãn dọc (% chiều cao)', -30, 30, 0, 0.01)], glsl: `
// Cảm biến đọc từng hàng nên khi máy quay / vật chuyển động, hàng dưới bị lệch so với hàng trên (khung bị xiên / co giãn).
// Bù ngược: dịch mỗi hàng theo vị trí của nó so với hàng giữa. sx > 0: nội dung đang chuyển sang PHẢI nên hàng dưới bị đẩy sang phải.
vec4 effect(vec2 uv){ float k = 0.5 - uv.y; return tex(vec2(uv.x + sx * 0.01 * k, uv.y - sy * 0.01 * k)); }` },
};

// Nhóm hiệu ứng cũ → nhóm mới (kiểu CapCut). Hiệu ứng không có trong bảng giữ nguyên nhóm.
export const EFFECT_CAT_OVERRIDE = {
  glitch: 'Glitch', rgbsplit: 'Glitch', rgbshake: 'Glitch',
  snow: 'Thời tiết', rain: 'Thời tiết', hearts: 'Thời tiết',
  tiltshift: 'Cơ bản', letterbox: 'Khung & viền',
};

// Danh sách “Phổ biến” – hiện đầu tiên trong bảng hiệu ứng
export const POPULAR_EFFECTS = ['glitch', 'vhs', 'rgbsplit', 'glow', 'zoompulse', 'shake', 'lightleak', 'crt', 'dreamy', 'sparkle', 'filmburn', 'strobe', 'zoomblur', 'neonedge', 'letterbox', 'dvcam', 'sakura', 'confetti',
  // gói Kho 1.9 (chỉ hiện khi gói đang bật)
  'nl_neonframe_hong', 'nl_sparkle', 'nl_lightsweep', 'nl_colorflash_trang', 'nl_bokehlight_am', 'cm_beatzoom_b128', 'cm_shakedir_dongdat', 'bz_radialblur_nhip', 'g2_rgbdir_a0', 'g2_glslice', 'pa_discospot_hongcyan', 'pa_strobehue', 'nl_shapesfall_s0', 'nl_shapesfall_s14', 'na_skytint_hoanghon', 'rf_vintagetint_sepia', 'st_halftonec_popdo', 'f2_borderc_hong_d', 'wp_kaleidoc_n6', 'wp_mirrortile_g22', 'rf_crtmask_tv', 'cm_heartbeat', 'lx_orbglow_lan', 'lx_edgelight_hong0', 'lx_gradov_hong_lam', 'lx_stripov_hong45', 'ln_bokehshape_1hong', 'ln_beams_hongb', 'ln_rays_vangt', 'ln_lensflare_camtl', 'ln_hologram_cyann', 'ln_frosted_w050', 'ly_splitscreen_2x2f0', 'ly_splitscreen_3x3f3', 'ly_ghost_hong45', 'ly_digirain_lad'];

// Thứ tự hiển thị các nhóm
export const EFFECT_CAT_ORDER = ['Phổ biến', 'Cơ bản', 'Làm đẹp', 'Màu sắc', 'Màu động', 'Phủ màu & Hoạ tiết', 'Ánh sáng', 'Neon', 'Sao & Lấp lánh', 'Tình yêu', 'Thiên nhiên', 'Thời tiết', 'Tiệc & Disco', 'Mờ & Zoom', 'Méo', 'Chuyển động', 'Glitch', 'Hiệu ứng số', 'Retro', 'Nghệ thuật', 'Khung & viền', 'Chia màn & Bóng', 'Điện ảnh', 'Lớp phủ', 'Pro'];

// ================= CHUYỂN CẢNH MỚI =================
export const EXTRA_TRANSITIONS = {
  splith: { name: 'Mở từ giữa (ngang)', icon: '↔️', glsl: `vec4 transition(vec2 uv){ float d = abs(uv.x - 0.5) * 2.0; return d < ease(progress) ? getToColor(uv) : getFromColor(uv); }` },
  splitv: { name: 'Mở từ giữa (dọc)', icon: '↕️', glsl: `vec4 transition(vec2 uv){ float d = abs(uv.y - 0.5) * 2.0; return d < ease(progress) ? getToColor(uv) : getFromColor(uv); }` },
  closeh: { name: 'Khép vào giữa', icon: '🔽', glsl: `vec4 transition(vec2 uv){ float d = abs(uv.x - 0.5) * 2.0; return d > 1.0 - ease(progress) ? getToColor(uv) : getFromColor(uv); }` },
  doors: { name: 'Mở cửa', icon: '🚪', glsl: `vec4 transition(vec2 uv){
  float p = ease(progress);
  if (abs(uv.x - 0.5) * 2.0 < p) return getToColor(uv);
  vec2 u = uv; u.x = uv.x < 0.5 ? uv.x + p * 0.5 : uv.x - p * 0.5;
  return getFromColor(u);
}` },
  flip: { name: 'Lật thẻ', icon: '🃏', glsl: `vec4 transition(vec2 uv){
  float s = cos(progress * 3.14159); vec2 u = vec2((uv.x - 0.5) / max(abs(s), 0.001) + 0.5, uv.y);
  vec4 c = progress < 0.5 ? getFromColor(u) : getToColor(u);
  c.rgb *= 0.6 + 0.4 * abs(s); return c;
}` },
  cube: { name: 'Khối lập phương', icon: '🧊', glsl: `vec4 transition(vec2 uv){
  float p = clamp(ease(progress), 0.001, 0.999);
  if (uv.x < 1.0 - p) { float t = uv.x / (1.0 - p); float hf = 1.0 - 0.3 * p * (1.0 - t); vec4 c = getFromColor(vec2(t, (uv.y - 0.5) / hf + 0.5)); c.rgb *= 1.0 - 0.4 * p; return c; }
  float t = (uv.x - (1.0 - p)) / p; float hf = 1.0 - 0.3 * (1.0 - p) * t; vec4 c = getToColor(vec2(t, (uv.y - 0.5) / hf + 0.5)); c.rgb *= 0.6 + 0.4 * p; return c;
}` },
  windowslice: { name: 'Cắt lát trượt', icon: '🎞', glsl: `vec4 transition(vec2 uv){
  float k = floor(uv.x * 8.0); float dir = mod(k, 2.0) < 1.0 ? 1.0 : -1.0; float p = ease(progress);
  float y = uv.y - dir * p;
  if (y >= 0.0 && y <= 1.0) return getFromColor(vec2(uv.x, y));
  return getToColor(vec2(uv.x, uv.y + dir * (1.0 - p)));
}` },
  stripes: { name: 'Dải chéo', icon: '〽️', glsl: `vec4 transition(vec2 uv){ float k = fract((uv.x + uv.y) * 8.0); return mix(getFromColor(uv), getToColor(uv), smoothstep(0.02, -0.02, k - ease(progress) * 1.04)); }` },
  hexagon: { name: 'Ô lục giác', icon: '⬢', glsl: `
vec2 hexCenter(vec2 p){ const vec2 r = vec2(1.0, 1.7320508); const vec2 h = r * 0.5; vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h; return p - (dot(a, a) < dot(b, b) ? a : b); }
vec4 transition(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 c = hexCenter(uv * asp * 14.0); return mix(getFromColor(uv), getToColor(uv), step(rand(floor(c * 7.0)), progress * 1.1 - 0.05)); }` },
  swirl: { name: 'Xoáy chuyển', icon: '🌀', glsl: `vec4 transition(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p);
  float a = sin(progress * 3.14159) * (1.0 - min(r, 1.0)) * 6.0; float cs = cos(a), sn = sin(a);
  vec2 u = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs) / asp + 0.5;
  return mix(getFromColor(u), getToColor(u), smoothstep(0.35, 0.65, progress));
}` },
  lumawipe: { name: 'Quét theo độ sáng', icon: '🔆', glsl: `vec4 transition(vec2 uv){ float l = luma(getFromColor(uv).rgb); return mix(getFromColor(uv), getToColor(uv), smoothstep(-0.1, 0.1, progress * 1.2 - 0.1 - l)); }` },
  rgbsplit: { name: 'Tách màu RGB', icon: '🔴', glsl: `vec4 transition(vec2 uv){
  float k = sin(progress * 3.14159); vec2 d = vec2(0.03 * k, 0.0);
  vec4 a = mix(getFromColor(uv + d), getToColor(uv + d), progress); vec4 b = mix(getFromColor(uv), getToColor(uv), progress); vec4 c = mix(getFromColor(uv - d), getToColor(uv - d), progress);
  return vec4(a.r, b.g, c.b, b.a);
}` },
  whip: { name: 'Lướt máy quay (ngang)', icon: '💨', glsl: `vec4 transition(vec2 uv){
  float p = ease(progress); float k = sin(p * 3.14159); vec4 acc = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    vec2 u = uv + vec2((float(i) / 11.0 - 0.5) * 0.25 * k, 0.0);
    acc += (u.x < 1.0 - p) ? getFromColor(u + vec2(p, 0.0)) : getToColor(u + vec2(p - 1.0, 0.0));
  }
  return acc / 12.0;
}` },
  whipvert: { name: 'Lướt máy quay (dọc)', icon: '🌬️', glsl: `vec4 transition(vec2 uv){
  float p = ease(progress); float k = sin(p * 3.14159); vec4 acc = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    vec2 u = uv + vec2(0.0, (float(i) / 11.0 - 0.5) * 0.25 * k);
    acc += (u.y < 1.0 - p) ? getFromColor(u + vec2(0.0, p)) : getToColor(u + vec2(0.0, p - 1.0));
  }
  return acc / 12.0;
}` },
  shake: { name: 'Rung chuyển', icon: '📳', glsl: `vec4 transition(vec2 uv){
  float k = sin(progress * 3.14159); float t = floor(progress * 30.0);
  vec2 o = (vec2(rand(vec2(t, 1.0)), rand(vec2(t, 2.0))) - 0.5) * 0.15 * k; vec2 u = (uv - 0.5) / (1.0 + k * 0.2) + 0.5 + o;
  return mix(getFromColor(u), getToColor(u), smoothstep(0.42, 0.58, progress));
}` },
  burn: { name: 'Cháy phim', icon: '🔥', params: [C('tintA', 'Màu lửa', '#ff8c26'), C('tintB', 'Màu lõi sáng', '#ffe6b3'), P('power', 'Cường độ', 0, 200, 100)], glsl: `vec4 transition(vec2 uv){
  float k = exp(-pow((progress - 0.5) * 5.2, 2.0)); vec4 c = mix(getFromColor(uv), getToColor(uv), smoothstep(0.4, 0.6, progress));
  c.rgb += (tintA * k * 1.2 + tintB * pow(k, 4.0)) * (0.6 + 0.4 * noise(uv * 5.0 + progress * 3.0)) * power / 100.0; return c;
}` },
  inkdrop: { name: 'Mực loang', icon: '🖋️', glsl: `vec4 transition(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); float d = length((uv - 0.5) * asp); float n = noise(uv * 8.0) * 0.3 + noise(uv * 20.0) * 0.1;
  float m = smoothstep(0.02, -0.02, d + n * 0.4 - ease(progress) * 1.2); return mix(getFromColor(uv), getToColor(uv), m);
}` },
  fall: { name: 'Rơi xuống', icon: '⬇', glsl: `vec4 transition(vec2 uv){
  float p = progress * progress * 1.15; vec4 f = getFromColor(vec2(uv.x, uv.y + p)); return f + getToColor(uv) * (1.0 - f.a);
}` },
  doommelt: { name: 'Tan chảy', icon: '🫠', glsl: `vec4 transition(vec2 uv){
  float col = floor(uv.x * 40.0); float dl = rand(vec2(col, 1.0)) * 0.4; float t = clamp((progress - dl) / 0.6, 0.0, 1.0);
  vec4 f = getFromColor(vec2(uv.x, uv.y + t * t * 1.2)); return f + getToColor(uv) * (1.0 - f.a);
}` },
  crosszoom: { name: 'Zoom xuyên', icon: '🚀', glsl: `vec4 transition(vec2 uv){
  float s = sin(progress * 3.14159); vec2 d = (uv - 0.5) * s * 0.3; vec4 acc = vec4(0.0);
  for (int i = 0; i < 12; i++) { vec2 u = uv - d * (float(i) / 12.0); acc += mix(getFromColor(u), getToColor(u), smoothstep(0.35, 0.65, progress)); }
  return acc / 12.0;
}` },
  lightsweep: { name: 'Quét ánh sáng', icon: '🔦', params: [C('tint', 'Màu tia sáng', '#ffffff'), P('power', 'Độ sáng', 0, 200, 60)], glsl: `vec4 transition(vec2 uv){
  float d = uv.x + uv.y * 0.3; float pos = progress * 1.6 - 0.3; vec4 c = mix(getFromColor(uv), getToColor(uv), smoothstep(0.03, -0.03, d - pos));
  c.rgb += tint * exp(-abs(d - pos) * 25.0) * power / 100.0; return c;
}` },
  polka: { name: 'Chấm bi', icon: '🔴', glsl: `vec4 transition(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); float d = length(fract(uv * asp * 14.0) - 0.5);
  return mix(getFromColor(uv), getToColor(uv), smoothstep(0.01, -0.01, d - progress * 0.75));
}` },
  star: { name: 'Ngôi sao', icon: '⭐', glsl: `vec4 transition(vec2 uv){
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float a = atan(p.y, p.x); float R = ease(progress) * 1.6;
  return mix(getFromColor(uv), getToColor(uv), smoothstep(0.01, -0.01, length(p) - R * mix(0.55 + 0.45 * cos(5.0 * a), 1.0, smoothstep(0.6, 1.0, progress))));
}` },
  mosaicflip: { name: 'Lật ô', icon: '🔳', glsl: `vec4 transition(vec2 uv){
  vec2 g = vec2(8.0, 5.0); vec2 id = floor(uv * g); vec2 f = fract(uv * g);
  float dl = rand(id) * 0.5; float t = clamp((progress - dl) / 0.5, 0.0, 1.0); float s = cos(t * 3.14159);
  vec2 u = vec2((f.x - 0.5) / max(abs(s), 0.001) + 0.5, f.y);
  if (u.x < 0.0 || u.x > 1.0) return vec4(0.0);
  vec2 q = (id + u) / g; return t < 0.5 ? getFromColor(q) : getToColor(q);
}` },
  wind: { name: 'Gió thổi', icon: '🍃', glsl: `vec4 transition(vec2 uv){
  float r = rand(vec2(floor(uv.y * 60.0), 1.0)); float thr = uv.x * 0.6 + r * 0.4;
  return mix(getFromColor(uv), getToColor(uv), smoothstep(0.03, 0.0, thr - (progress * 1.4 - 0.2)));
}` },
};
