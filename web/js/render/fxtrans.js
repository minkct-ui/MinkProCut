// Thư viện chuyển cảnh mở rộng (đợt 2): glitch/TV, ánh sáng, biến dạng, thiên nhiên, phong cách…
// Mỗi chuyển cảnh là GLSL `vec4 transition(vec2 uv)` dùng getFromColor / getToColor / progress / ease.
// Quy ước: progress = 0 → đúng cảnh trước, progress = 1 → đúng cảnh sau (được kiểm tra tự động).

const A = 'vec2(u_res.x / u_res.y, 1.0)';

// Hàm dùng chung (chỉ khai báo, không tốn nếu không gọi)
export const TRANS_LIB = `
float sm(float d, float w){ return 1.0 - smoothstep(-w, w, d); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
float poly(vec2 p, float n){ float a = atan(p.y, p.x) + 3.14159265; float r = 6.2831853 / n; return cos(floor(0.5 + a / r) * r - a) * length(p); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec4 mixFT(vec2 u, float m){ return mix(getFromColor(u), getToColor(u), m); }
vec2 mir(vec2 u){ return 1.0 - abs(1.0 - mod(u, 2.0)); }
`;
const T = (name, icon, body, params) => ({ name, icon, glsl: TRANS_LIB + body, ...(params ? { params } : {}) });
// Tuỳ chọn hiển thị ở tab “Chuyển cảnh”: số → thanh trượt, màu → ô chọn màu. Giá trị mặc định = giao diện gốc.
const P = (name, label, min, max, def, step = 1) => ({ name, label, min, max, def, step });
const C = (name, label, def) => ({ name, label, type: 'color', def });

// ----- bộ sinh -----
const polyOpen = (n, spin) => `vec4 transition(vec2 uv){
  float p = ease(progress); vec2 q = rot2(${spin} * (1.0 - p)) * ((uv - 0.5) * ${A});
  float R = p * 1.4 - 0.011; return mixFT(uv, sm(poly(q, ${n}.0) - R, 0.01));
}`;
const dip = (r, g, b) => `vec4 transition(vec2 uv){ vec4 d = vec4(${r}, ${g}, ${b}, 1.0); float k = progress < 0.5 ? progress * 2.0 : 2.0 - progress * 2.0;
  vec4 c = progress < 0.5 ? getFromColor(uv) : getToColor(uv); return mix(c, d, smoothstep(0.0, 1.0, k)); }`;
const wipeSoft = (expr) => `vec4 transition(vec2 uv){ float d = ${expr}; float thr = ease(progress) * 1.6 - 0.3; return mixFT(uv, smoothstep(-0.3, 0.3, thr - d)); }`;
const door = (inward) => `vec4 transition(vec2 uv){
  float th = ${inward ? '(1.0 - progress)' : 'progress'} * 1.5708; float c = cos(th), s = sin(th); float den = c - uv.x * 0.55 * s;
  if (den > 0.02) { float x = uv.x / den; if (x <= 1.0) { float sc = 1.0 + x * 0.55 * s; vec2 u = vec2(x, (uv.y - 0.5) * sc + 0.5);
    vec4 t = ${inward ? 'getToColor' : 'getFromColor'}(u); t.rgb *= 0.55 + 0.45 * c; return t; } }
  return ${inward ? 'getFromColor' : 'getToColor'}(uv);
}`;

export const MORE_TRANSITIONS = {
  // ================= CƠ BẢN =================
  fadepink: T('Qua màu hồng', '🌸', dip('1.0', '0.45', '0.7')),
  fadeblue: T('Qua màu xanh dương', '🔵', dip('0.1', '0.4', '1.0')),
  fadegold: T('Qua màu vàng kim', '🟡', dip('1.0', '0.8', '0.2')),
  fadecolor: T('Qua màu tuỳ chọn', '🎨', `vec4 transition(vec2 uv){ vec4 d = vec4(tint, 1.0); float k = progress < 0.5 ? progress * 2.0 : 2.0 - progress * 2.0; k = clamp(k * (1.0 + hold / 50.0), 0.0, 1.0);
  vec4 c = progress < 0.5 ? getFromColor(uv) : getToColor(uv); return mix(c, d, smoothstep(0.0, 1.0, k)); }`, [C('tint', 'Màu chuyển qua', '#ff3366'), P('hold', 'Giữ màu lâu hơn (%)', 0, 80, 0)]),
  bwfade: T('Qua đen trắng', '◼️', `vec4 transition(vec2 uv){ vec4 c = mixFT(uv, smoothstep(0.35, 0.65, progress)); float k = sin(progress * 3.14159);
  float l = luma(c.rgb); c.rgb = mix(c.rgb, vec3(l), k); c.rgb = (c.rgb - 0.5 * c.a) * (1.0 + 0.3 * k) + 0.5 * c.a; return c; }`),
  sepiafade: T('Qua nâu cổ điển', '🟤', `vec4 transition(vec2 uv){ vec4 c = mixFT(uv, smoothstep(0.35, 0.65, progress)); float k = sin(progress * 3.14159);
  float l = luma(c.rgb); vec3 s = vec3(l * 1.15, l * 0.9, l * 0.65); c.rgb = mix(c.rgb, s, k); return c; }`),
  negfade: T('Âm bản', '🎞️', `vec4 transition(vec2 uv){ vec4 c = mixFT(uv, smoothstep(0.4, 0.6, progress)); float k = pow(sin(progress * 3.14159), 0.6);
  c.rgb = mix(c.rgb, vec3(c.a) - c.rgb, k); return c; }`),
  softwipe: T('Quét mờ', '🌫️', wipeSoft('uv.x')),
  softdiag: T('Quét mờ chéo', '🌁', wipeSoft('uv.x * 0.7 + uv.y * 0.3')),

  // ================= TRƯỢT & ĐẨY =================
  slideover: T('Trượt phủ có bóng', '🪟', `vec4 transition(vec2 uv){ float p = ease(progress); float e = 1.0 - p;
  if (uv.x > e) return getToColor(uv - vec2(e, 0.0));
  vec4 c = getFromColor(uv + vec2(p * 0.3, 0.0)); c.rgb *= 1.0 - 0.55 * smoothstep(0.25, 0.0, e - uv.x) * min(1.0, p * 8.0); return c; }`),
  revealunder: T('Mở lớp dưới', '📂', `vec4 transition(vec2 uv){ float p = ease(progress);
  if (uv.x < 1.0 - p) { vec4 c = getFromColor(uv + vec2(p, 0.0)); c.rgb *= 1.0 - 0.0; return c; }
  vec2 u = (uv - 0.5) * (0.9 + 0.1 * p) + 0.5; vec4 c = getToColor(u); c.rgb *= 0.5 + 0.5 * p;
  c.rgb *= 1.0 - 0.5 * smoothstep(0.15, 0.0, uv.x - (1.0 - p)) * (1.0 - p); return c; }`),
  pushscale: T('Đẩy thu nhỏ', '📦', `vec4 transition(vec2 uv){ float p = ease(progress); float s = 1.0 - 0.25 * sin(p * 3.14159);
  vec2 c = (uv - 0.5) / s + 0.5; if (uv.x < 1.0 - p) return getFromColor(c + vec2(p, 0.0)); return getToColor(c - vec2(1.0 - p, 0.0)); }`),
  dropbounce: T('Rơi nảy', '🏀', `float bo(float t){ if (t < 1.0 / 2.75) return 7.5625 * t * t; if (t < 2.0 / 2.75) { t -= 1.5 / 2.75; return 7.5625 * t * t + 0.75; }
  if (t < 2.5 / 2.75) { t -= 2.25 / 2.75; return 7.5625 * t * t + 0.9375; } t -= 2.625 / 2.75; return 7.5625 * t * t + 0.984375; }
vec4 transition(vec2 uv){ float p = bo(progress); return uv.y > 1.0 - p ? getToColor(uv - vec2(0.0, 1.0 - p)) : getFromColor(uv); }`),
  stairs: T('Bậc thang', '🪜', `vec4 transition(vec2 uv){ float rows = 6.0; float r = floor(min(uv.y, 0.9999) * rows) / (rows - 1.0);
  float t = clamp(progress * 1.6 - r * 0.6, 0.0, 1.0); t = t * t * (3.0 - 2.0 * t); return uv.x < t ? getToColor(uv + vec2(1.0 - t, 0.0)) : getFromColor(uv); }`),
  ladder: T('Cột trồi lên', '📶', `vec4 transition(vec2 uv){ float cols = 10.0; float r = floor(min(uv.x, 0.9999) * cols) / (cols - 1.0);
  float t = clamp(progress * 1.6 - r * 0.6, 0.0, 1.0); t = t * t * (3.0 - 2.0 * t); return uv.y < t ? getToColor(uv + vec2(0.0, 1.0 - t)) : getFromColor(uv); }`),
  pagecurl: T('Cuộn trang', '📜', `vec4 transition(vec2 uv){ float p = ease(progress); float R = 0.1; float e = mix(1.0, -R, p);
  if (uv.x < e) return getFromColor(uv);
  if (uv.x < e + R) { float s = clamp((uv.x - e) / R, 0.0, 1.0); float th = asin(s); vec4 c = getFromColor(vec2(e + R * th, uv.y)); c.rgb *= 0.4 + 0.6 * cos(th); return c; }
  vec4 t = getToColor(uv); t.rgb *= 1.0 - 0.5 * smoothstep(0.12, 0.0, uv.x - (e + R)) * (1.0 - smoothstep(0.9, 1.0, p)); return t; }`),
  filmroll: T('Cuộn phim', '🎬', `vec4 pick(vec2 uv, float P, float g){
  if (uv.y > P) return getFromColor(uv - vec2(0.0, P));
  if (uv.y > P - g) return vec4(0.0, 0.0, 0.0, 1.0);
  return getToColor(uv + vec2(0.0, 1.0 - P + g)); }
vec4 transition(vec2 uv){ float g = 0.05; float P = ease(progress) * (1.0 + g); float k = sin(progress * 3.14159); vec4 acc = vec4(0.0);
  for (int i = 0; i < 8; i++) acc += pick(uv + vec2(0.0, (float(i) / 7.0 - 0.5) * 0.06 * k), P, g);
  return acc / 8.0; }`),
  slicer: T('Lát trượt xen kẽ', '🍱', `vec4 transition(vec2 uv){ float id = floor(uv.y * 10.0); float r = rand(vec2(id, 3.0)); float dir = r > 0.5 ? 1.0 : -1.0;
  float t = ease(clamp(progress * 1.3 - r * 0.3, 0.0, 1.0)); float x = uv.x - dir * t;
  if (x >= 0.0 && x <= 1.0) return getFromColor(vec2(x, uv.y)); return getToColor(vec2(uv.x + dir * (1.0 - t), uv.y)); }`),

  // ================= QUÉT & HÌNH KHỐI =================
  tri: T('Tam giác mở', '🔺', polyOpen(3, '1.5')),
  pent: T('Ngũ giác mở', '⬟', polyOpen(5, '1.0')),
  oct: T('Bát giác mở', '🛑', polyOpen(8, '0.8')),
  plus: T('Dấu cộng', '➕', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float d = min(abs(q.x), abs(q.y)); return mixFT(uv, sm(d - (ease(progress) * 0.62 - 0.011), 0.01)); }`),
  xcross: T('Dấu X', '✖️', `vec4 transition(vec2 uv){ vec2 q = rot2(0.7854) * ((uv - 0.5) * ${A}); float d = min(abs(q.x), abs(q.y)); return mixFT(uv, sm(d - (ease(progress) * 0.62 - 0.011), 0.01)); }`),
  spiral: T('Xoắn ốc', '🐚', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float a = atan(q.y, q.x) / 6.2831853 + 0.5; float s = fract(a + length(q) * 1.8);
  return mixFT(uv, sm(s - (ease(progress) * 1.04 - 0.02), 0.012)); }`),
  blades: T('Cánh quạt', '🌀', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float a = atan(q.y, q.x) / 6.2831853 + 0.5; float s = fract(a * 8.0);
  return mixFT(uv, sm(s - (ease(progress) * 1.04 - 0.02), 0.012)); }`),
  zigzag: T('Zíc zắc', '⚡', `vec4 transition(vec2 uv){ float tri = abs(fract(uv.y * 8.0) - 0.5) * 0.12; float thr = ease(progress) * 1.2 - 0.06;
  return mixFT(uv, smoothstep(0.004, -0.004, uv.x + tri - thr)); }`),
  sinewipe: T('Sóng quét', '🌊', `vec4 transition(vec2 uv){ float w = sin(uv.y * 12.0 + progress * 8.0) * 0.04; float thr = ease(progress) * 1.2 - 0.1;
  return mixFT(uv, smoothstep(0.004, -0.004, uv.x + w - thr)); }`),
  randbars: T('Thanh ngẫu nhiên', '📊', `vec4 transition(vec2 uv){ float id = floor(uv.y * 12.0); float t = clamp((progress - rand(vec2(id, 7.0)) * 0.5) / 0.5, 0.0, 1.0);
  return mixFT(uv, smoothstep(0.004, -0.004, uv.x - t * 1.01 + 0.005)); }`),
  checker: T('Bàn cờ nở', '♟️', `vec4 transition(vec2 uv){ vec2 g = uv * vec2(12.0 * u_res.x / u_res.y * 0.5625, 7.0); vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float par = mod(id.x + id.y, 2.0); float t = clamp(progress * 2.0 - par, 0.0, 1.0); t = t * t * (3.0 - 2.0 * t);
  float d = max(abs(f.x), abs(f.y)); return mixFT(uv, sm(d - (t * 0.52 - 0.011), 0.01)); }`),
  chevron: T('Mũi tên', '⏩', `vec4 transition(vec2 uv){ float d = uv.x + abs(uv.y - 0.5) * 0.4; float thr = ease(progress) * 1.3 - 0.05; return mixFT(uv, smoothstep(0.006, -0.006, d - thr)); }`),
  curtain: T('Màn sân khấu', '🎭', `vec4 transition(vec2 uv){ float p = ease(progress); float w = 0.5 * (1.0 - p);
  if (abs(uv.x - 0.5) < 0.5 * p) return getToColor(uv);
  float sx = uv.x < 0.5 ? uv.x / max(w, 1e-4) * 0.5 : 1.0 - (1.0 - uv.x) / max(w, 1e-4) * 0.5;
  vec4 c = getFromColor(vec2(sx, uv.y)); float f = sin(sx * 70.0) * 0.5 + 0.5; c.rgb *= 1.0 - 0.35 * f * smoothstep(0.0, 0.25, p); return c; }`),
  rings: T('Vòng đồng tâm', '🎯', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float k = floor(length(q) * 8.0); float a = atan(q.y, q.x) / 6.2831853 + 0.5;
  if (mod(k, 2.0) > 0.5) a = 1.0 - a; float t = clamp(ease(progress) * 1.7 - k * 0.08, 0.0, 1.0); return mixFT(uv, smoothstep(0.004, -0.004, a - t * 1.002)); }`),
  splitquad: T('Tách bốn góc', '🔳', `vec4 transition(vec2 uv){ float p = ease(progress) * 0.5; vec2 s = vec2(uv.x < 0.5 ? -1.0 : 1.0, uv.y < 0.5 ? -1.0 : 1.0);
  vec2 src = uv - s * p; if ((src.x - 0.5) * s.x > 0.0 && (src.y - 0.5) * s.y > 0.0) return getFromColor(src); return getToColor(uv); }`),
  boxfly: T('Khung ảnh bay', '🖼️', `vec4 transition(vec2 uv){ float p = ease(progress); float a = (1.0 - p) * 0.5;
  vec2 q = rot2(a) * ((uv - 0.5) * ${A}) / ${A}; float e = max(abs(q.x), abs(q.y)) - 0.5 * p;
  vec4 f = getFromColor(uv); f.rgb *= 1.0 - 0.5 * smoothstep(0.06, 0.0, e) * smoothstep(0.0, 0.1, p) * (1.0 - step(0.0, -e));
  if (e < 0.0) { vec4 t = getToColor(q / max(p, 1e-3) + 0.5); float bd = smoothstep(-0.012, -0.006, e) * (1.0 - smoothstep(0.9, 1.0, p)); return mix(t, vec4(1.0), bd); }
  return f; }`),

  // ================= 3D & LẬT =================
  doorin: T('Cửa xoay vào', '🚪', door(true)),
  doorout: T('Cửa xoay ra', '🚪', door(false)),
  cubev: T('Khối lập phương (dọc)', '🧊', `vec4 transition(vec2 uv){ float p = clamp(ease(progress), 0.001, 0.999);
  if (uv.y < 1.0 - p) { float t = uv.y / (1.0 - p); float wf = 1.0 - 0.3 * p * (1.0 - t); vec4 c = getFromColor(vec2((uv.x - 0.5) / wf + 0.5, t)); c.rgb *= 1.0 - 0.4 * p; return c; }
  float t = (uv.y - (1.0 - p)) / p; float wf = 1.0 - 0.3 * (1.0 - p) * t; vec4 c = getToColor(vec2((uv.x - 0.5) / wf + 0.5, t)); c.rgb *= 0.6 + 0.4 * p; return c; }`),
  flipv: T('Lật dọc', '🔄', `vec4 transition(vec2 uv){ float s = cos(progress * 3.14159); vec2 u = vec2(uv.x, (uv.y - 0.5) / max(abs(s), 0.001) + 0.5);
  vec4 c = progress < 0.5 ? getFromColor(u) : getToColor(u); c.rgb *= 0.6 + 0.4 * abs(s); return c; }`),

  // ================= GLITCH & TV =================
  glitchblock: T('Glitch khối', '🧱', `vec4 transition(vec2 uv){ vec2 g = floor(uv * vec2(14.0, 8.0)); float t = floor(progress * 18.0); float k = sin(progress * 3.14159);
  float on = step(0.65, rand(g + t)); vec2 o = (vec2(rand(g + t + 3.0), rand(g + t + 5.0)) - 0.5) * 0.2 * k * on;
  float sw = step(rand(g * 1.7 + 9.0) * 0.8 + 0.1, progress); vec2 u = mir(uv + o); vec2 d = vec2(0.012 * k * on, 0.0);
  vec4 a = mixFT(u + d, sw); vec4 b = mixFT(u, sw); vec4 c = mixFT(u - d, sw); return vec4(a.r, b.g, c.b, b.a); }`),
  vhsrewind: T('VHS tua băng', '📼', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float f = floor(progress * 24.0);
  float jit = (rand(vec2(floor(uv.y * 60.0), f)) - 0.5) * 0.05 * k; float band = smoothstep(0.14, 0.0, fract(uv.y - progress * 2.2));
  vec2 u = uv + vec2(jit + band * 0.1 * k * (rand(vec2(f, 4.0)) - 0.3), 0.0); vec2 d = vec2(0.012 * k, 0.0); float m = smoothstep(0.42, 0.58, progress);
  vec4 a = mixFT(u + d, m); vec4 b = mixFT(u, m); vec4 c = mixFT(u - d, m); vec4 o = vec4(a.r, b.g, c.b, b.a);
  float n = rand(uv * u_res * 0.37 + f); o.rgb += (n - 0.5) * 0.3 * k * o.a + band * 0.25 * k * o.a;
  o.rgb *= 1.0 - 0.12 * k * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.5)); return o; }`),
  tvoff: T('Tắt TV (CRT)', '📺', `vec4 transition(vec2 uv){ bool first = progress < 0.5; float t = (first ? progress : 1.0 - progress) * 2.0;
  float h = 1.0 - smoothstep(0.0, 0.7, t); float w = 1.0 - smoothstep(0.7, 1.0, t);
  vec2 u = vec2((uv.x - 0.5) / max(w, 0.003) + 0.5, (uv.y - 0.5) / max(h, 0.004) + 0.5);
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec4 c = first ? getFromColor(u) : getToColor(u); c.rgb *= 1.0 + 1.5 * smoothstep(0.5, 1.0, t); c.rgb += vec3(smoothstep(0.85, 1.0, t)); return c; }`),
  tvchannel: T('Đổi kênh TV', '📡', `vec4 transition(vec2 uv){ float k = pow(sin(progress * 3.14159), 1.6); float f = floor(progress * 30.0);
  vec2 u = vec2(uv.x + (rand(vec2(floor(uv.y * 40.0), f)) - 0.5) * 0.06 * k, fract(uv.y + k * k * 0.4 * step(0.001, k)));
  vec4 c = progress < 0.5 ? getFromColor(u) : getToColor(u); float n = rand(uv * u_res * 0.5 + f);
  c.rgb = mix(c.rgb, vec3(n) * c.a, k * 0.75); c.rgb *= 1.0 - 0.2 * k * (0.5 + 0.5 * sin(uv.y * u_res.y * 3.14159)); return c; }`),
  scanline: T('Quét dòng xen kẽ', '☰', `vec4 transition(vec2 uv){ float row = floor(uv.y * 60.0); float x = mod(row, 2.0) > 0.5 ? 1.0 - uv.x : uv.x;
  return mixFT(uv, smoothstep(0.01, -0.01, x - (ease(progress) * 1.04 - 0.02))); }`),
  datamosh: T('Datamosh', '🧬', `vec4 transition(vec2 uv){ vec2 g = floor(uv * vec2(20.0, 12.0)); float r = rand(g); vec2 mv = (vec2(rand(g + 1.0), rand(g + 2.0)) - 0.5) * 0.6;
  float sw = step(r * 0.7 + 0.15, progress); return sw > 0.5 ? getToColor(mir(uv + mv * (1.0 - progress) * 0.5)) : getFromColor(mir(uv + mv * progress)); }`),

  // ================= BIẾN DẠNG =================
  fisheye: T('Mắt cá', '🐟', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); vec2 p = uv - 0.5; float d = min(dot(p, p), 0.25);
  vec2 u = mir(0.5 + p * (1.0 - k * 0.9 * (1.0 - 4.0 * d))); return mixFT(u, smoothstep(0.35, 0.65, progress)); }`),
  pinch: T('Thắt eo', '⏳', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); vec2 p = uv - 0.5; float d = min(dot(p, p), 0.25);
  vec2 u = mir(0.5 + p * (1.0 + k * 0.6 * (1.0 - 4.0 * d))); return mixFT(u, smoothstep(0.35, 0.65, progress)); }`),
  vortex: T('Lốc xoáy', '🌪️', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float r = min(length(q), 1.2); float s = progress;
  vec2 ua = mir(rot2(s * s * 7.0 * (1.2 - r)) * q / ${A} + 0.5); vec2 ub = mir(rot2(-(1.0 - s) * (1.0 - s) * 7.0 * (1.2 - r)) * q / ${A} + 0.5);
  return mix(getFromColor(ua), getToColor(ub), smoothstep(0.3, 0.7, progress)); }`),
  kaleido: T('Vạn hoa', '🔮', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); vec2 p = (uv - 0.5) * ${A}; float a = atan(p.y, p.x); float r = length(p);
  float seg = 6.2831853 / 6.0; a = abs(mod(a + progress * 1.2 * k, seg) - seg * 0.5); vec2 q = vec2(cos(a), sin(a)) * r;
  vec2 u = mir(mix(p, q, k) / ${A} + 0.5); return mixFT(u, smoothstep(0.4, 0.6, progress)); }`),
  tiles: T('Nhân ô', '🔲', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float n = 1.0 + floor(k * 6.0); vec2 u = n < 1.5 ? uv : fract(uv * n);
  return mixFT(u, step(0.5, progress)); }`),
  shatter: T('Vỡ kính', '💎', `vec4 transition(vec2 uv){ vec2 g = uv * ${A} * 6.0; vec2 ip = floor(g), fp = fract(g); float d1 = 9.0, d2 = 9.0; vec2 site = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 b = vec2(float(i), float(j)); vec2 pt = vec2(rand(ip + b), rand(ip + b + 17.3));
    float d = length(b + pt - fp); if (d < d1) { d2 = d1; d1 = d; site = ip + b + pt; } else if (d < d2) d2 = d; }
  float r = rand(site * 1.3); float t = clamp((progress - r * 0.4) / 0.6, 0.0, 1.0); vec2 c = site / (6.0 * ${A});
  vec2 qa = rot2((r - 0.5) * 2.0 * t) * ((uv - c) * ${A}); vec2 u = c + qa / ${A} / (1.0 + t * 0.5);
  vec4 o = mix(getFromColor(u), getToColor(uv), smoothstep(0.35, 1.0, t));
  float crack = (1.0 - smoothstep(0.0, 0.06, d2 - d1)) * sin(progress * 3.14159); o.rgb *= 1.0 - 0.5 * crack; return o; }`),
  spinblur: T('Xoay mờ', '💫', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); vec2 p = (uv - 0.5) * ${A}; vec4 acc = vec4(0.0); float m = smoothstep(0.35, 0.65, progress);
  for (int i = 0; i < 16; i++) { float a = (float(i) / 15.0 - 0.5) * k * 0.8; vec2 u = mir(rot2(a) * p / ${A} + 0.5); acc += mixFT(u, m); } return acc / 16.0; }`),
  zoomrgb: T('Zoom RGB', '🌈', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float m = smoothstep(0.35, 0.65, progress); vec4 acc = vec4(0.0); vec3 ch = vec3(0.0);
  for (int i = 0; i < 10; i++) { float t = float(i) / 9.0; vec2 d = (uv - 0.5) * k * 0.35 * t;
    ch.r += mixFT(uv - d * 1.12, m).r; ch.g += mixFT(uv - d, m).g; ch.b += mixFT(uv - d * 0.88, m).b; acc += mixFT(uv - d, m); }
  acc /= 10.0; return vec4(ch / 10.0, acc.a); }`),
  punch: T('Cú đấm zoom', '👊', `vec4 transition(vec2 uv){ float z = progress < 0.5 ? 1.0 + pow(progress * 2.0, 3.0) * 2.0 : 1.0 + pow((1.0 - progress) * 2.0, 3.0) * 2.0;
  vec4 acc = vec4(0.0); for (int i = 0; i < 10; i++) { float s = mix(1.0, z, float(i) / 9.0); vec2 u = (uv - 0.5) / s + 0.5; acc += progress < 0.5 ? getFromColor(u) : getToColor(u); }
  return acc / 10.0; }`),

  pixelwipe: T('Pixel quét', '👾', `vec4 transition(vec2 uv){ float e = ease(progress) * 1.4 - 0.2; float k = exp(-pow((uv.x - e) * 4.0, 2.0)) * sin(progress * 3.14159); float sz = mix(1.0, 48.0, k);
  vec2 c = sz < 1.5 ? uv : (floor(uv * u_res / sz) + 0.5) * sz / u_res; return mixFT(clamp(c, 0.001, 0.999), step(c.x, e)); }`),
  rgbwipe: T('Quét RGB', '🔴', `vec4 transition(vec2 uv){ float e = ease(progress) * 1.25 - 0.1;
  float mr = smoothstep(0.01, -0.01, uv.x - e); float mg = smoothstep(0.01, -0.01, uv.x - (e - 0.05)); float mb = smoothstep(0.01, -0.01, uv.x - (e - 0.1));
  return vec4(mixFT(uv, mr).r, mixFT(uv, mg).g, mixFT(uv, mb).b, mixFT(uv, mg).a); }`),
  beatzoom: T('Nhịp zoom', '🥁', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float ph = fract(progress * 3.0); float z = 1.0 + 0.18 * exp(-ph * 6.0) * k;
  vec4 c = mixFT(mir((uv - 0.5) / z + 0.5), step(0.5, progress)); c.rgb += 0.25 * exp(-ph * 10.0) * k * c.a; return c; }`),

  // ================= ÁNH SÁNG & MÀU =================
  lightleak: T('Rò sáng', '🧡', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float n = fbm(uv * 2.5 + vec2(progress * 2.0, 0.0));
  vec3 col = mix(tintA, tintB, n); float bl = pow(max(0.0, 1.0 - abs(uv.x - (progress * 1.6 - 0.3) + (n - 0.5) * 0.5) * 2.0), 2.0);
  vec4 c = mixFT(uv, smoothstep(0.42, 0.58, progress)); c.rgb += (col * bl * k * 1.6 * c.a + col * 0.25 * k * k * n) * power / 100.0; return c; }`, [C('tintA', 'Màu chính', '#ff4d0d'), C('tintB', 'Màu phụ', '#ffd959'), P('power', 'Cường độ', 0, 200, 100)]),
  bokeh: T('Bokeh', '✨', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float m = smoothstep(0.3, 0.7, progress); vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) { float an = float(i) * 2.39996; vec2 o = vec2(cos(an), sin(an)) * k * 0.05 * (blur / 100.0) * sqrt(float(i) / 16.0); acc += mixFT(uv + o, m); }
  vec4 c = acc / 16.0; vec2 g = uv * ${A} * 8.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5; vec2 off = (vec2(rand(id), rand(id + 5.0)) - 0.5) * 0.5;
  float r = 0.15 + 0.2 * rand(id + 9.0); float disc = smoothstep(r, r * 0.8, length(f - off)) * step(1.0 - dens / 100.0, rand(id + 3.0));
  vec3 col = hsv2rgb(vec3(rand(id + 11.0) * 0.15 + 0.05, 0.4, 1.0)) * tint; float tw = 0.5 + 0.5 * sin(progress * 10.0 + rand(id) * 6.28);
  c.rgb += col * disc * 0.55 * k * tw * c.a; return c; }`, [C('tint', 'Màu ánh sáng (nhân)', '#ffffff'), P('dens', 'Mật độ đốm', 5, 100, 45), P('blur', 'Độ nhoè (%)', 0, 200, 100)]),
  prismflash: T('Lóe cầu vồng', '🔆', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float m = smoothstep(0.42, 0.58, progress); vec2 d = (uv - 0.5) * k * 0.06 * aber / 100.0;
  vec4 r = mixFT(mir(uv + d), m); vec4 g = mixFT(uv, m); vec4 b = mixFT(mir(uv - d), m); vec4 c = vec4(r.r, g.g, b.b, g.a);
  c.rgb += hsv2rgb(vec3(fract(uv.x * 0.6 + progress), 0.6, 1.0)) * exp(-abs(progress - 0.5) * 14.0) * 0.7 * c.a * power / 100.0; return c; }`, [P('power', 'Độ lóe (%)', 0, 200, 100), P('aber', 'Tách màu (%)', 0, 300, 100)]),
  colorbars: T('Dải màu quét', '🎨', `vec4 transition(vec2 uv){ float w = width / 100.0; float p = ease(progress) * (1.02 + 3.0 * w); float d = p - uv.x - 0.002;
  if (d < 0.0) return getFromColor(uv); if (d < w) return vec4(tintA, 1.0); if (d < 2.0 * w) return vec4(tintB, 1.0); if (d < 3.0 * w) return vec4(tintC, 1.0); return getToColor(uv); }`, [C('tintA', 'Dải 1', '#ff1a99'), C('tintB', 'Dải 2', '#1ad9ff'), C('tintC', 'Dải 3', '#ffe633'), P('width', 'Độ rộng mỗi dải (%)', 2, 30, 8)]),
  neonring: T('Vòng neon', '💠', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float d = length(q); float R = ease(progress) * 1.25 - 0.011; vec4 c = mixFT(uv, sm(d - R, 0.008));
  float env = smoothstep(0.0, 0.05, progress) * (1.0 - smoothstep(0.95, 1.0, progress)); float ring = exp(-abs(d - R) * 3025.0 / thick);
  vec3 rb = hsv2rgb(vec3(fract(progress * 2.0 + d * 1.5), 0.8, 1.0)); c.rgb += mix(tint, rb, rainbow / 100.0) * ring * 1.4 * env * c.a * power / 100.0; return c; }`, [C('tint', 'Màu vòng (khi không cầu vồng)', '#00e5ff'), P('rainbow', 'Cầu vồng (%)', 0, 100, 100), P('thick', 'Độ dày vòng', 10, 110, 55), P('power', 'Độ sáng', 0, 200, 100)]),
  aurora: T('Cực quang', '🌌', `vec4 transition(vec2 uv){ float e = ease(progress) * 1.5 - 0.25 + sin(uv.y * 6.0 + progress * 6.0) * 0.08; vec4 c = mixFT(uv, smoothstep(0.01, -0.01, uv.x - e));
  float band = exp(-pow((uv.x - e) * 7.0, 2.0)); vec3 col = mix(tintA, tintB, uv.y); c.rgb += col * band * 0.9 * sin(progress * 3.14159) * c.a * power / 100.0; return c; }`, [C('tintA', 'Màu dải dưới', '#1aff80'), C('tintB', 'Màu dải trên', '#9933ff'), P('power', 'Độ sáng', 0, 200, 100)]),
  sparklewipe: T('Lấp lánh', '🌟', `vec4 transition(vec2 uv){ float e = ease(progress) * 1.3 - 0.15; vec4 c = mixFT(uv, smoothstep(0.012, -0.012, uv.x - e));
  vec2 g = uv * ${A} * 28.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float on = step(1.0 - dens / 100.0, rand(id)); float star = pow(max(0.0, 1.0 - length(f) * 2.0), 2.0)
    + 0.6 * max(0.0, 1.0 - abs(f.x) * 14.0) * max(0.0, 1.0 - abs(f.y) * 2.2) + 0.6 * max(0.0, 1.0 - abs(f.y) * 14.0) * max(0.0, 1.0 - abs(f.x) * 2.2);
  float tw = 0.5 + 0.5 * sin(progress * 24.0 + rand(id + 1.0) * 6.28); c.rgb += tint * star * on * exp(-abs(uv.x - e) * 6.0) * tw * sin(progress * 3.14159) * c.a; return c; }`, [C('tint', 'Màu lấp lánh', '#fff2cc'), P('dens', 'Mật độ sao (%)', 2, 50, 10)]),
  invertring: T('Vòng đảo màu', '☯️', `vec4 transition(vec2 uv){ float d = length((uv - 0.5) * ${A}); float R = ease(progress) * 1.3 - 0.011; vec4 c = mixFT(uv, sm(d - R, 0.006));
  float w = thick / 100.0 * smoothstep(0.0, 0.08, progress) * (1.0 - smoothstep(0.92, 1.0, progress)); if (abs(d - R) < w) c.rgb = vec3(c.a) - c.rgb; return c; }`, [P('thick', 'Độ dày vòng (%)', 2, 40, 10)]),
  strobe: T('Nháy sáng liên hồi', '💡', `vec4 transition(vec2 uv){ float f = floor(progress * rate); bool win = progress > 0.28 && progress < 0.72;
  bool showTo = win ? mod(f, 2.0) > 0.5 : progress >= 0.72; vec4 c = showTo ? getToColor(uv) : getFromColor(uv);
  if (win) c.rgb += tint * c.a * (power / 100.0) * exp(-fract(progress * rate) * 5.0); return c; }`, [C('tint', 'Màu chớp', '#ffffff'), P('power', 'Cường độ chớp (%)', 0, 100, 35), P('rate', 'Số nhịp nháy', 4, 30, 14)]),
  lensflare: T('Chói ống kính', '🌞', `vec4 transition(vec2 uv){ vec2 fc = vec2((progress * 2.0 - 1.0) * 0.7, 0.1); vec2 q = (uv - 0.5) * ${A} - fc; float d = length(q);
  float k = exp(-pow((progress - 0.5) * 5.5, 2.0)) * power / 100.0; float core = 0.04 / (d * d * 30.0 + 0.04); float streak = exp(-abs(q.y) * 40.0) * exp(-abs(q.x) * 1.2);
  vec2 gq = (uv - 0.5) * ${A} + fc * 0.8; float ring = exp(-pow((length(gq) - 0.18) * 25.0, 2.0)); vec4 c = mixFT(uv, smoothstep(0.42, 0.58, progress));
  c.rgb += (tint * (core + streak * 0.8) + tintB * ring * 0.5) * k * c.a; return c; }`, [C('tint', 'Màu chói', '#ffd999'), C('tintB', 'Màu vòng ma', '#66b3ff'), P('power', 'Cường độ (%)', 0, 200, 100)]),
  lightning: T('Sét đánh', '⚡', `vec4 transition(vec2 uv){ float f = floor(progress * 30.0); float w = smoothstep(0.3, 0.4, progress) * (1.0 - smoothstep(0.6, 0.7, progress));
  float fl = step(0.5, rand(vec2(f, 1.0))); float bx = 0.5 + (noise(vec2(uv.y * 12.0, f)) - 0.5) * 0.35; float bolt = exp(-abs(uv.x - bx) * 140.0) * step(0.4, rand(vec2(f, 9.0)));
  vec4 c = progress < 0.5 ? getFromColor(uv) : getToColor(uv); c.rgb += tint * c.a * (fl * 0.5 + bolt * 1.2) * w * power / 100.0; return c; }`, [C('tint', 'Màu tia sét', '#ffffff'), P('power', 'Độ sáng (%)', 0, 200, 100)]),

  // ================= THIÊN NHIÊN & VUI =================
  smoke: T('Khói', '🌫️', `vec4 transition(vec2 uv){ float w = 0.15; float n = fbm(uv * ${A} * 4.0 + vec2(0.0, progress * 1.5)); float thr = progress * (1.0 + 2.0 * w) - w; float d = thr - n;
  vec4 c = mixFT(uv, smoothstep(-0.02, 0.02, d)); float edge = smoothstep(-w, 0.0, d) * (1.0 - smoothstep(0.0, w, d)); c.rgb = mix(c.rgb, vec3(0.55) * c.a, edge * 0.6); return c; }`),
  fire: T('Lửa', '🔥', `vec4 transition(vec2 uv){ float w = 0.14; float n = fbm(uv * ${A} * vec2(3.0, 2.2) + vec2(0.0, progress * 2.0)) * 0.5 + uv.y * 0.5;
  float thr = progress * (1.0 + 2.0 * w) - w; float d = thr - n; vec4 c = d > 0.0 ? getToColor(uv) : getFromColor(uv);
  if (d <= 0.0 && d > -w) { float t = 1.0 + d / w; vec3 fl = mix(vec3(0.5, 0.05, 0.0), vec3(1.0, 0.55, 0.05), smoothstep(0.0, 0.6, t)); fl = mix(fl, vec3(1.0, 0.95, 0.5), smoothstep(0.75, 1.0, t));
    c.rgb = mix(c.rgb, fl * c.a, smoothstep(0.0, 0.5, t)); } else if (d > 0.0) c.rgb += vec3(1.0, 0.4, 0.05) * exp(-d * 40.0) * 0.6 * c.a; return c; }`),
  clouds: T('Mây phủ', '☁️', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); float n = fbm(uv * ${A} * 3.0 + vec2(progress * 0.6, 0.0));
  float cl = clamp((n - 0.25) * 3.2 * k, 0.0, 1.0); vec4 c = mixFT(uv, smoothstep(0.45, 0.55, progress)); c.rgb = mix(c.rgb, vec3(c.a), cl * 0.92); return c; }`),
  waterdrop: T('Giọt nước', '💧', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float d = length(q); float R = ease(progress) * 1.25 - 0.011; float env = sin(progress * 3.14159);
  float ring = exp(-pow((d - R) * 14.0, 2.0)); float wave = sin((d - R) * 55.0) * exp(-abs(d - R) * 5.0) * 0.012 * env; vec2 dir = q / max(d, 1e-4);
  vec2 u = uv + dir / ${A} * (wave + ring * 0.05 * env); vec4 c = mixFT(u, sm(d - R, 0.008)); c.rgb += ring * 0.15 * env * c.a; return c; }`),
  lava: T('Giọt lỏng', '🫧', `vec4 transition(vec2 uv){ vec2 p = uv * ${A}; float s = 0.0;
  for (int i = 0; i < 8; i++) { float fi = float(i); vec2 c = vec2(rand(vec2(fi, 1.0)), rand(vec2(fi, 2.0))) * ${A}; float r = ease(progress) * (0.25 + 0.2 * rand(vec2(fi, 3.0))) * 1.25;
    vec2 dv = p - c; s += r * r / (dot(dv, dv) + 1e-4); }
  return mixFT(uv, smoothstep(0.9, 1.1, s + smoothstep(0.75, 1.0, progress) * 2.0)); }`),
  flower: T('Hoa 6 cánh', '🌼', `vec4 transition(vec2 uv){ vec2 q = (uv - 0.5) * ${A}; float a = atan(q.y, q.x) + progress * 1.5; float p = ease(progress); float r = p * 1.8 * (0.6 + 0.4 * abs(cos(3.0 * a))) - 0.011;
  return mixFT(uv, sm(length(q) - r, 0.01)); }`),
  heartgrid: T('Mưa tim', '💖', `float hv(vec2 q){ q.y -= 0.1; float a = q.x * q.x + q.y * q.y - 1.0; return a * a * a - q.x * q.x * q.y * q.y * q.y; }
vec4 transition(vec2 uv){ vec2 g = uv * ${A} * 7.0; vec2 id = floor(g); vec2 f = (fract(g) - 0.5) * 2.0; float t = clamp(progress * 1.4 - rand(id) * 0.4, 0.0, 1.0); float s = ease(t) * 2.6;
  vec2 q = f * 1.3 / max(s, 1e-3); float m = s < 0.01 ? 0.0 : step(hv(q), 0.0); return mixFT(uv, m); }`),
  stargrid: T('Sao rải', '⭐', `vec4 transition(vec2 uv){ vec2 g = uv * ${A} * 6.0; vec2 id = floor(g); vec2 f = (fract(g) - 0.5) * 2.0; float t = clamp(progress * 1.4 - rand(id) * 0.4, 0.0, 1.0); t = ease(t);
  float a = atan(f.y, f.x) + (1.0 - t) * 1.5; float shape = mix(0.55 + 0.45 * cos(5.0 * a), 1.0, smoothstep(0.7, 1.0, t)); return mixFT(uv, sm(length(f) - (t * 1.5 * shape - 0.011), 0.02)); }`),
  bubbles: T('Bong bóng', '🫧', `vec4 transition(vec2 uv){ vec2 g = uv * ${A} * 6.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5; vec2 off = (vec2(rand(id), rand(id + 5.0)) - 0.5) * 0.4;
  float t = clamp(progress * 1.5 - rand(id + 2.0) * 0.5, 0.0, 1.0); float R = ease(t) * (0.25 + 0.3 * rand(id + 9.0)) - 0.011; float d = length(f - off);
  float m = max(sm(d - R, 0.012), smoothstep(0.75, 1.0, progress)); vec4 c = mixFT(uv, m); float rim = smoothstep(0.02, 0.0, abs(d - R) - 0.01) * (1.0 - smoothstep(0.75, 1.0, progress)) * step(0.001, t);
  c.rgb += rim * 0.4 * c.a; return c; }`),
  paperburn: T('Giấy cháy', '🔥', `vec4 transition(vec2 uv){ float w = 0.08; float n = fbm(uv * ${A} * 6.0); float thr = progress * (1.0 + 2.0 * w) - w; float d = thr - n;
  vec4 c = d > 0.0 ? getToColor(uv) : getFromColor(uv);
  if (d <= 0.0) { float e = smoothstep(-w, 0.0, d); c.rgb = mix(c.rgb, vec3(1.0, 0.45, 0.05) * 1.2 * c.a, e * e); }
  else { float e = smoothstep(w * 0.6, 0.0, d); c.rgb = mix(c.rgb, vec3(0.05, 0.02, 0.0) * c.a, e); } return c; }`),

  // ================= PHONG CÁCH =================
  halftone: T('Chấm bán sắc', '🔘', `vec4 transition(vec2 uv){ vec2 g = rot2(0.7854) * (uv * ${A}) * 40.0; vec2 f = fract(g) - 0.5; float d = length(f);
  return mixFT(uv, sm(d - (ease(progress) * 0.78 - 0.021), 0.02)); }`),
  speedlines: T('Vạch tốc độ', '💨', `vec4 transition(vec2 uv){ float k = sin(progress * 3.14159); vec2 q = (uv - 0.5) * ${A}; float a = atan(q.y, q.x); float r = length(q); float f = floor(progress * 14.0);
  float line = step(0.55, rand(vec2(floor(a * 50.0), f))) * smoothstep(0.2, 0.55, r); vec4 acc = vec4(0.0);
  for (int i = 0; i < 8; i++) { vec2 u = (uv - 0.5) * (1.0 - k * 0.12 * float(i) / 7.0) + 0.5; acc += mixFT(u, step(0.5, progress)); }
  acc /= 8.0; acc.rgb = mix(acc.rgb, vec3(acc.a), line * k * 0.85); return acc; }`),
};

// ----- Nhóm hiển thị (thứ tự các nhóm = thứ tự chip) -----
export const TRANSITION_CATS = {
  'Cơ bản': ['fade', 'fadeblack', 'fadewhite', 'fadepink', 'fadeblue', 'fadegold', 'fadecolor', 'dissolve', 'blur', 'dreamy', 'flash', 'softwipe', 'softdiag'],
  'Trượt & đẩy': ['slideleft', 'slideright', 'slideup', 'slidedown', 'pushleft', 'pushup', 'whip', 'whipvert', 'windowslice', 'wind', 'slideover', 'revealunder', 'pushscale', 'dropbounce', 'stairs', 'ladder', 'pagecurl', 'slicer'],
  'Quét & hình khối': ['wipeleft', 'wiperight', 'wipeup', 'wipediag', 'splith', 'splitv', 'closeh', 'circleopen', 'circleclose', 'diamond', 'heart', 'star', 'tri', 'pent', 'oct', 'plus', 'xcross', 'clock', 'spiral', 'blades', 'rings', 'zigzag', 'sinewipe', 'chevron', 'stripes', 'blinds', 'randbars', 'squares', 'hexagon', 'polka', 'lumawipe', 'curtain', 'splitquad'],
  '3D & lật': ['flip', 'flipv', 'cube', 'cubev', 'doors', 'doorin', 'doorout', 'mosaicflip', 'fall', 'doommelt'],
  'Glitch & TV': ['glitch', 'glitchblock', 'rgbsplit', 'rgbwipe', 'vhsrewind', 'tvoff', 'tvchannel', 'scanline', 'datamosh', 'pixelize', 'pixelwipe', 'shake'],
  'Biến dạng': ['zoomin', 'zoomout', 'crosszoom', 'zoomrgb', 'punch', 'beatzoom', 'spin', 'spinblur', 'swirl', 'vortex', 'fisheye', 'pinch', 'kaleido', 'tiles', 'shatter', 'ripple', 'crosswarp'],
  'Ánh sáng & màu': ['lightsweep', 'burn', 'lightleak', 'lensflare', 'bokeh', 'prismflash', 'colorbars', 'neonring', 'aurora', 'sparklewipe', 'invertring', 'strobe', 'lightning'],
  'Thiên nhiên & vui': ['smoke', 'fire', 'paperburn', 'clouds', 'waterdrop', 'inkdrop', 'lava', 'flower', 'heartgrid', 'stargrid', 'bubbles'],
  'Phong cách': ['halftone', 'speedlines', 'boxfly', 'filmroll', 'checker', 'bwfade', 'sepiafade', 'negfade'],
};

// Nhóm “Phổ biến” hiện đầu tiên
export const POPULAR_TRANSITIONS = ['fade', 'glitchblock', 'whip', 'zoomrgb', 'crosszoom', 'lightleak', 'vhsrewind', 'tvoff', 'flip', 'cube', 'spinblur', 'shatter', 'punch', 'lensflare', 'datamosh', 'speedlines', 'halftone', 'slideover', 'fisheye', 'kaleido',
  // gói Kho 1.9 (chỉ hiện khi gói đang bật)
  'tm_slidedir_p0', 'tm_slidedir_whip', 'tm_zoomdir_vtam', 'tm_zoomdir_ra_manh', 'tm_spinzoom', 'tm_blurdir_zoomm', 'tm_glitchtrans', 'tm_rgbtrans', 'tm_lightleaktr_cam', 'tm_glowdip_trang', 'tm_shapeopen_m1', 'tm_mosaicgrow_r1', 'tm_mgstripes_hong', 'tm_burntr', 'tm_colorwipe_hong', 'tm_clockwipe', 'tm_splitdoor', 'tm_circlewipe_mgtt'];
