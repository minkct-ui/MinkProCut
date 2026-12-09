// Chuyển văn bản → giọng nói tiếng Việt chạy NGAY TRONG TRÌNH DUYỆT (Piper VITS + ONNX Runtime Web)
// Miễn phí, không cần tài khoản/API key. Mô hình được tải 1 lần rồi lưu cache cục bộ.


const ORT_VER = '1.18.0';
const ORT_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/esm/ort.min.js`;
const ORT_WASM = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const PH_BASE = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main';
const CACHE = 'minkprocut-tts-v1';

export const VI_VOICES = [
  { id: 'vi_VN-vais1000-medium', name: 'VAIS1000 – rõ ràng, tự nhiên (khuyên dùng)', path: 'vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx', size: '~63 MB' },
  { id: 'vi_VN-25hours_single-low', name: '25hours – giọng đơn, nhẹ & nhanh', path: 'vi/vi_VN/25hours_single/low/vi_VN-25hours_single-low.onnx', size: '~63 MB' },
  { id: 'vi_VN-vivos-x_low', name: 'VIVOS – nhiều người đọc (chọn giọng)', path: 'vi/vi_VN/vivos/x_low/vi_VN-vivos-x_low.onnx', size: '~28 MB' },
];

let ortP = null;
const sessions = new Map();
const configs = new Map();

async function getOrt() {
  ortP ||= import(/* @vite-ignore */ ORT_URL).then((m) => {
    const ort = m.InferenceSession ? m : m.default;
    ort.env.wasm.wasmPaths = ORT_WASM;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    return ort;
  }).catch((e) => { ortP = null; throw new Error('Không tải được ONNX Runtime (cần Internet lần đầu): ' + e.message); });
  return ortP;
}

async function cachedFetch(url, onProgress, label) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch {}
  const hit = cache && (await cache.match(url));
  if (hit) return hit;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Tải thất bại (${res.status}): ${url}`);
  const total = +res.headers.get('Content-Length') || 0;
  const reader = res.body?.getReader();
  const parts = [];
  let loaded = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); loaded += value.length;
      onProgress?.({ label, loaded, total });
    }
  } else parts.push(new Uint8Array(await res.arrayBuffer()));
  const blob = new Blob(parts, { type: res.headers.get('Content-Type') || 'application/octet-stream' });
  const resp = new Response(blob);
  try { await cache?.put(url, resp.clone()); } catch {}
  return resp;
}

export async function isVoiceCached(id) {
  const v = VI_VOICES.find((x) => x.id === id);
  if (!v) return false;
  try { const c = await caches.open(CACHE); return !!(await c.match(`${HF}/${v.path}`)); } catch { return false; }
}

export async function voiceConfig(id) {
  if (configs.has(id)) return configs.get(id);
  const v = VI_VOICES.find((x) => x.id === id);
  if (!v) throw new Error('Giọng không tồn tại');
  const r = await cachedFetch(`${HF}/${v.path}.json`);
  const cfg = await r.json();
  configs.set(id, cfg);
  return cfg;
}

export async function speakersOf(id) {
  const cfg = await voiceConfig(id);
  return Object.entries(cfg.speaker_id_map || {}).map(([name, sid]) => ({ name, sid })).sort((a, b) => a.sid - b.sid);
}

async function loadSession(id, onProgress) {
  if (sessions.has(id)) return sessions.get(id);
  const v = VI_VOICES.find((x) => x.id === id);
  const p = (async () => {
    const ort = await getOrt();
    const r = await cachedFetch(`${HF}/${v.path}`, onProgress, `Tải mô hình giọng ${v.id}`);
    const buf = await r.arrayBuffer();
    onProgress?.({ label: 'Khởi tạo mô hình…', loaded: 1, total: 1 });
    return ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
  })();
  sessions.set(id, p);
  p.catch(() => sessions.delete(id));
  return p;
}

/** Phiên âm văn bản → mã âm vị bằng espeak-ng (WebAssembly) */
async function phonemize(text, voice) {
  const lines = [];
  const errs = [];
  const { createPiperPhonemize } = await import('../../vendor/piper/piper_phonemize.js'); // espeak-ng (~130 KB) chỉ nạp khi đọc giọng
  const mod = await createPiperPhonemize({
    print: (l) => lines.push(l),
    printErr: (l) => errs.push(l),
    locateFile: (f) => (f.endsWith('.wasm') ? `${PH_BASE}.wasm` : f.endsWith('.data') ? `${PH_BASE}.data` : f),
  });
  mod.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  const ids = [];
  for (const l of lines) {
    try { const j = JSON.parse(l); if (j.phoneme_ids) ids.push(...j.phoneme_ids); } catch {}
  }
  if (!ids.length) throw new Error('Không phiên âm được: ' + (errs.join(' ') || text));
  return ids;
}

/**
 * Tổng hợp một đoạn văn bản.
 * @returns {Promise<{samples: Float32Array, sampleRate: number}>}
 */
export async function synthesize(text, { voiceId = VI_VOICES[0].id, speed = 1, expressive = 1, speaker = 0 } = {}, onProgress) {
  const cfg = await voiceConfig(voiceId);
  const [session, ort] = await Promise.all([loadSession(voiceId, onProgress), getOrt()]);
  const ids = await phonemize(text, cfg.espeak?.voice || 'vi');
  const inf = cfg.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([
      (inf.noise_scale ?? 0.667) * expressive,
      (inf.length_scale ?? 1) / Math.max(0.3, speed),
      (inf.noise_w ?? 0.8) * expressive,
    ]), [3]),
  };
  if ((cfg.num_speakers || 1) > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(speaker | 0)]), [1]);
  const out = await session.run(feeds);
  const data = (out.output || Object.values(out)[0]).data;
  return { samples: Float32Array.from(data), sampleRate: cfg.audio?.sample_rate || 22050 };
}

/** Thử giọng bằng giọng hệ thống của trình duyệt (Web Speech) – không cần tải mô hình */
export function systemVoicePreview(text, rate = 1) {
  if (!('speechSynthesis' in window)) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'vi-VN';
  u.rate = rate;
  const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('vi'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
  return !!v;
}

export async function clearVoiceCache() { try { await caches.delete(CACHE); } catch {} sessions.clear(); configs.clear(); }
