// TypeScript (Node.js ESM, Windows) — Ultra-Fast Zero-Browser Realtime Google Cookie Health Checker

import { EventEmitter } from 'node:events';
import { getDb, getProfile, getSetting, listProfiles, setSetting } from './db.js';
import { sendTelegramAlertIfRunning } from './telegram-controller.js';

export const cookieHealthEvents = new EventEmitter();

let liveCookiePuller: ((profileId: number) => Promise<any[] | null>) | null = null;
export function registerLiveCookiePuller(fn: (profileId: number) => Promise<any[] | null>): void {
  liveCookiePuller = fn;
}

export type LoginHealthStatus = 'logged_in' | 'need_login' | 'need_phone' | 'need_device' | 'dead_account';

export type CookieCheckResult = {
  profileId: number;
  profileName: string;
  email: string;
  previousStatus: string;
  status: LoginHealthStatus;
  errorNote?: string;
  hasAuthCookies: boolean;
  latencyMs: number;
  checkedAt: string;
  justExpired: boolean;
  error?: string;
};

export function setProfileLoginStatus(profileId: number, status: LoginHealthStatus, errorNote = ''): void {
  const prof = getProfile(profileId) as any;
  if (!prof) return;
  const checkedAt = new Date().toISOString();
  const previousStatus = String(prof.login_status || 'unknown');
  const cleanNote = status === 'logged_in' ? '' : String(errorNote || (status === previousStatus ? prof.login_error_note || '' : '')).trim();
  const email =
    String(prof.account_email || '') ||
    String(prof.tags || '').match(/[a-zA-Z0-9._%+-]+@gmail\.com/i)?.[0]?.toLowerCase() ||
    '';
  getDb()
    .prepare(`UPDATE profiles SET login_status = ?, login_error_note = ?, login_checked_at = ? WHERE id = ?`)
    .run(status, cleanNote, checkedAt, profileId);
  cookieHealthEvents.emit('profile-checked', {
    profileId,
    profileName: prof.name,
    email,
    previousStatus,
    status,
    errorNote: cleanNote,
    hasAuthCookies: false,
    latencyMs: 0,
    checkedAt,
    justExpired: false,
  } satisfies CookieCheckResult);
}

export type CookieBatchState = {
  running: boolean;
  completed: number;
  total: number;
  liveCount: number;
  expiredCount: number;
  lastFinishedAt: string;
  autoCheckEnabled: boolean;
  intervalMinutes: number;
};

const batchState: CookieBatchState = {
  running: false,
  completed: 0,
  total: 0,
  liveCount: 0,
  expiredCount: 0,
  lastFinishedAt: '',
  autoCheckEnabled: true,
  intervalMinutes: 10,
};

function buildCookieHeader(cookies: any[], targetHost: string): { header: string; hasAuthCookies: boolean } {
  const now = Math.floor(Date.now() / 1000);
  const pairs: string[] = [];
  const seen = new Set<string>();
  let hasAuthCookies = false;

  for (const c of cookies) {
    if (!c || typeof c.name !== 'string' || !c.name || typeof c.domain !== 'string' || !c.domain) continue;
    if (typeof c.expires === 'number' && c.expires > 0 && c.expires < now) continue;
    const dom = c.domain.toLowerCase();
    const host = targetHost.toLowerCase();
    const match = dom.startsWith('.') ? host === dom.slice(1) || host.endsWith(dom) : host === dom;
    if (!match) continue;
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    if (c.name === 'SID' || c.name === '__Secure-1PSID' || c.name === '__Secure-3PSID') {
      hasAuthCookies = true;
    }
    pairs.push(`${c.name}=${String(c.value ?? '')}`);
  }
  return { header: pairs.join('; '), hasAuthCookies };
}

/**
 * Checks whether a profile's Google/Gmail cookies are LIVE in ~300ms using pure HTTPS GET
 * (zero Chrome processes spawned, zero RAM spike, zero session revocation!).
 */
export async function checkProfileCookieLiveHttp(
  profileId: number,
  options?: { skipLivePull?: boolean },
): Promise<CookieCheckResult> {
  const startedAt = Date.now();
  // Pull & save live CDP cookies FIRST if this profile is currently open in Chrome
  let liveCookies: any[] | null = null;
  if (!options?.skipLivePull && liveCookiePuller) {
    try {
      liveCookies = await liveCookiePuller(profileId);
    } catch {}
  }

  const prof = getProfile(profileId) as any;
  if (!prof) {
    throw new Error(`Không tìm thấy Profile #${profileId}`);
  }

  let cookies: any[] = [];
  if (Array.isArray(liveCookies) && liveCookies.length > 0) {
    cookies = liveCookies;
  } else {
    try {
      cookies = JSON.parse(prof.cookies_json || '[]');
    } catch {}
  }

  const previousStatus = String(prof.login_status || 'unknown');
  const existingEmail =
    String(prof.account_email || '') ||
    String(prof.tags || '').match(/[a-zA-Z0-9._%+-]+@gmail\.com/i)?.[0]?.toLowerCase() ||
    '';

  const { header, hasAuthCookies } = buildCookieHeader(cookies, 'www.google.com');
  const checkedAt = new Date().toISOString();

  // Preserve 'need_phone' / 'need_device' / 'dead_account' warning until the account actually logs in successfully!
  const fallbackUnauthed: LoginHealthStatus =
    previousStatus === 'need_phone'
      ? 'need_phone'
      : previousStatus === 'need_device'
      ? 'need_device'
      : previousStatus === 'dead_account'
      ? 'dead_account'
      : 'need_login';
  let status: LoginHealthStatus = fallbackUnauthed;
  let detectedEmail = existingEmail;
  let errorMsg = '';

  if (hasAuthCookies && header.length > 0) {
    try {
      const activeMajor = String(getSetting('active_chrome_version', '159.0.8154.112')).match(/^(\d+)/)?.[1] || '159';
      const ua = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${activeMajor}.0.0.0 Safari/537.36`;
      const res = await fetch('https://www.google.com/', {
        method: 'GET',
        headers: {
          Cookie: header,
          'User-Agent': ua,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      });
      const html = await res.text();
      if (res.status === 429 || res.url.includes('/sorry/')) {
        errorMsg = `HTTP ${res.status} rate-limited`;
        status = previousStatus === 'logged_in' ? 'logged_in' : fallbackUnauthed;
      } else if (html.includes('SignOutOptions')) {
        status = 'logged_in';
        const m = html.match(/[a-zA-Z0-9._%+-]+@gmail\.com/i);
        if (m && !detectedEmail) detectedEmail = m[0].toLowerCase();
      } else {
        status = fallbackUnauthed;
      }
    } catch (err: any) {
      errorMsg = err?.message || String(err);
      // On network timeout, keep previous status rather than false-flagging expired
      status = previousStatus === 'logged_in' ? 'logged_in' : fallbackUnauthed;
    }
  }

  const justExpired = previousStatus === 'logged_in' && status === 'need_login' && !errorMsg;

  const preservedNote = status === 'logged_in' ? '' : String(prof.login_error_note || '');
  getDb()
    .prepare(
      `UPDATE profiles
       SET login_status = ?, login_error_note = ?, login_checked_at = ?, account_email = COALESCE(NULLIF(?, ''), account_email)
       WHERE id = ?`,
    )
    .run(status, preservedNote, checkedAt, detectedEmail, profileId);

  const result: CookieCheckResult = {
    profileId,
    profileName: prof.name,
    email: detectedEmail,
    previousStatus,
    status,
    errorNote: preservedNote,
    hasAuthCookies,
    latencyMs: Date.now() - startedAt,
    checkedAt,
    justExpired,
    ...(errorMsg ? { error: errorMsg } : {}),
  };

  cookieHealthEvents.emit('profile-checked', result);
  return result;
}

export function getCookieHealthStatus(): CookieBatchState {
  return {
    ...batchState,
    autoCheckEnabled: getSetting('cookie_auto_check', 'true') !== 'false',
    intervalMinutes: Math.max(3, Number(getSetting('cookie_check_interval_min', '10')) || 10),
  };
}

/**
 * Checks all (or selected) profiles concurrently (8 HTTP workers -> 30 profiles in ~2.5s!)
 * and automatically alerts Telegram if any previously-LIVE account just expired!
 */
export async function checkAllProfilesLiveHttp(options?: {
  profileIds?: number[];
  notifyTelegram?: boolean;
}): Promise<{
  ok: boolean;
  total: number;
  liveCount: number;
  expiredCount: number;
  needLoginCount: number;
  needPhoneCount: number;
  needDeviceCount: number;
  justExpired: CookieCheckResult[];
  elapsedMs: number;
  results: CookieCheckResult[];
}> {
  if (batchState.running) {
    return {
      ok: true,
      total: batchState.total,
      liveCount: batchState.liveCount,
      expiredCount: batchState.expiredCount,
      needLoginCount: batchState.expiredCount,
      needPhoneCount: 0,
      needDeviceCount: 0,
      justExpired: [],
      elapsedMs: 0,
      results: [],
    };
  }

  const startedAt = Date.now();
  const ids =
    Array.isArray(options?.profileIds) && options.profileIds.length > 0
      ? options.profileIds
      : listProfiles().map((p) => p.id);

  batchState.running = true;
  batchState.completed = 0;
  batchState.total = ids.length;
  batchState.liveCount = 0;
  batchState.expiredCount = 0;

  const results: CookieCheckResult[] = [];
  const justExpired: CookieCheckResult[] = [];
  let cursor = 0;

  try {
    const concurrency = Math.min(8, Math.max(1, ids.length));
    const workers = Array.from({ length: concurrency }, async () => {
      while (cursor < ids.length) {
        const pid = ids[cursor++];
        try {
          const r = await checkProfileCookieLiveHttp(pid);
          results.push(r);
          if (r.status === 'logged_in') batchState.liveCount++;
          else batchState.expiredCount++;
          if (r.justExpired) justExpired.push(r);
        } catch {}
        batchState.completed++;
        cookieHealthEvents.emit('batch-progress', getCookieHealthStatus());
      }
    });
    await Promise.all(workers);

    batchState.lastFinishedAt = new Date().toISOString();
    setSetting('cookie_last_checked_at', batchState.lastFinishedAt);

    if (options?.notifyTelegram !== false && justExpired.length > 0) {
      const esc = (s: unknown) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const lines = justExpired
        .sort((a, b) => a.profileId - b.profileId)
        .map((x) => `• <b>#${x.profileId} (${esc(x.profileName)})</b>: <code>${esc(x.email || 'Chưa rõ Gmail')}</code>`)
        .join('\n');
      void sendTelegramAlertIfRunning(
        [
          `⚠️ <b>CẢNH BÁO COOKIE GMAIL VỪA HẾT HẠN (${justExpired.length} profile)</b>`,
          `━━━━━━━━━━━━━━━━━━━━`,
          `<blockquote>${lines}</blockquote>`,
          `📊 Hiện tại: 🟢 <b>${batchState.liveCount}/${batchState.total}</b> đang sống • 🟠 <b>${batchState.expiredCount}</b> cần đăng nhập lại.`,
          `👉 Mở <b>DannyBrowser Studio</b> → bấm chip <b>Cần login</b> để đăng nhập lại 1 lần.`,
        ].join('\n'),
      );
    }

  return {
    ok: true,
    total: ids.length,
    liveCount: batchState.liveCount,
    expiredCount: batchState.expiredCount,
    needLoginCount: results.filter((r) => r.status === 'need_login').length,
    needPhoneCount: results.filter((r) => r.status === 'need_phone').length,
    needDeviceCount: results.filter((r) => r.status === 'need_device').length,
    justExpired,
    elapsedMs: Date.now() - startedAt,
    results: results.sort((a, b) => a.profileId - b.profileId),
  };
  } finally {
    batchState.running = false;
    cookieHealthEvents.emit('batch-progress', getCookieHealthStatus());
  }
}

let healthTimer: NodeJS.Timeout | null = null;
export function startRealtimeCookieMonitorLoop(): void {
  if (healthTimer) return;
  healthTimer = setInterval(() => {
    if (getSetting('cookie_auto_check', 'true') === 'false') return;
    const intervalMin = Math.max(3, Number(getSetting('cookie_check_interval_min', '10')) || 10);
    const last = getSetting('cookie_last_checked_at', '');
    const elapsedMin = last ? (Date.now() - new Date(last).getTime()) / 60_000 : 9999;
    if (elapsedMin >= intervalMin) {
      // Only auto-check profiles that have live Gmail sessions or real auth cookies (skip blank guest/phone/dead profiles)
      const targetIds = listProfiles()
        .filter(
          (p) =>
            p.login_status === 'logged_in' ||
            (Boolean(p.account_email) &&
              (p.cookies_count || 0) >= 20 &&
              p.login_status !== 'need_phone' &&
              p.login_status !== 'need_device' &&
              p.login_status !== 'dead_account'),
        )
        .map((p) => p.id);
      if (targetIds.length > 0) {
        void checkAllProfilesLiveHttp({ profileIds: targetIds, notifyTelegram: true }).catch(() => {});
      }
    }
  }, 60_000);
}
