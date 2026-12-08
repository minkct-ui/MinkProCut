# Chuyển cảnh từ dự án mã nguồn mở gl-transitions (https://github.com/gl-transitions/gl-transitions, giấy phép MIT / BSD).
# Tệp gốc để nguyên trong tools/store/gl/ (giữ nguyên dòng Author / License). Ở đây chỉ CHUYỂN ĐỊNH DẠNG:
#   uniform float/int/bool → thanh trượt (tối đa 4) · uniform vec3/vec4 tên “colo(u)r” → ô màu (tối đa 3) · còn lại → hằng số theo giá trị mặc định.
import os, re, glob

HERE = os.path.join(os.path.dirname(__file__), 'gl')
# hàm đã có sẵn trong bộ dựng → đổi tên nếu tệp gốc tự định nghĩa trùng
COLLIDE = {'ease', 'fbm', 'getFromColor', 'getToColor', 'hsv2rgb', 'luma', 'mir', 'mixFT', 'noise', 'poly', 'rand', 'rgb2hsv', 'rot2', 'sm', 'tex', 'heart', 'hs', 'grade', 'premul', 'unpremul', 'blendf'}
SKIP = set()  # tệp không biên dịch được (điền sau khi chạy store_compile)
SKIP_FILE = os.path.join(os.path.dirname(__file__), 'gl_skip.txt')
if os.path.exists(SKIP_FILE): SKIP = {l.strip() for l in open(SKIP_FILE, encoding='utf-8') if l.strip()}

CATS = [  # (từ khoá trong Tags / tên, nhóm hiển thị)
    ('glitch', 'Glitch & TV'), ('3d', '3D & lật'), ('flip', '3D & lật'), ('cube', '3D & lật'), ('door', '3D & lật'),
    ('blur', 'Làm mờ'), ('zoom', 'Camera'), ('slide', 'Trượt & đẩy'), ('push', 'Trượt & đẩy'), ('mask', 'Mặt nạ'), ('shape', 'Mặt nạ'),
    ('mosaic', 'Chia khung'), ('grid', 'Chia khung'), ('split', 'Chia khung'), ('distort', 'Biến dạng'), ('warp', 'Biến dạng'), ('swirl', 'Biến dạng'), ('ripple', 'Biến dạng'), ('wave', 'Biến dạng'),
    ('light', 'Ánh sáng & màu'), ('color', 'Ánh sáng & màu'), ('fade', 'Ánh sáng & màu'), ('dissolve', 'Ánh sáng & màu'),
    ('wipe', 'Quét & hình khối'), ('radial', 'Quét & hình khối'),
]

def title(fn):
    t = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', fn)
    t = t.replace('_', ' ')
    return t[0].upper() + t[1:]

def key(fn):
    return re.sub(r'[^a-z0-9]', '', fn.lower())[:28]

def num(s):
    s = s.strip()
    try: return float(s)
    except ValueError: return None

def convert(path):
    fn = os.path.splitext(os.path.basename(path))[0]
    src = open(path, encoding='utf-8').read()
    meta = {}
    for k in ('Author', 'License', 'Description', 'Tags'):
        m = re.search(r'^//\s*' + k + r'\s*:\s*(.+)$', src, re.M | re.I)
        meta[k.lower()] = m.group(1).strip() if m else ''
    if 'sampler2D' in src: return None
    lines = src.split('\n'); out = []; params = []; consts = []; prev_comment = ''
    nparam = ncol = 0
    pending_range = None
    for ln in lines:
        mr = re.match(r'^\s*//\s*@range\(\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)\s*\)\s*(.*)$', ln)
        if mr: pending_range = (float(mr.group(1)), float(mr.group(2)), mr.group(3).strip()); out.append(ln); continue
        mp = re.match(r'^\s*//\s*@param\s*(.*)$', ln)
        if mp: prev_comment = mp.group(1).strip(); out.append(ln); continue
        mu = re.match(r'^\s*uniform\s+(float|int|bool|vec2|vec3|vec4|ivec2|ivec3|ivec4)\s+(\w+)\s*;\s*(?://\s*=?\s*(.*))?$', ln)
        if not mu:
            out.append(ln); continue
        typ, name, dflt = mu.group(1), mu.group(2), (mu.group(3) or '').strip()
        label = (pending_range[2] if pending_range and pending_range[2] else prev_comment) or name
        if typ in ('float', 'int', 'bool') and nparam < 4:
            d = 0.0
            if typ == 'bool': d = 1.0 if dflt.lower() in ('true', '1') else 0.0
            else:
                v = num(dflt) if dflt else None
                d = v if v is not None else 0.0
            if typ == 'bool': lo, hi, st = 0, 1, 1
            elif pending_range: lo, hi, st = pending_range[0], pending_range[1], (1 if typ == 'int' else round((pending_range[1] - pending_range[0]) / 100, 4) or 0.01)
            else:
                if d > 0: lo, hi = 0, max(1.0, d * 2)
                elif d < 0: lo, hi = d * 2, -d * 2
                else: lo, hi = 0, 1
                st = 1 if typ == 'int' else round((hi - lo) / 100, 4) or 0.01
            if typ == 'int': d = float(round(d)); st = 1
            pn = f'n_{name}'
            params.append({'name': pn, 'label': label[:40], 'min': lo, 'max': hi, 'def': d, 'step': st})
            nparam += 1
            if typ == 'float': out.append(f'#define {name} {pn}')
            elif typ == 'int': out.append(f'#define {name} int({pn} + 0.5)')
            else: out.append(f'#define {name} ({pn} > 0.5)')
        elif typ in ('vec3', 'vec4') and re.search(r'colo', name, re.I) and ncol < 3 and re.match(r'vec[34]\(', dflt or ''):
            vals = [num(x) for x in re.findall(r'[-\d.eE+]*\.?\d+(?:[eE][-+]?\d+)?', dflt)]
            if len(vals) >= 3 and all(v is not None for v in vals):
                hexv = '#%02x%02x%02x' % tuple(int(max(0, min(1, v)) * 255 + .5) for v in vals[:3])
                pn = f'c_{name}'
                params.append({'name': pn, 'label': label[:40], 'type': 'color', 'def': hexv}); ncol += 1
                if typ == 'vec3': out.append(f'#define {name} {pn}')
                else: out.append(f'#define {name} vec4({pn}, {vals[3] if len(vals) > 3 else 1.0})')
            else: out.append(ln)
        else:
            if not dflt: return None  # không có mặc định → bỏ
            d2 = dflt
            if typ.startswith('ivec') and d2.startswith('vec'): d2 = 'i' + d2
            out.append(f'const {typ} {name} = {d2};')
        pending_range = None; prev_comment = ''
    body = '\n'.join(out)
    if re.search(r'\bfloat\s+ratio\b', body): return None  # tự khai báo biến `ratio` → bỏ qua (tránh xung đột với tỉ lệ khung)
    body = re.sub(r'^\s*uniform\s+float\s+ratio\s*;.*$', '', body, flags=re.M)
    body = re.sub(r'\bratio\b', '(u_res.x / u_res.y)', body) if re.search(r'\bratio\b', body) else body
    # đổi tên hàm trùng tên với hàm có sẵn
    for nm in COLLIDE:
        if re.search(r'^\s*(?:(?:highp|mediump|lowp)\s+)?(?:float|vec[234]|mat[234]|bool|int)\s+' + nm + r'\s*\(', body, re.M):
            body = re.sub(r'\b' + nm + r'\b', 'g_' + nm, body)
    # bỏ khai báo precision / #version nếu có
    body = re.sub(r'^\s*precision\s+\w+\s+float\s*;\s*$', '', body, flags=re.M)
    tags = (meta['tags'] + ' ' + fn).lower()
    cat = next((c for k, c in CATS if k in tags), 'Quét & hình khối')
    return {'key': key(fn), 'fn': fn, 'name': title(fn), 'cat': cat, 'params': params, 'glsl': body.strip(), 'meta': meta}

def load():
    res = {}
    for p in sorted(glob.glob(os.path.join(HERE, '*.glsl'))):
        fn = os.path.basename(p)
        if fn in SKIP: continue
        c = convert(p)
        if not c: continue
        lic = c['meta'].get('license', '')
        if not re.search(r'MIT|BSD|CC0|public domain|unlicense', lic, re.I): continue
        res[c['key']] = c
    return res

def pack():
    tr = {}
    for k, c in load().items():
        d = {'name': c['name'], 'cat': c['cat'], 'icon': '🔀', 'glsl': c['glsl']}
        if c['params']: d['params'] = c['params']
        tr[k] = d
    return tr

if __name__ == '__main__':
    t = pack(); print(len(t)); print(sorted({v['cat'] for v in t.values()}))
