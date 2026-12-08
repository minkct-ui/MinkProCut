# Kho 1.9 – nhóm A: Neon, Ánh sáng, Màu sắc, Sao & Lấp lánh, Tình yêu, Hạt rơi/bay (gia đình GLSL + biến thể)
from fxd_lib import *

pk = Pack('Neon')
F = pk.fam
V = pk.var

# ============ NEON ============
F('neonframe', 'Khung neon nhịp', '🟪', [P('width', 'Độ dày', 1, 100, 30), P('speed', 'Nhịp', 0, 20, 4), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#ff2bd6')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y;
  float dd = min(min(uv.x, 1.0 - uv.x) * asp, min(uv.y, 1.0 - uv.y)); float w = 0.004 + width * 0.0008;
  float core = smoothstep(w, 0.0, abs(dd - 0.03)); float glow = exp(-abs(dd - 0.03) / (w * 4.0));
  float pulse = 0.72 + 0.28 * sin(u_time * speed);
  return vec4(scr(c.rgb, color * (core * 1.3 + glow * 0.75) * pulse * amount * 0.01), c.a); }''', cat='Neon')
F('neonring', 'Vòng neon', '⭕', [P('size', 'Cỡ vòng', 10, 100, 55), P('speed', 'Nhịp', 0, 20, 4), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(d);
  float R = size * 0.005 * (1.0 + 0.04 * sin(u_time * speed)); float w = 0.006;
  float core = smoothstep(w, 0.0, abs(r - R)); float glow = exp(-abs(r - R) * 22.0);
  return vec4(scr(c.rgb, color * (core * 1.2 + glow * 0.6) * amount * 0.01), c.a); }''', cat='Neon')
F('glowtint', 'Phát sáng màu', '🔆', [P('amount', 'Mức', 0, 100, 60), P('radius', 'Độ lan', 0, 100, 40), P('thr', 'Ngưỡng sáng', 0, 100, 55), C('color', 'Màu', '#ff5fb0')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0); float r = 0.004 + radius * 0.0007; float t = thr * 0.01; float asp = u_res.x / u_res.y;
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec2 o = vec2(cos(a), sin(a) * asp) * r;
    b += max(tex(uv + o).rgb - t, 0.0) + max(tex(uv + o * 2.2).rgb - t, 0.0); }
  b /= 24.0; vec3 g = b * mix(vec3(1.0), color * 1.3, 0.7) * amount * 0.07; return vec4(scr(c.rgb, g), c.a); }''', cat='Neon')
F('neonedgec', 'Viền neon màu', '🔷', [P('strength', 'Độ sáng', 0, 100, 70), P('thick', 'Độ dày nét', 1, 100, 30), P('keep', 'Giữ hình gốc', 0, 100, 25), C('color', 'Màu', '#22eaff')], '''
vec4 effect(vec2 uv){ vec2 px = (0.6 + thick * 0.03) / u_res; float l = luma(tex(uv).rgb);
  float gx = luma(tex(uv + vec2(px.x, 0.0)).rgb) - luma(tex(uv - vec2(px.x, 0.0)).rgb); float gy = luma(tex(uv + vec2(0.0, px.y)).rgb) - luma(tex(uv - vec2(0.0, px.y)).rgb);
  float e = clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0); vec3 base = tex(uv).rgb * keep * 0.01;
  return vec4(base + color * e * strength * 0.02 * (0.6 + 0.4 * sin(u_time * 3.0)) + color * e * e * 0.6, 1.0); }''', cat='Neon')
for ck in PAL8 + ['mag', 'trang']:
    n, c = PALD[ck]
    V('neonframe', ck, f'Khung neon {n.lower()}', color=c)
    V('neonring', ck, f'Vòng neon {n.lower()}', color=c)
    V('glowtint', ck, f'Phát sáng {n.lower()}', color=c)
    V('neonedgec', ck, f'Viền neon {n.lower()}', color=c)
V('neonframe', 'day', 'Khung neon dày', width=80, amount=85)
V('neonframe', 'mong', 'Khung neon mảnh', width=6, amount=90)
V('neonframe', 'nhanh', 'Khung neon nhấp nháy', speed=18)
V('neonring', 'lon', 'Vòng neon lớn', size=95)
V('neonring', 'nho', 'Vòng neon nhỏ', size=22)
V('glowtint', 'manh', 'Phát sáng cực mạnh', amount=100, radius=80, thr=35)
V('glowtint', 'nhe', 'Phát sáng nhẹ', amount=30, radius=25, thr=70)

# ============ ÁNH SÁNG ============
F('lightsweep', 'Dải sáng quét', '🔦', [P('angle', 'Góc', 0, 360, 35), P('width', 'Độ rộng', 2, 60, 16), P('speed', 'Tốc độ', 1, 20, 6), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu', '#ffffff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float t = fract(u_time * speed * 0.06) * 2.0 - 0.5;
  float s = dot((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0), dir) + 0.5; float d = abs(s - t); float k = smoothstep(width * 0.01, 0.0, d); k = k * k * (3.0 - 2.0 * k);
  return vec4(scr(c.rgb, color * k * amount * 0.011 + color * exp(-d * 9.0) * 0.12 * amount * 0.01), c.a); }''', cat='Ánh sáng')
for ck in PAL6 + ['do', 'la']:
    n, c = PALD[ck]
    V('lightsweep', ck, f'Dải sáng {n.lower()}', color=c)
for a, nm in ((0, 'ngang'), (90, 'dọc'), (45, 'chéo /'), (135, 'chéo \\')):
    V('lightsweep', f'a{a}', f'Dải sáng quét {nm}', angle=a)
V('lightsweep', 'day', 'Dải sáng bản rộng', width=45, amount=55)
V('lightsweep', 'tia', 'Tia sáng mảnh', width=3, amount=95, speed=12)

F('colorflash', 'Chớp màu', '⚡', [P('rate', 'Số chớp / giây', 1, 20, 4), P('amount', 'Độ sáng', 0, 100, 60), P('decay', 'Độ tắt dần', 1, 100, 60), C('color', 'Màu', '#ffffff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float f = fract(u_time * rate); float k = exp(-f * (2.0 + decay * 0.12));
  return vec4(scr(c.rgb, color * k * amount * 0.012), c.a); }''', cat='Ánh sáng')
for ck in PAL8 + ['trang', 'mag']:
    n, c = PALD[ck]
    V('colorflash', ck, f'Chớp {n.lower()}', color=c)
V('colorflash', 'cham', 'Chớp chậm', rate=1, decay=25)
V('colorflash', 'nhanh', 'Chớp dồn dập', rate=14, decay=90)
V('colorflash', 'strobe', 'Đèn strobe', rate=10, decay=100, amount=100)

F('colorwash', 'Phủ màu chuyển sắc', '🎨', [P('angle', 'Góc', 0, 360, 45), P('amount', 'Mức', 0, 100, 60), P('speed', 'Tốc độ', 0, 20, 2), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#1fa2ff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float a = radians(angle); float s = dot(uv - 0.5, vec2(cos(a), sin(a))) + 0.5 + 0.25 * sin(u_time * speed * 0.3);
  vec3 g = mix(color, color2, clamp(s, 0.0, 1.0)); vec3 o = scr(c.rgb, g * 0.85); return vec4(mix(c.rgb, o, amount * 0.01), c.a); }''', cat='Màu sắc')
_WASH = [('hoanghon', 'Hoàng hôn', '#ff7a3d', '#ff2bd6'), ('bienxanh', 'Biển xanh', '#14e0c4', '#1fa2ff'), ('keo', 'Kẹo ngọt', '#ff5fb0', '#9b5cff'), ('cucquang', 'Cực quang', '#2ee86b', '#9b5cff'),
         ('lua', 'Lửa', '#ffd60a', '#ff2d4a'), ('bangdem', 'Băng đêm', '#22eaff', '#4b3bff'), ('daohong', 'Đào hồng', '#ffc94a', '#ff5fb0'), ('nhiettroi', 'Nhiệt đới', '#2ee86b', '#ffd60a'),
         ('vaporw', 'Vaporwave', '#ff2bd6', '#22eaff'), ('anhtrang', 'Ánh trăng', '#ffffff', '#5aa0ff'), ('mattroimoc', 'Mặt trời mọc', '#ffd60a', '#ff8a1f'), ('thienha', 'Thiên hà', '#9b5cff', '#1f2dff')]
for k, n, a, b in _WASH:
    V('colorwash', k, f'Phủ {n.lower()}', color=a, color2=b)
    V('colorwash', k + '_d', f'Phủ {n.lower()} (dọc)', color=a, color2=b, angle=90, amount=50)

F('bokehlight', 'Đốm sáng bokeh', '🔵', [P('size', 'Cỡ đốm', 10, 100, 40), P('density', 'Mật độ', 5, 100, 40), P('speed', 'Tốc độ', 0, 20, 3), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu A', '#ffc94a'), C('color2', 'Màu B', '#ff5fb0')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 L = vec3(0.0);
  for (int i = 0; i < 3; i++) { float fi = float(i); float g = (3.0 + fi * 2.2) * (1.7 - size * 0.014); vec2 q = uv * asp * g + vec2(fi * 17.3, u_time * speed * 0.03 * (1.0 + fi * 0.6));
    vec2 id = floor(q); vec2 f = fract(q) - 0.5; float h = rand(id + fi); float on = step(1.0 - density * 0.01, h);
    vec2 jit = (vec2(rand(id * 1.7), rand(id * 2.3)) - 0.5) * 0.4; float r = 0.2 + 0.16 * rand(id * 3.1); float d = length(f - jit);
    float k = smoothstep(r, r * 0.8, d) * 0.55 + smoothstep(r, r * 0.92, d) * smoothstep(r * 0.72, r, d) * 0.6;
    float tw = 0.6 + 0.4 * sin(u_time * (1.0 + h * 3.0) + h * 40.0); L += mix(color, color2, rand(id * 5.3)) * k * on * tw; }
  return vec4(scr(c.rgb, L * amount * 0.012), c.a); }''', cat='Ánh sáng')
for k, n, a, b in (('am', 'ấm', '#ffc94a', '#ff8a1f'), ('lanh', 'lạnh', '#22eaff', '#1fa2ff'), ('hong', 'hồng', '#ff5fb0', '#ffffff'), ('vang', 'vàng kim', '#ffd60a', '#ffc94a'),
                   ('tim', 'tím mộng', '#9b5cff', '#ff2bd6'), ('la', 'xanh lá', '#2ee86b', '#ffd60a'), ('trang', 'trắng', '#ffffff', '#ffffff'), ('cau', 'cầu vồng', '#ff2d4a', '#1fa2ff')):
    V('bokehlight', k, f'Bokeh {n}', color=a, color2=b)
    V('bokehlight', k + '_lon', f'Bokeh {n} (to)', color=a, color2=b, size=80, density=25)
    V('bokehlight', k + '_min', f'Bokeh {n} (li ti)', color=a, color2=b, size=12, density=70)

F('vigcolor', 'Tối góc màu', '🔲', [P('size', 'Cỡ vùng sáng', 10, 100, 55), P('soft', 'Độ mềm', 5, 100, 60), P('amount', 'Mức', 0, 100, 70), C('color', 'Màu', '#000000')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(d) / (size * 0.012 + 0.2);
  float k = smoothstep(1.0 - soft * 0.008, 1.0 + soft * 0.004, r); return vec4(mix(c.rgb, color, k * amount * 0.01), c.a); }''', cat='Ánh sáng')
for ck in ['do', 'cam', 'tim', 'lam', 'hong', 'trang', 'la', 'vang']:
    n, c = PALD[ck]
    V('vigcolor', ck, f'Tối góc {n.lower()}', color=c)
V('vigcolor', 'den', 'Tối góc đen', color='#000000')
V('vigcolor', 'denhep', 'Tối góc đen (hẹp)', color='#000000', size=25, soft=40)
V('vigcolor', 'sang', 'Mờ sáng góc trắng', color='#ffffff', amount=55, size=40)

# ============ MÀU SẮC ============
F('duotone', 'Hai tông màu', '🌗', [P('amount', 'Mức', 0, 100, 100), P('contrast', 'Tương phản', 0, 100, 50), C('color', 'Màu tối', '#2a0a5e'), C('color2', 'Màu sáng', '#ff5fb0')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = luma(c.rgb); l = clamp((l - 0.5) * (0.6 + contrast * 0.02) + 0.5, 0.0, 1.0);
  return vec4(mix(c.rgb, mix(color, color2, l), amount * 0.01), c.a); }''', cat='Màu sắc')
_DUO = [('hongtim', 'Hồng tím', '#2a0a5e', '#ff5fb0'), ('camxanh', 'Cam xanh', '#0a2a5e', '#ff8a1f'), ('vangden', 'Vàng đen', '#120d00', '#ffd60a'), ('xanhhong', 'Xanh hồng', '#00305e', '#ff9ad0'),
        ('luclam', 'Lục lam', '#02302a', '#7dffd0'), ('dotrang', 'Đỏ trắng', '#5e0010', '#ffe9e9'), ('timvang', 'Tím vàng', '#2b0a5e', '#ffe05a'), ('lamvang', 'Lam vàng', '#001a5e', '#ffd60a'),
        ('denkem', 'Đen kem', '#101010', '#ffeccc'), ('hongxanh', 'Hồng xanh ngọc', '#5e0a3a', '#7dffe8'), ('nau', 'Nâu cổ', '#2a1608', '#f1d8a8'), ('bacxanh', 'Bạc xanh', '#10223a', '#d6ecff'),
        ('lamhong', 'Lam hồng', '#0a1a6e', '#ffb0d6'), ('camtim', 'Cam tím', '#3a0a6e', '#ffa040'), ('xanhla', 'Xanh lá', '#06300f', '#b6ff7a'), ('mag', 'Magenta cyan', '#5e005a', '#22eaff'),
        ('do', 'Đỏ đen', '#0a0000', '#ff2d4a'), ('lamnhat', 'Lam nhạt', '#0a2a5e', '#bfe0ff'), ('hongnhat', 'Hồng phấn', '#3a1030', '#ffd0e6'), ('luc', 'Lục bảo', '#001a10', '#4dffa0'),
        ('anhvang', 'Ánh vàng', '#1a0f00', '#ffe9a0'), ('hoangho', 'Hoàng hôn 2', '#2a0a3e', '#ff9a3d'), ('bienkhoi', 'Biển khơi', '#021a3a', '#40e0ff'), ('tobien', 'Tô biên', '#1a1a1a', '#ff5fb0'),
        ('sakura', 'Sakura', '#3a1a30', '#ffc8e0'), ('cyber', 'Cyber', '#10003a', '#00ffd0'), ('retro', 'Retro 80', '#2a003a', '#ff6ad5'), ('galaxy', 'Dải ngân hà', '#05003a', '#c68cff'),
        ('matcha', 'Matcha', '#16260a', '#d6f0a0'), ('lavender', 'Lavender', '#2a1a4a', '#e0d0ff')]
for k, n, a, b in _DUO:
    V('duotone', k, f'Hai tông {n.lower()}', color=a, color2=b)

F('splittone', 'Phân tông bóng/sáng', '🌓', [P('amount', 'Mức', 0, 100, 60), P('bal', 'Cân bằng', 0, 100, 50), C('color', 'Màu vùng tối', '#1f5fff'), C('color2', 'Màu vùng sáng', '#ffa040')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = luma(c.rgb); float w = smoothstep(0.15, 0.85, l + (bal - 50.0) * 0.006);
  vec3 t = mix(color, color2, w) - 0.5; return vec4(clamp(c.rgb + t * amount * 0.012 * (0.4 + 0.6 * (1.0 - abs(l - 0.5) * 1.2)), 0.0, 1.0), c.a); }''', cat='Màu sắc')
_SPLIT = [('tealcam', 'Teal – Cam', '#0e7490', '#fb923c'), ('tim_vang', 'Tím – Vàng', '#6d28d9', '#fcd34d'), ('lam_hong', 'Lam – Hồng', '#2563eb', '#f9a8d4'), ('luc_cam', 'Lục – Cam', '#047857', '#fdba74'),
          ('do_cyan', 'Đỏ – Cyan', '#be123c', '#67e8f9'), ('xanh_vang', 'Xanh – Vàng', '#1e40af', '#fde047'), ('tim_hong', 'Tím – Hồng', '#4c1d95', '#fda4af'), ('ngoc_do', 'Ngọc – Đỏ', '#0f766e', '#fb7185'),
          ('lam_cam2', 'Lam sâu – Cam đào', '#172554', '#fdba74'), ('xam_vang', 'Xám – Vàng', '#374151', '#fbbf24'), ('hong_ngoc', 'Hồng – Ngọc', '#be185d', '#5eead4'), ('tim_cam', 'Tím – Cam', '#581c87', '#fb923c')]
for k, n, a, b in _SPLIT:
    V('splittone', k, f'Phân tông {n}', color=a, color2=b)
    V('splittone', k + '_m', f'Phân tông {n} (mạnh)', color=a, color2=b, amount=100)

F('huecycle', 'Cầu vồng xoay màu', '🌈', [P('speed', 'Tốc độ', 0, 20, 4), P('amount', 'Mức xoay', 0, 100, 100), P('sat', 'Tăng bão hoà', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 h = rgb2hsv(c.rgb); h.x = fract(h.x + u_time * speed * 0.04 * amount * 0.01 + uv.x * 0.0); h.y = clamp(h.y * (1.0 + sat * 0.012), 0.0, 1.0);
  return vec4(hsv2rgb(h), c.a); }''', cat='Màu sắc')
for k, n, s in (('cham', 'chậm', 1), ('vua', 'vừa', 4), ('nhanh', 'nhanh', 10), ('rat', 'cực nhanh', 18)):
    V('huecycle', k, f'Xoay màu {n}', speed=s)
V('huecycle', 'ruc', 'Xoay màu rực rỡ', sat=90, speed=6)

F('colorpop', 'Giữ một màu', '🎯', [P('range', 'Dải màu giữ', 5, 90, 35), P('amount', 'Mức', 0, 100, 100), P('bright', 'Làm sáng màu giữ', 0, 100, 20), C('color', 'Màu giữ lại', '#ff2d4a')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 h = rgb2hsv(c.rgb); float h0 = rgb2hsv(color).x; float dh = abs(h.x - h0); dh = min(dh, 1.0 - dh);
  float k = smoothstep(range / 360.0, range / 720.0, dh) * smoothstep(0.08, 0.22, h.y); vec3 g = vec3(luma(c.rgb)); vec3 kept = c.rgb * (1.0 + bright * 0.01);
  return vec4(mix(c.rgb, mix(g, kept, k), amount * 0.01), c.a); }''', cat='Màu sắc')
for ck in PAL8 + ['mag']:
    n, c = PALD[ck]
    V('colorpop', ck, f'Chỉ giữ màu {n.lower()}', color=c)

# ============ SAO & LẤP LÁNH ============
F('sparkle', 'Lấp lánh sao 4 cánh', '✨', [P('density', 'Mật độ', 5, 100, 35), P('size', 'Cỡ sao', 10, 100, 45), P('speed', 'Tốc độ', 0, 20, 4), P('amount', 'Độ sáng', 0, 100, 80), C('color', 'Màu', '#fff2b0')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 L = vec3(0.0);
  for (int i = 0; i < 3; i++) { float fi = float(i); float g = (6.0 + fi * 4.0) * (1.6 - size * 0.012); vec2 q = uv * asp * g + fi * 31.7; vec2 id = floor(q); vec2 f = fract(q) - 0.5;
    float h = rand(id + fi * 3.0); float on = step(1.0 - density * 0.006, h); vec2 p = f - (vec2(rand(id * 1.7), rand(id * 2.9)) - 0.5) * 0.5;
    float tw = pow(0.5 + 0.5 * sin(u_time * speed * (0.5 + h) + h * 60.0), 4.0); float r = 0.09 + 0.07 * rand(id * 4.1); float d = length(p);
    float core = smoothstep(r, 0.0, d); float rays = smoothstep(r * 0.22, 0.0, abs(p.x)) * smoothstep(r * 3.2, 0.0, abs(p.y)) + smoothstep(r * 0.22, 0.0, abs(p.y)) * smoothstep(r * 3.2, 0.0, abs(p.x));
    L += color * (core + rays * 0.9) * tw * on; }
  return vec4(scr(c.rgb, L * amount * 0.011), c.a); }''', cat='Sao & Lấp lánh')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('sparkle', ck[0], f'Lấp lánh {n.lower()}', color=c)
V('sparkle', 'day', 'Sao lấp lánh dày', density=90, size=30)
V('sparkle', 'thua', 'Sao lấp lánh thưa', density=12, size=70)
V('sparkle', 'bui', 'Bụi sao li ti', density=95, size=10, speed=8)
V('sparkle', 'to', 'Sao to rực rỡ', density=18, size=95, amount=100)

# ============ HẠT RƠI / BAY (tim, sao, tuyết, bong bóng, cánh hoa, lá, confetti…) ============
SHAPE_GLSL = '''
mat2 rr(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float shp(vec2 p, float k){
  if (k < 0.5) return (length(p) - 1.0) * 0.8;
  if (k < 1.5) { vec2 q = vec2(p.x * 1.15, p.y * 1.15 + 0.12); float a = q.x * q.x + q.y * q.y - 1.0; return (a * a * a - q.x * q.x * q.y * q.y * q.y) * 0.35; }
  if (k < 2.5) { float an = atan(p.y, p.x); return (length(p) - mix(0.38, 1.05, pow(abs(cos(2.5 * an)), 2.0))) * 0.8; }
  if (k < 3.5) return (abs(p.x) * 0.8 + abs(p.y) - 1.0) * 0.7;
  if (k < 4.5) { float d = 9.0; for (int i = 0; i < 3; i++) { vec2 r = rr(float(i) * 1.0472) * p; d = min(d, max(abs(r.x) - 1.0, abs(r.y) - 0.16)); } return d * 0.8; }
  if (k < 5.5) return (abs(length(p) - 0.82) - 0.13) * 0.8;
  if (k < 6.5) return (length(vec2(p.x * 0.8, p.y * 1.7)) - 1.0) * 0.5;
  return max(abs(p.x) - 1.0, abs(p.y) - 0.45) * 0.8;
}
'''
F('shapesfall', 'Hạt hình rơi / bay', '💠', [P('shape', 'Hình (0 chấm,1 tim,2 sao,3 thoi,4 tuyết,5 bóng,6 cánh,7 giấy)', 0, 7, 1), P('density', 'Mật độ', 5, 100, 35), P('size', 'Cỡ hạt', 10, 100, 45), P('speed', 'Tốc độ (âm = bay lên)', -20, 20, 6), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#ffffff')], SHAPE_GLSL + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 col = c.rgb; float glowA = 0.0; vec3 glowC = vec3(0.0);
  for (int i = 0; i < 3; i++) { float fi = float(i); float g = (5.0 + fi * 3.0) * (1.7 - size * 0.014); vec2 q = uv * asp * g; q.y += u_time * speed * 0.12 * (0.6 + 0.4 * fi); q.x += fi * 13.7;
    vec2 id = floor(q); vec2 f = fract(q) - 0.5; float h = rand(id + fi); float on = step(1.0 - density * 0.01, rand(id * 1.3 + fi));
    f.x -= 0.1 * sin(u_time * (0.8 + h) + h * 30.0); float r = 0.19 + 0.12 * rand(id * 2.7); float ang = rand(id * 2.1) * 6.2832 + u_time * (rand(id * 3.3) - 0.5) * 2.0;
    vec2 p = rr(ang) * (f / r); float d = shp(p, shape); float a = smoothstep(0.1, -0.1, d) * on; vec3 cc = mix(color, color2, step(0.5, rand(id * 4.7)));
    col = mix(col, cc, a * 0.92); glowC += cc * exp(-max(d, 0.0) * 2.5) * 0.12 * on; }
  return vec4(col + glowC * 0.5, c.a); }''', cat='Tình yêu')
# (tên, hình, tốc độ, nhóm, màu A, màu B, mật độ)
_FALL = [
    ('Tim hồng rơi', 1, 6, 'Tình yêu', '#ff5fb0', '#ff2d4a', 35), ('Tim đỏ bay lên', 1, -6, 'Tình yêu', '#ff2d4a', '#ff5fb0', 35), ('Mưa tim trắng', 1, 9, 'Tình yêu', '#ffffff', '#ffd0e6', 50),
    ('Tim tím mộng mơ', 1, -4, 'Tình yêu', '#9b5cff', '#ff5fb0', 30), ('Tim vàng kim', 1, -5, 'Tình yêu', '#ffc94a', '#ffffff', 28), ('Tim xanh biển', 1, 5, 'Tình yêu', '#1fa2ff', '#22eaff', 30),
    ('Bão tim', 1, 14, 'Tình yêu', '#ff2d4a', '#ff5fb0', 80), ('Tim lơ lửng', 1, -2, 'Tình yêu', '#ff5fb0', '#ffffff', 20),
    ('Cánh hoa anh đào rơi', 6, 4, 'Tình yêu', '#ffc2dc', '#ffffff', 40), ('Cánh hồng đỏ rơi', 6, 5, 'Tình yêu', '#ff2d4a', '#b0102a', 30), ('Cánh hoa tím', 6, 4, 'Tình yêu', '#c9a0ff', '#ffffff', 35),
    ('Cánh hoa vàng', 6, 5, 'Tình yêu', '#ffd60a', '#ffa040', 35), ('Mưa cánh hoa', 6, 12, 'Tình yêu', '#ffc2dc', '#ff5fb0', 75), ('Cánh hoa bay lên', 6, -5, 'Tình yêu', '#ffc2dc', '#ffffff', 35),
    ('Sao vàng rơi', 2, 6, 'Sao & Lấp lánh', '#ffd60a', '#fff2b0', 35), ('Sao bay lên', 2, -6, 'Sao & Lấp lánh', '#ffe680', '#ffffff', 35), ('Mưa sao trắng', 2, 10, 'Sao & Lấp lánh', '#ffffff', '#cfe4ff', 50),
    ('Sao hồng', 2, -4, 'Sao & Lấp lánh', '#ff5fb0', '#ffd0e6', 30), ('Sao xanh', 2, 5, 'Sao & Lấp lánh', '#22eaff', '#ffffff', 30), ('Sao đỏ', 2, -5, 'Sao & Lấp lánh', '#ff2d4a', '#ffc94a', 28),
    ('Sao tím', 2, 4, 'Sao & Lấp lánh', '#9b5cff', '#ff5fb0', 30), ('Bão sao', 2, 15, 'Sao & Lấp lánh', '#ffd60a', '#ffffff', 85),
    ('Kim cương lấp lánh', 3, 5, 'Sao & Lấp lánh', '#bfe9ff', '#ffffff', 35), ('Kim cương hồng', 3, -4, 'Sao & Lấp lánh', '#ff9ad0', '#ffffff', 30), ('Kim cương vàng', 3, 5, 'Sao & Lấp lánh', '#ffd60a', '#ffffff', 30),
    ('Kim cương tím', 3, -5, 'Sao & Lấp lánh', '#c68cff', '#ffffff', 30),
    ('Tuyết rơi', 4, 5, 'Thiên nhiên', '#ffffff', '#dff1ff', 40), ('Bão tuyết lớn', 4, 14, 'Thiên nhiên', '#ffffff', '#ffffff', 85), ('Tuyết xanh băng', 4, 6, 'Thiên nhiên', '#bfe9ff', '#ffffff', 40),
    ('Bông tuyết to', 4, 3, 'Thiên nhiên', '#ffffff', '#cfe9ff', 18), ('Tuyết hồng', 4, 5, 'Thiên nhiên', '#ffd0e6', '#ffffff', 40),
    ('Bong bóng bay lên', 5, -5, 'Thiên nhiên', '#bfe9ff', '#ffffff', 30), ('Bong bóng hồng', 5, -4, 'Tình yêu', '#ffb0d6', '#ffffff', 28), ('Bong bóng tím', 5, -4, 'Tiệc & Disco', '#c9a0ff', '#ffffff', 28),
    ('Bong bóng vàng', 5, -5, 'Tiệc & Disco', '#ffe680', '#ffffff', 28), ('Bong bóng xanh lá', 5, -4, 'Thiên nhiên', '#9bffb8', '#ffffff', 28), ('Bong bóng rơi', 5, 5, 'Thiên nhiên', '#bfe9ff', '#ffffff', 30),
    ('Lá phong đỏ rơi', 6, 5, 'Thiên nhiên', '#ff4a1f', '#ffa040', 30), ('Lá vàng thu', 6, 5, 'Thiên nhiên', '#ffc94a', '#ff8a1f', 35), ('Lá xanh rơi', 6, 5, 'Thiên nhiên', '#2ee86b', '#9bff7a', 32),
    ('Lá khô bay', 6, 8, 'Thiên nhiên', '#c0803a', '#8a5a20', 35), ('Lá bay lên', 6, -4, 'Thiên nhiên', '#9bff7a', '#2ee86b', 30), ('Bão lá thu', 6, 14, 'Thiên nhiên', '#ff8a1f', '#ffc94a', 80),
    ('Pháo giấy nhiều màu', 7, 8, 'Tiệc & Disco', '#ff5fb0', '#22eaff', 45), ('Pháo giấy vàng', 7, 9, 'Tiệc & Disco', '#ffd60a', '#ffffff', 45), ('Pháo giấy đỏ vàng', 7, 8, 'Tiệc & Disco', '#ff2d4a', '#ffd60a', 45),
    ('Pháo giấy xanh tím', 7, 8, 'Tiệc & Disco', '#1fa2ff', '#9b5cff', 45), ('Bão pháo giấy', 7, 16, 'Tiệc & Disco', '#ff5fb0', '#ffd60a', 85), ('Pháo giấy bạc', 7, 8, 'Tiệc & Disco', '#e6eef7', '#ffffff', 45),
    ('Mưa bạc', 7, 18, 'Tiệc & Disco', '#d8e2ee', '#ffffff', 75), ('Mưa vàng', 7, 18, 'Tiệc & Disco', '#ffc94a', '#ffe9a0', 75),
    ('Đốm sáng bay lên', 0, -4, 'Sao & Lấp lánh', '#ffe680', '#ffffff', 40), ('Đom đóm', 0, -2, 'Thiên nhiên', '#c8ff5a', '#ffffaa', 22), ('Hạt bụi vàng', 0, -1, 'Sao & Lấp lánh', '#ffc94a', '#ffffff', 55),
    ('Mưa chấm sáng', 0, 10, 'Sao & Lấp lánh', '#ffffff', '#cfe4ff', 60), ('Tàn lửa bay lên', 0, -8, 'Thiên nhiên', '#ff8a1f', '#ffd60a', 38), ('Hạt neon hồng', 0, -4, 'Neon', '#ff2bd6', '#22eaff', 40),
    ('Hạt neon xanh', 0, 4, 'Neon', '#22eaff', '#9b5cff', 40), ('Chấm màu nhảy múa', 0, -6, 'Tiệc & Disco', '#ff5fb0', '#ffd60a', 45),
]
for i, (n, sh, sp, cat, a, b, de) in enumerate(_FALL):
    V('shapesfall', f's{i}', n, cat=cat, shape=sh, speed=sp, color=a, color2=b, density=de)

FX = pk.out()
