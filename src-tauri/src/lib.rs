//! Vỏ ứng dụng Windows của MinkProCut.
//! Dùng WebView2 có sẵn trong Windows 10/11 (không đóng gói Chromium riêng như Electron)
//! → bộ cài vài MB, RAM thấp, khởi động nhanh.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Seek, SeekFrom, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use tauri::ipc::{InvokeBody, Request};
use tauri::{Emitter, Manager, State};
use tauri_plugin_fs::FsExt;
use serde_json::{json, Value};

/// Các file đang được ghi theo luồng (video xuất ra ghi thẳng xuống ổ đĩa, không giữ trong RAM)
#[derive(Default)]
struct Sinks {
    next: AtomicU32,
    files: Mutex<HashMap<u32, (File, PathBuf)>>,
}

/// Mở file để ghi. Chỉ chấp nhận đường dẫn người dùng vừa chọn trong hộp thoại "Lưu".
#[tauri::command]
async fn sink_open(app: tauri::AppHandle, sinks: State<'_, Sinks>, path: String) -> Result<u32, String> {
    let p = PathBuf::from(&path);
    if !app.fs_scope().is_allowed(&p) {
        return Err("Không có quyền ghi vào đường dẫn này".into());
    }
    let f = File::create(&p).map_err(|e| format!("Không tạo được file: {e}"))?;
    let id = sinks.next.fetch_add(1, Ordering::Relaxed) + 1;
    sinks.files.lock().map_err(|e| e.to_string())?.insert(id, (f, p));
    Ok(id)
}

/// Ghi một khối nhị phân tại vị trí cho trước (header: x-sink, x-pos; body: dữ liệu thô)
#[tauri::command]
async fn sink_write(sinks: State<'_, Sinks>, request: Request<'_>) -> Result<(), String> {
    let header = |k: &str| -> Option<String> { request.headers().get(k).and_then(|v| v.to_str().ok()).map(str::to_owned) };
    let id: u32 = header("x-sink").and_then(|v| v.parse().ok()).ok_or("thiếu x-sink")?;
    let pos: u64 = header("x-pos").and_then(|v| v.parse().ok()).ok_or("thiếu x-pos")?;
    let InvokeBody::Raw(data) = request.body() else {
        return Err("cần dữ liệu nhị phân".into());
    };
    let mut files = sinks.files.lock().map_err(|e| e.to_string())?;
    let (f, _) = files.get_mut(&id).ok_or("file chưa được mở")?;
    f.seek(SeekFrom::Start(pos)).map_err(|e| e.to_string())?;
    f.write_all(data).map_err(|e| format!("Lỗi ghi file (ổ đĩa đầy?): {e}"))?;
    Ok(())
}

/// Đóng file; `remove = true` khi huỷ xuất để không để lại file hỏng
#[tauri::command]
async fn sink_close(sinks: State<'_, Sinks>, id: u32, remove: bool) -> Result<(), String> {
    let entry = sinks.files.lock().map_err(|e| e.to_string())?.remove(&id);
    if let Some((f, p)) = entry {
        if remove {
            drop(f);
            let _ = std::fs::remove_file(p);
        } else {
            f.sync_all().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// File .mink được mở bằng cách nhấp đúp (đối số dòng lệnh)
struct Startup(Mutex<Option<String>>);

fn mink_arg(args: &[String]) -> Option<String> {
    args.iter().skip(1).find(|a| a.to_lowercase().ends_with(".mink")).cloned()
}

#[tauri::command]
fn take_open_file(app: tauri::AppHandle, st: State<'_, Startup>) -> Option<String> {
    let p = st.0.lock().ok()?.take();
    if let Some(ref p) = p {
        let _ = app.fs_scope().allow_file(p);
    }
    p
}

/// Chỉ file .mink nằm trong phạm vi người dùng đã chọn (hộp thoại / nhấp đúp)
fn check_project(app: &tauri::AppHandle, path: &str) -> Result<(), String> {
    if !path.to_lowercase().ends_with(".mink") || !app.fs_scope().is_allowed(path) {
        return Err("Không có quyền đọc file này".into());
    }
    Ok(())
}

/// Đọc cả file dự án .mink (giữ cho tương thích; file lớn dùng project_size + read_project_range)
#[tauri::command]
async fn read_project(app: tauri::AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    check_project(&app, &path)?;
    let data = std::fs::read(&path).map_err(|e| format!("Không đọc được file: {e}"))?;
    Ok(tauri::ipc::Response::new(data))
}

/// Kích thước file dự án (byte)
#[tauri::command]
async fn project_size(app: tauri::AppHandle, path: String) -> Result<u64, String> {
    check_project(&app, &path)?;
    std::fs::metadata(&path).map(|m| m.len()).map_err(|e| format!("Không đọc được file: {e}"))
}

/// Đọc một khúc [offset, offset+len) của file dự án — mở file vài GB mà không phải nạp cả file vào RAM (tối đa 64 MB mỗi lần)
#[tauri::command]
async fn read_project_range(app: tauri::AppHandle, path: String, offset: u64, len: u64) -> Result<tauri::ipc::Response, String> {
    check_project(&app, &path)?;
    if len > 64 * 1024 * 1024 {
        return Err("Khúc đọc quá lớn".into());
    }
    let data = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        use std::io::Read;
        let mut f = File::open(&path).map_err(|e| format!("Không đọc được file: {e}"))?;
        f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
        let mut buf = Vec::with_capacity(len as usize);
        f.take(len).read_to_end(&mut buf).map_err(|e| e.to_string())?;
        Ok(buf)
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(data))
}


// ---------------------------------------------------------------- FFmpeg tải riêng (ProRes / DNxHD / 10-bit)
// Không đóng gói FFmpeg vào bộ cài: người dùng bấm "Tải FFmpeg" thì tải về thư mục dữ liệu của ứng dụng (kiểm tra SHA-256) và chạy như tiến trình riêng.
// Logic nằm trong crate `ffmpeg_core` (kiểm thử được độc lập); ở đây chỉ là lớp mỏng nối với giao diện.

/// Tác vụ FFmpeg đang chạy (tải hoặc chuyển mã) — chỉ một lúc, để nút Huỷ biết dừng cái nào
#[derive(Default)]
struct FfJob(Mutex<Option<Arc<AtomicBool>>>);

fn ff_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map(|d| d.join("ffmpeg")).map_err(|e| e.to_string())
}
fn tmp_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_cache_dir().map(|d| d.join("export-tmp")).map_err(|e| e.to_string())
}
fn info_json(i: &ffmpeg_core::Info) -> Value {
    json!({
        "found": true, "managed": i.managed, "path": i.path.display().to_string(), "version": i.version,
        "encoders": { "prores": i.encoders.prores, "dnxhd": i.encoders.dnxhd, "x264": i.encoders.x264, "x265": i.encoders.x265 },
    })
}
fn start_job(job: &State<'_, FfJob>) -> Result<Arc<AtomicBool>, String> {
    let mut g = job.0.lock().map_err(|e| e.to_string())?;
    if g.is_some() {
        return Err("Đang có một tác vụ FFmpeg khác chạy".into());
    }
    let c = Arc::new(AtomicBool::new(false));
    *g = Some(c.clone());
    Ok(c)
}

/// FFmpeg có sẵn chưa? (ưu tiên bản đã tải; không thì bản trong PATH)
#[tauri::command]
async fn ffmpeg_status(app: tauri::AppHandle) -> Result<Value, String> {
    let dir = ff_dir(&app)?;
    let r = tauri::async_runtime::spawn_blocking(move || ffmpeg_core::find(&dir)).await.map_err(|e| e.to_string())?;
    Ok(r.map(|i| info_json(&i)).unwrap_or_else(|| json!({ "found": false })))
}

/// Tải FFmpeg về (phát sự kiện "ffmpeg-install" { stage, done, total })
#[tauri::command]
async fn ffmpeg_install(app: tauri::AppHandle, job: State<'_, FfJob>) -> Result<Value, String> {
    let cancel = start_job(&job)?;
    let dir = ff_dir(&app)?;
    let a2 = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || {
        ffmpeg_core::install(&dir, ffmpeg_core::BASE_URL, ffmpeg_core::ZIP_NAME, &mut |stage, done, total| {
            let _ = a2.emit("ffmpeg-install", json!({ "stage": stage, "done": done, "total": total }));
        }, &cancel)
    })
    .await
    .map_err(|e| e.to_string());
    *job.0.lock().map_err(|e| e.to_string())? = None;
    r?.map(|i| info_json(&i))
}

/// Dừng tác vụ FFmpeg đang chạy (tải hoặc chuyển mã)
#[tauri::command]
fn ffmpeg_cancel(job: State<'_, FfJob>) {
    if let Some(c) = job.0.lock().ok().and_then(|g| g.clone()) {
        c.store(true, Ordering::Relaxed);
    }
}

/// Gỡ bản FFmpeg đã tải (không đụng tới bản của hệ thống)
#[tauri::command]
async fn ffmpeg_uninstall(app: tauri::AppHandle) -> Result<(), String> {
    let dir = ff_dir(&app)?;
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| format!("Không gỡ được: {e}"))?;
    }
    Ok(())
}

/// Tạo đường dẫn file tạm (cho video trung gian) và cho phép ghi vào đó
#[tauri::command]
fn temp_file(app: tauri::AppHandle, name: String) -> Result<String, String> {
    let dir = tmp_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // dọn file tạm cũ hơn 1 ngày (lần xuất trước bị đóng đột ngột)
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            if e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).map(|d| d.as_secs() > 86_400) == Some(true) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let clean: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' }).collect();
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let p = dir.join(format!("{stamp}-{clean}"));
    app.fs_scope().allow_file(&p).map_err(|e| e.to_string())?;
    Ok(p.display().to_string())
}

/// Xoá file tạm (chỉ trong thư mục tạm của ứng dụng)
#[tauri::command]
fn temp_remove(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let dir = tmp_dir(&app)?;
    let p = PathBuf::from(&path);
    if p.parent() != Some(dir.as_path()) {
        return Err("Chỉ xoá được file tạm của ứng dụng".into());
    }
    let _ = std::fs::remove_file(p);
    Ok(())
}

/// Chuyển mã `input` (file tạm) → `output` (đường dẫn người dùng vừa chọn khi Lưu) với tham số đã kiểm tra; phát "ffmpeg-progress" (0..1)
#[tauri::command]
async fn ffmpeg_transcode(app: tauri::AppHandle, job: State<'_, FfJob>, input: String, output: String, args: Vec<String>, duration: f64, matte: Option<String>) -> Result<(), String> {
    let (inp, out) = (PathBuf::from(&input), PathBuf::from(&output));
    let matte = matte.map(PathBuf::from);
    let tmp = tmp_dir(&app)?;
    if inp.parent() != Some(tmp.as_path()) || matte.as_ref().is_some_and(|m| m.parent() != Some(tmp.as_path())) {
        return Err("Đầu vào (và ma trận alpha) phải là file tạm do ứng dụng tạo".into());
    }
    if !app.fs_scope().is_allowed(&out) {
        return Err("Không có quyền ghi vào đường dẫn này".into());
    }
    let ext = out.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if !["mov", "mp4", "mxf", "mkv"].contains(&ext.as_str()) {
        return Err("Đuôi file đầu ra không hợp lệ".into());
    }
    let dir = ff_dir(&app)?;
    let cancel = start_job(&job)?;
    let a2 = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || {
        let info = ffmpeg_core::find(&dir).ok_or("Chưa có FFmpeg — hãy bấm “Tải FFmpeg” trước")?;
        ffmpeg_core::transcode_matte(&info.path, &inp, matte.as_deref(), &out, &args, duration, &mut |p| { let _ = a2.emit("ffmpeg-progress", p); }, &cancel)
    })
    .await
    .map_err(|e| e.to_string());
    *job.0.lock().map_err(|e| e.to_string())? = None;
    r?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // chỉ chạy một phiên bản: mở lần hai sẽ đưa cửa sổ cũ lên trước
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(p) = mink_arg(&args) {
                let _ = app.fs_scope().allow_file(&p);
                let _ = app.emit("open-file", p);
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Sinks::default())
        .manage(FfJob::default())
        .manage(Startup(Mutex::new(mink_arg(&std::env::args().collect::<Vec<_>>()))))
        .invoke_handler(tauri::generate_handler![sink_open, sink_write, sink_close, take_open_file, read_project, project_size, read_project_range, ffmpeg_status, ffmpeg_install, ffmpeg_cancel, ffmpeg_uninstall, temp_file, temp_remove, ffmpeg_transcode])
        .run(tauri::generate_context!())
        .expect("không khởi động được MinkProCut");
}
