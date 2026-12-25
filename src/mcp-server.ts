// TypeScript (Node.js ESM) — Native MCP Streamable HTTP JSON-RPC 2.0 Server (/mcp) for AI Agents

import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createProfile,
  createProxy,
  deleteProfile,
  getProxy,
  listGroups,
  listProfiles,
  listProxies,
  listWorkflows,
  updateProxyHealth,
} from './db.js';
import {
  closeProfile,
  deleteProfileDataDir,
  getActivePage,
  getDomSnapshot,
  getProfileCookies,
  listRunningSessions,
  openProfile,
  setProfileCookies,
} from './browser-manager.js';
import { checkProxyLive } from './proxy-tunnel.js';
import { runWorkflowOnProfile } from './workflow-runner.js';

export const MCP_TOOLS = [
  {
    name: 'browser_overview',
    description: 'Lấy tổng quan hệ thống DannyBrowser: số profile không giới hạn, profile đang chạy, nhóm, proxy và workflows.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_profiles',
    description: 'Liệt kê danh sách profile trình duyệt (hỗ trợ tìm kiếm và lọc theo group_id).',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string' },
        group_id: { type: 'number' },
      },
    },
  },
  {
    name: 'create_profile',
    description: 'Tạo profile trình duyệt chống phát hiện mới (không giới hạn số lượng) với vân tay riêng.',
    inputSchema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        os: { type: 'string', enum: ['windows', 'macos', 'linux', 'android', 'ios'] },
        group_id: { type: 'number' },
        proxy_id: { type: 'number' },
        startup_url: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_profile',
    description: 'Xóa profile theo ID (tự đóng trình duyệt và dọn thư mục dữ liệu).',
    inputSchema: { type: 'object', required: ['profile_id'], properties: { profile_id: { type: 'number' } } },
  },
  {
    name: 'open_profile',
    description: 'Mở trình duyệt Chrome anti-detect của profile theo ID, trả về CDP port & wsEndpoint.',
    inputSchema: {
      type: 'object',
      required: ['profile_id'],
      properties: {
        profile_id: { type: 'number' },
        window_mode: { type: 'string', enum: ['tile', 'normal', 'hidden'] },
      },
    },
  },
  {
    name: 'close_profile',
    description: 'Đóng trình duyệt của profile theo ID và tự lưu cookies.',
    inputSchema: { type: 'object', required: ['profile_id'], properties: { profile_id: { type: 'number' } } },
  },
  {
    name: 'list_proxies',
    description: 'Liệt kê toàn bộ kho proxy (HTTP/HTTPS/SOCKS5) và trạng thái sống/chết.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'add_proxy',
    description: 'Thêm proxy mới vào kho (hỗ trợ HTTP/SOCKS5 có user:pass và URL xoay IP).',
    inputSchema: {
      type: 'object',
      required: ['host', 'port'],
      properties: {
        name: { type: 'string' },
        protocol: { type: 'string', enum: ['http', 'https', 'socks5'] },
        host: { type: 'string' },
        port: { type: 'number' },
        username: { type: 'string' },
        password: { type: 'string' },
        change_ip_url: { type: 'string' },
      },
    },
  },
  {
    name: 'check_proxy',
    description: 'Kiểm tra trực tiếp proxy có sống không, đo latency và IP thoát.',
    inputSchema: { type: 'object', required: ['proxy_id'], properties: { proxy_id: { type: 'number' } } },
  },
  {
    name: 'navigate',
    description: 'Điều hướng tab hiện tại của profile đang mở đến URL chỉ định.',
    inputSchema: {
      type: 'object',
      required: ['profile_id', 'url'],
      properties: { profile_id: { type: 'number' }, url: { type: 'string' } },
    },
  },
  {
    name: 'click',
    description: 'Click vào phần tử CSS selector trong profile đang mở.',
    inputSchema: {
      type: 'object',
      required: ['profile_id', 'selector'],
      properties: { profile_id: { type: 'number' }, selector: { type: 'string' } },
    },
  },
  {
    name: 'type_text',
    description: 'Nhập văn bản tự nhiên vào ô input/textarea theo CSS selector.',
    inputSchema: {
      type: 'object',
      required: ['profile_id', 'selector', 'text'],
      properties: { profile_id: { type: 'number' }, selector: { type: 'string' }, text: { type: 'string' } },
    },
  },
  {
    name: 'get_dom_snapshot',
    description: 'Lấy bản chụp cấu trúc DOM (URL, tiêu đề, văn bản, 80 phần tử tương tác chính) để AI đọc hiểu trang web.',
    inputSchema: { type: 'object', required: ['profile_id'], properties: { profile_id: { type: 'number' } } },
  },
  {
    name: 'evaluate_js',
    description: 'Chạy đoạn JavaScript trực tiếp trên trang hiện tại của profile và trả kết quả JSON.',
    inputSchema: {
      type: 'object',
      required: ['profile_id', 'expression'],
      properties: { profile_id: { type: 'number' }, expression: { type: 'string' } },
    },
  },
  {
    name: 'screenshot',
    description: 'Chụp ảnh màn hình trang hiện tại của profile (trả về ảnh JPEG base64).',
    inputSchema: { type: 'object', required: ['profile_id'], properties: { profile_id: { type: 'number' } } },
  },
  {
    name: 'get_cookies',
    description: 'Xuất toàn bộ cookies của profile.',
    inputSchema: { type: 'object', required: ['profile_id'], properties: { profile_id: { type: 'number' } } },
  },
  {
    name: 'set_cookies',
    description: 'Nhập mảng cookies JSON vào profile.',
    inputSchema: {
      type: 'object',
      required: ['profile_id', 'cookies'],
      properties: { profile_id: { type: 'number' }, cookies: { type: 'array', items: { type: 'object' } } },
    },
  },
  {
    name: 'list_workflows',
    description: 'Liệt kê danh sách các kịch bản Workflow đã lưu.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'run_workflow',
    description: 'Chạy 1 kịch bản Workflow trên profile chỉ định và trả về log + kết quả.',
    inputSchema: {
      type: 'object',
      required: ['workflow_id', 'profile_id'],
      properties: {
        workflow_id: { type: 'number' },
        profile_id: { type: 'number' },
        close_after: { type: 'boolean' },
        params: { type: 'object' },
      },
    },
  },
];

async function executeMcpTool(name: string, args: Record<string, any>): Promise<unknown> {
  switch (name) {
    case 'browser_overview':
      return {
        status: 'online',
        app: 'DannyBrowser Studio',
        profile_limit: 'UNLIMITED',
        profiles_total: listProfiles().length,
        running_sessions: listRunningSessions(),
        groups_total: listGroups().length,
        proxies_total: listProxies().length,
        workflows_total: listWorkflows().length,
      };
    case 'list_profiles':
      return listProfiles({ search: args.search, groupId: args.group_id }).map((p) => ({
        id: p.id,
        name: p.name,
        os: p.os,
        status: p.status,
        group_name: p.group_name,
        proxy_label: p.proxy_label,
        startup_url: p.startup_url,
        notes: p.notes,
      }));
    case 'create_profile':
      return createProfile({
        name: String(args.name),
        os: args.os,
        group_id: args.group_id ?? null,
        proxy_id: args.proxy_id ?? null,
        startup_url: args.startup_url,
        notes: args.notes,
      });
    case 'delete_profile':
      await closeProfile(Number(args.profile_id));
      deleteProfileDataDir(Number(args.profile_id));
      return { deleted: deleteProfile(Number(args.profile_id)) };
    case 'open_profile': {
      const s = await openProfile(Number(args.profile_id), { windowMode: args.window_mode });
      return {
        ok: true,
        profileId: s.profileId,
        profileName: s.profileName,
        cdpPort: s.cdpPort,
        wsEndpoint: s.wsEndpoint,
        fingerprint: {
          os: s.fingerprint.os,
          userAgent: s.fingerprint.userAgent,
          webglRenderer: s.fingerprint.webglRenderer,
          timezone: s.fingerprint.timezone,
        },
      };
    }
    case 'close_profile':
      return { closed: await closeProfile(Number(args.profile_id)) };
    case 'list_proxies':
      return listProxies();
    case 'add_proxy':
      return createProxy({
        name: args.name,
        protocol: args.protocol,
        host: String(args.host),
        port: Number(args.port),
        username: args.username,
        password: args.password,
        change_ip_url: args.change_ip_url,
      });
    case 'check_proxy': {
      const pr = getProxy(Number(args.proxy_id));
      if (!pr) throw new Error(`Không tìm thấy Proxy ID ${args.proxy_id}`);
      const res = await checkProxyLive(pr);
      updateProxyHealth(pr.id, {
        status: res.alive ? 'alive' : 'dead',
        last_ip: res.ip,
        country: res.country,
        latency_ms: res.latencyMs,
      });
      return res;
    }
    case 'navigate': {
      const page = getActivePage(Number(args.profile_id));
      if (!page) throw new Error(`Profile ${args.profile_id} chưa mở`);
      await page.goto(String(args.url), { waitUntil: 'domcontentloaded', timeout: 45000 });
      return { ok: true, url: page.url(), title: await page.title() };
    }
    case 'click': {
      const page = getActivePage(Number(args.profile_id));
      if (!page) throw new Error(`Profile ${args.profile_id} chưa mở`);
      await page.locator(String(args.selector)).first().click({ timeout: 15000 });
      return { ok: true, url: page.url() };
    }
    case 'type_text': {
      const page = getActivePage(Number(args.profile_id));
      if (!page) throw new Error(`Profile ${args.profile_id} chưa mở`);
      const loc = page.locator(String(args.selector)).first();
      await loc.click({ timeout: 15000 });
      await loc.fill(String(args.text));
      return { ok: true };
    }
    case 'get_dom_snapshot':
      return await getDomSnapshot(Number(args.profile_id));
    case 'evaluate_js': {
      const page = getActivePage(Number(args.profile_id));
      if (!page) throw new Error(`Profile ${args.profile_id} chưa mở`);
      return { result: await page.evaluate((expr) => (0, eval)(expr), String(args.expression)) };
    }
    case 'screenshot': {
      const page = getActivePage(Number(args.profile_id));
      if (!page) throw new Error(`Profile ${args.profile_id} chưa mở`);
      const buf = await page.screenshot({ type: 'jpeg', quality: 75 });
      return { mimeType: 'image/jpeg', bytes: buf.length, base64: buf.toString('base64') };
    }
    case 'get_cookies':
      return await getProfileCookies(Number(args.profile_id));
    case 'set_cookies':
      await setProfileCookies(Number(args.profile_id), Array.isArray(args.cookies) ? args.cookies : []);
      return { ok: true };
    case 'list_workflows':
      return listWorkflows().map((w) => ({ id: w.id, name: w.name, mode: w.mode, category: w.category, description: w.description }));
    case 'run_workflow':
      return await runWorkflowOnProfile(Number(args.workflow_id), Number(args.profile_id), {
        closeAfter: args.close_after ?? false,
        params: args.params || {},
      });
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

export async function handleMcpHttpRequest(req: IncomingMessage, res: ServerResponse, rawBody: string): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  let rpc: { jsonrpc?: string; id?: unknown; method?: string; params?: any };
  try {
    rpc = JSON.parse(rawBody || '{}');
  } catch {
    res.writeHead(400);
    res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }));
    return;
  }

  const id = rpc.id ?? null;
  if (rpc.method === 'notifications/initialized') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (rpc.method === 'initialize') {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'danny-browser-mcp', version: '1.0.0' },
            instructions:
              'Bạn đang kết nối trực tiếp với DannyBrowser Studio (Anti-Detect Browser không giới hạn profile). Dùng open_profile -> navigate/get_dom_snapshot/click/type_text/run_workflow để điều khiển trình duyệt.',
          },
        }),
      );
      return;
    }

    if (rpc.method === 'tools/list') {
      res.writeHead(200);
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }));
      return;
    }

    if (rpc.method === 'tools/call') {
      const toolName = String(rpc.params?.name || '');
      const toolArgs = (rpc.params?.arguments || {}) as Record<string, any>;
      const data = await executeMcpTool(toolName, toolArgs);
      res.writeHead(200);
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          },
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${rpc.method}` } }));
  } catch (err: any) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ error: err?.message || String(err) }) }],
        },
      }),
    );
  }
}
