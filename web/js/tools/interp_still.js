// Nội suy khung CHÍNH XÁC cho xem trước khi tạm dừng / tua (kể cả clip phát ngược): giải mã đúng hai khung nguồn quanh thời điểm đang xem
// bằng WebCodecs (giống đường xuất file) rồi tính chuyển động theo khối. Bất đồng bộ: get() trả về undefined khi chưa sẵn sàng và gọi onReady() khi xong.
// Kết quả có dạng { entry, f, cut, flow } — đúng cái compositor nhận từ provider.frameNext() khi xuất.
import { openVideoSource, softwareDecodable, FrameReader } from '../media/decoder.js';
import { runtime } from '../media/library.js';
import { mixFactor, blockFlow, grayOf, packFlow, FLOW_W, FLOW_H } from './interp.js';

export class StillInterp {
  constructor(onReady) { this.onReady = onReady; this.items = new Map(); }
  /** clip, st = thời gian nguồn. undefined: đang tính (sẽ gọi onReady); null: không nội suy được; object: kết quả */
  get(clip, st) {
    const key = `${clip.interp}|${clip.mediaId}|${st.toFixed(4)}`;
    let it = this.items.get(clip.id);
    if (!it) { it = { key: null, res: null, busy: false, want: null, rd: null, rdMedia: null }; this.items.set(clip.id, it); }
    if (it.key === key) return it.res;
    it.want = { key, clip, st };
    if (!it.busy) this.run(clip.id, it);
    return undefined;
  }
  async run(id, it) {
    it.busy = true;
    try {
      while (it.want) {
        const { key, clip, st } = it.want; it.want = null;
        let res = null;
        try { res = await this.compute(it, clip, st); } catch (e) { console.warn('interp still', e); res = null; }
        const old = it.res; it.res = res; it.key = key;
        if (old?.entry && !old.entry.data) { try { old.entry.close(); } catch {} } // khung VideoFrame nhân bản của kết quả cũ
        if (!it.want) this.onReady?.();
      }
    } finally { it.busy = false; }
  }
  async reader(it, clip) {
    if (it.rd && it.rdMedia === clip.mediaId) return it.rd;
    it.rd?.close(); it.rd = null;
    const blob = runtime.get(clip.mediaId)?.blob; if (!blob) return null;
    const src = await openVideoSource(blob); if (!src) return null;
    it.rd = new FrameReader(src, { software: await softwareDecodable(src) }); it.rdMedia = clip.mediaId;
    return it.rd;
  }
  async compute(it, clip, st) {
    const rd = await this.reader(it, clip); if (!rd) return null;
    const cur = await rd.frameAt(st); const nxt = rd.peekNext(); if (!cur || !nxt) return null;
    const f = mixFactor(st, cur.timestamp / 1e6, nxt.timestamp / 1e6, 0.25);
    if (!(f > 0.002)) return null;
    let entry, curEntry = cur;
    if (rd.software) {
      const grab = async (fr) => { const vr = fr.visibleRect, w = vr.width, h = vr.height, data = new Uint8Array(w * h * 4); await fr.copyTo(data, { format: 'RGBA', colorSpace: 'srgb' }); return { data, w, h, stamp: fr.timestamp }; };
      try { entry = await grab(nxt); curEntry = await grab(cur); } catch { entry = new VideoFrame(nxt); curEntry = cur; }
    } else entry = new VideoFrame(nxt);
    const gA = await grayOf(curEntry), gB = await grayOf(entry);
    const fl = blockFlow(gA, gB, FLOW_W, FLOW_H);
    return { entry, f, cut: fl.cut, flow: clip.interp === 'flow' && !fl.cut ? packFlow(fl) : null };
  }
  drop(id) { const it = this.items.get(id); if (!it) return; it.rd?.close(); if (it.res?.entry && !it.res.entry.data) { try { it.res.entry.close(); } catch {} } this.items.delete(id); }
  prune(liveIds) { for (const id of [...this.items.keys()]) if (!liveIds.has(id)) this.drop(id); }
}
