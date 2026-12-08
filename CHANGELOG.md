# Nhật ký thay đổi

## 1.16.0 — Nâng cấp slow-motion / rolling-shutter / tracking, các việc còn lại của lộ trình
- **🎛 Chỉnh màu theo node (kiểu DaVinci Resolve):** hiệu ứng mới “Chỉnh màu theo node” (`nodegrade`) giữ một đồ thị node (`core/nodes.js`). Node màu = bộ chỉnh màu ĐẦY ĐỦ như tab Màu (sáng, tương phản, bão hoà, đường cong, cân bằng 3 vùng, HSL 8 dải, độ nét…) + **bộ chọn vùng (qualifier)** theo sắc / bão hoà / độ sáng (có đảo, độ mềm, xem mặt nạ trắng-đen) + mức trộn; node trộn nhận 2–4 đầu vào (trung bình có trọng số / cộng / screen / nhân, hệ số từng đầu vào). Nối tiếp, song song, bỏ qua node tắt, chặn vòng lặp, tối đa 24 node. Dựng bằng các lượt shader riêng (`NODE_FS`, `MIXER_FS`), bộ đệm giải phóng đúng lúc (kiểm thử: không rò FBO). Giao diện nằm ngay trong tab Màu: sơ đồ node (nhấp để chọn), + Nối tiếp / + Song song / Xoá / Làm đầu ra, bảng chỉnh node đang chọn. Kiểm thử `nodegrade.cjs` (điểm ảnh: 1 node ≡ chỉnh màu clip, nối tiếp, qualifier, mặt nạ, trộn…) và `nodegrade_ui.cjs`. **Giới hạn:** chưa kéo-thả dây nối trực tiếp (chọn đầu vào bằng ô chọn), chưa có keyframe cho tham số node, chưa có qualifier theo vùng không gian (power window — dùng mặt nạ của clip), dựng trong không gian 8-bit sRGB (không phải ACES / không quản lý màu theo cảnh).
- **🎞 Xuất chuyên nghiệp qua FFmpeg tải riêng (ProRes / DNxHD / DNxHR / 10-bit):** định dạng mới “Chuyên nghiệp” trong hộp thoại Xuất. Ứng dụng dựng MP4 trung gian bitrate cao rồi chuyển mã: ProRes 422 Proxy / LT / 422 / HQ / 4444, DNxHR LB / SQ / HQ / HQX / 444, DNxHD 36–185x (chỉ 1920×1080), H.264 High 10, HEVC Main 10; âm thanh PCM 16-bit trong .mov. FFmpeg KHÔNG nằm trong bộ cài: nút “Tải FFmpeg” (~180 MB, kiểm SHA-256, giải nén vào dữ liệu ứng dụng, có thể gỡ) hoặc dùng bản đã có trong PATH. Lõi Rust `ffmpeg_core` (không phụ thuộc thư viện ngoài; 7 kiểm thử đơn vị), lệnh chỉ nhận tập tham số đã định sẵn, đường dẫn đầu vào chỉ là file tạm của ứng dụng, đầu ra là đường dẫn người dùng vừa chọn khi Lưu; huỷ được, dọn file tạm. Bản web: lưu MP4 trung gian + hiện lệnh FFmpeg tương đương. Kiểm thử `tests/browser/ffmpeg_pro.cjs` chạy FFmpeg thật + ffprobe cho cả 12 định dạng. **Giới hạn:** dựng hình bên trong là 8-bit nên “10-bit” chỉ cho đúng định dạng, không tăng dải động, không HDR; chưa có kênh alpha; phần tải / giải nén FFmpeg trên Windows thật chưa thử (bản dựng Windows trên CI biên dịch lõi Rust lần đầu). Xem THIRD_PARTY_NOTICES (FFmpeg bản GPL tải theo yêu cầu).
- **🐌 Slow-motion (nâng cấp):**
  - **Clip phát ngược** nay được nội suy khung (xuất file): `ReverseFrameReader.peekNext()` trả khung kế tiếp theo thời gian nguồn; kiểm thử: hộp chạy ngược với bước đều.
  - **Xem trước khi tạm dừng / tua** dùng khung kế tiếp THẬT + chuyển động (giống xuất file), cả clip xuôi lẫn ngược: `tools/interp_still.js` (`StillInterp`, giải mã bất đồng bộ rồi dựng lại khung). Lúc đang phát vẫn là bản gần đúng (trộn khung trước–hiện tại, trễ một khung nguồn); clip phát ngược đang phát chưa được nội suy.
  - **Giảm bóng mờ:** vector chuyển động có độ chính xác dưới pixel (parabol quanh đáy SAD) và shader tự rơi về khung gần hơn ở chỗ che khuất / vector sai (khối khớp kém VÀ hai mẫu đã dịch vẫn khác hẳn nhau); độ khớp từng khối (`fit`) truyền sang shader qua texture RGBA32F.
  - **Sửa lỗi:** đường xem trước dùng chung khoá texture `i:` với đường xuất / tạm dừng nên có thể hỏng nếu xuất xong rồi mới phát; đã tự tạo bản lưu khung khi thiếu.
- **🫧 Bù rung thạch theo hàng (jello):** Ổn định hình → ô “Bù rung thạch” thêm hiệu ứng mới `jellofix` (6 tham số = 3 sóng cos ngang + 3 dọc theo vị trí hàng, keyframe từng khung). Ước lượng (`tools/jello.js`): đo dịch chuyển 8 dải ngang giữa các khung bằng blockFlow, trừ dịch chuyển chung, tích phân có rò rồi chiếu lên 3 sóng. Lia đều / xiên tuyến tính không bị tính nhầm (đó là việc của `rsfix`). Giới hạn: chỉ xấp xỉ 3 sóng thấp theo hàng; rung rất nhanh trong một khung hoặc cảnh ít vân sẽ bù không hết.

- **🎯 Bám mặt nạ:** Inspector → Mặt nạ → “Bám mặt nạ theo vật” (clip video có mặt nạ hình hoặc vẽ tay): mặt nạ đi theo vật trong chính video (vd. làm mờ biển số xe đang chạy). Ghi `clip.maskKeys` (theo thời gian của clip): hình → x, y (+ rộng, cao khi phóng, xoay khi xoay); vẽ tay → dịch / xoay / phóng quanh tâm. Gỡ bằng “Gỡ bám mặt nạ”. Kiểm thử (`tracker_adv.cjs`): cảnh phẳng có camera phóng + xoay + trượt, mặt nạ bám thanh sáng — trọng tâm lệch ≤ 3 px / 160, hướng xoay -17,1° so với -17,7° thật, diện tích đúng tỉ lệ.
- **📐 Bám phối cảnh:** ô “Bám phối cảnh” trong Bám vật thể: bám 4 vùng quanh clip phủ → giải homography từng khung (DLT, `tools/homography.js`) → tách thành x / y / xoay / phóng của clip + hiệu ứng mới `perspwarp` (độ méo cắt a, b; nghiêng hx, hy; tâm cx, cy). Trên cảnh dựng bằng homography (xoay 24° + phóng + nghiêng), IoU của lớp phủ với tứ giác thật ≥ 0,87 ở mọi mốc, so với 0,62 khi chỉ bám xoay / phóng. Chỉ đúng khi 4 vùng cùng nằm trên một mặt phẳng.
- **Sửa lỗi có từ trước — mặt nạ vẽ tay bị lật dọc:** điểm mặt nạ (y xuống, khớp ảnh trong ô vẽ) bị lấy mẫu ngược chiều do texture nạp với UNPACK_FLIP_Y; nay nạp đúng chiều. Trước đây mặt nạ chỉ đối xứng theo trục dọc (hình vuông giữa khung) mới không lộ lỗi. Có kiểm thử riêng (D) trong `tracker_adv.cjs`.
- **Bộ bám điểm:** mẫu thích nghi nhanh hơn và biên kẹp hẹp hơn khi bám phối cảnh (mất dấu 65% → 0% trên cảnh thử).

- **🧩 Sửa trực tiếp bên trong clip lồng:** nhấp đúp clip lồng (hoặc nút ✏ ở nhóm Clip, hoặc **Ctrl+Alt+Enter**) → timeline / inspector / xem trước chuyển vào bên trong (thời gian tính từ 0 của clip lồng, đầu phát tự đổi theo), có thanh “Đang sửa bên trong” + nút Thoát; vào được nhiều tầng. Cách làm: `state.project` thành dự án-nhìn dùng chung media / cỡ khung nhưng `tracks` = `inner.tracks` của clip lồng nên **mọi thao tác sẵn có (tách, dời, hiệu ứng, keyframe, thêm media…) chạy y nguyên**; lịch sử hoàn tác tách riêng và khi thoát gộp thành MỘT bước hoàn tác của dự án gốc; lưu tự động / lưu file dùng `rootProject()`, mở hộp thoại Xuất tự thoát về dự án gốc, mở dự án khác gỡ phạm vi. Thoát: nếu clip lồng đang hiện trọn nội dung thì tự dài / ngắn theo nội dung mới (nếu phía sau đã có clip khác thì báo và giữ nguyên). Kiểm thử `nest_edit.cjs`.
- **✒ Mặt nạ vẽ tay: tay cầm Bezier riêng từng điểm + keyframe điểm:** chọn một điểm → hiện hai tay cầm (kéo để uốn cong, mặc định đối xứng, giữ **Alt** kéo riêng); nút **Góc nhọn / Mượt / Tự động** (bỏ tay cầm riêng, quay về “Độ cong cạnh” chung). Điểm lưu dạng `[x, y, ix, iy, ox, oy]` (tay cầm là vector tương đối) — dự án cũ `[x, y]` dựng y hệt trước (có kiểm thử đối chiếu bản cũ). **Keyframe điểm** (`mask.pointKeys`): “◆ Thêm keyframe ở đầu phát”, kéo điểm ở thời điểm khác sẽ tự tạo keyframe, giữa các keyframe hình được nội suy tuyến tính (cả toạ độ lẫn tay cầm); thêm / xoá điểm áp cho mọi keyframe; xem trước và xuất đều dựng theo thời gian. Kiểm thử `maskbezier.cjs` (đường Bezier, nội suy, dựng WebGL, kéo tay cầm bằng chuột thật).
- **⌨ Phím / thao tác CapCut còn thiếu (đã làm hết danh sách cũ):** `A` công cụ chọn, `B` **dao cắt** (bấm lên clip để cắt tại điểm bấm, hít dính với đầu phát, clip cùng nhóm cắt cùng lúc; nút trên thanh công cụ + con trỏ chữ thập); `P` **nam châm track chính** (khoảng trống trên track chính tự dồn khít sau khi xoá / dời / cắt tỉa; bật là dồn ngay; nhớ lựa chọn giữa các lần mở); `~` (hoặc `` ` ``) **liên kết / bỏ liên kết hình ↔ tiếng** (chọn video là tự kéo theo âm thanh đã tách từ nó — cùng nguồn, cùng vị trí — rồi nhóm lại); **phụ đề: `Enter` trong ô chữ = tách dòng tại con trỏ** (cắt thời gian theo ranh giới từ nếu có mốc từng từ, không thì theo tỉ lệ ký tự; chữ tiêu đề thường vẫn xuống dòng bình thường) và **`Ctrl+Enter` = gộp với dòng sau** (dòng cuối gộp với dòng trước, giữ mốc từng từ); **Thay clip** (Inspector → Cơ bản / Âm thanh): đổi nguồn media nhưng giữ vị trí, hiệu ứng, màu, hoạt ảnh, mặt nạ, keyframe (ảnh ↔ video được, cắt bớt độ dài nếu media mới ngắn hơn, không cho thay hình bằng âm thanh). Kiểm thử `capcut_keys2.cjs` (gõ phím và bấm chuột thật).

## 1.15.0 — RGB parade, tracking xoay / phóng to, bù rolling-shutter, mô hình mặt đóng gói sẵn, làm mượt slow-motion
- **📊 RGB parade** trên khung xem trước: nhấp vào biểu đồ để quay vòng histogram → waveform → **parade** → vectorscope. Ba cột R / G / B cạnh nhau theo vị trí ngang của ảnh.
- **🎯 Tracking xoay + phóng to:** ngoài X/Y, bám thêm góc xoay và tỉ lệ từ **hai điểm neo** (phép biến đổi đồng dạng), ghi thành keyframe. Chọn điểm neo ưu tiên vùng nhiều vân và còn chỗ trong khung; điểm trượt ra mép khung thì báo mất dấu. Chưa bám mặt nạ / phối cảnh.
- **🎞 Bù rolling-shutter** (Ổn định hình → ô “Bù méo thạch”, chọn thời gian đọc cảm biến): hiệu ứng mới `rsfix` làm nghiêng ảnh tỉ lệ theo hàng quét, hệ số lấy từ vận tốc cảnh từng khung. Chỉ bù méo nghiêng, chưa bù “jello”.
- **🧠 Mô hình nhận diện mặt đóng gói sẵn:** MediaPipe Tasks Vision 0.10.21 (thư viện + wasm), Face Landmarker và Selfie Segmenter nay nằm trong `web/vendor/mediapipe/` (~14 MB chưa nén) nên chạy **offline**; nếu thiếu file thì tự quay về tải từ mạng như trước. Tự đổi khung theo mặt dùng Face Landmarker, **không còn phụ thuộc `FaceDetector` của trình duyệt** (máy thật thường không có). Giấy phép: `THIRD_PARTY_NOTICES.md`.
- **🐌 Làm mượt slow-motion:** thêm lựa chọn nội suy khung cho clip chậm (Inspector → “Làm mượt slow-motion”: Tắt / Pha khung / Theo chuyển động): ước lượng chuyển động theo khối 4 px trên ảnh xám 128×72, tìm ±14 px, tự phát hiện cảnh cắt, dịch khung bằng shader. Khi xuất dùng đúng khung kế tiếp; khi xem trước là bản gần đúng.
- **✅ Bộ kiểm thử tổng hợp** `tests/run_all.cjs` (phân loại assert / chỉ-lỗi / hỏng / bỏ qua, thoát mã ≠ 0 nếu hỏng) và **CI chạy cho mọi pull request** (`.github/workflows/test.yml`). Kiểm thử mới: `face_local`, `tracker`, `rollingshutter`, `interp`; `scopes` và `reframe_rot` có assert.
- **Sửa tài liệu:** `BANG_DOI_CHIEU.md` hết mâu thuẫn về số hoạt ảnh clip (đếm lại từ mã: 39 vào / 39 ra / 26 lặp) và đếm lại số dòng có / một phần / chưa có; `DE_XUAT_NANG_CAP.md` có biển báo “tài liệu lịch sử” và sửa các dòng sai rõ nhất.
- **Giới hạn nói thẳng:** mọi thứ mới chỉ thử trên Chromium + SwiftShader, chưa thử GPU thật hay video quay thật. Nội suy: xem trước chỉ gần đúng, chưa hỗ trợ clip phát ngược, chuyển động nhanh / che khuất vẫn bóng mờ. Chỉ 8 / 46 bài kiểm thử có assert. **Dung lượng bộ cài tăng** (đo thật từ CI: 9,6 MB `.exe` / 10,0 MB `.msi`; 1.14.0 là 3,5 / 4,0 MB). Hai vấn đề giấy phép chờ chủ dự án quyết định (espeak-ng GPL-3.0 trong `piper_phonemize.js`; giấy phép từng giọng Piper).

## 1.14.0 — Công cụ file âm thanh, xuất MP3, bài so sánh
- **🎵 Công cụ file âm thanh** (menu Cắt/nối → “Gộp / chia file âm thanh, lưu MP3…”): hai thẻ.
  - **Gộp nhiều file → 1:** thêm file từ máy hoặc từ thư viện dự án, sắp thứ tự bằng ↑ ↓, chọn khoảng lặng giữa các file và/hoặc chồng mờ (crossfade), lưu thành **MP3 / WAV / M4A** hoặc thêm thẳng vào timeline. Khác tần số lấy mẫu hay mono / stereo vẫn ghép được (tự quy về 44,1 kHz stereo).
  - **Chia 1 file → nhiều:** mỗi N giây · chia đều N phần · theo mốc thời gian (`1:30, 3:05, 200`) · tại khoảng lặng (đoạn quá ngắn tự gộp vào đoạn bên cạnh). Có danh sách xem trước các phần; lưu tất cả vào **một file .zip** (từng phần MP3 / WAV / M4A) hoặc thêm các phần vào timeline.
- **Nút “🎵 Chỉ MP3”** trong hộp thoại Xuất (cạnh Chỉ WAV, Chỉ AAC): trộn âm thanh dự án (có chuẩn hoá độ to nếu bật) rồi mã hoá MP3 theo kbps đã chọn.
- **Bộ mã hoá MP3:** [lamejs 1.2.1](https://github.com/zhuker/lamejs) (LGPL-3.0), để nguyên bản trong `web/vendor/lamejs/` cùng giấy phép và ghi chú; nạp bằng thẻ `<script>` riêng khi cần, thêm khoảng 156 KB, không ảnh hưởng thời gian khởi động.
- **Sửa:** chân hộp thoại Xuất tự xuống dòng khi nhiều nút (không còn tràn mất chữ).
- **Bài so sánh** [`docs/SO_SANH.md`](docs/SO_SANH.md) với CapCut, DaVinci Resolve, Premiere Pro, Filmora, Kdenlive, Clipchamp — kèm điểm mạnh / yếu thật, giá tham khảo (nguồn mâu thuẫn, nói rõ), lộ trình đề xuất. Bảng chi tiết `docs/BANG_DOI_CHIEU.md` được cập nhật (một số dòng cũ đã lỗi thời nay sửa lại: làm đẹp khuôn mặt, khử mắt đỏ, kho hiệu ứng, lớp phủ, xuất MP3; số liệu tổng: 96 có / 6 một phần / 13 chưa có).
- **Đính chính:** bản 1.13.0 ghi nhầm là “chưa tự cắt khoảng lặng” — tính năng này có từ trước (Inspector → clip âm thanh → “Xoá khoảng lặng tự động”).
- Kiểm thử mới: `audiofile.cjs` (13 kiểm tra: gộp 2 file → MP3 đúng thời lượng 5 s, khoảng lặng 1 s → 6 s, chồng mờ 1 s → 4 s, WAV, thêm vào timeline, chia theo giây / mốc / số phần → .zip có đủ file MP3 mỗi phần 1 s, chia tại khoảng lặng, “Chỉ MP3” ở hộp thoại xuất; giải mã lại MP3 bằng Chromium thật).
- **Giới hạn nói thẳng:** chưa thử với file mp3 / video thật dài (test dùng sóng sin sinh bằng mã + MP3 do chính công cụ tạo); MP3 mã hoá bằng JavaScript nên chậm hơn bản gốc (vài giây cho mỗi phút âm thanh trên máy yếu); chia theo khoảng lặng dùng ngưỡng cố định (có thể chỉnh dB); xuất âm thanh chưa có thẻ ID3 (tên bài, nghệ sĩ).

## 1.13.0 — Cắt – nối video & âm thanh, gom biến thể gọn hơn
- **✂ Menu “Cắt/nối ▾”** trên thanh timeline: gom mọi thao tác cắt – nối vào một chỗ (kèm phím tắt hiển thị bên phải). Các nút cũ vẫn giữ nguyên.
  - **Nối clip liền kề** (`Ctrl+J`): chọn 1 clip → nối với clip liền sau; chọn nhiều → nối các cặp liền kề đều đang chọn; không chọn gì → nối mọi chỗ cắt nằm đúng ở đầu phát. Chỉ nối được các mảnh *thật sự liền mạch* (cùng file nguồn, liền trên timeline, liền vị trí trong file gốc, cùng thông số hiệu ứng / màu / âm lượng / tốc độ); không thì báo rõ lý do. Keyframe của hai mảnh được ghép lại — sau khi tách rồi nối, đường cong keyframe trở về đúng như trước khi tách (đã kiểm).
  - **Dồn khoảng trống** (`Ctrl+Shift+J`): trên track của clip đang chọn, hoặc track chính nếu không chọn gì.
  - **Cắt bỏ đoạn In–Out & dồn lại** (`Ctrl+Shift+X`): bỏ đoạn giữa điểm In (`I`) và điểm Out (`O`) trên **mọi** track chưa khoá, kéo phần sau lên để hình – tiếng vẫn khớp, dời mốc đánh dấu theo, đặt đầu phát về chỗ cắt; hoàn tác được trong một bước.
  - **Làm mượt chỗ nối âm thanh:** fade 40 ms ở mép các clip có tiếng (chống tiếng “tách” khi cắt).
  - **Nối tiếp mọi media chưa dùng vào cuối:** nhập một loạt file xong, một cú bấm là dựng thành chuỗi (video / ảnh vào track chính, nhạc vào track âm thanh).
  - Menu cũng chứa Tách / Tách mọi track / Xoá bên trái / bên phải / Xoá & dồn / Tách âm thanh, để khỏi phải nhớ nút nằm đâu.
- **Gom biến thể gọn hơn:** (1) biến thể chỉ khác **màu** nay hiện thành hàng **chấm màu** nhỏ trong họ (bấm chấm = áp dụng ngay màu đó); chỉ biến thể khác thật sự mới còn là ô; (2) tìm kiếm cũng gộp theo họ (▾ +N) thay vì trải phẳng; (3) mở một họ sẽ tự thu gọn họ đang mở (accordion); (4) trong Inspector, mỗi hiệu ứng / chuyển cảnh có ô chọn **biến thể** để đổi tại chỗ mà không phải xoá rồi thêm lại; danh sách chuyển cảnh trong Inspector chỉ liệt kê họ.
- Kiểm thử mới: `joincut.cjs` (15 kiểm tra: tách–nối khớp từng giây, keyframe khôi phục đúng, từ chối nối khi không liền mạch, dồn khoảng trống, cắt In–Out trên cả video + nhạc kèm hoàn tác, fade, nối media chưa dùng, menu + phím tắt); `family_ui.cjs` mở rộng (chấm màu, tìm kiếm gộp họ, accordion, ô chọn biến thể ở Inspector).
- **Giới hạn nói thẳng:** nối clip chỉ áp dụng cho mảnh vốn liền mạch (không “nối hai file khác nhau thành một clip” — dùng *Clip ghép* `Alt+G` cho việc đó); cắt In–Out bỏ qua track đang khoá (có báo); việc tự cắt khoảng lặng đã có từ trước (Inspector → clip âm thanh → “Xoá khoảng lặng tự động”), không nằm trong menu Cắt/nối. *(Bản ghi 1.13.0 ban đầu ghi nhầm là chưa có.)*

## 1.12.0 — Chỉnh dáng mặt, gói Trending, kiểm thử toàn bộ
- **🪄 Chỉnh dáng mặt** (Khuôn mặt AI): **Mắt to** và **Thon mặt / V-line**. Hai hiệu ứng warp mới `Mắt to (theo vị trí mắt)` và `Thon mặt / V-line (theo khuôn mặt)` (nhóm Làm đẹp) nhận vị trí hai mắt / trục mặt / cằm từ bộ dò khuôn mặt, ghi thành keyframe nên đi theo mặt khi chuyển động. Đo trên ảnh chân dung công cộng ở mức 60%: độ mở mắt ×1,35, bề rộng hàm ×0,95 (vùng ảnh hưởng thu hẹp để không làm cong nền). **Đây là warp đơn giản quanh điểm mốc, không phải liquify theo lưới mặt** — dùng mức nhẹ; nên “Căn chỉnh khuôn mặt” trước cho mặt thẳng; chưa thử mặt nghiêng mạnh / nhiều mặt.
- **Hiệu ứng dựng sẵn nay có tối đa 6 tham số** (`p0..p5`; gói trong Kho vẫn ≤ 4).
- **Gói “Trending”** (`tools/store/fx_d6.py`) — 12 họ hiệu ứng MỚI (mỗi họ một thuật toán riêng, chỉ kèm vài biến thể): Quét Time Warp, Sóng lá cờ, Sắc sai ống kính, Quầng đỏ phim (Halation), Sao 4 cánh trên vùng sáng, Giật khung (Stutter), Kính lúp di chuyển, Vạch tốc độ Manga, Sắp xếp điểm ảnh (Pixel sort), Xoáy ảo giác (Trippy), Mờ ảo điện ảnh (Pro-Mist), Camera giám sát (CCTV); và 9 họ chuyển cảnh MỚI: Cuộn phim, Lật trang, Ép dẹt, Kéo giãn xuyên, Zoom RGB đấm, Ảnh rơi Polaroid, Quét khe thời gian, Lật dải rèm. Tất cả xem ảnh mẫu bằng mắt và sửa các lỗi (halation cháy trắng, trippy không hiện do tham số trùng tên hàm `mix`, polaroid bị lật gương, quét khe lệch quá…).
- **Ghi chú “trending”:** danh sách chọn theo các kiểu đang thấy nhiều trên video ngắn (tham khảo công khai), tự viết lại shader, không chép tài nguyên của CapCut. Không có số liệu xếp hạng chính thức nên “thịnh hành” là nhận định, không phải thống kê.
- **Kiểm thử lượt cuối:** 39/39 bài trong `tests/browser/` đạt (không lỗi trang, biên dịch 2117 hiệu ứng + 471 chuyển cảnh của Kho: 0 lỗi, 0 ảnh đen); đã chạy thử trên chính trang web đã deploy (tải mô hình khuôn mặt + xoá phông từ CDN, dò mặt, ra mặt nạ người). Chưa thử Windows / điện thoại / GPU thật.

## 1.11.0 — Nút Dừng / Về đầu, chuyển cảnh cộng đồng, công cụ khuôn mặt AI
- **⏹ Nút Dừng** (cạnh Phát): dừng và quay về chỗ bắt đầu phát; khi đang dừng, bấm lần nữa để về điểm vào / đầu dự án. Phím `Shift+K`. Nút ⏮ nay cũng cuộn timeline về đầu.
- **⇤ Về đầu (nổi)** trên timeline: hiện khi bạn đã cuộn / phát xa khỏi đầu (video dài), bấm để nhảy về 0:00 và cuộn lại đầu. Phím tắt `Home` vẫn dùng được.
- **120 chuyển cảnh cộng đồng** từ [gl-transitions](https://github.com/gl-transitions/gl-transitions) (chỉ lấy giấy phép MIT / BSD / CC0), gói mới **“Chuyển cảnh cộng đồng”** trong Kho. Bộ chuyển đổi `tools/store/gl_d.py` đổi uniform thành tham số / màu; **tên tác giả + giấy phép từng chuyển cảnh nằm ở `docs/CREDITS_GL_TRANSITIONS.md`**. Bỏ các shader dùng ảnh phụ hoặc đặt tên trùng hàm lõi (không dùng được).
- **🧑‍🎤 Khuôn mặt AI** (Inspector → clip video / ảnh → tab Cơ bản): chạy trên máy bằng MediaPipe Face Landmarker (478 điểm gồm mống mắt; mô hình ~3,7 MB tải 1 lần rồi lưu cache; hình không gửi đi):
  - **✨ Làm đẹp tự động:** dò mặt → đo độ sáng da thật → chọn mức **Trắng da** hợp lý (da đã sáng thì nâng ít, tránh cháy) → thêm *Làm đẹp da* + *Trắng da* (+ *Khử mắt đỏ* tự động nếu bật).
  - **👁 Khử mắt đỏ theo vị trí mắt:** tìm tâm hai mắt từng khung, chỉ thêm hiệu ứng khi thật sự thấy pixel đỏ trong đồng tử; vị trí mắt ghi thành keyframe nên đi theo khi mặt chuyển động.
  - **🎯 Căn chỉnh khuôn mặt tự động:** ghi keyframe x / y / xoay / phóng to để mặt luôn ở giữa khung, thẳng đứng, cùng cỡ (ảnh: đưa về cỡ chuẩn để nhiều ảnh khớp nhau). Có nút gỡ.
  - **🧑‍🎤 Xoá phông** bật / tắt nhanh ngay trong mục này (cùng tính năng “Tách nền AI” ở tab Mặt nạ).
- **3 hiệu ứng mới (nhóm Làm đẹp, dùng được riêng ở tab Hiệu ứng):** `Trắng da`, `Khử mắt đỏ (tự động)`, `Khử mắt đỏ (theo vị trí mắt)`.
- **Sửa lỗi nghiêm trọng đã có từ bản cũ:** “Tách nền AI” trỏ tới `@mediapipe/tasks-vision@0.10.22` — phiên bản này **không tồn tại** trên jsDelivr nên không tải được thư viện. Nay dùng `0.10.21` (đã kiểm có đủ `vision_bundle.mjs` + wasm + hai mô hình). Bản ≤ 1.10.0 chưa từng kiểm tính năng này bằng mạng thật.
- **Kiểm đo được** (Chromium + SwiftShader, ảnh chân dung công cộng + video tổng hợp quay từ canvas): căn chỉnh ảnh xoay ±90° → dựng lại rồi dò lại: tâm mặt lệch < 1% khung, góc còn ≤ 5° (mô hình ước lượng góc kém hơn khi mặt nằm ngang); video mặt di chuyển + nghiêng ±14°: sai số vị trí trung bình ~3 px trên khung 1080 px, góc ±0,5°, cỡ mặt cố định; khử mắt đỏ: tỉ lệ pixel đỏ trong đồng tử 0,85 → 0,00; ảnh không có mắt đỏ → không thêm hiệu ứng.
- **Giới hạn nói thẳng:** làm đẹp / trắng da tác động theo màu da (cả tay, cổ; vật có màu giống da bị ảnh hưởng nhẹ), chưa có chỉnh dáng mặt (liquify, thon cằm, to mắt); khuôn mặt nhỏ (< ~5% bề rộng khung) dò kém; nhiều mặt → chỉ bám mặt to nhất; chưa thử trên máy Windows / điện thoại thật.
- Kiểm thử mới: `transport.cjs` (Dừng, Về đầu, Shift+K), `face.cjs` (khuôn mặt AI, cần Internet; đặt `FACE_IMG=` là ảnh chân dung công cộng, chưa kèm trong repo).

## 1.10.0 — Gộp biến thể theo họ + hiệu ứng khác nhau thật sự
- **Bố cục gọn:** các biến thể cùng một họ (đổi màu / hướng / mức) nay gộp thành **một ô**; góc ô có nút **▾ +N** — bấm để mở ngay dưới ô đó N biến thể, bấm lại để thu gọn. Áp dụng cho tab Hiệu ứng và Chuyển cảnh; tìm kiếm, “Yêu thích”, “Gần đây”, “Phổ biến” vẫn hiện từng mục. Tab “Tất cả” từ ~2200 ô còn ~370 ô; tiêu đề nhóm ghi “N kiểu · M mục”.
- **Sắp lại danh mục hiệu ứng** theo thứ tự hợp lý (Màu sắc → Phủ màu → Ánh sáng → Neon → Sao → Thiên nhiên / Thời tiết → Mờ & Zoom → Méo → Chuyển động → Glitch → Số → Retro → Nghệ thuật → Khung → Chia màn → Điện ảnh); chuyển các họ vào đúng nhóm (bỏ nhóm “Ánh sáng 2”).
- **Gói `creative` — 33 hiệu ứng mới, mỗi kiểu một thuật toán riêng** (không phải đổi màu): sơn dầu, vẽ gạch chéo, truyện tranh, kính màu / pha lê, khảm tam giác, pixel toả tròn, dưới nước, hơi nóng rung, giọt nước trên kính, băng giá, khói, kính nhìn đêm, tia X, hồng ngoại / Aerochrome, solarize, kính 3D, đường hầm, hành tinh nhỏ, hình lồng vô tận, kính lúp bong bóng, gương chéo, vòng xoay lệch pha, cuộn dải, quang sai quay vòng, vệt sáng kéo dài, nắng xuyên lá, bóng rèm cửa, nắng qua cửa sổ, đèn pha rọi, viền lửa, tốc độ ánh sáng, quét HUD, bản vẽ kỹ thuật (kèm ~60 biến thể).
- Kiểm thử mới: `family_ui.cjs` (gộp / mở / thu gọn, tìm kiếm phẳng, nhóm ảo không gộp, ảnh chụp màn hình).

## 1.9.1 — Đủ “hàng nghìn” hiệu ứng
- **Thêm 3 gói hiệu ứng, 982 mục:** `lookfx` (phủ gradient mọi cặp màu, sọc, chấm bi, lưới kẻ, mặt trời / trăng / quầng sáng, ánh sáng viền & góc, lăng kính), `lensfx` (chói ống kính, bokeh hình tim / sao / hoa…, chùm đèn sân khấu, tia sáng xoay, sóng vòng toả, hologram, kính mờ), `layoutfx` (chia màn 2×2…6×6 có lật gương, bóng lặp theo hướng, tan thành điểm ảnh, mưa số nhiều màu). Gói mới tự bật một lần cho người dùng cũ.
- **Tổng cộng:** ~2075 hiệu ứng, ~469 chuyển cảnh, ~390 bộ lọc. Chuyển cảnh và bộ lọc đã đạt “vài trăm” nên dừng ở đó.
- **Nói thẳng:** 982 mục mới là biến thể (màu × vị trí × hướng × cường độ) của 18 họ shader tự viết mới; khoảng ba phần tư tổng số hiệu ứng là biến thể của ~100 họ. Không chép tài nguyên CapCut.
- Kiểm: biên dịch toàn bộ 1991 hiệu ứng trong gói + 334 chuyển cảnh (0 lỗi, 0 ảnh đen), xem bảng ảnh từng họ mới (tăng độ sáng ánh sáng viền / chói / đèn sân khấu sau lần xem đầu), `catalog_big.cjs` (tab hiệu ứng ~2100 ô mở 0,7 s), `anim_all.cjs`.

## 1.9.0 — Kho hiệu ứng / chuyển cảnh / bộ lọc lớn (kiểu CapCut)
- **Thêm 13 gói trong Kho** (tự bật một lần cho người đã dùng bản cũ; gói bạn đã tắt vẫn tắt): `neonlight`, `blurzoom`, `warpmirror`, `cammotion`, `glitch2`, `retrofilm`, `stylize`, `frames2`, `party`, `nature`, `cinefx` (hiệu ứng), `transmore` (chuyển cảnh), `filterpack2` (bộ lọc).
- **Tổng cộng trong ứng dụng:** ~1093 hiệu ứng, ~469 chuyển cảnh, ~390 bộ lọc (trước đó 172 / 161 / 72). Bản này thêm **921 hiệu ứng, 308 chuyển cảnh, 318 bộ lọc**.
- **Nói thẳng:** phần lớn là *biến thể có tham số* của số ít họ shader tự viết (86 họ hiệu ứng, 25 họ chuyển cảnh); bộ lọc là 318 bộ thông số màu riêng (246 viết tay theo nhóm Đời sống / Phong cảnh / Phim ảnh / Đơn sắc / Hoài cổ / Cảnh đêm / Ẩm thực / Chân dung + 72 tổ hợp 6 mức × 12 cặp tông). **Không chép tài nguyên của CapCut**: chỉ học cách đặt tên, phong cách và bố cục danh mục.
- Họ mới (ví dụ): khung / vòng neon, quét sáng, nháy màu, rơi hình (tim, cánh hoa, tuyết, bong bóng, lá, kim tuyến… ~60 kiểu), nhoè hướng / xoay / tiêu cự, sóng / gợn / gương / kính vạn hoa, rung / nhịp / lắc máy, lỗi hình (cắt lát, RGB, nhiễu TV, VHS), hạt phim / bụi / ám màu cổ, bán sắc / áp phích / phác hoạ / nhiệt, khung viền / bo góc / thanh đen, đèn disco / laser / equalizer, mưa / sương / tia nắng / cực quang, vệt anamorphic.
- Chuyển cảnh mới: trượt / đẩy / phủ 8 hướng, zoom, xoay-zoom, rung máy, nhoè hướng, chia lưới / cửa, mở bằng 8 hình, mosaic lớn dần, lỗi hình, RGB, rò sáng, chói, vệt sáng, cháy, sọc / vòng màu, lau chéo / tròn / kim đồng hồ, sóng, chất lỏng, gợn, xoáy.
- `store.js`: biến thể `use` + `def` (mượn GLSL của một họ trong cùng gói, đổi mặc định) để gói nhỏ gọn (tổng JSON ~0,5 MB); logic gói mới tự bật một lần (`store:seen`).
- Mục “Phổ biến” bổ sung id mới.
- Công cụ: `tools/store/fxd_lib.py`, `fx_d1/2/3.py`, `tr_d.py`, `flt_d.py` → `build_packs.py` (không sửa tay các file `web/store/packs/*.json`). Thêm kiểm tra khoá hợp lệ khi build.
- Kiểm thử mới: `store_sheet.cjs` (bảng ảnh xem trước), `catalog_big.cjs` (mở tab với ~1100 ô, tìm kiếm, ảnh nhỏ lười, người dùng cũ); `store_compile.cjs` in tóm tắt. Kết quả: 1009 hiệu ứng + 334 chuyển cảnh trong gói đều biên dịch được, 0 lỗi, 0 ảnh đen.

## 1.8.0 — Phím tắt CapCut, Kho tài nguyên, điện thoại, chỉnh theo từng từ
- **Bảng phím CapCut Desktop làm mặc định** (theo bảng phím bạn gửi): `Ctrl+B` tách, `Ctrl+Shift+B` tách mọi track, `Ctrl+X` cắt, `V` bật/tắt (ẩn tạm) clip, `Ctrl+L` khoá track, `Ctrl+D` bỏ chọn, `Ctrl+Alt+D` nhân bản, `Alt+G` / `Alt+Shift+G` clip ghép, `Ctrl+Shift+S` tách âm thanh, `Ctrl+.` / `Ctrl+,` chỉnh âm lượng ±0,1 dB, `↑` / `↓` nhảy điểm cắt, `Shift+X` / `Alt+X` vùng theo clip / bỏ vùng, `Alt+M` mốc đổi màu, `Shift+M` / `Alt+Shift+M` tới mốc sau / trước, `Ctrl+R` / `Shift+B` / `Alt+K` mở tốc độ / đường cong / keyframe, `S` bật tắt skimming, `Ctrl+I` nhập file, `Ctrl+N` dự án mới, `Ctrl+Alt+Q` về trang chủ, `Tab` đổi tab tài nguyên. Hộp “Tuỳ chỉnh phím tắt” có nút **Bộ phím CapCut** / **Bộ phím cũ** (S = tách, Ctrl+D = nhân bản). **Chưa có:** `A`/`B` (chế độ chọn / cắt), `P` (hút track chính), `~` (liên kết hình + tiếng), `Enter` / `Ctrl+Enter` tách / xuống dòng phụ đề. Trình duyệt có thể chiếm `Ctrl+N`, `Ctrl+R` — bản Windows thì dùng được.
- **Nhãn mức ổn định như CapCut:** Cắt ít nhất / Khuyên dùng / Ổn định nhất / Cố định (chân máy).
- **📦 Kho tài nguyên** (tab “Kho”): tải kho miễn phí về một lần rồi bấm “Nhập cả kho” (.zip hoặc thư mục) → nhạc / hiệu ứng âm thanh / video / ảnh / LUT `.cube` tự xếp nhóm theo tên thư mục, lưu lâu dài trong trình duyệt, dùng ở MỌI dự án, nhấp hoặc kéo thả lên timeline, nghe thử, bỏ file trùng. Ứng dụng web không tự kéo được thư mục Google Drive của người khác (không có API / CORS) nên có sẵn link mở kho + hướng dẫn 2 bước; **không đóng gói nội dung vào repo** (bản quyền chưa rõ).
- **★ Yêu thích + 🕘 Gần đây** cho ô hiệu ứng / chuyển cảnh / bộ lọc / mẫu chữ: bấm ☆ ở góc ô; nhóm riêng ở cột danh mục; lưu trên máy.
- **Giao diện điện thoại** (màn hình ≤ 820 px): một cột, thanh dưới “Xem / Công cụ / Chi tiết / Thêm”, bảng Công cụ và Chi tiết trượt lên, timeline cuộn ngang, nút to hơn, kéo clip bằng cảm ứng.
- **Chỉnh theo TỪNG TỪ trong lời nói:** phụ đề tạo tự động nay lưu mốc từng từ; trong “Chỉnh video bằng văn bản” bấm từ để bỏ (gạch ngang), “✨ Chọn từ đệm” chọn ừm/à giữa câu; đoạn hình + tiếng của đúng các từ đó bị cắt, dòng phụ đề được tách thành các mảnh có đúng chữ còn lại. Phụ đề nhập SRT vẫn chỉ cắt theo dòng. Tách clip phụ đề bằng `Ctrl+B` cũng chia chữ theo từ.
- **Ổn định hình bù cả XOAY** (ô “Bù xoay”, mặc định bật): khớp rigid (tịnh tiến + xoay) trên 9 khối, ghi keyframe xoay, phóng thêm vừa đủ che góc. Đo trên ảnh tổng hợp: góc 0,5° → 0,56°, 1,5° → 1,57°, −2° → −1,85°; rung xoay 1,18° → 0,34°.
- **Đổi khung ưu tiên khuôn mặt** *khi trình duyệt có `FaceDetector`* (Shape Detection API: có ở Chrome/Edge một số nền tảng, thường phải bật cờ trên máy tính). Nếu không có, ô này ẩn và dùng chuyển động / vùng nổi bật như 1.7.0. Không đóng gói mô hình nhận diện riêng.
- Kiểm thử mới: `keys.cjs`, `favs.cjs`, `mobile.cjs`, `textedit_words.cjs`, `reframe_rot.cjs`, `kho.cjs`.

## 1.7.0 — Ổn định hình, tự đổi khung, cài đặt chung
- **🎥 Ổn định hình** (Inspector → clip video → “Ổn định & đổi khung”): đo dịch chuyển giữa các khung (khớp khối 3×3, trung vị để bỏ vật chuyển động), làm mượt đường đi máy quay (Nhẹ / Vừa / Mạnh / Cố định như chân máy), ghi keyframe X/Y bù rung và phóng vừa đủ che viền. Chỉ bù dịch chuyển, chưa bù xoay. Có nút “Gỡ ổn định”. Cảnh quá phẳng (trời, tường) sẽ được báo thay vì làm bừa.
- **📐 Tự động đổi khung theo chủ thể:** đổi tỉ lệ dự án (vd 9:16) rồi để khung cắt đi theo chủ thể (chuyển động + vùng nổi bật, bỏ chuyển động toàn khung do lia máy), kiểu máy quay ảo có vùng chết nên không rung; ghi keyframe X/Y chỉnh tay tiếp được. Không nhận diện mặt/người.
- **Cài đặt chung** (nút ⚙ cạnh bút theme): thời lượng mặc định của ảnh / chữ / nhãn dán / chuyển cảnh, tỉ lệ + fps dự án mới, hít dính / skimming / chất lượng xem trước khi mở ứng dụng, thời gian tự lưu, xoá bộ nhớ đệm ảnh xem trước.
- **Chỉnh video bằng văn bản:** nút “✨ Chọn dòng thừa” tự chọn dòng chỉ gồm từ đệm (ừm, à, ờ, uh…) và dòng lặp y hệt dòng trước; “Bỏ chọn hết”.
- Kiểm thử mới: `reframe.cjs`, `prefs.cjs`; `textedit.cjs` thêm kiểm tra chọn dòng thừa.

## 1.6.0 — Dùng như CapCut: thao tác nhanh, làm đẹp, LUT, hướng dẫn
- **Phím tắt kiểu CapCut:** `Q` xoá phần bên trái đầu phát, `W` xoá phần bên phải (track chính tự dồn khít); `Ctrl+C` rồi `Ctrl+Alt+V` dán RIÊNG thuộc tính (bộ lọc, chỉnh màu, hiệu ứng, hoạt ảnh, hoà trộn, mặt nạ, chroma, tách nền, độ mờ; chữ → chữ thì kèm kiểu chữ). Đổi được ở Trợ giúp → Phím tắt.
- **Trục xem trước (skimming):** rê chuột trên timeline để lướt khung hình mà không đổi đầu phát thật; nút 👁 hoặc `Shift+S` để bật/tắt.
- **Làm đẹp:** nhóm hiệu ứng mới “Làm đẹp” (Da mịn — làm mịn chỉ vùng da, giữ nét mắt/môi; Da rạng rỡ — mịn + toả sáng; Nét mặt rõ).
- **✨ Tự động chỉnh màu** (tab Màu): phân tích khung hình rồi cân sáng, tương phản, bão hoà, cân bằng trắng; vẫn chỉnh tiếp được bằng các thanh bên dưới, hoàn tác 1 bước.
- **LUT của tôi:** thư viện LUT `.cube` lưu lâu dài trong trình duyệt, nhập nhiều file một lần (LUT ARRI LogC, LUT phim…), ảnh xem trước thật trên cảnh mẫu, nhấp hoặc kéo thả lên clip / timeline; LUT được chép vào dự án khi dùng nên file `.mink` vẫn tự đủ.
- **Hướng dẫn nhanh** (9 bước: nhập → kéo thả → timeline → xem trước → cắt → chi tiết → khung xem → xuất → phím tắt) mở từ Trang chủ hoặc Trợ giúp.
- Kiểm thử mới: `capcut_ops.cjs`, `autocolor.cjs`, `lutlib.cjs`, `tour.cjs`.

## 1.5.0 — Mẫu dựng sẵn, lớp phủ, nhãn dán động
- **Mẫu dự án dựng sẵn** (8 mẫu: Intro kênh, Vlog dọc, Bản tin nóng, Giới thiệu sản phẩm, Karaoke, Cảm ơn đã xem, Phim điện ảnh, Chúc mừng sinh nhật) hiện ở **trang chủ** và hộp thoại Mẫu, mỗi mẫu có **ảnh xem trước chuyển động** đúng khung hình (ngang / dọc / vuông). Bấm “Dùng mẫu” → dự án mới có nền gradient, chữ có hoạt ảnh, nhãn dán, lớp hiệu ứng; clip của bạn thả vào track “Video chính” (nằm giữa chữ và nền).
- **Gói “Lớp phủ”** trong Kho hiệu ứng: 20 lớp phủ dựng bằng thuật toán (rò sáng ấm / lạnh / cầu vồng, cháy phim, chói ống kính quét, tia nắng xuyên, tia sáng xoay, pháo hoa, pháo giấy, lấp lánh 4 cánh, bay xuyên sao, bong bóng, cánh hoa rơi, cực quang, sương sớm, sấm sét, mưa mã Matrix, quét công nghệ HUD, lửa dưới đáy) — thay cho video phủ quay thật.
- **Video phủ của tôi** (tab Hiệu ứng): nhập video / ảnh phủ nền đen từ nguồn bạn tin cậy (lưu trong trình duyệt), nhấp hoặc kéo thả lên timeline → lớp trên cùng, hoà trộn Màn hình (Screen), tắt tiếng.
- **Nhãn dán emoji có ảnh động** (bật ra + lơ lửng), nhãn Mink nhún nhảy; “Tải tất cả” nay dựng cả nhãn dán và mẫu dự án (~710 mục).
- Sao băng và ống ngắm máy ảnh làm lại cho dễ nhận ra; viền ống ngắm dày hơn, tránh bị cắt ở ô nhỏ.
- **Sửa lỗi:** dải ảnh động của mọi ô dùng sai nhịp `steps()` (lệch nửa khung → hình đôi); nay khớp đúng 8 khung.
- Kiểm thử mới: `templates.cjs`, `overlays.cjs`; `anim_all.cjs` thêm nhãn dán; `dragfx.cjs` thêm kéo thả hoạt ảnh chữ / hiệu ứng chữ / hoạt ảnh clip.

## 1.4.0 — Kho hiệu ứng, trang chủ, cột Chi tiết
- **Kho hiệu ứng** (`web/store/`, hộp thoại 🛒): 7 gói đi kèm với **69 hiệu ứng, 26 chuyển cảnh, 42 bộ lọc màu mới** (tổng nay ~148 hiệu ứng, 161 chuyển cảnh, 72 bộ lọc), tự viết bằng GLSL; bật / tắt gói, **nhập gói .json của riêng bạn**. Định dạng ở `docs/KHO_HIEU_UNG.md`, nguồn sinh gói ở `tools/store/`.
- **Ảnh minh họa là ảnh động cho TẤT CẢ** (hiệu ứng, chuyển cảnh, bộ lọc, mẫu chữ, hiệu ứng chữ, hoạt ảnh chữ, hoạt ảnh clip): dải 8 khung chạy vòng trên từng ô, dùng chung một cảnh mẫu có nhân vật; nút 🖼 đổi sang **ảnh của bạn**. Dải ảnh được lưu vào bộ nhớ trình duyệt (IndexedDB) nên lần sau hiện ngay.
- **⬇ Tải tất cả** trong Kho hiệu ứng: bật mọi gói và dựng sẵn toàn bộ ảnh động (≈600 mục) một lần, có thanh tiến độ; xong thì mọi tab hiện ngay không phải chờ.
- Kéo thả thêm: hoạt ảnh chữ, hiệu ứng chữ (thả lên clip chữ), hoạt ảnh clip (thả lên clip hình / video).
- **Trang chủ** kiểu CapCut khi mở ứng dụng: “Tạo dự án”, lối tắt (phụ đề tự động, giọng AI, kho hiệu ứng, ghi màn hình), **dự án gần đây** có ảnh nhỏ (tối đa 8, lưu trong trình duyệt); bấm logo để quay lại trang chủ.
- **Cột Chi tiết** (khi chưa chọn clip): tên, tỉ lệ, độ phân giải, fps, thời lượng, số clip + nút Sửa đổi.
- Tạo dự án mới không còn xoá media của dự án cũ khỏi bộ nhớ trình duyệt (để mở lại từ “gần đây”).
- Kiểm thử: `store_compile.cjs`, `anim_all.cjs` (mọi ô đều là ảnh động, “Tải tất cả”, nạp lại từ bộ nhớ đệm), `dragfx.cjs` mở rộng.

## 1.3.1 — bố cục 3 cột như CapCut
- Tab công cụ chuyển thành **hàng ngang phía trên bảng trái** (có nút `›` cuộn), bỏ cột biểu tượng dọc; mỗi tab danh mục có **cột danh mục dọc + ô tìm kiếm + lưới** như CapCut.
- Thêm tiêu đề **Trình phát**; thanh phát gọn lại, tự ẩn ô chọn chất lượng / lưới khi cột hẹp (sửa lỗi bị cắt “Không lưới”, mã thời gian xuống dòng ở cửa sổ nhỏ).
- Bỏ nhãn nhóm trên thanh công cụ timeline.
- `docs/CAPCUT_THAMKHAO.md`: đối chiếu bố cục CapCut, nguồn hợp pháp để dựng kho hiệu ứng, lộ trình.

## 1.3.0 — giao diện kiểu CapCut
- **Ảnh thu nhỏ thật** cho Hiệu ứng, Chuyển cảnh, Bộ lọc (dựng bằng chính bộ dựng WebGL, chụp khung đại diện, nạp lười khi ô hiện ra) thay cho biểu tượng emoji; lưới 3 cột, tên ở dưới, nút “+” khi rê chuột, rê chuột vẫn xem chuyển động.
- **Kéo thả** hiệu ứng / bộ lọc / chuyển cảnh / mẫu chữ / nhãn dán từ bảng trái: thả lên clip → áp cho clip; thả lên chỗ trống của timeline → tạo lớp điều chỉnh 3 giây (hiệu ứng, bộ lọc) hoặc thêm chữ / nhãn dán đúng điểm thả; thả lên khung xem trước → áp cho clip đang chọn hoặc clip trên cùng tại đầu phát. Có viền sáng và “bóng” báo vùng thả.
- Sửa: thả hiệu ứng lên hàng timeline bị bộ xử lý “thả media” nuốt mất.
- Sửa thanh tiêu đề bị cắt nút **Xuất video** khi cửa sổ hẹp / thu phóng / toàn màn hình.
- Kiểm thử mới: `tests/browser/dragfx.cjs`.

## 1.2.0
- **Slide** (Alt+Shift+kéo thân clip): đổi chỗ clip, clip kề hai bên co / dãn theo, tổng độ dài giữ nguyên.
- **Mặt nạ vẽ tay có cạnh cong** (thanh “Độ cong cạnh”, spline Catmull-Rom → Bezier).
- **Tách giọng AI 4 nguồn**: giọng, trống, bass, nhạc cụ khác (clip tối đa 8 phút).
- **Scopes**: waveform và vectorscope bên cạnh biểu đồ RGB (nhấp vào biểu đồ để đổi kiểu).
- **Khớp màu giữa 2 clip** (chọn 2 clip → đưa về màu clip kia, ghi thành đường cong R/G/B).
- Thêm thư mục `tests/` (kịch bản Chromium không giao diện) và `docs/BAN_GIAO.md`.

## 1.1.0

Tất cả tính năng dưới đây đã được kiểm thử trong Chromium không giao diện (WebGL qua SwiftShader). **Chưa thử trên Windows / WebView2 thật, GPU thật hay bằng tai nghe** — xem cột “Ghi chú” của `docs/BANG_DOI_CHIEU.md` cho từng mục.

### Mới
- **Clip lồng nhau (compound)**: gom nhiều clip / track thành một lớp, lồng nhiều tầng, áp hiệu ứng / hoà trộn / biến đổi lên cả khối, âm lượng và mờ vào / ra cho cả khối, mở ra giữ nguyên bố cục.
- **Tách giọng / nhạc nền bằng AI** (HTDemucs chạy bằng ONNX Runtime Web, trên máy).
- **Vang (reverb)** trong chuỗi âm thanh; **xuất âm thanh riêng** (AAC `.m4a`, tự chuyển Opus nếu máy không có AAC).
- **Đường cong màu**, **cân bằng màu 3 vùng** (tối / giữa / sáng) và **HSL theo 8 dải màu**, chạy trên GPU và dùng được khi xuất.
- **Chỉnh video bằng văn bản**: bỏ dòng phụ đề = cắt đúng đoạn hình + tiếng đó khỏi mọi track.
- **Dịch phụ đề** trên máy (OPUS-MT): Việt ↔ Anh, Anh ↔ Trung / Nhật / Pháp / Đức / Tây Ban Nha / Nga / Indonesia.
- **GIF / WebP / APNG động** như một clip ảnh.
- **15 hình vẽ vector** (SVG) với màu nền / viền tuỳ chọn.
- **Mẫu dự án**: lưu / dùng lại khung chữ, nhãn dán, hình vẽ, lớp điều chỉnh, hiệu ứng.

### Đổi
- Mô hình Whisper mặc định chuyển sang `whisper-small` (đo trên 40 câu FLEURS tiếng Việt: lỗi từ ~23 %, so với ~43 % của `base`).

### Chưa làm / không làm
- MP3 (giấy phép bộ mã hoá), làm mượt slow-motion, ổn định hình, tăng độ phân giải / xoá vật thể bằng AI, kho nhạc / mẫu có bản quyền, đa luồng WASM (cần COOP/COEP, chưa kiểm thử). Chi tiết trong `docs/BANG_DOI_CHIEU.md`.
