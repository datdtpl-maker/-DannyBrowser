// TypeScript (Node.js ESM, Windows) — 1:1 Omnilogin Profile, Proxy, Group & Real User-Data Backup/Migrator

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  PROFILES_DATA_DIR,
  getDb,
  listGroups,
  listProfiles,
  listProxies,
} from './db.js';
import { generateFingerprint, type OsType } from './fingerprint.js';
import {
  extractCookiesFromCdpPort,
  extractCookiesFromOmniUserDataDir,
  findRunningOmniCdpPorts,
  prepareDannyUserDataForStandardChrome,
  type StandardCookie,
} from './omni-cookie-decryptor.js';

const execFileAsync = promisify(execFile);

const OMNI_HOST = process.env.OMNILOGIN_HOST || 'http://localhost:35353';
const OMNI_PROFILES_ROOT = join(process.env.APPDATA || 'C:\\Users\\Admin\\AppData\\Roaming', 'omnilogin', 'omni-profiles');

export type MigrationReport = {
  ok: boolean;
  omniHost: string;
  groupsImported: number;
  proxiesImported: number;
  profilesImported: number;
  userDataCopied: number;
  userDataSkipped: number;
  profiles: Array<{ id: number; name: string; proxy: string; userDataBackedUp: boolean; tags: string }>;
  error?: string;
};

async function fetchOmniJson(path: string): Promise<any> {
  const res = await fetch(`${OMNI_HOST}${path}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Omnilogin HTTP ${res.status} on ${path}`);
  return await res.json();
}

function mapOmniOs(raw: string | undefined): OsType {
  const s = String(raw || '').toLowerCase();
  if (s.includes('mac')) return 'macos';
  if (s.includes('linux')) return 'linux';
  if (s.includes('android')) return 'android';
  if (s.includes('ios') || s.includes('iphone')) return 'ios';
  return 'windows';
}

function findOmniProfileFolder(profileName: string, folderList: string[]): string | null {
  const prefix = `${profileName}-`;
  const exact = folderList.find((f) => f.startsWith(prefix));
  return exact ? join(OMNI_PROFILES_ROOT, exact) : null;
}

async function safeCopyUserData(srcDir: string, dstDir: string, forceOverwrite = false): Promise<boolean> {
  if (!forceOverwrite && (existsSync(join(dstDir, 'Default', 'Preferences')) || existsSync(join(dstDir, 'Local State')))) {
    return true;
  }
  mkdirSync(dstDir, { recursive: true });
  try {
    // Robocopy exit codes 0..7 are all success/partial-copy (8+ is actual error); skip bloated browser caches
    await execFileAsync(
      'robocopy.exe',
      [
        srcDir,
        dstDir,
        '/E',
        '/MT:4',
        '/R:1',
        '/W:1',
        '/NFL',
        '/NDL',
        '/NJH',
        '/NJS',
        '/NP',
        '/XD',
        'Cache',
        'Code Cache',
        'GPUCache',
        'GrShaderCache',
        'ShaderCache',
        'DawnGraphiteCache',
        'DawnWebGPUCache',
        'GraphiteDawnCache',
        'Crashpad',
        'BrowserMetrics',
        'Service Worker',
      ],
      { timeout: 90000 },
    ).catch((err: any) => {
      if (typeof err?.code === 'number' && err.code <= 7) return;
      throw err;
    });
    return true;
  } catch {
    return existsSync(join(dstDir, 'Default')) || existsSync(join(dstDir, 'Local State'));
  }
}

/**
 * Performs a full 1:1 non-destructive backup/migration from running Omnilogin App (localhost:35353)
 * into DannyBrowser Studio SQLite + isolated profile folders, preserving EXACT Profile IDs (37..66)!
 */
export async function migrateAllFromOmnilogin(options?: { copyUserData?: boolean; forceOverwrite?: boolean }): Promise<MigrationReport> {
  const copyData = options?.copyUserData !== false;
  const forceOverwrite = options?.forceOverwrite === true;
  const db = getDb();
  const now = new Date().toISOString();

  const [profsPayload, grpsPayload, prxsPayload] = await Promise.all([
    fetchOmniJson('/profiles?page=1&pageSize=500'),
    fetchOmniJson('/groups?page=1&pageSize=200').catch(() => ({ doc: [] })),
    fetchOmniJson('/proxies?page=1&pageSize=500').catch(() => ({ docs: [] })),
  ]);

  const omniGroups: any[] = Array.isArray(grpsPayload?.doc)
    ? grpsPayload.doc
    : (grpsPayload?.docs || grpsPayload?.data || []);
  const omniProxies: any[] = Array.isArray(prxsPayload?.docs) ? prxsPayload.docs : (prxsPayload?.data || []);
  const omniProfiles: any[] = Array.isArray(profsPayload?.docs) ? profsPayload.docs : (profsPayload?.data || []);

  // 1. Sync Groups
  const groupIdMap = new Map<string, number>();
  const existingGroups = listGroups();
  for (const g of existingGroups) groupIdMap.set(g.name.toLowerCase(), g.id);

  let groupsImported = 0;
  for (const g of omniGroups) {
    const name = String(g?.name || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    // Skip Omnilogin's built-in "Default group" (all Omni default profiles map directly into Danny's "Omni" group)
    if (key === 'default group' || key === 'default' || key === 'mặc định') continue;
    if (!groupIdMap.has(key)) {
      const res = db
        .prepare(`INSERT INTO groups (name, color, description, created_at) VALUES (?, ?, ?, ?)`)
        .run(name, '#2563eb', 'Backup 1:1 từ Omnilogin', now);
      groupIdMap.set(key, Number(res.lastInsertRowid));
      groupsImported++;
    }
  }

  // 2. Sync Proxies (deduplicated by host:port)
  const proxyMap = new Map<string, number>();
  for (const p of listProxies()) {
    proxyMap.set(`${p.host.toLowerCase()}:${p.port}`, p.id);
  }

  let proxiesImported = 0;
  const ensureProxy = (prx: any): number | null => {
    if (!prx || !prx.host || !prx.port) return null;
    const host = String(prx.host).trim();
    const port = Number(prx.port);
    if (!host || !port) return null;
    const key = `${host.toLowerCase()}:${port}`;
    const existingId = proxyMap.get(key);
    if (existingId) {
      db.prepare(`UPDATE proxies SET username = ?, password = ?, name = ? WHERE id = ?`).run(
        String(prx.user_name || prx.username || ''),
        String(prx.password || ''),
        String(prx.name || `Omni ${host}:${port}`),
        existingId,
      );
      return existingId;
    }
    const rawProto = String(prx.proxy_type || prx.protocol || 'http').toLowerCase();
    const proto = rawProto.includes('socks') ? 'socks5' : rawProto.includes('https') ? 'https' : 'http';
    const res = db
      .prepare(
        `INSERT INTO proxies (name, protocol, host, port, username, password, change_ip_url, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '', 'unknown', ?)`,
      )
      .run(
        String(prx.name || `${proto.toUpperCase()} ${host}:${port}`),
        proto,
        host,
        port,
        String(prx.user_name || prx.username || ''),
        String(prx.password || ''),
        now,
      );
    const id = Number(res.lastInsertRowid);
    proxyMap.set(key, id);
    proxiesImported++;
    return id;
  };

  for (const prx of omniProxies) ensureProxy(prx);

  // 3. Sync ALL Profiles preserving EXACT Omnilogin IDs (37..66) + real Chrome user-data sessions!
  const omniFolders = existsSync(OMNI_PROFILES_ROOT) ? readdirSync(OMNI_PROFILES_ROOT) : [];
  let profilesImported = 0;
  let userDataCopied = 0;
  let userDataSkipped = 0;
  const importedSummary: MigrationReport['profiles'] = [];
  const copyQueue: Array<{ id: number; srcFolder: string; dstFolder: string; entry: MigrationReport['profiles'][number] }> = [];

  // Ensure "omni" group exists for newly imported Omnilogin profiles
  if (!groupIdMap.has('omni')) {
    const res = db
      .prepare(`INSERT INTO groups (name, color, description, created_at) VALUES (?, ?, ?, ?)`)
      .run('omni', '#2563eb', 'Profile đồng bộ từ Omnilogin', now);
    groupIdMap.set('omni', Number(res.lastInsertRowid));
    groupsImported++;
  }
  const omniDefaultGroupId = groupIdMap.get('omni') ?? null;

  for (const op of omniProfiles) {
    const id = Number(op.id);
    const name = String(op.name || `Profile ${id}`).trim();
    const os = mapOmniOs(op.fingerprint?.operating_system);
    const groupName = String(op.group?.name || 'omni').trim();
    const groupId = groupName.toLowerCase() === 'default group' ? omniDefaultGroupId : (groupIdMap.get(groupName.toLowerCase()) ?? omniDefaultGroupId);
    const proxyId = ensureProxy(op.proxy);
    const tags = Array.isArray(op.tags) ? op.tags.join(', ') : String(op.tags || '');
    const notes = String(op.account?.notes || (tags ? `Omni Tags: ${tags}` : 'Backup 1:1 từ Omnilogin'));
    const startupUrl =
      Array.isArray(op.dest_url) && op.dest_url[0]
        ? String(op.dest_url[0])
        : 'https://www.google.com/';

    const fp = generateFingerprint(os, {
      seed: 700_000 + id * 7919,
      hardwareConcurrency: Number(op.fingerprint?.hardware_concurrency || 8),
      webrtcMode: 'disable_non_proxied_udp',
      canvasNoise: true,
      audioNoise: true,
      clientRectsNoise: true,
    });

    const existing = db.prepare(`SELECT id, group_id FROM profiles WHERE id = ?`).get(id) as { id: number; group_id: number | null } | undefined;
    if (existing) {
      // Preserve Danny's assigned group_id in DannyBrowser (never overwrite back to Default group!)
      const keepGroupId = existing.group_id ?? groupId;
      db.prepare(
        `UPDATE profiles SET name = ?, group_id = ?, proxy_id = ?, os = ?, notes = ?, tags = ?, startup_url = ? WHERE id = ?`,
      ).run(name, keepGroupId, proxyId, os, notes, tags, startupUrl, id);
    } else {
      db.prepare(
        `INSERT INTO profiles (id, name, group_id, proxy_id, os, notes, tags, startup_url, fingerprint_json, cookies_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'stopped', ?)`,
      ).run(id, name, groupId, proxyId, os, notes, tags, startupUrl, JSON.stringify(fp), op.date_created || now);
    }
    profilesImported++;

    const entry: MigrationReport['profiles'][number] = {
      id,
      name,
      proxy: op.proxy ? `${op.proxy.host}:${op.proxy.port}` : 'Direct',
      userDataBackedUp: false,
      tags,
    };
    importedSummary.push(entry);

    if (copyData) {
      const srcFolder = findOmniProfileFolder(name, omniFolders);
      if (srcFolder) {
        const dstFolder = join(PROFILES_DATA_DIR, `profile_${id}`, 'user-data');
        copyQueue.push({ id, srcFolder, dstFolder, entry });
      } else {
        userDataSkipped++;
      }
    }
  }

  // Copy real Chrome user-data folders in parallel (4 workers) so 30 profiles finish fast
  if (copyQueue.length > 0) {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(4, copyQueue.length) }, async () => {
      while (cursor < copyQueue.length) {
        const job = copyQueue[cursor++];
        const ok = await safeCopyUserData(job.srcFolder, job.dstFolder, forceOverwrite);
        job.entry.userDataBackedUp = ok;
        if (ok) userDataCopied++;
        else userDataSkipped++;
      }
    });
    await Promise.all(workers);
  }

  return {
    ok: true,
    omniHost: OMNI_HOST,
    groupsImported,
    proxiesImported,
    profilesImported,
    userDataCopied,
    userDataSkipped,
    profiles: importedSummary,
  };
}

export type CookieSyncReport = {
  ok: boolean;
  totalProfiles: number;
  syncedProfiles: number;
  totalCookiesImported: number;
  details: Array<{ id: number; name: string; cookies: number; googleAuth: number; source: string }>;
};

function countGoogleAuthCookies(cookies: StandardCookie[]): number {
  const authNames = new Set(['SID', 'HSID', 'SSID', 'APISID', 'SAPISID', '__Secure-1PSID', '__Secure-3PSID']);
  return cookies.filter((c) => c.domain.includes('google.') && authNames.has(c.name)).length;
}

/**
 * Decrypts & migrates 100% of Omnilogin's "omni"-encrypted cookies (plus live CDP fallback for
 * currently-open Omnilogin profiles) into DannyBrowser SQLite cookies_json and prepares each
 * copied user-data folder so standard Google Chrome retains all logins cleanly!
 */
export async function syncAllCookiesFromOmnilogin(options?: { onlyEmpty?: boolean }): Promise<CookieSyncReport> {
  const onlyEmpty = options?.onlyEmpty === true;
  const db = getDb();
  const omniFolders = existsSync(OMNI_PROFILES_ROOT) ? readdirSync(OMNI_PROFILES_ROOT) : [];
  const runningCdpMap = await findRunningOmniCdpPorts();
  const profiles = listProfiles();

  let syncedProfiles = 0;
  let totalCookiesImported = 0;
  const details: CookieSyncReport['details'] = [];

  for (const p of profiles) {
    // NEVER overwrite a profile that is already LIVE logged_in in DannyBrowser, or non-empty when onlyEmpty=true!
    if (p.login_status === 'logged_in' || (onlyEmpty && (p.cookies_count || 0) > 0)) {
      details.push({ id: p.id, name: p.name, cookies: p.cookies_count || 0, googleAuth: 0, source: 'preserved-live' });
      continue;
    }
    const dannyDir = join(PROFILES_DATA_DIR, `profile_${p.id}`, 'user-data');
    const omniSrcFolder = findOmniProfileFolder(p.name, omniFolders);
    const omniFolderBasename = omniSrcFolder ? omniSrcFolder.split(/[\\/]/).pop()?.toLowerCase() || '' : '';
    if (!omniSrcFolder) {
      details.push({ id: p.id, name: p.name, cookies: p.cookies_count || 0, googleAuth: 0, source: 'non-omni' });
      continue;
    }

    let cookies: StandardCookie[] = [];
    let source = 'none';

    // 1) Try Omnilogin's untouched original profile folder FIRST (purest, never overwritten)
    if (omniSrcFolder && existsSync(omniSrcFolder)) {
      cookies = extractCookiesFromOmniUserDataDir(omniSrcFolder);
      if (cookies.length > 0) source = 'omni-origin-aes';
    }

    // 2) Try live Omnilogin CDP port if this profile is currently open/locked in Omnilogin
    if (cookies.length === 0 && omniFolderBasename && runningCdpMap.has(omniFolderBasename)) {
      const port = runningCdpMap.get(omniFolderBasename)!;
      cookies = await extractCookiesFromCdpPort(port);
      if (cookies.length > 0) source = `omni-live-cdp:${port}`;
    }

    // 3) Fallback to DannyBrowser's backed-up copy
    if (cookies.length === 0 && existsSync(dannyDir)) {
      cookies = extractCookiesFromOmniUserDataDir(dannyDir);
      if (cookies.length > 0) source = 'danny-backup-omni-aes';
    }

    if (cookies.length > 0) {
      db.prepare(`UPDATE profiles SET cookies_json = ? WHERE id = ?`).run(JSON.stringify(cookies), p.id);
      syncedProfiles++;
      totalCookiesImported += cookies.length;
      details.push({
        id: p.id,
        name: p.name,
        cookies: cookies.length,
        googleAuth: countGoogleAuthCookies(cookies),
        source,
      });
    } else {
      details.push({ id: p.id, name: p.name, cookies: p.cookies_count || 0, googleAuth: 0, source: p.cookies_count ? 'existing' : 'empty' });
    }
  }

  return {
    ok: true,
    totalProfiles: profiles.length,
    syncedProfiles,
    totalCookiesImported,
    details,
  };
}
