# Kho 1.9 – nhóm D: phủ màu & hoạ tiết, ánh sáng 2, chia màn & bóng (gia đình GLSL + hàng trăm biến thể)
from fxd_lib import *
from fx_d1 import SHAPE_GLSL
import itertools

ASP = 'vec2(u_res.x / u_res.y, 1.0)'

# ======================= GÓI 1: PHỦ MÀU & HOẠ TIẾT =======================
pk1 = Pack('Phủ màu & Hoạ tiết')
F, V = pk1.fam, pk1.var

F('gradov', 'Phủ gradient', '🌈', [P('angle', 'Hướng', 0, 360, 45), P('amount', 'Mức', 0, 100, 45), P('mode', 'Kiểu (0 thường, 1 nhân, 2 screen, 3 overlay)', 0, 3, 2), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#1fa2ff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); float t = clamp(dot(uv - 0.5, vec2(cos(a), sin(a))) * 0.9 + 0.5, 0.0, 1.0);
  vec3 g = mix(color, color2, t); float m = amount * 0.01; vec3 r;
  if (mode < 0.5) r = mix(c.rgb, g, m);
  else if (mode < 1.5) r = mix(c.rgb, c.rgb * g * 1.6, m);
  else if (mode < 2.5) r = mix(c.rgb, scr(c.rgb, g), m);
  else r = mix(c.rgb, mix(2.0 * c.rgb * g, 1.0 - 2.0 * (1.0 - c.rgb) * (1.0 - g), step(vec3(0.5), c.rgb)), m);
  return vec4(r, c.a); }''')
for (a, b) in itertools.combinations([k for k, _, _ in PAL], 2):
    na, ca = PALD[a]; nb, cb = PALD[b]
    V('gradov', f'{a}_{b}', f'Gradient {na} → {nb}', color=ca, color2=cb)
for i, (a, b) in enumerate([('hong', 'lam'), ('cam', 'tim'), ('vang', 'hong'), ('cyan', 'tim'), ('do', 'vang'), ('la', 'cyan')]):
    na, ca = PALD[a]; nb, cb = PALD[b]
    for ang, an in ((0, 'ngang'), (90, 'dọc lên'), (180, 'ngang đảo'), (270, 'dọc xuống')):
        V('gradov', f'h{i}_{ang}', f'Gradient {na}–{nb} {an}', angle=ang, color=ca, color2=cb)
    V('gradov', f'n{i}', f'Phủ nhân {na}–{nb}', mode=1, amount=70, color=ca, color2=cb)
    V('gradov', f'o{i}', f'Phủ overlay {na}–{nb}', mode=3, amount=60, color=ca, color2=cb)
    V('gradov', f'm{i}', f'Phủ đậm {na}–{nb}', mode=0, amount=40, color=ca, color2=cb)

F('stripov', 'Sọc màu', '〰️', [P('angle', 'Hướng', 0, 180, 45), P('width', 'Độ dày', 1, 100, 30), P('amount', 'Mức', 0, 100, 40), P('speed', 'Trôi', 0, 20, 0), C('color', 'Màu', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 p = uv * vec2(u_res.x / u_res.y, 1.0);
  float s = dot(p, vec2(cos(a), sin(a))) * (60.0 / (5.0 + width * 0.9)) + u_time * speed * 0.3; float f = fract(s);
  float m = smoothstep(0.0, 0.04, f) * smoothstep(0.5, 0.46, f); return vec4(mix(c.rgb, color, m * amount * 0.01), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    for ang, an in ((0, 'dọc'), (45, 'chéo'), (90, 'ngang'), (135, 'chéo ngược')):
        V('stripov', f'{ck[0]}{ang}', f'Sọc {an} {n.lower()}', angle=ang, color=c)
    V('stripov', f'{ck[0]}tr', f'Sọc trôi {n.lower()}', speed=5, color=c)
    V('stripov', f'{ck[0]}mn', f'Sọc mảnh {n.lower()}', width=8, amount=30, color=c)

F('dotov', 'Chấm bi', '⚪', [P('size', 'Cỡ ô', 1, 100, 40), P('amount', 'Mức', 0, 100, 40), P('speed', 'Trôi', 0, 20, 0), C('color', 'Màu', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 q = uv * vec2(u_res.x / u_res.y, 1.0) * (60.0 / (4.0 + size * 0.6)); q.y += u_time * speed * 0.1;
  vec2 f = fract(q) - 0.5; float m = smoothstep(0.32, 0.28, length(f)); return vec4(mix(c.rgb, color, m * amount * 0.01), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('dotov', f'{ck[0]}n', f'Chấm bi nhỏ {n.lower()}', size=14, color=c)
    V('dotov', f'{ck[0]}v', f'Chấm bi {n.lower()}', color=c)
    V('dotov', f'{ck[0]}l', f'Chấm bi to {n.lower()}', size=80, color=c)
    V('dotov', f'{ck[0]}t', f'Chấm bi trôi {n.lower()}', speed=6, color=c)

F('gridov', 'Lưới kẻ', '▦', [P('size', 'Cỡ ô', 1, 100, 40), P('thick', 'Độ dày nét', 1, 100, 20), P('amount', 'Mức', 0, 100, 45), P('speed', 'Trôi', 0, 20, 0), C('color', 'Màu', '#22eaff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 q = uv * vec2(u_res.x / u_res.y, 1.0) * (40.0 / (3.0 + size * 0.4)); q += vec2(u_time * speed * 0.05, u_time * speed * 0.03);
  vec2 f = abs(fract(q) - 0.5); float w = 0.5 - (0.01 + thick * 0.0015); float m = max(smoothstep(w, w + 0.02, f.x), smoothstep(w, w + 0.02, f.y));
  return vec4(mix(c.rgb, color, m * amount * 0.01), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('gridov', f'{ck[0]}m', f'Lưới mảnh {n.lower()}', thick=6, color=c)
    V('gridov', f'{ck[0]}d', f'Lưới dày {n.lower()}', thick=60, size=60, color=c)
    V('gridov', f'{ck[0]}t', f'Lưới trôi {n.lower()}', speed=6, color=c)

F('orbglow', 'Mặt trời / Trăng / Quầng sáng', '🌙', [P('ox', 'Vị trí X', 0, 100, 75), P('oy', 'Vị trí Y', 0, 100, 80), P('size', 'Cỡ', 5, 100, 40), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#ffc94a')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = (uv - vec2(ox, oy) * 0.01) * vec2(u_res.x / u_res.y, 1.0); float r = length(d); float R = 0.01 + size * 0.0035;
  float core = smoothstep(R, R * 0.6, r); float glow = exp(-r / (R * 3.0)) * (0.85 + 0.15 * sin(u_time * 1.5));
  vec3 g = color * glow * amount * 0.012 + vec3(1.0) * core * 0.9 * amount * 0.01; return vec4(scr(c.rgb, g), c.a); }''', cat='Ánh sáng')
_POS = [('tl', 'góc trên trái', 14, 84), ('tr', 'góc trên phải', 86, 84), ('bl', 'góc dưới trái', 14, 16), ('br', 'góc dưới phải', 86, 16), ('tc', 'giữa phía trên', 50, 86), ('ct', 'giữa khung', 50, 50)]
for ck in PAL:
    n, c = PALD[ck[0]]
    for k, pn, x, y in _POS:
        V('orbglow', f'{ck[0]}{k}', f'Quầng {n.lower()} {pn}', ox=x, oy=y, color=c)
for k, pn, x, y in _POS[:4]:
    V('orbglow', f'sun{k}', f'Mặt trời {pn}', ox=x, oy=y, color='#ffb23a', size=60, amount=85)
    V('orbglow', f'moon{k}', f'Trăng {pn}', ox=x, oy=y, color='#dfe9ff', size=36, amount=75)
V('orbglow', 'lan', 'Mặt trời lặn', ox=50, oy=22, color='#ff6a2a', size=90, amount=90)
V('orbglow', 'bd', 'Trăng tròn đêm', ox=70, oy=78, color='#e8f0ff', size=55, amount=80)

F('edgelight', 'Ánh sáng viền / góc', '💡', [P('side', 'Cạnh (0 tất cả,1 trên,2 dưới,3 trái,4 phải,5-8 góc)', 0, 8, 0), P('width', 'Độ lan', 1, 100, 40), P('amount', 'Độ sáng', 0, 100, 60), P('pulse', 'Nhịp', 0, 20, 2), C('color', 'Màu', '#ff5fb0')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; float dT = 1.0 - uv.y, dB = uv.y, dL = uv.x * asp * 0.56, dR = (1.0 - uv.x) * asp * 0.56; float d;
  if (side < 0.5) d = min(min(dT, dB), min(dL, dR)); else if (side < 1.5) d = dT; else if (side < 2.5) d = dB; else if (side < 3.5) d = dL; else if (side < 4.5) d = dR;
  else if (side < 5.5) d = length(vec2(dL, dT)) * 0.8; else if (side < 6.5) d = length(vec2(dR, dT)) * 0.8; else if (side < 7.5) d = length(vec2(dL, dB)) * 0.8; else d = length(vec2(dR, dB)) * 0.8;
  float glow = exp(-d / (0.02 + width * 0.003)) * (0.78 + 0.22 * sin(u_time * pulse)); return vec4(scr(c.rgb, color * glow * amount * 0.03), c.a); }''', cat='Ánh sáng')
_SIDE = ['viền', 'cạnh trên', 'cạnh dưới', 'cạnh trái', 'cạnh phải', 'góc trên trái', 'góc trên phải', 'góc dưới trái', 'góc dưới phải']
for ck in PAL:
    n, c = PALD[ck[0]]
    for s, sn in enumerate(_SIDE):
        V('edgelight', f'{ck[0]}{s}', f'Sáng {sn} {n.lower()}', side=s, color=c)

F('prism', 'Lăng kính cầu vồng', '🔺', [P('angle', 'Hướng', 0, 360, 0), P('spread', 'Độ toả', 1, 100, 40), P('amount', 'Mức', 0, 100, 70)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * spread * 0.0006; vec3 s = vec3(0.0), ws = vec3(0.0);
  for (int i = 0; i < 7; i++) { float t = float(i) / 6.0; vec3 w = hsv2rgb(vec3(t * 0.8, 0.9, 1.0)); s += tex(uv + o * (t - 0.5)).rgb * w; ws += w; }
  return vec4(mix(c.rgb, s / ws, amount * 0.01), c.a); }''', cat='Màu sắc')
for ang in range(0, 360, 45):
    V('prism', f'a{ang}', f'Lăng kính {ang}°', angle=ang)
    V('prism', f'm{ang}', f'Lăng kính mạnh {ang}°', angle=ang, spread=90)
    V('prism', f'n{ang}', f'Lăng kính nhẹ {ang}°', angle=ang, spread=15, amount=55)

# ======================= GÓI 2: ÁNH SÁNG & ỐNG KÍNH 2 =======================
pk2 = Pack('Ánh sáng')
F, V = pk2.fam, pk2.var

F('lensflare', 'Chói ống kính hạt sáng', '✴️', [P('ox', 'Nguồn X', 0, 100, 15), P('oy', 'Nguồn Y', 0, 100, 85), P('size', 'Độ lan', 1, 100, 45), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#ffc94a')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 L = vec2(ox, oy) * 0.01; vec2 dir = vec2(0.5) - L; float dl = length((uv - L) * asp);
  vec3 g = color * exp(-dl * (10.0 - size * 0.07)) * 1.2 + vec3(1.0) * exp(-dl * 40.0) * 0.8;
  for (int i = 1; i < 5; i++) { float fi = float(i); vec2 P = L + dir * fi * 0.55; float d = length((uv - P) * asp); float r = 0.03 + 0.025 * fi;
    g += mix(color, vec3(1.0), 0.3) * smoothstep(r, r * 0.6, d) * 0.25 / fi + color * smoothstep(0.012, 0.0, abs(d - r)) * 0.3; }
  return vec4(scr(c.rgb, g * amount * 0.024), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    for k, pn, x, y in _POS[:4] + [_POS[4]]:
        V('lensflare', f'{ck[0]}{k}', f'Chói {n.lower()} {pn}', ox=x, oy=y, color=c)

SHP = ['tròn', 'tim', 'sao', 'thoi', 'tuyết', 'vòng', 'cánh hoa', 'chữ nhật']
SHI = ['⚪', '💗', '⭐', '🔷', '❄️', '⭕', '🌸', '▬']
F('bokehshape', 'Bokeh hình lơ lửng', '🫧', [P('shape', 'Hình (0-7)', 0, 7, 1), P('density', 'Mật độ', 5, 100, 35), P('size', 'Cỡ', 10, 100, 60), P('speed', 'Tốc độ', 0, 20, 3), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#ffffff')], SHAPE_GLSL + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 col = c.rgb;
  for (int i = 0; i < 3; i++) { float fi = float(i); float g = (2.5 + fi * 1.6) * (1.8 - size * 0.014); vec2 q = uv * asp * g; q += vec2(sin(u_time * 0.1 * speed + fi) * 0.5, u_time * speed * 0.03 * (1.0 + fi)); q.x += fi * 9.1;
    vec2 id = floor(q); vec2 f = fract(q) - 0.5; float on = step(1.0 - density * 0.01, rand(id * 1.3 + fi)); float r = 0.3 + 0.15 * rand(id * 2.7);
    float ang = rand(id * 2.1) * 6.2832 + u_time * 0.2 * (rand(id * 3.3) - 0.5); vec2 p = rr(ang) * (f / r); float d = shp(p, shape);
    float a = smoothstep(0.35, -0.2, d) * on * (0.3 + 0.2 * sin(u_time * (0.6 + rand(id)) + rand(id) * 20.0)); vec3 cc = mix(color, color2, step(0.5, rand(id * 4.7)));
    col = col + cc * a * 0.85; }
  return vec4(col, c.a); }''')
for s in range(8):
    for ck in PAL6 + ['do', 'cam', 'la', 'ngoc', 'mag', 'kim']:
        n, c = PALD[ck]
        V('bokehshape', f'{s}{ck}', f'Bokeh {SHP[s]} {n.lower()}', icon=SHI[s], shape=s, color=c, color2='#ffffff')

F('beams', 'Chùm đèn sân khấu', '🔦', [P('count', 'Số chùm', 1, 8, 3), P('spread', 'Độ loe', 5, 100, 40), P('amount', 'Độ sáng', 0, 100, 60), P('speed', 'Tốc độ quét', 0, 20, 4), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = uv * asp; vec3 g = vec3(0.0);
  for (int i = 0; i < 8; i++) { float fi = float(i); if (fi >= count) break; vec2 o = vec2((fi + 0.5) / count * asp.x, 1.05); float a = sin(u_time * speed * 0.2 + fi * 1.7) * 0.5;
    vec2 dir = vec2(sin(a), -cos(a)); vec2 v = p - o; float along = dot(v, dir); float dist = abs(v.x * dir.y * -1.0 + v.y * dir.x);
    float wid = 0.01 + max(along, 0.0) * spread * 0.004; float I = exp(-(dist * dist) / (wid * wid)) * step(0.0, along) * (1.0 - clamp(along * 0.6, 0.0, 0.9)); g += mix(color, color2, mod(fi, 2.0)) * I; }
  return vec4(scr(c.rgb, g * amount * 0.018), c.a); }''', cat='Ánh sáng')
for ck in PAL:
    n, c = PALD[ck[0]]
    for cn, k in ((1, 'm'), (3, 'b'), (5, 'n')):
        V('beams', f'{ck[0]}{k}', f'Đèn sân khấu {cn} chùm {n.lower()}', count=cn, color=c, color2=c)
for a, b in (('hong', 'cyan'), ('do', 'vang'), ('tim', 'la'), ('lam', 'cam'), ('mag', 'vang'), ('cyan', 'tim')):
    V('beams', f'{a}{b}', f'Đèn sân khấu {PALD[a][0].lower()} – {PALD[b][0].lower()}', count=4, color=PALD[a][1], color2=PALD[b][1])

F('rays', 'Tia sáng xoay', '☀️', [P('ox', 'Tâm X', 0, 100, 50), P('oy', 'Tâm Y', 0, 100, 90), P('rays', 'Số tia', 3, 24, 10), P('speed', 'Tốc độ xoay', 0, 20, 3), C('color', 'Màu', '#ffd60a')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = (uv - vec2(ox, oy) * 0.01) * vec2(u_res.x / u_res.y, 1.0); float a = atan(d.y, d.x) + u_time * speed * 0.1; float r = length(d);
  float s = 0.5 + 0.5 * cos(a * floor(rays)); s = smoothstep(0.55, 1.0, s); float fall = exp(-r * 1.8); return vec4(scr(c.rgb, color * s * fall * 0.7), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('rays', f'{ck[0]}t', f'Tia sáng {n.lower()} từ trên', color=c)
    V('rays', f'{ck[0]}c', f'Tia sáng xoay {n.lower()} giữa', oy=50, rays=14, speed=6, color=c)
    V('rays', f'{ck[0]}g', f'Tia sáng {n.lower()} góc phải', ox=92, oy=92, rays=8, color=c)
    V('rays', f'{ck[0]}d', f'Nan hoa {n.lower()}', oy=50, rays=22, speed=2, color=c)

F('pulsering', 'Sóng vòng toả', '📡', [P('ox', 'Tâm X', 0, 100, 50), P('oy', 'Tâm Y', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 5), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float r = length((uv - vec2(ox, oy) * 0.01) * vec2(u_res.x / u_res.y, 1.0)); vec3 g = vec3(0.0);
  for (int i = 0; i < 3; i++) { float t = fract(u_time * speed * 0.05 + float(i) / 3.0); float R = t * 0.9; float w = 0.0075;
    g += color * (smoothstep(w, 0.0, abs(r - R)) + exp(-abs(r - R) * 18.0) * 0.4) * (1.0 - t); }
  return vec4(scr(c.rgb, g * amount * 0.012), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('pulsering', f'{ck[0]}c', f'Sóng vòng {n.lower()} giữa', color=c)
    V('pulsering', f'{ck[0]}t', f'Sóng vòng {n.lower()} trái trên', ox=15, oy=80, color=c)
    V('pulsering', f'{ck[0]}p', f'Sóng vòng {n.lower()} phải dưới', ox=85, oy=20, speed=9, color=c)

F('hologram', 'Hologram', '🔮', [P('amount', 'Mức', 0, 100, 55), P('lines', 'Mật độ vạch', 10, 100, 50), P('jitter', 'Rung ngang', 0, 100, 30), C('color', 'Màu', '#22eaff')], '''
vec4 effect(vec2 uv){ float j = (rand(vec2(floor(uv.y * 40.0), floor(u_time * 8.0))) - 0.5) * jitter * 0.0008 * step(0.9, rand(vec2(floor(u_time * 6.0), floor(uv.y * 20.0))));
  vec2 u2 = uv + vec2(j, 0.0); float o = 0.0012 + amount * 0.00004; vec3 s = vec3(tex(u2 + vec2(o, 0.0)).r, tex(u2).g, tex(u2 - vec2(o, 0.0)).b); float L = luma(s);
  float sl = 0.75 + 0.25 * sin(uv.y * u_res.y * lines * 0.06 + u_time * 4.0); vec3 t = mix(s, color * (0.35 + L * 1.3), amount * 0.01) * sl;
  return vec4(t + color * 0.06 * amount * 0.01, tex(uv).a); }''', cat='Hiệu ứng số')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('hologram', f'{ck[0]}n', f'Hologram {n.lower()} nhẹ', amount=35, color=c)
    V('hologram', f'{ck[0]}m', f'Hologram {n.lower()} mạnh', amount=90, jitter=70, color=c)

F('frosted', 'Kính mờ dải', '🧊', [P('orient', 'Dạng (0 ngang,1 dọc,2 tròn)', 0, 2, 0), P('pos', 'Vị trí', 0, 100, 50), P('band', 'Độ rộng', 5, 100, 40), P('blur', 'Độ mờ', 0, 100, 60), C('color', 'Màu kính', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float d;
  if (orient < 0.5) d = abs(uv.y - pos * 0.01); else if (orient < 1.5) d = abs(uv.x - pos * 0.01) * asp.x * 0.56; else d = length((uv - vec2(0.5, pos * 0.01)) * asp);
  float hw = band * 0.005; float m = 1.0 - smoothstep(hw - 0.01, hw + 0.01, d); float r = 0.002 + blur * 0.0004; vec3 b = vec3(0.0);
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.399; float rr2 = sqrt((float(i) + 0.5) / 12.0) * r; b += tex(uv + vec2(cos(a), sin(a) * asp.x) * rr2).rgb; }
  b /= 12.0; b = mix(b, color, 0.18) + (rand(uv * u_res) - 0.5) * 0.03; return vec4(mix(c.rgb, b, m), c.a); }''', cat='Mờ & Zoom')
for o, on in ((0, 'ngang'), (1, 'dọc'), (2, 'tròn')):
    for p in (25, 50, 75):
        V('frosted', f'w{o}{p}', f'Kính mờ {on} ({p}%)', orient=o, pos=p)
for ck in PAL:
    n, c = PALD[ck[0]]
    V('frosted', f'{ck[0]}h', f'Kính mờ {n.lower()} ngang', color=c)
    V('frosted', f'{ck[0]}v', f'Kính mờ {n.lower()} dọc', orient=1, color=c)

# ======================= GÓI 3: CHIA MÀN, BÓNG & MƯA SỐ =======================
pk3 = Pack('Chia màn & Bóng')
F, V = pk3.fam, pk3.var

F('splitscreen', 'Chia màn hình', '🔳', [P('nx', 'Số cột', 1, 6, 2), P('ny', 'Số hàng', 1, 6, 2), P('flipm', 'Lật (0 không,1 ngang,2 dọc,3 cả hai)', 0, 3, 0), P('seam', 'Đường kẻ', 0, 30, 0), C('color', 'Màu đường kẻ', '#ffffff')], '''
vec4 effect(vec2 uv){ vec2 g = vec2(floor(nx + 0.5), floor(ny + 0.5)); vec2 q = uv * g; vec2 id = floor(q); vec2 f = fract(q);
  bool mx = (flipm > 0.5 && flipm < 1.5) || flipm > 2.5; bool my = flipm > 1.5;
  if (mx) f.x = mix(f.x, 1.0 - f.x, mod(id.x, 2.0)); if (my) f.y = mix(f.y, 1.0 - f.y, mod(id.y, 2.0));
  vec4 c = tex(f); vec2 e = min(q - id, 1.0 - (q - id)) / g; float d = min(e.x * u_res.x / u_res.y, e.y); float w = seam * 0.001;
  float l = (seam > 0.5 ? 1.0 : 0.0) * smoothstep(w, 0.0, d) * step(0.001, d + 1.0); return vec4(mix(c.rgb, color, l), c.a); }''')
for nx, ny in ((2, 1), (1, 2), (2, 2), (3, 1), (1, 3), (3, 3), (4, 1), (1, 4), (4, 4), (5, 5), (6, 6), (3, 2), (2, 3), (4, 2), (2, 4)):
    for fl, fn in ((0, ''), (1, ' lật ngang'), (2, ' lật dọc'), (3, ' lật chéo')):
        if (fl == 1 and nx < 2) or (fl == 2 and ny < 2) or (fl == 3 and (nx < 2 or ny < 2)): continue
        V('splitscreen', f'{nx}x{ny}f{fl}', f'Chia màn {nx}×{ny}{fn}', nx=nx, ny=ny, flipm=fl)
for nx, ny in ((2, 1), (1, 2), (2, 2), (3, 3)):
    for ck in ('trang', 'do'):
        n, c = PALD[ck]
        V('splitscreen', f'{nx}x{ny}k{ck}', f'Chia màn {nx}×{ny} viền {n.lower()}', nx=nx, ny=ny, seam=8, color=c)

F('ghost', 'Bóng lặp', '👥', [P('angle', 'Hướng', 0, 360, 0), P('dist', 'Khoảng cách', 1, 100, 30), P('amount', 'Mức', 0, 100, 60), P('cnt', 'Số bóng', 1, 6, 3), C('color', 'Màu bóng', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * dist * 0.0015; vec3 e = vec3(0.0); float ws = 0.0;
  for (int i = 1; i < 7; i++) { if (float(i) > cnt) break; float w = 1.0 - float(i) / (cnt + 1.0); e += tex(uv - o * float(i)).rgb * w; ws += w; }
  e /= max(ws, 0.001); vec3 t = mix(e, e * color * 1.6, 0.6); return vec4(mix(c.rgb, max(c.rgb, t), amount * 0.01), c.a); }''', cat='Chuyển động')
for ang in range(0, 360, 45):
    for ck in ('trang', 'hong', 'cyan', 'vang'):
        n, c = PALD[ck]
        V('ghost', f'{ck}{ang}', f'Bóng lặp {n.lower()} {ang}°', angle=ang, color=c)
    V('ghost', f'xa{ang}', f'Bóng xa {ang}°', angle=ang, dist=80, cnt=5)

F('dissolvepx', 'Tan thành điểm ảnh', '🧩', [P('size', 'Cỡ ô', 1, 100, 30), P('speed', 'Tốc độ', 0, 20, 4), P('amount', 'Mức', 0, 100, 70), C('color', 'Màu ô', '#000000')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 id = floor(uv * vec2(u_res.x / u_res.y, 1.0) * (120.0 / (2.0 + size * 0.6))); float h = rand(id);
  float th = (0.5 + 0.5 * sin(u_time * speed * 0.5)) * amount * 0.01; float on = step(h, th); float edge = step(h, th + 0.04) - on;
  return vec4(mix(c.rgb, color, on), c.a) + vec4(vec3(edge) * 0.5, 0.0); }''', cat='Nghệ thuật')
for ck in ['trang'] + [k for k, _, _ in PAL]:
    n, c = PALD[ck]
    V('dissolvepx', f'{ck}v', f'Tan điểm ảnh {n.lower()}', color=c)
    V('dissolvepx', f'{ck}l', f'Tan ô to {n.lower()}', size=75, color=c)
V('dissolvepx', 'den', 'Tan điểm ảnh đen', color='#000000')
V('dissolvepx', 'denl', 'Tan ô to đen', size=75, color='#000000')
V('dissolvepx', 'denn', 'Tan điểm ảnh đen nhanh', speed=12, color='#000000')

F('digirain', 'Mưa số', '🟩', [P('density', 'Mật độ', 5, 100, 60), P('speed', 'Tốc độ', 0, 20, 6), P('len', 'Độ dài vệt', 1, 100, 50), C('color', 'Màu', '#2ee86b')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float cols = floor(20.0 + density * 0.8); float x = floor(uv.x * cols); float h = rand(vec2(x, 3.7)); float sp = 0.2 + h * 0.8;
  float y = fract(uv.y + u_time * speed * 0.04 * sp + h * 7.0); float trail = exp(-y * (2.0 + (100.0 - len) * 0.08)); float on = step(0.35, rand(vec2(x, 9.1)));
  float cell = step(0.12, abs(fract(uv.x * cols) - 0.5) * -1.0 + 0.5) * step(0.5, rand(vec2(x, floor(uv.y * u_res.y * 0.1) + floor(u_time * 6.0))));
  vec3 g = color * trail * on * (0.4 + 0.6 * cell); return vec4(scr(c.rgb, g * 0.9), c.a); }''', cat='Hiệu ứng số')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('digirain', f'{ck[0]}t', f'Mưa số {n.lower()} thưa', density=25, color=c)
    V('digirain', f'{ck[0]}d', f'Mưa số {n.lower()} dày', density=90, len=75, color=c)

PACKS = {'look': pk1, 'lens': pk2, 'layout': pk3}
