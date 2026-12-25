// Rust (Tauri v2, Windows 11) — Native Desktop Shell, Hidden Backend Supervisor & System Tray
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::thread;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const SERVER_ADDR: &str = "127.0.0.1:45454";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn is_server_listening() -> bool {
    let addr: SocketAddr = match SERVER_ADDR.parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(350)).is_ok()
}

fn resolve_app_root() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir.join("dist").join("server.js").exists() {
                return dir.to_path_buf();
            }
            if let Some(parent) = dir.parent() {
                if parent.join("dist").join("server.js").exists() {
                    return parent.to_path_buf();
                }
            }
        }
    }
    PathBuf::from(r"C:\DannyBrowser")
}

fn ensure_backend_running() {
    if is_server_listening() {
        return;
    }
    let root = resolve_app_root();
    let entry = root.join("dist").join("server.js");
    if !entry.exists() {
        return;
    }

    let node_candidates = [
        r"C:\Program Files\nodejs\node.exe",
        r"C:\Program Files (x86)\nodejs\node.exe",
        "node.exe",
    ];
    let node_bin = node_candidates
        .iter()
        .find(|p| **p == "node.exe" || PathBuf::from(p).exists())
        .copied()
        .unwrap_or("node.exe");

    let mut cmd = Command::new(node_bin);
    cmd.arg(&entry).current_dir(&root);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let _ = cmd.spawn();

    // Wait cleanly up to 7 seconds for HTTP server + SQLite + MCP to bind port 45454
    for _ in 0..28 {
        if is_server_listening() {
            break;
        }
        thread::sleep(Duration::from_millis(250));
    }
}

fn open_in_default_browser() {
    let mut cmd = Command::new("cmd.exe");
    cmd.args(["/C", "start", "", "http://127.0.0.1:45454"]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let _ = cmd.spawn();
}

fn main() {
    // Guarantee backend is alive hidden BEFORE WebView2 navigates to http://127.0.0.1:45454
    ensure_backend_running();

    tauri::Builder::default()
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Mở DannyBrowser Studio", true, None::<&str>)?;
            let web_item = MenuItem::with_id(app, "open_web", "Mở trên trình duyệt (45454)", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Thoát hoàn toàn", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &web_item, &quit_item])?;

            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))
                .expect("valid tray icon PNG");

            let _tray = TrayIconBuilder::with_id("main-tray")
                .icon(icon)
                .tooltip("DannyBrowser Studio v2.0 — Đang chạy ngầm (45454)")
                .menu(&menu)
                .on_menu_event(|app_handle, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "open_web" => open_in_default_browser(),
                    "quit" => {
                        app_handle.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app_handle = tray.app_handle();
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing window hides cleanly to System Tray so 30 profiles, MCP & Telegram Bot keep running 24/7
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("Failed to launch DannyBrowser Studio");
}
