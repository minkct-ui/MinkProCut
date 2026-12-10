# Kiểm thử

Không có khung test chung: mỗi file là một kịch bản chạy trong **Chromium không giao diện** (Playwright), tự phục vụ thư mục `web/` qua `page.route` tại `http://localhost:8123` (localhost là secure context nên WebCodecs hoạt động). WebGL chạy bằng SwiftShader (cờ `--use-gl=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`). Mỗi kịch bản in một dòng JSON kết quả — **một phần** bài có assert tự kiểm (in `OK …` hoặc thoát mã ≠ 0); bài còn lại phải đọc kết quả và so với kỳ vọng ghi trong file.

## Chạy tất cả
```bash
NODE_PATH=$(npm root -g) FACE_IMG=/đường/dẫn/portrait.jpg JOBS=3 node tests/run_all.cjs
node tests/run_all.cjs scopes tracker   # chỉ vài bài
```
`run_all.cjs` phân loại từng bài: **PASS [assert]** (có dòng `OK`), **PASS [chỉ lỗi]** (không lỗi trang, nhưng bài chưa có assert nên chưa chứng minh kết quả đúng), **FAIL**, **SKIP** (`store_sheet` chỉ để xem ảnh, `translate_ui` cần Internet, `face` cần `FACE_IMG`). Thoát mã 1 nếu có bài hỏng. Biến: `JOBS`, `TIMEOUT` (giây), `SKIP=a,b`, `JSON=` (ghi kết quả). CI `.github/workflows/test.yml` chạy lệnh này cho mọi pull request và mỗi lần đẩy vào `main`.

Kết quả lần chạy đầy đủ ngày 10/12/2026 dưới CSP (`CSP=1`, container Chromium + SwiftShader, 72 bài): 67 đạt (37 có assert, 30 chỉ kiểm lỗi), 0 hỏng, 5 bỏ qua (`store_sheet`, `translate_ui` / `vendor_ai` cần `ONLINE=1`, `face` / `face_local` cần ảnh chân dung). `ONLINE=1` riêng `vendor_ai`: 7/7 đạt (kể cả `DEMUCS=1`: tách giọng chạy hết mô hình thật).

Kết quả lần chạy đầy đủ cho 1.16.0 trên CI (Chromium + SwiftShader, 60 bài): 58 đạt (22 có assert, 36 chỉ kiểm lỗi), 0 hỏng, 2 bỏ qua (`store_sheet`, `translate_ui`); trong container không có ảnh chân dung nên `face` cũng bỏ qua. Lưu ý: `interp` từng hỏng ở mục D “khung xem trước không đen” trên CI vì chờ cố định 1,8 s trong khi khung video đầu chưa giải mã xong; nay chờ có giới hạn (tối đa ~10 s) mà không hạ ngưỡng, đạt cả khi chạy 4 bản song song. `ort_threads` (so tốc độ đa luồng, ngưỡng ≥ 25%) và `interp` đo thời gian nên hỏng chập chờn khi tranh CPU: `run_all.cjs` nay luôn chạy riêng hai bài này SAU các bài song song (khi `JOBS` > 1), không nới ngưỡng; `hdr` tự bỏ qua nếu ffmpeg trong máy không ghi được thẻ màu HDR vào WebM.

### Dưới CSP của bản Windows
```bash
CSP=1 NODE_PATH=$(npm root -g) node tests/run_all.cjs
```
`CSP=1` nạp `tests/csp_preload.cjs`: mọi trang trong bài thử nhận đúng header CSP lấy từ `src-tauri/tauri.conf.json`; vi phạm CSP in `CSPVIOLATION …` và bài đó tính là **FAIL**. CI luôn chạy kiểu này. Bài cần Internet (`translate_ui`, `vendor_ai`) chỉ chạy khi đặt `ONLINE=1`.

## Chạy một bài
```bash
npm i -g playwright          # Chromium + Playwright dùng sẵn trong môi trường cloud nếu có
NODE_PATH=$(npm root -g) node tests/browser/smoke.cjs     # mở app đầy đủ, báo lỗi console
```
Đặt `WEB=/đường/dẫn/web` nếu không chạy từ repo. Trên môi trường cloud Claude Code, Chromium và Playwright đã cài sẵn (`require('playwright')` chạy được).

| File | Kiểm tra |
|---|---|
| `media_undo.cjs` | Thư viện media và hoàn tác: Ctrl+Z không làm mất file vừa nhập, ảnh giữ thời lượng Infinity, clip lồng (hoàn tác bên trong rồi nhập) không mất media khi thoát / tự lưu, xoá media gỡ cả clip con trong clip lồng, hoàn tác “Xoá media”, `migrateProject` cho clip con, ghi IndexedDB thất bại → cảnh báo |
| `storage_gc.cjs` | Dọn bộ nhớ: lúc khởi động xoá file media / proxy / dạng sóng không dự án nào dùng, giữ file mà Ctrl+Z còn cần, không dọn khi có phiên khác đang mở (Web Locks), dòng dung lượng + nút Dọn trong Cài đặt chung |
| `autosave.cjs` | Tự lưu: danh sách dự án gần đây ghi tối đa 1 lần / 30 s và khi rời dự án, không đọc lại mọi dự án gần đây mỗi lần lưu |
| `mink_range.cjs` | Mở `.mink` theo khối (giả lập `__TAURI__`): đọc bằng `read_project_range` từng khối 32 MB, không gọi `read_project` đọc cả tệp |
| `fps_ntsc.cjs` | Tốc độ khung 23.976 / 29.97 / 59.94: chuẩn hoá, nhãn, MP4 xuất ra có timescale 30000, mỗi khung 1001, đúng số khung, khung khoá mỗi 60 khung |
| `big_project.cjs` | Dự án 2000 clip: đủ 120 bước hoàn tác và hoàn tác / làm lại đúng, timeline chỉ dựng vùng nhìn (cuộn tới đâu dựng tới đó, kéo khung chọn vẫn chạy), commit / touch nhanh, `.mink` ghi gọn mở lại đúng |
| `vendor_ai.cjs` | **Cần Internet** (`ONLINE=1`): Piper, Whisper, dịch, Demucs chạy bằng mã đóng gói sẵn; không có request `.js` nào ra ngoài; WASM sai SHA-256 bị từ chối. `DEMUCS=1` chạy cả mô hình Demucs 180 MB (~25 s đa luồng) |
| `timeline_ux.cjs`, `timeline_ux2.cjs` | Timeline kiểu CapCut: chuyển cảnh ở điểm nối (thêm / kéo mép / Delete / thả gần điểm nối / hoàn tác / thu phóng / hình pha trộn thật), menu chuột phải, thẻ hiệu ứng, hộp chọn co dãn tự do, chọn nhiều (tô vùng, Shift, Ctrl+A, thư viện media), nút ‹ của thanh tab |
| `ai_gpu.cjs` | AI WebGPU: bỏ qua GPU phần mềm, ép GPU khớp CPU, GPU lỗi giữa chừng → CPU, không có WebGPU → CPU, GPU quá chậm → CPU (không đo được tốc độ GPU thật) |
| `ort_threads.cjs` | AI đa luồng: `tauri.conf.json` có COOP + COEP; có header → cô lập chéo nguồn, > 1 luồng, suy luận đúng, nhanh hơn rõ; không header → 1 luồng vẫn chạy |
| `themes.cjs` | Mọi chủ đề giao diện: áp được, tương phản chữ / chữ mờ / chữ trên nút đạt ngưỡng WCAG, không lỗi trang (`SHOTS=thư-mục` lưu ảnh) |
| `scopes.cjs`, `colormatch.cjs` | Waveform / vectorscope (nhấp đổi kiểu); khớp màu 2 clip |
| `smoke.cjs` | App đầy đủ khởi động không lỗi, hộp thoại Mẫu, tab Nhãn dán / Văn bản |
| `curves_test.cjs`, `curve_ui.cjs` | Đường cong màu (shader) và trình chỉnh kéo điểm |
| `hsl_test.cjs`, `color_ui.cjs` | Cân bằng màu 3 vùng + HSL theo dải (shader, giá trị điểm ảnh) và giao diện Inspector |
| `nest_test.cjs`, `nest_ops.cjs`, `nest_export.cjs` | Clip lồng nhau: dựng khớp từng điểm ảnh, tạo / mở / hoàn tác, xuất WebM (đường WebCodecs) |
| `audio_export.cjs` | Xuất âm thanh riêng (Opus / AAC nếu có) |
| `textedit.cjs` | Chỉnh video bằng văn bản: cắt đoạn theo dòng phụ đề, dồn lại, marker, hoàn tác |
| `nodegrade.cjs`, `nodegrade_ui.cjs` | Chỉnh màu theo node: shader (nối tiếp / song song / node trộn / qualifier) khớp từng điểm ảnh, FBO cấp phát = trả lại, và giao diện sơ đồ node trong Inspector |
| `audiosync.cjs` | Tự đồng bộ theo âm thanh (GCC-PHAT): độ lệch đo được khớp độ lệch đã gài, bỏ qua kết quả kém tin cậy, hoàn tác / làm lại |
| `multicam.cjs` | Dựng đa camera với 3 video WebM thật (do ffmpeg tạo, có tiếng): cắt theo phím số, nguồn tiếng, áp dụng / sửa lại / huỷ |
| `hdr.cjs` | HDR → SDR: video VP9 10-bit PQ / HLG thật (ffmpeg): mốc chuẩn PQ / HLG, bộ chuyển GPU khớp công thức tham chiếu ≤ 3/255, nhận diện khi nhập, xem trước, xuất file, mục Inspector |
| `upscale_ai.cjs` | AI tăng độ phân giải ×2 chạy mô hình THẬT (Swin2SR + onnxruntime-web): PSNR tốt hơn hai tuyến, đường nối giữa ô, alpha, clip ảnh / video (giữ tiếng), huỷ. ~1 phút |
| `inpaint_ai.cjs` | AI xoá vật thể chạy MI-GAN THẬT: vùng mặt nạ đúng hình học (xoay, elip, vẽ tay, crop, bám vật), vật biến mất ở mọi khung video, ngoài vùng không đổi, huỷ. ~1 phút |
| `ai_ui.cjs` | Mục “AI tăng độ phân giải” / “AI xoá vật thể” trong Inspector: điều kiện hiện, ước tính, tiến độ, huỷ, hoàn tác |
| `jello.cjs`, `tracker_adv.cjs` | Bù rung thạch theo hàng; bám mặt nạ và bám phối cảnh |
| `nest_edit.cjs` | Sửa trực tiếp bên trong clip lồng: timeline bên trong, hoàn tác riêng, thoát = một bước hoàn tác |
| `maskbezier.cjs` | Mặt nạ vẽ tay: tay cầm Bezier riêng từng điểm + keyframe điểm |
| `capcut_keys2.cjs` | Phím tắt / thao tác CapCut bổ sung (A / B, P, ~, …) |
| `ffmpeg_pro.cjs` | Xuất ProRes / DNxHD / DNxHR / 10-bit: vỏ Tauri giả lập trong trang, lệnh `ffmpeg_*` chạy FFmpeg + ffprobe THẬT (cần cài trong PATH, không có thì SKIP); đủ 13 định dạng (kể cả ProRes 4444 + alpha: kiểm kênh alpha và màu “thẳng”), DNxHD 1080, huỷ không để file tạm, hộp thoại Xuất, chưa có FFmpeg, bản web |
| `translate_ui.cjs` | Dịch phụ đề Việt → Anh bằng OPUS-MT thật (cần Internet lần đầu để tải mô hình) |
| `gif_anim.cjs` | GIF động: đúng khung theo thời gian, lặp lại |
| `shapes.cjs` | 15 hình vector dựng đúng |
| `tpl.cjs` | Mẫu dự án: lưu → tạo → xoá |
| `store_compile.cjs` | Nạp mọi gói trong Kho, biên dịch từng shader hiệu ứng / chuyển cảnh (1.9: ~1000 + ~330), báo lỗi / ảnh không đổi / ảnh đen, in tóm tắt cuối (`SELFCHECK=1`: tự thử bằng shader hỏng) |
| `store_sheet.cjs` | Dựng bảng ảnh xem trước (contact sheet) của một số hiệu ứng / chuyển cảnh trong gói để xem bằng mắt |
| `catalog_big.cjs` | Tab hiệu ứng / chuyển cảnh / bộ lọc với ~1100 ô: thời gian mở, đếm ô, tìm kiếm, ảnh nhỏ tải lười, người dùng cũ được bật gói mới đúng một lần |
| `family_ui.cjs` | Gộp biến thể theo họ: một ô + nút ▾ +N, mở / thu gọn, tìm kiếm hiện phẳng, nhóm “Phổ biến” không gộp, chụp ảnh màn hình (`SHOT=`) |
| `dragfx.cjs` | Ảnh thu nhỏ thật + kéo thả hiệu ứng / chuyển cảnh / bộ lọc / chữ / hoạt ảnh chữ / hiệu ứng chữ / hoạt ảnh clip lên clip, chỗ trống timeline, khung xem trước |
| `templates.cjs` | Trang chủ hiện 8 mẫu dựng sẵn có ảnh động; bấm từng mẫu → đúng khung hình, đủ track / chữ / hiệu ứng / nền, khung dựng không trống |
| `overlays.cjs` | Nhập ảnh + webm phủ, nhấp / kéo thả lên timeline → lớp trên cùng, blend Screen, tắt tiếng; còn sau khi tải lại |
| `capcut_ops.cjs` | Q / W cắt trái / phải đầu phát (dồn khít), Ctrl+C + Ctrl+Alt+V dán thuộc tính, skimming không đổi đầu phát thật |
| `reframe.cjs` | Ổn định hình (ảnh tổng hợp: rung dọc 2,7 → 0,02 px; webm thật: keyframe + phóng + gỡ) và đổi khung 9:16 theo chủ thể chuyển động |
| `prefs.cjs` | Cài đặt chung: đổi giá trị → thời lượng ảnh, tỉ lệ dự án mới, hít dính, chất lượng; còn sau khi tải lại |
| `audiofile.cjs` | Công cụ file âm thanh: gộp 2 file (nối thẳng / khoảng lặng / chồng mờ) → MP3 / WAV, chia (mỗi N giây, mốc, N phần) → .zip, chia tại khoảng lặng, thêm vào timeline, nút “Chỉ MP3” ở hộp thoại xuất; giải mã lại MP3 bằng Chromium (ảnh `SHOT=`) |
| `joincut.cjs` | Cắt – nối: tách rồi nối lại (Ctrl+J, keyframe khôi phục đúng), từ chối nối khi không liền mạch, dồn khoảng trống, cắt In–Out trên video + nhạc (kèm hoàn tác), fade chỗ nối, nối media chưa dùng, menu Cắt/nối + phím tắt (ảnh chụp `SHOT=`) |
| `transport.cjs` | Nút Dừng (về chỗ bắt đầu phát → bấm lần nữa về đầu), `Shift+K`, nút nổi ⇤ Về đầu hiện khi cuộn xa / ẩn khi gần đầu |
| `face.cjs` | Khuôn mặt AI (cần Internet lần đầu, `FACE_IMG=` ảnh chân dung): nhận diện, căn chỉnh ảnh xoay ±90° và video mặt di chuyển (đo lại sau khi dựng), khử mắt đỏ (đo tỉ lệ đỏ trước / sau), chỉnh dáng mặt (đo bề rộng hàm / độ mở mắt), làm đẹp tự động, nút trong Inspector. Trong sandbox Chromium cần `HTTPS_PROXY` (script tự đặt) |
| `autocolor.cjs` | 3 hiệu ứng “Làm đẹp” biên dịch + đổi hình; `suggestAdjust` sửa ảnh tối / ngả xanh |
| `lutlib.cjs` | Thư viện “LUT của tôi”: nhập nhiều .cube (kể cả 65³), ảnh xem trước, nhấp / thả để áp, còn sau tải lại, xoá |
| `tour.cjs` | Hướng dẫn nhanh: 9 bước, thẻ luôn nằm trong màn hình, phím → ← Esc, ghi nhớ đã xem |
| `kho.cjs` | Kho tài nguyên: nhập .zip có thư mục (xếp nhóm), bỏ file trùng, nghe thử, nhấp / thả lên timeline, LUT vào “LUT của tôi”, còn sau khi tải lại |
| `keys.cjs` | Bảng phím CapCut: Ctrl+B / Ctrl+Shift+B / Ctrl+X / V / Ctrl+L / ↑↓ / Shift+X / Alt+X / mốc / Ctrl+D / S / Alt+G, bộ phím cũ ↔ CapCut |
| `favs.cjs` | ★ Yêu thích + 🕘 Gần đây trong tab Hiệu ứng, còn sau khi tải lại |
| `mobile.cjs` | Điện thoại 390×800 cảm ứng: không tràn ngang, thanh dưới, bảng trượt lên / đóng, nút Thêm; máy tính không đổi |
| `textedit_words.cjs` | Chỉnh theo từng từ: bấm từ → cắt đúng đoạn, dòng tách thành mảnh đúng chữ, tách clip phụ đề chia chữ theo từ |
| `face_local.cjs` | MediaPipe đóng gói sẵn, chạy OFFLINE (chặn mọi yêu cầu ngoài localhost): nạp từ `web/vendor/` (nguồn “local”), nhận mặt trong ảnh chân dung (cần `FACE_IMG`), đổi khung theo mặt bằng bộ Landmarker |
| `tracker.cjs` | Tracking: chọn điểm neo, xoay / phóng to từ hai điểm (đo độ lệch), tích hợp trên clip thật |
| `rollingshutter.cjs` | Bù rolling-shutter: hiệu ứng `rsfix` méo đúng chiều / độ lớn, keyframe từ chuyển động cảnh |
| `interp.cjs` | Nội suy khung (slow-motion): vị trí vật ở khung giữa, phát hiện cảnh cắt, xuất; `SHOT=` lưu ảnh ghép |
| `reframe_rot.cjs` | Bù xoay (đo 0,5° / 1,5° / −2°, rung xoay giảm), webm thật có xoay + keyframe rotation, đổi khung theo khuôn mặt bằng FaceDetector giả lập |
| `anim_all.cjs` | Mọi ô (hiệu ứng, chuyển cảnh, bộ lọc, chữ, hoạt ảnh) là ảnh động; bấm “Tải tất cả” trong Kho, kiểm tra bộ nhớ đệm `th:*` và tải lại hiện ngay |
| `slide.cjs` | Slide (Alt+Shift+kéo thân) bằng chuột thật |
| `maskcurve.cjs` | Mặt nạ vẽ tay: cạnh cong so với cạnh thẳng |

## Demucs (Python tham chiếu + Node)
`tests/demucs/core_test.mjs` so bản JS (STFT/iSTFT + ghép đoạn) với bản Python tham chiếu. Cần dựng tài nguyên riêng (không đưa vào repo vì nặng):
1. Tải `htdemucs_embedded.onnx` từ HF `timcsy/demucs-web-onnx` vào `$DEMUCS_DIR/models/`.
2. Dùng `demucs_proto.py` (cần `onnxruntime`, `numpy`, `ffmpeg`) để sinh `ref_in.f32` / `ref_vocals.f32` từ một đoạn nhạc ngắn (đủ 343 980 mẫu stereo) rồi chạy `DEMUCS_DIR=... node tests/demucs/core_test.mjs` (cần `onnxruntime-node`).
Kết quả đã đo: sai khác JS vs Python −27,5 dB, tái tạo (giọng + còn lại so với bản trộn) −33 dB, 4 nguồn cộng lại −33 dB.


Ghi chú: các kịch bản mở `?nohome=1` để bỏ qua Trang chủ lúc khởi động.
