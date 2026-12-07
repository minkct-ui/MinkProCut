// Dựng chữ (văn bản, phụ đề, nhãn dán emoji) lên canvas 2D → texture
import { hexA } from '../core/util.js';

const cache = new Map(); // clipId -> { canvas, key, w, h }
const measureCtx = document.createElement('canvas').getContext('2d');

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
  const key = JSON.stringify([text, s, Math.round(rs * 100), projectW, visible, hiCount]);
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
  const pad = Math.ceil(Math.max(s.strokeWidth * rs, shadowExt, bgPad) + 4 * rs + 2);
  const cw = Math.ceil(textW + pad * 2), ch = Math.ceil(textH + pad * 2);

  const c = entry.canvas;
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, cw, ch);
  g.font = ctx.font;
  if ('letterSpacing' in g) g.letterSpacing = ctx.letterSpacing;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.lineJoin = 'round';

  if (s.bgOpacity > 0) {
    g.fillStyle = hexA(s.bgColor, s.bgOpacity);
    const r = Math.min(s.bgRadius * rs, ch / 2);
    const bx = pad - bgPad, by = pad - bgPad, bw = textW + bgPad * 2, bh = textH + bgPad * 2;
    g.beginPath();
    if (g.roundRect) g.roundRect(bx, by, bw, bh, r); else g.rect(bx, by, bw, bh);
    g.fill();
  }

  let fill = s.color;
  if (s.gradient) {
    const gr = g.createLinearGradient(0, pad, 0, pad + textH);
    gr.addColorStop(0, s.color); gr.addColorStop(1, s.gradientColor);
    fill = gr;
  }
  const setShadow = (on) => {
    if (on && (s.shadowBlur > 0 || s.shadowX || s.shadowY)) {
      g.shadowColor = hexA(s.shadowColor, s.shadowOpacity ?? 0.6);
      g.shadowBlur = s.shadowBlur * rs; g.shadowOffsetX = s.shadowX * rs; g.shadowOffsetY = s.shadowY * rs;
    } else { g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0; }
  };

  let consumed = 0;
  lines.forEach((line, i) => {
    const chars = [...line];
    const lw = widths[i];
    let x = pad;
    if (s.align === 'center') x = pad + (textW - lw) / 2;
    else if (s.align === 'right') x = pad + textW - lw;
    const y = pad + lh * i + lh / 2;
    const vis = Math.max(0, Math.min(chars.length, visible - consumed));
    const hi = Math.max(0, Math.min(vis, hiCount - consumed));
    consumed += chars.length + 1; // +1 cho ký tự xuống dòng/khoảng trắng bị cắt
    if (!vis) return;
    const segs = [];
    if (hi > 0) segs.push([chars.slice(0, hi).join(''), s.highlightColor]);
    if (vis > hi) segs.push([chars.slice(hi, vis).join(''), fill]);
    let cx = x;
    for (const [str, col] of segs) {
      if (s.strokeWidth > 0) {
        setShadow(true);
        g.strokeStyle = s.strokeColor; g.lineWidth = s.strokeWidth * 2 * rs;
        g.strokeText(str, cx, y);
        setShadow(false);
      } else setShadow(true);
      g.fillStyle = col;
      g.fillText(str, cx, y);
      cx += g.measureText(str).width;
    }
  });
  setShadow(false);
  entry.key = key;
  entry.w = cw / rs; entry.h = ch / rs;
  return entry;
}

export function dropTextCache(id) { cache.delete(id); }

export const FONTS = [
  'Be Vietnam Pro', 'Roboto', 'Montserrat', 'Oswald', 'Anton', 'Bangers', 'Lobster', 'Pacifico', 'Dancing Script',
  'Playfair Display', 'Baloo 2', 'Nunito', 'Patrick Hand', 'Pattaya', 'Saira Stencil One', 'Arial', 'Georgia', 'Courier New',
];
