// Chuẩn hoá văn bản tiếng Việt cho TTS: số → chữ, ngày giờ, đơn vị, viết tắt
const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const GROUPS = ['', 'nghìn', 'triệu', 'tỷ'];

function readTriple(n, full) {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10;
  const out = [];
  if (full || h > 0) out.push(DIGITS[h], 'trăm');
  if (t === 0) {
    if (u !== 0 && (full || h > 0)) out.push('linh', DIGITS[u]);
    else if (u !== 0) out.push(DIGITS[u]);
  } else if (t === 1) {
    out.push('mười');
    if (u === 5) out.push('lăm'); else if (u !== 0) out.push(DIGITS[u]);
  } else {
    out.push(DIGITS[t], 'mươi');
    if (u === 1) out.push('mốt');
    else if (u === 4) out.push('tư');
    else if (u === 5) out.push('lăm');
    else if (u !== 0) out.push(DIGITS[u]);
  }
  return out.join(' ');
}

/** Đọc số nguyên (BigInt-safe tới hàng nghìn tỷ tỷ) */
export function readInteger(str) {
  str = String(str).replace(/^0+(?=\d)/, '');
  if (!/^\d+$/.test(str)) return str;
  if (str === '0') return 'không';
  if (str.length > 15) return str.split('').map((d) => DIGITS[+d]).join(' ');
  const groups = [];
  for (let i = str.length; i > 0; i -= 3) groups.unshift(+str.slice(Math.max(0, i - 3), i));
  const out = [];
  const n = groups.length;
  groups.forEach((g, i) => {
    const idx = n - 1 - i; // 0 = đơn vị
    const name = idx >= 3 ? (idx === 3 ? 'tỷ' : idx === 4 ? 'nghìn tỷ' : 'triệu tỷ') : GROUPS[idx];
    if (g === 0) {
      if (idx === 3 && out.length) out.push('tỷ');
      return;
    }
    out.push(readTriple(g, i > 0));
    if (name) out.push(name);
  });
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

export function readNumber(raw) {
  // định dạng Việt: 1.234.567,89 ; cũng chấp nhận 1,234,567.89 nếu rõ ràng
  let s = raw;
  let neg = false;
  if (s.startsWith('-')) { neg = true; s = s.slice(1); }
  let intPart = s, dec = '';
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) { [intPart, dec = ''] = s.split(','); intPart = intPart.replace(/\./g, ''); }
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) { [intPart, dec = ''] = s.split('.'); intPart = intPart.replace(/,/g, ''); }
  else if (/^\d+,\d+$/.test(s)) [intPart, dec] = s.split(',');
  else if (/^\d+\.\d{1,2}$/.test(s)) [intPart, dec] = s.split('.');
  let out = readInteger(intPart);
  if (dec) out += ' phẩy ' + (dec.length <= 2 && dec[0] !== '0' ? readInteger(dec) : dec.split('').map((d) => DIGITS[+d]).join(' '));
  return (neg ? 'âm ' : '') + out;
}

// Ranh giới từ có hỗ trợ Unicode (\b của JS chỉ hiểu ký tự ASCII)
const W = (src, flags = '') => new RegExp(`(?<![\\p{L}\\d])(?:${src})(?![\\p{L}\\d])`, 'gu' + flags);
const ABBR = [
  [W('TP\\.?\\s?HCM'), 'thành phố Hồ Chí Minh'], [/TP\.\s?(?=\p{Lu})/gu, 'thành phố '], [W('HN'), 'Hà Nội'],
  [W('VN'), 'Việt Nam'], [W('UBND'), 'ủy ban nhân dân'], [W('TW'), 'trung ương'], [W('ĐH'), 'đại học'],
  [W('THPT'), 'trung học phổ thông'], [W('THCS'), 'trung học cơ sở'], [W('GS\\.?'), 'giáo sư'], [W('PGS\\.?'), 'phó giáo sư'],
  [W('TS\\.?'), 'tiến sĩ'], [W('ThS\\.?'), 'thạc sĩ'], [/v\.v\.?/g, 'vân vân'], [W('vv'), 'vân vân'],
  [W('ko|k', 'i'), 'không'], [W('đc', 'i'), 'được'], [W('ntn', 'i'), 'như thế nào'], [W('AI'), 'ây ai'], [W('CEO'), 'xi i âu'],
  [W('USD'), 'đô la Mỹ'], [W('VNĐ|VND'), 'đồng'], [/km\/h/g, 'ki lô mét trên giờ'],
  [/&/g, ' và '], [/\+/g, ' cộng '], [/@/g, ' a còng '], [/#(?=\w)/g, 'thăng '],
];

const UNITS = {
  '%': 'phần trăm', 'km': 'ki lô mét', 'm2': 'mét vuông', 'm²': 'mét vuông', 'm3': 'mét khối', 'cm': 'xăng ti mét',
  'mm': 'mi li mét', 'm': 'mét', 'kg': 'ki lô gam', 'g': 'gam', 'mg': 'mi li gam', 'l': 'lít', 'ml': 'mi li lít',
  'đ': 'đồng', 'k': 'nghìn', 'tr': 'triệu', 'h': 'giờ', 'p': 'phút', 's': 'giây', 'ha': 'héc ta', 'GB': 'ghi ga bai',
  'MB': 'mê ga bai', 'TB': 'tê ra bai', 'Hz': 'héc', 'MHz': 'mê ga héc', 'GHz': 'ghi ga héc', 'W': 'oát', 'kW': 'ki lô oát',
  '°C': 'độ xê', '°F': 'độ ép', '$': 'đô la',
};

export function normalizeVietnamese(input) {
  let s = ' ' + input.replace(/\r/g, '') + ' ';
  for (const [re, rep] of ABBR) s = s.replace(re, rep);
  // ngày tháng năm: 25/12/2024, 25-12-2024 (không lặp chữ "ngày"/"tháng" nếu đã có)
  const mon = (m) => (+m === 4 ? 'tư' : readInteger(m));
  s = s.replace(/(?:ngày\s+)?\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/gi, (_, d, m, y) => `ngày ${readInteger(d)} tháng ${mon(m)} năm ${readInteger(y)}`);
  s = s.replace(/(?:tháng\s+)?\b(\d{1,2})\/(\d{4})\b/gi, (_, m, y) => `tháng ${mon(m)} năm ${readInteger(y)}`);
  s = s.replace(/(?:ngày\s+)?\b(\d{1,2})\/(\d{1,2})\b(?!\/)/gi, (all, d, m) => (+m <= 12 && +d <= 31 ? `ngày ${readInteger(d)} tháng ${mon(m)}` : all.replace('/', ' trên ')));
  // giờ: 10:30, 10h30, 7h
  s = s.replace(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g, (_, h, m, sec) => `${readInteger(h)} giờ ${+m ? readInteger(m) + ' phút' : ''}${sec && +sec ? ' ' + readInteger(sec) + ' giây' : ''}`);
  s = s.replace(/\b(\d{1,2})h(\d{2})\b/g, (_, h, m) => `${readInteger(h)} giờ ${readInteger(m)}`);
  // tiền tệ: $100, 100$
  s = s.replace(/\$(\d[\d.,]*)/g, (_, n) => `${readNumber(n)} đô la`);
  // số thứ tự
  s = s.replace(/\bthứ (\d+)\b/gi, (m, n) => (n === '1' ? 'thứ nhất' : n === '4' ? 'thứ tư' : `thứ ${readInteger(n)}`));
  // khoảng số 5-10
  s = s.replace(/\b(\d+)\s?[-–]\s?(\d+)\b/g, (_, a, b) => `${readNumber(a)} đến ${readNumber(b)}`);
  // số + đơn vị (đơn vị một chữ cái phải viết liền số để tránh nhầm)
  const esc = (u) => u.replace(/[$^*+?.()|[\]{}\\/]/g, '\\$&');
  const keys = Object.keys(UNITS).sort((a, b) => b.length - a.length);
  const longU = keys.filter((u) => u.length > 1 || /[%$]/.test(u)).map(esc).join('|');
  const shortU = keys.filter((u) => u.length === 1 && !/[%$]/.test(u)).map(esc).join('|');
  s = s.replace(new RegExp(`(-?\\d[\\d.,]*)\\s?(${longU})(?![\\p{L}\\d])`, 'gu'), (_, n, u) => `${readNumber(n)} ${UNITS[u]}`);
  s = s.replace(new RegExp(`(-?\\d[\\d.,]*)(${shortU})(?![\\p{L}\\d])`, 'gu'), (_, n, u) => `${readNumber(n)} ${UNITS[u]}`);
  // số còn lại
  s = s.replace(/-?\d[\d.,]*\d|\d/g, (n) => readNumber(n));
  // dọn ký tự đặc biệt
  s = s.replace(/[*_~`|<>[\]{}]/g, ' ').replace(/["“”«»]/g, '').replace(/\s+/g, ' ');
  return s.trim();
}

/** Tách câu để tổng hợp từng câu (giúp đồng bộ phụ đề chính xác) */
export function splitSentences(text, maxLen = 220) {
  const raw = text.replace(/\r/g, '').split(/\n+/).flatMap((p) => p.match(/(?:[^.!?…;]|[.!?…;](?![\s"”)]|$))+[.!?…;]*["”)]?\s*|[.!?…;]+["”)]?\s*/gu) || [p]);
  const out = [];
  for (let s of raw) {
    s = s.trim();
    if (!s) continue;
    while (s.length > maxLen) {
      let cut = s.lastIndexOf(',', maxLen);
      if (cut < maxLen * 0.4) cut = s.lastIndexOf(' ', maxLen);
      if (cut <= 0) cut = maxLen;
      out.push(s.slice(0, cut + 1).trim());
      s = s.slice(cut + 1).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

/** Chia một câu thành các đoạn phụ đề ngắn (kiểu TikTok) */
export function chunkCaption(sentence, maxWords = 7) {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return [sentence];
  const n = Math.ceil(words.length / maxWords);
  const per = Math.ceil(words.length / n);
  const out = [];
  for (let i = 0; i < words.length; i += per) out.push(words.slice(i, i + per).join(' '));
  return out;
}
