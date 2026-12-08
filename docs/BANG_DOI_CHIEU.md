# MinkProCut — Bảng đối chiếu tính năng với các phần mềm dựng video phổ biến

> Ngày: 08/12/2026 · Bản đối chiếu tại commit hiện tại của nhánh `ccr-cd0bcc6a-ocgpb5` (1.16.0).

## Cách đọc và độ tin cậy

- **Cột MinkProCut** được kiểm tra bằng cách đọc mã nguồn (`web/js/…`), không phải bằng trí nhớ. “Không thấy trong mã” nghĩa là đã tìm theo từ khoá và danh sách chức năng mà không gặp; vẫn có khả năng sót nếu tính năng đặt tên khác. Những chỗ này được ghi rõ ở cột ghi chú.
- **Các cột phần mềm khác** dựa trên hiểu biết chung về sản phẩm, **chưa kiểm chứng trên bản hiện hành**. Gói miễn phí, gói trả phí và tính năng AI của họ thay đổi liên tục; “🟡” thường nghĩa là *có nhưng phụ thuộc gói, hạn chế, hoặc làm gián tiếp*. Hãy dùng bảng để xác định *hướng*, không dùng làm số liệu chính xác.
- Ký hiệu: ✅ có · 🟡 một phần / tuỳ gói · ❌ không có · — không so sánh được.
- Cột “Ưu tiên” chỉ điền cho chỗ MinkProCut còn thiếu: **Cao** = nhiều người dùng sẽ cần và hợp hướng sản phẩm; **Trung bình** = đáng làm sau; **Thấp** = không cần gấp hoặc trái hướng (nặng, cần đám mây, cần nội dung bản quyền).
- Mình chưa đo hiệu năng trên GPU thật hay dự án dài, nên các dòng về hiệu năng là suy luận từ kiến trúc, không phải số đo.

**Các phần mềm so sánh:** CapCut (bản máy tính), DaVinci Resolve (bản miễn phí và Studio), Adobe Premiere Pro, Filmora, Kdenlive (đại diện cho Shotcut / phần mềm mã nguồn mở).

## Tóm tắt nhanh

- Tổng **118 dòng** chia 7 nhóm (cập nhật 1.16.0, đếm lại bằng mã từ cột MinkProCut của bảng). MinkProCut: **101 có**, **9 một phần**, **5 chưa có** (còn 3 dòng là thông tin, không phải có/không).
- Chỗ thiếu còn lại: làm việc nhóm / đám mây, thư viện nhạc bản quyền, âm thanh vòm, đăng thẳng lên mạng xã hội, ứng dụng điện thoại. Làm được nhưng còn hạn chế (🟡): xoá vật thể / tăng độ phân giải bằng AI (chạy CPU, chậm, video có thể nhấp nháy), HDR (chỉ tone-map về SDR), tracking, làm mượt slow-motion. Bài so sánh đọc được: `docs/SO_SANH.md`.
- **Khoảng 88% số dòng so sánh được đã có** (101 / 115, chưa tính 9 dòng làm được một phần). Cột các phần mềm khác chưa kiểm chứng trên bản hiện hành.
- **Hạng mục mới phát hiện khi rà soát** (chưa có trong đề xuất trước): ghi màn hình / webcam, phát ngược, keyframe cho tham số hiệu ứng, và **hoạt ảnh vào / ra cho video–ảnh còn rất ít** lúc rà soát; đã làm ở Đợt 1, hiện 39 vào, 39 ra, 26 lặp (đếm lại từ `core/clipanim.js`).
- **Điểm MinkProCut hơn hoặc ngang** nhóm đối thủ: giá, dung lượng cài, riêng tư / offline, giọng đọc tiếng Việt offline, GLSL tự viết, đường cong tốc độ, xuất LUFS.

## A. Dựng & timeline

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Timeline nhiều track hình + âm | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Khoá / ẩn / tắt tiếng từng track | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Hít dính (snap), chọn khung nhiều clip | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Tách, xoá, nhân bản, sao chép–dán | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Xoá & dồn khoảng trống (ripple delete) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Cắt ripple / roll / slip / slide | ✅ | 🟡 | ✅ | ✅ | 🟡 | ✅ | Thấp | Ripple (Shift+kéo mép), roll (Alt+kéo mép), slip (Alt+kéo thân), slide (Alt+Shift+kéo thân: clip đổi chỗ, clip kề hai bên co / dãn theo, tổng độ dài giữ nguyên). Đã thử slide bằng chuột thật trong Chromium |
| Liên kết / nhóm clip (link, group) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | | Nhóm bằng Ctrl+G; chọn / di chuyển / tách / nhân bản cùng nhau |
| Clip lồng nhau (nested / compound) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | Trung bình | Đã làm (Đợt 3): gom nhiều clip / track thành một lớp, lồng nhiều tầng, hiệu ứng / hoà trộn / biến đổi áp lên cả khối, mở ra giữ nguyên bố cục. Kiểm thử WebGL: ảnh dựng khớp từng điểm ảnh với bản không lồng; xuất WebM đúng. Âm lượng và mờ vào / ra của clip lồng đã áp. Sửa trực tiếp bên trong (nhấp đúp clip lồng hoặc Ctrl+Alt+Enter; hoàn tác riêng, thoát = một bước hoàn tác; kiểm thử `nest_edit`). Đường cong âm lượng của clip lồng chưa áp |
| Dựng đa camera (multicam) | ✅ | 🟡 | ✅ | ✅ | 🟡 | 🟡 |  | Có từ 1.16.0: chọn các clip video đặt chồng nhau (mỗi clip một góc máy) → hộp thoại “Dựng đa camera”: xem các góc cùng lúc, phím 1–9 cắt sang góc khác khi phát, danh sách điểm cắt, chọn nguồn tiếng (theo góc / một góc / không), nút “Đồng bộ theo âm thanh”. Áp dụng = cắt thành các đoạn trên timeline (đoạn không dùng được tắt), có “Sửa lại”. `core/multicam.js`, `ui/multicam.js`; test `multicam.cjs` (video thật). Chưa thử với nhiều clip dài / 4K |
| Mốc / chương, vùng In–Out | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Mốc xuất ra chương YouTube |
| Hoàn tác nhiều bước | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 120 bước |
| Bản nháp (proxy) cho video nặng | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Tự tạo 540p cho video ≥ 1080p |
| Tự lưu và khôi phục dự án | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | IndexedDB, mỗi 0,8 giây sau thay đổi |
| Lưu dự án kèm media (một file) | ✅ | 🟡 | ✅ | ✅ | ✅ | 🟡 |  | Định dạng .mink |
| Mẫu dự án / template | 🟡 | ✅ | ❌ | ✅ | ✅ | 🟡 | Trung bình | Nút “Mẫu” trên thanh trên: lưu khung dự án (kích thước, fps, chữ, nhãn dán, hình vẽ, lớp điều chỉnh, hiệu ứng, clip lồng) rồi tạo dự án mới từ mẫu; đã thử lưu → tạo → xoá. Mẫu không giữ video / âm thanh / ảnh nhập và không có ô thay nội dung kiểu CapCut, chưa có mẫu dựng sẵn để tải |
| Làm việc nhóm / đám mây | ❌ | 🟡 | ✅ | ✅ | 🟡 | ❌ | Thấp | Trái hướng “riêng tư, offline” |
| Phím tắt tuỳ chỉnh | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ | | Hộp thoại đổi / thêm / gỡ phím, lưu trên máy |
| Nhiều tỉ lệ khung (16:9, 9:16, 1:1, 4:5, 21:9…) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 7 tỉ lệ + tuỳ chỉnh |
| Tự đổi khung theo chủ thể (auto reframe) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Trung bình | Có từ 1.7.0 (chuyển động / vùng nổi bật); từ 1.8.0 bám khuôn mặt; từ 1.15.0 dùng mô hình MediaPipe đóng gói sẵn nên không còn phụ thuộc FaceDetector của trình duyệt (vẫn dùng FaceDetector nếu mô hình không nạp được) |
| Ghi âm lồng tiếng bằng micro | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Ghi màn hình | ✅ | ✅ | ❌ | ❌ | ✅ | 🟡 | Cao | Đã làm (Đợt 1): tab Media, chọn màn hình/cửa sổ/thẻ, kèm tiếng hệ thống và micro |
| Ghi webcam | ✅ | ✅ | ❌ | ❌ | ✅ | 🟡 | Cao | Đã làm (Đợt 1): kèm micro, có thanh nổi hiện thời gian |

## B. Hình ảnh & chuyển động

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Vị trí, tỉ lệ, xoay, độ mờ đục, lật | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Cắt khung (crop), chế độ vừa khung | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Chế độ hoà trộn (blend) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 12 chế độ |
| Lớp điều chỉnh (adjustment layer) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Keyframe vị trí / tỉ lệ / xoay / mờ đục / âm lượng | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 6 thuộc tính + 8 kiểu easing |
| Đường cong keyframe (Bezier) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | | Kéo hai điểm điều khiển cubic-bezier cho từng đoạn keyframe, có mẫu sẵn |
| Keyframe cho tham số hiệu ứng / màu | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Cao | Đã làm (Đợt 1): nút ◆ trên cường độ và mọi tham số số của hiệu ứng; tách clip giữ liên tục. Chưa có cho tham số màu |
| Tốc độ đều (0,1–10×) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Đường cong tốc độ (speed ramp) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 |  |  |
| Phát ngược clip (reverse) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Cao | Đã làm (Đợt 1): hình + tiếng, xem trước và xuất; xuất clip GOP dài chậm hơn xuất xuôi |
| Đóng băng khung hình | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Làm mượt slow-motion (nội suy khung / optical flow) | 🟡 | ✅ | ✅ | ✅ | ✅ | 🟡 | Trung bình | Có từ 1.15.0: chọn “Làm mượt” (hoà khung / ước lượng chuyển động theo khối 4 px, tìm ±14 px trên ảnh xám 128×72, tự phát hiện cảnh cắt). Khi xuất dùng đúng khung kế tiếp; khi xem trước chỉ là bản gần đúng (trễ một khung nguồn, chỉ hoà). Chưa hỗ trợ clip phát ngược; chuyển động nhanh / che khuất vẫn có bóng mờ, không bằng optical flow học sâu. Mới thử trên Chromium + SwiftShader, chưa thử GPU thật |
| Ổn định hình | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Trung bình | Có từ 1.7.0, bù xoay từ 1.8.0, bù rolling-shutter từ 1.15.0 (hiệu ứng `rsfix`: nghiêng theo hàng quét từ vận tốc cảnh từng khung, chọn thời gian đọc cảm biến; chỉ bù méo nghiêng, chưa bù “jello” dao động, chưa hiệu chỉnh theo từng máy quay) |
| Theo dõi chuyển động (tracking) | 🟡 | ✅ | ✅ | ✅ | ✅ | 🟡 | Trung bình | Bám điểm cho chữ / nhãn dán / ảnh phủ (vị trí X/Y → keyframe); từ 1.15.0 bám thêm xoay và phóng to từ hai điểm neo (phép biến đổi đồng dạng). Chưa bám mặt nạ / làm mờ khuôn mặt, chưa bám phối cảnh |
| Mặt nạ hình học (chữ nhật, elip, đường, dải) + làm mềm | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 4 hình |
| Mặt nạ vẽ tự do (pen / Bezier) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | Thấp | Mặt nạ đa giác vẽ trong Inspector: “Độ cong cạnh” chung (Catmull-Rom → Bezier) + **tay cầm Bezier riêng từng điểm** (kéo tay cầm, đối xứng hoặc giữ Alt kéo riêng; nút Góc nhọn / Mượt / Tự động) + **keyframe điểm** (hình đổi theo thời gian, nội suy tuyến tính). Kiểm thử WebGL + thao tác chuột thật (`maskbezier`); có bám mặt nạ theo vật (1.16.0) |
| Chroma key (phông xanh) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Có khử viền màu |
| Tách nền bằng AI (không cần phông xanh) | 🟡 | ✅ | ✅ | ✅ | ✅ | ❌ | Cao | Đã làm một phần (Đợt 2): MediaPipe Selfie Segmenter chạy trên máy, tách NGƯỜI khỏi nền cho ảnh và video, có ngưỡng / độ mềm / đảo ngược. Chưa tách được vật thể bất kỳ; viền còn thô ở tóc, kính, vật nhỏ |
| Xoá vật thể bằng AI | 🟡 | ✅ | ✅ | 🟡 | ✅ | ❌ |  | Có từ 1.16.0, chạy trên máy: vẽ mặt nạ (chữ nhật / elip / vẽ tay, kể cả mặt nạ bám vật) → Inspector → Mặt nạ → “AI xoá vật thể” (MI-GAN ONNX đóng gói sẵn, onnxruntime-web CPU). Ảnh + video (từng khung, giữ tiếng, tuỳ chọn “cảnh tĩnh” bớt nhấp nháy). **Chỉ 🟡 vì chất lượng giới hạn:** điền từng khung nên video có thể nhấp nháy, vật lớn trên nền phức tạp lộ vết, ~2–4 giây/khung. Giấy phép ONNX của MI-GAN chưa đối chiếu được (xem `THIRD_PARTY_NOTICES.md` 4.8). Test `inpaint_ai.cjs` |
| Hình trong hình (PiP), nhiều lớp phủ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Nền mờ / nền màu / nền gradient | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 |  |  |
| Ken Burns tự động cho ảnh | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 |  |  |
| Hoạt ảnh vào / ra / lặp cho video và ảnh | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 | Cao | Đã làm (Đợt 1): 39 vào / 39 ra / 26 lặp, chưa có hoạt ảnh "kết hợp" như CapCut |
| Tách cảnh tự động trong video dài | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ |  |  |
| Tăng độ phân giải / làm nét bằng AI | 🟡 | ✅ | ✅ | 🟡 | ✅ | ❌ |  | Có từ 1.16.0, chạy trên máy: Inspector → Cơ bản → “AI tăng độ phân giải ×2” (Swin2SR lightweight, ONNX đóng gói sẵn, onnxruntime-web CPU). Ảnh và video (dựng lại từng khung, giữ tiếng). Đo thật: PSNR 26,3 dB so với 22,2 dB của hai tuyến. **Chỉ 🟡 vì tốc độ:** CPU một luồng ≈ 4–5 nghìn điểm ảnh gốc/giây (ảnh 640×360 ≈ 1 phút; video rất chậm). Test `upscale_ai.cjs` |
| Làm đẹp khuôn mặt (beauty) | ✅ | ✅ | ❌ | ❌ | ✅ | 🟡 | Thấp | Có từ 1.6.0 (mịn da / sáng da) và 1.11.0 (✨ tự động + Trắng da theo độ sáng da thật, mặt nạ theo màu da) và 1.12.0 (🪄 mắt to + thon mặt dạng warp đơn giản, chưa phải liquify theo lưới mặt) |
| Khử mắt đỏ, căn chỉnh khuôn mặt tự động | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ | Thấp | 1.11.0: MediaPipe Face Landmarker chạy trên máy (mắt, góc, cỡ mặt → keyframe) |
| Gộp nhiều file âm thanh thành một, chia một file thành nhiều file, xuất MP3 | ✅ | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 | Cao | 1.14.0: hộp thoại 🎵 trong menu Cắt/nối; gộp (khoảng lặng / chồng mờ), chia theo N giây / N phần / mốc / khoảng lặng, lưu MP3·WAV·M4A, .zip hoặc thêm vào timeline. Các phần mềm kia làm được qua xuất âm thanh riêng, không có công cụ một bước |
| Cắt – nối video & âm thanh (nối clip, dồn khoảng trống, cắt In–Out ripple, fade chỗ nối) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Cao | 1.13.0: menu ✂ Cắt/nối, `Ctrl+J` / `Ctrl+Shift+J` / `Ctrl+Shift+X`; tự cắt khoảng lặng có riêng ở Inspector |
| Gom biến thể gọn (chấm màu, tìm kiếm gộp họ, đổi biến thể ở Inspector) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Trung bình | 1.13.0 |
| Nút Dừng / về đầu timeline | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Cao | 1.11.0: ⏹ (Shift+K), ⇤ Về đầu nổi cho video dài |

## C. Hiệu ứng, chuyển cảnh, màu

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Hiệu ứng video dựng sẵn | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | ~2075 kiểu (1.9.1: phần lớn là biến thể tham số của ~120 họ shader); CapCut vẫn có nhiều hiệu ứng thiết kế riêng hơn |
| Chuyển cảnh dựng sẵn | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 |  | ~471 kiểu (1.9: 25 họ ≈ 308 biến thể; 1.11: +120 từ gl-transitions; 1.12: +17 trending) |
| Tuỳ chọn màu / cường độ cho hiệu ứng và chuyển cảnh | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Chuyển cảnh: 14 kiểu có tuỳ chọn; hiệu ứng: đủ |
| Xem trước động khi rê chuột lên ô hiệu ứng | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ | Cao | Đã làm (Đợt 1): hiệu ứng, chuyển cảnh, bộ lọc, mẫu chữ, hoạt ảnh |
| Kho hiệu ứng tải thêm / plugin | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Thấp | Kho gói JSON (hơn 2200 hiệu ứng, ~600 chuyển cảnh), nhập gói .json của riêng bạn (nút Kho). Chưa có chợ chia sẻ trực tuyến |
| Viết hiệu ứng bằng mã (GLSL) | ✅ | ❌ | 🟡 | ❌ | ❌ | ❌ |  | Hiếm có trong phần mềm phổ thông |
| Bộ lọc màu dựng sẵn | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 |  | ~390 bộ lọc (1.9: +318, nhiều nhóm; là bộ thông số màu, không phải LUT chụp từ CapCut) |
| Chỉnh màu cơ bản (sáng, tương phản, nhiệt…) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | 14 thông số |
| Chỉnh màu nâng cao (bánh xe màu, curves, HSL) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | Trung bình | Đường cong RGB + sáng chung (kéo điểm, nội suy đơn điệu), cân bằng màu 3 vùng tối / giữa / sáng (chọn sắc + độ mạnh + sáng tối, dạng thanh trượt chứ chưa phải bánh xe vẽ), HSL theo 8 dải màu (sắc / bão hoà / sáng). Kiểm thử WebGL ra đúng giá trị (đỏ→cam, xanh và xám không đổi…). Chưa keyframe được các thông số này |
| Nạp LUT .cube | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Nội suy 3D trên GPU |
| Biểu đồ màu / scopes | ✅ | 🟡 | ✅ | ✅ | 🟡 | ✅ | Thấp | Biểu đồ RGB, waveform (độ sáng) và vectorscope (màu) trên khung xem trước, nhấp vào biểu đồ để đổi kiểu; lấy mẫu 160×90 nên là bản xem nhanh, không thay máy đo chuẩn. Có RGB parade từ 1.15.0 (nhấp để quay vòng biểu đồ → waveform → parade → vectorscope). Đã thử với clip đỏ thuần: waveform đúng hàng độ sáng, vectorscope đúng hướng đỏ |
| Tự cân màu / khớp màu giữa các clip | 🟡 | ✅ | ✅ | ✅ | ✅ | ❌ | Thấp | Chọn 2 clip ảnh / video → “Đưa clip này về màu clip kia”: chuyển trung bình và độ tương phản từng kênh RGB (kiểu Reinhard), ghi thành đường cong R/G/B chỉnh tiếp được. Đã thử 2 ảnh ấm / lạnh: màu trung bình khớp trong ~9/255. Lấy mẫu từ ảnh xem nhanh nên chỉ đại diện một khung; chưa có tự cân trắng / tự cân màu một clip |
| HDR, 10-bit, quản lý màu | 🟡 | 🟡 | ✅ | ✅ | 🟡 | 🟡 | Thấp | Có từ 1.16.0: nhận diện video HDR (PQ / HLG, BT.2020) khi nhập và **tone-map về SDR** bằng dữ liệu YUV 10-bit thô trên GPU (không cắt trắng vùng sáng như Chromium), cả xem trước lẫn xuất; Inspector → Màu → “HDR → SDR”. 10-bit xuất được qua FFmpeg tải riêng (ProRes / DNxHR). **Còn thiếu:** dựng hình và file xuất thường vẫn SDR 8-bit — không xuất HDR, không quản lý màu theo dự án, bỏ qua HDR10+/Dolby Vision; mới thử VP9 10-bit PQ/HLG trong Chromium (HEVC HDR phụ thuộc bộ giải mã máy). Test `hdr.cjs` |
| Chỉnh màu theo node | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |  | Có từ 1.16.0: hiệu ứng “Chỉnh màu theo node” — đồ thị node màu (nối tiếp / song song, node trộn, qualifier HSL, tối đa 24 node), sơ đồ SVG trong Inspector → Màu. `core/nodes.js`; test `nodegrade.cjs`, `nodegrade_ui.cjs`. Chưa có node mờ / cửa sổ / tracking riêng từng node như Resolve |

## D. Chữ, phụ đề & đồ hoạ

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Chữ có viền, bóng, nền, gradient | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Mẫu chữ dựng sẵn | ✅ | ✅ | 🟡 | ✅ | ✅ | 🟡 |  | 58 mẫu / 9 nhóm |
| Hoạt ảnh chữ theo ký tự / từ | ✅ | ✅ | ✅ | 🟡 | ✅ | 🟡 |  | 31 kiểu |
| Chữ cong, khối 3D, viền kép, glitch RGB | ✅ | ✅ | ✅ | 🟡 | ✅ | 🟡 |  |  |
| Phông tiếng Việt đóng gói sẵn | ✅ | ✅ | ❌ | 🟡 | ✅ | ❌ |  | 27 phông, dùng được khi không có mạng |
| Nhập phông riêng (.ttf / .otf) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | | Nhập .ttf/.otf/.woff/.woff2, đóng gói theo file .mink |
| Karaoke / sáng từng từ theo lời | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ |  |  |
| Nhập phụ đề SRT / VTT | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Xuất phụ đề SRT / VTT | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Phụ đề tự động từ giọng nói | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | Cao | Đã làm (Đợt 2): Whisper tiny/base/small chạy trên máy (tải mô hình lần đầu), mốc theo từng từ, 12 ngôn ngữ; đúng cả clip đổi tốc độ / phát ngược. Chưa thử Whisper trên GPU (WebGPU). Đã đo tiếng Việt (40 câu FLEURS, ≈7,5 phút, lượng tử q8): WER / CER của Tiny 155 % / 120 %, Base 43 % / 22,5 %, Small 23 % / 11,7 %, nên mặc định đổi sang Small. Đo trên giọng đọc sạch; giọng ồn, nhiều người nói chắc chắn kém hơn |
| Dịch phụ đề sang ngôn ngữ khác | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ | Trung bình | Dịch máy OPUS-MT chạy ngay trên máy (Việt, Anh, Trung, Nhật, Pháp, Đức, Tây Ban Nha, Nga, Indonesia; Hàn / Thái chỉ làm nguồn). Có mô hình trực tiếp với tiếng Anh, cặp khác dịch qua tiếng Anh nên kém chính xác hơn. Đã thử Việt ↔ Anh trong trình duyệt: câu ngắn đúng nghĩa, nhưng là bản máy dịch, nên đọc lại trước khi xuất |
| Chỉnh sửa video bằng văn bản (xoá chữ = xoá đoạn) | ✅ | ✅ | ✅ | ✅ | 🟡 | ❌ | Trung bình | Tích dòng phụ đề muốn bỏ → cắt đúng đoạn hình + tiếng đó khỏi mọi track rồi dồn lại, hoàn tác được. Làm theo từng dòng phụ đề, chưa xoá được từng từ |
| Nhãn dán emoji và nhân vật Mink | ✅ | ✅ | ❌ | 🟡 | ✅ | ❌ |  |  |
| Nhãn dán động / GIF động | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 | Trung bình | Nhập GIF / WebP / APNG động: giải mã sẵn các khung (ImageDecoder), phát lặp theo thời gian clip, dùng được khi xuất. Đã thử GIF 3 khung trong Chromium: đúng khung theo từng mốc thời gian và lặp lại. Ảnh quá nặng (hơn ~400 MB khung giải mã) chỉ hiện khung đầu. Chưa có kho nhãn dán động dựng sẵn |
| Hình vẽ vector (khung, mũi tên, hình học) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | Trung bình | 15 hình dựng sẵn (chữ nhật, tròn, sao, tim, mũi tên, khung thoại, khung viền…), chọn màu nền / viền / độ dày; là ảnh SVG nên phóng to vẫn nét, kiểm thử dựng WebGL cả 15 hình. Chưa có công cụ vẽ tự do hay sửa điểm của hình, màu hình đã thêm không đổi được (thêm lại hình mới) |
| Lớp phủ dạng video (bụi, light leak, hạt…) | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ | Thấp | Lớp phủ tạo bằng thuật toán (light leak, bokeh, pháo hoa, tuyết, mưa…) + nhập video phủ của bạn; không kèm thư viện video phủ bản quyền |

## E. Âm thanh

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Âm lượng, mờ vào / ra, keyframe âm lượng | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Tự giảm nhạc khi có thoại (ducking) | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 |  |  |
| Khử ồn AI chạy trên máy | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 |  | RNNoise + GTCRN, không upload |
| Đổi giọng / hiệu ứng giọng | ✅ | ✅ | 🟡 | 🟡 | ✅ | 🟡 |  | 14 kiểu |
| Giọng đọc tiếng Việt AI (TTS) | ✅ | ✅ | ❌ | ❌ | 🟡 | ❌ |  | Offline, không giới hạn ký tự |
| Đo và chuẩn hoá độ to (LUFS) | ✅ | 🟡 | ✅ | ✅ | 🟡 | 🟡 |  | EBU R128 + True Peak |
| Dò nhịp nhạc, cắt theo nhịp | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ |  |  |
| Xoá khoảng lặng tự động | ✅ | ✅ | 🟡 | 🟡 | ✅ | ❌ |  |  |
| Tách giọng / nhạc nền (voice isolation, stem) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | Trung bình | Đã làm (Đợt 2): HTDemucs ONNX chạy trên máy (WASM), ra 2 clip giọng / nhạc nền; kết quả khớp bản tham chiếu Python đến −70 dB. Đo trên mix tổng hợp (giọng thật + nhạc giả): SI-SDR giọng −5,9 → 4,8 dB. Chưa thử trên bản nhạc thật và chưa chạy trên WebView2; chậm (~2× thời lượng bài, một luồng, CPU 4 nhân). Vẫn còn tách nhanh theo kênh giữa không cần mô hình |
| EQ, nén (compressor), limiter, vang | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ | Thấp | EQ 3 dải, vang (reverb tích chập tổng hợp, hạt giống cố định nên xem trước = xuất), nén, chặn đỉnh mềm. Đuôi vang bị cắt ở cuối clip |
| Thư viện nhạc / hiệu ứng âm thanh bản quyền | ❌ | ✅ | 🟡 | ✅ | ✅ | ❌ | Cao | Cần nguồn nội dung có giấy phép; không thể thêm chỉ bằng mã |
| Âm thanh vòm, mixer nhiều kênh | ❌ | ❌ | ✅ | ✅ | 🟡 | 🟡 | Thấp |  |
| Tự đồng bộ âm thanh giữa các nguồn | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ |  | Có từ 1.16.0: chọn ≥ 2 clip có tiếng → menu Cắt/nối → “Đồng bộ clip đã chọn theo âm thanh” (Ctrl+Alt+Y). Tương quan chéo GCC-PHAT ở 4 kHz, bỏ qua kết quả kém tin cậy; dùng được cả trong hộp thoại đa camera. Test `audiosync.cjs` |

## F. Xuất & phân phối

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| MP4 (H.264 / HEVC / AV1), WebM (VP9 / AV1) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Tuỳ bộ mã hoá của máy |
| Độ phân giải tới 4K, 60 fps, tuỳ chỉnh | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Mã hoá bằng GPU | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | Có kiểm tra thật trước khi dùng |
| Preset nền tảng (TikTok, YouTube, Facebook, Zalo…) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Bitrate tuỳ chỉnh, AAC 128–320 kbps | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ |  |  |
| Xuất theo vùng In–Out | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Xuất kèm file phụ đề | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  | SRT |
| Xuất riêng âm thanh WAV, ảnh khung PNG | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |
| Xuất MP3 / AAC rời | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Thấp | AAC (.m4a), tự chuyển sang Opus nếu máy không có AAC; từ 1.14.0 có thêm MP3 (lamejs, nút “Chỉ MP3”, đã thử giải mã lại bằng Chromium: đúng thời lượng). Đã thử mã hoá Opus: đúng tần số và thời lượng; AAC chưa thử (Chromium thử nghiệm không có) |
| Xuất GIF / chuỗi ảnh | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | | GIF (bảng màu chung + chỉ ghi vùng đổi) và PNG nén .zip |
| ProRes / DNxHD / alpha / 10-bit | ✅ | 🟡 | ✅ | ✅ | 🟡 | ✅ | Trung bình | Đã làm (1.16.0, bản Windows): định dạng “Chuyên nghiệp” trong hộp thoại Xuất — ProRes (Proxy/LT/422/HQ/4444), DNxHR (LB–444), DNxHD cổ điển (chỉ 1920×1080), H.264 / HEVC 10-bit. Dựng MP4 trung gian rồi chuyển mã bằng FFmpeg tải riêng (không nằm trong bộ cài, kiểm SHA-256, chạy như tiến trình riêng). Đã thử với FFmpeg thật + ffprobe: đúng codec, pix_fmt, profile, âm thanh. **Chưa có kênh alpha**; dựng hình trong ứng dụng là 8-bit nên “10-bit” chỉ cho đúng định dạng / tương thích hậu kỳ, không tăng dải động. Bản web chỉ lưu MP4 trung gian + đưa lệnh FFmpeg. Phần tải / giải nén FFmpeg trên Windows chưa thử trên máy Windows thật |
| Hàng đợi xuất / nhiều tệp một lần | ✅ | 🟡 | ✅ | ✅ | 🟡 | ✅ | | Xếp nhiều cấu hình xuất (MP4/WebM/GIF/PNG) rồi chạy lần lượt |
| Đăng thẳng lên YouTube / TikTok | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | Thấp | Cần đăng ký khoá API từng nền tảng |
| Ghi thẳng xuống ổ đĩa (RAM không tăng theo độ dài) | ✅ | — | — | — | — | — |  | Chưa so sánh được |

## G. Nền tảng & trải nghiệm

| Tính năng | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive | Ưu tiên | Ghi chú |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Xử lý hoàn toàn trên máy (không upload) | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ |  |  |
| Dung lượng cài | 9,6 MB (1.15.0; 1.14.0 là 3,5 MB; 1.16.0 thêm ~50 MB tài nguyên AI: onnxruntime 15 MB + 2 mô hình 36 MB — chưa đo lại bộ cài) | ~hàng trăm MB | vài GB | vài GB | ~vài trăm MB | ~vài trăm MB |  | MinkProCut đo thật trên CI; còn lại là ước tính |
| Giá | Miễn phí | Miễn phí + gói | Miễn phí + Studio | Thuê bao | Trả phí | Miễn phí |  | Chưa kiểm chứng giá hiện tại |
| Windows / macOS / Linux | Windows + trình duyệt | Win, Mac, web, mobile | Win, Mac, Linux | Win, Mac | Win, Mac, mobile | Win, Mac, Linux | Trung bình | macOS / Linux chỉ chạy qua trình duyệt |
| Ứng dụng điện thoại | ❌ | ✅ | 🟡 | 🟡 | ✅ | ❌ | Thấp | Từ 1.8.0 có bố cục điện thoại (một cột, thanh dưới, bảng trượt) — mới kiểm bằng giả lập, chưa thử máy thật |
| Dự án nhiều giờ, nhiều lớp 4K | 🟡 | ✅ | ✅ | ✅ | 🟡 | 🟡 | Cao | Chưa đo trên máy thật; là rủi ro lớn nhất của kiến trúc web |
| Giao diện tiếng Việt | ✅ | ✅ | 🟡 | ✅ | ✅ | ✅ |  |  |
| Chủ đề giao diện (sáng / tối / tuỳ chỉnh) | ✅ | 🟡 | 🟡 | 🟡 | 🟡 | 🟡 |  |  |

## Danh sách chỗ thiếu theo ưu tiên

### Cao
- Thư viện nhạc / hiệu ứng âm thanh bản quyền — Cần nguồn nội dung có giấy phép; không thể thêm chỉ bằng mã
- Dự án nhiều giờ, nhiều lớp 4K — Chưa đo trên máy thật; là rủi ro lớn nhất của kiến trúc web

### Trung bình
- Mẫu dự án / template — Đã có lưu / dùng lại khung; còn thiếu ô thay nội dung và mẫu dựng sẵn
- Theo dõi chuyển động (tracking) — Đã có bám điểm, xoay, phóng to (1.15.0); còn thiếu bám mặt nạ / phối cảnh
- Tự đổi khung theo chủ thể (auto reframe) — Mới có đổi khung + nền mờ, chưa bám chủ thể
- Làm mượt slow-motion — Đã có nội suy khung theo khối (1.15.0); còn thiếu phát ngược và optical flow chất lượng cao, xem trước chỉ gần đúng
- Ổn định hình
- Kho hiệu ứng tải thêm / plugin — Có GLSL tự viết nhưng chưa có cách chia sẻ
- ProRes / DNxHD / 10-bit — đã làm 1.16.0 (FFmpeg tải riêng); còn thiếu kênh alpha
- Windows / macOS / Linux — macOS / Linux chỉ chạy qua trình duyệt

### Thấp
- Mặt nạ vẽ tự do (pen / Bezier) — ✅ đã có tay cầm Bezier từng điểm và keyframe cho điểm (1.16.0)
- Dựng đa camera (multicam) — ✅ đã làm 1.16.0
- Làm việc nhóm / đám mây — Trái hướng “riêng tư, offline”
- Xoá vật thể bằng AI — 🟡 đã có từ 1.16.0 (MI-GAN trên CPU); còn: nhấp nháy video, vật lớn, tốc độ (WebGPU sẽ nhanh hơn)
- Tăng độ phân giải / làm nét bằng AI — 🟡 đã có từ 1.16.0 (Swin2SR ×2 trên CPU); còn: tốc độ (WebGPU / đa luồng), ×4
- Làm đẹp khuôn mặt (beauty) — Hợp bản điện thoại hơn
- Tự cân màu / khớp màu giữa các clip — Đã có khớp 2 clip theo thống kê; chưa có tự cân trắng một clip và khớp theo nhiều khung
- HDR, 10-bit, quản lý màu — 🟡 đã có tone-map HDR → SDR (1.16.0); còn: dựng / xuất HDR đầu cuối, quản lý màu theo dự án
- Chỉnh màu theo node — ✅ đã làm 1.16.0 (chưa có node mờ / cửa sổ / tracking riêng từng node)
- Lớp phủ dạng video (bụi, light leak, hạt…) — Một phần đã có qua hiệu ứng shader
- Âm thanh vòm, mixer nhiều kênh
- Tự đồng bộ âm thanh giữa các nguồn — ✅ đã làm 1.16.0
- Đăng thẳng lên YouTube / TikTok — Cần đăng ký khoá API từng nền tảng
- Ứng dụng điện thoại — Bản web chạy được trên điện thoại nhưng chưa tối ưu cảm ứng (chưa kiểm chứng)

## Đề xuất lộ trình (từ bảng trên)

**Đợt 1 — nhỏ, thấy hiệu quả ngay — ✅ ĐÃ XONG**
1. **Phát ngược clip.**
2. **Ghi màn hình và webcam** (trình duyệt và WebView2 đều có sẵn API ghi hình, không cần thêm thư viện lớn).
3. **Ảnh xem trước động** cho ô hiệu ứng, chuyển cảnh, chữ.
4. **Thêm hoạt ảnh vào / ra / lặp cho video và ảnh** (tái dùng cách làm của hoạt ảnh chữ để lên 30–40 kiểu).
5. **Keyframe cho tham số hiệu ứng** (tận dụng 79 hiệu ứng và phần tuỳ chọn màu chuyển cảnh vừa làm).

**Đợt 2 — AI chạy trên máy (mô hình tải khi cần, giữ bộ cài nhẹ)**
6. ✅ **Phụ đề tự động bằng Whisper offline** (đã xong), dịch phụ đề và chỉnh video bằng văn bản cũng đã xong.
7. ✅ **Tách nền AI** (MediaPipe, chỉ người) và ✅ **bám vật thể** (ghép mẫu, không cần AI).
8. ✅ Tách giọng / nhạc nền bằng AI (HTDemucs ONNX, tải ~180 MB từ HuggingFace khi dùng). Đã có chế độ 4 nguồn (giọng, trống, bass, nhạc cụ khác; clip tối đa 8 phút). Còn thiếu: chạy đa luồng / WebGPU để nhanh hơn.

**Đợt 3 — dựng nâng cao — ✅ phần lớn đã xong**
9. ✅ Nhóm clip, cắt ripple–roll–slip, phím tắt tuỳ chỉnh. ✅ Clip lồng nhau (nested) đã xong. ✅ Slide đã xong. ✅ Sửa trực tiếp bên trong clip lồng đã xong (1.16.0).
10. ✅ Đường cong keyframe Bezier, mặt nạ vẽ tự do (đa giác), EQ / nén / chặn đỉnh, nhập phông riêng. ✅ Reverb đã xong. ✅ Mặt nạ cong (độ cong cạnh chung) đã xong. ✅ Tay cầm Bezier từng điểm + keyframe điểm (1.16.0).
11. ✅ Xuất GIF / chuỗi PNG, hàng đợi xuất. ✅ FFmpeg tải riêng cho ProRes / DNxHD / 10-bit (1.16.0; chưa có alpha).
12. ✅ (1.16.0) Dựng đa camera, chỉnh màu theo node, tự đồng bộ âm thanh, HDR → SDR, AI tăng độ phân giải ×2 và AI xoá vật thể (hai việc AI này chạy CPU, chậm — xem ghi chú từng dòng).

**Cần nguồn nội dung, không chỉ viết mã:** kho nhạc / hiệu ứng âm thanh có giấy phép rõ ràng, mẫu dự án, hiệu ứng cộng đồng.

**Trước khi tối ưu tốc độ:** đo trên máy Windows có GPU thật với dự án dài nhiều lớp 4K. Đây là rủi ro lớn nhất của kiến trúc web mà bảng này không đo được.
