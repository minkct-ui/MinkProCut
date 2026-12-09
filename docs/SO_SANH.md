# MinkProCut so với các phần mềm dựng video khác (bản 1.16.0)

> Bài so sánh đọc nhanh. Bảng chi tiết từng tính năng (118 dòng) nằm ở [`BANG_DOI_CHIEU.md`](BANG_DOI_CHIEU.md).
> Ngày viết: 08/12/2026.

## Đọc trước: độ tin cậy của bài này

- **Cột MinkProCut** được kiểm bằng cách đọc mã nguồn và chạy kiểm thử (40 bài trình duyệt, đều đạt ở 1.13.0). Nhưng đa số bài kiểm chạy bằng Chromium không giao diện với clip dựng bằng mã, **chưa thử trên máy Windows có GPU thật, file video thật dài, dự án nhiều lớp 4K**. Đây là rủi ro lớn nhất và bài này không đo được.
- **Các phần mềm khác** (CapCut, DaVinci Resolve, Premiere Pro, Filmora, Kdenlive, Clipchamp) được đánh giá theo hiểu biết chung, có tra thêm giá trên mạng. Nguồn giá **mâu thuẫn nhau** (xem mục giá), nên coi là tham khảo, không phải bảng giá chính thức.
- **“Có” nghĩa là có chức năng, không phải ngang chất lượng.** Ví dụ cả hai đều “có tách nền AI”, nhưng mô hình chạy trên đám mây của CapCut và Resolve Studio được huấn luyện lớn hơn nhiều so với mô hình MediaPipe nhỏ chạy trên máy của MinkProCut. Danh sách tính năng do chính tôi chọn, nên điểm số dưới đây thiên về những gì MinkProCut đã nghĩ tới. Đừng đọc nó như một cuộc chấm điểm khách quan.

## Tóm tắt 30 giây

- **MinkProCut mạnh ở:** miễn phí hoàn toàn, nhẹ (bộ cài 41,6 MB ở 1.16.0 đo thật (9,6 MB ở 1.15.0, trước khi thêm ~51 MB tài nguyên AI) bộ cài), chạy offline và riêng tư (không đăng nhập, không gửi video lên máy chủ), chữ / phụ đề / giọng đọc tiếng Việt chạy trên máy, kho hiệu ứng rất lớn (hơn 2200 hiệu ứng, ~600 chuyển cảnh), viết được hiệu ứng bằng GLSL, đường cong tốc độ, chuẩn hoá độ to theo LUFS.
- **MinkProCut yếu ở:** chưa kiểm trên phần cứng và dự án thật, không có thư viện nhạc / mẫu bản quyền, HDR chỉ mới tone-map về SDR (không dựng / xuất HDR), hai tính năng AI mới của 1.16.0 (xoá vật thể, tăng độ phân giải) chạy bằng CPU nên chậm và kém mô hình đám mây, ProRes / DNxHD cần FFmpeg tải riêng. Cộng đồng, mẫu và nội dung có sẵn kém xa CapCut / Filmora.
- **Nên chọn MinkProCut khi:** cần một công cụ dựng gọn, miễn phí, không ràng buộc tài khoản, làm video ngắn kiểu CapCut (đặc biệt tiếng Việt), cài được trên máy yếu.
- **Nên chọn phần mềm khác khi:** cần chỉnh màu chuyên nghiệp (Resolve), làm việc nhóm hoặc quy trình phát sóng (Premiere, Resolve), cần thư viện nhạc / mẫu / hiệu ứng AI đám mây có sẵn (CapCut, Filmora), hoặc cần chạy trên macOS / Linux / điện thoại một cách chính thức (CapCut, Kdenlive, Filmora).

## Tổng quan

| | MinkProCut | CapCut | DaVinci Resolve | Premiere Pro | Filmora | Kdenlive | Clipchamp |
|---|---|---|---|---|---|---|---|
| Giá (tham khảo, nguồn mâu thuẫn) | **Miễn phí** | Bản miễn phí có giới hạn; Pro khoảng 10–20 USD/tháng tuỳ nguồn và nền tảng | Miễn phí; Studio khoảng 295 USD mua một lần | Khoảng 21–23 USD/tháng | Có bản miễn phí (có hình mờ); trả phí khoảng 5–20 USD/tháng tuỳ gói và nguồn | Miễn phí, mã nguồn mở | Miễn phí; trả phí khoảng 10 USD/tháng |
| Nền tảng | Windows (cài đặt) + trình duyệt | Windows, macOS, web, điện thoại | Windows, macOS, Linux | Windows, macOS | Windows, macOS, điện thoại | Windows, macOS, Linux | Windows, web |
| Cần tài khoản / mạng | Không (tải mô hình AI một lần khi dùng) | Có tài khoản cho nhiều tính năng | Không (miễn phí) | Có (Adobe ID) | Có tài khoản cho gói trả phí | Không | Có tài khoản Microsoft |
| Dung lượng cài | 41,6 MB ở 1.16.0 (đo thật; 9,6 MB ở 1.15.0 trước khi thêm AI) | Lớn (hàng trăm MB) | Rất lớn (vài GB) | Rất lớn | Lớn | Trung bình | Chạy trên web |
| Mã nguồn | Công khai trên GitHub nhưng **chưa có file giấy phép** (chưa phải mã nguồn mở theo nghĩa pháp lý) | Không | Không | Không | Không | Có | Không |
| Mạnh nhất | Gọn, riêng tư, tiếng Việt, kho hiệu ứng, GLSL | Video ngắn, mẫu, AI, nội dung có sẵn | Chỉnh màu, âm thanh Fairlight, VFX Fusion | Quy trình chuyên nghiệp, hợp tác, hệ sinh thái Adobe | Dễ dùng, nhiều mẫu và hiệu ứng AI | Linh hoạt, miễn phí, mã nguồn mở | Đơn giản, tích hợp Microsoft |

Nguồn giá đã tra (đều là trang tổng hợp / bên thứ ba, **chưa phải trang giá chính thức**, hãy xác nhận trước khi mua): [CapCut — bản Standard và Pro](https://capcut.com/resource/capcut-standard-vs-pro), [CapCut — vì sao giá khác nhau giữa điện thoại và máy tính](https://www.capcut.com/help/different-price-for-capcut-mobile-and-desktop), [DaVinci Resolve miễn phí và Studio (Adorama)](https://www.adorama.com/alc/davinci-resolve-free-vs-paid-studio/), [bảng giá 20 phần mềm dựng (Costbench)](https://costbench.com/software/video-editing/), [Filmora (Capterra)](https://www.capterra.com/p/186540/Filmora/pricing/). Kdenlive và Clipchamp không tìm được trang giá chính thức trong lần tra này.

## So theo nhóm tính năng

Số ô có chức năng trên tổng số dòng so sánh được trong từng nhóm (theo [`BANG_DOI_CHIEU.md`](BANG_DOI_CHIEU.md); cột khác MinkProCut theo hiểu biết chung, chưa kiểm trên bản hiện hành). Chỉ đo **có hay không**, không đo chất lượng.

| Nhóm | MinkProCut | CapCut | Resolve | Premiere | Filmora | Kdenlive |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| A. Dựng và timeline | 20/22 | 17/22 | 19/22 | 20/22 | 19/22 | 14/22 |
| B. Hình ảnh và chuyển động | 26/31 | 29/31 | 25/31 | 23/31 | 29/31 | 18/31 |
| C. Hiệu ứng, chuyển cảnh, màu | 12/14 | 10/14 | 11/14 | 10/14 | 10/14 | 6/14 |
| D. Chữ, phụ đề, đồ hoạ | 16/16 | 16/16 | 9/16 | 8/16 | 15/16 | 4/16 |
| E. Âm thanh | 11/13 | 9/13 | 8/13 | 9/13 | 10/13 | 3/13 |
| F. Xuất và phân phối | 13/14 | 10/14 | 13/14 | 13/14 | 11/14 | 12/14 |
| **Tổng (A–F)** | **98/110 ≈ 89%** | 91/109 ≈ 83% | 85/109 ≈ 78% | 83/109 ≈ 76% | 94/109 ≈ 86% | 57/109 ≈ 52% |

Cách đọc: MinkProCut đã phủ gần hết danh sách chức năng của nhóm phần mềm “dễ dùng” (CapCut, Filmora) và ngang các phần mềm chuyên nghiệp về **độ rộng** của chức năng. Con số này không nói được MinkProCut **dùng tốt bằng** chúng: độ mượt trên video dài, độ chín của từng tính năng, độ ổn định khi dự án lớn là những thứ chưa đo.

### Điểm nổi bật theo từng nhóm

- **Dựng và timeline:** nhiều track, nhóm, clip lồng, ripple / roll / slip, đường cong tốc độ, phím tắt kiểu CapCut có thể đổi. Từ 1.13.0 có menu **Cắt/nối** (nối clip liền kề, dồn khoảng trống, cắt bỏ đoạn In–Out ripple). Từ 1.16.0: **dựng đa camera** (phím 1–9, bake thành đoạn cắt, sửa lại được), **tự đồng bộ clip theo âm thanh**, sửa trực tiếp bên trong clip lồng.
- **Hình ảnh và chuyển động:** keyframe có đường cong Bezier, mặt nạ, tách nền AI (chỉ người), bám vật thể, ổn định hình, tự đổi khung theo chủ thể, ghi màn hình / webcam, khuôn mặt AI (làm đẹp, khử mắt đỏ, căn chỉnh, mắt to, thon mặt). Đã có nội suy khung cho slow-motion, bám mặt nạ / phối cảnh, bù rung thạch (jello), và (1.16.0) **AI xoá vật thể** + **AI tăng độ phân giải ×2** chạy trên máy bằng CPU (đếm là 🟡 vì chậm / hạn chế, không tính vào số ✅ ở trên).
- **Hiệu ứng, chuyển cảnh, màu:** kho hơn 2200 hiệu ứng / ~600 chuyển cảnh (họ shader thật sự khác nhau chỉ khoảng 170 hiệu ứng và ~175 chuyển cảnh, còn lại là biến thể), viết GLSL tự do, LUT, đường cong màu, cân bằng 3 vùng, HSL, khớp màu hai clip. Từ 1.16.0: **chỉnh màu theo node**, tone-map **HDR → SDR** (PQ / HLG; chưa dựng / xuất HDR đầu cuối), xuất 10-bit / ProRes / DNxHD qua FFmpeg tải riêng (không nằm trong bộ cài).
- **Chữ, phụ đề, đồ hoạ:** phụ đề tự động (Whisper chạy trên máy), dịch phụ đề offline, chỉnh theo từng từ, sửa video bằng cách tích dòng chữ, karaoke, 27 phông có sẵn, giọng đọc tiếng Việt offline. Đây là nhóm MinkProCut ngang CapCut và vượt hẳn các phần mềm chuyên nghiệp.
- **Âm thanh:** EQ, nén, chặn đỉnh, vang, chuẩn hoá LUFS, tách giọng / nhạc nền bằng AI (tải mô hình ~180 MB khi dùng), xoá khoảng lặng, dò nhịp, khử ồn. Từ 1.14.0: **gộp nhiều file âm thanh thành một, chia một file thành nhiều file, xuất MP3**. Thiếu: thư viện nhạc bản quyền, âm thanh vòm, tự đồng bộ âm thanh giữa nguồn.
- **Xuất:** MP4 / WebM (H.264, H.265, AV1, VP9 tuỳ máy), GIF, chuỗi PNG, âm thanh WAV / MP3 / M4A, hàng đợi xuất. ProRes / DNxHD / DNxHR / H.264-HEVC 10-bit qua FFmpeg tải riêng (bản Windows; chưa có alpha). Thiếu: đăng thẳng lên mạng xã hội.

## Thành thật về điểm yếu

1. **Chưa có số đo trên phần cứng thật.** Chưa biết MinkProCut chịu được dự án 4K nhiều lớp dài bao lâu trước khi giật hay hết bộ nhớ. Resolve, Premiere đã được tối ưu nhiều năm cho việc này.
2. **Kiến trúc trình duyệt / WebView2** nghĩa là bị giới hạn bởi codec của hệ điều hành và WebCodecs; xuất 10-bit / ProRes / DNxHD phải nhờ FFmpeg tải riêng (1.16.0), còn HDR mới tone-map về SDR, chưa xuất được HDR.
3. **Không có nội dung bản quyền đi kèm** (nhạc, mẫu, hiệu ứng âm thanh, video phủ). CapCut và Filmora có kho khổng lồ — với nhiều người dùng đây mới là lý do chọn phần mềm.
4. **AI chạy trên máy** thì riêng tư và miễn phí nhưng chậm hơn và kém chính xác hơn mô hình đám mây (tách nền, dịch, tăng độ phân giải, xoá vật thể — hai việc cuối đo thật ≈ 4–5 nghìn điểm ảnh/giây và 2–4 giây mỗi khung).
5. **Ít người dùng, ít hướng dẫn, chưa có cộng đồng.** Khi gặp lỗi lạ, không có diễn đàn hay video hướng dẫn như phần mềm lớn.
6. **Chỉ bản Windows chính thức.** macOS / Linux / điện thoại mới chạy qua trình duyệt; giao diện điện thoại mới kiểm bằng giả lập.

## Đề xuất nâng cấp (xếp theo giá trị / công sức)

**Nên làm trước (hợp hướng “gọn, riêng tư”, làm được bằng mã)**
1. **Đo thật trên Windows có GPU:** dựng bộ dự án mẫu (4K, 10–30 phút, nhiều lớp) và đo thời gian xem trước / xuất / RAM. Việc này quyết định mọi ưu tiên khác, nên làm đầu tiên (cần máy của bạn).
2. ✅ **Tự đồng bộ âm thanh giữa các nguồn** (tương quan chéo) — xong 1.16.0: khớp tiếng của camera và micro rời, tiện cho quay hai máy.
3. ✅ **Dựng đa camera** — xong 1.16.0 (chọn góc bằng phím 1–9). Chưa thử với nhiều clip dài / 4K.
4. ✅ **Slow-motion mượt** — nội suy khung theo chuyển động đã xong (1.15.0, nâng cấp 1.16.0); chưa thử trên video máy thật.
5. **Thêm file `LICENSE` và `THIRD_PARTY_NOTICES`:** kho đang công khai nhưng không có giấy phép, và bản đóng gói có thành phần của bên thứ ba (lamejs LGPL-3.0, MediaPipe, ONNX, Piper, phông chữ…). Cần chọn giấy phép và ghi nhận đủ trước khi phát hành rộng.
6. **Cập nhật tự động trong ứng dụng** (bản Windows) và **nút “Kiểm tra bản mới”** để người dùng không phải tải lại zip.
7. **Dựng thêm CI cho macOS / Linux** (Tauri hỗ trợ sẵn): mở rộng thêm người dùng mà ít tốn công; chưa ký số nên hệ điều hành sẽ cảnh báo.

**Làm sau (tốn công hơn hoặc cần quyết định)**
8. ✅ **Xuất ProRes / DNxHD / 10-bit** qua FFmpeg tải riêng — xong 1.16.0 (chưa có alpha; phần tải FFmpeg trên Windows thật chưa thử).
9. **Kho nhạc và hiệu ứng âm thanh miễn phí bản quyền** (nguồn CC0 / giấy phép tự do): cần rà soát từng nguồn, không thể làm chỉ bằng mã.
10. ✅ **Tăng độ phân giải / xoá vật thể bằng AI** (mô hình ONNX nhỏ chạy trên máy) — xong 1.16.0 như một tính năng phụ: chậm (CPU một luồng), video có thể nhấp nháy. Việc tiếp theo nếu muốn nhanh hơn: WebGPU / đa luồng (cần COOP/COEP trong Tauri).
11. **Tối ưu cảm ứng cho điện thoại** và thử trên máy thật.

**Không nên đặt làm mục tiêu:** làm việc nhóm qua đám mây (trái hướng riêng tư / offline), hệ sinh thái plugin phức tạp.

## Gợi ý chọn phần mềm

| Nhu cầu | Gợi ý |
|---|---|
| Video ngắn TikTok / Reels, tiếng Việt, máy yếu, không muốn tài khoản | **MinkProCut** |
| Cần mẫu / nhạc / hiệu ứng AI có sẵn, chấp nhận tài khoản và trả phí | CapCut hoặc Filmora |
| Chỉnh màu điện ảnh, hậu kỳ âm thanh, VFX | DaVinci Resolve |
| Quy trình chuyên nghiệp, làm việc nhóm, hệ sinh thái Adobe | Premiere Pro |
| Miễn phí, mã nguồn mở thật sự, macOS / Linux | Kdenlive (hoặc MinkProCut qua trình duyệt) |
| Dựng nhanh trên Windows / web, đã dùng Microsoft 365 | Clipchamp |

## Cách tự kiểm lại bài này

- Mỗi dòng cột MinkProCut ở `BANG_DOI_CHIEU.md` trỏ tới chức năng có thể thử trong ứng dụng; các kiểm thử tự động nằm ở `tests/browser/*.cjs` (xem `tests/README.md`).
- Với các phần mềm khác, hãy mở trang chính thức của từng hãng để xác nhận gói và giá hiện hành trước khi dựa vào bài này để quyết định mua.
