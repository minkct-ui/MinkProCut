# Mô hình ONNX đóng gói sẵn

| File | Nguồn | Giấy phép | sha256 |
|---|---|---|---|
| `swin2sr-lightweight-x2.onnx` (8,1 MB, fp32) | https://huggingface.co/Xenova/swin2SR-lightweight-x2-64 (bản ONNX của `caidas/swin2SR-lightweight-x2-64`, Swin2SR — Conde và cs., "Swin2SR: SwinV2 Transformer for Compressed Image Super-Resolution and Restoration") | **Apache-2.0** (theo model card của `caidas/swin2SR-lightweight-x2-64`) | `c2abbfe0cc8e685b5e11964970f8ebe3d24072e904fd5545a30ac31ec1e110db` |
| `migan.onnx` (28 MB, fp32, "pipeline": ảnh uint8 + mặt nạ uint8 → ảnh uint8) | https://huggingface.co/anyisalin/migan-onnx (bản chuyển ONNX của MI-GAN, Picsart AI Research, "MI-GAN: A Simple Baseline for Image Inpainting on Mobile Devices", ICCV 2023) | MI-GAN gốc: **MIT** (https://github.com/Picsart-AI-Research/MI-GAN). **Kho ONNX `anyisalin/migan-onnx` không khai báo giấy phép — chưa đối chiếu được; xem THIRD_PARTY_NOTICES.md trước khi thương mại hoá.** Mô hình MI-GAN huấn luyện trên tập ảnh Places2 / FFHQ: điều khoản dữ liệu huấn luyện không được đối chiếu ở đây. | `6f1f3530a1a2324b19752018ce756088b07973cda8d7d890034ace5c8a48c40b` |

Dùng cho: `web/js/tools/upscale.js` (Swin2SR ×2) và `web/js/tools/inpaint.js` (MI-GAN).
