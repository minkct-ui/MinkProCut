//! FFmpeg tải riêng + chuyển mã chuyên nghiệp (ProRes / DNxHD / DNxHR / H.264 & HEVC 10-bit).
//!
//! FFmpeg KHÔNG nằm trong bộ cài: người dùng bấm "Tải FFmpeg" thì ứng dụng tải bản dựng sẵn về thư mục dữ liệu riêng
//! và chạy nó như một tiến trình riêng (không liên kết thư viện) — giữ bộ cài nhẹ và tách giấy phép GPL của FFmpeg khỏi ứng dụng.
//! Chỉ dùng thư viện chuẩn: tải bằng `curl`, giải nén bằng `tar` / `unzip` / PowerShell (đều có sẵn trên Windows 10+).
//! Không phụ thuộc Tauri nên kiểm thử được độc lập: `cargo test`.

use std::ffi::OsStr;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

/// Thư mục tải (BtbN / FFmpeg-Builds, bản GPL đủ x264 / x265 / ProRes / DNxHR)
pub const BASE_URL: &str = "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest";
pub const ZIP_NAME: &str = "ffmpeg-master-latest-win64-gpl.zip";
pub const SUMS_NAME: &str = "checksums.sha256";

#[cfg(windows)]
const EXE: &str = "ffmpeg.exe";
#[cfg(not(windows))]
const EXE: &str = "ffmpeg";

/// Tạo lệnh, ẩn cửa sổ console trên Windows
#[allow(unused_mut)]
fn cmd<S: AsRef<OsStr>>(program: S) -> Command {
    let mut c = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

// ---------------------------------------------------------------- dò FFmpeg

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Encoders {
    pub prores: bool,
    pub dnxhd: bool,
    pub x264: bool,
    pub x265: bool,
}

#[derive(Debug, Clone)]
pub struct Info {
    pub path: PathBuf,
    pub version: String,
    pub encoders: Encoders,
    /// true = bản do ứng dụng tải (trong thư mục riêng); false = có sẵn trong PATH của máy
    pub managed: bool,
}

/// Chạy `ffmpeg -version` và `-encoders` để biết bản này làm được gì
pub fn probe(path: &Path, managed: bool) -> Result<Info, String> {
    let out = cmd(path).args(["-nostdin", "-hide_banner", "-version"]).output().map_err(|e| format!("Không chạy được FFmpeg: {e}"))?;
    if !out.status.success() {
        return Err("FFmpeg không chạy được (file hỏng?)".into());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let version = text.lines().next().unwrap_or("").trim().to_string();
    if !version.to_lowercase().contains("ffmpeg") {
        return Err("Đây không phải FFmpeg".into());
    }
    let enc = cmd(path).args(["-nostdin", "-hide_banner", "-encoders"]).output().map_err(|e| e.to_string())?;
    Ok(Info { path: path.to_path_buf(), version, encoders: parse_encoders(&String::from_utf8_lossy(&enc.stdout)), managed })
}

/// Đọc danh sách bộ mã hoá từ đầu ra `ffmpeg -encoders`
pub fn parse_encoders(text: &str) -> Encoders {
    let has = |name: &str| text.lines().any(|l| l.split_whitespace().nth(1) == Some(name));
    Encoders { prores: has("prores_ks"), dnxhd: has("dnxhd"), x264: has("libx264"), x265: has("libx265") }
}

/// Tìm FFmpeg: bản đã tải trong `dir` trước, rồi tới bản có sẵn trong PATH
pub fn find(dir: &Path) -> Option<Info> {
    let mine = dir.join(EXE);
    if mine.is_file() {
        if let Ok(i) = probe(&mine, true) {
            return Some(i);
        }
    }
    probe(Path::new("ffmpeg"), false).ok()
}

// ---------------------------------------------------------------- SHA-256 (tự cài, để khỏi thêm thư viện)

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

pub struct Sha256 {
    h: [u32; 8],
    buf: Vec<u8>,
    len: u64,
}

impl Default for Sha256 {
    fn default() -> Self {
        Self::new()
    }
}

impl Sha256 {
    pub fn new() -> Self {
        Sha256 { h: [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], buf: Vec::with_capacity(64), len: 0 }
    }
    fn block(&mut self, b: &[u8]) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let mut v = self.h;
        for i in 0..64 {
            let s1 = v[4].rotate_right(6) ^ v[4].rotate_right(11) ^ v[4].rotate_right(25);
            let ch = (v[4] & v[5]) ^ (!v[4] & v[6]);
            let t1 = v[7].wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = v[0].rotate_right(2) ^ v[0].rotate_right(13) ^ v[0].rotate_right(22);
            let maj = (v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]);
            let t2 = s0.wrapping_add(maj);
            v = [t1.wrapping_add(t2), v[0], v[1], v[2], v[3].wrapping_add(t1), v[4], v[5], v[6]];
        }
        for i in 0..8 {
            self.h[i] = self.h[i].wrapping_add(v[i]);
        }
    }
    pub fn update(&mut self, mut data: &[u8]) {
        self.len += data.len() as u64;
        if !self.buf.is_empty() {
            let need = 64 - self.buf.len();
            let take = need.min(data.len());
            self.buf.extend_from_slice(&data[..take]);
            data = &data[take..];
            if self.buf.len() == 64 {
                let b = std::mem::take(&mut self.buf);
                self.block(&b);
            }
        }
        while data.len() >= 64 {
            self.block(&data[..64]);
            data = &data[64..];
        }
        self.buf.extend_from_slice(data);
    }
    pub fn finish(mut self) -> String {
        let bits = self.len * 8;
        let mut pad = vec![0x80u8];
        while (self.buf.len() + pad.len()) % 64 != 56 {
            pad.push(0);
        }
        pad.extend_from_slice(&bits.to_be_bytes());
        let len = self.len;
        self.update(&pad);
        self.len = len;
        self.h.iter().map(|x| format!("{x:08x}")).collect()
    }
}

pub fn sha256_hex(data: &[u8]) -> String {
    let mut s = Sha256::new();
    s.update(data);
    s.finish()
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut f = fs::File::open(path).map_err(|e| format!("Không mở được file để kiểm tra: {e}"))?;
    let mut s = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        s.update(&buf[..n]);
    }
    Ok(s.finish())
}

/// Lấy mã SHA-256 của `name` từ nội dung file `checksums.sha256` (mỗi dòng: "<hex>  <tên file>")
pub fn parse_checksum(text: &str, name: &str) -> Option<String> {
    text.lines().find_map(|l| {
        let mut it = l.split_whitespace();
        let (hash, file) = (it.next()?, it.next()?);
        (file.trim_start_matches('*') == name && hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit())).then(|| hash.to_lowercase())
    })
}

// ---------------------------------------------------------------- tải + giải nén

/// Tải nội dung văn bản nhỏ
pub fn fetch_text(url: &str) -> Result<String, String> {
    let out = cmd("curl").args(["-L", "--fail", "--silent", "--show-error", "--max-time", "60", url]).output().map_err(|e| format!("Không chạy được curl: {e}"))?;
    if !out.status.success() {
        return Err(format!("Tải thất bại: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Dung lượng file (byte) theo Content-Length cuối cùng sau các lần chuyển hướng; 0 nếu không biết
pub fn remote_size(url: &str) -> u64 {
    let Ok(out) = cmd("curl").args(["-sIL", "--max-time", "30", url]).output() else { return 0 };
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .filter_map(|l| {
            let (k, v) = l.split_once(':')?;
            k.eq_ignore_ascii_case("content-length").then(|| v.trim().parse::<u64>().ok()).flatten()
        })
        .filter(|&n| n > 0)
        .last()
        .unwrap_or(0)
}

/// Tải file về `dest` bằng curl, báo tiến độ (đã tải, tổng) và huỷ được
pub fn download(url: &str, dest: &Path, on_progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<(), String> {
    let total = remote_size(url);
    let _ = fs::remove_file(dest);
    let mut child = cmd("curl")
        .args(["-L", "--fail", "--silent", "--show-error", "--connect-timeout", "30", "--retry", "2", "-o"])
        .arg(dest)
        .arg(url)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không chạy được curl (cần Windows 10 trở lên): {e}"))?;
    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(dest);
            return Err("Đã huỷ".into());
        }
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(st) => {
                if !st.success() {
                    let mut msg = String::new();
                    if let Some(mut e) = child.stderr.take() {
                        let _ = e.read_to_string(&mut msg);
                    }
                    let _ = fs::remove_file(dest);
                    return Err(format!("Tải thất bại: {}", msg.trim()));
                }
                let n = fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
                on_progress(n, n.max(total));
                return Ok(());
            }
            None => {
                let n = fs::metadata(dest).map(|m| m.len()).unwrap_or(0);
                on_progress(n, total);
                thread::sleep(Duration::from_millis(250));
            }
        }
    }
}

fn find_file(dir: &Path, name: &str) -> Option<PathBuf> {
    for e in fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        if p.is_dir() {
            if let Some(f) = find_file(&p, name) {
                return Some(f);
            }
        } else if p.file_name().and_then(|n| n.to_str()).map(|n| n.eq_ignore_ascii_case(name)) == Some(true) {
            return Some(p);
        }
    }
    None
}

/// Giải nén riêng file FFmpeg từ zip vào `dir`; trả về đường dẫn file đã đặt vào `dir`
pub fn extract_ffmpeg(zip: &Path, dir: &Path) -> Result<PathBuf, String> {
    let tmp = dir.join("_extract");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let pat = format!("*/bin/{EXE}");
    let attempts: Vec<(&str, Vec<String>)> = vec![
        ("tar", vec!["-xf".into(), zip.display().to_string(), "-C".into(), tmp.display().to_string(), pat.clone()]),
        ("unzip", vec!["-o".into(), "-q".into(), zip.display().to_string(), pat.clone(), "-d".into(), tmp.display().to_string()]),
        ("tar", vec!["-xf".into(), zip.display().to_string(), "-C".into(), tmp.display().to_string()]),
        ("unzip", vec!["-o".into(), "-q".into(), zip.display().to_string(), "-d".into(), tmp.display().to_string()]),
        #[cfg(windows)]
        ("powershell", vec!["-NoProfile".into(), "-Command".into(), format!("Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force", zip.display().to_string().replace('\'', "''"), tmp.display().to_string().replace('\'', "''"))]),
    ];
    let mut found = None;
    for (prog, args) in attempts {
        if cmd(prog).args(&args).stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false) {
            if let Some(f) = find_file(&tmp, EXE) {
                found = Some(f);
                break;
            }
        }
    }
    let src = found.ok_or("Không giải nén được FFmpeg từ file zip (thiếu tar / unzip, hoặc file zip lỗi)")?;
    let dst = dir.join(EXE);
    let _ = fs::remove_file(&dst);
    if fs::rename(&src, &dst).is_err() {
        fs::copy(&src, &dst).map_err(|e| format!("Không ghi được FFmpeg: {e}"))?;
    }
    let _ = fs::remove_dir_all(&tmp);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&dst, fs::Permissions::from_mode(0o755));
    }
    Ok(dst)
}

/// Tải + kiểm tra SHA-256 + giải nén + chạy thử. `stage`: "checksum" | "download" | "verify" | "extract"
pub fn install(dir: &Path, base_url: &str, zip_name: &str, on_progress: &mut dyn FnMut(&str, u64, u64), cancel: &AtomicBool) -> Result<Info, String> {
    fs::create_dir_all(dir).map_err(|e| format!("Không tạo được thư mục: {e}"))?;
    on_progress("checksum", 0, 0);
    let sums = fetch_text(&format!("{base_url}/{SUMS_NAME}"))?;
    let want = parse_checksum(&sums, zip_name).ok_or_else(|| format!("Không tìm thấy mã kiểm tra của {zip_name}"))?;
    let zip = dir.join("download.zip");
    download(&format!("{base_url}/{zip_name}"), &zip, &mut |d, t| on_progress("download", d, t), cancel)?;
    on_progress("verify", 0, 0);
    let got = sha256_file(&zip)?;
    if got != want {
        let _ = fs::remove_file(&zip);
        return Err("File tải về không khớp mã SHA-256 — đã bỏ để an toàn, hãy thử lại".into());
    }
    on_progress("extract", 0, 0);
    let exe = extract_ffmpeg(&zip, dir)?;
    let _ = fs::remove_file(&zip);
    probe(&exe, true)
}

// ---------------------------------------------------------------- chuyển mã

/// Chỉ nhận các tham số "an toàn" (bộ mã hoá, profile, pix_fmt…): không cho trỏ tới đường dẫn / thêm đầu vào / bộ lọc tuỳ ý
pub fn validate_args(args: &[String]) -> Result<(), String> {
    const DENY: [&str; 16] = [
        "-i", "-f", "-y", "-n", "-filter_complex", "-lavfi", "-protocol_whitelist", "-attach", "-dump_attachment", "-map", "-vf", "-af", "-filter", "-filter_script", "-stdin", "-report",
    ];
    if args.len() > 40 {
        return Err("Quá nhiều tham số".into());
    }
    for a in args {
        let ok = !a.is_empty() && a.len() <= 40 && a.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '+' | '_' | '.' | ':' | '=' | ','));
        // tên tuỳ chọn không kể hậu tố luồng: "-filter:v", "-vf:0", "-map:a"… cũng bị chặn như "-filter", "-vf", "-map"
        let name = a.split(':').next().unwrap_or("");
        if !ok || DENY.contains(&name) || name.starts_with("-filter") || name.starts_with("-lavfi") {
            return Err(format!("Tham số không được phép: {a}"));
        }
    }
    Ok(())
}

/// Chạy `ffmpeg -i input <args> output`, báo tiến độ 0..1 theo `duration` (giây) và huỷ được. Xoá file đầu ra nếu lỗi / huỷ.
pub fn transcode(exe: &Path, input: &Path, output: &Path, args: &[String], duration: f64, on_progress: &mut dyn FnMut(f64), cancel: &AtomicBool) -> Result<(), String> {
    transcode_matte(exe, input, None, output, args, duration, on_progress, cancel)
}

/// Bộ lọc ghép ma trận alpha (đầu vào 1, ảnh xám) vào màu (đầu vào 0, 4:4:4 10-bit) → `yuva444p10le`. Cố định trong mã, KHÔNG nhận từ ngoài.
pub const ALPHAMERGE_FILTER: &str = "[1:v]format=gray[a];[0:v]format=yuv444p10le[c];[c][a]alphamerge[v]";

/// Ma trận alpha 10-bit (trung gian WebM VP9 Profile 2 của bộ dựng 16-bit, Y dải giới hạn 64–940): `alphamerge` của FFmpeg chỉ giữ 8-bit
/// nên ghép bằng `mergeplanes`. Lấy mặt phẳng Y thô (`extractplanes`, không đổi dải), nới 64–940 → 0–1023, gắn làm mặt phẳng alpha;
/// màu giữ BT.709 dải giới hạn (mergeplanes không mang nhãn màu nên đặt lại bằng `setparams`). Cố định trong mã, KHÔNG nhận từ ngoài.
pub const ALPHAMERGE10_FILTER: &str = "[1:v]extractplanes=y,lut=c0='clip((val-64)*1023/876,0,1023)'[a];[0:v]format=yuv444p10le[c];[c][a]mergeplanes=0x00010210:yuva444p10le,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[v]";

/// Bộ lọc ghép theo loại ma trận: `.webm` = trung gian 10-bit của bộ dựng 16-bit, còn lại (MP4 8-bit) = `alphamerge` như cũ
pub fn matte_filter(matte: &Path) -> &'static str {
    if matte.extension().is_some_and(|e| e.eq_ignore_ascii_case("webm")) { ALPHAMERGE10_FILTER } else { ALPHAMERGE_FILTER }
}

/// Như `transcode` nhưng có thể thêm `matte` (video xám = kênh alpha, dựng riêng) → ghép bằng `alphamerge` rồi mới mã hoá (ProRes 4444 có alpha).
/// Với `matte`, hình lấy từ bộ lọc ghép, tiếng (nếu có) lấy từ `input`.
#[allow(clippy::too_many_arguments)]
pub fn transcode_matte(exe: &Path, input: &Path, matte: Option<&Path>, output: &Path, args: &[String], duration: f64, on_progress: &mut dyn FnMut(f64), cancel: &AtomicBool) -> Result<(), String> {
    validate_args(args)?;
    let mut c = cmd(exe);
    c.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-nostats", "-y", "-progress", "pipe:1", "-i"]).arg(input);
    if let Some(m) = matte {
        c.arg("-i").arg(m).args(["-filter_complex", matte_filter(m), "-map", "[v]", "-map", "0:a?"]);
    }
    let mut child = c
        .args(args)
        .arg(output)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Không chạy được FFmpeg: {e}"))?;
    let stderr = child.stderr.take();
    let err_thread = thread::spawn(move || {
        let mut s = String::new();
        if let Some(mut e) = stderr {
            let _ = e.read_to_string(&mut s);
        }
        s
    });
    // đọc tiến độ ở luồng riêng để vòng lặp chính còn kiểm tra huỷ
    let (tx, rx) = std::sync::mpsc::channel::<f64>();
    let stdout = child.stdout.take();
    let out_thread = thread::spawn(move || {
        if let Some(o) = stdout {
            for line in BufReader::new(o).lines().map_while(Result::ok) {
                if let Some(v) = line.strip_prefix("out_time_us=").or_else(|| line.strip_prefix("out_time_ms=")) {
                    if let Ok(us) = v.trim().parse::<f64>() {
                        let _ = tx.send(us / 1e6);
                    }
                }
            }
        }
    });
    let status = loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = fs::remove_file(output);
            let _ = out_thread.join();
            let _ = err_thread.join();
            return Err("Đã huỷ".into());
        }
        while let Ok(sec) = rx.try_recv() {
            if duration > 0.0 {
                on_progress((sec / duration).clamp(0.0, 0.999));
            }
        }
        if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
            break st;
        }
        thread::sleep(Duration::from_millis(100));
    };
    let _ = out_thread.join();
    let err = err_thread.join().unwrap_or_default();
    if !status.success() {
        let _ = fs::remove_file(output);
        let tail: String = err.trim().chars().rev().take(600).collect::<Vec<_>>().into_iter().rev().collect();
        return Err(format!("FFmpeg báo lỗi: {tail}"));
    }
    on_progress(1.0);
    Ok(())
}

#[cfg(test)]
mod tests;
