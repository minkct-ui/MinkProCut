// Dựng chữ (văn bản, phụ đề, nhãn dán emoji) lên canvas 2D → texture
// Hỗ trợ: viền kép, bóng, đùn khối 3D (extrude), bóng lặp (echo), tách màu glitch, chữ rỗng, chữ cong,
// và hoạt ảnh từng ký tự (core/textanim.js).
import { hexA } from '../core/util.js';
import { needsGlyphPass, glyphState, unitCount, isTextAnim } from '../core/textanim.js';

const cache = new Map(); // clipId -> { canvas, key, w, h }
const measureCtx = document.createElement('canvas').getContext('2d');
let fontEpoch = 0; // tăng khi có font mới tải xong → dựng lại chữ với font đúng
document.fonts?.addEventListener?.('loadingdone', () => { fontEpoch++; });

function fontStr(s, px) {
  return `${s.italic ? 'italic ' : ''}${s.bold ? '700' : '400'} ${px}px "${s.fontFamily}", "Be Vietnam Pro", "Segoe UI", "Noto Color Emoji", sans-serif`;
}

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para) { out.push(''); continue; }
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const test = line + w;
      if (line && ctx.measureText(test).width > maxW && w.trim()) { out.push(line.trimEnd()); line = w.trimStart(); }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

/**
 * @returns {{canvas:HTMLCanvasElement,w:number,h:number,key:string}}
 */
export function rasterizeText(clip, localT, rs, projectW, reveal = 1) {
  const s = clip.style;
  let text = String(clip.text ?? '');
  if (s.uppercase) text = text.toLocaleUpperCase('vi');
  const prog = s.highlight ? Math.max(0, Math.min(1, localT / Math.max(0.01, clip.duration))) : 0;
  const total = [...text].length;
  const visible = reveal >= 1 ? total : Math.floor(total * reveal);
  let hiCount = 0;
  if (s.highlight) {
    hiCount = Math.floor(total * prog + 0.5);
    if (s.highlightMode === 'word') {
      const chars = [...text];
      // đẩy tới hết từ hiện tại
      while (hiCount < total && hiCount > 0 && !/\s/.test(chars[hiCount - 1]) && !/\s/.test(chars[hiCount])) hiCount++;
    }
  }
  const curve = +s.curve || 0;
  const glyphPass = needsGlyphPass(clip, localT) || curve !== 0;
  const tq = glyphPass ? Math.round(localT * 60) : 0; // dựng lại theo từng khung khi có hoạt ảnh ký tự
  const animKey = glyphPass ? [clip.animIn, clip.animOut, clip.animLoop] : 0;
  const key = JSON.stringify([text, s, Math.round(rs * 100), projectW, visible, hiCount, tq, animKey, fontEpoch]);
  let entry = cache.get(clip.id);
  if (entry && entry.key === key) return entry;
  if (!entry) { entry = { canvas: document.createElement('canvas') }; cache.set(clip.id, entry); }

  const fs = s.fontSize * rs;
  const ctx = measureCtx;
  ctx.font = fontStr(s, fs);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(s.letterSpacing || 0) * rs}px`;
  const maxW = (projectW * (s.boxWidth || 90)) / 100 * rs;
  const lines = wrapLines(ctx, text, maxW);
  const widths = lines.map((l) => ctx.measureText(l).width);
  const lh = fs * (s.lineHeight || 1.2);
  const textW = Math.max(1, ...widths);
  const textH = lh * lines.length;
  const shadowExt = s.shadowBlur > 0 || s.shadowX || s.shadowY ? (s.shadowBlur * 2 + Math.max(Math.abs(s.shadowX), Math.abs(s.shadowY))) * rs : 0;
  const bgPad = s.bgOpacity > 0 ? s.bgPadding * rs : 0;
  const ext = ((+s.extrude || 0) + (+s.split || 0) + (+s.echo || 0) * 14 + (+s.outline2Width || 0)) * rs;
  const strokeW = Math.max(s.strokeWidth || 0, s.hollow ? 3 : 0) + (+s.outline2Width || 0);
  const pad = Math.ceil(Math.max(strokeW * rs, shadowExt * (glyphPass ? 1.6 : 1), bgPad, ext) + 4 * rs + 2);
  // chữ cong: tính bán kính từng dòng
  const th = Math.abs(curve) / 100 * Math.PI * 0.9;
  const maxDrop = th > 0.001 ? (textW / th) * (1 - Math.cos(th / 2)) : 0;
  const extraX = glyphPass ? Math.ceil(fs * 1.2) : 0;
  const extraY = glyphPass ? Math.ceil(fs * 1.2 + maxDrop) : 0;
  const ox = pad + extraX, oy = pad + extraY;
  const cw = Math.ceil(textW + ox * 2), ch = Math.ceil(textH + oy * 2);

  const c = entry.canvas;
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if ('filter' in g) g.filter = 'none';
  g.clearRect(0, 0, cw, ch);
  g.font = ctx.font;
  if ('letterSpacing' in g) g.letterSpacing = ctx.letterSpacing;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.lineJoin = 'round';

  if (s.bgOpacity > 0) {
    g.fillStyle = hexA(s.bgColor, s.bgOpacity);
    const r = Math.min(s.bgRadius * rs, ch / 2);
    const bx = ox - bgPad, by = oy - bgPad, bw = textW + bgPad * 2, bh = textH + bgPad * 2;
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, by, bw, bh, r); else g.rect(bx, by, bw, bh);
    g.fill();
  }

  const blockFill = () => {
    if (!s.gradient) return s.color;
    const gr = g.createLinearGradient(0, oy, 0, oy + textH);
    gr.addColorStop(0, s.color); gr.addColorStop(1, s.gradientColor);
    return gr;
  };
  const lineFill = () => { // gradient theo toạ độ cục bộ của ký tự (khi có biến đổi)
    if (!s.gradient) return s.color;
    const gr = g.createLinearGradient(0, -lh / 2, 0, lh / 2);
    gr.addColorStop(0, s.color); gr.addColorStop(1, s.gradientColor);
    return gr;
  };
  const setShadow = (on, glow = 1) => {
    if (on && (s.shadowBlur > 0 || s.shadowX || s.shadowY)) {
      g.shadowColor = hexA(s.shadowColor, Math.min(1, (s.shadowOpacity ?? 0.6)));
      g.shadowBlur = s.shadowBlur * rs * glow; g.shadowOffsetX = s.shadowX * rs; g.shadowOffsetY = s.shadowY * rs;
    } else { g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0; }
  };

  /** Vẽ một đoạn chữ tại (x, y giữa dòng) với toàn bộ lớp hiệu ứng. Toạ độ đã ở hệ cục bộ. */
  const drawRun = (str, x, y, fill, glow = 1) => {
    const ex = +s.extrude || 0;
    if (ex > 0) { // đùn khối 3D / bóng đổ dài
      g.fillStyle = s.extrudeColor || '#000000';
      const steps = Math.min(24, Math.max(1, Math.round(ex * rs)));
      const stepPx = (ex * rs) / steps;
      for (let k = steps; k >= 1; k--) g.fillText(str, x + k * stepPx * 0.7, y + k * stepPx * 0.7);
    }
    const ec = +s.echo || 0;
    if (ec > 0) { // bóng lặp mờ dần
      for (let k = ec; k >= 1; k--) { const keep = g.globalAlpha; g.globalAlpha = keep * (0.22 * (ec - k + 1) / ec + 0.06); g.fillStyle = typeof fill === 'string' ? fill : s.color; g.fillText(str, x - k * 14 * rs, y + k * 6 * rs); g.globalAlpha = keep; }
    }
    const sp = (+s.split || 0) * rs;
    if (sp > 0) { // tách kênh màu kiểu glitch
      const keep = g.globalAlpha; const op = g.globalCompositeOperation;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = keep * 0.85;
      g.fillStyle = '#ff2d55'; g.fillText(str, x - sp, y);
      g.fillStyle = '#00e5ff'; g.fillText(str, x + sp, y);
      g.globalCompositeOperation = op; g.globalAlpha = keep;
    }
    const o2 = +s.outline2Width || 0;
    if (o2 > 0) { // viền kép: viền ngoài rộng hơn
      g.strokeStyle = s.outline2Color || '#ffffff'; g.lineWidth = ((s.strokeWidth || 0) + o2) * 2 * rs;
      g.strokeText(str, x, y);
    }
    const sw = Math.max(s.strokeWidth || 0, s.hollow ? 3 : 0);
    if (sw > 0) {
      setShadow(true, glow);
      g.strokeStyle = s.hollow ? (typeof fill === 'string' ? fill : s.color) : s.strokeColor; g.lineWidth = sw * 2 * rs;
      g.strokeText(str, x, y);
      setShadow(false);
    } else if (!s.hollow) setShadow(true, glow);
    if (!s.hollow) { g.fillStyle = fill; g.fillText(str, x, y); }
    setShadow(false);
  };

  if (!glyphPass) {
    // ---- đường nhanh: vẽ theo dòng, không biến đổi từng ký tự ----
    let consumed = 0;
    lines.forEach((line, i) => {
      const chars = [...line];
      const lw = widths[i];
      let x = ox;
      if (s.align === 'center') x = ox + (textW - lw) / 2;
      else if (s.align === 'right') x = ox + textW - lw;
      const y = oy + lh * i + lh / 2;
      const vis = Math.max(0, Math.min(chars.length, visible - consumed));
      const hi = Math.max(0, Math.min(vis, hiCount - consumed));
      consumed += chars.length + 1; // +1 cho ký tự xuống dòng/khoảng trắng bị cắt
      if (!vis) return;
      const segs = [];
      const fill = blockFill();
      if (hi > 0) segs.push([chars.slice(0, hi).join(''), s.highlightColor]);
      if (vis > hi) segs.push([chars.slice(hi, vis).join(''), fill]);
      let cx = x;
      for (const [str, col] of segs) {
        drawRun(str, cx, y, col);
        cx += g.measureText(str).width;
      }
    });
  } else {
    // ---- đường chi tiết: từng ký tự có biến đổi riêng ----
    const hasInOut = isTextAnim(clip.animIn?.type) || isTextAnim(clip.animOut?.type);
    const unitBy = hasInOut ? (clip.animIn?.by || clip.animOut?.by || 'char') : 'char';
    const nUnits = unitCount([...text], unitBy);
    let consumed = 0, unit = -1, inWord = false;
    lines.forEach((line, li) => {
      const chars = [...line];
      const lw = widths[li];
      let x0 = ox;
      if (s.align === 'center') x0 = ox + (textW - lw) / 2;
      else if (s.align === 'right') x0 = ox + textW - lw;
      const y0 = oy + lh * li + lh / 2;
      const R = th > 0.001 ? lw / th : 0;
      const sign = curve >= 0 ? 1 : -1;
      const drop = R ? R * (1 - Math.cos(th / 2)) : 0;
      g.font = ctx.font;
      for (let i = 0; i < chars.length; i++) {
        const gi = consumed + i; // chỉ số ký tự trong toàn văn bản (để karaoke/typewriter)
        const ch1 = chars[i];
        const isWs = /\s/.test(ch1);
        if (unitBy === 'word') { if (!isWs && !inWord) { unit++; inWord = true; } else if (isWs) inWord = false; }
        else if (!isWs) unit++;
        if (isWs || gi >= visible) continue;
        const pre = ctx.measureText(chars.slice(0, i).join('')).width;
        const w = ctx.measureText(chars.slice(0, i + 1).join('')).width - pre;
        const st = unitBy === 'all' ? glyphState(clip, localT, 0, 1, fs) : glyphState(clip, localT, Math.max(0, unit), nUnits, fs);
        let px = x0 + pre + w / 2, py = y0, rot = st.rot;
        if (R) { // đặt ký tự lên cung tròn
          const xc = pre + w / 2 - lw / 2;
          const ang = xc / R;
          px = x0 + lw / 2 + R * Math.sin(ang);
          py = y0 + sign * (R * (1 - Math.cos(ang)) - drop / 2);
          rot += sign * ang;
        }
        g.save();
        g.translate(px + st.dx, py + st.dy);
        if (rot) g.rotate(rot);
        if (st.sx !== 1 || st.sy !== 1) g.scale(st.sx, st.sy);
        g.globalAlpha = Math.max(0, Math.min(1, st.a));
        if (st.blur > 0.3 && 'filter' in g) g.filter = `blur(${st.blur.toFixed(1)}px)`;
        let fill;
        if (st.hue != null) fill = `hsl(${st.hue.toFixed(0)}, 92%, 62%)`;
        else if (hiCount > 0 && gi < hiCount) fill = s.highlightColor;
        else fill = lineFill();
        drawRun(ch1, -w / 2, 0, fill, st.glow);
        g.restore();
      }
      consumed += chars.length + 1;
    });
  }
  setShadow(false);
  entry.key = key;
  entry.w = cw / rs; entry.h = ch / rs;
  return entry;
}

export function dropTextCache(id) { cache.delete(id); }

export const FONTS = [
  'Be Vietnam Pro', 'Roboto', 'Montserrat', 'Oswald', 'Anton', 'Bangers', 'Lobster', 'Pacifico', 'Dancing Script',
  'Playfair Display', 'Baloo 2', 'Nunito', 'Patrick Hand', 'Pattaya', 'Saira Stencil One',
  'Barlow Condensed', 'Lexend', 'Josefin Sans', 'Quicksand', 'Mali', 'Itim', 'Kanit', 'Chakra Petch', 'Cormorant Garamond', 'Sriracha',
  'Arial', 'Georgia', 'Courier New',
];
