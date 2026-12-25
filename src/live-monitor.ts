// TypeScript (Node.js ESM, Windows) — Live Multi-Screen Preview & Traffic/SEO Analytics Aggregator

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getActivePage, listRunningSessions } from './browser-manager.js';
import { getTelegramStatus } from './telegram-controller.js';

const KEY_DERMA_DIR = 'C:\\Users\\Admin\\Desktop\\key_derma';

type CachedShot = { dataUrl: string; capturedAt: number; title: string; url: string };
const shotCache = new Map<number, CachedShot>();

async function captureThrottledShot(profileId: number): Promise<CachedShot | null> {
  const cached = shotCache.get(profileId);
  if (cached && Date.now() - cached.capturedAt < 4500) {
    return cached;
  }
  const page = getActivePage(profileId);
  if (!page || page.isClosed()) return null;
  const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([p.catch(() => fallback), new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

  try {
    const [buf, title] = await Promise.all([
      withTimeout(page.screenshot({ type: 'jpeg', quality: 45, timeout: 2200 }), 2500, null as Buffer | null),
      withTimeout(page.title(), 1200, ''),
    ]);
    const url = page.url();
    if (!buf) return cached || null;
    const next: CachedShot = {
      dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`,
      capturedAt: Date.now(),
      title: String(title || '').slice(0, 80),
      url: String(url || '').slice(0, 140),
    };
    shotCache.set(profileId, next);
    return next;
  } catch {
    return cached || null;
  }
}

export type TrafficStatRow = {
  profileId: number;
  updatedAt: string;
  dermaChannel: string;
  dermaKeyword: string;
  dermaRank: number;
  dermaPages: number;
  pharmaChannel: string;
  pharmaKeyword: string;
  pharmaRank: number;
  pharmaPages: number;
};

function readRecentTrafficStats(): {
  rows: TrafficStatRow[];
  totals: {
    profilesReported: number;
    dermaPages: number;
    pharmaPages: number;
    dermaSerpHits: number;
    pharmaSerpHits: number;
  };
} {
  const rows: TrafficStatRow[] = [];
  let dermaPages = 0;
  let pharmaPages = 0;
  let dermaSerpHits = 0;
  let pharmaSerpHits = 0;

  if (existsSync(KEY_DERMA_DIR)) {
    const files = readdirSync(KEY_DERMA_DIR).filter((f) => /^(danny-rank-qa-output|rank-qa-output)-p\d+\.json$/i.test(f));
    const seen = new Map<number, { mtime: number; path: string }>();
    for (const f of files) {
      const m = f.match(/-p(\d+)\.json$/i);
      if (!m) continue;
      const pid = Number(m[1]);
      const full = join(KEY_DERMA_DIR, f);
      try {
        const mtime = statSync(full).mtimeMs;
        const prev = seen.get(pid);
        if (!prev || mtime > prev.mtime) seen.set(pid, { mtime, path: full });
      } catch {}
    }

    for (const [pid, info] of seen.entries()) {
      try {
        const j = JSON.parse(readFileSync(info.path, 'utf8'));
        const dp = Number(j?.derma?.siteAudit?.visitedPages?.length || j?.derma?.pagesVisited || j?.derma?.pages || 0);
        const pp = Number(j?.pharma?.siteAudit?.visitedPages?.length || j?.pharma?.pagesVisited || j?.pharma?.pages || 0);
        const dr = Number(j?.derma?.googleRank || 0);
        const pr = Number(j?.pharma?.googleRank || 0);
        dermaPages += dp;
        pharmaPages += pp;
        if (dr > 0) dermaSerpHits++;
        if (pr > 0) pharmaSerpHits++;
        rows.push({
          profileId: pid,
          updatedAt: new Date(info.mtime).toISOString(),
          dermaChannel: String(j?.derma?.trafficChannel || '—'),
          dermaKeyword: String(j?.derma?.keyword || '—').slice(0, 60),
          dermaRank: dr,
          dermaPages: dp,
          pharmaChannel: String(j?.pharma?.trafficChannel || '—'),
          pharmaKeyword: String(j?.pharma?.keyword || '—').slice(0, 60),
          pharmaRank: pr,
          pharmaPages: pp,
        });
      } catch {}
    }
  }

  rows.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return {
    rows: rows.slice(0, 30),
    totals: {
      profilesReported: rows.length,
      dermaPages,
      pharmaPages,
      dermaSerpHits,
      pharmaSerpHits,
    },
  };
}

export async function getLiveMonitorSnapshot(includeScreenshots = true) {
  const running = listRunningSessions();
  const screens = await Promise.all(
    running.map(async (s) => {
      const shot = includeScreenshots ? await captureThrottledShot(s.profileId) : null;
      return {
        profileId: s.profileId,
        profileName: s.profileName,
        cdpPort: s.cdpPort,
        pid: s.pid,
        startedAt: s.startedAt,
        url: shot?.url || s.url || 'about:blank',
        title: shot?.title || `Profile ${s.profileName}`,
        screenshot: shot?.dataUrl || '',
      };
    }),
  );

  // Prune stale cache entries
  const activeIds = new Set(running.map((r) => r.profileId));
  for (const k of shotCache.keys()) {
    if (!activeIds.has(k)) shotCache.delete(k);
  }

  return {
    timestamp: new Date().toISOString(),
    runningCount: running.length,
    telegram: getTelegramStatus(),
    screens,
    traffic: readRecentTrafficStats(),
  };
}
