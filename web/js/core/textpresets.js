// Mẫu chữ dựng sẵn, chia theo nhóm (kiểu CapCut). Mỗi mẫu: tên, nhóm, nội dung, kiểu và (tuỳ chọn) hoạt ảnh vào/lặp.
// Kích thước chữ tính cho khung 1080 px; addTextClip tự co theo khung dự án.
const IN = (type, duration = 0.6, by = 'char') => ({ type, duration, by });
const LOOP = (type, speed = 1) => ({ type, speed });

export const TEXT_CATS = ['Cơ bản', 'Phụ đề', 'Neon & sáng', 'Hoạt hình', 'Retro & glitch', 'Sang trọng', 'Chữ cong', 'Mạng xã hội', 'Việt Nam & lễ hội'];

export const TEXT_PRESETS = {
  // ---------- Cơ bản ----------
  title: { cat: 'Cơ bản', name: 'Tiêu đề lớn', text: 'TIÊU ĐỀ', style: { fontFamily: 'Anton', fontSize: 140, color: '#ffffff', strokeWidth: 6, strokeColor: '#000000', uppercase: true } },
  subtitle: { cat: 'Cơ bản', name: 'Phụ đề', text: 'Phụ đề của bạn', style: { fontSize: 58, color: '#ffffff', strokeWidth: 5, strokeColor: '#000000', boxWidth: 85 }, y: 0.36 },
  box: { cat: 'Cơ bản', name: 'Hộp nền', text: 'Chữ trên nền', style: { fontSize: 60, color: '#111111', bgColor: '#ffffff', bgOpacity: 0.95, bgPadding: 24, bgRadius: 18, bold: true } },
  elegant: { cat: 'Cơ bản', name: 'Thanh lịch', text: 'Khoảnh khắc', style: { fontFamily: 'Playfair Display', fontSize: 110, color: '#fde68a', italic: true, bold: false, letterSpacing: 4 } },
  lowerthird: { cat: 'Cơ bản', name: 'Tên khách mời', text: 'Nguyễn Văn A\nChuyên gia', style: { fontSize: 52, color: '#ffffff', align: 'left', bgColor: '#0f172a', bgOpacity: 0.85, bgPadding: 22, bgRadius: 10 }, x: -0.25, y: 0.33, animIn: IN('tx_slideR', 0.5, 'all') },
  news: { cat: 'Cơ bản', name: 'Bản tin', text: 'TIN NÓNG', style: { fontFamily: 'Oswald', fontSize: 64, color: '#ffffff', bgColor: '#dc2626', bgOpacity: 1, bgPadding: 18, bgRadius: 4, uppercase: true } },
  handwritten: { cat: 'Cơ bản', name: 'Viết tay', text: 'Xin chào', style: { fontFamily: 'Dancing Script', fontSize: 120, color: '#fff7ed', bold: true, shadowBlur: 8, shadowOpacity: 0.5 } },

  // ---------- Phụ đề ----------
  tiktok: { cat: 'Phụ đề', name: 'Phụ đề TikTok (karaoke)', text: 'Chữ sáng theo lời', style: { fontFamily: 'Montserrat', fontSize: 72, color: '#ffffff', strokeWidth: 7, strokeColor: '#000000', highlight: true, highlightColor: '#facc15', uppercase: true, boxWidth: 80 }, y: 0.22 },
  sub_cyan: { cat: 'Phụ đề', name: 'Karaoke xanh', text: 'Từng chữ sáng lên', style: { fontFamily: 'Montserrat', fontSize: 66, color: '#ffffff', strokeWidth: 6, strokeColor: '#0f172a', highlight: true, highlightColor: '#22d3ee', boxWidth: 82 }, y: 0.24 },
  sub_yellow: { cat: 'Phụ đề', name: 'Phụ đề vàng', text: 'Phụ đề kiểu YouTube', style: { fontFamily: 'Roboto', fontSize: 58, color: '#fde047', strokeWidth: 6, strokeColor: '#000000', boxWidth: 85 }, y: 0.36 },
  sub_black: { cat: 'Phụ đề', name: 'Phụ đề nền đen', text: 'Phụ đề dễ đọc trên nền đen', style: { fontFamily: 'Be Vietnam Pro', fontSize: 52, color: '#ffffff', bgColor: '#000000', bgOpacity: 0.72, bgPadding: 16, bgRadius: 10, boxWidth: 85 }, y: 0.36 },
  sub_clean: { cat: 'Phụ đề', name: 'Phụ đề tối giản', text: 'Gọn gàng, tinh tế', style: { fontFamily: 'Lexend', fontSize: 54, color: '#ffffff', bold: false, shadowBlur: 14, shadowOpacity: 0.9, boxWidth: 85 }, y: 0.36 },
  sub_pop: { cat: 'Phụ đề', name: 'Phụ đề bật nảy', text: 'Mỗi từ bật lên', style: { fontFamily: 'Montserrat', fontSize: 70, color: '#ffffff', strokeWidth: 7, strokeColor: '#111827', uppercase: true, boxWidth: 80 }, y: 0.24, animIn: IN('tx_pop', 0.5, 'word') },
  sub_movie: { cat: 'Phụ đề', name: 'Phụ đề điện ảnh', text: 'Một cảnh phim đáng nhớ', style: { fontFamily: 'Playfair Display', fontSize: 56, color: '#fef3c7', italic: true, bold: false, shadowBlur: 10, shadowOpacity: 0.9, boxWidth: 85 }, y: 0.36 },

  // ---------- Neon & sáng ----------
  neon: { cat: 'Neon & sáng', name: 'Neon xanh', text: 'NEON', style: { fontFamily: 'Saira Stencil One', fontSize: 130, color: '#e0fbff', shadowColor: '#22d3ee', shadowBlur: 30, shadowOpacity: 1 }, animLoop: LOOP('tx_flickerL', 1) },
  neon_pink: { cat: 'Neon & sáng', name: 'Neon hồng', text: 'Neon Night', style: { fontFamily: 'Pacifico', fontSize: 120, color: '#ffe3f3', shadowColor: '#ff2bd6', shadowBlur: 34, shadowOpacity: 1 }, animLoop: LOOP('tx_glowL', 1) },
  neon_sign: { cat: 'Neon & sáng', name: 'Bảng neon rỗng', text: 'OPEN', style: { fontFamily: 'Montserrat', fontSize: 130, color: '#67e8f9', hollow: true, strokeWidth: 5, shadowColor: '#22d3ee', shadowBlur: 28, shadowOpacity: 1 }, animLoop: LOOP('tx_flickerL', 1) },
  neon_green: { cat: 'Neon & sáng', name: 'Neon xanh lá', text: 'GAME ON', style: { fontFamily: 'Chakra Petch', fontSize: 110, color: '#d9ffe6', shadowColor: '#22ff88', shadowBlur: 30, shadowOpacity: 1, uppercase: true } },
  fire: { cat: 'Neon & sáng', name: 'Lửa', text: 'HOT', style: { fontFamily: 'Anton', fontSize: 150, color: '#fde047', gradient: true, gradientColor: '#ef4444', shadowColor: '#f97316', shadowBlur: 28, shadowOpacity: 1 }, animLoop: LOOP('tx_glowL', 1.5) },
  ice: { cat: 'Neon & sáng', name: 'Băng giá', text: 'FROZEN', style: { fontFamily: 'Anton', fontSize: 140, color: '#e0f2fe', gradient: true, gradientColor: '#38bdf8', shadowColor: '#38bdf8', shadowBlur: 22, shadowOpacity: 1 } },
  gold: { cat: 'Neon & sáng', name: 'Vàng kim 3D', text: 'GOLD', style: { fontFamily: 'Anton', fontSize: 150, color: '#fff1b8', gradient: true, gradientColor: '#d4a017', strokeWidth: 3, strokeColor: '#7a4f00', extrude: 8, extrudeColor: '#5a3a00' } },
  gradient: { cat: 'Neon & sáng', name: 'Chuyển màu', text: 'Gradient', style: { fontFamily: 'Montserrat', fontSize: 120, color: '#f472b6', gradient: true, gradientColor: '#22d3ee', bold: true } },

  // ---------- Hoạt hình ----------
  comic: { cat: 'Hoạt hình', name: 'Truyện tranh', text: 'WOW!', style: { fontFamily: 'Bangers', fontSize: 150, color: '#facc15', strokeWidth: 8, strokeColor: '#7c2d12', shadowX: 8, shadowY: 8, shadowOpacity: 1, shadowColor: '#000000' }, animIn: IN('tx_bounce', 0.7) },
  cute: { cat: 'Hoạt hình', name: 'Dễ thương', text: 'Yêu quá 💕', style: { fontFamily: 'Baloo 2', fontSize: 100, color: '#ff6fa8', strokeWidth: 8, strokeColor: '#ffffff', bold: true } },
  bubble: { cat: 'Hoạt hình', name: 'Bong bóng tím', text: 'Bubble', style: { fontFamily: 'Baloo 2', fontSize: 130, color: '#ffffff', strokeWidth: 10, strokeColor: '#7c3aed', shadowY: 10, shadowColor: '#4c1d95', shadowOpacity: 1 }, animIn: IN('tx_elastic', 0.7) },
  sticker: { cat: 'Hoạt hình', name: 'Nhãn dán chữ', text: 'SALE', style: { fontFamily: 'Baloo 2', fontSize: 140, color: '#facc15', strokeWidth: 6, strokeColor: '#111111', outline2Width: 10, outline2Color: '#ffffff', shadowY: 6, shadowBlur: 6, shadowOpacity: 0.6 }, animLoop: LOOP('tx_swingL', 1) },
  candy: { cat: 'Hoạt hình', name: 'Kẹo ngọt', text: 'Candy', style: { fontFamily: 'Pacifico', fontSize: 130, color: '#f472b6', gradient: true, gradientColor: '#facc15', strokeWidth: 7, strokeColor: '#ffffff', shadowY: 6, shadowBlur: 8, shadowOpacity: 0.5 } },
  kawaii: { cat: 'Hoạt hình', name: 'Kawaii hồng', text: 'Kawaii', style: { fontFamily: 'Mali', fontSize: 120, color: '#ffffff', strokeWidth: 10, strokeColor: '#ff8fb8', shadowY: 6, shadowColor: '#c2185b', shadowOpacity: 0.5 }, animLoop: LOOP('tx_hop', 1) },
  wow: { cat: 'Hoạt hình', name: 'Nhảy múa', text: 'Vui quá!', style: { fontFamily: 'Itim', fontSize: 120, color: '#ffffff', strokeWidth: 8, strokeColor: '#0ea5e9' }, animLoop: LOOP('tx_wave', 1) },

  // ---------- Retro & glitch ----------
  glitch: { cat: 'Retro & glitch', name: 'Glitch RGB', text: 'GLITCH', style: { fontFamily: 'Montserrat', fontSize: 130, color: '#ffffff', split: 7, uppercase: true }, animIn: IN('tx_glitch', 0.8), animLoop: LOOP('tx_jitter', 1) },
  vhs: { cat: 'Retro & glitch', name: 'Băng VHS', text: 'PLAY ▶', style: { fontFamily: 'Chakra Petch', fontSize: 100, color: '#f5f5f5', split: 4, shadowBlur: 6, shadowOpacity: 0.7, uppercase: true } },
  retro80: { cat: 'Retro & glitch', name: 'Retro 80s', text: 'RETRO', style: { fontFamily: 'Anton', fontSize: 150, color: '#f472b6', gradient: true, gradientColor: '#22d3ee', italic: true, extrude: 9, extrudeColor: '#4c1d95', uppercase: true } },
  arcade: { cat: 'Retro & glitch', name: 'Arcade', text: 'GAME OVER', style: { fontFamily: 'Saira Stencil One', fontSize: 110, color: '#fde047', extrude: 8, extrudeColor: '#b91c1c', strokeWidth: 3, strokeColor: '#111111' } },
  typewriter: { cat: 'Retro & glitch', name: 'Máy đánh chữ', text: 'Dòng chữ hiện dần…', style: { fontFamily: 'Courier New', fontSize: 70, color: '#e5e7eb', align: 'left', bold: false }, animIn: { type: 'typewriter', duration: 1.6 } },
  hollow: { cat: 'Retro & glitch', name: 'Chữ rỗng', text: 'OUTLINE', style: { fontFamily: 'Anton', fontSize: 150, color: '#ffffff', hollow: true, strokeWidth: 4, letterSpacing: 4 } },
  echo: { cat: 'Retro & glitch', name: 'Bóng lặp', text: 'ECHO', style: { fontFamily: 'Montserrat', fontSize: 140, color: '#ffffff', echo: 4 } },

  // ---------- Sang trọng ----------
  luxury: { cat: 'Sang trọng', name: 'Vàng sang trọng', text: 'LUXURY', style: { fontFamily: 'Cormorant Garamond', fontSize: 120, color: '#e8c872', letterSpacing: 14, uppercase: true, shadowBlur: 10, shadowOpacity: 0.6 }, animIn: IN('tx_fade', 1.0) },
  script: { cat: 'Sang trọng', name: 'Chữ ký', text: 'Elegance', style: { fontFamily: 'Dancing Script', fontSize: 150, color: '#ffffff', shadowBlur: 12, shadowOpacity: 0.7 }, animIn: IN('tx_rise', 0.9) },
  serif: { cat: 'Sang trọng', name: 'Serif đậm', text: 'Editorial', style: { fontFamily: 'Playfair Display', fontSize: 130, color: '#ffffff', shadowY: 6, shadowBlur: 16, shadowOpacity: 0.55 } },
  caps: { cat: 'Sang trọng', name: 'Chữ hoa giãn rộng', text: 'MINIMAL', style: { fontFamily: 'Lexend', fontSize: 90, color: '#ffffff', bold: false, letterSpacing: 22, uppercase: true }, animIn: IN('tx_blur', 0.9, 'all') },
  duo: { cat: 'Sang trọng', name: 'Hai tầng', text: 'THE\nSTORY', style: { fontFamily: 'Barlow Condensed', fontSize: 130, color: '#ffffff', lineHeight: 0.95, letterSpacing: 6, uppercase: true } },

  // ---------- Chữ cong ----------
  arch: { cat: 'Chữ cong', name: 'Cong vòm', text: 'CHỮ CONG VÒM', style: { fontFamily: 'Montserrat', fontSize: 100, color: '#ffffff', curve: 60, strokeWidth: 5, strokeColor: '#111111', uppercase: true, boxWidth: 95 } },
  bowl: { cat: 'Chữ cong', name: 'Cong lõm', text: 'CHỮ CONG LÕM', style: { fontFamily: 'Montserrat', fontSize: 100, color: '#ffffff', curve: -60, strokeWidth: 5, strokeColor: '#111111', uppercase: true, boxWidth: 95 } },
  badge: { cat: 'Chữ cong', name: 'Cong nhẹ', text: 'Cầu vồng sau mưa', style: { fontFamily: 'Pacifico', fontSize: 100, color: '#fde68a', curve: 35, shadowY: 6, shadowBlur: 8, shadowOpacity: 0.6, boxWidth: 95 } },
  wave: { cat: 'Chữ cong', name: 'Sóng chữ', text: 'Sóng nhấp nhô', style: { fontFamily: 'Baloo 2', fontSize: 110, color: '#67e8f9', strokeWidth: 6, strokeColor: '#0c4a6e' }, animLoop: LOOP('tx_wave', 1) },

  // ---------- Mạng xã hội ----------
  subscribe: { cat: 'Mạng xã hội', name: 'Đăng ký kênh', text: 'ĐĂNG KÝ KÊNH', style: { fontFamily: 'Oswald', fontSize: 70, color: '#ffffff', bgColor: '#dc2626', bgOpacity: 1, bgPadding: 22, bgRadius: 14, uppercase: true }, animIn: IN('tx_pop', 0.5, 'all'), animLoop: LOOP('tx_pulseL', 0.6) },
  hashtag: { cat: 'Mạng xã hội', name: 'Hashtag', text: '#trending', style: { fontFamily: 'Montserrat', fontSize: 90, color: '#22d3ee', gradient: true, gradientColor: '#a78bfa', bold: true } },
  username: { cat: 'Mạng xã hội', name: '@Tên kênh', text: '@minkprocut', style: { fontFamily: 'Be Vietnam Pro', fontSize: 50, color: '#ffffff', bgColor: '#000000', bgOpacity: 0.6, bgPadding: 16, bgRadius: 999 }, x: 0, y: -0.38 },
  sale: { cat: 'Mạng xã hội', name: 'Giảm giá', text: 'GIẢM 50%', style: { fontFamily: 'Anton', fontSize: 150, color: '#fde047', strokeWidth: 8, strokeColor: '#b91c1c', outline2Width: 8, outline2Color: '#ffffff', shadowY: 8, shadowOpacity: 0.7, shadowBlur: 6 }, animIn: IN('tx_bounce', 0.7, 'word'), animLoop: LOOP('tx_pulseL', 0.7) },
  countdown: { cat: 'Mạng xã hội', name: 'Đếm ngược', text: '3', style: { fontFamily: 'Anton', fontSize: 300, color: '#ffffff', strokeWidth: 8, strokeColor: '#111827' }, duration: 1, animIn: IN('tx_zoom', 0.5, 'all') },
  chapter: { cat: 'Mạng xã hội', name: 'Chương', text: 'CHƯƠNG 1\nKhởi đầu', style: { fontFamily: 'Barlow Condensed', fontSize: 80, color: '#ffffff', align: 'left', bgColor: '#111827', bgOpacity: 0.8, bgPadding: 24, bgRadius: 6, lineHeight: 1.05 }, x: -0.2, y: 0.3, animIn: IN('tx_slideR', 0.5, 'all') },
  quote: { cat: 'Mạng xã hội', name: 'Trích dẫn', text: '“Hãy sống như hôm nay là ngày cuối.”', style: { fontFamily: 'Playfair Display', fontSize: 70, color: '#ffffff', italic: true, bold: false, boxWidth: 80, shadowBlur: 12, shadowOpacity: 0.7 }, animIn: IN('tx_fade', 1, 'word') },

  // ---------- Việt Nam & lễ hội ----------
  tet: { cat: 'Việt Nam & lễ hội', name: 'Chúc mừng năm mới', text: 'Chúc Mừng Năm Mới', style: { fontFamily: 'Pattaya', fontSize: 120, color: '#fde047', strokeWidth: 7, strokeColor: '#b91c1c', shadowY: 8, shadowColor: '#450a0a', shadowOpacity: 0.8, shadowBlur: 4 }, animIn: IN('tx_pop', 0.6, 'word') },
  tet2: { cat: 'Việt Nam & lễ hội', name: 'Vạn sự như ý', text: 'Vạn Sự Như Ý', style: { fontFamily: 'Lobster', fontSize: 130, color: '#fff1b8', gradient: true, gradientColor: '#d4a017', strokeWidth: 4, strokeColor: '#7f1d1d', extrude: 5, extrudeColor: '#450a0a' }, animLoop: LOOP('tx_glowL', 1) },
  vn: { cat: 'Việt Nam & lễ hội', name: 'Việt Nam', text: 'VIỆT NAM', style: { fontFamily: 'Anton', fontSize: 150, color: '#facc15', strokeWidth: 8, strokeColor: '#b91c1c', outline2Width: 6, outline2Color: '#7f1d1d' } },
  birthday: { cat: 'Việt Nam & lễ hội', name: 'Chúc mừng sinh nhật', text: 'Happy Birthday!', style: { fontFamily: 'Pacifico', fontSize: 120, color: '#ffffff', strokeWidth: 6, strokeColor: '#000000' }, animLoop: LOOP('tx_rainbow', 1) },
  love: { cat: 'Việt Nam & lễ hội', name: 'Yêu thương', text: 'Love ♥', style: { fontFamily: 'Pacifico', fontSize: 140, color: '#ff8fb8', shadowColor: '#ff2d75', shadowBlur: 26, shadowOpacity: 1 }, animLoop: LOOP('tx_pulseL', 0.5) },
  mid: { cat: 'Việt Nam & lễ hội', name: 'Trung thu', text: 'Tết Trung Thu', style: { fontFamily: 'Lobster', fontSize: 120, color: '#fde68a', shadowColor: '#f59e0b', shadowBlur: 24, shadowOpacity: 1, strokeWidth: 3, strokeColor: '#78350f' }, animIn: IN('tx_rise', 0.8) },
};

/** Gói “Hiệu ứng chữ” áp lên chữ đang chọn (chỉ đổi kiểu trang trí, giữ nguyên font/màu cơ bản) */
export const TEXT_FX_PACKS = {
  none: { name: 'Không', style: { hollow: false, outline2Width: 0, extrude: 0, echo: 0, split: 0, curve: 0 } },
  outline2: { name: 'Viền kép', style: { strokeWidth: 6, strokeColor: '#111111', outline2Width: 8, outline2Color: '#ffffff' } },
  extrude: { name: 'Khối 3D', style: { extrude: 10, extrudeColor: '#111827' } },
  longshadow: { name: 'Bóng dài', style: { extrude: 22, extrudeColor: '#1f2937' } },
  echo: { name: 'Bóng lặp', style: { echo: 4 } },
  glitch: { name: 'Glitch RGB', style: { split: 6 } },
  hollow: { name: 'Chữ rỗng', style: { hollow: true, strokeWidth: 4 } },
  glow: { name: 'Phát sáng', style: { shadowBlur: 30, shadowOpacity: 1, shadowX: 0, shadowY: 0 } },
  arch: { name: 'Cong vòm', style: { curve: 55 } },
  bowl: { name: 'Cong lõm', style: { curve: -55 } },
};
