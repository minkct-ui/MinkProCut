// Xuất chuyên nghiệp qua FFmpeg tải riêng: ProRes, DNxHR / DNxHD, H.264 / HEVC 10-bit.
// Cách làm: dựng video trung gian chất lượng cao bằng bộ mã hoá có sẵn của trình duyệt (WebCodecs) rồi để FFmpeg chuyển mã sang định dạng đích.
// FFmpeg KHÔNG nằm trong bộ cài — người dùng bấm “Tải FFmpeg” (bản Windows), ứng dụng tải về thư mục riêng và chạy như tiến trình riêng.
// Định dạng 10/12-bit: bộ dựng 16-bit float đọc thẳng ra I420P10 → trung gian WebM VP9 Profile 2 (10-bit thật, không qua 8-bit) → FFmpeg.
// Máy không dựng được 16-bit / không có VP9 10-bit thì quay về trung gian H.264 8-bit như cũ. Vẫn là SDR BT.709 (chưa xuất HDR PQ/HLG).
// Kiểu có alpha (ProRes 4444 + alpha): 2 lượt (màu thẳng + ma trận alpha), cả hai cũng 10-bit khi được → viền trong suốt mịn hơn. Kênh alpha (ProRes 4444 + alpha): dựng 2 lượt WebCodecs — màu “thẳng” và ma trận alpha — rồi FFmpeg ghép bằng alphamerge (bộ lọc cố định trong lõi Rust).
import { isDesktop, openSinkAt, pickSavePath } from '../core/native.js';
import { exportVideo, tenBitIntermediateOk } from './exporter.js';

const aud = ['-c:a', 'pcm_s16le'];
const prores = (profile, pix) => ['-c:v', 'prores_ks', '-profile:v', String(profile), '-pix_fmt', pix, '-vendor', 'apl0', ...aud];
const dnxhr = (profile, pix) => ['-c:v', 'dnxhd', '-profile:v', profile, '-pix_fmt', pix, ...aud];
const dnxhd = (mbps, pix) => ['-c:v', 'dnxhd', '-b:v', `${mbps}M`, '-pix_fmt', pix, ...aud];

/**
 * Định dạng đích. needs = bộ mã hoá FFmpeg phải có (prores | dnxhd | x264 | x265). only1080 = chỉ 1920×1080.
 * Tham số đã thử bằng FFmpeg thật (kiểm thử ffprobe); lõi Rust chỉ cho qua tập ký tự an toàn, không nhận đường dẫn / bộ lọc.
 */
export const PRO_PRESETS = {
  prores_proxy: { group: 'ProRes', label: 'ProRes 422 Proxy', ext: 'mov', needs: 'prores', bits: 10, args: prores(0, 'yuv422p10le'), note: 'Nhẹ nhất, để dựng offline' },
  prores_lt: { group: 'ProRes', label: 'ProRes 422 LT', ext: 'mov', needs: 'prores', bits: 10, args: prores(1, 'yuv422p10le'), note: 'Gọn, chất lượng tốt' },
  prores_422: { group: 'ProRes', label: 'ProRes 422', ext: 'mov', needs: 'prores', bits: 10, args: prores(2, 'yuv422p10le'), note: 'Chuẩn phát sóng / hậu kỳ' },
  prores_hq: { group: 'ProRes', label: 'ProRes 422 HQ', ext: 'mov', needs: 'prores', bits: 10, args: prores(3, 'yuv422p10le'), note: 'Chất lượng cao, phổ biến nhất' },
  prores_4444: { group: 'ProRes', label: 'ProRes 4444', ext: 'mov', needs: 'prores', bits: 12, args: prores(4, 'yuv444p10le'), note: 'Màu 4:4:4, không alpha' },
  prores_4444a: { group: 'ProRes', label: 'ProRes 4444 + alpha (nền trong suốt)', ext: 'mov', needs: 'prores', bits: 12, alpha: true, args: ['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', ...aud], note: 'Bỏ màu nền, giữ độ trong suốt (chữ, nhãn dán, hình phủ) để chèn vào phần mềm khác; dựng 2 lượt nên lâu gấp ~2' },
  dnxhr_lb: { group: 'DNxHR (mọi độ phân giải)', label: 'DNxHR LB', ext: 'mov', needs: 'dnxhd', bits: 8, args: dnxhr('dnxhr_lb', 'yuv422p'), note: 'Proxy nhẹ' },
  dnxhr_sq: { group: 'DNxHR (mọi độ phân giải)', label: 'DNxHR SQ', ext: 'mov', needs: 'dnxhd', bits: 8, args: dnxhr('dnxhr_sq', 'yuv422p'), note: 'Chuẩn' },
  dnxhr_hq: { group: 'DNxHR (mọi độ phân giải)', label: 'DNxHR HQ', ext: 'mov', needs: 'dnxhd', bits: 8, args: dnxhr('dnxhr_hq', 'yuv422p'), note: 'Chất lượng cao 8-bit' },
  dnxhr_hqx: { group: 'DNxHR (mọi độ phân giải)', label: 'DNxHR HQX (10-bit)', ext: 'mov', needs: 'dnxhd', bits: 10, args: dnxhr('dnxhr_hqx', 'yuv422p10le'), note: '10-bit 4:2:2' },
  dnxhr_444: { group: 'DNxHR (mọi độ phân giải)', label: 'DNxHR 444 (10-bit)', ext: 'mov', needs: 'dnxhd', bits: 10, args: dnxhr('dnxhr_444', 'yuv444p10le'), note: '10-bit 4:4:4' },
  dnxhd_36: { group: 'DNxHD cổ điển (chỉ 1920×1080)', label: 'DNxHD 36', ext: 'mov', needs: 'dnxhd', bits: 8, only1080: true, args: dnxhd(36, 'yuv422p'), note: 'Proxy' },
  dnxhd_120: { group: 'DNxHD cổ điển (chỉ 1920×1080)', label: 'DNxHD 120', ext: 'mov', needs: 'dnxhd', bits: 8, only1080: true, args: dnxhd(120, 'yuv422p'), note: 'Chuẩn' },
  dnxhd_185: { group: 'DNxHD cổ điển (chỉ 1920×1080)', label: 'DNxHD 185', ext: 'mov', needs: 'dnxhd', bits: 8, only1080: true, args: dnxhd(185, 'yuv422p'), note: 'Chất lượng cao' },
  dnxhd_185x: { group: 'DNxHD cổ điển (chỉ 1920×1080)', label: 'DNxHD 185x (10-bit)', ext: 'mov', needs: 'dnxhd', bits: 10, only1080: true, args: dnxhd(185, 'yuv422p10le'), note: '10-bit' },
  h264_10: { group: '10-bit giao hàng', label: 'H.264 10-bit (High 10)', ext: 'mp4', needs: 'x264', bits: 10, args: ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p10le', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart'], note: 'Phát được trên VLC / DaVinci / Premiere; nhiều điện thoại và trình duyệt KHÔNG phát được' },
  hevc_10: { group: '10-bit giao hàng', label: 'HEVC 10-bit (Main 10)', ext: 'mp4', needs: 'x265', bits: 10, args: ['-c:v', 'libx265', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart'], note: 'Gọn hơn H.264; cần máy giải mã HEVC' },
};
export const DEFAULT_PRO = 'prores_hq';
export const NEEDS_NAME = { prores: 'ProRes (prores_ks)', dnxhd: 'DNxHD / DNxHR', x264: 'libx264', x265: 'libx265' };

const T = () => window.__TAURI__;
const invoke = (cmd, args) => T().core.invoke(cmd, args);

/** Lệnh FFmpeg tương đương để người dùng tự chạy (bản web, hoặc để kiểm tra) */
export function ffmpegCommand(id, input = 'trung-gian.mp4', output = `ket-qua.${PRO_PRESETS[id].ext}`) {
  const q = (s) => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
  return ['ffmpeg', '-i', q(input), ...PRO_PRESETS[id].args, q(output)].join(' ');
}

/** Bản FFmpeg có sẵn (đã tải hoặc trong PATH): { found, managed, path, version, encoders:{prores,dnxhd,x264,x265} } — { found:false } nếu chưa có / không phải bản Windows */
export async function ffmpegStatus() {
  if (!isDesktop()) return { found: false, web: true };
  try { return await invoke('ffmpeg_status'); } catch (e) { return { found: false, error: String(e) }; }
}

/** Tải FFmpeg (~180 MB) — onProgress({ stage, done, total }) với stage: checksum | download | verify | extract */
export async function ffmpegInstall(onProgress) {
  const off = await T().event.listen('ffmpeg-install', (e) => onProgress?.(e.payload));
  try { return await invoke('ffmpeg_install'); } finally { off(); }
}
export const ffmpegCancel = () => (isDesktop() ? invoke('ffmpeg_cancel').catch(() => {}) : null);
export const ffmpegUninstall = () => invoke('ffmpeg_uninstall');

/** Thiếu gì để chạy định dạng này với FFmpeg hiện có? Trả về chuỗi lý do hoặc null */
export function whyNot(id, status, { width, height } = {}) {
  const pr = PRO_PRESETS[id];
  if (!pr) return 'Định dạng không tồn tại';
  if (pr.alpha && status?.web) return 'ProRes 4444 + alpha chỉ có trên bản Windows (dựng 2 lượt rồi FFmpeg ghép alpha)';
  if (pr.only1080 && (width !== 1920 || height !== 1080)) return 'DNxHD cổ điển chỉ có 1920×1080 (dự án 16:9) — dùng DNxHR cho độ phân giải khác';
  if (status?.found && !status.encoders?.[pr.needs]) return `Bản FFmpeg này không có bộ mã hoá ${NEEDS_NAME[pr.needs]} (bản “LGPL” thiếu libx264 / libx265) — hãy gỡ rồi tải bản của ứng dụng`;
  return null;
}

/**
 * Dựng video trung gian (MP4, bitrate rất cao) vào file tạm → FFmpeg chuyển mã sang `preset` → đường dẫn người dùng chọn.
 * opts: { project, preset, width, height, fps, hardware, loudness, t0, t1, baseName, signal, onProgress(k, msg) } → { path, name }; null nếu người dùng huỷ ở hộp thoại Lưu
 */
export async function proExport(opts) {
  const pr = PRO_PRESETS[opts.preset];
  if (!pr) throw new Error('Định dạng không tồn tại');
  if (!isDesktop()) throw new Error('Chuyển mã bằng FFmpeg chỉ có trên bản Windows');
  const st = await ffmpegStatus();
  if (!st.found) throw new Error('Chưa có FFmpeg — hãy bấm “Tải FFmpeg” trước');
  const why = whyNot(opts.preset, st, opts); if (why) throw new Error(why);
  const out = await pickSavePath(opts.baseName, pr.ext, pr.ext === 'mov' ? 'Video QuickTime (.mov)' : 'Video MP4');
  if (!out) return null;
  const deep = pr.bits >= 10 && (await tenBitIntermediateOk(opts.width, opts.height, opts.fps));
  const tmp = await invoke('temp_file', { name: deep ? 'trung-gian.webm' : 'trung-gian.mp4' });
  const tmpA = pr.alpha ? await invoke('temp_file', { name: deep ? 'trung-gian-alpha.webm' : 'trung-gian-alpha.mp4' }) : null; // ma trận alpha (video xám) của kiểu có alpha
  const sink = await openSinkAt(tmp);
  const sinkA = tmpA ? await openSinkAt(tmpA) : null;
  let off = null, done = false;
  const onAbort = () => { ffmpegCancel(); };
  opts.signal?.addEventListener('abort', onAbort);
  try {
    const bitrate = Math.min(200e6, Math.max(20e6, Math.round(opts.width * opts.height * opts.fps * 0.5)));
    const dur = Math.max(0.01, (opts.t1 ?? 0) - (opts.t0 ?? 0));
    const k = pr.alpha ? 0.3 : 0.6; // phần tiến độ dành cho mỗi lượt dựng
    const base = {
      width: opts.width, height: opts.height, fps: opts.fps, bitrate, format: deep ? 'webm' : 'mp4', codec: deep ? 'vp9' : 'h264', tenBit: deep, hardware: opts.hardware !== false,
      t0: opts.t0, t1: opts.t1, signal: opts.signal,
    };
    // lượt 1: hình (kiểu có alpha: màu “thẳng” trên nền trong suốt) + tiếng
    await exportVideo(opts.project, { ...base, ...(pr.alpha ? { alphaMode: 'color' } : {}), loudness: opts.loudness ?? null, audioBitrate: 320000, sink,
      onProgress: (p, msg) => opts.onProgress?.(p * k, msg) });
    // lượt 2 (chỉ kiểu có alpha): ma trận alpha dạng ảnh xám, không tiếng
    if (pr.alpha) await exportVideo(opts.project, { ...base, alphaMode: 'matte', audio: false, bitrate: Math.round(bitrate * 0.5), sink: sinkA,
      onProgress: (p, msg) => opts.onProgress?.(k + p * k, `Ma trận alpha: ${msg}`) });
    off = await T().event.listen('ffmpeg-progress', (e) => opts.onProgress?.(0.6 + 0.4 * Number(e.payload || 0), `Đang chuyển mã ${pr.label} bằng FFmpeg… ${Math.round(Number(e.payload || 0) * 100)}%`));
    opts.onProgress?.(0.6, `Đang chuyển mã ${pr.label} bằng FFmpeg…`);
    await invoke('ffmpeg_transcode', { input: tmp, output: out, args: pr.args, duration: opts.dur ?? dur, matte: tmpA });
    done = true;
    opts.onProgress?.(1, 'Hoàn tất');
    return { path: out, name: out.split(/[\\/]/).pop(), tenBit: deep };
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    off?.();
    if (!done) { await sink.abort().catch(() => {}); await sinkA?.abort().catch(() => {}); }
    await invoke('temp_remove', { path: tmp }).catch(() => {});
    if (tmpA) await invoke('temp_remove', { path: tmpA }).catch(() => {});
  }
}
