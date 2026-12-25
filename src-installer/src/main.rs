// Rust (Windows 11) — Standalone Native Setup Installer for DannyBrowser Studio v2.0
#![windows_subsystem = "windows"]

use std::fs;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const EMBEDDED_APP_EXE: &[u8] = include_bytes!("../../src-tauri/target/release/danny-browser-studio.exe");
const EMBEDDED_WEBVIEW2_DLL: &[u8] = include_bytes!("../../src-tauri/target/release/WebView2Loader.dll");
const EMBEDDED_ICON: &[u8] = include_bytes!("../../src-tauri/icons/icon.ico");

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: usize, text: *const u16, caption: *const u16, utype: u32) -> i32;
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, body: &str, flags: u32) {
    let t = to_wide(title);
    let b = to_wide(body);
    unsafe {
        MessageBoxW(0, b.as_ptr(), t.as_ptr(), flags);
    }
}

fn run_hidden(program: &str, args: &[&str], cwd: &Path) -> bool {
    Command::new(program)
        .args(args)
        .current_dir(cwd)
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn main() {
    let install_dir = Path::new(r"C:\DannyBrowser");
    if let Err(e) = fs::create_dir_all(install_dir) {
        msg_box("DannyBrowser Studio Setup", &format!("Không thể tạo thư mục C:\\DannyBrowser: {e}"), 0x10);
        return;
    }

    // 1. Write Native Rust Desktop App binary & icon
    let app_exe = install_dir.join("DannyBrowserStudio.exe");
    let icon_path = install_dir.join("icon.ico");
    // Stop running GUI wrapper before overwriting binary
    let _ = run_hidden("taskkill.exe", &["/F", "/IM", "DannyBrowserStudio.exe"], install_dir);
    if let Err(e) = fs::write(&app_exe, EMBEDDED_APP_EXE) {
        msg_box("DannyBrowser Studio Setup", &format!("Không thể ghi DannyBrowserStudio.exe: {e}"), 0x10);
        return;
    }
    let _ = fs::write(install_dir.join("WebView2Loader.dll"), EMBEDDED_WEBVIEW2_DLL);
    let _ = fs::write(&icon_path, EMBEDDED_ICON);

    // 2. Ensure Node.js dependencies & compiled backend exist
    if install_dir.join("package.json").exists() {
        if !install_dir.join("node_modules").exists() {
            let _ = run_hidden("cmd.exe", &["/C", "npm install --no-audit --no-fund"], install_dir);
        }
        if !install_dir.join("dist").join("server.js").exists() {
            let _ = run_hidden("cmd.exe", &["/C", "npm run build"], install_dir);
        }
    }

    // 3. Install idempotent hidden Startup launcher + Desktop & Start Menu shortcuts pointing to Native Rust EXE
    let ps_setup = r#"
$ErrorActionPreference = 'SilentlyContinue'
$ws = New-Object -ComObject WScript.Shell
$exe = 'C:\DannyBrowser\DannyBrowserStudio.exe'
$ico = 'C:\DannyBrowser\icon.ico'

$lnkDesktop = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\DannyBrowser Studio.lnk')
$lnkDesktop.TargetPath = $exe
$lnkDesktop.WorkingDirectory = 'C:\DannyBrowser'
$lnkDesktop.Description = 'DannyBrowser Studio v2.0 — Native Rust Anti-Detect Browser'
$lnkDesktop.IconLocation = $ico
$lnkDesktop.Save()

$lnkStart = $ws.CreateShortcut([Environment]::GetFolderPath('Programs') + '\DannyBrowser Studio.lnk')
$lnkStart.TargetPath = $exe
$lnkStart.WorkingDirectory = 'C:\DannyBrowser'
$lnkStart.Description = 'DannyBrowser Studio v2.0 — Native Rust Anti-Detect Browser'
$lnkStart.IconLocation = $ico
$lnkStart.Save()

$kaLines = @(
  'Set WshShell = CreateObject("WScript.Shell")'
  'Dim httpTest, alreadyUp'
  'alreadyUp = False'
  'On Error Resume Next'
  'Set httpTest = CreateObject("MSXML2.ServerXMLHTTP.6.0")'
  'httpTest.setTimeouts 800, 800, 800, 800'
  'httpTest.Open "GET", "http://127.0.0.1:45454/api/overview", False'
  'httpTest.Send'
  'If Err.Number = 0 And httpTest.Status = 200 Then alreadyUp = True'
  'On Error GoTo 0'
  'If Not alreadyUp Then'
  '  WshShell.CurrentDirectory = "C:\DannyBrowser"'
  '  WshShell.Run """C:\Program Files\nodejs\node.exe"" ""C:\DannyBrowser\dist\server.js""", 0, False'
  'End If'
)
$kaPath = 'C:\DannyBrowser\keepalive-server.vbs'
[System.IO.File]::WriteAllText($kaPath, ($kaLines -join "`r`n") + "`r`n", [System.Text.Encoding]::ASCII)
Copy-Item $kaPath "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\start-danny-browser-server.vbs" -Force
"#;
    let _ = run_hidden("powershell.exe", &["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_setup], install_dir);

    // 4. Launch Native Rust Desktop App immediately
    let _ = Command::new(&app_exe).current_dir(install_dir).spawn();

    msg_box(
        "Cài đặt thành công — DannyBrowser Studio v2.0",
        "Đã cài đặt thành công ứng dụng Native Rust DannyBrowser Studio v2.0!\n\n• Ứng dụng: C:\\DannyBrowser\\DannyBrowserStudio.exe\n• Shortcut: Desktop & Start Menu\n• Tự khởi động ngầm cùng Windows: Đã bật\n• Web UI & MCP: http://127.0.0.1:45454\n\nỨng dụng đang tự động mở ngay bây giờ.",
        0x40,
    );
}
