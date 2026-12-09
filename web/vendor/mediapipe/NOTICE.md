# MediaPipe Tasks Vision 0.10.21 (đóng gói sẵn)

- `vision_bundle.mjs`, `wasm/vision_wasm_internal.{js,wasm}`: gói npm `@mediapipe/tasks-vision@0.10.21` (Google LLC), giấy phép **Apache License 2.0**
  (khai báo trong `package.json` của gói; gói không kèm file LICENSE riêng). Văn bản giấy phép: https://www.apache.org/licenses/LICENSE-2.0
  Giữ NGUYÊN BẢN, không sửa. Chỉ có bản WASM SIMD; máy không hỗ trợ SIMD sẽ tự rơi về CDN (xem `web/js/tools/mediapipe.js`).
- `face_landmarker.task` (Face Landmarker, float16): https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task
- `selfie_segmenter.tflite` (Selfie Segmenter, float16): https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite
  Hai mô hình do Google phát hành trong MediaPipe Model Zoo; điều khoản theo model card của từng mô hình (Apache-2.0 theo tài liệu MediaPipe, chưa đối chiếu lại từng model card).

Dùng cho: Khuôn mặt AI (`web/js/tools/face.js`), xoá phông (`web/js/render/segment.js`), đổi khung theo mặt (`web/js/tools/reframe.js`).
