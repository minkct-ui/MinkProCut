# Gói hiệu ứng A: Glitch, Retro, Ánh sáng, Nghệ thuật (GLSL tự viết, giấy phép MIT của dự án)
def P(name, label, lo, hi, d, step=1): return {"name": name, "label": label, "min": lo, "max": hi, "def": d, "step": step}
def C(name, label, d): return {"name": name, "label": label, "type": "color", "def": d}
def E(name, cat, icon, params, glsl): return {"name": name, "cat": cat, "icon": icon, "params": params, "glsl": glsl.strip()}
AMT = P('amount', 'Mức', 0, 100, 50)
SPD = P('speed', 'Tốc độ', 0, 20, 4)
FX = {}

# ---------------- GLITCH ----------------
FX['chromab'] = E('Quang sai ống kính', 'Glitch', '🌈', [P('amount', 'Mức', 0, 100, 45)], '''
vec4 effect(vec2 uv){ vec2 d = uv - 0.5; float r = length(d); vec2 o = d * r * amount * 0.0014;
  vec4 c = tex(uv); return vec4(tex(uv + o).r, c.g, tex(uv - o).b, c.a); }''')
FX['tvstatic'] = E('Nhiễu tuyết TV', 'Glitch', '📺', [P('amount', 'Mức', 0, 100, 35), P('bars', 'Vệt ngang', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = floor(u_time * 24.0);
  float n = rand(floor(uv * u_res * 0.5) + t); float bar = step(0.985 - bars * 0.0006, rand(vec2(floor(uv.y * 60.0), t)));
  vec3 s = vec3(n); return vec4(mix(c.rgb, s, clamp(amount * 0.008 + bar * 0.6, 0.0, 1.0)), c.a); }''')
FX['vhsroll'] = E('Cuộn dọc VHS', 'Glitch', '📼', [P('speed', 'Tốc độ', 1, 20, 5), P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ float roll = fract(u_time * speed * 0.05); float d = abs(uv.y - roll); float k = smoothstep(0.14, 0.0, d);
  vec2 q = uv; q.x += k * 0.05 * amount * 0.02 * sin(uv.y * 90.0 + u_time * 40.0); q.y += k * 0.02;
  vec4 c = tex(q); c.rgb += k * 0.18 * rand(vec2(uv.y * 300.0, u_time)); c.rgb = mix(c.rgb, vec3(1.0), smoothstep(0.004, 0.0, d) * 0.6);
  return c; }''')
FX['rgbghost'] = E('Bóng ma RGB', 'Glitch', '👻', [P('amount', 'Khoảng lệch', 0, 100, 40), SPD], '''
vec4 effect(vec2 uv){ float a = amount * 0.0006; float s = sin(u_time * speed); float c2 = cos(u_time * speed * 0.7);
  vec4 c = tex(uv); return vec4(tex(uv + vec2(a * s, a * c2)).r, c.g, tex(uv - vec2(a * c2, a * s)).b, c.a); }''')
FX['vhsstreak'] = E('Vệt nhiễu băng', 'Glitch', '〰️', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * 12.0); float row = floor(uv.y * 120.0); float on = step(1.0 - amount * 0.004, rand(vec2(row, t)));
  float len = rand(vec2(row, t + 3.0)); float inside = step(uv.x, len);
  vec4 c = tex(uv + vec2(on * (rand(vec2(row, t + 8.0)) - 0.5) * 0.08, 0.0)); c.rgb = mix(c.rgb, vec3(1.0), on * inside * 0.5); return c; }''')
FX['digiblock'] = E('Lỗi khối số', 'Glitch', '🟦', [P('amount', 'Mức', 0, 100, 40)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * 10.0); vec2 g = vec2(24.0, 14.0); vec2 id = floor(uv * g);
  float on = step(1.0 - amount * 0.0035, rand(id + t)); vec4 c = tex(uv);
  vec3 col = vec3(rand(id + t * 1.3), rand(id + t * 2.1), rand(id + t * 3.7)); return vec4(mix(c.rgb, col, on * 0.85), c.a); }''')

# ---------------- RETRO ----------------
FX['crtcurve'] = E('Màn hình cong CRT', 'Retro', '🖥️', [P('curve', 'Độ cong', 0, 100, 40), P('scan', 'Dòng quét', 0, 100, 40)], '''
vec4 effect(vec2 uv){ vec2 d = uv * 2.0 - 1.0; float k = curve * 0.0016; d *= 1.0 + dot(d, d) * k * 20.0; vec2 q = d * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec4 c = tex(q); c.rgb *= 1.0 - scan * 0.006 * (0.5 + 0.5 * sin(q.y * u_res.y * 1.6));
  c.rgb *= 1.0 - 0.35 * pow(length(d) * 0.72, 3.0); return c; }''')
FX['gameboy'] = E('Game Boy', 'Retro', '🎮', [P('pix', 'Cỡ điểm ảnh', 2, 24, 6)], '''
vec4 effect(vec2 uv){ vec2 g = u_res / pix; vec2 q = (floor(uv * g) + 0.5) / g; float l = luma(tex(q).rgb);
  vec3 c0 = vec3(0.059, 0.220, 0.059), c1 = vec3(0.188, 0.384, 0.188), c2 = vec3(0.545, 0.675, 0.059), c3 = vec3(0.608, 0.737, 0.059);
  vec3 col = l < 0.25 ? c0 : l < 0.5 ? c1 : l < 0.75 ? c2 : c3; return vec4(col, 1.0); }''')
FX['cga'] = E('Máy tính cổ 4 màu', 'Retro', '💾', [P('pix', 'Cỡ điểm ảnh', 2, 20, 4)], '''
vec4 effect(vec2 uv){ vec2 g = u_res / pix; vec2 q = (floor(uv * g) + 0.5) / g; float l = luma(tex(q).rgb);
  vec3 col = l < 0.2 ? vec3(0.0) : l < 0.5 ? vec3(0.0, 0.667, 0.667) : l < 0.8 ? vec3(0.667, 0.0, 0.667) : vec3(1.0); return vec4(col, 1.0); }''')
FX['film8mm'] = E('Phim 8mm', 'Retro', '🎞️', [P('amount', 'Mức', 0, 100, 55)], '''
vec4 effect(vec2 uv){ float t = floor(u_time * 16.0); vec2 w = vec2(rand(vec2(t, 1.0)) - 0.5, rand(vec2(t, 2.0)) - 0.5) * 0.006 * amount * 0.02 * 50.0 * 0.1;
  vec4 c = tex(uv + w); float g = rand(uv * u_res + t) - 0.5; c.rgb += g * 0.16 * amount * 0.02;
  c.rgb *= vec3(1.06, 1.0, 0.86); c.rgb *= 0.92 + 0.08 * rand(vec2(t, 7.0));
  vec2 d = uv - 0.5; c.rgb *= 1.0 - dot(d, d) * 1.4; return c; }''')
FX['sepiaflick'] = E('Phim cũ nhấp nháy', 'Retro', '📽️', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = luma(c.rgb); vec3 s = vec3(l) * vec3(1.15, 0.95, 0.72);
  float f = 0.88 + 0.12 * rand(vec2(floor(u_time * 14.0), 3.0)); c.rgb = mix(c.rgb, s, 0.85) * f;
  float scratch = step(0.997, rand(vec2(floor(uv.x * 220.0), floor(u_time * 10.0)))); c.rgb += scratch * 0.35 * amount * 0.02; return c; }''')
FX['dotmatrix'] = E('Ma trận chấm LED', 'Retro', '🔴', [P('cell', 'Cỡ ô', 4, 40, 12), P('amount', 'Độ tương phản', 0, 100, 60)], '''
vec4 effect(vec2 uv){ vec2 g = u_res / cell; vec2 id = floor(uv * g); vec2 q = (id + 0.5) / g; vec4 c = tex(q);
  vec2 f = fract(uv * g) - 0.5; float r = 0.5 * sqrt(luma(c.rgb) * 0.8 + 0.2); float m = smoothstep(r, r - 0.12, length(f));
  return vec4(c.rgb * m * (1.0 + amount * 0.01), 1.0); }''')
FX['kinescope'] = E('Truyền hình đen trắng cũ', 'Retro', '📡', [P('amount', 'Mức', 0, 100, 55)], '''
vec4 effect(vec2 uv){ float l = luma(tex(uv + vec2(sin(uv.y * 40.0 + u_time * 8.0) * 0.0015, 0.0)).rgb); l = pow(l, 1.1);
  l *= 0.85 + 0.15 * sin(uv.y * u_res.y * 1.2 + u_time * 30.0); l += (rand(uv * u_res + u_time) - 0.5) * 0.12 * amount * 0.02 * 5.0;
  vec2 d = uv - 0.5; l *= 1.0 - dot(d, d) * 1.2; return vec4(vec3(l) * vec3(0.9, 1.0, 0.95), 1.0); }''')

# ---------------- ÁNH SÁNG ----------------
FX['softbloom'] = E('Sáng rực mềm', 'Ánh sáng', '💡', [P('amount', 'Mức', 0, 100, 28), P('radius', 'Bán kính', 1, 30, 10)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0); float r = radius * 0.0022;
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927; float k = 1.0 + float(i % 4); vec3 s = tex(uv + vec2(cos(a), sin(a)) * r * k).rgb; b += max(s - 0.55, 0.0); }
  b /= 16.0; return vec4(c.rgb + b * amount * 0.07, c.a); }''')
FX['anamorph'] = E('Vệt sáng ngang điện ảnh', 'Ánh sáng', '🎬', [P('amount', 'Mức', 0, 100, 55), P('len', 'Độ dài', 1, 40, 18)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0);
  for (int i = -12; i <= 12; i++) { float x = float(i) / 12.0; vec3 s = tex(uv + vec2(x * len * 0.01, 0.0)).rgb; b += max(s - 0.7, 0.0) * (1.0 - abs(x)); }
  b /= 8.0; return vec4(c.rgb + b * vec3(0.5, 0.75, 1.3) * amount * 0.06, c.a); }''')
FX['sunflare'] = E('Chói nắng góc', 'Ánh sáng', '☀️', [P('amount', 'Mức', 0, 100, 60), SPD], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 p = vec2(0.88, 0.14) + vec2(sin(u_time * speed * 0.2), cos(u_time * speed * 0.17)) * 0.03;
  vec2 d = (uv - p) * vec2(u_res.x / u_res.y, 1.0); float r = length(d);
  float g = 0.07 / (r + 0.05) + 0.25 * exp(-r * 3.0); float ring = smoothstep(0.012, 0.0, abs(r - 0.35)) * 0.25 + smoothstep(0.01, 0.0, abs(r - 0.6)) * 0.15;
  vec3 col = vec3(1.0, 0.82, 0.5) * g + vec3(0.6, 0.8, 1.0) * ring; return vec4(c.rgb + col * amount * 0.012, c.a); }''')
FX['lightstrip'] = E('Dải sáng quét chéo', 'Ánh sáng', '✨', [P('amount', 'Mức', 0, 100, 60), SPD, P('wid', 'Độ rộng', 1, 50, 14)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float pos = fract(u_time * speed * 0.08) * 2.4 - 0.7; float d = (uv.x + uv.y * 0.6) - pos;
  float k = exp(-d * d / (wid * wid * 0.00012)); return vec4(c.rgb + vec3(1.0, 0.95, 0.85) * k * amount * 0.012, c.a); }''')
FX['vigpulse'] = E('Tối góc nhịp tim', 'Ánh sáng', '💗', [P('amount', 'Mức', 0, 100, 60), P('speed', 'Nhịp', 1, 20, 6)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = uv - 0.5; float p = 0.5 + 0.5 * sin(u_time * speed); p = p * p;
  c.rgb *= 1.0 - dot(d, d) * (1.0 + 2.5 * p) * amount * 0.02; c.rgb += vec3(0.4, 0.0, 0.05) * dot(d, d) * p * amount * 0.01; return c; }''')
FX['neonpulse'] = E('Viền neon nhịp', 'Ánh sáng', '🟣', [P('amount', 'Độ sáng', 0, 100, 70), SPD], '''
vec4 effect(vec2 uv){ vec2 t = 1.0 / u_res * 1.5; float l00 = luma(tex(uv + vec2(-t.x, -t.y)).rgb), l10 = luma(tex(uv + vec2(0.0, -t.y)).rgb), l20 = luma(tex(uv + vec2(t.x, -t.y)).rgb);
  float l01 = luma(tex(uv + vec2(-t.x, 0.0)).rgb), l21 = luma(tex(uv + vec2(t.x, 0.0)).rgb);
  float l02 = luma(tex(uv + vec2(-t.x, t.y)).rgb), l12 = luma(tex(uv + vec2(0.0, t.y)).rgb), l22 = luma(tex(uv + vec2(t.x, t.y)).rgb);
  float gx = -l00 - 2.0 * l01 - l02 + l20 + 2.0 * l21 + l22; float gy = -l00 - 2.0 * l10 - l20 + l02 + 2.0 * l12 + l22;
  float e = clamp(length(vec2(gx, gy)) * 1.6, 0.0, 1.0); vec3 hue = hsv2rgb(vec3(fract(uv.x * 0.6 + u_time * speed * 0.05), 0.9, 1.0));
  vec4 c = tex(uv); return vec4(c.rgb * 0.35 + hue * e * amount * 0.02 * 1.5, c.a); }''')
FX['stagelight'] = E('Đèn sân khấu quét', 'Ánh sáng', '🔦', [P('amount', 'Độ tối nền', 0, 100, 60), SPD], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.3; vec2 a = vec2(0.5 + 0.35 * sin(t), 0.5 + 0.2 * cos(t * 1.3)); vec2 b = vec2(0.5 + 0.35 * sin(t + 3.0), 0.5 + 0.2 * cos(t * 0.9 + 1.0));
  vec2 asp = vec2(u_res.x / u_res.y, 1.0); float m = max(smoothstep(0.38, 0.1, length((uv - a) * asp)), smoothstep(0.38, 0.1, length((uv - b) * asp)));
  vec3 lit = c.rgb * (1.0 + 0.4 * m); return vec4(mix(c.rgb * (1.0 - amount * 0.009), lit, m), c.a); }''')
FX['hazeglow'] = E('Sương sáng', 'Ánh sáng', '🌫️', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; b += tex(uv + vec2(cos(a), sin(a)) * 0.012).rgb; } b /= 8.0;
  float k = amount * 0.01 * (0.4 + 0.6 * (1.0 - uv.y)); return vec4(mix(c.rgb, 1.0 - (1.0 - c.rgb) * (1.0 - b), k), c.a); }''')
FX['duskglow'] = E('Ánh hoàng hôn', 'Ánh sáng', '🌇', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 g = mix(vec3(1.0, 0.45, 0.2), vec3(0.45, 0.25, 0.8), uv.y); float k = amount * 0.006;
  return vec4(1.0 - (1.0 - c.rgb) * (1.0 - g * k * (1.2 - uv.y)), c.a); }''')

# ---------------- NGHỆ THUẬT ----------------
SOB = '''
float L(vec2 p){ return luma(tex(p).rgb); }
float sobel(vec2 uv, float w){ vec2 t = w / u_res;
  float a = L(uv + vec2(-t.x, -t.y)), b = L(uv + vec2(0.0, -t.y)), c = L(uv + vec2(t.x, -t.y)), d = L(uv + vec2(-t.x, 0.0)), f = L(uv + vec2(t.x, 0.0)), g = L(uv + vec2(-t.x, t.y)), h = L(uv + vec2(0.0, t.y)), i = L(uv + vec2(t.x, t.y));
  float gx = -a - 2.0 * d - g + c + 2.0 * f + i; float gy = -a - 2.0 * b - c + g + 2.0 * h + i; return length(vec2(gx, gy)); }
'''
FX['cartoon2'] = E('Hoạt hình nét đậm', 'Nghệ thuật', '🖍️', [P('levels', 'Số mức màu', 2, 10, 5), P('line', 'Độ dày nét', 1, 6, 2)], SOB + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 q = floor(c.rgb * levels + 0.5) / levels; float e = smoothstep(0.35, 0.7, sobel(uv, line)); return vec4(mix(q, vec3(0.05), e), c.a); }''')
FX['pencil'] = E('Phác thảo chì', 'Nghệ thuật', '✏️', [P('line', 'Độ dày nét', 1, 5, 1), P('amount', 'Độ đậm', 0, 100, 70)], SOB + '''
vec4 effect(vec2 uv){ float e = clamp(sobel(uv, line) * amount * 0.03, 0.0, 1.0); float paper = 0.93 + 0.05 * noise(uv * u_res * 0.8); return vec4(vec3(paper) * (1.0 - e) * vec3(1.0, 0.98, 0.94), 1.0); }''')
FX['sobelw'] = E('Nét viền trắng đen', 'Nghệ thuật', '⚪', [P('amount', 'Mức', 0, 100, 70)], SOB + '''
vec4 effect(vec2 uv){ float e = clamp(sobel(uv, 1.0) * amount * 0.04, 0.0, 1.0); return vec4(vec3(e), 1.0); }''')
FX['neonline'] = E('Nét neon trên nền tối', 'Nghệ thuật', '🌠', [P('amount', 'Độ sáng', 0, 100, 70), SPD], SOB + '''
vec4 effect(vec2 uv){ float e = clamp(sobel(uv, 1.5) * 1.4, 0.0, 1.0); vec3 h = hsv2rgb(vec3(fract(luma(tex(uv).rgb) * 0.8 + u_time * speed * 0.05), 0.85, 1.0));
  return vec4(h * e * amount * 0.02 + tex(uv).rgb * 0.08, 1.0); }''')
FX['blueprint'] = E('Bản vẽ kỹ thuật', 'Nghệ thuật', '📐', [P('amount', 'Mức', 0, 100, 70)], SOB + '''
vec4 effect(vec2 uv){ float e = clamp(sobel(uv, 1.2) * amount * 0.035, 0.0, 1.0); vec2 g = fract(uv * u_res / 28.0); float grid = step(g.x, 0.03) + step(g.y, 0.03);
  vec3 bg = vec3(0.05, 0.22, 0.55) + grid * 0.07; return vec4(mix(bg, vec3(0.9, 0.95, 1.0), e), 1.0); }''')
FX['stained'] = E('Kính màu', 'Nghệ thuật', '🪟', [P('cells', 'Số mảnh', 4, 40, 14), P('edge', 'Viền', 0, 100, 60)], '''
vec2 h2(vec2 p){ return vec2(rand(p), rand(p + 17.3)); }
vec4 effect(vec2 uv){ vec2 g = vec2(cells * u_res.x / u_res.y, cells); vec2 p = uv * g; vec2 i = floor(p); vec2 f = fract(p);
  float md = 9.0, md2 = 9.0; vec2 best = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 n = vec2(float(x), float(y)); vec2 pt = n + h2(i + n); float d = length(pt - f);
    if (d < md) { md2 = md; md = d; best = (i + n + h2(i + n)) / g; } else if (d < md2) md2 = d; }
  vec4 c = tex(best); float line = smoothstep(0.0, 0.08, md2 - md); return vec4(c.rgb * mix(1.0 - edge * 0.01, 1.0, line), c.a); }''')
FX['mosaic'] = E('Khảm vuông', 'Nghệ thuật', '🧩', [P('cell', 'Cỡ ô', 4, 80, 24), P('grout', 'Mạch vữa', 0, 100, 30)], '''
vec4 effect(vec2 uv){ vec2 g = u_res / cell; vec2 id = floor(uv * g); vec4 c = tex((id + 0.5) / g); vec2 f = fract(uv * g);
  float m = step(grout * 0.004, f.x) * step(grout * 0.004, f.y); return vec4(c.rgb * mix(0.35, 1.0, m), c.a); }''')
FX['cmykdots'] = E('Chấm in CMYK', 'Nghệ thuật', '🖨️', [P('cell', 'Cỡ chấm', 4, 30, 9)], '''
float dotc(vec2 uv, float ang, float v){ float s = sin(ang), c = cos(ang); mat2 m = mat2(c, -s, s, c); vec2 p = m * (uv * u_res) / cell; vec2 f = fract(p) - 0.5; return smoothstep(0.45 * sqrt(v) + 0.08, 0.45 * sqrt(v) - 0.08, length(f)); }
vec4 effect(vec2 uv){ vec3 c = tex(uv).rgb; float k = 1.0 - max(c.r, max(c.g, c.b)); vec3 cmy = 1.0 - c - k;
  float cc = dotc(uv, 0.26, cmy.x), mm = dotc(uv, 1.31, cmy.y), yy = dotc(uv, 0.0, cmy.z);
  vec3 col = vec3(1.0) * (1.0 - cc * vec3(1.0, 0.0, 0.0) * 0.9) ; col *= 1.0 - mm * vec3(0.0, 1.0, 0.0) * 0.9; col *= 1.0 - yy * vec3(0.0, 0.0, 1.0) * 0.9; return vec4(col, 1.0); }''')
FX['infrared'] = E('Hồng ngoại', 'Nghệ thuật', '🌸', [P('amount', 'Mức', 0, 100, 80)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 s = vec3(c.b, c.g * 0.4 + c.r * 0.3, c.r); s = mix(s, vec3(luma(s)) + vec3(0.25, 0.0, 0.1) * c.g, 0.4); return vec4(mix(c.rgb, s, amount * 0.01), c.a); }''')
FX['xray'] = E('Tia X', 'Nghệ thuật', '🩻', [P('amount', 'Mức', 0, 100, 80)], '''
vec4 effect(vec2 uv){ float l = 1.0 - luma(tex(uv).rgb); l = pow(l, 1.4); vec3 s = vec3(0.1, 0.35, 0.6) * l * 1.8 + vec3(0.6, 0.85, 1.0) * pow(l, 3.0); return vec4(mix(tex(uv).rgb, s, amount * 0.01), 1.0); }''')
FX['crystal'] = E('Tinh thể', 'Nghệ thuật', '💎', [P('cells', 'Số mảnh', 3, 30, 10), P('amount', 'Độ khúc xạ', 0, 100, 20)], '''
vec2 h2(vec2 p){ return vec2(rand(p), rand(p + 9.1)); }
vec4 effect(vec2 uv){ vec2 g = vec2(cells * u_res.x / u_res.y, cells); vec2 p = uv * g; vec2 i = floor(p); vec2 f = fract(p); float md = 9.0; vec2 off = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 n = vec2(float(x), float(y)); vec2 pt = n + h2(i + n); float d = length(pt - f); if (d < md) { md = d; off = (pt - f); } }
  vec4 c = tex(uv + off * amount * 0.0006 * cells); c.rgb *= 0.85 + 0.3 * (1.0 - md); return c; }''')
