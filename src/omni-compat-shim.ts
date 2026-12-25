// TypeScript (Node.js ESM, Windows) — 1:1 Omnilogin Runtime Shim & Production Script Runner inside DannyBrowser

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { APP_ROOT, getProfile, getSetting } from './db.js';
import { closeProfile, openProfile, type NetworkOverride } from './browser-manager.js';
import { recordKeywordSerpFeedback } from './codex-sync/round-keyword-planner.js';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function readEnvFallback(key: string): string {
  const fromEnv = (process.env[key] || '').trim();
  if (fromEnv) return fromEnv;
  for (const p of [join(APP_ROOT, '.env'), 'C:\\Codex\\.env']) {
    if (!existsSync(p)) continue;
    try {
      const raw = readFileSync(p, 'utf8');
      const m = raw.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)\\s*$`, 'm'));
      if (m) return m[1].trim().replace(/\r$/, '');
    } catch {}
  }
  return '';
}

export function buildOmniServicesShim(profile: { id: number; name: string; os: string }) {
  const writeData = (filePath: string, content: unknown) => {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, typeof content === 'string' ? content : JSON.stringify(content, null, 2), 'utf8');
    return true;
  };
  return {
    file: {
      read: async (filePath: string) => readFileSync(filePath, 'utf8'),
      write: async (filePath: string, content: string) => writeData(filePath, content),
      export: async (data: unknown, opts?: { path?: string; format?: string; onConflict?: string } | string) => {
        const targetPath = typeof opts === 'string' ? opts : String(opts?.path || '');
        if (!targetPath) return false;
        const formatted = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        return writeData(targetPath, formatted);
      },
      exists: async (filePath: string) => existsSync(filePath),
    },
    profile: {
      info: async () => ({ id: profile.id, name: profile.name, os: profile.os }),
    },
    notify: async (_msg: string) => true,
  };
}

export type CodexScriptRunResult = {
  ok: boolean;
  profileId: number;
  profileName: string;
  elapsedMs: number;
  output?: any;
  error?: string;
};

/**
 * Runs ANY of Danny's 1:1 Omnilogin/Codex scripts (khaihoan-derma-rank-qa.js, index-url-khaihoanderma.js,
 * index-url-khaihoanpharma.js, google-map-traffic-derma.js) natively inside DannyBrowser Studio — ZERO Omnilogin needed!
 */
export async function runCodexScriptOnDannyProfile(input: {
  scriptFile: string;
  profileId: number;
  windowMode?: 'tile' | 'normal' | 'hidden';
  params?: Record<string, unknown>;
  closeAfter?: boolean;
  networkOverride?: NetworkOverride;
  useSystemChrome?: boolean;
  onLog?: (msg: string) => void;
}): Promise<CodexScriptRunResult> {
  const startedAt = Date.now();
  const profile = getProfile(input.profileId);
  if (!profile) {
    return { ok: false, profileId: input.profileId, profileName: String(input.profileId), elapsedMs: 0, error: `Profile #${input.profileId} không tồn tại` };
  }

  const scriptPath = join(APP_ROOT, 'exports', input.scriptFile);
  if (!existsSync(scriptPath)) {
    return { ok: false, profileId: profile.id, profileName: profile.name, elapsedMs: 0, error: `Không tìm thấy script ${input.scriptFile}` };
  }

  const exportPath =
    input.scriptFile === 'khaihoan-derma-rank-qa.js'
      ? `C:\\Users\\Admin\\Desktop\\key_derma\\danny-rank-qa-output-p${profile.id}.json`
      : `C:\\Users\\Admin\\Desktop\\key_derma\\danny-script-output-p${profile.id}.json`;

  const deepseekApiKey = getSetting('deepseek_api_key', '').trim() || readEnvFallback('DEEPSEEK_API_KEY');
  const deepseekModel = getSetting('deepseek_model', 'deepseek-chat').trim() || readEnvFallback('DEEPSEEK_MODEL') || 'deepseek-chat';

  const hardTimeoutMs = 22 * 60 * 1000;
  let timer: NodeJS.Timeout | undefined;
  let opened = false;
  try {
    const session = await openProfile(profile.id, {
      windowMode: input.windowMode || 'hidden',
      skipStartupUrl: true,
      networkOverride: input.networkOverride,
      useSystemChrome: input.useSystemChrome,
    });
    opened = true;

    const code = readFileSync(scriptPath, 'utf8');
    const runner = new AsyncFunction('page', 'omni', '__params', code);
    const services = buildOmniServicesShim({ id: profile.id, name: profile.name, os: profile.os });

    await Promise.race([
      runner(session.page, services, {
        profileId: profile.id,
        profileName: profile.name,
        exportPath,
        skipGscIndex: true,
        deepseekApiKey,
        deepseekModel,
        reporter: (evt: any) => {
          if (input.onLog && evt?.step) input.onLog(`[P${profile.name}] ${evt.step}`);
        },
        ...(input.params || {}),
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Watchdog Timeout > 22 phút (Profile ${profile.name})`)), hardTimeoutMs);
      }),
    ]);

    let output: any = null;
    if (existsSync(exportPath)) {
      try {
        output = JSON.parse(readFileSync(exportPath, 'utf8'));
      } catch {}
    }

    // Feed real SERP outcome directly into shared keyword-feedback.json
    if (output?.derma?.keyword && output.derma.trafficChannel !== 'direct_brand') {
      void recordKeywordSerpFeedback('derma', String(output.derma.keyword), {
        foundOnSerp: Boolean((output.derma.googleRank && output.derma.googleRank > 0) || output.derma.targetResult?.url),
        rank: Number(output.derma.googleRank || 0),
      });
    }
    if (output?.pharma?.keyword && output.pharma.trafficChannel !== 'direct_brand') {
      void recordKeywordSerpFeedback('pharma', String(output.pharma.keyword), {
        foundOnSerp: Boolean((output.pharma.googleRank && output.pharma.googleRank > 0) || output.pharma.targetResult?.url),
        rank: Number(output.pharma.googleRank || 0),
      });
    }

    return {
      ok: true,
      profileId: profile.id,
      profileName: profile.name,
      elapsedMs: Date.now() - startedAt,
      output,
    };
  } catch (err: any) {
    return {
      ok: false,
      profileId: profile.id,
      profileName: profile.name,
      elapsedMs: Date.now() - startedAt,
      error: err?.message || String(err),
    };
  } finally {
    if (timer) clearTimeout(timer);
    if (opened && input.closeAfter !== false) {
      await closeProfile(profile.id).catch(() => {});
    }
  }
}
