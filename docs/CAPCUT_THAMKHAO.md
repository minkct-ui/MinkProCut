# Tham chiếu CapCut — bố cục, tính năng và cách xây kho hiệu ứng hợp pháp

Nguồn tham chiếu: ảnh chụp CapCut Desktop do chủ dự án cung cấp (trang chủ, Media, Audio, Text, Stickers, Effects, Transitions, Captions, Filters, Adjustment, Templates, AI avatar) và tài liệu công khai của CapCut. Mã nguồn và tài nguyên của CapCut là **sản phẩm độc quyền của ByteDance**: không sao chép, không trích xuất ảnh / hiệu ứng / âm nhạc / mẫu từ ứng dụng hay máy chủ của họ. Ta học **cách tổ chức giao diện và quy trình** (không được phép vi phạm bản quyền thương hiệu / tài nguyên).

## Bố cục CapCut đã áp dụng (v1.3.1)
| CapCut | MinkProCut |
|---|---|
| Hàng tab ngang trên cùng bảng trái (Media, Audio, Text, Stickers, Effects, Transitions, Captions, Filters, Adjustment, Templates, AI avatar) + nút `›` cuộn | `#sidetabs` nằm ngang, nút `#tabNext` |
| Trong mỗi tab: cột danh mục dọc (Trending, New Year, …) bên trái + ô tìm kiếm + lưới ảnh thu nhỏ bên phải | `catalog.js` → `.cat-wrap` (`.cat-side` + `.cat-main`) |
| Tiêu đề “Player” phía trên khung xem | `.viewer-head` “Trình phát” |
| Cột phải “Details” (tên, đường dẫn, tỉ lệ, độ phân giải, fps) khi chưa chọn clip | **Chưa làm** — hiện là “Dự án / Nền dự án” |
| Thanh công cụ timeline một hàng (chọn, hoàn tác, tách, xoá, … + nam châm + thu phóng) | đã bỏ nhãn nhóm; còn thiếu công cụ “chọn / dao” dạng chế độ |
| Trang chủ “Create project”, Projects, Templates | **Chưa làm** |
| Tab Captions (auto captions, bilingual, filler words), Adjustment (LUT), Templates, AI avatar | phụ đề nằm trong tab Văn bản; LUT trong tab Hiệu ứng; mẫu dự án ở nút “Mẫu”; chưa có AI avatar |

## Kho hiệu ứng: CapCut có gì và ta làm được gì
CapCut có hàng nghìn hiệu ứng vì (1) đội thiết kế nội bộ + cộng đồng tạo qua “Effect House”, (2) mỗi hiệu ứng là gói tài nguyên (shader + ảnh + video overlay + âm thanh) **tải về theo nhu cầu** từ máy chủ (biểu tượng ⬇ trên ô), (3) máy chủ xếp hạng “Trending”. Ta không được lấy kho đó, nhưng có thể dựng kho riêng theo 4 hướng:

1. **Hiệu ứng thủ tục (GLSL)** — viết / chuyển đổi shader tự do bản quyền. Đã có 79 hiệu ứng + 135 chuyển cảnh + bộ lọc. Nguồn tham khảo cho phép dùng: *gl-transitions* (MIT, ~100 chuyển cảnh), thuật toán công khai (CRT, VHS, glitch, bloom, chromatic aberration, film grain, halftone, kaleidoscope…), shader tự viết. **Cẩn thận Shadertoy**: mặc định CC BY-NC-SA — không dùng cho sản phẩm thương mại nếu không đọc kỹ giấy phép từng shader.
2. **Lớp phủ video / ảnh (overlay)**: light leak, film burn, bụi, mưa, tuyết, pháo hoa, khung viền… Nguồn: Pixabay, Pexels, Mixkit, Videvo-free (giấy phép cho dùng thương mại, nhưng **kiểm tra điều khoản phân phối lại** trước khi đóng gói vào ứng dụng); tự quay / tự dựng particle bằng engine riêng.
3. **Nhãn dán / hoạt hình**: OpenMoji (CC BY-SA 4.0), Twemoji (CC BY 4.0), Noto Emoji (Apache 2.0), LottieFiles (từng gói có giấy phép riêng), Lordicon/Rive free. Phải ghi công theo giấy phép.
4. **Kho tải theo nhu cầu (“Effect Store”)**: thay vì nhét hết vào ứng dụng, đặt gói hiệu ứng (JSON mô tả + GLSL + ảnh nhỏ) trên GitHub Pages / CDN; ứng dụng tải khi người dùng bấm ⬇ rồi lưu vào IndexedDB. Cần định nghĩa **định dạng gói hiệu ứng** (`manifest.json`: id, tên, nhóm, tham số, shader, tài nguyên, giấy phép, tác giả) để cộng đồng đóng góp qua pull request.

Phông chữ: Google Fonts (OFL). LUT: chỉ dùng gói có giấy phép rõ ràng / tự tạo. Âm nhạc: Pixabay Music, Freesound CC0, YouTube Audio Library (kiểm tra điều khoản).

## Lộ trình đề xuất (chưa làm)
1. Định dạng gói hiệu ứng + trình tải (Effect Store) + trang quản lý gói.
2. Hệ thống hạt (particle) + lớp phủ video cho hiệu ứng “thật” như CapCut.
3. Cột Details, trang chủ dự án, tab Captions / Adjustment / Templates tách riêng.
4. Ảnh thu nhỏ cho chữ, hoạt ảnh chữ, hoạt ảnh clip, nhãn dán.
