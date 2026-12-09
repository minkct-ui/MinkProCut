# MinkProCut — Tính năng hiện có, so sánh và đề xuất nâng cấp

> Ngày: 08/12/2026 · Phạm vi: bản Windows (Tauri); từ 1.16.0 bản web không còn phát hành. **Rà soát chuyên sâu và lộ trình mới nhất (09/12/2026): [`RA_SOAT_VA_LO_TRINH.md`](RA_SOAT_VA_LO_TRINH.md).** Phần so sánh với phần mềm khác dựa trên hiểu biết chung về các sản phẩm này; **tính năng, gói miễn phí và giá của họ thay đổi thường xuyên**, hãy kiểm tra lại trước khi dùng làm căn cứ quyết định.

> ⚠️ **Tài liệu lịch sử.** Đây là ảnh chụp lúc viết đề xuất ban đầu (khoảng bản 1.0–1.1); nhiều mục bên dưới đã làm xong. **Trạng thái hiện hành xem `docs/BANG_DOI_CHIEU.md` (từng tính năng, có số đếm từ mã) và `docs/BAN_GIAO.md` (kiến trúc, lịch sử bản).** Các chỗ sai rõ nhất đã được sửa tại chỗ và đánh dấu “(cập nhật 1.15.0)”; phần còn lại giữ nguyên để lưu lại bối cảnh quyết định.

---

## 1. Tính năng hiện có (sau đợt cập nhật này)

| Nhóm | Nội dung |
|---|---|
| **Biên tập** | Timeline nhiều lớp, kéo thả, hít dính, tách / tỉa / nhân bản / dồn khoảng trống, keyframe 6 thuộc tính + 8 kiểu easing, tốc độ 0.1–10× và **đường cong tốc độ**, đóng băng khung, mặt nạ, chroma key, 12 chế độ hoà trộn, lớp điều chỉnh, mốc / In–Out, hoàn tác 120 bước |
| **Hiệu ứng video** | **79 hiệu ứng GPU lõi** (cập nhật 1.15.0: Kho đã thêm ~2000 biến thể, xem `BAN_GIAO.md`) chia 11 nhóm (Phổ biến, Glitch, Retro, Ánh sáng, Nghệ thuật, Méo, Chuyển động, Thời tiết, Khung & viền, Màu động, Cơ bản), có tìm kiếm; + GLSL tự viết, LUT `.cube` |
| **Chuyển cảnh** | **135 kiểu** chia 9 nhóm (Cơ bản, Trượt & đẩy, Quét & hình khối, 3D & lật, Glitch & TV, Biến dạng, Ánh sáng & màu, Thiên nhiên & vui, Phong cách) + nhóm “Phổ biến”, có tìm kiếm |
| **Màu** | 30 bộ lọc chia 4 nhóm, chỉnh màu 14 thông số, biểu đồ RGB |
| **Chữ** | **58 mẫu** chia 9 nhóm; **31 hoạt ảnh chữ** theo từng ký tự / từ / cả dòng (20 vào–ra + 11 lặp); hiệu ứng chữ: cong vòm / lõm, khối 3D, bóng dài, viền kép, bóng lặp, glitch RGB, chữ rỗng; karaoke; **27 phông đóng gói sẵn** (Latin + tiếng Việt) |
| **Âm thanh** | Giọng đọc AI tiếng Việt (Piper, offline), khử ồn AI (RNNoise / GTCRN), đổi giọng 14 kiểu, auto-ducking, đo & chuẩn hoá LUFS, dò nhịp, xoá khoảng lặng |
| **Tự động hoá** | Kịch bản → video, tách cảnh tự động, Ken Burns, đổi khung 16:9 ↔ 9:16 một chạm, phụ đề khớp giọng |
| **Xuất** | MP4 (H.264 / HEVC / AV1) và WebM (VP9 / AV1) tới 4K 60 fps, mã hoá GPU có kiểm tra thật, preset nền tảng, **bitrate tuỳ chỉnh**, **AAC 128–320 kbps**, chuẩn hoá LUFS, **xuất kèm .srt**, WAV riêng, ảnh khung, ghi thẳng ổ đĩa, huỷ giữa chừng tự dọn |
| **Hiệu năng** | Giải mã tuần tự WebCodecs, proxy 540p, bộ đệm âm thanh LRU, chế độ tiết kiệm, tự phục hồi GPU |

---

## 2. So sánh với các phần mềm tương tự

Ký hiệu: ✅ có · 🟡 có một phần / tuỳ gói · ❌ không có · ❓ chưa kiểm chứng.

| Tiêu chí | **MinkProCut** | CapCut | DaVinci Resolve | Shotcut / Kdenlive | Clipchamp | Filmora |
|---|---|---|---|---|---|---|
| Giá | Miễn phí, không watermark | Miễn phí + gói trả phí (nhiều hiệu ứng / xuất 4K bị khoá theo gói) | Bản miễn phí rất mạnh; Studio trả phí | Miễn phí, mã nguồn mở | Miễn phí có giới hạn + trả phí | Trả phí (bản dùng thử có watermark) |
| Dung lượng cài | **3,5 MB ở 1.14.0, 9,6 MB ở 1.15.0** (Tauri + WebView2) | Hàng trăm MB | Rất lớn (vài GB) | Vài trăm MB | Chạy trên web | Vài trăm MB – GB |
| Riêng tư (xử lý trên máy) | ✅ không upload | 🟡 nhiều tính năng AI dùng đám mây | ✅ | ✅ | 🟡 | 🟡 |
| Giọng đọc tiếng Việt AI | ✅ offline | ✅ (đám mây) | ❌ | ❌ | 🟡 | 🟡 |
| Hiệu ứng / chuyển cảnh dựng sẵn | 79 + 135 lõi (nay thêm Kho ~2000 hiệu ứng / ~470 chuyển cảnh), có nhóm & tìm kiếm | Hàng nghìn, cập nhật liên tục, có xem trước động | Nhiều, chất lượng điện ảnh (Fusion) | Vừa phải | Vừa phải | Rất nhiều (kho trả phí) |
| Hoạt ảnh chữ theo ký tự | ✅ 31 kiểu | ✅ rất nhiều | ✅ (Text+ / Fusion) | 🟡 | 🟡 | ✅ |
| Phụ đề tự động (nhận dạng giọng nói) | ✅ *(Whisper offline, cập nhật 1.15.0)* | ✅ | ✅ (Studio) | 🟡 (Kdenlive có Whisper) | ✅ | ✅ |
| Tách nền / xoá phông bằng AI | 🟡 *(MediaPipe Selfie Segmenter tách người; cập nhật 1.15.0)* | ✅ | ✅ (Magic Mask, Studio) | ❌ | 🟡 | ✅ |
| Theo dõi chuyển động (tracking) | ✅ *(bám điểm + xoay / phóng to, cập nhật 1.15.0)* | ✅ | ✅ | 🟡 | ❌ | ✅ |
| Chỉnh màu chuyên sâu (curves, scopes, node) | ✅ *(cập nhật 1.16.0: đường cong, 3 vùng, HSL, scopes RGB parade, chỉnh màu theo node)* | 🟡 | ✅ (chuẩn ngành) | 🟡 | ❌ | 🟡 |
| Đường cong tốc độ / speed ramp | ✅ | ✅ | ✅ | 🟡 | ❌ | ✅ |
| Khử ồn AI & đo LUFS | ✅ | 🟡 | ✅ (Studio / Fairlight) | 🟡 | 🟡 | 🟡 |
| Xuất 4K 60 fps, HEVC, AV1 | ✅ (tuỳ GPU / hệ điều hành) | ✅ (tuỳ gói) | ✅ | ✅ (qua FFmpeg, rất nhiều codec) | 🟡 | ✅ |
| Codec chuyên nghiệp (ProRes, DNxHD, 10-bit, HDR) | 🟡 *(cập nhật 1.16.0: ProRes / DNxHD / 10-bit qua FFmpeg tải riêng; HDR chỉ tone-map về SDR, không xuất HDR)* | 🟡 | ✅ | ✅ | ❌ | 🟡 |
| Dự án nhiều giờ, nhiều lớp 4K | 🟡 (web engine, đã có proxy) | ✅ | ✅ (tối ưu rất sâu) | ✅ | ❌ | ✅ |
| Mẫu dựng sẵn (template) / kho nhạc, ảnh | 🟡 *(có mẫu dự án dựng sẵn và Kho hiệu ứng; không có kho nhạc / ảnh, cập nhật 1.15.0)* | ✅ | ❌ | ❌ | ✅ | ✅ |

**Nhận định thẳng thắn**
- **Thế mạnh thật của MinkProCut:** miễn phí không điều kiện, rất nhẹ, riêng tư, giọng đọc tiếng Việt chạy offline, bộ công cụ cho nội dung ngắn (TikTok / Reels) khá đầy đủ, và giờ có kho hiệu ứng / chữ đủ rộng để làm các kiểu phổ biến.
- **Khoảng cách còn lại so với CapCut** nằm ở: nhận dạng giọng nói để tự tạo phụ đề, tách nền AI, tracking, kho mẫu & nhạc bản quyền, và hiệu ứng xem trước động. Đây là những thứ cần mô hình AI lớn hoặc kho nội dung, không thể thêm chỉ bằng shader.
- **Khoảng cách so với DaVinci Resolve** là về chỉnh màu node, codec chuyên nghiệp, Fairlight, Fusion. Không nên đặt mục tiêu cạnh tranh trực diện.

---

## 3. Vì sao bản Windows nhẹ như vậy?

| Yếu tố | Giải thích |
|---|---|
| **Tauri + WebView2, không đóng gói trình duyệt** | Electron mang theo cả Chromium (~80–150 MB). Tauri dùng WebView2 **đã có sẵn trong Windows 10/11** (máy thiếu thì bộ cài tự tải), nên bộ cài chỉ chứa phần vỏ viết bằng Rust + giao diện web. |
| **Không đóng gói FFmpeg** | Việc giải mã / mã hoá video dùng **WebCodecs** của WebView2, gọi thẳng bộ mã hoá phần cứng của Windows (NVENC / Quick Sync / AMF qua Media Foundation). FFmpeg đóng gói thường tốn 30–100 MB. |
| **Giao diện là web thuần, không framework nặng** | JavaScript ES module trực tiếp, không bundler, không React/Vue; toàn bộ mã nguồn giao diện chỉ khoảng 0,5 MB. |
| **Rust biên dịch thu nhỏ** | `opt-level = "s"`, `lto`, `codegen-units = 1`, `panic = "abort"`, `strip = true`. |
| **Mô hình AI nhỏ và tải khi cần** | Hai mô hình khử ồn (RNNoise, GTCRN, WASM) tổng cộng chỉ ~0,6 MB; mô hình giọng đọc (~30–60 MB) **tải lần đầu khi dùng** rồi lưu lại, không nằm trong bộ cài. |
| **Phông chữ chỉ Latin + tiếng Việt** | 27 phông, 64 file `woff2` đã bỏ các bộ ký tự Thái, Hy Lạp, Cyrillic… chỉ còn **~1,3 MB**. (Trước đây phông tải từ Google, **không có mạng là mất phông**.) |

**Đổi lại:** phụ thuộc WebView2 và bộ mã hoá của hệ điều hành (codec hiếm như ProRes không có), hiệu năng nhiều lớp 4K không bằng engine native, mô hình AI lớn (nhận dạng giọng nói, tách nền) phải tải thêm.

---

## 4. Đã làm trong đợt này

### Hiệu ứng & chuyển cảnh (kiểu CapCut: nhiều phong cách, chia nhóm)
- Thêm **41 hiệu ứng video** (từ 38 lên 79) trong `web/js/render/fxlib.js`, chia nhóm; thêm **104 chuyển cảnh** (từ 31 lên 135; đợt 2 nằm ở `web/js/render/fxtrans.js`, 78 kiểu mới: lửa, khói, vỡ kính, tắt TV, VHS, datamosh, chói ống kính, bokeh, cửa xoay 3D, cuộn trang…).
- Chuyển cảnh có **tuỳ chọn màu / cường độ** (`params` trong định nghĩa, lưu trong `clip.transitionIn.params`): 13 kiểu nhóm Ánh sáng & màu + “Qua màu tuỳ chọn”. Mặc định giống hệt bản gốc (kiểm tra so khung hình với bản cũ, lệch tối đa 1/255 do làm tròn màu hex).
- Bảng hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ có **ô tìm kiếm không dấu + thanh nhóm** (`ui/catalog.js`), nhóm “Phổ biến” mở đầu; nhớ nhóm đã chọn.

### Chữ
- Bộ dựng chữ viết lại (`render/text.js`): viền kép, khối 3D / bóng dài, bóng lặp, tách màu glitch, chữ rỗng, **chữ cong**, và đường dựng **từng ký tự** với **31 hoạt ảnh** (`core/textanim.js`).
- **58 mẫu chữ** chia 9 nhóm (`core/textpresets.js`), mẫu có sẵn hoạt ảnh sẽ tự chạy; tab Văn bản chia “Mẫu chữ / Hiệu ứng / Hoạt ảnh”.
- **Đóng gói 27 phông** (`web/fonts`, `web/css/fonts.css`), bỏ phụ thuộc Google Fonts; sửa lỗi chữ không dựng lại khi phông tải xong.

### Bố cục thanh tác vụ
- Thanh tab trái chia nhóm theo luồng làm việc: **Nhập → Thêm → Hiệu chỉnh → Công cụ**.
- Thanh công cụ timeline chia nhóm có nhãn: **Chỉnh sửa · Clip · Đánh dấu · Dính · Thu phóng**; “Tách” và “Xoá” hiện chữ.

### Xuất video
- Bitrate tuỳ chỉnh (Mbps), chọn AAC 128 / 192 / 256 / 320 kbps, xuất kèm `.srt`, ước tính dung lượng theo lựa chọn.

### Tốc độ
- Bỏ qua lượt dựng của hiệu ứng có cường độ 0 (không tốn GPU).
- Phông chữ nội bộ: không còn chờ mạng khi mở dự án có chữ.
- Hoạt ảnh chữ chỉ dùng đường dựng từng ký tự khi thật sự cần; chữ tĩnh vẫn đi đường nhanh cũ và được lưu đệm.

### Đã kiểm tra thế nào
- Cả **212 shader** (78 hiệu ứng có GLSL + 135 chuyển cảnh) biên dịch thành công trong Chromium (WebGL2); chạy thử từng hiệu ứng trên ảnh mẫu, không cái nào ra ảnh đen / trong suốt bất thường. Với chuyển cảnh: kiểm tra tự động **tiến độ 0 = đúng cảnh trước, tiến độ 1 = đúng cảnh sau** cho cả 135 kiểu (phát hiện và sửa 3 kiểu cũ không phủ kín ở cuối: trái tim, ngôi sao, cháy phim), và xem ảnh chụp 5 mốc tiến độ của hầu hết kiểu mới trên ảnh mẫu (sửa viền đen ở datamosh, mắt cá, vạn hoa, lóe cầu vồng…).
- Chạy ứng dụng thật ở Chromium headless: thêm chữ / hiệu ứng / chuyển cảnh qua giao diện, hoạt ảnh chữ dựng đúng (chụp ảnh từng kiểu), **xuất thử WebM VP9** kèm hiệu ứng + chữ động thành công, không lỗi console.
- **Chưa làm được:** build bản Windows (cần CI), thử trên GPU thật (môi trường chỉ có SwiftShader — phần mềm), xem từng chuyển cảnh trên video thật có chuyển động (mới xem trên ảnh mẫu tĩnh), thử MP4 H.264 (Chromium dùng để test không có codec này).

---

> Bảng đối chiếu đầy đủ 113 dòng với CapCut, Resolve, Premiere, Filmora, Kdenlive: xem [`BANG_DOI_CHIEU.md`](BANG_DOI_CHIEU.md).

## 5. Đề xuất nâng cấp tiếp theo (xếp theo giá trị / công sức)

| # | Hạng mục | Vì sao | Công sức |
|---|---|---|---|
| 1 | **Phụ đề tự động (nhận dạng giọng nói)** bằng Whisper WASM / ONNX (mô hình nhỏ ~40–75 MB, tải khi cần, chạy offline) | Tính năng được dùng nhiều nhất ở CapCut; khớp thế mạnh “riêng tư, offline” | Trung bình – cao |
| 2 | **Ảnh xem trước động cho hiệu ứng / chuyển cảnh / chữ** (vẽ vài khung nhỏ lên canvas khi rê chuột) | Hiện tile chỉ có icon; CapCut hiện hiệu ứng chạy thật nên dễ chọn hơn rất nhiều | Thấp – trung bình |
| 3 | **Tách nền AI** (MediaPipe / ONNX segmentation chạy trên GPU) | Khoảng cách lớn nhất về hiệu ứng so với CapCut | Trung bình – cao |
| 4 | **Trình sửa đường cong keyframe (Bezier)** và keyframe cho tham số hiệu ứng | Hiện keyframe chỉ cho 6 thuộc tính; hiệu ứng chưa tự động hoá theo thời gian | Trung bình |
| 5 | **Hàng đợi xuất + xuất nhiều nền tảng một lần**, xuất GIF / chuỗi ảnh, ảnh bìa, siêu dữ liệu | “Xuất đầy đủ”: hiện mỗi lần một file | Thấp – trung bình |
| 6 | **Sidecar FFmpeg tuỳ chọn** (tải riêng, không nằm trong bộ cài): ProRes / DNxHD, MP3, GIF, HDR10, 10-bit | Giữ bộ cài nhẹ nhưng vẫn có codec chuyên nghiệp | Trung bình |
| 7 | **Dựng trong Worker + OffscreenCanvas**, gộp các hiệu ứng điểm ảnh liền kề thành một lượt dựng, biên dịch shader trước lúc rảnh | Giảm giật khi nhiều hiệu ứng, tránh khựng khi lần đầu dùng một shader | Trung bình |
| 8 | **Mẫu dự án / Brand kit** (lưu bộ chữ, màu, logo, intro–outro) | Làm nội dung đều tay nhanh hơn | Thấp – trung bình |
| 9 | **Tracking chuyển động** cho chữ / nhãn dán bám theo vật thể | Tính năng phổ biến ở CapCut | Cao |
| 10 | **Ổn định hình, làm mượt chuyển động (blend khung)** | Slow-motion mượt hơn | Cao |
| 11 | **Ký số bộ cài** | Bỏ cảnh báo SmartScreen, tăng độ tin cậy | Cần chứng chỉ |

**Ghi chú về tốc độ xử lý:** phần lớn thời gian xuất / xem trước hiện nay nằm ở giải mã video và số lượt dựng shader, không phải ở JavaScript. Muốn tăng tốc đáng kể và đo được, nên (a) thêm bộ đo thời gian từng lượt dựng trong chip tài nguyên, (b) đo trên máy Windows có GPU rời / tích hợp thật, rồi mới chọn mục 7. Nếu không đo, rất dễ tối ưu nhầm chỗ.
