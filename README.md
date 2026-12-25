# DannyBrowser Studio v2.0

Native Windows **Rust (Tauri v2 + WebView2)** + **Node.js v24 (native `node:sqlite`)** Anti-Detect Browser, Proxy Tunnel, AI Workflow Studio, Telegram Controller & MCP Server.

## Key Capabilities
- **Unlimited Isolated Profiles** — No profile caps; deterministic anti-detect fingerprints (`WebGL`, `Canvas`, `Audio`, `ClientRects`, `WebRTC`, `Timezone`, `Locale`, `Geolocation`, Mobile/Desktop).
- **Standalone Anti-Detect Chromium Engine & Auto-Updater** — Decoupled from system Google Chrome; checks online Chromium releases, switches/installs local kernels, and synchronizes `chromeMajor`, `User-Agent`, and `Sec-CH-UA` across all profiles in one click.
- **Native Rust Desktop App & System Tray** — Lightweight Tauri v2 `.exe` + NSIS Windows installer (`DannyBrowser Studio_2.0.0_x64-setup.exe`), hidden backend supervisor (`CREATE_NO_WINDOW`), close-to-tray 24/7 operation.
- **Omnilogin 1:1 Migrator & Live-Link** — Non-destructive sync of profiles, groups, proxies, and decrypted cookies (`HostOnly` & `SameSite=-1` preserved) with optional interval auto-sync.
- **Auth-Proxy Tunnel & Auto-Rotate** — Local HTTP/HTTPS/SOCKS5 proxy tunnel (zero browser auth popups), live IP/country/latency checker, XXProxy 90s auto-rotate, and automatic direct-network fallback.
- **Extensions Manager & 2FA/TOTP Vault** — Global or per-profile unpacked extension loading (`manifest.json`) + RFC 6238 live 6-digit TOTP authenticator.
- **Live Multi-Screen Monitor & SEO Analytics** — Live JPEG preview grid of active profiles and session traffic metrics.
- **AI Workflow Studio + Telegram Bot + Native MCP Server** — DeepSeek AI Playwright/Visual workflow generator, multi-thread scheduler, Telegram remote menu, and Streamable HTTP MCP server at `http://127.0.0.1:45454/mcp` (19 tools).

## Quick Start (Development)
```powershell
npm install
npm run build
npm start
```

## Build Native Rust App (Windows)
```powershell
cd src-tauri
cargo build --release
```

## Configuration
Copy `.env.example` to `.env` and fill in your local keys (never commit `.env`):
```env
DANNY_BROWSER_PORT=45454
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-chat
XXPROXY_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_CHAT_ID=
```
