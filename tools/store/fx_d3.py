# Kho 1.9 – nhóm C: Retro & Phim, Phong cách, Khung & viền, Tiệc & Disco, Thiên nhiên, Điện ảnh
from fxd_lib import *
from fx_d1 import SHAPE_GLSL

MIRR = 'vec2 mirr(vec2 u){ return 1.0 - abs(1.0 - mod(u, 2.0)); }\n'
ROT = 'vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }\n'
BLUR8 = '''vec3 blur8(vec2 uv, float r){ float asp = u_res.x / u_res.y; vec3 s = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; s += tex(uv + vec2(cos(a), sin(a) * asp) * r).rgb + tex(uv + vec2(cos(a), sin(a) * asp) * r * 0.5).rgb; } return s / 16.0; }
'''
PACKS = {}

# ======================= RETRO & PHIM =======================
pr = Pack('Retro'); PACKS['retro'] = pr
F, V = pr.fam, pr.var
F('filmgrainc', 'Hạt phim', '🎞️', [P('amount', 'Mức', 0, 100, 40), P('gs', 'Cỡ hạt', 1, 6, 2), P('warm', 'Ám ấm / lạnh', -100, 100, 0)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * 24.0); float n = rand(floor(uv * u_res / gs) + t) - 0.5; float n2 = noise(uv * u_res / (gs * 3.0) + t) - 0.5;
  vec3 g = vec3(n * 0.7 + n2 * 0.5) * vec3(1.0 + warm * 0.004, 1.0, 1.0 - warm * 0.004); float l = luma(c.rgb); float w = 1.0 - abs(l - 0.5) * 1.2; return vec4(c.rgb + g * amount * 0.012 * (0.4 + 0.6 * w), c.a); }''')
V('filmgrainc', 'min', 'Hạt phim mịn', gs=1, amount=30)
V('filmgrainc', 'to', 'Hạt phim thô', gs=5, amount=60)
V('filmgrainc', 'nhe', 'Hạt phim nhẹ', amount=15)
V('filmgrainc', 'nang', 'Hạt phim nặng', amount=90)
V('filmgrainc', 'am', 'Hạt phim ấm', warm=70)
V('filmgrainc', 'lanh', 'Hạt phim lạnh', warm=-70)
V('filmgrainc', '35mm', 'Phim 35mm', gs=2, amount=45, warm=15)
V('filmgrainc', '16mm', 'Phim 16mm', gs=3, amount=65, warm=25)
V('filmgrainc', 'iso', 'ISO cao ban đêm', gs=3, amount=80, warm=-25)
V('filmgrainc', 'tri', 'Hạt Tri-X thô', gs=4, amount=75)

F('dustscratch', 'Bụi & xước phim', '📽️', [P('dust', 'Bụi', 0, 100, 40), P('scratch', 'Vết xước', 0, 100, 30), P('flick', 'Nhấp nháy sáng', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * 12.0); float asp = u_res.x / u_res.y;
  float sc = step(1.0 - scratch * 0.0015, rand(vec2(floor(uv.x * 300.0), t))) * step(rand(vec2(floor(uv.y * 6.0) + 3.0, t)), 0.5);
  vec2 g = uv * vec2(asp, 1.0) * 40.0; vec2 id = floor(g); float on = step(1.0 - dust * 0.002, rand(id + t)); float d = length(fract(g) - 0.5); float sp = on * smoothstep(0.2, 0.0, d);
  float fl = 1.0 + (rand(vec2(t, 9.0)) - 0.5) * flick * 0.005; vec3 col = c.rgb * fl + sc * 0.35; col = mix(col, vec3(rand(id) > 0.5 ? 1.0 : 0.0), sp * 0.7); return vec4(col, c.a); }''')
V('dustscratch', 'bui', 'Bụi phim', scratch=0)
V('dustscratch', 'xuoc', 'Xước phim', dust=0, scratch=80)
V('dustscratch', 'cu', 'Phim cũ nhiều bụi', dust=85, scratch=55, flick=45)
V('dustscratch', 'nhap', 'Phim nhấp nháy', flick=90, dust=15, scratch=10)
V('dustscratch', 'nhe', 'Bụi xước nhẹ', dust=18, scratch=12, flick=10)
V('dustscratch', 'nang', 'Phim hỏng nặng', dust=100, scratch=100, flick=70)

F('vintagetint', 'Ám màu cổ điển', '📷', [P('amount', 'Mức ám màu', 0, 100, 60), P('fade', 'Phai màu', 0, 100, 30), P('grain', 'Hạt', 0, 100, 25), P('vig', 'Tối góc', 0, 100, 35), C('color', 'Màu ám', '#ffb870')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 t = c.rgb * mix(vec3(1.0), color * 1.7, amount * 0.006); t = t * (1.0 - fade * 0.003) + fade * 0.0025;
  t += (rand(uv * u_res + floor(u_time * 24.0)) - 0.5) * grain * 0.002; vec2 d = uv - 0.5; t *= 1.0 - dot(d, d) * vig * 0.025; return vec4(t, c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('vintagetint', ck[0], f'Cổ điển ám {n.lower()}', color=c)
V('vintagetint', 'sepia', 'Cổ điển nâu sepia', color='#c8935a', amount=85, fade=40)
V('vintagetint', 'polaroid', 'Polaroid phai', color='#8fd0c8', fade=55, amount=45)
V('vintagetint', 'phaimau', 'Phai màu mạnh', fade=80, amount=30)
V('vintagetint', 'anhcu', 'Ảnh gia đình cũ', color='#d9b27a', fade=60, grain=50, vig=55)

F('crtmask', 'Màn hình CRT điểm màu', '🖥️', [P('mask', 'Mặt nạ RGB', 0, 100, 50), P('scan', 'Vạch quét', 0, 100, 40), P('bloom', 'Quầng sáng', 0, 100, 30), P('curve', 'Độ cong', 0, 100, 0)], '''
vec4 effect(vec2 uv){ vec2 d = uv * 2.0 - 1.0; d *= 1.0 + dot(d, d) * curve * 0.02; vec2 q = d * 0.5 + 0.5; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 c = tex(q).rgb; vec2 px = 1.5 / u_res; vec3 bl = (tex(q + vec2(px.x, 0.0)).rgb + tex(q - vec2(px.x, 0.0)).rgb + tex(q + vec2(0.0, px.y)).rgb + tex(q - vec2(0.0, px.y)).rgb) * 0.25;
  c += max(bl - 0.5, 0.0) * bloom * 0.02; float x = mod(floor(q.x * u_res.x), 3.0); vec3 mk = vec3(x < 1.0 ? 1.0 : 0.35, (x >= 1.0 && x < 2.0) ? 1.0 : 0.35, x >= 2.0 ? 1.0 : 0.35);
  c *= mix(vec3(1.0), mk * 1.5, mask * 0.01); c *= 1.0 - scan * 0.004 * (0.5 + 0.5 * sin(q.y * u_res.y * 3.14159)); return vec4(c, 1.0); }''')
V('crtmask', 'cong', 'CRT cong điểm màu', curve=60)
V('crtmask', 'manh', 'CRT điểm màu rõ', mask=95, scan=60)
V('crtmask', 'nhe', 'CRT nhẹ', mask=20, scan=15)
V('crtmask', 'tv', 'TV ống đèn cũ', curve=45, bloom=70, scan=55)
V('crtmask', 'arcade', 'Máy game điện tử', mask=80, scan=70, bloom=60, curve=35)
V('crtmask', 'quet', 'Chỉ vạch quét', mask=0, scan=90)

# ======================= PHONG CÁCH =======================
ps = Pack('Nghệ thuật'); PACKS['style'] = ps
F, V = ps.fam, ps.var
F('halftonec', 'Chấm bán sắc', '⚫', [P('cell', 'Cỡ chấm', 3, 40, 10), P('angle', 'Góc lưới', 0, 90, 45), P('contrast', 'Tương phản', 0, 100, 60), P('keep', 'Giữ màu gốc', 0, 100, 0), C('color', 'Màu mực', '#111111'), C('color2', 'Màu giấy', '#f4f0e6')], '''
vec4 effect(vec2 uv){ float a = radians(angle); mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); mat2 mi = mat2(cos(a), sin(a), -sin(a), cos(a)); vec2 p = uv * u_res; vec2 q = m * p / cell; vec2 id = floor(q); vec2 f = fract(q) - 0.5;
  vec2 pc = mi * ((id + 0.5) * cell); vec3 s = tex(clamp(pc / u_res, 0.0, 1.0)).rgb; float l = clamp((luma(s) - 0.5) * (0.6 + contrast * 0.02) + 0.5, 0.0, 1.0);
  float r = sqrt(1.0 - l) * 0.72; float mk = smoothstep(r, r - 0.1, length(f)); vec3 base = mix(color2, color, mk); vec3 colr = mix(color2, s * 1.1, mk); return vec4(mix(base, colr, keep * 0.01), 1.0); }''')
_HT = [('bao', 'Báo in', '#111111', '#f4f0e6', 0), ('popdo', 'Pop-art đỏ', '#e11d48', '#fff1d6', 0), ('lam', 'Lam trắng', '#1d4ed8', '#f8fafc', 0), ('tim', 'Tím hồng', '#6d28d9', '#fbcfe8', 0),
       ('la', 'Xanh lá kem', '#15803d', '#fef9c3', 0), ('vang', 'Đen vàng', '#111111', '#fde047', 0), ('cam', 'Cam kem', '#ea580c', '#fff7ed', 0), ('ngoc', 'Ngọc trắng', '#0f766e', '#f0fdfa', 0),
       ('mau', 'Giữ màu gốc', '#111111', '#ffffff', 100), ('maunhe', 'Chấm màu nhẹ', '#111111', '#ffffff', 55), ('den', 'Đen trên trắng đậm', '#000000', '#ffffff', 0), ('hong', 'Hồng phấn', '#be185d', '#fff1f2', 0)]
for k, n, a, b, ke in _HT:
    V('halftonec', k, f'Chấm bán sắc {n.lower()}', color=a, color2=b, keep=ke)
V('halftonec', 'min', 'Chấm bán sắc mịn', cell=4)
V('halftonec', 'to', 'Chấm bán sắc to', cell=26)
V('halftonec', 'thang', 'Chấm lưới thẳng', angle=0)
V('halftonec', 'mautolon', 'Chấm màu to', cell=18, keep=100)

F('posterc', 'Poster hoá màu', '🖼️', [P('levels', 'Số mức màu', 2, 8, 4), P('edge', 'Nét viền', 0, 100, 0), P('sat', 'Tăng rực', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 q = floor(c.rgb * levels + 0.5) / levels; float l = luma(q); q = mix(vec3(l), q, 1.0 + sat * 0.012); vec2 px = 1.2 / u_res;
  float g = abs(luma(tex(uv + vec2(px.x, 0.0)).rgb) - luma(tex(uv - vec2(px.x, 0.0)).rgb)) + abs(luma(tex(uv + vec2(0.0, px.y)).rgb) - luma(tex(uv - vec2(0.0, px.y)).rgb));
  q *= 1.0 - clamp(g * 6.0, 0.0, 1.0) * edge * 0.01; return vec4(clamp(q, 0.0, 1.0), c.a); }''')
for n in (2, 3, 4, 5, 6, 8):
    V('posterc', f'l{n}', f'Poster {n} mức màu', levels=n)
V('posterc', 'vien', 'Poster có viền', edge=80)
V('posterc', 'ruc', 'Poster rực rỡ', sat=90, levels=5)

F('sketchc', 'Phác thảo mực & giấy', '✏️', [P('strength', 'Độ đậm nét', 0, 100, 70), P('thick', 'Độ dày nét', 1, 100, 25), P('keep', 'Giữ màu gốc', 0, 100, 0), C('color', 'Màu mực', '#1b1b1b'), C('color2', 'Màu giấy', '#f7f3e8')], '''
vec4 effect(vec2 uv){ vec2 px = (0.7 + thick * 0.03) / u_res; float a = luma(tex(uv + vec2(-px.x, -px.y)).rgb), b = luma(tex(uv + vec2(0.0, -px.y)).rgb), c = luma(tex(uv + vec2(px.x, -px.y)).rgb);
  float d = luma(tex(uv + vec2(-px.x, 0.0)).rgb), f = luma(tex(uv + vec2(px.x, 0.0)).rgb), g = luma(tex(uv + vec2(-px.x, px.y)).rgb), h = luma(tex(uv + vec2(0.0, px.y)).rgb), i = luma(tex(uv + vec2(px.x, px.y)).rgb);
  float gx = (c + 2.0 * f + i) - (a + 2.0 * d + g); float gy = (g + 2.0 * h + i) - (a + 2.0 * b + c); float e = clamp(length(vec2(gx, gy)) * strength * 0.05, 0.0, 1.0);
  vec3 base = tex(uv).rgb; vec3 paper = mix(color2, base * color2 * 1.15, keep * 0.01); float gr = 0.97 + 0.03 * noise(uv * u_res * 0.5); return vec4(mix(paper * gr, color, e), 1.0); }''')
_SK = [('chi', 'Chì trên giấy', '#2b2b2b', '#f7f3e8', 0), ('muc', 'Mực đen', '#000000', '#ffffff', 0), ('lam', 'Mực xanh', '#1e3a8a', '#f8fbff', 0), ('nau', 'Mực nâu cổ', '#5b3a1e', '#f1e3c4', 0),
       ('do', 'Bút đỏ', '#b91c1c', '#fff7f5', 0), ('bangden', 'Phấn trên bảng đen', '#f5f5f5', '#1f2a24', 0), ('mau', 'Phác thảo tô màu', '#222222', '#f8f4ea', 70), ('bluep', 'Bản thiết kế xanh', '#dbeafe', '#1d4ed8', 0)]
for k, n, a, b, ke in _SK:
    V('sketchc', k, f'Phác thảo {n.lower()}', color=a, color2=b, keep=ke)
V('sketchc', 'dam', 'Phác thảo nét đậm', strength=100, thick=70)
V('sketchc', 'manh', 'Phác thảo nét mảnh', strength=60, thick=5)

F('embossc', 'Chạm nổi', '🔲', [P('strength', 'Độ nổi', 0, 100, 60), P('angle', 'Hướng sáng', 0, 360, 135), P('keep', 'Giữ màu gốc', 0, 100, 25)], '''
vec4 effect(vec2 uv){ float a = radians(angle); vec2 o = vec2(cos(a), sin(a)) / u_res * 1.5; float d = luma(tex(uv + o).rgb) - luma(tex(uv - o).rgb); vec3 e = vec3(0.5 + d * strength * 0.03);
  return vec4(mix(e, tex(uv).rgb * (0.6 + d * strength * 0.03 + 0.4), keep * 0.01), 1.0); }''')
V('embossc', 'xam', 'Chạm nổi xám', keep=0)
V('embossc', 'mau', 'Chạm nổi giữ màu', keep=80)
V('embossc', 'sau', 'Khắc sâu', strength=100)
V('embossc', 'trai', 'Chạm nổi sáng từ trái', angle=180)
V('embossc', 'duoi', 'Chạm nổi sáng từ dưới', angle=270)
V('embossc', 'kim', 'Kim loại', strength=85, keep=15)

F('thermalc', 'Camera nhiệt', '🌡️', [P('mode', 'Bảng màu (0-3)', 0, 3, 0), P('amount', 'Mức', 0, 100, 100), P('contrast', 'Tương phản', 0, 100, 50)], '''
vec3 ramp(float x, float m){
  if (m < 0.5) { return x < 0.33 ? mix(vec3(0.0, 0.0, 0.1), vec3(0.55, 0.0, 0.6), x * 3.0) : x < 0.66 ? mix(vec3(0.55, 0.0, 0.6), vec3(1.0, 0.35, 0.0), (x - 0.33) * 3.0) : mix(vec3(1.0, 0.35, 0.0), vec3(1.0, 1.0, 0.7), (x - 0.66) * 3.0); }
  if (m < 1.5) return hsv2rgb(vec3(0.72 - x * 0.72, 1.0, 0.4 + x * 0.6));
  if (m < 2.5) return x < 0.5 ? mix(vec3(0.0, 0.05, 0.3), vec3(0.0, 0.8, 1.0), x * 2.0) : mix(vec3(0.0, 0.8, 1.0), vec3(1.0), (x - 0.5) * 2.0);
  return x < 0.5 ? mix(vec3(0.05, 0.0, 0.4), vec3(0.9, 0.1, 0.5), x * 2.0) : mix(vec3(0.9, 0.1, 0.5), vec3(1.0, 0.9, 0.2), (x - 0.5) * 2.0); }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = clamp((luma(c.rgb) - 0.5) * (0.6 + contrast * 0.02) + 0.5, 0.0, 1.0); return vec4(mix(c.rgb, ramp(l, mode), amount * 0.01), c.a); }''')
V('thermalc', 'cau', 'Nhiệt cầu vồng', mode=1)
V('thermalc', 'lanh', 'Nhiệt lạnh (xanh – trắng)', mode=2)
V('thermalc', 'plasma', 'Nhiệt plasma', mode=3)
V('thermalc', 'tuong', 'Nhiệt tương phản cao', contrast=90)

F('hexmosaic', 'Khảm lục giác', '⬢', [P('cell', 'Cỡ ô', 4, 60, 18), P('gap', 'Viền ô', 0, 100, 15)], '''
vec4 effect(vec2 uv){ float asp = u_res.x / u_res.y; vec2 p = uv * vec2(asp, 1.0) * cell; vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5; vec2 a = mod(p, r) - h; vec2 b = mod(p - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b; vec2 id = p - gv; vec3 c = tex(clamp(id / (vec2(asp, 1.0) * cell), 0.0, 1.0)).rgb; vec2 ag = abs(gv); float hd = max(dot(ag, normalize(vec2(1.0, 1.7320508))), ag.x);
  float e = smoothstep(0.5 - gap * 0.004 - 0.02, 0.5, hd); return vec4(c * (1.0 - e * 0.85), 1.0); }''')
V('hexmosaic', 'min', 'Khảm lục giác mịn', cell=40, gap=10)
V('hexmosaic', 'to', 'Khảm lục giác to', cell=7)
V('hexmosaic', 'khong', 'Khảm lục giác liền', gap=0)
V('hexmosaic', 'tong', 'Tổ ong', cell=14, gap=60)

F('pixelq', 'Pixel art giảm màu', '👾', [P('pix', 'Cỡ điểm ảnh', 2, 40, 8), P('levels', 'Số mức/kênh', 2, 16, 5), P('dither', 'Rung mẫu', 0, 100, 40)], '''
vec4 effect(vec2 uv){ vec2 g = u_res / pix; vec2 id = floor(uv * g); vec3 c = tex((id + 0.5) / g).rgb; float b = (mod(id.x, 2.0) + 2.0 * mod(id.y, 2.0)) * 0.25;
  c = floor(c * levels + (b - 0.375) * dither * 0.02 + 0.5) / levels; return vec4(clamp(c, 0.0, 1.0), 1.0); }''')
for lv, nm in ((2, '8 màu'), (3, '27 màu'), (4, '64 màu'), (8, '512 màu')):
    V('pixelq', f'l{lv}', f'Pixel art {nm}', levels=lv)
V('pixelq', 'min', 'Pixel mịn', pix=4)
V('pixelq', 'tho', 'Pixel thô', pix=18)
V('pixelq', 'khong', 'Pixel không rung mẫu', dither=0)
V('pixelq', 'rung', 'Pixel rung mẫu mạnh', dither=100, levels=3)

F('watercolor', 'Màu nước', '🎨', [P('amount', 'Mức', 0, 100, 65), P('edge', 'Viền loang', 0, 100, 40), P('paper', 'Vân giấy', 0, 100, 30)], BLUR8 + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = blur8(uv, 0.006); vec3 w = mix(c.rgb, b * 1.05, amount * 0.01); vec2 px = 2.0 / u_res; float g = abs(luma(blur8(uv + vec2(px.x, 0.0), 0.004)) - luma(blur8(uv - vec2(px.x, 0.0), 0.004))) + abs(luma(blur8(uv + vec2(0.0, px.y), 0.004)) - luma(blur8(uv - vec2(0.0, px.y), 0.004)));
  w -= clamp(g * 8.0, 0.0, 1.0) * edge * 0.006; w *= 1.0 - paper * 0.0025 * noise(uv * u_res * 0.4); return vec4(clamp(w, 0.0, 1.0), c.a); }''')
V('watercolor', 'dam', 'Màu nước đậm viền', edge=90)
V('watercolor', 'nhe', 'Màu nước nhẹ', amount=35)
V('watercolor', 'giay', 'Màu nước vân giấy', paper=95)

# ======================= KHUNG & VIỀN =======================
pf = Pack('Khung & viền'); PACKS['frames'] = pf
F, V = pf.fam, pf.var
F('borderc', 'Viền khung màu', '🔲', [P('width', 'Độ dày', 0, 50, 8), P('rad', 'Bo góc', 0, 100, 25), P('glow', 'Bóng trong', 0, 100, 40), C('color', 'Màu viền', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; vec2 p = (uv - 0.5) * vec2(asp, 1.0); vec2 hb = vec2(asp * 0.5, 0.5) - width * 0.005; float r = rad * 0.003;
  float d = length(max(abs(p) - (hb - r), 0.0)) - r; vec3 col = c.rgb * (1.0 - glow * 0.01 * exp(min(d, 0.0) * 28.0)); col = mix(col, color, smoothstep(-0.002, 0.002, d)); return vec4(col, c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('borderc', ck[0], f'Viền khung {n.lower()}', color=c)
    V('borderc', ck[0] + '_d', f'Viền {n.lower()} dày bo tròn', color=c, width=18, rad=70)
V('borderc', 'mong', 'Viền mảnh', width=2, rad=10)
V('borderc', 'vuong', 'Viền vuông vức', rad=0)
V('borderc', 'den', 'Viền đen điện ảnh', color='#000000', width=14, rad=0)

F('cornerbr', 'Góc ngắm máy ảnh', '📐', [P('len', 'Độ dài góc', 0, 100, 30), P('thick', 'Độ dày', 0, 100, 25), P('blink', 'Nhấp nháy (0 = tắt)', 0, 20, 0), C('color', 'Màu', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; vec2 q = abs(uv - 0.5) * vec2(asp, 1.0); vec2 h = vec2(asp * 0.5 - 0.05, 0.45); float t = thick * 0.0006 + 0.002; float L = len * 0.002 + 0.02;
  float a = step(abs(q.x - h.x), t) * step(h.y - L, q.y) * step(q.y, h.y + t); float b = step(abs(q.y - h.y), t) * step(h.x - L, q.x) * step(q.x, h.x + t); float k = max(a, b) * (blink > 0.5 ? 0.5 + 0.5 * step(0.0, sin(u_time * blink)) : 1.0);
  return vec4(mix(c.rgb, color, k), c.a); }''')
for ck in ('trang', 'do', 'vang', 'la', 'cyan', 'hong'):
    n, c = PALD[ck]
    V('cornerbr', ck, f'Góc ngắm {n.lower()}', color=c)
V('cornerbr', 'nhay', 'Góc ngắm nhấp nháy', blink=8, color='#ff2d4a')
V('cornerbr', 'dai', 'Góc ngắm dài', len=85)
V('cornerbr', 'day', 'Góc ngắm dày', thick=90)

F('letterboxc', 'Thanh viền tỉ lệ phim', '🎬', [P('ratio', 'Tỉ lệ khung (×100)', 100, 300, 239), P('soft', 'Mép mềm', 0, 100, 0), C('color', 'Màu thanh', '#000000')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; float tg = ratio * 0.01; float e = 0.0; float w = 0.0015 + soft * 0.0006;
  if (tg > asp) { float bar = (1.0 - asp / tg) * 0.5; e = smoothstep(bar + w, bar - w, min(uv.y, 1.0 - uv.y)); } else { float bar = (1.0 - tg / asp) * 0.5; e = smoothstep(bar + w, bar - w, min(uv.x, 1.0 - uv.x)); }
  return vec4(mix(c.rgb, color, e), c.a); }''')
for r, n in ((239, '2.39:1 Cinemascope'), (200, '2:1 Univisium'), (185, '1.85:1 Điện ảnh'), (133, '4:3 Phim cũ'), (100, '1:1 Vuông'), (120, '1.2:1 Cổ điển'), (276, '2.76:1 Ultra Panavision'), (255, '2.55:1 Cinemascope 55')):
    V('letterboxc', f'r{r}', f'Khung {n}', ratio=r)
for ck in ('trang', 'do', 'tim', 'lam'):
    n, c = PALD[ck]
    V('letterboxc', 'c' + ck, f'Thanh điện ảnh {n.lower()}', color=c)

F('roundcorner', 'Video bo góc + nền', '🔳', [P('rad', 'Bo góc', 0, 100, 35), P('inset', 'Thu nhỏ video', 0, 30, 6), P('blurbg', 'Nền mờ từ video', 0, 100, 0), C('color', 'Màu nền', '#111827')], BLUR8 + '''
vec4 effect(vec2 uv){ float asp = u_res.x / u_res.y; vec2 q = (uv - 0.5) / (1.0 - inset * 0.02) + 0.5; vec2 p = (q - 0.5) * vec2(asp, 1.0); float r = rad * 0.0045; float d = length(max(abs(p) - (vec2(asp, 1.0) * 0.5 - r), 0.0)) - r;
  vec3 bg = mix(color, blur8(0.5 + (uv - 0.5) * 0.8, 0.02) * 0.8, blurbg * 0.01); float m = smoothstep(0.003, -0.003, d); vec3 v = tex(clamp(q, 0.0, 1.0)).rgb; float sh = exp(-max(d, 0.0) * 22.0) * 0.35; return vec4(mix(bg * (1.0 - sh), v, m), 1.0); }''')
for ck in ('trang', 'do', 'lam', 'hong', 'vang', 'tim'):
    n, c = PALD[ck]
    V('roundcorner', ck, f'Bo góc nền {n.lower()}', color=c)
V('roundcorner', 'mo', 'Bo góc nền mờ', blurbg=100)
V('roundcorner', 'to', 'Bo góc tròn lớn', rad=100, inset=10)

F('patternframe', 'Khung hoạ tiết', '🧵', [P('pat', 'Mẫu (0 sọc,1 caro,2 chấm,3 zigzag)', 0, 3, 0), P('scale', 'Cỡ mẫu', 2, 60, 18), P('width', 'Độ dày', 1, 40, 8), C('color', 'Màu A', '#ff5fb0'), C('color2', 'Màu B', '#ffffff')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; float dm = min(min(uv.x, 1.0 - uv.x) * asp, min(uv.y, 1.0 - uv.y)); float b = step(dm, width * 0.005); vec2 p = uv * vec2(asp, 1.0) * scale; float m;
  if (pat < 0.5) m = step(0.5, fract((p.x + p.y) * 0.5)); else if (pat < 1.5) m = mod(floor(p.x) + floor(p.y), 2.0); else if (pat < 2.5) m = step(length(fract(p) - 0.5), 0.3); else m = step(0.5, fract(p.x * 0.5 + abs(fract(p.y) - 0.5)));
  return vec4(mix(c.rgb, mix(color, color2, m), b), c.a); }''')
_PF = [('soc', 'Sọc chéo hồng', 0, '#ff5fb0', '#ffffff'), ('soc2', 'Sọc chéo xanh', 0, '#1fa2ff', '#ffffff'), ('soc3', 'Sọc vàng đen', 0, '#ffd60a', '#111111'), ('caro', 'Caro đỏ trắng', 1, '#ff2d4a', '#ffffff'),
       ('caro2', 'Caro đen trắng', 1, '#111111', '#ffffff'), ('caro3', 'Caro xanh lá', 1, '#2ee86b', '#ffffff'), ('cham', 'Chấm bi hồng', 2, '#ff5fb0', '#fff1f8'), ('cham2', 'Chấm bi vàng', 2, '#ffd60a', '#111111'),
       ('cham3', 'Chấm bi lam', 2, '#1fa2ff', '#e0f2ff'), ('zig', 'Zigzag tím', 3, '#9b5cff', '#ffffff'), ('zig2', 'Zigzag cam', 3, '#ff8a1f', '#fff3d6'), ('zig3', 'Zigzag ngọc', 3, '#14e0c4', '#ffffff')]
for k, n, pt, a, b in _PF:
    V('patternframe', k, f'Khung {n.lower()}', pat=pt, color=a, color2=b)

F('shapemask', 'Khung hình khối', '💟', [P('shape', 'Hình (0 tròn,1 tim,2 sao,3 thoi)', 0, 3, 1), P('size', 'Cỡ hình', 10, 100, 70), P('blurbg', 'Nền mờ từ video', 0, 100, 60), P('border', 'Viền', 0, 100, 25), C('color', 'Màu nền', '#ff5fb0'), C('color2', 'Màu viền', '#ffffff')], SHAPE_GLSL + BLUR8 + '''
vec4 effect(vec2 uv){ float asp = u_res.x / u_res.y; vec2 p = (uv - 0.5) * vec2(asp, 1.0) / (size * 0.005); float d = shp(p, shape); float m = smoothstep(0.02, -0.02, d); float bd = smoothstep(0.02, -0.02, abs(d - border * 0.002) - border * 0.002);
  vec3 bg = mix(color, blur8(0.5 + (uv - 0.5) * 0.9, 0.025) * 0.75 + color * 0.15, blurbg * 0.01); vec3 v = tex(uv).rgb; vec3 col = mix(bg, v, m); col = mix(col, color2, bd * step(0.5, border)); return vec4(col, 1.0); }''')
_SM = [('tim', 'Tim hồng', 1, '#ff5fb0', '#ffffff'), ('timdo', 'Tim đỏ', 1, '#e11d48', '#ffe4e6'), ('timtim', 'Tim tím', 1, '#7c3aed', '#fbcfe8'), ('tron', 'Tròn vàng', 0, '#ffd60a', '#ffffff'),
       ('tronlam', 'Tròn lam', 0, '#1fa2ff', '#ffffff'), ('tronden', 'Tròn đen trắng', 0, '#111111', '#ffffff'), ('sao', 'Sao vàng', 2, '#ffd60a', '#ffffff'), ('saotim', 'Sao tím', 2, '#6d28d9', '#fde68a'),
       ('thoi', 'Thoi ngọc', 3, '#14e0c4', '#ffffff'), ('thoihong', 'Thoi hồng', 3, '#ff5fb0', '#ffffff'), ('timlon', 'Tim lớn', 1, '#ff5fb0', '#ffffff'), ('saolon', 'Sao lớn', 2, '#ff8a1f', '#fff3d6')]
for k, n, sh, a, b in _SM:
    V('shapemask', k, f'Khung {n.lower()}', shape=sh, color=a, color2=b, **({'size': 95} if k.endswith('lon') else {}))

# ======================= TIỆC & DISCO =======================
pp = Pack('Tiệc & Disco'); PACKS['party'] = pp
F, V = pp.fam, pp.var
F('discospot', 'Đèn sân khấu quét', '🕺', [P('beams', 'Số chùm', 1, 12, 4), P('speed', 'Tốc độ', 0, 20, 4), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu A', '#ff2bd6'), C('color2', 'Màu B', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec3 L = vec3(0.0);
  for (int i = 0; i < 2; i++) { float fi = float(i); vec2 src = vec2(0.15 + 0.7 * fi, 1.06); vec2 d = (uv - src) * asp; float ang = atan(d.x, -d.y); float sw = sin(u_time * speed * 0.3 + fi * 2.4) * 0.9;
    float b = max(cos((ang - sw) * beams), 0.0); b = b * b * b * b * b * b; float fall = exp(-length(d) * 0.9); L += mix(color, color2, fi) * b * fall; }
  return vec4(scr(c.rgb, L * amount * 0.012), c.a); }''')
_DS = [('hongcyan', 'Hồng – Cyan', '#ff2bd6', '#22eaff'), ('dovang', 'Đỏ – Vàng', '#ff2d4a', '#ffd60a'), ('tim', 'Tím – Lam', '#9b5cff', '#1fa2ff'), ('la', 'Lục – Vàng', '#2ee86b', '#ffd60a'),
       ('trang', 'Trắng', '#ffffff', '#ffffff'), ('cam', 'Cam – Hồng', '#ff8a1f', '#ff5fb0'), ('lamtim', 'Lam – Tím', '#1fa2ff', '#9b5cff'), ('rgb', 'Đỏ – Lục', '#ff2d4a', '#2ee86b')]
for k, n, a, b in _DS:
    V('discospot', k, f'Đèn sân khấu {n.lower()}', color=a, color2=b)
V('discospot', 'nhieu', 'Đèn sân khấu nhiều chùm', beams=9)
V('discospot', 'nhanh', 'Đèn sân khấu quét nhanh', speed=14)
V('discospot', 'it', 'Đèn sân khấu 2 chùm', beams=2, speed=3)
V('discospot', 'manh', 'Đèn sân khấu rực', amount=100)

F('laserlines', 'Tia laser toả', '🔺', [P('rays', 'Số tia', 2, 30, 10), P('speed', 'Tốc độ xoay', -20, 20, 4), P('thick', 'Độ dày', 1, 30, 8), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu A', '#2ee86b'), C('color2', 'Màu B', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - vec2(0.5, -0.05)) * asp; float ang = atan(d.x, d.y) / 6.2832 * rays * 3.0 + u_time * speed * 0.05; float s = abs(fract(ang) - 0.5); float k = smoothstep(thick * 0.004, 0.0, s);
  float idx = mod(floor(ang), 2.0); vec3 col = mix(color, color2, idx); float r = length(d); k *= smoothstep(1.7, 0.2, r); return vec4(scr(c.rgb, col * k * amount * 0.012), c.a); }''')
for ck in ('la', 'do', 'lam', 'tim', 'hong', 'cyan'):
    n, c = PALD[ck]
    V('laserlines', ck, f'Laser {n.lower()}', color=c, color2=c)
V('laserlines', 'hai', 'Laser hai màu', color='#ff2bd6', color2='#22eaff')
V('laserlines', 'day', 'Laser dày đặc', rays=26)
V('laserlines', 'nguoc', 'Laser xoay ngược', speed=-8)

F('eqbars', 'Thanh equalizer', '📊', [P('bars', 'Số thanh', 8, 64, 24), P('height', 'Chiều cao', 10, 80, 35), P('speed', 'Tốc độ', 1, 20, 8), P('amount', 'Độ đậm', 0, 100, 85), C('color', 'Màu đáy', '#2ee86b'), C('color2', 'Màu đỉnh', '#ff2d4a')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float x = uv.x * bars; float bin = floor(x); float h = height * 0.01 * (0.25 + 0.75 * noise(vec2(bin * 1.7, u_time * speed * 0.5)));
  float m = step(uv.y, h) * step(0.14, fract(x)) * step(fract(x), 0.86) * step(0.12, fract(uv.y * 28.0)); vec3 col = mix(color, color2, clamp(uv.y / max(h, 0.001), 0.0, 1.0)); return vec4(mix(c.rgb, col, m * amount * 0.01), c.a); }''')
for k, n, a, b in (('xanh', 'xanh – đỏ', '#2ee86b', '#ff2d4a'), ('neon', 'neon hồng – cyan', '#ff2bd6', '#22eaff'), ('vang', 'vàng – cam', '#ffd60a', '#ff8a1f'), ('lam', 'lam – tím', '#1fa2ff', '#9b5cff'), ('trang', 'trắng', '#ffffff', '#ffffff'), ('lua', 'lửa', '#ff8a1f', '#ff2d4a')):
    V('eqbars', k, f'Equalizer {n}', color=a, color2=b)
V('eqbars', 'day', 'Equalizer dày đặc', bars=60)
V('eqbars', 'thua', 'Equalizer thưa', bars=10)
V('eqbars', 'cao', 'Equalizer cao', height=75)
V('eqbars', 'nhanh', 'Equalizer nhanh', speed=18)

F('strobehue', 'Chớp đổi màu', '🌈', [P('rate', 'Số chớp / giây', 1, 20, 4), P('amount', 'Độ sáng', 0, 100, 60), P('decay', 'Độ tắt dần', 1, 100, 50)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 col = hsv2rgb(vec3(fract(floor(u_time * rate) * 0.173), 0.9, 1.0)); float k = exp(-fract(u_time * rate) * (2.0 + decay * 0.1)); return vec4(scr(c.rgb, col * k * amount * 0.012), c.a); }''')
V('strobehue', 'cham', 'Chớp đổi màu chậm', rate=1.5)
V('strobehue', 'nhanh', 'Chớp đổi màu nhanh', rate=12)
V('strobehue', 'gat', 'Chớp đổi màu gắt', decay=100, amount=95)
V('strobehue', 'em', 'Chớp đổi màu êm', decay=10, amount=40)

F('discoball', 'Mảnh gương disco', '🪩', [P('density', 'Mật độ', 5, 100, 45), P('size', 'Cỡ mảnh', 10, 100, 40), P('speed', 'Tốc độ xoay', 0, 20, 3), P('amount', 'Độ sáng', 0, 100, 70), C('color', 'Màu A', '#ffffff'), C('color2', 'Màu B', '#ff5fb0')], SCR + ROT + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = rot((uv - 0.5) * asp, u_time * speed * 0.05); vec3 L = vec3(0.0);
  for (int i = 0; i < 2; i++) { float fi = float(i); float g = (7.0 + fi * 5.0) * (1.7 - size * 0.014); vec2 q = p * g + fi * 9.1; vec2 id = floor(q); vec2 f = fract(q) - 0.5; float h = rand(id + fi); float on = step(1.0 - density * 0.01, h);
    float k = step(max(abs(f.x), abs(f.y)), 0.32) * (0.5 + 0.5 * sin(u_time * (1.5 + h * 4.0) + h * 50.0)); L += mix(color, color2, rand(id * 3.7)) * k * on; }
  return vec4(scr(c.rgb, L * amount * 0.012), c.a); }''')
_DB = [('trang', 'trắng bạc', '#ffffff', '#cfe4ff'), ('hong', 'hồng', '#ffffff', '#ff5fb0'), ('vang', 'vàng', '#ffd60a', '#ffffff'), ('rgb', 'đa sắc', '#22eaff', '#ff2bd6'), ('tim', 'tím', '#9b5cff', '#ffffff'), ('la', 'xanh lá', '#2ee86b', '#ffffff')]
for k, n, a, b in _DB:
    V('discoball', k, f'Gương disco {n}', color=a, color2=b)
V('discoball', 'day', 'Gương disco dày', density=90, size=25)
V('discoball', 'to', 'Gương disco mảnh to', size=90, density=30)

F('colorbeat', 'Phủ màu nhảy theo nhịp', '🥁', [P('bpm', 'Nhịp/phút', 40, 200, 120), P('amount', 'Độ sáng', 0, 100, 60), P('mode', 'Vùng (0 toàn, 1 rìa, 2 đáy)', 0, 2, 1), C('color', 'Màu A', '#ff2bd6'), C('color2', 'Màu B', '#22eaff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float b = u_time * bpm / 60.0; vec3 col = mix(color, color2, mod(floor(b), 2.0)); float k = exp(-fract(b) * 4.0); float r = length((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0));
  float m = mode < 0.5 ? 1.0 : mode < 1.5 ? smoothstep(0.2, 0.9, r) : smoothstep(0.5, 0.0, uv.y); return vec4(scr(c.rgb, col * k * m * amount * 0.012), c.a); }''')
for k, n, a, b in (('hongcyan', 'hồng – cyan', '#ff2bd6', '#22eaff'), ('dolam', 'đỏ – lam', '#ff2d4a', '#1fa2ff'), ('vangtim', 'vàng – tím', '#ffd60a', '#9b5cff'), ('lacam', 'lục – cam', '#2ee86b', '#ff8a1f')):
    V('colorbeat', k, f'Nhịp màu {n}', color=a, color2=b)
    V('colorbeat', k + '_t', f'Nhịp màu {n} (toàn khung)', color=a, color2=b, mode=0, amount=35)
V('colorbeat', 'day', 'Nhịp màu từ đáy', mode=2)
V('colorbeat', 'nhanh', 'Nhịp màu nhanh', bpm=170)

# ======================= THIÊN NHIÊN =======================
pn = Pack('Thiên nhiên'); PACKS['nature'] = pn
F, V = pn.fam, pn.var
F('rainc', 'Mưa tuỳ chỉnh', '🌧️', [P('density', 'Mật độ', 5, 100, 50), P('speed', 'Tốc độ', 2, 30, 14), P('slant', 'Độ xiên (°)', -45, 45, 10), P('len', 'Độ dài vệt', 1, 100, 40), C('color', 'Màu mưa', '#cfe4ff')], SCR + ROT + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = rot((uv - 0.5) * asp, radians(slant)); float L = 0.0;
  for (int i = 0; i < 2; i++) { float fi = float(i); float cols = (60.0 + fi * 40.0); float x = p.x * cols + fi * 7.3; float id = floor(x); float f = fract(x); float h = rand(vec2(id, fi)); float on = step(1.0 - density * 0.01, rand(vec2(id * 1.3, fi + 4.0)));
    float y = fract(p.y * (0.7 + fi * 0.4) + u_time * speed * 0.06 * (0.6 + h * 0.8) + h * 10.0); float line = smoothstep(0.16, 0.0, abs(f - 0.5)); float tr = exp(-y * (40.0 - len * 0.35)); L += line * tr * on * (0.7 - fi * 0.2); }
  return vec4(scr(c.rgb * (1.0 - density * 0.0008), color * L * 0.8), c.a); }''')
_RN = [('phun', 'Mưa phùn', 25, 8, 4, 15), ('rao', 'Mưa rào', 70, 18, 8, 45), ('bao', 'Mưa bão', 95, 28, 28, 70), ('xien', 'Mưa xiên gió', 55, 16, 35, 45), ('xienn', 'Mưa xiên ngược', 55, 16, -35, 45),
       ('dem', 'Mưa đêm', 60, 15, 12, 40), ('thua', 'Mưa thưa', 14, 12, 6, 30), ('dai', 'Mưa vệt dài', 50, 24, 5, 95)]
for k, n, de, sp, sl, ln in _RN:
    V('rainc', k, n, density=de, speed=sp, slant=sl, len=ln)
for k, n, c in (('neonhong', 'Mưa neon hồng', '#ff2bd6'), ('neoncyan', 'Mưa neon cyan', '#22eaff'), ('vang', 'Mưa vàng kim', '#ffd60a'), ('ma', 'Mưa ma trận xanh', '#2ee86b')):
    V('rainc', k, n, color=c, density=65, speed=18)

F('fogc', 'Sương mù trôi', '🌫️', [P('density', 'Độ dày', 0, 100, 50), P('speed', 'Tốc độ trôi', 0, 20, 3), P('height', 'Đậm ở đáy', 0, 100, 40), C('color', 'Màu sương', '#e6eef7')], '''
float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.7; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; float f = fb(vec2(uv.x * asp * 2.5, uv.y * 2.0) + vec2(u_time * speed * 0.03, u_time * speed * 0.01)); float m = smoothstep(0.25, 0.85, f) * density * 0.01;
  m *= mix(1.0, smoothstep(0.9, 0.0, uv.y), height * 0.01); return vec4(mix(c.rgb, color, clamp(m * 1.2, 0.0, 0.92)), c.a); }''')
for k, n, c in (('xam', 'Sương xám', '#c9d1d9'), ('hong', 'Sương hồng', '#ffc2dc'), ('lam', 'Sương xanh lạnh', '#a8c8ff'), ('tim', 'Sương tím huyền ảo', '#c9a0ff'), ('vang', 'Sương vàng hoàng hôn', '#ffd9a0'), ('den', 'Khói đen', '#1a1a1a')):
    V('fogc', k, n, color=c)
V('fogc', 'day', 'Sương dày đặc', density=95, height=20)
V('fogc', 'day2', 'Sương sát đất', density=70, height=95)

F('sunrays', 'Tia nắng chiếu', '🌅', [P('angle', 'Hướng nguồn sáng', 0, 360, 135), P('rays', 'Số tia', 3, 30, 12), P('amount', 'Độ sáng', 0, 100, 60), P('speed', 'Tốc độ', 0, 20, 3), C('color', 'Màu nắng', '#ffe9a0')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float a = radians(angle); vec2 src = 0.5 + vec2(cos(a), sin(a)) * 0.75; vec2 d = (uv - src) * asp; float ang = atan(d.y, d.x); float t = u_time * speed * 0.2;
  float r1 = 0.5 + 0.5 * sin(ang * rays + t); float r2 = 0.5 + 0.5 * sin(ang * rays * 0.43 - t * 0.7 + 2.0); float k = r1 * r2; k = k * k; float fall = exp(-length(d) * 1.4); return vec4(scr(c.rgb, color * k * fall * amount * 0.018), c.a); }''')
for a, n in ((135, 'góc trên trái'), (45, 'góc trên phải'), (90, 'từ trên xuống'), (180, 'từ bên trái'), (0, 'từ bên phải'), (225, 'góc dưới trái')):
    V('sunrays', f'a{a}', f'Tia nắng {n}', angle=a)
for k, n, c in (('hong', 'Tia nắng hồng', '#ffb0d6'), ('lam', 'Tia sáng xanh', '#a8d8ff'), ('cam', 'Nắng chiều cam', '#ff9a50'), ('lanh', 'Ánh trăng lạnh', '#cfe4ff')):
    V('sunrays', k, n, color=c)

F('skytint', 'Đổi màu bầu trời', '🌄', [P('amount', 'Mức', 0, 100, 85), P('range', 'Độ rộng nhận diện trời', 0, 100, 55), P('top', 'Ưu tiên phần trên', 0, 100, 50), C('color', 'Màu đỉnh trời', '#ff7a3d'), C('color2', 'Màu chân trời', '#ffd9a0')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 h = rgb2hsv(c.rgb); float tb = 0.55 + range * 0.002; float sky = smoothstep(0.42 - range * 0.001, 0.5, h.x) * smoothstep(tb + 0.12, tb, h.x) * smoothstep(0.08, 0.3, h.y);
  float over = smoothstep(0.55, 0.85, luma(c.rgb)) * (1.0 - smoothstep(0.0, 0.25, h.y)) * smoothstep(0.35, 0.8, uv.y); sky = max(sky, over * range * 0.01); sky *= mix(1.0, smoothstep(0.2, 0.7, uv.y), top * 0.01);
  vec3 g = mix(color2, color, smoothstep(0.35, 1.0, uv.y)); vec3 t = g * (0.45 + luma(c.rgb) * 0.8); return vec4(mix(c.rgb, t, sky * amount * 0.01), c.a); }''')
_SKY = [('hoanghon', 'Hoàng hôn cam', '#ff7a3d', '#ffd9a0'), ('binhminh', 'Bình minh hồng', '#ff8fb8', '#ffe3a8'), ('tim', 'Trời tím', '#7c3aed', '#f0abfc'), ('ngoc', 'Trời xanh ngọc', '#14b8a6', '#a7f3d0'),
        ('rangchieu', 'Ráng chiều vàng', '#f59e0b', '#fde68a'), ('galaxy', 'Trời thiên hà', '#1e1b4b', '#7c3aed'), ('do', 'Trời đỏ rực', '#b91c1c', '#fb923c'), ('pastel', 'Pastel hồng – xanh', '#a5b4fc', '#fbcfe8'),
        ('aurora', 'Trời cực quang', '#065f46', '#34d399'), ('dem', 'Trời đêm', '#0b1030', '#1e3a8a'), ('keo', 'Trời kẹo bông', '#f9a8d4', '#bae6fd'), ('lua', 'Trời lửa', '#7f1d1d', '#fbbf24')]
for k, n, a, b in _SKY:
    V('skytint', k, n, color=a, color2=b)

F('auroraf', 'Cực quang', '🌌', [P('speed', 'Tốc độ', 0, 20, 3), P('amount', 'Độ sáng', 0, 100, 65), P('height', 'Độ cao dải', 20, 90, 65), P('width', 'Độ rộng dải', 5, 50, 18), C('color', 'Màu A', '#2ee86b'), C('color2', 'Màu B', '#9b5cff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.15; float asp = u_res.x / u_res.y; float cy = height * 0.01 + 0.08 * sin(uv.x * 3.0 * asp + t) + 0.06 * noise(vec2(uv.x * 4.0 * asp + t, 3.0)); float d = abs(uv.y - cy);
  float rib = smoothstep(width * 0.01, 0.0, d) * (0.5 + 0.5 * noise(vec2(uv.x * 25.0 * asp, t))); vec3 col = mix(color, color2, smoothstep(0.0, 1.0, (uv.y - cy) * 5.0 + 0.5)); return vec4(scr(c.rgb, col * rib * amount * 0.012), c.a); }''')
for k, n, a, b in (('luc', 'xanh lục', '#2ee86b', '#9b5cff'), ('hong', 'hồng tím', '#ff5fb0', '#7c3aed'), ('lam', 'lam ngọc', '#22eaff', '#2563eb'), ('vang', 'vàng lục', '#c8ff5a', '#2ee86b'), ('do', 'đỏ cam', '#ff2d4a', '#ff8a1f'), ('cau', 'cầu vồng', '#ff2bd6', '#22eaff')):
    V('auroraf', k, f'Cực quang {n}', color=a, color2=b)

F('caustic', 'Ánh nước loang', '🌊', [P('scale', 'Cỡ vân', 1, 20, 6), P('speed', 'Tốc độ', 0, 20, 4), P('amount', 'Độ sáng', 0, 100, 55), C('color', 'Màu', '#9ee8ff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 q = uv * vec2(u_res.x / u_res.y, 1.0) * scale; float t = u_time * speed * 0.25;
  for (int i = 0; i < 3; i++) { float fi = float(i); q += 0.6 * vec2(sin(q.y * 1.3 + t * (1.0 + fi * 0.3) + fi), cos(q.x * 1.1 - t * 0.8 + fi * 2.0)); }
  float a = 1.0 - abs(sin(q.x * 1.3 + q.y * 0.7)); float b = 1.0 - abs(sin(q.y * 1.5 - q.x * 0.4)); float k = clamp(a * a * a * a * a * a + b * b * b * b * b * b, 0.0, 1.0);
  return vec4(scr(c.rgb, color * k * amount * 0.012), c.a); }''')
for k, n, cc in (('xanh', 'Ánh hồ bơi', '#9ee8ff'), ('vang', 'Ánh nắng dưới nước', '#ffe9a0'), ('luc', 'Ánh suối rừng', '#9bffb8'), ('hong', 'Ánh nước hồng', '#ffb0d6'), ('trang', 'Ánh nước trắng', '#ffffff')):
    V('caustic', k, n, color=cc)
V('caustic', 'min', 'Ánh nước vân mịn', scale=14)

F('cloudshade', 'Bóng mây trôi', '☁️', [P('speed', 'Tốc độ', 0, 20, 3), P('scale', 'Cỡ mây', 1, 10, 3), P('amount', 'Độ đậm', 0, 100, 45)], '''
float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 3.3; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float f = fb(vec2(uv.x * u_res.x / u_res.y, uv.y) * scale + u_time * speed * 0.03); float m = smoothstep(0.35, 0.7, f); return vec4(c.rgb * (1.0 - m * amount * 0.008) + m * 0.0, c.a); }''')
V('cloudshade', 'to', 'Bóng mây lớn', scale=1.5)
V('cloudshade', 'nhanh', 'Bóng mây bay nhanh', speed=12)

# ======================= ĐIỆN ẢNH =======================
pc = Pack('Điện ảnh'); PACKS['cine'] = pc
F, V = pc.fam, pc.var
F('anamstreak', 'Vệt sáng anamorphic', '➖', [P('thr', 'Ngưỡng sáng', 0, 100, 72), P('lenx', 'Độ dài vệt', 1, 100, 50), P('amount', 'Độ sáng', 0, 100, 45), C('color', 'Màu vệt', '#6aa8ff')], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0); float t = thr * 0.01; float st = lenx * 0.0016;
  for (int i = 1; i < 13; i++) { float fi = float(i); float w = exp(-fi * 0.22); b += (max(tex(uv + vec2(st * fi, 0.0)).rgb - t, 0.0) + max(tex(uv - vec2(st * fi, 0.0)).rgb - t, 0.0)) * w; }
  b = vec3(luma(b)) * color * 2.0; return vec4(scr(c.rgb, b * amount * 0.014), c.a); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('anamstreak', ck[0], f'Vệt anamorphic {n.lower()}', color=c)
V('anamstreak', 'dai', 'Vệt anamorphic dài', lenx=95, amount=75)
V('anamstreak', 'nhe', 'Vệt anamorphic nhẹ', amount=30, lenx=30)
V('anamstreak', 'nhay', 'Vệt anamorphic nhạy sáng', thr=30)

FX = {}
for p in PACKS.values():
    FX.update(p.out())
