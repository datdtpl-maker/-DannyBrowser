// TypeScript (Node.js ESM, Windows) — Omnilogin Portable AES-256-GCM ("omni") & Live CDP Cookie Extractor

import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type StandardCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
};

function mapSameSite(raw: number, isSecure: boolean): 'Strict' | 'Lax' | 'None' | undefined {
  if (raw === 2) return 'Strict';
  if (raw === 1) return 'Lax';
  if (raw === 0 && isSecure) return 'None';
  // raw === -1 means Chromium UNSPECIFIED — MUST remain undefined (never coerce to Lax!)
  return undefined;
}

function decryptOmniCookieValue(encryptedValue: Uint8Array, hostKey: string, aesKey: Buffer): string | null {
  const ev = Buffer.from(encryptedValue);
  if (ev.length <= 31) return null;
  const pfx = ev.subarray(0, 3).toString('utf8');
  if (pfx !== 'v10' && pfx !== 'v11' && pfx !== 'v20') return null;

  const iv = ev.subarray(3, 15);
  const ct = ev.subarray(15, ev.length - 16);
  const tag = ev.subarray(ev.length - 16);
  const dec = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
  dec.setAuthTag(tag);
  let out = Buffer.concat([dec.update(ct), dec.final()]);

  // Chromium >=130 prepends 32-byte SHA-256(host_key) integrity binding to decrypted cookie value
  if (out.length >= 32) {
    const expectedHash = crypto.createHash('sha256').update(hostKey).digest();
    if (out.subarray(0, 32).equals(expectedHash)) {
      out = out.subarray(32);
    }
  }
  return out.toString('utf8');
}

/**
 * Extracts and decrypts ALL cookies from an Omnilogin Chrome user-data folder
 * whose Local State uses Omnilogin's portable "omni" + 32-byte AES-256-GCM key.
 */
export function extractCookiesFromOmniUserDataDir(userDataDir: string): StandardCookie[] {
  const localStatePath = join(userDataDir, 'Local State');
  const cookiesCandidates = [
    join(userDataDir, 'Default', 'Network', 'Cookies'),
    join(userDataDir, 'Default', 'Cookies'),
  ];
  const cookieDbPath = cookiesCandidates.find((p) => existsSync(p));
  if (!existsSync(localStatePath) || !cookieDbPath) return [];

  let aesKey: Buffer | null = null;
  try {
    const ls = JSON.parse(readFileSync(localStatePath, 'utf8'));
    const b64 = String(ls?.os_crypt?.encrypted_key || '');
    if (b64) {
      const raw = Buffer.from(b64, 'base64');
      if (raw.length >= 36 && raw.subarray(0, 4).toString('utf8') === 'omni') {
        aesKey = raw.subarray(4, 36);
      }
    }
  } catch {
    return [];
  }

  // Copy SQLite file (+ WAL/SHM if present) into temp path so read never mutates or hits lock issues
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tmpBase = join(tmpdir(), `danny_omni_cookies_${stamp}.db`);
  try {
    copyFileSync(cookieDbPath, tmpBase);
    for (const suffix of ['-wal', '-shm', '-journal']) {
      if (existsSync(cookieDbPath + suffix)) {
        try {
          copyFileSync(cookieDbPath + suffix, tmpBase + suffix);
        } catch {}
      }
    }
  } catch {
    return [];
  }

  const results: StandardCookie[] = [];
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(tmpBase, { readOnly: true });
    const rows = db
      .prepare(
        `SELECT host_key, name, path, value, encrypted_value,
                CASE WHEN expires_utc > 0 THEN (expires_utc / 1000000) - 11644473600 ELSE -1 END AS expires_unix,
                is_secure, is_httponly, samesite
         FROM cookies`,
      )
      .all() as Array<{
      host_key: string;
      name: string;
      path: string;
      value: string;
      encrypted_value: Uint8Array | null;
      expires_unix: number;
      is_secure: number;
      is_httponly: number;
      samesite: number;
    }>;

    for (const r of rows) {
      if (!r.host_key || !r.name) continue;
      let val = r.value || '';
      if (!val && r.encrypted_value && aesKey) {
        try {
          const dec = decryptOmniCookieValue(r.encrypted_value, r.host_key, aesKey);
          if (dec !== null) val = dec;
        } catch {
          continue;
        }
      }
      if (!val && r.encrypted_value && r.encrypted_value.length > 0) continue;

      const isSecure = Boolean(r.is_secure) || r.name.startsWith('__Secure-') || r.name.startsWith('__Host-');
      const exp = Number.isFinite(r.expires_unix) && r.expires_unix > 0 ? Math.min(Math.floor(r.expires_unix), 2366841600) : -1;
      const ss = mapSameSite(Number(r.samesite), isSecure);
      const entry: StandardCookie = {
        name: r.name,
        value: val,
        domain: r.host_key,
        path: r.path || '/',
        expires: exp,
        httpOnly: Boolean(r.is_httponly),
        secure: isSecure,
      };
      if (ss) entry.sameSite = ss;
      results.push(entry);
    }
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {}
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      try {
        if (existsSync(tmpBase + suffix)) unlinkSync(tmpBase + suffix);
      } catch {}
    }
  }

  return results;
}

/**
 * Finds running Omnilogin browser CDP ports mapped by user-data-dir folder name,
 * so even currently-open (SQLite-locked) Omnilogin profiles can have 100% of their live cookies read safely!
 */
export async function findRunningOmniCdpPorts(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*omni-profiles*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -ExpandProperty CommandLine`,
      ],
      { timeout: 10000 },
    );
    for (const line of stdout.split(/\r?\n/)) {
      const portMatch = line.match(/--remote-debugging-port=(\d+)/i);
      const dirMatch = line.match(/omni-profiles[\\/]([^"\s]+)/i);
      if (portMatch && dirMatch) {
        map.set(dirMatch[1].toLowerCase(), Number(portMatch[1]));
      }
    }
  } catch {}
  return map;
}

export async function extractCookiesFromCdpPort(cdpPort: number): Promise<StandardCookie[]> {
  try {
    const listRes = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(4000) });
    if (!listRes.ok) return [];
    const targets = (await listRes.json()) as Array<{ type?: string; webSocketDebuggerUrl?: string }>;
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) || targets.find((t) => t.webSocketDebuggerUrl);
    if (!pageTarget?.webSocketDebuggerUrl) return [];

    // Pure read-only native WebSocket CDP call — NEVER closes or disturbs the running Omnilogin browser
    const cookies = await new Promise<any[]>((resolve) => {
      const ws = new WebSocket(pageTarget.webSocketDebuggerUrl!);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        resolve([]);
      }, 6000);

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ id: 1, method: 'Network.getAllCookies' }));
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            try { ws.close(); } catch {}
            resolve(Array.isArray(msg?.result?.cookies) ? msg.result.cookies : []);
          }
        } catch {}
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        resolve([]);
      });
    });

    return cookies
      .filter((c) => c && c.name && c.domain)
      .map((c) => ({
        name: String(c.name),
        value: String(c.value ?? ''),
        domain: String(c.domain),
        path: String(c.path || '/'),
        expires: typeof c.expires === 'number' && c.expires > 0 ? Math.floor(c.expires) : -1,
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure),
        sameSite: c.sameSite === 'Strict' ? 'Strict' : c.sameSite === 'None' && c.secure ? 'None' : 'Lax',
      }));
  } catch {
    return [];
  }
}

/**
 * Removes Omnilogin's incompatible "omni" os_crypt key and encrypted Cookies DB from DannyBrowser's
 * COPIED user-data folder (ONLY after cookies are safely stored in DannyBrowser SQLite) so standard
 * Google Chrome initializes its own valid key cleanly on first open and retains all injected cookies.
 */
export function prepareDannyUserDataForStandardChrome(dannyUserDataDir: string): boolean {
  const localStatePath = join(dannyUserDataDir, 'Local State');
  if (!existsSync(localStatePath)) return false;

  let hadOmniKey = false;
  try {
    const ls = JSON.parse(readFileSync(localStatePath, 'utf8'));
    const b64 = String(ls?.os_crypt?.encrypted_key || '');
    if (b64) {
      const raw = Buffer.from(b64, 'base64');
      if (raw.length >= 4 && raw.subarray(0, 4).toString('utf8') === 'omni') {
        hadOmniKey = true;
        delete ls.os_crypt;
        writeFileSync(localStatePath, JSON.stringify(ls), 'utf8');
      }
    }
  } catch {
    return false;
  }

  if (hadOmniKey) {
    const netDir = join(dannyUserDataDir, 'Default', 'Network');
    for (const f of ['Cookies', 'Cookies-journal', 'Cookies-wal', 'Cookies-shm']) {
      const p = join(netDir, f);
      try {
        if (existsSync(p)) rmSync(p, { force: true });
      } catch {}
    }
  }
  return hadOmniKey;
}
