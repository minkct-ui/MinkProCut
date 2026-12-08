"""Sinh các gói JSON của Kho hiệu ứng vào web/store/packs/ và web/store/index.json.  Chạy:  python3 tools/store/build_packs.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import fx_a, fx_b, fx_c
import fx_d1, fx_d2, fx_d3, fx_d4, fx_d5, fx_d6, tr_d, flt_d, gl_d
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
    dict(id='neonlight', prefix='nl', name='Neon, Ánh sáng, Màu & Hạt rơi', icon='🌟', desc='Khung/vòng neon, dải sáng quét, chớp màu, bokeh, lấp lánh sao, tim/cánh hoa/tuyết/pháo giấy rơi, hai tông & phân tông màu — hàng trăm biến thể màu.', effects=fx_d1.FX),
    dict(id='blurzoom', prefix='bz', name='Mờ & Zoom', icon='💨', desc='Mờ zoom, mờ chuyển động, mờ xoay, tilt-shift, bokeh, nét mềm, bóng zoom lặp.', effects=fx_d2.PACKS['blur'].out()),
    dict(id='warpmirror', prefix='wp', name='Méo & Gương', icon='🪞', desc='Sóng, gợn nước, phình/thót, xoáy, lặp ô gương, vạn hoa, cắt lát, xiên, kéo giãn, bóng vệt.', effects=fx_d2.PACKS['warp'].out()),
    dict(id='cammotion', prefix='cm', name='Camera & Nhịp', icon='📳', desc='Rung máy theo hướng, zoom nảy theo nhịp, lắc xoay, Ken Burns, giật khung, nhịp tim, zoom chớp, xoay zoom, nghiêng 3D.', effects=fx_d2.PACKS['cam'].out()),
    dict(id='glitch2', prefix='g2', name='Glitch & Lỗi số 2', icon='📟', desc='Lỗi lát ngang, tách màu theo hướng, lỗi khối, xé dòng, nhiễu tuyết, kéo vệt, vỡ khối, VHS lem màu, đảo kênh.', effects=fx_d2.PACKS['glitch'].out()),
    dict(id='retrofilm', prefix='rf', name='Retro, Phim & CRT', icon='📷', desc='Hạt phim 35/16mm, bụi xước, ám màu cổ điển (hàng chục màu), màn hình CRT điểm màu.', effects=fx_d3.PACKS['retro'].out()),
    dict(id='stylize', prefix='st', name='Phong cách & Nghệ thuật', icon='🖼️', desc='Chấm bán sắc, poster, phác thảo mực/giấy, chạm nổi, camera nhiệt, khảm lục giác, pixel art, màu nước.', effects=fx_d3.PACKS['style'].out()),
    dict(id='frames2', prefix='f2', name='Khung, Viền & Hình khối', icon='🔲', desc='Viền màu bo góc, góc ngắm, tỉ lệ khung phim, video bo góc + nền mờ, khung hoạ tiết, khung tim/sao/tròn.', effects=fx_d3.PACKS['frames'].out()),
    dict(id='party', prefix='pa', name='Tiệc & Disco', icon='🪩', desc='Đèn sân khấu, laser, equalizer, chớp đổi màu, gương disco, phủ màu theo nhịp.', effects=fx_d3.PACKS['party'].out()),
    dict(id='nature', prefix='na', name='Thiên nhiên & Thời tiết 2', icon='🌄', desc='Mưa các kiểu, sương mù, tia nắng, đổi màu bầu trời, cực quang, ánh nước loang, bóng mây.', effects=fx_d3.PACKS['nature'].out()),
    dict(id='cinefx', prefix='ci', name='Điện ảnh: vệt sáng', icon='🎬', desc='Vệt sáng anamorphic nhiều màu.', effects=fx_d3.PACKS['cine'].out()),
    dict(id='creative', prefix='cx', name='Hiệu ứng sáng tạo (mỗi kiểu một thuật toán riêng)', icon='🧪', desc='Sơn dầu, vẽ gạch chéo, truyện tranh, kính màu, khảm tam giác, dưới nước, giọt nước trên kính, băng giá, khói, nhìn đêm, tia X, hồng ngoại, bản vẽ, đường hầm, hành tinh nhỏ, hình lồng vô tận, kính lúp bong bóng, nắng xuyên lá, rèm cửa, đèn pha, viền lửa, tốc độ ánh sáng…', effects=fx_d5.pk.out()),
    dict(id='trending', prefix='td', name='Trending: Time Warp, Halation, Pixel sort, Cuộn phim…', icon='🔥', desc='Họ mới đang thịnh hành: quét Time Warp, sóng lá cờ, sắc sai ống kính, quầng đỏ phim, sao 4 cánh, giật khung, kính lúp, vạch tốc độ Manga, pixel sort, xoáy ảo giác, mờ ảo điện ảnh, CCTV; chuyển cảnh cuộn phim, lật trang, ép dẹt, kéo giãn, zoom RGB, ảnh rơi Polaroid, quét khe, lật dải rèm.', effects=fx_d6.EFFECTS, transitions=fx_d6.TRANSITIONS),
    dict(id='lookfx', prefix='lx', name='Phủ màu, Hoạ tiết & Ánh sáng viền', icon='🌈', desc='Phủ gradient (mọi cặp màu), sọc, chấm bi, lưới, mặt trời / trăng / quầng sáng, ánh sáng viền & góc, lăng kính cầu vồng — hàng trăm biến thể.', effects=fx_d4.PACKS['look'].out()),
    dict(id='lensfx', prefix='ln', name='Chói, Bokeh hình, Đèn & Kính mờ', icon='✨', desc='Chói ống kính hạt sáng, bokeh hình tim/sao/hoa…, chùm đèn sân khấu, tia sáng xoay, sóng vòng toả, hologram, kính mờ.', effects=fx_d4.PACKS['lens'].out()),
    dict(id='layoutfx', prefix='ly', name='Chia màn, Bóng lặp & Mưa số', icon='🔳', desc='Chia màn 2×2 … 6×6 (có lật gương), bóng lặp theo hướng, tan thành điểm ảnh, mưa số nhiều màu.', effects={**fx_d4.PACKS['layout'].out()}),
    dict(id='gltrans', prefix='gt', name='Chuyển cảnh cộng đồng (gl-transitions)', icon='🌐', author='gl-transitions contributors (xem docs/CREDITS_GL_TRANSITIONS.md)', license='MIT / BSD (giữ nguyên bản quyền từng tác giả)', desc='Hơn 100 chuyển cảnh mã nguồn mở từ dự án gl-transitions (GitHub): cube, crosswarp, kính vạn hoa, đồng hồ, sóng, dissolve…; mỗi mục có tuỳ chọn riêng. Chuyển sang định dạng gói của MinkProCut, nội dung shader giữ nguyên.', transitions=gl_d.pack()),
    dict(id='transmore', prefix='tm', name='Chuyển cảnh 2: Trượt, Camera, Mặt nạ, MG, Ánh sáng', icon='🔀', desc='Trượt mờ 8 hướng, zoom/xoay camera, mặt nạ hình (tim, sao…), ô lưới nở, chia dải, glitch, rò sáng/chớp màu, dải màu MG, quét kim đồng hồ, chất lỏng, gợn nước…', transitions=tr_d.TR),
    dict(id='transpack', prefix='tp', name='Chuyển cảnh mới', icon='🔀', desc='Đổi bài, tách đôi trượt, chất lỏng, lật ô lưới, tan sáng viền lửa, tia quét, màn trập…', transitions=TR),
    dict(id='filterpack2', prefix='fq', name='Bộ lọc 2: Nổi bật, Đời sống, Phong cảnh, Phim, Đơn sắc, Hoài cổ, Cảnh đêm, Ẩm thực, Chân dung', icon='🎨', desc='Hơn 250 bộ lọc theo nhóm giống CapCut (kể cả phong cảnh Việt Nam) + 72 bộ phối sẵn cấp màu × cặp tông.', filters=flt_d.FLT_ALL),
    dict(id='filterpack', prefix='fp', name='Bộ lọc màu 40+', icon='🎨', desc='Teal & Cam, Kodachrome, Portra, Super 8, Vaporwave, Sài Gòn xưa, Hà Nội se lạnh, Miền Tây nắng vàng…', filters=FLT),
]
index = []
for p in packs:
    p.setdefault('author', 'MinkProCut'); p.setdefault('license', LIC)
    for k in ('effects', 'transitions', 'filters'): p.setdefault(k, {})
    assert sum(len(p[k]) for k in ('effects', 'transitions', 'filters')) > 0, p['id']
    import re
    for k in ('effects', 'transitions'):
        for key, d in p[k].items():
            assert re.fullmatch(r'[a-z0-9_]{1,40}', key), (p['id'], k, key)
            if 'use' in d: assert d['use'] in p[k] and 'glsl' in p[k][d['use']], (p['id'], key)
    with open(os.path.join(OUT, 'packs', p['id'] + '.json'), 'w', encoding='utf-8') as f:
        json.dump(p, f, ensure_ascii=False, indent=1)
    index.append({'id': p['id'], 'file': p['id'] + '.json'})
with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f: json.dump(index, f, indent=1)
print({p['id']: (len(p['effects']), len(p['transitions']), len(p['filters'])) for p in packs})
