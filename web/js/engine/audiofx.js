// Chỉnh âm theo clip: EQ 3 dải + vang (reverb) + nén (compressor) + giới hạn đỉnh (limiter).
// Dùng chung cho xem trước (AudioContext) và xuất (OfflineAudioContext) nên nghe thế nào xuất ra y như vậy.

export const defaultReverb = () => ({ on: false, mix: 0.25, decay: 1.8, damp: 0.5, pre: 0.02 });

export const defaultAudioFx = () => ({
  eq: { on: false, low: 0, mid: 0, high: 0, midF: 1500 },
  reverb: defaultReverb(),
  comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 },
  limiter: { on: false, ceiling: -1 },
});

export const AUDIO_FX_PRESETS = {
  voice: { name: '🎙 Giọng rõ, ấm', fx: { eq: { on: true, low: 2, mid: 2.5, high: 3, midF: 2500 }, comp: { on: true, threshold: -26, ratio: 3.5, attack: 0.008, release: 0.2, makeup: 4 }, limiter: { on: true, ceiling: -1 } } },
  podcast: { name: '🎧 Podcast', fx: { eq: { on: true, low: 3, mid: 1.5, high: 2, midF: 3000 }, comp: { on: true, threshold: -30, ratio: 5, attack: 0.005, release: 0.3, makeup: 6 }, limiter: { on: true, ceiling: -1 } } },
  music: { name: '🎵 Nhạc sống động', fx: { eq: { on: true, low: 3, mid: -1.5, high: 2.5, midF: 800 }, comp: { on: true, threshold: -18, ratio: 2.5, attack: 0.02, release: 0.25, makeup: 2 }, limiter: { on: true, ceiling: -1 } } },
  phone: { name: '📞 Giọng điện thoại', fx: { eq: { on: true, low: -14, mid: 6, high: -12, midF: 1800 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: false, ceiling: -1 } } },
  bass: { name: '🔊 Tăng trầm', fx: { eq: { on: true, low: 9, mid: 0, high: 0, midF: 1500 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: true, ceiling: -1 } } },
  hall: { name: '🏛 Hội trường', fx: { eq: { on: false, low: 0, mid: 0, high: 0, midF: 1500 }, reverb: { on: true, mix: 0.3, decay: 3.2, damp: 0.6, pre: 0.03 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: true, ceiling: -1 } } },
  limit: { name: '🛡 Chỉ chặn đỉnh', fx: { eq: { on: false, low: 0, mid: 0, high: 0, midF: 1500 }, comp: { on: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, makeup: 0 }, limiter: { on: true, ceiling: -1 } } },
};

export const hasAudioFx = (clip) => { const a = clip?.audioFx; return !!a && !!(a.eq?.on || a.reverb?.on || a.comp?.on || a.limiter?.on); };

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
  // vang: hi → (khô) + (trễ trước → convolver → ướt) → comp
  const dry = ctx.createGain(), wet = ctx.createGain(), pre = ctx.createDelay(0.2), conv = ctx.createConvolver(), sum = ctx.createGain();
  hi.connect(dry); hi.connect(pre); pre.connect(conv); conv.connect(wet); dry.connect(sum); wet.connect(sum);
  lo.connect(mid); mid.connect(hi); sum.connect(comp); comp.connect(fixC); fixC.connect(mk); mk.connect(lim); lim.connect(fixL);
  return { in: lo, out: fixL, lo, mid, hi, dry, wet, pre, conv, ctx, irKey: '', comp, mk, lim, fixC, fixL };
}

/** Đặt thông số cho chuỗi nút theo cấu hình clip (phần tắt → trung tính) */
/** Đáp ứng xung tổng hợp (nhiễu giảm dần theo hàm mũ, tắt dần phần cao theo thời gian). Hạt giống cố định → xem trước và xuất giống hệt nhau. */
function makeImpulse(ctx, decay, damp) {
  const sr = ctx.sampleRate, len = Math.max(1024, Math.floor(Math.min(decay * 1.15, 8) * sr));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 0x9e3779b1 ^ (ch * 0x85ebca6b), lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const n = seed / 2147483648 - 1, t = i / sr;
      const k = Math.min(0.98, damp * (0.2 + 0.8 * Math.min(1, t / Math.max(0.2, decay)))); // càng về sau càng tối
      lp = lp * k + n * (1 - k);
      d[i] = lp * Math.exp(-6.9078 * t / decay) * Math.min(1, t * 400); // RT60 = decay; vào mềm 2,5 ms
    }
  }
  return buf;
}

export function applyAudioFx(fx, clip) {
  const a = clip.audioFx || defaultAudioFx();
  const e = a.eq || {}, c = a.comp || {}, l = a.limiter || {}, r = a.reverb || {};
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
  // vang
  const decay = Math.min(8, Math.max(0.2, r.decay ?? 1.8)), damp = Math.min(0.95, Math.max(0, r.damp ?? 0.5));
  if (r.on) {
    const key = decay.toFixed(2) + '|' + damp.toFixed(2);
    if (fx.irKey !== key) { fx.conv.buffer = makeImpulse(fx.ctx, decay, damp); fx.irKey = key; }
    const mix = Math.min(1, Math.max(0, r.mix ?? 0.25));
    fx.dry.gain.value = Math.cos(mix * Math.PI / 2);
    fx.wet.gain.value = Math.sin(mix * Math.PI / 2) * 1.2;
    fx.pre.delayTime.value = Math.min(0.2, Math.max(0, r.pre ?? 0.02));
  } else { fx.dry.gain.value = 1; fx.wet.gain.value = 0; }
}
