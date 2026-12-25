// TypeScript (Node.js ESM, Windows) — Non-Destructive Omnilogin Live-Link Watcher

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getDb, getSetting, listProfiles, setSetting } from './db.js';
import { migrateAllFromOmnilogin, syncAllCookiesFromOmnilogin } from './omni-migrator.js';

const OMNI_HOST = process.env.OMNILOGIN_HOST || 'http://localhost:35353';
const OMNI_PROFILES_ROOT = join(process.env.APPDATA || 'C:\\Users\\Admin\\AppData\\Roaming', 'omnilogin', 'omni-profiles');

export type OmniLinkStatus = {
  autoSyncEnabled: boolean;
  intervalMinutes: number;
  omniApiOnline: boolean;
  omniLocalFoldersCount: number;
  lastSyncAt: string;
  lastSummary: string;
  syncingNow: boolean;
};

let syncingNow = false;
let syncTimer: NodeJS.Timeout | null = null;

async function isOmniApiOnline(): Promise<boolean> {
  try {
    const res = await fetch(`${OMNI_HOST}/profiles?page=1&pageSize=1`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getOmniLiveLinkStatus(): Promise<OmniLinkStatus> {
  const omniApiOnline = await isOmniApiOnline();
  const omniLocalFoldersCount = existsSync(OMNI_PROFILES_ROOT)
    ? readdirSync(OMNI_PROFILES_ROOT).filter((f) => /^\d+-/.test(f)).length
    : 0;
  return {
    autoSyncEnabled: getSetting('omni_auto_sync', 'true') !== 'false',
    intervalMinutes: Math.max(5, Number(getSetting('omni_sync_interval_min', '15')) || 15),
    omniApiOnline,
    omniLocalFoldersCount,
    lastSyncAt: getSetting('omni_last_sync_at', ''),
    lastSummary: getSetting('omni_last_sync_summary', 'Chưa đồng bộ tự động'),
    syncingNow,
  };
}

/**
 * Safe incremental sync from Omnilogin:
 * - If Omnilogin API (35353) is online: imports any new profiles/proxies/groups + updates tags/notes without wiping DannyBrowser cookies.
 * - Always checks Omnilogin's local folders for newly added profiles or missing cookies (only updates profiles that have 0 cookies or when forceCookies=true).
 */
export async function runOmniIncrementalSync(options?: { forceCookies?: boolean }): Promise<{
  ok: boolean;
  mode: string;
  summary: string;
}> {
  if (syncingNow) {
    return { ok: true, mode: 'busy', summary: 'Đang có tiến trình đồng bộ chạy...' };
  }
  syncingNow = true;
  try {
    const online = await isOmniApiOnline();
    const now = new Date().toISOString();

    if (online) {
      const rep = await migrateAllFromOmnilogin({ copyUserData: false });
      let cookieNote = '';
      if (options?.forceCookies) {
        const ck = await syncAllCookiesFromOmnilogin({ onlyEmpty: false });
        cookieNote = ` • ${ck.syncedProfiles} profile cập nhật cookies (${ck.totalCookiesImported})`;
      } else {
        // ONLY fill cookies for Omni profiles that currently have 0 cookies (never overwrite logged-in DannyBrowser profiles!)
        const ck = await syncAllCookiesFromOmnilogin({ onlyEmpty: true });
        if (ck.syncedProfiles > 0) {
          cookieNote = ` • đã bổ sung cookies cho ${ck.syncedProfiles} profile Omni mới (${ck.totalCookiesImported})`;
        }
      }
      const summary = `Omni API online: ${rep.profilesImported} profiles, ${rep.proxiesImported} proxy mới, ${rep.groupsImported} nhóm mới${cookieNote}`;
      setSetting('omni_last_sync_at', now);
      setSetting('omni_last_sync_summary', summary);
      return { ok: true, mode: 'omni-api', summary };
    }

    // Offline fallback: if DannyBrowser has any profile with 0 cookies, pull from local omni-profiles folder!
    if (options?.forceCookies) {
      const ck = await syncAllCookiesFromOmnilogin();
      const summary = `Omni App đang tắt — đã đồng bộ trực tiếp từ thư mục gốc: ${ck.syncedProfiles}/${ck.totalProfiles} profiles (${ck.totalCookiesImported} cookies)`;
      setSetting('omni_last_sync_at', now);
      setSetting('omni_last_sync_summary', summary);
      return { ok: true, mode: 'local-folder', summary };
    }

    const db = getDb();
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM profiles`).get() as { c: number }).c;
    const summary = `Omni App đang tắt (35353 offline) — giữ nguyên ${total} profiles hiện có trên DannyBrowser`;
    setSetting('omni_last_sync_at', now);
    setSetting('omni_last_sync_summary', summary);
    return { ok: true, mode: 'idle-offline', summary };
  } catch (err: any) {
    const summary = `Lỗi đồng bộ Omni: ${err?.message || String(err)}`;
    setSetting('omni_last_sync_summary', summary);
    return { ok: false, mode: 'error', summary };
  } finally {
    syncingNow = false;
  }
}

export function startOmniLiveSyncLoop(): void {
  if (syncTimer) return;
  syncTimer = setInterval(() => {
    if (getSetting('omni_auto_sync', 'true') === 'false') return;
    const intervalMin = Math.max(5, Number(getSetting('omni_sync_interval_min', '15')) || 15);
    const last = getSetting('omni_last_sync_at', '');
    const elapsedMin = last ? (Date.now() - new Date(last).getTime()) / 60_000 : 9999;
    if (elapsedMin >= intervalMin) {
      void runOmniIncrementalSync({ forceCookies: false }).catch(() => {});
    }
  }, 60_000);
}
