`piper_phonemize.js` là bản build Emscripten của piper-phonemize (espeak-ng),
lấy từ gói npm `@diffusionstudio/vits-web@1.0.3` (giấy phép MIT,
© Diffusion Studio). Tệp `.wasm` / `.data` tương ứng được tải lúc chạy từ
`@diffusionstudio/piper-wasm@1.0.0` trên jsDelivr và **chỉ được dùng khi khớp
mã SHA-256** ghi sẵn trong `web/js/core/verified.js` (lưu vào Cache của trình
duyệt sau lần đầu). Phần chạy mô hình dùng onnxruntime-web đóng gói ở
`web/vendor/onnx/`. Mô hình giọng nói Piper (rhasspy/piper-voices) được tải từ
Hugging Face khi người dùng tạo giọng lần đầu.
