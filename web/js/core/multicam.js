// Dựng đa camera: nhiều góc máy (clip video) đã đồng bộ nằm chồng nhau trên các track → người dựng "cắt" sang góc nào ở thời điểm nào,
// ứng dụng tách mọi góc tại các điểm cắt rồi chỉ BẬT đoạn của góc đang chọn (các đoạn còn lại tắt bằng clip.off, vẫn nằm trên timeline để đổi lại).
//   p.multicam[id] = { angles: [{ snap (clip gốc chưa tách), trackId }], cuts, audio, audioClipId }  → có thể “Sửa lại” (khôi phục các góc gốc rồi cắt lại)
//   mỗi đoạn sinh ra mang clip.mcam = { id, angle }
//   audio: 'follow' (tiếng theo hình: mỗi máy một mic) | 'none' (tắt hết) | { angle: n } (một âm thanh liền mạch lấy từ góc n)
import { state, commit, select, toast, scopeDepth } from './store.js';
import { createClip, findClip, clipEnd, sortTrack, createTrack } from './model.js';
import { deepClone, uid } from './util.js';
import { splitAt, placeClip } from './actions.js';

export const MAX_ANGLES = 9;
const P = () => state.project;

/** Chuẩn hoá danh sách cắt: sắp xếp, bỏ trùng, kẹp vào [t0, t1], luôn có điểm đầu ở t0 (mặc định góc 0) */
export function normalizeCuts(cuts, t0, t1, nAngles) {
  const list = (cuts || []).filter((c) => c && isFinite(c.t) && c.angle >= 0 && c.angle < nAngles).map((c) => ({ t: Math.min(Math.max(c.t, t0), t1), angle: c.angle })).sort((a, b) => a.t - b.t);
  const out = [];
  for (const c of list) { // hai điểm cắt gần nhau < 50 ms → giữ điểm sau
    if (out.length && c.t - out[out.length - 1].t < 0.05) out[out.length - 1] = { t: out[out.length - 1].t, angle: c.angle };
    else out.push({ ...c });
  }
  if (!out.length || out[0].t > t0 + 0.05) out.unshift({ t: t0, angle: 0 });
  else out[0].t = t0;
  return dedupeSame(out);
}
/** Bỏ điểm cắt trùng góc với điểm ngay trước (không đổi gì) */
function dedupeSame(cuts) { return cuts.filter((c, i) => i === 0 || c.angle !== cuts[i - 1].angle); }
export function angleAt(cuts, t) { let a = cuts[0]?.angle ?? 0; for (const c of cuts) { if (c.t <= t + 1e-6) a = c.angle; else break; } return a; }

/** Khoảng thời gian bao trùm các góc */
export function anglesSpan(clips) { return [Math.min(...clips.map((c) => c.start)), Math.max(...clips.map(clipEnd))]; }

/**
 * Áp dụng: tách các góc theo cuts, tắt đoạn không phải góc đang chọn. ids = id clip các góc (thứ tự = số góc 1..N).
 * Trả về { id, pieces: [[clip…] mỗi góc], audioClip } hoặc null nếu không hợp lệ.
 */
export function bakeMulticam({ angleIds, cuts, audio = 'follow', id = uid('mcam'), commitLabel = 'Dựng đa camera' }) {
  const p = P();
  if (scopeDepth()) { toast('Hãy thoát khỏi clip lồng trước khi dựng đa camera', 'warn'); return null; }
  const found = angleIds.map((cid) => findClip(p, cid));
  if (found.some((f) => !f || f.clip.type !== 'video') || found.length < 2 || found.length > MAX_ANGLES) { toast(`Chọn 2–${MAX_ANGLES} clip video làm các góc máy`, 'warn'); return null; }
  if (found.some((f) => f.track.locked)) { toast('Có track đang khoá', 'warn'); return null; }
  const [t0, t1] = anglesSpan(found.map((f) => f.clip));
  const nc = normalizeCuts(cuts, t0, t1, found.length);
  const snaps = found.map((f) => ({ snap: deepClone(f.clip), trackId: f.track.id }));
  const gmap = new Map(), pieces = [];
  found.forEach(({ clip, track }, i) => {
    const list = [clip]; let cur = clip;
    for (const c of nc) { if (c.t <= cur.start + 0.02) continue; const r = splitAt(cur, track, c.t, gmap); if (r) { list.push(r); cur = r; } }
    for (const pc of list) {
      pc.mcam = { id, angle: i };
      const active = angleAt(nc, pc.start + pc.duration / 2);
      pc.off = active !== i; // clip tắt: không hiện, không có tiếng
      if (audio !== 'follow') pc.muted = true;
    }
    pieces.push(list);
  });
  let audioClip = null;
  if (audio && typeof audio === 'object' && Number.isInteger(audio.angle) && snaps[audio.angle]) {
    const s = snaps[audio.angle].snap;
    if (p.media[s.mediaId]?.hasAudio !== false) {
      audioClip = createClip('audio', { mediaId: s.mediaId, name: '🔊 Góc ' + (audio.angle + 1) });
      Object.assign(audioClip, { start: s.start, duration: s.duration, in: s.in, speed: s.speed || 1, volume: s.volume ?? 1, role: 'original', mcam: { id, audio: true } });
      placeClip(audioClip, null);
    }
  }
  p.multicam ||= {};
  p.multicam[id] = { angles: snaps, cuts: nc, audio, audioClipId: audioClip?.id || null };
  for (const t of p.tracks) sortTrack(t);
  if (commitLabel) commit(commitLabel);
  return { id, pieces, audioClip, cuts: nc };
}

/** Khôi phục các góc gốc (chưa tách) của một lần dựng đa camera; trả về { angleIds, cuts, audio } để cắt lại. KHÔNG tự commit */
export function unbakeMulticam(id) {
  const p = P();
  const m = p.multicam?.[id];
  if (!m) return null;
  for (const t of p.tracks) t.clips = t.clips.filter((c) => c.mcam?.id !== id);
  const angleIds = [];
  for (const { snap, trackId } of m.angles) {
    const clip = deepClone(snap);
    let tr = p.tracks.find((t) => t.id === trackId);
    if (!tr) { tr = createTrack('visual', 'Góc máy'); p.tracks.unshift(tr); }
    tr.clips.push(clip); sortTrack(tr);
    angleIds.push(clip.id);
  }
  const out = { angleIds, cuts: m.cuts, audio: m.audio };
  delete p.multicam[id];
  return out;
}

/** Clip này thuộc lần dựng đa camera nào? */
export const multicamIdOf = (clip) => clip?.mcam?.id || null;
