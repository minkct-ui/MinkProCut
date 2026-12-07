// Giao diện (theme): bảng màu, bo góc, mật độ, hiệu ứng nền – lưu trong trình duyệt
import { bus } from '../core/store.js';

export const THEMES = {
  dark: {
    name: 'Tối chuyên nghiệp', icon: '🌑', light: false, preview: ['#0b0d12', '#22d3ee', '#8b5cf6'],
    v: { bg: '#0b0d12', bg2: '#11141b', panel: '#161a23', panel2: '#1c212c', line: '#262c39', line2: '#313849', text: '#e6e9ef', dim: '#8a93a6', accent: '#22d3ee', accent2: '#8b5cf6', stage: '#07080b' },
  },
  kawaii: {
    name: 'Kawaii tím pastel', icon: '🎀', light: true, preview: ['#f6f0fb', '#a78bfa', '#f9a8d4'],
    v: { bg: '#f4edfb', bg2: '#efe6f9', panel: '#fbf8fe', panel2: '#f3ecfb', line: '#e7dcf4', line2: '#d9c9ef', text: '#4a3b63', dim: '#9a8bb3', accent: '#a78bfa', accent2: '#f9a8d4', stage: '#e9def6' },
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

export function applyTheme() {
  const th = THEMES[appearance.theme] || THEMES.dark;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(th.v)) root.style.setProperty('--' + k, v);
  const acc = appearance.accent || th.v.accent;
  root.style.setProperty('--accent', acc);
  root.style.setProperty('--grad', `linear-gradient(135deg, ${acc}, ${appearance.accent ? acc + 'aa' : th.v.accent2})`);
  root.style.setProperty('--r', (appearance.radius ?? th.radius ?? 10) + 'px');
  root.style.setProperty('--font', th.font || 'var(--font-base)');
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
