# MinkProCut 1.16.0 — Rà soát chuyên sâu và lộ trình cải tiến

> Ngày: 09/12/2026 · Phạm vi: **chỉ bản Windows** (Tauri + WebView2). Bản web chỉ còn dùng để phát triển / chạy kiểm thử, không phát hành (workflow GitHub Pages đã bỏ).
>
> ⚠️ **Lưu ý giấy phép khi thương mại hoá (vẫn còn mở):** (1) espeak-ng GPL-3.0 nằm trong `web/vendor/piper/piper_phonemize.js` mâu thuẫn với `LICENSE` “All rights reserved”; (2) giấy phép riêng của từng giọng Piper tiếng Việt. Chi tiết ở đầu `README.md` và `THIRD_PARTY_NOTICES.md` (mục 4.8 là con trỏ giấy phép của MI-GAN).

Tài liệu này gồm: (1) kết quả rà soát lần này, (2) đề xuất cải tiến cho cái đã có, (3) đề xuất cho cái sẽ có, (4) so sánh với phần mềm khác (bản rút gọn; bản đầy đủ ở [`SO_SANH.md`](SO_SANH.md) và [`BANG_DOI_CHIEU.md`](BANG_DOI_CHIEU.md)).

---

## 1. Kết quả rà soát

### Đã kiểm và đạt
| Hạng mục | Cách kiểm | Kết quả |
|---|---|---|
| Mã JavaScript (~20 nghìn dòng, `web/js`) | ESLint 9 với `no-undef`, `no-unreachable`, `no-dupe-keys`, `no-unused-vars`… | **0 lỗi**, không biến chưa khai báo, không mã không bao giờ chạy tới. 25 cảnh báo “biến thừa”: đã dọn 10 import thừa; 15 còn lại vô hại (tham số / biến tạm) |
| Chèn mã qua giao diện (XSS) | Rà từng chỗ dùng `innerHTML` / `html:` | Toàn bộ dùng dữ liệu nội bộ (biểu tượng, SVG hình dựng sẵn, tên giọng cố định); tên clip, phụ đề, văn bản người dùng đều đi qua `textContent` |
| Quyền Tauri | `capabilities/default.json` | Tối thiểu: hộp thoại lưu / mở, mở thư mục chứa file, nhớ cỡ cửa sổ. Ghi file chỉ trong phạm vi người dùng vừa chọn |
| Lệnh Rust | Đọc `src-tauri/src/lib.rs` | `sink_*`, `read_project` (chỉ `.mink`), `temp_*` (chỉ thư mục tạm riêng, so sánh thư mục cha nên chặn `..`), `ffmpeg_*` (một tác vụ một lúc, huỷ được). Không thấy đường nào ghi / chạy ngoài phạm vi |
| Tải FFmpeg riêng | Đọc `ffmpeg_core` + `cargo test` | SHA-256 kiểm tra trước khi giải nén, huỷ giữa chừng dọn file, 7/7 bài kiểm của crate đạt |
| Tài nguyên GPU / bộ nhớ ở mã mới (HDR, tăng độ phân giải, xoá vật thể) | Đọc đường đi mã | `VideoFrame` luôn `close()` sau khi mã hoá; bộ chuyển HDR dùng chung một bộ; mô hình ONNX có `releaseModel`; huỷ được ở từng ô / từng khung |
| Kiểm thử tự động | `tests/run_all.cjs` + CI | Lần gần nhất trên CI: **58 đạt / 0 hỏng / 2 bỏ qua** (trình duyệt) + Rust + build Windows (MSVC) đều xanh |

### Lỗi / điểm yếu tìm thấy và đã sửa trong lượt này
1. **Bộ lọc tham số FFmpeg có lỗ hổng nhỏ** (`ffmpeg_core::validate_args`): chặn `-vf`, `-filter`… nhưng **không chặn dạng có hậu tố luồng** như `-filter:v`, `-vf:0`, `-map:a`, `-f:v`. Giao diện hiện không bao giờ gửi các tham số này, nhưng nếu mã giao diện bị lợi dụng thì có thể nhờ bộ lọc `movie=` đọc file tương đối. **Đã sửa**: so tên tuỳ chọn *không kể hậu tố* và chặn mọi tuỳ chọn bắt đầu bằng `-filter` / `-lavfi`; thêm 5 ca vào bài kiểm.
2. **Dự phòng giải nén bằng PowerShell hỏng nếu đường dẫn chứa dấu `'`** (ví dụ tên người dùng `O'Brien`). **Đã sửa**: nhân đôi dấu `'`.
3. 10 import thừa (`toast`, `scopeDepth`, `dbDel`, `debounce`, `normalizeGain`, `applyH`, `attachHover`, `clipEnd`, `isRecording`…) — đã gỡ, không đổi hành vi.
4. Workflow `pages.yml` — đã gỡ theo yêu cầu (không có mã nào của ứng dụng phụ thuộc vào Pages).

### Rủi ro còn lại — chưa sửa, cần quyết định hoặc cần máy thật
| # | Rủi ro | Vì sao chưa làm | Đề xuất |
|---|---|---|---|
| R1 | **Chưa đo trên Windows có GPU thật** (4K, nhiều lớp, video dài; WebView2; NVENC / Quick Sync / AMF) | Môi trường kiểm thử chỉ có Chromium + SwiftShader | Dựng bộ dự án mẫu và đo thời gian xem trước / xuất / RAM; cần máy của bạn |
| R2 | **`csp: null`** trong `tauri.conf.json` | Ứng dụng có tải mô hình / thư viện từ `cdn.jsdelivr.net`, `huggingface.co`, `storage.googleapis.com` và dùng worker / WASM / `blob:`; một CSP chặt mà không thử trên WebView2 thật dễ làm hỏng tính năng | Soạn CSP theo danh sách nguồn thật (`default-src 'self'`, `connect-src` đúng 3 máy chủ trên, `worker-src blob:`, `script-src 'self' 'wasm-unsafe-eval'`) và thử từng tính năng trên bản Windows. Hiện chưa có lỗ XSS nên đây là **gia cố**, không phải sửa lỗi |
| R3 | **FFmpeg tải bản “latest” và mã SHA-256 lấy từ cùng nơi phát hành** | Mã kiểm chỉ chống file hỏng / bị cắt, **không chống nguồn bị chiếm** | Ghim một bản có ngày cố định (BtbN có bản gắn thẻ ngày) và ghi sẵn SHA-256 trong mã |
| R4 | **Bộ cài chưa ký số** → SmartScreen cảnh báo | Cần chứng chỉ (tốn tiền) | Mua chứng chỉ hoặc dùng dịch vụ ký (Azure Trusted Signing) trước khi phát hành rộng |
| R5 | **Dung lượng bộ cài tăng mạnh**: đo thật từ build CI 1.16.0 là `.exe` 41,6 MB / `.msi` 41,8 MB (1.15.0: 9,6 / 10,0 MB) do ~51 MB mô hình / WASM AI | Đã đo, chưa quyết định | Nếu muốn nhẹ lại: chuyển hai mô hình AI (36 MB) sang “tải khi dùng” như Demucs / Piper |
| R6 | **Hai vấn đề giấy phép** (ở đầu tài liệu) | Quyết định thương mại của bạn | Trước khi bán / phát hành rộng: thay phonemizer GPL (hoặc chọn GPL cho cả ứng dụng), rà từng giọng Piper |
| R7 | **AI chạy CPU một luồng**: tăng độ phân giải ≈ 4–5 nghìn điểm ảnh/giây, xoá vật thể 2–4 giây/khung | Giới hạn của WASM CPU; WebView2 chưa cô lập chéo nguồn (crossOriginIsolated) để bật đa luồng | Xem mục 2 (WebGPU / đa luồng) |
| R8 | **HDR chỉ tone-map về SDR**; dựng và xuất vẫn 8-bit | Chưa có đường 10-bit đầu cuối | Xem mục 3 |

---

## 2. Đề xuất cải tiến cho cái đã có

Xếp theo (giá trị ÷ công sức). Ký hiệu công sức: **S** ≤ vài giờ · **M** vài ngày · **L** hơn một tuần.

| # | Hạng mục | Hiện trạng | Đề xuất | Công sức |
|---|---|---|---|---|
| 1 | **Đo và tối ưu hiệu năng thật** | Chip tài nguyên có fps / ms / RAM, nhưng chưa có số liệu trên GPU thật | Thêm lệnh “Xuất báo cáo hiệu năng” (thời gian giải mã / dựng / mã hoá, RAM đỉnh) để bạn gửi lại từ máy thật; chọn tối ưu theo số đo | S–M |
| 2 | **AI nhanh hơn** (tăng độ phân giải, xoá vật thể) | CPU một luồng | (a) WebGPU của onnxruntime-web nếu WebView2 bật được; (b) bật `crossOriginIsolated` để có đa luồng WASM (cần tiêu đề COOP/COEP — trong Tauri làm bằng giao thức tuỳ chỉnh); (c) xoá vật thể: nhớ kết quả khung trước làm nền để giảm nhấp nháy | M–L |
| 3 | **Xoá vật thể trên video: ổn định theo thời gian** | Từng khung độc lập → có thể nhấp nháy | Dùng lại vùng đã tô của khung kề (tìm nền thật từ khung trước / sau trước, chỉ gọi AI cho phần còn thiếu) | M |
| 4 | **Tải FFmpeg an toàn hơn** (R3) | “latest” + SHA từ cùng nơi | Ghim bản + ghi sẵn SHA-256; hiển thị phiên bản đang dùng; nút “cập nhật” riêng | S |
| 5 | **CSP chặt** (R2) | `null` | Soạn và thử CSP như ở bảng R2 | S–M |
| 6 | **HDR đầu cuối** | Chỉ tone-map | Cho chọn “giữ HDR” khi xuất HEVC 10-bit qua FFmpeg tải riêng (cần đường dựng 16-bit / `rgba16float` trong compositor) | L |
| 7 | **Cập nhật tự động trong ứng dụng** | Tải zip tay | Plugin `tauri-plugin-updater` + nút “Kiểm tra bản mới” (cần khoá ký của Tauri) | M |
| 8 | **Khởi động nhanh hơn** | Nạp ~20 nghìn dòng ES module trực tiếp, không gói | Tách tải trì hoãn (`import()`) cho các công cụ nặng (AI, đa camera, node màu); đo trước-sau | M |
| 9 | **Xem trước hiệu ứng / chuyển cảnh động** | Tile có biểu tượng (đã có xem trước khi rê chuột ở một số nơi) | Phủ hết catalog, đệm ảnh xem trước | S–M |
| 10 | **Dọn 15 cảnh báo biến thừa còn lại** và đưa ESLint vào CI | Chỉ chạy tay | Thêm bước lint vào `test.yml` để không tái phát | S |
| 11 | **Hồi phục sự cố** | Có tự lưu + khôi phục dự án | Thêm “mở lại sau khi treo” có nhắc rõ ràng, giữ 3 bản tự lưu gần nhất | S |

---

## 3. Đề xuất cho cái sẽ có

Đã lọc theo hướng sản phẩm: **một bản Windows, gọn, riêng tư, mạnh với video ngắn tiếng Việt**.

| Ưu tiên | Tính năng | Lý do | Ghi chú |
|---|---|---|---|
| ★★★ | **Kho nội dung miễn phí bản quyền** (nhạc, hiệu ứng âm thanh, phông, video phủ — nguồn CC0 / giấy phép tự do, tải khi cần) | Khoảng cách lớn nhất so với CapCut / Filmora; người dùng video ngắn rất cần | Không làm chỉ bằng mã: phải rà từng nguồn và ghi nhận giấy phép |
| ★★★ | **Mẫu dự án / Brand kit** (bộ chữ – màu – logo – intro / outro, mẫu theo chủ đề) | Làm nội dung đều tay nhanh; CapCut mạnh ở đây | Đã có mẫu dựng sẵn; thêm lưu / chia sẻ mẫu dạng file `.mink-template` |
| ★★★ | **Xuất đăng thẳng** (TikTok / YouTube / Facebook) hoặc ít nhất preset + ảnh bìa + tiêu đề / mô tả | Rút ngắn quy trình | Đăng thẳng cần khoá API từng nền tảng; bắt đầu bằng preset + mở trang tải lên |
| ★★ | **Dịch + lồng tiếng tự động** (phụ đề → dịch → giọng đọc → khớp thời lượng) | Ghép các mảnh đã có (Whisper, dịch offline, Piper) thành một nút | Chỉ có giọng Piper tiếng Việt; thêm ngôn ngữ khác cần mô hình giọng |
| ★★ | **Dựng 10-bit / HDR thật** (xem mục 2.6) và **xuất ProRes có alpha** | Cho người làm chuyên nghiệp / VFX | Phụ thuộc đường 16-bit |
| ★★ | **Bộ xử lý nền “xếp hàng AI”** (chạy tăng độ phân giải / tách giọng / phụ đề trong nền, vừa dựng vừa chạy) | AI chậm nên cần chạy nền | Hàng đợi xuất đã có, mở rộng cho tác vụ AI |
| ★★ | **Proxy thông minh + bộ đệm dựng** (lưu kết quả dựng đoạn không đổi) | Dự án dài vẫn mượt | Cần số đo ở mục 2.1 để biết có đáng không |
| ★ | **Âm thanh vòm 5.1, hậu kỳ âm thanh nhiều kênh** | Chỉ cần cho quy trình phát sóng | Thấp ưu tiên |
| ★ | **Plugin hiệu ứng (GLSL gói trong file)** | Đã viết GLSL tự do trong máy; thiếu chia sẻ | Nhập / xuất gói hiệu ứng, không cần hệ sinh thái phức tạp |
| ✗ | Làm việc nhóm qua đám mây, hệ sinh thái plugin phức tạp, bản web phát hành | Trái hướng riêng tư / offline / một bản Windows | Không đặt làm mục tiêu |

---

## 4. So sánh với phần mềm khác (rút gọn, riêng Windows)

> Cột khác MinkProCut theo hiểu biết chung về các sản phẩm, **không kiểm chứng lại trong lượt này**; gói và giá của họ đổi thường xuyên. Bảng đầy đủ + nguồn giá: [`SO_SANH.md`](SO_SANH.md). “Có” là có chức năng, **không phải ngang chất lượng**.

| Tiêu chí | **MinkProCut 1.16.0** | CapCut (PC) | DaVinci Resolve | Premiere Pro | Filmora | Kdenlive |
|---|---|---|---|---|---|---|
| Giá | **Miễn phí, không hình mờ** | Miễn phí có giới hạn; gói Pro trả phí | Miễn phí; Studio trả một lần | Thuê bao | Miễn phí có hình mờ; trả phí | Miễn phí, mã nguồn mở |
| Tài khoản / mạng | **Không cần** (chỉ tải mô hình khi dùng) | Cần cho nhiều tính năng | Không (bản miễn phí) | Cần Adobe ID | Cần cho gói trả phí | Không |
| Dung lượng cài | Nhỏ (đo thật 1.16.0: **41,6 MB**; trước khi thêm AI là 9,6 MB) | Lớn | Rất lớn (vài GB) | Rất lớn | Lớn | Trung bình |
| Riêng tư (xử lý trên máy) | **Toàn bộ trên máy** | Nhiều AI chạy đám mây | Trên máy | Một phần đám mây | Một phần đám mây | Trên máy |
| Tiếng Việt: giọng đọc, phụ đề, chữ | **Mạnh nhất nhóm, offline** | Có (đám mây) | Yếu | Yếu | Một phần | Yếu |
| Kho hiệu ứng / chuyển cảnh | >2200 / ~600 (họ shader khác nhau ~170 / ~175) | Nhiều hơn, cập nhật liên tục | Chất lượng cao (Fusion) | Nhiều + chợ plugin | Rất nhiều (kho trả phí) | Vừa |
| Chỉnh màu | Đường cong, 3 vùng, HSL, scopes, **node**, LUT | Cơ bản–khá | **Chuẩn ngành** | Tốt (Lumetri) | Khá | Cơ bản |
| AI trên máy (tách nền, tách giọng, khử ồn, Whisper, dịch, xoá vật thể, tăng độ phân giải) | **Có, offline** — chậm, mô hình nhỏ | Mạnh hơn, chủ yếu đám mây | Mạnh (Studio), GPU | Mạnh (đám mây / GPU) | Mạnh, đám mây | Ít |
| Đa camera / đồng bộ âm thanh | Có (1.16.0) | Không | **Có (chuyên nghiệp)** | Có | Một phần | Một phần |
| Codec chuyên nghiệp (ProRes, DNx, 10-bit) | Qua FFmpeg tải riêng; **HDR chỉ tone-map** | Hạn chế | **Có đầy đủ** | Có đầy đủ | Hạn chế | Có (FFmpeg) |
| Kho nhạc / mẫu có sẵn | **Không** | **Rất lớn** | Ít | Có (Stock, trả phí) | **Rất lớn** | Không |
| Dự án nhiều giờ, 4K nhiều lớp | **Chưa đo** (rủi ro R1) | Tốt | **Rất tốt** | **Rất tốt** | Tốt | Tốt |
| Hệ điều hành | **Windows** | Windows / macOS / điện thoại | Windows / macOS / Linux | Windows / macOS | Windows / macOS | Windows / macOS / Linux |

### MinkProCut ở đâu so với họ
- **Thắng:** miễn phí thật sự, nhẹ, offline và riêng tư, tiếng Việt (giọng / phụ đề / chữ), bộ công cụ video ngắn trọn gói trong một cửa sổ, viết hiệu ứng GLSL trực tiếp.
- **Ngang tầm nhóm “dễ dùng” (CapCut, Filmora) về độ rộng chức năng** (theo bảng đối chiếu: 98/110 so với 91/109 và 94/109 — chỉ đo có / không, không đo chất lượng).
- **Thua rõ:** nội dung có sẵn (nhạc, mẫu, hiệu ứng), chất lượng và tốc độ AI so với đám mây, chỉnh màu / HDR / codec so với Resolve, độ chín và độ ổn định so với sản phẩm đã có hàng triệu người dùng, cộng đồng và hướng dẫn.
- **Chưa biết:** hiệu năng trên máy thật (R1). Đây là ẩn số lớn nhất của cả bản so sánh này.

### Nên chọn MinkProCut khi / nên chọn cái khác khi
| Nhu cầu | Gợi ý |
|---|---|
| Video ngắn tiếng Việt, máy yếu, không muốn tài khoản / thuê bao, cần riêng tư | **MinkProCut** |
| Cần mẫu, nhạc, hiệu ứng có sẵn và chấp nhận tài khoản / trả phí | CapCut hoặc Filmora |
| Chỉnh màu điện ảnh, hậu kỳ âm thanh, VFX | DaVinci Resolve |
| Quy trình chuyên nghiệp, làm việc nhóm, hệ sinh thái Adobe | Premiere Pro |
| Mã nguồn mở thật sự, đa nền tảng | Kdenlive |

---

## 5. Lộ trình gợi ý (theo thứ tự làm)

1. **Đo trên máy Windows thật** (R1) — mọi ưu tiên còn lại phụ thuộc vào số đo này.
2. **Chốt hai vấn đề giấy phép** (R6) và quyết định hướng thương mại (đóng / GPL).
3. **Gia cố an toàn nhỏ**: ghim FFmpeg + SHA (R3), CSP (R2), lint trong CI.
4. ~~Đo dung lượng bộ cài~~ (xong: 41,6 MB); cân nhắc chuyển mô hình AI sang “tải khi dùng”.
5. **Ký số + cập nhật tự động** (R4, mục 2.7) trước khi phát hành rộng.
6. **Kho nội dung miễn phí bản quyền + mẫu / Brand kit** — giá trị lớn nhất với người dùng cuối.
7. **AI nhanh hơn** (WebGPU / đa luồng) và **HDR đầu cuối** — làm sau khi có số đo.
