// Worker nhận dạng giọng nói (Whisper chạy bằng ONNX Runtime Web trong transformers.js).
// Mô hình và thư viện tải 1 lần từ Internet rồi lưu cache của trình duyệt; âm thanh KHÔNG rời khỏi máy.
const TF_VER = '3.8.1';
const TF_URL = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TF_VER}/dist/transformers.min.js`;

let tfP = null, pipe = null, pipeId = null;

function getTF() {
  tfP ||= import(/* @vite-ignore */ TF_URL).then((m) => {
    m.env.allowLocalModels = false;
    m.env.useBrowserCache = true;
    m.env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    return m;
  }).catch((e) => { tfP = null; throw new Error('Không tải được thư viện nhận dạng giọng nói (cần Internet lần đầu): ' + e.message); });
  return tfP;
}

async function load(model) {
  if (pipe && pipeId === model) return pipe;
  const tf = await getTF();
  pipe = null;
  const files = new Map();
  pipe = await tf.pipeline('automatic-speech-recognition', model, {
    dtype: 'q8', device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) {
        files.set(p.file, { loaded: p.loaded, total: p.total });
        let loaded = 0, total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        postMessage({ type: 'progress', phase: 'download', loaded, total });
      }
    },
  });
  pipeId = model;
  return pipe;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.model); postMessage({ type: 'loaded', id: m.id }); return; }
    if (m.type === 'run') {
      const p = await load(m.model);
      postMessage({ type: 'progress', phase: 'run', id: m.id });
      const opts = { chunk_length_s: 30, stride_length_s: 5, return_timestamps: m.words ? 'word' : true, task: 'transcribe' };
      if (m.language && m.language !== 'auto') opts.language = m.language;
      let out;
      try { out = await p(m.audio, opts); }
      catch (err) { // một số mô hình không có "alignment heads" → quay về mốc theo đoạn
        if (!m.words) throw err;
        out = await p(m.audio, { ...opts, return_timestamps: true });
        out.fallback = 'segments';
      }
      postMessage({ type: 'result', id: m.id, chunks: out.chunks || [], text: out.text || '', fallback: out.fallback || null });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err?.message || err) });
  }
};
