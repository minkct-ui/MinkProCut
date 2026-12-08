from fx_a import P, C
def T(name, cat, icon, glsl, params=None):
    d = {"name": name, "cat": cat, "icon": icon, "glsl": glsl.strip()}
    if params: d["params"] = params
    return d
TR = {}
TR['slidezoom'] = T('Trượt + thu phóng', 'Trượt & đẩy', '↔️', '''
vec4 transition(vec2 uv){ float p = ease(progress); vec2 a = (uv - 0.5) / (1.0 - 0.25 * p) + 0.5 - vec2(p, 0.0); vec2 b = uv - vec2(p - 1.0, 0.0);
  if (uv.x - 0.0 < p) return getToColor(vec2(uv.x + 1.0 - p, uv.y)); return getFromColor(0.5 + (uv - 0.5 + vec2(p * 0.0, 0.0)) / (1.0 - 0.25 * p)); }''')
TR['swapcard'] = T('Đổi bài', 'Trượt & đẩy', '🃏', '''
vec4 transition(vec2 uv){ float p = ease(progress); float s = 1.0 - 0.18 * sin(p * 3.14159); vec2 q1 = vec2((uv.x - 0.5 + p * 0.9) / s + 0.5, (uv.y - 0.5) / s + 0.5); vec2 q2 = vec2((uv.x - 0.5 - (1.0 - p) * 0.9) / s + 0.5, (uv.y - 0.5) / s + 0.5);
  bool in1 = q1.x >= 0.0 && q1.x <= 1.0 && q1.y >= 0.0 && q1.y <= 1.0; bool in2 = q2.x >= 0.0 && q2.x <= 1.0 && q2.y >= 0.0 && q2.y <= 1.0;
  if (p < 0.5) { if (in1) return getFromColor(q1); if (in2) return getToColor(q2); } else { if (in2) return getToColor(q2); if (in1) return getFromColor(q1); } return vec4(0.0, 0.0, 0.0, 1.0); }''')
TR['splitslide'] = T('Tách đôi trượt', 'Trượt & đẩy', '✂️', '''
vec4 transition(vec2 uv){ float p = ease(progress); float dir = uv.y > 0.5 ? 1.0 : -1.0; float x = uv.x + dir * p; if (x < 0.0 || x > 1.0) return getToColor(uv); return getFromColor(vec2(x, uv.y)); }''')
TR['rotateslide'] = T('Xoay trượt vào', 'Trượt & đẩy', '🔄', '''
vec4 transition(vec2 uv){ float p = ease(progress); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - vec2(1.0, 1.0)) * asp; float a = (1.0 - p) * 1.2; mat2 m = rot2(-a); vec2 q = m * d / asp + vec2(1.0, 1.0);
  if (q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0 && p > 0.0) return getToColor(q); return getFromColor(uv); }''')
TR['rippleglass'] = T('Gợn kính', 'Biến dạng', '💧', '''
vec4 transition(vec2 uv){ vec2 d = uv - 0.5; float r = length(d); float p = progress; float w = sin(r * 40.0 - p * 18.0) * sin(p * 3.14159) * 0.03; vec2 q = uv + normalize(d + 1e-5) * w; return mix(getFromColor(q), getToColor(q), smoothstep(0.35, 0.65, p)); }''')
TR['liquidwipe'] = T('Quét chất lỏng', 'Quét & hình khối', '🫗', '''
vec4 transition(vec2 uv){ float p = ease(progress); float n = fbm(vec2(uv.x * 4.0, uv.y * 2.0 + p * 2.0)); float edge = uv.x + (n - 0.5) * 0.5; float m = smoothstep(0.0, 0.08, p * 1.5 - edge); vec2 q = uv + vec2(0.0, (n - 0.5) * 0.06 * (1.0 - abs(m * 2.0 - 1.0))); return mix(getFromColor(q), getToColor(q), m); }''')
TR['pixelzoom'] = T('Phóng pixel', 'Glitch & TV', '🟦', '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); float cell = mix(1.0, 48.0, k); vec2 g = u_res / cell; vec2 q = k < 0.02 ? uv : (floor(uv * g) + 0.5) / g; return mix(getFromColor(q), getToColor(q), smoothstep(0.4, 0.6, p)); }''')
TR['bowtie'] = T('Nơ bướm', 'Quét & hình khối', '🎀', '''
vec4 transition(vec2 uv){ float p = ease(progress); vec2 d = abs(uv - 0.5); float m = step(d.x * 1.7 - d.y * 0.9, p * 1.2 - 0.25); return mixFT(uv, sm(-(p * 1.4 - 0.3 - (d.x * 1.8 + d.y * 0.8)), 0.01)); }''')
TR['irisclose'] = T('Màn trập đen', 'Cơ bản', '⚫', '''
vec4 transition(vec2 uv){ float p = progress; vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(d); float k = p < 0.5 ? mix(1.2, 0.0, p * 2.0) : mix(0.0, 1.2, p * 2.0 - 1.0); vec4 c = p < 0.5 ? getFromColor(uv) : getToColor(uv); return mix(vec4(0.0, 0.0, 0.0, 1.0), c, smoothstep(k, k - 0.02, r)); }''')
TR['cinebars'] = T('Thanh điện ảnh', 'Cơ bản', '🎬', '''
vec4 transition(vec2 uv){ float p = progress; float k = p < 0.5 ? p * 2.0 : 2.0 - p * 2.0; float h = 0.5 * smoothstep(0.0, 1.0, k); vec4 c = p < 0.5 ? getFromColor(uv) : getToColor(uv); float bar = step(uv.y, h) + step(1.0 - h, uv.y); return mix(c, vec4(0.0, 0.0, 0.0, 1.0), clamp(bar, 0.0, 1.0)); }''')
TR['slicezoom'] = T('Rèm cột trượt dọc', 'Trượt & đẩy', '🍞', '''
vec4 transition(vec2 uv){ float n = 10.0; float id = floor(uv.x * n); float st = id / n * 0.5; float p = clamp((progress - st) / 0.5, 0.0, 1.0); p = p * p * (3.0 - 2.0 * p); float dir = mod(id, 2.0) * 2.0 - 1.0;
  vec2 a = uv - vec2(0.0, p * dir); if (a.y >= 0.0 && a.y <= 1.0) return getFromColor(a); return getToColor(uv); }''')
TR['dropfall'] = T('Rơi từng cột', 'Trượt & đẩy', '⬇️', '''
vec4 transition(vec2 uv){ float n = 16.0; float id = floor(uv.x * n); float d = rand(vec2(id, 1.0)) * 0.45; float p = clamp((progress - d) / 0.55, 0.0, 1.0); p = p * p; float y = uv.y - p * 1.2; if (y < 0.0) return getToColor(uv); return getFromColor(vec2(uv.x, y)); }''')
TR['sinewave'] = T('Sóng ngang', 'Quét & hình khối', '🌊', '''
vec4 transition(vec2 uv){ float p = ease(progress); float edge = uv.x + sin(uv.y * 12.0) * 0.06; return mixFT(uv, smoothstep(0.0, 0.05, p * 1.3 - 0.15 - edge)); }''')
TR['diagbars'] = T('Sọc chéo đan xen', 'Quét & hình khối', '📶', '''
vec4 transition(vec2 uv){ float p = ease(progress); float s = (uv.x + uv.y) * 0.5; float id = floor((uv.x - uv.y + 1.0) * 6.0); float dir = mod(id, 2.0) * 2.0 - 1.0; float t = p * 1.6 - 0.3; float e = dir > 0.0 ? s : 1.0 - s; return mixFT(uv, smoothstep(0.0, 0.05, t - e)); }''')
TR['rainbowdip'] = T('Qua màu cầu vồng', 'Ánh sáng & màu', '🌈', '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); vec3 h = hsv2rgb(vec3(fract(uv.x * 0.7 + p * 1.5), 0.85, 1.0)); vec4 c = p < 0.5 ? getFromColor(uv) : getToColor(uv); return vec4(mix(c.rgb, h, smoothstep(0.0, 1.0, k) * 0.95), 1.0); }''')
TR['zoomspinin'] = T('Xoay zoom vào', 'Biến dạng', '🌀', '''
vec4 transition(vec2 uv){ float p = ease(progress); vec2 d = uv - 0.5; float a = p * 1.5; float c = cos(a), s = sin(a); vec2 q = mat2(c, -s, s, c) * d / (1.0 + p * 2.0) + 0.5; vec2 q2 = mat2(c, s, -s, c) * d / (3.0 - p * 2.0) + 0.5; return mix(getFromColor(q), getToColor(q2), smoothstep(0.35, 0.65, p)); }''')
TR['mirrorflip'] = T('Lật gương ngang', '3D & lật', '🪞', '''
vec4 transition(vec2 uv){ float p = ease(progress); float s = abs(cos(p * 3.14159)); float x = (uv.x - 0.5) / max(s, 0.001) + 0.5; if (x < 0.0 || x > 1.0) return vec4(0.0, 0.0, 0.0, 1.0); return p < 0.5 ? getFromColor(vec2(x, uv.y)) : getToColor(vec2(x, uv.y)); }''')
TR['glowdissolve'] = T('Tan sáng viền lửa', 'Ánh sáng & màu', '🔥', '''
vec4 transition(vec2 uv){ float n = fbm(uv * 6.0); float p = progress * 1.2 - 0.1; float m = smoothstep(p - 0.04, p, n); float e = smoothstep(p - 0.12, p, n) - m; vec4 c = mix(getToColor(uv), getFromColor(uv), m); return vec4(c.rgb + vec3(1.0, 0.55, 0.15) * e * 2.0, 1.0); }''')
TR['gridflip'] = T('Lật ô lưới', '3D & lật', '♟️', '''
vec4 transition(vec2 uv){ vec2 g = vec2(8.0 * u_res.x / u_res.y, 8.0); vec2 id = floor(uv * g); vec2 f = fract(uv * g); float st = rand(id) * 0.5; float p = clamp((progress - st) / 0.5, 0.0, 1.0); float s = abs(cos(p * 3.14159)); float x = (f.x - 0.5) / max(s, 0.001) + 0.5;
  if (x < 0.0 || x > 1.0) return vec4(0.04, 0.04, 0.06, 1.0); vec2 q = (id + vec2(x, f.y)) / g; return p < 0.5 ? getFromColor(q) : getToColor(q); }''')
TR['scannerline'] = T('Tia quét sáng', 'Ánh sáng & màu', '📡', '''
vec4 transition(vec2 uv){ float p = ease(progress); float x = p * 1.1 - 0.05; vec4 c = uv.x < x ? getToColor(uv) : getFromColor(uv); float g = exp(-abs(uv.x - x) * 40.0); return vec4(c.rgb + vec3(0.5, 0.9, 1.0) * g * 1.2, 1.0); }''')
TR['circlescatter'] = T('Tản vòng tròn', 'Quét & hình khối', '⚪', '''
vec4 transition(vec2 uv){ vec2 g = vec2(10.0 * u_res.x / u_res.y, 10.0); vec2 id = floor(uv * g); vec2 f = fract(uv * g) - 0.5; float st = rand(id) * 0.6; float r = clamp((progress - st) / 0.4, 0.0, 1.0) * 0.75; return mixFT(uv, smoothstep(r, r - 0.05, length(f))); }''')
TR['stretchpush'] = T('Ép đẩy', 'Trượt & đẩy', '↔️', '''
vec4 transition(vec2 uv){ float p = ease(progress); if (uv.x < p) return getToColor(vec2(uv.x / max(p, 0.001), uv.y)); return getFromColor(vec2((uv.x - p) / max(1.0 - p, 0.001), uv.y)); }''')
TR['crossblur'] = T('Nhòe chéo', 'Cơ bản', '🌫️', '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); vec4 a = vec4(0.0), b = vec4(0.0); for (int i = 0; i < 8; i++) { float ang = float(i) * 0.785; vec2 o = vec2(cos(ang), sin(ang)) * k * 0.03; a += getFromColor(uv + o); b += getToColor(uv - o); } return mix(a / 8.0, b / 8.0, smoothstep(0.3, 0.7, p)); }''')
TR['flashpop'] = T('Chớp sáng nảy', 'Ánh sáng & màu', '⚡', '''
vec4 transition(vec2 uv){ float p = progress; float k = exp(-abs(p - 0.5) * 14.0); vec2 q = 0.5 + (uv - 0.5) * (1.0 - k * 0.1); vec4 c = p < 0.5 ? getFromColor(q) : getToColor(q); return vec4(c.rgb + k * 1.2, 1.0); }''')
TR['inkwipe'] = T('Mực loang', 'Thiên nhiên & vui', '🖋️', '''
vec4 transition(vec2 uv){ float p = ease(progress); float n = fbm(uv * 5.0 + 3.0); float d = length((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0)) * 0.7 + (n - 0.5) * 0.6; float m = smoothstep(0.0, 0.04, p * 1.5 - d); vec4 c = mix(getFromColor(uv), getToColor(uv), m); float edge = smoothstep(0.0, 0.04, p * 1.5 - d) * (1.0 - smoothstep(0.04, 0.12, p * 1.5 - d)); return vec4(c.rgb * (1.0 - edge * 0.5), 1.0); }''')
TR['venetian'] = T('Rèm ngang xoay', '3D & lật', '🪟', '''
vec4 transition(vec2 uv){ float n = 8.0; float id = floor(uv.y * n); float f = fract(uv.y * n); float st = id / n * 0.4; float p = clamp((progress - st) / 0.6, 0.0, 1.0); float s = abs(cos(p * 3.14159)); float y = (f - 0.5) / max(s, 0.001) + 0.5; if (y < 0.0 || y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0); vec2 q = vec2(uv.x, (id + y) / n); return p < 0.5 ? getFromColor(q) : getToColor(q); }''')

def FL(name, cat, p, st=None, ht=None):
    d = {"name": name, "cat": cat, "p": p}
    if st: d["st"] = st
    if ht: d["ht"] = ht
    return d
FLT = {}
def add(k, *a, **kw): FLT[k] = FL(*a, **kw)
# Phim & điện ảnh
add('tealorange', 'Teal & Cam', 'Phim & điện ảnh', {'contrast': 18, 'saturation': 8}, ['#0e7490', 40], ['#fb923c', 45])
add('blockbuster', 'Bom tấn', 'Phim & điện ảnh', {'contrast': 25, 'saturation': -8, 'vignette': 25}, ['#0f4c5c', 40], ['#f59e0b', 30])
add('noirblue', 'Noir xanh', 'Phim & điện ảnh', {'saturation': -70, 'contrast': 35, 'vignette': 35}, ['#1e3a8a', 40])
add('moody', 'U buồn', 'Phim & điện ảnh', {'contrast': 22, 'saturation': -20, 'exposure': -12, 'fade': 8}, ['#1e293b', 40], ['#94a3b8', 15])
add('period', 'Phim cổ trang', 'Phim & điện ảnh', {'saturation': -25, 'temperature': 22, 'fade': 18, 'grain': 18, 'vignette': 28}, ['#3f2a14', 25], ['#e8c98a', 30])
add('scifi', 'Khoa học viễn tưởng', 'Phim & điện ảnh', {'contrast': 20, 'saturation': -15, 'temperature': -25}, ['#0e7490', 35], ['#a5f3fc', 25])
add('thriller', 'Kinh dị / giật gân', 'Phim & điện ảnh', {'saturation': -35, 'contrast': 30, 'tint': -8, 'vignette': 40, 'exposure': -10}, ['#064e3b', 35])
add('silverscreen', 'Màn bạc', 'Đen trắng & mờ', {'saturation': -100, 'contrast': 22, 'fade': 10, 'grain': 14, 'vignette': 20})
add('triX', 'Tri-X thô', 'Đen trắng & mờ', {'saturation': -100, 'contrast': 40, 'grain': 40})
add('inkblack', 'Đen mực', 'Đen trắng & mờ', {'saturation': -100, 'contrast': 55, 'exposure': -8})
add('highkey', 'Sáng bạc', 'Đen trắng & mờ', {'saturation': -100, 'contrast': -10, 'exposure': 20, 'fade': 12})
add('fogmorning', 'Sương sớm', 'Đen trắng & mờ', {'fade': 35, 'contrast': -18, 'saturation': -22, 'temperature': -8, 'exposure': 8})
# Phim nhựa / máy ảnh
add('kodachrome', 'Kodachrome', 'Phim & điện ảnh', {'contrast': 18, 'saturation': 22, 'temperature': 12, 'grain': 12}, None, ['#ffd9a0', 15])
add('ektar', 'Ektar rực', 'Phim & điện ảnh', {'saturation': 32, 'contrast': 14, 'vibrance': 20, 'grain': 6})
add('portra', 'Portra da đẹp', 'Người & món ăn', {'saturation': -8, 'temperature': 10, 'fade': 10, 'contrast': -4, 'exposure': 6}, None, ['#ffe2c4', 20])
add('super8', 'Super 8', 'Phim & điện ảnh', {'saturation': 15, 'temperature': 22, 'fade': 22, 'grain': 30, 'vignette': 32}, None, ['#ffd08a', 25])
add('instant70', 'Ảnh lấy liền 70s', 'Phim & điện ảnh', {'temperature': 20, 'tint': 6, 'fade': 24, 'contrast': -6, 'saturation': -8}, ['#2f5d62', 18], ['#ffe9b8', 25])
add('cinestill', 'CineStill đêm', 'Phim & điện ảnh', {'contrast': 16, 'temperature': -10, 'saturation': 10, 'vibrance': 18}, ['#0f766e', 22], ['#f43f5e', 28])
# Màu sắc / tâm trạng
add('sakura', 'Hoa anh đào', 'Màu sắc', {'temperature': 8, 'tint': 12, 'saturation': 6, 'exposure': 10, 'fade': 12}, None, ['#fbcfe8', 40])
add('autumn', 'Mùa thu', 'Màu sắc', {'temperature': 34, 'saturation': 18, 'contrast': 10, 'vibrance': 20}, None, ['#f59e0b', 30])
add('winterfrost', 'Băng giá', 'Màu sắc', {'temperature': -38, 'saturation': -12, 'exposure': 8, 'contrast': 8}, ['#1e40af', 25], ['#e0f2fe', 25])
add('desert', 'Sa mạc', 'Màu sắc', {'temperature': 38, 'saturation': 10, 'contrast': 14, 'fade': 8}, ['#7c2d12', 20], ['#fde68a', 35])
add('tropical', 'Nhiệt đới', 'Màu sắc', {'saturation': 34, 'vibrance': 30, 'temperature': 8, 'contrast': 10})
add('oceandeep', 'Biển sâu', 'Màu sắc', {'temperature': -30, 'saturation': 14, 'contrast': 16, 'exposure': -6}, ['#083344', 40], ['#67e8f9', 20])
add('vaporwave', 'Vaporwave', 'Màu sắc', {'saturation': 22, 'contrast': 10, 'tint': 14, 'fade': 8}, ['#6d28d9', 40], ['#f9a8d4', 45])
add('cyberpunk2', 'Cyberpunk', 'Màu sắc', {'contrast': 28, 'saturation': 30, 'vibrance': 24}, ['#4c1d95', 45], ['#22d3ee', 42])
add('neontokyo', 'Neon Tokyo', 'Màu sắc', {'contrast': 24, 'saturation': 26, 'exposure': -6, 'vignette': 22}, ['#1e1b4b', 42], ['#f472b6', 38])
add('sunkissed', 'Nắng hôn da', 'Màu sắc', {'temperature': 26, 'saturation': 12, 'exposure': 8, 'fade': 8}, None, ['#fdba74', 35])
add('rosegold', 'Vàng hồng', 'Màu sắc', {'temperature': 12, 'tint': 12, 'saturation': -4, 'fade': 10}, ['#7f1d1d', 12], ['#fecdd3', 35])
add('matcha', 'Trà xanh', 'Màu sắc', {'tint': -16, 'saturation': 6, 'temperature': 4, 'fade': 12, 'exposure': 4}, ['#14532d', 22], ['#ecfccb', 25])
add('midnight', 'Nửa đêm', 'Màu sắc', {'exposure': -22, 'temperature': -28, 'saturation': -10, 'contrast': 18}, ['#172554', 42])
add('daydream', 'Mộng mơ', 'Màu sắc', {'fade': 22, 'exposure': 14, 'saturation': 6, 'contrast': -12, 'tint': 8}, None, ['#fae8ff', 35])
add('rainyday', 'Ngày mưa', 'Màu sắc', {'temperature': -22, 'saturation': -28, 'contrast': 6, 'fade': 14}, ['#334155', 30])
add('nightcity', 'Phố đêm', 'Màu sắc', {'exposure': -14, 'contrast': 26, 'saturation': 12, 'vibrance': 20}, ['#0f172a', 38], ['#fbbf24', 28])
# Người & món ăn
add('cleanbright', 'Trong veo sáng', 'Người & món ăn', {'exposure': 14, 'contrast': -6, 'saturation': 4, 'temperature': 4, 'fade': 6})
add('creamskin', 'Da kem mịn', 'Người & món ăn', {'exposure': 10, 'saturation': -6, 'temperature': 12, 'fade': 8, 'contrast': -8}, None, ['#fff1e6', 25])
add('koreaclear', 'Hàn Quốc trong trẻo', 'Người & món ăn', {'exposure': 12, 'saturation': -4, 'tint': -4, 'temperature': -4, 'fade': 8, 'contrast': -6})
add('warmcafe', 'Quán cà phê ấm', 'Người & món ăn', {'temperature': 26, 'saturation': 8, 'contrast': 8, 'vignette': 18, 'fade': 8}, ['#451a03', 18], ['#fcd34d', 25])
add('foodfresh', 'Món ăn tươi', 'Người & món ăn', {'saturation': 26, 'vibrance': 28, 'contrast': 12, 'temperature': 8, 'sharpen': 20})
add('vietold', 'Sài Gòn xưa', 'Màu sắc', {'saturation': -18, 'temperature': 24, 'fade': 26, 'grain': 22, 'vignette': 30}, ['#3b2a1a', 24], ['#f5d9a6', 30])
add('hanoicool', 'Hà Nội se lạnh', 'Màu sắc', {'temperature': -14, 'saturation': -14, 'fade': 16, 'contrast': 6}, ['#475569', 22], ['#e2e8f0', 20])
add('mekong', 'Miền Tây nắng vàng', 'Màu sắc', {'temperature': 30, 'saturation': 20, 'contrast': 10, 'exposure': 4, 'vibrance': 18}, None, ['#fde047', 28])
