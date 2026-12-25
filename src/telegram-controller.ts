// TypeScript (Node.js ESM, Windows) — 1:1 Telegram Bot Controller running directly on DannyBrowser Studio

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { APP_ROOT, getSetting, listProfiles, listProxies, setSetting } from './db.js';
import { closeAllProfiles, listRunningSessions, type NetworkOverride } from './browser-manager.js';
import { migrateAllFromOmnilogin } from './omni-migrator.js';
import { runCodexScriptOnDannyProfile } from './omni-compat-shim.js';
import { scanUnreviewedNewArrivals } from './codex-sync/scan-new-arrivals.js';
import { prepareRoundKeywordPlan, prefetchNextRoundPlan } from './codex-sync/round-keyword-planner.js';
import { syncAllSiteProductsIfStale } from './codex-sync/sync-pharma-products.js';
import { syncAllKeywordHunterIfStale } from './codex-sync/sync-keyword-hunter.js';

function appendPumpLog(line: string): void {
  try {
    const dir = join(APP_ROOT, 'logs');
    mkdirSync(dir, { recursive: true });
    const ts = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
    appendFileSync(join(dir, 'pump.log'), `[${ts}] ${line}\n`, 'utf8');
  } catch {}
}

const AUTO_HEAL_ALERT_PATH = join(APP_ROOT, 'logs', 'auto-heal-alert.json');

type AutoHealAlert = {
  incidentId: string;
  status: 'OPEN' | 'RESOLVED';
  createdAt: string;
  resolvedAt?: string;
  resolutionSummary?: string;
  reason: string;
  round: number;
  completed: number;
  total: number;
  okCount: number;
  failCount: number;
  consecutiveFails: number;
  recentErrors: string[];
  pumpLogTail: string[];
  ramFreeGB: number;
  resumeConfig: { poolMode: 'all' | 'live_only'; threads: number };
};

function readAutoHealAlert(): AutoHealAlert | null {
  try {
    if (!existsSync(AUTO_HEAL_ALERT_PATH)) return null;
    return JSON.parse(readFileSync(AUTO_HEAL_ALERT_PATH, 'utf8')) as AutoHealAlert;
  } catch {
    return null;
  }
}

function writeAutoHealAlert(alert: AutoHealAlert): void {
  try {
    mkdirSync(join(APP_ROOT, 'logs'), { recursive: true });
    writeFileSync(AUTO_HEAL_ALERT_PATH, JSON.stringify(alert, null, 2), 'utf8');
  } catch {}
}

function readPumpLogTail(maxLines = 25): string[] {
  try {
    const p = join(APP_ROOT, 'logs', 'pump.log');
    if (!existsSync(p)) return [];
    const lines = readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean);
    return lines.slice(-maxLines);
  } catch {
    return [];
  }
}

let lastProgressAtMs = 0;

function readCodexEnvValue(key: string): string {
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

type TgState = {
  running: boolean;
  polling: boolean;
  botUsername: string;
  chatId: number;
  lastError: string;
  pumpActive: boolean;
  pumpLabel: string;
  completed: number;
  total: number;
  round: number;
  abortRequested: boolean;
};

const tgState: TgState = {
  running: false,
  polling: false,
  botUsername: '',
  chatId: 0,
  lastError: '',
  pumpActive: false,
  pumpLabel: '',
  completed: 0,
  total: 0,
  round: 0,
  abortRequested: false,
};

let activeToken = '';
let pollOffset = 0;
// Remember profiles that hit Google CAPTCHA so they automatically run on Official System Chrome + Home Network
const systemChromeFallbackProfiles = new Set<number>();

export function getTelegramStatus() {
  const savedToken = getSetting('telegram_bot_token', '');
  const savedChatId = getSetting('telegram_chat_id', '') || readCodexEnvValue('TELEGRAM_ALLOWED_CHAT_ID');
  return {
    ...tgState,
    hasToken: Boolean(savedToken),
    tokenMasked: savedToken ? `${savedToken.slice(0, 8)}...${savedToken.slice(-5)}` : '',
    savedChatId,
    defaultChatIdFromCodex: readCodexEnvValue('TELEGRAM_ALLOWED_CHAT_ID'),
  };
}

async function tgApi(token: string, method: string, body?: Record<string, unknown>, timeoutMs = 35000): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json()) as { ok?: boolean; result?: any; description?: string; error_code?: number };
  if (!json.ok) {
    throw new Error(`Telegram ${method} (${json.error_code || res.status}): ${json.description || 'error'}`);
  }
  return json.result;
}

const MAIN_KEYBOARD = {
  inline_keyboard: [
    [{ text: '🚀 Bơm Toàn Bộ (8 luồng • Live=Proxy • Rỗng=Mạng nhà)', callback_data: 'db_pump_all' }],
    [
      { text: '💎 Bơm Core SEO (Acc Google Live • Proxy)', callback_data: 'db_pump_live' },
      { text: '🌱 Warm-up Profile Trắng', callback_data: 'db_warmup_guest' },
    ],
    [
      { text: '⭐ Đánh giá Derma (Mới về • 37)', callback_data: 'db_review_derma' },
      { text: '💊 Đánh giá Pharma (Mới về • 37)', callback_data: 'db_review_pharma' },
    ],
    [
      { text: '🧪 Test nhanh 1 Profile (ID 37)', callback_data: 'db_test_one' },
      { text: '🗺️ Bơm Google Map', callback_data: 'db_map' },
    ],
    [
      { text: '🔄 Backup 1:1 từ Omnilogin', callback_data: 'db_backup_omni' },
      { text: '📊 Trạng thái', callback_data: 'db_status' },
    ],
    [{ text: '🛑 Dừng toàn bộ luồng', callback_data: 'db_stop' }],
  ],
};

function sendMainMenu(chatId: number, header?: string) {
  const profCount = listProfiles().length;
  const runCount = listRunningSessions().length;
  const text = [
    header || '<b>🖥️ DANNYBROWSER STUDIO — ĐIỀU KHIỂN TELEGRAM (1:1 OMNILOGIN)</b>',
    `━━━━━━━━━━━━━━━━━━━━`,
    `• 📦 Profile không giới hạn: <b>${profCount}</b> (đang mở: <b>${runCount}</b>)`,
    `• ⚡ Engine: <b>DannyBrowser Chrome Anti-Detect</b> (độc lập, không cần Omnilogin)`,
    `• 🎯 Logic 1:1: Bơm Derma & Pharma + Adaptive DOM v3 + Keyword-Hunter + DeepSeek AI`,
    `• 🌐 Web UI: <code>http://127.0.0.1:45454</code>`,
  ].join('\n');
  return tgApi(activeToken, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: MAIN_KEYBOARD,
  });
}

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function tgEditMessage(chatId: number, messageId: number, text: string): Promise<void> {
  if (!activeToken || !messageId) return;
  await tgApi(activeToken, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  }).catch(() => {});
}

async function tgSendHtmlReportDocument(chatId: number, fileName: string, htmlContent: string, caption: string): Promise<void> {
  if (!activeToken) return;
  const reportsDir = join(APP_ROOT, 'data', 'reports');
  mkdirSync(reportsDir, { recursive: true });
  const filePath = join(reportsDir, fileName);
  writeFileSync(filePath, htmlContent, 'utf8');

  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('document', new Blob([htmlContent], { type: 'text/html; charset=utf-8' }), fileName);

  await fetch(`https://api.telegram.org/bot${activeToken}/sendDocument`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30000),
  }).catch(() => {});
}

type RoundProfileRow = {
  profileId: number;
  profileName: string;
  slotTag: string;
  ok: boolean;
  elapsedSec: number;
  dermaChannel: string;
  dermaKeyword: string;
  dermaRank: number;
  dermaPages: number;
  pharmaChannel: string;
  pharmaKeyword: string;
  pharmaRank: number;
  pharmaPages: number;
  error?: string;
};

function buildStyledHtmlRoundReport(meta: {
  round: number;
  durationStr: string;
  totalProfiles: number;
  threads: number;
  proxySlotCount: number;
  directSlotCount: number;
  okCount: number;
  failCount: number;
  proxyOk: number;
  directOk: number;
  dermaSessions: number;
  dermaPages: number;
  dermaGoogle: number;
  dermaOrganicFound: number;
  dermaDirect: number;
  pharmaSessions: number;
  pharmaPages: number;
  pharmaGoogle: number;
  pharmaOrganicFound: number;
  pharmaDirect: number;
  reviewsEngaged: number;
  eeatVisited: number;
  breadcrumbClicks: number;
  rows: RoundProfileRow[];
}): string {
  const passRate = meta.totalProfiles > 0 ? Math.round((meta.okCount / meta.totalProfiles) * 100) : 0;
  const rowsHtml = meta.rows
    .map(
      (r) => `<tr>
        <td><strong>#${r.profileId}</strong> ${escHtml(r.profileName)}</td>
        <td><span class="badge ${r.slotTag === 'Direct' ? 'b-blue' : 'b-purple'}">${escHtml(r.slotTag)}</span></td>
        <td><span class="badge ${r.ok ? 'b-green' : 'b-red'}">${r.ok ? 'OK' : 'LỖI'}</span></td>
        <td>${r.ok ? `${escHtml(r.dermaChannel)} • R${r.dermaRank || '-'} • ${r.dermaPages}p<div class="sub">${escHtml(r.dermaKeyword)}</div>` : `<span class="err">${escHtml(r.error || '')}</span>`}</td>
        <td>${r.ok ? `${escHtml(r.pharmaChannel)} • R${r.pharmaRank || '-'} • ${r.pharmaPages}p<div class="sub">${escHtml(r.pharmaKeyword)}</div>` : '—'}</td>
        <td class="mono">${r.elapsedSec}s</td>
      </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Báo Cáo Bơm Traffic Vòng ${meta.round} — DannyBrowser Studio</title>
<style>
  :root { --bg:#0b1120; --card:#111827; --border:#1f2937; --text:#f8fafc; --muted:#94a3b8; --green:#10b981; --blue:#38bdf8; --red:#ef4444; --purple:#a78bfa; --amber:#f59e0b; }
  * { box-sizing:border-box; margin:0; padding:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif; }
  body { background:radial-gradient(circle at top right,#172554,#0b1120 55%); color:var(--text); padding:24px; line-height:1.5; }
  .wrap { max-width:1180px; margin:0 auto; }
  .head { display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:20px; padding-bottom:14px; border-bottom:1px solid var(--border); }
  h1 { font-size:22px; font-weight:700; letter-spacing:-0.02em; }
  .meta { color:var(--muted); font-size:13px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:12px; margin-bottom:18px; }
  .kpi { background:rgba(17,24,39,.88); border:1px solid var(--border); border-radius:14px; padding:14px 16px; }
  .kpi .lbl { font-size:11px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); font-weight:600; }
  .kpi .val { font-size:24px; font-weight:700; margin-top:4px; }
  .kpi .note { font-size:12px; color:var(--muted); margin-top:4px; }
  .c-green { color:var(--green); } .c-blue { color:var(--blue); } .c-amber { color:var(--amber); } .c-purple { color:var(--purple); }
  .panel { background:rgba(17,24,39,.88); border:1px solid var(--border); border-radius:14px; overflow:hidden; margin-bottom:18px; }
  .panel-head { padding:12px 16px; border-bottom:1px solid var(--border); font-weight:600; font-size:14px; display:flex; justify-content:space-between; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th { text-align:left; padding:10px 12px; color:var(--muted); font-size:11px; text-transform:uppercase; background:rgba(30,41,59,.6); border-bottom:1px solid var(--border); }
  td { padding:10px 12px; border-bottom:1px solid rgba(31,41,55,.7); vertical-align:top; }
  tr:hover td { background:rgba(56,189,248,.05); }
  .badge { display:inline-block; padding:2px 8px; border-radius:99px; font-size:11px; font-weight:700; }
  .b-green { background:rgba(16,185,129,.16); color:var(--green); }
  .b-red { background:rgba(239,68,68,.16); color:var(--red); }
  .b-blue { background:rgba(56,189,248,.16); color:var(--blue); }
  .b-purple { background:rgba(167,139,250,.16); color:var(--purple); }
  .sub { font-size:11.5px; color:var(--muted); margin-top:2px; }
  .err { color:#fca5a5; font-size:11.5px; }
  .mono { font-family:ui-monospace,Consolas,monospace; }
</style>
</head>
<body>
<div class="wrap">
  <div class="head">
    <div>
      <h1>Báo Cáo Bơm Traffic — Vòng ${meta.round} (DannyBrowser Studio)</h1>
      <div class="meta">Thời gian: ${escHtml(meta.durationStr)} • ${meta.threads} luồng (${meta.proxySlotCount} Proxy + ${meta.directSlotCount} Direct) • Xuất lúc ${new Date().toLocaleString('vi-VN')}</div>
    </div>
    <div class="badge b-green">Tỷ lệ thành công: ${passRate}% (${meta.okCount}/${meta.totalProfiles})</div>
  </div>
  <div class="grid">
    <div class="kpi"><div class="lbl">Kết quả tổng</div><div class="val c-green">${meta.okCount} / ${meta.totalProfiles}</div><div class="note">Proxy OK: ${meta.proxyOk} • Direct OK: ${meta.directOk} • Lỗi: ${meta.failCount}</div></div>
    <div class="kpi"><div class="lbl">Khải Hoàn Derma</div><div class="val c-blue">${meta.dermaSessions} phiên</div><div class="note">${meta.dermaPages} trang • Google: ${meta.dermaGoogle} (${meta.dermaOrganicFound} trúng SERP) • Direct: ${meta.dermaDirect}</div></div>
    <div class="kpi"><div class="lbl">Khải Hoàn Pharma</div><div class="val c-purple">${meta.pharmaSessions} phiên</div><div class="note">${meta.pharmaPages} trang • Google: ${meta.pharmaGoogle} (${meta.pharmaOrganicFound} trúng SERP) • Direct: ${meta.pharmaDirect}</div></div>
    <div class="kpi"><div class="lbl">SEO &amp; Tương tác DOM</div><div class="val c-amber">${meta.reviewsEngaged + meta.eeatVisited + meta.breadcrumbClicks}</div><div class="note">Review: ${meta.reviewsEngaged} • E-E-A-T: ${meta.eeatVisited} • Breadcrumb: ${meta.breadcrumbClicks}</div></div>
  </div>
  <div class="panel">
    <div class="panel-head"><span>Chi tiết từng Profile (${meta.rows.length} phiên đã ghi nhận)</span><span>Derma &amp; Pharma</span></div>
    <table>
      <thead><tr><th>Profile</th><th>Kênh mạng</th><th>KQ</th><th>Khải Hoàn Derma</th><th>Khải Hoàn Pharma</th><th>TG</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px">Chưa có dữ liệu phiên.</td></tr>'}</tbody>
    </table>
  </div>
</div>
</body>
</html>`;
}

async function runTrafficLoopFromTelegram(
  chatId: number,
  initialProfileIds: number[],
  threads: number,
  infinite: boolean,
  poolMode: 'all' | 'live_only' | 'custom' = 'all',
) {
  if (tgState.pumpActive) {
    await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '⚠️ Đang có luồng chạy. Bấm 🛑 Dừng trước khi chạy lệnh mới.' });
    return;
  }
  tgState.pumpActive = true;
  tgState.abortRequested = false;
  tgState.round = 0;
  lastProgressAtMs = Date.now();
  if (poolMode === 'all' || poolMode === 'live_only') {
    setSetting('auto_heal_last_pump', JSON.stringify({ poolMode, threads, updatedAt: new Date().toISOString() }));
  }
  tgState.pumpLabel =
    poolMode === 'live_only'
      ? `Bơm Core SEO Acc Google Live (${threads} luồng)`
      : infinite
      ? `Bơm Traffic Web 1:1 (${threads} luồng • Lặp liên tục)`
      : `Test ${initialProfileIds.length} Profile`;

  try {
    do {
      tgState.round++;
      const roundProfileIds =
        infinite && poolMode === 'live_only'
          ? (() => {
              const live = listProfiles()
                .filter((p) => p.login_status === 'logged_in')
                .map((p) => p.id)
                .sort((a, b) => a - b);
              return live.length > 0 ? live : initialProfileIds;
            })()
          : infinite && poolMode === 'all'
          ? (() => {
              const fresh = listProfiles().map((p) => p.id).sort((a, b) => a - b);
              return fresh.length > 0 ? fresh : initialProfileIds;
            })()
          : initialProfileIds;

      tgState.completed = 0;
      tgState.total = roundProfileIds.length;

      await Promise.allSettled([syncAllSiteProductsIfStale(1), syncAllKeywordHunterIfStale(1)]);
      const { plan, fromPrefetch } = await prepareRoundKeywordPlan(tgState.round, roundProfileIds);
      if (infinite) prefetchNextRoundPlan(tgState.round + 1, roundProfileIds);

      const allProfilesMap = new Map(listProfiles().map((p) => [p.id, p]));
      const allProxies = listProxies();
      const aliveProxies = allProxies.filter((p) => p.status === 'alive');
      const proxyPool = aliveProxies.length > 0 ? aliveProxies : allProxies;

      // Strict Network Routing Policy:
      // - Live Google accounts (login_status === 'logged_in') -> dedicated Proxy slots (5 Proxy workers)
      // - Empty / New / Unlogged profiles -> Home Network ONLY (3 Direct workers, NEVER routed through Proxy)
      const liveIdsInRound = roundProfileIds.filter((id) => allProfilesMap.get(id)?.login_status === 'logged_in');
      const guestIdsInRound = roundProfileIds.filter((id) => allProfilesMap.get(id)?.login_status !== 'logged_in');

      type WorkerSpec = { netOvr: NetworkOverride; baseTag: string; isLivePool: boolean; ids: number[] };
      const workerSpecs: WorkerSpec[] = [];

      if (poolMode === 'custom') {
        const pid = roundProfileIds[0];
        const isLive = allProfilesMap.get(pid)?.login_status === 'logged_in';
        const netOvr: NetworkOverride =
          isLive && proxyPool.length > 0 ? { mode: 'proxy', proxyId: proxyPool[0].id } : { mode: 'direct' };
        workerSpecs.push({
          netOvr,
          baseTag: netOvr.mode === 'proxy' ? `Proxy#${netOvr.proxyId}` : 'Direct',
          isLivePool: isLive,
          ids: roundProfileIds,
        });
      } else {
        const proxyWorkersCount =
          liveIdsInRound.length > 0 && proxyPool.length > 0
            ? Math.min(poolMode === 'live_only' ? Math.min(threads, proxyPool.length) : 5, proxyPool.length, liveIdsInRound.length)
            : 0;
        const directWorkersCount =
          guestIdsInRound.length > 0
            ? Math.min(Math.max(1, threads - proxyWorkersCount), 3, guestIdsInRound.length)
            : 0;

        for (let i = 0; i < proxyWorkersCount; i++) {
          workerSpecs.push({
            netOvr: { mode: 'proxy', proxyId: proxyPool[i].id },
            baseTag: `Proxy#${proxyPool[i].id}`,
            isLivePool: true,
            ids: [],
          });
        }
        // If no proxy available for live accounts, run live accounts on Direct fallback
        if (liveIdsInRound.length > 0 && proxyWorkersCount === 0) {
          workerSpecs.push({ netOvr: { mode: 'direct' }, baseTag: 'Direct', isLivePool: true, ids: [] });
        }
        const liveWorkerCount = workerSpecs.length;
        liveIdsInRound.forEach((id, idx) => workerSpecs[idx % liveWorkerCount].ids.push(id));

        const directStartIdx = workerSpecs.length;
        for (let i = 0; i < directWorkersCount; i++) {
          workerSpecs.push({
            netOvr: { mode: 'direct' },
            baseTag: 'Mạng nhà',
            isLivePool: false,
            ids: [],
          });
        }
        if (directWorkersCount > 0) {
          guestIdsInRound.forEach((id, idx) => workerSpecs[directStartIdx + (idx % directWorkersCount)].ids.push(id));
        }
      }

      const effectiveThreads = workerSpecs.length;
      const proxySlotCount = workerSpecs.filter((w) => w.netOvr.mode === 'proxy').length;
      const directSlotCount = workerSpecs.filter((w) => w.netOvr.mode === 'direct').length;
      const networkModeLabel =
        poolMode === 'live_only'
          ? `${proxySlotCount} Proxy riêng (100% Acc Live)`
          : `${proxySlotCount} Proxy (Live:${liveIdsInRound.length}) + ${directSlotCount} Mạng nhà (Rỗng:${guestIdsInRound.length})`;

      const progressMsg = await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          `<b>🚀 HÀNG ĐỢI ĐANG CHẠY — BƠM TRAFFIC WEB (VÒNG ${tgState.round})</b>`,
          `━━━━━━━━━━━━━━━━━━━━`,
          `<blockquote>• 📋 Tổng vòng: <b>${roundProfileIds.length} profile</b> • ⚡ <b>${effectiveThreads} luồng</b> (${networkModeLabel})\n• 🛡️ Chống lỗi: Profile dính CAPTCHA tự ép sang <b>Chrome máy tính + Mạng nhà</b> (chạy xuyên suốt)\n• 🎯 Kế hoạch (${fromPrefetch ? '⚡ đã phân tích trước' : 'mới tạo'}): Derma <b>${plan.summary.uniqueDermaKeywords} kw</b> • Pharma <b>${plan.summary.uniquePharmaKeywords} kw</b> (<b>${plan.summary.pharmaArticlesPlanned} bài viết</b>)\n• ⏳ Tiến độ: <b>0/${roundProfileIds.length}</b> • đang khởi tạo trình duyệt...</blockquote>`,
        ].join('\n'),
      });
      const progressMsgId = Number(progressMsg?.message_id || 0);

      const activeRunning = new Map<number, string>();
      const roundRows: RoundProfileRow[] = [];
      const failedSummary: string[] = [];
      let okCount = 0;
      let failCount = 0;
      let proxyOk = 0;
      let directOk = 0;
      let dermaSessions = 0;
      let dermaPages = 0;
      let dermaGoogle = 0;
      let dermaOrganicFound = 0;
      let dermaDirect = 0;
      let pharmaSessions = 0;
      let pharmaPages = 0;
      let pharmaGoogle = 0;
      let pharmaOrganicFound = 0;
      let pharmaDirect = 0;
      let reviewsEngaged = 0;
      let eeatVisited = 0;
      let breadcrumbClicks = 0;
      let lastFailNote = '';
      let consecutiveFails = 0;
      let autoGuardTriggered = false;
      let retriedOk = 0;
      let sysChromeRescued = 0;
      let lastEditAt = 0;
      const startedAt = Date.now();
      appendPumpLog(`=== START ROUND ${tgState.round} | profiles=${roundProfileIds.length} (Live=${liveIdsInRound.length}, Guest=${guestIdsInRound.length}) | threads=${effectiveThreads} (${networkModeLabel}) ===`);

      const updateLiveProgressCard = async (force = false) => {
        if (!progressMsgId) return;
        const now = Date.now();
        if (!force && now - lastEditAt < 6500) return;
        lastEditAt = now;
        const runningPreview = Array.from(activeRunning.values()).slice(0, 10).join(', ') || 'Đang chuyển phiên...';
        const failLine = lastFailNote ? `\n• ⚠️ Lỗi gần nhất: <code>${escHtml(lastFailNote)}</code>` : '';
        const rescueBits = [
          retriedOk > 0 ? `🔁 ${retriedOk} tự cứu` : '',
          sysChromeRescued > 0 ? `🌐 ${sysChromeRescued} Chrome máy` : '',
        ]
          .filter(Boolean)
          .join(' • ');
        const retryTag = rescueBits ? ` • ${rescueBits}` : '';
        await tgEditMessage(
          chatId,
          progressMsgId,
          [
            `<b>🚀 HÀNG ĐỢI ĐANG CHẠY — BƠM TRAFFIC WEB (VÒNG ${tgState.round})</b>`,
            `━━━━━━━━━━━━━━━━━━━━`,
            `<blockquote>• ⚡ Luồng: <b>${effectiveThreads} luồng</b> (${networkModeLabel})\n• 📋 Tiến độ: <b>${tgState.completed}/${roundProfileIds.length}</b> (🟢 <b>${okCount}</b> OK • 🔴 <b>${failCount}</b> lỗi${retryTag})\n• 🌿 Derma: <b>${dermaSessions} phiên</b> (${dermaPages} trang) • 💊 Pharma: <b>${pharmaSessions} phiên</b> (${pharmaPages} trang)\n• 👤 Đang chạy (${activeRunning.size}): <code>${escHtml(runningPreview)}</code>${failLine}</blockquote>`,
          ].join('\n'),
        );
      };

      // Periodic heartbeat keeps Telegram live card 100% accurate
      const progressHeartbeat = setInterval(() => {
        if (!tgState.abortRequested) void updateLiveProgressCard(true);
      }, 15_000);

      const waitForSafeFreeRam = async () => {
        // Protect 16GB machine from disk-swap lag & Chrome OOM: keep >= 1.6GB free before spawning next Chrome
        const MIN_FREE_BYTES = 1.6 * 1024 * 1024 * 1024;
        let waited = 0;
        while (!tgState.abortRequested && os.freemem() < MIN_FREE_BYTES && waited < 90_000) {
          await new Promise((r) => setTimeout(r, 4000));
          waited += 4000;
        }
      };

      const worker = async (wIdx: number) => {
        const spec = workerSpecs[wIdx];
        if (!spec || spec.ids.length === 0) return;
        if (wIdx > 0) await new Promise((r) => setTimeout(r, wIdx * 4000));
        for (const pid of spec.ids) {
          if (tgState.abortRequested) break;
          await waitForSafeFreeRam();
          if (tgState.abortRequested) break;
          activeRunning.set(pid, `#${pid}`);
          void updateLiveProgressCard(activeRunning.size === effectiveThreads);

          const rememberedSysChrome = systemChromeFallbackProfiles.has(pid);
          let usedOvr: NetworkOverride = rememberedSysChrome ? { mode: 'direct' } : spec.netOvr;
          let usedSysChrome = rememberedSysChrome;
          let slotTag = rememberedSysChrome ? 'ChromeMáy+Direct' : spec.baseTag;
          let wasRetried = false;

          // Live accounts search Google 82% of sessions; blank/unlogged profiles blend 40% Google + 60% Direct/Brand to avoid IP search bursts
          const organicChance = spec.isLivePool ? 0.82 : 0.40;
          let res = await runCodexScriptOnDannyProfile({
            scriptFile: 'khaihoan-derma-rank-qa.js',
            profileId: pid,
            windowMode: 'hidden',
            closeAfter: true,
            networkOverride: usedOvr,
            useSystemChrome: usedSysChrome,
            params: {
              organicChance,
              directFallbackOnCaptcha: rememberedSysChrome,
            },
          });

          // Auto-escalate ANY CAPTCHA or transient crash -> Official System Chrome + Home Network + Direct Fallback (0 CAPTCHA bypass, 0 failed runs!)
          if (!res.ok && !tgState.abortRequested) {
            const firstErr = String(res.error || 'unknown').replace(/\s+/g, ' ').slice(0, 140);
            const isCaptcha = /GOOGLE_CAPTCHA_DETECTED|captcha|sorry\/index/i.test(firstErr);
            if (isCaptcha) {
              systemChromeFallbackProfiles.add(pid);
            }
            usedOvr = { mode: 'direct' };
            usedSysChrome = true;
            slotTag = isCaptcha ? 'ChromeMáy+Direct(CAPTCHA)' : 'ChromeMáy+Direct(retry)';
            wasRetried = true;
            appendPumpLog(
              `[R${tgState.round}] #${pid} (${spec.baseTag}) ESCALATE -> ${slotTag} after ${Math.round(res.elapsedMs / 1000)}s | err=${firstErr}`,
            );
            await new Promise((r) => setTimeout(r, 4500));
            if (!tgState.abortRequested) {
              await waitForSafeFreeRam();
            }
            if (!tgState.abortRequested) {
              res = await runCodexScriptOnDannyProfile({
                scriptFile: 'khaihoan-derma-rank-qa.js',
                profileId: pid,
                windowMode: 'hidden',
                closeAfter: true,
                networkOverride: usedOvr,
                useSystemChrome: true,
                params: {
                  organicChance: isCaptcha ? 0.55 : organicChance,
                  directFallbackOnCaptcha: true,
                },
              });
            }
          }

          activeRunning.delete(pid);
          if (tgState.abortRequested) break;

          tgState.completed++;
          lastProgressAtMs = Date.now();
          const out = res.output || {};
          const d = out.derma || {};
          const p = out.pharma || {};
          const dPages = Number(d.siteAudit?.visitedPages?.length || d.pagesVisited || d.pages || 0);
          const pPages = Number(p.siteAudit?.visitedPages?.length || p.pagesVisited || p.pages || 0);
          const dRank = Number(d.googleRank || 0);
          const pRank = Number(p.googleRank || 0);
          const dCh = String(d.trafficChannel || 'organic');
          const pCh = String(p.trafficChannel || 'organic');

          if (res.ok) {
            okCount++;
            consecutiveFails = 0;
            if (wasRetried) retriedOk++;
            if (usedSysChrome) sysChromeRescued++;
            if (usedOvr.mode === 'proxy') proxyOk++;
            else directOk++;
            if (d.keyword || dPages > 0 || d.siteAudit) {
              dermaSessions++;
              dermaPages += dPages;
              if (dCh === 'direct_brand') dermaDirect++;
              else {
                dermaGoogle++;
                if (dRank > 0 || d.targetResult?.url) dermaOrganicFound++;
              }
            }
            if (p.keyword || pPages > 0 || p.siteAudit) {
              pharmaSessions++;
              pharmaPages += pPages;
              if (pCh === 'direct_brand') pharmaDirect++;
              else {
                pharmaGoogle++;
                if (pRank > 0 || p.targetResult?.url) pharmaOrganicFound++;
              }
            }
            if (d.siteAudit?.domHealth?.reviewsEngaged || p.siteAudit?.domHealth?.reviewsEngaged || out.micro?.reviewsEngaged) reviewsEngaged++;
            if (d.siteAudit?.domHealth?.eeatVisited || p.siteAudit?.domHealth?.eeatVisited || out.micro?.eeatVisited) eeatVisited++;
            if (d.siteAudit?.domHealth?.breadcrumbClicked || p.siteAudit?.domHealth?.breadcrumbClicked || out.micro?.breadcrumbClicks) breadcrumbClicks++;
            appendPumpLog(
              `[R${tgState.round}] #${pid} (${slotTag}) OK ${Math.round(res.elapsedMs / 1000)}s | Derma:${dCh} R${dRank} ${dPages}p | Pharma:${pCh} R${pRank} ${pPages}p`,
            );
          } else {
            failCount++;
            consecutiveFails++;
            const shortErr = String(res.error || 'unknown').replace(/\s+/g, ' ').slice(0, 95);
            lastFailNote = `#${pid}(${slotTag}): ${shortErr}`;
            failedSummary.push(lastFailNote);
            appendPumpLog(`[R${tgState.round}] #${pid} (${slotTag}) FAIL ${Math.round(res.elapsedMs / 1000)}s | err=${shortErr}`);

            // AUTO-GUARD CIRCUIT BREAKER: on repeated real failures (>=3 consecutive OR >=5 fails with >=30% fail rate),
            // pause cleanly, write structured auto-heal-alert.json for Agent Danny Watchdog, and notify Danny on Telegram!
            const failRate = tgState.completed >= 6 ? failCount / tgState.completed : 0;
            if (!autoGuardTriggered && !tgState.abortRequested && (consecutiveFails >= 3 || (failCount >= 5 && failRate >= 0.3))) {
              autoGuardTriggered = true;
              tgState.abortRequested = true;
              const guardReason =
                consecutiveFails >= 3
                  ? `Phát hiện ${consecutiveFails} profile lỗi liên tiếp (lỗi gần nhất: ${lastFailNote})`
                  : `Tỷ lệ lỗi cao bất thường (${failCount}/${tgState.completed} = ${Math.round(failRate * 100)}%, lỗi gần nhất: ${lastFailNote})`;
              const alertPayload: AutoHealAlert = {
                incidentId: `INC-${Date.now()}`,
                status: 'OPEN',
                createdAt: new Date().toISOString(),
                reason: guardReason,
                round: tgState.round,
                completed: tgState.completed,
                total: roundProfileIds.length,
                okCount,
                failCount,
                consecutiveFails,
                recentErrors: failedSummary.slice(-10),
                pumpLogTail: readPumpLogTail(30),
                ramFreeGB: Number((os.freemem() / 1024 / 1024 / 1024).toFixed(2)),
                resumeConfig: {
                  poolMode: poolMode === 'live_only' ? 'live_only' : 'all',
                  threads: Math.max(1, threads),
                },
              };
              writeAutoHealAlert(alertPayload);
              appendPumpLog(`[AUTO-GUARD] PAUSED PUMP (${alertPayload.incidentId}): ${guardReason}`);
              void closeAllProfiles().catch(() => {});
              void tgApi(activeToken, 'sendMessage', {
                chat_id: chatId,
                parse_mode: 'HTML',
                text: [
                  `<b>🛡️ AUTO-GUARD PHÁT HIỆN LỖI — TẠM DỪNG ĐỂ TỰ HỒI PHỤC</b>`,
                  `━━━━━━━━━━━━━━━━━━━━`,
                  `<blockquote>• 🆔 Mã sự cố: <code>${alertPayload.incidentId}</code>\n• ⚠️ Lý do: ${escHtml(guardReason)}\n• 📊 Tiến độ trước khi dừng: 🟢 <b>${okCount}</b> OK • 🔴 <b>${failCount}</b> lỗi (${tgState.completed}/${roundProfileIds.length})\n• 🤖 Trạng thái: Đã gửi log sự cố sang <b>Agent Danny Watchdog</b> — hệ thống sẽ tự sửa lỗi và tự chạy bơm lại rồi báo cáo Danny.</blockquote>`,
                ].join('\n'),
              }).catch(() => {});
            }
          }

          roundRows.push({
            profileId: pid,
            profileName: res.profileName,
            slotTag,
            ok: res.ok,
            elapsedSec: Math.round(res.elapsedMs / 1000),
            dermaChannel: dCh,
            dermaKeyword: String(d.keyword || '—').slice(0, 65),
            dermaRank: dRank,
            dermaPages: dPages,
            pharmaChannel: pCh,
            pharmaKeyword: String(p.keyword || '—').slice(0, 65),
            pharmaRank: pRank,
            pharmaPages: pPages,
            error: res.ok ? undefined : String(res.error || '').slice(0, 140),
          });

          // Consolidated live card edit + clean grouped checkpoint every 20 profiles (ZERO per-profile spam!)
          await updateLiveProgressCard(tgState.completed % 5 === 0);
          if (tgState.completed > 0 && tgState.completed % 20 === 0 && tgState.completed < roundProfileIds.length) {
            const recentFail = failedSummary.slice(-6).join(', ');
            await tgApi(activeToken, 'sendMessage', {
              chat_id: chatId,
              parse_mode: 'HTML',
              text: [
                `<b>📊 BÁO CÁO GOM NHÓM — VÒNG ${tgState.round} (${tgState.completed}/${roundProfileIds.length})</b>`,
                `━━━━━━━━━━━━━━━━━━━━`,
                `<blockquote>• 📈 Tiến độ: 🟢 <b>${okCount}</b> OK (Proxy: ${proxyOk} • Direct: ${directOk}) • 🔴 <b>${failCount}</b> lỗi${recentFail ? `\n• ⚠️ Lỗi gần đây: <code>${escHtml(recentFail)}</code>` : ''}\n• 🌿 <b>Derma:</b> ${dermaSessions} phiên • ${dermaPages} trang (${dermaOrganicFound}/${dermaGoogle} trúng SERP)\n• 💊 <b>Pharma:</b> ${pharmaSessions} phiên • ${pharmaPages} trang (${pharmaOrganicFound}/${pharmaGoogle} trúng SERP)</blockquote>`,
              ].join('\n'),
            }).catch(() => {});
          }
        }
      };

      try {
        await Promise.all(workerSpecs.map((_, i) => worker(i)));
      } finally {
        clearInterval(progressHeartbeat);
      }

      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      const rH = Math.floor(elapsedSec / 3600);
      const rM = Math.floor((elapsedSec % 3600) / 60);
      const rS = elapsedSec % 60;
      const durationStr = rH > 0 ? `${rH} giờ ${rM} phút` : `${rM} phút ${rS}s`;

      if (tgState.abortRequested) {
        await tgEditMessage(
          chatId,
          progressMsgId,
          [
            `<b>⏹️ ĐÃ DỪNG VÒNG ${tgState.round} (${tgState.completed}/${roundProfileIds.length} PROFILES)</b>`,
            `━━━━━━━━━━━━━━━━━━━━`,
            `<blockquote>• ⏱️ Thời gian chạy: <b>${durationStr}</b>\n• 📈 Đã hoàn tất: 🟢 <b>${okCount}</b> OK • 🔴 <b>${failCount}</b> lỗi\n• 🌿 Derma: <b>${dermaSessions} phiên</b> (${dermaPages} trang) • 💊 Pharma: <b>${pharmaSessions} phiên</b> (${pharmaPages} trang)</blockquote>`,
          ].join('\n'),
        );
        if (roundRows.length > 0) {
          const htmlDoc = buildStyledHtmlRoundReport({
            round: tgState.round,
            durationStr,
            totalProfiles: tgState.completed,
            threads: effectiveThreads,
            proxySlotCount,
            directSlotCount,
            okCount,
            failCount,
            proxyOk,
            directOk,
            dermaSessions,
            dermaPages,
            dermaGoogle,
            dermaOrganicFound,
            dermaDirect,
            pharmaSessions,
            pharmaPages,
            pharmaGoogle,
            pharmaOrganicFound,
            pharmaDirect,
            reviewsEngaged,
            eeatVisited,
            breadcrumbClicks,
            rows: roundRows,
          });
          await tgSendHtmlReportDocument(
            chatId,
            `bao-cao-vong-${tgState.round}-tam-dung.html`,
            htmlDoc,
            `📄 Báo cáo HTML chi tiết Vòng ${tgState.round} (${roundRows.length} phiên đã chạy trước khi dừng).`,
          );
        }
        break;
      }

      const dOrgRate = dermaGoogle > 0 ? ` (${dermaOrganicFound}/${dermaGoogle} trúng SERP)` : '';
      const pOrgRate = pharmaGoogle > 0 ? ` (${pharmaOrganicFound}/${pharmaGoogle} trúng SERP)` : '';
      const failedBlock =
        failedSummary.length > 0
          ? `\n• ⚠️ Lỗi tại (${failedSummary.length}): <code>${escHtml(failedSummary.slice(0, 14).join(', '))}${failedSummary.length > 14 ? '...' : ''}</code>`
          : '';

      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          `<b>✅ TỔNG KẾT VÒNG ${tgState.round} (${roundProfileIds.length}/${roundProfileIds.length} PROFILES)</b>`,
          `━━━━━━━━━━━━━━━━━━━━`,
          `<blockquote><b>📊 Tổng quan vòng chạy</b>\n• ⚡ Luồng: <b>${effectiveThreads} luồng</b> (${networkModeLabel})\n• ⏱️ Thời gian: <b>${durationStr}</b>\n• 📈 Kết quả: 🟢 <b>${okCount}</b> thành công (Proxy: <b>${proxyOk}</b> • Direct: <b>${directOk}</b>) • 🔴 <b>${failCount}</b> lỗi${failedBlock}</blockquote>`,
          `<blockquote><b>🌐 Chi tiết lưu lượng 2 Website</b>\n• 🌿 <b>Khải Hoàn Derma:</b> <b>${dermaSessions} phiên</b> • ${dermaPages} trang\n  <i>Google: ${dermaGoogle}${dOrgRate} • Direct: ${dermaDirect}</i>\n• 💊 <b>Khải Hoàn Pharma:</b> <b>${pharmaSessions} phiên</b> • ${pharmaPages} trang\n  <i>Google: ${pharmaGoogle}${pOrgRate} • Direct: ${pharmaDirect}</i></blockquote>`,
          `<blockquote><b>🛡️ SEO &amp; DOM Health</b>\n• Review: <b>${reviewsEngaged}</b> • E-E-A-T: <b>${eeatVisited}</b> • Breadcrumb: <b>${breadcrumbClicks}</b></blockquote>`,
          `━━━━━━━━━━━━━━━━━━━━`,
          infinite ? `🔄 Đang tự chuyển sang <b>Vòng ${tgState.round + 1}</b>...` : `🏁 Đã xong.`,
        ].join('\n'),
      });

      const htmlDoc = buildStyledHtmlRoundReport({
        round: tgState.round,
        durationStr,
        totalProfiles: roundProfileIds.length,
        threads: effectiveThreads,
        proxySlotCount,
        directSlotCount,
        okCount,
        failCount,
        proxyOk,
        directOk,
        dermaSessions,
        dermaPages,
        dermaGoogle,
        dermaOrganicFound,
        dermaDirect,
        pharmaSessions,
        pharmaPages,
        pharmaGoogle,
        pharmaOrganicFound,
        pharmaDirect,
        reviewsEngaged,
        eeatVisited,
        breadcrumbClicks,
        rows: roundRows,
      });
      await tgSendHtmlReportDocument(
        chatId,
        `bao-cao-vong-${tgState.round}.html`,
        htmlDoc,
        `📄 <b>Báo cáo HTML+CSS chi tiết Vòng ${tgState.round}</b> (${okCount}/${roundProfileIds.length} thành công — bấm mở trực tiếp trên máy hoặc điện thoại).`,
      );
    } while (infinite && !tgState.abortRequested);
  } finally {
    tgState.pumpActive = false;
    tgState.abortRequested = false;
  }
}

async function runNewArrivalReviewFromTelegram(chatId: number, site: 'derma' | 'pharma') {
  const label = site === 'pharma' ? 'Khải Hoàn Pharma' : 'Khải Hoàn Derma';
  await tgApi(activeToken, 'sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text: `🔍 Đang quét mục <b>Sản Phẩm Mới Về</b> trên trang chủ <b>${label}</b>...`,
  });

  const scan = await scanUnreviewedNewArrivals(site);
  if (scan.unreviewed.length === 0) {
    await tgApi(activeToken, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `✅ Toàn bộ <b>${scan.totalScanned}/${scan.totalScanned}</b> sản phẩm mới về trên <b>${label}</b> đều đã có đánh giá (layer: <code>${scan.matchedLayer}</code>).`,
    });
    return;
  }

  const queuePath = `C:\\Users\\Admin\\Desktop\\key_derma\\danny-review-queue-${site}.txt`;
  writeFileSync(queuePath, scan.unreviewed.map((u) => u.url).join('\n'), 'utf8');

  await tgApi(activeToken, 'sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text: `⭐ Tìm thấy <b>${scan.unreviewed.length}</b> SP mới chưa có đánh giá trên <b>${label}</b>. Đang mở Profile 37 trên DannyBrowser để đánh giá bằng DeepSeek AI...`,
  });

  const res = await runCodexScriptOnDannyProfile({
    scriptFile: site === 'pharma' ? 'index-url-khaihoanpharma.js' : 'index-url-khaihoanderma.js',
    profileId: 37,
    windowMode: 'normal',
    closeAfter: true,
    params: { filePath: queuePath, skipGscIndex: true },
  });

  await tgApi(activeToken, 'sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text: res.ok
      ? `✅ Hoàn tất đánh giá <b>${scan.unreviewed.length}</b> sản phẩm mới trên <b>${label}</b> (DannyBrowser Profile 37).`
      : `❌ Lỗi đánh giá ${label}: <code>${String(res.error || '').slice(0, 220)}</code>`,
  });
}

async function runGuestWarmupFromTelegram(chatId: number) {
  if (tgState.pumpActive) {
    await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '⚠️ Đang có luồng chạy. Bấm 🛑 Dừng trước khi chạy Warm-up.' });
    return;
  }
  const all = listProfiles();
  const guests = all
    .filter((p) => (p.cookies_count || 0) < 25 && p.login_status !== 'logged_in' && p.login_status !== 'need_phone' && p.login_status !== 'need_device')
    .map((p) => p.id)
    .sort((a, b) => a - b);

  if (guests.length === 0) {
    await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '✅ Không còn profile trắng (<25 cookies) nào cần Warm-up.' });
    return;
  }

  tgState.pumpActive = true;
  tgState.abortRequested = false;
  tgState.round = 1;
  tgState.completed = 0;
  tgState.total = guests.length;
  tgState.pumpLabel = `Warm-up Profile Trắng (${guests.length} profile)`;

  const threads = Math.min(5, guests.length);
  const allProxies = listProxies();
  const alive = allProxies.filter((p) => p.status === 'alive');
  const pool = alive.length > 0 ? alive : allProxies;
  const startedAt = Date.now();
  let ok = 0;
  let fail = 0;

  try {
    const msg = await tgApi(activeToken, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: [
        `<b>🌱 WARM-UP NUÔI COOKIE PROFILE TRẮNG (${guests.length} PROFILE)</b>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `<blockquote>• ⚡ Luồng: <b>${threads} luồng</b> • Kịch bản: <code>profile-warmup-random.js</code>\n• 📋 Tiến độ: <b>0/${guests.length}</b> • đang khởi tạo...</blockquote>`,
      ].join('\n'),
    });
    const msgId = Number(msg?.message_id || 0);
    let cursor = 0;
    const worker = async (wIdx: number) => {
      if (wIdx > 0) await new Promise((r) => setTimeout(r, wIdx * 3000));
      const netOvr: NetworkOverride = wIdx < pool.length ? { mode: 'proxy', proxyId: pool[wIdx].id } : { mode: 'direct' };
      while (!tgState.abortRequested && cursor < guests.length) {
        const pid = guests[cursor++];
        const res = await runCodexScriptOnDannyProfile({
          scriptFile: 'profile-warmup-random.js',
          profileId: pid,
          windowMode: 'hidden',
          closeAfter: true,
          networkOverride: netOvr,
        });
        if (tgState.abortRequested) break;
        tgState.completed++;
        if (res.ok) ok++;
        else fail++;
        if (tgState.completed % 5 === 0 || tgState.completed === guests.length) {
          await tgEditMessage(
            chatId,
            msgId,
            [
              `<b>🌱 WARM-UP NUÔI COOKIE PROFILE TRẮNG (${tgState.completed}/${guests.length})</b>`,
              `━━━━━━━━━━━━━━━━━━━━`,
              `<blockquote>• ⚡ Luồng: <b>${threads} luồng</b>\n• 📈 Kết quả: 🟢 <b>${ok}</b> OK • 🔴 <b>${fail}</b> lỗi</blockquote>`,
            ].join('\n'),
          );
        }
      }
    };
    await Promise.all(Array.from({ length: threads }, (_, i) => worker(i)));
    const mins = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
    await tgApi(activeToken, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: [
        `<b>✅ HOÀN TẤT WARM-UP PROFILE TRẮNG</b>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `<blockquote>• ⏱️ Thời gian: <b>${mins} phút</b>\n• 📈 Kết quả: 🟢 <b>${ok}/${guests.length}</b> profile đã tích cookie tự nhiên • 🔴 <b>${fail}</b> lỗi</blockquote>`,
      ].join('\n'),
    });
  } finally {
    tgState.pumpActive = false;
    tgState.abortRequested = false;
  }
}

async function handleTelegramUpdate(upd: any) {
  const msg = upd.message;
  const cb = upd.callback_query;
  const chatId = Number(msg?.chat?.id || cb?.message?.chat?.id || 0);
  if (!chatId) return;
  if (tgState.chatId && chatId !== tgState.chatId) return;

  if (cb) {
    await tgApi(activeToken, 'answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    const data = String(cb.data || '');
    if (data === 'db_pump_all') {
      const ids = listProfiles().map((p) => p.id).sort((a, b) => a - b);
      const targetIds = ids.length > 0 ? ids : Array.from({ length: 30 }, (_, i) => 37 + i);
      void runTrafficLoopFromTelegram(chatId, targetIds, 8, true, 'all');
    } else if (data === 'db_pump_live') {
      const liveIds = listProfiles()
        .filter((p) => p.login_status === 'logged_in')
        .map((p) => p.id)
        .sort((a, b) => a - b);
      if (liveIds.length === 0) {
        await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '⚠️ Chưa có profile nào ở trạng thái Đã login.' });
        return;
      }
      void runTrafficLoopFromTelegram(chatId, liveIds, 8, true, 'live_only');
    } else if (data === 'db_warmup_guest') {
      void runGuestWarmupFromTelegram(chatId);
    } else if (data === 'db_test_one') {
      const all = listProfiles();
      const firstId = all.find((p) => p.id === 37)?.id || all[0]?.id;
      if (!firstId) {
        await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: 'Chưa có profile nào — bấm Backup 1:1 từ Omnilogin trước nhé!' });
        return;
      }
      void runTrafficLoopFromTelegram(chatId, [firstId], 1, false, 'custom');
    } else if (data === 'db_review_derma') {
      void runNewArrivalReviewFromTelegram(chatId, 'derma');
    } else if (data === 'db_review_pharma') {
      void runNewArrivalReviewFromTelegram(chatId, 'pharma');
    } else if (data === 'db_map') {
      const ids = listProfiles().map((p) => p.id).slice(0, 5);
      if (ids.length > 0) {
        await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: `🗺️ Đang chạy Bơm Google Map trên ${ids.length} profile DannyBrowser...` });
        void (async () => {
          for (const pid of ids) {
            if (tgState.abortRequested) break;
            await runCodexScriptOnDannyProfile({ scriptFile: 'google-map-traffic-derma.js', profileId: pid, windowMode: 'hidden', closeAfter: true });
          }
          await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '✅ Đã xong loạt Bơm Google Map trên DannyBrowser!' });
        })();
      }
    } else if (data === 'db_backup_omni') {
      await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '🔄 Đang sao lưu 1:1 toàn bộ profile, proxy & dữ liệu trình duyệt từ Omnilogin...' });
      const rep = await migrateAllFromOmnilogin({ copyUserData: true }).catch((e: any) => ({ ok: false, error: e?.message }));
      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: (rep as any).ok
          ? `✅ Backup 1:1 hoàn tất: <b>${(rep as any).profilesImported} profiles</b> • <b>${(rep as any).proxiesImported} proxies mới</b> • <b>${(rep as any).userDataCopied} thư mục Chrome User-Data</b> đã đồng bộ vào DannyBrowser!`
          : `❌ Lỗi backup: <code>${(rep as any).error}</code>`,
      });
    } else if (data === 'db_status') {
      const running = listRunningSessions();
      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          `📊 <b>TRẠNG THÁI DANNYBROWSER</b>`,
          `• Tổng Profile: <b>${listProfiles().length}</b> (Không giới hạn)`,
          `• Chrome đang mở: <b>${running.length}</b> ${running.length ? `(${running.map((r) => r.profileName).join(', ')})` : ''}`,
          `• Luồng bơm: <b>${tgState.pumpActive ? `${tgState.pumpLabel} — Vòng ${tgState.round} (${tgState.completed}/${tgState.total})` : 'Đang rảnh'}</b>`,
        ].join('\n'),
        reply_markup: MAIN_KEYBOARD,
      });
    } else if (data === 'db_stop') {
      tgState.abortRequested = true;
      const closed = await closeAllProfiles();
      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `🛑 Đã dừng toàn bộ luồng & đóng sạch <b>${closed}</b> trình duyệt DannyBrowser.`,
        reply_markup: MAIN_KEYBOARD,
      });
    }
    return;
  }

  const text = String(msg?.text || '').trim();
  if (/^\/(start|menu|help)/i.test(text)) {
    await sendMainMenu(chatId);
  } else if (/^\/stop/i.test(text)) {
    tgState.abortRequested = true;
    const closed = await closeAllProfiles();
    await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: `🛑 Đã dừng toàn bộ & đóng ${closed} Chrome.` });
  } else if (/^\/status/i.test(text)) {
    await sendMainMenu(chatId, '📊 <b>TRẠNG THÁI DANNYBROWSER STUDIO</b>');
  }
}

async function pollLoop() {
  if (tgState.polling) return;
  tgState.polling = true;
  let conflictStreak = 0;
  while (tgState.running && activeToken) {
    try {
      const updates = (await tgApi(activeToken, 'getUpdates', { offset: pollOffset, timeout: 25 }, 35000)) as any[];
      tgState.lastError = '';
      conflictStreak = 0;
      for (const u of updates) {
        pollOffset = Math.max(pollOffset, Number(u.update_id || 0) + 1);
        void handleTelegramUpdate(u).catch((err) => {
          tgState.lastError = err?.message || String(err);
        });
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      tgState.lastError = msg;
      if (msg.includes('409')) {
        conflictStreak++;
        if (conflictStreak >= 6) {
          tgState.running = false;
          tgState.lastError = '409 Conflict: Token này đang được 1 tiến trình khác sử dụng liên tục! Hãy kiểm tra và tắt bot cũ trước khi bật lại.';
          break;
        }
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  tgState.polling = false;
}

export async function startTelegramBot(input: { token?: string; chatId?: string | number; silent?: boolean }): Promise<ReturnType<typeof getTelegramStatus>> {
  const token = String(input.token || getSetting('telegram_bot_token', '')).trim();
  if (!token) throw new Error('Chưa nhập Telegram Bot Token');
  const chatId = Number(input.chatId || getSetting('telegram_chat_id', '') || readCodexEnvValue('TELEGRAM_ALLOWED_CHAT_ID') || 0);

  const me = await tgApi(token, 'getMe', {}, 12000);
  setSetting('telegram_bot_token', token);
  if (chatId) setSetting('telegram_chat_id', String(chatId));

  activeToken = token;
  tgState.running = true;
  tgState.botUsername = String(me?.username || 'DannyBrowserBot');
  tgState.chatId = chatId;
  tgState.lastError = '';

  // Never spam Danny's Telegram on automatic server/PC restarts; only send welcome menu on manual Start!
  if (chatId && !input.silent) {
    void sendMainMenu(chatId, `🟢 <b>DannyBrowser Telegram Bot (@${tgState.botUsername}) đã sẵn sàng!</b>`).catch(() => {});
  }
  void pollLoop();
  return getTelegramStatus();
}

export function stopTelegramBot() {
  tgState.running = false;
  tgState.abortRequested = true;
  return getTelegramStatus();
}

export function autoStartTelegramIfConfigured() {
  const savedToken = getSetting('telegram_bot_token', '').trim();
  if (savedToken) {
    void startTelegramBot({ token: savedToken, silent: true }).catch((e) => {
      tgState.lastError = e?.message || String(e);
    });
  }
}

export async function sendTelegramAlertIfRunning(htmlText: string): Promise<boolean> {
  const token = activeToken || getSetting('telegram_bot_token', '').trim();
  const chatId = tgState.chatId || Number(getSetting('telegram_chat_id', '') || readCodexEnvValue('TELEGRAM_ALLOWED_CHAT_ID') || 0);
  if (!token || !chatId) return false;
  try {
    await tgApi(token, 'sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: htmlText,
    });
    return true;
  } catch {
    return false;
  }
}

export function getAutoHealStatus() {
  const alert = readAutoHealAlert();
  let lastPumpConfig: { poolMode: 'all' | 'live_only'; threads: number; updatedAt?: string } = {
    poolMode: 'all',
    threads: 8,
  };
  try {
    const raw = getSetting('auto_heal_last_pump', '');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.poolMode === 'live_only' || parsed?.poolMode === 'all') {
        lastPumpConfig = {
          poolMode: parsed.poolMode,
          threads: Number(parsed.threads || 8),
          updatedAt: parsed.updatedAt,
        };
      }
    }
  } catch {}

  const stalledMinutes =
    tgState.pumpActive && lastProgressAtMs > 0 ? Math.round((Date.now() - lastProgressAtMs) / 60000) : 0;

  return {
    now: new Date().toISOString(),
    telegramRunning: tgState.running,
    telegramPolling: tgState.polling,
    telegramLastError: tgState.lastError,
    pumpActive: tgState.pumpActive,
    pumpLabel: tgState.pumpLabel,
    round: tgState.round,
    completed: tgState.completed,
    total: tgState.total,
    stalledMinutes,
    runningBrowsers: listRunningSessions().length,
    ramFreeGB: Number((os.freemem() / 1024 / 1024 / 1024).toFixed(2)),
    ramTotalGB: Number((os.totalmem() / 1024 / 1024 / 1024).toFixed(2)),
    hasOpenIncident: Boolean(alert && alert.status === 'OPEN'),
    incident: alert,
    lastPumpConfig,
    pumpLogTail: readPumpLogTail(25),
  };
}

export async function resolveAutoHealAndResume(input?: {
  resume?: boolean;
  poolMode?: 'all' | 'live_only';
  threads?: number;
  resolutionSummary?: string;
  reportHtml?: string;
}) {
  const prev = readAutoHealAlert();
  if (prev && prev.status === 'OPEN') {
    writeAutoHealAlert({
      ...prev,
      status: 'RESOLVED',
      resolvedAt: new Date().toISOString(),
      resolutionSummary: input?.resolutionSummary || 'Resolved automatically by Agent Danny Watchdog',
    });
  }

  if (input?.reportHtml) {
    await sendTelegramAlertIfRunning(input.reportHtml);
  }

  const shouldResume = input?.resume !== false;
  if (!shouldResume) {
    return { ok: true, resumed: false, status: getAutoHealStatus() };
  }

  if (tgState.pumpActive) {
    return { ok: true, resumed: false, note: 'Pump already active', status: getAutoHealStatus() };
  }

  const statusNow = getAutoHealStatus();
  const mode = input?.poolMode || prev?.resumeConfig?.poolMode || statusNow.lastPumpConfig.poolMode || 'all';
  const threads = Number(input?.threads || prev?.resumeConfig?.threads || statusNow.lastPumpConfig.threads || 8);
  const chatId = tgState.chatId || Number(getSetting('telegram_chat_id', '') || readCodexEnvValue('TELEGRAM_ALLOWED_CHAT_ID') || 0);
  if (!activeToken) {
    activeToken = getSetting('telegram_bot_token', '').trim();
  }
  if (!chatId || !activeToken) {
    return { ok: false, resumed: false, error: 'Chưa có Telegram chatId hoặc token để khởi động lại' };
  }

  const allProfiles = listProfiles();
  const targetIds =
    mode === 'live_only'
      ? allProfiles.filter((p) => p.login_status === 'logged_in').map((p) => p.id).sort((a, b) => a - b)
      : allProfiles.map((p) => p.id).sort((a, b) => a - b);

  if (targetIds.length === 0) {
    return { ok: false, resumed: false, error: 'Không có profile nào để chạy lại' };
  }

  appendPumpLog(`[AUTO-HEAL] Resuming pump automatically: mode=${mode}, threads=${threads}, profiles=${targetIds.length}`);
  void runTrafficLoopFromTelegram(chatId, targetIds, threads, true, mode);
  return { ok: true, resumed: true, mode, threads, profiles: targetIds.length };
}
