use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_window_state::StateFlags;

#[cfg(target_os = "windows")]
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GWL_STYLE, GetWindowLongPtrW, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
    SWP_NOSIZE, SWP_NOZORDER, SetMenu, SetWindowLongPtrW, SetWindowPos, WS_CAPTION,
    WS_EX_CLIENTEDGE, WS_EX_DLGMODALFRAME, WS_EX_WINDOWEDGE, WS_MAXIMIZEBOX, WS_MINIMIZEBOX,
    WS_SYSMENU,
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DocumentPayload {
    path: String,
    content: String,
    has_bom: bool,
    line_ending: String,
    modified_ms: u64,
    size: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct FileMetadata {
    exists: bool,
    modified_ms: Option<u64>,
    size: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveResult {
    status: String,
    modified_ms: Option<u64>,
    size: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecoveryRecord {
    path: Option<String>,
    content: String,
    line_ending: String,
    has_bom: bool,
    saved_modified_ms: Option<u64>,
    saved_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    theme: String,
    split_ratio: f64,
    sync_scroll: bool,
    recent_files: Vec<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            split_ratio: 0.5,
            sync_scroll: true,
            recent_files: Vec::new(),
        }
    }
}

fn modified_ms(metadata: &fs::Metadata) -> u64 {
    metadata
        .modified()
        .unwrap_or(UNIX_EPOCH)
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn normalize_to_lf(content: &str) -> String {
    content.replace("\r\n", "\n").replace('\r', "\n")
}

fn detect_line_ending(content: &str) -> &'static str {
    if content.contains("\r\n") {
        "CRLF"
    } else {
        "LF"
    }
}

fn app_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join(name))
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let data = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    atomic_write(path, &data).map_err(|error| error.to_string())
}

fn atomic_write(path: &Path, data: &[u8]) -> io::Result<()> {
    let parent = path
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "目标路径缺少父目录"))?;
    fs::create_dir_all(parent)?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("document");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temporary = parent.join(format!(
        ".{file_name}.md-editor-{}-{nonce}.tmp",
        std::process::id()
    ));

    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&temporary)?;
    file.write_all(data)?;
    file.sync_all()?;
    drop(file);

    if let Err(error) = replace_file(&temporary, path) {
        let _ = fs::remove_file(&temporary);
        return Err(error);
    }
    Ok(())
}

#[cfg(windows)]
fn replace_file(source: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH, MoveFileExW,
    };

    let source_wide: Vec<u16> = source.as_os_str().encode_wide().chain(Some(0)).collect();
    let target_wide: Vec<u16> = target.as_os_str().encode_wide().chain(Some(0)).collect();
    let result = unsafe {
        MoveFileExW(
            source_wide.as_ptr(),
            target_wide.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if result == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn replace_file(source: &Path, target: &Path) -> io::Result<()> {
    fs::rename(source, target)
}

#[tauri::command]
fn read_document(path: String) -> Result<DocumentPayload, String> {
    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    let has_bom = bytes.starts_with(&[0xEF, 0xBB, 0xBF]);
    let text_bytes = if has_bom { &bytes[3..] } else { &bytes[..] };
    let raw = String::from_utf8(text_bytes.to_vec())
        .map_err(|_| "仅支持 UTF-8 编码的 Markdown 文件".to_string())?;
    let metadata = fs::metadata(&path).map_err(|error| error.to_string())?;

    Ok(DocumentPayload {
        path,
        line_ending: detect_line_ending(&raw).into(),
        content: normalize_to_lf(&raw),
        has_bom,
        modified_ms: modified_ms(&metadata),
        size: metadata.len(),
    })
}

#[tauri::command]
fn save_document(
    path: String,
    content: String,
    line_ending: String,
    has_bom: bool,
    expected_modified_ms: Option<u64>,
    force: bool,
) -> Result<SaveResult, String> {
    let target = PathBuf::from(&path);
    if target.exists() && !force {
        let metadata = fs::metadata(&target).map_err(|error| error.to_string())?;
        let current_modified = modified_ms(&metadata);
        if expected_modified_ms.is_some_and(|expected| expected != current_modified) {
            return Ok(SaveResult {
                status: "conflict".into(),
                modified_ms: Some(current_modified),
                size: Some(metadata.len()),
            });
        }
    }

    let normalized = normalize_to_lf(&content);
    let disk_text = if line_ending == "CRLF" {
        normalized.replace('\n', "\r\n")
    } else {
        normalized
    };
    let mut bytes = Vec::with_capacity(disk_text.len() + 3);
    if has_bom {
        bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    }
    bytes.extend_from_slice(disk_text.as_bytes());
    atomic_write(&target, &bytes).map_err(|error| error.to_string())?;
    let metadata = fs::metadata(&target).map_err(|error| error.to_string())?;

    Ok(SaveResult {
        status: "saved".into(),
        modified_ms: Some(modified_ms(&metadata)),
        size: Some(metadata.len()),
    })
}

#[tauri::command]
fn file_metadata(path: String) -> Result<FileMetadata, String> {
    let target = PathBuf::from(path);
    if !target.exists() {
        return Ok(FileMetadata {
            exists: false,
            modified_ms: None,
            size: None,
        });
    }
    let metadata = fs::metadata(target).map_err(|error| error.to_string())?;
    Ok(FileMetadata {
        exists: true,
        modified_ms: Some(modified_ms(&metadata)),
        size: Some(metadata.len()),
    })
}

#[tauri::command]
fn load_settings(app: AppHandle) -> Result<AppSettings, String> {
    let path = app_file(&app, "settings.json")?;
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    let data = fs::read(path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&data).or_else(|_| Ok(AppSettings::default()))
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    let path = app_file(&app, "settings.json")?;
    write_json(&path, &settings)
}

#[tauri::command]
fn save_recovery(app: AppHandle, record: RecoveryRecord) -> Result<(), String> {
    let path = app_file(&app, "recovery.json")?;
    write_json(&path, &record)
}

#[tauri::command]
fn load_recovery(app: AppHandle) -> Result<Option<RecoveryRecord>, String> {
    let path = app_file(&app, "recovery.json")?;
    if !path.exists() {
        return Ok(None);
    }
    let data = fs::read(path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&data)
        .map(Some)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn discard_recovery(app: AppHandle) -> Result<(), String> {
    let path = app_file(&app, "recovery.json")?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn resolve_relative_path(document_path: String, target: String) -> Result<String, String> {
    let document = PathBuf::from(document_path);
    let parent = document.parent().ok_or("当前文档没有有效目录")?;
    let clean_target = target.split('#').next().unwrap_or(&target);
    let resolved = parent.join(clean_target);
    Ok(resolved.to_string_lossy().into_owned())
}

#[tauri::command]
fn read_local_image(document_path: String, source: String) -> Result<String, String> {
    let document = PathBuf::from(document_path);
    let parent = document.parent().ok_or("当前文档没有有效目录")?;
    let root = parent.canonicalize().map_err(|error| error.to_string())?;
    let candidate = parent
        .join(source.split('#').next().unwrap_or(&source))
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !candidate.starts_with(&root) {
        return Err("图片路径超出当前文档目录".into());
    }
    let metadata = fs::metadata(&candidate).map_err(|error| error.to_string())?;
    if metadata.len() > 10 * 1024 * 1024 {
        return Err("图片超过 10 MB 限制".into());
    }
    let extension = candidate
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        _ => return Err("不支持的本地图片格式".into()),
    };
    let bytes = fs::read(candidate).map_err(|error| error.to_string())?;
    Ok(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

#[tauri::command]
fn startup_file() -> Option<String> {
    std::env::args().skip(1).find(|argument| {
        let lower = argument.to_ascii_lowercase();
        lower.ends_with(".md") || lower.ends_with(".markdown")
    })
}

#[tauri::command]
fn exit_application(app: AppHandle) {
    app.exit(0);
}

#[cfg(target_os = "windows")]
fn remove_native_window_chrome(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let hwnd = window.hwnd()?.0;
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let chrome = WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX;
        SetWindowLongPtrW(hwnd, GWL_STYLE, style & !(chrome as isize));

        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let edge = WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_DLGMODALFRAME;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style & !(edge as isize));

        SetMenu(hwnd, std::ptr::null_mut());
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_state_flags =
        StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED | StateFlags::FULLSCREEN;

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags)
                .build(),
        )
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                remove_native_window_chrome(&window)?;

                #[cfg(not(target_os = "windows"))]
                window.set_decorations(false)?;
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished)
                && let Some(window) = webview.app_handle().get_webview_window(webview.label())
            {
                #[cfg(target_os = "windows")]
                {
                    let _ = remove_native_window_chrome(&window);
                    let _ = window.show();
                    let _ = remove_native_window_chrome(&window);
                }

                #[cfg(not(target_os = "windows"))]
                {
                    let _ = window.set_decorations(false);
                    let _ = window.show();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            read_document,
            save_document,
            file_metadata,
            load_settings,
            save_settings,
            save_recovery,
            load_recovery,
            discard_recovery,
            resolve_relative_path,
            read_local_image,
            startup_file,
            exit_application,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MD Editor");
}

#[cfg(test)]
mod tests {
    use super::{detect_line_ending, normalize_to_lf};

    #[test]
    fn detects_windows_line_endings() {
        assert_eq!(detect_line_ending("a\r\nb\r\n"), "CRLF");
        assert_eq!(detect_line_ending("a\nb\n"), "LF");
    }

    #[test]
    fn normalizes_mixed_line_endings() {
        assert_eq!(normalize_to_lf("a\r\nb\rc\n"), "a\nb\nc\n");
    }
}
