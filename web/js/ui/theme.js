// Giao diện (theme): bảng màu, bo góc, mật độ, hiệu ứng nền – lưu trong trình duyệt
import { bus } from '../core/store.js';

export const THEMES = {
  dark: {
    name: 'Tối chuyên nghiệp', icon: '🌑', light: false, preview: ['#0b0d12', '#22d3ee', '#8b5cf6'],
    v: { bg: '#0b0d12', bg2: '#11141b', panel: '#161a23', panel2: '#1c212c', line: '#262c39', line2: '#313849', text: '#e6e9ef', dim: '#8a93a6', accent: '#22d3ee', accent2: '#8b5cf6', stage: '#07080b' },
  },
  kawaii: {
    name: 'Kawaii tím pastel', icon: '🎀', light: true, preview: ['#f6f0fb', '#a78bfa', '#f9a8d4'],
    v: { bg: '#f4edfb', bg2: '#efe6f9', panel: '#fbf8fe', panel2: '#f3ecfb', line: '#e7dcf4', line2: '#d9c9ef', text: '#4a3b63', dim: '#85769f', accent: '#a78bfa', accent2: '#f9a8d4', stage: '#e9def6' },
    font: "'Nunito', 'Baloo 2', var(--font-base)", radius: 16,
  },
  anime: {
    name: 'Đêm anime hồng', icon: '🌙', light: false, preview: ['#16132c', '#f472b6', '#a78bfa'],
    v: { bg: '#110f24', bg2: '#16132c', panel: '#1c1937', panel2: '#252145', line: '#2e2954', line2: '#3b3568', text: '#f3eefe', dim: '#a59cc9', accent: '#f472b6', accent2: '#a78bfa', stage: '#0b0a1a' },
    radius: 14,
  },
  neon: {
    name: 'Neon cyberpunk', icon: '⚡', light: false, preview: ['#05060a', '#00f0ff', '#ff2bd6'],
    v: { bg: '#04050a', bg2: '#070a12', panel: '#0a0f1a', panel2: '#0f1626', line: '#14233a', line2: '#1c3354', text: '#d8f6ff', dim: '#6f8fb0', accent: '#00f0ff', accent2: '#ff2bd6', stage: '#020306' },
    radius: 6,
  },
  neumorph: {
    name: 'Neumorphism be', icon: '🥛', light: true, preview: ['#efe9e1', '#0f5257', '#d6cfc4'],
    v: { bg: '#ece6dd', bg2: '#e8e1d7', panel: '#f1ece5', panel2: '#ebe5dc', line: '#ddd5c9', line2: '#cfc6b8', text: '#23393a', dim: '#7c8582', accent: '#0f5257', accent2: '#2a8a86', stage: '#ddd6cb' },
    radius: 14,
  },
  sunset: {
    name: 'Hoàng hôn tím', icon: '🌄', light: false, preview: ['#1c1424', '#fb923c', '#c084fc'],
    v: { bg: '#17111f', bg2: '#1c1424', panel: '#231a2d', panel2: '#2d2139', line: '#3a2b48', line2: '#4a3759', text: '#f7ecf2', dim: '#b39cb4', accent: '#fb923c', accent2: '#c084fc', stage: '#100b16' },
    radius: 12,
  },
  glass: {
    name: 'Kính băng (glass)', icon: '🧊', light: true, preview: ['#e6eef8', '#60a5fa', '#a5b4fc'],
    v: { bg: '#e3ebf6', bg2: 'rgba(255,255,255,.55)', panel: 'rgba(255,255,255,.62)', panel2: 'rgba(255,255,255,.78)', line: 'rgba(148,163,184,.28)', line2: 'rgba(148,163,184,.45)', text: '#1e293b', dim: '#64748b', accent: '#3b82f6', accent2: '#a78bfa', stage: 'rgba(15,23,42,.88)' },
    radius: 16,
  },
  vietnam: {
    name: 'Việt Nam đỏ – vàng', icon: '🇻🇳', light: false, preview: ['#2a0d0d', '#facc15', '#dc2626'],
    v: { bg: '#1a0a0a', bg2: '#220d0d', panel: '#2a1111', panel2: '#361616', line: '#4a1e1e', line2: '#612828', text: '#fdf3dc', dim: '#d6b48a', accent: '#facc15', accent2: '#dc2626', stage: '#120606' },
    font: "'Be Vietnam Pro', var(--font-base)", radius: 10,
  },

  // ---- Bộ chủ đề “Moodboard UI” (1.17.0): dựng theo 18 ảnh tham khảo giao diện ----
  dreamnight: {
    name: 'Đêm mộng sao', icon: '🌙', light: false, preview: ['#232860', '#ff9ccf', '#9fd0ff'],
    v: { bg: '#1d2152', bg2: '#232860', panel: '#2a2f6e', panel2: '#343a82', line: '#444b96', line2: '#5a62ad', text: '#f4efff', dim: '#b4b9e6', accent: '#ff9ccf', accent2: '#9fd0ff', stage: '#12153a' },
    font: "'Nunito', 'Baloo 2', var(--font-base)", radius: 18,
  },
  tokyo: {
    name: 'Phố đêm Tokyo', icon: '🌆', light: false, preview: ['#1a1738', '#ff7eb3', '#7c6cf0'],
    v: { bg: '#171532', bg2: '#1c1a3c', panel: '#222042', panel2: '#2b2850', line: '#38346a', line2: '#4a4584', text: '#f3eefc', dim: '#aaa4cc', accent: '#ff7eb3', accent2: '#7c6cf0', stage: '#0d0b1e' },
    radius: 14,
  },
  mountain: {
    name: 'Núi tím hổ phách', icon: '🏔️', light: false, preview: ['#1b1726', '#ffa65c', '#a06cd5'],
    v: { bg: '#1b1726', bg2: '#211b2e', panel: '#2a2336', panel2: '#34293f', line: '#46385a', line2: '#5a4870', text: '#f6ece4', dim: '#b9a7b8', accent: '#ffa65c', accent2: '#a06cd5', stage: '#120e1a' },
    radius: 10,
  },
  crystal: {
    name: 'Pha lê bạc', icon: '💎', light: true, glass: true, preview: ['#e9f0fb', '#5b7cfa', '#8ad0ff'],
    v: { bg: '#e6eefa', bg2: 'rgba(255,255,255,.6)', panel: 'rgba(255,255,255,.68)', panel2: 'rgba(255,255,255,.84)', line: 'rgba(120,140,190,.25)', line2: 'rgba(120,140,190,.42)', text: '#1b2540', dim: '#5d6b8c', accent: '#4f6ef0', accent2: '#8ad0ff', stage: '#dfe8f5' },
    radius: 18,
  },
  periwinkle: {
    name: 'Tím lam thương mại', icon: '🛍️', light: true, glass: true, preview: ['#e3e7fb', '#5b64e8', '#c78bf0'],
    v: { bg: '#e2e6fa', bg2: 'rgba(255,255,255,.55)', panel: 'rgba(255,255,255,.7)', panel2: 'rgba(255,255,255,.86)', line: 'rgba(110,120,200,.22)', line2: 'rgba(110,120,200,.4)', text: '#1c2250', dim: '#646b9a', accent: '#5560e0', accent2: '#c78bf0', stage: '#dadffa' },
    radius: 14,
  },
  sunwash: {
    name: 'Nắng pastel', icon: '🌤️', light: true, glass: true, preview: ['#f6ecd9', '#3b8fd4', '#e9b872'],
    v: { bg: '#f1e8dc', bg2: 'rgba(255,255,255,.55)', panel: 'rgba(255,255,255,.72)', panel2: 'rgba(255,255,255,.88)', line: 'rgba(150,130,170,.25)', line2: 'rgba(150,130,170,.42)', text: '#2c2a3c', dim: '#76708a', accent: '#2f86c9', accent2: '#e9b872', stage: '#ebe2d6' },
    radius: 16,
  },
  tropical: {
    name: 'Nhiệt đới bạc hà', icon: '🌿', light: true, preview: ['#dcefe3', '#2a8a62', '#f4a6a0'],
    v: { bg: '#d9ede1', bg2: '#d0e7d8', panel: '#f1f8f2', panel2: '#e5f1e8', line: '#c1dbc9', line2: '#a8cdb5', text: '#1f4a3a', dim: '#628a78', accent: '#2a8a62', accent2: '#f4a6a0', stage: '#cde4d6' },
    font: "'Nunito', var(--font-base)", radius: 18,
  },
  coral: {
    name: 'San hô & lam rêu', icon: '🪸', light: false, preview: ['#243438', '#ff9a86', '#f6c18a'],
    v: { bg: '#243438', bg2: '#2a3d42', panel: '#30454b', panel2: '#3a5258', line: '#47616a', line2: '#5b7882', text: '#f7ebe4', dim: '#a9c0c3', accent: '#ff9a86', accent2: '#f6c18a', stage: '#1a2528' },
    radius: 8,
  },
  mist: {
    name: 'Sương mai xanh sage', icon: '🌫️', light: true, glass: true, preview: ['#cfdcdd', '#4f7d70', '#e8aeb7'],
    v: { bg: '#cddadb', bg2: 'rgba(246,250,250,.55)', panel: 'rgba(247,251,251,.68)', panel2: 'rgba(255,255,255,.82)', line: 'rgba(80,110,115,.22)', line2: 'rgba(80,110,115,.38)', text: '#2c3b43', dim: '#60767b', accent: '#4a786b', accent2: '#e8aeb7', stage: '#c3d2d4' },
    radius: 16,
  },
  lotus: {
    name: 'Đêm sen', icon: '🪷', light: false, glass: true, preview: ['#0b1a24', '#5fd6c4', '#e8a9c4'],
    v: { bg: '#0a1822', bg2: '#0e202c', panel: 'rgba(20,42,54,.82)', panel2: 'rgba(27,54,68,.86)', line: '#264656', line2: '#34596b', text: '#e8f4f2', dim: '#8fb0b5', accent: '#5fd6c4', accent2: '#e8a9c4', stage: '#07111a' },
    radius: 16,
  },
  earth: {
    name: 'Đất & rêu', icon: '🍂', light: true, preview: ['#e9dfd0', '#55705f', '#d9a36a'],
    v: { bg: '#e7dccb', bg2: '#e0d4c1', panel: '#f6f0e6', panel2: '#eee6d8', line: '#d6c9b4', line2: '#c4b59c', text: '#38382c', dim: '#80765f', accent: '#4f6b59', accent2: '#d9a36a', stage: '#d3c7b3' },
    radius: 14,
  },
  finance: {
    name: 'Xanh đêm tài chính', icon: '📈', light: false, preview: ['#060d1f', '#4b8cff', '#34d399'],
    v: { bg: '#060d1f', bg2: '#0a1429', panel: '#0e1a33', panel2: '#142343', line: '#1c2f55', line2: '#2a4272', text: '#e8eefc', dim: '#8b9cc4', accent: '#4b8cff', accent2: '#34d399', stage: '#040916' },
    radius: 12,
  },
  cloud: {
    name: 'Xám mây', icon: '☁️', light: true, preview: ['#dfe3e8', '#3b78e7', '#f2994a'],
    v: { bg: '#dde2e8', bg2: '#e6e9ee', panel: '#f4f6f8', panel2: '#eaedf1', line: '#d1d7de', line2: '#bcc4cd', text: '#2a313a', dim: '#68737f', accent: '#3472e0', accent2: '#f2994a', stage: '#ccd3db' },
    radius: 14,
  },
};

export const ACCENTS = [
  ['Mặc định', null], ['Đại dương', '#0ea5e9'], ['Ngọc', '#14b8a6'], ['Lá', '#22c55e'], ['Nắng', '#f59e0b'],
  ['San hô', '#f97316'], ['Hồng', '#ec4899'], ['Oải hương', '#8b5cf6'], ['Đỏ son', '#ef4444'], ['Than', '#64748b'],
];

const KEY = 'mink-appearance';
export const appearance = Object.assign(
  { theme: 'dark', accent: null, radius: null, density: 'normal', reduceMotion: false, mascot: true },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(),
);

/** Chọn chữ trắng hay chữ tối cho nền màu nhấn (đủ tương phản cả khi người dùng tự chọn màu nhấn sáng) */
const lum = (hex) => { const m = /^#?([0-9a-f]{6})/i.exec(hex || ''); if (!m) return 0; const n = parseInt(m[1], 16); const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
export const onColor = (hex) => { const L = lum(hex); return 1.05 / (L + 0.05) >= (L + 0.05) / 0.061 ? '#ffffff' : '#1b1b2a'; };

export function applyTheme() {
  const th = THEMES[appearance.theme] || THEMES.dark;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(th.v)) root.style.setProperty('--' + k, v);
  const acc = appearance.accent || th.v.accent;
  root.style.setProperty('--accent', acc);
  root.style.setProperty('--grad', `linear-gradient(135deg, ${acc}, ${appearance.accent ? acc + 'aa' : th.v.accent2})`);
  root.style.setProperty('--r', (appearance.radius ?? th.radius ?? 10) + 'px');
  root.style.setProperty('--font', th.font || 'var(--font-base)');
  root.style.setProperty('--on-accent', onColor(acc));
  root.dataset.glass = th.glass ? '1' : '0';
  root.dataset.theme = appearance.theme;
  root.dataset.light = th.light ? '1' : '0';
  root.dataset.density = appearance.density;
  root.dataset.motion = appearance.reduceMotion ? 'reduce' : 'full';
  root.dataset.mascot = appearance.mascot ? '1' : '0';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', th.v.bg);
  bus.emit('theme');
}

export function setAppearance(patch) {
  Object.assign(appearance, patch);
  try { localStorage.setItem(KEY, JSON.stringify(appearance)); } catch {}
  applyTheme();
}
