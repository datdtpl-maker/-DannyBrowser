// TypeScript (Node.js ESM, Windows) — Unified HTTP REST API, SSE Log Stream, Native MCP (/mcp) & Web UI Server

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import {
  APP_ROOT,
  createGroup,
  createProfile,
  createProxy,
  createSchedule,
  createWorkflow,
  deleteGroup,
  deleteProfile,
  deleteProxy,
  deleteSchedule,
  deleteWorkflow,
  getAllSettings,
  getDb,
  getProfile,
  getProxy,
  getWorkflow,
  listGroups,
  listProfiles,
  listProxies,
  listSchedules,
  listWorkflowRuns,
  listWorkflows,
  setSetting,
  updateGroup,
  updateProfile,
  updateProxyHealth,
  updateSchedule,
  updateWorkflow,
} from './db.js';
import {
  closeAllProfiles,
  closeProfile,
  deleteProfileDataDir,
  getDomSnapshot,
  getProfileCookies,
  listRunningSessions,
  openProfile,
  setProfileCookies,
} from './browser-manager.js';
import { generateFingerprint, type OsType } from './fingerprint.js';
import { checkProxyLive, rotateProxyIp } from './proxy-tunnel.js';
import {
  getBatchState,
  runWorkflowBatch,
  runWorkflowOnProfile,
  runnerEvents,
  startSchedulerLoop,
  stopActiveBatch,
} from './workflow-runner.js';
import { generateWorkflowWithAi } from './ai-assistant.js';
import { MCP_TOOLS, handleMcpHttpRequest } from './mcp-server.js';
import { migrateAllFromOmnilogin, syncAllCookiesFromOmnilogin } from './omni-migrator.js';
import { runCodexScriptOnDannyProfile } from './omni-compat-shim.js';
import {
  autoStartTelegramIfConfigured,
  getAutoHealStatus,
  getTelegramStatus,
  resolveAutoHealAndResume,
  sendTelegramAlertIfRunning,
  startTelegramBot,
  stopTelegramBot,
} from './telegram-controller.js';
import {
  activateKernel,
  downloadAndInstallLatestKernel,
  getKernelStatus,
  startKernelAutoCheckLoop,
  syncAllProfileFingerprintsToKernel,
} from './kernel-updater.js';
import { getOmniLiveLinkStatus, runOmniIncrementalSync, startOmniLiveSyncLoop } from './omni-live-sync.js';
import { addExtension, deleteExtension, listExtensions, updateExtension } from './extensions.js';
import { generateTotpCode, normalizeTotpSecret } from './totp.js';
import { getLiveMonitorSnapshot } from './live-monitor.js';
import {
  checkAllProfilesLiveHttp,
  checkProfileCookieLiveHttp,
  cookieHealthEvents,
  getCookieHealthStatus,
  setProfileLoginStatus,
  startRealtimeCookieMonitorLoop,
} from './cookie-health.js';

const PORT = Number(process.env.DANNY_BROWSER_PORT || 45454);
const HOST = process.env.DANNY_BROWSER_HOST || '127.0.0.1';
const PUBLIC_DIR = join(APP_ROOT, 'public');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(payload));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10 * 1024 * 1024) {
        req.destroy(new Error('Body too large'));
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function parseProxyLine(line: string): {
  protocol: 'http' | 'https' | 'socks5';
  host: string;
  port: number;
  username: string;
  password: string;
} | null {
  const clean = line.trim();
  if (!clean || clean.startsWith('#')) return null;

  // Support protocol://user:pass@host:port OR host:port:user:pass OR host:port
  if (/^(https?|socks5):\/\//i.test(clean)) {
    try {
      const u = new URL(clean);
      const protocol = u.protocol.replace(':', '').toLowerCase() as 'http' | 'https' | 'socks5';
      const port = Number(u.port || (protocol === 'https' ? 443 : 80));
      if (!u.hostname || !port) return null;
      return {
        protocol,
        host: u.hostname,
        port,
        username: decodeURIComponent(u.username || ''),
        password: decodeURIComponent(u.password || ''),
      };
    } catch {
      return null;
    }
  }

  let protocol: 'http' | 'https' | 'socks5' = 'http';
  let rest = clean;
  if (/^socks5:/i.test(rest)) {
    protocol = 'socks5';
    rest = rest.replace(/^socks5:\/?\/?/i, '');
  }
  const parts = rest.split(':');
  if (parts.length < 2) return null;
  const host = parts[0].trim();
  const port = Number(parts[1]);
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return {
    protocol,
    host,
    port,
    username: (parts[2] || '').trim(),
    password: parts.slice(3).join(':').trim(),
  };
}

function serveStatic(pathname: string, res: ServerResponse): boolean {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  if (rel.includes('..')) return false;
  const filePath = join(PUBLIC_DIR, rel);
  if (!existsSync(filePath)) return false;
  const ext = extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  });
  res.end(readFileSync(filePath));
  return true;
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const path = url.pathname;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, mcp-session-id',
    });
    res.end();
    return;
  }

  // Native MCP endpoint for Antigravity / Claude / Cursor / AI Agents
  if (path === '/mcp' && method === 'POST') {
    const raw = await readBody(req);
    await handleMcpHttpRequest(req, res, raw);
    return;
  }

  // Live SSE log & batch event stream
  if (path === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`event: batch\ndata: ${JSON.stringify(getBatchState())}\n\n`);
    res.write(`event: cookie-batch\ndata: ${JSON.stringify(getCookieHealthStatus())}\n\n`);
    const onLog = (evt: unknown) => res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
    const onBatch = (st: unknown) => res.write(`event: batch\ndata: ${JSON.stringify(st)}\n\n`);
    const onCk = (evt: unknown) => res.write(`event: cookie-health\ndata: ${JSON.stringify(evt)}\n\n`);
    const onCkBatch = (st: unknown) => res.write(`event: cookie-batch\ndata: ${JSON.stringify(st)}\n\n`);
    runnerEvents.on('log', onLog);
    runnerEvents.on('batch', onBatch);
    cookieHealthEvents.on('profile-checked', onCk);
    cookieHealthEvents.on('batch-progress', onCkBatch);
    const keepAlive = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      runnerEvents.off('log', onLog);
      runnerEvents.off('batch', onBatch);
      cookieHealthEvents.off('profile-checked', onCk);
      cookieHealthEvents.off('batch-progress', onCkBatch);
    });
    return;
  }

  const readJson = async <T = any>(): Promise<T> => {
    const raw = await readBody(req);
    return raw.trim() ? (JSON.parse(raw) as T) : ({} as T);
  };

  // --- Overview ---
  if (path === '/api/overview' && method === 'GET') {
    const profiles = listProfiles();
    const proxies = listProxies();
    const groups = listGroups();
    const workflows = listWorkflows();
    const running = listRunningSessions();
    return sendJson(res, 200, {
      app: 'DannyBrowser Studio',
      version: '1.0.0',
      profileLimit: 'UNLIMITED',
      mcpUrl: `http://${HOST}:${PORT}/mcp`,
      mcpToolsCount: MCP_TOOLS.length,
      counts: {
        profiles: profiles.length,
        running: running.length,
        groups: groups.length,
        proxies: proxies.length,
        proxiesAlive: proxies.filter((p) => p.status === 'alive').length,
        workflows: workflows.length,
      },
      running,
      batch: getBatchState(),
    });
  }

  // --- MCP info ---
  if (path === '/api/mcp/info' && method === 'GET') {
    return sendJson(res, 200, {
      endpoint: `http://${HOST}:${PORT}/mcp`,
      protocol: 'Streamable HTTP JSON-RPC 2.0',
      tools: MCP_TOOLS,
    });
  }

  // --- Settings ---
  if (path === '/api/settings' && method === 'GET') {
    const all = getAllSettings();
    return sendJson(res, 200, {
      ...all,
      deepseek_api_key_masked: all.deepseek_api_key ? `${all.deepseek_api_key.slice(0, 6)}...${all.deepseek_api_key.slice(-4)}` : '',
    });
  }
  if (path === '/api/settings' && method === 'POST') {
    const body = await readJson<Record<string, string>>();
    for (const [k, v] of Object.entries(body)) {
      if (typeof v === 'string') setSetting(k, v);
    }
    return sendJson(res, 200, { ok: true, settings: getAllSettings() });
  }

  // --- Groups ---
  if (path === '/api/groups' && method === 'GET') return sendJson(res, 200, listGroups());
  if (path === '/api/groups' && method === 'POST') {
    const b = await readJson<{ name: string; color?: string; description?: string }>();
    if (!b.name?.trim()) return sendJson(res, 400, { error: 'Thiếu tên nhóm' });
    return sendJson(res, 201, createGroup(b.name, b.color || '#2563eb', b.description || ''));
  }
  const grpMatch = path.match(/^\/api\/groups\/(\d+)$/);
  if (grpMatch && (method === 'PUT' || method === 'PATCH')) {
    const b = await readJson<{ name?: string; color?: string; description?: string }>();
    const updated = updateGroup(Number(grpMatch[1]), b);
    return updated ? sendJson(res, 200, updated) : sendJson(res, 404, { error: 'Không tìm thấy nhóm' });
  }
  if (grpMatch && method === 'DELETE') {
    return sendJson(res, 200, { deleted: deleteGroup(Number(grpMatch[1])) });
  }

  // --- Proxies ---
  if (path === '/api/proxies' && method === 'GET') return sendJson(res, 200, listProxies());
  if (path === '/api/proxies' && method === 'POST') {
    const b = await readJson<any>();
    if (b.bulkText) {
      const lines = String(b.bulkText).split(/\r?\n/);
      const created = [];
      for (const l of lines) {
        const parsed = parseProxyLine(l);
        if (parsed) created.push(createProxy(parsed));
      }
      return sendJson(res, 201, { count: created.length, items: created });
    }
    if (!b.host || !b.port) return sendJson(res, 400, { error: 'Thiếu host hoặc port' });
    return sendJson(res, 201, createProxy(b));
  }
  const prxCheck = path.match(/^\/api\/proxies\/(\d+)\/check$/);
  if (prxCheck && method === 'POST') {
    const pr = getProxy(Number(prxCheck[1]));
    if (!pr) return sendJson(res, 404, { error: 'Không tìm thấy proxy' });
    const result = await checkProxyLive(pr);
    updateProxyHealth(pr.id, {
      status: result.alive ? 'alive' : 'dead',
      last_ip: result.ip,
      country: result.country,
      latency_ms: result.latencyMs,
    });
    return sendJson(res, 200, { ...result, proxy: getProxy(pr.id) });
  }
  const prxRot = path.match(/^\/api\/proxies\/(\d+)\/rotate$/);
  if (prxRot && method === 'POST') {
    const pr = getProxy(Number(prxRot[1]));
    if (!pr) return sendJson(res, 404, { error: 'Không tìm thấy proxy' });
    return sendJson(res, 200, await rotateProxyIp(pr));
  }
  const prxDel = path.match(/^\/api\/proxies\/(\d+)$/);
  if (prxDel && method === 'DELETE') {
    return sendJson(res, 200, { deleted: deleteProxy(Number(prxDel[1])) });
  }

  // --- Profiles (UNLIMITED) ---
  if (path === '/api/profiles' && method === 'GET') {
    const groupId = url.searchParams.get('groupId') ? Number(url.searchParams.get('groupId')) : null;
    const search = url.searchParams.get('search') || '';
    return sendJson(res, 200, listProfiles({ groupId, search }));
  }
  if (path === '/api/profiles' && method === 'POST') {
    const b = await readJson<any>();
    const count = Math.max(1, Math.min(500, Number(b.count || 1)));
    if (count > 1) {
      const prefix = String(b.name || 'Profile').trim();
      const startNum = Number(b.startNumber || 1);
      const osPool: OsType[] = b.os === 'random' ? ['windows', 'macos', 'android'] : [b.os || 'windows'];
      const created = [];
      for (let i = 0; i < count; i++) {
        const os = osPool[i % osPool.length];
        created.push(
          createProfile({
            name: `${prefix} ${startNum + i}`,
            group_id: b.group_id ?? null,
            proxy_id: b.proxy_id ?? null,
            os,
            notes: b.notes || '',
            tags: b.tags || '',
            startup_url: b.startup_url || '',
          }),
        );
      }
      return sendJson(res, 201, { count: created.length, items: created });
    }
    if (!b.name?.trim()) return sendJson(res, 400, { error: 'Thiếu tên profile' });
    return sendJson(res, 201, createProfile(b));
  }
  if (path === '/api/profiles/fingerprint/preview' && method === 'POST') {
    const b = await readJson<{ os?: OsType }>();
    return sendJson(res, 200, generateFingerprint(b.os || 'windows'));
  }
  if (path === '/api/profiles/close-all' && method === 'POST') {
    const closed = await closeAllProfiles();
    return sendJson(res, 200, { closed });
  }
  if (path === '/api/profiles/bulk-move-group' && method === 'POST') {
    const b = await readJson<{ profileIds: number[]; groupId: number | null }>();
    const ids = Array.isArray(b.profileIds) ? b.profileIds.map(Number).filter((n) => n > 0) : [];
    if (ids.length === 0) return sendJson(res, 400, { error: 'Chưa chọn profile nào' });
    const stmt = getDb().prepare(`UPDATE profiles SET group_id = ? WHERE id = ?`);
    let moved = 0;
    for (const pid of ids) {
      moved += Number(stmt.run(b.groupId ?? null, pid).changes);
    }
    return sendJson(res, 200, { ok: true, moved });
  }
  if (path === '/api/profiles/bulk-login-status' && method === 'POST') {
    const b = await readJson<{ profileIds: number[]; status: 'logged_in' | 'need_login' | 'need_phone' | 'need_device' | 'dead_account' }>();
    const ids = Array.isArray(b.profileIds) ? b.profileIds.map(Number).filter((n) => n > 0) : [];
    if (ids.length === 0) return sendJson(res, 400, { error: 'Chưa chọn profile nào' });
    const st =
      b.status === 'need_phone' || b.status === 'need_device' || b.status === 'dead_account' || b.status === 'logged_in'
        ? b.status
        : 'need_login';
    for (const pid of ids) {
      setProfileLoginStatus(pid, st);
    }
    return sendJson(res, 200, { ok: true, updated: ids.length, status: st });
  }
  if (path === '/api/profiles/bulk-assign-proxy' && method === 'POST') {
    const b = await readJson<{ profileIds: number[]; mode?: 'round-robin' | 'specific' | 'direct'; proxyId?: number | null }>();
    const ids = Array.isArray(b.profileIds) ? b.profileIds.map(Number).filter((n) => n > 0) : [];
    if (ids.length === 0) return sendJson(res, 400, { error: 'Chưa chọn profile nào' });
    const mode = b.mode || 'round-robin';
    const stmt = getDb().prepare(`UPDATE profiles SET proxy_id = ? WHERE id = ?`);
    let updated = 0;

    if (mode === 'direct') {
      for (const pid of ids) updated += Number(stmt.run(null, pid).changes);
      return sendJson(res, 200, { ok: true, updated, mode });
    }
    if (mode === 'specific') {
      const pidTarget = b.proxyId ? Number(b.proxyId) : null;
      for (const pid of ids) updated += Number(stmt.run(pidTarget, pid).changes);
      return sendJson(res, 200, { ok: true, updated, mode, proxyId: pidTarget });
    }
    const proxies = listProxies();
    const alive = proxies.filter((p) => p.status === 'alive');
    const pool = alive.length > 0 ? alive : proxies;
    if (pool.length === 0) {
      return sendJson(res, 400, { error: 'Kho proxy đang trống — hãy thêm proxy ở tab Quản lý Proxy trước' });
    }
    for (let i = 0; i < ids.length; i++) {
      updated += Number(stmt.run(pool[i % pool.length].id, ids[i]).changes);
    }
    return sendJson(res, 200, { ok: true, updated, mode: 'round-robin', proxyPoolCount: pool.length });
  }
  if (path === '/api/profiles/bulk-import-accounts' && method === 'POST') {
    const b = await readJson<{
      accountsText: string;
      groupId?: number | null;
      newGroupName?: string;
      namePrefix?: string;
      os?: OsType;
      proxyMode?: 'round-robin' | 'direct' | 'specific';
      proxyId?: number | null;
      startupUrl?: string;
    }>();
    const rawLines = String(b.accountsText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (rawLines.length === 0) {
      return sendJson(res, 400, { error: 'Hãy dán ít nhất 1 dòng tài khoản (email|password|recovery|2fa)' });
    }

    let targetGroupId: number | null = b.groupId ?? null;
    if (!targetGroupId && b.newGroupName?.trim()) {
      const grp = createGroup(b.newGroupName.trim(), '#059669', 'Nhóm tạo từ nhập danh sách Gmail');
      targetGroupId = grp.id;
    }

    const proxies = listProxies();
    const existingCount = listProfiles().length;
    const created: any[] = [];
    const now = new Date().toISOString();

    for (let i = 0; i < rawLines.length; i++) {
      const parts = rawLines[i].split(/[|\t;]/).map((s) => s.trim());
      // Support email:password fallback when no pipe/tab separator
      const email = parts[0].includes(':') && parts.length === 1 ? parts[0].split(':')[0].trim() : parts[0];
      const password = parts[0].includes(':') && parts.length === 1 ? parts[0].split(':').slice(1).join(':').trim() : (parts[1] || '');
      const recovery = parts[2] || '';
      const rawTotp = parts[3] || '';
      const totpClean = normalizeTotpSecret(rawTotp);
      if (!email) continue;

      let assignedProxyId: number | null = null;
      if (b.proxyMode === 'specific' && b.proxyId) {
        assignedProxyId = Number(b.proxyId);
      } else if (b.proxyMode !== 'direct' && proxies.length > 0) {
        assignedProxyId = proxies[i % proxies.length].id;
      }

      const profName = b.namePrefix?.trim()
        ? `${b.namePrefix.trim()} ${existingCount + i + 1}`
        : `${existingCount + i + 1} - ${email.split('@')[0]}`;

      const prof = createProfile({
        name: profName,
        group_id: targetGroupId,
        proxy_id: assignedProxyId,
        os: b.os || 'windows',
        notes: recovery ? `Recovery: ${recovery}` : `Imported Gmail`,
        tags: `gmail:${email}`,
        startup_url: b.startupUrl?.trim() || 'https://accounts.google.com/',
      });

      getDb()
        .prepare(`UPDATE profiles SET account_email = ?, account_password = ?, totp_secret = ?, login_status = 'need_login' WHERE id = ?`)
        .run(email, password, totpClean, prof.id);

      if (totpClean.length >= 8) {
        getDb()
          .prepare(`INSERT INTO totp_entries (label, issuer, account, secret, profile_id, created_at) VALUES (?, 'Google', ?, ?, ?, ?)`)
          .run(`Gmail #${prof.id}`, email, totpClean, prof.id, now);
      }
      created.push({ id: prof.id, name: prof.name, email, proxy_id: assignedProxyId, has2fa: totpClean.length >= 8 });
    }

    return sendJson(res, 201, { ok: true, count: created.length, groupId: targetGroupId, items: created });
  }
  const profCheckLogin = path.match(/^\/api\/profiles\/(\d+)\/check-login$/);
  if (profCheckLogin && method === 'POST') {
    const pid = Number(profCheckLogin[1]);
    const wasRunning = listRunningSessions().some((s) => s.profileId === pid);
    const sess = await openProfile(pid, { windowMode: wasRunning ? 'tile' : 'hidden', skipStartupUrl: true });
    try {
      await sess.page.goto('https://www.google.com/', { waitUntil: 'domcontentloaded', timeout: 25000 });
      await sess.page.waitForTimeout(1200);
      const resEval = await sess.page.evaluate(() => {
        const acc = document.querySelector('a[href*="SignOutOptions"], a[aria-label*="@"]');
        const signIn = document.querySelector('a[href*="ServiceLogin"]');
        return { acc: acc ? acc.getAttribute('aria-label') : null, signIn: Boolean(signIn) };
      });
      const emailMatch = String(resEval.acc || '').match(/[a-zA-Z0-9._%+-]+@gmail\.com/i);
      const loggedIn = Boolean(resEval.acc && !resEval.signIn);
      getDb()
        .prepare(`UPDATE profiles SET login_status = ?, account_email = COALESCE(NULLIF(?, ''), account_email) WHERE id = ?`)
        .run(loggedIn ? 'logged_in' : 'need_login', emailMatch ? emailMatch[0].toLowerCase() : '', pid);
      if (!wasRunning) await closeProfile(pid);
      return sendJson(res, 200, { ok: true, profileId: pid, loggedIn, accountLabel: resEval.acc || '', email: emailMatch ? emailMatch[0] : '' });
    } catch (err: any) {
      if (!wasRunning) await closeProfile(pid).catch(() => {});
      return sendJson(res, 500, { error: err?.message || String(err) });
    }
  }
  const profIdMatch = path.match(/^\/api\/profiles\/(\d+)$/);
  if (profIdMatch && method === 'GET') {
    const p = getProfile(Number(profIdMatch[1]));
    if (!p) return sendJson(res, 404, { error: 'Không tìm thấy profile' });
    return sendJson(res, 200, p);
  }
  if (profIdMatch && (method === 'PUT' || method === 'PATCH')) {
    const b = await readJson<any>();
    const id = Number(profIdMatch[1]);
    if (b.regenerateFingerprint) {
      const curr = getProfile(id);
      b.fingerprint_json = JSON.stringify(generateFingerprint(b.os || curr?.os || 'windows'));
      delete b.regenerateFingerprint;
    } else if (b.fingerprint && typeof b.fingerprint === 'object') {
      b.fingerprint_json = JSON.stringify(b.fingerprint);
      delete b.fingerprint;
    }
    const updated = updateProfile(id, b);
    if (!updated) return sendJson(res, 404, { error: 'Không tìm thấy profile' });
    return sendJson(res, 200, updated);
  }
  if (profIdMatch && method === 'DELETE') {
    const id = Number(profIdMatch[1]);
    await closeProfile(id);
    deleteProfileDataDir(id);
    return sendJson(res, 200, { deleted: deleteProfile(id) });
  }
  const profOpen = path.match(/^\/api\/profiles\/(\d+)\/open$/);
  if (profOpen && method === 'POST') {
    const b = await readJson<{ windowMode?: 'tile' | 'normal' | 'hidden'; skipStartupUrl?: boolean }>();
    const s = await openProfile(Number(profOpen[1]), b);
    return sendJson(res, 200, {
      ok: true,
      profileId: s.profileId,
      profileName: s.profileName,
      cdpPort: s.cdpPort,
      wsEndpoint: s.wsEndpoint,
      pid: s.pid,
    });
  }
  const profClose = path.match(/^\/api\/profiles\/(\d+)\/close$/);
  if (profClose && method === 'POST') {
    return sendJson(res, 200, { closed: await closeProfile(Number(profClose[1])) });
  }
  const profClone = path.match(/^\/api\/profiles\/(\d+)\/clone$/);
  if (profClone && method === 'POST') {
    const src = getProfile(Number(profClone[1]));
    if (!src) return sendJson(res, 404, { error: 'Không tìm thấy profile gốc' });
    const cloned = createProfile({
      name: `${src.name} (Copy)`,
      group_id: src.group_id,
      proxy_id: src.proxy_id,
      os: src.os,
      notes: src.notes,
      tags: src.tags,
      startup_url: src.startup_url,
    });
    return sendJson(res, 201, cloned);
  }
  const profCookies = path.match(/^\/api\/profiles\/(\d+)\/cookies$/);
  if (profCookies && method === 'GET') {
    return sendJson(res, 200, await getProfileCookies(Number(profCookies[1])));
  }
  if (profCookies && method === 'POST') {
    const b = await readJson<{ cookies: any[] }>();
    await setProfileCookies(Number(profCookies[1]), Array.isArray(b.cookies) ? b.cookies : []);
    return sendJson(res, 200, { ok: true });
  }
  const profDom = path.match(/^\/api\/profiles\/(\d+)\/dom$/);
  if (profDom && method === 'GET') {
    return sendJson(res, 200, await getDomSnapshot(Number(profDom[1])));
  }

  // --- Workflows & AI Generator ---
  if (path === '/api/workflows' && method === 'GET') return sendJson(res, 200, listWorkflows());
  if (path === '/api/workflows' && method === 'POST') {
    const b = await readJson<any>();
    if (!b.name?.trim()) return sendJson(res, 400, { error: 'Thiếu tên workflow' });
    return sendJson(res, 201, createWorkflow(b));
  }
  if (path === '/api/workflows/ai-generate' && method === 'POST') {
    const b = await readJson<{ prompt: string; mode?: 'code' | 'steps' }>();
    if (!b.prompt?.trim()) return sendJson(res, 400, { error: 'Hãy nhập mô tả kịch bản cần AI tạo' });
    const generated = await generateWorkflowWithAi({ prompt: b.prompt.trim(), mode: b.mode === 'steps' ? 'steps' : 'code' });
    return sendJson(res, 200, generated);
  }
  if (path === '/api/workflows/run-batch' && method === 'POST') {
    const b = await readJson<{
      workflowId: number;
      profileIds: number[];
      threads?: number;
      closeAfter?: boolean;
      windowMode?: 'tile' | 'normal' | 'hidden';
      params?: Record<string, unknown>;
    }>();
    if (!b.workflowId || !Array.isArray(b.profileIds) || b.profileIds.length === 0) {
      return sendJson(res, 400, { error: 'Cần chọn Workflow và ít nhất 1 Profile' });
    }
    void runWorkflowBatch(b).catch(() => {});
    return sendJson(res, 202, { started: true, batch: getBatchState() });
  }
  if (path === '/api/workflows/stop-batch' && method === 'POST') {
    stopActiveBatch();
    await closeAllProfiles();
    return sendJson(res, 200, { stopped: true });
  }
  if (path === '/api/workflows/runs' && method === 'GET') {
    return sendJson(res, 200, listWorkflowRuns(60));
  }
  const wfMatch = path.match(/^\/api\/workflows\/(\d+)$/);
  if (wfMatch && method === 'GET') {
    const w = getWorkflow(Number(wfMatch[1]));
    return w ? sendJson(res, 200, w) : sendJson(res, 404, { error: 'Không tìm thấy workflow' });
  }
  if (wfMatch && (method === 'PUT' || method === 'PATCH')) {
    const b = await readJson<any>();
    const w = updateWorkflow(Number(wfMatch[1]), b);
    return w ? sendJson(res, 200, w) : sendJson(res, 404, { error: 'Không tìm thấy workflow' });
  }
  if (wfMatch && method === 'DELETE') {
    return sendJson(res, 200, { deleted: deleteWorkflow(Number(wfMatch[1])) });
  }
  const wfRunSingle = path.match(/^\/api\/workflows\/(\d+)\/run$/);
  if (wfRunSingle && method === 'POST') {
    const b = await readJson<{ profileId: number; closeAfter?: boolean; params?: Record<string, unknown> }>();
    const result = await runWorkflowOnProfile(Number(wfRunSingle[1]), Number(b.profileId), {
      closeAfter: b.closeAfter ?? false,
      params: b.params || {},
    });
    return sendJson(res, 200, result);
  }

  // --- 1:1 Omnilogin Backup & Migration ---
  if (path === '/api/migrate/omnilogin' && method === 'POST') {
    const b = await readJson<{ copyUserData?: boolean }>();
    const report = await migrateAllFromOmnilogin({ copyUserData: b.copyUserData !== false });
    const cookieSync = await syncAllCookiesFromOmnilogin().catch(() => null);
    return sendJson(res, 200, { ...report, cookieSync });
  }
  if (path === '/api/migrate/sync-cookies' && method === 'POST') {
    const report = await syncAllCookiesFromOmnilogin();
    return sendJson(res, 200, report);
  }

  // --- Built-in Telegram Bot Controller (1:1 Menu & Flows) ---
  if (path === '/api/telegram/status' && method === 'GET') {
    return sendJson(res, 200, getTelegramStatus());
  }
  if (path === '/api/telegram/start' && method === 'POST') {
    const b = await readJson<{ token?: string; chatId?: string | number }>();
    return sendJson(res, 200, await startTelegramBot(b));
  }
  if (path === '/api/telegram/stop' && method === 'POST') {
    return sendJson(res, 200, stopTelegramBot());
  }
  if (path === '/api/telegram/notify' && method === 'POST') {
    const b = await readJson<{ html?: string }>();
    const sent = await sendTelegramAlertIfRunning(String(b.html || ''));
    return sendJson(res, 200, { ok: sent });
  }
  if (path === '/api/auto-heal/status' && method === 'GET') {
    return sendJson(res, 200, getAutoHealStatus());
  }
  if (path === '/api/auto-heal/resume' && method === 'POST') {
    const b = await readJson<{
      resume?: boolean;
      poolMode?: 'all' | 'live_only';
      threads?: number;
      resolutionSummary?: string;
      reportHtml?: string;
    }>();
    return sendJson(res, 200, await resolveAutoHealAndResume(b));
  }

  // --- Run Cloned 1:1 Codex Scripts Directly on DannyBrowser ---
  if (path === '/api/codex/run' && method === 'POST') {
    const b = await readJson<{ scriptFile: string; profileId: number; windowMode?: 'tile' | 'normal' | 'hidden'; closeAfter?: boolean; params?: Record<string, unknown> }>();
    if (!b.scriptFile || !b.profileId) return sendJson(res, 400, { error: 'Thiếu scriptFile hoặc profileId' });
    const result = await runCodexScriptOnDannyProfile({
      scriptFile: b.scriptFile,
      profileId: Number(b.profileId),
      windowMode: b.windowMode || 'normal',
      closeAfter: b.closeAfter ?? false,
      params: b.params || {},
    });
    return sendJson(res, 200, result);
  }

  // --- 1:1 Omnilogin-Compatible REST Layer (allows @omnilogin/sdk to talk directly to 127.0.0.1:45454!) ---
  if (path === '/profiles' && method === 'GET') {
    const docs = listProfiles().map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      tags: p.tags ? p.tags.split(',').map((s) => s.trim()).filter(Boolean) : [],
      group: { id: p.group_id || 1, name: p.group_name },
    }));
    return sendJson(res, 200, { page: 1, pageSize: 500, total: docs.length, docs });
  }
  if (path === '/groups' && method === 'GET') {
    return sendJson(res, 200, { doc: listGroups() });
  }
  if (path === '/proxies' && method === 'GET') {
    const docs = listProxies();
    return sendJson(res, 200, { page: 1, pageSize: 500, total: docs.length, docs });
  }
  if (path === '/open' && method === 'GET') {
    const pid = Number(url.searchParams.get('profile_id') || 0);
    const headless = url.searchParams.get('headless') === 'true';
    const sess = await openProfile(pid, { windowMode: headless ? 'hidden' : 'tile', skipStartupUrl: true });
    return sendJson(res, 200, {
      success: true,
      profile_id: sess.profileId,
      remote_debug_port: sess.cdpPort,
      ws_endpoint: sess.wsEndpoint,
    });
  }
  const omniStopMatch = path.match(/^\/stop\/(\d+)$/);
  if (omniStopMatch && method === 'GET') {
    return sendJson(res, 200, { success: await closeProfile(Number(omniStopMatch[1])) });
  }
  const omniActiveMatch = path.match(/^\/active\/(\d+)$/);
  if (omniActiveMatch && method === 'GET') {
    const running = listRunningSessions().some((r) => r.profileId === Number(omniActiveMatch[1]));
    return sendJson(res, 200, { active: running });
  }

  // --- Schedules ---
  if (path === '/api/schedules' && method === 'GET') return sendJson(res, 200, listSchedules());
  if (path === '/api/schedules' && method === 'POST') {
    const b = await readJson<{ name: string; workflow_id: number; profile_ids: number[]; interval_minutes: number; threads?: number }>();
    if (!b.name?.trim() || !b.workflow_id || !Array.isArray(b.profile_ids) || b.profile_ids.length === 0) {
      return sendJson(res, 400, { error: 'Thiếu thông tin lịch chạy' });
    }
    return sendJson(res, 201, createSchedule(b));
  }
  const schMatch = path.match(/^\/api\/schedules\/(\d+)$/);
  if (schMatch && method === 'PATCH') {
    const b = await readJson<{ enabled?: number }>();
    updateSchedule(Number(schMatch[1]), { enabled: b.enabled });
    return sendJson(res, 200, { ok: true });
  }
  if (schMatch && method === 'DELETE') {
    return sendJson(res, 200, { deleted: deleteSchedule(Number(schMatch[1])) });
  }

  // --- Browser Kernel & Fingerprint Auto-Updater ---
  if (path === '/api/kernels' && method === 'GET') {
    const checkOnline = url.searchParams.get('checkOnline') === '1';
    return sendJson(res, 200, await getKernelStatus(checkOnline));
  }
  if (path === '/api/kernels/activate' && method === 'POST') {
    const b = await readJson<{ exePath: string }>();
    if (!b.exePath) return sendJson(res, 400, { error: 'Thiếu exePath' });
    return sendJson(res, 200, await activateKernel(b.exePath));
  }
  if (path === '/api/kernels/install-latest' && method === 'POST') {
    return sendJson(res, 200, await downloadAndInstallLatestKernel());
  }
  if (path === '/api/kernels/sync-fingerprints' && method === 'POST') {
    const count = syncAllProfileFingerprintsToKernel();
    return sendJson(res, 200, { ok: true, profilesSynced: count });
  }

  // --- Omnilogin Live-Link (Incremental Auto-Sync) ---
  if (path === '/api/omni-link/status' && method === 'GET') {
    return sendJson(res, 200, await getOmniLiveLinkStatus());
  }
  if (path === '/api/omni-link/sync' && method === 'POST') {
    const b = await readJson<{ forceCookies?: boolean }>();
    return sendJson(res, 200, await runOmniIncrementalSync({ forceCookies: Boolean(b.forceCookies) }));
  }
  if (path === '/api/omni-link/config' && method === 'POST') {
    const b = await readJson<{ autoSyncEnabled?: boolean; intervalMinutes?: number }>();
    if (b.autoSyncEnabled !== undefined) setSetting('omni_auto_sync', b.autoSyncEnabled ? 'true' : 'false');
    if (b.intervalMinutes !== undefined) setSetting('omni_sync_interval_min', String(Math.max(5, Number(b.intervalMinutes) || 15)));
    return sendJson(res, 200, await getOmniLiveLinkStatus());
  }

  // --- Extensions Manager ---
  if (path === '/api/extensions' && method === 'GET') return sendJson(res, 200, listExtensions());
  if (path === '/api/extensions' && method === 'POST') {
    const b = await readJson<{ path: string; name?: string; scope?: 'all' | 'selected'; profile_ids?: number[] }>();
    return sendJson(res, 201, addExtension(b));
  }
  const extMatch = path.match(/^\/api\/extensions\/(\d+)$/);
  if (extMatch && method === 'PATCH') {
    const b = await readJson<{ enabled?: number; scope?: 'all' | 'selected'; profile_ids?: number[] }>();
    const updated = updateExtension(Number(extMatch[1]), b);
    return updated ? sendJson(res, 200, updated) : sendJson(res, 404, { error: 'Không tìm thấy extension' });
  }
  if (extMatch && method === 'DELETE') {
    return sendJson(res, 200, { deleted: deleteExtension(Number(extMatch[1])) });
  }

  // --- 2FA / TOTP Vault ---
  if (path === '/api/totp' && method === 'GET') {
    const rows = getDb().prepare(`SELECT * FROM totp_entries ORDER BY id DESC`).all() as any[];
    return sendJson(
      res,
      200,
      rows.map((r) => ({
        ...r,
        otp: generateTotpCode(r.secret),
      })),
    );
  }
  if (path === '/api/totp' && method === 'POST') {
    const b = await readJson<{ label: string; issuer?: string; account?: string; secret: string; profile_id?: number | null }>();
    const cleanSecret = normalizeTotpSecret(b.secret);
    if (!b.label?.trim() || cleanSecret.length < 8) {
      return sendJson(res, 400, { error: 'Thiếu nhãn hoặc khóa bí mật 2FA (Base32 >= 8 ký tự)' });
    }
    const now = new Date().toISOString();
    const ins = getDb()
      .prepare(`INSERT INTO totp_entries (label, issuer, account, secret, profile_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(b.label.trim(), (b.issuer || '').trim(), (b.account || '').trim(), cleanSecret, b.profile_id ?? null, now);
    if (b.profile_id) {
      getDb().prepare(`UPDATE profiles SET totp_secret = ? WHERE id = ?`).run(cleanSecret, Number(b.profile_id));
    }
    const created = getDb().prepare(`SELECT * FROM totp_entries WHERE id = ?`).get(Number(ins.lastInsertRowid)) as any;
    return sendJson(res, 201, { ...created, otp: generateTotpCode(created.secret) });
  }
  const totpMatch = path.match(/^\/api\/totp\/(\d+)$/);
  if (totpMatch && method === 'DELETE') {
    const del = getDb().prepare(`DELETE FROM totp_entries WHERE id = ?`).run(Number(totpMatch[1]));
    return sendJson(res, 200, { deleted: Number(del.changes) > 0 });
  }

  // --- Live Multi-Screen Preview & Traffic/SEO Monitor ---
  if (path === '/api/monitor/live' && method === 'GET') {
    const shots = url.searchParams.get('shots') !== '0';
    return sendJson(res, 200, await getLiveMonitorSnapshot(shots));
  }

  // --- Realtime Zero-Browser Cookie Health Checker ---
  if (path === '/api/cookies-health/status' && method === 'GET') {
    return sendJson(res, 200, getCookieHealthStatus());
  }
  if (path === '/api/cookies-health/check-all' && method === 'POST') {
    const b = await readJson<{ profileIds?: number[]; notifyTelegram?: boolean }>();
    return sendJson(
      res,
      200,
      await checkAllProfilesLiveHttp({
        profileIds: Array.isArray(b.profileIds) ? b.profileIds.map(Number) : undefined,
        notifyTelegram: b.notifyTelegram !== false,
      }),
    );
  }
  const ckSingleMatch = path.match(/^\/api\/cookies-health\/check\/(\d+)$/);
  if (ckSingleMatch && method === 'POST') {
    return sendJson(res, 200, await checkProfileCookieLiveHttp(Number(ckSingleMatch[1])));
  }
  if (path === '/api/cookies-health/config' && method === 'POST') {
    const b = await readJson<{ autoCheckEnabled?: boolean; intervalMinutes?: number }>();
    if (b.autoCheckEnabled !== undefined) setSetting('cookie_auto_check', b.autoCheckEnabled ? 'true' : 'false');
    if (b.intervalMinutes !== undefined) setSetting('cookie_check_interval_min', String(Math.max(3, Number(b.intervalMinutes) || 10)));
    return sendJson(res, 200, getCookieHealthStatus());
  }

  // Static Frontend UI
  if (method === 'GET' && serveStatic(path, res)) return;

  sendJson(res, 404, { error: `Route not found: ${method} ${path}` });
}

const LOG_DIR = join(APP_ROOT, 'logs');
mkdirSync(LOG_DIR, { recursive: true });
const SERVER_LOG = join(LOG_DIR, 'server.log');
function logServer(msg: string): void {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    appendFileSync(SERVER_LOG, line, 'utf8');
  } catch {
    // ignore log write failure
  }
}

process.on('uncaughtException', (err) => {
  logServer(`uncaughtException: ${err?.stack || err}`);
});
process.on('unhandledRejection', (reason) => {
  logServer(`unhandledRejection: ${String(reason)}`);
});

// Initialize SQLite + Scheduler + Kernel Auto-Check + Omni Live-Sync + Realtime Cookie Monitor + Silent Telegram Auto-Start
getDb();
startSchedulerLoop();
startKernelAutoCheckLoop();
startOmniLiveSyncLoop();
startRealtimeCookieMonitorLoop();
autoStartTelegramIfConfigured();

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  handleApi(req, res, url).catch((err: any) => {
    logServer(`API error ${req.method} ${url.pathname}: ${err?.message || err}`);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || String(err) });
    }
  });
});
server.requestTimeout = 0;

server.listen(PORT, HOST, () => {
  const line = `DannyBrowser Studio running at http://${HOST}:${PORT} (PID ${process.pid}, MCP: ${MCP_TOOLS.length} tools)`;
  console.log(line);
  logServer(line);
});

process.on('SIGINT', async () => {
  await closeAllProfiles();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await closeAllProfiles();
  process.exit(0);
});
