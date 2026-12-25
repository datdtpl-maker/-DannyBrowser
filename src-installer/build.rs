fn main() {
    let mut res = tauri_winres::WindowsResource::new();
    res.set_icon("../src-tauri/icons/icon.ico");
    res.set("ProductName", "DannyBrowser Studio v2.0 Installer");
    res.set("FileDescription", "Cài đặt DannyBrowser Studio v2.0 (Native Rust)");
    res.set("LegalCopyright", "DannyBrowser Studio");
    let _ = res.compile();
}
