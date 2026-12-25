// TypeScript (Node.js ESM) — AI Workflow Generator & Assistant powered by DeepSeek API

import { existsSync, readFileSync } from 'node:fs';
import { getSetting } from './db.js';

function resolveDeepSeekKey(): { apiKey: string; model: string } {
  let apiKey = getSetting('deepseek_api_key', '').trim() || (process.env.DEEPSEEK_API_KEY || '').trim();
  const model = getSetting('deepseek_model', 'deepseek-chat').trim() || 'deepseek-chat';

  // Convenience fallback: auto-reuse Danny's local DeepSeek key from C:\Codex\.env if not set in UI yet
  if (!apiKey && existsSync('C:\\Codex\\.env')) {
    try {
      const raw = readFileSync('C:\\Codex\\.env', 'utf8');
      const m = raw.match(/^\s*DEEPSEEK_API_KEY\s*=\s*(.+)\s*$/m);
      if (m) apiKey = m[1].trim().replace(/\r$/, '');
    } catch {}
  }
  return { apiKey, model };
}

export async function generateWorkflowWithAi(input: {
  prompt: string;
  mode: 'code' | 'steps';
}): Promise<{ name: string; description: string; mode: 'code' | 'steps'; code: string; steps_json: string }> {
  const { apiKey, model } = resolveDeepSeekKey();
  if (!apiKey) {
    throw new Error('Chưa cấu hình DeepSeek API Key. Hãy dán key vào mục Cài đặt.');
  }

  const systemPrompt =
    input.mode === 'steps'
      ? `Bạn là kiến trúc sư tự động hóa trình duyệt cho DannyBrowser Studio.
Hãy tạo kịch bản Visual Steps JSON từ yêu cầu của người dùng.
Các loại step hợp lệ:
- {"type":"goto","url":"https://...","waitUntil":"domcontentloaded"}
- {"type":"wait","ms":3000}
- {"type":"click","selector":"..."}
- {"type":"type","selector":"...","text":"...","delay":45}
- {"type":"press_key","key":"Enter"}
- {"type":"scroll","y":700,"steps":4}
- {"type":"extract_text","selector":"body"}
- {"type":"extract_title"}
- {"type":"eval_js","expression":"..."}
- {"type":"screenshot"}

Trả về DUY NHẤT JSON hợp lệ:
{"name":"Tên ngắn gọn tiếng Việt","description":"Mô tả 1 câu","steps":[...]}`
      : `Bạn là kỹ sư Playwright cấp cao cho DannyBrowser Studio.
Hãy viết mã JavaScript chạy trong hàm async với các tham số có sẵn:
- page (Playwright Page)
- context (BrowserContext)
- profile ({ id, name, os, fingerprint })
- params (object)
- log(msg) (ghi log realtime)
- sleep(ms) (chờ ms)

Code PHẢI chạy được ngay, xử lý try/catch chống lỗi, mô phỏng hành vi tự nhiên, cuối cùng return object kết quả JSON.
Trả về DUY NHẤT JSON hợp lệ:
{"name":"Tên ngắn gọn tiếng Việt","description":"Mô tả 1 câu","code":"..."}`;

  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: input.prompt },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`DeepSeek API lỗi HTTP ${res.status}: ${txt.slice(0, 200)}`);
  }

  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(content) as { name?: string; description?: string; code?: string; steps?: unknown[] };

  return {
    name: String(parsed.name || 'Kịch bản AI mới').trim(),
    description: String(parsed.description || input.prompt.slice(0, 120)).trim(),
    mode: input.mode,
    code: input.mode === 'code' ? String(parsed.code || '') : '',
    steps_json: input.mode === 'steps' ? JSON.stringify(Array.isArray(parsed.steps) ? parsed.steps : [], null, 2) : '[]',
  };
}
