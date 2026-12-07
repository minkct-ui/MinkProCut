# 🐵 MinkProCut — Trình biên tập video miễn phí, chạy ngay trên trình duyệt

MinkProCut là trình biên tập video kiểu CapCut, **miễn phí 100%**, **không watermark**, **không cần tài khoản**.
Mọi xử lý (dựng hình, hiệu ứng, giọng đọc AI, xuất file) đều chạy **ngay trong trình duyệt** của bạn: video không bị tải lên máy chủ nào.

Linh vật **Mink** 🐒 đi cùng bạn trong suốt quá trình dựng: chào khi mở app, đọc tài liệu khi xuất video, ăn mừng khi xong, và báo lỗi khi có sự cố.

---

## ✨ Tính năng chính

### Biên tập cơ bản
- Timeline nhiều lớp (video / ảnh / chữ / nhãn dán / âm thanh), kéo thả, hít dính, chọn vùng, cắt / tỉa / tách / nhân bản / dồn khoảng trống
- Hoàn tác / làm lại không giới hạn, sao chép / dán, mốc, điểm In / Out
- Khung hình 16:9, 9:16 (TikTok / Reels / Shorts), 1:1, 4:5, 21:9…; nền màu trơn hoặc **nền làm mờ**
- Biến đổi: vị trí, tỉ lệ, xoay, độ mờ, lật, cắt khung; **keyframe** cho mọi thuộc tính với 8 kiểu easing
- Tốc độ 0.1× đến 10×, đóng băng khung hình, tách âm thanh khỏi video

### Hiệu ứng (GPU, WebGL2)
- **38 hiệu ứng** + hiệu ứng GLSL tự viết: glitch số, tách màu RGB, băng VHS, phim cũ, hạt phim, gương, kính vạn hoa, viền neon, truyện tranh, rung máy quay, gợn sóng, mắt cá, tuyết rơi, mưa, bokeh lấp lánh, tim bay, zoom mờ tốc độ, tilt-shift, pop art 4 ô…
- **30 bộ lọc màu**: điện ảnh, phim Kodak, phim Fuji, Hàn Quốc, cyberpunk, neon đêm, giờ vàng, retro 80s, polaroid, đen trắng, noir…
- **31 chuyển cảnh**: hoà tan, trượt, đẩy, quét, mở / đóng tròn, kim cương, trái tim, kim đồng hồ, xoay vòng, glitch, vỡ điểm ảnh, gợn nước, rèm cửa…
- Chỉnh màu chuyên sâu: phơi sáng, tương phản, nhiệt độ, tint, vùng sáng / tối, bão hoà, xoay màu (hue), bạc màu, tối góc, hạt nhiễu, độ nét
- **12 chế độ hoà trộn** (multiply, screen, overlay, soft light…), mặt nạ (chữ nhật bo góc / elip / tuyến tính / dải, có làm mềm, xoay, đảo ngược), **chroma key** (phông xanh)
- Hoạt ảnh vào / ra / lặp: bật nảy, trượt, xoay, rơi, nhoè, máy đánh chữ, nhịp đập, bồng bềnh, đung đưa, tim đập…

### Chữ và phụ đề
- 12 mẫu chữ (tiêu đề lớn, phụ đề TikTok karaoke, neon, chuyển màu, viết tay, bản tin, tên khách mời, dễ thương…), font hỗ trợ đầy đủ tiếng Việt
- Viền, bóng, hộp nền, chữ gradient, **đánh máy (typewriter)**, **karaoke sáng theo lời**
- Nhập / xuất phụ đề **SRT / VTT**, xuất **chương YouTube**

### 🎙 Giọng đọc AI tiếng Việt (Text-to-Speech)
- Dùng mô hình **Piper VITS** chạy ngay trong trình duyệt (ONNX Runtime Web), **không giới hạn ký tự**, dùng **offline** sau lần tải đầu
- 3 giọng Việt: VAIS1000 (rõ ràng, tự nhiên), 25hours (trầm ấm), VIVOS (nhiều người đọc), cùng giọng hệ điều hành để nghe thử
- **Chuẩn hoá tiếng Việt thông minh**: đọc đúng số (1.500.000đ → "một triệu năm trăm nghìn đồng"), ngày tháng, giờ, %, °C, km, đơn vị, viết tắt (TP.HCM, UBND…)
- Chỉnh tốc độ, độ biểu cảm, khoảng nghỉ giữa câu
- **Tự ghép vào timeline** và **tự tạo phụ đề khớp từng câu** của giọng đọc

---

## 🚀 Tính năng PRO (CapCut thu phí hoặc chưa có), tất cả miễn phí

| Tính năng | Mô tả |
|---|---|
| 📝 **Kịch bản → Video** | Dán kịch bản (mỗi đoạn là 1 cảnh): Mink tự đọc bằng giọng AI, ghép ảnh / video làm nền (có Ken Burns), chèn phụ đề và chuyển cảnh |
| 🔉 **Auto-ducking** | Tự hạ nhạc nền khi có giọng nói, chỉnh được mức giảm (dB) và độ mượt |
| ✂️ **Xoá khoảng lặng (jump cut)** | Tự phát hiện và cắt các đoạn im lặng trong clip nói |
| 🥁 **Dò nhịp & cắt theo nhạc** | Phát hiện BPM / nhịp, tự đặt mốc và khớp các clip theo nhịp |
| 🧪 **Hiệu ứng GLSL tự viết** | Viết shader riêng, xem trước trực tiếp, báo lỗi biên dịch ngay |
| 🎚 **Lớp điều chỉnh** | Một lớp áp màu / hiệu ứng cho mọi thứ bên dưới, như Premiere |
| 📊 **Biểu đồ màu (scopes)** | Histogram RGB thời gian thực; lưới hiển thị vùng bị giao diện TikTok / Reels / Shorts che |
| 🗣 **14 hiệu ứng đổi giọng** | Sóc chuột, trẻ con, nữ hoá / nam hoá, người máy, quái vật, radio cũ, điện thoại, tiếng vọng, hội trường, thì thầm… |
| 📏 **Chuẩn hoá âm lượng** | Đo độ to (RMS) và cân bằng âm lượng nhiều clip về cùng một mức |
| 🎞 **Ken Burns tự động** | Tự thêm chuyển động zoom / pan cho mọi ảnh tĩnh |
| 🔄 **Đổi khung một chạm** | Đổi 16:9 ↔ 9:16 và tự bật nền làm mờ để không bị viền đen |
| 💾 **File dự án .mink** | Đóng gói dự án **cùng toàn bộ media** thành một file để chuyển máy |
| 📤 **Xuất không watermark** | MP4 (H.264 / AAC hoặc Opus) / WebM (VP9), lên tới **4K 60fps**, xuất riêng WAV, chụp khung hình PNG |
| 🔒 **Riêng tư tuyệt đối** | Không upload, không tài khoản, tự lưu dự án trong trình duyệt (IndexedDB) |

---

## 🎨 Giao diện và chủ đề

Nhấn nút **🖌 (Giao diện)** trên thanh công cụ để chọn:

| Chủ đề | Phong cách |
|---|---|
| 🌑 Tối chuyên nghiệp | Mặc định, xanh ngọc / tím |
| 🎀 Kawaii tím pastel | Sáng, dễ thương, bo tròn |
| 🌙 Đêm anime hồng | Tím đêm, hồng neon |
| ⚡ Neon cyberpunk | Đen sâu, cyan / magenta phát sáng |
| 🥛 Neumorphism be | Sáng, nổi khối mềm |
| 🌅 Hoàng hôn tím | Tím than, cam hoàng hôn |
| 🧊 Kính băng (glass) | Trong suốt, mờ kính |
| 🇻🇳 Việt Nam đỏ – vàng | Đỏ cờ, sao vàng |

Ngoài ra bạn có thể chọn **10 màu nhấn**, **độ bo góc**, **mật độ** (gọn / vừa / thoáng), bật / tắt **linh vật Mink**, và chọn **giảm chuyển động**.
Hơn 55 icon SVG được vẽ riêng cho app; app cũng có icon PWA (cài lên màn hình chính được).

---

## ▶️ Cách chạy

App là trang web tĩnh, **không cần build**. Chỉ cần mở bằng một máy chủ HTTP bất kỳ:

```bash
# cách 1: Python
python3 -m http.server 8080

# cách 2: Node
npx serve .
```

Sau đó mở **http://localhost:8080**.

> ⚠️ Không mở trực tiếp file `index.html` (đường dẫn `file://`), vì trình duyệt chặn ES module và WebAssembly.

**Đưa lên mạng miễn phí:** repo đã có sẵn workflow `.github/workflows/pages.yml`. Bật *Settings → Pages → Source: GitHub Actions* là có link dùng ngay.

### Yêu cầu trình duyệt
- **Chrome / Edge 113+** (khuyên dùng): đủ WebGL2 + WebCodecs, xuất nhanh nhất
- Firefox 130+ / Safari 17+: dùng được; nếu thiếu WebCodecs, app tự chuyển sang chế độ ghi thời gian thực (MediaRecorder)

### Giọng đọc AI
- Lần đầu dùng, app tải mô hình giọng (~30–60 MB) từ HuggingFace / jsDelivr và **lưu vào bộ nhớ trình duyệt**; từ lần sau chạy offline
- Nếu mạng chặn các tên miền này, vẫn có thể dùng giọng hệ điều hành để nghe thử

---

## ⌨️ Phím tắt

| Phím | Chức năng |
|---|---|
| `Space` | Phát / dừng |
| `← / →`, `Shift + ← / →` | Lùi / tiến 1 khung, 1 giây |
| `J / K / L` | Lùi 5s / dừng / tiến 5s |
| `S` hoặc `Ctrl+B` | Tách clip tại đầu phát |
| `Delete`, `Shift+Delete` | Xoá, xoá & dồn |
| `Ctrl+Z / Ctrl+Shift+Z` | Hoàn tác / làm lại |
| `Ctrl+C / Ctrl+V / Ctrl+D` | Sao chép / dán / nhân bản |
| `M`, `I`, `O` | Thêm mốc, điểm In, điểm Out |
| `+ / -`, `Shift+Z` | Phóng to / thu nhỏ / vừa khung timeline |
| `Ctrl+E`, `Ctrl+S` | Xuất video, lưu file dự án |
| `?` hoặc `F1` | Trợ giúp |

---

## 🧱 Cấu trúc mã nguồn

```
index.html            giao diện chính
css/app.css           giao diện + 8 chủ đề
js/main.js            khởi động, phím tắt, tự lưu
js/core/              mô hình dự án, store (undo/redo), hành động, IndexedDB, file .mink
js/render/            WebGL2 compositor, shader hiệu ứng / bộ lọc / chuyển cảnh, vẽ chữ
js/engine/            phát xem trước đồng bộ âm thanh, xuất video (WebCodecs + muxer)
js/tts/               Piper TTS, chuẩn hoá tiếng Việt, ghép giọng + phụ đề, kịch bản → video
js/tools/             công cụ âm thanh (nhịp, khoảng lặng, đổi giọng), phụ đề, công cụ pro
js/ui/                timeline, preview, inspector, các bảng, hộp thoại, icon, chủ đề
assets/               icon app, linh vật Mink
vendor/               thư viện bên thứ ba (xem bên dưới)
```

## 📜 Giấy phép bên thứ ba
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), [webm-muxer](https://github.com/Vanilagy/webm-muxer): MIT, © Vanilagy
- [piper-wasm / piper_phonemize](https://github.com/diffusionstudio/piper-wasm): MIT (xem `vendor/piper/NOTICE.md`)
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime): MIT, tải từ CDN
- Mô hình giọng tiếng Việt Piper (vais1000, 25hours_single, vivos): theo giấy phép của từng bộ dữ liệu trên [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
