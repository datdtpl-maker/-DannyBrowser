// TypeScript (Node.js ESM, Windows) — 1:1 Telegram Bot Controller running directly on DannyBrowser Studio

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_ROOT, getSetting, listProfiles, setSetting } from './db.js';
import { closeAllProfiles, listRunningSessions } from './browser-manager.js';
import { migrateAllFromOmnilogin } from './omni-migrator.js';
import { runCodexScriptOnDannyProfile } from './omni-compat-shim.js';
import { scanUnreviewedNewArrivals } from './codex-sync/scan-new-arrivals.js';
import { prepareRoundKeywordPlan, prefetchNextRoundPlan } from './codex-sync/round-keyword-planner.js';
import { syncAllSiteProductsIfStale } from './codex-sync/sync-pharma-products.js';
import { syncAllKeywordHunterIfStale } from './codex-sync/sync-keyword-hunter.js';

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
    [{ text: '🚀 Bơm Traffic Web 1:1 (5 luồng • DannyBrowser)', callback_data: 'db_pump_all' }],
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

async function runTrafficLoopFromTelegram(chatId: number, profileIds: number[], threads: number, infinite: boolean) {
  if (tgState.pumpActive) {
    await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: '⚠️ Đang có luồng chạy. Bấm 🛑 Dừng trước khi chạy lệnh mới.' });
    return;
  }
  tgState.pumpActive = true;
  tgState.abortRequested = false;
  tgState.round = 0;
  tgState.pumpLabel = infinite ? 'Bơm Traffic Web 1:1 (Lặp liên tục)' : `Test ${profileIds.length} Profile`;

  try {
    do {
      tgState.round++;
      tgState.completed = 0;
      tgState.total = profileIds.length;

      // Sync + Prepare pre-analyzed 30-profile round plan + prefetch next round!
      await Promise.allSettled([syncAllSiteProductsIfStale(1), syncAllKeywordHunterIfStale(1)]);
      const { plan, fromPrefetch } = await prepareRoundKeywordPlan(tgState.round, profileIds);
      if (infinite) prefetchNextRoundPlan(tgState.round + 1, profileIds);

      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          `🚀 <b>KHỞI CHẠY VÒNG ${tgState.round} TRÊN DANNYBROWSER</b>`,
          `• 📋 Số profile: <b>${profileIds.length}</b> • ⚡ <b>${threads} luồng song song</b>`,
          `• 🎯 Kế hoạch (${fromPrefetch ? '⚡ đã phân tích trước' : 'mới tạo'}): Derma <b>${plan.summary.uniqueDermaKeywords} kw</b> • Pharma <b>${plan.summary.uniquePharmaKeywords} kw</b> (<b>${plan.summary.pharmaArticlesPlanned} bài viết</b>)`,
        ].join('\n'),
      });

      // Partition profiles into independent shards (1 worker thread = 1 dedicated proxy slot)
      const shards: number[][] = Array.from({ length: Math.min(threads, profileIds.length) }, () => []);
      profileIds.forEach((id, idx) => shards[idx % shards.length].push(id));

      let okCount = 0;
      let failCount = 0;
      const startedAt = Date.now();

      const worker = async (wIdx: number) => {
        if (wIdx > 0) await new Promise((r) => setTimeout(r, wIdx * 5000));
        for (const pid of shards[wIdx]) {
          if (tgState.abortRequested) break;
          const res = await runCodexScriptOnDannyProfile({
            scriptFile: 'khaihoan-derma-rank-qa.js',
            profileId: pid,
            windowMode: 'hidden',
            closeAfter: true,
          });
          tgState.completed++;
          if (res.ok) okCount++;
          else {
            failCount++;
            await tgApi(activeToken, 'sendMessage', {
              chat_id: chatId,
              parse_mode: 'HTML',
              text: `⚠️ <b>Profile ${res.profileName} (ID ${pid}) lỗi:</b> <code>${String(res.error || '').slice(0, 200)}</code>`,
            }).catch(() => {});
          }
        }
      };

      await Promise.all(shards.map((_, i) => worker(i)));
      const mins = Math.round((Date.now() - startedAt) / 60000);

      await tgApi(activeToken, 'sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: [
          `✅ <b>TỔNG KẾT VÒNG ${tgState.round} (DANNYBROWSER)</b>`,
          `• ⏱️ Thời gian: <b>${mins} phút</b>`,
          `• 📈 Kết quả: 🟢 <b>${okCount}</b> thành công • 🔴 <b>${failCount}</b> lỗi`,
          infinite && !tgState.abortRequested ? `🔄 Đang tự chuyển sang Vòng ${tgState.round + 1}...` : `🏁 Đã xong.`,
        ].join('\n'),
      });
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
      void runTrafficLoopFromTelegram(chatId, targetIds, 5, true);
    } else if (data === 'db_test_one') {
      const all = listProfiles();
      const firstId = all.find((p) => p.id === 37)?.id || all[0]?.id;
      if (!firstId) {
        await tgApi(activeToken, 'sendMessage', { chat_id: chatId, text: 'Chưa có profile nào — bấm Backup 1:1 từ Omnilogin trước nhé!' });
        return;
      }
      void runTrafficLoopFromTelegram(chatId, [firstId], 1, false);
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
