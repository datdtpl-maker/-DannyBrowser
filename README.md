# DannyBrowser Studio

Native Windows **Rust (Tauri v2 + WebView2)** & **Node.js v24 (native `node:sqlite`)** Anti-Detect Browser Platform, Proxy Tunnel, Realtime Cookie Monitor, AI Workflow Studio, Telegram Controller, and MCP Server.

---

## Core Architecture

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Desktop Shell** | Rust + Tauri v2 + WebView2 | Native `.exe` (~19 MB RAM), system tray, hidden backend supervisor (`CREATE_NO_WINDOW`), standalone Windows Setup installer |
| **Control Plane** | Node.js v24 + TypeScript + `node:sqlite` | REST API (`127.0.0.1:45454`), SSE realtime event bus, unlimited profile/group/proxy/workflow storage |
| **Browser Engine** | Standalone Ungoogled-Chromium + Playwright CDP | Isolated `user-data-dir` per profile, native-masked fingerprint engine, auth-safe Google Sign-In isolation |
| **Network Layer** | Local Auth-Proxy Tunnel (`proxy-tunnel.ts`) | Zero-popup HTTP/HTTPS/SOCKS5 auth forwarding, XXProxy 90s auto-rotation, automatic direct-network fallback |
| **AI & Remote** | Streamable HTTP MCP (`/mcp`, 19 tools) + Telegram Bot | AI agent browser control, DeepSeek workflow generation, remote automation dashboard |

---

## Key Features

- **Unlimited Isolated Profiles & Groups** — Full group CRUD, bulk Gmail import (`email|pass|recovery|2fa`), deterministic per-profile fingerprints (`WebGL`, `Canvas`, `Audio`, `Screen`, `Timezone`, `Locale`, `WebRTC`, Desktop/Mobile).
- **Kernel & Fingerprint Auto-Updater** — Decoupled from system Google Chrome; checks online Ungoogled-Chromium releases (full 4-part semver), installs into versioned directories without file locks, and synchronizes `chromeMajor`, `User-Agent`, and `Sec-CH-UA` across all profiles automatically.
- **Zero-Browser Realtime Cookie Health Monitor** — Pure HTTPS session verification (~300 ms/profile, 0 Chrome windows), 5-second live CDP auto-save while open, and granular status classification (`Logged In`, `Need Login`, `Need Phone`, `Device Approval`, `Error / Dead` with exact reason badges).
- **1-Click Built-In Workflows & Scheduler** — Multi-thread Playwright Code + Visual Steps runner with configurable concurrency (`1–5` threads), batch limits, live SSE console, and interval scheduler.
- **Extensions Manager & 2FA / TOTP Vault** — Global or per-profile unpacked MV3 extension loading plus native RFC 6238 6-digit TOTP generator.
- **Non-Destructive Omnilogin Live-Link** — Migrates profiles, groups, proxies, and decrypted cookies (`HostOnly` & `SameSite` preserved) without overwriting live DannyBrowser sessions.
- **Liquid Glass UI (Dark / Light)** — Responsive workspace with exact scoped counters, portal floating action menus, live multi-screen monitor, and zero-reload theme toggle.

---

## Quick Start

### 1. Configure Environment
Copy `.env.example` to `.env` and populate your local keys (**never commit `.env` or `data/`**):
```env
DANNY_BROWSER_PORT=45454
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-chat
XXPROXY_API_KEY=
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_CHAT_ID=
```

### 2. Run Backend & Web UI (Node.js v24+)
```powershell
npm install
npm run build
npm start
```
Open `http://127.0.0.1:45454` (MCP endpoint: `http://127.0.0.1:45454/mcp`).

### 3. Build Native Windows Desktop App & Installer (Rust)
```powershell
cd src-tauri
cargo build --release
```

---

## Security & Repository Hygiene

- All runtime credentials, profiles, cookies, SQLite databases, local browser binaries, and exported account batches live strictly under gitignored paths (`.env`, `data/`, `browser/`, `tools/`, `logs/`).
- No API keys, tokens, proxy passwords, or personal account credentials are stored in source control.

