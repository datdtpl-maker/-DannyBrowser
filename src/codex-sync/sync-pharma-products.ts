import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const PHARMA_API_BASE = 'https://khaihoanpharma.com/wp-json/wp/v2/product';
const PHARMA_WC_STORE_BASE = 'https://khaihoanpharma.com/wp-json/wc/store/v1/products';
const PHARMA_POSTS_API_BASE = 'https://khaihoanpharma.com/wp-json/wp/v2/posts';
const DERMA_API_BASE = 'https://khaihoanderma.com/wp-json/wp/v2/product';
const DERMA_WC_STORE_BASE = 'https://khaihoanderma.com/wp-json/wc/store/v1/products';
const KEYPHARMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma.txt';
const KEYDERMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keyderma.txt';
const PHARMA_ARTICLES_JSON_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-articles.json';
const KEYPHARMA_ARTICLES_TXT_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma_articles.txt';
const PHARMA_HIGH_AOV_JSON_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-high-aov-products.json';
const DERMA_HIGH_AOV_JSON_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\derma-high-aov-products.json';
const SYNC_META_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\site-sync-meta.json';

type SiteSyncMeta = {
  dermaTotal?: number;
  dermaLatestId?: number;
  pharmaTotal?: number;
  pharmaLatestId?: number;
  pharmaArticlesTotal?: number;
  pharmaArticlesLatestId?: number;
  updatedAt?: string;
};

function readSyncMeta(): SiteSyncMeta {
  try {
    if (existsSync(SYNC_META_PATH)) {
      return JSON.parse(readFileSync(SYNC_META_PATH, 'utf8') || '{}') as SiteSyncMeta;
    }
  } catch {}
  return {};
}

function writeSyncMeta(patch: Partial<SiteSyncMeta>) {
  try {
    const next: SiteSyncMeta = { ...readSyncMeta(), ...patch, updatedAt: new Date().toISOString() };
    mkdirSync(dirname(SYNC_META_PATH), { recursive: true });
    writeFileSync(SYNC_META_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch {}
}

async function probeWpLatest(apiBase: string): Promise<{ total: number; latestId: number } | null> {
  try {
    const res = await fetch(`${apiBase}?per_page=1&orderby=date&order=desc&_fields=id`, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const total = Number(res.headers.get('x-wp-total') || '0');
    const items = (await res.json()) as Array<{ id?: number }>;
    const latestId = Number(items?.[0]?.id || 0);
    return { total, latestId };
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str: string): string {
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

export function extractCommercialCoreName(rawTitle: string): string {
  let core = decodeHtmlEntities(rawTitle)
    .replace(/^Hàng Hãng\s*[-–—:]\s*/i, '')
    .split(/\s+[–—-]\s+/)[0]
    // Strip bureaucratic marketing/regulatory prefixes so real buyer queries match how shoppers search Google
    .replace(
      /^(?:Thực Phẩm Bảo Vệ Sức Khỏe|Hỗ Trợ Đẹp Da Chống Lão Hóa|Hỗ Trợ Trắng Da,?\s*Giảm Sạm Nám|Hỗ Trợ Tăng Cường Sức Đề Kháng|Hỗ Trợ Bổ Sung Magie|Hỗ Trợ Bổ Sung|Bổ Sung Canxi Hữu Cơ Cho Cơ Thể|Vitamin Tổng Hợp Cho Bà Bầu|Kem Đặc Trị Mụn Trứng Cá Đỏ|Kem Bôi Da|Viên Hoàn|Combo\s+\d+\s+Nước Giải Rượu)\s+/i,
      '',
    )
    .replace(/\([^)]*(?:\/|lớn|nhỏ|gói|tuýp|hộp|chai|viên|lốc|mẫu|ngẫu nhiên)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (core.length < 5) {
    core = decodeHtmlEntities(rawTitle)
      .replace(/^Hàng Hãng\s*[-–—:]\s*/i, '')
      .split(/\s+[–—-]\s+/)[0]
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return core;
}

export function buildKeywordsForProduct(rawTitle: string): string[] {
  const title = decodeHtmlEntities(rawTitle)
    .replace(/^Hàng Hãng\s*[-–—:]\s*/i, '')
    .trim();
  if (!title) return [];

  const splitDash = title.split(/\s+[–—-]\s+/);
  const shortRaw = splitDash[0].trim();
  const cleanShort = shortRaw
    .replace(/\([^)]*(?:\/|lớn|nhỏ|gói|tuýp|hộp|chai|viên|lốc|mẫu|ngẫu nhiên)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const coreName = extractCommercialCoreName(rawTitle);

  const variants = new Set<string>();
  if (coreName.length >= 4) {
    variants.add(coreName);
    variants.add(`${coreName} chính hãng`);
    variants.add(`${coreName} giá bao nhiêu`);
    variants.add(`${coreName} Khải Hoàn Pharma`);
  }
  if (cleanShort.length >= 5 && cleanShort.length <= 75 && cleanShort.toLowerCase() !== coreName.toLowerCase()) {
    variants.add(cleanShort);
  }
  return Array.from(variants);
}

type PharmaProductRecord = {
  id: number;
  title: string;
  coreName: string;
  date: string;
  link: string;
  price: number;
  categories: string[];
};

async function fetchWcPricesMap(wcStoreBase: string): Promise<Map<number, { price: number; categories: string[]; permalink?: string }>> {
  const map = new Map<number, { price: number; categories: string[]; permalink?: string }>();
  try {
    for (let page = 1; page <= 5; page++) {
      const res = await fetch(`${wcStoreBase}?per_page=100&page=${page}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) break;
      const items = (await res.json()) as Array<{
        id: number;
        permalink?: string;
        prices?: { price?: string | number };
        categories?: Array<{ name?: string }>;
      }>;
      if (!Array.isArray(items) || items.length === 0) break;
      for (const item of items) {
        map.set(item.id, {
          price: Number(item.prices?.price || 0),
          categories: (item.categories || []).map((c) => decodeHtmlEntities(c.name || '')).filter(Boolean),
          permalink: item.permalink,
        });
      }
      if (items.length < 100) break;
    }
  } catch {}
  return map;
}

export async function fetchAllPharmaProducts(): Promise<PharmaProductRecord[]> {
  const [priceMap] = await Promise.all([fetchWcPricesMap(PHARMA_WC_STORE_BASE)]);
  const all: PharmaProductRecord[] = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages && page <= 20) {
    const url = `${PHARMA_API_BASE}?per_page=100&page=${page}&orderby=date&order=desc&_fields=id,title,date,link`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    const tp = Number(res.headers.get('x-wp-totalpages') || '1');
    if (Number.isFinite(tp) && tp > 0) totalPages = tp;

    const items = (await res.json()) as Array<{ id: number; title?: { rendered?: string }; date?: string; link?: string }>;
    for (const item of items) {
      const title = decodeHtmlEntities(item.title?.rendered || '');
      if (title) {
        const meta = priceMap.get(item.id);
        all.push({
          id: item.id,
          title,
          coreName: extractCommercialCoreName(title),
          date: item.date || '',
          link: meta?.permalink || item.link || '',
          price: meta?.price || 0,
          categories: meta?.categories || [],
        });
      }
    }
    page++;
  }
  return all;
}

export async function syncPharmaKeywordsToFile(filePath = KEYPHARMA_PATH) {
  const products = await fetchAllPharmaProducts();

  // Prioritize High-AOV (>= 300k) + Newest products at the TOP of keypharma.txt so the 75% focal cluster drives real revenue!
  const newestTop8 = products.slice(0, 8);
  const newestIds = new Set(newestTop8.map((p) => p.id));
  const highAovRest = products
    .filter((p) => !newestIds.has(p.id) && p.price >= 300000)
    .sort((a, b) => b.price - a.price);
  const highAovIds = new Set([...newestIds, ...highAovRest.map((p) => p.id)]);
  const standardRest = products.filter((p) => !highAovIds.has(p.id));
  const prioritized = [...newestTop8, ...highAovRest, ...standardRest];

  // Export High-AOV product funnel pool for Blog -> Product conversion journeys in the traffic pump script
  const highAovPool = products
    .filter((p) => p.link && (p.price >= 250000 || newestIds.has(p.id)))
    .sort((a, b) => b.price - a.price)
    .map((p) => ({
      id: p.id,
      title: p.title,
      coreName: p.coreName,
      price: p.price,
      url: p.link,
      categories: p.categories,
    }));
  mkdirSync(dirname(PHARMA_HIGH_AOV_JSON_PATH), { recursive: true });
  writeFileSync(
    PHARMA_HIGH_AOV_JSON_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: PHARMA_WC_STORE_BASE,
        count: highAovPool.length,
        products: highAovPool,
      },
      null,
      2,
    ),
    'utf8',
  );

  const lines: string[] = [
    `# Tự động đồng bộ thời gian thực từ https://khaihoanpharma.com/ (${new Date().toISOString()})`,
    `# Tổng số sản phẩm: ${products.length} | High-AOV (>=250k): ${highAovPool.length} (Mới nhất + Giá trị cao xếp đầu để ưu tiên 75% cụm chủ lực)`,
    '',
  ];

  const seen = new Set<string>();
  let totalKeywords = 0;

  prioritized.forEach((p, idx) => {
    const priceTag = p.price > 0 ? ` [${p.price.toLocaleString('vi-VN')}đ]` : '';
    lines.push(`# ${idx + 1}. ${p.title}${priceTag}`);
    const kws = buildKeywordsForProduct(p.title);
    for (const kw of kws) {
      const key = kw.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        lines.push(kw);
        totalKeywords++;
      }
    }
    lines.push('');
  });

  lines.push('# Brand Authority Keywords');
  const brandKeywords = [
    'khải hoàn pharma',
    'khai hoan pharma',
    'khaihoanpharma.com',
    'nhà thuốc khải hoàn pharma',
    'dược phẩm khải hoàn pharma',
    'mua thuốc khải hoàn pharma',
    'khai hoan pharma phan thiết',
    'khải hoàn pharma phan thiết',
    'khải hoàn pharma bình thuận',
    'nhà thuốc uy tín khải hoàn pharma',
    'khaihoan pharma',
  ];
  for (const bk of brandKeywords) {
    lines.push(bk);
  }

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, lines.join('\r\n') + '\r\n', 'utf8');
  writeSyncMeta({ pharmaTotal: products.length, pharmaLatestId: products[0]?.id || 0 });

  return {
    productCount: products.length,
    highAovCount: highAovPool.length,
    keywordCount: totalKeywords,
    filePath,
    highAovPath: PHARMA_HIGH_AOV_JSON_PATH,
    latestProducts: products.slice(0, 5).map((p) => `${p.coreName} (${p.price.toLocaleString('vi-VN')}đ)`),
  };
}

export async function fetchAllDermaProducts(): Promise<Array<{ id: number; title: string; date: string; link: string }>> {
  const all: Array<{ id: number; title: string; date: string; link: string }> = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages && page <= 15) {
    const url = `${DERMA_API_BASE}?per_page=100&page=${page}&orderby=date&order=desc&_fields=id,title,date,link`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    const tp = Number(res.headers.get('x-wp-totalpages') || '1');
    if (Number.isFinite(tp) && tp > 0) totalPages = tp;

    const items = (await res.json()) as Array<{ id: number; title?: { rendered?: string }; date?: string; link?: string }>;
    for (const item of items) {
      const title = decodeHtmlEntities(item.title?.rendered || '');
      if (title) {
        all.push({
          id: item.id,
          title,
          date: item.date || '',
          link: item.link || '',
        });
      }
    }
    page++;
  }
  return all;
}

export async function syncDermaKeywordsToFile(filePath = KEYDERMA_PATH) {
  const [products, priceMap] = await Promise.all([
    fetchAllDermaProducts(),
    fetchWcPricesMap(DERMA_WC_STORE_BASE),
  ]);

  // Export Derma Flagship (TreaMax) + High-AOV (>= 600k) product pool for Product-First commercial funnel
  const dermaEnriched = products.map((p) => {
    const meta = priceMap.get(p.id);
    return {
      id: p.id,
      title: p.title,
      coreName: extractCommercialCoreName(p.title),
      price: meta?.price || 0,
      url: meta?.permalink || p.link || '',
      categories: meta?.categories || [],
      isFlagship: /treamax/i.test(p.title),
    };
  });
  const dermaFlagship = dermaEnriched.filter((p) => p.url && p.isFlagship).sort((a, b) => b.price - a.price);
  const flagshipIds = new Set(dermaFlagship.map((p) => p.id));
  const dermaHighAov = dermaEnriched
    .filter((p) => p.url && !flagshipIds.has(p.id) && p.price >= 600000)
    .sort((a, b) => b.price - a.price)
    .slice(0, 25);
  const dermaPool = [...dermaFlagship, ...dermaHighAov];
  mkdirSync(dirname(DERMA_HIGH_AOV_JSON_PATH), { recursive: true });
  writeFileSync(
    DERMA_HIGH_AOV_JSON_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: DERMA_WC_STORE_BASE,
        flagshipCount: dermaFlagship.length,
        count: dermaPool.length,
        products: dermaPool,
      },
      null,
      2,
    ),
    'utf8',
  );

  const existingLines = existsSync(filePath)
    ? readFileSync(filePath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    : [];

  const seen = new Set(existingLines.map((l) => l.toLowerCase()));
  const appended: string[] = [];

  for (const p of products) {
    const cleanShort = decodeHtmlEntities(p.title)
      .replace(/^Hàng Hãng\s*[-–—:]\s*/i, '')
      .split(/\s+[–—-]\s+/)[0]
      .replace(/\([^)]*(?:\/|lớn|nhỏ|gói|tuýp|hộp|chai|viên|lốc)[^)]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanShort.length >= 6 && cleanShort.length <= 90) {
      const key = cleanShort.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        appended.push(cleanShort);
      }
    }
  }

  // Always preserve Danny's curated top 25 focal keywords at the top, and place brand-new products right after index 25
  const topFocal = existingLines.slice(0, 25);
  const restExisting = existingLines.slice(25);
  const finalLines = [...topFocal, ...appended, ...restExisting];
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, finalLines.join('\r\n') + '\r\n', 'utf8');
  writeSyncMeta({ dermaTotal: products.length, dermaLatestId: products[0]?.id || 0 });

  return {
    productCount: products.length,
    existingCount: existingLines.length,
    appendedCount: appended.length,
    totalCount: finalLines.length,
    filePath,
  };
}

export function buildKeywordsForArticle(rawTitle: string): string[] {
  const title = decodeHtmlEntities(rawTitle)
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) return [];

  // Prefer main topic clause before ":", "–", "—", "|" for natural human Google queries
  const primaryClause = title
    .split(/\s*(?::|\||[–—])\s+/)[0]
    .replace(/[?!.,;]+$/g, '')
    .trim();
  const baseQuery = primaryClause.length >= 14 ? primaryClause : title.replace(/[?!.,;]+$/g, '').trim();
  const cleanFull = title.replace(/[–—|]/g, ' ').replace(/\s+/g, ' ').replace(/[?!.,;]+$/g, '').trim();

  const variants = new Set<string>();
  if (baseQuery.length >= 8) {
    variants.add(baseQuery);
    variants.add(`${baseQuery} Khải Hoàn Pharma`);
  }
  if (cleanFull.length >= 12 && cleanFull.length <= 105 && cleanFull.toLowerCase() !== baseQuery.toLowerCase()) {
    variants.add(cleanFull);
  }
  return Array.from(variants);
}

export async function fetchAllPharmaArticles(): Promise<Array<{ id: number; title: string; date: string; link: string; slug: string }>> {
  const all: Array<{ id: number; title: string; date: string; link: string; slug: string }> = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages && page <= 30) {
    const url = `${PHARMA_POSTS_API_BASE}?per_page=100&page=${page}&orderby=date&order=desc&_fields=id,title,date,link,slug`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    const tp = Number(res.headers.get('x-wp-totalpages') || '1');
    if (Number.isFinite(tp) && tp > 0) totalPages = tp;

    const items = (await res.json()) as Array<{ id: number; title?: { rendered?: string }; date?: string; link?: string; slug?: string }>;
    for (const item of items) {
      const title = decodeHtmlEntities(item.title?.rendered || '');
      const link = String(item.link || '').trim();
      if (title && link) {
        all.push({
          id: item.id,
          title,
          date: item.date || '',
          link,
          slug: String(item.slug || '').trim(),
        });
      }
    }
    page++;
  }
  return all;
}

export async function syncPharmaArticlesToFile(
  jsonPath = PHARMA_ARTICLES_JSON_PATH,
  txtPath = KEYPHARMA_ARTICLES_TXT_PATH,
) {
  const articles = await fetchAllPharmaArticles();
  const seen = new Set<string>();
  let totalKeywords = 0;

  const structuredArticles = articles.map((a) => {
    const keywords = buildKeywordsForArticle(a.title);
    return {
      id: a.id,
      title: a.title,
      link: a.link,
      slug: a.slug,
      date: a.date,
      keywords,
    };
  });

  const txtLines: string[] = [
    `# Tự động đồng bộ toàn bộ bài viết từ https://khaihoanpharma.com/ (${new Date().toISOString()})`,
    `# Tổng số bài viết: ${structuredArticles.length} (mới nhất xếp đầu để ưu tiên bơm 60/40)`,
    '',
  ];

  structuredArticles.forEach((a, idx) => {
    txtLines.push(`# ${idx + 1}. ${a.title} | ${a.link}`);
    for (const kw of a.keywords) {
      const key = kw.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        txtLines.push(kw);
        totalKeywords++;
      }
    }
    txtLines.push('');
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'https://khaihoanpharma.com/wp-json/wp/v2/posts',
    articleCount: structuredArticles.length,
    keywordCount: totalKeywords,
    articles: structuredArticles,
  };

  mkdirSync(dirname(jsonPath), { recursive: true });
  writeFileSync(jsonPath, JSON.stringify(payload, null, 2), 'utf8');
  mkdirSync(dirname(txtPath), { recursive: true });
  writeFileSync(txtPath, txtLines.join('\r\n') + '\r\n', 'utf8');
  writeSyncMeta({ pharmaArticlesTotal: structuredArticles.length, pharmaArticlesLatestId: structuredArticles[0]?.id || 0 });

  return {
    articleCount: structuredArticles.length,
    keywordCount: totalKeywords,
    jsonPath,
    txtPath,
    latestArticles: structuredArticles.slice(0, 5).map((a) => ({ title: a.title, link: a.link })),
  };
}

export async function syncAllSiteProductsIfStale(maxAgeDays = 7) {
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  const isStale = (filePath: string) => {
    if (!existsSync(filePath)) return true;
    try {
      return Date.now() - statSync(filePath).mtimeMs >= maxAgeMs;
    } catch {
      return true;
    }
  };

  // Real-time 1-item WP REST probes (~300ms): detect newly published products/articles immediately without waiting for maxAgeDays!
  const meta = readSyncMeta();
  const [pharmaProbe, pharmaArtProbe, dermaProbe] = await Promise.all([
    probeWpLatest(PHARMA_API_BASE),
    probeWpLatest(PHARMA_POSTS_API_BASE),
    probeWpLatest(DERMA_API_BASE),
  ]);

  const pharmaChanged = Boolean(
    pharmaProbe && (pharmaProbe.total !== meta.pharmaTotal || pharmaProbe.latestId !== meta.pharmaLatestId),
  );
  const pharmaArtChanged = Boolean(
    pharmaArtProbe && (pharmaArtProbe.total !== meta.pharmaArticlesTotal || pharmaArtProbe.latestId !== meta.pharmaArticlesLatestId),
  );
  const dermaChanged = Boolean(
    dermaProbe && (dermaProbe.total !== meta.dermaTotal || dermaProbe.latestId !== meta.dermaLatestId),
  );

  const results: {
    pharma?: { skipped: boolean; detail: string };
    pharmaArticles?: { skipped: boolean; detail: string };
    derma?: { skipped: boolean; detail: string };
  } = {};

  if (pharmaChanged || isStale(KEYPHARMA_PATH)) {
    try {
      const res = await syncPharmaKeywordsToFile(KEYPHARMA_PATH);
      results.pharma = {
        skipped: false,
        detail: `${res.productCount} SP (${res.keywordCount} kw)${pharmaChanged ? ' [MỚI]' : ''}`,
      };
    } catch (e: any) {
      results.pharma = { skipped: true, detail: `err: ${e?.message || e}` };
    }
  } else {
    results.pharma = { skipped: true, detail: `${meta.pharmaTotal || '?'} SP (realtime ok)` };
  }

  if (pharmaArtChanged || isStale(PHARMA_ARTICLES_JSON_PATH)) {
    try {
      const res = await syncPharmaArticlesToFile(PHARMA_ARTICLES_JSON_PATH, KEYPHARMA_ARTICLES_TXT_PATH);
      results.pharmaArticles = {
        skipped: false,
        detail: `${res.articleCount} bài (${res.keywordCount} kw)${pharmaArtChanged ? ' [MỚI]' : ''}`,
      };
    } catch (e: any) {
      results.pharmaArticles = { skipped: true, detail: `err: ${e?.message || e}` };
    }
  } else {
    results.pharmaArticles = { skipped: true, detail: `${meta.pharmaArticlesTotal || '?'} bài (realtime ok)` };
  }

  if (dermaChanged || isStale(KEYDERMA_PATH)) {
    try {
      const res = await syncDermaKeywordsToFile(KEYDERMA_PATH);
      results.derma = {
        skipped: false,
        detail: `${res.productCount} SP (+${res.appendedCount} mới, tổng ${res.totalCount} kw)${dermaChanged ? ' [MỚI]' : ''}`,
      };
    } catch (e: any) {
      results.derma = { skipped: true, detail: `err: ${e?.message || e}` };
    }
  } else {
    results.derma = { skipped: true, detail: `${meta.dermaTotal || '?'} SP (realtime ok)` };
  }

  return results;
}

// Run if executed directly
const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('sync-pharma-products.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('sync-pharma-products.js');
if (isMain) {
  Promise.all([syncPharmaKeywordsToFile(), syncDermaKeywordsToFile(), syncPharmaArticlesToFile()])
    .then(([pharma, derma, pharmaArticles]) => console.log(JSON.stringify({ pharma, derma, pharmaArticles }, null, 2)))
    .catch((err) => {
      console.error('[sync-products] Failed:', err.message || err);
      process.exit(1);
    });
}
