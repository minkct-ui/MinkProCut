# Thông báo về thành phần bên thứ ba

MinkProCut dùng, đóng gói hoặc tải lúc chạy các thành phần dưới đây. Mỗi thành phần giữ giấy phép và bản quyền riêng của nó; file này chỉ liệt kê để tuân thủ yêu cầu ghi công. Giấy phép của chính MinkProCut (file `LICENSE`) **không** thay thế các giấy phép này.

Cột "Nơi" cho biết thành phần **nằm trong repo** (đi kèm bản cài) hay **tải lúc chạy** từ mạng (không nằm trong repo, lưu cache trình duyệt).

## 1. Đóng gói trong repo

| Thành phần | Nơi | Giấy phép | Ghi chú |
|---|---|---|---|
| **lamejs 1.2.1** (bản JS của bộ mã hoá MP3 LAME) | `web/vendor/lamejs/` | LGPL-3.0 | Giữ nguyên bản `lame.min.js`, nạp bằng thẻ `<script>` riêng để người dùng thay được bằng bản khác. Mã nguồn: gói npm `lamejs@1.2.1`. Toàn văn điều kiện: `web/vendor/lamejs/LICENSE` |
| **mp4-muxer** © 2023 Vanilagy | `web/vendor/mp4-muxer/` | MIT | |
| **webm-muxer** © 2022 Vanilagy | `web/vendor/webm-muxer/` | MIT | |
| **mp4box.js** © 2012 Telecom ParisTech / TSI / MM / GPAC, Cyril Concolato | `web/vendor/mp4box/` | BSD 3 điều khoản | |
| **web-noise-suppressor 0.4.2** © 2022 翠 / green (sapphi-red) | `web/vendor/noise-suppressor/` | MIT | Có vá cục bộ (gửi `"ready"` khi WASM nạp xong), xem `README.md` cùng thư mục. Gồm RNNoise (Xiph, BSD-3-Clause), GTCRN (Xiaobin-Rong, MIT, qua sapphi-red/gtcrn-wasm, MIT) và pffft (giấy phép FFTPACK/UCAR) |
| **piper-phonemize** (build Emscripten, gồm **espeak-ng**) từ gói `@diffusionstudio/vits-web@1.0.3` © Diffusion Studio | `web/vendor/piper/piper_phonemize.js` | MIT (gói); espeak-ng: **GPL-3.0** | Xem mục "Cần xác minh" bên dưới |
| **gl-transitions** (120 shader chuyển cảnh, nhiều tác giả) | `tools/store/gl/`, gói `web/store/packs/gltrans.json` | MIT (1 tệp BSD 2 điều khoản, 1 tệp BSD 3 điều khoản) | Giữ nguyên dòng `Author` / `License` trong tệp gốc. Danh sách tác giả từng shader: `docs/CREDITS_GL_TRANSITIONS.md` |
| **MediaPipe Tasks Vision 0.10.21** (Google): `vision_bundle.mjs` + `wasm/` | `web/vendor/mediapipe/` | Apache-2.0 | Nhận diện khuôn mặt, tách người khỏi nền; đóng gói từ 1.15.0 để chạy offline. Gói npm không kèm file LICENSE nên giấy phép lấy theo trường `license` của gói; ghi chú ở `NOTICE.md` cùng thư mục. Từ bản rà soát 2026-12 không còn đường quay về tải mã từ jsDelivr |
| Mô hình **Face Landmarker** (`face_landmarker.task`), **Selfie Segmenter** (`selfie_segmenter.tflite`) (Google) | `web/vendor/mediapipe/` | Apache-2.0 (theo model card của MediaPipe) | Khuôn mặt AI, tự đổi khung theo mặt, xoá phông; đóng gói từ 1.15.0. Nếu thiếu file, tải từ storage.googleapis.com/mediapipe-models |
| **onnxruntime-web 1.31.1** (Microsoft): `ort.webgpu.min.mjs`, `ort-wasm-simd-threaded.asyncify.{mjs,wasm}` (bản có WebGPU) | `web/vendor/onnx/` | MIT | Chạy mô hình ONNX (GPU nếu nhanh hơn, không thì CPU) cho AI tăng độ phân giải / xoá vật thể (đóng gói từ 1.16.0). Từ bản rà soát 2026-12 cũng dùng cho Demucs và giọng đọc Piper (trước đây là bản 1.18.0 tải từ CDN) |
| **transformers.js 3.8.1** (Hugging Face): `transformers.min.js`, `ort-wasm-simd-threaded.jsep.mjs` (gói kèm onnxruntime-web 1.22.0-dev, MIT) | `web/vendor/transformers/` | Apache-2.0 (`LICENSE` cùng thư mục) | Chạy Whisper (phụ đề) và OPUS-MT (dịch). Đóng gói phần JavaScript từ bản rà soát 2026-12; tệp WASM 21,6 MB tải lúc chạy (mục 3), có kiểm SHA-256 |
| Mô hình **Swin2SR lightweight ×2** (`swin2sr-lightweight-x2.onnx`, bản ONNX `Xenova/swin2SR-lightweight-x2-64` của `caidas/swin2SR-lightweight-x2-64`) | `web/vendor/models/` | Apache-2.0 (theo model card của `caidas/swin2SR-lightweight-x2-64`) | AI tăng độ phân giải ×2 (`tools/upscale.js`) |
| Mô hình **MI-GAN** (`migan.onnx`, bản chuyển ONNX từ `anyisalin/migan-onnx`; MI-GAN của Picsart AI Research, ICCV 2023) | `web/vendor/models/` | MI-GAN gốc: MIT. **Kho ONNX không khai báo giấy phép (xem mục 4.8)** | Xoá vật thể bằng AI (`tools/inpaint.js`) |
| **Phông chữ Google Fonts** (Anton, Baloo 2, Bangers, Barlow Condensed, Be Vietnam Pro, Chakra Petch, Cormorant Garamond, Dancing Script, Itim, Josefin Sans, Kanit, Lexend, Lobster, Mali, Montserrat, Nunito, Oswald, Pacifico, Patrick Hand, Pattaya, Playfair Display, Quicksand, Roboto, Saira Stencil One, Sriracha) | `web/fonts/` (chỉ bộ ký tự Latin + Tiếng Việt) | SIL OFL 1.1 (Roboto có thể là Apache-2.0 tuỳ bản) | Bản quyền thuộc từng tác giả phông, xem trang từng phông trên fonts.google.com |

## 2. Thư viện khi chạy bản cài Windows

| Thành phần | Giấy phép |
|---|---|
| **Tauri 2** và các plugin `dialog`, `fs`, `opener`, `single-instance`, `window-state` | MIT hoặc Apache-2.0 |
| `serde_json` và các crate Rust phụ thuộc (xem `src-tauri/Cargo.lock`) | chủ yếu MIT / Apache-2.0 |

## 3. Tải lúc chạy từ mạng (không nằm trong repo)

| Thành phần | Nguồn | Giấy phép | Dùng cho |
|---|---|---|---|
| `ort-wasm-simd-threaded.jsep.wasm` của **transformers.js 3.8.1** (WASM, không phải JavaScript) | jsDelivr — chỉ dùng khi khớp SHA-256 ghi trong `web/js/core/verified.js` | Apache-2.0 / MIT | Lõi chạy Whisper và OPUS-MT |
| **Whisper** tiny / base / small (OpenAI, bản `Xenova/whisper-*`) | Hugging Face | MIT | Phụ đề tự động |
| **OPUS-MT** (Helsinki-NLP, bản `Xenova/opus-mt-*`) | Hugging Face | CC-BY-4.0 | Dịch phụ đề |
| **Demucs** (Meta) — `htdemucs_embedded.onnx` từ `timcsy/demucs-web-onnx` | Hugging Face | MIT (Demucs); bản chuyển ONNX do bên thứ ba | Tách giọng / nhạc |
| `piper_phonemize.wasm` / `.data` của `@diffusionstudio/piper-wasm@1.0.0` (WASM + dữ liệu phiên âm espeak-ng) | jsDelivr — chỉ dùng khi khớp SHA-256 ghi trong `web/js/core/verified.js` | MIT (gói); espeak-ng: GPL-3.0 | Giọng đọc AI |
| **FFmpeg** (bản dựng Windows `ffmpeg-master-latest-win64-gpl` của FFmpeg-Builds / BtbN, kèm x264, x265) | GitHub Releases `FFmpeg-Builds/FFmpeg-Builds` — **chỉ khi người dùng bấm “Tải FFmpeg”** | **GPL-3.0** (bản dựng GPL; FFmpeg lõi LGPL-2.1+) | Xuất ProRes / DNxHD / 10-bit. KHÔNG nằm trong bộ cài, không liên kết vào chương trình: ứng dụng chạy `ffmpeg.exe` như tiến trình riêng, kiểm SHA-256 trước khi giải nén. Nếu phát hành bản cài có đóng gói sẵn FFmpeg thì phải tuân thủ GPL cho phần đó (kèm văn bản giấy phép và nguồn / đường dẫn nguồn). Cũng cần lưu ý bằng sáng chế: H.264 / HEVC (x264 / x265) và nhiều codec khác có thể cần giấy phép bằng sáng chế khi phân phối thương mại |
| **Giọng Piper tiếng Việt** (`vi_VN-vais1000-medium`, `vi_VN-25hours_single-low`, `vi_VN-vivos-x_low`) từ `diffusionstudio/piper-voices` | Hugging Face | **Mỗi giọng một giấy phép riêng** — xem model card | Giọng đọc AI |

## 4. Cần xác minh trước khi phân phối rộng hoặc thương mại

> **⚠️ Nếu định thương mại hoá, mục 1 và 2 dưới đây là hai vấn đề QUAN TRỌNG NHẤT và đang để ngỏ (giữ tạm vì giọng đọc tiếng Việt là chức năng quan trọng).**

Các điểm dưới đây tôi **chưa kiểm được từ nguồn gốc** trong phiên này; hãy đối chiếu trước khi đăng công khai hoặc kiếm tiền.

1. **espeak-ng (GPL-3.0) bên trong `piper_phonemize.js`.** Gói npm ghi MIT nhưng bản build Emscripten nhúng espeak-ng. Nếu cần chắc chắn về nghĩa vụ GPL khi phân phối bộ cài, hãy xin ý kiến người am hiểu giấy phép hoặc chuyển phần này sang tải lúc chạy thay vì đóng gói.
2. **Giấy phép từng giọng Piper tiếng Việt.** Dữ liệu huấn luyện của VIVOS / VAIS1000 / 25hours có điều kiện riêng (có loại chỉ cho phép phi thương mại hoặc yêu cầu chia sẻ tương tự). Đọc model card trên Hugging Face trước khi dùng giọng cho video thương mại.
3. **Roboto**: phiên bản cũ Apache-2.0, bản mới OFL-1.1. Kiểm tra bản đang đóng gói.
4. **Mô hình Demucs ONNX của `timcsy`**: là bản chuyển đổi của bên thứ ba; xác nhận giấy phép trong repo Hugging Face của họ.
5. **Kho tài nguyên người dùng tự nhập** (nhạc, video, LUT, ảnh) không thuộc repo; người dùng chịu trách nhiệm bản quyền nội dung của mình.
6. **FFmpeg tải theo yêu cầu (GPL-3.0):** hiện không nằm trong bộ cài nên không ràng buộc giấy phép của ứng dụng, nhưng nếu về sau đóng gói kèm, hoặc nếu bạn thương mại hoá phần xuất H.264 / HEVC, hãy xin ý kiến về GPL và bằng sáng chế codec. ProRes là tên / định dạng của Apple: ghi mã bằng `prores_ks` là bản dựng lại không chính thức, một số bên phân phối coi đó là vùng cần thận trọng khi bán sản phẩm.
7. **Tệp tải lúc chạy** (WASM của transformers.js và piper-wasm) bị cố định phiên bản và mã SHA-256 trong `web/js/core/verified.js`; đổi phiên bản thì cập nhật mã SHA-256 và kiểm lại giấy phép. Không còn mã JavaScript nào được tải từ CDN.
8. **Mô hình MI-GAN ONNX (`anyisalin/migan-onnx`, 28 MB) đóng gói sẵn:** kho Hugging Face của bản chuyển đổi này **không ghi giấy phép**; mã MI-GAN gốc là MIT nhưng trọng số được huấn luyện trên tập ảnh Places2 / FFHQ có điều khoản dữ liệu riêng (chưa đối chiếu). Nếu thương mại hoá tính năng “AI xoá vật thể”, hãy kiểm lại hoặc thay bằng mô hình có giấy phép rõ ràng. **Swin2SR** (Apache-2.0) cũng huấn luyện trên tập ảnh công khai — chưa đối chiếu điều khoản dữ liệu.

## 5. Nội dung do MinkProCut tự tạo

Hiệu ứng, bộ lọc, chuyển cảnh tự viết trong `tools/store/` và `web/store/`, linh vật `web/assets/mascot/`, biểu tượng ứng dụng: thuộc chủ dự án, theo giấy phép của `LICENSE`. Dự án **không** chép tài nguyên của CapCut hay phần mềm thương mại khác.
