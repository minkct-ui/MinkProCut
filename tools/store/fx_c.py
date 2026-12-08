from fx_a import P, C, E, FX, AMT, SPD
# Gói “Lớp phủ”: ánh sáng / hạt / thời tiết dựng bằng thuật toán, cộng (screen) lên hình bên dưới — thay cho video phủ quay thật.
CAT = 'Lớp phủ'
OV = {}
def O(key, name, icon, params, glsl): OV[key] = E(name, CAT, icon, params, glsl)
SCR = 'vec3 scr(vec3 a, vec3 b){ return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }\n'

# ---------------- RÒ SÁNG ----------------
O('leakwarm', 'Rò sáng ấm', '🌅', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 0, 20, 4)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.15;
  float a = smoothstep(0.95, 0.0, length((uv - vec2(0.05 + 0.2 * sin(t), 0.5 + 0.35 * cos(t * 0.8))) * vec2(0.8, 1.5)));
  float b = smoothstep(0.8, 0.0, length((uv - vec2(0.97 - 0.18 * cos(t * 1.3), 0.2 + 0.3 * sin(t * 0.9))) * vec2(1.0, 1.1)));
  float k = 0.55 + 0.45 * sin(t * 3.0);
  vec3 L = (vec3(1.0, 0.42, 0.08) * a * k + vec3(1.0, 0.78, 0.25) * b * (1.35 - k)) * amount * 0.012;
  return vec4(scr(c.rgb, L), c.a); }''')
O('leakcool', 'Rò sáng lạnh', '💠', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 0, 20, 4)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.15;
  float a = smoothstep(0.95, 0.0, length((uv - vec2(0.95 - 0.2 * sin(t), 0.45 + 0.3 * cos(t * 0.7))) * vec2(0.9, 1.4)));
  float b = smoothstep(0.8, 0.0, length((uv - vec2(0.1 + 0.2 * cos(t * 1.1), 0.85 - 0.25 * sin(t * 0.8))) * vec2(1.0, 1.2)));
  float k = 0.55 + 0.45 * sin(t * 2.6);
  vec3 L = (vec3(0.15, 0.55, 1.0) * a * k + vec3(0.9, 0.25, 0.9) * b * (1.35 - k)) * amount * 0.012;
  return vec4(scr(c.rgb, L), c.a); }''')
O('leakprism', 'Rò sáng cầu vồng', '🌈', [P('amount', 'Mức', 0, 100, 60), P('speed', 'Tốc độ', 0, 20, 4)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.1;
  float edge = smoothstep(0.6, 0.0, abs(uv.x - (0.15 + 0.1 * sin(t * 2.0))));
  vec3 rb = hsv2rgb(vec3(fract(uv.y * 0.8 + t), 0.85, 1.0));
  float edge2 = smoothstep(0.5, 0.0, abs(uv.x - (0.9 - 0.08 * cos(t * 1.7))));
  vec3 L = (rb * edge * 0.9 + hsv2rgb(vec3(fract(uv.y * 0.6 - t + 0.4), 0.8, 1.0)) * edge2 * 0.7) * amount * 0.01 * (0.6 + 0.4 * sin(t * 6.0));
  return vec4(scr(c.rgb, L), c.a); }''')
O('filmburn', 'Cháy phim', '🔥', [P('amount', 'Mức', 0, 100, 75), P('speed', 'Nhịp', 1, 20, 6)], SCR + '''
float fbn(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.1 + 3.7; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float cyc = fract(u_time * speed * 0.08); float env = smoothstep(0.0, 0.2, cyc) * smoothstep(0.75, 0.3, cyc);
  float n = fbn(uv * 3.0 + vec2(0.0, u_time * 0.5)); float edge = smoothstep(0.1, 1.1, (1.0 - uv.x) * 0.9 + n * 0.8 - 0.35);
  vec3 col2 = mix(vec3(1.0, 0.15, 0.0), vec3(1.0, 0.9, 0.55), smoothstep(0.35, 0.9, edge * (0.6 + n)));
  return vec4(scr(c.rgb, col2 * edge * env * amount * 0.016), c.a); }''')
O('flaresweep', 'Chói ống kính quét', '✨', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 1, 20, 5)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); float x = fract(u_time * speed * 0.06) * 1.6 - 0.3; vec2 f = vec2(x, 0.35 + 0.12 * sin(u_time * speed * 0.2));
  vec2 d = (uv - f) * asp; float core = exp(-length(d) * 22.0); float streak = exp(-abs(uv.y - f.y) * 70.0) * exp(-abs(uv.x - f.x) * 2.2);
  vec3 L = vec3(1.0, 0.92, 0.75) * (core * 1.4 + streak * 0.7);
  for (int i = 1; i < 4; i++) { float fi = float(i); vec2 g = mix(f, vec2(1.0) - f, fi * 0.28); float r = 0.03 + fi * 0.012; L += hsv2rgb(vec3(fract(fi * 0.22), 0.6, 1.0)) * smoothstep(r, r * 0.6, length((uv - g) * asp)) * 0.25; }
  float edge = smoothstep(0.0, 0.25, x + 0.3) * smoothstep(1.6, 1.2, x + 0.3);
  return vec4(scr(c.rgb, L * amount * 0.011 * edge), c.a); }''')
O('godrays', 'Tia nắng xuyên', '🌤️', [P('amount', 'Mức', 0, 100, 65), P('speed', 'Tốc độ', 0, 20, 3)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 d = (uv - vec2(0.12, 1.12)) * asp; float ang = atan(d.y, d.x); float t = u_time * speed * 0.2;
  float r1 = 0.5 + 0.5 * sin(ang * 22.0 + t); float r2 = 0.5 + 0.5 * sin(ang * 9.0 - t * 0.7 + 2.0); float rays = pow(r1 * r2, 1.6);
  float fall = exp(-length(d) * 1.5); vec3 L = vec3(1.0, 0.9, 0.62) * rays * fall * amount * 0.016;
  return vec4(scr(c.rgb, L), c.a); }''')
O('sunburst', 'Tia sáng xoay', '☀️', [P('amount', 'Mức', 0, 100, 55), P('rays', 'Số tia', 4, 40, 16), P('speed', 'Tốc độ', 0, 20, 3)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 d = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); float ang = atan(d.y, d.x) / 6.2832; float w = step(0.5, fract(ang * rays + u_time * speed * 0.05));
  float fall = smoothstep(0.9, 0.05, length(d)); vec3 L = mix(vec3(1.0, 0.8, 0.3), vec3(1.0, 0.95, 0.8), fall) * w * fall * amount * 0.0085;
  return vec4(scr(c.rgb, L), c.a); }''')

# ---------------- PHÁO & LẤP LÁNH ----------------
O('fireworks', 'Pháo hoa', '🎆', [P('amount', 'Độ sáng', 0, 100, 80), P('speed', 'Nhịp', 1, 20, 6)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float asp = u_res.x / u_res.y; vec3 L = vec3(0.0);
  for (int b = 0; b < 4; b++) { float fb = float(b); float per = 2.4; float tt = u_time * speed * 0.2 + fb * 0.95; float id = floor(tt / per) + fb * 13.0; float ph = fract(tt / per);
    vec2 cen = vec2(0.2 + 0.6 * rand(vec2(id, 1.0)), 0.45 + 0.4 * rand(vec2(id, 2.0))); vec3 pc = hsv2rgb(vec3(rand(vec2(id, 3.0)), 0.65, 1.0));
    if (ph < 0.18) { vec2 rp = vec2(cen.x, mix(-0.05, cen.y, ph / 0.18)); vec2 dd = (uv - rp) * vec2(asp, 1.0); L += vec3(1.0, 0.85, 0.5) * 0.0008 / (dot(dd, dd) + 0.0003); }
    else { float q = (ph - 0.18) / 0.82; float fade = (1.0 - q); fade *= fade;
      for (int i = 0; i < 28; i++) { float a = float(i) / 28.0 * 6.2832 + rand(vec2(id, 4.0)) * 6.0; float sp = 0.7 + 0.3 * rand(vec2(id, float(i)));
        vec2 pos = cen + vec2(cos(a), sin(a)) * (1.0 - exp(-q * 4.0)) * 0.3 * sp; pos.y -= q * q * 0.25;
        vec2 dd = (uv - pos) * vec2(asp, 1.0); L += pc * 0.00035 / (dot(dd, dd) + 0.00012) * fade * (0.6 + 0.4 * sin(q * 40.0 + float(i))); } } }
  return vec4(scr(c.rgb, L * amount * 0.012), c.a); }''')
O('confetti', 'Pháo giấy', '🎊', [P('amount', 'Mật độ', 0, 100, 60), P('speed', 'Tốc độ', 1, 20, 6)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 outc = c.rgb;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 5.0 + fl * 3.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y += u_time * speed * (0.22 + fl * 0.1); p.x += sin(p.y * 1.3 + fl * 2.0) * 0.4;
    vec2 id = floor(p); vec2 f = fract(p) - 0.5; float on = step(1.0 - amount * 0.0085, rand(id + fl * 7.0)); float a = rand(id) * 6.28 + u_time * (rand(id + 1.0) - 0.5) * 7.0; float cs = cos(a), sn = sin(a);
    vec2 q = mat2(cs, -sn, sn, cs) * (f - (vec2(rand(id + 2.0), rand(id + 5.0)) - 0.5) * 0.3);
    float m = step(abs(q.x), 0.2) * step(abs(q.y), 0.095 * (0.4 + 0.6 * abs(cos(u_time * 4.0 + rand(id + 3.0) * 9.0))));
    outc = mix(outc, hsv2rgb(vec3(rand(id + 9.0), 0.75, 1.0)), m * on); }
  return vec4(outc, c.a); }''')
O('glints', 'Lấp lánh 4 cánh', '💫', [P('amount', 'Mật độ', 0, 100, 55), P('speed', 'Tốc độ', 1, 20, 5)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 L = vec3(0.0);
  for (int k = 0; k < 2; k++) { float fk = float(k); vec2 g = vec2((5.0 + fk * 4.0) * u_res.x / u_res.y, 5.0 + fk * 4.0); vec2 p = uv * g + fk * 5.0; vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.006, rand(id + fk)); vec2 o = (vec2(rand(id + 2.0), rand(id + 4.0)) - 0.5) * 0.4; vec2 d = abs(f - o); float tw = 0.5 + 0.5 * sin(u_time * speed * 0.9 + rand(id + 7.0) * 6.28); tw = tw * tw;
    float st = exp(-d.x * 34.0) * exp(-d.y * 5.0) + exp(-d.y * 34.0) * exp(-d.x * 5.0) + exp(-length(d) * 16.0) * 0.9; L += vec3(1.0, 0.96, 0.85) * st * on * tw; }
  return vec4(c.rgb + L * 1.3, c.a); }''')
O('starfield', 'Bay xuyên sao', '🌌', [P('amount', 'Mật độ', 0, 100, 60), P('speed', 'Tốc độ', 1, 20, 5)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0); vec3 L = vec3(0.0); float t = u_time * speed * 0.06;
  for (int i = 0; i < 4; i++) { float fi = float(i); float z = fract(fi / 4.0 + t); float s = mix(24.0, 1.2, z); vec2 g = p * s + fi * 17.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float r = rand(id);
    float on = step(1.0 - amount * 0.0065, r); float st = smoothstep(0.16 * (0.4 + z), 0.0, length(f - (vec2(rand(id + 1.0), rand(id + 2.0)) - 0.5) * 0.6)); L += vec3(0.85, 0.92, 1.0) * st * on * smoothstep(0.0, 0.15, z) * smoothstep(1.0, 0.8, z) * 1.6; }
  return vec4(scr(c.rgb, L), c.a); }''')
O('bubbles', 'Bong bóng bay lên', '🫧', [P('amount', 'Mật độ', 0, 100, 55), P('speed', 'Tốc độ', 1, 20, 5)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 outc = c.rgb;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 5.0 + fl * 3.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y -= u_time * speed * (0.18 + fl * 0.06); p.x += sin(p.y * 1.8 + fl) * 0.18; vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.0065, rand(id + fl * 11.0)); vec2 o = (vec2(rand(id + 2.0), rand(id + 5.0)) - 0.5) * 0.3; vec2 q = f - o; float r = 0.1 + 0.16 * rand(id + 8.0); float d = length(q);
    float ring = smoothstep(0.02, 0.0, abs(d - r)); float fill = smoothstep(r, 0.0, d) * 0.12; float hl = smoothstep(0.05, 0.0, length(q - vec2(-r * 0.4, -r * 0.4))) * 0.8;
    outc += vec3(0.85, 0.95, 1.0) * (ring * 0.9 + fill * 1.6 + hl) * on; }
  return vec4(clamp(outc, 0.0, 1.0), c.a); }''')
O('petals', 'Cánh hoa rơi', '🌸', [P('amount', 'Mật độ', 0, 100, 50), P('speed', 'Tốc độ', 1, 20, 4)], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec3 outc = c.rgb;
  for (int L = 0; L < 3; L++) { float fl = float(L); float sc = 5.0 + fl * 4.0; vec2 p = uv * vec2(sc * u_res.x / u_res.y, sc); p.y += u_time * speed * (0.22 + fl * 0.08); p.x += sin(p.y * 1.6 + fl * 2.0 + u_time * 0.6) * 0.55; vec2 id = floor(p); vec2 f = fract(p) - 0.5;
    float on = step(1.0 - amount * 0.006, rand(id + fl * 9.0)); float a = rand(id) * 6.28 + u_time * (rand(id + 1.0) - 0.5) * 3.5; float cs = cos(a), sn = sin(a);
    vec2 q = mat2(cs, -sn, sn, cs) * (f - (vec2(rand(id + 2.0), rand(id + 5.0)) - 0.5) * 0.35); q.x *= 1.0 + 0.35 * sin(u_time * 2.0 + rand(id) * 9.0);
    float m = smoothstep(0.04, 0.0, length(q * vec2(1.0, 1.5)) - 0.2); vec3 pc = mix(vec3(1.0, 0.72, 0.82), vec3(1.0, 0.9, 0.93), rand(id + 7.0)); outc = mix(outc, pc, m * on * 0.92); }
  return vec4(outc, c.a); }''')

# ---------------- KHÍ QUYỂN ----------------
O('aurora', 'Cực quang', '🌌', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 0, 20, 4)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.1; vec3 L = vec3(0.0);
  for (int i = 0; i < 3; i++) { float fi = float(i); float y = 0.78 - fi * 0.06 + 0.1 * sin(uv.x * 3.0 + t * 2.0 + fi * 2.0) + 0.05 * sin(uv.x * 7.0 - t * 3.0);
    float band = exp(-pow((uv.y - y) * 10.0, 2.0)); float curtain = 0.5 + 0.5 * noise(vec2(uv.x * 14.0 + t * 4.0, fi * 3.0)); float hue = mix(0.33, 0.78, clamp(fi / 2.0 + 0.2 * sin(uv.x * 2.0 + t), 0.0, 1.0));
    L += hsv2rgb(vec3(hue, 0.7, 1.0)) * band * curtain * (1.0 - smoothstep(0.0, 0.6, uv.y - y) * 0.0); }
  return vec4(scr(c.rgb, L * amount * 0.011), c.a); }''')
O('fogmorning', 'Sương sớm', '🌫️', [P('amount', 'Mức', 0, 100, 55), P('speed', 'Tốc độ', 0, 20, 3)], SCR + '''
float fb2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 5.1; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float t = u_time * speed * 0.03; float n = fb2(uv * vec2(3.0 * u_res.x / u_res.y, 2.2) + vec2(t, -t * 0.6)); float low = smoothstep(0.1, 1.0, uv.y);
  float fog = smoothstep(0.3, 0.9, n) * (0.35 + 0.65 * low); return vec4(mix(c.rgb, vec3(0.88, 0.92, 0.97), fog * amount * 0.016), c.a); }''')
O('lightning', 'Sấm sét', '⚡', [P('amount', 'Mức', 0, 100, 80), P('speed', 'Nhịp', 1, 20, 5)], SCR + '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float tt = u_time * speed * 0.17; float k = floor(tt); float ph = fract(tt); float on = step(0.25, rand(vec2(k, 1.0)));
  float x0 = 0.2 + 0.6 * rand(vec2(k, 2.0)); float x = x0 + 0.07 * sin(uv.y * 17.0 + k) + 0.035 * noise(vec2(uv.y * 40.0, k)) + (uv.y - 0.5) * 0.12 * (rand(vec2(k, 3.0)) - 0.5) * 4.0;
  float flick = exp(-ph * 3.2) * (0.6 + 0.4 * sin(ph * 60.0)); float bolt = exp(-abs(uv.x - x) * 140.0) * step(1.0 - uv.y, 0.04 + 0.96 * smoothstep(0.0, 0.25, ph));
  vec3 L = vec3(0.85, 0.9, 1.0) * (bolt * 1.3 + 0.4 * exp(-ph * 4.0)) * flick * on;
  return vec4(scr(c.rgb, L * amount * 0.012), c.a); }''')
O('matrix', 'Mưa mã Matrix', '🟩', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 1, 20, 6), C('tint', 'Màu', '#22ff77')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); float cols = 34.0; float asp = u_res.x / u_res.y; vec2 g = vec2(floor(uv.x * cols * asp), 0.0); float rs = 0.3 + rand(g) * 0.9; float off = rand(g + 4.0) * 10.0;
  float row = uv.y * cols; float head = fract(off + u_time * speed * 0.05 * rs); float d = fract(head - uv.y * 0.8 + 1.0); float trail = pow(1.0 - d, 3.0) * step(d, 0.8);
  vec2 cell = vec2(g.x, floor(row)); float glyph = step(0.4, rand(cell + floor(u_time * 6.0 * rs))); vec2 f = fract(vec2(uv.x * cols * asp, row)); float box = step(0.15, f.x) * step(f.x, 0.85) * step(0.1, f.y) * step(f.y, 0.9);
  float lead = step(0.93, 1.0 - d) * 1.2; vec3 L = tint * trail * glyph * box + vec3(0.8, 1.0, 0.85) * lead * glyph * box;
  return vec4(c.rgb * (1.0 - 0.18 * amount * 0.01) + L * amount * 0.012 * 1.4, c.a); }''')
O('scanhud', 'Quét công nghệ (HUD)', '🛰️', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 0, 20, 4), C('tint', 'Màu', '#22d3ee')], '''
vec4 effect(vec2 uv){ vec4 c = tex(uv); vec2 asp = vec2(u_res.x / u_res.y, 1.0); vec2 g = uv * asp * 14.0; vec2 gf = abs(fract(g) - 0.5); float grid = (smoothstep(0.47, 0.5, gf.x) + smoothstep(0.47, 0.5, gf.y)) * 0.18;
  float sy = fract(u_time * speed * 0.08); float scan = exp(-abs(uv.y - sy) * 40.0) * 0.9 + exp(-max(uv.y - sy, 0.0) * 6.0) * step(uv.y, sy) * 0.15; vec2 e = min(uv, 1.0 - uv); float corner = step(min(e.x, e.y), 0.004) * 0.0 + (step(e.x, 0.006) * step(e.y, 0.06) + step(e.y, 0.006) * step(e.x, 0.06 / asp.x)) * 1.0;
  vec3 L = tint * (grid + scan + corner * 0.9) * amount * 0.011; return vec4(c.rgb + L * (0.5 + 0.5 * step(0.0, 1.0)), c.a); }''')
O('flamebottom', 'Lửa cháy dưới đáy', '🔥', [P('amount', 'Mức', 0, 100, 70), P('speed', 'Tốc độ', 1, 20, 6)], SCR + '''
float fb3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.07 + 1.9; a *= 0.5; } return s; }
vec4 effect(vec2 uv){ vec4 c = tex(uv); float h = uv.y; float n = fb3(vec2(uv.x * 7.0, uv.y * 3.0 + u_time * speed * 0.4)); float flame = smoothstep(0.0, 0.5, n * 1.5 - h * 2.8 + 0.5 * amount * 0.01);
  vec3 col2 = mix(vec3(1.0, 0.18, 0.0), vec3(1.0, 0.85, 0.3), smoothstep(0.5, 1.3, flame)); return vec4(scr(c.rgb, col2 * flame * 1.1), c.a); }''')

FX_OVERLAYS = OV
