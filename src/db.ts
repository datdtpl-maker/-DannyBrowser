// TypeScript (Node.js v24 ESM, Windows) — Native SQLite storage for DannyBrowser Studio (Unlimited Profiles)

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { generateFingerprint, type FingerprintConfig, type OsType } from './fingerprint.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = resolve(__dirname, '..');
export const DATA_DIR = join(APP_ROOT, 'data');
export const PROFILES_DATA_DIR = join(DATA_DIR, 'profiles');
export const DB_PATH = join(DATA_DIR, 'danny-browser.sqlite');

export type GroupRow = {
  id: number;
  name: string;
  color: string;
  description: string;
  created_at: string;
};

export type ProxyRow = {
  id: number;
  name: string;
  protocol: 'http' | 'https' | 'socks5';
  host: string;
  port: number;
  username: string;
  password: string;
  change_ip_url: string;
  status: 'unknown' | 'alive' | 'dead';
  last_ip: string;
  country: string;
  latency_ms: number;
  last_checked_at: string;
  created_at: string;
};

export type ProfileRow = {
  id: number;
  name: string;
  group_id: number | null;
  proxy_id: number | null;
  os: OsType;
  notes: string;
  tags: string;
  startup_url: string;
  fingerprint_json: string;
  cookies_json: string;
  status: 'stopped' | 'running';
  last_opened_at: string;
  created_at: string;
};

export type WorkflowRow = {
  id: number;
  name: string;
  description: string;
  mode: 'code' | 'steps';
  code: string;
  steps_json: string;
  category: string;
  created_at: string;
  updated_at: string;
};

export type WorkflowRunRow = {
  id: number;
  workflow_id: number | null;
  workflow_name: string;
  profile_id: number;
  profile_name: string;
  status: 'running' | 'success' | 'failed' | 'stopped';
  logs: string;
  result_json: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
};

export type ScheduleRow = {
  id: number;
  name: string;
  workflow_id: number;
  profile_ids_json: string;
  interval_minutes: number;
  threads: number;
  enabled: number;
  last_run_at: string;
  next_run_at: string;
  created_at: string;
};

let dbInstance: DatabaseSync | null = null;

function detectDefaultChromePath(): string {
  const candidates = [
    process.env.CHROME_PATH || '',
    join(APP_ROOT, 'browser', 'chromium-141', 'Chrome-bin', 'chrome.exe'),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return join(APP_ROOT, 'browser', 'chromium-141', 'Chrome-bin', 'chrome.exe');
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(PROFILES_DATA_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#2563eb',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proxies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT '',
      protocol TEXT NOT NULL DEFAULT 'http',
      host TEXT NOT NULL,
      port INTEGER NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      password TEXT NOT NULL DEFAULT '',
      change_ip_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unknown',
      last_ip TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
      proxy_id INTEGER REFERENCES proxies(id) ON DELETE SET NULL,
      os TEXT NOT NULL DEFAULT 'windows',
      notes TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      startup_url TEXT NOT NULL DEFAULT 'https://browserleaks.com/ip',
      fingerprint_json TEXT NOT NULL,
      cookies_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'stopped',
      last_opened_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'code',
      code TEXT NOT NULL DEFAULT '',
      steps_json TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL DEFAULT 'General',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_id INTEGER,
      workflow_name TEXT NOT NULL DEFAULT '',
      profile_id INTEGER NOT NULL,
      profile_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'running',
      logs TEXT NOT NULL DEFAULT '',
      result_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      workflow_id INTEGER NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
      profile_ids_json TEXT NOT NULL DEFAULT '[]',
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      threads INTEGER NOT NULL DEFAULT 3,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT NOT NULL DEFAULT '',
      next_run_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0.0',
      description TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      scope TEXT NOT NULL DEFAULT 'all',
      profile_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS totp_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      issuer TEXT NOT NULL DEFAULT '',
      account TEXT NOT NULL DEFAULT '',
      secret TEXT NOT NULL,
      profile_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Non-destructive column migrations for existing DBs
  for (const colSql of [
    `ALTER TABLE profiles ADD COLUMN totp_secret TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE profiles ADD COLUMN login_status TEXT NOT NULL DEFAULT 'unknown'`,
    `ALTER TABLE profiles ADD COLUMN login_error_note TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE profiles ADD COLUMN login_checked_at TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE profiles ADD COLUMN account_email TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE profiles ADD COLUMN account_password TEXT NOT NULL DEFAULT ''`,
  ]) {
    try {
      db.exec(colSql);
    } catch {}
  }

  // Reset any stale 'running' statuses on clean boot
  db.prepare(`UPDATE profiles SET status = 'stopped'`).run();

  // Seed default settings if absent
  const seedSetting = (key: string, value: string) => {
    db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`).run(key, value);
  };
  const bundledBrowser = join(APP_ROOT, 'browser', 'chromium-141', 'Chrome-bin', 'chrome.exe');
  seedSetting('chrome_path', detectDefaultChromePath());
  if (existsSync(bundledBrowser)) {
    const curPathRow = db.prepare(`SELECT value FROM settings WHERE key = 'chrome_path'`).get() as { value?: string } | undefined;
    const curPath = String(curPathRow?.value || '');
    if (
      !curPath ||
      !existsSync(curPath) ||
      /Google\\Chrome\\Application\\chrome\.exe$/i.test(curPath) ||
      /pw-chromium/i.test(curPath) ||
      /browser\\Chrome-bin\\chrome\.exe$/i.test(curPath)
    ) {
      db.prepare(`UPDATE settings SET value = ? WHERE key = 'chrome_path'`).run(bundledBrowser);
    }
  }
  seedSetting('window_mode', 'tile'); // 'tile' | 'normal' | 'hidden'
  seedSetting('deepseek_api_key', process.env.DEEPSEEK_API_KEY || '');
  seedSetting('deepseek_model', process.env.DEEPSEEK_MODEL || 'deepseek-chat');
  seedSetting('default_startup_url', 'https://whoer.net/');

  // Seed default group & starter workflows on first boot
  const grpCount = (db.prepare(`SELECT COUNT(*) AS c FROM groups`).get() as { c: number }).c;
  if (grpCount === 0) {
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO groups (name, color, description, created_at) VALUES (?, ?, ?, ?)`).run(
      'Mặc định',
      '#2563eb',
      'Nhóm profile chính',
      now,
    );
    db.prepare(`INSERT INTO groups (name, color, description, created_at) VALUES (?, ?, ?, ?)`).run(
      'SEO & Automation',
      '#059669',
      'Nhóm chạy workflow tự động hóa & SEO',
      now,
    );
  }

  const wfCount = (db.prepare(`SELECT COUNT(*) AS c FROM workflows`).get() as { c: number }).c;
  if (wfCount === 0) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO workflows (name, description, mode, code, steps_json, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'Kiểm tra Vân tay & IP (Fingerprint Audit)',
      'Mở trang kiểm tra IP, WebGL, User-Agent, Webdriver và xuất báo cáo JSON tức thì.',
      'code',
      `// Biến có sẵn: page (Playwright), profile, params, log(), sleep()
log('Bắt đầu kiểm tra vân tay trình duyệt cho profile: ' + profile.name);
await page.goto('https://httpbin.org/headers', { waitUntil: 'domcontentloaded', timeout: 30000 });
const headersText = await page.textContent('body');

const fpCheck = await page.evaluate(() => ({
  webdriver: navigator.webdriver,
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  languages: navigator.languages,
  hardwareConcurrency: navigator.hardwareConcurrency,
  deviceMemory: navigator.deviceMemory,
  screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio },
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  webgl: (() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? { vendor: gl.getParameter(ext.UNMASKED_VENDOR_WEBGL), renderer: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) } : null;
    } catch { return null; }
  })()
}));

log('Fingerprint verified: webdriver=' + fpCheck.webdriver + ' | tz=' + fpCheck.timezone + ' | GPU=' + (fpCheck.webgl?.renderer || 'n/a'));
return { ok: true, profile: profile.name, fingerprint: fpCheck, headersPreview: (headersText || '').slice(0, 300) };`,
      '[]',
      'Diagnostics',
      now,
      now,
    );

    db.prepare(
      `INSERT INTO workflows (name, description, mode, code, steps_json, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'Nuôi Profile Tự Nhiên (Đọc báo + Tìm Google)',
      'Kịch bản visual step không cần code: mở Google, tìm tin tức, cuộn đọc tự nhiên.',
      'steps',
      '',
      JSON.stringify(
        [
          { type: 'goto', url: 'https://vnexpress.net/', waitUntil: 'domcontentloaded' },
          { type: 'wait', ms: 3000 },
          { type: 'scroll', y: 650, steps: 4 },
          { type: 'wait', ms: 4000 },
          { type: 'scroll', y: 900, steps: 5 },
          { type: 'extract_title' },
        ],
        null,
        2,
      ),
      'Warmup',
      now,
      now,
    );
  }

  // Ensure built-in "Auto Login Gmail" workflow exists and stays updated on both fresh and upgraded DBs
  {
    const now = new Date().toISOString();
    const wfName = 'Auto Login Gmail (Email + Pass + Recovery + 2FA)';
    const wfDesc =
      'Tự động đăng nhập Gmail cho các profile đã nhập sẵn Email/Pass/Recovery/2FA; tự lưu cookies và dừng an toàn nếu gặp CAPTCHA hoặc xác minh SĐT.';
    const autoLoginCode = `// Built-in Workflow: Auto Login Gmail v2 (Email + Pass + Recovery Email + 2FA TOTP, EN/VI)
const email = (profile.account_email || '').trim();
const password = (profile.account_password || '').trim();
const totpSecret = (profile.totp_secret || '').trim();
const recMatch = String(profile.notes || '').match(/Recovery:\\s*([^\\s|,;]+@[^\\s|,;]+)/i);
const recoveryEmail = recMatch ? recMatch[1].trim() : '';

if (!email || !password) {
  throw new Error('Profile chưa có đủ Email / Mật khẩu trong DB');
}

log('Kiểm tra phiên hiện tại trên Google cho ' + email + '...');
await page.goto('https://www.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
await sleep(1800);
const alreadyIn = await page.evaluate(() => Boolean(document.querySelector('a[href*="SignOutOptions"]'))).catch(() => false);
if (alreadyIn) {
  log('✅ Tài khoản đã đăng nhập sẵn — bỏ qua');
  return { ok: true, skipped: true, email };
}

for (let attempt = 0; attempt < 2; attempt++) {
  try {
    await page.goto('https://accounts.google.com/ServiceLogin?hl=en', { waitUntil: 'domcontentloaded', timeout: 30000 });
    break;
  } catch (navErr) {
    if (attempt === 1) throw navErr;
    log('Proxy đang đổi IP, thử tải lại trang đăng nhập...');
    await sleep(3000);
  }
}
await sleep(2200);

// Strictly check ONLY VISIBLE CAPTCHA challenges (never hidden Google DOM placeholders like hidden input[name="ca"]!)
const hasVisibleCaptcha = async () => {
  return await page.evaluate(() => {
    const isVis = (el) => {
      if (!el) return false;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 30 && r.height > 16;
    };
    const capImg = document.querySelector('#captchaimg');
    if (isVis(capImg)) return true;
    const capInput = document.querySelector('input[name="ca"]:not([type="hidden"])');
    if (isVis(capInput)) return true;
    const bframes = document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"], iframe[src*="recaptcha/enterprise/bframe"]');
    for (const f of bframes) {
      const r = f.getBoundingClientRect();
      if (r.width > 120 && r.height > 120 && isVis(f)) return true;
    }
    const txt = (document.body?.innerText || '').toLowerCase();
    return (
      txt.includes('type the text you hear or see') ||
      txt.includes('nhập văn bản bạn nghe hoặc thấy') ||
      txt.includes('verify you are human') ||
      txt.includes('prove you’re not a robot')
    );
  }).catch(() => false);
};

// Step 1: Enter email (or click saved Account Chooser tile)
const emailBox = page.locator('#identifierId, input[type="email"]').first();
if (await emailBox.isVisible({ timeout: 10000 }).catch(() => false)) {
  log('Nhập Email: ' + email);
  await emailBox.click();
  await emailBox.fill('');
  await emailBox.type(email, { delay: 25 });
  await sleep(350);
  const nextBtn = page.locator('#identifierNext button, button:has-text("Next"), button:has-text("Tiếp theo")').first();
  if (await nextBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await nextBtn.click();
  } else {
    await page.keyboard.press('Enter');
  }
} else {
  const tile = page.locator('[data-identifier="' + email + '"]').first();
  if (await tile.isVisible({ timeout: 3000 }).catch(() => false)) {
    log('Chọn tài khoản có sẵn: ' + email);
    await tile.click();
  }
}

// Wait for Password box (up to 14s through proxy), while watching for Passkey-first, real errors & visible CAPTCHA
const passBox = page.locator('input[type="password"], input[name="Passwd"]').first();
let passVisible = false;
let triedPassFallback = false;
for (let w = 0; w < 14; w++) {
  if (await passBox.isVisible().catch(() => false)) {
    passVisible = true;
    break;
  }
  const curUrl = page.url();
  if (curUrl.includes('/challenge/recaptcha') || (await hasVisibleCaptcha())) {
    log('⏸️ Gặp CAPTCHA — giữ nguyên cửa sổ Chrome để Danny tự tick tay (đã điền sẵn email; sau khi login app tự lưu cookies sau 5s)');
    return { ok: false, keepOpen: true, captchaHandOff: true, email, reason: 'Gặp CAPTCHA — giữ nguyên cửa sổ để Danny tự tick tay' };
  }
  if (curUrl.includes('/challenge/pk') || curUrl.includes('/challenge/sk')) {
    if (!triedPassFallback) {
      const tryOther = page.locator('button:has-text("Try another way"), button:has-text("Thử cách khác"), a:has-text("Try another way"), a:has-text("Thử cách khác")').first();
      if (await tryOther.isVisible({ timeout: 1200 }).catch(() => false)) {
        triedPassFallback = true;
        log('Gặp Passkey — thử chuyển sang nhập mật khẩu...');
        await tryOther.click().catch(() => {});
        await sleep(2200);
        const pwdOpt = page.locator('div[role="link"]:has-text("Enter your password"), li:has-text("Enter your password"), div[role="link"]:has-text("Nhập mật khẩu"), li:has-text("Nhập mật khẩu")').first();
        if (await pwdOpt.isVisible({ timeout: 1800 }).catch(() => false)) {
          await pwdOpt.click().catch(() => {});
          await sleep(2200);
          continue;
        }
      }
    }
    if (profile.markStatus) profile.markStatus('dead_account', 'Yêu cầu Passkey');
    throw new Error('Lỗi Passkey: Tài khoản yêu cầu Passkey / Security Key (' + curUrl.split('?')[0].split('/').slice(-2).join('/') + ')');
  }
  if (curUrl.includes('/signin/rejected')) {
    throw new Error('Google từ chối trình duyệt/IP (signin/rejected)');
  }
  const bodyTxt = await page.evaluate(() => (document.body?.innerText || '').toLowerCase()).catch(() => '');
  if (
    bodyTxt.includes("couldn't find this account") ||
    bodyTxt.includes("couldn't find your google account") ||
    bodyTxt.includes('không tìm thấy tài khoản này') ||
    bodyTxt.includes('không tìm thấy tài khoản google') ||
    bodyTxt.includes('was deleted') ||
    bodyTxt.includes('đã bị xóa')
  ) {
    if (profile.markStatus) profile.markStatus('dead_account', 'Không tồn tại / Khóa');
    throw new Error('Tài khoản không tồn tại hoặc đã bị xóa');
  }
  await sleep(1000);
}
if (!passVisible) {
  throw new Error('Không thấy ô nhập mật khẩu (' + page.url().slice(0, 85) + ')');
}

// Step 2: Enter password
log('Nhập mật khẩu...');
await passBox.click();
await passBox.fill('');
await passBox.type(password, { delay: 25 });
await sleep(400);
const passNext = page.locator('#passwordNext button, button:has-text("Next"), button:has-text("Tiếp theo")').first();
if (await passNext.isVisible({ timeout: 2000 }).catch(() => false)) {
  await passNext.click();
} else {
  await page.keyboard.press('Enter');
}
await sleep(3500);

// Step 3: Handle up to 8 post-password transitions (2FA TOTP, Try another way -> Recovery Email confirm, EN/VI prompts)
let triedAnotherWay = false;
for (let step = 0; step < 8; step++) {
  const curUrl = page.url();
  const txt = await page.evaluate(() => (document.body?.innerText || '').toLowerCase()).catch(() => '');

  if (
    txt.includes('wrong password') ||
    txt.includes('mật khẩu không chính xác') ||
    txt.includes('try again or click forgot password')
  ) {
    if (profile.markStatus) profile.markStatus('dead_account', 'Sai mật khẩu');
    throw new Error('Sai mật khẩu Google');
  }
  if (
    txt.includes('your account has been disabled') ||
    txt.includes('tài khoản của bạn đã bị vô hiệu hóa') ||
    curUrl.includes('disabled/explanation')
  ) {
    if (profile.markStatus) profile.markStatus('dead_account', 'Không tồn tại / Khóa');
    throw new Error('Tài khoản đã bị vô hiệu hóa (Disabled)');
  }
  if (curUrl.includes('challenge/pk') || curUrl.includes('challenge/sk')) {
    if (!triedAnotherWay && recoveryEmail) {
      const tryOtherBtn = page.locator('button:has-text("Try another way"), button:has-text("Thử cách khác"), a:has-text("Try another way"), a:has-text("Thử cách khác")').first();
      if (await tryOtherBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        triedAnotherWay = true;
        await tryOtherBtn.click();
        await sleep(3000);
        continue;
      }
    }
    if (profile.markStatus) profile.markStatus('dead_account', 'Yêu cầu Passkey');
    throw new Error('Lỗi Passkey: Tài khoản yêu cầu Passkey / Security Key');
  }
  if (curUrl.includes('/challenge/recaptcha') || (await hasVisibleCaptcha())) {
    log('⏸️ Gặp CAPTCHA sau bước mật khẩu — giữ nguyên cửa sổ Chrome để Danny tự tick tay');
    return { ok: false, keepOpen: true, captchaHandOff: true, email, reason: 'Gặp CAPTCHA — giữ nguyên cửa sổ để Danny tự tick tay' };
  }
  if (/^https:\\/\\/(myaccount\\.google\\.com|www\\.google\\.com|mail\\.google\\.com)/i.test(curUrl)) {
    log('Đã vào trang chính Google: ' + curUrl.slice(0, 65));
    break;
  }

  // 2FA Authenticator TOTP
  const totpInput = page.locator('#totpPin, input[name="totpPin"]').first();
  if (await totpInput.isVisible({ timeout: 1000 }).catch(() => false)) {
    if (!totpSecret) throw new Error('Tài khoản yêu cầu 2FA TOTP nhưng profile chưa có mã secret');
    const otp = profile.getTotp(totpSecret);
    if (!otp.valid) throw new Error('Mã 2FA secret không hợp lệ');
    log('Nhập mã 2FA TOTP cho ' + email + '...');
    await totpInput.fill(otp.code);
    const tNext = page.locator('#totpNext button, button:has-text("Next"), button:has-text("Tiếp theo")').first();
    if (await tNext.isVisible({ timeout: 1500 }).catch(() => false)) await tNext.click();
    else await page.keyboard.press('Enter');
    await sleep(3800);
    continue;
  }

  // Challenge selection -> click "Confirm your recovery email" (EN/VI) if available, otherwise accurately distinguish Device Approval vs SMS Phone
  if (curUrl.includes('challenge/selection')) {
    const recChoice = page.locator(
      '[data-challengetype="12"], div[role="link"]:has-text("Confirm your recovery email"), li:has-text("Confirm your recovery email"), div[role="link"]:has-text("Xác nhận email khôi phục"), li:has-text("Xác nhận email khôi phục")'
    ).first();
    if (await recChoice.isVisible({ timeout: 1500 }).catch(() => false) && recoveryEmail) {
      log('Chọn xác nhận Email khôi phục...');
      await recChoice.click();
      await sleep(3000);
      continue;
    }
    const hasDeviceOpt =
      triedAnotherWay ||
      txt.includes('tap yes on your phone') ||
      txt.includes('open the gmail app') ||
      txt.includes('check your') ||
      txt.includes('chạm vào có trên') ||
      txt.includes('phê duyệt trên thiết bị');
    const hasSmsOpt =
      txt.includes('get a verification code') ||
      txt.includes('text message') ||
      txt.includes('enter a phone number') ||
      txt.includes('nhận mã xác minh qua') ||
      txt.includes('tin nhắn văn bản') ||
      txt.includes('nhập số điện thoại');
    if (hasDeviceOpt && !hasSmsOpt) {
      if (profile.markStatus) profile.markStatus('need_device');
      throw new Error('Duyệt thiết bị: Google yêu cầu phê duyệt đăng nhập ở thiết bị khác');
    }
    if (hasSmsOpt) {
      if (profile.markStatus) profile.markStatus('need_phone');
      throw new Error('Cần SĐT: Google yêu cầu xác minh bằng số điện thoại khôi phục');
    }
    if (hasDeviceOpt) {
      if (profile.markStatus) profile.markStatus('need_device');
      throw new Error('Duyệt thiết bị: Google yêu cầu phê duyệt đăng nhập ở thiết bị khác');
    }
    throw new Error('Cần xác minh thủ công (Mã mail khôi phục / Khác)');
  }

  // Confirm recovery email input
  const recInput = page.locator('#knowledge-preregistered-email-response, input[name="knowledgePreregisteredEmailResponse"]').first();
  if (await recInput.isVisible({ timeout: 1000 }).catch(() => false)) {
    if (!recoveryEmail) {
      if (profile.markStatus) profile.markStatus('dead_account', 'Lỗi mail khôi phục');
      throw new Error('Lỗi mail khôi phục: Google yêu cầu Email khôi phục nhưng profile chưa có');
    }
    if (txt.includes('wrong') || txt.includes("doesn't match") || txt.includes('không khớp') || txt.includes('try again')) {
      if (profile.markStatus) profile.markStatus('dead_account', 'Lỗi mail khôi phục');
      throw new Error('Lỗi mail khôi phục: Email khôi phục không khớp');
    }
    log('Nhập Email khôi phục: ' + recoveryEmail);
    await recInput.fill(recoveryEmail);
    const rNext = page.locator('button:has-text("Next"), button:has-text("Tiếp theo")').first();
    if (await rNext.isVisible({ timeout: 1500 }).catch(() => false)) await rNext.click();
    else await page.keyboard.press('Enter');
    await sleep(3800);
    continue;
  }

  // Check optional dismiss/skip buttons BEFORE flagging mandatory phone prompt (Google sometimes offers optional "Add phone number" with a Skip/Not now button)
  const dismissBtn = page.locator(
    'button:has-text("Not now"), button:has-text("Để sau"), button:has-text("Không phải bây giờ"), button:has-text("Skip"), button:has-text("Bỏ qua"), button:has-text("Confirm"), button:has-text("Xác nhận"), button:has-text("Continue"), button:has-text("Tiếp tục"), button:has-text("I understand"), button:has-text("Tôi hiểu"), button:has-text("Accept"), button:has-text("Save"), button:has-text("Lưu"), input[name="confirm"], a:has-text("Not now")'
  ).first();
  if (await dismissBtn.isVisible({ timeout: 1200 }).catch(() => false)) {
    log('Bỏ qua hộp thoại sau đăng nhập...');
    await dismissBtn.click().catch(() => {});
    await sleep(3000);
    continue;
  }

  // Mandatory Phone / Recovery Phone / Add Phone Number prompt (no Skip/Not now available)
  const phoneInputVisible = await page.locator('input[type="tel"], #phoneNumberId, input[name="phoneNumber"]').first().isVisible({ timeout: 800 }).catch(() => false);
  const isPhonePrompt =
    phoneInputVisible ||
    curUrl.includes('challenge/iap') ||
    curUrl.includes('challenge/ipp') ||
    curUrl.includes('idvreenable') ||
    curUrl.includes('speedbump/idv') ||
    txt.includes('enter a phone number') ||
    txt.includes('verify your phone') ||
    txt.includes('add a phone number') ||
    txt.includes('get a verification code') ||
    txt.includes('nhập số điện thoại') ||
    txt.includes('xác minh số điện thoại') ||
    txt.includes('thêm số điện thoại') ||
    txt.includes('số điện thoại khôi phục');
  if (isPhonePrompt) {
    if (profile.markStatus) profile.markStatus('need_phone');
    throw new Error('Cần SĐT: Google yêu cầu xác minh hoặc thêm số điện thoại');
  }

  // Device prompt / One-time code -> try "Try another way" ONCE to reach "Confirm your recovery email" if available
  if (curUrl.includes('challenge/dp') || curUrl.includes('challenge/ootp') || curUrl.includes('challenge/az')) {
    if (!triedAnotherWay && recoveryEmail) {
      const tryOtherBtn = page.locator(
        'button:has-text("Try another way"), button:has-text("Thử cách khác"), a:has-text("Try another way"), a:has-text("Thử cách khác")'
      ).first();
      if (await tryOtherBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
        triedAnotherWay = true;
        log('Bấm "Try another way" để chọn xác nhận Email khôi phục...');
        await tryOtherBtn.click();
        await sleep(3200);
        continue;
      }
    }
    if (curUrl.includes('challenge/dp') || curUrl.includes('challenge/az')) {
      if (profile.markStatus) profile.markStatus('need_device');
      throw new Error('Duyệt thiết bị: Google yêu cầu phê duyệt đăng nhập ở thiết bị khác (' + curUrl.split('?')[0].split('/').slice(-2).join('/') + ')');
    }
    if (curUrl.includes('challenge/ootp')) {
      if (profile.markStatus) profile.markStatus('dead_account', 'Lỗi mail khôi phục');
      throw new Error('Lỗi mail khôi phục: Google yêu cầu mã OTP gửi về mail khôi phục');
    }
    throw new Error('Cần xác minh thủ công: Mã xác thực (' + curUrl.split('?')[0].split('/').slice(-2).join('/') + ')');
  }

  await sleep(2200);
}

// Final verification on google.com + wait briefly for SIDCC / __Secure-1PSIDTS cookies to flush
await page.goto('https://www.google.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('a[href*="SignOutOptions"]', { timeout: 10000 }).catch(() => {});
await sleep(2000);
const okSignedIn = await page.evaluate(() => Boolean(document.querySelector('a[href*="SignOutOptions"]'))).catch(() => false);
if (!okSignedIn) {
  throw new Error('Chưa hoàn tất đăng nhập (trang cuối: ' + page.url().slice(0, 80) + ')');
}

log('✅ Đăng nhập Google thành công & đang lưu sạch cookies cho ' + email);
return { ok: true, email, loggedIn: true };`;

    const existingAutoWf = db
      .prepare(`SELECT id FROM workflows WHERE name = ?`)
      .get(wfName) as { id?: number } | undefined;
    if (!existingAutoWf?.id) {
      db.prepare(
        `INSERT INTO workflows (name, description, mode, code, steps_json, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(wfName, wfDesc, 'code', autoLoginCode, '[]', 'Account', now, now);
    } else {
      db.prepare(`UPDATE workflows SET description = ?, code = ?, updated_at = ? WHERE id = ?`).run(
        wfDesc,
        autoLoginCode,
        now,
        existingAutoWf.id,
      );
    }
  }

  dbInstance = db;
  return db;
}

// --- Settings helpers ---
export function getAllSettings(): Record<string, string> {
  const rows = getDb().prepare(`SELECT key, value FROM settings`).all() as Array<{ key: string; value: string }>;
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function getSetting(key: string, fallback = ''): string {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(key, value);
}

// --- Groups CRUD ---
export function listGroups(): Array<GroupRow & { profile_count: number }> {
  return getDb()
    .prepare(
      `SELECT g.*, (SELECT COUNT(*) FROM profiles p WHERE p.group_id = g.id) AS profile_count
       FROM groups g ORDER BY g.id ASC`,
    )
    .all() as Array<GroupRow & { profile_count: number }>;
}

export function createGroup(name: string, color = '#2563eb', description = ''): GroupRow {
  const now = new Date().toISOString();
  const res = getDb()
    .prepare(`INSERT INTO groups (name, color, description, created_at) VALUES (?, ?, ?, ?)`)
    .run(name.trim(), color, description.trim(), now);
  return getDb().prepare(`SELECT * FROM groups WHERE id = ?`).get(Number(res.lastInsertRowid)) as GroupRow;
}

export function updateGroup(
  id: number,
  patch: { name?: string; color?: string; description?: string },
): GroupRow | null {
  const existing = getDb().prepare(`SELECT * FROM groups WHERE id = ?`).get(id) as GroupRow | undefined;
  if (!existing) return null;
  getDb()
    .prepare(`UPDATE groups SET name = ?, color = ?, description = ? WHERE id = ?`)
    .run(
      patch.name?.trim() || existing.name,
      patch.color?.trim() || existing.color,
      patch.description !== undefined ? patch.description.trim() : existing.description,
      id,
    );
  return getDb().prepare(`SELECT * FROM groups WHERE id = ?`).get(id) as GroupRow;
}

export function deleteGroup(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM groups WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

// --- Proxies CRUD ---
export function listProxies(): ProxyRow[] {
  return getDb().prepare(`SELECT * FROM proxies ORDER BY id DESC`).all() as ProxyRow[];
}

export function getProxy(id: number): ProxyRow | null {
  return (getDb().prepare(`SELECT * FROM proxies WHERE id = ?`).get(id) as ProxyRow | undefined) || null;
}

export function createProxy(input: {
  name?: string;
  protocol?: 'http' | 'https' | 'socks5';
  host: string;
  port: number;
  username?: string;
  password?: string;
  change_ip_url?: string;
}): ProxyRow {
  const now = new Date().toISOString();
  const proto = input.protocol === 'socks5' ? 'socks5' : input.protocol === 'https' ? 'https' : 'http';
  const name = (input.name || `${proto.toUpperCase()} ${input.host}:${input.port}`).trim();
  const res = getDb()
    .prepare(
      `INSERT INTO proxies (name, protocol, host, port, username, password, change_ip_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      name,
      proto,
      input.host.trim(),
      Number(input.port),
      (input.username || '').trim(),
      (input.password || '').trim(),
      (input.change_ip_url || '').trim(),
      now,
    );
  return getProxy(Number(res.lastInsertRowid))!;
}

export function updateProxyHealth(
  id: number,
  data: { status: 'alive' | 'dead'; last_ip?: string; country?: string; latency_ms?: number },
): void {
  getDb()
    .prepare(
      `UPDATE proxies SET status = ?, last_ip = ?, country = ?, latency_ms = ?, last_checked_at = ? WHERE id = ?`,
    )
    .run(
      data.status,
      data.last_ip || '',
      data.country || '',
      Math.round(data.latency_ms || 0),
      new Date().toISOString(),
      id,
    );
}

export function deleteProxy(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM proxies WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

// --- Profiles CRUD (UNLIMITED) ---
export function listProfiles(filter?: { groupId?: number | null; search?: string }): Array<
  ProfileRow & {
    group_name: string;
    group_color: string;
    proxy_label: string;
    proxy_status: string;
    cookies_count: number;
    totp_secret: string;
    login_status: string;
    login_error_note: string;
    account_email: string;
  }
> {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filter?.groupId) {
    clauses.push(`p.group_id = ?`);
    params.push(filter.groupId);
  }
  if (filter?.search && filter.search.trim()) {
    const q = `%${filter.search.trim()}%`;
    clauses.push(`(p.name LIKE ? OR p.notes LIKE ? OR p.tags LIKE ? OR COALESCE(p.account_email, '') LIKE ? OR CAST(p.id AS TEXT) LIKE ?)`);
    params.push(q, q, q, q, q);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return getDb()
    .prepare(
      `SELECT p.id, p.name, p.group_id, p.proxy_id, p.os, p.notes, p.tags, p.startup_url,
              p.fingerprint_json, '[]' AS cookies_json, p.status, p.last_opened_at, p.created_at,
              COALESCE(p.totp_secret, '') AS totp_secret,
              COALESCE(p.login_status, 'unknown') AS login_status,
              COALESCE(p.login_error_note, '') AS login_error_note,
              COALESCE(p.login_checked_at, '') AS login_checked_at,
              COALESCE(p.account_email, '') AS account_email,
              COALESCE(json_array_length(CASE WHEN json_valid(p.cookies_json) THEN p.cookies_json ELSE '[]' END), 0) AS cookies_count,
              COALESCE(g.name, 'Chưa phân nhóm') AS group_name,
              COALESCE(g.color, '#64748b') AS group_color,
              CASE WHEN pr.id IS NOT NULL THEN (UPPER(pr.protocol) || '://' || pr.host || ':' || pr.port) ELSE 'Direct (Mạng máy)' END AS proxy_label,
              COALESCE(pr.status, 'direct') AS proxy_status
       FROM profiles p
       LEFT JOIN groups g ON g.id = p.group_id
       LEFT JOIN proxies pr ON pr.id = p.proxy_id
       ${where}
       ORDER BY p.id DESC`,
    )
    .all(...params) as Array<
    ProfileRow & {
      group_name: string;
      group_color: string;
      proxy_label: string;
      proxy_status: string;
      cookies_count: number;
      totp_secret: string;
      login_status: string;
      login_error_note: string;
      account_email: string;
    }
  >;
}

export function getProfile(id: number): ProfileRow | null {
  return (getDb().prepare(`SELECT * FROM profiles WHERE id = ?`).get(id) as ProfileRow | undefined) || null;
}

export function createProfile(input: {
  name: string;
  group_id?: number | null;
  proxy_id?: number | null;
  os?: OsType;
  notes?: string;
  tags?: string;
  startup_url?: string;
  fingerprint?: Partial<FingerprintConfig>;
  cookies_json?: string;
}): ProfileRow {
  const now = new Date().toISOString();
  const os: OsType = input.os || 'windows';
  const activeMajor = String(getSetting('active_chrome_version', '159.0.8154.112')).match(/^(\d+)/)?.[1] || '159';
  const fp = generateFingerprint(os, { chromeMajor: activeMajor, ...(input.fingerprint || {}) });
  const startupUrl = (input.startup_url || getSetting('default_startup_url', 'https://whoer.net/')).trim();
  const res = getDb()
    .prepare(
      `INSERT INTO profiles (name, group_id, proxy_id, os, notes, tags, startup_url, fingerprint_json, cookies_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'stopped', ?)`,
    )
    .run(
      input.name.trim(),
      input.group_id ?? null,
      input.proxy_id ?? null,
      os,
      (input.notes || '').trim(),
      (input.tags || '').trim(),
      startupUrl,
      JSON.stringify(fp),
      input.cookies_json || '[]',
      now,
    );
  return getProfile(Number(res.lastInsertRowid))!;
}

export function updateProfile(
  id: number,
  patch: Partial<{
    name: string;
    group_id: number | null;
    proxy_id: number | null;
    os: OsType;
    notes: string;
    tags: string;
    startup_url: string;
    fingerprint_json: string;
    cookies_json: string;
    status: 'stopped' | 'running';
    last_opened_at: string;
  }>,
): ProfileRow | null {
  const existing = getProfile(id);
  if (!existing) return null;
  const sets: string[] = [];
  const vals: Array<string | number | null> = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    vals.push(v as string | number | null);
  }
  if (sets.length === 0) return existing;
  vals.push(id);
  getDb()
    .prepare(`UPDATE profiles SET ${sets.join(', ')} WHERE id = ?`)
    .run(...vals);
  return getProfile(id);
}

export function deleteProfile(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM profiles WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

// --- Workflows CRUD ---
export function listWorkflows(): WorkflowRow[] {
  return getDb().prepare(`SELECT * FROM workflows ORDER BY updated_at DESC, id DESC`).all() as WorkflowRow[];
}

export function getWorkflow(id: number): WorkflowRow | null {
  return (getDb().prepare(`SELECT * FROM workflows WHERE id = ?`).get(id) as WorkflowRow | undefined) || null;
}

export function createWorkflow(input: {
  name: string;
  description?: string;
  mode?: 'code' | 'steps';
  code?: string;
  steps_json?: string;
  category?: string;
}): WorkflowRow {
  const now = new Date().toISOString();
  const res = getDb()
    .prepare(
      `INSERT INTO workflows (name, description, mode, code, steps_json, category, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.name.trim(),
      (input.description || '').trim(),
      input.mode === 'steps' ? 'steps' : 'code',
      input.code || '',
      input.steps_json || '[]',
      (input.category || 'General').trim(),
      now,
      now,
    );
  return getWorkflow(Number(res.lastInsertRowid))!;
}

export function updateWorkflow(
  id: number,
  patch: Partial<{ name: string; description: string; mode: 'code' | 'steps'; code: string; steps_json: string; category: string }>,
): WorkflowRow | null {
  const existing = getWorkflow(id);
  if (!existing) return null;
  const sets: string[] = ['updated_at = ?'];
  const vals: Array<string | number> = [new Date().toISOString()];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  vals.push(id);
  getDb()
    .prepare(`UPDATE workflows SET ${sets.join(', ')} WHERE id = ?`)
    .run(...vals);
  return getWorkflow(id);
}

export function deleteWorkflow(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM workflows WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

// --- Workflow Runs ---
export function createWorkflowRun(input: {
  workflow_id: number | null;
  workflow_name: string;
  profile_id: number;
  profile_name: string;
}): WorkflowRunRow {
  const now = new Date().toISOString();
  const res = getDb()
    .prepare(
      `INSERT INTO workflow_runs (workflow_id, workflow_name, profile_id, profile_name, status, logs, started_at)
       VALUES (?, ?, ?, ?, 'running', '', ?)`,
    )
    .run(input.workflow_id, input.workflow_name, input.profile_id, input.profile_name, now);
  return getDb().prepare(`SELECT * FROM workflow_runs WHERE id = ?`).get(Number(res.lastInsertRowid)) as WorkflowRunRow;
}

export function finishWorkflowRun(
  id: number,
  status: 'success' | 'failed' | 'stopped',
  logs: string,
  result: unknown,
  durationMs: number,
): void {
  getDb()
    .prepare(`UPDATE workflow_runs SET status = ?, logs = ?, result_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?`)
    .run(status, logs, JSON.stringify(result ?? {}), new Date().toISOString(), Math.round(durationMs), id);
}

export function listWorkflowRuns(limit = 50): WorkflowRunRow[] {
  return getDb()
    .prepare(`SELECT * FROM workflow_runs ORDER BY id DESC LIMIT ?`)
    .all(limit) as WorkflowRunRow[];
}

// --- Schedules ---
export function listSchedules(): Array<ScheduleRow & { workflow_name: string }> {
  return getDb()
    .prepare(
      `SELECT s.*, COALESCE(w.name, 'Deleted') AS workflow_name
       FROM schedules s
       LEFT JOIN workflows w ON w.id = s.workflow_id
       ORDER BY s.id DESC`,
    )
    .all() as Array<ScheduleRow & { workflow_name: string }>;
}

export function createSchedule(input: {
  name: string;
  workflow_id: number;
  profile_ids: number[];
  interval_minutes: number;
  threads?: number;
}): ScheduleRow {
  const now = new Date();
  const nextRun = new Date(now.getTime() + Math.max(1, input.interval_minutes) * 60_000);
  const res = getDb()
    .prepare(
      `INSERT INTO schedules (name, workflow_id, profile_ids_json, interval_minutes, threads, enabled, next_run_at, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    )
    .run(
      input.name.trim(),
      input.workflow_id,
      JSON.stringify(input.profile_ids),
      Math.max(1, Number(input.interval_minutes || 60)),
      Math.max(1, Number(input.threads || 3)),
      nextRun.toISOString(),
      now.toISOString(),
    );
  return getDb().prepare(`SELECT * FROM schedules WHERE id = ?`).get(Number(res.lastInsertRowid)) as ScheduleRow;
}

export function updateSchedule(id: number, patch: Partial<{ enabled: number; last_run_at: string; next_run_at: string }>): void {
  const sets: string[] = [];
  const vals: Array<string | number> = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  if (sets.length === 0) return;
  vals.push(id);
  getDb()
    .prepare(`UPDATE schedules SET ${sets.join(', ')} WHERE id = ?`)
    .run(...vals);
}

export function deleteSchedule(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM schedules WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}
