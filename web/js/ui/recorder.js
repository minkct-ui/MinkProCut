// Ghi màn hình / webcam (kèm micro) → thêm thẳng vào thư viện và timeline
import { state, toast } from '../core/store.js';
import { h } from '../core/util.js';
import { addMedia } from '../media/library.js';
import { addMediaClip } from '../core/actions.js';

const md = () => navigator.mediaDevices;
export const recordSupport = () => ({
  screen: !!md()?.getDisplayMedia && typeof MediaRecorder !== 'undefined',
  cam: !!md()?.getUserMedia && typeof MediaRecorder !== 'undefined',
});

const MIMES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
const pickMime = () => MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
const MIC = { echoCancellation: true, noiseSuppression: true };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let current = null; // chỉ một phiên ghi tại một thời điểm

/** Xin quyền & mở luồng. kind: 'screen' | 'cam'. mic: ghi kèm micro. */
async function openStreams(kind, mic) {
  const opened = [];
  try {
    let main;
    if (kind === 'screen') {
      main = await md().getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: true });
    } else {
      main = await md().getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: mic ? MIC : false });
    }
    opened.push(main);
    let micStream = null;
    if (kind === 'screen' && mic) {
      try { micStream = await md().getUserMedia({ audio: MIC }); opened.push(micStream); }
      catch (e) { toast('Không dùng được micro – chỉ ghi hình' + (main.getAudioTracks().length ? ' và tiếng hệ thống' : ''), 'warn'); }
    }
    // gộp tiếng hệ thống + micro thành một luồng âm thanh
    const withAudio = [main, micStream].filter((s) => s && s.getAudioTracks().length);
    let tracks = [...main.getVideoTracks()], ctx = null;
    if (withAudio.length > 1) {
      ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      for (const s of withAudio) ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
    } else if (withAudio.length === 1) tracks.push(...withAudio[0].getAudioTracks());
    return { main, opened, ctx, stream: new MediaStream(tracks) };
  } catch (e) {
    opened.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    throw e;
  }
}

/** Bắt đầu ghi; trả về true nếu đã chạy. Bấm lần nữa (hoặc nút trên thanh nổi) để dừng. */
export async function toggleRecording(kind, { mic = true, onChange } = {}) {
  if (current) { current.stop(); return false; }
  const sup = recordSupport();
  if (!sup[kind]) { toast(kind === 'screen' ? 'Trình duyệt/ứng dụng này không hỗ trợ ghi màn hình' : 'Không tìm thấy webcam hoặc trình duyệt không hỗ trợ', 'error'); return false; }
  let s;
  try { s = await openStreams(kind, mic); }
  catch (e) {
    const denied = /denied|permission|notallowed/i.test(e.name + e.message);
    toast(denied ? 'Bạn chưa cho phép ghi – cấp quyền rồi thử lại' : 'Không bắt đầu được: ' + (e.message || e.name), 'error');
    return false;
  }
  const mime = pickMime();
  const chunks = [];
  const rec = new MediaRecorder(s.stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: kind === 'screen' ? 8e6 : 5e6 });
  const label = kind === 'screen' ? '🖥 Ghi màn hình' : '📷 Ghi webcam';
  const t0Timeline = state.time;
  const w0 = performance.now();
  const vt = s.main.getVideoTracks()[0];
  const set = vt?.getSettings?.() || {};

  // thanh nổi: thời gian ghi + xem trước + nút dừng
  const timeEl = h('b', {}, '0:00');
  const preview = h('video', { muted: true, autoplay: true, playsInline: true, style: { width: '96px', height: '54px', borderRadius: '6px', background: '#000', objectFit: 'cover' } });
  preview.srcObject = new MediaStream(s.main.getVideoTracks());
  const bar = h('div', { class: 'rec-bar' }, preview, h('span', { class: 'rec-dot' }), h('span', {}, label.slice(2) + ' '), timeEl,
    h('button', { class: 'btn small danger', onclick: () => ctrl.stop() }, '⏹ Dừng'));
  document.body.append(bar);
  const iv = setInterval(() => { timeEl.textContent = fmt((performance.now() - w0) / 1000); }, 250);

  let stopped;
  const done = new Promise((res) => { stopped = res; });
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  rec.onstop = async () => {
    clearInterval(iv); bar.remove(); current = null;
    const seconds = (performance.now() - w0) / 1000;
    s.opened.forEach((x) => x.getTracks().forEach((t) => t.stop()));
    s.stream.getTracks().forEach((t) => t.stop());
    s.ctx?.close();
    onChange?.(false);
    if (!chunks.length) { toast('Bản ghi trống', 'warn'); stopped(null); return; }
    const blob = new Blob(chunks, { type: (chunks[0]?.type || mime || 'video/webm').split(';')[0] });
    try {
      const name = `${label.slice(0, 2)} ${kind === 'screen' ? 'Màn hình' : 'Webcam'} ${new Date().toLocaleTimeString('vi')}`;
      const m = await addMedia(new File([blob], name + '.webm', { type: blob.type }), { type: 'video', name, generated: 'record' });
      // MediaRecorder không ghi độ dài → ước tính lại nếu phép đo thất bại
      if (!isFinite(m.duration) || Math.abs(m.duration - seconds) > 1.5) m.duration = Math.max(0.1, seconds - 0.1);
      addMediaClip(m.id, { start: t0Timeline });
      toast(`Đã thêm bản ghi ${fmt(seconds)} vào timeline`, 'ok');
      stopped(m);
    } catch (e) { toast('Không nạp được bản ghi: ' + e.message, 'error'); stopped(null); }
  };
  // người dùng bấm "Dừng chia sẻ" của trình duyệt
  vt?.addEventListener('ended', () => ctrl.stop());
  rec.start(500);
  const ctrl = { kind, size: [set.width, set.height], done, stop() { if (rec.state !== 'inactive') rec.stop(); } };
  current = ctrl;
  onChange?.(true);
  return true;
}

export const isRecording = () => !!current;
export const stopRecording = () => current?.stop();
export const recordingDone = () => current?.done;
