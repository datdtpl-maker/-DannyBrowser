// TypeScript (Node.js ESM, Windows) — Pre-analyzed rotating 30-profile Round Keyword Planner & Lookahead Prefetcher

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { syncAllSiteProductsIfStale } from './sync-pharma-products.js';
import { syncAllGoogleSuggestIfStale } from './sync-google-suggest.js';
import {
  syncAllKeywordHunterIfStale,
  evaluatePendingHunterQueueWithDeepSeek,
  HUNTER_DERMA_PATH,
  HUNTER_PHARMA_PATH,
} from './sync-keyword-hunter.js';

export const ROUND_PLAN_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\round-keyword-plan.json';
export const NEXT_ROUND_PLAN_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\round-keyword-plan-next.json';
export const ROUND_STATE_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\round-keyword-state.json';
export const KEYWORD_FEEDBACK_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keyword-feedback.json';
const NEWEST_DERMA_CACHE_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\newest-products-derma.json';
const NEWEST_PHARMA_CACHE_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\newest-products-pharma.json';

const DERMA_KEY_TXT = 'C:\\Users\\Admin\\Desktop\\key_derma\\keyderma.txt';
const PHARMA_KEY_TXT = 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma.txt';
const DERMA_HIGH_AOV_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\derma-high-aov-products.json';
const PHARMA_HIGH_AOV_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-high-aov-products.json';
const PHARMA_ARTICLES_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-articles.json';
const DERMA_GSC_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords.json';
const PHARMA_GSC_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\gsc-keywords-pharma.json';
const DERMA_SUGGEST_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-derma.json';
const PHARMA_SUGGEST_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-pharma.json';
const DEFAULT_MCP_URL = 'http://192.168.1.67:8080/mcp';

const DERMA_BRAND_POOL = [
  'khải hoàn derma',
  'mỹ phẩm khải hoàn derma',
  'khaihoanderma.com',
  'nhà thuốc khải hoàn skincare',
  'treamax khải hoàn derma',
  'kem trị mụn khải hoàn derma',
  'khải hoàn derma phan thiết',
  'dược mỹ phẩm khải hoàn derma',
  'mỹ phẩm chăm sóc da khải hoàn derma',
  'khai hoan skincare',
  'treamax phan thiết',
  'khải hoàn derma bình thuận',
];

const PHARMA_BRAND_POOL = [
  'khải hoàn pharma',
  'khaihoanpharma.com',
  'nhà thuốc khải hoàn pharma',
  'dược phẩm khải hoàn pharma',
  'khải hoàn pharma phan thiết',
  'nhà thuốc khải hoàn bình thuận',
  'khải hoàn pharma uy tín',
  'mua thuốc khải hoàn pharma',
];

export type PlannedSiteTask = {
  keyword: string;
  source: 'newest_product' | 'product_high_aov' | 'product_catalog' | 'hunter_gold' | 'pharma_article' | 'gsc_high_score' | 'suggest' | 'brand';
  isBrand: boolean;
  targetUrl?: string | null;
  score?: number;
};

export type RoundKeywordPlan = {
  round: number;
  generatedAt: string;
  profileCount: number;
  summary: {
    derma: Record<string, number>;
    pharma: Record<string, number>;
    uniqueDermaKeywords: number;
    uniquePharmaKeywords: number;
    pharmaArticlesPlanned: number;
  };
  slotsByProfileId: Record<
    string,
    {
      profileId: number;
      slotIndex: number;
      derma: PlannedSiteTask;
      pharma: PlannedSiteTask;
    }
  >;
};

type RotationState = {
  cursors: Record<string, number>;
  lastRoundPrepared: number;
  lastHarvestAt: number;
  harvestedSeeds: string[];
  updatedAt: string;
};

const DEFAULT_STATE: RotationState = {
  cursors: {},
  lastRoundPrepared: 0,
  lastHarvestAt: 0,
  harvestedSeeds: [],
  updatedAt: '',
};

type KeywordFeedbackEntry = {
  keyword: string;
  site: 'derma' | 'pharma';
  hits: number;
  misses: number;
  consecutiveMisses: number;
  bestRank: number;
  lastRank: number;
  cooldownUntil: number;
  updatedAt: string;
};

type KeywordFeedbackDb = {
  updatedAt: string;
  entries: Record<string, KeywordFeedbackEntry>;
};

let activePrefetchPromise: Promise<RoundKeywordPlan | null> | null = null;
let feedbackWriteChain: Promise<void> = Promise.resolve();
const COOLDOWN_7_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function sanitizeQueryText(raw: string): string {
  return String(raw || '')
    .replace(/\bở đầu\b/gi, 'ở đâu')
    .replace(/\bgiả bao nhiêu\b/gi, 'giá bao nhiêu')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCleanPlannedKeyword(kw: string): boolean {
  if (!kw || kw.length < 5 || kw.length > 95) return false;
  if (/(cây trồng|nông nghiệp|phân bón|thú y|vivo|oppo|iqoo|realme|giáng sinh|20\/11|long châu|pharmacity|\.\.\.)/i.test(kw)) {
    return false;
  }
  return true;
}

async function loadFeedbackDb(): Promise<KeywordFeedbackDb> {
  const parsed = await readJsonSafe<Partial<KeywordFeedbackDb>>(KEYWORD_FEEDBACK_PATH, {});
  return {
    updatedAt: String(parsed.updatedAt || ''),
    entries: parsed.entries && typeof parsed.entries === 'object' ? { ...parsed.entries } : {},
  };
}

/**
 * Closed-loop SERP feedback recorder called by telegram-bot.ts after every Organic session.
 * - Hits reset consecutiveMisses & track bestRank (boosts rising winners in future rounds).
 * - 2+ consecutive SERP misses put the dead keyword on a 7-day cooldown automatically!
 */
export function recordKeywordSerpFeedback(
  site: 'derma' | 'pharma',
  rawKeyword: string,
  meta: { foundOnSerp: boolean; rank?: number },
): Promise<void> {
  const clean = sanitizeQueryText(rawKeyword);
  if (!clean || clean.length < 4) return Promise.resolve();
  const key = `${site}:${normKey(clean)}`;

  // Serialize all concurrent worker writes + atomic rename so 5 parallel threads never corrupt keyword-feedback.json
  feedbackWriteChain = feedbackWriteChain
    .catch(() => {})
    .then(async () => {
      try {
        const db = await loadFeedbackDb();
        const prev: KeywordFeedbackEntry = db.entries[key] || {
          keyword: clean,
          site,
          hits: 0,
          misses: 0,
          consecutiveMisses: 0,
          bestRank: 0,
          lastRank: 0,
          cooldownUntil: 0,
          updatedAt: '',
        };
        const rank = Number(meta.rank || 0);
        if (meta.foundOnSerp || rank > 0) {
          prev.hits++;
          prev.consecutiveMisses = 0;
          prev.cooldownUntil = 0;
          prev.lastRank = rank;
          if (rank > 0 && (prev.bestRank === 0 || rank < prev.bestRank)) prev.bestRank = rank;
        } else {
          prev.misses++;
          prev.consecutiveMisses++;
          prev.lastRank = 0;
          if (prev.consecutiveMisses >= 2) {
            prev.cooldownUntil = Date.now() + COOLDOWN_7_DAYS_MS;
            console.log(`[keyword-feedback][${site}] Cooldown 7d for dead keyword (${prev.consecutiveMisses} consecutive misses): "${clean}"`);
          }
        }
        prev.updatedAt = new Date().toISOString();
        db.entries[key] = prev;
        db.updatedAt = prev.updatedAt;
        await mkdir(dirname(KEYWORD_FEEDBACK_PATH), { recursive: true });
        const tmpPath = `${KEYWORD_FEEDBACK_PATH}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf8');
        await rename(tmpPath, KEYWORD_FEEDBACK_PATH);
      } catch {}
    });

  return feedbackWriteChain;
}

function normKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function readKeywordLines(filePath: string): Promise<string[]> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4 && !l.startsWith('#'));
  } catch {
    return [];
  }
}

async function loadState(): Promise<RotationState> {
  const parsed = await readJsonSafe<Partial<RotationState>>(ROUND_STATE_PATH, {});
  return {
    cursors: parsed.cursors && typeof parsed.cursors === 'object' ? { ...parsed.cursors } : {},
    lastRoundPrepared: Number(parsed.lastRoundPrepared || 0),
    lastHarvestAt: Number(parsed.lastHarvestAt || 0),
    harvestedSeeds: Array.isArray(parsed.harvestedSeeds) ? parsed.harvestedSeeds.slice(-60) : [],
    updatedAt: String(parsed.updatedAt || ''),
  };
}

async function saveState(state: RotationState): Promise<void> {
  state.updatedAt = new Date().toISOString();
  await mkdir(dirname(ROUND_STATE_PATH), { recursive: true });
  await writeFile(ROUND_STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
}

function takeRotatingUnique<T>(
  pool: T[],
  count: number,
  cursorKey: string,
  state: RotationState,
  usedKeys: Set<string>,
  getKey: (item: T) => string,
): T[] {
  if (pool.length === 0 || count <= 0) return [];
  const start = Number(state.cursors[cursorKey] || 0) % pool.length;
  const picked: T[] = [];
  let cursor = start;
  let scanned = 0;

  while (picked.length < count && scanned < pool.length) {
    const item = pool[cursor % pool.length];
    cursor = (cursor + 1) % pool.length;
    scanned++;
    const k = normKey(getKey(item));
    if (!k || usedKeys.has(k)) continue;
    usedKeys.add(k);
    picked.push(item);
  }

  state.cursors[cursorKey] = cursor;
  return picked;
}

const BUYER_INTENT_MODIFIERS = [
  'giá bao nhiêu',
  'chính hãng',
  'review',
  'cách dùng',
  'mua ở đâu',
  'có tốt không',
];

function buildProductQueryFromTitle(title: string, site: 'derma' | 'pharma', idx: number): string {
  const cleaned = String(title || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[–—|:,/]+/g, ' ')
    // Strip Vietnamese Pharma/Derma boilerplate prefixes so the REAL product/brand name stays intact!
    .replace(
      /^(hàng\s+hãng|thực\s+phẩm\s+bảo\s+vệ\s+sức\s+khỏe|hỗ\s+trợ\s+(?:đẹp\s+da\s+chống\s+lão\s+hóa|trắng\s+da\s+giảm\s+sạm\s+nám|bổ\s+sung\s+magie|bổ\s+sung|tăng\s+cường\s+sức\s+đề\s+kháng\s+cho\s+bé|tăng\s+cường\s+sức\s+đề\s+kháng|giảm\s+triệu\s+chứng\s+rối\s+loạn\s+tiêu\s+hóa\s+đại\s+tràng)|bổ\s+sung\s+canxi\s+hữu\s+cơ\s+cho\s+cơ\s+thể|review\s+chi\s+tiết)\s+/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const words = (cleaned || String(title || '')).split(/\s+/).slice(0, 6).join(' ');
  // Natural SEO mix: ~65% pure Non-Brand buyer-intent queries (pulls organic non-brand ranking + triggers 2-step NavBoost)
  // and ~35% Brand-Assisted queries (locks 100% SERP hit & branded authority)
  if (idx % 3 === 0) {
    const suffix = site === 'pharma' ? 'Khải Hoàn Pharma' : 'Khải Hoàn Derma';
    return `${words} ${suffix}`.trim();
  }
  const mod = BUYER_INTENT_MODIFIERS[idx % BUYER_INTENT_MODIFIERS.length];
  return idx % 2 === 0 ? `${words} ${mod}`.trim() : words;
}

function decodeBasicHtml(s: string): string {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fetches Top 16 NEWEST published products directly from WP REST API (cached 6h on disk)
 * so newly added Derma & Pharma products immediately receive high-priority search & dwell velocity!
 */
async function loadNewestProducts(site: 'derma' | 'pharma'): Promise<Array<{ id: number; title: string; url: string }>> {
  const cachePath = site === 'pharma' ? NEWEST_PHARMA_CACHE_PATH : NEWEST_DERMA_CACHE_PATH;
  const cached = await readJsonSafe<{ syncedAt?: string; items?: Array<{ id: number; title: string; url: string }> } | null>(cachePath, null);
  const sixHoursMs = 6 * 60 * 60 * 1000;
  if (cached?.syncedAt && Array.isArray(cached.items) && cached.items.length > 0 && Date.now() - Date.parse(cached.syncedAt) < sixHoursMs) {
    return cached.items;
  }

  const domain = site === 'pharma' ? 'khaihoanpharma.com' : 'khaihoanderma.com';
  try {
    const res = await fetch(
      `https://${domain}/wp-json/wp/v2/product?per_page=16&orderby=date&order=desc&_fields=id,title,link`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36' },
        signal: AbortSignal.timeout(12000),
      },
    );
    if (res.ok) {
      const data = (await res.json()) as Array<{ id?: number; title?: { rendered?: string }; link?: string }>;
      const items = (Array.isArray(data) ? data : [])
        .map((x) => ({
          id: Number(x.id || 0),
          title: decodeBasicHtml(x.title?.rendered || ''),
          url: String(x.link || '').trim(),
        }))
        .filter((x) => x.title && x.url);
      if (items.length > 0) {
        await mkdir(dirname(cachePath), { recursive: true });
        await writeFile(cachePath, JSON.stringify({ syncedAt: new Date().toISOString(), site, count: items.length, items }, null, 2), 'utf8');
        return items;
      }
    }
  } catch {}
  return cached?.items || [];
}

async function loadPools() {
  const [
    dermaNewestRaw,
    pharmaNewestRaw,
    dermaTxt,
    pharmaTxt,
    dermaAovJson,
    pharmaAovJson,
    pharmaArticlesJson,
    dermaHunterJson,
    pharmaHunterJson,
    dermaGscJson,
    pharmaGscJson,
    dermaSuggestJson,
    pharmaSuggestJson,
  ] = await Promise.all([
    loadNewestProducts('derma'),
    loadNewestProducts('pharma'),
    readKeywordLines(DERMA_KEY_TXT),
    readKeywordLines(PHARMA_KEY_TXT),
    readJsonSafe<any>(DERMA_HIGH_AOV_PATH, []),
    readJsonSafe<any>(PHARMA_HIGH_AOV_PATH, []),
    readJsonSafe<any>(PHARMA_ARTICLES_PATH, { articles: [] }),
    readJsonSafe<any>(HUNTER_DERMA_PATH, { keywords: [] }),
    readJsonSafe<any>(HUNTER_PHARMA_PATH, { keywords: [] }),
    readJsonSafe<any>(DERMA_GSC_PATH, { keywords: [] }),
    readJsonSafe<any>(PHARMA_GSC_PATH, { keywords: [] }),
    readJsonSafe<any>(DERMA_SUGGEST_PATH, { keywords: [] }),
    readJsonSafe<any>(PHARMA_SUGGEST_PATH, { keywords: [] }),
  ]);

  const toNewestTasks = (items: Array<{ id: number; title: string; url: string }>, site: 'derma' | 'pharma'): PlannedSiteTask[] =>
    items
      .map((x, idx) => ({
        keyword: sanitizeQueryText(buildProductQueryFromTitle(x.title, site, idx)),
        source: 'newest_product' as const,
        isBrand: false,
        targetUrl: x.url,
        score: 10 - idx * 0.1,
      }))
      .filter((x) => isCleanPlannedKeyword(x.keyword));

  // Rank Google Search Console keywords by Google High-Score Priority:
  // Striking Distance (pos 1..15) + high impressions + high GSC score float strictly to the top!
  const toGscHighScoreList = (raw: any): PlannedSiteTask[] => {
    const arr = Array.isArray(raw) ? raw : (raw?.keywords || raw?.items || []);
    return arr
      .map((x: any) => {
        const kw = sanitizeQueryText(typeof x === 'string' ? x : String(x?.keyword || x?.query || ''));
        if (!isCleanPlannedKeyword(kw)) return null;
        const gscScore = Number(x?.score || 0);
        const impr = Number(x?.impressions || 0);
        const pos = Number(x?.position || 50);
        // Striking-distance boost: Top 1-10 gets +10, Top 11-20 gets +5
        const posBoost = pos > 0 && pos <= 10 ? 10 : pos <= 20 ? 5 : 1;
        const priorityScore = gscScore * 2 + Math.log10(impr + 1) * 4 + posBoost;
        return {
          keyword: kw,
          source: 'gsc_high_score' as const,
          isBrand: false,
          score: Number(priorityScore.toFixed(2)),
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => (b.score || 0) - (a.score || 0)) as PlannedSiteTask[];
  };

  const toAovTasks = (raw: any, site: 'derma' | 'pharma'): PlannedSiteTask[] => {
    const arr = Array.isArray(raw) ? raw : (raw?.products || raw?.items || []);
    return arr
      .map((x: any, idx: number) => {
        const title = String(x?.title || x?.name || '').trim();
        const url = String(x?.url || x?.link || '').trim() || null;
        if (!title) return null;
        return {
          keyword: sanitizeQueryText(buildProductQueryFromTitle(title, site, idx)),
          source: 'product_high_aov' as const,
          isBrand: false,
          targetUrl: url,
        };
      })
      .filter((x: PlannedSiteTask | null) => Boolean(x && isCleanPlannedKeyword(x.keyword))) as PlannedSiteTask[];
  };

  const toSimpleList = (raw: any, source: PlannedSiteTask['source']): PlannedSiteTask[] => {
    const arr = Array.isArray(raw) ? raw : (raw?.keywords || raw?.items || []);
    return arr
      .map((x: any) => {
        const kw = sanitizeQueryText(typeof x === 'string' ? x : String(x?.keyword || x?.query || ''));
        if (!isCleanPlannedKeyword(kw)) return null;
        return {
          keyword: kw,
          source,
          isBrand: false,
          score: Number(x?.score || x?.opportunity_score || 0) || undefined,
        };
      })
      .filter(Boolean) as PlannedSiteTask[];
  };

  const dermaHighAov = toAovTasks(dermaAovJson, 'derma');
  const dermaCatalog: PlannedSiteTask[] = dermaTxt
    .map((kw) => sanitizeQueryText(kw))
    .filter(isCleanPlannedKeyword)
    .map((kw) => ({
      keyword: kw,
      source: 'product_catalog',
      isBrand: false,
    }));

  const pharmaHighAov = toAovTasks(pharmaAovJson, 'pharma');
  const pharmaCatalog: PlannedSiteTask[] = pharmaTxt
    .map((kw) => sanitizeQueryText(kw))
    .filter(isCleanPlannedKeyword)
    .map((kw) => ({
      keyword: kw,
      source: 'product_catalog',
      isBrand: false,
    }));

  const articlesArr = Array.isArray(pharmaArticlesJson?.articles) ? pharmaArticlesJson.articles : [];
  const pharmaArticles: PlannedSiteTask[] = articlesArr
    .map((a: any, idx: number) => {
      const kws = Array.isArray(a?.keywords) ? a.keywords : [];
      // ~65% natural non-brand article query (kws[0]) + ~35% brand-assisted (kws[1])
      const chosenKw = idx % 3 === 0 ? (kws[1] || kws[0] || a?.title || '') : (kws[0] || a?.title || '');
      const kw = sanitizeQueryText(String(chosenKw));
      const url = String(a?.link || a?.url || '').trim();
      if (!kw || !url) return null;
      return {
        keyword: kw,
        source: 'pharma_article' as const,
        isBrand: false,
        targetUrl: url,
      };
    })
    .filter(Boolean) as PlannedSiteTask[];

  return {
    dermaNewest: toNewestTasks(dermaNewestRaw, 'derma'),
    dermaHighAov,
    dermaCatalog,
    dermaHunter: toSimpleList(dermaHunterJson, 'hunter_gold'),
    dermaGsc: toGscHighScoreList(dermaGscJson),
    dermaSuggest: toSimpleList(dermaSuggestJson, 'suggest'),
    pharmaNewest: toNewestTasks(pharmaNewestRaw, 'pharma'),
    pharmaHighAov,
    pharmaCatalog,
    pharmaArticles,
    pharmaHunter: toSimpleList(pharmaHunterJson, 'hunter_gold'),
    pharmaGsc: toGscHighScoreList(pharmaGscJson),
    pharmaSuggest: toSimpleList(pharmaSuggestJson, 'suggest'),
  };
}

async function buildPlanForRound(round: number, profileIds: number[], state: RotationState): Promise<RoundKeywordPlan> {
  const [pools, feedbackDb] = await Promise.all([loadPools(), loadFeedbackDb()]);
  const now = Date.now();
  const filterByFeedback = (site: 'derma' | 'pharma', list: PlannedSiteTask[]): PlannedSiteTask[] => {
    const active = list.filter((item) => {
      const fb = feedbackDb.entries[`${site}:${normKey(item.keyword)}`];
      return !(fb && fb.cooldownUntil > now);
    });
    const base = active.length >= 4 ? active : list;
    // Gently float proven SERP winners (Top 1-15 with >=1 hit) earlier without breaking rotation
    return [...base].sort((a, b) => {
      const fa = feedbackDb.entries[`${site}:${normKey(a.keyword)}`];
      const fb = feedbackDb.entries[`${site}:${normKey(b.keyword)}`];
      const winA = fa && fa.hits > 0 && fa.bestRank > 0 && fa.bestRank <= 15 ? 1 : 0;
      const winB = fb && fb.hits > 0 && fb.bestRank > 0 && fb.bestRank <= 15 ? 1 : 0;
      return winB - winA;
    });
  };
  pools.dermaNewest = filterByFeedback('derma', pools.dermaNewest);
  pools.dermaHunter = filterByFeedback('derma', pools.dermaHunter);
  pools.dermaGsc = filterByFeedback('derma', pools.dermaGsc);
  pools.dermaSuggest = filterByFeedback('derma', pools.dermaSuggest);
  pools.dermaHighAov = filterByFeedback('derma', pools.dermaHighAov);
  pools.dermaCatalog = filterByFeedback('derma', pools.dermaCatalog);
  pools.pharmaNewest = filterByFeedback('pharma', pools.pharmaNewest);
  pools.pharmaHunter = filterByFeedback('pharma', pools.pharmaHunter);
  pools.pharmaGsc = filterByFeedback('pharma', pools.pharmaGsc);
  pools.pharmaSuggest = filterByFeedback('pharma', pools.pharmaSuggest);
  pools.pharmaHighAov = filterByFeedback('pharma', pools.pharmaHighAov);
  pools.pharmaCatalog = filterByFeedback('pharma', pools.pharmaCatalog);
  pools.pharmaArticles = filterByFeedback('pharma', pools.pharmaArticles);

  const n = Math.max(1, profileIds.length);

  // Target quotas per 30 profiles — PRIORITIZING Newest Products + Google High-Score Keywords (GSC Top 1-15 + Gold Vault >=7.0)
  const scale = (ratio: number) => Math.max(1, Math.round(n * ratio));

  // --- DERMA 30-SLOT MIX (~70% focused on Newest Products + Google High-Score GSC + Gold Vault) ---
  // 7 Newest Products (23%) + 7 Google GSC High-Score (23%) + 6 Hunter Gold (20%) + 5 High-AOV (17%) + 2 Suggest (7%) + 3 Brand (10%)
  const usedDerma = new Set<string>();
  const dNewestCount = Math.min(n, scale(0.23)); // 7/30
  const dGscCount = Math.min(n, scale(0.23));    // 7/30 (Google Striking-Distance High-Score!)
  const dHunterCount = Math.min(n, scale(0.20)); // 6/30 (Gold Vault >= 7.0)
  const dHighAovCount = Math.min(n, scale(0.17));// 5/30
  const dSuggestCount = Math.min(n, scale(0.07));// 2/30
  const dBrandCount = Math.min(n, scale(0.10));  // 3/30
  const dTasks: PlannedSiteTask[] = [];

  dTasks.push(
    ...takeRotatingUnique(pools.dermaNewest, dNewestCount, 'derma_newest', state, usedDerma, (x) => x.targetUrl || x.keyword),
    ...takeRotatingUnique(pools.dermaGsc, dGscCount, 'derma_gsc_hi', state, usedDerma, (x) => x.keyword),
    ...takeRotatingUnique(pools.dermaHunter, dHunterCount, 'derma_hunter', state, usedDerma, (x) => x.keyword),
    ...takeRotatingUnique(pools.dermaHighAov, dHighAovCount, 'derma_high_aov', state, usedDerma, (x) => x.targetUrl || x.keyword),
    ...takeRotatingUnique(pools.dermaSuggest, dSuggestCount, 'derma_suggest', state, usedDerma, (x) => x.keyword),
    ...takeRotatingUnique(
      DERMA_BRAND_POOL.map((keyword) => ({ keyword, source: 'brand' as const, isBrand: true })),
      dBrandCount,
      'derma_brand',
      state,
      usedDerma,
      (x) => x.keyword,
    ),
  );
  if (dTasks.length < n) {
    dTasks.push(
      ...takeRotatingUnique(
        pools.dermaCatalog,
        n - dTasks.length,
        'derma_catalog',
        state,
        usedDerma,
        (x) => x.keyword,
      ),
    );
  }
  while (dTasks.length < n) {
    const fallbackPool = pools.dermaCatalog.length > 0 ? pools.dermaCatalog : DERMA_BRAND_POOL.map((keyword) => ({ keyword, source: 'brand' as const, isBrand: true }));
    dTasks.push(fallbackPool[dTasks.length % fallbackPool.length]);
  }

  // --- PHARMA 30-SLOT MIX (~67% focused on Newest Products + Google High-Score GSC + Gold Vault/ThuốcSỉ + High-AOV) ---
  // 7 Newest Products (23%) + 6 Google GSC High-Score (20%) + 5 Hunter Gold/ThuốcSỉ (17%) + 5 Pharma Blog Articles (17%) + 4 High-AOV/Catalog (13%) + 1 Suggest + 2 Brand (10%)
  const usedPharma = new Set<string>();
  const pNewestCount = Math.min(n, scale(0.23));  // 7/30 (Newest Pharma SKUs!)
  const pGscCount = Math.min(n, scale(0.20));     // 6/30 (Google High-Score GSC!)
  const pHunterCount = Math.min(n, scale(0.17));  // 5/30 (Gold Vault + Stocked Thuốc Sỉ)
  const pArticleCount = Math.min(n, scale(0.17)); // 5/30 (Fresh Pharma Blog Articles -> Product Bridge)
  const pHighAovCount = Math.min(n, scale(0.13)); // 4/30
  const pSuggestCount = Math.min(n, scale(0.03)); // 1/30
  const pBrandCount = Math.min(n, scale(0.07));   // 2/30
  const pTasks: PlannedSiteTask[] = [];

  pTasks.push(
    ...takeRotatingUnique(pools.pharmaNewest, pNewestCount, 'pharma_newest', state, usedPharma, (x) => x.targetUrl || x.keyword),
    ...takeRotatingUnique(pools.pharmaGsc, pGscCount, 'pharma_gsc_hi', state, usedPharma, (x) => x.keyword),
    ...takeRotatingUnique(pools.pharmaHunter, pHunterCount, 'pharma_hunter', state, usedPharma, (x) => x.keyword),
    ...takeRotatingUnique(pools.pharmaArticles, pArticleCount, 'pharma_articles', state, usedPharma, (x) => x.targetUrl || x.keyword),
    ...takeRotatingUnique(pools.pharmaHighAov, pHighAovCount, 'pharma_high_aov', state, usedPharma, (x) => x.targetUrl || x.keyword),
    ...takeRotatingUnique(pools.pharmaSuggest, pSuggestCount, 'pharma_suggest', state, usedPharma, (x) => x.keyword),
    ...takeRotatingUnique(
      PHARMA_BRAND_POOL.map((keyword) => ({ keyword, source: 'brand' as const, isBrand: true })),
      pBrandCount,
      'pharma_brand',
      state,
      usedPharma,
      (x) => x.keyword,
    ),
  );
  if (pTasks.length < n) {
    pTasks.push(
      ...takeRotatingUnique(
        pools.pharmaCatalog,
        n - pTasks.length,
        'pharma_catalog',
        state,
        usedPharma,
        (x) => x.keyword,
      ),
    );
  }
  while (pTasks.length < n) {
    const fallbackPool = pools.pharmaCatalog.length > 0 ? pools.pharmaCatalog : PHARMA_BRAND_POOL.map((keyword) => ({ keyword, source: 'brand' as const, isBrand: true }));
    pTasks.push(fallbackPool[pTasks.length % fallbackPool.length]);
  }

  const shuffledDerma = shuffleArray(dTasks.slice(0, n));
  const shuffledPharma = shuffleArray(pTasks.slice(0, n));

  const dermaCounts: Record<string, number> = {};
  const pharmaCounts: Record<string, number> = {};
  const slotsByProfileId: RoundKeywordPlan['slotsByProfileId'] = {};

  profileIds.forEach((profileId, idx) => {
    const d = shuffledDerma[idx];
    const p = shuffledPharma[idx];
    dermaCounts[d.source] = (dermaCounts[d.source] || 0) + 1;
    pharmaCounts[p.source] = (pharmaCounts[p.source] || 0) + 1;
    slotsByProfileId[String(profileId)] = {
      profileId,
      slotIndex: idx,
      derma: d,
      pharma: p,
    };
  });

  state.lastRoundPrepared = round;
  await saveState(state);

  return {
    round,
    generatedAt: new Date().toISOString(),
    profileCount: profileIds.length,
    summary: {
      derma: dermaCounts,
      pharma: pharmaCounts,
      uniqueDermaKeywords: new Set(shuffledDerma.map((x) => normKey(x.keyword))).size,
      uniquePharmaKeywords: new Set(shuffledPharma.map((x) => normKey(x.keyword))).size,
      pharmaArticlesPlanned: pharmaCounts.pharma_article || 0,
    },
    slotsByProfileId,
  };
}

/**
 * Optionally triggers 1 lightweight background niche harvest on Keyword-Hunter MCP (max once per 2 hours)
 * using a rotating High-AOV seed from Derma/Pharma so the Gold Vault continuously grows for future rounds.
 */
async function maybeTriggerBackgroundHunterHarvest(state: RotationState): Promise<string | null> {
  const twoHoursMs = 2 * 60 * 60 * 1000;
  if (Date.now() - state.lastHarvestAt < twoHoursMs) return null;

  const mcpUrl = (process.env.KEYWORD_HUNTER_MCP_URL || DEFAULT_MCP_URL).trim();
  const seedCandidates = [
    { seed: 'collagen elasten chính hãng', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'liposomal glutathione codeage', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'vitamin d3 k2 lineabon', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'kem chống nắng sunpre', topic: 'Khải Hoàn Derma — Dược Mỹ Phẩm Đặc Trị' },
    { seed: 'tretinoin obagi 0.025', topic: 'Khải Hoàn Derma — Dược Mỹ Phẩm Đặc Trị' },
    { seed: 'magnesium bisglycinate webber naturals', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'isotretinoin oratane 10mg', topic: 'Khải Hoàn Derma — Dược Mỹ Phẩm Đặc Trị' },
    { seed: 'canxi hữu cơ mason natural', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'elevit cho bà bầu', topic: 'Khải Hoàn Pharma — TPCN & Thuốc High-AOV' },
    { seed: 'nước tẩy trang thermal micellar water', topic: 'Khải Hoàn Derma — Dược Mỹ Phẩm Đặc Trị' },
  ];

  const picked =
    seedCandidates.find((c) => !state.harvestedSeeds.includes(c.seed)) ||
    seedCandidates[state.harvestedSeeds.length % seedCandidates.length];

  try {
    const callMcp = async (method: string, params: Record<string, unknown>) => {
      const res = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: Math.floor(Math.random() * 100000), method, params }),
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    };
    await callMcp('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'codex-round-prefetcher', version: '1.0.0' },
    });
    await callMcp('tools/call', {
      name: 'hunter_trigger_niche_harvest',
      arguments: {
        seed_keyword: picked.seed,
        location: 'Vietnam',
        target_count: 60,
        ai_limit: 15,
        custom_topic_name: picked.topic,
      },
    });
    state.lastHarvestAt = Date.now();
    state.harvestedSeeds = [...state.harvestedSeeds.filter((s) => s !== picked.seed), picked.seed].slice(-40);
    await saveState(state);
    console.log(`[round-prefetch] Triggered background Keyword-Hunter harvest for seed: "${picked.seed}"`);
    return picked.seed;
  } catch {
    return null;
  }
}

/**
 * Activates the pre-analyzed 30-profile keyword plan for the current round.
 * Uses the prefetched NEXT_ROUND_PLAN_PATH instantly (<5ms) if already prepared during the previous round!
 */
export async function prepareRoundKeywordPlan(round: number, profileIds: number[]): Promise<{
  plan: RoundKeywordPlan;
  fromPrefetch: boolean;
}> {
  // If a background prefetch is still finishing, wait at most 1.5s then fallback to fast build
  if (activePrefetchPromise) {
    await Promise.race([activePrefetchPromise.catch(() => null), new Promise((r) => setTimeout(r, 1500))]);
  }

  const prefetched = await readJsonSafe<RoundKeywordPlan | null>(NEXT_ROUND_PLAN_PATH, null);
  const allIdsPresent =
    prefetched &&
    prefetched.round === round &&
    prefetched.slotsByProfileId &&
    profileIds.every((id) => Boolean(prefetched.slotsByProfileId[String(id)]));

  if (allIdsPresent && prefetched) {
    await mkdir(dirname(ROUND_PLAN_PATH), { recursive: true });
    await writeFile(ROUND_PLAN_PATH, JSON.stringify(prefetched, null, 2), 'utf8');
    console.log(
      `[round-planner] Activated PREFETCHED Round ${round} plan in <5ms (${prefetched.summary.uniqueDermaKeywords} Derma kw, ${prefetched.summary.uniquePharmaKeywords} Pharma kw, ${prefetched.summary.pharmaArticlesPlanned} Pharma articles)`,
    );
    return { plan: prefetched, fromPrefetch: true };
  }

  const state = await loadState();
  const plan = await buildPlanForRound(round, profileIds, state);
  await mkdir(dirname(ROUND_PLAN_PATH), { recursive: true });
  await writeFile(ROUND_PLAN_PATH, JSON.stringify(plan, null, 2), 'utf8');
  console.log(
    `[round-planner] Built fresh Round ${round} plan (${plan.summary.uniqueDermaKeywords} Derma kw, ${plan.summary.uniquePharmaKeywords} Pharma kw, ${plan.summary.pharmaArticlesPlanned} Pharma articles)`,
  );
  return { plan, fromPrefetch: false };
}

/**
 * Non-blocking lookahead prefetcher: runs in background WHILE Round R is running so Round R+1
 * starts with 0ms wait and fresh rotated keywords + updated catalogs/Gold Vault!
 */
export function prefetchNextRoundPlan(nextRound: number, profileIds: number[]): void {
  if (activePrefetchPromise) return;
  activePrefetchPromise = (async () => {
    try {
      // Refresh all external sources in parallel (throttled safely by each sync module)
      await Promise.allSettled([
        syncAllSiteProductsIfStale(1),
        syncAllGoogleSuggestIfStale(3),
        syncAllKeywordHunterIfStale(1),
      ]);
      const state = await loadState();
      const harvestedSeed = await maybeTriggerBackgroundHunterHarvest(state);
      if (harvestedSeed) {
        // Wait 22s for Keyword-Hunter SERP harvest to populate pending queue, then auto-score via DeepSeek & refresh Gold Vault!
        await new Promise((r) => setTimeout(r, 22000));
        await evaluatePendingHunterQueueWithDeepSeek().catch(() => {});
        await syncAllKeywordHunterIfStale(0, true).catch(() => {});
      }
      const nextPlan = await buildPlanForRound(nextRound, profileIds, state);
      await mkdir(dirname(NEXT_ROUND_PLAN_PATH), { recursive: true });
      await writeFile(NEXT_ROUND_PLAN_PATH, JSON.stringify(nextPlan, null, 2), 'utf8');
      console.log(
        `[round-prefetch] Pre-analyzed NEXT Round ${nextRound} ready on disk (${nextPlan.summary.uniqueDermaKeywords} Derma kw, ${nextPlan.summary.uniquePharmaKeywords} Pharma kw, ${nextPlan.summary.pharmaArticlesPlanned} Pharma articles)`,
      );
      return nextPlan;
    } catch (err: any) {
      console.warn('[round-prefetch] Background prefetch warning:', err?.message || String(err));
      return null;
    } finally {
      activePrefetchPromise = null;
    }
  })();
}

// Standalone CLI verifier: node dist/round-keyword-planner.js
const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('round-keyword-planner.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('round-keyword-planner.js');
if (isMain) {
  const defaultProfileIds = Array.from({ length: 30 }, (_, i) => 37 + i);
  (async () => {
    const r1 = await prepareRoundKeywordPlan(1, defaultProfileIds);
    // Also pre-compute Round 2 immediately so lookahead file is ready
    const st = await loadState();
    const r2 = await buildPlanForRound(2, defaultProfileIds, st);
    await writeFile(NEXT_ROUND_PLAN_PATH, JSON.stringify(r2, null, 2), 'utf8');
    console.log(
      JSON.stringify(
        {
          round1: { fromPrefetch: r1.fromPrefetch, summary: r1.plan.summary },
          round2Prefetched: { summary: r2.summary },
          sampleProfile37_R1: r1.plan.slotsByProfileId['37'],
          sampleProfile37_R2: r2.slotsByProfileId['37'],
        },
        null,
        2,
      ),
    );
  })().catch((err) => {
    console.error('[round-keyword-planner] Failed:', err?.message || err);
    process.exit(1);
  });
}
