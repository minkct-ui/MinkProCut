// Hình vẽ vector (khung, mũi tên, hình học): sinh SVG rồi dùng như ảnh — phóng to vẫn nét vì SVG được vẽ lại ở kích thước 1024
export const SHAPES = {
  rect: { name: 'Hình chữ nhật', d: 'M64 128h896v768H64z' },
  round: { name: 'Chữ nhật bo góc', d: 'M200 128h624a136 136 0 0 1 136 136v496a136 136 0 0 1-136 136H200A136 136 0 0 1 64 760V264a136 136 0 0 1 136-136z' },
  circle: { name: 'Hình tròn', d: 'M512 64a448 448 0 1 0 0 896 448 448 0 1 0 0-896z' },
  triangle: { name: 'Tam giác', d: 'M512 96L960 928H64z' },
  star: { name: 'Ngôi sao', d: 'M512 64l140 285 314 46-227 221 54 312-281-148-281 148 54-312L58 395l314-46z' },
  heart: { name: 'Trái tim', d: 'M512 928C192 704 64 544 64 352 64 208 176 96 320 96c80 0 152 40 192 104 40-64 112-104 192-104 144 0 256 112 256 256 0 192-128 352-448 576z' },
  arrow: { name: 'Mũi tên', d: 'M64 384h544V192l352 320-352 320V640H64z' },
  chevron: { name: 'Dấu chevron', d: 'M192 128h224l352 384-352 384H192l352-384z' },
  bubble: { name: 'Khung thoại', d: 'M200 96h624a136 136 0 0 1 136 136v360a136 136 0 0 1-136 136H512L288 928V728h-88A136 136 0 0 1 64 592V232A136 136 0 0 1 200 96z' },
  diamond: { name: 'Hình thoi', d: 'M512 64l448 448-448 448L64 512z' },
  hex: { name: 'Lục giác', d: 'M288 96h448l256 416-256 416H288L32 512z' },
  cross: { name: 'Dấu cộng', d: 'M384 64h256v320h320v256H640v320H384V640H64V384h320z' },
  ring: { name: 'Vòng tròn', d: 'M512 64a448 448 0 1 0 0 896 448 448 0 1 0 0-896zm0 128a320 320 0 1 1 0 640 320 320 0 1 1 0-640z', evenodd: true, noStroke: false },
  line: { name: 'Đường thẳng', line: true },
  frame: { name: 'Khung viền', d: 'M64 128h896v768H64zM160 224v576h704V224z', evenodd: true },
};

/** Chuỗi SVG của một hình (kích thước 1024×1024; hình chiếm gần hết khung) */
export function shapeSVG(kind, { fill = '#ffffff', stroke = '#000000', strokeWidth = 0, noFill = false } = {}) {
  const s = SHAPES[kind] || SHAPES.rect;
  const sw = Math.max(0, strokeWidth);
  const common = `fill="${noFill ? 'none' : fill}" stroke="${sw ? stroke : 'none'}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"`;
  const body = s.line
    ? `<line x1="64" y1="512" x2="960" y2="512" stroke="${sw || 1 ? (noFill ? stroke : fill) : fill}" stroke-width="${Math.max(24, sw)}" stroke-linecap="round"/>`
    : `<path d="${s.d}" ${s.evenodd ? 'fill-rule="evenodd" ' : ''}${common}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;
}
