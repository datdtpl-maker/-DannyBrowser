// TypeScript (Node.js ESM) — Multi-Thread AI Workflow Runner (Code + Visual Steps) & Interval Scheduler

import { EventEmitter } from 'node:events';
import type { Page } from 'playwright-core';
import {
  createWorkflowRun,
  finishWorkflowRun,
  getProfile,
  getWorkflow,
  listSchedules,
  updateSchedule,
  type WorkflowRow,
} from './db.js';
import { closeProfile, listRunningSessions, openProfile } from './browser-manager.js';
import { setProfileLoginStatus, type LoginHealthStatus } from './cookie-health.js';
import { generateTotpCode } from './totp.js';

export type VisualStep =
  | { type: 'goto'; url: string; waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }
  | { type: 'wait'; ms: number }
  | { type: 'click'; selector: string }
  | { type: 'type'; selector: string; text: string; delay?: number }
  | { type: 'press_key'; key: string }
  | { type: 'scroll'; y: number; steps?: number }
  | { type: 'extract_text'; selector?: string }
  | { type: 'extract_title' }
  | { type: 'eval_js'; expression: string }
  | { type: 'screenshot' };

export const runnerEvents = new EventEmitter();
runnerEvents.setMaxListeners(100);

type BatchState = {
  active: boolean;
  batchId: string;
  workflowName: string;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  abortRequested: boolean;
};

let currentBatch: BatchState = {
  active: false,
  batchId: '',
  workflowName: '',
  total: 0,
  completed: 0,
  succeeded: 0,
  failed: 0,
  abortRequested: false,
};

export function getBatchState(): BatchState {
  return { ...currentBatch };
}

export function stopActiveBatch(): void {
  currentBatch.abortRequested = true;
  emitLog('system', 0, '⏹️ Đã nhận lệnh DỪNG hàng loạt — đang đóng các luồng đang chạy...');
}

function emitLog(level: string, profileId: number, message: string): void {
  const line = `[${new Date().toLocaleTimeString('vi-VN')}] [P${profileId}] ${message}`;
  runnerEvents.emit('log', { ts: new Date().toISOString(), level, profileId, message, line });
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

async function executeVisualSteps(
  page: Page,
  steps: VisualStep[],
  log: (msg: string) => void,
): Promise<Record<string, unknown>> {
  const outputs: Record<string, unknown> = {};
  for (let i = 0; i < steps.length; i++) {
    if (currentBatch.abortRequested) throw new Error('Stopped by user');
    const step = steps[i];
    log(`Step ${i + 1}/${steps.length}: ${step.type}`);

    if (step.type === 'goto') {
      await page.goto(step.url, { waitUntil: step.waitUntil || 'domcontentloaded', timeout: 45000 });
    } else if (step.type === 'wait') {
      await new Promise((r) => setTimeout(r, Math.max(100, Number(step.ms || 1000))));
    } else if (step.type === 'click') {
      await page.locator(step.selector).first().click({ timeout: 15000 });
    } else if (step.type === 'type') {
      const loc = page.locator(step.selector).first();
      await loc.click({ timeout: 15000 });
      await loc.fill('');
      await loc.type(step.text || '', { delay: Number(step.delay ?? 45) });
    } else if (step.type === 'press_key') {
      await page.keyboard.press(step.key || 'Enter');
    } else if (step.type === 'scroll') {
      const count = Math.max(1, Number(step.steps || 3));
      const perStep = Math.round(Number(step.y || 600) / count);
      for (let s = 0; s < count; s++) {
        await page.mouse.wheel(0, perStep);
        await new Promise((r) => setTimeout(r, 350));
      }
    } else if (step.type === 'extract_title') {
      outputs[`step_${i + 1}_title`] = await page.title();
      log(`Title: ${outputs[`step_${i + 1}_title`]}`);
    } else if (step.type === 'extract_text') {
      const txt = step.selector
        ? await page.locator(step.selector).first().innerText({ timeout: 10000 })
        : await page.evaluate(() => document.body.innerText.slice(0, 1500));
      outputs[`step_${i + 1}_text`] = txt.slice(0, 1500);
    } else if (step.type === 'eval_js') {
      outputs[`step_${i + 1}_eval`] = await page.evaluate((code) => (0, eval)(code), step.expression);
    } else if (step.type === 'screenshot') {
      const buf = await page.screenshot({ type: 'jpeg', quality: 70 });
      outputs[`step_${i + 1}_screenshotBytes`] = buf.length;
    }
  }
  return { ok: true, url: page.url(), title: await page.title().catch(() => ''), outputs };
}

export async function runWorkflowOnProfile(
  workflowId: number,
  profileId: number,
  options?: { params?: Record<string, unknown>; closeAfter?: boolean; windowMode?: 'tile' | 'normal' | 'hidden' },
): Promise<{ ok: boolean; runId: number; result?: unknown; error?: string; logs: string[] }> {
  const wf = getWorkflow(workflowId);
  if (!wf) throw new Error(`Không tìm thấy Workflow ID ${workflowId}`);
  const profile = getProfile(profileId);
  if (!profile) throw new Error(`Không tìm thấy Profile ID ${profileId}`);

  const runRow = createWorkflowRun({
    workflow_id: wf.id,
    workflow_name: wf.name,
    profile_id: profile.id,
    profile_name: profile.name,
  });

  const logs: string[] = [];
  const log = (msg: string) => {
    const text = String(msg);
    logs.push(`[${new Date().toLocaleTimeString('vi-VN')}] ${text}`);
    emitLog('info', profile.id, text);
  };

  const startedAt = Date.now();
  try {
    log(`Đang mở trình duyệt Profile "${profile.name}" (ID ${profile.id})...`);
    const session = await openProfile(profile.id, {
      windowMode: options?.windowMode,
      skipStartupUrl: true,
    });

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    let result: unknown = {};

    if (wf.mode === 'steps') {
      const steps = JSON.parse(wf.steps_json || '[]') as VisualStep[];
      result = await executeVisualSteps(session.page, steps, log);
    } else {
      const fn = new AsyncFunction('page', 'context', 'browser', 'profile', 'params', 'log', 'sleep', wf.code);
      const profRow = profile as any;
      result = await fn(
        session.page,
        session.context,
        session.browser,
        {
          id: profile.id,
          name: profile.name,
          os: profile.os,
          notes: profile.notes || '',
          tags: profile.tags || '',
          account_email: String(profRow.account_email || ''),
          account_password: String(profRow.account_password || ''),
          totp_secret: String(profRow.totp_secret || ''),
          login_status: String(profRow.login_status || 'unknown'),
          fingerprint: session.fingerprint,
          getTotp: (secret?: string) => generateTotpCode(secret || String(profRow.totp_secret || '')),
          markStatus: (st: LoginHealthStatus, note?: string) => setProfileLoginStatus(profile.id, st, note || ''),
        },
        options?.params || {},
        log,
        sleep,
      );
    }

    const durationMs = Date.now() - startedAt;
    const resObj = result && typeof result === 'object' ? (result as Record<string, unknown>) : null;
    if (resObj && resObj.keepOpen === true) {
      log(`⏸️ Giữ nguyên cửa sổ Chrome đang mở để Danny tự xử lý tay (${String(resObj.reason || 'CAPTCHA')})`);
      finishWorkflowRun(runRow.id, 'stopped', logs.join('\n'), result, durationMs);
      return { ok: false, runId: runRow.id, result, error: String(resObj.reason || 'Giữ cửa sổ chờ thao tác tay'), logs };
    }
    log(`✅ Hoàn tất thành công trong ${(durationMs / 1000).toFixed(1)}s`);
    finishWorkflowRun(runRow.id, 'success', logs.join('\n'), result, durationMs);
    if (options?.closeAfter !== false) {
      await closeProfile(profile.id).catch(() => {});
    }
    return { ok: true, runId: runRow.id, result, logs };
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    const durationMs = Date.now() - startedAt;
    log(`❌ Lỗi: ${errMsg}`);
    if (/Sai mật khẩu/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'dead_account', 'Sai mật khẩu');
    } else if (/Passkey|challenge\/pk|challenge\/sk/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'dead_account', 'Yêu cầu Passkey');
    } else if (/mail khôi phục|Email khôi phục|challenge\/ootp|challenge\/kpe/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'dead_account', 'Lỗi mail khôi phục');
    } else if (/không tồn tại|bị xóa|vô hiệu hóa|DEAD_ACCOUNT/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'dead_account', 'Không tồn tại / Khóa');
    } else if (/Duyệt thiết bị|NEED_DEVICE|challenge\/dp|challenge\/az/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'need_device');
    } else if (/Cần SĐT|NEED_PHONE|số điện thoại/i.test(errMsg)) {
      setProfileLoginStatus(profile.id, 'need_phone');
    }
    finishWorkflowRun(runRow.id, currentBatch.abortRequested ? 'stopped' : 'failed', logs.join('\n'), { error: errMsg }, durationMs);
    if (options?.closeAfter !== false) {
      await closeProfile(profile.id).catch(() => {});
    }
    return { ok: false, runId: runRow.id, error: errMsg, logs };
  }
}

export async function runWorkflowBatch(input: {
  workflowId: number;
  profileIds: number[];
  threads?: number;
  closeAfter?: boolean;
  windowMode?: 'tile' | 'normal' | 'hidden';
  params?: Record<string, unknown>;
}): Promise<BatchState> {
  const wf = getWorkflow(input.workflowId);
  if (!wf) throw new Error(`Không tìm thấy Workflow ID ${input.workflowId}`);
  const ids = input.profileIds.filter((x) => Number.isInteger(x) && x > 0);
  if (ids.length === 0) throw new Error('Chưa chọn profile nào để chạy');

  const concurrency = Math.max(1, Math.min(20, Number(input.threads || 3), ids.length));
  currentBatch = {
    active: true,
    batchId: `batch_${Date.now()}`,
    workflowName: wf.name,
    total: ids.length,
    completed: 0,
    succeeded: 0,
    failed: 0,
    abortRequested: false,
  };
  emitLog('system', 0, `🚀 Khởi chạy Workflow "${wf.name}" trên ${ids.length} profile (${concurrency} luồng song song)`);

  let cursor = 0;
  let handoffOpened = 0;
  const worker = async (wIdx: number) => {
    if (wIdx > 0) await new Promise((r) => setTimeout(r, wIdx * 1200));
    while (!currentBatch.abortRequested && cursor < ids.length) {
      // Prevent RAM overflow if 4+ manual CAPTCHA handoff windows are already open waiting for the user
      if (handoffOpened >= 4 && listRunningSessions().length >= 4) {
        currentBatch.abortRequested = true;
        emitLog('system', 0, '⏸️ Đã giữ mở 4 cửa sổ chờ Danny tự tick CAPTCHA tay — xử lý xong hãy bấm Auto Login tiếp!');
        break;
      }
      const pid = ids[cursor++];
      const res = await runWorkflowOnProfile(wf.id, pid, {
        params: input.params,
        closeAfter: input.closeAfter ?? true,
        windowMode: input.windowMode,
      });
      const resObj = res.result && typeof res.result === 'object' ? (res.result as Record<string, unknown>) : null;
      if (resObj && resObj.keepOpen === true) {
        handoffOpened++;
      }
      currentBatch.completed++;
      if (res.ok) currentBatch.succeeded++;
      else currentBatch.failed++;
      runnerEvents.emit('batch', getBatchState());
    }
  };

  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  currentBatch.active = false;
  emitLog(
    'system',
    0,
    `🏁 Hoàn tất hàng đợi "${wf.name}": ${currentBatch.succeeded} thành công • ${currentBatch.failed} lỗi`,
  );
  runnerEvents.emit('batch', getBatchState());
  return getBatchState();
}

let schedulerTimer: NodeJS.Timeout | null = null;
export function startSchedulerLoop(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    if (currentBatch.active) return;
    const now = Date.now();
    const schedules = listSchedules().filter((s) => s.enabled === 1);
    for (const s of schedules) {
      const dueAt = s.next_run_at ? Date.parse(s.next_run_at) : 0;
      if (dueAt > now) continue;
      let profileIds: number[] = [];
      try {
        profileIds = JSON.parse(s.profile_ids_json || '[]');
      } catch {}
      if (!Array.isArray(profileIds) || profileIds.length === 0) continue;

      const nextIso = new Date(now + Math.max(1, s.interval_minutes) * 60_000).toISOString();
      updateSchedule(s.id, { last_run_at: new Date(now).toISOString(), next_run_at: nextIso });
      emitLog('system', 0, `⏰ Lịch "${s.name}" đến giờ chạy — kích hoạt tự động...`);
      void runWorkflowBatch({
        workflowId: s.workflow_id,
        profileIds,
        threads: s.threads,
        closeAfter: true,
      }).catch(() => {});
      break;
    }
  }, 30_000);
}
