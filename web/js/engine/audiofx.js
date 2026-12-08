// Chỉnh âm theo clip: EQ 3 dải + nén (compressor) + giới hạn đỉnh (limiter).
// Dùng chung cho xem trước (AudioContext) và xuất (OfflineAudioContext) nên nghe thế nào xuất ra y như vậy.

export const defaultAudioFx = () => ({
  eq: { on: false, low: 0, mid: 0, high: 0, midF: 1500 },
  comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 },
  limiter: { on: false, ceiling: -1 },
});

export const AUDIO_FX_PRESETS = {
  voice: { name: '🎙 Giọng rõ, ấm', fx: { eq: { on: true, low: 2, mid: 2.5, high: 3, midF: 2500 }, comp: { on: true, threshold: -26, ratio: 3.5, attack: 0.008, release: 0.2, makeup: 4 }, limiter: { on: true, ceiling: -1 } } },
  podcast: { name: '🎧 Podcast', fx: { eq: { on: true, low: 3, mid: 1.5, high: 2, midF: 3000 }, comp: { on: true, threshold: -30, ratio: 5, attack: 0.005, release: 0.3, makeup: 6 }, limiter: { on: true, ceiling: -1 } } },
  music: { name: '🎵 Nhạc sống động', fx: { eq: { on: true, low: 3, mid: -1.5, high: 2.5, midF: 800 }, comp: { on: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.25, makeup: 2 }, limiter: { on: true, ceiling: -1 } } },
  phone: { name: '📞 Giọng điện thoại', fx: { eq: { on: true, low: -14, mid: 6, high: -12, midF: 1800 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: false, ceiling: -1 } } },
  bass: { name: '🔊 Tăng trầm', fx: { eq: { on: true, low: 9, mid: 0, high: 0, midF: 1500 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: true, ceiling: -1 } } },
  limit: { name: '🛡 Chỉ chặn đỉnh', fx: { eq: { on: false, low: 0, mid: 0, high: 0, midF: 1500 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: true, ceiling: -1 } } },
};

export const hasAudioFx = (clip) => { const a = clip?.audioFx; return !!a && !!(a.eq?.on || a.comp?.on || a.limiter?.on); };

const dB2lin = (d) => Math.pow(10, d / 20), lin2dB = (x) => 20 * Math.log10(Math.max(x, 1e-12));

/**
 * DynamicsCompressorNode của WebAudio tự cộng một mức bù âm lượng (makeup) theo ngưỡng/tỉ lệ, không tắt được.
 * Hàm này tính lại đúng công thức đó (theo cài đặt của Blink) để ta nhân ngược lại, nhờ vậy ngưỡng nén/trần limiter
 * và mức “Bù âm lượng” do người dùng đặt mới là số thật.
 */
export function autoMakeup(thDb, kneeDb, ratio) {
  const linTh = dB2lin(thDb), kneeTh = dB2lin(thDb + kneeDb);
  const knee = (x, k) => (x < linTh ? x : linTh + (1 - Math.exp(-k * (x - linTh))) / k);
  const slopeAt = (x, k) => { if (x < linTh) return 1; const x2 = x * 1.001; return (lin2dB(knee(x2, k)) - lin2dB(knee(x, k))) / (lin2dB(x2) - lin2dB(x)); };
  let lo = 0.1, hi = 10000, k = 5;
  for (let i = 0; i < 15; i++) { if (slopeAt(kneeTh, k) < 1 / ratio) hi = k; else lo = k; k = Math.sqrt(lo * hi); }
  const yKneeDb = lin2dB(knee(kneeTh, k));
  const sat = (x) => (x < kneeTh ? knee(x, k) : dB2lin(yKneeDb + (1 / ratio) * (lin2dB(x) - (thDb + kneeDb))));
  return Math.pow(1 / sat(1), 0.6);
}

/** Dựng chuỗi nút: lowshelf → peaking → highshelf → compressor → makeup → limiter */
export function buildAudioFx(ctx) {
  const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 120;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.Q.value = 0.9;
  const hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 6500;
  const comp = ctx.createDynamicsCompressor(); comp.knee.value = 6;
  const mk = ctx.createGain(), fixC = ctx.createGain(), fixL = ctx.createGain();
  const lim = ctx.createDynamicsCompressor(); lim.knee.value = 0; lim.attack.value = 0.002; lim.release.value = 0.06;
  lo.connect(mid); mid.connect(hi); hi.connect(comp); comp.connect(fixC); fixC.connect(mk); mk.connect(lim); lim.connect(fixL);
  return { in: lo, out: fixL, lo, mid, hi, comp, mk, lim, fixC, fixL };
}

/** Đặt thông số cho chuỗi nút theo cấu hình clip (phần tắt → trung tính) */
export function applyAudioFx(fx, clip) {
  const a = clip.audioFx || defaultAudioFx();
  const e = a.eq || {}, c = a.comp || {}, l = a.limiter || {};
  const eqOn = !!e.on;
  fx.lo.gain.value = eqOn ? (e.low || 0) : 0;
  fx.mid.gain.value = eqOn ? (e.mid || 0) : 0;
  fx.mid.frequency.value = e.midF || 1500;
  fx.hi.gain.value = eqOn ? (e.high || 0) : 0;
  fx.comp.threshold.value = c.on ? (c.threshold ?? -24) : 0;
  fx.comp.ratio.value = c.on ? (c.ratio ?? 4) : 1;
  fx.comp.attack.value = c.attack ?? 0.01;
  fx.comp.release.value = c.release ?? 0.25;
  fx.fixC.gain.value = c.on ? 1 / autoMakeup(c.threshold ?? -24, fx.comp.knee.value, c.ratio ?? 4) : 1;
  fx.mk.gain.value = c.on ? Math.pow(10, (c.makeup || 0) / 20) : 1;
  fx.lim.threshold.value = l.on ? (l.ceiling ?? -1) : 0;
  fx.lim.ratio.value = l.on ? 20 : 1;
  fx.fixL.gain.value = l.on ? 1 / autoMakeup(l.ceiling ?? -1, fx.lim.knee.value, 20) : 1;
}
