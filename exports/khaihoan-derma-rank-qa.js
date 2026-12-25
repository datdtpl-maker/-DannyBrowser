const DEFAULTS = {
  newsKeywordFilePath: 'C:\\Users\\Admin\\Desktop\\key_derma\\keybao.txt',
  newsReadMinSeconds: 40,
  newsReadMaxSeconds: 75,
  keywordFilePath: 'C:\\Users\\Admin\\Desktop\\key_derma\\keyderma.txt',
  pharmaKeywordFilePath: 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma.txt',
  pharmaArticlesPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-articles.json',
  pharmaHighAovPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-high-aov-products.json',
  dermaHighAovPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\derma-high-aov-products.json',
  gscKeywordPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords.json',
  pharmaGscKeywordPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords-pharma.json',
  suggestDermaPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-derma.json',
  suggestPharmaPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-pharma.json',
  hunterDermaPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\hunter-keywords-derma.json',
  hunterPharmaPoolPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\hunter-keywords-pharma.json',
  roundKeywordPlanPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\round-keyword-plan.json',
  keyword: 'Omnilogin',
  targetDomain: 'khaihoanderma.com',
  targetBaseUrl: 'https://khaihoanderma.com/',
  pharmaTargetDomain: 'khaihoanpharma.com',
  pharmaTargetBaseUrl: 'https://khaihoanpharma.com/',
  siteQaMinSeconds: 240,
  siteQaMaxSeconds: 390,
  exportPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\khaihoan-derma-rank-qa-output.json',
};

function param(name) {
  return typeof __params !== 'undefined' && __params ? __params[name] : undefined;
}

function reportStep(step, detail) {
  const reporter = param('reporter');
  if (reporter) {
    try {
      reporter(step, detail);
    } catch (e) {
      console.log('[reporter-error]', e.message || String(e));
    }
  }
}

function normalizeHost(value) {
  return String(value || '').toLowerCase().replace(/^www\./, '');
}

function isTargetHost(host, targetDomain) {
  const normalizedHost = normalizeHost(host);
  const normalizedTarget = normalizeHost(targetDomain);
  return normalizedHost === normalizedTarget || normalizedHost.endsWith('.' + normalizedTarget);
}

function cleanUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    parsed.hash = '';
    let href = parsed.href;
    if (href.endsWith('/') && href.length > parsed.origin.length + 1) {
      href = href.slice(0, -1);
    }
    return href.toLowerCase();
  } catch {
    return String(url || '').trim().toLowerCase().replace(/\/+$/, '');
  }
}

function decodeGoogleHref(rawHref) {
  try {
    const parsed = new URL(rawHref, 'https://www.google.com/');
    const host = normalizeHost(parsed.hostname);
    if (host === 'google.com' || host.endsWith('.google.com')) {
      const wrappedUrl =
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('adurl');
      if (wrappedUrl && wrappedUrl.startsWith('http')) return wrappedUrl;
    }
    return parsed.href;
  } catch {
    return rawHref;
  }
}

function resolveHref(href, baseUrl) {
  return new URL(href, baseUrl).href;
}

function sameCleanUrl(left, right) {
  try {
    const l = cleanUrl(left);
    const r = cleanUrl(right);
    return l === r || l.replace(/^https?:\/\//, '') === r.replace(/^https?:\/\//, '');
  } catch {
    return false;
  }
}

function cssAttrValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function remainingMs(deadline) {
  return Math.max(0, deadline - Date.now());
}

async function wait(ms) {
  await page.waitForTimeout(ms);
}

async function waitRandomSeconds(label, minSeconds, maxSeconds) {
  const minMs = Math.max(0, Number(minSeconds || 0)) * 1000;
  const maxMs = Math.max(minMs, Number(maxSeconds || minSeconds || 0) * 1000);
  const waitMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
  console.log(label + ' wait ' + Math.round(waitMs / 1000) + 's');
  await wait(waitMs);
  return waitMs;
}

async function waitWithinBudget(ms, deadline) {
  const budget = remainingMs(deadline);
  if (budget <= 0) return false;
  await wait(Math.min(ms, budget));
  return remainingMs(deadline) > 0;
}

async function safeMouseMove(x, y, options) {
  try {
    await page.mouse.move(x, y, options);
  } catch (error) {
    console.log('[mouse] move error:', error.message || String(error));
  }
}

let CURRENT_DEVICE = {
  mode: 'desktop',
  name: 'Desktop (1920x1080)',
  width: 1920,
  height: 1080,
  isMobile: false,
};

const MOBILE_PRESETS = [
  { name: 'iPhone 14', width: 390, height: 844 },
  { name: 'iPhone 15 Pro', width: 393, height: 852 },
  { name: 'Samsung Galaxy S23', width: 412, height: 915 },
  { name: 'Xiaomi / Oppo', width: 360, height: 800 },
];

let deviceConfigured = false;

async function safeMouseWheel(deltaX, deltaY) {
  try {
    const factor = CURRENT_DEVICE.isMobile ? 0.65 : 1.0;
    await page.mouse.wheel(deltaX * factor, deltaY * factor);
  } catch (error) {
    console.log('[mouse] wheel error:', error.message || String(error));
  }
}

async function moveMouseNaturally() {
  const maxX = CURRENT_DEVICE.isMobile ? Math.max(280, CURRENT_DEVICE.width - 30) : 980;
  const maxY = CURRENT_DEVICE.isMobile ? Math.max(400, CURRENT_DEVICE.height - 80) : 520;
  const minX = 40;
  const minY = 60;
  const x = minX + Math.floor(Math.random() * (maxX - minX));
  const y = minY + Math.floor(Math.random() * (maxY - minY));
  await safeMouseMove(x, y, { steps: 6 + Math.floor(Math.random() * 12) });
}

async function safeBringToFront() {
  // Disabled OS window bringToFront so background off-screen profiles never steal desktop focus from user's tools
  return;
}

async function closeOtherTabsAndBringToFront() {
  try {
    let pages = [];
    if (typeof page.context === 'function') {
      pages = (await page.context().pages().catch(() => [])) || [];
    } else if (page.browser && typeof page.browser.pages === 'function') {
      pages = (await page.browser.pages().catch(() => [])) || [];
    }
    for (const p of pages) {
      if (p !== page) {
        if (typeof p.close === 'function') {
          await p.close().catch(() => {});
        } else if (p && (p.targetId || p.target_id || p.id) && page.browser && typeof page.browser.closePage === 'function') {
          await page.browser.closePage(p.targetId || p.target_id || p.id).catch(() => {});
        }
      }
    }
  } catch {}
  await safeBringToFront();
}

async function maximizeBrowserAndSetVietnamese(forceMobile = null) {
  if (!deviceConfigured || forceMobile !== null) {
    // 60% Mobile / 40% Desktop
    const isMobile = forceMobile !== null ? forceMobile : (Math.random() < 0.60);
    if (isMobile) {
      const preset = MOBILE_PRESETS[Math.floor(Math.random() * MOBILE_PRESETS.length)];
      CURRENT_DEVICE = {
        mode: 'mobile',
        name: `${preset.name} (${preset.width}x${preset.height})`,
        width: preset.width,
        height: preset.height,
        isMobile: true,
      };
      try {
        await page.setViewportSize({ width: preset.width, height: preset.height }).catch(() => {});
      } catch {}
      console.log(`[device] Initialized Mobile Viewport: ${CURRENT_DEVICE.name}`);
    } else {
      CURRENT_DEVICE = {
        mode: 'desktop',
        name: 'Desktop (1920x1080)',
        width: 1920,
        height: 1080,
        isMobile: false,
      };
      try {
        // Keep OS window parked off-screen (no CDP maximize that pops window onto desktop); set logical Desktop viewport only
        await page.setViewportSize({ width: 1920, height: 1080 }).catch(() => {});
      } catch {}
      console.log(`[device] Initialized Desktop Viewport (Silent Off-Screen): 1920x1080`);
    }
    deviceConfigured = true;
    reportStep('device_init', { mode: CURRENT_DEVICE.mode, name: CURRENT_DEVICE.name });
  } else {
    try {
      await page.setViewportSize({ width: CURRENT_DEVICE.width, height: CURRENT_DEVICE.height }).catch(() => {});
    } catch {}
  }

  try {
    // 3. Force Vietnamese Accept-Language
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
    }).catch(() => {});
  } catch {}

  try {
    // 4. Override navigator.language in page
    if (page.addInitScript) {
      await page.addInitScript(() => {
        try {
          Object.defineProperty(navigator, 'language', { get: () => 'vi-VN' });
          Object.defineProperty(navigator, 'languages', { get: () => ['vi-VN', 'vi', 'en-US', 'en'] });
        } catch {}
      }).catch(() => {});
    }
  } catch {}

  try {
    // 5. Add Google Vietnamese Language Cookie
    const cookiesToAdd = [
      { name: 'PREF', value: 'hl=vi&gl=vn', domain: '.google.com', path: '/' },
      { name: 'PREF', value: 'hl=vi&gl=vn', domain: '.google.com.vn', path: '/' },
    ];
    if (typeof page.context === 'function') {
      const ctx = page.context();
      if (ctx && typeof ctx.addCookies === 'function') {
        await ctx.addCookies(cookiesToAdd).catch(() => {});
      }
    } else if (page.browser && typeof page.browser.context === 'function') {
      const ctx = page.browser.context();
      if (ctx && typeof ctx.addCookies === 'function') {
        await ctx.addCookies(cookiesToAdd).catch(() => {});
      }
    }
  } catch {}
}

async function scanGoogleResultsNaturally(label, options = {}) {
  console.log((label || '[google]') + ' scan results');
  const downSteps = Number.isInteger(options.downSteps)
    ? options.downSteps
    : 2 + Math.floor(Math.random() * 3);
  for (let index = 0; index < downSteps; index++) {
    if (Math.random() < 0.7) await moveMouseNaturally();
    await safeMouseWheel(0, 360 + Math.floor(Math.random() * 520));
    await wait(900 + Math.floor(Math.random() * 1400));
  }

  await wait(Number.isInteger(options.middleWaitMs) ? options.middleWaitMs : 1200 + Math.floor(Math.random() * 2200));

  const upSteps = Number.isInteger(options.upSteps)
    ? options.upSteps
    : 1 + Math.floor(Math.random() * 3);
  for (let index = 0; index < upSteps; index++) {
    if (Math.random() < 0.7) await moveMouseNaturally();
    await safeMouseWheel(0, -(220 + Math.floor(Math.random() * 420)));
    await wait(900 + Math.floor(Math.random() * 1600));
  }
}

async function safeGetUrl() {
  try {
    return await page.url();
  } catch {
    return '';
  }
}

async function safeGetTitle() {
  try {
    return await page.title();
  } catch {
    return '';
  }
}

async function isVisibleSafe(locator) {
  try {
    return (await locator.count()) > 0 && (await locator.first().isVisible());
  } catch {
    return false;
  }
}

async function waitUntilState(label, inspect, timeout) {
  const startedAt = Date.now();
  let lastState = null;
  while (Date.now() - startedAt < timeout) {
    try {
      lastState = await inspect();
      if (lastState && lastState.ok) return lastState;
    } catch {}
    await wait(250);
  }
  return lastState || { ok: false };
}

async function getTargetProductKeywords(filePath) {
  try {
    if (typeof require !== 'undefined') {
      const fs = require('fs');
      if (fs.existsSync(filePath)) {
        const lines = fs.readFileSync(filePath, 'utf8')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#'));
        if (lines.length > 0) return lines;
      }
    }
  } catch {}

  try {
    const raw = await omni.file.read(filePath);
    if (raw) {
      const lines = String(raw)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      if (lines.length > 0) return lines;
    }
  } catch {}

  return [];
}

const GSC_STOP_QUERIES = [
  'bán ở đâu',
  'mua ở đâu',
  'ở đâu',
  'giá tiền',
  'giá bao nhiêu',
  'bao nhiêu tiền',
  'hình ảnh',
  'tác dụng gì',
  'có tác dụng gì',
  'review',
  'shopee',
  'lazada',
  'tiktok',
  'facebook',
  'youtube',
  'cách dùng',
  'hướng dẫn',
  'là gì',
  'uống',
  'uống như thế nào',
  'có tốt không',
];

const GSC_COMPETITOR_BRANDS = [
  'cerave',
  'minoxidil',
  'differin',
  'epiduo',
  'galderma',
  'babe',
  'megaduo',
  'klenzit',
  'derma forte',
  'obagi',
  'laroche',
  'vichy',
  'the ordinary',
  'eucerin',
  'svr',
];

function isCleanGscKeyword(keyword, siteType = 'derma') {
  const lower = String(keyword || '').trim().toLowerCase();
  if (lower.length < 5 || lower.length > 120) return false;
  if (/^https?:\/\//i.test(lower)) return false;
  if (/^[\d\s.,:/\\-]+$/.test(lower)) return false;

  const words = lower.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;

  // Lọc triệt để từ khóa rác / từ để hỏi nếu không có tên sản phẩm cụ thể
  if (GSC_STOP_QUERIES.some((stop) => lower === stop || lower.startsWith(stop + ' ') || lower.endsWith(' ' + stop))) {
    if (!/treamax|khải hoàn|khai hoan/i.test(lower)) return false;
  }

  if (siteType === 'pharma') {
    if (/\b(derma|skincare|vĩnh long|vinh long)\b/i.test(lower)) return false;
    return /khải hoàn|khai hoan|pharma|thuốc|viên|uống|bôi|gel|kem|dầu gội|siro|vitamin|kẽm|omega|isotretinoin|acuroff|nautamine|selsun|derma forte|adapalene|bepanthen|ketoconazole|mụn|nám|dị ứng|ho|sốt|cảm|huyết áp|nhà thuốc|dược|lotion|deriva|tổ yến|to yến/i.test(lower);
  }

  // Lọc thương hiệu đối thủ ngoài danh mục
  if (GSC_COMPETITOR_BRANDS.some((comp) => lower.includes(comp))) return false;

  // Bắt buộc phải liên quan trực tiếp đến Khải Hoàn Derma hoặc các dòng sản phẩm của web
  return /treamax|khải hoàn|khai hoan|trị nám|trị mụn|phục hồi|b5|niacinamide|aha|chống nắng|rửa mặt|retinol|cleanser|melasma|peel|sáng da|mụn ẩn|mụn viêm|tẩy trang|dưỡng ẩm|serum|tretinoin/i.test(lower);
}

async function getKeywordFromGscPool(config, siteType = 'derma') {
  const poolPath = String(
    siteType === 'pharma'
      ? (config.pharmaGscKeywordPoolPath || DEFAULTS.pharmaGscKeywordPoolPath)
      : (config.gscKeywordPoolPath || DEFAULTS.gscKeywordPoolPath)
  ).trim();
  if (!poolPath) return null;

  try {
    const raw = await omni.file.read(poolPath);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const keywords = Array.isArray(parsed.keywords) ? parsed.keywords : [];
    const candidates = keywords
      .map((item) => ({
        keyword: String(item.keyword || '').trim(),
        score: Math.max(1, Number(item.score || 1)),
        impressions: Number(item.impressions || 0),
        clicks: Number(item.clicks || 0),
        ctr: Number(item.ctr || 0),
        position: Number(item.position || 0),
      }))
      .filter((item) => item.keyword && isCleanGscKeyword(item.keyword, siteType));

    if (candidates.length === 0) return null;

    // Calculate weights to prioritize lower clicks and lower impressions
    const candidatesWithWeights = candidates.map((item) => {
      const C = item.clicks;
      const I = item.impressions;
      const weight = (1 / (C + 1)) * (1 / Math.log10(I + 10));
      return { item, weight };
    });

    const totalWeight = candidatesWithWeights.reduce((sum, c) => sum + c.weight, 0);
    if (totalWeight <= 0) return null;

    let rand = Math.random() * totalWeight;
    let selectedItem = candidates[0];
    for (const c of candidatesWithWeights) {
      rand -= c.weight;
      if (rand <= 0) {
        selectedItem = c.item;
        break;
      }
    }

    console.log(
      '[gsc] selected clean product keyword: ' +
        JSON.stringify({
          keyword: selectedItem.keyword,
          impressions: selectedItem.impressions,
          clicks: selectedItem.clicks,
          ctr: selectedItem.ctr,
          position: selectedItem.position,
          score: selectedItem.score,
        }),
    );
    return selectedItem.keyword;
  } catch (error) {
    console.log('[gsc] cannot read keyword pool:', error.message || String(error));
    return null;
  }
}

async function getKeywordFromSuggestPool(config, siteType = 'derma') {
  const poolPath = String(
    siteType === 'pharma'
      ? (config.suggestPharmaPoolPath || DEFAULTS.suggestPharmaPoolPath)
      : (config.suggestDermaPoolPath || DEFAULTS.suggestDermaPoolPath)
  ).trim();
  if (!poolPath) return null;

  try {
    const raw = await omni.file.read(poolPath);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const items = Array.isArray(parsed.keywords) ? parsed.keywords : [];
    const list = items
      .map((item) => (typeof item === 'string' ? item : String(item?.keyword || '')).trim())
      .filter((kw) => kw.length >= 5);
    if (list.length === 0) return null;
    const picked = list[Math.floor(Math.random() * list.length)];
    console.log(`[google-suggest][${siteType}] Selected real VN autocomplete query: "${picked}"`);
    return picked;
  } catch {
    return null;
  }
}

async function getKeywordFromHunterPool(config, siteType = 'derma') {
  const poolPath = String(
    siteType === 'pharma'
      ? (config.hunterPharmaPoolPath || DEFAULTS.hunterPharmaPoolPath)
      : (config.hunterDermaPoolPath || DEFAULTS.hunterDermaPoolPath)
  ).trim();
  if (!poolPath) return null;

  try {
    let raw = '';
    try {
      if (typeof omni !== 'undefined' && omni.file && typeof omni.file.read === 'function') {
        const res = await omni.file.read(poolPath);
        raw = typeof res === 'string' ? res : String(res?.content || res?.data || '');
      }
    } catch {}
    if (!raw && typeof require !== 'undefined') {
      try {
        const fs = require('fs');
        if (fs.existsSync(poolPath)) raw = fs.readFileSync(poolPath, 'utf8');
      } catch {}
    }
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const items = Array.isArray(parsed?.keywords) ? parsed.keywords : [];
    const valid = items.filter((item) => item && Number(item.score || 0) >= 7.0 && String(item.keyword || '').trim().length >= 5);
    if (valid.length === 0) return null;

    // 70% bias toward top-ranked half (highest opportunity_score + catalog match), 30% full pool coverage
    const topSlice = valid.slice(0, Math.max(1, Math.ceil(valid.length * 0.5)));
    const pool = Math.random() < 0.70 ? topSlice : valid;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const kw = String(picked.keyword || '').trim();
    console.log(`[keyword-hunter][${siteType}] Selected Gold Vault query (score=${picked.score}, vol=${picked.searchVolume || 0}, src=${picked.source || 'gold'}): "${kw}"`);
    return kw;
  } catch {
    return null;
  }
}

async function getPlannedKeywordForProfile(config, siteType = 'derma') {
  const planPath = String(config.roundKeywordPlanPath || DEFAULTS.roundKeywordPlanPath).trim();
  const profileId = String(param('profileId') || '').trim();
  if (!planPath || !profileId) return null;

  try {
    let raw = '';
    try {
      if (typeof omni !== 'undefined' && omni.file && typeof omni.file.read === 'function') {
        const res = await omni.file.read(planPath);
        raw = typeof res === 'string' ? res : String(res?.content || res?.data || '');
      }
    } catch {}
    if (!raw && typeof require !== 'undefined') {
      try {
        const fs = require('fs');
        if (fs.existsSync(planPath)) raw = fs.readFileSync(planPath, 'utf8');
      } catch {}
    }
    if (!raw) return null;
    const plan = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const slot = plan?.slotsByProfileId?.[profileId];
    const task = siteType === 'pharma' ? slot?.pharma : slot?.derma;
    if (!task || !String(task.keyword || '').trim()) return null;

    // Ignore stale plans older than 24h so fallback takes over if planner isn't active
    if (plan.generatedAt && Date.now() - Date.parse(plan.generatedAt) > 24 * 60 * 60 * 1000) {
      return null;
    }

    const rawKw = String(task.keyword).trim();
    const isBrand = Boolean(task.isBrand);
    const targetUrl = task.targetUrl || null;
    const naturalKw = targetUrl && task.source === 'pharma_article' ? rawKw : naturalizeHumanQuery(rawKw, siteType);
    console.log(
      `[round-plan][${siteType}][R${plan.round || '?'}][P:${profileId}] Using pre-analyzed rotated keyword (src=${task.source}): "${naturalKw}"${targetUrl ? ` -> ${targetUrl}` : ''}`,
    );
    return {
      query: naturalKw,
      raw: rawKw,
      isBrand,
      targetUrl,
      plannedSource: task.source,
    };
  } catch {
    return null;
  }
}

const BRAND_KEYWORDS = [
  'khải hoàn derma',
  'mỹ phẩm khải hoàn derma',
  'khaihoanderma.com',
  'nhà thuốc khải hoàn skincare',
  'treamax khải hoàn derma',
  'kem trị mụn khải hoàn derma',
  'khai hoan derma phan thiết',
  'khải hoàn derma phan thiết',
  'dược mỹ phẩm khải hoàn derma',
  'mỹ phẩm chăm sóc da khải hoàn derma',
  'khai hoan skincare',
  'treamax phan thiết',
  'khải hoàn derma bình thuận',
  'shop mỹ phẩm khải hoàn derma',
  'khaihoan derma',
];

const PHARMA_BRAND_KEYWORDS = [
  'khải hoàn pharma',
  'khai hoan pharma',
  'khaihoanpharma.com',
  'nhà thuốc khải hoàn pharma',
  'dược phẩm khải hoàn pharma',
  'khai hoan pharma phan thiết',
  'khải hoàn pharma phan thiết',
  'khải hoàn pharma bình thuận',
  'nhà thuốc uy tín khải hoàn pharma',
  'khaihoan pharma',
];

const PHARMA_PRODUCT_KEYWORDS = [
  // 1. Dầu Gội Kormesic Biotin Minoxidil 265ml
  'Dầu Gội Kormesic Biotin Minoxidil 265ml',
  'Dầu gội Kormesic Biotin Minoxidil',
  'Kormesic Biotin Minoxidil 265ml Khải Hoàn Pharma',
  'dầu gội giảm rụng tóc kormesic biotin minoxidil',
  'dầu gội kormesic minoxidil mua ở đâu',

  // 2. Nizoral Anti-Dandruff Shampoo 1% 200ml
  'Nizoral Anti-Dandruff Shampoo 1% 200ml',
  'Dầu gội Nizoral 1% 200ml',
  'Nizoral Ketoconazole 200ml Khải Hoàn Pharma',
  'dầu gội trị gàu nizoral 200ml',
  'dầu gội nizoral giảm ngứa da đầu',

  // 3. Contiket Plus 100ml
  'Contiket Plus 100ml',
  'Dầu gội Contiket Plus 100ml',
  'Contiket Plus Ketoconazole 2% Khải Hoàn Pharma',
  'dầu gội trị gàu contiket plus 100ml',
  'contiket plus ketoconazole 2 mua ở đâu',

  // 4. Gel Trị Mụn Azanex Adapalen 0.1% (T/10gr)
  'Gel Trị Mụn Azanex Adapalen 0.1%',
  'Azanex Gel 10g',
  'Gel trị mụn Azanex Khải Hoàn Pharma',
  'gel bôi trị mụn azanex adapalen 0.1',
  'mua gel trị mụn azanex chính hãng',

  // 5. Gel Trị Mụn Thâm Derma Forte Alcom (Tuýp/15gr)
  'Gel Trị Mụn Thâm Derma Forte Alcom',
  'Derma Forte Alcom 15g',
  'Derma Forte Alcom Khải Hoàn Pharma',
  'gel trị mụn thâm derma forte alcom',
  'derma forte alcom 15g mua ở đâu',

  // 6. Remos Xịt Hương Khuynh Diệp Baby Spray Rohto (C/70ml)
  'Remos Xịt Hương Khuynh Diệp Baby Spray Rohto 70ml',
  'Xịt chống muỗi Remos Baby Spray Rohto 70ml',
  'Remos Baby Spray Khải Hoàn Pharma',
  'xịt muỗi remos khuynh diệp cho bé 70ml',
  'mua xịt remos baby spray rohto chính hãng',

  // 7. Dầu Gội Chống Gàu Selsun 1% Rohto (C/100ml)
  'Dầu Gội Chống Gàu Selsun 1% Rohto 100ml',
  'Dầu gội Selsun 1% 100ml',
  'Dầu gội Selsun 1% Rohto Khải Hoàn Pharma',
  'dầu gội trị gàu selsun 100ml',
  'mua dầu gội selsun 1% rohto chính hãng',

  // 8. Trị Mụn Cóc Viêm Da Bảo Phương (C/8ml)
  'Trị Mụn Cóc Viêm Da Bảo Phương 8ml',
  'Thuốc trị mụn cóc Bảo Phương',
  'Trị mụn cóc Bảo Phương Khải Hoàn Pharma',
  'thuốc chấm mụn cóc viêm da bảo phương 8ml',
  'mua thuốc trị mụn cóc bảo phương ở đâu',

  // 9. Colchicine Rvn 1mg Roussel (H/50v)
  'Colchicine Rvn 1mg Roussel',
  'Colchicine 1mg Roussel hộp 50 viên',
  'Colchicine Rvn 1mg Khải Hoàn Pharma',
  'thuốc colchicine 1mg roussel trị gout',
  'mua colchicine rvn 1mg roussel chính hãng',

  // 10. Spotlux Cream SPF25 20g
  'Spotlux Cream SPF25 20g',
  'Spotlux Cream 20g Khải Hoàn Pharma',
  'kem dưỡng trắng mờ thâm nám spotlux cream spf25',
  'spotlux cream 20g trị nám tàn nhang',
  'mua spotlux cream spf25 chính hãng',

  // 11. Kem bôi da Imiquad Cream 5% Glenmark điều trị mụn cóc (3 gói)
  'Kem bôi da Imiquad Cream 5% Glenmark điều trị mụn cóc (3 gói)',
  'Kem bôi da Imiquad Cream 5% Glenmark',
  'Imiquad Cream 5% Glenmark điều trị mụn cóc',
  'Imiquad Cream Khải Hoàn Pharma',
  'thuốc trị mụn cóc Imiquad Cream Khải Hoàn Pharma',
  'kem bôi imiquad cream 5 glenmark',
  'imiquad cream glenmark 3 gói',
  'trị mụn cóc imiquad cream',
  'kem imiquad 5 trị mụn cóc khải hoàn pharma',
  'imiquad cream 5 glenmark mua ở đâu',
  'kem chấm mụn cóc sinh dục imiquad 5',

  // 2. Gel chấm mụn Deriva MS (Adapalene 0.1%)
  'Gel chấm mụn Deriva MS',
  'Gel chấm mụn Deriva MS (Adapalene 0.1%)',
  'Deriva MS Adapalene 0.1%',
  'Deriva MS Khải Hoàn Pharma',
  'Deriva MS trị mụn ẩn',
  'kem trị mụn deriva ms',
  'adapalene 0.1 deriva ms',
  'gel giảm mụn deriva ms khải hoàn',
  'gel deriva ms adapalene 0.1',
  'deriva ms khải hoàn pharma',
  'mua deriva ms chính hãng',

  // 3. Gel chấm mụn Deriva CMS
  'Gel chấm mụn Deriva CMS',
  'Deriva CMS',
  'Deriva CMS Khải Hoàn Pharma',
  'Gel trị mụn Deriva CMS',
  'Deriva CMS clindamycin adapalene',
  'chấm mụn deriva cms khải hoàn',
  'gel trị mụn viêm deriva cms',
  'mua deriva cms chính hãng',
  'deriva cms khải hoàn pharma',

  // 4. Gel chấm mụn Deriva BPO
  'Gel chấm mụn Deriva BPO',
  'Deriva BPO',
  'Deriva BPO Khải Hoàn Pharma',
  'Gel trị mụn Deriva BPO',
  'Deriva BPO trị mụn viêm sưng',
  'kem chấm mụn deriva bpo',
  'mua gel deriva bpo chính hãng',
  'deriva bpo gel khải hoàn pharma',
  'gel trị mụn bpo deriva',

  // 5. Retanix Tretinoin Gel 20g 0.025% 0.05% 0.1% – Trị Mụn Ẩn, Mụn Đầu Đen Và Mụn Trứng Cá
  'Retanix Tretinoin Gel 20g',
  'Retanix Tretinoin Gel 0.025%',
  'Retanix Tretinoin Gel 0.05%',
  'Retanix Tretinoin Gel 0.1%',
  'Retanix Tretinoin Gel Khải Hoàn Pharma',
  'gel trị mụn ẩn retanix tretinoin',
  'retanix gel trị mụn đầu đen',
  'retanix tretinoin gel 20g mua ở đâu',
  'tretinoin gel retanix khải hoàn',
  'kem trị mụn trứng cá retanix',

  // 6. Munderm Gel 30g Isotretinoin 0.05% + Erythromycin 2% – Trị Mụn Viêm, Mụn Ẩn Và Mụn Trứng Cá
  'Munderm Gel 30g',
  'Munderm Gel Isotretinoin 0.05% Erythromycin 2%',
  'Munderm Gel Khải Hoàn Pharma',
  'gel trị mụn viêm munderm gel 30g',
  'munderm gel trị mụn ẩn mụn trứng cá',
  'thuốc trị mụn munderm gel',
  'munderm gel mua ở đâu khải hoàn pharma',
  'isotretinoin erythromycin munderm gel',

  // 7. Tretiforce Tretinoin Cream 20g 0.025% 0.05% 0.1% – Trị Mụn Ẩn, Mụn Đầu Đen Và Mụn Trứng Cá
  'Tretiforce Tretinoin Cream 20g',
  'Tretiforce Cream 0.025%',
  'Tretiforce Cream 0.05%',
  'Tretiforce Cream 0.1%',
  'Tretiforce Tretinoin Cream Khải Hoàn Pharma',
  'kem trị mụn ẩn tretiforce tretinoin',
  'tretiforce cream 20g trị mụn đầu đen',
  'kem tretiforce khải hoàn pharma',
  'tretiforce cream mua ở đâu chính hãng',

  // 8. Skinlite Cream 25g Zydus – Kem Bôi Hỗ Trợ Điều Trị Nám Da, Tăng Sắc Tố
  'Skinlite Cream 25g Zydus',
  'Skinlite Cream 25g',
  'Skinlite Cream Zydus Khải Hoàn Pharma',
  'kem trị nám skinlite cream zydus',
  'kem bôi hỗ trợ điều trị nám da skinlite',
  'skinlite cream trị tăng sắc tố da',
  'skinlite 25g zydus khải hoàn pharma',
  'mua kem skinlite cream chính hãng',

  // 9. Acnecrush NT Gel 20g – Clindamycin 1% + Nicotinamide 4% Hỗ Trợ Cải Thiện Mụn Viêm, Mụn Đỏ
  'Acnecrush NT Gel 20g',
  'Acnecrush NT Gel Clindamycin 1% Nicotinamide 4%',
  'Acnecrush NT Gel Khải Hoàn Pharma',
  'gel trị mụn viêm mụn đỏ acnecrush nt',
  'acnecrush nt gel 20g khải hoàn',
  'clindamycin nicotinamide acnecrush nt',
  'kem chấm mụn sưng đỏ acnecrush nt gel',
  'mua acnecrush nt gel chính hãng',

  // 10. Micro-Ret Gel 20g – Tretinoin Giảm Mụn Ẩn, Mụn Đầu Đen
  'Micro-Ret Gel 20g',
  'Micro Ret Gel 20g Tretinoin',
  'Micro-Ret Gel Khải Hoàn Pharma',
  'gel tretinoin micro ret giảm mụn ẩn',
  'micro ret gel trị mụn đầu đen',
  'micro-ret gel 20g tretinoin khải hoàn pharma',
  'micro ret tretinoin microsphere gel',
  'mua micro ret gel chính hãng khải hoàn',

  // 11. Klena Duo Forte Gel 30g – Adapalene 0.3% BPO 2.5% Giảm Mụn Ẩn, Mụn Viêm
  'Klena Duo Forte Gel 30g',
  'Klena Duo Forte Adapalene 0.3% BPO 2.5%',
  'Klena Duo Forte Gel Khải Hoàn Pharma',
  'gel trị mụn viêm klena duo forte 30g',
  'klena duo forte giảm mụn ẩn mụn viêm',
  'kem chấm mụn klena duo forte bpo 2.5',
  'klena duo forte gel khải hoàn pharma mua ở đâu',

  // 12. Ketofast Lotion 2% 50ml – Ketoconazole Giảm Lang Ben Do Nấm, Gàu Da Đầu
  'Ketofast Lotion 2% 50ml',
  'Ketofast Lotion Ketoconazole 2%',
  'Ketofast Lotion Khải Hoàn Pharma',
  'lotion giảm lang ben do nấm ketofast',
  'ketofast lotion 2% trị gàu da đầu nấm da',
  'thuốc bôi lang ben ketofast lotion 50ml',
  'ketofast lotion khải hoàn pharma chính hãng',

  // 13. Meribliss Cream 30g – Kem Bôi Hỗ Trợ Giảm Nám, Tàn Nhang, Tăng Sắc Tố
  'Meribliss Cream 30g',
  'Meribliss Cream Khải Hoàn Pharma',
  'kem bôi hỗ trợ giảm nám tàn nhang meribliss cream',
  'meribliss cream 30g giảm tăng sắc tố',
  'kem trị nám meribliss khải hoàn pharma',
  'meribliss cream 30g mua ở đâu chính hãng',
  'kem mờ nám tàn nhang meribliss 30g',

  // 14. Itromed Gel 1% 15g – Giảm Nấm Da, Hắc Lào, Nấm Bẹn
  'Itromed Gel 1% 15g',
  'Itromed Gel Khải Hoàn Pharma',
  'gel giảm nấm da hắc lào nấm bẹn itromed',
  'itromed gel 1% trị hắc lào nấm da',
  'thuốc bôi nấm bẹn itromed gel 15g',
  'kem trị nấm da itromed 1% khải hoàn pharma',
  'mua gel trị nấm itromed 1% chính hãng',

  // 15. FaceGlow Cream 30g – Kem Dưỡng Hỗ Trợ Mờ Nám, Tàn Nhang, Thâm Mụn & Sáng Da
  'FaceGlow Cream 30g',
  'FaceGlow Cream Khải Hoàn Pharma',
  'kem dưỡng mờ nám tàn nhang faceglow cream 30g',
  'faceglow cream làm sáng da mờ thâm mụn',
  'kem dưỡng trắng mờ thâm faceglow cream',
  'faceglow cream khải hoàn pharma chính hãng',
  'mua faceglow cream 30g khải hoàn pharma',
];

const PHARMA_INFO_KEYWORDS = [
  'cách trị gàu nấm da đầu bằng dầu gội ketoconazole',
  'dầu gội trị rụng tóc chứa biotin minoxidil',
  'cách trị mụn cóc tại nhà bằng imiquad 5%',
  'bị lang ben hắc lào nấm bẹn bôi thuốc gì nhanh khỏi',
  'phân biệt deriva ms và deriva cms trị mụn',
  'cách dùng tretinoin gel 0.025 cho người mới bắt đầu',
  'so sánh adapalene 0.1 và 0.3 trị mụn ẩn',
  'kem trị nám tàn nhang tăng sắc tố hiệu quả',
  'cách dùng derma forte trị thâm mụn',
  'dầu gội selsun trị gàu dùng tuần mấy lần',
  'thuốc trị mụn cóc viêm da bảo phương dùng như thế nào',
  'cách dùng nizoral trị gàu ngứa da đầu hiệu quả',
];

const SKIN_RESEARCH_QUERIES = [
  'cách trị mụn ẩn cho da dầu',
  'serum phục hồi da sau peel',
  'kem chống nắng cho da treatment',
  'da bị thâm đỏ sau mụn nên dùng gì',
  'cách dùng b5 phục hồi da hiệu quả',
  'trị nám mảng chân sâu bằng cách nào',
  'da dầu mụn dùng sữa rửa mặt gì',
  'retinol cho người mới bắt đầu',
  'cách phân biệt tretinoin và adapalene',
  'các bước dưỡng da ban đêm cơ bản',
  'bí quyết kiềm dầu se khít lỗ chân lông',
  'dầu gội trị gàu nấm da đầu ketoconazole loại nào tốt',
  'cách giảm rụng tóc kích thích mọc tóc biotin minoxidil',
  'bị lang ben hắc lào nên bôi thuốc gì',
  'cách xử lý mụn cóc an toàn không để lại sẹo',
];

function removeVietnameseAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd');
}

function naturalizeHumanQuery(rawKw, siteType = 'derma') {
  if (!rawKw) return siteType === 'pharma' ? 'khai hoan pharma' : 'treamax renewal shiny';
  let s = String(rawKw)
    .replace(/[%&#+*~–—_#\(\)\[\]\{\}\\\/\|\^=><:;`"']/g, ' ')
    .replace(/[,\.](?!\d)/g, ' ') // Xóa chấm, phẩy (trừ trường hợp số thập phân như 0.75, 2.5)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  // 50% người dùng gõ tiếng Việt không dấu tự nhiên trên Google
  if (Math.random() < 0.50) {
    s = removeVietnameseAccents(s);
  }

  // Người dùng thật thêm các hậu tố thương mại (34% trên cả 2 web Derma & Pharma) để kéo Google đề xuất khách có nhu cầu mua hàng
  const intentRand = Math.random();
  const isPharmaSite = siteType === 'pharma';
  if (intentRand < 0.08 && !s.includes('gia') && !s.includes('giá')) {
    s = `${s} giá bao nhiêu`;
  } else if (intentRand < 0.16 && !s.includes('chinh hang') && !s.includes('chính hãng')) {
    s = `${s} chính hãng`;
  } else if (intentRand < 0.22 && !s.includes('mua')) {
    s = `${s} mua ở đâu`;
  } else if (intentRand < 0.27 && !s.includes('review')) {
    s = `review ${s}`;
  } else if (intentRand < 0.34 && !s.includes('khai hoan') && !s.includes('khải hoàn')) {
    const brandShop = isPharmaSite
      ? (Math.random() < 0.5 ? 'khải hoàn pharma' : 'khai hoan pharma')
      : (Math.random() < 0.5 ? 'khải hoàn derma' : 'khai hoan derma');
    s = `${s} ${brandShop}`;
  }

  return s.trim();
}

async function getKeyword(config) {
  const manualKeyword = String(param('keyword') || '').trim();
  if (manualKeyword) {
    return {
      query: naturalizeHumanQuery(manualKeyword),
      raw: manualKeyword,
      isBrand: manualKeyword.toLowerCase().includes('khai hoan') || manualKeyword.toLowerCase().includes('khải hoàn') || manualKeyword.toLowerCase().includes('khaihoan'),
    };
  }

  // 0. Ưu tiên đọc từ Gói Từ Khóa Luân Phiên đã phân tích trước cho Vòng hiện tại (0 trùng lặp giữa 30 profile!)
  const planned = await getPlannedKeywordForProfile(config, 'derma');
  if (planned) return planned;

  // 1. Tải danh sách từ khóa sản phẩm mục tiêu do người dùng chỉ định từ file Desktop (keyderma.txt)
  const productKeywords = await getTargetProductKeywords(config.keywordFilePath);
  const rand = Math.random();

  let selected = '';
  let isBrand = false;

  // Commercial Buyer-Intent Mix for Derma:
  // 18% Brand Authority + 18% GSC Opportunity + 16% Google Suggest VN + 16% Keyword-Hunter Gold Vault (>=7.0) + 32% Flagship/High-AOV Products
  if (rand < 0.18) {
    selected = BRAND_KEYWORDS[Math.floor(Math.random() * BRAND_KEYWORDS.length)];
    isBrand = true;
    console.log('[gsc-recovery] Selected Brand Search keyword to strengthen Derma authority:', selected);
  } else if (rand < 0.36) {
    const gscKeyword = await getKeywordFromGscPool(config, 'derma');
    if (gscKeyword) {
      selected = gscKeyword;
      console.log('[gsc-opportunity] Selected Derma GSC opportunity keyword:', selected);
    }
  } else if (rand < 0.52) {
    const suggestKw = await getKeywordFromSuggestPool(config, 'derma');
    if (suggestKw) {
      selected = suggestKw;
    }
  } else if (rand < 0.68) {
    const hunterKw = await getKeywordFromHunterPool(config, 'derma');
    if (hunterKw) {
      selected = hunterKw;
    }
  }

  if (!selected && productKeywords.length > 0) {
    // CHIẾN LƯỢC COMMERCIAL FOCUS 75/25:
    // 75% lượt chạy dồn vào TOP 25 từ khóa chủ lực TreaMax để giữ mật độ CTR cực mạnh!
    // 25% lượt chạy rải đều cho toàn bộ 225 sản phẩm còn lại.
    const focalKeywords = productKeywords.slice(0, 25);
    const longTailKeywords = productKeywords.slice(25);

    if (Math.random() < 0.75 && focalKeywords.length > 0) {
      selected = focalKeywords[Math.floor(Math.random() * focalKeywords.length)];
      console.log('[target-product] Selected FOCAL keyword (Top 25 core cluster):', selected);
    } else if (longTailKeywords.length > 0) {
      selected = longTailKeywords[Math.floor(Math.random() * longTailKeywords.length)];
      console.log('[target-product] Selected Long-Tail keyword (General cluster):', selected);
    } else {
      selected = productKeywords[Math.floor(Math.random() * productKeywords.length)];
    }
  } else if (!selected) {
    const gscKeyword = await getKeywordFromGscPool(config, 'derma');
    selected = gscKeyword || config.keyword || 'treamax renewal shiny';
  }

  // Tự nhiên hóa từ khóa thành truy vấn người dùng thật (lowercase, sạch 100% dấu chấm phẩy, không dấu/có dấu ngẫu nhiên)
  const naturalKw = naturalizeHumanQuery(selected);
  console.log('[target-product] Transformed into natural human search query:', { raw: selected, natural: naturalKw, isBrand });
  return {
    query: naturalKw,
    raw: selected,
    isBrand,
  };
}

function decodeHtmlEntitiesBasic(str) {
  return String(str || '')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildRealtimePharmaVariants(rawTitle) {
  const title = decodeHtmlEntitiesBasic(rawTitle)
    .replace(/^Hàng Hãng\s*[-–—:]\s*/i, '')
    .trim();
  if (!title) return [];

  const shortRaw = title.split(/\s+[–—-]\s+/)[0].trim();
  const cleanShort = shortRaw
    .replace(/\([^)]*(?:\/|lớn|nhỏ|gói|tuýp|hộp|chai|viên|lốc)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanFull = title
    .replace(/\([^)]*(?:\/|lớn|nhỏ|tuýp|hộp|chai|viên|lốc)[^)]*\)/gi, '')
    .replace(/[–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const variants = [];
  if (cleanShort.length >= 4) {
    variants.push(cleanShort);
    variants.push(`${cleanShort} Khải Hoàn Pharma`);
    variants.push(`${cleanShort} chính hãng`);
  }
  if (cleanFull.length >= 6 && cleanFull.toLowerCase() !== cleanShort.toLowerCase()) {
    variants.push(cleanFull);
  }
  return variants;
}

async function syncPharmaKeywordsRealtime(filePath) {
  try {
    // Throttle sync to once per week (7 days) if local keypharma.txt is already fresh
    if (typeof require !== 'undefined') {
      try {
        const fs = require('fs');
        if (fs.existsSync(filePath)) {
          const ageMs = Date.now() - fs.statSync(filePath).mtimeMs;
          if (ageMs < 7 * 24 * 60 * 60 * 1000) {
            return null;
          }
        }
      } catch {}
    }

    const baseApi = 'https://khaihoanpharma.com/wp-json/wp/v2/product';
    const allProducts = [];
    let pageNum = 1;
    let totalPages = 1;

    while (pageNum <= totalPages && pageNum <= 20) {
      const url = `${baseApi}?per_page=100&page=${pageNum}&orderby=date&order=desc&_fields=id,title`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) break;
      const tp = Number(res.headers.get('x-wp-totalpages') || '1');
      if (Number.isFinite(tp) && tp > 0) totalPages = tp;
      const items = await res.json();
      if (!Array.isArray(items) || items.length === 0) break;
      for (const item of items) {
        const t = decodeHtmlEntitiesBasic(item?.title?.rendered || '');
        if (t) allProducts.push(t);
      }
      pageNum++;
    }

    if (allProducts.length === 0) return null;

    const seen = new Set();
    const freshKeywords = [];
    const fileLines = [
      `# Tự động đồng bộ thời gian thực từ https://khaihoanpharma.com/ (${new Date().toISOString()})`,
      `# Tổng số sản phẩm: ${allProducts.length} (mới nhất xếp đầu để ưu tiên 70% cụm chủ lực)`,
      '',
    ];

    allProducts.forEach((title, idx) => {
      fileLines.push(`# ${idx + 1}. ${title}`);
      for (const kw of buildRealtimePharmaVariants(title)) {
        const key = kw.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          freshKeywords.push(kw);
          fileLines.push(kw);
        }
      }
      fileLines.push('');
    });

    fileLines.push('# Brand Authority Keywords');
    for (const bk of PHARMA_BRAND_KEYWORDS) {
      fileLines.push(bk);
    }

    const content = fileLines.join('\r\n') + '\r\n';
    try {
      await omni.file.write(filePath, content);
    } catch {
      if (typeof require !== 'undefined') {
        try {
          require('fs').writeFileSync(filePath, content, 'utf8');
        } catch {}
      }
    }

    console.log(`[pharma-realtime-sync] Synced ${allProducts.length} live products (${freshKeywords.length} keywords) from khaihoanpharma.com!`);
    return freshKeywords;
  } catch (err) {
    console.log('[pharma-realtime-sync] Live sync skipped/fallback to local file:', err.message || String(err));
    return null;
  }
}

async function loadPharmaArticlesPool(config) {
  const poolPath = config?.pharmaArticlesPoolPath || DEFAULTS.pharmaArticlesPoolPath;
  let raw = '';
  try {
    if (typeof omni !== 'undefined' && omni.file && typeof omni.file.read === 'function') {
      const res = await omni.file.read(poolPath);
      raw = typeof res === 'string' ? res : String(res?.content || res?.data || '');
    }
  } catch {}
  if (!raw && typeof require !== 'undefined') {
    try {
      const fs = require('fs');
      if (fs.existsSync(poolPath)) raw = fs.readFileSync(poolPath, 'utf8');
    } catch {}
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.articles) ? parsed.articles.filter((a) => a && a.link && Array.isArray(a.keywords) && a.keywords.length > 0) : [];
  } catch {
    return [];
  }
}

async function getKeywordFromPharmaArticlesPool(config) {
  const articles = await loadPharmaArticlesPool(config);
  if (articles.length === 0) return null;
  // 60% newest 25 articles (boost fresh content) + 40% entire archive (full 100+ coverage)
  const focal = articles.slice(0, 25);
  const archive = articles.slice(25);
  const chosen =
    Math.random() < 0.60 || archive.length === 0
      ? focal[Math.floor(Math.random() * focal.length)]
      : archive[Math.floor(Math.random() * archive.length)];
  if (!chosen) return null;
  const kws = chosen.keywords;
  // 60% natural topic keyword (index 0), 40% brand-assisted keyword (index 1 if available)
  const kw = kws.length > 1 && Math.random() < 0.40 ? kws[1] : kws[0];
  console.log('[pharma-article] Selected live Pharma article:', { title: chosen.title, kw, link: chosen.link });
  return {
    keyword: kw,
    articleUrl: chosen.link,
    title: chosen.title,
  };
}

async function loadHighAovProducts(config, siteKey = 'pharma') {
  const poolPath = siteKey === 'derma'
    ? (config?.dermaHighAovPoolPath || DEFAULTS.dermaHighAovPoolPath)
    : (config?.pharmaHighAovPoolPath || DEFAULTS.pharmaHighAovPoolPath);
  let raw = '';
  try {
    if (typeof omni !== 'undefined' && omni.file && typeof omni.file.read === 'function') {
      const res = await omni.file.read(poolPath);
      raw = typeof res === 'string' ? res : String(res?.content || res?.data || '');
    }
  } catch {}
  if (!raw && typeof require !== 'undefined') {
    try {
      const fs = require('fs');
      if (fs.existsSync(poolPath)) raw = fs.readFileSync(poolPath, 'utf8');
    } catch {}
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.products) ? parsed.products.filter((p) => p && p.url) : [];
  } catch {
    return [];
  }
}

async function loadPharmaHighAovProducts(config) {
  return loadHighAovProducts(config, 'pharma');
}

async function getPharmaKeyword(config) {
  const manualKeyword = String(param('pharmaKeyword') || '').trim();
  if (manualKeyword) {
    return {
      query: naturalizeHumanQuery(manualKeyword, 'pharma'),
      raw: manualKeyword,
      isBrand: manualKeyword.toLowerCase().includes('khai hoan') || manualKeyword.toLowerCase().includes('khải hoàn') || manualKeyword.toLowerCase().includes('pharma'),
    };
  }

  // 0. Ưu tiên đọc từ Gói Từ Khóa Luân Phiên đã phân tích trước cho Vòng hiện tại (gồm SP High-AOV + 7 Bài viết Pharma + Gold Vault)
  const planned = await getPlannedKeywordForProfile(config, 'pharma');
  if (planned) return planned;

  const pharmaFilePath = config.pharmaKeywordFilePath || DEFAULTS.pharmaKeywordFilePath;
  const fileKeywords = await getTargetProductKeywords(pharmaFilePath);
  const rand = Math.random();

  let selected = '';
  let isBrand = false;
  let targetUrl = null;

  // Commercial Buyer-Intent Mix for Pharma:
  // 14% Brand Authority + 12% Pharma GSC + 14% Suggest VN + 16% Keyword-Hunter Gold Vault (>=7.0) + Thuốc Sỉ NÊN BÁN + 10% Blog Article + 34% High-AOV Products
  if (rand < 0.14) {
    selected = PHARMA_BRAND_KEYWORDS[Math.floor(Math.random() * PHARMA_BRAND_KEYWORDS.length)];
    isBrand = true;
    console.log('[pharma-brand] Selected Brand Search keyword to boost Pharma authority:', selected);
  } else if (rand < 0.26) {
    const gscPharmaKw = await getKeywordFromGscPool(config, 'pharma');
    if (gscPharmaKw) {
      selected = gscPharmaKw;
      console.log('[pharma-gsc] Selected Pharma GSC opportunity keyword:', selected);
    }
  } else if (rand < 0.40) {
    const suggestPharmaKw = await getKeywordFromSuggestPool(config, 'pharma');
    if (suggestPharmaKw) {
      selected = suggestPharmaKw;
    }
  } else if (rand < 0.56) {
    const hunterPharmaKw = await getKeywordFromHunterPool(config, 'pharma');
    if (hunterPharmaKw) {
      selected = hunterPharmaKw;
    }
  } else if (rand < 0.66) {
    const art = await getKeywordFromPharmaArticlesPool(config);
    if (art) {
      selected = art.keyword;
      targetUrl = art.articleUrl;
    } else {
      selected = PHARMA_INFO_KEYWORDS[Math.floor(Math.random() * PHARMA_INFO_KEYWORDS.length)];
      console.log('[pharma-info] Fallback E-E-A-T informational keyword for Pharma:', selected);
    }
  }

  if (!selected && fileKeywords.length > 0) {
    // Chiến lược Commercial Focus 75/25: 75% dồn vào Top 25 cụm High-AOV & Mới nhất đầu keypharma.txt, 25% rải toàn bộ 71 SP
    const focalKeywords = fileKeywords.slice(0, 25);
    const longTailKeywords = fileKeywords.slice(25);
    if (Math.random() < 0.75 && focalKeywords.length > 0) {
      selected = focalKeywords[Math.floor(Math.random() * focalKeywords.length)];
      console.log('[pharma-product] Selected HIGH-AOV FOCAL keyword (Top 25 keypharma.txt):', selected);
    } else if (longTailKeywords.length > 0) {
      selected = longTailKeywords[Math.floor(Math.random() * longTailKeywords.length)];
      console.log('[pharma-product] Selected Long-Tail keyword (keypharma.txt):', selected);
    } else {
      selected = fileKeywords[Math.floor(Math.random() * fileKeywords.length)];
    }
  } else if (!selected) {
    selected = PHARMA_PRODUCT_KEYWORDS[Math.floor(Math.random() * PHARMA_PRODUCT_KEYWORDS.length)];
    console.log('[pharma-product] Selected product keyword from Pharma pool:', selected);
  }

  const naturalKw = targetUrl ? selected : naturalizeHumanQuery(selected, 'pharma');
  console.log('[pharma-product] Transformed into natural human search query:', { raw: selected, natural: naturalKw, isBrand, targetUrl });
  return {
    query: naturalKw,
    raw: selected,
    isBrand,
    targetUrl,
  };
}

const NEWS_KEYWORDS = [
  'tin tức mới nhất hôm nay',
  'thời sự vtv1 hôm nay',
  'tin nóng 24h qua',
  'vnexpress tin tức mới nhất',
  'báo dân trí ngày hôm nay',
  'tuổi trẻ online mới nhất',
  'báo thanh niên mới nhất',
  'tin thế giới nổi bật',
  'dự báo thời tiết hôm nay',
  'kết quả ngoại hạng anh mới nhất',
  'lịch thi đấu cúp c1 hôm nay',
  'tin thể thao bóng đá việt nam',
  'kết quả bóng đá đêm qua',
  'bảng xếp hạng ngoại hạng anh',
  'giá vàng hôm nay tăng hay giảm',
  'giá vàng sjc hôm nay',
  'thị trường chứng khoán hôm nay',
  'giá xăng dầu trong nước hôm nay',
  'lãi suất ngân hàng nào cao nhất',
  'tin công nghệ mới nhất',
  'đánh giá iphone mới nhất',
  'trí tuệ nhân tạo ai mới nhất',
  'xe ô tô điện hot nhất hiện nay',
  'thủ thuật máy tính hay',
  'phim chiếu rạp hot nhất tuần này',
  'tin tức showbiz việt mới nhất',
  'nhạc trẻ hot nhất hiện nay',
  'gameshow hot nhất hiện nay',
  'bí quyết sống khỏe mỗi ngày',
  'thực phẩm tăng sức đề kháng',
  'món ngon mỗi ngày dễ làm',
  'các bước dưỡng da ban đêm cơ bản',
  'bài tập yoga giảm mỡ bụng tại nhà',
  'địa điểm du lịch hè rẻ đẹp',
  'kinh nghiệm du lịch sapa tự túc',
  'món ăn đặc sản đà nẵng',
  'những quốc gia đáng đi du lịch nhất',
  'tin nhanh 24h',
  'vietnamnet tin tuc',
  'kênh 14 tin tức giải trí'
];

async function getNewsKeyword(config) {
  const manualKeyword = String(param('newsKeyword') || '').trim();
  if (manualKeyword) return manualKeyword;
  const randomIndex = Math.floor(Math.random() * NEWS_KEYWORDS.length);
  const keyword = NEWS_KEYWORDS[randomIndex];
  console.log('[news] self-generated keyword: ' + keyword);
  return keyword;
}

async function maybeAcceptGoogleConsent() {
  try {
    const buttons = [
      page.locator('button').filter({ hasText: 'Accept all' }),
      page.locator('button').filter({ hasText: 'I agree' }),
      page.locator('button').filter({ hasText: 'Reject all' }),
    ];

    for (const button of buttons) {
      if (await isVisibleSafe(button)) {
        await button.first().click().catch(() => {});
        await page.waitForLoadState('domcontentloaded').catch(() => {});
        return;
      }
    }
  } catch {}
}

async function waitUntilGoogleHomeReady() {
  return waitUntilState(
    'google home ready',
    async () => {
      const searchInput = page.locator('textarea[name="q"], input[name="q"]');
      return {
        ok: await isVisibleSafe(searchInput),
        url: await safeGetUrl(),
        title: await safeGetTitle(),
        searchInputVisible: await isVisibleSafe(searchInput),
      };
    },
    45000,
  );
}

async function waitUntilSearchResultsReady() {
  return waitUntilState(
    'google search results ready',
    async () => {
      const searchBox = page.locator('textarea[name="q"], input[name="q"]');
      const url = await safeGetUrl();
      const captcha = await getGoogleCaptchaState();
      return {
        ok: (url.includes('/search') && (await isVisibleSafe(searchBox))) || captcha.detected,
        url,
        title: await safeGetTitle(),
        searchBoxVisible: await isVisibleSafe(searchBox),
        captchaDetected: captcha.detected,
        captchaText: captcha.text,
      };
    },
    45000,
  );
}

async function getGoogleCaptchaState() {
  const url = await safeGetUrl();
  const title = await safeGetTitle();
  let text = '';
  try {
    text = (await page.locator('body').innerText().catch(() => '')).slice(0, 1200);
  } catch {
    text = '';
  }

  const haystack = (url + '\n' + title + '\n' + text).toLowerCase();
  const detected =
    url.includes('/sorry/') ||
    haystack.includes('unusual traffic') ||
    haystack.includes('automated queries') ||
    haystack.includes('not a robot') ||
    haystack.includes('recaptcha') ||
    haystack.includes('captcha') ||
    haystack.includes('our systems have detected');

  return {
    detected,
    url,
    title,
    text,
  };
}

async function throwIfGoogleCaptcha(label) {
  const captcha = await getGoogleCaptchaState();
  if (!captcha.detected) return;

  const payload = {
    label: label || 'google',
    url: captcha.url,
    title: captcha.title,
    text: captcha.text.slice(0, 500),
  };
  console.log('GOOGLE_CAPTCHA_DETECTED ' + JSON.stringify(payload));
  throw new Error('GOOGLE_CAPTCHA_DETECTED: Google blocked this profile with CAPTCHA/unusual traffic');
}

const QWERTY_NEIGHBORS = {
  a: 'sqz', b: 'vng', c: 'xvd', d: 'sferxc', e: 'wsdr', f: 'drtgvc',
  g: 'ftyhbv', h: 'gyujnb', i: 'ujko', j: 'hukmn', k: 'jilm', l: 'kop',
  m: 'njk', n: 'bhjm', o: 'iklp', p: 'ol', q: 'wa', r: 'edft',
  s: 'awedxz', t: 'rfgy', u: 'yhji', v: 'cfgb', w: 'qase', x: 'zsdc',
  y: 'tghu', z: 'asx', '0': '9o', '1': '2q', '2': '13w', '3': '24e',
  '4': '35r', '5': '46t', '6': '57y', '7': '68u', '8': '79i', '9': '80o'
};

async function simulateHumanTyping(page, text) {
  try {
    const searchInput = page.locator('textarea[name="q"], input[name="q"]').first();
    if (await isVisibleSafe(searchInput)) {
      await searchInput.click().catch(() => {});
      await wait(250 + Math.floor(Math.random() * 300));
    }
  } catch {}

  // Khoảng 20% trường hợp người dùng lỡ gõ nhầm 1 phím liền kề, dừng lại rồi bấm Backspace xóa đi gõ lại
  const willTypo = Math.random() < 0.20 && text.length > 8;
  const typoIndex = willTypo ? Math.floor(text.length * 0.25) + Math.floor(Math.random() * (text.length * 0.5)) : -1;

  try {
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const lowerChar = char.toLowerCase();

      // Giả lập gõ nhầm phím kề cận
      if (i === typoIndex && QWERTY_NEIGHBORS[lowerChar]) {
        const neighbors = QWERTY_NEIGHBORS[lowerChar];
        const wrongChar = neighbors[Math.floor(Math.random() * neighbors.length)];
        await page.keyboard.type(wrongChar, { delay: 50 + Math.floor(Math.random() * 60) });
        // Người thật khựng lại khi thấy chữ sai (250-450ms)
        await wait(250 + Math.floor(Math.random() * 200));
        await page.keyboard.press('Backspace');
        await wait(120 + Math.floor(Math.random() * 150));
      }

      // Tốc độ gõ phím ngẫu nhiên (45 - 110ms)
      const delay = 45 + Math.floor(Math.random() * 65);
      await page.keyboard.type(char, { delay });

      // Dừng giữa các từ (khoảng trắng) để tạo nhịp thở tự nhiên (150 - 320ms)
      if (char === ' ') {
        await wait(150 + Math.floor(Math.random() * 170));
      }
    }

    // Dừng nhẹ 500 - 1000ms trước khi nhấn Enter (người thật liếc nhìn lại kết quả gõ trước khi Enter)
    await wait(500 + Math.floor(Math.random() * 500));
    await page.keyboard.press('Enter');
  } catch (err) {
    console.warn(`[typing-fallback] page.keyboard.type failed (${err?.message || err}), falling back to DOM fill / direct Google search...`);
    const submitted = await page.evaluate((q) => {
      const el = document.querySelector('textarea[name="q"], input[name="q"]');
      if (!el) return false;
      el.focus();
      el.value = q;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const form = el.closest('form');
      if (form) {
        form.submit();
        return true;
      }
      return false;
    }, text).catch(() => false);

    if (!submitted) {
      await page.goto(`https://www.google.com/search?q=${encodeURIComponent(text)}&hl=vi&gl=vn&lr=lang_vi`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      }).catch(() => {});
    }
  }
}

async function searchGoogle(keyword, options = {}) {
  console.log('[step1] open google ' + new Date().toISOString());
  await closeOtherTabsAndBringToFront();
  await maximizeBrowserAndSetVietnamese();
  try {
    await page.goto('https://www.google.com/?hl=vi&gl=vn&lr=lang_vi&pccc=1', { waitUntil: 'domcontentloaded', timeout: 45000 });
  } catch (err) {
    console.log('[search] Google open domcontentloaded timeout, retrying with commit...');
    try {
      await page.goto('https://www.google.com/?hl=vi&gl=vn&lr=lang_vi&pccc=1', { waitUntil: 'commit', timeout: 30000 });
      await wait(3000);
    } catch (err2) {
      console.log('[search] Google open commit fallback:', err2.message || String(err2));
    }
  }
  await maybeAcceptGoogleConsent();
  await waitUntilGoogleHomeReady();

  console.log('[step2] search keyword: ' + keyword);
  await simulateHumanTyping(page, keyword);
  const searchState = await waitUntilSearchResultsReady();
  if (searchState.captchaDetected) {
    console.log(
      'GOOGLE_CAPTCHA_DETECTED ' +
        JSON.stringify({
          label: options.label || '[google]',
          url: searchState.url,
          title: searchState.title,
          text: String(searchState.captchaText || '').slice(0, 500),
        }),
    );
    throw new Error('GOOGLE_CAPTCHA_DETECTED: Google blocked this profile with CAPTCHA/unusual traffic');
  }

  const currentUrl = await safeGetUrl();
  await throwIfGoogleCaptcha(options.label || '[google]');

  if (options.afterResultsMinSeconds || options.afterResultsMaxSeconds) {
    await waitRandomSeconds(
      options.label || '[google]',
      options.afterResultsMinSeconds || 0,
      options.afterResultsMaxSeconds || options.afterResultsMinSeconds || 0,
    );
  }

  if (!options.skipScan) {
    await scanGoogleResultsNaturally(options.label || '[google]', options.scanOptions || {});
  }
}

async function extractGoogleResults() {
  console.log('[step3] extract google results ' + new Date().toISOString());
  const rawResults = await page.evaluate(() => {
    const blockedHosts = [
      'google.',
      'gstatic.',
      'googleusercontent.',
      'youtube.',
      'schema.org',
      'webcache.googleusercontent.',
    ];

    return Array.from(document.querySelectorAll('a[href]'))
      .map((anchor) => {
        try {
          const url = new URL(anchor.href);
          const title =
            (anchor.querySelector('h3') && anchor.querySelector('h3').textContent.trim()) ||
            (anchor.textContent || '').trim();
          return {
            title: title.replace(/\s+/g, ' ').slice(0, 180),
            clickUrl: url.href,
            url: url.href,
            host: url.hostname,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((item) => item.title && item.url.startsWith('http'))
      .filter((item) => {
        if (!blockedHosts.some((host) => item.host.includes(host))) return true;
        return item.host.includes('google.') && new URL(item.url).searchParams.has('q');
      })
      .slice(0, 40);
  });

  const seen = new Set();
  const results = rawResults
    .map((result) => {
      try {
        const decodedUrl = decodeGoogleHref(result.clickUrl || result.url);
        const parsed = new URL(decodedUrl);
        return {
          ...result,
          url: parsed.href,
          host: parsed.hostname,
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .filter((item) => !normalizeHost(item.host).includes('google.'))
    .filter((item) => {
      const key = cleanUrl(item.url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);

  return results.map((result, index) => ({
    position: index + 1,
    title: result.title,
    url: result.url,
    host: result.host,
    clickUrl: result.clickUrl,
  }));
}

function mergeResults(existing, nextResults) {
  const byUrl = new Map();
  for (const item of existing.concat(nextResults)) {
    const key = cleanUrl(item.url);
    if (!byUrl.has(key)) byUrl.set(key, item);
  }
  return Array.from(byUrl.values()).map((item, index) => ({
    ...item,
    position: index + 1,
  }));
}

async function goToNextGooglePage() {
  console.log('[derma] looking for next page button...');
  
  try {
    const nextInfo = await page.evaluate(() => {
      // Precise Google Desktop & Mobile Next button selectors only
      const selectors = [
        'a#pnnext',
        '#pnnext',
        'a[aria-label="Next page"]',
        'a[aria-label="Trang sau"]',
        'a[aria-label="Next"]',
        '#botstuff a#pnnext',
        'td.d6cvqb:last-child a[href*="start="]',
      ];

      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            el.scrollIntoView({ behavior: 'instant', block: 'center' });
            el.click();
            return { clicked: true, selector: sel };
          }
        }
      }

      // Check next numbered page link in pagination table
      const curPageEl = document.querySelector('td.YyVfkd, .cur');
      if (curPageEl) {
        const nextTd = curPageEl.nextElementSibling;
        if (nextTd) {
          const nextLink = nextTd.querySelector('a');
          if (nextLink) {
            nextLink.scrollIntoView({ behavior: 'instant', block: 'center' });
            nextLink.click();
            return { clicked: true, selector: 'next-td-link' };
          }
        }
      }

      return { clicked: false };
    });

    if (nextInfo && nextInfo.clicked) {
      console.log(`[derma] clicked next page button (${nextInfo.selector})`);
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await wait(2000 + Math.floor(Math.random() * 1500));
      return true;
    }
  } catch (err) {
    console.log('[derma] error checking next page:', err.message || String(err));
  }

  console.log('[derma] reached last available page, stopping pagination');
  return false;
}

async function findTargetResultWithScrolling(targetDomain, keyword, isBrandRefine = false) {
  let collected = [];
  const maxPages = isBrandRefine ? 3 : 5; // Quét tối đa 5 trang (hoặc 3 trang nếu brand refine), tránh đứng chờ lâu
  console.log(`[derma] max pages to scan for this run: ${maxPages} (isBrandRefine: ${isBrandRefine})`);

  for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
    console.log(`[derma] scanning google results page ${pageNum} of ${maxPages}...`);
    reportStep('derma_page', { pageNum, maxPages, isBrandRefine, keyword });
    await maybeAcceptGoogleConsent();
    await throwIfGoogleCaptcha(`[derma] page scan ${pageNum}`);

    const scrollAttempts = 5;
    for (let attempt = 0; attempt < scrollAttempts; attempt++) {
      const currentResults = await extractGoogleResults();
      collected = mergeResults(collected, currentResults);
      const targetResult = collected.find((result) => isTargetHost(result.host, targetDomain));
      
      if (targetResult) {
        console.log(
          `[derma] target found on page ${pageNum} during scan: ` +
            JSON.stringify({
              pageNum,
              attempt,
              rank: targetResult.position,
              url: cleanUrl(targetResult.url),
            }),
        );
        reportStep('derma_found', { keyword, pageNum, position: targetResult.position, isBrandRefine });
        return {
          targetResult,
          topResults: collected,
        };
      }

      if (attempt < scrollAttempts - 1) {
        if (Math.random() < 0.7) await moveMouseNaturally();
        await safeMouseWheel(0, 500 + Math.floor(Math.random() * 400));
        await wait(700 + Math.floor(Math.random() * 600));
      }
    }

    if (pageNum === maxPages) {
      console.log(`[derma] reached max page limit (${maxPages}) without finding target`);
      break;
    }

    const hasNext = await goToNextGooglePage();
    if (!hasNext) {
      console.log('[derma] no more next page available (reached end of Google results), moving directly to target domain');
      break;
    }
  }

  reportStep('derma_not_found', { keyword, maxPages, isBrandRefine });

  return {
    targetResult: null,
    topResults: collected,
  };
}

async function extractInternalLinks(targetDomain) {
  try {
    return await page.evaluate((domain) => {
      const baseHost = String(domain).toLowerCase().replace(/^www\./, '');
      const normalize = (value) => String(value || '').toLowerCase().replace(/^www\./, '');
      const seen = new Set();

      const blockedKeywords = [
        'khaihoanpt2026',
        'wp-admin',
        'wp-login',
        'login',
        'admin',
        'dang-nhap',
        'dangnhap',
        'dang-ky',
        'dangky',
        'register',
        'signup',
        'signin',
        'sign-in',
        'log-in',
        'my-account',
        'tai-khoan',
        'taikhoan',
        'checkout',
        'thanh-toan',
        'thanhtoan',
        'cart',
        'gio-hang',
        'giohang',
        'loginsocial',
        'redirect_to',
        'action=login',
        'action=register',
        'lost-password',
        'quen-mat-khau',
        'xmlrpc',
        'feed',
        '/wp-content/uploads/',
        'thuoc-uong',
        'danh-muc-san-pham/thuoc-uong',
        'page-not-found',
        '404',
        '#main',
      ];

      return Array.from(document.querySelectorAll('a[href]'))
        .map((anchor) => {
          try {
            const rawHref = anchor.getAttribute('href') || '';
            const url = new URL(anchor.href);
            const host = normalize(url.hostname);
            const fullUrlLower = url.href.toLowerCase();
            const pathnameLower = url.pathname.toLowerCase();
            
            // Filter out direct media files, uploads, anchor links, and non-html/404 pages
            if (
              !rawHref ||
              rawHref === '#' ||
              rawHref.startsWith('#') ||
              rawHref.startsWith('javascript:') ||
              rawHref.startsWith('tel:') ||
              rawHref.startsWith('mailto:') ||
              /\.(webp|png|jpg|jpeg|gif|svg|ico|pdf|zip|rar|mp4|mp3|docx?|xlsx?)$/i.test(pathnameLower) ||
              blockedKeywords.some((b) => fullUrlLower.includes(b) || rawHref.toLowerCase().includes(b))
            ) {
              return null;
            }

            return {
              url: url.href,
              sameHost: host === baseHost || host.endsWith('.' + baseHost),
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .filter((item) => item.sameHost)
        .filter((item) => {
          const key = item.url.replace(/[#?].*$/, '');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((item) => item.url);
    }, targetDomain);
  } catch {
    return [];
  }
}

async function is404Page() {
  try {
    const title = (await safeGetTitle()).toLowerCase();
    const url = (await safeGetUrl()).toLowerCase();
    if (url.includes('/404') || url.includes('page-not-found') || url.includes('thuoc-uong')) return true;
    if (
      title.includes('page not found') ||
      title.includes('404') ||
      title.includes('không tìm thấy trang') ||
      title.includes('oops!')
    ) {
      return true;
    }
    const has404InBody = await page.evaluate(() => {
      const b = document.body;
      if (!b) return false;
      const cls = (b.className || '').toLowerCase();
      if (cls.includes('error404') || cls.includes('not-found')) return true;
      const h1 = document.querySelector('h1, h2');
      if (h1) {
        const hText = (h1.textContent || '').toLowerCase();
        if (hText.includes('không tìm thấy') || hText.includes('page not found') || hText.includes('404')) return true;
      }
      return false;
    }).catch(() => false);

    return Boolean(has404InBody);
  } catch {
    return false;
  }
}

async function scrollToRelatedProducts() {
  try {
    const found = await page.evaluate(() => {
      const relatedSection = document.querySelector('.product-related, .related, .upsells');
      if (relatedSection) {
        relatedSection.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return true;
      }
      const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,section,div'));
      const target = headings.find((element) => {
        const text = (element.textContent || '').trim().toLowerCase();
        return (
          text.includes('sản phẩm tương tự') ||
          text.includes('san pham tuong tu') ||
          text.includes('sản phẩm cùng danh mục') ||
          text.includes('san pham cung danh muc') ||
          text.includes('related products')
        );
      });
      if (!target) return false;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      return true;
    });

    if (found) {
      await wait(700 + Math.floor(Math.random() * 500));
      return true;
    }
  } catch {}

  return false;
}

async function maybeInspectProductImages(label, deadline) {
  if (remainingMs(deadline) <= 12000) return { inspected: false, reason: 'budget' };

  try {
    // Adaptive DOM v2 (Layer 1 semantic gallery -> Layer 2 visual geometry hero image + thumbnail click)
    const imgAction = await page.evaluate(() => {
      const isInChrome = (el) => Boolean(el.closest('header, nav, footer, .site-header, .site-footer, .related, .upsells'));
      const imgs = Array.from(document.querySelectorAll('.woocommerce-product-gallery img, .product-images img, [data-gallery] img, main img, article img, img'));
      let bestImg = null;
      let bestArea = 0;

      for (const img of imgs) {
        if (isInChrome(img)) continue;
        const r = img.getBoundingClientRect();
        if (r.width < 160 || r.height < 160) continue;
        const style = getComputedStyle(img);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const alt = (img.getAttribute('alt') || '').toLowerCase();
        const src = (img.getAttribute('src') || '').toLowerCase();
        if (/logo|icon|badge|avatar|zalo|messenger|banner-top/i.test(alt + ' ' + src)) continue;
        const area = r.width * r.height;
        if (area > bestArea) {
          bestArea = area;
          bestImg = { el: img, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
        }
      }

      let thumbClicked = false;
      const thumbCandidates = Array.from(document.querySelectorAll(
        '.product-thumbnails img[data-khd-thumb-src], img[data-khd-thumb-src], .product-thumbnails img, .flex-control-thumbs img, [class*="thumb"] img, .flickity-prev-next-button.next, .swiper-pagination-bullet, button[aria-label*="next" i], button[aria-label*="tiếp" i]'
      )).filter((el) => !isInChrome(el) && el.getBoundingClientRect().width >= 10 && el.getBoundingClientRect().height >= 10);
      if (thumbCandidates.length >= 2) {
        try {
          thumbCandidates[1].click();
          thumbClicked = true;
        } catch {}
      } else if (thumbCandidates.length === 1) {
        try {
          thumbCandidates[0].click();
          thumbClicked = true;
        } catch {}
      }

      if (bestImg) {
        bestImg.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return { found: true, x: bestImg.x, y: bestImg.y, w: bestImg.w, h: bestImg.h, thumbClicked };
      }
      return { found: false };
    }).catch(() => ({ found: false }));

    if (imgAction && imgAction.found) {
      console.log(`${label} [adaptive-dom-v2] inspecting hero image (${imgAction.w}x${imgAction.h}, thumbClicked=${imgAction.thumbClicked})`);
      await page.mouse.move(imgAction.x, imgAction.y, { steps: 6 }).catch(() => {});
      await wait(1200 + Math.floor(Math.random() * 1000));
      return { inspected: true, method: imgAction.thumbClicked ? 'hover+thumb' : 'hover-geometry' };
    }
  } catch (err) {
    console.log(label + ' image hover warning:', err.message || String(err));
  }
  return { inspected: false };
}

async function extractRelatedProductLinks(targetDomain, currentUrl, visitedSet) {
  try {
    const links = await page.evaluate((domain) => {
      const baseHost = String(domain).toLowerCase().replace(/^www\./, '');
      const normalize = (value) => String(value || '').toLowerCase().replace(/^www\./, '');
      const selectors = [
        '.product-related a[href*="/san-pham/"]',
        '.related a[href*="/san-pham/"]',
        '.khp-related-tabs ~ * a[href*="/san-pham/"]',
        '.products a[href*="/san-pham/"]',
        '.product a[href*="/san-pham/"]',
        'a[href*="/san-pham/"]',
        '.related a[href*="/product/"]',
        '.khd-products-grid a.khd-product-card-link[href*="/product/"]',
        '.khd-product-card a[href*="/product/"]',
        'a[href*="/product/"]',
      ];
      const out = [];
      for (const selector of selectors) {
        for (const anchor of Array.from(document.querySelectorAll(selector))) {
          try {
            const cls = (anchor.className && typeof anchor.className === 'string' ? anchor.className : '').toLowerCase();
            if (cls.includes('khp-card-buy') || cls.includes('khd-product-btn')) continue;
            const url = new URL(anchor.href);
            if (url.searchParams.has('add-to-cart') || url.searchParams.has('khp_buy_now')) continue;
            const host = normalize(url.hostname);
            const text = (anchor.textContent || '').trim().replace(/\s+/g, ' ');
            if (host === baseHost || host.endsWith('.' + baseHost)) {
              out.push({ url: url.href, text });
            }
          } catch {
            // ignore invalid hrefs
          }
        }
        if (out.length >= 8) break;
      }
      return out;
    }, targetDomain).catch(() => []);

    const currentClean = cleanUrl(currentUrl);
    const seen = new Set();
    return links
      .map((item) => cleanUrl(item.url))
      .filter((link) => link !== currentClean)
      .filter((link) => !visitedSet.has(link))
      .filter((link) => {
        if (seen.has(link)) return false;
        seen.add(link);
        return true;
      })
      .slice(0, 6);
  } catch {
    return [];
  }
}

function pickAuditLinks(links, currentUrl, visitedSet) {
  const hints = ['/san-pham', '/product', '/shop', '/collections', '/products', 'treamax', 'serum', 'kem-'];
  const blocked = ['/wp-content/', '/tai-khoan', '/gio-hang', '/checkout', '/cart', '/my-account'];
  const media = /\.(?:jpg|jpeg|png|gif|webp|svg|pdf)(?:$|[?#])/i;
  const currentClean = cleanUrl(currentUrl);
  const candidates = links
    .map(cleanUrl)
    .filter((link) => link !== currentClean)
    .filter((link) => !visitedSet.has(link))
    .filter((link) => !blocked.some((pattern) => link.toLowerCase().includes(pattern)))
    .filter((link) => !media.test(link));
  const priority = candidates.filter((link) => hints.some((hint) => link.toLowerCase().includes(hint)));
  return priority.concat(candidates.filter((link) => !priority.includes(link))).slice(0, 8);
}

async function auditCurrentPage(targetDomain) {
  const links = await extractInternalLinks(targetDomain);
  return {
    url: await safeGetUrl(),
    title: await safeGetTitle(),
    internalLinkCount: links.length,
    sampledInternalLinks: links.slice(0, 10),
  };
}

async function clickOrGotoInternalLink(link, deadline) {
  const targetUrl = cleanUrl(link);

  const blockedKeywords = [
    'khaihoanpt2026',
    'wp-admin',
    'wp-login',
    'login',
    'admin',
    'dang-nhap',
    'dangnhap',
    'dang-ky',
    'dangky',
    'register',
    'signup',
    'signin',
    'sign-in',
    'log-in',
    'my-account',
    'tai-khoan',
    'taikhoan',
    'checkout',
    'thanh-toan',
    'thanhtoan',
    'cart',
    'gio-hang',
    'giohang',
    'loginsocial',
    'redirect_to',
    'action=login',
    'action=register',
    'lost-password',
    'quen-mat-khau',
    'xmlrpc',
    'feed',
    '/wp-content/uploads/',
  ];

  if (blockedKeywords.some((b) => targetUrl.includes(b))) {
    console.log('[audit] blocked navigation to sensitive/admin internal link: ' + targetUrl);
    return { openedBy: 'blocked' };
  }

  try {
    const clicked = await page.evaluate((target) => {
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      for (const a of anchors) {
        try {
          const href = a.href;
          if (!href) continue;
          const clean = href.replace(/[#?].*$/, '');
          if (clean === target || href === target) {
            const rect = a.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              a.scrollIntoView({ behavior: 'smooth', block: 'center' });
              a.click();
              return true;
            }
          }
        } catch {}
      }
      return false;
    }, targetUrl);

    if (clicked) {
      console.log('[audit] clicked internal link via evaluate: ' + targetUrl);
      await waitWithinBudget(2500 + Math.floor(Math.random() * 2000), deadline);
      await ensurePageUsable('[audit] after internal click', deadline);
      return { openedBy: 'click' };
    }
  } catch (err) {
    console.log('[audit] click evaluate failed, fallback to goto:', err.message || String(err));
  }

  await gotoWithUsableFallback(
    targetUrl,
    {
      waitUntil: 'domcontentloaded',
      timeout: Math.min(30000, remainingMs(deadline)),
    },
    '[audit] after internal goto',
    deadline,
  );
  return { openedBy: 'goto' };
}

async function scrollPageForQa(deadline) {
  const steps = [420, 520, 640, -220, 760];
  for (const deltaY of steps) {
    if (remainingMs(deadline) <= 0) return;
    if (Math.random() < 0.45) await moveMouseNaturally();
    await safeMouseWheel(0, deltaY);
    await waitWithinBudget(900 + Math.floor(Math.random() * 700), deadline);
  }
}

async function dismissBlockingSitePopups() {
  try {
    // 1. Press Escape to close any standard modal overlay
    await page.keyboard.press('Escape').catch(() => {});
    // 2. Click visible close buttons on marketing/promo popups (e.g. "Nhận ngay 50.000đ", cookie banners)
    await page.evaluate(() => {
      const closeSelectors = [
        '[class*="popup" i] [class*="close" i]',
        '[class*="modal" i] [class*="close" i]',
        '[id*="popup" i] [class*="close" i]',
        '[id*="modal" i] [class*="close" i]',
        'button[aria-label*="close" i]',
        'button[aria-label*="đóng" i]',
        '.mfp-close',
        '.fancybox-close',
        '.elementor-popup-modal .dialog-close-button',
      ];
      for (const sel of closeSelectors) {
        const els = Array.from(document.querySelectorAll(sel));
        for (const el of els) {
          const rect = el.getBoundingClientRect();
          if (rect.width >= 12 && rect.height >= 12 && rect.width <= 80 && rect.height <= 80) {
            try { el.click(); } catch {}
            return true;
          }
        }
      }
      return false;
    }).catch(() => {});
  } catch {}
}

async function readPageWithinBudget(minSeconds, maxSeconds, deadline, stepType = 'news') {
  await dismissBlockingSitePopups();
  const budget = remainingMs(deadline);
  if (budget <= 0) {
    return {
      elapsedMs: 0,
      targetDurationMs: 0,
      stoppedByBudget: true,
    };
  }

  const minMs = Math.max(5, Number(minSeconds || 15)) * 1000;
  const maxMs = Math.max(minMs, Number(maxSeconds || 30) * 1000);
  const targetDurationMs = Math.min(
    minMs + Math.floor(Math.random() * (maxMs - minMs + 1)),
    budget,
  );
  const startedAt = Date.now();
  const localDeadline = startedAt + targetDurationMs;

  let lastReportSec = -10;
  while (remainingMs(localDeadline) > 0 && remainingMs(deadline) > 0) {
    await safeBringToFront();
    const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
    const totalSeconds = Math.floor(targetDurationMs / 1000);
    
    // Only report to Telegram every 5-6 seconds to prevent 429 Too Many Requests
    if (elapsedSeconds - lastReportSec >= 5 || elapsedSeconds >= totalSeconds) {
      lastReportSec = elapsedSeconds;
      const currentUrl = await safeGetUrl();
      if (stepType === 'audit') {
        reportStep('audit_reading', { elapsed: elapsedSeconds, total: totalSeconds, url: currentUrl });
      } else {
        reportStep('news_reading', { elapsed: elapsedSeconds, total: totalSeconds, url: currentUrl });
      }
    }

    const direction = Math.random() < 0.86 ? 1 : -1;
    const deltaY = direction * (320 + Math.floor(Math.random() * 760));
    if (Math.random() < 0.55) await moveMouseNaturally();
    await safeMouseWheel(0, deltaY);
    await waitWithinBudget(1100 + Math.floor(Math.random() * 2400), Math.min(localDeadline, deadline));
  }

  return {
    elapsedMs: Date.now() - startedAt,
    targetDurationMs,
    stoppedByBudget: remainingMs(deadline) <= 0,
  };
}

async function readPageForDuration(minSeconds, maxSeconds) {
  const minMs = Math.max(5, Number(minSeconds || 30)) * 1000;
  const maxMs = Math.max(minMs, Number(maxSeconds || 60) * 1000);
  const durationMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
  const startedAt = Date.now();
  const deadline = startedAt + durationMs;

  while (remainingMs(deadline) > 0) {
    const direction = Math.random() < 0.82 ? 1 : -1;
    const deltaY = direction * (260 + Math.floor(Math.random() * 620));
    if (Math.random() < 0.55) await moveMouseNaturally();
    await safeMouseWheel(0, deltaY);
    await waitWithinBudget(1100 + Math.floor(Math.random() * 2600), deadline);
  }

  return {
    elapsedMs: Date.now() - startedAt,
    targetDurationMs: durationMs,
  };
}

function shuffleArray(items) {
  const out = items.slice();
  for (let index = out.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const current = out[index];
    out[index] = out[swapIndex];
    out[swapIndex] = current;
  }
  return out;
}

async function openUrlFallback(url, label) {
  const cleanTarget = cleanUrl(url);
  console.log(label + ' fallback open URL: ' + cleanTarget);
  
  await gotoWithUsableFallback(
    cleanTarget,
    { waitUntil: 'domcontentloaded', timeout: 30000 },
    label + ' after goto fallback',
  );
}

async function tryClickGoogleResult(result, label, options = {}) {
  const expectedUrl = cleanUrl(result.url);
  const searchUrl = options.searchUrl || '';
  if (searchUrl) {
    const currentUrl = await safeGetUrl();
    if (!currentUrl.includes('/search')) {
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
      await wait(600 + Math.floor(Math.random() * 700));
    }
  }

  const targetHost = normalizeHost(result.host || '');
  console.log(`${label} searching SERP for organic link: ${expectedUrl} (Host: ${targetHost})`);

  // 1. Locate anchor candidates using page.evaluate to find exact DOM element and tag it
  const targetInfo = await page.evaluate((info) => {
    const normalize = (v) => String(v || '').toLowerCase().replace(/^www\./, '');
    const clean = (u) => {
      try {
        const p = new URL(u);
        p.search = '';
        p.hash = '';
        let h = p.href;
        if (h.endsWith('/') && h.length > p.origin.length + 1) h = h.slice(0, -1);
        return h.toLowerCase();
      } catch {
        return String(u || '').trim().toLowerCase().replace(/\/+$/, '');
      }
    };

    const targetClean = clean(info.expectedUrl);
    const targetHost = normalize(info.targetHost);

    const allAnchors = Array.from(document.querySelectorAll('a[href]'));
    for (let i = 0; i < allAnchors.length; i++) {
      const a = allAnchors[i];
      const href = a.getAttribute('href') || a.href || '';
      if (!href) continue;

      let isMatch = false;
      try {
        const parsed = new URL(href, window.location.origin);
        const host = normalize(parsed.hostname);
        const cl = clean(parsed.href);

        if (host.includes('google.') && (parsed.pathname === '/url' || parsed.pathname === '/search')) {
          const actual = parsed.searchParams.get('q') || parsed.searchParams.get('url') || parsed.searchParams.get('adurl') || '';
          if (actual) {
            const actualParsed = new URL(actual);
            const actualHost = normalize(actualParsed.hostname);
            if (actualHost === targetHost || actualHost.endsWith('.' + targetHost) || clean(actual) === targetClean) {
              isMatch = true;
            }
          }
        } else if (host === targetHost || host.endsWith('.' + targetHost) || cl === targetClean) {
          isMatch = true;
        }
      } catch {}

      if (isMatch) {
        a.setAttribute('data-target-click-id', 'target-match-' + i);
        const h3 = a.querySelector('h3') || a.closest('div.MjjYud, div.g, div.kvH3ev')?.querySelector('h3');
        if (h3) {
          h3.setAttribute('data-target-click-id', 'target-title-' + i);
        }
        return {
          found: true,
          anchorSelector: `a[data-target-click-id="target-match-${i}"]`,
          titleSelector: h3 ? `h3[data-target-click-id="target-title-${i}"]` : null,
          href,
        };
      }
    }
    return { found: false };
  }, { expectedUrl, targetHost }).catch(() => ({ found: false }));

  if (!targetInfo || !targetInfo.found) {
    console.log(`${label} Target anchor not found in DOM for: ${expectedUrl}`);
    if (options.allowFallback !== false) {
      await openUrlFallback(expectedUrl, label);
      return { clicked: false, openedBy: 'fallback' };
    }
    return { clicked: false, openedBy: 'none' };
  }

  // 2. Perform Natural Human Hover & Organic Click
  try {
    const clickTarget = targetInfo.titleSelector
      ? page.locator(targetInfo.titleSelector).first()
      : page.locator(targetInfo.anchorSelector).first();

    if ((await clickTarget.count().catch(() => 0)) > 0) {
      console.log(`${label} Scrolling result into view for natural Google click...`);
      await clickTarget.scrollIntoViewIfNeeded().catch(() => {});
      await wait(500 + Math.floor(Math.random() * 500));

      let clickedViaMouse = false;
      try {
        const box = await clickTarget.boundingBox().catch(() => null);
        if (box && box.width > 0 && box.height > 0) {
          const moveX = box.x + box.width * (0.25 + Math.random() * 0.5);
          const moveY = box.y + box.height * (0.3 + Math.random() * 0.4);
          await safeMouseMove(moveX, moveY, { steps: 10 + Math.floor(Math.random() * 12) });
          await wait(400 + Math.floor(Math.random() * 400)); // Natural hover to trigger Google hover script

          await page.mouse.down();
          await wait(60 + Math.floor(Math.random() * 80));
          await page.mouse.up();
          clickedViaMouse = true;
          console.log(`${label} Executed natural mouse click at (${Math.round(moveX)}, ${Math.round(moveY)})`);
        }
      } catch (mouseErr) {
        console.log(`${label} Mouse box warning:`, mouseErr.message || String(mouseErr));
      }

      if (!clickedViaMouse) {
        console.log(`${label} Triggering locator click with human delay...`);
        await clickTarget.click({ delay: 60 + Math.floor(Math.random() * 80) }).catch(() => {});
      }

      // 3. Monitor navigation & Handle potential new tab gracefully
      const startedAt = Date.now();
      while (Date.now() - startedAt < 14000) {
        await wait(600);

        // A. Check if current tab navigated away from Google to the target
        const currentUrl = await safeGetUrl();
        if (currentUrl && !currentUrl.includes('google.') && !currentUrl.includes('/search')) {
          if (isTargetHost(new URL(currentUrl).hostname, targetHost)) {
            console.log(`${label} Successfully navigated in current tab: ${currentUrl}`);
            await ensurePageUsable(label + ' after Google click');
            return { clicked: true, openedBy: 'click' };
          }
        }

        // B. Check if Google opened the result in a new tab (Never kill it!)
        if (page.browser && typeof page.browser.pages === 'function') {
          try {
            const tabs = await page.browser.pages().catch(() => []);
            if (Array.isArray(tabs) && tabs.length > 1) {
              for (const tab of tabs) {
                const tabUrl = String(tab.url || '');
                if (tabUrl && !tabUrl.includes('google.') && (tabUrl.includes(targetHost) || isTargetHost(new URL(tabUrl).hostname, targetHost))) {
                  console.log(`${label} Google opened result in a new tab: ${tabUrl}`);
                  const tabId = tab.targetId || tab.target_id || tab.id;
                  if (tabId && typeof page.browser.bringToFront === 'function') {
                    await page.browser.bringToFront(tabId).catch(() => {});
                  }
                  await wait(2000);
                  await ensurePageUsable(label + ' new tab after Google click');
                  return { clicked: true, openedBy: 'click_new_tab' };
                }
              }
            }
          } catch {}
        }
      }

      // 4. Retry once via standard evaluate click if still on Google
      console.log(`${label} Navigation not detected after 14s, attempting backup DOM click...`);
      await page.evaluate((selector) => {
        const el = document.querySelector(selector);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.click();
        }
      }, targetInfo.titleSelector || targetInfo.anchorSelector).catch(() => {});

      await wait(3500);
      const currAfterRetry = await safeGetUrl();
      if (currAfterRetry && !currAfterRetry.includes('google.') && !currAfterRetry.includes('/search')) {
        await ensurePageUsable(label + ' after backup DOM click');
        return { clicked: true, openedBy: 'click_retry' };
      }
    }
  } catch (err) {
    console.log(`${label} Click error:`, err.message || String(err));
  }

  // 5. Fallback only as final safety net
  if (options.allowFallback !== false) {
    console.log(`${label} Google organic click failed, falling back to direct URL: ${expectedUrl}`);
    await openUrlFallback(expectedUrl, label);
    return { clicked: false, openedBy: 'fallback' };
  }

  return { clicked: false, openedBy: 'none' };
}

async function getReadablePageState() {
  const currentUrl = await safeGetUrl();
  const currentTitle = await safeGetTitle();
  const bodyText = await page.locator('body').innerText().catch(() => '');
  let stillGoogle = false;
  try {
    stillGoogle = normalizeHost(new URL(currentUrl).hostname).includes('google.');
  } catch {}
  const readable = bodyText.trim().length > 250;
  return {
    currentUrl,
    currentTitle,
    readable,
    stillGoogle,
    bodyLength: bodyText.trim().length,
  };
}

async function inspectPageHealth() {
  const url = await safeGetUrl();
  const title = await safeGetTitle();
  const bodyText = await page.locator('body').innerText().catch(() => '');
  const dom = await page.evaluate(() => {
    const body = document.body;
    const root = document.documentElement;
    const bodyStyle = body ? getComputedStyle(body) : null;
    const rootStyle = root ? getComputedStyle(root) : null;
    const background = bodyStyle?.backgroundColor || rootStyle?.backgroundColor || '';
    const foreground = bodyStyle?.color || '';
    const visibleElements = Array.from(document.querySelectorAll('body *')).filter((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 1 && rect.height > 1 && style.visibility !== 'hidden' && style.display !== 'none';
    }).length;
    return {
      readyState: document.readyState,
      background,
      foreground,
      childCount: body ? body.children.length : 0,
      visibleElements,
      linkCount: document.querySelectorAll('a[href]').length,
      imageCount: document.querySelectorAll('img').length,
      formCount: document.querySelectorAll('input,button,select,textarea').length,
      scrollHeight: Math.max(body?.scrollHeight || 0, root?.scrollHeight || 0),
    };
  }).catch((error) => ({
    readyState: 'error',
    background: '',
    foreground: '',
    childCount: 0,
    visibleElements: 0,
    linkCount: 0,
    imageCount: 0,
    formCount: 0,
    scrollHeight: 0,
    error: error.message || String(error),
  }));

  const textLength = bodyText.trim().length;
  const blackBackground = /rgba?\(\s*0\s*,\s*0\s*,\s*0(?:\s*,\s*(?:1|0?\.\d+))?\s*\)/i.test(dom.background);
  const noUi =
    textLength < 80 &&
    dom.visibleElements < 12 &&
    dom.linkCount < 3 &&
    dom.imageCount < 2 &&
    dom.formCount < 2;
  let currentHost = '';
  try {
    currentHost = normalizeHost(new URL(url).hostname);
  } catch {
    currentHost = '';
  }
  const tooShortForSite =
    !currentHost.includes('google.') &&
    textLength < 120 &&
    dom.linkCount < 5 &&
    dom.scrollHeight < 900;

  return {
    ok: !(blackBackground && noUi) && !tooShortForSite && dom.readyState !== 'error',
    url,
    title,
    textLength,
    blackBackground,
    noUi,
    tooShortForSite,
    ...dom,
  };
}

async function ensurePageUsable(label, deadline) {
  const maxReloads = 2;
  for (let attempt = 0; attempt <= maxReloads; attempt++) {
    await wait(900 + Math.floor(Math.random() * 700));
    const health = await inspectPageHealth();
    if (health.ok) {
      if (attempt > 0) {
        console.log(label + ' recovered after reload: ' + JSON.stringify({
          attempt,
          url: health.url,
          title: health.title,
          textLength: health.textLength,
          visibleElements: health.visibleElements,
          linkCount: health.linkCount,
          imageCount: health.imageCount,
        }));
      }
      return health;
    }

    console.log(label + ' page not usable, reload ' + (attempt + 1) + ': ' + JSON.stringify({
      url: health.url,
      title: health.title,
      textLength: health.textLength,
      background: health.background,
      blackBackground: health.blackBackground,
      visibleElements: health.visibleElements,
      linkCount: health.linkCount,
      imageCount: health.imageCount,
      scrollHeight: health.scrollHeight,
    }));

    if (attempt >= maxReloads || (deadline && remainingMs(deadline) <= 8000)) {
      return health;
    }

    await page.reload({
      waitUntil: 'domcontentloaded',
      timeout: Math.min(30000, deadline ? remainingMs(deadline) : 30000),
    }).catch((error) => {
      console.log(label + ' reload failed:', error.message || String(error));
    });
  }
}

async function gotoWithUsableFallback(url, options = {}, label = '[goto]', deadline) {
  const timeout = options.timeout || (deadline ? Math.min(35000, remainingMs(deadline)) : 35000);
  try {
    await page.goto(url, {
      waitUntil: options.waitUntil || 'domcontentloaded',
      timeout,
    });
  } catch (error) {
    const message = error.message || String(error);
    console.log(label + ' navigation failed (attempt 1): ' + message);

    // Attempt 2: Fallback with 'commit' (fastest navigation, ignores slow asset scripts)
    try {
      console.log(label + ' retrying with waitUntil commit...');
      await page.goto(url, {
        waitUntil: 'commit',
        timeout: 25000,
      });
      await waitWithinBudget(3000, deadline);
    } catch (err2) {
      console.log(label + ' navigation commit failed, attempting in-page location redirect: ' + (err2.message || String(err2)));
      // Attempt 3: In-page location change
      try {
        await page.evaluate((target) => {
          window.location.href = target;
        }, url).catch(() => {});
        await waitWithinBudget(4000, deadline);
      } catch {}
    }

    const health = await ensurePageUsable(label + ' after navigation error', deadline);
    const currentUrl = await safeGetUrl();
    if (!health || !health.ok) {
      console.log(label + ' page health check finished with warnings, proceeding safely.');
    }
  }

  return ensurePageUsable(label, deadline);
}

async function openRandomReadableNewsResult(topResults, config) {
  const candidates = topResults
    .filter((result) => !isTargetHost(result.host, config.targetDomain))
    .filter((result) => /^https?:\/\//i.test(result.url))
    .slice(0, 6);

  const shuffledCandidates = shuffleArray(candidates);
  const attempts = [];
  const googleSearchUrl = await safeGetUrl();
  console.log('[news] top 6 candidates: ' + JSON.stringify(candidates.map((result) => ({
    position: result.position,
    host: result.host,
    title: result.title,
    url: cleanUrl(result.url),
  }))));

  for (const result of shuffledCandidates) {
    const url = cleanUrl(result.url);
    attempts.push({
      title: result.title,
      host: result.host,
      url,
    });

    try {
      await tryClickGoogleResult(result, '[news]', {
        searchUrl: googleSearchUrl,
        allowFallback: true,
      });
      await wait(1200 + Math.floor(Math.random() * 1400));

      const pageState = await getReadablePageState();

      if (!pageState.stillGoogle && pageState.readable) {
        return {
          result,
          attempts,
          currentUrl: pageState.currentUrl,
          currentTitle: pageState.currentTitle,
        };
      }

      attempts[attempts.length - 1].skippedReason =
        'Opened page was not readable or still on Google: ' + JSON.stringify(pageState);
    } catch (error) {
      attempts[attempts.length - 1].skippedReason = error.message || String(error);
      console.log('[news] candidate failed:', error.message || String(error));
    }
  }

  return {
    result: null,
    attempts,
    currentUrl: await safeGetUrl(),
    currentTitle: await safeGetTitle(),
  };
}

function fallbackNewsCandidates(keyword) {
  const normalized = String(keyword || '').toLowerCase();
  const all = [
    {
      title: 'VnExpress',
      host: 'vnexpress.net',
      url: 'https://vnexpress.net/',
    },
    {
      title: 'VietnamNet',
      host: 'vietnamnet.vn',
      url: 'https://vietnamnet.vn/',
    },
    {
      title: 'Tuổi Trẻ Online',
      host: 'tuoitre.vn',
      url: 'https://tuoitre.vn/',
    },
    {
      title: 'Dân Trí',
      host: 'dantri.com.vn',
      url: 'https://dantri.com.vn/',
    },
    {
      title: 'Thanh Niên',
      host: 'thanhnien.vn',
      url: 'https://thanhnien.vn/',
    },
    {
      title: 'Người Lao Động',
      host: 'nld.com.vn',
      url: 'https://nld.com.vn/',
    },
    {
      title: 'CafeF',
      host: 'cafef.vn',
      url: 'https://cafef.vn/',
    },
    {
      title: 'Báo Mới',
      host: 'baomoi.com',
      url: 'https://baomoi.com/',
    },
  ];

  if (normalized.includes('kinh') || normalized.includes('tài chính') || normalized.includes('chứng khoán')) {
    return shuffleArray([
      all.find((item) => item.host === 'cafef.vn'),
      all.find((item) => item.host === 'vietnamnet.vn'),
      all.find((item) => item.host === 'vnexpress.net'),
      all.find((item) => item.host === 'tuoitre.vn'),
    ].filter(Boolean));
  }

  return shuffleArray(all);
}

async function forceOpenFallbackNews(keyword, existingAttempts) {
  const attempts = existingAttempts.slice();
  const candidates = fallbackNewsCandidates(keyword).slice(0, 4);
  for (const result of candidates) {
    const url = cleanUrl(result.url);
    attempts.push({
      title: result.title,
      host: result.host,
      url,
      fallback: true,
    });

    try {
      await openUrlFallback(url, '[news]');
      await wait(1500 + Math.floor(Math.random() * 1300));
      const pageState = await getReadablePageState();
      if (!pageState.stillGoogle && pageState.readable) {
        return {
          result,
          attempts,
          currentUrl: pageState.currentUrl,
          currentTitle: pageState.currentTitle,
        };
      }
      attempts[attempts.length - 1].skippedReason =
        'Fallback page was not readable: ' + JSON.stringify(pageState);
    } catch (error) {
      attempts[attempts.length - 1].skippedReason = error.message || String(error);
      console.log('[news] fallback failed:', error.message || String(error));
    }
  }

  return {
    result: null,
    attempts,
    currentUrl: await safeGetUrl(),
    currentTitle: await safeGetTitle(),
  };
}

async function warmupNewsRead(config) {
  console.log('[news] start ' + new Date().toISOString());
  const keyword = await getNewsKeyword(config);
  reportStep('news_start', keyword);
  const startedAt = Date.now();
  try {
    await searchGoogle(keyword, {
      label: '[news] after search',
      afterResultsMinSeconds: 2,
      afterResultsMaxSeconds: 5,
      scanOptions: {
        downSteps: 1,
        middleWaitMs: 700,
        upSteps: 0,
      },
    });
    const topResults = await extractGoogleResults();
    let openResult = await openRandomReadableNewsResult(topResults, config);
    if (!openResult.result) {
      console.log('[news] google candidates failed, forcing fallback news open');
      openResult = await forceOpenFallbackNews(keyword, openResult.attempts);
    }
    const newsResult = openResult.result;

    if (!newsResult) {
      return {
        keyword,
        skipped: true,
        reason: 'No readable news URL could be opened even after fallback',
        topResults,
        openAttempts: openResult.attempts,
      };
    }

    reportStep('news_opened', { host: newsResult.host, title: newsResult.title, url: newsResult.url });

    const maxNewsDeadline = Date.now() + Math.min(220000, Math.max(90000, Number(config.newsReadMaxSeconds || 180) * 1000));
    const readStats = await readPageWithinBudget(
      config.newsReadMinSeconds,
      config.newsReadMaxSeconds,
      maxNewsDeadline,
      'news',
    );

    reportStep('news_done', { host: newsResult?.host, elapsed: Math.floor((Date.now() - startedAt) / 1000) });

    return {
      keyword,
      skipped: false,
      selectedResult: newsResult,
      topResults,
      openAttempts: openResult.attempts,
      readStats,
      elapsedMs: Date.now() - startedAt,
      finalUrl: await safeGetUrl(),
      title: await safeGetTitle(),
    };
  } catch (error) {
    console.log('[news] skipped by error:', error.message || String(error));
    return {
      keyword,
      skipped: true,
      reason: error.message || String(error),
      elapsedMs: Date.now() - startedAt,
      finalUrl: await safeGetUrl(),
      title: await safeGetTitle(),
    };
  }
}

// =========================================================================
// ADAPTIVE DOM ENGINE v2 (4-Layer Self-Healing Architecture)
// L1: Semantic/ARIA/WC -> L2: Intent Regex + Geometry Proximity ->
// L3: Structural/SVG Auto-Reveal -> L4: Variant/State Self-Healing
// Tự thích ứng khi 2 web Derma & Pharma đổi giao diện/theme/HTML bất cứ lúc nào
// =========================================================================

async function maybeAddToCart(deadline) {
  if (remainingMs(deadline) <= 15000) return false;
  try {
    const clickedInfo = await page.evaluate(() => {
      const isInChrome = (el) => Boolean(el.closest('header, nav, footer, .header-wrapper, .nav-top-link, .site-header, .site-footer'));
      const isOnProductPage = /\/(san-pham|product)\//i.test(window.location.pathname);

      // Layer 4: Variable-product self-healing (select first available variation if ATC is disabled)
      let variantHealed = false;
      const cartForm = document.querySelector('form.cart, form[action*="cart"], form.variations_form');
      if (cartForm) {
        const selects = Array.from(cartForm.querySelectorAll('select'));
        for (const sel of selects) {
          if (!sel.value) {
            const validOpt = Array.from(sel.options).find((o) => o.value && !o.disabled);
            if (validOpt) {
              sel.value = validOpt.value;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
              variantHealed = true;
            }
          }
        }
        const swatches = Array.from(cartForm.querySelectorAll('.swatch:not(.disabled):not(.selected), [data-value]:not(.disabled):not(.active)'));
        if (swatches.length > 0 && !cartForm.querySelector('.swatch.selected, [data-value].active')) {
          try { swatches[0].click(); variantHealed = true; } catch {}
        }
      }

      const candidates = Array.from(document.querySelectorAll('form[action*="cart"] button, form.cart button, button, a, input[type="submit"], div[role="button"]'));
      let best = null;
      let bestScore = 0;

      for (const el of candidates) {
        if (isInChrome(el)) continue;
        const href = (el.getAttribute('href') || '').toLowerCase();
        if (href.includes('/gio-hang') || href.includes('/cart') || href.includes('checkout') || href.includes('thanh-toan')) continue;

        const rect = el.getBoundingClientRect();
        if (rect.width < 24 || rect.height < 18) continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;

        const txt = (el.innerText || el.textContent || el.value || el.getAttribute('aria-label') || '').trim().toLowerCase();
        const cls = (el.className && typeof el.className === 'string' ? el.className : '').toLowerCase();
        const isDisabled = el.disabled || cls.includes('disabled') || /hết hàng|tạm hết|sold out|out of stock/i.test(txt);
        if (isDisabled) continue;

        let score = 0;
        let layer = 'L2-intent';

        // Layer 1: Semantic / WooCommerce / Custom Pharma-Derma classes & attributes (synced 2026-12-24 UI)
        const isCardQuickBuy = cls.includes('khp-card-buy') || cls.includes('khd-product-btn');
        if (cls.includes('single_add_to_cart_button') || el.getAttribute('name') === 'add-to-cart' || cls.includes('buy_now_button') || cls.includes('khd-mobile-purchase-button') || cls.includes('khp-lc-sticky-buy') || cls.includes('khp-fbt-btn-buy') || cls.includes('khd-buy')) {
          score += 60;
          layer = 'L1-semantic';
        } else if (isCardQuickBuy) {
          score += isOnProductPage ? 10 : 50;
          layer = 'L1-semantic';
        } else if (cls.includes('add_to_cart_button') || cls.includes('add-to-cart') || el.hasAttribute('data-product_id')) {
          score += 42;
          layer = 'L1-semantic';
        }
        if (el.closest('form.cart, form[action*="cart"], .custom-button-cart, .product-info, .summary, .khp-product-buy, .khd-mobile-purchase-bar, .khp-lc-sticky-bar, [itemtype*="Product"]')) {
          score += 25;
        }
        // Prefer primary single-product add-to-cart over routine bundle form when both exist
        if (el.closest('form.khd-routine-form')) {
          score -= 20;
        }

        // Layer 2: Intent regex + Commercial Geometry Proximity (near price or quantity box)
        if (/thêm vào giỏ|thêm giỏ hàng|đặt mua ngay|mua ngay|chọn mua|add to cart|buy now/i.test(txt)) {
          score += 45;
        } else if (/giỏ hàng|đặt hàng|mua hàng/i.test(txt) && txt.length < 32) {
          score += 22;
        }

        const parentCard = el.closest('section, form, article, .summary, .product-info, div');
        if (parentCard) {
          const nearText = (parentCard.textContent || '').slice(0, 600);
          if (/(?:₫|đ\b|vnd)/i.test(nearText) || parentCard.querySelector('input[type="number"], .quantity')) {
            score += 18;
            if (layer === 'L2-intent') layer = 'L2-intent+geometry';
          }
        }

        // Negative penalty: when on a product page, never click related/cross-sell cards at bottom (#khp-derma-xcell, .khd-products-grid, .related)
        if (isOnProductPage && (isCardQuickBuy || el.closest('.related, .upsells, .cross-sells, .khp-related, .khp-related-tabs, #khp-derma-xcell, .khd-related, .khd-products-grid, #kh-cart-drawer'))) {
          score -= 70;
        }

        if (score >= 45 && score > bestScore) {
          bestScore = score;
          best = { el, txt: txt.slice(0, 40), score, layer: variantHealed ? 'L4-variant-healed+' + layer : layer };
        }
      }

      if (best) {
        best.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        best.el.click();
        return { clicked: true, label: best.txt, score: best.score, layer: best.layer };
      }
      return { clicked: false };
    });

    if (clickedInfo && clickedInfo.clicked) {
      console.log(`[adaptive-dom-v2] SEO Conversion: clicked Add to Cart ("${clickedInfo.label}", score=${clickedInfo.score}, layer=${clickedInfo.layer})`);
      await waitWithinBudget(3000 + Math.floor(Math.random() * 2000), deadline);
      // Cleanly dismiss new slide-out Cart Drawer (#kh-cart-drawer) on Derma & Pharma so subsequent tabs/reviews/breadcrumbs stay clickable
      await page.evaluate(() => {
        const drawer = document.querySelector('#kh-cart-drawer');
        if (drawer && drawer.getAttribute('aria-hidden') !== 'true') {
          const closeBtn = drawer.querySelector('#kh-cd-close, .kh-cd-close, button[aria-label*="Đóng" i]');
          if (closeBtn) { try { closeBtn.click(); } catch {} }
        }
      }).catch(() => {});
      await waitWithinBudget(1200 + Math.floor(Math.random() * 1000), deadline);
      return true;
    }
  } catch (e) {
    console.log('[adaptive-dom-v2] add to cart click failed:', e.message || String(e));
  }
  return false;
}

async function maybeContactConsultation(deadline) {
  if (remainingMs(deadline) <= 15000) return null;
  try {
    // Adaptive DOM v3: L1 semantic hrefs/docks -> L2 intent scorer -> L3 auto-reveal collapsed contact drawers (<details> on Pharma / .khd-oppo-handle on Derma)
    const found = await page.evaluate(() => {
      const semanticSel = [
        '.khp-lc-sticky-zalo',
        '.khp-lc-mob-zalo-btn',
        '.khp-lc-consult-inline a',
        '.khp-lc-shortcut',
        '.khp-button--secondary[href*="zalo.me"]',
        '.nut-zalo',
        '.nut-goi',
        '.nut-messeger',
        '.khd-oppo-action',
        '.khd-quick-link-item',
        '.khd-design-consult',
        '.khd-discovery-consult',
        'a[href*="zalo.me"]',
        'a[href*="tel:"]',
        'a[href*="m.me"]',
        'a[href*="messenger.com"]',
        '.btn-zalo',
        '.floating-zalo',
        '.hotline-phone',
        'a.phone-btn',
      ].join(', ');

      let best = null;
      let bestScore = 0;

      const scoreEl = (el, baseScore, layer) => {
        if (el.closest('#kh-cart-drawer, [aria-hidden="true"], [inert]')) return;
        const r = el.getBoundingClientRect();
        if (r.width < 14 || r.height < 14) return;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0' || st.pointerEvents === 'none') return;
        const href = (el.getAttribute('href') || '').trim();
        const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
        let sc = baseScore;
        if (/zalo/i.test(href + ' ' + txt)) sc += 30;
        else if (/tel:|hotline|gọi ngay|gọi điện|gọi dược sĩ/i.test(href + ' ' + txt)) sc += 20;
        else if (/m\.me|messenger|tư vấn|dược sĩ|chat/i.test(href + ' ' + txt)) sc += 15;
        if (st.position === 'fixed' || st.position === 'sticky' || el.closest('.khp-lc-sticky-bar.is-visible, .khd-oppo-sidebar')) sc += 12;
        if (sc > bestScore) {
          bestScore = sc;
          best = { el, href, txt: txt.slice(0, 40), layer };
        }
      };

      for (const el of Array.from(document.querySelectorAll(semanticSel))) scoreEl(el, 50, 'L1-semantic');

      // Layer 3 Auto-Reveal: expand Pharma's collapsed <details> contact menu or Derma's .khd-oppo-handle dock if no direct CTA was visible
      if (!best) {
        const contactDetails = Array.from(document.querySelectorAll('aside details, details')).find((d) =>
          !d.open && Boolean(d.querySelector('a[href*="zalo.me"], a[href*="tel:"], nav[aria-label*="liên hệ" i]')),
        );
        if (contactDetails) {
          contactDetails.open = true;
          for (const el of Array.from(contactDetails.querySelectorAll('a[href*="zalo.me"], a[href*="tel:"], a[href*="m.me"]'))) {
            scoreEl(el, 48, 'L3-reveal-details');
          }
        }
      }
      if (!best) {
        const oppoHandle = document.querySelector('.khd-oppo-handle');
        if (oppoHandle && oppoHandle.getBoundingClientRect().width >= 14) {
          try { oppoHandle.click(); } catch {}
          for (const el of Array.from(document.querySelectorAll('.khd-oppo-action'))) {
            const r = el.getBoundingClientRect();
            if (r.width >= 14 && r.height >= 14) {
              best = {
                el,
                href: (el.getAttribute('href') || '').trim(),
                txt: (el.innerText || el.getAttribute('aria-label') || 'Tư vấn AI').trim().slice(0, 40),
                layer: 'L3-reveal-oppo',
              };
              break;
            }
          }
        }
      }

      if (!best) {
        const allBtns = Array.from(document.querySelectorAll('a, button, div[role="button"]'));
        for (const el of allBtns) {
          const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
          if (txt.length >= 2 && txt.length <= 45 && /zalo|tư vấn|liên hệ dược sĩ|chat ngay|gọi ngay|hotline/i.test(txt)) {
            scoreEl(el, 35, 'L2-intent');
          }
        }
      }

      if (!best) return null;
      best.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const guard = (ev) => { ev.preventDefault(); };
      best.el.addEventListener('click', guard, { once: true });
      best.el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      const type = /zalo/i.test(best.href + ' ' + best.txt) ? 'Zalo' : (/tel:|hotline|gọi/i.test(best.href + ' ' + best.txt) ? 'Hotline' : 'Tư vấn');
      return { contacted: true, type, url: best.href || best.txt, layer: best.layer };
    }).catch(() => null);

    if (found && found.contacted) {
      console.log(`[adaptive-dom-v2] Lead Conversion (${found.layer}): ${found.type} (${found.url})`);
      await wait(1500 + Math.floor(Math.random() * 1500));
      return found;
    }
  } catch (err) {
    console.log('[adaptive-dom-v2] contact consultation warning:', err.message || String(err));
  }
  return null;
}

async function simulateProductTabInteractions(deadline) {
  if (remainingMs(deadline) <= 15000) return { tabsExpanded: false, reviewsEngaged: false };
  let expanded = false;
  let reviewsEngaged = false;
  try {
    console.log('[adaptive-dom] simulating product tab & review reading (semantic + intent fallback)...');

    // Layer 1 + 2: Find visible tabs / accordions / "Xem thêm" triggers outside header/footer
    const clickedTabs = await page.evaluate(() => {
      const isInChrome = (el) => Boolean(el.closest('header, nav, footer, .site-header, .site-footer'));
      const selectors = [
        '#tab-title-description a',
        'li.description_tab a',
        'a[href*="#tab-description"]',
        '.khd-product-facts-usage summary',
        '.khd-product-facts-more',
        '#tab-title-additional_information a',
        'li.additional_information_tab a',
        'a[href*="#tab-additional"]',
        '.khp-product-proof--detail .khp-product-proof-rating',
        '#tab-title-reviews a',
        'li.reviews_tab a',
        'a[href*="#tab-reviews"]',
        'a[href*="#reviews"]:not(.khp-product-proof-rating)',
        '.khp-related-tabs [role="tab"]',
        '[role="tab"]',
        'main summary',
      ];

      const matched = [];
      const seen = new Set();

      const addCandidate = (el, kind) => {
        if (!el || seen.has(el) || isInChrome(el)) return;
        // Never click star/rating links inside related product cards (they navigate to a different product!)
        if (!el.closest('.khp-related-tabs') && el.closest('.related, .upsells, .products, .product-small, #khp-derma-xcell, .khd-products-grid')) return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 16 || rect.height < 12) return;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        seen.add(el);
        matched.push({ el, kind, txt: (el.innerText || el.textContent || '').trim().slice(0, 40) });
      };

      for (const sel of selectors) {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const t = (el.innerText || el.textContent || '').toLowerCase();
          const kind = /đánh giá|review|nhận xét|bình luận/i.test(t) || sel.includes('review') ? 'review' : 'info';
          addCandidate(el, kind);
        }
      }

      // Layer 2 fallback: theme-independent Vietnamese intent regex on buttons/links
      if (matched.length === 0) {
        for (const el of Array.from(document.querySelectorAll('button, a, div[role="button"]'))) {
          const t = (el.innerText || el.textContent || '').trim();
          if (t.length < 3 || t.length > 45) continue;
          if (/^(mô tả|thành phần|công dụng|hướng dẫn sử dụng|thông tin bổ sung|xem thêm|chi tiết sản phẩm)/i.test(t)) {
            addCandidate(el, 'info');
          } else if (/^(đánh giá|nhận xét|bình luận|reviews)/i.test(t)) {
            addCandidate(el, 'review');
          }
        }
      }

      const clicked = [];
      for (const item of matched.slice(0, 3)) {
        try {
          item.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          item.el.click();
          clicked.push({ kind: item.kind, txt: item.txt });
        } catch {}
      }
      return clicked;
    }).catch(() => []);

    if (clickedTabs.length > 0) {
      expanded = true;
      if (clickedTabs.some((c) => c.kind === 'review')) reviewsEngaged = true;
      console.log('[adaptive-dom] Interacted with product tabs/sections:', JSON.stringify(clickedTabs));
      await waitWithinBudget(3000 + Math.floor(Math.random() * 3000), deadline);
      await safeMouseWheel(0, 220 + Math.floor(Math.random() * 260));
    }

    // Deep Review & Social Proof Engagement: scroll to review section & interact with filters (5 sao / Tất cả / Hữu ích)
    if (remainingMs(deadline) > 12000) {
      const reviewAction = await page.evaluate(() => {
        const reviewSec = document.querySelector('#reviews, [data-khp-reviews], .khp-review-shop, .shopee-rating-overview, .woocommerce-Reviews, #comments');
        if (!reviewSec) return { found: false };
        reviewSec.scrollIntoView({ behavior: 'smooth', block: 'start' });

        // Click review filter button/pill on BOTH Pharma ([data-khp-review-filter]) and Derma (.shopee-rating-overview__filter)
        const filterBtn =
          document.querySelector('[data-khp-review-filter="5"], [data-khp-review-filter="all"]') ||
          Array.from(document.querySelectorAll('.shopee-rating-overview__filter')).find((el) => /5 sao/i.test(el.textContent || '')) ||
          Array.from(reviewSec.querySelectorAll('button, a, div[role="button"]')).find((b) => {
            const t = (b.innerText || b.textContent || '').trim().toLowerCase();
            const r = b.getBoundingClientRect();
            return r.width > 16 && r.height > 12 && (/5 sao|tất cả|hữu ích|helpful/i.test(t));
          });
        if (filterBtn) {
          try { filterBtn.click(); } catch {}
          return { found: true, filterClicked: (filterBtn.textContent || '').trim().slice(0, 30) };
        }
        return { found: true, filterClicked: null };
      }).catch(() => ({ found: false }));

      if (reviewAction && reviewAction.found) {
        reviewsEngaged = true;
        console.log('[social-proof] Engaged with Reviews section:', JSON.stringify(reviewAction));
        await waitWithinBudget(4500 + Math.floor(Math.random() * 4500), deadline);
        await safeMouseWheel(0, 180 + Math.floor(Math.random() * 220));
      }
    }
  } catch (err) {
    console.log('[adaptive-dom] tab/review simulation warning:', err.message || String(err));
  }
  return { tabsExpanded: expanded, reviewsEngaged };
}

async function maybeCopyHotlineNumber(deadline) {
  if (remainingMs(deadline) <= 15000) return false;
  if (Math.random() > 0.35) return false;

  try {
    const copiedInfo = await page.evaluate(() => {
      // Adaptive Layer 1: semantic tel: link
      let hotlineEl = document.querySelector('a[href^="tel:"]');
      // Adaptive Layer 2: dynamic Vietnamese phone regex (works even if hotline number changes)
      if (!hotlineEl) {
        const vnPhoneRe = /(?:0|\+84)[\s.\-]*[35789](?:[\s.\-]*\d){8}/;
        const allEls = Array.from(document.querySelectorAll('a, span, p, b, strong, em'));
        hotlineEl = allEls.find((el) => {
          const text = (el.innerText || el.textContent || '').trim();
          return text.length <= 40 && vnPhoneRe.test(text);
        });
      }

      if (hotlineEl) {
        const range = document.createRange();
        range.selectNodeContents(hotlineEl);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        try {
          document.execCommand('copy');
        } catch {}
        const rawText = (hotlineEl.innerText || hotlineEl.textContent || hotlineEl.getAttribute('href') || '').trim();
        return { ok: true, text: rawText.replace(/^tel:/i, '') };
      }
      return { ok: false };
    });

    if (copiedInfo && copiedInfo.ok) {
      const hotlineDisplay = copiedInfo.text || 'Hotline tư vấn';
      console.log(`[micro-conversion] Real buyer action: Selected and copied Hotline (${hotlineDisplay}) to clipboard!`);
      reportStep('micro_conversion_hotline', `Đã sao chép Hotline/Zalo: ${hotlineDisplay}`);
      await wait(1500 + Math.floor(Math.random() * 1500));
      return true;
    }
  } catch (err) {
    console.log('[micro-conversion] Hotline copy warning:', err.message || String(err));
  }
  return false;
}

async function maybeClickBreadcrumbs(deadline) {
  if (remainingMs(deadline) <= 20000) return false;
  if (Math.random() > 0.45) return false;

  try {
    // Adaptive DOM v2: L1 semantic ARIA/Schema -> L2 structural "Trang chủ > ..." trail detector -> L3 product meta category link
    const picked = await page.evaluate(() => {
      const semanticLinks = Array.from(document.querySelectorAll(
        'nav[aria-label*="breadcrumb" i] a, [itemtype*="BreadcrumbList"] a, nav.woocommerce-breadcrumb a, .rank-math-breadcrumb a, .product-breadcrumb-container a, .breadcrumb a, .breadcrumbs a, .yoast-breadcrumbs a'
      )).filter((a) => {
        const r = a.getBoundingClientRect();
        const href = (a.getAttribute('href') || '').trim();
        return r.width > 8 && r.height > 8 && href && !href.endsWith('#') && !/^\/?$/.test(new URL(a.href).pathname);
      });

      let chosen = null;
      let layer = 'L1-semantic';
      if (semanticLinks.length > 0) {
        chosen = semanticLinks[semanticLinks.length - 1];
      }

      // Layer 2: Structural upper-fold breadcrumb trail starting with "Trang chủ" / "Home"
      if (!chosen) {
        const containers = Array.from(document.querySelectorAll('nav, ol, ul, div, p')).filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.top < 40 || r.top > 450 || r.height > 90) return false;
          const txt = (el.textContent || '').trim();
          return /^(?:trang chủ|home)\s*[>/»›|]/i.test(txt);
        });
        for (const c of containers) {
          const links = Array.from(c.querySelectorAll('a[href]')).filter((a) => !/^\/?$/.test(new URL(a.href).pathname));
          if (links.length > 0) {
            chosen = links[links.length - 1];
            layer = 'L2-structural-trail';
            break;
          }
        }
      }

      // Layer 3: Product facts / meta category link inside main content (covers Pharma's new .khp-product-facts dl category link)
      if (!chosen) {
        const curHost = window.location.hostname.replace(/^www\./, '');
        const metaLinks = Array.from(document.querySelectorAll(
          '.khp-product-facts a[href*="/danh-muc-san-pham/"], .khd-product-facts a[href*="/danh-muc-san-pham/"], main a[href*="/danh-muc-san-pham/"], main a[href*="/product-category/"], .posted_in a'
        )).filter((a) => {
          if (a.closest('#khp-derma-xcell, header, nav.header-nav, footer')) return false;
          try {
            const h = new URL(a.href).hostname.replace(/^www\./, '');
            if (h !== curHost && !h.endsWith('.' + curHost)) return false;
          } catch { return false; }
          return a.getBoundingClientRect().width > 8 && a.getBoundingClientRect().height > 8;
        });
        if (metaLinks.length > 0) {
          chosen = metaLinks[0];
          layer = metaLinks[0].closest('.khp-product-facts, .khd-product-facts') ? 'L2-product-facts-category' : 'L3-meta-category';
        }
      }

      if (!chosen) return null;
      chosen.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const txt = (chosen.innerText || chosen.textContent || '').trim();
      const href = chosen.href;
      chosen.click();
      return { txt, href, layer };
    }).catch(() => null);

    if (picked) {
      console.log(`[adaptive-dom-v2] Breadcrumb (${picked.layer}): "${picked.txt}" (${picked.href})`);
      reportStep('micro_conversion_breadcrumb', `Duyệt Breadcrumb danh mục: "${picked.txt}"`);
      await waitWithinBudget(3000 + Math.floor(Math.random() * 2500), deadline);
      await safeMouseWheel(0, 300 + Math.floor(Math.random() * 300));
      return true;
    }
  } catch (err) {
    console.log('[adaptive-dom-v2] Breadcrumb click warning:', err.message || String(err));
  }
  return false;
}

async function maybeSimulateBookmark(deadline) {
  // Disabled Ctrl+D native browser bookmark popup: Chrome bookmark bubble steals focus & hangs CDP in multi-thread runs,
  // and neither Google Search nor GA4 can detect local Ctrl+D bookmarks.
  return false;
}

async function maybeSimulateInternalSearch(targetDomain, deadline, config) {
  if (Math.random() > 0.45 || remainingMs(deadline) <= 30000) return false;

  const isPharma = String(targetDomain || '').includes('pharma');
  let query = '';
  if (isPharma) {
    // Dynamically pick a real short product term from live keypharma.txt (no stale hardcoded terms)
    const pharmaList = await getTargetProductKeywords(config?.pharmaKeywordFilePath || DEFAULTS.pharmaKeywordFilePath);
    if (pharmaList.length > 0) {
      const raw = pharmaList[Math.floor(Math.random() * Math.min(pharmaList.length, 60))];
      query = raw.replace(/khải hoàn pharma|chính hãng/gi, '').trim().split(/\s+/).slice(0, 3).join(' ');
    }
    if (!query || query.length < 3) {
      const fallbackPharma = ['deriva', 'nizoral', 'selsun', 'kormesic', 'imiquad', 'acuroff', 'skinlite', 'ketofast'];
      query = fallbackPharma[Math.floor(Math.random() * fallbackPharma.length)];
    }
  } else {
    const dermaKeywords = ['mụn viêm', 'phục hồi da', 'tretinoin', 'kem chống nắng', 'serum', 'treamax', 'niacinamide'];
    query = dermaKeywords[Math.floor(Math.random() * dermaKeywords.length)];
  }

  try {
    console.log(`[adaptive-dom] simulating internal search for: "${query}"`);
    const searchInputSel = 'input[type="search"], input.search-field, input[name="s"], input[placeholder*="tìm" i]';
    let searchInput = page.locator(searchInputSel).first();

    // Adaptive Layer 3: Auto-Reveal hidden search box on Mobile/Desktop (text/aria OR SVG magnifying glass inside header!)
    if (!(await isVisibleSafe(searchInput))) {
      const revealed = await page.evaluate(() => {
        const triggers = Array.from(document.querySelectorAll(
          'button[aria-label*="tìm" i], a[aria-label*="tìm" i], button[aria-label*="search" i], a[aria-label*="search" i], .header-search-button, .search-icon, .icon-search, [data-open*="search"], .khp-search-toggle, .khd-search-toggle'
        ));
        for (const t of triggers) {
          const r = t.getBoundingClientRect();
          if (r.width > 8 && r.height > 8) {
            t.click();
            return 'L3-attr-trigger';
          }
        }
        // Theme-independent SVG magnifying glass detector in header
        const headerBtns = Array.from(document.querySelectorAll('header button, header a, nav button, nav a'));
        for (const b of headerBtns) {
          const r = b.getBoundingClientRect();
          if (r.width < 12 || r.width > 72 || r.height < 12 || r.height > 72) continue;
          const svg = b.querySelector('svg');
          if (svg && svg.querySelector('circle') && svg.querySelector('line, path')) {
            b.click();
            return 'L3-svg-magnifier';
          }
        }
        return false;
      }).catch(() => false);
      if (revealed) {
        console.log(`[adaptive-dom-v2] Revealed search input via ${revealed}`);
        await wait(700);
        searchInput = page.locator(searchInputSel + ', header input[type="text"]:visible, [role="dialog"] input[type="text"]:visible').first();
      }
    }

    if (await isVisibleSafe(searchInput)) {
      await searchInput.scrollIntoViewIfNeeded().catch(() => {});
      await wait(400);
      await searchInput.click().catch(() => {});
      await wait(300);
      await searchInput.fill(query).catch(async () => {
        await page.evaluate(({ sel, val }) => {
          const el = document.querySelector(sel);
          if (el) {
            el.focus();
            el.value = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, { sel: searchInputSel, val: query });
      });
      await wait(700);
      await searchInput.press('Enter').catch(async () => {
        await page.keyboard.press('Enter').catch(() => {});
      });
      await waitWithinBudget(4000 + Math.floor(Math.random() * 3000), deadline);
      await safeMouseWheel(0, 400 + Math.floor(Math.random() * 300));
      return true;
    }
  } catch (err) {
    console.log('[adaptive-dom] internal search simulation warning:', err.message || String(err));
  }
  return false;
}

async function auditTargetSite(config, startUrl, plannedTargetUrl = null) {
  console.log('[step4] audit target site ' + new Date().toISOString());
  await closeOtherTabsAndBringToFront();
  reportStep('audit_start');
  const startedAt = Date.now();
  const minDurationMs = Math.max(120, Number(config.siteQaMinSeconds || 240)) * 1000;
  const maxDurationLimitMs = Math.max(minDurationMs, Math.min(600, Number(config.siteQaMaxSeconds || 420)) * 1000);
  const targetDurationMs = minDurationMs + Math.floor(Math.random() * (maxDurationLimitMs - minDurationMs + 1));
  const deadline = startedAt + targetDurationMs;
  const visitedPages = [];
  const visitedSet = new Set();
  let addedToCart = false;

  let validStartUrl = cleanUrl(startUrl || config.targetBaseUrl);
  try {
    const parsed = new URL(validStartUrl);
    if (!isTargetHost(parsed.hostname, config.targetDomain) || parsed.hostname.includes('google.')) {
      console.log('[audit] startUrl was invalid/Google (' + validStartUrl + '), resetting to base target: ' + config.targetBaseUrl);
      validStartUrl = cleanUrl(config.targetBaseUrl);
    }
  } catch {
    validStartUrl = cleanUrl(config.targetBaseUrl);
  }

  try {
    visitedSet.add(validStartUrl);
    await gotoWithUsableFallback(
      validStartUrl,
      {
        waitUntil: 'domcontentloaded',
        timeout: Math.min(45000, remainingMs(deadline)),
      },
      '[audit] first product page',
      deadline,
    );
  } catch (error) {
    console.log('Start URL failed, fallback to target base URL:', error.message || String(error));
    const fallbackUrl = cleanUrl(config.targetBaseUrl);
    visitedSet.add(fallbackUrl);
    await gotoWithUsableFallback(
      fallbackUrl,
      {
        waitUntil: 'domcontentloaded',
        timeout: Math.min(45000, remainingMs(deadline)),
      },
      '[audit] fallback base page',
      deadline,
    );
  }

  // 404 Recovery: Nếu trang đích vô tình rơi vào trang lỗi 404, lập tức bật về Trang Chủ để cứu phiên truy cập
  if (await is404Page()) {
    console.log('[audit] Landing page is 404, bouncing back to target base URL: ' + config.targetBaseUrl);
    reportStep('audit_404_bounce', 'Phát hiện trang lỗi 404, lập tức quay lại trang chủ');
    await gotoWithUsableFallback(
      config.targetBaseUrl,
      {
        waitUntil: 'domcontentloaded',
        timeout: Math.min(35000, remainingMs(deadline)),
      },
      '[audit] fallback base page from 404',
      deadline,
    );
  }

  // Khám phá Trang Chủ (Brand Homepage Browsing) khi người dùng vào từ Brand Search hoặc Direct:
  let isHomepageLanding = false;
  try {
    const curUrlObj = new URL(await safeGetUrl());
    if (isTargetHost(curUrlObj.hostname, config.targetDomain) && (curUrlObj.pathname === '/' || curUrlObj.pathname === '')) {
      isHomepageLanding = true;
    }
  } catch {}

  if (isHomepageLanding) {
    console.log('[audit] Session landed on Homepage! Simulating brand homepage exploration (banners, categories)...');
    reportStep('audit_homepage', 'Đang khám phá Trang Chủ (Banner, Danh mục nổi bật, Sản phẩm mới)');
    await waitWithinBudget(2000 + Math.floor(Math.random() * 2000), deadline);
    await safeMouseWheel(0, 320 + Math.floor(Math.random() * 250));
    await waitWithinBudget(2500 + Math.floor(Math.random() * 1500), deadline);
    await moveMouseNaturally();
    await safeMouseWheel(0, 400 + Math.floor(Math.random() * 300));
    await waitWithinBudget(3000 + Math.floor(Math.random() * 2000), deadline);
  }

  // Micro-conversions tracking (Upgrade 2)
  const microConversions = {
    copiedHotline: false,
    breadcrumbClicked: false,
    bookmarked: false,
    tabsExpanded: false,
  };

  // Commercial Conversion Intent: strong buyer signals on BOTH sites (Pharma boosted 38% Cart / 32% Zalo Lead to lift pharmacy conversion signals)
  const isPharmaAudit = config.siteKey === 'pharma' || String(config.targetDomain || '').includes('pharma');
  const siteTag = isPharmaAudit ? 'pharma' : 'derma';
  const willAddToCart = Math.random() < (isPharmaAudit ? 0.38 : 0.32);
  console.log(`[audit] Profile add-to-cart intent for this session (${siteTag}): ${willAddToCart}`);

  const willContact = Math.random() < (isPharmaAudit ? 0.32 : 0.28);
  let contactedConsultation = null;
  console.log(`[audit] Profile consultation intent for this session (${siteTag}): ${willContact}`);

  await waitWithinBudget(2500 + Math.floor(Math.random() * 2500), deadline);
  await maybeInspectProductImages('[audit] first product image', deadline);
  const tabRes1 = await simulateProductTabInteractions(deadline);
  microConversions.tabsExpanded = tabRes1.tabsExpanded;
  microConversions.reviewsEngaged = tabRes1.reviewsEngaged;
  microConversions.copiedHotline = await maybeCopyHotlineNumber(deadline);
  microConversions.bookmarked = await maybeSimulateBookmark(deadline);
  microConversions.breadcrumbClicked = await maybeClickBreadcrumbs(deadline);
  microConversions.internalSearchHit = await maybeSimulateInternalSearch(config.targetDomain, deadline, config);
  await scrollToRelatedProducts();
  
  if (willAddToCart && !addedToCart) {
    addedToCart = await maybeAddToCart(deadline);
    if (addedToCart) {
      reportStep('audit_cart', 'Đã thêm sản phẩm vào giỏ hàng');
    }
  }

  if (willContact && !contactedConsultation) {
    contactedConsultation = await maybeContactConsultation(deadline);
    if (contactedConsultation && contactedConsultation.contacted) {
      reportStep('audit_lead', `Đã click tư vấn ${contactedConsultation.type} (Tín hiệu chuyển đổi GA4)`);
    }
  }

  const firstReadStats = await readPageWithinBudget(35, 70, deadline, 'audit');
  const firstPageAudit = await auditCurrentPage(config.targetDomain);
  visitedPages.push({
    ...firstPageAudit,
    readStats: firstReadStats,
  });

  // Returning Buyer Memory: load previously viewed product URL (from bot params or omni.file)
  const profileIdKey = `${param('profileId') || 'default'}_${config.siteKey || 'derma'}`;
  const historyPath = 'C:\\Users\\Admin\\Desktop\\key_derma\\profile-history.json';
  const paramHistoryMap = param('returningBuyerHistory') || {};
  let returningBuyerUrl = null;
  let returningBuyer = false;
  let lastVisitedProductUrl = null;

  const maybeTrackProductUrl = (urlStr) => {
    const cleaned = cleanUrl(urlStr || '');
    if (cleaned.includes('/san-pham/') || cleaned.includes('/product/')) {
      lastVisitedProductUrl = cleaned;
    }
  };
  maybeTrackProductUrl(firstPageAudit.url || validStartUrl);

  try {
    let savedUrl = typeof paramHistoryMap === 'object' && paramHistoryMap ? paramHistoryMap[profileIdKey] : null;
    if (!savedUrl && omni?.file?.read) {
      const rawHist = await omni.file.read(historyPath).catch(() => null);
      if (rawHist) {
        const parsedHist = typeof rawHist === 'string' ? JSON.parse(rawHist) : rawHist;
        if (parsedHist && typeof parsedHist === 'object') {
          savedUrl = parsedHist[profileIdKey] || null;
        }
      }
    }
    if (savedUrl && cleanUrl(savedUrl) !== cleanUrl(firstPageAudit.url) && Math.random() < 0.45) {
      returningBuyerUrl = cleanUrl(savedUrl);
    }
  } catch {}

  const internalLinks = await extractInternalLinks(config.targetDomain);
  const eeatRegex = /\/(gioi-thieu|lien-he|chinh-sach|tin-tuc|cam-nang|bai-viet|kien-thuc|duoc-si|nha-thuoc|huong-dan|ve-chung-toi)/i;
  const productUrlRegex = /\/(san-pham|product)\//i;
  const categoryUrlRegex = /\/(danh-muc-san-pham|product-category)\//i;

  const productLinks = shuffleArray(internalLinks.filter((u) => productUrlRegex.test(u)));
  const eeatLinks = shuffleArray(internalLinks.filter((u) => !productUrlRegex.test(u) && eeatRegex.test(u)));
  const otherContentLinks = shuffleArray(internalLinks.filter((u) => !productUrlRegex.test(u) && !eeatRegex.test(u) && !categoryUrlRegex.test(u)));
  const categoryLinks = shuffleArray(internalLinks.filter((u) => categoryUrlRegex.test(u)));

  // Build Product-First commercial funnel queue for BOTH Derma & Pharma:
  // Injects Planned Newest/Target URL (#1) + Flagship/High-AOV product pages right into Tier 1 so every session drives deep product engagement & conversion signals!
  const prioritizedLinks = [];
  const cleanPlannedTarget = plannedTargetUrl ? cleanUrl(plannedTargetUrl) : '';
  if (cleanPlannedTarget && !visitedSet.has(cleanPlannedTarget)) {
    prioritizedLinks.push(cleanPlannedTarget);
    console.log(`[${siteTag}-funnel] Prioritized Planned Newest/Target URL (#1):`, cleanPlannedTarget);
  }
  if (returningBuyerUrl && !prioritizedLinks.includes(returningBuyerUrl)) {
    prioritizedLinks.push(returningBuyerUrl);
  }
  try {
    const highAovList = await loadHighAovProducts(config, siteTag);
    if (highAovList.length > 0) {
      const pickedHighAov = shuffleArray(highAovList.slice(0, 24)).slice(0, 2).map((p) => cleanUrl(p.url));
      for (const hUrl of pickedHighAov) {
        if (hUrl && !visitedSet.has(hUrl) && !prioritizedLinks.includes(hUrl)) {
          prioritizedLinks.push(hUrl);
        }
      }
      console.log(`[${siteTag}-funnel] Prioritized Flagship/High-AOV product targets:`, pickedHighAov);
    }
  } catch {}
  if (eeatLinks.length > 0 && Math.random() < 0.25) {
    prioritizedLinks.push(eeatLinks[0]);
  }
  // Strict priority order: Returning/High-AOV Products -> On-page Products -> Articles/Content -> E-E-A-T -> Categories (last resort only!)
  const shuffledLinks = prioritizedLinks.concat(productLinks, otherContentLinks, eeatLinks.slice(1), categoryLinks);
  let eeatVisited = false;

  for (const link of shuffledLinks) {
    if (remainingMs(deadline) <= 15000) break;
    const cleanLink = cleanUrl(link);
    if (visitedSet.has(cleanLink)) continue;
    visitedSet.add(cleanLink);
    if (returningBuyerUrl && cleanLink === cleanUrl(returningBuyerUrl)) {
      returningBuyer = true;
      console.log(`[returning-buyer] Simulating returning buyer revisiting previously viewed product: ${cleanLink}`);
    }
    if (eeatRegex.test(cleanLink)) {
      eeatVisited = true;
      console.log(`[eeat-trust] Visiting E-E-A-T trust/authority page: ${cleanLink}`);
    }
    await clickOrGotoInternalLink(cleanLink, deadline);

    // 404 Bounce: Nếu trang chuyển tiếp là 404, thoát ngay lập tức bằng back, không đọc, không tính vào visitedPages
    if (await is404Page()) {
      console.log('[audit] Navigated into 404 Page (' + cleanLink + '), bouncing back immediately!');
      reportStep('audit_404_bounce', cleanLink);
      await wait(1500 + Math.floor(Math.random() * 1000));
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      await wait(1500);
      continue;
    }

    await waitWithinBudget(2500 + Math.floor(Math.random() * 2500), deadline);
    await maybeInspectProductImages('[audit] related product image', deadline);
    
    if (!microConversions.tabsExpanded || !microConversions.reviewsEngaged) {
      const tabResNext = await simulateProductTabInteractions(deadline);
      if (tabResNext.tabsExpanded) microConversions.tabsExpanded = true;
      if (tabResNext.reviewsEngaged) microConversions.reviewsEngaged = true;
    }
    if (!microConversions.copiedHotline) {
      microConversions.copiedHotline = await maybeCopyHotlineNumber(deadline);
    }
    if (!microConversions.bookmarked) {
      microConversions.bookmarked = await maybeSimulateBookmark(deadline);
    }
    if (!microConversions.breadcrumbClicked) {
      microConversions.breadcrumbClicked = await maybeClickBreadcrumbs(deadline);
    }
    
    if (willAddToCart && !addedToCart) {
      addedToCart = await maybeAddToCart(deadline);
      if (addedToCart) {
        reportStep('audit_cart', 'Đã thêm sản phẩm vào giỏ hàng');
      }
    }

    if (willContact && !contactedConsultation) {
      contactedConsultation = await maybeContactConsultation(deadline);
      if (contactedConsultation && contactedConsultation.contacted) {
        reportStep('audit_lead', `Đã click tư vấn ${contactedConsultation.type} (Tín hiệu chuyển đổi GA4)`);
      }
    }

    const readStats = await readPageWithinBudget(35, 75, deadline, 'audit');
    const nextPageAudit = await auditCurrentPage(config.targetDomain);
    maybeTrackProductUrl(nextPageAudit.url || cleanLink);
    visitedPages.push({
      ...nextPageAudit,
      readStats,
    });
  }

  const domHealth = {
    tabsExpanded: Boolean(microConversions.tabsExpanded),
    reviewsEngaged: Boolean(microConversions.reviewsEngaged),
    internalSearchHit: Boolean(microConversions.internalSearchHit),
    copiedHotline: Boolean(microConversions.copiedHotline),
    breadcrumbClicked: Boolean(microConversions.breadcrumbClicked),
    addedToCart: Boolean(addedToCart),
    contacted: Boolean(contactedConsultation && contactedConsultation.contacted),
    eeatVisited,
    returningBuyer,
  };

  reportStep('audit_done', {
    visitedCount: visitedPages.length,
    elapsedMs: Date.now() - startedAt,
    addedToCart,
    contactedConsultation,
    microConversions,
    domHealth,
    lastVisitedProductUrl,
  });

  return {
    startUrl: validStartUrl,
    targetDurationMs,
    elapsedMs: Date.now() - startedAt,
    stoppedByBudget: remainingMs(deadline) <= 5000,
    visitedPages,
    addedToCart,
    contactedConsultation,
    microConversions,
    domHealth,
    lastVisitedProductUrl,
  };
}

async function findTargetGoogleImage(targetDomain) {
  try {
    const domainStem = String(targetDomain || '').replace(/^www\./, '').split('.')[0] || targetDomain;
    const selectors = [
      `a[href*="${targetDomain}"]`,
      `div[data-lpage*="${targetDomain}"]`,
      `div:has-text("${targetDomain}") img`,
      `div:has-text("${domainStem}") img`,
      `div:has-text("Khải Hoàn") img`,
      `div:has-text("Khai Hoan") img`
    ];
    for (const sel of selectors) {
      const loc = page.locator(sel).first();
      if (await isVisibleSafe(loc)) {
        return loc;
      }
    }

    const foundHandle = await page.evaluateHandle((domain) => {
      const allCards = Array.from(document.querySelectorAll('div[data-ri], div[jscontroller], div[data-lpage], a[href]'));
      for (const card of allCards) {
        const txt = (card.innerText || card.textContent || '').toLowerCase();
        const lpage = (card.getAttribute('data-lpage') || '').toLowerCase();
        const href = (card.getAttribute('href') || '').toLowerCase();
        if (txt.includes(domain) || lpage.includes(domain) || href.includes(domain)) {
          return card.querySelector('img') || card;
        }
      }
      return null;
    }, targetDomain);

    if (foundHandle && (await foundHandle.asElement())) {
      return foundHandle.asElement();
    }
  } catch (err) {
    console.log('[derma-image] findTargetGoogleImage warning:', err.message || String(err));
  }
  return null;
}

async function performGoogleImagesSearch(keyword, config) {
  reportStep('derma_image_tab', keyword);
  console.log(`[derma-image] Starting Google Images search for "${keyword}" (${config.targetDomain})...`);
  
  await searchGoogle(keyword, {
    label: '[derma-image] initial search',
    afterResultsMinSeconds: 1,
    afterResultsMaxSeconds: 2,
    skipScan: true,
  });

  let switched = false;
  try {
    const imgTab = page.locator('a[role="tab"]:has-text("Hình ảnh"), a:has-text("Hình ảnh"), a[data-hveid]:has-text("Hình ảnh")').first();
    if (await isVisibleSafe(imgTab)) {
      await imgTab.click({ timeout: 8000 }).catch(() => {});
      await wait(2500 + Math.floor(Math.random() * 1500));
      switched = true;
    }
  } catch {}

  if (!switched) {
    const curUrl = await safeGetUrl();
    if (!curUrl.includes('udm=2') && !curUrl.includes('tbm=isch')) {
      await page.goto(`https://www.google.com/search?q=${encodeURIComponent(keyword)}&udm=2&hl=vi&gl=vn`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      }).catch(() => {});
      await wait(2000 + Math.floor(Math.random() * 1000));
    }
  }

  for (let s = 0; s < 3; s++) {
    await safeMouseWheel(0, 300 + Math.floor(Math.random() * 250));
    await wait(800 + Math.floor(Math.random() * 600));
  }

  let targetImageEl = await findTargetGoogleImage(config.targetDomain);
  let brandRefined = null;

  if (!targetImageEl) {
    console.log(`[derma-image] Image not found in top grid for ${config.targetDomain}, refining search with brand...`);
    const hasAccents = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(keyword);
    const brandSuffix = hasAccents
      ? (config.brandSuffixVi || 'khải hoàn derma')
      : (config.brandSuffixEn || 'khai hoan derma');
    const brandKw = (keyword.includes('khai hoan') || keyword.includes('khải hoàn'))
      ? keyword
      : `${keyword} ${brandSuffix}`;
    brandRefined = brandKw;
    reportStep('derma_image_refine', brandKw);

    try {
      const searchInput = page.locator('textarea[name="q"], input[name="q"]').first();
      if (await isVisibleSafe(searchInput)) {
        await searchInput.fill('', { timeout: 6000 }).catch(() => {});
        await simulateHumanTyping(page, brandKw);
        await wait(2500 + Math.floor(Math.random() * 1500));
      } else {
        await page.goto(`https://www.google.com/search?q=${encodeURIComponent(brandKw)}&udm=2&hl=vi&gl=vn`, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        }).catch(() => {});
      }
    } catch {}

    for (let s = 0; s < 2; s++) {
      await safeMouseWheel(0, 250 + Math.floor(Math.random() * 200));
      await wait(600 + Math.floor(Math.random() * 500));
    }
    targetImageEl = await findTargetGoogleImage(config.targetDomain);
  }

  let onTargetSite = false;
  let clickedUrl = '';

  if (targetImageEl) {
    console.log('[derma-image] Found target image! Clicking to open image preview...');
    await targetImageEl.scrollIntoViewIfNeeded().catch(() => {});
    await wait(800 + Math.floor(Math.random() * 600));
    await targetImageEl.click().catch(() => {});

    await wait(3000 + Math.floor(Math.random() * 2000));
    reportStep('derma_image_visit');
    console.log('[derma-image] Clicking "Ghé thăm" / Visit site button from Google Images...');

    let newPagePromise = null;
    if (typeof page.context === 'function') {
      try {
        const ctx = page.context();
        if (ctx && typeof ctx.waitForEvent === 'function') {
          newPagePromise = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
        }
      } catch {}
    }

    const visitSelectors = [
      'a:has-text("Ghé thăm")',
      'a:has-text("Truy cập")',
      'a:has-text("Visit")',
      `a[href*="${config.targetDomain}"]`,
      'a[aria-label*="Ghé thăm"]'
    ];
    for (const vSel of visitSelectors) {
      const vBtn = page.locator(vSel).first();
      if (await isVisibleSafe(vBtn)) {
        await vBtn.click().catch(() => {});
        break;
      }
    }

    const newPage = newPagePromise ? await newPagePromise : null;
    if (newPage) {
      await newPage.waitForLoadState('domcontentloaded').catch(() => {});
      page = newPage;
      onTargetSite = true;
      clickedUrl = await safeGetUrl();
    } else {
      await wait(3000 + Math.floor(Math.random() * 1500));
      let curr = await safeGetUrl();
      if (!curr || !isTargetHost(new URL(curr).hostname, config.targetDomain)) {
        if (page.browser && typeof page.browser.pages === 'function') {
          try {
            const tabs = await page.browser.pages();
            if (Array.isArray(tabs)) {
              for (const t of tabs) {
                const tabUrl = String(t.url || '');
                if (tabUrl && tabUrl.includes(config.targetDomain)) {
                  if (typeof page.browser.bringToFront === 'function') {
                    const tabId = t.targetId || t.target_id || t.id;
                    if (tabId) await page.browser.bringToFront(tabId).catch(() => {});
                  }
                  curr = tabUrl;
                  break;
                }
              }
            }
          } catch {}
        }
      }

      if (curr) {
        try {
          const parsed = new URL(curr);
          if (isTargetHost(parsed.hostname, config.targetDomain)) {
            onTargetSite = true;
            clickedUrl = curr;
          }
        } catch {}
      }
    }
  }

  return {
    onTargetSite,
    brandRefined,
    clickedUrl,
  };
}

const ROUTINE_QUERIES = [
  'thời tiết hôm nay',
  'kết quả bóng đá ngoại hạng anh',
  'nhạc lofi thư giãn',
  'giá vàng hôm nay',
  'tin tức mới nhất hôm nay',
  'dự báo thời tiết cuối tuần',
  'lịch thi đấu cúp c1',
  'công thức nấu ăn ngon mỗi ngày',
  'xem bói vui hôm nay',
  'lịch âm hôm nay',
];

async function performSearchIntentFulfillment(config) {
  console.log('[navboost] Initiating Search Intent Fulfillment (Google NavBoost Session Termination)...');
  const routineQuery = ROUTINE_QUERIES[Math.floor(Math.random() * ROUTINE_QUERIES.length)];
  reportStep('navboost_start', routineQuery);
  const startedAt = Date.now();

  try {
    await page.goto('https://www.google.com/?hl=vi&gl=vn', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    }).catch(() => {});

    await maybeAcceptGoogleConsent();
    await wait(1500 + Math.floor(Math.random() * 1000));

    const searchInput = page.locator('textarea[name="q"], input[name="q"]').first();
    if (await isVisibleSafe(searchInput)) {
      await searchInput.click().catch(() => {});
      await wait(300);
      await simulateHumanTyping(page, routineQuery);
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await wait(2500 + Math.floor(Math.random() * 2000));

      await safeMouseWheel(0, 300 + Math.floor(Math.random() * 300));
      await wait(3000 + Math.floor(Math.random() * 3000));
      await safeMouseWheel(0, -(150 + Math.floor(Math.random() * 150)));
      await wait(2000 + Math.floor(Math.random() * 2000));

      if (Math.random() < 0.40) {
        const firstLink = page.locator('#search a h3, #rso a h3').first();
        if (await isVisibleSafe(firstLink)) {
          console.log('[navboost] Clicked routine result to simulate full natural closure...');
          await firstLink.click().catch(() => {});
          await wait(8000 + Math.floor(Math.random() * 6000));
          await safeMouseWheel(0, 250 + Math.floor(Math.random() * 250));
          await wait(2000);
        }
      }
    }

    const elapsedSeconds = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[navboost] Successfully signaled Search Intent Fulfillment to Google (${routineQuery}, ${elapsedSeconds}s)!`);
    reportStep('navboost_done', { query: routineQuery, elapsedSeconds });
    return {
      executed: true,
      query: routineQuery,
      elapsedSeconds,
    };
  } catch (err) {
    console.log('[navboost] fulfillment warning:', err.message || String(err));
    return {
      executed: false,
      query: routineQuery,
      error: err.message || String(err),
    };
  }
}

function getCircadianPhase() {
  const vnHour = (new Date().getUTCHours() + 7) % 24;
  // Đêm giảm tải chỉ áp dụng 00:00 - 04:59 VN để ca sáng sớm (5h-7h) vẫn chạy đủ nhịp tự nhiên
  const isNight = vnHour >= 0 && vnHour < 5;
  const isPeak = (vnHour >= 8 && vnHour <= 11) || (vnHour >= 19 && vnHour <= 22);
  return {
    vnHour,
    isNight,
    isPeak,
    label: isNight ? 'Đêm (Nghỉ tự nhiên - Giảm tải)' : isPeak ? 'Giờ Vàng (Cao điểm mua sắm)' : 'Ban ngày (Bình thường)',
  };
}

async function performPreProductSkinResearch(targetProductKw) {
  try {
    const researchQuery = SKIN_RESEARCH_QUERIES[Math.floor(Math.random() * SKIN_RESEARCH_QUERIES.length)];
    console.log(`[multi-step-search] Simulating pre-purchase skin concern research: "${researchQuery}"...`);
    reportStep('skin_research', researchQuery);

    await page.goto('https://www.google.com/?hl=vi&gl=vn', { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
    await maybeAcceptGoogleConsent();
    await wait(1200 + Math.floor(Math.random() * 800));

    const searchInput = page.locator('textarea[name="q"], input[name="q"]').first();
    if (await isVisibleSafe(searchInput)) {
      await searchInput.click().catch(() => {});
      await wait(300);
      await simulateHumanTyping(page, researchQuery);
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await wait(2000 + Math.floor(Math.random() * 1500));

      // Scan results (reading Google knowledge / snippet naturally)
      await safeMouseWheel(0, 320 + Math.floor(Math.random() * 300));
      await wait(2500 + Math.floor(Math.random() * 2000));
      await safeMouseWheel(0, -(180 + Math.floor(Math.random() * 200)));
      await wait(1800 + Math.floor(Math.random() * 1500));

      // 40% click to read an informational article for 8-15s
      if (Math.random() < 0.40) {
        const firstSnippet = page.locator('#search a h3, #rso a h3').first();
        if (await isVisibleSafe(firstSnippet)) {
          await firstSnippet.click().catch(() => {});
          await wait(8000 + Math.floor(Math.random() * 6000));
          await safeMouseWheel(0, 300 + Math.floor(Math.random() * 200));
          await wait(2000);
          await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
          await wait(1500);
        }
      }
    }
    console.log(`[multi-step-search] Research completed! Now proceeding to search product solution: "${targetProductKw}"...`);
    reportStep('skin_research_done', researchQuery);
  } catch (err) {
    console.log('[multi-step-search] Research warning:', err.message || String(err));
  }
}

async function performFacebookReferral(config) {
  console.log('[traffic-blend] Executing Social Referral Traffic via Facebook Fanpage...');
  reportStep('fb_referral_start', 'Dược mỹ phẩm-Khải Hoàn Derma');
  let onTargetSite = false;
  let clickedUrl = config.targetBaseUrl;

  try {
    const fanpageUrl = 'https://www.facebook.com/NhaThuocKhaiHoanPT/';
    await page.goto(fanpageUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 35000,
    }).catch(() => {});

    await wait(3000 + Math.floor(Math.random() * 2000));
    reportStep('fb_referral_page', 'Đang lướt xem bài viết trên Fanpage...');

    const scrollCount = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < scrollCount; i++) {
      await safeMouseWheel(0, 350 + Math.floor(Math.random() * 300));
      await wait(2500 + Math.floor(Math.random() * 2000));
      if (Math.random() < 0.6) await moveMouseNaturally();
    }

    const foundLink = await page.evaluate((targetDomain) => {
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      for (const a of anchors) {
        const href = (a.getAttribute('href') || '').toLowerCase();
        const text = (a.innerText || a.textContent || '').toLowerCase();
        if (
          href.includes(targetDomain) ||
          href.includes('l.facebook.com/l.php?u=') ||
          text.includes('khaihoanderma.com') ||
          text.includes('khải hoàn derma')
        ) {
          const rect = a.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            a.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return a.href;
          }
        }
      }
      return null;
    }, config.targetDomain);

    if (foundLink) {
      console.log(`[traffic-blend] Found outbound website link on Facebook Fanpage: ${foundLink}`);
      reportStep('fb_referral_click', foundLink);

      let newPagePromise = null;
      if (typeof page.context === 'function') {
        try {
          const ctx = page.context();
          if (ctx && typeof ctx.waitForEvent === 'function') {
            newPagePromise = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
          }
        } catch {}
      }

      const linkLocator = page.locator(`a[href*="${config.targetDomain}"]`).first();
      if (await isVisibleSafe(linkLocator)) {
        await linkLocator.click().catch(() => {});
      } else {
        await page.goto(foundLink, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
      }

      if (newPagePromise) {
        const newPage = await newPagePromise;
        if (newPage) {
          console.log('[traffic-blend] Switched to outbound Facebook referral tab:', newPage.url());
          page = newPage;
        }
      }

      await wait(4000 + Math.floor(Math.random() * 2000));
      const curr = await safeGetUrl();
      if (curr && curr.includes(config.targetDomain)) {
        onTargetSite = true;
        clickedUrl = curr;
      }
    }

    if (!onTargetSite) {
      console.log('[traffic-blend] Using direct Facebook outbound redirect (l.facebook.com) to establish referral header...');
      const fbRedirectUrl = `https://l.facebook.com/l.php?u=${encodeURIComponent(config.targetBaseUrl)}&h=AT0`;
      await page.goto(fbRedirectUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
      await wait(3000 + Math.floor(Math.random() * 2000));
      const curr = await safeGetUrl();
      if (curr && curr.includes(config.targetDomain)) {
        onTargetSite = true;
        clickedUrl = curr;
      } else {
        await page.goto(config.targetBaseUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
        onTargetSite = true;
      }
    }

    reportStep('fb_referral_success', clickedUrl);
  } catch (err) {
    console.log('[traffic-blend] Facebook referral error:', err.message || String(err));
    await page.goto(config.targetBaseUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
    onTargetSite = true;
  }

  return { onTargetSite, clickedUrl };
}

async function performDirectBrandTraffic(config, forcePureDirect = false) {
  const siteLabel = config.siteKey || 'target';
  console.log(`[traffic-blend][${siteLabel}] Executing Direct / Brand Traffic for ${config.targetDomain}...`);
  reportStep('direct_brand_start', config.targetDomain);
  let onTargetSite = false;
  let clickedUrl = config.targetBaseUrl;

  const isPureDirect = forcePureDirect || Math.random() < 0.50;
  if (isPureDirect) {
    console.log(`[traffic-blend][${siteLabel}] Direct navigation: typing ${config.targetBaseUrl} in address bar...`);
    reportStep('direct_brand_goto', config.targetBaseUrl);
    await page.goto(config.targetBaseUrl, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await wait(3000 + Math.floor(Math.random() * 2000));
    onTargetSite = true;
    clickedUrl = await safeGetUrl();
  } else {
    const brandList = config.brandKeywords || (config.targetDomain.includes('pharma') ? PHARMA_BRAND_KEYWORDS : BRAND_KEYWORDS);
    const brandTerm = (brandList && brandList.length > 0)
      ? brandList[Math.floor(Math.random() * brandList.length)]
      : (Math.random() < 0.5 ? (config.brandSuffixVi || 'khải hoàn') : config.targetDomain);

    console.log(`[traffic-blend][${siteLabel}] Brand Organic Search on Google: "${brandTerm}"...`);
    reportStep('direct_brand_search', brandTerm);
    await searchGoogle(brandTerm, {
      label: `[${siteLabel}] brand search`,
      afterResultsMinSeconds: 1,
      afterResultsMaxSeconds: 2,
      skipScan: true,
    });
    const scanRes = await findTargetResultWithScrolling(config.targetDomain, brandTerm, true);
    if (scanRes.targetResult) {
      reportStep(`${siteLabel}_click`, { rank: scanRes.targetResult.position, url: scanRes.targetResult.url });
      await tryClickGoogleResult(scanRes.targetResult, `[${siteLabel}-brand]`, {
        searchUrl: await safeGetUrl(),
        allowFallback: true,
      });
      await wait(3000 + Math.floor(Math.random() * 2000));
      onTargetSite = true;
      clickedUrl = await safeGetUrl();
    } else {
      await page.goto(config.targetBaseUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
      onTargetSite = true;
      clickedUrl = config.targetBaseUrl;
    }
  }

  reportStep('direct_brand_success', clickedUrl);
  return { onTargetSite, clickedUrl };
}

async function pumpSiteTraffic(siteType, siteConfig) {
  const isPharma = siteType === 'pharma';
  const prefix = isPharma ? 'pharma' : 'derma';
  const siteName = isPharma ? 'Khải Hoàn Pharma' : 'Khải Hoàn Derma';
  console.log(`\n========================================`);
  console.log(`[traffic-pump] STARTING PUMP FOR: ${siteName.toUpperCase()} (${siteConfig.targetDomain})`);
  console.log(`========================================\n`);
  reportStep(`${prefix}_start`, siteName);

  // Traffic Channel Blending (Unified Commercial Search Focus on BOTH sites):
  // Supports per-profile organicChance (e.g. 0.82 for Live Google accounts, 0.40 for fresh/blank profiles) and forcePureDirect
  const organicChance = typeof siteConfig.organicChance === 'number' ? siteConfig.organicChance : 0.82;
  const channelRoll = Math.random();
  const trafficChannel = siteConfig.forcePureDirect
    ? 'direct_brand'
    : channelRoll < organicChance
    ? 'google_organic'
    : 'direct_brand';

  console.log(`[traffic-blend][${prefix}] Selected Traffic Channel: ${trafficChannel.toUpperCase()} (Roll: ${channelRoll.toFixed(2)})`);

  let keyword = null;
  let keywordMeta = null;
  let searchSource = trafficChannel;
  let topResults = [];
  let targetResult = null;
  let brandKeywordUsed = null;
  let competitorCompared = null;
  let competitorRank = null;
  let onTargetSite = false;
  let targetStartUrl = cleanUrl(siteConfig.targetBaseUrl);

  if (trafficChannel === 'facebook_referral') {
    const fbRes = await performFacebookReferral(siteConfig);
    onTargetSite = fbRes.onTargetSite;
    targetStartUrl = cleanUrl(fbRes.clickedUrl);
  } else if (trafficChannel === 'direct_brand') {
    let directCfg = siteConfig;
    if (isPharma) {
      const directRoll = Math.random();
      if (directRoll < 0.45) {
        const highAov = await loadHighAovProducts(siteConfig, 'pharma');
        if (highAov.length > 0) {
          const picked = highAov[Math.floor(Math.random() * Math.min(highAov.length, 24))];
          directCfg = { ...siteConfig, targetBaseUrl: picked.url };
          console.log('[pharma-direct-product] Direct buyer session landing on High-AOV product:', picked.url);
        }
      } else if (directRoll < 0.75) {
        const directArticle = await getKeywordFromPharmaArticlesPool(siteConfig);
        if (directArticle?.articleUrl) {
          directCfg = { ...siteConfig, targetBaseUrl: directArticle.articleUrl };
          console.log('[pharma-direct-article] Direct session landing on Pharma article (funnel -> High-AOV product):', directArticle.articleUrl);
        }
      }
    } else if (Math.random() < 0.45) {
      const dermaHigh = await loadHighAovProducts(siteConfig, 'derma');
      if (dermaHigh.length > 0) {
        const picked = dermaHigh[Math.floor(Math.random() * Math.min(dermaHigh.length, 24))];
        directCfg = { ...siteConfig, targetBaseUrl: picked.url };
        console.log('[derma-direct-product] Direct buyer session landing on Flagship/High-AOV product:', picked.url);
      }
    }
    const directRes = await performDirectBrandTraffic(directCfg, Boolean(siteConfig.forcePureDirect));
    onTargetSite = directRes.onTargetSite;
    targetStartUrl = cleanUrl(directRes.clickedUrl);
    if (siteConfig.forcePureDirect) {
      searchSource = 'direct_after_captcha_skip';
    }
  } else {
    // Google Organic Search
    const kwObj = isPharma ? await getPharmaKeyword(siteConfig) : await getKeyword(siteConfig);
    keywordMeta = kwObj;
    keyword = kwObj.query;
    const isBrand = kwObj.isBrand;

    // Multi-step Search Journey: Khi tìm sản phẩm (không phải từ khóa brand), có 20% xác suất tìm hiểu da liễu / trị mụn trước
    if (!isBrand && Math.random() < 0.20) {
      await performPreProductSkinResearch(keyword);
    }

    // 12% chọn kênh Google Images Search
    const isImageSearch = Math.random() < 0.12;
    searchSource = isImageSearch ? 'google_images' : 'google_web';

    if (isImageSearch) {
      const imgRes = await performGoogleImagesSearch(keyword, siteConfig);
      onTargetSite = imgRes.onTargetSite;
      brandKeywordUsed = imgRes.brandRefined;
      if (imgRes.clickedUrl) {
        targetStartUrl = cleanUrl(imgRes.clickedUrl);
      }
      // Fallback sang Google Web Brand Search nếu Google Images không click được vào web (đảm bảo luôn có Organic SERP click)
      if (!onTargetSite) {
        const hasAccents = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(keyword);
        const brandSuffix = hasAccents ? siteConfig.brandSuffixVi : siteConfig.brandSuffixEn;
        const shortWords = keyword.split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
        const fallbackWebKw = (shortWords.toLowerCase().includes('khai hoan') || shortWords.toLowerCase().includes('khải hoàn'))
          ? shortWords
          : `${shortWords} ${brandSuffix}`;
        console.log(`[${prefix}] Google Images missed target, falling back to Google Web SERP: "${fallbackWebKw}"`);
        searchSource = 'google_web_from_images';
        brandKeywordUsed = fallbackWebKw;
        await searchGoogle(fallbackWebKw, {
          label: `[${prefix}] web fallback after images`,
          afterResultsMinSeconds: 1,
          afterResultsMaxSeconds: 2,
          skipScan: true,
        });
        const imgWebScan = await findTargetResultWithScrolling(siteConfig.targetDomain, fallbackWebKw, true);
        topResults = imgWebScan.topResults;
        targetResult = imgWebScan.targetResult;
        if (targetResult) {
          targetStartUrl = cleanUrl(targetResult.url);
          await tryClickGoogleResult(targetResult, `[${prefix}-img-fallback]`, {
            searchUrl: await safeGetUrl(),
            allowFallback: true,
          }).catch(() => {});
          await wait(3000 + Math.floor(Math.random() * 2000));
          const curr = await safeGetUrl();
          if (curr && !curr.includes('google.') && isTargetHost(new URL(curr).hostname, siteConfig.targetDomain)) {
            onTargetSite = true;
          }
        }
      }
    } else {
      reportStep(`${prefix}_search_start`, keyword);
      await searchGoogle(keyword, {
        label: `[${prefix}] after search`,
        afterResultsMinSeconds: 1,
        afterResultsMaxSeconds: 2,
        skipScan: true,
      });

      let targetScan = await findTargetResultWithScrolling(siteConfig.targetDomain, keyword, false);
      topResults = targetScan.topResults;
      targetResult = targetScan.targetResult;

      // Smart 2-Step Search: Nếu chưa thấy domain trong top kết quả, thêm đuôi brand để luôn có organic SERP click
      if (!targetResult) {
        console.log(`[${prefix}] Target domain not in top results for "${keyword}". Performing Step 2: Brand-Assisted Search on Google...`);
        const hasAccents = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(keyword);
        const brandSuffix = hasAccents ? siteConfig.brandSuffixVi : siteConfig.brandSuffixEn;
        const brandKeyword = (keyword.includes('khai hoan') || keyword.includes('khải hoàn'))
          ? keyword
          : `${keyword} ${brandSuffix}`;
        brandKeywordUsed = brandKeyword;
        reportStep(`${prefix}_brand_refine`, brandKeyword);
        await searchGoogle(brandKeyword, {
          label: `[${prefix}] after brand search`,
          afterResultsMinSeconds: 1,
          afterResultsMaxSeconds: 2,
          skipScan: true,
        });
        targetScan = await findTargetResultWithScrolling(siteConfig.targetDomain, brandKeyword, true);
        topResults = targetScan.topResults;
        targetResult = targetScan.targetResult;
      }

      // Smart 3-Step Short-Core Fallback: Nếu từ khóa dài vẫn không ra domain, rút gọn còn 2-3 từ cốt lõi + brand để kéo click Organic thật
      if (!targetResult) {
        const hasAccents = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(keyword);
        const brandSuffix = hasAccents ? siteConfig.brandSuffixVi : siteConfig.brandSuffixEn;
        const coreTokens = keyword
          .replace(/\b(so sánh|review|cách dùng|mua ở đâu|chính hãng|giá bao nhiêu|dùng như thế nào|dùng tuần mấy lần|khải hoàn|khai hoan|derma|pharma)\b/gi, ' ')
          .trim()
          .split(/\s+/)
          .filter((w) => w.length >= 2)
          .slice(0, 3);
        const step3Kw = coreTokens.length > 0 ? `${coreTokens.join(' ')} ${brandSuffix}` : brandSuffix;
        if (step3Kw.toLowerCase() !== String(brandKeywordUsed || '').toLowerCase()) {
          console.log(`[${prefix}] Step 2 missed. Performing Step 3 Short-Core Brand Search: "${step3Kw}"`);
          brandKeywordUsed = step3Kw;
          reportStep(`${prefix}_brand_refine`, step3Kw);
          await searchGoogle(step3Kw, {
            label: `[${prefix}] after step3 short brand search`,
            afterResultsMinSeconds: 1,
            afterResultsMaxSeconds: 2,
            skipScan: true,
          });
          targetScan = await findTargetResultWithScrolling(siteConfig.targetDomain, step3Kw, true);
          topResults = targetScan.topResults;
          targetResult = targetScan.targetResult;
        }
      }

      // POGO-STICKING / NAVBOOST (Boosts both Top 1-3 AND Top 4-15 striking-distance keywords via Last-Longest-Click)
      const siteRank = targetResult ? targetResult.position : 99;
      const canPogoStick = targetResult && topResults && topResults.length > 1 && siteRank <= 15 && Math.random() < 0.25;

      if (canPogoStick) {
        let competitor = topResults.find(r => r.position < siteRank && !isTargetHost(r.host, siteConfig.targetDomain));
        if (!competitor) {
          competitor = topResults.find(r => r.position !== siteRank && !isTargetHost(r.host, siteConfig.targetDomain));
        }
        if (competitor) {
          try {
            competitorCompared = competitor.host;
            competitorRank = competitor.position;
            console.log(`[pogo-sticking][${prefix}] Site is safe at #${siteRank}. Simulating natural comparison with competitor #${competitor.position} (${competitor.host})...`);
            reportStep('competitor_compare', { host: competitor.host, position: competitor.position });
            await tryClickGoogleResult(competitor, `[${prefix}-competitor]`, {
              searchUrl: await safeGetUrl(),
              allowFallback: false,
            });
            await wait(4000 + Math.floor(Math.random() * 3000));
            await safeMouseWheel(0, 250 + Math.floor(Math.random() * 200));
            await wait(1000);
            console.log(`[pogo-sticking][${prefix}] Bouncing back to Google SERP to pick the winning result (${siteName})...`);
            await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            await wait(2000 + Math.floor(Math.random() * 1500));
            reportStep('competitor_compare_done', { host: competitor.host });
          } catch (pogoErr) {
            console.log(`[pogo-sticking][${prefix}] Warning:`, pogoErr.message || String(pogoErr));
          }
        }
      }

      targetStartUrl = targetResult
        ? cleanUrl(targetResult.url)
        : cleanUrl(keywordMeta?.targetUrl || siteConfig.targetBaseUrl);
      console.log(
        `[${prefix}] open target from Google: ` +
          JSON.stringify({
            foundInGoogle: Boolean(targetResult),
            rank: targetResult ? targetResult.position : null,
            url: targetStartUrl,
          }),
      );

      if (targetResult) {
        try {
          reportStep(`${prefix}_click`, { rank: targetResult.position, url: targetStartUrl });
          await tryClickGoogleResult(targetResult, `[${prefix}]`, {
            searchUrl: await safeGetUrl(),
            allowFallback: true,
          });
          await wait(3000 + Math.floor(Math.random() * 2500));
          const curr = await safeGetUrl();
          if (curr && !curr.includes('google.') && isTargetHost(new URL(curr).hostname, siteConfig.targetDomain)) {
            onTargetSite = true;
          }
        } catch (err) {
          console.log(`[${prefix}] click Google result failed:`, err.message || String(err));
        }
      }
    }
  }

  const currentUrl = await safeGetUrl();
  let finalAuditStartUrl = targetStartUrl;
  if (onTargetSite) {
    finalAuditStartUrl = currentUrl;
  } else {
    console.log(`[${prefix}] not yet on target domain (current: ${currentUrl}), forcing direct navigation to: ${targetStartUrl}`);
    await gotoWithUsableFallback(
      targetStartUrl,
      { waitUntil: 'domcontentloaded', timeout: 45000 },
      `[${prefix}] direct target open`,
    ).catch(() => {});
    finalAuditStartUrl = targetStartUrl;
  }

  // Deep site interaction & buyer micro-conversions on target site (prioritizing newest/planned target URL if Google landed on home/category!)
  const siteAudit = await auditTargetSite(siteConfig, finalAuditStartUrl, keywordMeta?.targetUrl || null);

  reportStep(`${prefix}_audit_done`, {
    siteName,
    visitedCount: siteAudit.visitedPages?.length || 0,
    elapsedMs: siteAudit.elapsedMs,
  });

  return {
    siteKey: prefix,
    siteName,
    trafficChannel,
    searchSource,
    keyword,
    keywordMeta,
    brandRefinedKeyword: brandKeywordUsed,
    competitorCompared,
    competitorRank,
    targetDomain: siteConfig.targetDomain,
    googleRank: targetResult ? targetResult.position : null,
    targetResult,
    topResults,
    siteAudit,
    finalUrl: await safeGetUrl(),
  };
}

async function main() {
  // Auto-dismiss any native JS dialogs (alert/confirm/prompt/beforeunload) so browser NEVER hangs on popups
  try {
    if (typeof page.on === 'function') {
      page.on('dialog', (d) => {
        try { d.dismiss().catch(() => {}); } catch {}
      });
    }
    if (typeof page.addInitScript === 'function') {
      await page.addInitScript(() => {
        try {
          window.alert = () => {};
          window.confirm = () => true;
          window.prompt = () => null;
          window.onbeforeunload = null;
          // Block OS external protocol popups (tel:, zalo:, mailto:) triggered via JS or anchor clicks
          document.addEventListener('click', (ev) => {
            const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
            if (!a) return;
            const href = String(a.getAttribute('href') || '').trim().toLowerCase();
            if (/^(tel:|mailto:|zalo:|viber:|sms:|fb-messenger:)/i.test(href)) {
              ev.preventDefault();
            }
          }, true);
          // Silence Notification permission popups
          if (typeof Notification !== 'undefined') {
            try { Notification.requestPermission = () => Promise.resolve('denied'); } catch {}
          }
        } catch {}
      }).catch(() => {});
    }
  } catch {}

  await maximizeBrowserAndSetVietnamese();
  const config = {
    newsKeywordFilePath: String(param('newsKeywordFilePath') || DEFAULTS.newsKeywordFilePath),
    newsReadMinSeconds: Number(param('newsReadMinSeconds') || DEFAULTS.newsReadMinSeconds),
    newsReadMaxSeconds: Number(param('newsReadMaxSeconds') || DEFAULTS.newsReadMaxSeconds),
    keywordFilePath: String(param('keywordFilePath') || DEFAULTS.keywordFilePath),
    pharmaKeywordFilePath: String(param('pharmaKeywordFilePath') || DEFAULTS.pharmaKeywordFilePath),
    pharmaArticlesPoolPath: String(param('pharmaArticlesPoolPath') || DEFAULTS.pharmaArticlesPoolPath),
    pharmaHighAovPoolPath: String(param('pharmaHighAovPoolPath') || DEFAULTS.pharmaHighAovPoolPath),
    dermaHighAovPoolPath: String(param('dermaHighAovPoolPath') || DEFAULTS.dermaHighAovPoolPath),
    gscKeywordPoolPath: String(param('gscKeywordPoolPath') || DEFAULTS.gscKeywordPoolPath),
    pharmaGscKeywordPoolPath: String(param('pharmaGscKeywordPoolPath') || DEFAULTS.pharmaGscKeywordPoolPath),
    suggestDermaPoolPath: String(param('suggestDermaPoolPath') || DEFAULTS.suggestDermaPoolPath),
    suggestPharmaPoolPath: String(param('suggestPharmaPoolPath') || DEFAULTS.suggestPharmaPoolPath),
    hunterDermaPoolPath: String(param('hunterDermaPoolPath') || DEFAULTS.hunterDermaPoolPath),
    hunterPharmaPoolPath: String(param('hunterPharmaPoolPath') || DEFAULTS.hunterPharmaPoolPath),
    roundKeywordPlanPath: String(param('roundKeywordPlanPath') || DEFAULTS.roundKeywordPlanPath),
    keyword: String(param('defaultKeyword') || DEFAULTS.keyword),
    targetDomain: String(param('targetDomain') || DEFAULTS.targetDomain),
    targetBaseUrl: String(param('targetBaseUrl') || DEFAULTS.targetBaseUrl),
    pharmaTargetDomain: String(param('pharmaTargetDomain') || DEFAULTS.pharmaTargetDomain),
    pharmaTargetBaseUrl: String(param('pharmaTargetBaseUrl') || DEFAULTS.pharmaTargetBaseUrl),
    siteQaMinSeconds: Number(param('siteQaMinSeconds') || DEFAULTS.siteQaMinSeconds),
    siteQaMaxSeconds: Number(param('siteQaMaxSeconds') || DEFAULTS.siteQaMaxSeconds),
    exportPath: String(param('exportPath') || DEFAULTS.exportPath),
    organicChance: param('organicChance') !== undefined ? Number(param('organicChance')) : 0.82,
    directFallbackOnCaptcha: Boolean(param('directFallbackOnCaptcha') || false),
  };

  // Phase 1: Đọc báo Warmup khởi động profile (isolated - lỗi đọc báo không bao giờ được làm hỏng Derma/Pharma)
  let newsWarmup = null;
  try {
    newsWarmup = await warmupNewsRead(config);
  } catch (warmupErr) {
    console.warn('[phase1-warmup] Warning (continuing to Derma/Pharma):', warmupErr?.message || String(warmupErr));
    newsWarmup = { skipped: true, error: warmupErr?.message || String(warmupErr) };
  }

  // Circadian Rhythm (Nhịp sinh học tự nhiên theo giờ VN GMT+7)
  const circadian = getCircadianPhase();
  console.log(`[circadian] Current Phase: ${circadian.label} (Hour: ${circadian.vnHour}h VN)`);
  reportStep('circadian_phase', circadian);

  // Phase 2: Luân phiên thứ tự bơm 2 Web (50% Derma trước rồi Pharma; 50% Pharma trước rồi Derma)
  const isDermaFirst = Math.random() < 0.50;
  const siteOrder = isDermaFirst ? ['derma', 'pharma'] : ['pharma', 'derma'];
  console.log(`[dual-pump] Target Sequence for this profile: ${siteOrder.join(' ➔ ').toUpperCase()}`);
  reportStep('pump_sequence', { sequence: siteOrder, isDermaFirst });

  const dermaConfig = {
    ...config,
    siteKey: 'derma',
    siteName: 'Khải Hoàn Derma',
    targetDomain: config.targetDomain,
    targetBaseUrl: config.targetBaseUrl,
    brandSuffixVi: 'khải hoàn derma',
    brandSuffixEn: 'khai hoan derma',
    brandKeywords: BRAND_KEYWORDS,
    siteQaMinSeconds: config.siteQaMinSeconds,
    siteQaMaxSeconds: config.siteQaMaxSeconds,
  };

  const pharmaConfig = {
    ...config,
    siteKey: 'pharma',
    siteName: 'Khải Hoàn Pharma',
    targetDomain: config.pharmaTargetDomain,
    targetBaseUrl: config.pharmaTargetBaseUrl,
    brandSuffixVi: 'khải hoàn pharma',
    brandSuffixEn: 'khai hoan pharma',
    brandKeywords: PHARMA_BRAND_KEYWORDS,
    siteQaMinSeconds: config.siteQaMinSeconds,
    siteQaMaxSeconds: config.siteQaMaxSeconds,
  };

  let dermaResult = null;
  let pharmaResult = null;
  let captchaFallbackTriggered = false;

  // Phase 2 isolated: on Google CAPTCHA, NEVER solve/bypass CAPTCHA.
  // - If directFallbackOnCaptcha is false (Attempt 1), fail fast so outer controller immediately switches profile to System Chrome + Home Network.
  // - If directFallbackOnCaptcha is true (System Chrome + Home Network), immediately switch away from Google to Pure-Direct visit on Derma/Pharma so session completes cleanly!
  const runSiteWithRetry = async (siteKey, siteCfg) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const effectiveCfg = captchaFallbackTriggered ? { ...siteCfg, forcePureDirect: true } : siteCfg;
        return await pumpSiteTraffic(siteKey, effectiveCfg);
      } catch (siteErr) {
        const errMsg = siteErr?.message || String(siteErr);
        console.warn(`[dual-pump][${siteKey}] Attempt ${attempt}/2 failed: ${errMsg}`);
        if (/GOOGLE_CAPTCHA_DETECTED/i.test(errMsg)) {
          if (config.directFallbackOnCaptcha) {
            captchaFallbackTriggered = true;
            console.log(`[dual-pump][${siteKey}] Google CAPTCHA encountered -> skipping Google Search (no bypass) & switching directly to ${siteCfg.targetDomain}`);
            try {
              return await pumpSiteTraffic(siteKey, { ...siteCfg, forcePureDirect: true });
            } catch (directErr) {
              return {
                siteKey,
                siteName: siteCfg.siteName,
                targetDomain: siteCfg.targetDomain,
                error: directErr?.message || String(directErr),
              };
            }
          }
          // Attempt 1: fail fast without hammering Google again on the same IP
          return {
            siteKey,
            siteName: siteCfg.siteName,
            targetDomain: siteCfg.targetDomain,
            error: errMsg,
          };
        }
        if (attempt === 1) {
          await wait(3000 + Math.floor(Math.random() * 2000));
        } else {
          return {
            siteKey,
            siteName: siteCfg.siteName,
            targetDomain: siteCfg.targetDomain,
            error: errMsg,
          };
        }
      }
    }
    return null;
  };

  for (let i = 0; i < siteOrder.length; i++) {
    const siteKey = siteOrder[i];
    await waitRandomSeconds(`[phase] transition to ${siteKey}`, 10, 18);

    if (siteKey === 'derma') {
      dermaResult = await runSiteWithRetry('derma', dermaConfig);
    } else {
      pharmaResult = await runSiteWithRetry('pharma', pharmaConfig);
    }

    // Fail-fast on Attempt 1 if first site hit Google CAPTCHA so outer controller escalates to System Chrome + Home Network right away
    if (!config.directFallbackOnCaptcha) {
      const justRan = siteKey === 'derma' ? dermaResult : pharmaResult;
      if (justRan?.error && /GOOGLE_CAPTCHA_DETECTED/i.test(justRan.error)) {
        throw new Error(justRan.error);
      }
    }
  }

  // If BOTH sites failed completely, throw so outer bot worker can close browser & escalate cleanly
  if (dermaResult?.error && pharmaResult?.error) {
    throw new Error(`Both sites failed — Derma: ${dermaResult.error} | Pharma: ${pharmaResult.error}`);
  }

  // Phase 3: Google NavBoost Session Termination (skip cleanly if Google CAPTCHA occurred on this session)
  let navboostFulfillment = null;
  if (!captchaFallbackTriggered) {
    try {
      await waitRandomSeconds('[phase] before navboost fulfillment', 8, 15);
      navboostFulfillment = await performSearchIntentFulfillment(config);
    } catch (navErr) {
      console.warn('[phase3-navboost] Warning (ignored so session completes cleanly):', navErr?.message || String(navErr));
      navboostFulfillment = { executed: false, error: navErr?.message || String(navErr) };
    }
  } else {
    navboostFulfillment = { executed: false, skippedReason: 'direct_after_captcha_skip' };
  }

  const output = {
    device: CURRENT_DEVICE,
    circadian,
    siteOrder,
    newsWarmup,
    derma: dermaResult,
    pharma: pharmaResult,
    // Top-level backward compatibility fields
    trafficChannel: dermaResult?.trafficChannel,
    searchSource: dermaResult?.searchSource,
    keyword: dermaResult?.keyword,
    keywordMeta: dermaResult?.keywordMeta,
    brandRefinedKeyword: dermaResult?.brandRefinedKeyword,
    competitorCompared: dermaResult?.competitorCompared,
    competitorRank: dermaResult?.competitorRank,
    targetDomain: config.targetDomain,
    googleRank: dermaResult?.googleRank,
    targetResult: dermaResult?.targetResult,
    topResults: dermaResult?.topResults,
    siteAudit: dermaResult?.siteAudit,
    navboostFulfillment,
    finalUrl: await safeGetUrl(),
    title: await safeGetTitle(),
    finishedAt: new Date().toISOString(),
  };

  console.log(JSON.stringify(output, null, 2));
  await omni.file.export(output, {
    path: config.exportPath,
    format: 'json',
    onConflict: 'overwrite',
  });
}

await main();
