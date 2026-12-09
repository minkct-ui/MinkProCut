# 🐵 MinkProCut — Trình biên tập video miễn phí, nhẹ, cho Windows

> ## ⚠️ LƯU Ý QUAN TRỌNG NẾU ĐỊNH THƯƠNG MẠI HOÁ PHẦN MỀM
> Hai vấn đề giấy phép **chưa được xử lý** (giữ lại tạm thời vì giọng đọc tiếng Việt là chức năng quan trọng). Xử lý chúng **trước khi** bán, thu phí, hoặc phát hành rộng:
> 1. **espeak-ng (GPL-3.0) nằm trong `web/vendor/piper/piper_phonemize.js`.** Gói npm ghi MIT nhưng bản dựng nhúng espeak-ng. GPL có thể buộc cả chương trình phân phối kèm nó phải theo GPL (mở mã nguồn), mâu thuẫn với `LICENSE` “All rights reserved”. Cách xử lý: thay bộ phiên âm không GPL, hoặc chuyển giấy phép app sang GPL-3.0, hoặc xin ý kiến người am hiểu giấy phép; chưa xác nhận đây có phải vi phạm thật hay không.
> 2. **Giấy phép từng giọng Piper tiếng Việt** (`vais1000`, `25hours`, `vivos`): mỗi giọng từ một bộ dữ liệu có điều kiện riêng (có loại chỉ phi thương mại hoặc yêu cầu ghi công / chia sẻ tương tự). Đối chiếu model card trên Hugging Face trước khi dùng giọng cho video thương mại.
>
> Từ 1.16.0 có thêm một điểm cần xác minh nếu thương mại hoá tính năng *AI xoá vật thể*: bản ONNX của mô hình MI-GAN đóng gói sẵn không khai báo giấy phép (mục 4.8).
>
> Chi tiết và các điểm cần xác minh khác: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) mục 4. Đây là ghi chú kỹ thuật, không phải tư vấn pháp lý.

![MinkProCut](docs/screenshots/01_tong_quan.jpg)

MinkProCut là trình biên tập video kiểu CapCut: **miễn phí 100%**, **không watermark**, **không cần tài khoản**, có **giọng đọc AI tiếng Việt**.
Ứng dụng chạy trên **Windows 10 / 11** (bộ cài **9,6 MB**, đã gồm 27 phông chữ và mô hình nhận diện khuôn mặt), và cũng chạy được ngay trên trình duyệt Chrome / Edge.
Mọi xử lý (dựng hình, hiệu ứng, giọng đọc, xuất file) đều diễn ra **trên máy bạn**: video không bị tải lên máy chủ nào.

Linh vật **Mink** 🐒 đi cùng bạn trong suốt quá trình dựng: chào khi mở app, đọc tài liệu khi xuất video, ăn mừng khi xong, và báo lỗi khi có sự cố.

---

## 💻 Cài trên Windows

| | |
|---|---|
| **Bộ cài** | `MinkProCut_1.18.0_x64-setup.exe` và `MinkProCut_1.18.0_x64_en-US.msi` — bản 1.15.0 là **9,6 MB** (`.exe`) và **10,0 MB** (`.msi`) *(số đo thật từ bản build CI; 1.14.0 là 3,5 / 4,0 MB)*. **1.16.0 thêm ~51 MB tài nguyên AI chưa nén** (onnxruntime-web 15 MB + 2 mô hình ONNX 36 MB) nên bộ cài sẽ lớn hơn đáng kể — **đo thật từ build CI 1.16.0: `.exe` 41,6 MB, `.msi` 41,8 MB**. **1.18.0 không còn đóng gói 2 mô hình Swin2SR + MI-GAN (36 MB)**: ứng dụng tải về khi dùng lần đầu (có kiểm SHA-256), nên bộ cài dự kiến nhẹ hơn khoảng 28 MB *(chưa đo trên CI)* |
| **Yêu cầu** | Windows 10 / 11 64-bit. Dùng **WebView2** có sẵn trong Windows (máy thiếu sẽ được tự cài) |
| **Quyền** | Cài cho người dùng hiện tại, **không cần quyền Admin** |
| **Tải về** | Tab **Actions → Build Windows app → Artifacts** (mỗi lần đẩy code), hoặc **Releases** khi gắn tag `v*`. Artifact `MinkProCut-Windows` = bộ cài (.exe / .msi); `MinkProCut-Portable` = **một file .exe chạy thẳng, không cần cài** (thử nhanh, cập nhật bằng cách thay file; dự án vẫn còn vì dữ liệu nằm ở WebView2 của máy) |

> Bộ cài chưa được ký số, nên Windows SmartScreen có thể hiện cảnh báo "Windows protected your PC". Chọn **More info → Run anyway**.

Bản Windows có thêm:
- Hộp thoại **Lưu** của Windows; video xuất **ghi thẳng xuống ổ đĩa** trong lúc dựng, xong có nút **📂 Mở thư mục**
- Nhấp đúp file **`.mink`** để mở dự án (app đang chạy thì mở ngay trong cửa sổ cũ, vì chỉ chạy một phiên bản)
- Nhớ kích thước / vị trí cửa sổ, khởi động gần như tức thì

---

## ⚡ Nhẹ & ổn định: vì sao không ngốn máy như các trình dựng khác

| Tối ưu | Cách làm |
|---|---|
| 📦 **Bộ cài 9,6 MB ở 1.15.0** (1.16.0 thêm ~51 MB tài nguyên AI → đo thật từ CI: 41,6 MB; đã gồm 2 mô hình khử ồn AI, mô hình nhận diện mặt + tách nền và 27 phông chữ) | Dùng **Tauri + WebView2** của Windows, không đóng gói nguyên một trình duyệt Chromium như Electron (thường 80–150 MB) |
| 🚀 **Giải mã tuần tự WebCodecs khi xuất** | Không "tua" từng khung như thẻ `<video>`: bộ giải mã đọc MP4/MOV/WebM theo từng cửa sổ nhỏ (256 KB–4 MB) và giải mã liên tục, nhanh hơn tua 14–70×. Khung hình được chép sang bộ đệm RGBA dùng lại, không để Chromium giữ bản sao ~500 MB trong GPU. **Xuất nhanh ≈ 2×, RAM khi xuất ~1,1 GB → ~600 MB và không tăng theo độ dài video** |
| 🎮 **Mã hoá phần cứng (GPU)** | Thử encoder GPU trước (NVENC / Quick Sync / AMF qua Media Foundation của Windows), kiểm tra bằng một khung thật, không được thì chuyển sang CPU. Hỗ trợ H.264, **HEVC (H.265)**, **AV1**, VP9 |
| 🪶 **Proxy Mode** | Video ≥ 720p tự (hoặc theo yêu cầu) tạo bản nháp 540p, keyframe dày, để xem trước và tua **nhanh 3,5–6×**. Khi xuất luôn dùng file gốc. Tạo lần lượt từng file nên máy không bị đơ |
| 🧹 **Ảnh thu nhỏ không rò bộ nhớ** | Ảnh timeline lấy từ keyframe và tự đổi YUV → RGB, không qua `drawImage(VideoFrame)` (vốn giữ bản sao lớn). RAM sau khi nhập: 562 → 249 MB |
| 🎞 **ProRes / DNxHD / 10-bit (FFmpeg tải riêng)** | Định dạng *Chuyên nghiệp* trong hộp thoại Xuất: ProRes 422 Proxy–HQ / 4444, DNxHR, DNxHD, H.264 / HEVC 10-bit cho DaVinci, Premiere… FFmpeg **không nằm trong bộ cài**: bấm *Tải FFmpeg* (~180 MB, kiểm SHA-256) hoặc dùng bản có sẵn trong PATH. Dựng hình bên trong là 8-bit (không tăng dải động / HDR), chưa có alpha. Bản web chỉ lưu MP4 trung gian kèm lệnh FFmpeg |
| 💾 **Xuất video không giữ trong RAM** | Video được mã hoá và **ghi từng khối xuống ổ đĩa** ngay khi dựng. Âm thanh được trộn và mã hoá **theo từng đoạn 10 giây**, xen kẽ với hình. Xuất video 1 giờ hay 1 phút đều dùng lượng RAM gần như nhau |
| 🎵 **Bộ đệm âm thanh có giới hạn** | Âm thanh đã giải mã nằm trong bộ đệm **LRU** (448 MB, chế độ tiết kiệm 160 MB). Các file được giải mã **lần lượt từng file** nên RAM không bùng lên khi nhập hàng loạt. Dạng sóng được lưu sẵn, mở lại dự án không phải giải mã lại |
| 🎞 **Giới hạn bộ giải mã video** | Chỉ giữ tối đa 12 bộ giải mã video (tiết kiệm: 6). Clip ở xa đầu phát được trả bộ giải mã cho hệ thống |
| 🖼 **Dọn bộ nhớ GPU tự động** | Texture không dùng sẽ được giải phóng. Ảnh siêu lớn (ảnh điện thoại 50 MP…) tự thu về tối đa 4096 px |
| 🎯 **Giới hạn khung hình xem trước** | Màn 120–165 Hz không phải dựng gấp 4–5 lần: xem trước theo FPS dự án (tuỳ chỉnh 30 / 60 / 120) |
| 🍃 **Chế độ tiết kiệm** | Một chạm: xem trước 30 fps, độ phân giải thấp, tắt nền mờ / hiệu ứng giao diện, giảm bộ đệm. Tự bật trên máy ≤ 4 nhân hoặc ≤ 4 GB RAM |
| 📈 **Giám sát tài nguyên** | Chip trên timeline cho biết FPS, thời gian dựng mỗi khung và bộ nhớ ước tính (JS, âm thanh, GPU) |
| 🌙 **Thu nhỏ là nghỉ** | Ẩn / thu nhỏ cửa sổ thì dừng phát, ngừng cập nhật, và sau 30 giây trả lại bộ nhớ đệm |
| ↩️ **Lịch sử hoàn tác có giới hạn** | Tối đa 120 bước **và** giới hạn dung lượng, nên dự án lớn không ngốn RAM |

**Ổn định:**
- **Tự phục hồi khi GPU / driver bị reset**: bộ dựng tự tạo lại, không treo app
- Lỗi bất ngờ được bắt và báo nhẹ nhàng, không sập ứng dụng
- **Tự lưu dự án** liên tục
- Huỷ xuất giữa chừng sẽ xoá file dở dang

![Hiệu năng trước và sau](docs/screenshots/18_hieu_nang_truoc_sau.png)

> Số liệu đo trên Chromium (Linux, chỉ CPU, không GPU) với cùng dự án. Trên Windows có GPU, phần dựng hình và mã hoá phần cứng còn nhanh hơn.

---

## 🖼 Hình minh hoạ

| | |
|---|---|
| ![Giọng đọc AI](docs/screenshots/02_giong_doc_ai.jpg) **Giọng đọc AI tiếng Việt** và phụ đề karaoke tự khớp từng câu | ![Hiệu ứng](docs/screenshots/03_hieu_ung.jpg) **38 hiệu ứng GPU**, chỉnh tham số trực tiếp |
| ![Chuyển cảnh](docs/screenshots/04_chuyen_canh.jpg) **135 chuyển cảnh** chia 9 nhóm, có ô tìm kiếm | ![Màu](docs/screenshots/05_mau_bo_loc.jpg) **30 bộ lọc**, chỉnh màu chuyên sâu, **biểu đồ RGB** |
| ![Pro](docs/screenshots/06_cong_cu_pro.jpg) **Công cụ Pro**: kịch bản → video, dò nhịp nhạc (mốc hồng), auto-ducking | ![GLSL](docs/screenshots/07_glsl_tu_viet.jpg) **Tự viết hiệu ứng bằng GLSL** |
| ![Xuất](docs/screenshots/08_xuat_video.jpg) **Xuất MP4 / WebM** tới 4K 60 fps, không watermark | ![Giao diện](docs/screenshots/09_giao_dien_hieu_nang.jpg) **Giao diện & hiệu năng**: 8 chủ đề, màu nhấn, chế độ tiết kiệm |
| ![LUT](docs/screenshots/12_lut_cube.jpg) **LUT màu .cube** (chuẩn DaVinci/Premiere), chỉnh cường độ | ![Đường cong tốc độ](docs/screenshots/13_duong_cong_toc_do.jpg) **Đường cong tốc độ**: 8 mẫu + kéo điểm tự do, âm thanh đổi tốc độ theo |
| ![Khử ồn AI](docs/screenshots/14_khu_on_ai.jpg) **Khử ồn AI** (RNNoise / GTCRN) ngay trên máy | ![Proxy](docs/screenshots/15_proxy.jpg) **Proxy** (huy hiệu **P**): video 1080p/4K tua mượt |
| ![LUFS](docs/screenshots/16_lufs_tach_canh.jpg) **Đo độ to LUFS** chuẩn EBU R128 + **tách cảnh tự động** | ![Xuất GPU](docs/screenshots/17_xuat_gpu_lufs.jpg) **Xuất**: preset nền tảng, codec H.264/HEVC/AV1, GPU, chuẩn hoá -14 LUFS |

| ![Hiệu ứng theo nhóm](docs/screenshots/19_hieu_ung_nhom.jpg) **Hiệu ứng chia nhóm** + tìm kiếm | ![Hoạt ảnh chữ](docs/screenshots/20_hoat_anh_chu.jpg) **Hoạt ảnh chữ** theo từng ký tự |
|---|---|
| ![Chuyển cảnh theo nhóm](docs/screenshots/21_chuyen_canh_nhom.jpg) **135 chuyển cảnh** chia 9 nhóm | ![Mẫu chữ](docs/screenshots/22_mau_chu.jpg) **58 mẫu chữ** theo nhóm |
| ![Chuyển cảnh lửa](docs/screenshots/23_chuyen_canh_lua.jpg) Chuyển cảnh **Lửa** giữa hai cảnh | ![Tuỳ chọn chuyển cảnh](docs/screenshots/24_chuyen_canh_tuy_chon.jpg) **Đổi màu / cường độ** chuyển cảnh (ô có chấm màu ở góc) |

![Chủ đề 1](docs/screenshots/11_chu_de_1.jpg)
![Chủ đề 2](docs/screenshots/11_chu_de_2.jpg)
![Logo, linh vật & icon](docs/screenshots/00_logo_icon.jpg)

---

## ✨ Tính năng chính

### Biên tập cơ bản
- Timeline nhiều lớp (video / ảnh / chữ / nhãn dán / âm thanh), kéo thả, hít dính, chọn vùng, cắt / tỉa / tách / nhân bản / dồn khoảng trống
- Hoàn tác / làm lại không giới hạn, sao chép / dán, mốc, điểm In / Out
- Khung hình 16:9, 9:16 (TikTok / Reels / Shorts), 1:1, 4:5, 21:9…; nền màu trơn hoặc **nền làm mờ**
- Biến đổi: vị trí, tỉ lệ, xoay, độ mờ, lật, cắt khung; **keyframe** cho mọi thuộc tính với 8 kiểu easing
- Tốc độ 0.1× đến 10×, **phát ngược** (hình + tiếng, xuất đúng từng khung), đóng băng khung hình, tách âm thanh khỏi video

### Hiệu ứng (GPU, WebGL2)
- **79 hiệu ứng** chia 11 nhóm kiểu CapCut (Phổ biến, Glitch, Retro, Ánh sáng, Nghệ thuật, Méo, Chuyển động, Thời tiết, Khung & viền, Màu động, Cơ bản) có **ô tìm kiếm** + hiệu ứng GLSL tự viết. Mới: khối glitch, vỡ khối nén, màn hình CRT, camera DV, cháy phim, chói ống kính, tia sáng, lấp lánh sao, màu nước, sơn dầu, giữ một màu, phồng/thắt, mờ xoay, vệt bóng ma, pháo giấy, hoa anh đào, đom đóm, bong bóng, sương mù, bo góc, viền sáng, khung ảnh… Trước đó: glitch số, tách màu RGB, băng VHS, phim cũ, hạt phim, gương, kính vạn hoa, viền neon, truyện tranh, rung máy quay, gợn sóng, mắt cá, tuyết rơi, mưa, bokeh lấp lánh, tim bay, zoom mờ tốc độ, tilt-shift, pop art 4 ô…
- **30 bộ lọc màu**: điện ảnh, phim Kodak, phim Fuji, Hàn Quốc, cyberpunk, neon đêm, giờ vàng, retro 80s, polaroid, đen trắng, noir…
- **135 chuyển cảnh** (9 nhóm: Cơ bản, Trượt & đẩy, Quét & hình khối, 3D & lật, Glitch & TV, Biến dạng, Ánh sáng & màu, Thiên nhiên & vui, Phong cách + nhóm “Phổ biến”), mới có: lửa, khói, giấy cháy, vỡ kính, tắt TV (CRT), VHS tua băng, datamosh, glitch khối, chói ống kính, rò sáng, bokeh, cực quang, vòng neon, mưa tim, hoa nở, bong bóng, cửa xoay 3D, cuộn trang, cuộn phim, vạch tốc độ, chấm bán sắc, mắt cá, vạn hoa, lốc xoáy… Gồm cả: hoà tan, trượt, đẩy, quét, mở / đóng tròn, kim cương, trái tim, kim đồng hồ, xoay vòng, glitch, vỡ điểm ảnh, gợn nước, rèm cửa…
- **Tuỳ chọn cho chuyển cảnh nhóm Ánh sáng & màu** (13 kiểu + “Qua màu tuỳ chọn”): đổi màu dải màu quét (3 màu + độ rộng), vòng neon (màu / cầu vồng / độ dày), rò sáng, cực quang, chói ống kính, cháy phim, lấp lánh, nháy sáng, sét… Chỉnh ở tab “Chuyển cảnh” bên phải khi chọn clip; “Áp dụng cho tất cả điểm nối” sao chép luôn tuỳ chọn.
- Chỉnh màu chuyên sâu: phơi sáng, tương phản, nhiệt độ, tint, vùng sáng / tối, bão hoà, xoay màu (hue), bạc màu, tối góc, hạt nhiễu, độ nét
- **12 chế độ hoà trộn** (multiply, screen, overlay, soft light…), mặt nạ (chữ nhật bo góc / elip / tuyến tính / dải, có làm mềm, xoay, đảo ngược), **chroma key** (phông xanh)
- **Hoạt ảnh vào / ra / lặp cho video, ảnh, chữ: 39 kiểu vào, 39 kiểu ra, 26 kiểu lặp** (6 nhóm: Cơ bản, Trượt, Xoay & lật, Nảy & đàn hồi, Hiệu ứng hình như glitch / tách RGB / xoáy nước / loé sáng, Ken Burns). Rê chuột lên ô để **xem chạy thử ngay**
- **Xem trước động**: rê chuột lên ô hiệu ứng, chuyển cảnh, bộ lọc, mẫu chữ hay hoạt ảnh là thấy chạy thử trên cảnh mẫu

### Chữ và phụ đề
- **58 mẫu chữ** chia 9 nhóm (Cơ bản, Phụ đề, Neon & sáng, Hoạt hình, Retro & glitch, Sang trọng, Chữ cong, Mạng xã hội, Việt Nam & lễ hội) có ô tìm kiếm; **27 phông chữ đóng gói sẵn** hỗ trợ đầy đủ tiếng Việt, chạy được khi không có mạng
- **31 hoạt ảnh chữ theo từng ký tự / từ / cả dòng**: 20 kiểu vào–ra (bật nảy, đàn hồi, tản mát rồi tụ lại, glitch, xoay, lật, nhoè…) và 11 kiểu lặp (sóng, nhảy múa, cầu vồng, nhấp nháy neon, xoay 3D…)
- **Hiệu ứng chữ**: chữ cong (vòm / lõm), khối 3D & bóng dài, viền kép, bóng lặp, tách màu glitch RGB, chữ rỗng
- Viền, bóng, hộp nền, chữ gradient, **đánh máy (typewriter)**, **karaoke sáng theo lời**
- Nhập / xuất phụ đề **SRT / VTT** (có thể xuất kèm `.srt` ngay khi xuất video), xuất **chương YouTube**

### 🎙 Giọng đọc AI tiếng Việt (Text-to-Speech)
- Dùng mô hình **Piper VITS** chạy ngay trong trình duyệt (ONNX Runtime Web), **không giới hạn ký tự**, dùng **offline** sau lần tải đầu
- 3 giọng Việt: VAIS1000 (rõ ràng, tự nhiên), 25hours (trầm ấm), VIVOS (nhiều người đọc), cùng giọng hệ điều hành để nghe thử
- **Chuẩn hoá tiếng Việt thông minh**: đọc đúng số (1.500.000đ → "một triệu năm trăm nghìn đồng"), ngày tháng, giờ, %, °C, km, đơn vị, viết tắt (TP.HCM, UBND…)
- Chỉnh tốc độ, độ biểu cảm, khoảng nghỉ giữa câu
- **Tự ghép vào timeline** và **tự tạo phụ đề khớp từng câu** của giọng đọc

---

## 🚀 Tính năng PRO (CapCut thu phí hoặc chưa có), tất cả miễn phí

| Tính năng | Mô tả |
|---|---|
| 📝 **Kịch bản → Video** | Dán kịch bản (mỗi đoạn là 1 cảnh): Mink tự đọc bằng giọng AI, ghép ảnh / video làm nền (có Ken Burns), chèn phụ đề và chuyển cảnh |
| 🎥 **Dựng đa camera** | Chọn các clip video đặt chồng nhau (mỗi clip một góc máy) → menu Cắt/nối → *Dựng đa camera*: xem các góc cùng lúc, bấm phím **1–9** để cắt sang góc khác khi phát, chọn nguồn tiếng, nút *Đồng bộ theo âm thanh*. Áp dụng = cắt thành đoạn trên timeline, có *Sửa lại*. **Ctrl+Alt+M** |
| 🔊 **Tự đồng bộ theo âm thanh** | Chọn ≥ 2 clip có tiếng → *Đồng bộ clip đã chọn theo âm thanh* (**Ctrl+Alt+Y**): tương quan chéo GCC-PHAT, bỏ qua kết quả kém tin cậy |
| 🎛 **Chỉnh màu theo node** | Tab Màu → *Chỉnh màu theo node*: đồ thị node màu nối tiếp / song song, node trộn, qualifier HSL (tối đa 24 node), sơ đồ ngay trong Inspector |
| 🌈 **HDR → SDR** | Video HDR (PQ / HLG, BT.2020 10-bit) tự được nhận diện và tone-map về SDR trên GPU từ dữ liệu YUV thô — không cắt trắng vùng sáng như trình duyệt (Tab Màu → *HDR → SDR*). **Chỉ là tone-mapping:** dự án và file xuất vẫn SDR 8-bit, không xuất được HDR |
| 🔍 **AI tăng độ phân giải ×2** | Tab Cơ bản → *AI tăng độ phân giải ×2* cho ảnh / video (Swin2SR, chạy trên máy bằng CPU, không cần mạng, giữ tiếng). **Chậm:** ≈ 4–5 nghìn điểm ảnh gốc/giây (ảnh 640×360 ≈ 1 phút; video rất chậm) — có ước tính, thanh tiến độ và nút Huỷ |
| 🧽 **AI xoá vật thể** | Vẽ mặt nạ (chữ nhật / elip / vẽ tay, kể cả *Bám mặt nạ theo vật*) → tab Mặt nạ → *AI xoá vật thể* (MI-GAN, chạy trên máy). Ảnh và video. **Giới hạn:** điền từng khung nên video có thể nhấp nháy, vật lớn trên nền phức tạp lộ vết; giấy phép ONNX của MI-GAN chưa đối chiếu (xem `THIRD_PARTY_NOTICES.md` 4.8) |
| 🔉 **Auto-ducking** | Tự hạ nhạc nền khi có giọng nói, chỉnh được mức giảm (dB) và độ mượt |
| ◆ **Keyframe cho hiệu ứng** | Mọi tham số số của hiệu ứng (và cường độ) có nút ◆: đặt giá trị tại các mốc, Mink nội suy mượt (8 kiểu easing). Tách clip vẫn giữ nguyên chuyển động |
| 🎤 **Phụ đề tự động (Whisper)** | Tab Văn bản → Phụ đề → chọn mô hình (Tiny / Base / Small) và ngôn ngữ. **Tiếng Việt nên dùng Small** (đo trên 40 câu FLEURS: sai ~23 % số từ; Base ~43 %; Tiny không dùng được). Nhận dạng giọng nói **ngay trên máy**, ra từng dòng phụ đề đúng mốc từng từ; đúng cả khi clip đổi tốc độ hoặc phát ngược. Lần đầu tải mô hình (40–250 MB) từ Internet, sau đó dùng offline |
| 🧑‍🎤 **Tách nền AI** | Clip ảnh / video → tab **Mặt nạ & Tách nền** → *Tách nền AI*: giữ lại người, xoá nền, **không cần phông xanh**. Mô hình MediaPipe chỉ ~0,3 MB, chạy trên máy (có ngưỡng, độ mềm viền, đảo ngược). Dùng được khi xuất video |
| 🎯 **Bám vật thể** | Chữ / nhãn dán / ảnh đặt trên video → tab **Cơ bản** → *Bám vật thể*: đặt tâm clip lên vật cần bám, bấm một nút, clip đi theo vật (ghép mẫu NCC dưới điểm ảnh, không cần mô hình AI) và ghi thành keyframe X/Y sửa được. Hỗ trợ video đã phóng to/dịch/xoay/lật/cắt khung, phát ngược, đổi tốc độ. Chỉ bám vị trí |
| 🧠 **Tách giọng / nhạc bằng AI (Demucs)** | Clip âm thanh / video → tab **Công cụ Pro** → *Tách giọng / nhạc bằng AI*: mô hình **HTDemucs** (Meta) chạy ngay trên máy, ra 2 clip *Giọng* và *Nhạc nền*, dùng được cả nguồn mono, có nút huỷ. Tải mô hình ~180 MB lần đầu rồi dùng offline. Chạy bằng WASM một luồng nên chậm: ~2× thời lượng bài trên CPU 4 nhân (bài 3 phút ≈ 8 phút) |
| 🎼 **Bỏ giọng / chỉ giữ giọng nhanh** | Clip âm thanh → tab **Công cụ Pro** → *Tách giọng / nhạc nhanh*: trừ hoặc giữ phần chính giữa của bản stereo (giữ nguyên bass). Không phải AI nên không sạch như tách bằng Demucs ở trên; chỉ dùng cho bài stereo thật |
| 🧩 **Clip lồng nhau (nested)** | Chọn nhiều clip (cả chữ, ảnh, video, âm thanh, nhiều track) → **Ctrl+Alt+G** gom thành một clip lồng: di chuyển, cắt, nhân bản, đổi độ mờ đục / hoà trộn / hiệu ứng / màu / hoạt ảnh / chuyển cảnh như **một lớp duy nhất**, âm lượng chung. Lồng được nhiều tầng. **Ctrl+Alt+Shift+G** mở ra, trả đúng track và thứ tự lớp. **Nhấp đúp** clip lồng (hoặc **Ctrl+Alt+Enter**) để **sửa trực tiếp bên trong**: timeline hiện các track bên trong, hoàn tác riêng, thanh “Đang sửa bên trong” có nút Thoát; thoát xong clip lồng tự dài / ngắn theo nội dung và toàn bộ lần sửa là một bước hoàn tác của dự án |
| 🧩 **Dựng nâng cao** | **Nhóm clip** (Ctrl+G) · **cắt ripple** (Shift+kéo mép), **roll** (Alt+kéo mép), **slip** (Alt+kéo thân), **slide** (Alt+Shift+kéo thân) · **phím tắt đổi được** (Trợ giúp → Tuỳ chỉnh phím tắt) · **nhập phông riêng** .ttf/.otf (tự đóng gói theo file .mink) |
| 📈 **Đường cong & mặt nạ** | Keyframe có **đường cong Bezier** kéo tay (có mẫu sẵn) · **mặt nạ vẽ tự do** (đa giác, **tay cầm Bezier riêng từng điểm**, **keyframe điểm** để hình đổi theo thời gian, làm mềm, đảo ngược, **bám theo vật** trong video) dùng được cả khi xuất |
| 🎚 **Chỉnh âm EQ, vang & nén** | Tab *Âm thanh* của clip: EQ 3 dải, **vang (reverb)** chỉnh lượng / độ dài / độ tối / trễ trước, nén, chặn đỉnh, 7 mẫu nhanh (có *Hội trường*); nghe ngay và giữ nguyên khi xuất |
| 🖼 **Xuất GIF / chuỗi ảnh · hàng đợi** | Hộp thoại xuất: **GIF động** (bảng màu chung, chỉ ghi vùng thay đổi nên nhẹ), **chuỗi PNG .zip**, và **hàng đợi** để xếp nhiều cấu hình xuất rồi chạy lần lượt |
| 🖥 **Ghi màn hình & webcam** | Tab Media → **Ghi màn hình** (chọn màn hình, cửa sổ hoặc thẻ; ghi được cả tiếng hệ thống) hoặc **Ghi webcam**, tuỳ chọn ghi kèm micro. Có thanh nổi hiện thời gian và nút dừng; xong tự đưa vào thư viện và timeline |
| ✂️ **Xoá khoảng lặng (jump cut)** | Tự phát hiện và cắt các đoạn im lặng trong clip nói |
| 🥁 **Dò nhịp & cắt theo nhạc** | Phát hiện BPM / nhịp, tự đặt mốc và khớp các clip theo nhịp |
| 🧪 **Hiệu ứng GLSL tự viết** | Viết shader riêng, xem trước trực tiếp, báo lỗi biên dịch ngay |
| 🎚 **Lớp điều chỉnh** | Một lớp áp màu / hiệu ứng cho mọi thứ bên dưới, như Premiere |
| 📊 **Biểu đồ màu (scopes)** | Histogram RGB thời gian thực; lưới hiển thị vùng bị giao diện TikTok / Reels / Shorts che |
| 🗣 **14 hiệu ứng đổi giọng** | Sóc chuột, trẻ con, nữ hoá / nam hoá, người máy, quái vật, radio cũ, điện thoại, tiếng vọng, hội trường, thì thầm… |
| 📏 **Độ to chuẩn LUFS (EBU R128 / BS.1770-4)** | Đo Integrated, Short-term, True Peak, LRA (khớp ffmpeg). Khi xuất tự chuẩn hoá về -14 LUFS (YouTube/TikTok/Spotify), -16 (podcast) hoặc -23 (truyền hình), giới hạn đỉnh -1 dBTP. Cân bằng nhiều clip về cùng độ to |
| 🎧 **Khử ồn AI ngay trên máy** | Hai mạng nơ-ron chạy bằng WASM, không cần mạng: **RNNoise** (nhanh ~47× thời gian thực) và **GTCRN** (2024, cho giọng nói rất ồn). Có mức khử để giữ lại không khí tự nhiên. Xử lý theo đoạn 20 giây nên RAM không tăng theo độ dài clip |
| 〰 **Đường cong tốc độ (speed ramp)** | 8 mẫu (Anh hùng, Viên đạn, Lướt nhanh, Dựng nhịp…) hoặc tự kéo điểm. Hình và **âm thanh** đều theo đường cong, khớp đến ~1 ms; tách clip vẫn giữ đường cong |
| 📈 **Đường cong màu (curves)** | Tab *Màu* → *Đường cong màu*: bốn đường Sáng / Đỏ / Lục / Lam, kéo điểm, nhấp để thêm, nhấp đúp để xoá; nội suy mượt không gợn sóng, chạy trên GPU, dùng được cho clip lẫn lớp điều chỉnh và khi xuất |
| 🎚 **Cân bằng màu 3 vùng & HSL theo dải** | Tab *Màu*: pha màu riêng cho vùng tối / giữa / sáng (kiểu “teal & orange”) và chỉnh sắc / bão hoà / độ sáng cho từng nhóm màu (đỏ, cam, vàng, lục, lơ, lam, tím, hồng) — màu khác và vùng xám không đổi; chạy trên GPU và dùng được khi xuất |
| 📊 **Scopes & khớp màu** | Biểu đồ RGB / waveform / RGB parade / vectorscope trên khung xem trước (nhấp để đổi kiểu); chọn 2 clip để đưa màu clip này về clip kia, ghi thành đường cong màu chỉnh tiếp được |
| 📑 **Mẫu dự án** | Nút *Mẫu* trên thanh trên: lưu khung (kích thước, fps, chữ, nhãn dán, hình vẽ, lớp điều chỉnh, hiệu ứng) và tạo dự án mới từ mẫu bất cứ lúc nào; video / âm thanh / ảnh nhập không nằm trong mẫu |
| 🔷 **Hình vẽ vector** | Tab *Nhãn dán* → 15 hình (chữ nhật, tròn, sao, tim, mũi tên, khung thoại, khung viền…) với màu nền / viền / độ dày tuỳ chọn; là ảnh SVG nên kéo to vẫn nét |
| 🖼 **GIF / WebP / APNG động** | Nhập ảnh động như một clip ảnh: các khung phát lặp theo thời gian clip, kéo dài tuỳ ý, áp được hiệu ứng / chuyển động / xuất file |
| ✂ **Chỉnh video bằng văn bản** | Tab *Chữ* → danh sách dòng phụ đề: tích dòng muốn bỏ → cắt đúng đoạn hình + tiếng đó khỏi mọi track và dồn lại (Ctrl+Z hoàn tác được) |
| 🌐 **Dịch phụ đề** | Dịch máy ngay trên máy (OPUS-MT, ~100 MB mỗi chiều, tải một lần): Việt ↔ Anh và Anh ↔ Trung / Nhật / Pháp / Đức / Tây Ban Nha / Nga / Indonesia; tạo track phụ đề mới hoặc thay chữ tại chỗ |
| 🎨 **LUT màu .cube** | Nhập LUT 3D chuẩn ngành (DaVinci Resolve, Premiere, máy quay LOG), nội suy ba chiều trên GPU, chỉnh cường độ, dùng cho clip hoặc lớp điều chỉnh |
| ✂️ **Tách cảnh tự động** | Phát hiện điểm chuyển cảnh trong video dài và tự cắt thành từng clip (bỏ qua chuyển động nhanh và chớp sáng) |
| 📱 **Preset nền tảng khi xuất** | TikTok/Reels, YouTube 1080p/4K, Facebook, Zalo, lưu trữ, web; cảnh báo sai khung hình và đổi sang 9:16 một chạm |
| 🎞 **Ken Burns tự động** | Tự thêm chuyển động zoom / pan cho mọi ảnh tĩnh |
| 🔄 **Đổi khung một chạm** | Đổi 16:9 ↔ 9:16 và tự bật nền làm mờ để không bị viền đen |
| 💾 **File dự án .mink** | Đóng gói dự án **cùng toàn bộ media** thành một file để chuyển máy |
| 📤 **Xuất không watermark** | MP4 (H.264 / **HEVC** / **AV1**, AAC hoặc Opus) / WebM (VP9 / AV1), lên tới **4K 60fps**, mã hoá bằng GPU, xuất riêng **WAV hoặc AAC (.m4a)**, chụp khung hình PNG |
| 🔒 **Riêng tư tuyệt đối** | Không upload, không tài khoản, dự án tự lưu ngay trên máy |
| 💽 **Xuất ghi thẳng ổ đĩa** | Video dài bao nhiêu cũng không tràn RAM; huỷ giữa chừng tự dọn file dở |
| 🍃 **Chế độ tiết kiệm + giám sát tài nguyên** | Xem FPS / thời gian dựng / bộ nhớ ngay trên timeline, một chạm để chạy mượt trên máy yếu |
| 🛟 **Tự phục hồi GPU** | Driver đồ hoạ reset cũng không làm treo app hay mất dự án |

---

## 🎨 Giao diện và chủ đề

Nhấn nút **🖌 (Giao diện)** trên thanh công cụ để chọn:

| Chủ đề | Phong cách |
|---|---|
| 🌑 Tối chuyên nghiệp | Mặc định, xanh ngọc / tím |
| 🎀 Kawaii tím pastel | Sáng, dễ thương, bo tròn |
| 🌙 Đêm anime hồng | Tím đêm, hồng neon |
| ⚡ Neon cyberpunk | Đen sâu, cyan / magenta phát sáng |
| 🥛 Neumorphism be | Sáng, nổi khối mềm |
| 🌅 Hoàng hôn tím | Tím than, cam hoàng hôn |
| 🧊 Kính băng (glass) | Trong suốt, mờ kính |
| 🇻🇳 Việt Nam đỏ – vàng | Đỏ cờ, sao vàng |
| 🌙 Đêm mộng sao | Xanh chàm, sao lấp lánh, viền hồng phát sáng, nút tròn (kawaii đêm) |
| 🌆 Phố đêm Tokyo | Trời tím chuyển hồng, thẻ kính tối, nhấn hồng |
| 🏔️ Núi tím hổ phách | Bảng tối tím, viền và nút cam hổ phách |
| 💎 Pha lê bạc | Sáng, kính trong, ánh kim xanh bạc |
| 🛍️ Tím lam thương mại | Sáng, kính mờ tím lam |
| 🌤️ Nắng pastel | Sáng, tranh sơn dầu vàng – tím – lam |
| 🌿 Nhiệt đới bạc hà | Sáng, xanh bạc hà, nhấn hồng đào, nút tròn |
| 🪸 San hô & lam rêu | Tối xanh rêu kiểu bản vẽ kỹ thuật, nhấn cá hồi |
| 🌫️ Sương mai xanh sage | Sáng, kính mờ xanh sage, nhấn hồng nhạt |
| 🪷 Đêm sen | Xanh thẫm, bokeh vàng – hồng, nhấn ngọc lam |
| 🍂 Đất & rêu | Sáng, be – rêu – đất nung |
| 📈 Xanh đêm tài chính | Xanh navy, nhấn xanh dương – lục |
| ☁️ Xám mây | Sáng, xám trung tính kiểu Material, nhấn xanh dương – cam |

Ngoài ra bạn có thể chọn **10 màu nhấn**, **độ bo góc**, **mật độ** (gọn / vừa / thoáng), bật / tắt **linh vật Mink**, và chọn **giảm chuyển động**.
57 icon SVG vẽ riêng, logo Mink đeo tai nghe dùng cho icon Windows (.ico đủ cỡ 16–256 px), ảnh bộ cài và icon PWA.

---

## ▶️ Chạy & build từ mã nguồn

**Chạy giao diện trong trình duyệt để phát triển / kiểm thử** (không phải bản phát hành; sản phẩm chỉ là bản Windows):
```bash
npm run serve            # hoặc: cd web && python3 -m http.server 8080
```
Sau đó mở **http://localhost:8080** bằng Chrome / Edge.
> ⚠️ Không mở trực tiếp file `web/index.html` (đường dẫn `file://`), vì trình duyệt chặn ES module và WebAssembly.

**Build bản Windows** (cần [Rust](https://rustup.rs) + Node 18+):
```bash
npm install
npm run dev              # chạy thử cửa sổ ứng dụng
npm run build            # tạo bộ cài: src-tauri/target/release/bundle/{nsis,msi}/
```
Build chéo từ Linux (chỉ ra NSIS): cài `mingw-w64` và `nsis`, rồi
`rustup target add x86_64-pc-windows-gnu && npx tauri build --target x86_64-pc-windows-gnu --bundles nsis`.

Mỗi lần đẩy code, GitHub Actions (`.github/workflows/windows.yml`) tự build trên Windows (MSVC) và đính kèm bộ cài vào mục Artifacts.
Dự án chỉ phát hành bản Windows; không còn triển khai bản web (đã bỏ workflow `pages.yml`).

### Yêu cầu khi chạy giao diện trong trình duyệt (chỉ để phát triển)
- **Chrome / Edge 113+** (khuyên dùng): đủ WebGL2 + WebCodecs, xuất nhanh nhất
- Firefox 130+ / Safari 17+: dùng được; nếu thiếu WebCodecs, app tự chuyển sang chế độ ghi thời gian thực (MediaRecorder)

### Giọng đọc AI
- Lần đầu dùng, app tải mô hình giọng (~30–60 MB) từ HuggingFace / jsDelivr và **lưu vào bộ nhớ trình duyệt**; từ lần sau chạy offline
- Nếu mạng chặn các tên miền này, vẫn có thể dùng giọng hệ điều hành để nghe thử

---

## ⌨️ Phím tắt

| Phím | Chức năng |
|---|---|
| `Space` | Phát / dừng |
| `← / →`, `Shift + ← / →` | Lùi / tiến 1 khung, 1 giây |
| `J / K / L` | Lùi 5s / dừng / tiến 5s |
| `S` hoặc `Ctrl+B` | Tách clip tại đầu phát |
| `Delete`, `Shift+Delete` | Xoá, xoá & dồn |
| `Ctrl+Z / Ctrl+Shift+Z` | Hoàn tác / làm lại |
| `Ctrl+C / Ctrl+V / Ctrl+D` | Sao chép / dán / nhân bản |
| `M`, `I`, `O` | Thêm mốc, điểm In, điểm Out |
| `+ / -`, `Shift+Z` | Phóng to / thu nhỏ / vừa khung timeline |
| `Ctrl+E`, `Ctrl+S` | Xuất video, lưu file dự án |
| `A` / `B` | Công cụ chọn / **dao cắt** (bấm lên clip để cắt) |
| `P` | Nam châm track chính (khoảng trống tự dồn khít) |
| `~` (hoặc `` ` ``) | Liên kết / bỏ liên kết hình ↔ tiếng |
| `Ctrl+Alt+M` | Dựng đa camera (các clip video đã chọn) |
| `Ctrl+Alt+Y` | Đồng bộ các clip đã chọn theo âm thanh |
| `Ctrl+Alt+Enter` (hoặc nhấp đúp) | Vào / thoát sửa **bên trong clip lồng** |
| `Enter` / `Ctrl+Enter` (ô chữ phụ đề) | Tách dòng tại con trỏ / gộp với dòng sau |
| `?` hoặc `F1` | Trợ giúp |

---

## 🧱 Cấu trúc mã nguồn

```
web/                      ứng dụng (HTML/CSS/JS thuần, không cần build)
  index.html, css/app.css   giao diện + 21 chủ đề
  js/main.js                khởi động, phím tắt, tự lưu, giám sát tài nguyên
  js/core/                  mô hình dự án, undo/redo, IndexedDB, file .mink,
                            perf.js (tiết kiệm/giám sát), native.js (lưu file Windows)
  js/render/                WebGL2 compositor, shader hiệu ứng / bộ lọc / chuyển cảnh, chữ
  js/engine/                phát xem trước, xuất video (WebCodecs + ghi luồng)
  js/tts/                   Piper TTS, chuẩn hoá tiếng Việt, giọng + phụ đề, kịch bản → video
  js/tools/                 nhịp, khoảng lặng, đổi giọng, phụ đề, công cụ pro,
                            loudness.js (LUFS), scenes.js (tách cảnh), denoise.js (khử ồn AI),
                            onnx.js + upscale.js + inpaint.js (AI tăng độ phân giải / xoá vật thể)
  js/media/                 thư viện media, decoder.js (WebCodecs + MP4/WebM), proxy.js
  js/ui/                    timeline, preview, inspector, bảng, hộp thoại, icon, chủ đề
  assets/                   logo, icon, linh vật Mink
  vendor/                   thư viện bên thứ ba
src-tauri/                vỏ ứng dụng Windows (Rust/Tauri 2): ghi file theo luồng, mở .mink
docs/screenshots/         hình minh hoạ
```

## 📜 Giấy phép bên thứ ba
- [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), [webm-muxer](https://github.com/Vanilagy/webm-muxer): MIT, © Vanilagy
- [piper-wasm / piper_phonemize](https://github.com/diffusionstudio/piper-wasm): MIT (xem `vendor/piper/NOTICE.md`)
- [mp4box.js](https://github.com/gpac/mp4box.js): BSD-3-Clause, © GPAC
- [web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor): MIT; mô hình [RNNoise](https://github.com/xiph/rnnoise) (BSD-3-Clause) và [GTCRN](https://github.com/Xiaobin-Rong/gtcrn) (MIT; bản WASM kèm pffft theo giấy phép FFTPACK)
- [Tauri](https://tauri.app): MIT / Apache-2.0
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime): MIT — 1.31.1 đóng gói trong `web/vendor/onnx/` (AI tăng độ phân giải / xoá vật thể); bản 1.18.0 tải từ CDN cho Demucs / Piper
- Mô hình [Swin2SR](https://github.com/mv-lab/swin2sr) lightweight ×2 (Apache-2.0) và [MI-GAN](https://github.com/Picsart-AI-Research/MI-GAN) (MIT; bản ONNX của bên thứ ba chưa rõ giấy phép) đóng gói trong `web/vendor/models/`
- [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) và mô hình Selfie Segmenter: Apache-2.0 (tải từ Internet khi dùng *Tách nền AI*)
- [Demucs](https://github.com/facebookresearch/demucs) (MIT, Meta): mô hình HTDemucs bản ONNX từ [timcsy/demucs-web-onnx](https://huggingface.co/timcsy/demucs-web-onnx) (tải khi dùng *Tách giọng AI*)
- [transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0) và mô hình [Whisper](https://github.com/openai/whisper) (MIT) của OpenAI (tải khi dùng *Phụ đề tự động*)
- Mô hình giọng tiếng Việt Piper (vais1000, 25hours_single, vivos): theo giấy phép của từng bộ dữ liệu trên [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
