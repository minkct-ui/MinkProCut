# transformers.js 3.8.1 (đóng gói sẵn)

- `transformers.min.js`, `ort-wasm-simd-threaded.jsep.mjs`: từ gói npm `@huggingface/transformers@3.8.1` (thư mục `dist/`), giấy phép **Apache-2.0** (`LICENSE`), © Hugging Face. Bản này gói kèm `onnxruntime-web` 1.22.0-dev (MIT, © Microsoft).
- Dùng cho phụ đề tự động (Whisper, `js/tools/whisper-worker.js`) và dịch phụ đề (OPUS-MT, `js/tools/translate-worker.js`).
- **Không đóng gói** `ort-wasm-simd-threaded.jsep.wasm` (21,6 MB): tải từ jsDelivr ở lần dùng đầu, **chỉ dùng khi khớp SHA-256** ghi sẵn trong `js/core/verified.js` (`c46655e8…0bfa39`), rồi lưu Cache của trình duyệt. Mô hình (dữ liệu) tải từ Hugging Face như trước.
- Lý do đóng gói phần JavaScript: trước đây mã được `import()` thẳng từ CDN lúc chạy — không kiểm được toàn vẹn và không thể bật CSP chặt.
