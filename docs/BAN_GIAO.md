# Bàn giao cho phiên làm việc tiếp theo

Tài liệu này dành cho người (hoặc phiên Claude) tiếp tục dự án trên tài khoản khác, khi phiên cũ đã bị xoá. **Đọc file này trước, rồi `docs/BANG_DOI_CHIEU.md` (bảng so sánh tính năng và những gì còn thiếu).**

## Trạng thái
- Phiên bản hiện tại: **1.14.0** (khớp `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `package-lock.json`; khi nâng phiên bản nhớ sửa đủ 5 file này và tên bộ cài trong README). Nhật ký trong `CHANGELOG.md`.
- **Nhánh chính và nhánh mặc định là `main`** (chủ repo đã đổi nhánh mặc định và xoá các nhánh `ccr-*` cũ; `pages.yml` chạy mỗi lần đẩy lên `main`). Phiên mới tạo nhánh riêng từ `origin/main`, gộp vào `main` khi CI xanh.
- Đợt 1, 2, 3 của lộ trình (`docs/BANG_DOI_CHIEU.md`, mục “Đề xuất lộ trình”) đã xong phần chính. Những gì chưa làm xem mục “Việc còn lại” dưới đây.

## Kiến trúc nhanh (thư mục `web/`)
Ứng dụng ES module thuần, không bundler. `src-tauri/` chỉ là vỏ Tauri 2 bọc `web/` cho Windows (CI: `.github/workflows/windows.yml` build bộ cài, `pages.yml` đưa bản web lên GitHub Pages).

| Phần | File chính |
|---|---|
| Mô hình dữ liệu, dự án, clip, `engineProject` (mở rộng clip lồng thành track ảo cho engine) | `js/core/model.js`, `js/core/store.js` (commit / undo / bus) |
| Thao tác (tách, xoá, gom / mở clip lồng, …) | `js/core/actions.js` |
| Dựng hình WebGL2 (lớp, hiệu ứng, chuyển cảnh, màu, mặt nạ, clip lồng qua FBO) | `js/render/compositor.js`, `shaders.js`, `gl.js` |
| Phát, trộn âm thanh, xuất | `js/engine/playback.js`, `audiofx.js`, `exporter.js`, `exportqueue.js` |
| Media, ảnh động, proxy | `js/media/library.js`, `proxy.js`, `decoder.js` |
| Công cụ AI / pro | `js/tools/` — `transcribe.js` + `whisper-worker.js` (Whisper), `demucs*.js` (tách nguồn), `translate*.js` (dịch), `textedit.js`, `templates.js`, `pro.js`, `denoise.js`, `tracker.js` |
| Ô hiệu ứng có ảnh thu nhỏ + kéo thả (MIME `application/x-mink-fx`, payload `{kind,id,name}`) | `js/ui/thumbtile.js` (ô + `makeDraggable` + `dragState`), `hoverpreview.js` (`thumbURL`, hàng đợi dựng ảnh), `dropfx.js` (`applyDrop`), vùng thả: `timeline.js` `bindFxDrop`, `preview.js` (khung xem trước). Lưu ý: handler thả media của từng hàng phải bỏ qua kéo hiệu ứng (`isFxDrag`) |
| Kho hiệu ứng, mẫu dựng sẵn, lớp phủ, trang chủ | `web/store/` (gói JSON sinh bởi `tools/store/*.py`, đừng sửa tay), `js/store/store.js` (nạp / bật / nhập gói), `js/store/overlays.js` (video phủ của người dùng), `js/ui/storeui.js` (hộp thoại + “Tải tất cả”), `js/tools/builtin_templates.js` + `js/ui/tplcards.js` (mẫu dựng sẵn + thẻ xem trước), `js/ui/home.js` (trang chủ), `js/core/emojis.js`. Chi tiết: `docs/KHO_HIEU_UNG.md` |
| Giao diện | `js/ui/` — `inspector.js` (bảng phải, theo tab), `timeline.js`, `panels.js` (bảng trái), `dialogs.js`, `controls.js` |

Quy ước cần nhớ:
- **Sửa dự án phải qua `commit('nhãn')`** (hoàn tác / lưu / bump revision) hoặc `touch()` cho thay đổi tạm khi đang kéo. Quên là cache `engineProject` (khoá theo `bumpProjectRev`) giữ dữ liệu cũ.
- **Clip lồng nhau**: người dùng thấy 1 clip `type:'compound'` với `inner.tracks`; engine luôn dùng `engineProject(project)` (track ảo `engineOnly`, giờ tuyệt đối, `win`, `gainMul`, `cfade`). Mọi chỗ duyệt clip để phát / xuất phải đi qua nó; `projectDuration` bỏ qua track `engineOnly`.
- **GL**: `UNPACK_FLIP_Y` + alpha nhân sẵn, nên không lật thêm ở shader.
- Chuỗi giao diện bằng **tiếng Việt**; giữ giọng văn hiện có.
- Mô hình AI tải từ CDN / Hugging Face lúc dùng (transformers.js 3.8.1 từ jsdelivr, onnxruntime-web 1.18.0), lưu cache trình duyệt; không đóng gói vào bộ cài.

## Kiểm thử
Xem `tests/README.md`. Kịch bản chạy Chromium không giao diện, in JSON; so tay với kỳ vọng. Nhớ `.mjs` phải trả MIME `text/javascript` khi tự phục vụ file, và phải dùng `http://localhost` (secure context) để WebCodecs hoạt động — nếu không, xuất sẽ lặng lẽ rơi về MediaRecorder và test cho kết quả sai.

## Lượt kiểm cuối (bàn giao 08/12/2026, commit `ca059b1`)
- CI trên `main`: `Build Windows app` và `deploy` (Pages) đều xanh.
- Chạy lại `smoke`, `joincut` (15/15), `audiofile` (13/13), `transport`, `keys`: đạt, 0 lỗi trang.
- Ưu tiên tiếp theo: (1) ~~thêm `LICENSE` + `THIRD_PARTY_NOTICES`~~ — đã có: `LICENSE` là "All rights reserved" (chủ dự án chọn), `THIRD_PARTY_NOTICES.md` liệt kê thành phần bên thứ ba; còn phải xử lý mục “Cần xác minh” trong file đó (espeak-ng GPL-3.0 trong `piper_phonemize.js`, giấy phép từng giọng Piper) trước khi phân phối rộng; (2) cài bộ Windows từ CI và đo trên GPU thật; (3) tự đồng bộ âm thanh / đa camera.

## Chưa được kiểm chứng (rủi ro thật)
Toàn bộ kiểm thử mới chạy trong Chromium cloud (SwiftShader), **chưa trên Windows / WebView2 / GPU thật**:
1. Hiệu năng dự án dài nhiều lớp 4K — rủi ro lớn nhất của kiến trúc web.
2. Bộ mã hoá AAC (Chromium thử nghiệm không có; mới thử đường rơi về Opus).
3. Demucs trên nhạc thật (mới thử đoạn tổng hợp và một đoạn giọng; tốc độ ~2× thời gian thực, WASM đơn luồng, mô hình từ repo HF của bên thứ ba `timcsy/demucs-web-onnx`).
4. Phát lại **video** nằm trong clip lồng (ảnh dựng và xuất đã khớp; đường phát preview chưa thử với video thật).
5. Nghe thử bằng tai: vang, nén, tách giọng.
6. Cài bộ Windows từ CI và chạy thật.
7. Ảnh động mọi ô + “Tải tất cả” + mẫu dựng sẵn + lớp phủ (1.4.0–1.6.0) mới kiểm bằng Chromium/SwiftShader (`anim_all.cjs`); tốc độ dựng trên GPU thật / WebView2 chưa đo. Chế độ tiết kiệm (eco) tắt hoạt hình CSS của ô.
7j. Phiên bản 1.14.0 (chốt phiên): công cụ file âm thanh (`web/js/tools/audiofile.js`: `concatAudio` dùng OfflineAudioContext để quy về 44,1 kHz stereo + crossfade, `splitPlan` (every/count/points/silence, dùng `detectSpeech`), `sliceAudio`, `encodeMp3` (lamejs), `encodeAs`; hộp thoại `web/js/ui/audiotool.js`, mở từ menu Cắt/nối), nút “Chỉ MP3” trong `dialogs.js`, `FILE_TYPES.mp3` trong `native.js`, `web/vendor/lamejs/` (LGPL-3.0, giữ nguyên bản). Kiểm: `audiofile.cjs` (giải mã MP3 bằng Chromium). CHƯA thử: file mp3 / video thật dài, máy yếu (MP3 mã hoá bằng JS khá chậm), thẻ ID3. `docs/SO_SANH.md` = bài so sánh; `BANG_DOI_CHIEU.md` đã được rà lại các dòng lỗi thời (lần sau nhớ kiểm cột MinkProCut so với mã trước khi tin vào bảng). Việc nên làm tiếp: đo trên Windows GPU thật, tự đồng bộ âm thanh + đa camera, `LICENSE` + `THIRD_PARTY_NOTICES` (kho công khai nhưng chưa có giấy phép).
7i. Phiên bản 1.13.0 (chốt phiên): cắt – nối (`web/js/core/joincut.js`: `joinSelection`, `closeGaps`, `removeRange`, `smoothAudioJoins`, `appendUnusedMedia`; menu `web/js/ui/cutmenu.js` + nút `#tCutMenu`; phím `Ctrl+J`, `Ctrl+Shift+J`, `Ctrl+Shift+X` trong `shortcuts.js` + bảng `RUN` ở `main.js`). Nối chỉ khi `whyNotJoin()` trả rỗng (cùng media, liền thời gian ≤ 0,05 s, liền vị trí nguồn, cùng `look()` = mọi thông số trừ mốc thời gian / keyframe / fade); `joinKeys` bỏ điểm keyframe giữa do lần tách tạo ra khi nó nằm đúng trên đường cong gốc. Gom biến thể: `catalog.js` (`dotColor`, chấm màu `.famdots/.cdot`, accordion, tìm kiếm gộp họ, tuỳ chọn `apply`), `inspector.js` (`variantPicker`, `familyRoots`), `panels.js` (`applyTransition`). Kiểm: `joincut.cjs`, `family_ui.cjs`; chỉ chạy bằng Chromium/SwiftShader với media giả lập (clip dựng bằng mã, không phải file thật) — CHƯA thử kéo thả thật trên máy Windows với video dài / nhiều track. Tự cắt khoảng lặng đã có từ trước (Inspector, `removeSilence` trong `pro.js`). Chưa có: nối hai file khác nhau thành MỘT clip trên timeline (dùng Clip ghép hoặc công cụ file âm thanh 1.14.0).
7h. Phiên bản 1.12.0 (chốt phiên): chỉnh dáng mặt (`bigeyes`, `faceslim` trong `fxlib.js`; `reshapeFace` trong `facetools.js`; điểm mốc cằm / hàm / độ mở mắt thêm ở `face.js`), hiệu ứng dựng sẵn tối đa 6 tham số (`p0..p5` trong `shaders.js`), gói `trending` (`tools/store/fx_d6.py`: 12 họ hiệu ứng + 9 họ chuyển cảnh mới). Tổng đo trên trang đã deploy: 2206 hiệu ứng / 606 chuyển cảnh trong ứng dụng (gồm cả loại dựng sẵn; riêng phần Kho: 2117 / 471 / 360 bộ lọc) (đa số là biến thể — họ shader thật sự khác nhau chỉ ~170 hiệu ứng, ~55 chuyển cảnh tự viết + 120 chuyển cảnh gl-transitions). Chỉnh dáng mặt là warp đơn giản quanh điểm mốc (không liquify theo lưới mặt). **Quy tắc viết shader:** tên tham số không được trùng hàm GLSL (`mix`, `length`, `noise`, `step`…) vì bị `#define` thành `pN` — lỗi biên dịch bị bảng ảnh che (hiệu ứng hiện như chưa áp), nên luôn chạy `store_compile.cjs`. Kiểm lượt cuối: **39/39** bài `tests/browser/*.cjs` (trừ `store_sheet`, chỉ để xem ảnh) đạt, 0 lỗi trang; CI Windows + Pages xanh; chạy trên chính trang đã deploy (mô hình khuôn mặt + xoá phông tải từ CDN, nhận diện mặt, ra mặt nạ người). Chưa thử trên Windows / điện thoại / GPU thật.
7g. Phiên bản 1.11.0: nút Dừng / Về đầu (`playback.js` `stop()`, `main.js`), 120 chuyển cảnh gl-transitions (`tools/store/gl_d.py`, thô trong `tools/store/gl/`, tên tác giả ở `docs/CREDITS_GL_TRANSITIONS.md`), Khuôn mặt AI (`web/js/tools/face.js` nạp MediaPipe Face Landmarker; `facetools.js` làm đẹp / khử mắt đỏ / căn chỉnh; mục “Khuôn mặt AI” trong `inspector.js`; 3 hiệu ứng `skinwhite`, `redeye`, `redeye_pt` trong `fxlib.js`). **Lỗi cũ đã sửa:** `segment.js` dùng `tasks-vision@0.10.22` không có trên jsDelivr (nay `0.10.21`; phiên bản CDN phải kiểm bằng `curl` trước khi đổi). Chỉ kiểm bằng Chromium/SwiftShader với ảnh chân dung công cộng + video tổng hợp; CHƯA thử video quay thật, mặt nhỏ / nhiều mặt / đeo kính râm, Windows / điện thoại thật; hiệu ứng trắng da dùng mặt nạ màu da (ảnh hưởng cả tay, cổ). Chromium trong sandbox muốn ra mạng cần `proxy: HTTPS_PROXY` + `ignoreHTTPSErrors`.
7f. Phiên bản 1.10.0: biến thể cùng họ gộp thành một ô (`catalog.js` + `fam` trong `store.js`); gói `creative` 33 họ hiệu ứng khác nhau thật sự (`fx_d5.py`). Chỉ kiểm bằng Chromium/SwiftShader; nhìn ảnh mẫu từng họ (đã chỉnh kính nhìn đêm, giọt nước); chưa thử trên GPU / điện thoại thật. Bố cục gộp chưa thử bằng cảm ứng trên điện thoại.
7e. Phiên bản 1.9.0 + 1.9.1 (Kho ~2075 hiệu ứng (1.9.1 thêm `tools/store/fx_d4.py`: 3 gói lookfx / lensfx / layoutfx) / ~469 chuyển cảnh / ~390 bộ lọc): phần lớn là biến thể tham số (`use` + `def`) của 86 họ hiệu ứng và 25 họ chuyển cảnh tự viết; không chép tài nguyên CapCut. Tất cả sinh bằng `python3 tools/store/build_packs.py` từ `tools/store/{fxd_lib,fx_d1,fx_d2,fx_d3,tr_d,flt_d}.py` (không sửa tay `web/store/packs/*.json`). Kiểm: biên dịch toàn bộ bằng Chromium/SwiftShader (`store_compile.cjs`) + xem bảng ảnh mẫu từng họ + `catalog_big.cjs`. CHƯA thử: GPU thật, Windows thật, điện thoại thật (độ mượt khi dựng nhiều hiệu ứng cùng lúc, “Tải tất cả” với ~1100 ô trên máy yếu); từng biến thể chưa được xem bằng mắt hết — chỉ lấy mẫu mỗi họ; một vài hiệu ứng nhấp nháy theo thời gian (flashzoom hơi chói). Người dùng cũ: gói mới tự bật một lần (`store:seen`), gói đã tắt vẫn tắt.
7d. Phiên bản 1.8.0 (phím CapCut, Kho tài nguyên, điện thoại, theo từng từ, bù xoay): chỉ kiểm bằng Chromium/SwiftShader. CHƯA thử: giao diện điện thoại trên máy thật (cảm ứng kéo clip, bàn phím ảo, thanh địa chỉ co giãn); phím `Ctrl+N` / `Ctrl+R` bị trình duyệt chiếm ở bản web; bù xoay trên video quay thật (rolling-shutter); `FaceDetector` chỉ thử bằng bản giả lập — trên máy thật thường KHÔNG có (cần cờ trình duyệt) nên đổi khung sẽ rơi về chuyển động / vùng nổi bật; chỉnh theo từng từ chưa thử với Whisper thật (mốc từ do Whisper sinh có thể lệch ~0,1–0,3 s). Kho tài nguyên: nội dung trong hai thư mục Drive của bên thứ ba KHÔNG nằm trong repo; một số file trông như lấy từ kho trả phí / YouTube nên bản quyền chưa rõ — dùng luyện tập, kiểm tra trước khi đăng công khai hay kiếm tiền.
7c. Phiên bản 1.7.0 (Ổn định hình, Tự động đổi khung, Cài đặt chung, chọn dòng thừa): lõi ổn định đo chính xác trên ảnh tổng hợp (rung dọc 2,7 → 0,02 px) và chạy được trên webm quay từ canvas, nhưng CHƯA thử trên video quay thật bằng điện thoại / máy ảnh (rolling-shutter, xoay, chủ thể lớn che nền sẽ làm kém đi). Đổi khung theo chuyển động + vùng nổi bật, không nhận diện mặt/người.
7b. Phiên bản 1.6.0 (Q/W, dán thuộc tính, skimming, Làm đẹp, Tự động chỉnh màu, LUT của tôi, Hướng dẫn nhanh): chỉ kiểm bằng Chromium/SwiftShader (`capcut_ops`, `autocolor`, `lutlib`, `tour`); chất lượng làm mịn da / hệ số tự chỉnh màu chưa xem trên video người thật — cần chỉnh theo mắt. Tài liệu / LUT / video luyện tập trong thư mục Drive của khoá CapCut KHÔNG được chép vào repo (bản quyền bên thứ ba); người dùng tự nhập bằng “LUT của tôi” và “Video phủ của tôi”.
8. Giao diện 1.3.0 (ảnh thu nhỏ, kéo thả) mới thử bằng Chromium + chuột/DragEvent giả lập (`tests/browser/dragfx.cjs`); chưa thử kéo thật bằng tay trong WebView2. Lỗi “cắt nút Xuất video khi toàn màn hình” chưa tái hiện được chính xác — đã sửa theo phân tích tràn thanh tiêu đề ở độ rộng 860–1920.

## Việc còn lại (đã cân nhắc, chưa làm)
Làm được bằng mã:
- Sửa trực tiếp bên trong clip lồng (hiện: mở ra → sửa → gom lại).
- Mặt nạ: tay cầm Bezier riêng từng điểm + keyframe điểm; Demucs đa luồng / WebGPU (cần COOP/COEP trong Tauri, chưa đổi).
- RGB parade, tracking xoay / phóng to, mô hình nhận diện mặt đóng gói sẵn (hiện chỉ dùng `FaceDetector` của trình duyệt nếu có), ổn định rolling-shutter, ô thay nội dung cho mẫu dự án.
- Phím CapCut còn thiếu: `A` / `B` (chế độ chọn / cắt), `P` (hút track chính), `~` (liên kết hình + tiếng), `Enter` / `Ctrl+Enter` trên phụ đề; thay clip (Replace).
- FFmpeg tải riêng cho ProRes / DNxHD / 10-bit.

Không làm / cần quyết định của chủ dự án:
- Kho nhạc / mẫu dựng sẵn (cần nội dung có bản quyền), đăng thẳng lên mạng xã hội (cần khoá API từng nền tảng), làm việc nhóm / đám mây (trái hướng offline).
- Làm mượt slow-motion, tăng độ phân giải / xoá vật thể bằng AI: nặng, chưa có mô hình chạy được trong trình duyệt đã kiểm chứng.

## Quy trình đề xuất cho phiên mới
1. `git fetch` rồi `git switch -c <nhánh-mới> origin/main` (hoặc làm thẳng trên `main` nếu chủ repo cho phép).
2. Chạy `tests/browser/smoke.cjs` để chắc nền tảng vẫn sạch.
3. Làm từng tính năng nhỏ, tự kiểm thử trong trình duyệt, cập nhật `docs/BANG_DOI_CHIEU.md` (số đếm đầu file + dòng tính năng) và `CHANGELOG.md`.
4. Đẩy nhánh, mở PR (nháp) vào `main`, chờ CI `Build Windows app` xanh rồi gộp.
