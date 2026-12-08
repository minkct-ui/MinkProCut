# Kho 1.9 – Chuyển cảnh: các “gia đình” GLSL tự viết + biến thể (use/def). Danh mục theo CapCut:
# Trượt, Camera, Làm mờ, Chia khung, Mặt nạ, Glitch, Ánh sáng, Đồ hoạ động (MG), Biến dạng, Quét.
from fxd_lib import P, C, PAL, PALD


class TPack:
    def __init__(self):
        self.tr = {}
        self.n_fam = 0

    def fam(self, key, name, icon, cat, params, glsl):
        self.tr[key] = {'name': name, 'cat': cat, 'icon': icon, 'params': params, 'glsl': glsl.strip()}
        self.n_fam += 1

    def var(self, fam, key, name, icon=None, cat=None, **defs):
        base = self.tr[fam]
        d = {'name': name, 'cat': cat or base['cat'], 'icon': icon or base['icon'], 'use': fam}
        if defs: d['def'] = defs
        self.tr[f'{fam}_{key}'] = d


tp = TPack()
F, V = tp.fam, tp.var
INR = 'bool inR(vec2 u){ return u.x >= 0.0 && u.x <= 1.0 && u.y >= 0.0 && u.y <= 1.0; }\n'
# 8 hình (id 0..7) dùng chung cho mặt nạ: tròn, tim, sao, thoi, lục giác, tam giác, dấu cộng, mắt
SHP = '''
float shpT(vec2 p, float k){
  if (k < 0.5) return length(p) - 1.0;
  if (k < 1.5) { vec2 q = vec2(p.x * 1.15, p.y * 1.15 + 0.12); float a = q.x * q.x + q.y * q.y - 1.0; return (a * a * a - q.x * q.x * q.y * q.y * q.y) * 0.35; }
  if (k < 2.5) { float an = atan(p.y, p.x); return (length(p) - mix(0.38, 1.05, pow(abs(cos(2.5 * an)), 2.0))) * 0.8; }
  if (k < 3.5) return (abs(p.x) * 0.8 + abs(p.y) - 1.0) * 0.7;
  if (k < 4.5) { vec2 q = abs(p); return max(q.x * 0.866 + q.y * 0.5, q.y) - 0.9; }
  if (k < 5.5) return max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) - 0.5;
  if (k < 6.5) return min(max(abs(p.x) - 1.0, abs(p.y) - 0.35), max(abs(p.y) - 1.0, abs(p.x) - 0.35));
  return (length(vec2(p.x * 0.7, p.y * 1.6)) - 1.0) * 0.6;
}
float shK(float k){ return k < 0.5 ? 2.2 : k < 1.5 ? 3.4 : k < 2.5 ? 5.6 : k < 3.5 ? 2.7 : k < 4.5 ? 2.6 : k < 5.5 ? 4.6 : k < 6.5 ? 6.0 : 4.2; }
'''
SHAPE_NAMES = ['Tròn', 'Tim', 'Sao', 'Thoi', 'Lục giác', 'Tam giác', 'Dấu cộng', 'Mắt']
SHAPE_ICONS = ['⭕', '💗', '⭐', '🔶', '⬢', '🔺', '➕', '👁️']

# =============== TRƯỢT ===============
F('slidedir', 'Trượt theo hướng', '➡️', 'Trượt & đẩy', [P('angle', 'Hướng (°)', 0, 360, 0), P('mode', 'Kiểu (0 đẩy, 1 phủ, 2 mở lộ)', 0, 2, 0), P('blur', 'Mờ chuyển động', 0, 100, 50)], INR + '''
vec4 comp(vec2 uv, vec2 dir, float ext, float p, float md){ vec2 o = uv - dir * p * ext; vec2 n = uv - dir * (p - 1.0) * ext;
  if (md < 0.5) { if (inR(o)) return getFromColor(o); if (inR(n)) return getToColor(n); return getToColor(uv); }
  if (md < 1.5) { if (inR(n)) return getToColor(n); return getFromColor(uv); }
  if (inR(o)) return getFromColor(o); return getToColor(uv); }
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float ext = abs(dir.x) + abs(dir.y); float bl = blur * 0.00028 * sin(p * 3.14159);
  vec4 s = vec4(0.0); for (int i = 0; i < 9; i++) { float t = float(i) / 8.0 - 0.5; s += comp(uv + dir * bl * t * 14.0, dir, ext, p, mode); } return s / 9.0; }''')
_DIRS = [(0, 'sang phải', '➡️'), (180, 'sang trái', '⬅️'), (90, 'lên trên', '⬆️'), (270, 'xuống dưới', '⬇️'), (45, 'chéo lên phải', '↗️'), (135, 'chéo lên trái', '↖️'), (315, 'chéo xuống phải', '↘️'), (225, 'chéo xuống trái', '↙️')]
for a, n, ic in _DIRS:
    V('slidedir', f'p{a}', f'Đẩy mờ {n}', ic, angle=a, mode=0)
    V('slidedir', f'c{a}', f'Phủ trượt {n}', ic, angle=a, mode=1, blur=30)
V('slidedir', 'lo', 'Mở lộ sang phải', '🪟', angle=0, mode=2)
V('slidedir', 'lo2', 'Mở lộ sang trái', '🪟', angle=180, mode=2)
V('slidedir', 'lo3', 'Mở lộ lên trên', '🪟', angle=90, mode=2)
V('slidedir', 'lo4', 'Mở lộ xuống dưới', '🪟', angle=270, mode=2)
V('slidedir', 'whip', 'Quét máy ảnh cực nhanh', '💨', angle=0, mode=0, blur=100)
V('slidedir', 'whipv', 'Quét máy ảnh dọc', '💨', angle=90, mode=0, blur=100)

# =============== CAMERA ===============
F('zoomdir', 'Zoom camera', '🔍', 'Camera', [P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('strength', 'Độ mạnh', 0, 100, 60), P('mode', 'Hướng (0 vào, 1 ra)', 0, 1, 0)], '''
vec4 transition(vec2 uv){ float p = progress; vec2 ce = vec2(cx, cy) * 0.01; float k = sin(p * 3.14159) * strength * 0.01; float dn = mode < 0.5 ? 1.0 : -1.0; vec4 a = vec4(0.0), b = vec4(0.0);
  for (int i = 0; i < 10; i++) { float t = float(i) / 9.0; vec2 q = mir(ce + (uv - ce) * (1.0 - dn * k * 0.4 * t)); a += getFromColor(q); b += getToColor(q); } return mix(a / 10.0, b / 10.0, smoothstep(0.35, 0.65, p)); }''')
for k, n, x, y in (('tam', 'giữa', 50, 50), ('gtt', 'góc trên trái', 10, 90), ('gtp', 'góc trên phải', 90, 90), ('gdt', 'góc dưới trái', 10, 10), ('gdp', 'góc dưới phải', 90, 10)):
    V('zoomdir', f'v{k}', f'Zoom vào {n}', '🔍', cx=x, cy=y, mode=0)
    V('zoomdir', f'r{k}', f'Zoom ra {n}', '🔭', cx=x, cy=y, mode=1)
V('zoomdir', 'manh', 'Zoom vào cực mạnh', '🚀', strength=100)
V('zoomdir', 'ra_manh', 'Zoom ra cực mạnh', '🚀', strength=100, mode=1)
V('zoomdir', 'nhe', 'Zoom vào nhẹ', '🔍', strength=25)

F('spinzoom', 'Xoay + zoom', '🌀', 'Camera', [P('turn', 'Góc xoay (°)', -360, 360, 90), P('zoom', 'Phóng (%)', 0, 200, 30), P('blur', 'Mờ xoay', 0, 100, 40)], '''
vec2 rz(vec2 uv, float a, float z){ float asp = u_res.x / u_res.y; vec2 p = (uv - 0.5) * vec2(asp, 1.0); p = rot2(a) * p / z; return mir(p / vec2(asp, 1.0) + 0.5); }
vec4 transition(vec2 uv){ float p = progress; float e = ease(p); float a = radians(turn); float z = zoom * 0.01; vec4 f = vec4(0.0), t = vec4(0.0);
  for (int i = 0; i < 7; i++) { float k = (float(i) / 6.0 - 0.5) * blur * 0.016 * sin(p * 3.14159); f += getFromColor(rz(uv, a * e + k, 1.0 + z * e)); t += getToColor(rz(uv, -a * (1.0 - e) + k, 1.0 + z * (1.0 - e))); }
  return mix(f / 7.0, t / 7.0, smoothstep(0.4, 0.6, p)); }''')
V('spinzoom', 'cw', 'Xoay thuận 90°', '🔄', turn=90)
V('spinzoom', 'ccw', 'Xoay ngược 90°', '🔃', turn=-90)
V('spinzoom', 'm180', 'Xoay nửa vòng', '🔄', turn=180, zoom=60)
V('spinzoom', 'm360', 'Xoay cả vòng', '🌀', turn=360, zoom=80)
V('spinzoom', 'nhe', 'Xoay nhẹ 15°', '🔄', turn=15, zoom=10, blur=15)
V('spinzoom', 'dung', 'Lật xoay 180° mờ', '🌀', turn=-180, zoom=40, blur=90)
V('spinzoom', 'zoom', 'Phóng xoay mạnh', '🌪️', turn=45, zoom=150)

F('camshake', 'Rung máy chuyển cảnh', '📳', 'Camera', [P('amount', 'Biên độ', 0, 100, 60), P('angle', 'Hướng (°)', 0, 360, 0), P('split', 'Tách màu', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float s = sin(p * 80.0) + 0.5 * sin(p * 137.0 + 1.0);
  vec2 off = dir * s * amount * 0.0007 * k; float z = 1.0 + k * 0.08; vec2 q = 0.5 + (uv - 0.5) / z + off; float sp = split * 0.0004 * k; float m = smoothstep(0.42, 0.58, p);
  return vec4(mix(getFromColor(mir(q + vec2(sp, 0.0))).r, getToColor(mir(q + vec2(sp, 0.0))).r, m), mix(getFromColor(mir(q)).g, getToColor(mir(q)).g, m), mix(getFromColor(mir(q - vec2(sp, 0.0))).b, getToColor(mir(q - vec2(sp, 0.0))).b, m), 1.0); }''')
V('camshake', 'doc', 'Rung dọc', '📳', angle=90)
V('camshake', 'manh', 'Động đất', '🌋', amount=100, split=70)
V('camshake', 'nhe', 'Rung nhẹ', '📳', amount=25, split=10)
V('camshake', 'cheo', 'Rung chéo', '📳', angle=45)

# =============== LÀM MỜ ===============
F('blurdir', 'Mờ chuyển cảnh', '🌫️', 'Làm mờ', [P('mode', 'Kiểu (0 zoom,1 xoay,2 ngang,3 dọc)', 0, 3, 0), P('amount', 'Độ mờ', 0, 100, 60), P('soft', 'Độ mềm chuyển', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; float k = sin(p * 3.14159) * amount * 0.01; vec4 a = vec4(0.0), b = vec4(0.0);
  for (int i = 0; i < 10; i++) { float t = float(i) / 9.0 - 0.5; vec2 q; if (mode < 0.5) q = 0.5 + (uv - 0.5) * (1.0 - k * 0.4 * (t + 0.5)); else if (mode < 1.5) { vec2 d = (uv - 0.5) * vec2(asp, 1.0); d = rot2(k * t * 0.8) * d; q = d / vec2(asp, 1.0) + 0.5; }
    else if (mode < 2.5) q = uv + vec2(k * t * 0.25, 0.0); else q = uv + vec2(0.0, k * t * 0.25); q = mir(q); a += getFromColor(q); b += getToColor(q); }
  return mix(a / 10.0, b / 10.0, smoothstep(0.5 - soft * 0.004, 0.5 + soft * 0.004 + 0.0001, p)); }''')
V('blurdir', 'zoomn', 'Mờ zoom nhẹ', '🌫️', amount=30)
V('blurdir', 'zoomm', 'Mờ zoom mạnh', '🌫️', amount=100)
V('blurdir', 'xoay', 'Mờ xoay', '🌀', mode=1)
V('blurdir', 'xoaym', 'Mờ xoay mạnh', '🌀', mode=1, amount=100)
V('blurdir', 'ngang', 'Mờ ngang', '↔️', mode=2)
V('blurdir', 'ngangm', 'Mờ ngang mạnh', '↔️', mode=2, amount=100)
V('blurdir', 'doc', 'Mờ dọc', '↕️', mode=3)
V('blurdir', 'docm', 'Mờ dọc mạnh', '↕️', mode=3, amount=100)
V('blurdir', 'cat', 'Mờ rồi cắt nhanh', '✂️', soft=5, amount=80)

# =============== CHIA KHUNG ===============
F('splitgrid', 'Chia dải', '🎞️', 'Chia khung', [P('n', 'Số dải', 2, 30, 8), P('angle', 'Góc (°)', 0, 180, 0), P('stagger', 'Trễ giữa các dải', 0, 90, 50), P('order', 'Thứ tự (0 tuần tự, 1 ngẫu nhiên, 2 xen kẽ)', 0, 2, 0)], '''
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; float a = radians(angle); vec2 ex = vec2(abs(cos(a)) * asp + abs(sin(a)), abs(sin(a)) * asp + abs(cos(a)));
  vec2 u = rot2(a) * ((uv - 0.5) * vec2(asp, 1.0)) / ex + 0.5; float id = clamp(floor(u.y * n), 0.0, n - 1.0); float del = order > 0.5 && order < 1.5 ? rand(vec2(id, 3.0)) : id / max(n - 1.0, 1.0);
  float st = stagger * 0.01; float pp = clamp((p - del * st) / (1.0 - st), 0.0, 1.0); pp = pp * pp * (3.0 - 2.0 * pp); float x = order > 1.5 && mod(id, 2.0) > 0.5 ? 1.0 - u.x : u.x;
  float m = 1.0 - smoothstep(pp - 0.01, pp + 0.01, x); m *= step(0.001, pp); m = max(m, step(0.999, pp)); return mixFT(uv, m); }''')
_SG = [('ngang8', 'Chia dải ngang', 0, 8, 50, 0), ('ngang16', 'Chia dải ngang mịn', 0, 16, 40, 0), ('ngang4', 'Chia 4 dải ngang', 0, 4, 40, 0), ('doc8', 'Chia dải dọc', 90, 8, 50, 0), ('doc16', 'Chia dải dọc mịn', 90, 16, 40, 0),
       ('doc4', 'Chia 4 dải dọc', 90, 4, 40, 0), ('ngaunhien', 'Dải ngang ngẫu nhiên', 0, 12, 70, 1), ('ngaunhien2', 'Dải dọc ngẫu nhiên', 90, 12, 70, 1), ('xenke', 'Dải xen kẽ ngang', 0, 10, 20, 2),
       ('xenke2', 'Dải xen kẽ dọc', 90, 10, 20, 2), ('cheo', 'Dải chéo', 45, 10, 50, 0), ('cheo2', 'Dải chéo ngược', 135, 10, 50, 0), ('cheonn', 'Dải chéo ngẫu nhiên', 45, 14, 70, 1), ('sat', 'Dải đồng loạt', 0, 8, 0, 0)]
for k, n, a, nn, st, o in _SG:
    V('splitgrid', k, n, '🎞️', angle=a, n=nn, stagger=st, order=o)

F('splitdoor', 'Tách khung', '🚪', 'Chia khung', [P('orient', 'Kiểu (0 tách ngang, 1 tách dọc, 2 bốn góc)', 0, 2, 0), P('shade', 'Tối cảnh sau', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float h = p * 0.5; vec4 res = getToColor(uv); res.rgb *= 1.0 - shade * 0.01 * (1.0 - p) * 0.8;
  if (orient < 0.5) { if (uv.y > 0.5 + h) res = getFromColor(vec2(uv.x, uv.y - h)); else if (uv.y < 0.5 - h) res = getFromColor(vec2(uv.x, uv.y + h)); }
  else if (orient < 1.5) { if (uv.x > 0.5 + h) res = getFromColor(vec2(uv.x - h, uv.y)); else if (uv.x < 0.5 - h) res = getFromColor(vec2(uv.x + h, uv.y)); }
  else if (abs(uv.x - 0.5) >= h && abs(uv.y - 0.5) >= h) { vec2 sg = vec2(uv.x > 0.5 ? 1.0 : -1.0, uv.y > 0.5 ? 1.0 : -1.0); res = getFromColor(uv - sg * h); }
  return res; }''')
V('splitdoor', 'doc', 'Tách đôi dọc', '↔️', orient=1)
V('splitdoor', 'bon', 'Tách bốn góc', '✖️', orient=2)
V('splitdoor', 'sang', 'Tách ngang cảnh sáng', '🚪', shade=0)
V('splitdoor', 'toi', 'Tách ngang cảnh tối', '🚪', shade=90)

# =============== MẶT NẠ HÌNH ===============
F('shapeopen', 'Mặt nạ hình mở/đóng', '⭕', 'Mặt nạ', [P('shape', 'Hình (0 tròn,1 tim,2 sao,3 thoi,4 lục giác,5 tam giác,6 cộng,7 mắt)', 0, 7, 0), P('mode', 'Kiểu (0 mở, 1 đóng)', 0, 1, 0), P('soft', 'Độ mềm', 0, 100, 15), P('spin', 'Xoay (°)', -360, 360, 0)], SHP + '''
vec4 transition(vec2 uv){ float p = ease(progress); float asp = u_res.x / u_res.y; vec2 q = rot2(radians(spin) * (1.0 - p)) * ((uv - 0.5) * vec2(asp, 1.0) * 2.0);
  float R = (mode < 0.5 ? p : 1.0 - p) * shK(shape) + 0.001; float d = shpT(q / R, shape); float w = 0.02 + soft * 0.004; float ins = sm(d, w);
  if (mode < 0.5) { ins = max(ins, smoothstep(0.93, 1.0, p)); ins *= smoothstep(0.0, 0.02, p); return mixFT(uv, ins); }
  ins = max(ins, smoothstep(0.07, 0.0, p)); ins *= smoothstep(1.0, 0.98, p); return mixFT(uv, 1.0 - ins); }''')
for i in range(8):
    V('shapeopen', f'm{i}', f'Mở hình {SHAPE_NAMES[i].lower()}', SHAPE_ICONS[i], shape=i, mode=0)
    V('shapeopen', f'd{i}', f'Đóng hình {SHAPE_NAMES[i].lower()}', SHAPE_ICONS[i], shape=i, mode=1)
V('shapeopen', 'xoay_tim', 'Tim xoáy mở', '💗', shape=1, spin=180)
V('shapeopen', 'xoay_sao', 'Sao xoáy mở', '🌟', shape=2, spin=360)
V('shapeopen', 'xoay_thoi', 'Thoi xoay mở', '🔶', shape=3, spin=90)
V('shapeopen', 'cung', 'Tim mở mép cứng', '💗', shape=1, soft=0)
V('shapeopen', 'mem', 'Tròn mở mép mềm', '⭕', shape=0, soft=100)

F('mosaicgrow', 'Ô lưới nở hình', '🔳', 'Mặt nạ', [P('grid', 'Số ô', 3, 40, 12), P('shape', 'Hình (0 tròn,1 tim,2 sao,3 thoi,4 lục giác,5 tam giác,6 cộng)', 0, 6, 0), P('order', 'Thứ tự (0 ngẫu nhiên,1 chéo,2 từ tâm,3 hàng)', 0, 3, 0), P('spread', 'Độ so le', 0, 100, 60)], SHP + '''
float kg(float k){ return k < 0.5 ? 1.5 : k < 1.5 ? 2.3 : k < 2.5 ? 3.2 : k < 3.5 ? 2.0 : k < 4.5 ? 1.7 : k < 5.5 ? 3.2 : 3.6; }
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; vec2 g = vec2(grid * asp, grid); vec2 id = floor(uv * g); vec2 f = fract(uv * g) - 0.5; vec2 nid = id / g; float key;
  if (order < 0.5) key = rand(id); else if (order < 1.5) key = (nid.x + nid.y) * 0.5; else if (order < 2.5) key = length((nid - 0.5) * vec2(asp, 1.0)) / (0.5 * length(vec2(asp, 1.0))); else key = nid.y;
  key = clamp(key, 0.0, 1.0); float sp = spread * 0.01; float c = clamp(p * (1.0 + sp) - key * sp, 0.0, 1.0); float R = c * kg(shape) + 0.001; float d = shpT(f * 2.0 / R, shape); float m = sm(d, 0.05); m = max(m, smoothstep(0.9, 1.0, c)); m *= smoothstep(0.0, 0.02, c);
  return mixFT(uv, m); }''')
for i in range(7):
    V('mosaicgrow', f'r{i}', f'Ô {SHAPE_NAMES[i].lower()} nở ngẫu nhiên', SHAPE_ICONS[i], shape=i, order=0)
    V('mosaicgrow', f'c{i}', f'Ô {SHAPE_NAMES[i].lower()} nở lan chéo', SHAPE_ICONS[i], shape=i, order=1)
V('mosaicgrow', 'tam', 'Ô tròn nở từ tâm', '⭕', shape=0, order=2)
V('mosaicgrow', 'tamtim', 'Ô tim nở từ tâm', '💗', shape=1, order=2)
V('mosaicgrow', 'hang', 'Ô vuông nở theo hàng', '🟦', shape=3, order=3)
V('mosaicgrow', 'min', 'Chấm tròn li ti nở', '⚪', grid=36, shape=0, spread=80)
V('mosaicgrow', 'to', 'Ô lớn nở', '⚫', grid=4, shape=0)

# =============== GLITCH ===============
F('glitchtrans', 'Glitch chuyển cảnh', '📟', 'Glitch & TV', [P('bands', 'Số dải', 4, 60, 20), P('amount', 'Độ lệch', 0, 100, 60), P('split', 'Tách màu', 0, 100, 50), P('mode', 'Kiểu (0 ngang,1 dọc,2 khối)', 0, 2, 0)], '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); float t = floor(p * 24.0); vec2 q = uv; float id;
  if (mode < 0.5) id = floor(uv.y * bands); else if (mode < 1.5) id = floor(uv.x * bands); else id = floor(uv.x * bands) + floor(uv.y * bands) * 57.0;
  float h = rand(vec2(id, t)); float on = step(0.5, rand(vec2(id * 1.7, t + 3.0))) * k * 1.6; float sh = (h - 0.5) * amount * 0.0025 * on;
  if (mode < 0.5) q.x += sh; else if (mode < 1.5) q.y += sh; else q += vec2(sh, (rand(vec2(id, t + 9.0)) - 0.5) * amount * 0.0025 * on);
  float thr = 0.3 + 0.4 * rand(vec2(id, 5.0)); float m = step(thr, p); float sp = split * 0.0006 * k; q = mir(q);
  return vec4(mix(getFromColor(q + vec2(sp, 0.0)).r, getToColor(q + vec2(sp, 0.0)).r, m), mix(getFromColor(q).g, getToColor(q).g, m), mix(getFromColor(q - vec2(sp, 0.0)).b, getToColor(q - vec2(sp, 0.0)).b, m), 1.0); }''')
V('glitchtrans', 'doc', 'Glitch dải dọc', '📟', mode=1)
V('glitchtrans', 'khoi', 'Glitch khối', '🟦', mode=2)
V('glitchtrans', 'min', 'Glitch dải mịn', '📟', bands=55, amount=40)
V('glitchtrans', 'to', 'Glitch dải to', '📟', bands=6, amount=80)
V('glitchtrans', 'manh', 'Glitch cực mạnh', '⚡', amount=100, split=100)
V('glitchtrans', 'nhe', 'Glitch nhẹ', '📟', amount=20, split=20)
V('glitchtrans', 'khoimin', 'Glitch khối nhỏ', '🟦', mode=2, bands=40)
V('glitchtrans', 'khoito', 'Glitch khối lớn', '🟦', mode=2, bands=8, amount=90)

F('rgbtrans', 'Tách màu RGB chuyển cảnh', '🌈', 'Glitch & TV', [P('angle', 'Hướng (°)', 0, 360, 0), P('amount', 'Độ lệch', 0, 100, 60), P('spread', 'Lệch thời gian giữa kênh', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = progress; float k = sin(p * 3.14159); float a = radians(angle); vec2 o = vec2(cos(a), sin(a) * u_res.x / u_res.y) * amount * 0.0008 * k; float sp = spread * 0.002;
  float mr = smoothstep(0.4 - sp, 0.6 - sp, p); float mg = smoothstep(0.4, 0.6, p); float mb = smoothstep(0.4 + sp, 0.6 + sp, p);
  return vec4(mix(getFromColor(uv + o).r, getToColor(uv + o).r, mr), mix(getFromColor(uv).g, getToColor(uv).g, mg), mix(getFromColor(uv - o).b, getToColor(uv - o).b, mb), 1.0); }''')
for a, n in ((90, 'dọc'), (45, 'chéo'), (135, 'chéo ngược')):
    V('rgbtrans', f'a{a}', f'Tách màu {n}', '🌈', angle=a)
V('rgbtrans', 'manh', 'Tách màu mạnh', '🌈', amount=100, spread=70)
V('rgbtrans', 'nhe', 'Tách màu nhẹ', '🌈', amount=25, spread=15)
V('rgbtrans', 'lech', 'Tách màu lệch pha', '🌈', spread=100)

# =============== ÁNH SÁNG ===============
SCR = 'vec3 scr(vec3 a, vec3 b){ return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }\n'
F('lightleaktr', 'Rò sáng chuyển cảnh', '🌅', 'Ánh sáng & màu', [P('angle', 'Hướng (°)', 0, 360, 45), P('spread', 'Độ lan', 5, 100, 55), P('amount', 'Độ sáng', 0, 100, 90), C('color', 'Màu A', '#ff7a3d'), C('color2', 'Màu B', '#ffd60a')], SCR + '''
vec4 transition(vec2 uv){ float p = progress; float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float s = dot((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0), dir) * 0.55 + 0.5; float thr = p * 1.7 - 0.35; float m = smoothstep(-0.12, 0.12, thr - s);
  vec4 base = mixFT(uv, m); float d = abs(thr - s); float w = 0.06 + spread * 0.004; float band = exp(-d / w); vec3 col = mix(color, color2, clamp(s, 0.0, 1.0)); float k = sin(clamp(p, 0.0, 1.0) * 3.14159);
  vec3 L = col * band * amount * 0.012 + vec3(1.0, 0.95, 0.85) * exp(-d / (w * 0.25)) * 0.35 * k; return vec4(scr(base.rgb, L), 1.0); }''')
_LL = [('cam', 'Rò sáng cam vàng', '#ff7a3d', '#ffd60a'), ('hong', 'Rò sáng hồng tím', '#ff5fb0', '#9b5cff'), ('xanh', 'Rò sáng xanh lạnh', '#22eaff', '#1fa2ff'), ('luc', 'Rò sáng xanh lục', '#2ee86b', '#c8ff5a'),
       ('do', 'Rò sáng đỏ rực', '#ff2d4a', '#ff8a1f'), ('tim', 'Rò sáng tím mộng', '#9b5cff', '#ff2bd6'), ('trang', 'Rò sáng trắng', '#ffffff', '#fff2cc'), ('vang', 'Rò sáng vàng kim', '#ffc94a', '#fff2b0'),
       ('cau', 'Rò sáng cầu vồng', '#ff2d4a', '#1fa2ff'), ('ngoc', 'Rò sáng ngọc', '#14e0c4', '#9bffb8'), ('phim', 'Rò sáng phim cũ', '#ff6a1f', '#ffb84a'), ('dao', 'Rò sáng đào', '#ffa07a', '#ffe0c0')]
for k, n, a, b in _LL:
    V('lightleaktr', k, n, '🌅', color=a, color2=b)
V('lightleaktr', 'doc', 'Rò sáng quét dọc', '🌅', angle=90)
V('lightleaktr', 'trai', 'Rò sáng từ phải sang trái', '🌅', angle=180)
V('lightleaktr', 'rong', 'Rò sáng lan rộng', '🌅', spread=100)

F('glowdip', 'Chớp sáng màu', '⚡', 'Ánh sáng & màu', [P('amount', 'Độ sáng', 0, 100, 90), P('sharp', 'Độ gắt', 1, 100, 40), P('zoom', 'Zoom nảy', 0, 100, 20), C('color', 'Màu chớp', '#ffffff')], SCR + '''
vec4 transition(vec2 uv){ float p = progress; float k = exp(-abs(p - 0.5) * (4.0 + sharp * 0.3)); vec2 q = 0.5 + (uv - 0.5) * (1.0 - k * zoom * 0.002); vec4 c = mix(getFromColor(q), getToColor(q), smoothstep(0.45, 0.55, p));
  return vec4(scr(c.rgb, color * k * amount * 0.014), 1.0); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('glowdip', ck[0], f'Chớp sáng {n.lower()}', '⚡', color=c)
V('glowdip', 'nhe', 'Chớp sáng dịu', '⚡', sharp=8, amount=60)
V('glowdip', 'gat', 'Chớp sáng gắt', '⚡', sharp=100, amount=100, zoom=60)

F('lightstreak', 'Vệt sáng quét', '🔦', 'Ánh sáng & màu', [P('angle', 'Hướng (°)', 0, 360, 35), P('width', 'Độ rộng', 2, 60, 14), P('amount', 'Độ sáng', 0, 100, 85), C('color', 'Màu', '#ffffff')], SCR + '''
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float s = dot((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0), dir) * 0.55 + 0.5; float thr = mix(-0.1, 1.1, p); float m = smoothstep(-0.015, 0.015, thr - s);
  float d = abs(thr - s); float k = smoothstep(width * 0.004, 0.0, d) + exp(-d * 8.0) * 0.18; return vec4(scr(mixFT(uv, m).rgb, color * k * amount * 0.012), 1.0); }''')
for ck in ('trang', 'hong', 'cyan', 'vang', 'tim', 'la', 'do', 'cam'):
    n, c = PALD[ck]
    V('lightstreak', ck, f'Vệt sáng {n.lower()}', '🔦', color=c)
for a, n in ((0, 'ngang →'), (90, 'dọc ↑'), (180, 'ngang ←'), (270, 'dọc ↓')):
    V('lightstreak', f'a{a}', f'Vệt sáng quét {n}', '🔦', angle=a)
V('lightstreak', 'day', 'Vệt sáng bản rộng', '🔦', width=50, amount=60)

F('burntr', 'Cháy tan viền lửa', '🔥', 'Ánh sáng & màu', [P('scale', 'Cỡ vân', 1, 20, 6), P('edge', 'Độ dày viền', 1, 100, 25), P('amount', 'Độ sáng viền', 0, 100, 80), C('color', 'Màu ngoài', '#ff5a1f'), C('color2', 'Màu lõi', '#ffe680')], SCR + '''
vec4 transition(vec2 uv){ float p = progress; float n = clamp((fbm(uv * scale + 3.0) - 0.15) / 0.7, 0.0, 1.0); float w = edge * 0.0015 + 0.004; float thr = p * (1.0 + 2.0 * w) - w; float d = thr - n; float m = smoothstep(0.0, 0.01, d);
  float g = smoothstep(w, 0.0, abs(d)); vec3 col = mix(color, color2, g * g); return vec4(scr(mixFT(uv, m).rgb, col * g * amount * 0.014), 1.0); }''')
for k, n, a, b in (('lua', 'Cháy lửa cam', '#ff5a1f', '#ffe680'), ('ma', 'Cháy lửa ma xanh', '#22eaff', '#e0ffff'), ('tim', 'Cháy lửa tím', '#9b5cff', '#ffd0ff'), ('vang', 'Tan vàng kim', '#ffc94a', '#ffffff'),
                   ('do', 'Cháy đỏ máu', '#b0102a', '#ff8a6a'), ('luc', 'Tan lục độc', '#2ee86b', '#eaffc0'), ('hong', 'Tan hồng kẹo', '#ff5fb0', '#ffe0f0'), ('dien', 'Tan tia điện', '#ffffff', '#9ad0ff')):
    V('burntr', k, n, '🔥', color=a, color2=b)
V('burntr', 'min', 'Cháy vân mịn', '🔥', scale=14, edge=15)
V('burntr', 'to', 'Cháy vân lớn', '🔥', scale=2.5, edge=40)
V('burntr', 'tan', 'Hoà tan nhiễu (không viền)', '🫧', amount=0)

# =============== ĐỒ HOẠ ĐỘNG (MG) ===============
F('mgstripes', 'MG: dải màu quét', '🎨', 'Đồ hoạ động (MG)', [P('n', 'Số dải', 2, 20, 6), P('angle', 'Góc (°)', 0, 180, 0), P('delay', 'Trễ giữa dải', 0, 80, 40), C('color', 'Màu 1', '#ff5fb0'), C('color2', 'Màu 2', '#1fa2ff'), C('color3', 'Màu 3', '#ffd60a')], '''
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; float a = radians(angle); vec2 ex = vec2(abs(cos(a)) * asp + abs(sin(a)), abs(sin(a)) * asp + abs(cos(a))); vec2 u = rot2(a) * ((uv - 0.5) * vec2(asp, 1.0)) / ex + 0.5;
  float id = clamp(floor(u.y * n), 0.0, n - 1.0); float dl = delay * 0.01; float q = id / max(n - 1.0, 1.0); float g1 = clamp((p * 2.0 - q * dl) / (1.0 - dl), 0.0, 1.0); float g2 = clamp(((p - 0.5) * 2.0 - q * dl) / (1.0 - dl), 0.0, 1.0);
  float ci = mod(id, 3.0); vec3 col = ci < 0.5 ? color : ci < 1.5 ? color2 : color3; float cv;
  if (p < 0.5) { cv = (1.0 - smoothstep(g1 - 0.004, g1 + 0.004, u.x)) * step(0.0005, g1); return mix(getFromColor(uv), vec4(col, 1.0), cv); }
  cv = smoothstep(g2 - 0.004, g2 + 0.004, u.x) * step(g2, 0.9995); return mix(getToColor(uv), vec4(col, 1.0), cv); }''')
_MG = [('hong', 'Hồng – Lam – Vàng', '#ff5fb0', '#1fa2ff', '#ffd60a'), ('neon', 'Neon hồng – cyan – tím', '#ff2bd6', '#22eaff', '#9b5cff'), ('do', 'Đỏ – Trắng – Đen', '#ff2d4a', '#ffffff', '#111111'),
       ('xanh', 'Lam – Ngọc – Trắng', '#1fa2ff', '#14e0c4', '#ffffff'), ('vang', 'Vàng – Đen', '#ffd60a', '#111111', '#ffd60a'), ('pastel', 'Pastel', '#ffc2dc', '#c2e0ff', '#fff2b0'),
       ('rung', 'Rừng xanh', '#2ee86b', '#14b8a6', '#c8ff5a'), ('hoang', 'Hoàng hôn', '#ff7a3d', '#ff2bd6', '#ffd60a'), ('tim', 'Tím – Hồng', '#7c3aed', '#ff5fb0', '#fbcfe8'), ('den', 'Đen – Trắng', '#111111', '#ffffff', '#111111'),
       ('lua', 'Lửa', '#ff2d4a', '#ff8a1f', '#ffd60a'), ('bien', 'Biển', '#0e7490', '#22eaff', '#e0ffff')]
for k, n, a, b, c in _MG:
    V('mgstripes', k, f'MG dải ngang {n}', '🎨', color=a, color2=b, color3=c)
for k, n, a, b, c in _MG[:6]:
    V('mgstripes', k + '_d', f'MG dải dọc {n}', '🎨', angle=90, n=8, color=a, color2=b, color3=c)
V('mgstripes', 'cheo', 'MG dải chéo', '🎨', angle=45, n=10)
V('mgstripes', 'min', 'MG dải mảnh', '🎨', n=18, delay=60)
V('mgstripes', 'to', 'MG ba dải lớn', '🎨', n=3, delay=30)

F('mgcircle', 'MG: vòng tròn màu lan', '🔴', 'Đồ hoạ động (MG)', [P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('delay', 'Trễ giữa vòng', 5, 40, 15), C('color', 'Màu 1', '#ff5fb0'), C('color2', 'Màu 2', '#ffd60a'), C('color3', 'Màu 3', '#1fa2ff')], '''
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; vec2 ce = vec2(cx, cy) * 0.01; float r = length((uv - ce) * vec2(asp, 1.0)); vec2 dc = max(ce, 1.0 - ce) * vec2(asp, 1.0); float Rm = length(dc) + 0.05; float dl = delay * 0.01;
  vec4 res = getFromColor(uv); for (int i = 0; i < 3; i++) { float R = clamp(p * (1.0 + 3.0 * dl) - float(i) * dl, 0.0, 1.0) * Rm; vec3 col = i == 0 ? color : i == 1 ? color2 : color3; res = mix(res, vec4(col, 1.0), sm(r - R, 0.004) * step(0.0005, R)); }
  float Rt = clamp(p * (1.0 + 3.0 * dl) - 3.0 * dl, 0.0, 1.0) * Rm; return mix(res, getToColor(uv), sm(r - Rt, 0.004) * step(0.0005, Rt)); }''')
for k, n, a, b, c in _MG[:8]:
    V('mgcircle', k, f'MG vòng tròn {n}', '🔴', color=a, color2=b, color3=c)
V('mgcircle', 'trai', 'MG vòng tròn từ trái', '🔴', cx=0)
V('mgcircle', 'phai', 'MG vòng tròn từ phải', '🔴', cx=100)

F('colorwipe', 'Quét dải màu', '🖍️', 'Đồ hoạ động (MG)', [P('angle', 'Hướng (°)', 0, 360, 0), P('width', 'Độ rộng dải', 5, 100, 30), P('soft', 'Độ mềm mép', 0, 100, 10), C('color', 'Màu dải', '#ff5fb0')], '''
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float s = dot((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0), dir) * 0.55 + 0.5; float bw = width * 0.005; float pos = mix(-0.08, 1.08 + bw, p); float w = soft * 0.002 + 0.004;
  float mt = sm(s - (pos - bw), w); float mc = sm(s - pos, w); vec4 res = mix(getFromColor(uv), vec4(color, 1.0), mc); return mix(res, getToColor(uv), mt); }''')
for ck in PAL:
    n, c = PALD[ck[0]]
    V('colorwipe', ck[0], f'Quét dải {n.lower()}', '🖍️', color=c)
V('colorwipe', 'doc', 'Quét dải dọc', '🖍️', angle=90, color='#ffd60a')
V('colorwipe', 'rong', 'Quét dải rộng', '🖍️', width=90, color='#9b5cff')
V('colorwipe', 'mong', 'Quét dải mảnh', '🖍️', width=6, color='#ffffff', soft=0)

# =============== QUÉT & HÌNH KHỐI ===============
F('diagwipe', 'Quét dải chéo mềm', '↗️', 'Quét & hình khối', [P('angle', 'Hướng (°)', 0, 360, 45), P('soft', 'Độ mềm', 0, 100, 20), P('bands', 'Số dải xen kẽ', 1, 12, 1)], '''
vec4 transition(vec2 uv){ float p = progress; float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); vec2 per = vec2(-dir.y, dir.x); vec2 c = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float u = dot(c, dir) * 0.55 + 0.5; float v = dot(c, per) * 0.55 + 0.5;
  float id = floor(clamp(v, 0.0, 0.9999) * bands); float uu = mod(id, 2.0) < 0.5 ? u : 1.0 - u; float w = 0.004 + soft * 0.0016; float thr = mix(-0.07 - w, 1.07 + w, ease(p)); return mixFT(uv, smoothstep(-w, w, thr - uu)); }''')
for a, n in ((0, 'sang phải'), (180, 'sang trái'), (90, 'lên trên'), (270, 'xuống dưới'), (45, 'chéo lên phải'), (135, 'chéo lên trái'), (315, 'chéo xuống phải'), (225, 'chéo xuống trái')):
    V('diagwipe', f'a{a}', f'Quét mềm {n}', '↗️', angle=a)
V('diagwipe', 'cung', 'Quét mép cứng', '↗️', soft=0)
V('diagwipe', 'mem', 'Quét rất mềm', '↗️', soft=100)
V('diagwipe', 'xen3', 'Quét 3 dải xen kẽ', '〰️', bands=3, soft=10)
V('diagwipe', 'xen6', 'Quét 6 dải xen kẽ', '〰️', bands=6, soft=10, angle=0)
V('diagwipe', 'xen8', 'Quét 8 dải xen kẽ dọc', '〰️', bands=8, soft=10, angle=90)

F('circlewipe', 'Mở vòng từ điểm', '⚪', 'Quét & hình khối', [P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('soft', 'Độ mềm', 0, 100, 15), P('mode', 'Kiểu (0 mở, 1 đóng)', 0, 1, 0)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float asp = u_res.x / u_res.y; vec2 ce = vec2(cx, cy) * 0.01; vec2 dc = max(ce, 1.0 - ce) * vec2(asp, 1.0); float Rm = length(dc); float r = length((uv - ce) * vec2(asp, 1.0)); float w = 0.004 + soft * 0.0025;
  float R = (mode < 0.5 ? p : 1.0 - p) * (Rm + w * 2.0) - w; float ins = sm(r - R, w); return mixFT(uv, mode < 0.5 ? ins : 1.0 - ins); }''')
for k, n, x, y in (('gtt', 'góc trên trái', 0, 100), ('gtp', 'góc trên phải', 100, 100), ('gdt', 'góc dưới trái', 0, 0), ('gdp', 'góc dưới phải', 100, 0), ('tren', 'cạnh trên', 50, 100), ('duoi', 'cạnh dưới', 50, 0),
                   ('trai', 'cạnh trái', 0, 50), ('phai', 'cạnh phải', 100, 50)):
    V('circlewipe', f'm{k}', f'Mở vòng từ {n}', '⚪', cx=x, cy=y)
for k, n, x, y in (('tam', 'tâm', 50, 50), ('gtt', 'góc trên trái', 0, 100), ('gdp', 'góc dưới phải', 100, 0)):
    V('circlewipe', f'd{k}', f'Đóng vòng về {n}', '⚫', cx=x, cy=y, mode=1)
V('circlewipe', 'cung', 'Mở vòng mép cứng', '⚪', soft=0)

F('clockwipe', 'Quét kim đồng hồ', '🕐', 'Quét & hình khối', [P('start', 'Góc bắt đầu (°)', 0, 360, 0), P('dir', 'Chiều (0 thuận, 1 ngược)', 0, 1, 0), P('soft', 'Độ mềm', 0, 100, 10), P('sectors', 'Số cánh', 1, 8, 1)], '''
vec4 transition(vec2 uv){ float p = ease(progress); vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float t = fract(atan(d.x, d.y) / 6.28318 - start / 360.0); if (dir > 0.5) t = 1.0 - t; t = fract(t * sectors); float w = 0.003 + soft * 0.0012; float pp = p * (1.0 + 2.0 * w) - w;
  return mixFT(uv, 1.0 - smoothstep(pp - w, pp + w, t)); }''')
V('clockwipe', 'nguoc', 'Quét kim ngược chiều', '🕐', dir=1)
V('clockwipe', 'tren', 'Quét kim từ 12 giờ', '🕛', start=0)
V('clockwipe', 'phai', 'Quét kim từ 3 giờ', '🕒', start=90)
V('clockwipe', 'duoi', 'Quét kim từ 6 giờ', '🕕', start=180)
V('clockwipe', 'hai', 'Quét kim 2 cánh', '🕐', sectors=2)
V('clockwipe', 'ba', 'Quét kim 3 cánh', '🕐', sectors=3)
V('clockwipe', 'bon', 'Quét kim 4 cánh', '🕐', sectors=4)
V('clockwipe', 'tam', 'Quạt 8 cánh', '🕐', sectors=8)

F('wavebars', 'Quét mép sóng', '〰️', 'Quét & hình khối', [P('freq', 'Số sóng', 1, 20, 5), P('amp', 'Biên độ', 0, 100, 40), P('angle', 'Hướng (°)', 0, 360, 0), P('soft', 'Độ mềm', 0, 100, 10)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); vec2 per = vec2(-dir.y, dir.x); vec2 c = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float u = dot(c, dir) * 0.55 + 0.5; float v = dot(c, per) * 0.55 + 0.5;
  float A = amp * 0.003; float w = 0.004 + soft * 0.0015; float e = u + sin(v * freq * 6.28318) * A; float thr = mix(-0.08 - A - w, 1.08 + A + w, p); return mixFT(uv, smoothstep(-w, w, thr - e)); }''')
V('wavebars', 'doc', 'Sóng quét dọc', '〰️', angle=90)
V('wavebars', 'trai', 'Sóng quét sang trái', '〰️', angle=180)
V('wavebars', 'day', 'Sóng dày', '〰️', freq=14, amp=25)
V('wavebars', 'lon', 'Sóng lớn', '〰️', freq=2, amp=80)
V('wavebars', 'rang', 'Răng cưa mềm', '〰️', freq=10, amp=60, soft=60)
V('wavebars', 'cung', 'Sóng mép cứng', '〰️', soft=0)

# =============== BIẾN DẠNG ===============
F('liquidwipe', 'Chất lỏng loang', '🫧', 'Biến dạng', [P('amp', 'Độ loang', 0, 100, 50), P('scale', 'Cỡ vân', 1, 20, 5), P('angle', 'Hướng (°)', 0, 360, 0), P('soft', 'Độ mềm', 0, 100, 30)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); vec2 c = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float s = dot(c, dir) * 0.55 + 0.5; float n = fbm(uv * scale + vec2(0.0, 3.0));
  float thr = p * (1.3 + amp * 0.012) - amp * 0.006 - 0.15; float e = s + (n - 0.5) * amp * 0.012; float m = smoothstep(0.0, 0.03 + soft * 0.002, thr - e);
  vec2 w = (vec2(fbm(uv * scale * 1.7 + 5.0), fbm(uv * scale * 1.7 + 9.0)) - 0.5) * amp * 0.002 * sin(p * 3.14159); return mixFT(mir(uv + w), m); }''')
for a, n in ((0, 'sang phải'), (180, 'sang trái'), (90, 'lên trên'), (270, 'xuống dưới')):
    V('liquidwipe', f'a{a}', f'Chất lỏng {n}', '🫧', angle=a)
V('liquidwipe', 'manh', 'Chất lỏng cuộn trào', '🌊', amp=100, scale=3)
V('liquidwipe', 'min', 'Chất lỏng vân mịn', '🫧', scale=14, amp=35)
V('liquidwipe', 'mem', 'Chất lỏng loang mềm', '🫧', soft=100)
V('liquidwipe', 'cheo', 'Chất lỏng chéo', '🫧', angle=45)

F('ripplewave', 'Sóng gợn lan', '💧', 'Biến dạng', [P('cx', 'Tâm X', 0, 100, 50), P('cy', 'Tâm Y', 0, 100, 50), P('freq', 'Số gợn', 5, 80, 30), P('amp', 'Biên độ', 0, 100, 50)], '''
vec4 transition(vec2 uv){ float p = progress; vec2 ce = vec2(cx, cy) * 0.01; vec2 d = (uv - ce) * vec2(u_res.x / u_res.y, 1.0); float r = length(d); float R = p * 2.4; float ring = exp(-abs(r - R) * 9.0);
  float w = sin((r - R) * freq - p * 6.0) * ring * amp * 0.0008; vec2 q = uv + normalize(d + 1e-5) * w; float m = smoothstep(R + 0.02, R - 0.02, r); return mixFT(q, m); }''')
V('ripplewave', 'trai', 'Sóng gợn từ trái', '💧', cx=0)
V('ripplewave', 'phai', 'Sóng gợn từ phải', '💧', cx=100)
V('ripplewave', 'manh', 'Sóng gợn mạnh', '💧', amp=100, freq=20)
V('ripplewave', 'min', 'Sóng gợn li ti', '💧', freq=70, amp=30)
V('ripplewave', 'nuoc', 'Giọt nước rơi', '💧', amp=80, freq=45, cy=70)

F('swirltr', 'Xoáy chuyển cảnh', '🌪️', 'Biến dạng', [P('strength', 'Lực xoáy', -100, 100, 60), P('cx', 'Tâm X', 0, 100, 50), P('radius', 'Bán kính', 20, 150, 90)], '''
vec4 transition(vec2 uv){ float p = progress; float asp = u_res.x / u_res.y; vec2 ce = vec2(cx * 0.01, 0.5); vec2 d = (uv - ce) * vec2(asp, 1.0); float r = length(d); float k = sin(p * 3.14159) * strength * 0.06; float a = k * (1.0 - smoothstep(0.0, radius * 0.01 * 1.3, r));
  vec2 q = mir(rot2(a) * d / vec2(asp, 1.0) + ce); return mix(getFromColor(q), getToColor(q), smoothstep(0.4, 0.6, p)); }''')
V('swirltr', 'nguoc', 'Xoáy ngược chiều', '🌪️', strength=-60)
V('swirltr', 'manh', 'Xoáy mạnh', '🌪️', strength=100, radius=120)
V('swirltr', 'nho', 'Xoáy tâm nhỏ', '🌪️', radius=35, strength=100)
V('swirltr', 'trai', 'Xoáy lệch trái', '🌪️', cx=20)
V('swirltr', 'phai', 'Xoáy lệch phải', '🌪️', cx=80)

TR = tp.tr
