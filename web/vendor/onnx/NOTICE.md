# ONNX Runtime Web 1.31.1 (đóng gói sẵn)

- `ort.webgpu.min.mjs`, `ort-wasm-simd-threaded.asyncify.{mjs,wasm}`: gói npm `onnxruntime-web@1.31.1` (Microsoft Corporation), giấy phép **MIT** (file `LICENSE` bên cạnh).
  Bản có **WebGPU** (kèm đường CPU WASM, một file runtime cho cả hai). Giữ NGUYÊN BẢN, không sửa. Thay cho bản chỉ-CPU (`ort.wasm.min.mjs` + `ort-wasm-simd-threaded.{mjs,wasm}`, 14,8 MB) dùng đến trước đó: bộ cài tăng ~14 MB (wasm 28,7 MB). Tốc độ đường CPU của bản mới đo trong container: 2,38 s so với 2,23 s mỗi ô Swin2SR 96×96 một luồng (≈ +7%).
- Dùng cho: AI tăng độ phân giải (`web/js/tools/upscale.js`) và xoá vật thể (`web/js/tools/inpaint.js`) qua `web/js/tools/onnx.js`, nơi **tự chọn GPU hay CPU** (xem `docs/BAN_GIAO.md`).
