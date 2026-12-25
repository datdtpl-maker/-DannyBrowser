import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type GscKeywordStrategy = 'opportunity' | 'low_clicks' | 'bottom';

export type GscConfig = {
  enabled: boolean;
  siteUrl: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accessToken: string;
  keywordPoolPath: string;
  days: number;
  rowLimit: number;
  minImpressions: number;
  maxClicks: number;
  maxCtr: number;
  maxPosition: number;
  syncMaxAgeHours: number;
  strategy: GscKeywordStrategy;
};

type SearchAnalyticsRow = {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
};

type KeywordPoolItem = {
  keyword: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  score: number;
};

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
  return fallback;
}

function parsePositiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeStrategy(value: string | undefined): GscKeywordStrategy {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'low_clicks' || normalized === 'bottom') return normalized;
  return 'opportunity';
}

function isoDateDaysAgo(daysAgo: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

const STOP_QUERIES = [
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
  'uống có tác dụng gì',
  'có tốt không',
];

const COMPETITOR_BRANDS = [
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

function isUsefulKeyword(keyword: string, siteType: 'derma' | 'pharma' = 'derma') {
  const normalized = keyword.trim().toLowerCase();
  if (normalized.length < 5 || normalized.length > 120) return false;
  if (/^https?:\/\//i.test(normalized)) return false;
  if (/^[\d\s.,:/\\-]+$/.test(normalized)) return false;
  // Prevent cross-brand GSC bleed between the 2 sister sites
  if (siteType === 'derma' && /\bpharma\b|khaihoanpharma/i.test(normalized)) return false;
  if (siteType === 'pharma' && /\bderma\b|khaihoanderma|treamax/i.test(normalized)) return false;

  // Must have at least 2 words
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;

  // Filter exact stop queries or queries where the whole query is just a stop query
  if (STOP_QUERIES.some((stop) => normalized === stop || normalized.startsWith(stop + ' ') || normalized.endsWith(' ' + stop))) {
    // Only allow if it explicitly mentions brand
    if (!/treamax|khải hoàn|khai hoan/i.test(normalized)) {
      return false;
    }
  }

  // Filter competitor brands (for Derma; Pharma sells some OTC/dermatology brands directly)
  if (siteType === 'derma' && COMPETITOR_BRANDS.some((comp) => normalized.includes(comp))) {
    return false;
  }

  if (siteType === 'pharma') {
    if (/\b(derma|skincare|vĩnh long|vinh long|german|long châu|long chau|pharmacity|an khang|show me|cho link)\b/i.test(normalized)) return false;
    if (/thuốc này|sản phẩm này|là thuốc gì|bôi mặt dc|ảnh thuốc|nhà thuốc khải hoàn 1/i.test(normalized)) return false;
    if (/^(giá thuốc|thuốc bôi|thuốc gì|mụn ẩn|bayer thuốc)$/i.test(normalized)) return false;
    const isPharmaRelevant = /khải hoàn|khai hoan|pharma|thuốc|viên|uống|bôi|gel|kem|dầu gội|siro|vitamin|kẽm|omega|isotretinoin|acuroff|nautamine|selsun|derma forte|adapalene|bepanthen|ketoconazole|mụn|nám|dị ứng|ho|sốt|cảm|huyết áp|nhà thuốc|dược|lotion|deriva|tổ yến|to yến|colchicine|collagen|elasten|glutathion|codeage|elevit|lineabon|quasix|magnesium|magie|webber|canxi|calcium|mason|glucosamin|optimum|bioperine|skinlite|klena|munderm|acnotin|imiquad|bioamicus|peginpol|an cung|giải rượu|condition|sildenafil|nizoral/i.test(normalized);
    return isPharmaRelevant;
  }

  // Must be relevant to Khải Hoàn Derma's products / core skincare categories
  const isRelevant = /treamax|khải hoàn|khai hoan|trị nám|trị mụn|phục hồi|b5|niacinamide|aha|chống nắng|rửa mặt|retinol|cleanser|melasma|peel|sáng da|mụn ẩn|mụn viêm|tẩy trang|dưỡng ẩm|serum|tretinoin/i.test(normalized);
  if (!isRelevant) {
    return false;
  }

  return true;
}

function scoreRow(row: Required<Pick<SearchAnalyticsRow, 'clicks' | 'impressions' | 'ctr' | 'position'>>) {
  const ctrGap = Math.max(0.01, 0.12 - row.ctr);
  const clickGap = Math.max(1, row.impressions - row.clicks * 8);
  const positionWeight = row.position <= 10 ? 1 : 1 / (1 + (row.position - 10) / 12);
  return Number((clickGap * ctrGap * positionWeight).toFixed(4));
}

export function loadGscConfig(): GscConfig {
  return {
    enabled: parseBoolean(process.env.GSC_ENABLED, false),
    siteUrl: process.env.GSC_SITE_URL?.trim() || 'https://khaihoanderma.com/',
    clientId: process.env.GSC_CLIENT_ID?.trim() || '',
    clientSecret: process.env.GSC_CLIENT_SECRET?.trim() || '',
    refreshToken: process.env.GSC_REFRESH_TOKEN?.trim() || '',
    accessToken: process.env.GSC_ACCESS_TOKEN?.trim() || '',
    keywordPoolPath:
      process.env.GSC_KEYWORD_POOL_PATH?.trim() ||
      'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords.json',
    days: Math.floor(parsePositiveNumber(process.env.GSC_DAYS, 90)),
    rowLimit: Math.min(25_000, Math.floor(parsePositiveNumber(process.env.GSC_ROW_LIMIT, 25_000))),
    minImpressions: parsePositiveNumber(process.env.GSC_MIN_IMPRESSIONS, 3),
    maxClicks: parsePositiveNumber(process.env.GSC_MAX_CLICKS, 50),
    maxCtr: parsePositiveNumber(process.env.GSC_MAX_CTR, 0.15),
    maxPosition: parsePositiveNumber(process.env.GSC_MAX_POSITION, 30),
    syncMaxAgeHours: parsePositiveNumber(process.env.GSC_SYNC_MAX_AGE_HOURS, 168),
    strategy: normalizeStrategy(process.env.GSC_KEYWORD_STRATEGY),
  };
}

export async function getGscAccessToken(config = loadGscConfig()) {
  if (config.accessToken) return config.accessToken;
  if (!config.clientId || !config.clientSecret || !config.refreshToken) {
    throw new Error('Thieu GSC_CLIENT_ID, GSC_CLIENT_SECRET hoac GSC_REFRESH_TOKEN.');
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token',
  });
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const payload = (await response.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error(`Khong lay duoc GSC access token: ${payload.error_description || payload.error || response.status}`);
  }
  return payload.access_token;
}

export async function fetchGscQueryRows(config = loadGscConfig()) {
  const accessToken = await getGscAccessToken(config);
  const endDate = isoDateDaysAgo(3);
  const startDate = isoDateDaysAgo(config.days + 3);
  const body = {
    startDate,
    endDate,
    dimensions: ['query'],
    searchType: 'web',
    rowLimit: config.rowLimit,
    startRow: 0,
  };

  const site = encodeURIComponent(config.siteUrl);
  const response = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as { rows?: SearchAnalyticsRow[]; error?: { message?: string } };
  if (!response.ok) {
    throw new Error(`GSC query loi: ${payload.error?.message || response.status}`);
  }
  return payload.rows || [];
}

export function buildKeywordPool(rows: SearchAnalyticsRow[], config = loadGscConfig(), siteType: 'derma' | 'pharma' = 'derma') {
  const seen = new Set<string>();
  const candidates: KeywordPoolItem[] = rows
    .map((row) => {
      const keyword = String(row.keys?.[0] || '')
        .replace(/\([^)]*(?:hop|hộp|vien|viên|tuyp|tuýp|chai|ml|gr|gói)[^)]*\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const clicks = Number(row.clicks || 0);
      const impressions = Number(row.impressions || 0);
      const ctr = Number(row.ctr || 0);
      const position = Number(row.position || 0);
      return { keyword, clicks, impressions, ctr, position, score: scoreRow({ clicks, impressions, ctr, position }) };
    })
    .filter((item) => {
      if (!isUsefulKeyword(item.keyword, siteType)) return false;
      const key = item.keyword.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .filter((item) => item.impressions >= config.minImpressions)
    .filter((item) => item.clicks <= config.maxClicks)
    .filter((item) => item.ctr <= config.maxCtr)
    .filter((item) => item.position > 0 && item.position <= config.maxPosition);

  if (config.strategy === 'bottom') {
    candidates.sort((a, b) => a.clicks - b.clicks || b.impressions - a.impressions || a.position - b.position);
  } else if (config.strategy === 'low_clicks') {
    candidates.sort((a, b) => a.clicks - b.clicks || b.score - a.score);
  } else {
    candidates.sort((a, b) => b.score - a.score || b.impressions - a.impressions);
  }

  return candidates.slice(0, 300);
}

async function readExistingPoolMeta(path: string) {
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw) as { generatedAt?: string; count?: number };
    const generatedAt = parsed.generatedAt ? new Date(parsed.generatedAt) : null;
    if (!generatedAt || Number.isNaN(generatedAt.getTime())) return null;
    return {
      generatedAt,
      count: Number(parsed.count || 0),
      ageHours: (Date.now() - generatedAt.getTime()) / 3_600_000,
    };
  } catch {
    return null;
  }
}

export async function syncGscKeywordPool(config = loadGscConfig(), siteType: 'derma' | 'pharma' = 'derma') {
  if (!config.enabled) {
    return { skipped: true as const, reason: 'GSC_ENABLED=false', path: config.keywordPoolPath };
  }

  const existing = await readExistingPoolMeta(config.keywordPoolPath);
  if (existing && existing.ageHours < config.syncMaxAgeHours) {
    return {
      skipped: true as const,
      reason: `Keyword pool is fresh (${existing.ageHours.toFixed(1)}h < ${config.syncMaxAgeHours}h)`,
      path: config.keywordPoolPath,
      count: existing.count,
      generatedAt: existing.generatedAt.toISOString(),
    };
  }

  const rows = await fetchGscQueryRows(config);
  const keywords = buildKeywordPool(rows, config, siteType);
  const output = {
    generatedAt: new Date().toISOString(),
    source: 'google-search-console',
    siteUrl: config.siteUrl,
    strategy: config.strategy,
    filters: {
      days: config.days,
      minImpressions: config.minImpressions,
      maxClicks: config.maxClicks,
      maxCtr: config.maxCtr,
      maxPosition: config.maxPosition,
      syncMaxAgeHours: config.syncMaxAgeHours,
    },
    count: keywords.length,
    keywords,
  };

  await mkdir(dirname(config.keywordPoolPath), { recursive: true });
  await writeFile(config.keywordPoolPath, JSON.stringify(output, null, 2), 'utf8');

  return {
    skipped: false as const,
    path: config.keywordPoolPath,
    count: keywords.length,
    preview: keywords.slice(0, 10).map((item) => item.keyword),
  };
}

export async function syncPharmaGscKeywordPool(baseConfig = loadGscConfig()) {
  const pharmaConfig: GscConfig = {
    ...baseConfig,
    siteUrl: process.env.GSC_PHARMA_SITE_URL?.trim() || 'https://khaihoanpharma.com/',
    keywordPoolPath:
      process.env.GSC_PHARMA_KEYWORD_POOL_PATH?.trim() ||
      'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords-pharma.json',
    minImpressions: 1,
    maxPosition: Math.max(baseConfig.maxPosition, 50),
  };
  return syncGscKeywordPool(pharmaConfig, 'pharma');
}
