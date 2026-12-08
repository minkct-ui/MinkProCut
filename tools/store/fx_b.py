from fx_a import P, C, E, FX, AMT, SPD
# ---------------- MÉO ----------------
FX['lens'] = E('Thấu kính phóng đại', 'Méo', '🔍', [P('amount', 'Độ phóng', 0, 100, 50), P('size', 'Cỡ kính', 5, 60, 25), SPD], '''
vec4 effect(vec2 uv){ vec2 c0 = vec2(0.5 + 0.28 * sin(u_time * speed * 0.3), 0.5 + 0.18 * cos(u_time * speed * 0.4)); vec2 asp = vec2(u_res.x / u_res.y, 1.0);
  vec2 d = (uv - c0) * asp; float r = length(d); float R = size * 0.01; float k = smoothstep(R, R * 0.8, r);
  vec2 q = uv - (uv - c0) * k * amount * 0.006; vec4 col = tex(q); col.rgb += smoothstep(0.006, 0.0, abs(r - R)) * 0.5; return col; }''')
FX['waterripple'] = E('Sóng nước lan', 'Méo', '💧', [P('amount', 'Mức', 0, 100, 45), P('freq', 'Tần số', 2, 60, 24), SPD], '''
vec4 effect(vec2 uv){ vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float r = length(d); float w = sin(r * freq - u_time * speed) * exp(-r * 2.0);
  return tex(uv + normalize(d + 1e-5) * w * amount * 0.0007); }''')
FX['melt'] = E('Tan chảy', 'Méo', '🫠', [P('amount', 'Mức', 0, 100, 22), SPD], '''
vec4 effect(vec2 uv){ float n = noise(vec2(uv.x * 12.0, u_time * speed * 0.2)); float m = pow(uv.y, 1.5) * n * amount * 0.004 * 10.0; return tex(vec2(uv.x + sin(uv.y * 20.0 + u_time * speed) * 0.003, uv.y - m)); }''')
FX['quadmirror'] = E('Gương bốn góc', 'Méo', '🪞', [], '''
vec4 effect(vec2 uv){ vec2 q = 0.5 - abs(uv - 0.5); return tex(q * 2.0); }''')
FX['jelly'] = E('Rung như thạch', 'Méo', '🍮', [P('amount', 'Mức', 0, 100, 40), SPD], '''
vec4 effect(vec2 uv){ float w = sin(uv.y * 8.0 + u_time * speed) * sin(u_time * speed * 0.5) * amount * 0.0008 * 10.0; return tex(vec2(uv.x + w, uv.y + w * 0.5 * sin(uv.x * 6.0 + u_time * speed))); }''')
FX['glassbreak'] = E('Kính vỡ', 'Méo', '🪟', [P('cells', 'Số mảnh', 3, 30, 9), P('amount', 'Độ lệch', 0, 100, 40)], '''
vec2 h2(vec2 p){ return vec2(rand(p), rand(p + 5.7)); }
vec4 effect(vec2 uv){ vec2 g = vec2(cells * u_res.x / u_res.y, cells); vec2 p = uv * g; vec2 i = floor(p); vec2 f = fract(p); float md = 9.0, md2 = 9.0; vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 n = vec2(float(x), float(y)); vec2 pt = n + h2(i + n); float d = length(pt - f); if (d < md) { md2 = md; md = d; id = i + n; } else if (d < md2) md2 = d; }
  vec2 off = (h2(id + 3.0) - 0.5) * amount * 0.001 * 6.0; vec4 c = tex(uv + off); float crack = smoothstep(0.0, 0.05, md2 - md);
  return vec4(c.rgb * mix(0.3, 1.0, crack) + (1.0 - crack) * 0.25, c.a); }''')
FX['pinchcenter'] = E('Bóp méo trung tâm', 'Méo', '🔻', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec2 d = uv - 0.5; float r = length(d); return tex(0.5 + d * (1.0 - amount * 0.006 * (1.0 - smoothstep(0.0, 0.7, r)))); }''')
FX['spiralzoom'] = E('Xoắn zoom', 'Méo', '🌀', [P('amount', 'Mức', 0, 100, 40), SPD], '''
vec4 effect(vec2 uv){ vec2 d = uv - 0.5; float r = length(d); float a = amount * 0.01 * 3.0 * (0.7 - r) * sin(u_time * speed * 0.5); float c = cos(a), s = sin(a); return tex(0.5 + mat2(c, -s, s, c) * d); }''')
FX['stretchx'] = E('Kéo giãn ngang', 'Méo', '↔️', [P('amount', 'Mức', 0, 100, 40)], '''
vec4 effect(vec2 uv){ float x = uv.x - 0.5; float s = sign(x) * pow(abs(x) * 2.0, 1.0 + amount * 0.012) * 0.5; return tex(vec2(0.5 + s, uv.y)); }''')

# ---------------- CHUYỂN ĐỘNG ----------------
FX['bouncezoom'] = E('Zoom nảy', 'Chuyển động', '⛹️', [P('amount', 'Mức', 0, 100, 40), P('speed', 'Nhịp', 1, 20, 6)], '''
vec4 effect(vec2 uv){ float k = abs(sin(u_time * speed * 0.5)); float s = 1.0 - amount * 0.003 * (1.0 - pow(k, 0.6)); return tex(0.5 + (uv - 0.5) * s); }''')
FX['handheld'] = E('Rung tay kiểu vlog', 'Chuyển động', '🤳', [P('amount', 'Mức', 0, 100, 35), P('speed', 'Tốc độ', 1, 20, 5)], '''
vec4 effect(vec2 uv){ float t = u_time * speed * 0.6; vec2 o = (vec2(noise(vec2(t, 1.0)), noise(vec2(t, 7.0))) - 0.5) * amount * 0.0006 * 12.0; float a = (noise(vec2(t, 13.0)) - 0.5) * amount * 0.0006 * 4.0;
  vec2 d = uv - 0.5; float c = cos(a), s = sin(a); return tex(0.5 + mat2(c, -s, s, c) * d * 0.96 + o); }''')
FX['rotatespin'] = E('Xoay vòng', 'Chuyển động', '🔄', [P('speed', 'Tốc độ', -20, 20, 4), P('zoom', 'Phóng', 100, 200, 150)], '''
vec4 effect(vec2 uv){ float a = u_time * speed * 0.2; vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float c = cos(a), s = sin(a); d = mat2(c, -s, s, c) * d / (zoom * 0.01); d /= vec2(u_res.x / u_res.y, 1.0); return tex(0.5 + d); }''')
FX['scrollloop'] = E('Cuộn lặp ngang', 'Chuyển động', '🎠', [P('speed', 'Tốc độ', -20, 20, 4)], '''
vec4 effect(vec2 uv){ return tex(vec2(fract(uv.x + u_time * speed * 0.05), uv.y)); }''')
FX['beatflash'] = E('Chớp theo nhịp', 'Chuyển động', '💥', [P('bpm', 'Nhịp / phút', 60, 200, 120), P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ float ph = fract(u_time * bpm / 60.0); float k = exp(-ph * 7.0); vec4 c = tex(0.5 + (uv - 0.5) * (1.0 - k * 0.04)); c.rgb += k * amount * 0.006; return c; }''')
FX['tilt3d'] = E('Nghiêng 3D', 'Chuyển động', '📐', [P('amount', 'Góc', 0, 100, 40), SPD], '''
vec4 effect(vec2 uv){ float a = sin(u_time * speed * 0.4) * amount * 0.006; vec2 d = uv - 0.5; float z = 1.0 + d.x * a * 2.0; vec2 q = vec2(d.x / z, d.y / z) + 0.5; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec4(0.0, 0.0, 0.0, 1.0); return tex(q); }''')
FX['echo'] = E('Dư ảnh nhân bóng', 'Chuyển động', '👥', [P('amount', 'Mức', 0, 100, 50), P('dist', 'Khoảng cách', 1, 50, 12), SPD], '''
vec4 effect(vec2 uv){ vec2 dir = vec2(cos(u_time * speed * 0.3), sin(u_time * speed * 0.3)) * dist * 0.003; vec4 c = tex(uv);
  vec3 acc = c.rgb; float w = 1.0; for (int i = 1; i <= 4; i++) { float k = float(i); float f = (1.0 - k / 5.0) * amount * 0.01; acc += tex(uv - dir * k).rgb * f; w += f; } return vec4(acc / w, c.a); }''')

# ---------------- THỜI TIẾT & HẠT ----------------
FX['heavyrain'] = E('Mưa nặng hạt', 'Thời tiết', '🌧️', [P('amount', 'Mật độ', 0, 100, 60), P('speed', 'Tốc độ', 1, 20, 9)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float acc = 0.0;
  for (int L = 0; L < 3; L++) { float fl = float(L); vec2 p = uv * vec2(90.0 + fl * 50.0, 6.0 + fl * 3.0); p.y += u_time * speed * (1.0 + fl * 0.4); p.x += p.y * 0.12; vec2 id = floor(p); vec2 f = fract(p);
    float on = step(1.0 - amount * 0.004 * (1.0 + fl * 0.3), rand(id + fl * 11.0)); float len = 0.35 + 0.5 * rand(id + 3.0); float streak = smoothstep(0.0, 0.2, f.y) * smoothstep(len, len - 0.3, f.y) * smoothstep(0.5, 0.0, abs(f.x - 0.5)) * 1.6; acc += on * streak * (0.5 - fl * 0.12); }
  vec3 col = c.rgb * 0.88 + vec3(0.72, 0.8, 0.9) * acc * 0.55; return vec4(col, c.a); }''')
FX['blizzard'] = E('Bão tuyết', 'Thời tiết', '❄️', [P('amount', 'Mật độ', 0, 100, 65), P('wind', 'Gió', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float acc = 0.0;
  for (int L = 0; L < 4; L++) { float fl = float(L); float sc = 10.0 + fl * 9.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y += u_time * (1.2 + fl * 0.5); p.x += u_time * wind * 0.04 * (1.0 + fl * 0.3) + sin(u_time + fl) * 0.4;
    vec2 id = floor(p); vec2 f = fract(p) - 0.5; vec2 o = (vec2(rand(id + fl), rand(id + fl * 2.0 + 5.0)) - 0.5) * 0.6; float on = step(1.0 - amount * 0.01, rand(id + 9.0 + fl));
    acc += on * smoothstep(0.18 - fl * 0.02, 0.0, length(f - o)); }
  return vec4(mix(c.rgb, vec3(1.0), clamp(acc, 0.0, 1.0) * 0.9) + vec3(0.04, 0.05, 0.08) * 0.0, c.a); }''')
FX['starsparkle'] = E('Sao lấp lánh', 'Thời tiết', '🌟', [P('amount', 'Mật độ', 0, 100, 55), P('speed', 'Tốc độ', 1, 20, 5)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 g = vec2(14.0 * u_res.x / u_res.y, 14.0); vec2 p = uv * g; vec2 id = floor(p); vec2 f = fract(p) - 0.5; float acc = 0.0;
  float on = step(1.0 - amount * 0.006, rand(id)); vec2 o = (vec2(rand(id + 2.0), rand(id + 4.0)) - 0.5) * 0.5; vec2 d = abs(f - o); float tw = 0.5 + 0.5 * sin(u_time * speed + rand(id + 7.0) * 6.28);
  float star = max(0.0, 1.0 - (d.x + d.y) * 14.0) * 0.0 + exp(-d.x * 60.0) * exp(-d.y * 12.0) * 0.8 + exp(-d.y * 60.0) * exp(-d.x * 12.0) * 0.8 + exp(-length(d) * 22.0);
  return vec4(c.rgb + vec3(1.0, 0.95, 0.8) * star * on * tw * 1.2, c.a); }''')
FX['embers'] = E('Tia lửa bay', 'Thời tiết', '🔥', [P('amount', 'Mật độ', 0, 100, 55), P('speed', 'Tốc độ', 1, 20, 6)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float acc = 0.0;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 8.0 + fl * 7.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y -= u_time * speed * (0.25 + fl * 0.12); p.x += sin(p.y * 1.7 + u_time + fl * 2.0) * 0.4; vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.008, rand(id + fl * 13.0)); float fl2 = 0.6 + 0.4 * sin(u_time * 12.0 + rand(id) * 40.0); acc += on * smoothstep(0.14, 0.0, length(f - (vec2(rand(id + 1.0), rand(id + 2.0)) - 0.5) * 0.5)) * fl2; }
  return vec4(c.rgb + vec3(1.0, 0.5, 0.12) * acc * 1.3, c.a); }''')
FX['dustgold'] = E('Bụi vàng lơ lửng', 'Thời tiết', '✨', [P('amount', 'Mật độ', 0, 100, 55), P('speed', 'Tốc độ', 1, 20, 3)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float acc = 0.0;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 6.0 + fl * 6.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p += vec2(sin(u_time * speed * 0.2 + fl), u_time * speed * 0.05 * (1.0 + fl)); vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.008, rand(id + fl * 5.0)); float tw = 0.5 + 0.5 * sin(u_time * 2.0 + rand(id) * 20.0); acc += on * smoothstep(0.2, 0.0, length(f - (vec2(rand(id + 3.0), rand(id + 6.0)) - 0.5) * 0.5)) * tw; }
  return vec4(c.rgb + vec3(1.0, 0.85, 0.5) * acc * 0.9, c.a); }''')
FX['meteor'] = E('Mưa sao băng', 'Thời tiết', '☄️', [P('amount', 'Mật độ', 0, 100, 60), P('speed', 'Tốc độ', 1, 20, 6)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = uv * asp; float acc = 0.0;
  vec2 dir = normalize(vec2(-0.75, 0.55)); vec2 prp = vec2(-dir.y, dir.x);
  for (int L = 0; L < 3; L++) { float fl = float(L); float freq = 5.0 + fl * 3.0; float q = dot(p, prp) * freq + fl * 7.1; float id = floor(q); float lat = (fract(q) - 0.5) / freq;
    float r = rand(vec2(id, fl)); float on = step(1.0 - amount * 0.0085, rand(vec2(id + 11.0, fl)));
    float per = 0.9 + r * 1.4; float t = fract(u_time * speed * 0.07 / per + r * 3.0); float s = dot(p, dir); float head = mix(-0.6, 2.2, t) * 0.0 + (0.9 - t * 2.4);
    float dd = s - head; float len = 0.45 + 0.25 * r; float tail = step(0.0, dd) * smoothstep(len, 0.0, dd); float w = (0.0035 + 0.003 * (1.0 - dd / len)) * (1.0 + fl * 0.3);
    float line = smoothstep(w, 0.0, abs(lat)); float headGlow = smoothstep(0.035, 0.0, length(vec2(dd, lat)));
    acc += on * (tail * tail * line * 1.3 + headGlow * 1.2); }
  return vec4(c.rgb * (1.0 - min(acc, 1.0) * 0.15) + vec3(0.85, 0.93, 1.0) * acc, c.a); }''')
FX['smokedrift'] = E('Khói trôi', 'Thời tiết', '💨', [P('amount', 'Mức', 0, 100, 45), P('speed', 'Tốc độ', 1, 20, 4)], '''
float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.02 + 7.3; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float n = fb(uv * vec2(3.0 * u_res.x / u_res.y, 3.0) + vec2(u_time * speed * 0.05, -u_time * speed * 0.03)); n = smoothstep(0.35, 0.85, n);
  return vec4(mix(c.rgb, vec3(0.85, 0.88, 0.92), n * amount * 0.009), c.a); }''')
FX['leaves'] = E('Lá rơi', 'Thời tiết', '🍂', [P('amount', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 1, 20, 5)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 col = c.rgb;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 5.0 + fl * 4.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y += u_time * speed * (0.3 + fl * 0.1); p.x += sin(p.y * 2.0 + fl + u_time) * 0.5; vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.006, rand(id + fl * 9.0)); float a = rand(id) * 6.28 + u_time * (rand(id + 1.0) - 0.5) * 3.0; float cs = cos(a), sn = sin(a); vec2 q = mat2(cs, -sn, sn, cs) * (f - (vec2(rand(id + 2.0), rand(id + 5.0)) - 0.5) * 0.4);
    float m = smoothstep(0.02, 0.0, length(q * vec2(1.0, 2.2)) - 0.16); vec3 lc = mix(vec3(0.85, 0.35, 0.08), vec3(0.75, 0.55, 0.1), rand(id + 7.0)); col = mix(col, lc, m * on); }
  return vec4(col, c.a); }''')

# ---------------- KHUNG & VIỀN ----------------
FX['filmstrip'] = E('Dải phim', 'Khung & viền', '🎞️', [P('speed', 'Tốc độ', 0, 20, 4), P('bar', 'Độ dày', 5, 20, 12)], '''
vec4 effect(vec2 uv){ float b = bar * 0.01; vec4 c = tex(vec2(uv.x, (uv.y - b) / (1.0 - 2.0 * b))); float inBar = step(uv.y, b) + step(1.0 - b, uv.y);
  if (inBar > 0.5) { float x = fract(uv.x * 14.0 - u_time * speed * 0.1); float hole = step(0.18, x) * step(x, 0.62); float yy = abs((uv.y < 0.5 ? uv.y : 1.0 - uv.y) - b * 0.5); float hh = step(yy, b * 0.22); return vec4(vec3(0.04) + vec3(0.9) * hole * hh, 1.0); } return c; }''')
FX['polaroid'] = E('Khung Polaroid', 'Khung & viền', '📸', [P('tilt', 'Nghiêng', -10, 10, 3)], '''
vec4 effect(vec2 uv){ float a = tilt * 0.0175; vec2 d = uv - 0.5; float c = cos(a), s = sin(a); vec2 q = mat2(c, -s, s, c) * d * vec2(u_res.x / u_res.y, 1.0) / 0.92; q.x /= u_res.x / u_res.y; vec2 p = q + 0.5;
  vec2 f = vec2(0.08, 0.06); vec2 lo = vec2(f.x, 0.2), hi = vec2(1.0 - f.x, 1.0 - f.y);
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return vec4(0.12, 0.12, 0.14, 1.0);
  if (p.x > lo.x && p.x < hi.x && p.y > lo.y && p.y < hi.y) return tex((p - lo) / (hi - lo)); return vec4(0.97, 0.96, 0.93, 1.0); }''')
FX['neonframe'] = E('Khung neon', 'Khung & viền', '🟩', [P('amount', 'Độ sáng', 0, 100, 70), C('col', 'Màu', '#22d3ee'), SPD], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = min(uv, 1.0 - uv); float e = min(d.x, d.y); float glow = exp(-e * 60.0) * (0.7 + 0.3 * sin(u_time * speed)); float line = smoothstep(0.006, 0.0, abs(e - 0.03));
  return vec4(c.rgb + col * (glow * 0.5 + line) * amount * 0.012, c.a); }''')
FX['camcorder'] = E('Máy quay REC', 'Khung & viền', '🔴', [P('amount', 'Mức', 0, 100, 60)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = abs(uv - 0.5); vec2 e = 0.5 - d; float br = step(max(e.x, e.y), 0.08) * step(0.05, max(e.x, e.y)) * step(min(e.x, e.y), 0.01) ; 
  float corner = (step(e.x, 0.03) * step(e.y, 0.1) + step(e.y, 0.03) * step(e.x, 0.1)) ; vec3 col = c.rgb + corner * 0.9;
  vec2 rp = (uv - vec2(0.09, 0.1)) * vec2(u_res.x / u_res.y, 1.0); float dot_ = smoothstep(0.022, 0.018, length(rp)) * step(0.5, fract(u_time * 0.8)); col = mix(col, vec3(1.0, 0.1, 0.1), dot_);
  col *= 1.0 - dot(uv - 0.5, uv - 0.5) * 1.0; col += (rand(uv * u_res + u_time) - 0.5) * 0.05 * amount * 0.02; return vec4(col, c.a); }''')
FX['viewfinder'] = E('Ống ngắm máy ảnh', 'Khung & viền', '🎯', [P('amount', 'Độ sáng', 0, 100, 90)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 p = (uv - 0.5) * asp; vec2 hs = 0.5 * asp; float th = 0.012; float acc = 0.0;
  vec2 m = hs - abs(p) - vec2(0.11); /* khoảng cách tới khung góc */
  float brx = step(0.0, m.x) * step(0.0, m.y); float br = 0.0;
  vec2 a = abs(p); vec2 box = hs - vec2(0.11); br += step(abs(a.x - box.x), th) * step(a.y, box.y) * step(box.y - 0.16, a.y) + step(abs(a.y - box.y), th) * step(a.x, box.x) * step(box.x - 0.16, a.x);
  float cr = step(abs(p.x), th * 0.8) * step(abs(p.y), 0.04) + step(abs(p.y), th * 0.8) * step(abs(p.x), 0.04);
  float fb = max(abs(p.x), abs(p.y)); float fbox = step(abs(fb - 0.11), th * 0.8) * (0.5 + 0.5 * step(0.5, fract(u_time * 1.2)));
  float rec = smoothstep(0.016, 0.012, length(p - vec2(-box.x + 0.03, box.y - 0.03))) * step(0.5, fract(u_time * 0.9));
  vec3 col = c.rgb * (1.0 - 0.12 * smoothstep(0.3, 0.8, length(p))) + vec3(1.0) * clamp(br + cr + fbox * 0.8, 0.0, 1.0) * amount * 0.01;
  col = mix(col, vec3(1.0, 0.15, 0.15), rec); return vec4(col, c.a); }''')

# ---------------- MÀU ĐỘNG ----------------
FX['rainbowsweep'] = E('Cầu vồng quét', 'Màu động', '🌈', [P('amount', 'Mức', 0, 100, 50), P('speed', 'Tốc độ', 0, 20, 4)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 h = rgb2hsv(c.rgb); h.x = fract(h.x + (uv.x * 0.5 + u_time * speed * 0.05) * amount * 0.01); return vec4(hsv2rgb(h), c.a); }''')
FX['duoflicker'] = E('Hai tông nhấp nháy', 'Màu động', '🎭', [C('colA', 'Tối', '#1e1b4b'), C('colB', 'Sáng', '#f472b6'), P('speed', 'Nhịp', 1, 20, 6)], '''
vec4 effect(vec2 uv){ float l = luma(tex(uv).rgb); float s = step(0.5, fract(u_time * speed * 0.25)); vec3 a = mix(colA, colB, l); vec3 b = mix(colB, colA, l); return vec4(mix(a, b, s * 0.0 + s), 1.0); }''')
FX['colorsplit'] = E('Chia đôi màu', 'Màu động', '🎨', [P('hue', 'Lệch sắc', 0, 360, 160), P('amount', 'Vị trí', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); if (uv.x < amount * 0.01) return c; vec3 h = rgb2hsv(c.rgb); h.x = fract(h.x + hue / 360.0); return vec4(hsv2rgb(h), c.a); }''')
FX['pulsesat'] = E('Rực màu theo nhịp', 'Màu động', '💓', [P('amount', 'Mức', 0, 100, 60), P('speed', 'Nhịp', 1, 20, 6)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float k = 0.5 + 0.5 * sin(u_time * speed); float l = luma(c.rgb); return vec4(mix(vec3(l), c.rgb, 1.0 + k * amount * 0.025), c.a); }''')

# ---------------- ĐIỆN ẢNH ----------------
FX['tealorange'] = E('Teal & Orange', 'Điện ảnh', '🎥', [P('amount', 'Mức', 0, 100, 60)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float l = luma(c.rgb); vec3 sh = vec3(0.0, 0.55, 0.65), hi = vec3(1.0, 0.62, 0.3); vec3 g = mix(sh, hi, smoothstep(0.1, 0.9, l)); return vec4(mix(c.rgb, c.rgb * 0.5 + g * 0.7, amount * 0.007), c.a); }''')
FX['cineblur'] = E('Mờ nền điện ảnh', 'Điện ảnh', '📷', [P('amount', 'Mức', 0, 100, 50), P('focus', 'Vùng nét', 10, 80, 40)], '''
vec4 effect(vec2 uv){ vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float k = smoothstep(focus * 0.01, focus * 0.01 + 0.35, length(d)); vec3 b = vec3(0.0); float r = k * amount * 0.0007 * 10.0;
  for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; b += tex(uv + vec2(cos(a), sin(a)) * r * (1.0 + float(i % 3))).rgb; } b /= 12.0; return vec4(mix(tex(uv).rgb, b, k), 1.0); }''')
FX['letterglow'] = E('Phim nhựa mộng mị', 'Điện ảnh', '🎞️', [P('amount', 'Mức', 0, 100, 50)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 b = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; b += tex(uv + vec2(cos(a), sin(a)) * 0.01).rgb; } b /= 8.0;
  vec3 col = c.rgb + max(b - 0.5, 0.0) * 0.8 * amount * 0.02 * 2.0; col = mix(col, col * vec3(1.05, 0.98, 0.9) + 0.02, 0.6); col += (rand(uv * u_res + floor(u_time * 24.0)) - 0.5) * 0.05; vec2 d = uv - 0.5; col *= 1.0 - dot(d, d) * 0.8; return vec4(col, c.a); }''')
