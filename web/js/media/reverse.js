// Phát ngược: đảo mẫu âm thanh (có nhớ đệm theo AudioBuffer gốc)
const cache = new WeakMap();

/** Bản đảo ngược của AudioBuffer (mẫu cuối → đầu) */
export function reversedBuffer(buf) {
  let r = cache.get(buf);
  if (r) return r;
  r = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++) r.copyToChannel(reverseArray(buf.getChannelData(c)), c);
  cache.set(buf, r);
  return r;
}

export function reverseArray(a) {
  const n = a.length, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = a[n - 1 - i];
  return out;
}
