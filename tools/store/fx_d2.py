# Kho 1.9 – nhóm B: Mờ & Zoom, Méo & Gương, Camera & Nhịp, Glitch (gia đình GLSL + biến thể)
from fxd_lib import *

pk = Pack('Mờ & Zoom')
F = pk.fam
V = pk.var
MIRR = 'vec2 mirr(vec2 u){ return 1.0 - abs(1.0 - mod(u, 2.0)); }\n'
ROT = 'vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }\n'
DISC = '''vec3 disc(vec2 uv, float r, float hl){ float asp = u_res.x / u_res.y; vec3 s = tex(uv).rgb; float w = 1.0;
  for (int i = 0; i < 16; i++) { float fi = float(i); float a = fi * 2.39996; float rr = sqrt((fi + 0.5) / 16.0); vec2 o = vec2(cos(a), sin(a) * asp) * rr * r;
    vec3 t = tex(uv + o).rgb; float b = 1.0 + luma(t) * luma(t) * hl; s += t * b; w += b; } return s / w; }
'''

# ================= MỜ & ZOOM =================
F('radialblur', 'Mờ zoom tâm', '💨', [P('amount', 'Mức', 0, 100, 40), P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('pulse', 'Nhịp (0 = tắt)', 0, 20, 0)], '''
vec4 effect(vec2 uv){ vec2 ce = vec2(cx, cy) * 0.01; vec2 d = uv - ce; float k = amount * 0.004 * (1.0 + 0.5 * sin(u_time * pulse) * step(0.5, pulse));
  vec3 s = vec3(0.0); for (int i = 0; i < 14; i++) { float t = float(i) / 13.0; s += tex(ce + d * (1.0 - k * t)).rgb; } return vec4(s / 14.0, tex(uv).a); }''')
for k, n, x, y in (('tam', 'giữa', 50, 50), ('trai', 'trái', 12, 50), ('phai', 'phải', 88, 50), ('tren', 'trên', 50, 85), ('duoi', 'dưới', 50, 15),
                   ('gtt', 'góc trên trái', 10, 85), ('gtp', 'góc trên phải', 90, 85), ('gdt', 'góc dưới trái', 10, 15), ('gdp', 'góc dưới phải', 90, 15)):
    V('radialblur', k, f'Mờ zoom từ {n}', cx=x, cy=y)
V('radialblur', 'nhe', 'Mờ zoom nhẹ', amount=15)
V('radialblur', 'manh', 'Mờ zoom mạnh', amount=90)
V('radialblur', 'nhip', 'Mờ zoom theo nhịp', pulse=8, amount=55)
V('radialblur', 'nhip2', 'Mờ zoom nhịp nhanh', pulse=16, amount=70)

F('motionblur', 'Mờ chuyển động', '🏃', [P('angle', 'Hướng', 0, 360, 0), P('amount', 'Mức', 0, 100, 40), P('pulse', 'Nhịp (0 = tắt)', 0, 20, 0)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * amount * 0.0012 * (1.0 + 0.6 * sin(u_time * pulse) * step(0.5, pulse));
  vec3 s = vec3(0.0); for (int i = 0; i < 14; i++) { float t = float(i) / 13.0 - 0.5; s += tex(uv + o * t).rgb; } return vec4(s / 14.0, tex(uv).a); }''')
for a, n in ((0, 'ngang →'), (180, 'ngang ←'), (90, 'lên ↑'), (270, 'xuống ↓'), (45, 'chéo ↗'), (135, 'chéo ↖'), (225, 'chéo ↙'), (315, 'chéo ↘')):
    V('motionblur', f'a{a}', f'Mờ chuyển động {n}', angle=a)
V('motionblur', 'manh', 'Mờ tốc độ cao', amount=95)
V('motionblur', 'nhip', 'Mờ lướt theo nhịp', pulse=10, amount=60)

F('spinblur', 'Mờ xoay', '🌀', [P('amount', 'Mức', 0, 100, 40), P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('pulse', 'Nhịp (0 = tắt)', 0, 20, 0)], ROT + '''
vec4 effect(vec2 uv){ vec2 ce = vec2(cx, cy) * 0.01; vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - ce) * asp; float k = amount * 0.004 * (1.0 + 0.5 * sin(u_time * pulse) * step(0.5, pulse));
  vec3 s = vec3(0.0); for (int i = 0; i < 14; i++) { float t = float(i) / 13.0 - 0.5; s += tex(ce + rot(d, t * k) / asp).rgb; } return vec4(s / 14.0, tex(uv).a); }''')
V('spinblur', 'nhe', 'Mờ xoay nhẹ', amount=18)
V('spinblur', 'manh', 'Mờ xoay mạnh', amount=95)
V('spinblur', 'trai', 'Mờ xoay lệch trái', cx=20)
V('spinblur', 'phai', 'Mờ xoay lệch phải', cx=80)
V('spinblur', 'nhip', 'Mờ xoay theo nhịp', pulse=9, amount=60)

F('tiltshift', 'Nghiêng lấy nét (tilt-shift)', '🏙️', [P('pos', 'Vị trí nét', 0, 100, 50), P('wid', 'Vùng nét', 5, 80, 22), P('blur', 'Độ mờ', 0, 100, 55), P('angle', 'Góc', 0, 180, 0)], DISC + '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 nrm = vec2(-sin(a), cos(a)); float d = abs(dot(uv - vec2(0.5, pos * 0.01), nrm)); float k = smoothstep(wid * 0.005, wid * 0.005 + 0.28, d);
  return vec4(disc(uv, k * blur * 0.0007, 0.0), 1.0); }''')
V('tiltshift', 'dung', 'Tilt-shift dọc', angle=90)
V('tiltshift', 'cao', 'Tilt-shift tiêu điểm cao', pos=72)
V('tiltshift', 'thap', 'Tilt-shift tiêu điểm thấp', pos=28)
V('tiltshift', 'mini', 'Thành phố mini', blur=95, wid=12)
V('tiltshift', 'chech', 'Tilt-shift chéo', angle=35)
V('tiltshift', 'chech2', 'Tilt-shift chéo ngược', angle=145)

F('edgeblur', 'Mờ viền khung', '🔳', [P('amount', 'Độ mờ', 0, 100, 60), P('size', 'Vùng nét', 5, 100, 40), P('hl', 'Làm sáng điểm mờ', 0, 100, 20)], DISC + '''
vec4 effect(vec2 uv){ float r = length((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0)); float k = smoothstep(size * 0.008, size * 0.008 + 0.5, r);
  return vec4(disc(uv, k * amount * 0.0009, hl * 0.1), 1.0); }''')
V('edgeblur', 'manh', 'Mờ viền mạnh', amount=95, size=25)
V('edgeblur', 'nhe', 'Mờ viền nhẹ', amount=30, size=55)
V('edgeblur', 'tam', 'Nét tập trung giữa', size=14, amount=80)
V('edgeblur', 'sang', 'Mờ viền sáng bokeh', hl=90, amount=70)

F('diskblur', 'Mờ đĩa bokeh', '🔘', [P('radius', 'Bán kính', 0, 100, 40), P('hl', 'Làm sáng điểm sáng', 0, 100, 50), P('pulse', 'Nhịp thở (0 = tắt)', 0, 20, 0)], DISC + '''
vec4 effect(vec2 uv){ float k = 1.0 + (-0.5 + 0.5 * sin(u_time * pulse)) * step(0.5, pulse); return vec4(disc(uv, radius * 0.0008 * k, hl * 0.12), 1.0); }''')
V('diskblur', 'nhe', 'Mờ đĩa nhẹ', radius=15)
V('diskblur', 'manh', 'Mờ đĩa mạnh', radius=90)
V('diskblur', 'tho', 'Mờ thở (nét ↔ mờ)', pulse=3, radius=70)
V('diskblur', 'sang', 'Mờ bokeh nổi điểm sáng', hl=100, radius=55)
V('diskblur', 'nhip', 'Mờ nhịp nhanh', pulse=9, radius=60)

F('softfocus', 'Nét mềm mơ màng', '☁️', [P('amount', 'Mức', 0, 100, 55), P('radius', 'Độ lan', 0, 100, 45), P('glow', 'Sáng bừng', 0, 100, 30)], DISC + SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = disc(uv, radius * 0.0007, 0.0); vec3 s = scr(c.rgb, b * glow * 0.012); return vec4(mix(c.rgb, mix(b, s, 0.6) + 0.0, amount * 0.01), c.a); }''', cat='Ánh sáng')
V('softfocus', 'mo', 'Mơ màng', amount=70, radius=60, glow=50)
V('softfocus', 'diu', 'Dịu nhẹ', amount=35, radius=30)
V('softfocus', 'rucro', 'Ánh sáng rực mơ', amount=80, glow=95)
V('softfocus', 'phim', 'Mềm kiểu phim cũ', amount=55, radius=35, glow=10)
V('softfocus', 'chup', 'Chụp ảnh chân dung mềm', amount=45, radius=22, glow=20)

F('zoomecho', 'Bóng zoom lặp', '🔁', [P('gap', 'Khoảng zoom', 1, 100, 20), P('fade', 'Độ đậm bóng', 0, 100, 60), P('speed', 'Nhịp (0 = tĩnh)', 0, 20, 0)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 o = c.rgb; float st = gap * 0.003 * (1.0 + 0.5 * sin(u_time * speed) * smoothstep(0.0, 1.0, speed));
  for (int i = 1; i < 6; i++) { float fi = float(i); vec3 t = tex(0.5 + (uv - 0.5) * (1.0 + st * fi)).rgb; o = max(o, t * (1.0 - fi / 6.0) * fade * 0.012); }
  return vec4(o, c.a); }''')
V('zoomecho', 'nhe', 'Bóng zoom nhẹ', gap=8, fade=40)
V('zoomecho', 'dai', 'Bóng zoom dài', gap=60, fade=85)
V('zoomecho', 'nhip', 'Bóng zoom theo nhịp', speed=8, gap=35)
V('zoomecho', 'ao', 'Bóng ảo ảnh', gap=30, fade=100)

# ================= MÉO & GƯƠNG =================
pk2 = Pack('Méo')
F2, V2 = pk2.fam, pk2.var
F2('wavedir', 'Sóng theo hướng', '🌊', [P('angle', 'Hướng', 0, 360, 0), P('amp', 'Biên độ', 0, 100, 30), P('freq', 'Tần số', 1, 60, 12), P('speed', 'Tốc độ', 0, 20, 4)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); vec2 nrm = vec2(-dir.y, dir.x); float s = dot(uv, dir) * freq + u_time * speed;
  return tex(uv + nrm * sin(s) * amp * 0.0006); }''')
for a, n in ((0, 'dọc'), (90, 'ngang'), (45, 'chéo'), (135, 'chéo ngược')):
    V2('wavedir', f'a{a}', f'Sóng {n}', angle=a)
    V2('wavedir', f'a{a}s', f'Sóng {n} dày', angle=a, freq=36, amp=22)
V2('wavedir', 'manh', 'Sóng mạnh', amp=80, freq=8)
V2('wavedir', 'nuoc', 'Sóng nước nhẹ', amp=14, freq=22, speed=6)
V2('wavedir', 'co', 'Cờ bay', amp=45, freq=7, speed=7, angle=90)
V2('wavedir', 'nhanh', 'Sóng rung nhanh', speed=18, amp=18, freq=30)

F2('ripplec', 'Gợn sóng lan', '💧', [P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('amp', 'Biên độ', 0, 100, 40), P('speed', 'Tốc độ', 0, 20, 6)], '''
vec4 effect(vec2 uv){ vec2 ce = vec2(cx, cy) * 0.01; vec2 d = uv - ce; float r = length(d * vec2(u_res.x / u_res.y, 1.0));
  return tex(uv + normalize(d + 1e-5) * sin(r * 40.0 - u_time * speed) * amp * 0.0004 * exp(-r * 2.4)); }''')
for k, n, x, y in (('tam', 'giữa', 50, 50), ('trai', 'trái', 18, 50), ('phai', 'phải', 82, 50), ('tren', 'trên', 50, 82), ('duoi', 'dưới', 50, 18)):
    V2('ripplec', k, f'Gợn sóng từ {n}', cx=x, cy=y)
V2('ripplec', 'manh', 'Gợn sóng mạnh', amp=95)
V2('ripplec', 'cham', 'Gợn sóng chậm', speed=2)
V2('ripplec', 'nhanh', 'Gợn sóng dồn', speed=16, amp=55)

F2('bulgec', 'Phình / thót', '🔮', [P('amount', 'Mức (âm = thót)', -100, 100, 60), P('radius', 'Bán kính', 5, 100, 45), P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 ce = vec2(cx, cy) * 0.01; vec2 nd = (uv - ce) * asp / (radius * 0.01); float rr = length(nd);
  if (rr >= 1.0) return tex(uv); float k = amount * 0.01; float e = k > 0.0 ? 1.0 + k * 1.2 : 1.0 + k * 0.6; float r2 = pow(max(rr, 1e-4), e);
  return tex(ce + nd / max(rr, 1e-4) * r2 * (radius * 0.01) / asp); }''')
V2('bulgec', 'thot', 'Thót giữa', amount=-70)
V2('bulgec', 'lon', 'Phình to', radius=90, amount=70)
V2('bulgec', 'manh', 'Phình cực đại', amount=100, radius=60)
V2('bulgec', 'trai', 'Phình bên trái', cx=25)
V2('bulgec', 'phai', 'Phình bên phải', cx=75)
V2('bulgec', 'mat', 'Mắt cá nhỏ', radius=30, amount=90)
V2('bulgec', 'thot2', 'Thót mạnh', amount=-100, radius=70)

F2('twirlc', 'Xoáy tâm', '🌪️', [P('amount', 'Lực xoáy', -100, 100, 60), P('radius', 'Bán kính', 5, 100, 50), P('cx', 'Tâm X', 0, 100, 50), P('speed', 'Quay động (0 = tĩnh)', 0, 20, 0)], ROT + '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 ce = vec2(cx * 0.01, 0.5); vec2 d = (uv - ce) * asp; float rr = length(d) / (radius * 0.01);
  if (rr >= 1.0) return tex(uv); float f = 1.0 - rr; float a = amount * 0.06 * f * f * (1.0 + 0.5 * sin(u_time * speed) * step(0.5, speed)); return tex(ce + rot(d, a) / asp); }''')
V2('twirlc', 'nguoc', 'Xoáy ngược', amount=-60)
V2('twirlc', 'lon', 'Xoáy cả khung', radius=100, amount=80)
V2('twirlc', 'nhip', 'Xoáy lắc lư', speed=5)
V2('twirlc', 'nho', 'Xoáy nhỏ', radius=22, amount=100)
V2('twirlc', 'trai', 'Xoáy lệch trái', cx=22)
V2('twirlc', 'phai', 'Xoáy lệch phải', cx=78)

F2('mirrortile', 'Lặp ô gương', '🪞', [P('nx', 'Số cột', 1, 8, 2), P('ny', 'Số hàng', 1, 8, 2), P('mirror', 'Lật gương (0/1)', 0, 1, 1), P('scroll', 'Cuộn ô', 0, 20, 0)], '''
vec4 effect(vec2 uv){ vec2 q = uv * vec2(nx, ny) + u_time * scroll * 0.05; vec2 f = fract(q); vec2 id = floor(q);
  if (mirror > 0.5) f = mix(f, 1.0 - f, mod(id, 2.0)); return tex(f); }''', cat='Méo')
for nx, ny, nm in ((2, 1, '2 cột'), (1, 2, '2 hàng'), (2, 2, '2×2'), (3, 3, '3×3'), (4, 4, '4×4'), (3, 1, '3 cột'), (1, 3, '3 hàng'), (5, 5, '5×5'), (6, 6, '6×6'), (8, 8, '8×8')):
    V2('mirrortile', f'g{nx}{ny}', f'Lặp ô gương {nm}', nx=nx, ny=ny)
    V2('mirrortile', f'p{nx}{ny}', f'Lát ô {nm}', nx=nx, ny=ny, mirror=0)
V2('mirrortile', 'cuon', 'Lát ô cuộn', nx=3, ny=3, mirror=0, scroll=6)
V2('mirrortile', 'cuon2', 'Gương cuộn', nx=2, ny=2, scroll=5)

F2('kaleidoc', 'Vạn hoa xoay', '🔯', [P('segments', 'Số cánh', 2, 16, 6), P('spin', 'Xoay', -20, 20, 2), P('zoom', 'Thu phóng (%)', 30, 300, 100), P('blend', 'Hoà gốc', 0, 100, 0)], MIRR + '''
vec4 effect(vec2 uv){ vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp / (zoom * 0.01); float n = floor(segments + 0.5); float seg = 6.2832 / n;
  float a = atan(p.y, p.x) + u_time * spin * 0.1; float r = length(p); a = mod(a, seg); a = abs(a - seg * 0.5); vec2 q = r * vec2(cos(a), sin(a)) / asp + 0.5;
  return mix(tex(mirr(q)), tex(uv), blend * 0.01); }''', cat='Méo')
for n in (2, 3, 4, 5, 6, 8, 10, 12, 16):
    V2('kaleidoc', f'n{n}', f'Vạn hoa {n} cánh', segments=n)
V2('kaleidoc', 'cham', 'Vạn hoa xoay chậm', spin=1)
V2('kaleidoc', 'nhanh', 'Vạn hoa xoay nhanh', spin=14)
V2('kaleidoc', 'to', 'Vạn hoa phóng to', zoom=200)
V2('kaleidoc', 'nho', 'Vạn hoa thu nhỏ', zoom=55)
V2('kaleidoc', 'pha', 'Vạn hoa pha hình gốc', blend=45)
V2('kaleidoc', 'tinh', 'Vạn hoa tĩnh', spin=0)

F2('sliceshift', 'Cắt lát lệch', '🍰', [P('bands', 'Số lát', 2, 60, 14), P('amount', 'Độ lệch', 0, 100, 40), P('rate', 'Tần suất', 1, 30, 8), P('vert', 'Dọc (0/1)', 0, 1, 0)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * rate); vec2 q = vert > 0.5 ? uv.yx : uv; float id = floor(q.y * bands); float h = rand(vec2(id, t)); float on = step(0.45, rand(vec2(id * 1.7, t + 5.0)));
  q.x += (h - 0.5) * amount * 0.004 * on; q = vert > 0.5 ? q.yx : q; return tex(q); }''')
V2('sliceshift', 'dung', 'Cắt lát dọc lệch', vert=1)
V2('sliceshift', 'min', 'Cắt lát mịn', bands=50, amount=25)
V2('sliceshift', 'to', 'Cắt lát to', bands=5, amount=70)
V2('sliceshift', 'giat', 'Cắt lát giật', rate=24, amount=60)
V2('sliceshift', 'cham', 'Cắt lát chậm', rate=2)

F2('shearskew', 'Nghiêng xiên', '📐', [P('sx', 'Xiên ngang', -100, 100, 30), P('sy', 'Xiên dọc', -100, 100, 0), P('wob', 'Lắc lư (0 = tĩnh)', 0, 20, 0)], MIRR + '''
vec4 effect(vec2 uv){ float k = 1.0 + 0.6 * sin(u_time * wob) * step(0.5, wob); vec2 p = uv - 0.5; p.x -= (uv.y - 0.5) * sx * 0.006 * k; p.y -= (uv.x - 0.5) * sy * 0.006 * k; return tex(mirr(p * 1.1 + 0.5)); }''')
V2('shearskew', 'trai', 'Xiên trái', sx=-35)
V2('shearskew', 'doc', 'Xiên dọc', sx=0, sy=30)
V2('shearskew', 'lac', 'Xiên lắc lư', wob=4)
V2('shearskew', 'manh', 'Xiên mạnh', sx=80)
V2('shearskew', 'lacnhanh', 'Xiên lắc nhanh', wob=14, sx=45)

F2('stretchc', 'Kéo giãn đàn hồi', '↔️', [P('angle', 'Hướng', 0, 180, 0), P('amount', 'Mức', 0, 100, 35), P('speed', 'Tốc độ', 0, 20, 4)], MIRR + '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); vec2 p = uv - 0.5; float al = dot(p, dir); vec2 pe = p - dir * al; float s = 1.0 + amount * 0.008 * sin(u_time * speed);
  return tex(mirr(pe + dir * al / s + 0.5)); }''')
V2('stretchc', 'doc', 'Kéo giãn dọc', angle=90)
V2('stretchc', 'cheo', 'Kéo giãn chéo', angle=45)
V2('stretchc', 'manh', 'Kéo giãn mạnh', amount=75)
V2('stretchc', 'nhanh', 'Kéo giãn nhanh', speed=14)

F2('trailecho', 'Bóng mờ vệt', '👥', [P('angle', 'Hướng', 0, 360, 0), P('dist', 'Khoảng cách', 1, 100, 30), P('fade', 'Độ đậm', 0, 100, 65), P('speed', 'Nhịp (0 = tĩnh)', 0, 20, 0)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * dist * 0.0012 * (1.0 + 0.5 * sin(u_time * speed) * step(0.5, speed)); vec4 c = tex(uv); vec3 r = c.rgb;
  for (int i = 1; i < 6; i++) { float fi = float(i); r = max(r, tex(uv - o * fi).rgb * (1.0 - fi / 6.0) * fade * 0.012); } return vec4(r, c.a); }''')
for a, n in ((0, '→'), (180, '←'), (90, '↑'), (270, '↓'), (45, '↗'), (225, '↙')):
    V2('trailecho', f'a{a}', f'Bóng mờ {n}', angle=a)
V2('trailecho', 'dai', 'Bóng mờ vệt dài', dist=80, fade=90)
V2('trailecho', 'nhip', 'Bóng mờ lắc nhịp', speed=8)

# ================= CAMERA & NHỊP =================
pk3 = Pack('Chuyển động')
F3, V3 = pk3.fam, pk3.var
F3('shakedir', 'Rung máy theo hướng', '📳', [P('angle', 'Hướng rung', 0, 360, 0), P('amount', 'Biên độ', 0, 100, 40), P('speed', 'Tốc độ', 1, 40, 14), P('twist', 'Rung xoay', 0, 100, 0)], MIRR + ROT + '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float t = u_time * speed; float s = sin(t * 6.3) + 0.5 * sin(t * 11.7 + 1.3);
  vec2 off = dir * s * amount * 0.0006 + (vec2(noise(vec2(t, 1.0)), noise(vec2(t, 7.0))) - 0.5) * amount * 0.0006; float r = (noise(vec2(t * 0.8, 3.0)) - 0.5) * twist * 0.0035;
  vec2 p = rot((uv - 0.5) / (1.0 + amount * 0.0006), r) + 0.5 + off; return tex(mirr(p)); }''', cat='Chuyển động')
for a, n in ((0, 'ngang'), (90, 'dọc'), (45, 'chéo'), (135, 'chéo ngược')):
    V3('shakedir', f'a{a}', f'Rung {n}', angle=a)
V3('shakedir', 'nhe', 'Rung nhẹ', amount=15, speed=10)
V3('shakedir', 'manh', 'Rung mạnh', amount=85, speed=22)
V3('shakedir', 'dongdat', 'Động đất', amount=95, speed=30, twist=40)
V3('shakedir', 'xoay', 'Rung xoay', twist=70, amount=30)
V3('shakedir', 'tay', 'Cầm tay đi bộ', amount=22, speed=5, twist=18)
V3('shakedir', 'xe', 'Rung trên xe', amount=30, speed=26, angle=90)
V3('shakedir', 'cham', 'Rung chậm', speed=4, amount=35)
V3('shakedir', 'bom', 'Rung vụ nổ', amount=100, speed=36, twist=60)

F3('beatzoom', 'Zoom nảy theo nhịp', '💓', [P('bpm', 'Nhịp/phút', 40, 200, 120), P('amount', 'Biên độ', 0, 100, 30), P('sharp', 'Độ gắt', 1, 100, 40), P('flash', 'Chớp sáng', 0, 100, 0)], '''
vec4 effect(vec2 uv){ float p = fract(u_time * bpm / 60.0); float k = exp(-p * (3.0 + sharp * 0.2)); vec2 q = 0.5 + (uv - 0.5) * (1.0 - amount * 0.003 * k); vec4 c = tex(q);
  return vec4(c.rgb + k * flash * 0.012, c.a); }''', cat='Chuyển động')
for b in (80, 100, 128, 140, 160, 180):
    V3('beatzoom', f'b{b}', f'Zoom nảy {b} nhịp', bpm=b)
V3('beatzoom', 'chop', 'Zoom nảy + chớp', flash=60)
V3('beatzoom', 'manh', 'Zoom nảy mạnh', amount=80)
V3('beatzoom', 'em', 'Zoom nảy êm', sharp=10, amount=20)
V3('beatzoom', 'gat', 'Zoom nảy gắt', sharp=95, amount=55)

F3('wobblerot', 'Lắc xoay', '🎡', [P('amp', 'Góc lắc (độ)', 0, 45, 5), P('speed', 'Tốc độ', 0, 20, 3), P('zoom', 'Phóng bù (%)', 100, 200, 112)], MIRR + ROT + '''
vec4 effect(vec2 uv){ float a = sin(u_time * speed) * amp * 0.01745; vec2 p = rot((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0) / (zoom * 0.01), a) / vec2(u_res.x / u_res.y, 1.0) + 0.5; return tex(mirr(p)); }''', cat='Chuyển động')
V3('wobblerot', 'nhe', 'Lắc nhẹ', amp=2.5)
V3('wobblerot', 'manh', 'Lắc mạnh', amp=18, zoom=135)
V3('wobblerot', 'chong', 'Chóng mặt', amp=30, speed=6, zoom=150)
V3('wobblerot', 'tau', 'Tàu lắc', amp=8, speed=1.5)
V3('wobblerot', 'nhanh', 'Lắc nhanh', speed=12, amp=4)

F3('driftkb', 'Trôi Ken Burns', '🎥', [P('dx', 'Trôi ngang', -100, 100, 25), P('dy', 'Trôi dọc', -100, 100, 0), P('zoom', 'Phóng (%)', 0, 100, 20), P('speed', 'Tốc độ', 0, 20, 2)], MIRR + '''
vec4 effect(vec2 uv){ float s = sin(u_time * speed * 0.3); vec2 p = 0.5 + (uv - 0.5) / (1.0 + zoom * 0.01 * (0.5 + 0.5 * s)) + vec2(dx, dy) * 0.001 * s; return tex(mirr(p)); }''', cat='Chuyển động')
V3('driftkb', 'phai', 'Trôi sang phải', dx=45, dy=0)
V3('driftkb', 'trai', 'Trôi sang trái', dx=-45, dy=0)
V3('driftkb', 'len', 'Trôi lên', dx=0, dy=45)
V3('driftkb', 'xuong', 'Trôi xuống', dx=0, dy=-45)
V3('driftkb', 'zoom', 'Phóng chậm vào', dx=0, zoom=45)
V3('driftkb', 'cheo', 'Trôi chéo', dx=30, dy=30)
V3('driftkb', 'nhanh', 'Trôi nhanh', speed=8)

F3('jitterlow', 'Giật khung hình', '🎞️', [P('fps', 'Khung / giây', 2, 30, 8), P('amount', 'Độ lệch', 0, 100, 35), P('twist', 'Xoay giật', 0, 100, 20)], MIRR + ROT + '''
vec4 effect(vec2 uv){ float t = floor(u_time * fps); vec2 off = (vec2(rand(vec2(t, 1.0)), rand(vec2(t, 2.0))) - 0.5) * amount * 0.0006; float r = (rand(vec2(t, 3.0)) - 0.5) * twist * 0.0025;
  return tex(mirr(rot((uv - 0.5) / 1.03, r) + 0.5 + off)); }''', cat='Chuyển động')
V3('jitterlow', 'cham', 'Giật khung chậm', fps=4)
V3('jitterlow', 'nhanh', 'Giật khung nhanh', fps=20)
V3('jitterlow', 'manh', 'Giật khung mạnh', amount=85, twist=60)
V3('jitterlow', 'stop', 'Stop-motion', fps=6, amount=20, twist=10)

F3('heartbeat', 'Nhịp tim', '❤️', [P('bpm', 'Nhịp/phút', 40, 160, 80), P('amount', 'Biên độ', 0, 100, 40), P('glow', 'Ánh đỏ', 0, 100, 40), C('color', 'Màu ánh', '#ff2d4a')], SCR + '''
vec4 effect(vec2 uv){ float p = fract(u_time * bpm / 60.0); float k = exp(-p * 14.0) + 0.7 * exp(-(p - 0.28) * (p - 0.28) * 500.0); vec2 q = 0.5 + (uv - 0.5) * (1.0 - amount * 0.002 * k); vec4 c = tex(q);
  float v = smoothstep(0.2, 0.9, length((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0))); return vec4(scr(c.rgb, color * v * k * glow * 0.012), c.a); }''', cat='Chuyển động')
V3('heartbeat', 'nhanh', 'Tim đập nhanh', bpm=130)
V3('heartbeat', 'cham', 'Tim đập chậm', bpm=55)
V3('heartbeat', 'xanh', 'Nhịp tim xanh', color='#22eaff')
V3('heartbeat', 'tim', 'Nhịp tim tím', color='#9b5cff')
V3('heartbeat', 'manh', 'Tim đập dữ dội', amount=85, glow=80, bpm=110)

F3('flashzoom', 'Zoom vào + chớp', '🔭', [P('rate', 'Nhịp/giây', 1, 10, 2), P('amount', 'Độ zoom', 0, 100, 45), P('flash', 'Chớp sáng', 0, 100, 60)], '''
vec4 effect(vec2 uv){ float p = fract(u_time * rate * 0.5); vec2 q = 0.5 + (uv - 0.5) / (1.0 + amount * 0.006 * p); vec4 c = tex(q); return vec4(c.rgb + exp(-p * 9.0) * flash * 0.014, c.a); }''', cat='Chuyển động')
V3('flashzoom', 'nhanh', 'Zoom chớp dồn', rate=6)
V3('flashzoom', 'manh', 'Zoom chớp mạnh', amount=95, flash=90)
V3('flashzoom', 'em', 'Zoom vào êm', flash=0, rate=1)

F3('spinzoom', 'Xoay + zoom', '🌀', [P('speed', 'Tốc độ xoay', -20, 20, 3), P('zoom', 'Thu phóng (%)', 100, 300, 150), P('pulse', 'Nhịp zoom (0 = tắt)', 0, 20, 0)], MIRR + ROT + '''
vec4 effect(vec2 uv){ float z = zoom * 0.01 * (1.0 + 0.25 * sin(u_time * pulse) * step(0.5, pulse)); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = rot((uv - 0.5) * asp / z, u_time * speed * 0.2) / asp + 0.5; return tex(mirr(p)); }''', cat='Chuyển động')
V3('spinzoom', 'nguoc', 'Xoay ngược', speed=-4)
V3('spinzoom', 'nhanh', 'Xoay nhanh', speed=14)
V3('spinzoom', 'nhip', 'Xoay + zoom nhịp', pulse=6)
V3('spinzoom', 'cham', 'Xoay chậm', speed=1)

F3('tilt3d', 'Nghiêng phối cảnh 3D', '🧊', [P('tilt', 'Độ nghiêng', 0, 100, 40), P('speed', 'Tốc độ lắc', 0, 20, 2), P('axis', 'Trục (0 dọc, 1 ngang)', 0, 1, 0)], MIRR + '''
vec4 effect(vec2 uv){ vec2 q = axis > 0.5 ? uv.yx : uv; vec2 p = q - 0.5; float k = tilt * 0.008 * sin(u_time * speed); p = p / (1.0 + p.x * k) * 1.08; q = p + 0.5; q = axis > 0.5 ? q.yx : q; return tex(mirr(q)); }''', cat='Chuyển động')
V3('tilt3d', 'ngang', 'Nghiêng 3D ngang', axis=1)
V3('tilt3d', 'manh', 'Nghiêng 3D mạnh', tilt=85)
V3('tilt3d', 'cham', 'Nghiêng 3D chậm', speed=1)
V3('tilt3d', 'nhanh', 'Nghiêng 3D nhanh', speed=9)

F3('rgbshake', 'Rung tách màu', '📶', [P('amount', 'Biên độ', 0, 100, 40), P('speed', 'Tốc độ', 1, 40, 16), P('split', 'Tách màu', 0, 100, 50)], '''
vec4 effect(vec2 uv){ float t = u_time * speed; vec2 off = vec2(sin(t * 6.3) + 0.5 * sin(t * 11.7), cos(t * 5.1) + 0.5 * sin(t * 9.3)) * amount * 0.0004; float sp = split * 0.00045;
  vec2 q = uv + off; return vec4(tex(q + vec2(sp, 0.0)).r, tex(q).g, tex(q - vec2(sp, 0.0)).b, 1.0); }''', cat='Chuyển động')
V3('rgbshake', 'nhe', 'Rung RGB nhẹ', amount=15, split=30)
V3('rgbshake', 'manh', 'Rung RGB mạnh', amount=85, split=90)
V3('rgbshake', 'cham', 'Rung RGB chậm', speed=5)

# ================= GLITCH =================
pk4 = Pack('Glitch')
F4, V4 = pk4.fam, pk4.var
F4('glslice', 'Lỗi lát ngang', '📟', [P('bands', 'Số lát', 4, 80, 24), P('amount', 'Độ lệch', 0, 100, 45), P('rate', 'Tần suất', 1, 30, 10), P('rgbsp', 'Tách màu', 0, 100, 50)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * rate); float id = floor(uv.y * bands); float h = rand(vec2(id, t)); float on = step(0.72, rand(vec2(id * 1.7, t + 5.0)));
  float sh = (h - 0.5) * amount * 0.006 * on; float sp = rgbsp * 0.00035 * on; return vec4(tex(vec2(uv.x + sh + sp, uv.y)).r, tex(vec2(uv.x + sh, uv.y)).g, tex(vec2(uv.x + sh - sp, uv.y)).b, 1.0); }''')
V4('glslice', 'min', 'Lỗi lát mịn', bands=70, amount=25)
V4('glslice', 'to', 'Lỗi lát to', bands=6, amount=80)
V4('glslice', 'giat', 'Lỗi lát giật mạnh', rate=26, amount=70)
V4('glslice', 'rgb', 'Lỗi lát tách màu', rgbsp=100)
V4('glslice', 'nhe', 'Lỗi lát nhẹ', amount=18, rgbsp=20)
V4('glslice', 'cham', 'Lỗi lát chậm', rate=3)

F4('rgbdir', 'Tách màu theo hướng', '🌈', [P('angle', 'Hướng', 0, 360, 0), P('amount', 'Độ lệch', 0, 100, 40), P('pulse', 'Nhịp (0 = tĩnh)', 0, 20, 0), P('wig', 'Rung ngẫu nhiên', 0, 100, 0)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * amount * 0.0006 * (1.0 + 0.6 * sin(u_time * pulse) * step(0.5, pulse));
  o += (vec2(rand(vec2(floor(u_time * 20.0), 1.0)), rand(vec2(floor(u_time * 20.0), 2.0))) - 0.5) * wig * 0.0006; vec4 c = tex(uv); return vec4(tex(uv + o).r, c.g, tex(uv - o).b, c.a); }''')
for a, n in ((0, 'ngang'), (90, 'dọc'), (45, 'chéo'), (135, 'chéo ngược')):
    V4('rgbdir', f'a{a}', f'Tách màu {n}', angle=a)
V4('rgbdir', 'manh', 'Tách màu mạnh', amount=95)
V4('rgbdir', 'nhe', 'Tách màu nhẹ', amount=12)
V4('rgbdir', 'nhip', 'Tách màu theo nhịp', pulse=10, amount=60)
V4('rgbdir', 'rung', 'Tách màu rung', wig=90, amount=50)
V4('rgbdir', 'ao', 'Tách màu ảo giác', amount=70, pulse=3, wig=30)

F4('blockshift', 'Lỗi khối lệch', '🧱', [P('grid', 'Số ô', 4, 60, 16), P('amount', 'Độ lệch', 0, 100, 40), P('rate', 'Tần suất', 1, 30, 10), P('chance', 'Xác suất ô lỗi', 0, 100, 25)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * rate); vec2 g = vec2(grid * u_res.x / u_res.y, grid); vec2 id = floor(uv * g); float on = step(1.0 - chance * 0.01, rand(id + t));
  vec2 o = (vec2(rand(id + t * 1.7), rand(id.yx + t * 2.3)) - 0.5) * amount * 0.006 * on; return tex(uv + o); }''')
V4('blockshift', 'min', 'Lỗi khối nhỏ', grid=50, chance=18)
V4('blockshift', 'to', 'Lỗi khối lớn', grid=6, chance=30)
V4('blockshift', 'day', 'Lỗi khối dày đặc', chance=70)
V4('blockshift', 'giat', 'Lỗi khối giật nhanh', rate=26)
V4('blockshift', 'nhe', 'Lỗi khối nhẹ', amount=15, chance=12)

F4('scantear', 'Xé dòng quét', '📺', [P('speed', 'Tốc độ cuộn', 0, 20, 3), P('amount', 'Độ xé', 0, 100, 50), P('bands', 'Số vệt', 1, 10, 3), P('grain', 'Nhiễu', 0, 100, 30)], '''
vec4 effect(vec2 uv){ float k = 0.0; for (int i = 0; i < 10; i++) { if (float(i) >= bands) break; float y0 = fract(u_time * speed * 0.08 + float(i) / bands); k += smoothstep(0.07, 0.0, abs(uv.y - y0)); }
  k = clamp(k, 0.0, 1.0); vec2 q = uv; q.x += (rand(vec2(floor(uv.y * 200.0), floor(u_time * 30.0))) - 0.5) * amount * 0.004 * k + sin(uv.y * 90.0 + u_time * 40.0) * 0.003 * k * amount * 0.02;
  vec4 c = tex(q); c.rgb += k * grain * 0.004 * (rand(uv * u_res + u_time) - 0.2); return c; }''')
V4('scantear', 'nhieu', 'Xé dòng nhiễu', bands=7, grain=80)
V4('scantear', 'nhanh', 'Xé dòng cuộn nhanh', speed=14)
V4('scantear', 'manh', 'Xé dòng mạnh', amount=95)
V4('scantear', 'mot', 'Xé một vệt', bands=1)
V4('scantear', 'cham', 'Xé dòng chậm', speed=1)

F4('statictv', 'Nhiễu tuyết màu', '❄️', [P('amount', 'Mức', 0, 100, 35), P('gs', 'Hạt nhiễu', 1, 8, 2), P('lines', 'Vạch quét', 0, 100, 30), P('chroma', 'Nhiễu màu', 0, 100, 40)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * 24.0); vec2 id = floor(uv * u_res / gs) + t; float n = rand(id); vec3 col = mix(vec3(n), vec3(rand(id + 1.1), rand(id + 2.2), rand(id + 3.3)), chroma * 0.01);
  float l = 1.0 - lines * 0.004 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.2)); return vec4(mix(c.rgb, col, amount * 0.01) * l, c.a); }''')
V4('statictv', 'trang', 'Nhiễu tuyết trắng đen', chroma=0)
V4('statictv', 'mau', 'Nhiễu tuyết màu rực', chroma=100)
V4('statictv', 'nhe', 'Nhiễu tuyết nhẹ', amount=12)
V4('statictv', 'day', 'Nhiễu tuyết dày', amount=70, gs=4)
V4('statictv', 'min', 'Nhiễu hạt mịn', gs=1, amount=22)

F4('pixelsmear', 'Kéo vệt sáng (pixel sort)', '🖌️', [P('angle', 'Hướng', 0, 360, 90), P('len', 'Độ dài', 0, 100, 40), P('thr', 'Ngưỡng sáng', 0, 100, 45)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * len * 0.0016; vec4 c = tex(uv); vec3 best = c.rgb; float bl = luma(c.rgb);
  for (int i = 1; i < 16; i++) { vec3 s = tex(uv - o * float(i) / 15.0).rgb; float l = luma(s); if (l > thr * 0.01 && l > bl) { best = s; bl = l; } } return vec4(best, c.a); }''')
V4('pixelsmear', 'ngang', 'Kéo vệt ngang', angle=0)
V4('pixelsmear', 'xuong', 'Kéo vệt xuống', angle=270)
V4('pixelsmear', 'dai', 'Kéo vệt dài', len=95, thr=35)
V4('pixelsmear', 'thap', 'Kéo vệt vùng tối', thr=15)
V4('pixelsmear', 'cheo', 'Kéo vệt chéo', angle=45)

F4('datamoshc', 'Vỡ khối (datamosh)', '🧩', [P('grid', 'Số ô', 4, 40, 12), P('hold', 'Tỉ lệ ô lỗi', 0, 100, 40), P('rate', 'Tần suất', 1, 20, 6), P('dist', 'Độ trôi', 0, 100, 40)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * rate * 0.3); float t2 = floor(u_time * rate); vec2 g = vec2(grid * u_res.x / u_res.y, grid); vec2 id = floor(uv * g); float on = step(1.0 - hold * 0.01, rand(id + t));
  vec2 o = (vec2(rand(id + t * 1.9), rand(id.yx + 3.0 + t)) - 0.5) * dist * 0.004 * on * (0.5 + rand(id + t2)); return tex(uv + o); }''')
V4('datamoshc', 'nhieu', 'Vỡ khối dày', hold=75)
V4('datamoshc', 'min', 'Vỡ khối nhỏ', grid=36)
V4('datamoshc', 'troi', 'Vỡ khối trôi xa', dist=95)
V4('datamoshc', 'cham', 'Vỡ khối chậm', rate=2)

F4('vhsbleed', 'VHS lem màu', '📼', [P('amount', 'Mức', 0, 100, 50), P('bleed', 'Lem màu', 0, 100, 50), P('grain', 'Nhiễu', 0, 100, 35), C('color', 'Ám màu', '#ff5fb0')], '''
vec4 effect(vec2 uv){ float t = floor(u_time * 30.0); float b = bleed * 0.00045; vec3 c = vec3(tex(uv + vec2(b, 0.0)).r, tex(uv).g, tex(uv - vec2(b, 0.0)).b);
  float jit = (rand(vec2(floor(uv.y * 240.0), t)) - 0.5) * amount * 0.0004; c.r = tex(uv + vec2(jit + b, 0.0)).r; c.b = tex(uv + vec2(jit - b, 0.0)).b;
  c += (rand(uv * u_res + t) - 0.5) * grain * 0.003; c = mix(c, c * (0.85 + 0.3 * color), amount * 0.004); c *= 1.0 - 0.18 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.5)); return vec4(c, 1.0); }''', cat='Retro')
for ck in ('hong', 'cyan', 'vang', 'tim', 'do', 'lam'):
    n, c = PALD[ck]
    V4('vhsbleed', ck, f'VHS ám {n.lower()}', color=c)
V4('vhsbleed', 'nang', 'VHS lem nặng', bleed=95, grain=70)

F4('speckle', 'Hạt số rơi vãi', '🔶', [P('density', 'Mật độ', 1, 100, 18), P('gs', 'Cỡ hạt', 1, 10, 3), P('speed', 'Tốc độ nhấp', 1, 30, 12), P('sat', 'Độ rực', 0, 100, 80)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * speed); vec2 id = floor(uv * u_res / (gs * 4.0)); float on = step(1.0 - density * 0.004, rand(id + t));
  vec3 col = hsv2rgb(vec3(rand(id + t * 3.1), sat * 0.01, 1.0)); return vec4(mix(c.rgb, col, on * 0.9), c.a); }''')
V4('speckle', 'day', 'Hạt số dày', density=70)
V4('speckle', 'li', 'Hạt số li ti', gs=1, density=40)
V4('speckle', 'to', 'Hạt số to', gs=9, density=12)
V4('speckle', 'trang', 'Hạt số trắng', sat=0)

F4('chswap', 'Đảo kênh màu', '🔀', [P('rate', 'Tần suất', 1, 20, 4), P('amount', 'Xác suất', 0, 100, 50), P('part', 'Phạm vi (%)', 5, 100, 100)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * rate); float on = step(1.0 - amount * 0.01, rand(vec2(t, 1.0))) * step(uv.y, part * 0.01); float m = floor(rand(vec2(t, 2.0)) * 5.0);
  vec3 s = m < 1.0 ? c.gbr : m < 2.0 ? c.brg : m < 3.0 ? c.grb : m < 4.0 ? c.rbg : c.bgr; return vec4(mix(c.rgb, s, on), c.a); }''')
V4('chswap', 'luon', 'Đảo kênh liên tục', amount=100, rate=3)
V4('chswap', 'nhanh', 'Đảo kênh nhanh', rate=16)
V4('chswap', 'nua', 'Đảo kênh nửa dưới', part=50)
V4('chswap', 'hiem', 'Đảo kênh thỉnh thoảng', amount=20)

F4('crtflick', 'Nhấp nháy CRT', '🖥️', [P('amount', 'Mức', 0, 100, 40), P('rate', 'Tần số', 1, 30, 12), P('roll', 'Vạch sáng cuộn', 0, 100, 25)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float f = 1.0 - amount * 0.004 * (0.5 + 0.5 * sin(u_time * rate * 6.28 + uv.y * 10.0)); float s = 1.0 - amount * 0.003 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.8));
  float bar = smoothstep(0.1, 0.0, abs(uv.y - fract(u_time * 0.1))) * roll * 0.002; return vec4(c.rgb * f * s + bar, c.a); }''', cat='Retro')
V4('crtflick', 'manh', 'CRT nhấp nháy mạnh', amount=85, rate=22)
V4('crtflick', 'nhe', 'CRT nhấp nháy nhẹ', amount=18)
V4('crtflick', 'vach', 'CRT vạch sáng cuộn', roll=90)

FX = {}
for p in (pk, pk2, pk3, pk4):
    FX.update(p.out())
PACKS = {'blur': pk, 'warp': pk2, 'cam': pk3, 'glitch': pk4}
