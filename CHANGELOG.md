# Nhật ký thay đổi

## 1.4.0 — Kho hiệu ứng, trang chủ, cột Chi tiết
- **Kho hiệu ứng** (`web/store/`, hộp thoại 🛒): 7 gói đi kèm với **69 hiệu ứng, 26 chuyển cảnh, 42 bộ lọc màu mới** (tổng nay ~148 hiệu ứng, 161 chuyển cảnh, 72 bộ lọc), tự viết bằng GLSL; bật / tắt gói, **nhập gói .json của riêng bạn**. Định dạng ở `docs/KHO_HIEU_UNG.md`, nguồn sinh gói ở `tools/store/`.
- **Ảnh minh họa là ảnh động cho TẤT CẢ** (hiệu ứng, chuyển cảnh, bộ lọc, mẫu chữ, hiệu ứng chữ, hoạt ảnh chữ, hoạt ảnh clip): dải 8 khung chạy vòng trên từng ô, dùng chung một cảnh mẫu có nhân vật; nút 🖼 đổi sang **ảnh của bạn**. Dải ảnh được lưu vào bộ nhớ trình duyệt (IndexedDB) nên lần sau hiện ngay.
- **⬇ Tải tất cả** trong Kho hiệu ứng: bật mọi gói và dựng sẵn toàn bộ ảnh động (≈600 mục) một lần, có thanh tiến độ; xong thì mọi tab hiện ngay không phải chờ.
- Kéo thả thêm: hoạt ảnh chữ, hiệu ứng chữ (thả lên clip chữ), hoạt ảnh clip (thả lên clip hình / video).
- **Trang chủ** kiểu CapCut khi mở ứng dụng: “Tạo dự án”, lối tắt (phụ đề tự động, giọng AI, kho hiệu ứng, ghi màn hình), **dự án gần đây** có ảnh nhỏ (tối đa 8, lưu trong trình duyệt); bấm logo để quay lại trang chủ.
- **Cột Chi tiết** (khi chưa chọn clip): tên, tỉ lệ, độ phân giải, fps, thời lượng, số clip + nút Sửa đổi.
- Tạo dự án mới không còn xoá media của dự án cũ khỏi bộ nhớ trình duyệt (để mở lại từ “gần đây”).
- Kiểm thử: `store_compile.cjs`, `anim_all.cjs` (mọi ô đều là ảnh động, “Tải tất cả”, nạp lại từ bộ nhớ đệm), `dragfx.cjs` mở rộng.

## 1.3.1 — bố cục 3 cột như CapCut
- Tab công cụ chuyển thành **hàng ngang phía trên bảng trái** (có nút `›` cuộn), bỏ cột biểu tượng dọc; mỗi tab danh mục có **cột danh mục dọc + ô tìm kiếm + lưới** như CapCut.
- Thêm tiêu đề **Trình phát**; thanh phát gọn lại, tự ẩn ô chọn chất lượng / lưới khi cột hẹp (sửa lỗi bị cắt “Không lưới”, mã thời gian xuống dòng ở cửa sổ nhỏ).
- Bỏ nhãn nhóm trên thanh công cụ timeline.
- `docs/CAPCUT_THAMKHAO.md`: đối chiếu bố cục CapCut, nguồn hợp pháp để dựng kho hiệu ứng, lộ trình.

## 1.3.0 — giao diện kiểu CapCut
- **Ảnh thu nhỏ thật** cho Hiệu ứng, Chuyển cảnh, Bộ lọc (dựng bằng chính bộ dựng WebGL, chụp khung đại diện, nạp lười khi ô hiện ra) thay cho biểu tượng emoji; lưới 3 cột, tên ở dưới, nút “+” khi rê chuột, rê chuột vẫn xem chuyển động.
- **Kéo thả** hiệu ứng / bộ lọc / chuyển cảnh / mẫu chữ / nhãn dán từ bảng trái: thả lên clip → áp cho clip; thả lên chỗ trống của timeline → tạo lớp điều chỉnh 3 giây (hiệu ứng, bộ lọc) hoặc thêm chữ / nhãn dán đúng điểm thả; thả lên khung xem trước → áp cho clip đang chọn hoặc clip trên cùng tại đầu phát. Có viền sáng và “bóng” báo vùng thả.
- Sửa: thả hiệu ứng lên hàng timeline bị bộ xử lý “thả media” nuốt mất.
- Sửa thanh tiêu đề bị cắt nút **Xuất video** khi cửa sổ hẹp / thu phóng / toàn màn hình.
- Kiểm thử mới: `tests/browser/dragfx.cjs`.

## 1.2.0
- **Slide** (Alt+Shift+kéo thân clip): đổi chỗ clip, clip kề hai bên co / dãn theo, tổng độ dài giữ nguyên.
- **Mặt nạ vẽ tay có cạnh cong** (thanh “Độ cong cạnh”, spline Catmull-Rom → Bezier).
- **Tách giọng AI 4 nguồn**: giọng, trống, bass, nhạc cụ khác (clip tối đa 8 phút).
- **Scopes**: waveform và vectorscope bên cạnh biểu đồ RGB (nhấp vào biểu đồ để đổi kiểu).
- **Khớp màu giữa 2 clip** (chọn 2 clip → đưa về màu clip kia, ghi thành đường cong R/G/B).
- Thêm thư mục `tests/` (kịch bản Chromium không giao diện) và `docs/BAN_GIAO.md`.

## 1.1.0

Tất cả tính năng dưới đây đã được kiểm thử trong Chromium không giao diện (WebGL qua SwiftShader). **Chưa thử trên Windows / WebView2 thật, GPU thật hay bằng tai nghe** — xem cột “Ghi chú” của `docs/BANG_DOI_CHIEU.md` cho từng mục.

### Mới
- **Clip lồng nhau (compound)**: gom nhiều clip / track thành một lớp, lồng nhiều tầng, áp hiệu ứng / hoà trộn / biến đổi lên cả khối, âm lượng và mờ vào / ra cho cả khối, mở ra giữ nguyên bố cục.
- **Tách giọng / nhạc nền bằng AI** (HTDemucs chạy bằng ONNX Runtime Web, trên máy).
- **Vang (reverb)** trong chuỗi âm thanh; **xuất âm thanh riêng** (AAC `.m4a`, tự chuyển Opus nếu máy không có AAC).
- **Đường cong màu**, **cân bằng màu 3 vùng** (tối / giữa / sáng) và **HSL theo 8 dải màu**, chạy trên GPU và dùng được khi xuất.
- **Chỉnh video bằng văn bản**: bỏ dòng phụ đề = cắt đúng đoạn hình + tiếng đó khỏi mọi track.
- **Dịch phụ đề** trên máy (OPUS-MT): Việt ↔ Anh, Anh ↔ Trung / Nhật / Pháp / Đức / Tây Ban Nha / Nga / Indonesia.
- **GIF / WebP / APNG động** như một clip ảnh.
- **15 hình vẽ vector** (SVG) với màu nền / viền tuỳ chọn.
- **Mẫu dự án**: lưu / dùng lại khung chữ, nhãn dán, hình vẽ, lớp điều chỉnh, hiệu ứng.

### Đổi
- Mô hình Whisper mặc định chuyển sang `whisper-small` (đo trên 40 câu FLEURS tiếng Việt: lỗi từ ~23 %, so với ~43 % của `base`).

### Chưa làm / không làm
- MP3 (giấy phép bộ mã hoá), làm mượt slow-motion, ổn định hình, tăng độ phân giải / xoá vật thể bằng AI, kho nhạc / mẫu có bản quyền, đa luồng WASM (cần COOP/COEP, chưa kiểm thử). Chi tiết trong `docs/BANG_DOI_CHIEU.md`.
