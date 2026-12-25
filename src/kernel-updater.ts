// TypeScript (Node.js ESM, Windows) — Browser Kernel & Fingerprint Auto-Updater

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { APP_ROOT, getDb, getSetting, setSetting } from './db.js';
import { generateFingerprint, type FingerprintConfig } from './fingerprint.js';

const execFileAsync = promisify(execFile);

export type KernelEntry = {
  id: string;
  label: string;
  major: number;
  version: string;
  exePath: string;
  source: 'dannybrowser' | 'local-antidetect' | 'system';
  active: boolean;
  installedInApp: boolean;
};

export type KernelStatusReport = {
  activePath: string;
  activeVersion: string;
  activeMajor: number;
  autoCheckEnabled: boolean;
  lastCheckedAt: string;
  latestOnlineStable: {
    version: string;
    major: number;
    downloadUrl: string;
    source: string;
    updateAvailable: boolean;
  } | null;
  kernels: KernelEntry[];
};

const BROWSER_ROOT = join(APP_ROOT, 'browser');
const LOCAL_GEM_ROOT = join(process.env.USERPROFILE || 'C:\\Users\\Admin', '.gemlogin', 'browser');

async function readExeVersion(exePath: string): Promise<string> {
  if (!existsSync(exePath)) return '';
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-Command', `(Get-Item '${exePath.replace(/'/g, "''")}').VersionInfo.ProductVersion`],
      { timeout: 6000 },
    );
    const v = stdout.trim();
    if (/^\d+\.\d+/.test(v)) return v;
  } catch {}
  return '';
}

function majorFromVersion(ver: string, fallback = 141): number {
  const m = String(ver || '').match(/^(\d+)/);
  return m ? Number(m[1]) : fallback;
}

export function compareVersions(a: string, b: string): number {
  const pa = String(a || '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length, 4);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export async function listInstalledKernels(): Promise<KernelEntry[]> {
  const activePath = getSetting('chrome_path', '').toLowerCase();
  const list: KernelEntry[] = [];
  const seen = new Set<string>();

  // 1. DannyBrowser standalone kernels (C:\DannyBrowser\browser\chromium-*)
  if (existsSync(BROWSER_ROOT)) {
    for (const d of readdirSync(BROWSER_ROOT, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const baseDir = join(BROWSER_ROOT, d.name);
      const candidates = [
        join(baseDir, 'Chrome-bin', 'chrome.exe'),
        join(baseDir, 'chrome.exe'),
      ];
      try {
        for (const sub of readdirSync(baseDir, { withFileTypes: true })) {
          if (!sub.isDirectory()) continue;
          candidates.push(
            join(baseDir, sub.name, 'chrome.exe'),
            join(baseDir, sub.name, 'Chrome-bin', 'chrome.exe'),
          );
        }
      } catch {}
      const exe = candidates.find((c) => existsSync(c));
      if (!exe || seen.has(exe.toLowerCase())) continue;
      seen.add(exe.toLowerCase());
      const ver = (await readExeVersion(exe)) || d.name.replace(/[^0-9.]/g, '') || '141.0.0.0';
      const major = majorFromVersion(ver);
      const isUngoogled = exe.toLowerCase().includes('ungoogled-chromium');
      list.push({
        id: `app-${d.name}`,
        label: isUngoogled
          ? `Ungoogled-Chromium ${major} (DannyBrowser)`
          : `Anti-Detect Chromium ${major} (DannyBrowser)`,
        major,
        version: ver,
        exePath: exe,
        source: 'dannybrowser',
        active: exe.toLowerCase() === activePath,
        installedInApp: true,
      });
    }
  }

  // 2. Local anti-detect kernels available on machine (can be imported into DannyBrowser in 1 click)
  if (existsSync(LOCAL_GEM_ROOT)) {
    for (const d of readdirSync(LOCAL_GEM_ROOT, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const exe = join(LOCAL_GEM_ROOT, d.name, 'Chrome-bin', 'chrome.exe');
      if (!existsSync(exe) || seen.has(exe.toLowerCase())) continue;
      seen.add(exe.toLowerCase());
      const ver = (await readExeVersion(exe)) || `${d.name}.0.0.0`;
      const major = majorFromVersion(ver, Number(d.name) || 141);
      list.push({
        id: `local-${d.name}`,
        label: `Anti-Detect Chromium ${major} (Kho máy cục bộ)`,
        major,
        version: ver,
        exePath: exe,
        source: 'local-antidetect',
        active: exe.toLowerCase() === activePath,
        installedInApp: false,
      });
    }
  }

  list.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      compareVersions(b.version, a.version) ||
      Number(b.installedInApp) - Number(a.installedInApp),
  );
  return list;
}

export async function checkOnlineLatestChromium(): Promise<KernelStatusReport['latestOnlineStable']> {
  // Check Ungoogled-Chromium Windows official portable releases first (clean anti-detect base, zero Google CfT branding!)
  try {
    const res = await fetch('https://api.github.com/repos/ungoogled-software/ungoogled-chromium-windows/releases/latest', {
      headers: { 'User-Agent': 'DannyBrowser-Studio/2.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      const rel = (await res.json()) as {
        tag_name?: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      const tag = String(rel.tag_name || '');
      const verMatch = tag.match(/(\d+\.\d+\.\d+\.\d+)/);
      const version = verMatch ? verMatch[1] : tag;
      const major = majorFromVersion(version, 0);
      const zipAsset = (rel.assets || []).find((a) => /windows_x64\.zip$/i.test(a.name));
      if (major > 0 && zipAsset) {
        return {
          version,
          major,
          downloadUrl: zipAsset.browser_download_url,
          source: 'Ungoogled-Chromium Official (GitHub)',
          updateAvailable: false,
        };
      }
    }
  } catch {}

  // Fallback to Google Chrome for Testing Stable API for version visibility
  try {
    const res = await fetch('https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json', {
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      const stable = data?.channels?.Stable;
      if (stable?.version) {
        const win64 = (stable.downloads?.chrome || []).find((d: any) => d.platform === 'win64');
        return {
          version: String(stable.version),
          major: majorFromVersion(stable.version, 0),
          downloadUrl: String(win64?.url || ''),
          source: 'Chromium Stable Channel',
          updateAvailable: false,
        };
      }
    }
  } catch {}

  return null;
}

export async function getKernelStatus(checkOnline = false): Promise<KernelStatusReport> {
  const kernels = await listInstalledKernels();
  const activePath = getSetting('chrome_path', '');
  const activeKernel = kernels.find((k) => k.active);
  const activeVersion = activeKernel?.version || (await readExeVersion(activePath)) || '141.0.7390.125';
  const activeMajor = majorFromVersion(activeVersion, 141);

  setSetting('active_chrome_version', activeVersion);

  let latestOnlineStable: KernelStatusReport['latestOnlineStable'] = null;
  if (checkOnline) {
    latestOnlineStable = await checkOnlineLatestChromium();
    const now = new Date().toISOString();
    setSetting('kernel_last_checked_at', now);
    if (latestOnlineStable) {
      latestOnlineStable.updateAvailable = compareVersions(latestOnlineStable.version, activeVersion) > 0;
      setSetting('kernel_latest_cache', JSON.stringify(latestOnlineStable));
    }
  } else {
    try {
      const cached = getSetting('kernel_latest_cache', '');
      if (cached) {
        latestOnlineStable = JSON.parse(cached);
        if (latestOnlineStable) {
          latestOnlineStable.updateAvailable = compareVersions(latestOnlineStable.version, activeVersion) > 0;
        }
      }
    } catch {}
  }

  return {
    activePath,
    activeVersion,
    activeMajor,
    autoCheckEnabled: getSetting('kernel_auto_check', 'true') !== 'false',
    lastCheckedAt: getSetting('kernel_last_checked_at', ''),
    latestOnlineStable,
    kernels,
  };
}

/**
 * Switches DannyBrowser to a selected local kernel (copying into C:\DannyBrowser\browser\ if external)
 * and synchronizes ALL profiles' fingerprint chromeMajor/User-Agent cleanly to match the new kernel!
 */
export async function activateKernel(exePath: string): Promise<{ ok: boolean; activePath: string; version: string; profilesSynced: number }> {
  if (!existsSync(exePath)) throw new Error(`Không tìm thấy nhân trình duyệt tại: ${exePath}`);
  const ver = (await readExeVersion(exePath)) || '141.0.0.0';
  const major = majorFromVersion(ver, 141);

  let finalExe = exePath;
  if (!exePath.toLowerCase().startsWith(BROWSER_ROOT.toLowerCase())) {
    const srcDir = exePath.replace(/[\\/]chrome\.exe$/i, '');
    const dstDir = join(BROWSER_ROOT, `chromium-${major}`, 'Chrome-bin');
    mkdirSync(dstDir, { recursive: true });
    await execFileAsync('robocopy.exe', [srcDir, dstDir, '/E', '/MT:8', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], {
      timeout: 120000,
    }).catch((err: any) => {
      if (typeof err?.code === 'number' && err.code <= 7) return;
      throw err;
    });
    finalExe = join(dstDir, 'chrome.exe');
  }

  setSetting('chrome_path', finalExe);
  setSetting('active_chrome_version', ver);
  const profilesSynced = syncAllProfileFingerprintsToKernel(ver);
  return { ok: true, activePath: finalExe, version: ver, profilesSynced };
}

/**
 * Downloads & installs the latest online portable Chromium release (Ungoogled-Chromium x64)
 * straight into C:\DannyBrowser\browser\chromium-<major>\ and activates it!
 */
export async function downloadAndInstallLatestKernel(): Promise<{
  ok: boolean;
  alreadyLatest?: boolean;
  previousVersion: string;
  activePath: string;
  version: string;
  profilesSynced: number;
}> {
  const latest = await checkOnlineLatestChromium();
  if (!latest || !latest.downloadUrl) {
    throw new Error('Không lấy được link tải bản Chromium mới nhất từ máy chủ');
  }

  const currentPath = getSetting('chrome_path', '');
  const currentVersion = getSetting('active_chrome_version', '') || (await readExeVersion(currentPath)) || '141.0.7390.125';

  // If already running the latest (or newer) version, avoid redundant download and just ensure fingerprints are synced
  if (currentPath && existsSync(currentPath) && compareVersions(latest.version, currentVersion) <= 0) {
    const profilesSynced = syncAllProfileFingerprintsToKernel(currentVersion);
    setSetting('kernel_latest_cache', JSON.stringify({ ...latest, updateAvailable: false }));
    setSetting('kernel_last_checked_at', new Date().toISOString());
    return {
      ok: true,
      alreadyLatest: true,
      previousVersion: currentVersion,
      activePath: currentPath,
      version: currentVersion,
      profilesSynced,
    };
  }

  // Use version-scoped directory so minor/patch upgrades never collide with an open browser binary (zero EBUSY!)
  const safeVerTag = latest.version.replace(/[^0-9.]/g, '') || String(latest.major);
  const targetDir = join(BROWSER_ROOT, `chromium-${safeVerTag}`);
  const zipPath = join(BROWSER_ROOT, `download-chromium-${safeVerTag}.zip`);
  mkdirSync(BROWSER_ROOT, { recursive: true });

  const res = await fetch(latest.downloadUrl, {
    headers: { 'User-Agent': 'DannyBrowser-Studio/2.0' },
    signal: AbortSignal.timeout(300000),
  });
  if (!res.ok) throw new Error(`Tải bản cập nhật thất bại (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(zipPath, buf);

  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });
  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`],
    { timeout: 180000 },
  );
  rmSync(zipPath, { force: true });

  // Locate extracted chrome.exe (root or nested 1 level inside zip folder)
  let foundExe = join(targetDir, 'chrome.exe');
  if (!existsSync(foundExe)) {
    for (const d of readdirSync(targetDir, { withFileTypes: true })) {
      if (d.isDirectory()) {
        const c1 = join(targetDir, d.name, 'chrome.exe');
        const c2 = join(targetDir, d.name, 'Chrome-bin', 'chrome.exe');
        if (existsSync(c1)) { foundExe = c1; break; }
        if (existsSync(c2)) { foundExe = c2; break; }
      }
    }
  }
  if (!existsSync(foundExe)) {
    throw new Error('Đã giải nén nhưng không tìm thấy chrome.exe trong gói cập nhật');
  }

  const installedVersion = (await readExeVersion(foundExe)) || latest.version;
  setSetting('chrome_path', foundExe);
  setSetting('active_chrome_version', installedVersion);
  setSetting('kernel_latest_cache', JSON.stringify({ ...latest, version: installedVersion, updateAvailable: false }));
  setSetting('kernel_last_checked_at', new Date().toISOString());
  const profilesSynced = syncAllProfileFingerprintsToKernel(installedVersion);
  return {
    ok: true,
    alreadyLatest: false,
    previousVersion: currentVersion,
    activePath: foundExe,
    version: installedVersion,
    profilesSynced,
  };
}

/**
 * Updates EVERY profile's fingerprint chromeMajor & User-Agent string to match the active Chromium kernel
 * cleanly (preventing UA vs Sec-CH-UA version mismatch while keeping GPU/Screen/Seed/Cookies 100% intact!).
 */
export function syncAllProfileFingerprintsToKernel(chromeVersion?: string): number {
  const ver = (chromeVersion || getSetting('active_chrome_version', '141.0.7390.125')).trim();
  const major = String(majorFromVersion(ver, 141));
  const db = getDb();
  const rows = db.prepare(`SELECT id, os, fingerprint_json FROM profiles`).all() as Array<{
    id: number;
    os: any;
    fingerprint_json: string;
  }>;

  let updated = 0;
  for (const r of rows) {
    let fp: FingerprintConfig;
    try {
      fp = generateFingerprint(r.os || 'windows', JSON.parse(r.fingerprint_json || '{}'));
    } catch {
      fp = generateFingerprint(r.os || 'windows');
    }
    fp.chromeMajor = major;
    fp.userAgent = fp.userAgent.replace(/Chrome\/\d+\.\d+\.\d+\.\d+/g, `Chrome/${major}.0.0.0`);
    db.prepare(`UPDATE profiles SET fingerprint_json = ? WHERE id = ?`).run(JSON.stringify(fp), r.id);
    updated++;
  }
  return updated;
}

let kernelCheckTimer: NodeJS.Timeout | null = null;
export function startKernelAutoCheckLoop(): void {
  if (kernelCheckTimer) return;
  const runCheck = () => {
    if (getSetting('kernel_auto_check', 'true') === 'false') return;
    const last = getSetting('kernel_last_checked_at', '');
    const ageHours = last ? (Date.now() - new Date(last).getTime()) / 3600_000 : 999;
    if (ageHours >= 12) {
      void getKernelStatus(true).catch(() => {});
    }
  };
  setTimeout(runCheck, 15_000);
  kernelCheckTimer = setInterval(runCheck, 6 * 3600_000);
}
