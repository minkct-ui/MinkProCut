// Chỉnh màu theo node (kiểu DaVinci Resolve): đồ thị các node màu nối tiếp / song song, trộn bằng node trộn.
// Hiệu ứng `nodegrade` của clip giữ đồ thị: fx.graph = { nodes: [...], out: id }.
//   - node chỉnh màu (corrector): có bộ chỉnh màu đầy đủ như tab Màu (adjust: sáng, tương phản, bão hoà, đường cong, 3 vùng, HSL…)
//     + bộ chọn vùng (qualifier: khoá theo sắc / bão hoà / độ sáng, có đảo) + mức trộn → chỉnh màu CHỈ cho phần được chọn
//   - node trộn (mixer): nhận 2–4 đầu vào, trộn theo trung bình / cộng / screen / nhân với hệ số từng đầu vào
//   - src[i] = id node khác hoặc 'in' (ảnh gốc của clip); out = node cho ra kết quả ('in' nếu đồ thị trống)
import { uid } from './util.js';
import { DEFAULT_ADJUST } from './model.js';

export const MIXER_MODES = { avg: 'Trung bình có trọng số', add: 'Cộng', screen: 'Screen (làm sáng)', multiply: 'Nhân (làm tối)' };
export const MAX_MIXER_INPUTS = 4;
export const MAX_NODES = 24;

export const defaultKey = () => ({ on: false, hue: 0, hueW: 30, hueSoft: 20, satLo: 0, satHi: 1, satSoft: 0.1, lumLo: 0, lumHi: 1, lumSoft: 0.1, invert: false, show: false });
export const newCorrector = (name = 'Node', src = 'in') => ({ id: uid('nd'), kind: 'corrector', name, enabled: true, src: [src], adjust: DEFAULT_ADJUST(), key: defaultKey(), mix: 1 });
export const newMixer = (srcs, name = 'Trộn') => ({ id: uid('nd'), kind: 'mixer', name, enabled: true, src: [...srcs], mode: 'avg', gains: srcs.map(() => 1) });
export function defaultGraph() { const n = newCorrector('Node 1'); return { nodes: [n], out: n.id }; }

export const nodeById = (g, id) => g.nodes.find((n) => n.id === id);
export const consumers = (g, id) => g.nodes.filter((n) => n.src.includes(id));

/** Node `id` có (trực tiếp hoặc gián tiếp) nhận đầu vào từ `target` không? (để chặn tạo vòng lặp) */
export function dependsOn(g, id, target, seen = new Set()) {
  if (id === target) return true;
  if (id === 'in' || seen.has(id)) return false;
  seen.add(id);
  const n = nodeById(g, id);
  return !!n && n.src.some((s) => dependsOn(g, s, target, seen));
}
/** Có thể đặt đầu vào số `idx` của node `nodeId` là `srcId` mà không tạo vòng không? */
export const canConnect = (g, nodeId, srcId) => srcId === 'in' || (srcId !== nodeId && !dependsOn(g, srcId, nodeId));

/** Chèn node mới NỐI TIẾP sau `afterId` ('in' = ngay sau ảnh gốc): mọi node đang lấy `afterId` làm đầu vào sẽ lấy node mới */
export function addSerial(g, afterId = g.out) {
  if (g.nodes.length >= MAX_NODES) return null;
  const n = newCorrector(`Node ${g.nodes.length + 1}`, afterId);
  for (const c of g.nodes) c.src = c.src.map((s) => (s === afterId ? n.id : s));
  const wasOut = g.out === afterId;
  g.nodes.push(n);
  if (wasOut) g.out = n.id;
  return n;
}
/** Thêm node SONG SONG với `nodeId` (cùng đầu vào) rồi gộp bằng node trộn (dùng lại node trộn đang nhận `nodeId` nếu còn chỗ) */
export function addParallel(g, nodeId) {
  const base = nodeById(g, nodeId);
  if (!base || g.nodes.length >= MAX_NODES - 1) return null;
  const n = newCorrector(`Node ${g.nodes.length + 1}`, base.src[0] ?? 'in');
  const mx = consumers(g, nodeId).find((c) => c.kind === 'mixer' && c.src.length < MAX_MIXER_INPUTS);
  g.nodes.push(n);
  if (mx) { mx.src.push(n.id); mx.gains.push(1); return n; }
  const m = newMixer([nodeId, n.id]);
  for (const c of g.nodes) if (c !== m) c.src = c.src.map((s) => (s === nodeId && c !== n ? m.id : s));
  m.src = [nodeId, n.id]; // (vòng trên đã đổi nhầm chính nó → đặt lại)
  if (g.out === nodeId) g.out = m.id;
  g.nodes.push(m);
  return n;
}
/** Thêm node trộn nhận các đầu vào cho trước */
export function addMixer(g, srcs) {
  if (g.nodes.length >= MAX_NODES || srcs.length < 2) return null;
  const m = newMixer(srcs.slice(0, MAX_MIXER_INPUTS));
  g.nodes.push(m);
  return m;
}
/** Xoá node: các node phía sau nối thẳng vào đầu vào đầu tiên của nó; node trộn chỉ còn 1 đầu vào thì tự gỡ */
export function removeNode(g, id) {
  const n = nodeById(g, id);
  if (!n) return false;
  const up = n.src[0] ?? 'in';
  g.nodes = g.nodes.filter((x) => x !== n);
  for (const c of g.nodes) c.src = c.src.map((s) => (s === id ? up : s));
  if (g.out === id) g.out = up;
  for (const m of [...g.nodes]) { // node trộn còn <2 đầu vào → bỏ
    if (m.kind === 'mixer' && m.src.length < 2) removeNode(g, m.id);
  }
  return true;
}
/** Bỏ một đầu vào khỏi node trộn */
export function removeMixerInput(g, mixerId, idx) {
  const m = nodeById(g, mixerId);
  if (!m || m.kind !== 'mixer' || idx < 0 || idx >= m.src.length) return false;
  m.src.splice(idx, 1); m.gains.splice(idx, 1);
  if (m.src.length < 2) removeNode(g, m.id);
  return true;
}
/** Đổi đầu vào số idx của node; trả về false nếu tạo vòng lặp */
export function setSrc(g, nodeId, idx, srcId) {
  const n = nodeById(g, nodeId);
  if (!n || !canConnect(g, nodeId, srcId)) return false;
  n.src[idx] = srcId;
  return true;
}

/**
 * Biên dịch đồ thị thành các bước dựng theo thứ tự phụ thuộc (chỉ gồm node dẫn tới `out`; node tắt = bắc cầu qua đầu vào 0).
 * Trả về { steps: [{ node, inputs: [id…] }], out: id | 'in', refs: { id: số bước dùng } } — `refs` giúp giải phóng bộ đệm đúng lúc.
 */
export function compileGraph(g) {
  if (!g?.nodes?.length) return { steps: [], out: 'in', refs: {} };
  const resolve = (id, depth = 0) => {
    if (id === 'in' || depth > 64) return 'in';
    const n = nodeById(g, id);
    if (!n) return 'in';
    return n.enabled === false ? resolve(n.src[0] ?? 'in', depth + 1) : id;
  };
  const out = resolve(g.out);
  const steps = [], state = new Map(); // 1 = đang duyệt, 2 = xong
  const visit = (id) => {
    if (id === 'in' || state.get(id) === 2) return;
    if (state.get(id) === 1) throw new Error('Đồ thị node có vòng lặp');
    state.set(id, 1);
    const n = nodeById(g, id);
    const inputs = n.src.map((s) => resolve(s));
    for (const s of inputs) visit(s);
    steps.push({ node: n, inputs });
    state.set(id, 2);
  };
  visit(out);
  const refs = {};
  for (const s of steps) for (const i of s.inputs) refs[i] = (refs[i] || 0) + 1;
  return { steps, out, refs };
}

/** Bố cục tự động trái → phải: cột = độ sâu (đường dài nhất từ ảnh gốc), hàng = thứ tự trong cột. → Map id → { col, row } và kích thước lưới */
export function layoutGraph(g) {
  const depth = new Map();
  const dep = (id, seen = new Set()) => {
    if (id === 'in') return 0;
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) return 1;
    seen.add(id);
    const n = nodeById(g, id);
    const d = 1 + Math.max(0, ...(n?.src || []).map((s) => dep(s, seen)));
    depth.set(id, d);
    return d;
  };
  for (const n of g.nodes) dep(n.id);
  const rows = new Map(), pos = new Map();
  for (const n of g.nodes) { const c = depth.get(n.id); const r = rows.get(c) || 0; rows.set(c, r + 1); pos.set(n.id, { col: c, row: r }); }
  return { pos, cols: 1 + Math.max(0, ...depth.values()), rows: Math.max(1, ...rows.values()) };
}

/** Đồ thị có làm thay đổi ảnh không? (để bỏ qua lượt dựng khi mọi node đều trung tính) */
export function graphActive(g) {
  const c = compileGraph(g);
  return c.steps.length > 0;
}
/** Tạo bản sao đồ thị với id mới (khi sao chép clip, id node vẫn độc lập nên chỉ cần deepClone; hàm này dùng cho kiểm thử) */
export const cloneGraph = (g) => JSON.parse(JSON.stringify(g));
