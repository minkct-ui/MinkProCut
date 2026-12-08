# Thư viện chung cho các gói “Kho 1.9”: bảng màu, hàm tạo gia đình hiệu ứng + biến thể (use/def).
# Một “gia đình” = 1 đoạn GLSL tự viết + vài thanh trượt/ô màu; mỗi “biến thể” chỉ đổi giá trị mặc định (use + def) và có tên/biểu tượng riêng.
from fx_a import P, C, E

# (khoá, tên, màu)
PAL = [
    ('do', 'Đỏ', '#ff2d4a'), ('cam', 'Cam', '#ff8a1f'), ('vang', 'Vàng', '#ffd60a'), ('la', 'Xanh lá', '#2ee86b'),
    ('ngoc', 'Xanh ngọc', '#14e0c4'), ('lam', 'Xanh lam', '#1fa2ff'), ('tim', 'Tím', '#9b5cff'), ('hong', 'Hồng', '#ff5fb0'),
    ('trang', 'Trắng', '#ffffff'), ('kim', 'Vàng kim', '#ffc94a'), ('mag', 'Magenta', '#ff2bd6'), ('cyan', 'Cyan', '#22eaff'),
]
PALD = {k: (n, c) for k, n, c in PAL}
# bảng 6 màu gọn cho nhóm nhiều biến thể
PAL6 = ['hong', 'vang', 'lam', 'tim', 'trang', 'cyan']
PAL4 = ['hong', 'vang', 'lam', 'trang']
PAL8 = ['do', 'cam', 'vang', 'la', 'cyan', 'lam', 'tim', 'hong']

SCR = 'vec3 scr(vec3 a, vec3 b){ return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }\n'


class Pack:
    """Gom các gia đình + biến thể của một gói."""
    def __init__(self, cat):
        self.cat = cat
        self.fx = {}
        self.n_fam = 0

    def fam(self, key, name, icon, params, glsl, cat=None):
        """Thêm một gia đình (mục gốc có GLSL)."""
        self.fx[key] = E(name, cat or self.cat, icon, params, glsl)
        self.n_fam += 1
        return key

    def var(self, fam, key, name, icon=None, cat=None, **defs):
        """Thêm một biến thể của gia đình `fam`: chỉ đổi giá trị mặc định."""
        k = f'{fam}_{key}'
        base = self.fx[fam]
        d = {'name': name, 'cat': cat or base['cat'], 'icon': icon or base['icon'], 'use': fam}
        if defs: d['def'] = defs
        self.fx[k] = d
        return k

    def colors(self, fam, keys, fmt, icon=None, param='color', extra=None, tag=''):
        """Mỗi màu trong `keys` thành một biến thể; fmt có {c} = tên màu."""
        for ck in keys:
            n, c = PALD[ck]
            self.var(fam, tag + ck, fmt.format(c=n), icon, **{param: c}, **(extra or {}))

    def out(self):
        return self.fx
