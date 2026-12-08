# Kho 1.12 – gói "Trending": họ shader MỚI (mỗi họ một thuật toán riêng) theo các kiểu đang thịnh hành trên video ngắn.
# Chỉ kèm ít biến thể; không nhân màu.
from fxd_lib import *
from tr_d import TPack

pk = Pack('Glitch')
F, V = pk.fam, pk.var

F('timewarp', 'Quét Time Warp', '⏳', [P('speed', 'Tốc độ', 1, 20, 5), P('amount', 'Độ kéo vệt', 0, 100, 70), P('width', 'Độ dày vạch', 1, 100, 25), C('color', 'Màu vạch', '#ffffff')], '''
vec4 effect(vec2 uv){ float y = 1.0 - fract(u_time * speed * 0.06); float d = uv.y - y; // d > 0: vùng phía trên vạch (đã quét)
  float k = amount * 0.01 * smoothstep(0.0, 0.05, d); vec2 u = vec2(uv.x + sin(uv.y * 30.0 + u_time * 4.0) * 0.004 * k, mix(uv.y, y, k * 0.96));
  vec3 c = tex(u).rgb; float line = exp(-abs(d) / (0.0015 + width * 0.0004)); c = mix(c, color, clamp(line, 0.0, 1.0) * 0.9); return vec4(c, 1.0); }''', cat='Glitch')
V('timewarp', 'ngang', 'Time Warp chậm', speed=2, amount=90)
V('timewarp', 'do', 'Time Warp đỏ', color='#ff3a4a')

F('flagwave', 'Sóng lá cờ', '🏴', [P('amount', 'Biên độ', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 5), P('freq', 'Số sóng', 1, 20, 5)], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.8; float k = 0.2 + 0.8 * uv.x; float ph = uv.x * freq * 3.14159 - t; float dy = sin(ph) * amount * 0.0007 * 10.0 * k;
  vec3 c = tex(uv + vec2(0.0, dy * 0.12)).rgb; float shade = cos(ph) * amount * 0.0022 * k; return vec4(c * (1.0 + shade * 6.0), 1.0); }''', cat='Méo')
V('flagwave', 'gio', 'Gió mạnh', amount=95, speed=11)
V('flagwave', 'doc', 'Sóng ít, dập dờn', amount=35, freq=2, speed=3)

F('lenschroma', 'Sắc sai ống kính', '🔴', [P('amount', 'Mức', 0, 100, 55), P('vig', 'Tối góc', 0, 100, 30), P('soft', 'Mờ rìa', 0, 100, 20)], '''
vec4 effect(vec2 uv){ vec2 d = uv - 0.5; float r2 = dot(d, d) * 4.0; vec2 o = d * r2 * amount * 0.00013;
  vec3 c = vec3(tex(uv + o).r, tex(uv).g, tex(uv - o).b); vec3 b = (tex(uv + d * 0.01 * soft).rgb + tex(uv - d * 0.01 * soft).rgb) * 0.5; c = mix(c, b, clamp(r2 * soft * 0.012, 0.0, 0.8));
  c *= 1.0 - r2 * vig * 0.01 * 0.7; return vec4(c, 1.0); }''', cat='Điện ảnh')
V('lenschroma', 'manh', 'Lens cổ, sắc sai nặng', amount=100, soft=70, vig=55)

F('halation', 'Quầng đỏ phim (Halation)', '🔥', [P('thr', 'Ngưỡng sáng', 0, 100, 65), P('radius', 'Bán kính', 1, 100, 40), P('amount', 'Mức', 0, 100, 70), C('color', 'Màu quầng', '#ff4a1c')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec2 px = 1.0 / u_res * (u_res.y / 720.0) * (3.0 + radius * 0.45); vec3 g = vec3(0.0);
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; float r = (i % 2 == 0) ? 1.0 : 2.1; vec3 s = tex(uv + vec2(cos(a), sin(a)) * px * r).rgb; g += max(vec3(luma(s)) - thr * 0.01, 0.0) / max(1.0 - thr * 0.01, 0.05); }
  g /= 16.0; vec3 o = c + color * g * amount * 0.010 + g * amount * 0.0012; return vec4(o, 1.0); }''', cat='Điện ảnh')
V('halation', 'teal', 'Quầng xanh ngọc', color='#2ee8c0')
V('halation', 'vang', 'Quầng vàng cam ấm', color='#ffb12a', amount=60)

F('hlstar', 'Sao 4 cánh trên vùng sáng', '✦', [P('thr', 'Ngưỡng sáng', 0, 100, 78), P('reach', 'Độ dài tia', 1, 100, 45), P('amount', 'Mức', 0, 100, 70), C('color', 'Màu tia', '#fff2c8')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float acc = 0.0; float L = reach * 0.0022; float asp = u_res.x / u_res.y;
  for (int i = 1; i <= 10; i++) { float f = float(i) / 10.0; float w = pow(1.0 - f, 2.0); vec2 o = vec2(L * f, 0.0); vec2 o2 = vec2(0.0, L * f * asp);
    acc += w * (max(luma(tex(uv + o).rgb) - thr * 0.01, 0.0) + max(luma(tex(uv - o).rgb) - thr * 0.01, 0.0) + max(luma(tex(uv + o2).rgb) - thr * 0.01, 0.0) + max(luma(tex(uv - o2).rgb) - thr * 0.01, 0.0)); }
  return vec4(c + color * acc * amount * 0.0016 / max(1.0 - thr * 0.01, 0.1), 1.0); }''', cat='Sao & Lấp lánh')
V('hlstar', 'dai', 'Tia sao dài', reach=95, amount=85)
V('hlstar', 'xanh', 'Tia sao lạnh', color='#b8dcff')

F('stutter', 'Giật khung (Stutter)', '🎞️', [P('rate', 'Nhịp (lần/giây)', 1, 30, 7), P('prob', 'Xác suất giật', 0, 100, 45), P('strength', 'Độ mạnh', 0, 100, 60)], '''
vec4 effect(vec2 uv){ float f = floor(u_time * rate); float on = step(1.0 - prob * 0.01, rand(vec2(f, 3.0))); vec2 off = (vec2(rand(vec2(f, 7.0)), rand(vec2(f, 11.0))) - 0.5) * 0.12 * strength * 0.01 * on;
  float z = 1.0 + on * (rand(vec2(f, 17.0)) * 0.25) * strength * 0.01; vec2 u = (uv - 0.5) / z + 0.5 + off; vec3 c = vec3(tex(u + vec2(0.004 * on * strength * 0.01, 0.0)).r, tex(u).g, tex(u - vec2(0.004 * on * strength * 0.01, 0.0)).b); return vec4(c, 1.0); }''', cat='Chuyển động')
V('stutter', 'nhanh', 'Giật dồn dập', rate=18, prob=70)
V('stutter', 'nhe', 'Giật nhẹ', strength=25, prob=30)

F('magnify', 'Kính lúp di chuyển', '🔎', [P('size', 'Cỡ kính', 5, 60, 22), P('zoom', 'Độ phóng (%)', 10, 300, 90), P('speed', 'Tốc độ', 0, 20, 4), C('color', 'Màu viền', '#ffffff')], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.25; vec2 ce = vec2(0.5 + 0.28 * sin(t * 1.3), 0.5 + 0.2 * sin(t * 0.9 + 1.0)); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - ce) * asp; float r = size * 0.01; float l = length(d);
  vec2 u = uv; if (l < r) { float k = 1.0 / (1.0 + zoom * 0.01 * (1.0 - l * l / (r * r)) * 0.9); u = ce + (uv - ce) * k; }
  vec3 c = tex(u).rgb; float rim = smoothstep(r * 1.03, r, l) * smoothstep(r * 0.93, r * 0.99, l); c = mix(c, color, rim * 0.85); c += (1.0 - smoothstep(0.0, r * 0.7, length(d - vec2(-0.3, 0.35) * r))) * 0.07 * step(l, r); c *= 1.0 - smoothstep(r, r * 1.35, l) * 0.0; return vec4(c, 1.0); }''', cat='Méo')
V('magnify', 'to', 'Kính lúp to', size=40, zoom=60)
V('magnify', 'soi', 'Soi chi tiết (phóng mạnh)', size=14, zoom=220)

F('speedlines', 'Vạch tốc độ Manga', '💥', [P('density', 'Số vạch', 5, 100, 55), P('clear', 'Vùng trống giữa', 0, 90, 40), P('amount', 'Độ đậm', 0, 100, 75), C('color', 'Màu vạch', '#ffffff')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(p); float a = atan(p.y, p.x); float n = 40.0 + density * 2.0; float cell = floor(a / 6.2832 * n + floor(u_time * 12.0) * 7.0);
  float h = rand(vec2(cell, 3.0)); float f = fract(a / 6.2832 * n + floor(u_time * 12.0) * 7.0); float w = (0.15 + 0.5 * h) * 0.5; float line = smoothstep(0.5 - w, 0.5 - w + 0.1, 0.5 - abs(f - 0.5) * 1.0) * step(0.4, h);
  float m = smoothstep(clear * 0.006, clear * 0.006 + 0.25, r) * line * amount * 0.01; return vec4(mix(c, color, clamp(m, 0.0, 1.0)), 1.0); }''', cat='Chuyển động')
V('speedlines', 'den', 'Vạch tốc độ đen', color='#0a0a0a')
V('speedlines', 'dam', 'Vạch dày, khoảng trống nhỏ', density=90, clear=15, amount=90)

F('pixelsort', 'Sắp xếp điểm ảnh (Pixel sort)', '📊', [P('thr', 'Ngưỡng sáng', 0, 100, 40), P('reach', 'Độ dài vệt', 1, 100, 45), P('angle', 'Hướng (°)', 0, 360, 90)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float l0 = luma(c); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)) / u_res * 120.0 * reach * 0.01; vec3 best = c; float bl = l0;
  if (l0 > thr * 0.01) { for (int i = 1; i <= 14; i++) { vec3 s = tex(uv - dir * (float(i) / 14.0)).rgb; float ls = luma(s); if (ls > bl && ls > thr * 0.01) { bl = ls; best = s; } } }
  return vec4(mix(c, best, step(thr * 0.01, l0)), 1.0); }''', cat='Glitch')
V('pixelsort', 'ngang', 'Sort ngang', angle=0)
V('pixelsort', 'dai', 'Vệt rất dài', reach=100, thr=30)

F('trippy', 'Xoáy ảo giác (Trippy)', '🌀', [P('swirl', 'Xoáy', 0, 100, 28), P('speed', 'Tốc độ', 0, 20, 4), P('hue', 'Đổi sắc', 0, 100, 40), P('blend', 'Pha trộn', 0, 100, 70)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(p); float a = swirl * 0.04 * sin(u_time * speed * 0.3 + r * 6.0) * (1.0 - r);
  vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * p; vec2 u = q / vec2(u_res.x / u_res.y, 1.0) + 0.5; vec3 s = tex(u).rgb; vec3 hv = rgb2hsv(s); hv.x = fract(hv.x + hue * 0.01 * (r * 1.5 + u_time * speed * 0.03)); hv.y = min(1.0, hv.y * 1.25 + 0.15);
  return vec4(mix(c, hsv2rgb(hv), blend * 0.01), 1.0); }''', cat='Màu động')
V('trippy', 'cham', 'Trippy chậm, ít xoáy', speed=1, swirl=25)

F('promist', 'Mờ ảo điện ảnh (Pro-Mist)', '🌫️', [P('amount', 'Mức', 0, 100, 55), P('radius', 'Bán kính', 1, 100, 45), P('warm', 'Ấm', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; vec2 px = 1.0 / u_res * (u_res.y / 720.0) * (2.0 + radius * 0.35); vec3 g = vec3(0.0); float ws = 0.0;
  for (int i = 0; i < 20; i++) { float a = float(i) * 0.6283; float r = 1.0 + float(i / 10) * 1.7; float w = 1.0 / (0.6 + r); g += tex(uv + vec2(cos(a), sin(a)) * px * r * 1.6).rgb * w; ws += w; } g /= ws;
  vec3 b = max(g - 0.35, 0.0); vec3 o = c + b * amount * 0.012 * vec3(1.0, 0.94 + (1.0 - warm * 0.01) * 0.06, 0.86 + (1.0 - warm * 0.01) * 0.14); o = mix(o, o * 0.95 + 0.03, amount * 0.004); return vec4(o, 1.0); }''', cat='Điện ảnh')
V('promist', 'nang', 'Mờ ảo nắng sớm', warm=85, amount=70)

F('cctv', 'Camera giám sát (CCTV)', '📹', [P('grain', 'Nhiễu', 0, 100, 20), P('lines', 'Vạch quét', 0, 100, 40), P('tint', 'Độ phủ màu', 0, 100, 70), C('color', 'Màu hình', '#c8ffd8')], '''
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float l = luma(c); vec2 d = uv - 0.5; float f = dot(d, d); vec2 u = 0.5 + d * (1.0 + f * 0.25); l = luma(tex(u).rgb);
  l += (rand(uv * u_res + u_time) - 0.5) * grain * 0.0045; l *= 1.0 - 0.18 * lines * 0.01 * (0.5 + 0.5 * sin(uv.y * u_res.y * 1.4)); l = (l - 0.5) * 1.15 + 0.5;
  vec3 o = mix(vec3(l), color * l * 1.1, tint * 0.01); vec2 ar = vec2(u_res.x / u_res.y, 1.0); vec2 q = (uv - vec2(0.07, 0.92)) * ar; float rec = step(fract(u_time * 0.5), 0.6) * (1.0 - smoothstep(0.012, 0.015, length(q)));
  vec2 e = min(uv, 1.0 - uv) * ar; float br = step(max(e.x, e.y), 0.06) * step(min(e.x, e.y), 0.004) * step(0.03, max(e.x, e.y)) * 0.0;
  float cor = (1.0 - smoothstep(0.0, 0.003, min(e.x, e.y) - 0.035)) * step(max(e.x, e.y), 0.11); o = mix(o, vec3(1.0), cor * 0.8); o = mix(o, vec3(1.0, 0.1, 0.1), rec); o *= 1.0 - f * 1.2; return vec4(o, 1.0); }''', cat='Retro')
V('cctv', 'trang', 'Camera an ninh trắng đen', tint=0)

EFFECTS = pk.out()

# ======================= CHUYỂN CẢNH =======================
tp = TPack()
TF, TV = tp.fam, tp.var

TF('filmroll', 'Cuộn phim', '🎞️', 'Trượt & đẩy', [P('perf', 'Số lỗ phim', 4, 40, 14), P('dir', 'Hướng (0 lên, 1 xuống)', 0, 1, 0), P('amount', 'Độ viền phim', 0, 100, 70)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float s = dir < 0.5 ? 1.0 : -1.0; float y = uv.y - s * p; vec4 c = (y >= 0.0 && y <= 1.0) ? getFromColor(vec2(uv.x, y)) : vec4(0.0);
  float yn = uv.y - s * (p - 1.0); bool inFrom = (s > 0.0) ? (uv.y - p > 0.0) : (uv.y + p < 1.0); vec4 res = inFrom ? getFromColor(vec2(uv.x, uv.y - s * p)) : getToColor(vec2(uv.x, uv.y - s * (p - 1.0)));
  // dải phim đen + lỗ ở hai mép, trượt theo tiến độ
  float edge = 0.045 * amount * 0.01; float ex = min(uv.x, 1.0 - uv.x); float band = 1.0 - smoothstep(edge * 0.95, edge, ex); float scroll = uv.y - s * p * 1.0; float cell = fract(scroll * perf); float hole = step(0.25, cell) * step(cell, 0.75) * step(0.3 * edge, ex) * step(ex, 0.75 * edge);
  vec3 col = res.rgb * (1.0 - band * 0.92); col = mix(col, vec3(0.93), hole * band); float vig = sin(p * 3.14159); col *= 1.0 - 0.0 * vig; return vec4(col, 1.0); }''')
TV('filmroll', 'xuong', 'Cuộn phim xuống', '🎞️', dir=1)

TF('pagecurl', 'Lật trang', '📖', 'Camera', [P('angle', 'Hướng (°)', 0, 360, 0), P('radius', 'Độ cong', 2, 40, 12), P('shadow', 'Bóng', 0, 100, 60)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float a = radians(angle); vec2 dir = vec2(cos(a), sin(a)); float asp = u_res.x / u_res.y; vec2 q = (uv - 0.5) * vec2(asp, 1.0); float ext = abs(dir.x) * asp + abs(dir.y); float s = dot(q, dir) + ext * 0.5; // 0..ext theo hướng
  float front = mix(-0.04, ext + 0.12, p); float R = radius * 0.01; float d = front - s; // d > 0: phía đã lật
  if (d <= 0.0) { // trang chưa lật
    float sh = shadow * 0.01 * smoothstep(R * 2.0, 0.0, -d) * 0.5; vec4 c = getFromColor(uv); return vec4(c.rgb * (1.0 - sh * 0.0), 1.0) * (1.0 - sh) + vec4(0.0, 0.0, 0.0, 1.0) * 0.0; }
  if (d < R * 3.14159) { // phần cuộn tròn: lấy mặt sau
    float th = d / R; float s2 = front - R * sin(th) * 0.0; vec2 uu = uv + dir / vec2(asp, 1.0) * (R * th * 0.0 + (R * (sin(th)) - d) * 0.0); float back = front - (R * sin(th)); vec2 src = uv - dir / vec2(asp, 1.0) * (d - R * sin(th) + 0.0) * 1.0 - dir / vec2(asp, 1.0) * (d - 2.0 * (d - R * sin(th))) * 0.0;
    vec3 c = getFromColor(src).rgb * (0.55 + 0.45 * cos(th)) + 0.12 * (1.0 - cos(th)); return vec4(c, 1.0); }
  vec4 c = getToColor(uv); float sh = shadow * 0.01 * smoothstep(R * 3.14159 + R * 1.5, R * 3.14159, d) * 0.6; return vec4(c.rgb * (1.0 - sh), 1.0); }''')
TV('pagecurl', 'doc', 'Lật trang lên', '📖', angle=90)
TV('pagecurl', 'trai', 'Lật trang từ phải sang', '📖', angle=180)

TF('squeeze', 'Ép dẹt', '🗜️', 'Biến dạng', [P('axis', 'Trục (0 ngang, 1 dọc)', 0, 1, 0), P('blur', 'Mờ chuyển động', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = progress; bool first = p < 0.5; float k = first ? p * 2.0 : (1.0 - p) * 2.0; float sc = max(1.0 - k, 0.012); vec2 c = vec2(0.5); vec2 q = uv;
  if (axis < 0.5) q.x = (uv.x - 0.5) / sc + 0.5; else q.y = (uv.y - 0.5) / sc + 0.5; vec4 col = vec4(0.0); float bl = min(blur * 0.0008 * k / sc, 0.1);
  for (int i = 0; i < 7; i++) { float t = float(i) / 6.0 - 0.5; vec2 qq = q + (axis < 0.5 ? vec2(t * bl, 0.0) : vec2(0.0, t * bl)); bool ok = qq.x >= 0.0 && qq.x <= 1.0 && qq.y >= 0.0 && qq.y <= 1.0; col += ok ? (first ? getFromColor(qq) : getToColor(qq)) : vec4(0.0, 0.0, 0.0, 1.0); }
  return col / 7.0; }''')
TV('squeeze', 'doc', 'Ép dẹt theo chiều dọc', '🗜️', axis=1)

TF('stretchthru', 'Kéo giãn xuyên', '↔️', 'Biến dạng', [P('axis', 'Trục (0 ngang, 1 dọc)', 0, 1, 0), P('power', 'Độ giãn', 1, 100, 60)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float k = p < 0.5 ? p * 2.0 : (1.0 - p) * 2.0; float sc = 1.0 / (1.0 + k * k * power * 0.2); vec2 q = uv; float a = axis < 0.5 ? uv.x : uv.y; float t = (a - 0.5) * sc + 0.5; float wob = (a - 0.5) * k * 0.0;
  // kéo giãn điểm ảnh từ tâm ra: lấy mẫu gần tâm hơn
  if (axis < 0.5) q.x = 0.5 + (uv.x - 0.5) * sc; else q.y = 0.5 + (uv.y - 0.5) * sc; return p < 0.5 ? getFromColor(q) : getToColor(q); }''')
TV('stretchthru', 'doc', 'Kéo giãn dọc', '↕️', axis=1)

TF('rgbpunch', 'Zoom RGB đấm', '👊', 'Glitch & TV', [P('zoom', 'Zoom', 0, 100, 60), P('split', 'Tách màu', 0, 100, 60), P('flash', 'Chớp trắng', 0, 100, 40)], '''
vec4 transition(vec2 uv){ float p = progress; float k = exp(-pow((p - 0.5) * 4.2, 2.0)); float z = 1.0 + k * zoom * 0.012; vec2 d = uv - 0.5; vec2 q = 0.5 + d / z; vec2 o = d * k * split * 0.0016 * 6.0; float m = smoothstep(0.46, 0.54, p);
  vec3 c = vec3(mixFT(q + o, m).r, mixFT(q, m).g, mixFT(q - o, m).b); c += k * flash * 0.012 * k; return vec4(c, 1.0); }''')
TV('rgbpunch', 'nhe', 'Zoom RGB nhẹ', '👊', zoom=30, split=35, flash=10)

TF('photodrop', 'Ảnh rơi Polaroid', '🖼️', 'Camera', [P('tilt', 'Độ nghiêng (°)', 0, 30, 9), P('border', 'Viền trắng', 0, 100, 60), P('speed', 'Độ rơi', 10, 100, 55)], '''
vec4 transition(vec2 uv){ float p = ease(progress); float asp = u_res.x / u_res.y; float s = mix(1.0, 0.82, smoothstep(0.0, 0.25, p)); float t = smoothstep(0.2, 1.0, p); vec2 off = vec2(0.12 * t, -1.35 * t * speed * 0.017); float a = radians(tilt) * t;
  vec2 q = (uv - 0.5 - off) * vec2(asp, 1.0); q = rot2(a) * q; q = q / vec2(asp, 1.0) / s + 0.5; float b = border * 0.0009; vec2 inner = (q - 0.5) / (1.0 - 2.0 * b) + 0.5 + vec2(0.0, b * 0.9);
  bool inCard = q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0; bool inImg = inner.x >= 0.0 && inner.x <= 1.0 && inner.y >= 0.0 && inner.y <= 1.0;
  vec3 bg = getToColor(uv).rgb; vec3 shadow = bg * (1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.05, 0.0)));
  float sh = 0.0; { vec2 q2 = (uv - 0.5 - off - vec2(0.012, -0.015)); q2 = rot2(a) * (q2 * vec2(asp, 1.0)); q2 = q2 / vec2(asp, 1.0) / s + 0.5; if (q2.x >= 0.0 && q2.x <= 1.0 && q2.y >= 0.0 && q2.y <= 1.0) sh = 0.35 * t; }
  if (!inCard) return vec4(bg * (1.0 - sh), 1.0); if (inImg) return getFromColor(inner); return vec4(vec3(0.97, 0.96, 0.94), 1.0); }''')
TV('photodrop', 'phang', 'Ảnh rơi thẳng', '🖼️', tilt=0, border=40)

TF('slitscan', 'Quét khe thời gian', '🧬', 'Biến dạng', [P('amount', 'Độ lệch', 0, 100, 70), P('axis', 'Trục (0 dọc, 1 ngang)', 0, 1, 0)], '''
vec4 transition(vec2 uv){ float a = axis < 0.5 ? uv.x : uv.y; float p = progress; float lag = a * 0.55 * amount * 0.01; float m = smoothstep(0.0, 1.0, clamp((p - lag * 0.5) / (1.0 - lag * 0.5 + 0.0001) * 1.0 + 0.0, 0.0, 1.0));
  float local = clamp(p * (1.0 + 0.55 * amount * 0.01) - lag, 0.0, 1.0); float w = sin(local * 3.14159) * amount * 0.0035 * (a - 0.5); vec2 q = uv + (axis < 0.5 ? vec2(0.0, w) : vec2(w, 0.0)); return mixFT(q, smoothstep(0.3, 0.7, local)); }''')
TV('slitscan', 'ngang', 'Quét khe ngang', '🧬', axis=1)

TF('blindsflip', 'Lật dải rèm', '🪟', 'Chia khung', [P('n', 'Số dải', 2, 30, 8), P('axis', 'Trục (0 dọc, 1 ngang)', 0, 1, 0), P('stag', 'Lệch pha', 0, 100, 50)], '''
vec4 transition(vec2 uv){ float a = axis < 0.5 ? uv.x : uv.y; float b = axis < 0.5 ? uv.y : uv.x; float id = floor(a * n); float f = fract(a * n); float del = (id / n) * stag * 0.01 * 0.8; float local = clamp((progress - del) / (1.0 - stag * 0.01 * 0.8), 0.0, 1.0);
  float ang = local * 3.14159; float cs = cos(ang); float sx = (f - 0.5) / max(abs(cs), 0.001) + 0.5; bool second = local > 0.5; if (sx < 0.0 || sx > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float aa = (id + sx) / n; vec2 q = axis < 0.5 ? vec2(aa, b) : vec2(b, aa); vec4 c = second ? getToColor(q) : getFromColor(q); c.rgb *= 0.6 + 0.4 * abs(cs); return vec4(c.rgb, 1.0); }''')
TV('blindsflip', 'ngang', 'Lật dải ngang', '🪟', axis=1)

TRANSITIONS = tp.tr
