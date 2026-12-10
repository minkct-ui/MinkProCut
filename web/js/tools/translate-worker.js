// Worker dịch máy (Marian/OPUS-MT chạy bằng ONNX Runtime Web trong transformers.js).
// Mô hình ~80–110 MB mỗi chiều, tải 1 lần rồi lưu cache; văn bản KHÔNG rời khỏi máy.
import { getTF as loadTF } from './tf-load.js';

const pipes = new Map();

const getTF = () => loadTF('thư viện dịch', (loaded, total) => postMessage({ type: 'progress', phase: 'download', loaded, total }));

async function load(model, id) {
  if (pipes.has(model)) return pipes.get(model);
  const tf = await getTF();
  const files = new Map();
  const p = await tf.pipeline('translation', model, {
    dtype: 'q8', device: 'wasm',
    progress_callback: (pr) => {
      if (pr.status === 'progress' && pr.total) {
        files.set(pr.file, { loaded: pr.loaded, total: pr.total });
        let loaded = 0, total = 0;
        for (const f of files.values()) { loaded += f.loaded; total += f.total; }
        postMessage({ type: 'progress', phase: 'download', model, loaded, total, id });
      }
    },
  });
  pipes.set(model, p);
  return p;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'run') {
      const p = await load(m.model, m.id);
      const out = [];
      const B = 8;
      for (let i = 0; i < m.texts.length; i += B) {
        const batch = m.texts.slice(i, i + B);
        const r = await p(batch, { max_new_tokens: 200 });
        for (const x of r) out.push(x.translation_text);
        postMessage({ type: 'progress', phase: 'run', done: Math.min(m.texts.length, i + B), total: m.texts.length, model: m.model, id: m.id });
      }
      postMessage({ type: 'result', id: m.id, texts: out });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err?.message || err) });
  }
};
