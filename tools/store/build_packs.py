"""Sinh các gói JSON của Kho hiệu ứng vào web/store/packs/ và web/store/index.json.  Chạy:  python3 tools/store/build_packs.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import fx_a, fx_b, fx_c
from tr_filters import TR, FLT
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'web', 'store')
os.makedirs(os.path.join(OUT, 'packs'), exist_ok=True)
LIC = 'MIT (tự viết cho MinkProCut)'
fx = fx_a.FX
by = lambda cats: {k: v for k, v in fx.items() if v['cat'] in cats}
packs = [
    dict(id='glitchretro', prefix='gr', name='Glitch & Retro', icon='📼', desc='Nhiễu TV, VHS, CRT cong, Game Boy, phim 8mm, ma trận LED…', effects=by({'Glitch', 'Retro'})),
    dict(id='lightart', prefix='la', name='Ánh sáng & Nghệ thuật', icon='💡', desc='Bloom, vệt sáng điện ảnh, chói nắng, kính màu, hoạt hình nét đậm, chì phác thảo, chấm CMYK…', effects=by({'Ánh sáng', 'Nghệ thuật'})),
    dict(id='warpmotion', prefix='wm', name='Méo & Chuyển động', icon='🌀', desc='Thấu kính, sóng nước, tan chảy, kính vỡ, zoom nảy, rung tay vlog, nghiêng 3D…', effects=by({'Méo', 'Chuyển động'})),
    dict(id='particles', prefix='pt', name='Hạt & Thời tiết', icon='🌧️', desc='Mưa nặng hạt, bão tuyết, sao lấp lánh, tia lửa, bụi vàng, sao băng, khói, lá rơi.', effects=by({'Thời tiết'})),
    dict(id='framescolor', prefix='fc', name='Khung, Màu động & Điện ảnh', icon='🎞️', desc='Dải phim, Polaroid, khung neon, camcorder, cầu vồng quét, Teal & Orange, mờ nền điện ảnh…', effects=by({'Khung & viền', 'Màu động', 'Điện ảnh'})),
    dict(id='overlays', prefix='ov', name='Lớp phủ ánh sáng & hạt', icon='🎇', desc='Rò sáng, cháy phim, chói ống kính, pháo hoa, pháo giấy, cực quang, sấm sét, Matrix, cánh hoa, bong bóng… dựng bằng thuật toán (thay cho video phủ quay thật).', effects=fx_c.FX_OVERLAYS),
    dict(id='transpack', prefix='tp', name='Chuyển cảnh mới', icon='🔀', desc='Đổi bài, tách đôi trượt, chất lỏng, lật ô lưới, tan sáng viền lửa, tia quét, màn trập…', transitions=TR),
    dict(id='filterpack', prefix='fp', name='Bộ lọc màu 40+', icon='🎨', desc='Teal & Cam, Kodachrome, Portra, Super 8, Vaporwave, Sài Gòn xưa, Hà Nội se lạnh, Miền Tây nắng vàng…', filters=FLT),
]
index = []
for p in packs:
    p.setdefault('author', 'MinkProCut'); p.setdefault('license', LIC)
    for k in ('effects', 'transitions', 'filters'): p.setdefault(k, {})
    assert sum(len(p[k]) for k in ('effects', 'transitions', 'filters')) > 0, p['id']
    with open(os.path.join(OUT, 'packs', p['id'] + '.json'), 'w', encoding='utf-8') as f:
        json.dump(p, f, ensure_ascii=False, indent=1)
    index.append({'id': p['id'], 'file': p['id'] + '.json'})
with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f: json.dump(index, f, indent=1)
print({p['id']: (len(p['effects']), len(p['transitions']), len(p['filters'])) for p in packs})
