# Nhật ký thay đổi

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
