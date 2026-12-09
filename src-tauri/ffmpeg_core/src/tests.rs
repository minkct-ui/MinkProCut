use super::*;
use std::io::Write;
use std::net::TcpListener;
use std::process::Command as Cmd;
use std::sync::atomic::AtomicBool;

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("ffcore_{}_{}", name, std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}
fn have(prog: &str) -> bool {
    Cmd::new(prog).arg("-version").stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false)
}
fn s(v: &[&str]) -> Vec<String> {
    v.iter().map(|x| x.to_string()).collect()
}

#[test]
fn sha256_vectors() {
    assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert_eq!(sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    // một triệu chữ 'a', nạp từng mẩu lẻ để thử đường ghép khối
    let mut h = Sha256::new();
    let chunk = vec![b'a'; 997];
    let mut left = 1_000_000usize;
    while left > 0 {
        let n = left.min(chunk.len());
        h.update(&chunk[..n]);
        left -= n;
    }
    assert_eq!(h.finish(), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
}

#[test]
fn checksum_parsing() {
    let t = "2666877aad24b9524b688ca990bbf9c9cb1d7cda1cbadc3344e6f3c4a6d90667  ffmpeg-master-latest-win64-gpl-shared.zip\n477af0b52b8bf2cef3ecdb35fa8d1850255bd531caae84c058fbd633ec92019d  ffmpeg-master-latest-win64-gpl.zip\nbad  x.zip\n";
    assert_eq!(parse_checksum(t, "ffmpeg-master-latest-win64-gpl.zip").unwrap(), "477af0b52b8bf2cef3ecdb35fa8d1850255bd531caae84c058fbd633ec92019d");
    assert!(parse_checksum(t, "x.zip").is_none(), "mã sai độ dài phải bị bỏ");
    assert!(parse_checksum(t, "khong-co.zip").is_none());
}

#[test]
fn encoder_parsing() {
    let t = " V....D libx264              libx264 H.264\n V....D libx265              libx265 H.265\n VFS..D dnxhd                VC3/DNxHD\n VFS... prores_ks            Apple ProRes\n";
    assert_eq!(parse_encoders(t), Encoders { prores: true, dnxhd: true, x264: true, x265: true });
    assert_eq!(parse_encoders(" V....D libx264 x\n"), Encoders { x264: true, ..Default::default() });
}

#[test]
fn args_validation() {
    assert!(validate_args(&s(&["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0", "-b:v", "185M", "-movflags", "+faststart"])).is_ok());
    for bad in [vec!["-i", "x"], vec!["-f", "lavfi"], vec!["/etc/passwd"], vec!["C:\\x"], vec!["-vf", "scale"], vec!["a b"], vec![""], vec!["-y"], vec!["-map", "0"], vec!["-filter:v", "movie=a"], vec!["-vf:0", "x"], vec!["-map:a", "0"], vec!["-lavfi:x", "y"], vec!["-f:v", "x"], vec!["$(x)"], vec!["a;b"]] {
        assert!(validate_args(&s(&bad)).is_err(), "phải từ chối {bad:?}");
    }
    assert!(validate_args(&vec!["-x".to_string(); 41]).is_err());
}

#[test]
fn probe_and_transcode_with_real_ffmpeg() {
    let Some(info) = find(Path::new("/nonexistent")) else {
        eprintln!("BỎ QUA: máy không có ffmpeg");
        return;
    };
    assert!(info.version.to_lowercase().contains("ffmpeg") && !info.managed);
    let d = tmp("tx");
    let src = d.join("src.mp4");
    let st = Cmd::new(&info.path)
        .args(["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"])
        .arg(&src)
        .status()
        .unwrap();
    assert!(st.success());
    let cancel = AtomicBool::new(false);
    // ProRes HQ + DNxHR HQX: ra đúng bộ mã hoá, có tiến độ tăng dần và kết thúc bằng 1.0
    for (name, args, codec, pix) in [
        ("prores.mov", s(&["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0", "-c:a", "pcm_s16le"]), "prores", "yuv422p10le"),
        ("dnxhr.mov", s(&["-c:v", "dnxhd", "-profile:v", "dnxhr_hqx", "-pix_fmt", "yuv422p10le", "-c:a", "pcm_s16le"]), "dnxhd", "yuv422p10le"),
    ] {
        if (codec == "prores" && !info.encoders.prores) || (codec == "dnxhd" && !info.encoders.dnxhd) {
            continue;
        }
        let out = d.join(name);
        let mut seen = vec![];
        transcode(&info.path, &src, &out, &args, 2.0, &mut |p| seen.push(p), &cancel).unwrap();
        assert!(fs::metadata(&out).unwrap().len() > 10_000, "{name} rỗng");
        assert_eq!(*seen.last().unwrap(), 1.0);
        assert!(seen.windows(2).all(|w| w[1] >= w[0] - 1e-9), "tiến độ phải không giảm: {seen:?}");
        if have("ffprobe") {
            let o = Cmd::new("ffprobe").args(["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,pix_fmt", "-of", "csv=p=0"]).arg(&out).output().unwrap();
            assert_eq!(String::from_utf8_lossy(&o.stdout).trim(), format!("{codec},{pix}"));
        }
    }
    // lỗi: bộ mã hoá không tồn tại → Err kèm lời nhắn, không để lại file đầu ra
    let bad = d.join("bad.mov");
    let e = transcode(&info.path, &src, &bad, &s(&["-c:v", "khong_co_encoder"]), 2.0, &mut |_| {}, &cancel).unwrap_err();
    assert!(e.contains("FFmpeg báo lỗi"), "{e}");
    assert!(!bad.exists());
    // huỷ ngay từ đầu
    let c2 = AtomicBool::new(true);
    let out = d.join("cancel.mov");
    assert_eq!(transcode(&info.path, &src, &out, &s(&["-c:v", "prores_ks"]), 2.0, &mut |_| {}, &c2).unwrap_err(), "Đã huỷ");
    assert!(!out.exists());
    // tham số bị cấm không bao giờ tới ffmpeg
    assert!(transcode(&info.path, &src, &d.join("x.mov"), &s(&["-f", "lavfi"]), 2.0, &mut |_| {}, &cancel).is_err());
    let _ = fs::remove_dir_all(&d);
}

/// ProRes 4444 có alpha: màu + ma trận (nửa trái trắng, nửa phải đen) → alphamerge → file có kênh alpha đúng; tiếng lấy từ file màu
#[test]
fn transcode_with_matte_makes_alpha() {
    let Some(info) = find(Path::new("/nonexistent")) else {
        eprintln!("BỎ QUA: máy không có ffmpeg");
        return;
    };
    if !info.encoders.prores {
        eprintln!("BỎ QUA: ffmpeg không có prores_ks");
        return;
    }
    let d = tmp("matte");
    let color = d.join("color.mp4");
    let matte = d.join("matte.mp4");
    let run = |args: &[&str], out: &Path| {
        assert!(Cmd::new(&info.path).args(["-nostdin", "-loglevel", "error", "-y"]).args(args).arg(out).status().unwrap().success());
    };
    run(&["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"], &color);
    run(&["-f", "lavfi", "-i", "color=c=black:s=320x180:r=25:d=2,geq=lum='if(lt(X,160),255,0)':cb=128:cr=128", "-c:v", "libx264", "-pix_fmt", "yuv420p"], &matte);
    let args = s(&["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-alpha_bits", "16", "-vendor", "apl0", "-c:a", "pcm_s16le"]);
    let out = d.join("alpha.mov");
    let cancel = AtomicBool::new(false);
    let mut seen = vec![];
    transcode_matte(&info.path, &color, Some(&matte), &out, &args, 2.0, &mut |p| seen.push(p), &cancel).unwrap();
    assert_eq!(*seen.last().unwrap(), 1.0);
    if have("ffprobe") {
        let o = Cmd::new("ffprobe").args(["-v", "error", "-show_entries", "stream=codec_name,pix_fmt", "-of", "csv=p=0"]).arg(&out).output().unwrap();
        let t = String::from_utf8_lossy(&o.stdout).to_string();
        assert!(t.contains("prores,yuva444p"), "phải có alpha: {t}");
        assert!(t.contains("pcm_s16le"), "phải giữ tiếng: {t}");
    }
    // lấy kênh alpha của khung đầu: nửa trái ≈ 255, nửa phải ≈ 0
    let o = Cmd::new(&info.path).args(["-nostdin", "-loglevel", "error", "-i"]).arg(&out).args(["-vf", "alphaextract,format=gray", "-frames:v", "1", "-f", "rawvideo", "-"]).output().unwrap();
    assert_eq!(o.stdout.len(), 320 * 180, "khung alpha thô");
    let at = |x: usize, y: usize| o.stdout[y * 320 + x] as i32;
    assert!(at(40, 90) > 240 && at(280, 90) < 15, "alpha trái {} phải {}", at(40, 90), at(280, 90));
    let _ = fs::remove_dir_all(&d);
}

/// ProRes 4444 + alpha từ trung gian 10-bit (WebM VP9 Profile 2, ma trận dải giới hạn 64–940): alpha giữ đủ 10-bit (alphamerge chỉ 8-bit),
/// nới đúng dải (64 → 0, 940 → 1), màu không lệch dải
#[test]
fn transcode_with_10bit_matte_keeps_alpha_depth() {
    let Some(info) = find(Path::new("/nonexistent")) else {
        eprintln!("BỎ QUA: máy không có ffmpeg");
        return;
    };
    if !info.encoders.prores {
        eprintln!("BỎ QUA: ffmpeg không có prores_ks");
        return;
    }
    let d = tmp("matte10");
    let color = d.join("color.webm");
    let matte = d.join("trung-gian-alpha.webm");
    let run = |args: &[&str], out: &Path| -> bool { Cmd::new(&info.path).args(["-nostdin", "-loglevel", "error", "-y"]).args(args).arg(out).status().map(|s| s.success()).unwrap_or(false) };
    // màu: xám giữa (Y 502 ≈ 50%) dải giới hạn; ma trận: dốc Y 64 → 940 theo chiều ngang (alpha 0 → 1), 10-bit không mất dữ liệu
    let vp9 = ["-c:v", "libvpx-vp9", "-lossless", "1", "-pix_fmt", "yuv420p10le", "-color_range", "tv"];
    let ok = run(&[&["-f", "lavfi", "-i", "color=c=gray:s=640x64:r=25:d=1,format=yuv420p10le"][..], &vp9].concat(), &color)
        && run(&[&["-f", "lavfi", "-i", "color=c=black:s=640x64:r=25:d=1,format=yuv420p10le,geq=lum='64+876*X/639':cb=512:cr=512"][..], &vp9].concat(), &matte);
    if !ok {
        eprintln!("BỎ QUA: ffmpeg không có libvpx-vp9 10-bit");
        let _ = fs::remove_dir_all(&d);
        return;
    }
    assert_eq!(matte_filter(&matte), ALPHAMERGE10_FILTER);
    assert_eq!(matte_filter(&d.join("x.mp4")), ALPHAMERGE_FILTER);
    let args = s(&["-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuva444p10le", "-alpha_bits", "16", "-vendor", "apl0"]);
    let out = d.join("alpha10.mov");
    let cancel = AtomicBool::new(false);
    transcode_matte(&info.path, &color, Some(&matte), &out, &args, 1.0, &mut |_| {}, &cancel).unwrap();
    let o = Cmd::new(&info.path).args(["-nostdin", "-loglevel", "error", "-i"]).arg(&out)
        .args(["-vf", "format=yuva444p16le,extractplanes=a", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray16le", "-"]).output().unwrap();
    assert_eq!(o.stdout.len(), 640 * 64 * 2, "khung alpha thô 16-bit");
    let at = |x: usize| u16::from_le_bytes([o.stdout[(32 * 640 + x) * 2], o.stdout[(32 * 640 + x) * 2 + 1]]) as f64 / 65535.0;
    assert!(at(0) < 0.01 && at(639) > 0.99 && (at(320) - 0.5).abs() < 0.02, "alpha trái {} giữa {} phải {}", at(0), at(320), at(639));
    let levels: std::collections::HashSet<u16> = (0..640).map(|x| u16::from_le_bytes([o.stdout[(32 * 640 + x) * 2], o.stdout[(32 * 640 + x) * 2 + 1]]) >> 6).collect();
    assert!(levels.len() > 500, "alpha phải giữ 10-bit, chỉ có {} mức", levels.len());
    // màu xám giữa vẫn ≈ 50% (không bị đổi dải)
    let c = Cmd::new(&info.path).args(["-nostdin", "-loglevel", "error", "-i"]).arg(&out)
        .args(["-vf", "format=rgba64le", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba64le", "-"]).output().unwrap();
    let g = u16::from_le_bytes([c.stdout[(32 * 640 + 320) * 8], c.stdout[(32 * 640 + 320) * 8 + 1]]) as f64 / 65535.0;
    assert!((g - 0.5).abs() < 0.03, "xám giữa {g}");
    let _ = fs::remove_dir_all(&d);
}

/// Máy chủ HTTP tối giản: trả `body` cho mọi yêu cầu (chậm dần để thử tiến độ), có chuyển hướng 302 ở đường /go
fn serve(body: Vec<u8>, sums: String) -> (String, thread::JoinHandle<()>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", l.local_addr().unwrap());
    let h = thread::spawn(move || {
        l.set_nonblocking(false).unwrap();
        for _ in 0..8 {
            let Ok((mut c, _)) = l.accept() else { break };
            let mut req = [0u8; 2048];
            let n = c.read(&mut req).unwrap_or(0);
            let first = String::from_utf8_lossy(&req[..n]).lines().next().unwrap_or("").to_string();
            let head = first.starts_with("HEAD");
            let path = first.split_whitespace().nth(1).unwrap_or("/").to_string();
            if path.starts_with("/go/") {
                let _ = c.write_all(format!("HTTP/1.1 302 Found\r\nLocation: {}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", path.replacen("/go", "/real", 1)).as_bytes());
                continue;
            }
            let data: &[u8] = if path.ends_with(SUMS_NAME) { sums.as_bytes() } else { &body };
            let _ = c.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", data.len()).as_bytes());
            if !head {
                for ch in data.chunks(64 * 1024) {
                    if c.write_all(ch).is_err() {
                        break;
                    }
                    thread::sleep(Duration::from_millis(20));
                }
            }
        }
    });
    (base, h)
}

#[test]
fn download_progress_checksum_and_cancel() {
    if !have("curl") {
        eprintln!("BỎ QUA: không có curl");
        return;
    }
    let d = tmp("dl");
    let body: Vec<u8> = (0..2_000_000u32).map(|i| (i % 251) as u8).collect();
    let sum = sha256_hex(&body);
    let (base, h) = serve(body.clone(), format!("{sum}  fake.zip\n"));
    let dest = d.join("f.bin");
    let mut calls = vec![];
    // qua chuyển hướng
    download(&format!("{base}/go/fake.zip"), &dest, &mut |a, b| calls.push((a, b)), &AtomicBool::new(false)).unwrap();
    assert_eq!(fs::metadata(&dest).unwrap().len(), body.len() as u64);
    assert_eq!(sha256_file(&dest).unwrap(), sum);
    let last = *calls.last().unwrap();
    assert_eq!(last.0, last.1, "lần báo cuối: đã tải = tổng");
    assert!(calls.iter().all(|&(a, _)| a <= body.len() as u64));
    assert_eq!(parse_checksum(&fetch_text(&format!("{base}/{SUMS_NAME}")).unwrap(), "fake.zip").unwrap(), sum);
    assert_eq!(remote_size(&format!("{base}/go/fake.zip")), body.len() as u64);
    // huỷ giữa chừng
    let cancel = std::sync::Arc::new(AtomicBool::new(false));
    let c2 = cancel.clone();
    let dest2 = d.join("g.bin");
    let r = download(&format!("{base}/x.zip"), &dest2, &mut |a, _| { if a > 100_000 { c2.store(true, Ordering::Relaxed); } }, &cancel);
    assert_eq!(r.unwrap_err(), "Đã huỷ");
    assert!(!dest2.exists(), "huỷ phải xoá file dở");
    drop(h);
    // địa chỉ không tồn tại → lỗi rõ ràng
    assert!(download("http://127.0.0.1:1/none.zip", &d.join("h.bin"), &mut |_, _| {}, &AtomicBool::new(false)).is_err());
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn install_end_to_end_with_fake_release() {
    if !have("curl") || !have("python3") || !(have("unzip") || Cmd::new("tar").arg("--version").output().map(|o| String::from_utf8_lossy(&o.stdout).contains("bsdtar")).unwrap_or(false)) {
        eprintln!("BỎ QUA: thiếu curl / python3 / unzip");
        return;
    }
    let Some(real) = find(Path::new("/nonexistent")) else { eprintln!("BỎ QUA: không có ffmpeg để đóng gói giả"); return };
    let d = tmp("inst");
    // zip giả có cấu trúc giống bản phát hành: <thư-mục>/bin/ffmpeg(.exe)
    let z = d.join("rel.zip");
    let py = format!("import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'w'); z.write(sys.argv[2],'ffmpeg-fake-build/bin/{EXE}'); z.writestr('ffmpeg-fake-build/LICENSE.txt','x'); z.close()");
    assert!(Cmd::new("python3").args(["-c", &py]).arg(&z).arg(&real.path).status().unwrap().success());
    let zbytes = fs::read(&z).unwrap();
    let (base, _h) = serve(zbytes.clone(), format!("{}  fake-win64.zip\n", sha256_hex(&zbytes)));
    let dir = d.join("app").join("ffmpeg");
    let mut stages = vec![];
    let info = install(&dir, &base, "fake-win64.zip", &mut |st, _, _| { if stages.last().map(|x: &String| x != st).unwrap_or(true) { stages.push(st.to_string()); } }, &AtomicBool::new(false)).unwrap();
    assert_eq!(stages, ["checksum", "download", "verify", "extract"]);
    assert!(info.managed && info.path == dir.join(EXE) && info.version.to_lowercase().contains("ffmpeg"));
    assert!(!dir.join("download.zip").exists() && !dir.join("_extract").exists(), "dọn file tạm");
    assert!(find(&dir).unwrap().managed, "find ưu tiên bản đã tải");
    // sai mã kiểm tra → từ chối, không cài
    let (base2, _h2) = serve(zbytes, format!("{}  fake-win64.zip\n", "0".repeat(64)));
    let dir2 = d.join("app2");
    let e = install(&dir2, &base2, "fake-win64.zip", &mut |_, _, _| {}, &AtomicBool::new(false)).unwrap_err();
    assert!(e.contains("SHA-256"), "{e}");
    assert!(!dir2.join(EXE).exists() && !dir2.join("download.zip").exists());
    let _ = fs::remove_dir_all(&d);
}
