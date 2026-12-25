// TypeScript (Node.js ESM) — End-to-End Verification for DannyBrowser Studio (MCP + Chrome + Stealth Fingerprint + Workflow)

const BASE = 'http://127.0.0.1:45454';

async function mcp(method: string, params: Record<string, unknown>) {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Math.floor(Math.random() * 100000), method, params }),
  });
  return (await res.json()) as any;
}

async function run() {
  console.log('1) Testing MCP initialize + tools/list...');
  const init = await mcp('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'e2e', version: '1.0' } });
  const tools = await mcp('tools/list', {});
  const toolCount = tools.result?.tools?.length || 0;
  console.log('   MCP initialized:', init.result?.serverInfo?.name, '| Tools:', toolCount);
  if (toolCount < 15) throw new Error('Expected >= 15 MCP tools');

  console.log('2) Testing Unlimited Profile creation via MCP (create_profile)...');
  const created = await mcp('tools/call', {
    name: 'create_profile',
    arguments: { name: 'E2E Stealth Verify', os: 'windows', startup_url: 'about:blank', notes: 'Auto E2E test' },
  });
  const profile = JSON.parse(created.result.content[0].text);
  console.log('   Created Profile ID:', profile.id, '| OS:', profile.os);

  try {
    console.log('3) Opening isolated Chrome anti-detect profile (hidden mode)...');
    const opened = await mcp('tools/call', {
      name: 'open_profile',
      arguments: { profile_id: profile.id, window_mode: 'hidden' },
    });
    const openData = JSON.parse(opened.result.content[0].text);
    if (!openData.ok || !openData.cdpPort) throw new Error('Failed to open profile: ' + JSON.stringify(openData));
    console.log('   Chrome launched on CDP port:', openData.cdpPort, '| GPU:', openData.fingerprint.webglRenderer);

    console.log('4) Navigating & verifying anti-detect fingerprint in real Chrome...');
    await mcp('tools/call', { name: 'navigate', arguments: { profile_id: profile.id, url: 'https://example.com' } });
    const evalRes = await mcp('tools/call', {
      name: 'evaluate_js',
      arguments: {
        profile_id: profile.id,
        expression: `({
          webdriver: navigator.webdriver,
          platform: navigator.platform,
          languages: navigator.languages,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          webgl: (() => {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl');
            const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
            return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'none';
          })(),
          title: document.title
        })`,
      },
    });
    const fpActual = JSON.parse(evalRes.result.content[0].text).result;
    console.log('   Live Chrome Fingerprint:', JSON.stringify(fpActual));
    if (fpActual.webdriver !== undefined && fpActual.webdriver !== null) {
      throw new Error('navigator.webdriver leaked: ' + fpActual.webdriver);
    }
    if (fpActual.tz !== 'Asia/Ho_Chi_Minh' && fpActual.tz !== 'Asia/Saigon') {
      throw new Error('Timezone override failed: ' + fpActual.tz);
    }
    if (!String(fpActual.webgl).includes('ANGLE')) {
      throw new Error('WebGL spoofing failed: ' + fpActual.webgl);
    }

    console.log('5) Testing DOM snapshot + Screenshot via MCP...');
    const domRes = await mcp('tools/call', { name: 'get_dom_snapshot', arguments: { profile_id: profile.id } });
    const dom = JSON.parse(domRes.result.content[0].text);
    const shotRes = await mcp('tools/call', { name: 'screenshot', arguments: { profile_id: profile.id } });
    const shot = JSON.parse(shotRes.result.content[0].text);
    console.log('   DOM title:', dom.title, '| Interactive els:', dom.interactiveCount, '| Screenshot bytes:', shot.bytes);
    if (!shot.bytes || shot.bytes < 1000) throw new Error('Screenshot too small');
  } finally {
    console.log('6) Cleaning up E2E test profile...');
    await mcp('tools/call', { name: 'delete_profile', arguments: { profile_id: profile.id } });
  }
  console.log('\nALL E2E CHECKS PASSED 100%!');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
