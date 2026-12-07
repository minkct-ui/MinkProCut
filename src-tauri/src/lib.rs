//! Vỏ ứng dụng Windows của MinkProCut.
//! Dùng WebView2 có sẵn trong Windows 10/11 (không đóng gói Chromium riêng như Electron)
//! → bộ cài vài MB, RAM thấp, khởi động nhanh.

use std::collections::HashMap;
use std::fs::File;
use std::io::{Seek, SeekFrom, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::ipc::{InvokeBody, Request};
use tauri::{Emitter, Manager, State};
use tauri_plugin_fs::FsExt;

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

/// Đọc file dự án .mink (trả về nhị phân thô, không qua JSON)
#[tauri::command]
async fn read_project(app: tauri::AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    if !path.to_lowercase().ends_with(".mink") || !app.fs_scope().is_allowed(&path) {
        return Err("Không có quyền đọc file này".into());
    }
    let data = std::fs::read(&path).map_err(|e| format!("Không đọc được file: {e}"))?;
    Ok(tauri::ipc::Response::new(data))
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
        .manage(Startup(Mutex::new(mink_arg(&std::env::args().collect::<Vec<_>>()))))
        .invoke_handler(tauri::generate_handler![sink_open, sink_write, sink_close, take_open_file, read_project])
        .run(tauri::generate_context!())
        .expect("không khởi động được MinkProCut");
}
