# Kho 1.10 – hiệu ứng KHÁC NHAU thật sự: mỗi họ là một thuật toán riêng (không chỉ đổi màu). Mỗi họ chỉ kèm vài biến thể.
from fxd_lib import *

pk = Pack('Nghệ thuật')
F, V = pk.fam, pk.var
SQ = 'vec2 asp = vec2(u_res.x / u_res.y, 1.0);'
MIRR = 'vec2 mirr(vec2 u){ return 1.0 - abs(1.0 - mod(u, 2.0)); }\n'

# ---------- Thiên nhiên / Thời tiết ----------
F('underwater', 'Dưới nước', '🌊', [P('wave', 'Sóng', 0, 100, 40), P('speed', 'Tốc độ', 0, 20, 4), P('tint', 'Độ phủ màu nước', 0, 100, 50), C('color', 'Màu nước', '#2aa7ff')], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.3;
  vec2 d = vec2(sin(uv.y * 18.0 + t) + sin(uv.y * 7.0 - t * 1.3), cos(uv.x * 14.0 + t * 0.9) + cos(uv.x * 5.0 + t * 1.1)) * wave * 0.0007;
  vec3 c = tex(uv + d).rgb; float ca = pow(0.5 + 0.5 * sin((uv.x + d.x * 30.0) * 30.0 + t * 1.5) * sin((uv.y + d.y * 30.0) * 26.0 - t), 3.0);
  vec3 w = mix(c, c * color * 1.4, tint * 0.01) + ca * 0.18 * mix(vec3(1.0), color, 0.5) * tint * 0.01; return vec4(w, 1.0); }''', cat='Thiên nhiên')
V('underwater', 'ho', 'Hồ xanh ngọc', color='#2ee8b0')
V('underwater', 'boi', 'Bể bơi', color='#4fd8ff', wave=60, speed=6)
V('underwater', 'sau', 'Biển sâu', color='#1255a8', tint=75, wave=30)
V('underwater', 'rung', 'Nước rừng rêu', color='#6bbf4a', tint=45)

F('heathaze', 'Hơi nóng rung', '♨️', [P('amount', 'Mức', 0, 100, 40), P('speed', 'Tốc độ', 0, 20, 5), P('scale', 'Cỡ gợn', 1, 100, 40)], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.2; float k = scale * 0.3;
  vec2 d = vec2(noise(vec2(uv.x * k, uv.y * k * 3.0 - t)) - 0.5, noise(vec2(uv.x * k + 9.0, uv.y * k * 3.0 - t * 1.3)) - 0.5) * amount * 0.0014 * (1.3 - uv.y * 0.6);
  return tex(uv + d); }''', cat='Thiên nhiên')
V('heathaze', 'manh', 'Sa mạc nóng bỏng', amount=85, scale=25)
V('heathaze', 'nhe', 'Hơi nóng nhẹ', amount=18)

F('raindrops', 'Giọt nước trên kính', '💧', [P('density', 'Số giọt', 1, 100, 50), P('cover', 'Độ phủ', 0, 100, 45), P('amount', 'Độ khúc xạ', 0, 100, 60), P('speed', 'Trượt', 0, 20, 2)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 o = vec2(0.0); float ring = 0.0;
  for (int i = 0; i < 2; i++) { float fi = float(i); float n = (5.0 + density * 0.12) * (1.0 + fi * 0.8); vec2 p = uv * asp * n + fi * 17.3; p.y += u_time * speed * 0.03 * (1.0 + fi);
    vec2 id = floor(p); vec2 f = fract(p) - 0.5; vec2 c = (vec2(rand(id), rand(id + 3.1)) - 0.5) * 0.4; float r = 0.12 + 0.13 * rand(id + 9.0); float on = step(rand(id + 5.0), cover * 0.01);
    vec2 d = f - c; float dd = length(d); float m = smoothstep(r, r * 0.8, dd) * on; o += -d / r * m * amount * 0.00012 * n; ring += (smoothstep(r, r * 0.9, dd) - smoothstep(r * 0.9, r * 0.75, dd)) * on; }
  vec3 col = tex(uv + o / asp).rgb; col = mix(col, col * 1.12 + 0.03, step(0.001, length(o))); col += ring * 0.22; return vec4(col, 1.0); }''', cat='Thời tiết')
V('raindrops', 'nang', 'Mưa lấm tấm', density=85, cover=30, amount=40)
V('raindrops', 'to', 'Giọt to', density=15, cover=55, amount=90)
V('raindrops', 'tuot', 'Giọt nước trượt', speed=10)

F('frost', 'Băng giá viền kính', '🧊', [P('width', 'Độ rộng', 1, 100, 40), P('amount', 'Mức', 0, 100, 80), C('color', 'Màu băng', '#dff4ff')], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); float e = min(min(uv.x, 1.0 - uv.x) * asp.x, min(uv.y, 1.0 - uv.y));
  float n = noise(uv * asp * 40.0) + 0.5 * noise(uv * asp * 95.0); float m = smoothstep(width * 0.004, 0.0, e - (n - 0.7) * 0.06) * amount * 0.01;
  vec3 c = tex(uv + (vec2(noise(uv * 60.0), noise(uv * 60.0 + 4.0)) - 0.5) * 0.02 * m).rgb; return vec4(mix(c, color * (0.8 + n * 0.3), m * 0.85), 1.0); }''', cat='Thời tiết')
V('frost', 'dem', 'Băng phủ dày', width=90)
V('frost', 'xanh', 'Sương giá xanh', color='#b4e0ff', width=55)

F('smoke', 'Khói bay', '🌫️', [P('density', 'Độ dày', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 3), P('scale', 'Cỡ cuộn', 1, 100, 40), C('color', 'Màu khói', '#d8dde6')], '''
float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 p = uv * vec2(u_res.x / u_res.y, 1.0) * (1.0 + scale * 0.05); float t = u_time * speed * 0.1;
  float n = fbm2(p + vec2(t * 0.6, -t) + fbm2(p * 1.7 - t) * 1.4); float m = smoothstep(0.35, 0.8, n) * density * 0.012; return vec4(mix(c.rgb, color, clamp(m, 0.0, 0.9)), c.a); }''', cat='Thiên nhiên')
V('smoke', 'den', 'Khói đen', color='#1a1a1f', density=60)
V('smoke', 'tim', 'Khói tím huyền ảo', color='#a070ff', density=45)
V('smoke', 'hong', 'Khói hồng', color='#ff9ac6', density=45)

# ---------- Màu sắc ----------
F('nightvision', 'Kính nhìn đêm', '🟢', [P('gain', 'Độ sáng', 0, 100, 60), P('grain', 'Hạt nhiễu', 0, 100, 25), P('lines', 'Vạch quét', 0, 100, 40), C('color', 'Màu', '#52ff7a')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float l = pow(luma(c), 0.8) * (0.7 + gain * 0.012); l += (rand(uv * u_res + u_time) - 0.5) * grain * 0.012;
  l *= 1.0 - 0.15 * lines * 0.01 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.6)); vec2 d = uv - 0.5; l *= 1.0 - dot(d, d) * 2.2; return vec4(color * clamp(l, 0.0, 1.0) * 1.05, 1.0); }''', cat='Màu sắc')
V('nightvision', 'trang', 'Camera hồng ngoại trắng', color='#e8efff', grain=55)
V('nightvision', 'cam', 'Nhìn đêm hổ phách', color='#ffb347')

F('xray', 'Tia X', '🩻', [P('amount', 'Độ đảo', 0, 100, 90), P('edgek', 'Nét viền', 0, 100, 50), C('color', 'Màu', '#5bb8ff')], '''
vec4 effect(vec2 uv){ vec2 px = 1.0 / u_res; float l = luma(tex(uv).rgb);
  float e = clamp(length(vec2(luma(tex(uv + vec2(px.x, 0.0)).rgb) - luma(tex(uv - vec2(px.x, 0.0)).rgb), luma(tex(uv + vec2(0.0, px.y)).rgb) - luma(tex(uv - vec2(0.0, px.y)).rgb))) * 4.0, 0.0, 1.0);
  float v = mix(l, 1.0 - l, amount * 0.01); return vec4(color * (0.15 + v * 1.1) + vec3(e * edgek * 0.012), 1.0); }''', cat='Màu sắc')
V('xray', 'xanhla', 'Tia X xanh lá', color='#52ff9a')
V('xray', 'trang', 'Âm bản trắng đen', color='#ffffff', edgek=20)

F('infrared', 'Hồng ngoại / Aerochrome', '📡', [P('style', 'Kiểu (0 Aerochrome,1 lá trắng,2 trời tối)', 0, 2, 0), P('amount', 'Mức', 0, 100, 100)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec3 o;
  if (style < 0.5) { o = vec3(c.g * 1.05 + c.r * 0.1, c.r * 0.8, c.b * 0.9 + c.g * 0.2); o = mix(vec3(luma(o)), o, 1.35); }
  else if (style < 1.5) { float l = c.g * 0.9 + c.r * 0.45 - c.b * 0.25; l = clamp(l * 1.25, 0.0, 1.0); o = vec3(l); }
  else { float l = clamp(c.r * 0.9 + c.g * 0.5 - c.b * 0.6, 0.0, 1.0); o = vec3(l * 1.1, l, l * 0.92); }
  return vec4(mix(c, o, amount * 0.01), 1.0); }''', cat='Màu sắc')
V('infrared', 'la', 'Hồng ngoại lá trắng', style=1)
V('infrared', 'troi', 'Hồng ngoại trời tối', style=2)

F('solarize', 'Đảo sáng (Solarize)', '◐', [P('thr', 'Ngưỡng', 0, 100, 50), P('amount', 'Mức', 0, 100, 100)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec3 s = mix(c, 1.0 - c, smoothstep(vec3(thr * 0.01 - 0.03), vec3(thr * 0.01 + 0.03), c)); return vec4(mix(c, s, amount * 0.01), 1.0); }''', cat='Màu sắc')
V('solarize', 'am', 'Âm bản', thr=0, amount=100)
V('solarize', 'sang', 'Solarize vùng sáng', thr=70)
V('solarize', 'toi', 'Solarize vùng tối', thr=25)

F('anaglyph', 'Kính 3D đỏ-lam', '🕶️', [P('depth', 'Độ lệch', 1, 100, 30), P('amount', 'Mức', 0, 100, 85)], '''
vec4 effect(vec2 uv){ vec2 o = vec2(depth * 0.0009, 0.0); vec3 a = tex(uv + o).rgb, b = tex(uv - o).rgb; vec3 s = vec3(a.r, b.g, b.b); return vec4(mix(tex(uv).rgb, s, amount * 0.01), 1.0); }''', cat='Glitch')
V('anaglyph', 'manh', 'Kính 3D lệch mạnh', depth=80)

# ---------- Nghệ thuật ----------
F('oilpaint', 'Sơn dầu', '🖌️', [P('size', 'Cỡ nét', 1, 100, 40), P('vivid', 'Rực màu', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec2 px = (0.6 + size * 0.04) / u_res; vec3 best = vec3(0.0); float bv = 1e9;
  for (int q = 0; q < 4; q++) { vec2 b = vec2((q % 2 == 0) ? -2.0 : 0.0, (q < 2) ? -2.0 : 0.0); vec3 mu = vec3(0.0), sq = vec3(0.0);
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec3 s = tex(uv + (b + vec2(float(i), float(j))) * px).rgb; mu += s; sq += s * s; }
    mu /= 9.0; float v = dot(sq / 9.0 - mu * mu, vec3(1.0)); if (v < bv) { bv = v; best = mu; } }
  float l = luma(best); return vec4(mix(best, mix(vec3(l), best, 1.5), vivid * 0.01), 1.0); }''', cat='Nghệ thuật')
V('oilpaint', 'min', 'Sơn dầu nét mịn', size=12)
V('oilpaint', 'dam', 'Sơn dầu nét to', size=90, vivid=55)

F('crosshatch', 'Vẽ gạch chéo', '✒️', [P('density', 'Độ dày nét', 1, 100, 50), P('keep', 'Giữ màu gốc', 0, 100, 0), C('ink', 'Màu mực', '#1a1a2e'), C('paper', 'Màu giấy', '#f5efe2')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float l = luma(c); vec2 p = uv * u_res; float s = 12.0 - density * 0.09;
  float ink1 = step(l, 0.78) * step(mod(p.x + p.y, s), 1.2), ink2 = step(l, 0.55) * step(mod(p.x - p.y, s), 1.2), ink3 = step(l, 0.36) * step(mod(p.x + p.y + s * 0.5, s), 1.2), ink4 = step(l, 0.2) * step(mod(p.x - p.y + s * 0.5, s), 1.2);
  float k = max(max(ink1, ink2), max(ink3, ink4)); vec3 o = mix(paper, ink, k); return vec4(mix(o, o * (0.4 + c * 0.9), keep * 0.01), 1.0); }''', cat='Nghệ thuật')
V('crosshatch', 'xanh', 'Vẽ mực xanh trên giấy', ink='#123a7a')
V('crosshatch', 'mau', 'Gạch chéo giữ màu', keep=85)
V('crosshatch', 'den', 'Phấn trắng trên bảng đen', ink='#f4f4f4', paper='#1b1f24')

F('comic', 'Truyện tranh', '💥', [P('levels', 'Số mức màu', 2, 8, 4), P('edgek', 'Nét viền', 0, 100, 60), P('dots', 'Chấm bán sắc', 0, 100, 40)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec2 px = 1.0 / u_res; float gx = luma(tex(uv + vec2(px.x, 0.0)).rgb) - luma(tex(uv - vec2(px.x, 0.0)).rgb), gy = luma(tex(uv + vec2(0.0, px.y)).rgb) - luma(tex(uv - vec2(0.0, px.y)).rgb);
  float e = smoothstep(0.08, 0.3, length(vec2(gx, gy)) * 2.0); float lv = floor(levels + 0.5); vec3 p = floor(c * lv + 0.5) / lv; p = mix(vec3(luma(p)), p, 1.3);
  float l = luma(c); vec2 q = fract(uv * u_res / 6.0) - 0.5; float r = (1.0 - l) * 0.62; float ht = smoothstep(r, r - 0.12, length(q)); p *= 1.0 - ht * dots * 0.006 * (1.0 - l) * 2.0;
  return vec4(mix(p, vec3(0.0), e * edgek * 0.01), 1.0); }''', cat='Nghệ thuật')
V('comic', 'pop', 'Truyện tranh Pop Art', levels=3, dots=85)
V('comic', 'manga', 'Mực đen manga', levels=2, edgek=90, dots=30)

F('stainedglass', 'Kính màu / Pha lê', '🔷', [P('density', 'Số mảnh', 1, 100, 40), P('border', 'Viền mảnh', 0, 100, 30), C('color', 'Màu viền', '#14141c')], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); float n = 5.0 + density * 0.22; vec2 p = uv * asp * n; vec2 id = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0; vec2 pt = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)); vec2 r = vec2(rand(id + o), rand(id + o + 7.3)); vec2 q = o + 0.5 + (r - 0.5) * 0.8; float d = length(q - f);
    if (d < d1) { d2 = d1; d1 = d; pt = id + q; } else if (d < d2) d2 = d; }
  vec3 c = tex(pt / (n * asp)).rgb; float e = smoothstep(0.0, border * 0.003 + 0.002, d2 - d1); return vec4(mix(color, c * 1.08, e), 1.0); }''', cat='Nghệ thuật')
V('stainedglass', 'thua', 'Kính màu mảnh to', density=12, border=45)
V('stainedglass', 'phale', 'Pha lê', border=0)
V('stainedglass', 'phalemin', 'Pha lê mịn', density=85, border=0)
V('stainedglass', 'trang', 'Vỏ khảm viền sáng', color='#f3f3f3', border=18)

F('trimosaic', 'Khảm tam giác', '🔺', [P('size', 'Cỡ ô', 1, 100, 40), P('shade', 'Sáng tối ngẫu nhiên', 0, 100, 25)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); float n = 6.0 + (100.0 - size) * 0.35; vec2 p = uv * asp * n; vec2 id = floor(p), f = fract(p); float up = step(f.x, f.y);
  vec2 cen = (id + mix(vec2(0.67, 0.33), vec2(0.33, 0.67), up)) / (n * asp); vec3 c = tex(cen).rgb; c *= 1.0 + (rand(id + up * 3.7) - 0.5) * shade * 0.02; return vec4(c, 1.0); }''', cat='Nghệ thuật')
V('trimosaic', 'min', 'Khảm tam giác nhỏ', size=85, shade=15)

F('polarpix', 'Pixel toả tròn', '🎯', [P('rings', 'Số vòng', 3, 60, 16), P('segs', 'Số cung', 4, 90, 36)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p), a = atan(p.y, p.x);
  float rr = (floor(r * floor(rings) * 1.6) + 0.5) / (floor(rings) * 1.6); float aa = (floor(a / 6.2832 * floor(segs) + 0.5) + 0.0) / floor(segs) * 6.2832;
  return tex(vec2(cos(aa), sin(aa)) * rr / asp + 0.5); }''', cat='Nghệ thuật')
V('polarpix', 'min', 'Pixel toả tròn mịn', rings=40, segs=80)

# ---------- Méo / Hình học ----------
F('tunnel', 'Đường hầm', '🕳️', [P('segs', 'Số mảnh', 1, 8, 2), P('speed', 'Tốc độ', 0, 20, 3), P('fade', 'Tối giữa', 0, 100, 50)], MIRR + '''
vec4 effect(vec2 uv){ vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(p) + 1e-4, a = atan(p.y, p.x);
  vec2 q = vec2(a / 6.2832 * floor(segs), 0.25 / r + u_time * speed * 0.08); vec3 c = tex(mirr(q * 0.5 + 0.25)).rgb; return vec4(c * smoothstep(0.0, 0.05 + fade * 0.003, r), 1.0); }''', cat='Méo')
V('tunnel', 'bon', 'Đường hầm 4 mảnh', segs=4, speed=6)

F('tinyplanet', 'Hành tinh nhỏ', '🪐', [P('size', 'Cỡ hành tinh', 1, 100, 50), P('speed', 'Tốc độ xoay', 0, 20, 2)], '''
vec4 effect(vec2 uv){ vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(p), a = atan(p.y, p.x) + u_time * speed * 0.05;
  vec2 q = vec2(fract(a / 6.2832 * 2.0 + 0.5), clamp(r * (0.8 + (100.0 - size) * 0.03), 0.0, 1.0)); q.x = 1.0 - abs(1.0 - 2.0 * q.x); return tex(q); }''', cat='Méo')
V('tinyplanet', 'lon', 'Hành tinh lớn', size=15)

F('droste', 'Hình lồng vô tận', '🪞', [P('speed', 'Tốc độ zoom', 0, 20, 4)], '''
vec4 effect(vec2 uv){ vec2 q = (uv - 0.5) * exp2(-fract(u_time * speed * 0.08));
  for (int i = 0; i < 8; i++) { if (max(abs(q.x), abs(q.y)) < 0.25) q *= 2.0; else break; } return tex(q + 0.5); }''', cat='Méo')
V('droste', 'tinh', 'Hình lồng cố định', speed=0)

F('bubblelens', 'Kính lúp bong bóng', '🔍', [P('count', 'Số bong bóng', 2, 30, 10), P('zoomk', 'Độ phóng', 10, 100, 50)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); float n = floor(count); vec2 p = uv * asp * n; vec2 id = floor(p); vec2 f = fract(p) - 0.5; float d = length(f);
  vec3 c = tex(uv).rgb * 0.85; if (d < 0.46) { vec2 cu = (id + 0.5) / (n * asp); c = tex(cu + f * zoomk * 0.012 / (n * asp)).rgb; c += smoothstep(0.46, 0.42, d) * smoothstep(0.36, 0.46, d) * 0.15; }
  return vec4(c, 1.0); }''', cat='Méo')
V('bubblelens', 'min', 'Kính lúp li ti', count=24, zoomk=35)

F('diagmirror', 'Gương chéo', '◪', [P('mode', 'Hướng (0-3)', 0, 3, 0)], MIRR + '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = uv * asp;
  if (mode < 0.5) { if (p.y > p.x) p = p.yx; } else if (mode < 1.5) { if (p.y < p.x) p = p.yx; }
  else if (mode < 2.5) { if (p.x + p.y > asp.x) p = vec2(asp.x - p.y, asp.x - p.x); } else { if (p.x + p.y < asp.x) p = vec2(asp.x - p.y, asp.x - p.x); }
  return tex(mirr(p / asp)); }''', cat='Méo')
for m, n in ((1, 'Gương chéo ↖'), (2, 'Gương chéo ↘'), (3, 'Gương chéo ↗')): V('diagmirror', f'm{m}', n, mode=m)

F('ringspin', 'Vòng xoay lệch pha', '🎡', [P('rings', 'Số vòng', 2, 20, 8), P('amount', 'Độ xoay', 0, 100, 40), P('speed', 'Tốc độ', 0, 20, 3)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; float r = length(p); float k = floor(r * floor(rings) * 1.6);
  float a = (mod(k, 2.0) < 0.5 ? 1.0 : -1.0) * sin(u_time * speed * 0.25 + k * 0.7) * amount * 0.012; float c = cos(a), s = sin(a); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y); return tex(p / asp + 0.5); }''', cat='Chuyển động')
V('ringspin', 'manh', 'Vòng xoay điên đảo', amount=95, speed=8)

F('columnshift', 'Cuộn dải', '📊', [P('cnt', 'Số dải', 2, 60, 14), P('amount', 'Độ cuộn', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 3), P('axis', 'Hướng (0 dọc,1 ngang)', 0, 1, 0)], '''
vec4 effect(vec2 uv){ float n = floor(cnt); float t = u_time * speed * 0.3; vec2 q = uv;
  if (axis < 0.5) { float col = floor(uv.x * n); q.y = fract(uv.y + (rand(vec2(col, 1.7)) - 0.5) * 2.0 * amount * 0.01 * sin(t + col * 0.6) * 1.0 + (rand(vec2(col, 3.3)) - 0.5) * t * 0.05); }
  else { float row = floor(uv.y * n); q.x = fract(uv.x + (rand(vec2(row, 1.7)) - 0.5) * 2.0 * amount * 0.01 * sin(t + row * 0.6) + (rand(vec2(row, 3.3)) - 0.5) * t * 0.05); }
  return tex(q); }''', cat='Chuyển động')
V('columnshift', 'ngang', 'Cuộn dải ngang', axis=1)
V('columnshift', 'min', 'Dải mảnh', cnt=50, amount=30)

F('rgbspin', 'Quang sai quay vòng', '🌀', [P('amount', 'Mức', 0, 100, 45), P('speed', 'Tốc độ', 0, 20, 5)], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.5; vec2 o = vec2(cos(t), sin(t) * u_res.x / u_res.y) * amount * 0.0007; vec4 c = tex(uv); return vec4(tex(uv + o).r, c.g, tex(uv - o).b, c.a); }''', cat='Glitch')
V('rgbspin', 'manh', 'Quang sai quay mạnh', amount=95, speed=10)

F('pixelstreak', 'Vệt sáng kéo dài', '☄️', [P('len', 'Độ dài', 1, 100, 40), P('thr', 'Ngưỡng sáng', 0, 100, 55), P('mode', 'Hướng (0 lên,1 xuống,2 trái,3 phải)', 0, 3, 1)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 dv = mode < 0.5 ? vec2(0.0, 1.0) : (mode < 1.5 ? vec2(0.0, -1.0) : (mode < 2.5 ? vec2(-1.0, 0.0) : vec2(1.0, 0.0)));
  vec3 r = c.rgb; float st = len * 0.0009; for (int i = 1; i < 24; i++) { vec3 s = tex(uv + dv * st * float(i)).rgb; float k = smoothstep(thr * 0.01, thr * 0.01 + 0.1, luma(s)) * (1.0 - float(i) / 24.0); r = max(r, s * k); }
  return vec4(r, c.a); }''', cat='Glitch')
for m, n in ((0, 'Vệt sáng bay lên'), (2, 'Vệt sáng sang trái'), (3, 'Vệt sáng sang phải')): V('pixelstreak', f'm{m}', n, mode=m)

# ---------- Điện ảnh / Ánh sáng ----------
F('dappled', 'Nắng xuyên tán lá', '🍃', [P('amount', 'Mức', 0, 100, 55), P('scale', 'Cỡ vệt', 1, 100, 40), P('speed', 'Gió', 0, 20, 3), C('color', 'Màu nắng', '#ffe9b0')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 p = uv * vec2(u_res.x / u_res.y, 1.0) * (2.0 + scale * 0.1); float t = u_time * speed * 0.1;
  float n = noise(p * 3.0 + vec2(t, t * 0.6)) * 0.6 + noise(p * 7.0 - vec2(t * 1.3, 0.0)) * 0.4; float m = smoothstep(0.42, 0.62, n);
  vec3 o = c.rgb * mix(1.0 - amount * 0.006, 1.0, m) + color * m * amount * 0.0028; return vec4(o, c.a); }''', cat='Điện ảnh')
V('dappled', 'toi', 'Bóng lá rậm', amount=85, scale=25)

F('blinds', 'Bóng rèm cửa', '🪟', [P('angle', 'Nghiêng', 0, 180, 20), P('cnt', 'Số thanh', 3, 40, 12), P('amount', 'Độ tối', 0, 100, 55), P('soft', 'Độ nhoè', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float s = dot(p, vec2(-sin(a), cos(a))) * floor(cnt) + 0.5;
  float m = smoothstep(0.5 - soft * 0.004, 0.5 + soft * 0.004 + 0.02, abs(fract(s) - 0.5) * 2.0 * 0.5 + 0.25 + 0.25 * sin(u_time * 0.5) * 0.0); return vec4(c.rgb * (1.0 - m * amount * 0.01), c.a); }''', cat='Điện ảnh')
V('blinds', 'ngang', 'Bóng rèm ngang', angle=90, cnt=8)
V('blinds', 'day', 'Rèm dày', cnt=6, amount=75)

F('windowlight', 'Nắng qua cửa sổ', '🏠', [P('cells', 'Số ô cửa', 1, 4, 2), P('angle', 'Nghiêng', 0, 90, 20), P('amount', 'Độ tương phản', 0, 100, 55), P('soft', 'Độ nhoè', 0, 100, 25), C('color', 'Màu nắng', '#ffe1a0')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); p = vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y) * floor(cells) * 0.8 + 0.5;
  p.x += sin(u_time * 0.2) * 0.05; vec2 f = abs(fract(p) - 0.5); float bar = max(smoothstep(0.5 - 0.06 - soft * 0.002, 0.5 - 0.06 + soft * 0.002 + 0.01, f.x), smoothstep(0.5 - 0.06 - soft * 0.002, 0.5 - 0.06 + soft * 0.002 + 0.01, f.y));
  vec2 o = abs(p - 0.5) * 2.0; float outside = step(1.0, max(o.x, o.y) * 0.0 + max(abs(p.x - 0.5), abs(p.y - 0.5)) * 2.0 / floor(cells) * 0.5); vec3 l = c.rgb * (1.0 - bar * amount * 0.008) + color * (1.0 - bar) * amount * 0.0016; return vec4(l, c.a); }''', cat='Điện ảnh')

F('spotlight', 'Đèn pha rọi', '🔦', [P('size', 'Cỡ vòng sáng', 5, 100, 45), P('soft', 'Độ mềm', 0, 100, 50), P('amount', 'Độ tối ngoài', 0, 100, 75), P('speed', 'Tốc độ chạy', 0, 20, 3)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.3; vec2 ce = vec2(0.5 + 0.28 * sin(t), 0.5 + 0.2 * cos(t * 0.8)); vec2 d = (uv - ce) * vec2(u_res.x / u_res.y, 1.0);
  float R = size * 0.006; float m = smoothstep(R, R + 0.02 + soft * 0.004, length(d)); return vec4(c.rgb * (1.0 - m * amount * 0.01) + vec3(1.0, 0.95, 0.8) * (1.0 - m) * 0.06, c.a); }''', cat='Điện ảnh')
V('spotlight', 'tinh', 'Đèn pha cố định giữa', speed=0)
V('spotlight', 'nho', 'Đèn pha nhỏ chạy nhanh', size=18, speed=9, amount=90)

F('burnedge', 'Viền lửa cháy', '🔥', [P('width', 'Độ rộng', 1, 100, 40), P('speed', 'Tốc độ', 0, 20, 5), P('amount', 'Độ sáng', 0, 100, 80)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float e = min(min(uv.x, 1.0 - uv.x) * asp.x, min(uv.y, 1.0 - uv.y)); float t = u_time * speed * 0.3;
  float n = noise(uv * asp * 9.0 + vec2(0.0, -t)) * 0.6 + noise(uv * asp * 20.0 + vec2(0.0, -t * 1.7)) * 0.4; float m = clamp((width * 0.004 + 0.02 - e) / (width * 0.004 + 0.02) + (n - 0.5) * 0.7, 0.0, 1.0);
  vec3 f = mix(vec3(0.5, 0.02, 0.0), mix(vec3(1.0, 0.45, 0.0), vec3(1.0, 0.95, 0.5), smoothstep(0.55, 1.0, m)), smoothstep(0.1, 0.6, m)); return vec4(mix(c.rgb, f, smoothstep(0.05, 0.4, m) * amount * 0.01), c.a); }''', cat='Ánh sáng')
V('burnedge', 'xanh', 'Viền lửa xanh', width=40)

F('hyperspace', 'Tốc độ ánh sáng', '🚀', [P('density', 'Mật độ sao', 5, 100, 55), P('speed', 'Tốc độ', 0, 20, 6), P('amount', 'Độ sáng', 0, 100, 80), C('color', 'Màu sao', '#bfe4ff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(p), a = atan(p.y, p.x); vec3 g = vec3(0.0);
  for (int i = 0; i < 3; i++) { float fi = float(i); float n = 30.0 * (fi + 1.0) + density * 0.4; float cell = floor(a / 6.2832 * n); float h = rand(vec2(cell, fi * 5.0 + 1.0)); float on = step(1.0 - density * 0.009, rand(vec2(cell, fi * 7.0 + 2.0)));
    float z = fract(h + u_time * speed * 0.1 * (0.5 + h)); float rr = z * z * 0.9; float len = 0.01 + z * 0.12; float ad = abs(fract(a / 6.2832 * n) - 0.5) * r * 6.2832 / n;
    float line = smoothstep(0.0016 + z * 0.002, 0.0, ad) * smoothstep(0.0, 0.01, r - (rr - len)) * smoothstep(0.0, 0.01, rr - r); g += color * line * on * (0.3 + z); }
  return vec4(c.rgb * 0.7 + g * amount * 0.012, c.a); }''', cat='Sao & Lấp lánh')
V('hyperspace', 'vang', 'Nhảy siêu không gian vàng', color='#ffd98a', speed=10)
V('hyperspace', 'hong', 'Hyperspace hồng', color='#ff9ae0')

F('scanbar', 'Quét HUD', '📶', [P('speed', 'Tốc độ', 1, 20, 4), P('width', 'Độ rộng', 1, 100, 25), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#22eaff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float y = fract(u_time * speed * 0.05); float d = uv.y - y; float glow = exp(-abs(d) / (0.004 + width * 0.0008)); float below = step(0.0, -d) * 0.0;
  vec3 o = c.rgb * (d > 0.0 ? 0.55 : 1.0) + color * glow * amount * 0.012 + (d > 0.0 ? color * 0.06 : vec3(0.0)); return vec4(o, c.a); }''', cat='Hiệu ứng số')
V('scanbar', 'do', 'Quét đỏ cảnh báo', color='#ff3a4a', speed=6)
V('scanbar', 'la', 'Quét xanh lá', color='#52ff7a')

F('blueprint', 'Bản vẽ kỹ thuật', '📐', [P('edgek', 'Nét viền', 0, 100, 70), P('grid', 'Lưới nền', 0, 100, 40), C('bg', 'Màu nền', '#12408a'), C('line', 'Màu nét', '#cfe6ff')], '''
vec4 effect(vec2 uv){ vec2 px = 1.0 / u_res; float e = clamp(length(vec2(luma(tex(uv + vec2(px.x, 0.0)).rgb) - luma(tex(uv - vec2(px.x, 0.0)).rgb), luma(tex(uv + vec2(0.0, px.y)).rgb) - luma(tex(uv - vec2(0.0, px.y)).rgb))) * 5.0, 0.0, 1.0);
  vec2 g = abs(fract(uv * vec2(u_res.x / u_res.y, 1.0) * 24.0) - 0.5); float gl = max(smoothstep(0.47, 0.5, g.x), smoothstep(0.47, 0.5, g.y)) * grid * 0.006;
  return vec4(bg + line * (e * edgek * 0.01 + gl) + tex(uv).rgb * 0.06, 1.0); }''', cat='Nghệ thuật')

PACKS = {'creative': pk}
