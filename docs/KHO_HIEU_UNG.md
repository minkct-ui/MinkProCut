# Kho hiệu ứng (gói JSON)

Mọi hiệu ứng mới được đóng thành **gói** để nạp lúc chạy, bật / tắt trong hộp thoại **🛒 Kho hiệu ứng** (nút 🛒 cạnh ô tìm kiếm của tab Hiệu ứng / Chuyển cảnh / Bộ lọc, hoặc “Kho hiệu ứng” ở Trang chủ).

- Gói đi kèm: `web/store/packs/*.json`, danh sách trong `web/store/index.json`. **Không sửa tay** các file này — chúng được sinh từ `tools/store/*.py`:
  `python3 tools/store/build_packs.py` (sửa `fx_a.py`, `fx_b.py`, `fx_c.py`, `fx_d1..3.py`, `tr_filters.py`, `tr_d.py`, `flt_d.py` rồi chạy lại; `fxd_lib.py` = bảng màu + lớp `Pack` tạo gia đình/biến thể).
- Gói người dùng: nút “📥 Nhập gói .json”, lưu trong IndexedDB (`kv` → `pack:<id>`, `store:user`); trạng thái bật / tắt ở `store:enabled`.
- Mã: `web/js/store/store.js` (nạp, đăng ký vào `EFFECTS` / `TRANSITIONS` / `FILTERS`), `web/js/ui/storeui.js` (hộp thoại).
- Kiểm tra: `tests/browser/store_compile.cjs` biên dịch **từng** shader của mọi gói và báo lỗi, ảnh không đổi, ảnh đen (`SELFCHECK=1` tự thử bằng một shader hỏng).

## Định dạng gói
```json
{
  "id": "mygack", "prefix": "mg", "name": "Tên gói", "icon": "📦", "desc": "Mô tả ngắn",
  "author": "Bạn", "license": "MIT",
  "effects":     { "sparkle2": { "name": "Lấp lánh", "cat": "Ánh sáng", "icon": "✨",
                     "params": [ { "name": "amount", "label": "Mức", "min": 0, "max": 100, "def": 50, "step": 1 },
                                 { "name": "col", "label": "Màu", "type": "color", "def": "#22d3ee" } ],
                     "glsl": "vec4 effect(vec2 uv){ vec4 c = tex(uv); return vec4(c.rgb + col * amount * 0.01, c.a); }" } },
  "transitions": { "wipe2": { "name": "Quét", "cat": "Trượt & đẩy", "icon": "➡️",
                     "glsl": "vec4 transition(vec2 uv){ return mixFT(uv, step(uv.x, ease(progress))); }" } },
  "filters":     { "warm2": { "name": "Ấm 2", "cat": "Màu sắc", "p": { "temperature": 30, "saturation": 10 }, "st": ["#1e3a8a", 20], "ht": ["#fb923c", 30] } }
}
```
- `id` / `prefix` / khoá mục: chữ thường, số, gạch dưới. Mục được đăng ký với id `prefix_khoá`.
- Hiệu ứng: định nghĩa `vec4 effect(vec2 uv)`; có sẵn `tex(uv)`, `u_res`, `u_time`, `rand`, `noise`, `luma`, `rgb2hsv`, `hsv2rgb`. Tham số số dùng **tên** trong GLSL (được `#define` thành `p0…`), tham số màu cũng vậy (`c0…`): **đừng đặt tên tham số trùng tên biến cục bộ** và đừng đặt tên dạng `c1`, `p2`.
- Chuyển cảnh: `vec4 transition(vec2 uv)` với `getFromColor`, `getToColor`, `progress`, `ease(x)` và thư viện `sm`, `fbm`, `poly`, `rot2`, `mixFT`, `mir`. Quy ước: `progress = 0` → đúng cảnh trước, `1` → đúng cảnh sau.
- Bộ lọc: `p` = các tham số chỉnh màu (`exposure`, `contrast`, `saturation`, `vibrance`, `temperature`, `tint`, `fade`, `vignette`, `grain`, `sharpen`…), `st` / `ht` = tông bóng / sáng `[màu, mức]`.
- GLSL tối đa 24 000 ký tự mỗi mục. Gói lạ có thể làm treo GPU — chỉ nhập gói bạn tin tưởng.

## Biến thể (`use` + `def`) — cách có hàng nghìn mục mà gói vẫn nhẹ
Một mục có thể **mượn GLSL và tham số của mục khác trong cùng gói**, chỉ đổi giá trị mặc định:
```json
"neonframe":      { "name": "Khung neon nhịp", "cat": "Neon", "params": [ … , {"name":"color","type":"color","def":"#ff2bd6"} ], "glsl": "…" },
"neonframe_cyan": { "name": "Khung neon cyan", "cat": "Neon", "use": "neonframe", "def": { "color": "#22eaff", "width": 40 } }
```
- `use` = khoá của mục gốc (phải có `glsl`, không được trỏ sang một biến thể khác); `def` = `{ tênThamSố: giá trị mới }`. Có thể ghi đè `name`, `cat`, `icon`.
- Mỗi biến thể vẫn là **một ô riêng** (ảnh động riêng, yêu thích riêng, kéo thả như mọi hiệu ứng) và người dùng vẫn chỉnh được mọi thanh trượt sau khi áp lên clip.
- Giới hạn của shader: hiệu ứng ≤ 4 tham số số + 2 màu; chuyển cảnh ≤ 4 số + 3 màu. **Đừng đặt tên tham số trùng hàm/từ khoá GLSL** (`step`, `mix`, `rgb`, `round`, `noise`…) vì tên được `#define` thành `p0…`.
- Python: `Pack.fam(key, tên, icon, params, glsl)` + `Pack.var(gốc, hậu_tố, tên, **giá_trị_mặc_định)` (`tools/store/fxd_lib.py`); chuyển cảnh dùng `TPack` trong `tr_d.py`.

## Kho 1.9 (đợt mở rộng theo danh mục CapCut)
Số liệu đo bằng `store_compile.cjs` (biên dịch thật từng shader trong Chromium + SwiftShader, 0 lỗi, 0 ảnh đen):

| Loại | Mục mới | Trong đó shader/bộ chỉnh gốc | Còn lại |
|---|---|---|---|
| Hiệu ứng | 921 (11 gói) | 86 GLSL mới | ~835 biến thể màu / hướng / hình / kiểu |
| Hiệu ứng (1.9.1) | +982 (3 gói `lookfx`, `lensfx`, `layoutfx`; sinh từ `tools/store/fx_d4.py`) | 18 GLSL mới | ~964 biến thể (mọi cặp màu gradient, 12 màu × vị trí / hướng, 8 hình bokeh × 12 màu, chia màn có lật…) |
| Chuyển cảnh | 308 (gói `transmore`) | 25 GLSL mới | ~283 biến thể hướng / hình / màu |
| Bộ lọc | 318 (gói `filterpack2`) | 318 bộ thông số riêng (246 viết tay + 72 tổ hợp cấp màu × cặp tông) | — |

Nhóm hiển thị bám CapCut: hiệu ứng *Neon, Ánh sáng, Màu sắc, Sao & Lấp lánh, Tình yêu, Thiên nhiên, Tiệc & Disco, Mờ & Zoom, Méo, Chuyển động (Camera), Glitch, Retro, Nghệ thuật, Khung & viền, Điện ảnh*; chuyển cảnh *Cơ bản, Trượt & đẩy, Camera, Làm mờ, Chia khung, Mặt nạ, Quét & hình khối, Glitch & TV, Ánh sáng & màu, Đồ hoạ động (MG), Biến dạng*; bộ lọc *Nổi bật, Đời sống, Phong cảnh (có cảnh Việt Nam), Phim ảnh, Đơn sắc, Hoài cổ, Cảnh đêm, Ẩm thực, Chân dung*.
Đây là **tên / phong cách / bố cục nhóm** học từ danh mục CapCut; mọi shader tự viết, không có tệp hiệu ứng nào của CapCut.

- Gói đi kèm mới **tự bật một lần** cho người dùng cũ (`store:seen` nhớ các gói đã biết; gói bạn từng tắt vẫn tắt). Người dùng mới: bật tất cả.
- Ảnh động của ô chỉ dựng khi ô cuộn vào màn hình (hoặc bấm “⬇ Tải tất cả”), nên mở tab với ~1100 hiệu ứng vẫn dưới 1 giây.
- Xem thử bằng mắt: `IDS="nl_sparkle,nl_neonframe" OUT=/tmp/s.png node tests/browser/store_sheet.cjs` (hoặc `RE="^tm_" KIND=tr LIMIT=60`; `IMG=sky` dùng ảnh bầu trời) → bảng ảnh các ô.

### Gộp biến thể (1.10)
Mỗi mục đăng ký từ gói có trường `fam` (id của họ = mục gốc của `use`; mục gốc tự là họ của nó). `ui/catalog.js` nhận `family: (id, def) => def.fam` và gộp mọi mục cùng `fam` trong một nhóm thành **một ô** (ưu tiên mục gốc) kèm nút **▾ +N**. Không gộp khi tìm kiếm, ở “Yêu thích / Gần đây” và nhóm ảo (“Phổ biến”). **Quy ước khi thêm hiệu ứng mới:** hiệu ứng thật sự khác (thuật toán khác) → viết thành *họ mới* (`fam`), chỉ kèm vài biến thể đáng giá; đừng nhân bản hàng loạt biến thể màu cho họ không cần.

**1.13 — gọn hơn nữa:** nếu mọi khác biệt giữa biến thể và mục gốc chỉ là tham số **màu** (`type: color`), `catalog.js` (`dotColor`) không tạo ô mà thêm một **chấm màu** vào hàng `.famdots` của họ (bấm = áp dụng biến thể đó, `apply` của catalog). Biến thể khác số / hình / hướng vẫn là ô. Mở một họ sẽ đóng họ khác; tìm kiếm cũng gộp họ. Ở Inspector, `variantPicker` cho đổi biến thể của hiệu ứng / chuyển cảnh đang dùng (reset tham số về mặc định của biến thể mới).

Gói `creative` (`tools/store/fx_d5.py`): 33 họ khác nhau thật sự + ~60 biến thể.

### Chuyển cảnh cộng đồng — gl-transitions (1.11)
Gói `gltrans` (tiền tố `gt_`, 120 chuyển cảnh) sinh bởi `tools/store/gl_d.py` từ các file `.glsl` gốc trong `tools/store/gl/` (tải từ jsDelivr `gl-transitions`, kèm `LICENSE`). Chỉ lấy file có giấy phép MIT / BSD / CC0 trong chú thích. Quy tắc chuyển: `uniform float/int/bool` → tham số (≤ 4); `vec3/vec4` tên có *color* → ô chọn màu (≤ 3); uniform khác → hằng số theo `// = giá trị mặc định`; `ratio` → `u_res.x / u_res.y`; hàm trùng tên hàm lõi → đổi tên `g_…`. Bỏ: shader dùng `sampler2D`, tự khai `float ratio` / dùng biến `ratio`. Muốn loại thêm: ghi id vào `tools/store/gl_skip.txt`. Tên tác giả + giấy phép từng mục: `docs/CREDITS_GL_TRANSITIONS.md` (phải giữ khi phân phối lại).

### Gói Trending (1.12)
`tools/store/fx_d6.py` (tiền tố `td_`): 12 họ hiệu ứng + 9 họ chuyển cảnh viết mới theo kiểu đang phổ biến trên video ngắn. Quy tắc: mỗi họ một thuật toán, chỉ kèm vài biến thể (không nhân màu). Lỗi hay gặp khi viết: tham số trùng tên hàm GLSL (`mix`, `length`, `noise`) → `#define` làm hỏng mã; hệ số khuếch đại quá tay làm cháy trắng (halation, sao 4 cánh) — luôn xem bảng ảnh (`store_sheet.cjs`, T=1.0 cho giữa chuyển cảnh) và chạy `store_compile.cjs`.

## Nguồn & giấy phép (dùng cá nhân, không thương mại)
Các gói đi kèm đều **tự viết** (không sao chép từ CapCut hay bất kỳ ứng dụng nào). Nếu bạn thêm nội dung bên ngoài, ghi rõ giấy phép trong `author` / `license` của gói:
gl-transitions (MIT), Shadertoy (từng shader có giấy phép riêng — phần lớn CC BY-NC-SA, hợp với dùng cá nhân nhưng cần ghi công), LottieFiles / Pixabay / Pexels / Mixkit (kiểm tra điều khoản từng tệp), OpenMoji (CC BY-SA 4.0), Twemoji (CC BY 4.0).

## Ảnh minh họa
Mỗi ô hiện **ảnh động** của hiệu ứng áp lên cùng một cảnh mẫu (mặc định: linh vật Mink). Nút 🖼 cạnh ô tìm kiếm cho phép đổi sang ảnh của bạn (ảnh người, cảnh…); ↺ để trở về mặc định. Ảnh động là dải 8 khung dựng bằng WebGL (`hoverpreview.js → thumbURL`) chạy bằng CSS `steps()`; bật chế độ tiết kiệm sẽ đứng yên.

## Ảnh minh họa & “Tải tất cả”
- Mọi ô là dải 8 khung (`hoverpreview.js` → `thumbURL(kind,id,def)`, kind: `fx`, `filter`, `tr`, `text`, `textfx`, `textanim`, `vanim`), dựng bằng bộ dựng nhỏ, mỗi lần một ô, lưu IndexedDB khoá `th:v1:<ảnh mẫu>:<khoá>`; đổi ảnh mẫu thì xoá bộ nhớ đệm.
- Nút **⬇ Tải tất cả** (`storeui.js`) bật mọi gói rồi dựng trước toàn bộ ảnh động; đóng hộp thoại sẽ dừng.

## Gói “Lớp phủ” và video phủ của bạn
- `tools/store/fx_c.py` → gói `overlays` (prefix `ov`, nhóm “Lớp phủ”): hiệu ứng cộng sáng (screen) lên hình bên dưới, dùng như mọi hiệu ứng (kéo lên clip, hoặc thả lên timeline để thành lớp 3 giây). Lưu ý hướng toạ độ: `uv.y = 0` ở **đáy** khung; tránh `pow()` với cơ số âm (NaN).
- Muốn dùng video phủ **quay thật**: tải từ nguồn bạn tin cậy (tìm “light leak / fireworks / dust overlay black background”), **tự kiểm tra giấy phép** từng clip, rồi nhập ở tab Hiệu ứng → “Video phủ của tôi”. MinkProCut không đóng gói sẵn video phủ của bên thứ ba.
- `web/js/store/overlays.js`: kv `overlay:list`, blobs `ovl:<id>`; thêm vào timeline bằng `addOverlayClip()` (blend `screen`, `fit: cover`, tắt tiếng).

## Mẫu dự án dựng sẵn
- `web/js/tools/builtin_templates.js`: mỗi mẫu = nền gradient + danh sách lớp (`fx` / `text` / `sticker`); `buildTemplate()` xếp mỗi clip chồng thời gian sang track riêng (một track chỉ có một clip tại một thời điểm). Ảnh xem trước: `thumbURL('project', id, tpl)` → dải 8 khung đúng tỉ lệ khung hình của mẫu. Thẻ mẫu: `web/js/ui/tplcards.js`.
