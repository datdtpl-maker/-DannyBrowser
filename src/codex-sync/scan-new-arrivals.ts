// TypeScript (Node.js ESM, Windows) — Live homepage scanner for unreviewed "Sản Phẩm Mới Về" on Khải Hoàn Derma & Pharma

export type NewArrivalItem = {
  id: number;
  title: string;
  url: string;
  hasReview: boolean;
  reviewCount: number;
};

export type NewArrivalScanResult = {
  site: 'derma' | 'pharma';
  siteName: string;
  homeUrl: string;
  sectionName: string;
  matchedLayer: 'L1-theme' | 'L2-heading-anchor' | 'L3-wp-api';
  totalScanned: number;
  alreadyReviewedCount: number;
  unreviewed: NewArrivalItem[];
  items: NewArrivalItem[];
};

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

async function fetchHtml(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Cache-Control': 'no-cache',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} khi tải ${url}`);
  }
  return await res.text();
}

async function inspectProductPageReviewCount(url: string): Promise<{ reviewCount: number; hasReview: boolean }> {
  try {
    const html = await fetchHtml(url, 15000);
    if (/class="[^"]*khp-review-empty[^"]*"/i.test(html)) {
      return { reviewCount: 0, hasReview: false };
    }
    const filterAllMatch = html.match(/data-khp-review-filter="all"[^>]*>[\s\S]*?\((\d+)\)/i);
    if (filterAllMatch) {
      const n = Number(filterAllMatch[1]) || 0;
      return { reviewCount: n, hasReview: n > 0 };
    }
    const shopeeAllMatch = html.match(/shopee-rating-overview__filter[^>]*>[\s\S]*?Tất cả\s*\((\d+)\)/i);
    if (shopeeAllMatch) {
      const n = Number(shopeeAllMatch[1]) || 0;
      return { reviewCount: n, hasReview: n > 0 };
    }
    const proofAriaMatch = html.match(/khp-product-proof-rating[^>]*aria-label="[^"]*?từ\s+(\d+)\s+đánh giá/i);
    const proofAriaCount = proofAriaMatch ? Number(proofAriaMatch[1]) || 0 : 0;
    const schemaMatches = [...html.matchAll(/"reviewCount"\s*:\s*"?(\d+)"?/gi)].map((m) => Number(m[1]) || 0);
    const schemaCount = schemaMatches.length > 0 ? Math.max(...schemaMatches) : 0;
    const commentLiCount = (html.match(/<li[^>]*class="[^"]*\breview\b[^"]*"/gi) || []).length;
    const khpListLiCount = (html.match(/<ol[^>]*class="[^"]*khp-review-list[^"]*"[^>]*>[\s\S]*?<\/ol>/i)?.[0].match(/<li\b/gi) || []).length;
    const khpItemCount = (html.match(/class="[^"]*khp-review-item[^"]*"/gi) || []).length;
    const tabCountMatch = html.match(/Đánh giá\s*\((\d+)\)/i);
    const tabCount = tabCountMatch ? Number(tabCountMatch[1]) || 0 : 0;
    const reviewCount = Math.max(proofAriaCount, schemaCount, commentLiCount, khpListLiCount, khpItemCount, tabCount);
    const explicitEmpty = /Hãy là người đầu tiên nhận xét|Chưa có đánh giá nào/i.test(html);
    const hasReview = reviewCount > 0 ? true : !explicitEmpty && (commentLiCount > 0 || khpListLiCount > 0 || khpItemCount > 0);
    return { reviewCount, hasReview };
  } catch {
    return { reviewCount: 0, hasReview: false };
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

function extractProductsAfterHeading(
  html: string,
  domain: string,
  pathPrefix: string,
  maxItems: number,
): Array<{ id: number; title: string; url: string }> {
  const headingMatch = html.match(/sản\s*phẩm\s*mới\s*về|hàng\s*mới\s*về|new\s*arrivals/i);
  if (!headingMatch || headingMatch.index === undefined) return [];
  const slice = html.slice(headingMatch.index, headingMatch.index + 80000);
  const escapedDomain = domain.replace(/\./g, '\\.');
  const escapedPath = pathPrefix.replace(/\//g, '\\/');
  const linkRe = new RegExp(`href="(https?:\\/\\/(?:www\\.)?${escapedDomain}${escapedPath}[^"#?]+\\/?)"[^>]*>([\\s\\S]{0,600}?)<\\/a>`, 'gi');
  const out: Array<{ id: number; title: string; url: string }> = [];
  const seen = new Set<string>();
  for (const m of slice.matchAll(linkRe)) {
    const url = m[1].trim();
    if (seen.has(url)) continue;
    seen.add(url);
    const inner = m[2];
    const altTitle = inner.match(/alt="([^"]{4,})"/i)?.[1] || '';
    const textTitle = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const title = decodeHtmlEntities(textTitle.length >= 4 ? textTitle : altTitle || url);
    out.push({ id: 0, title, url });
    if (out.length >= maxItems) break;
  }
  return out;
}

async function fetchNewestViaWpApi(
  domain: string,
  limit: number,
): Promise<Array<{ id: number; title: string; url: string }>> {
  const res = await fetch(
    `https://${domain}/wp-json/wp/v2/product?per_page=${limit}&orderby=date&order=desc&_fields=id,title,link`,
    { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(15000) },
  );
  if (!res.ok) return [];
  const items = (await res.json()) as Array<{ id: number; title?: { rendered?: string }; link?: string }>;
  return (Array.isArray(items) ? items : [])
    .map((x) => ({
      id: Number(x.id) || 0,
      title: decodeHtmlEntities(x.title?.rendered || ''),
      url: String(x.link || '').trim(),
    }))
    .filter((x) => x.url);
}

async function scanDermaNewArrivals(): Promise<NewArrivalScanResult> {
  const homeUrl = 'https://khaihoanderma.com/';
  let html = '';
  try {
    html = await fetchHtml(homeUrl);
  } catch {}

  let matchedLayer: 'L1-theme' | 'L2-heading-anchor' | 'L3-wp-api' = 'L1-theme';
  let rawCards: Array<{ id: number; title: string; url: string }> = [];

  // Layer 1: Exact theme section (#khd-section-new-arrivals)
  const secStart = html.indexOf('id="khd-section-new-arrivals"');
  if (secStart >= 0) {
    const nextSec = html.indexOf('<div class="khd-products-section"', secStart + 30);
    const sectionHtml = nextSec > secStart ? html.slice(secStart, nextSec) : html.slice(secStart, secStart + 60000);
    const seenUrls = new Set<string>();
    for (const match of sectionHtml.matchAll(
      /<article[^>]*class="[^"]*khd-product-card[^"]*"[^>]*data-khd-product-id="(\d+)"[^>]*>([\s\S]*?)<\/article>/gi,
    )) {
      const id = Number(match[1]) || 0;
      const body = match[2];
      const url = (body.match(/href="(https:\/\/khaihoanderma\.com\/product\/[^"]+)"/i)?.[1] || '').trim();
      const title = decodeHtmlEntities(body.match(/class="khd-product-title"[^>]*>([\s\S]*?)<\/div>/i)?.[1]?.replace(/<[^>]+>/g, '') || '');
      if (url && !seenUrls.has(url)) {
        seenUrls.add(url);
        rawCards.push({ id, title: title || url, url });
      }
    }
  }

  // Layer 2: Theme-independent heading anchor ("Sản Phẩm Mới Về")
  if (rawCards.length === 0 && html) {
    rawCards = extractProductsAfterHeading(html, 'khaihoanderma.com', '/product/', 8);
    if (rawCards.length > 0) matchedLayer = 'L2-heading-anchor';
  }

  // Layer 3: Zero-UI WP REST API fallback (immune to full frontend redesigns / SPAs)
  if (rawCards.length === 0) {
    rawCards = await fetchNewestViaWpApi('khaihoanderma.com', 8);
    matchedLayer = 'L3-wp-api';
  }

  // Always verify each Derma New Arrival product page directly (theme cards show default star icons even before reviews)
  const items = await mapWithConcurrency(rawCards, 4, async (card) => {
    const check = await inspectProductPageReviewCount(card.url);
    return {
      ...card,
      hasReview: check.hasReview,
      reviewCount: check.reviewCount,
    };
  });

  const unreviewed = items.filter((item) => !item.hasReview);
  return {
    site: 'derma',
    siteName: 'Khải Hoàn Derma',
    homeUrl,
    sectionName: 'Sản Phẩm Mới Về',
    matchedLayer,
    totalScanned: items.length,
    alreadyReviewedCount: items.length - unreviewed.length,
    unreviewed,
    items,
  };
}

async function scanPharmaNewArrivals(): Promise<NewArrivalScanResult> {
  const homeUrl = 'https://khaihoanpharma.com/';
  let html = '';
  try {
    html = await fetchHtml(homeUrl);
  } catch {}

  let matchedLayer: 'L1-theme' | 'L2-heading-anchor' | 'L3-wp-api' = 'L1-theme';
  const candidates: Array<{ id: number; title: string; url: string; cardEmpty: boolean; cardHasRating: boolean; ariaReviewCount?: number }> = [];
  const seenUrls = new Set<string>();

  // Layer 1: Exact theme cards with data-badge-type="new"
  if (html) {
    const parts = html.split('<div class="product-small col ');
    for (let i = 1; i < parts.length; i++) {
      const chunk = parts[i].slice(0, 7000);
      if (!/data-badge-type="new"/i.test(chunk)) continue;

      const id = Number(chunk.match(/\bpost-(\d+)\b/)?.[1] || '0');
      const url = (chunk.match(/href="(https:\/\/khaihoanpharma\.com\/san-pham\/[^"]+)"/i)?.[1] || '').trim();
      const titleRaw =
        chunk.match(/class="woocommerce-LoopProduct-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ||
        chunk.match(/alt="([^"]+)"/i)?.[1] ||
        '';
      const title = decodeHtmlEntities(titleRaw.replace(/<[^>]+>/g, ''));
      const proofBlock = chunk.match(/<div class="khp-product-proof[^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
      const cardEmpty = /khp-product-proof-empty|Chưa có đánh giá/i.test(proofBlock);
      const cardHasRating = /khp-product-proof-rating/i.test(proofBlock) && !cardEmpty;
      const ariaReviewCount = Number(proofBlock.match(/từ\s+(\d+)\s+đánh giá/i)?.[1] || '0');

      if (url && !seenUrls.has(url)) {
        seenUrls.add(url);
        candidates.push({ id, title: title || url, url, cardEmpty, cardHasRating, ariaReviewCount });
      }
    }
  }

  // Layer 2: Theme-independent heading anchor ("Sản phẩm mới về")
  if (candidates.length === 0 && html) {
    const fallbackL2 = extractProductsAfterHeading(html, 'khaihoanpharma.com', '/san-pham/', 12);
    if (fallbackL2.length > 0) {
      matchedLayer = 'L2-heading-anchor';
      for (const item of fallbackL2) {
        candidates.push({ ...item, cardEmpty: false, cardHasRating: false });
      }
    }
  }

  // Layer 3: Zero-UI WP REST API fallback (immune to full theme/SPA redesigns)
  if (candidates.length === 0) {
    const fallbackL3 = await fetchNewestViaWpApi('khaihoanpharma.com', 12);
    matchedLayer = 'L3-wp-api';
    for (const item of fallbackL3) {
      candidates.push({ ...item, cardEmpty: false, cardHasRating: false });
    }
  }

  // Verify candidates directly on product pages if card says empty or ambiguous
  const items = await mapWithConcurrency(candidates, 4, async (card) => {
    if (card.cardHasRating) {
      return {
        id: card.id,
        title: card.title,
        url: card.url,
        hasReview: true,
        reviewCount: card.ariaReviewCount && card.ariaReviewCount > 0 ? card.ariaReviewCount : 1,
      };
    }
    const check = await inspectProductPageReviewCount(card.url);
    return {
      id: card.id,
      title: card.title,
      url: card.url,
      hasReview: check.hasReview,
      reviewCount: check.reviewCount,
    };
  });

  const unreviewed = items.filter((item) => !item.hasReview);
  return {
    site: 'pharma',
    siteName: 'Khải Hoàn Pharma',
    homeUrl,
    sectionName: 'Sản phẩm mới về',
    matchedLayer,
    totalScanned: items.length,
    alreadyReviewedCount: items.length - unreviewed.length,
    unreviewed,
    items,
  };
}

export async function scanUnreviewedNewArrivals(site: 'derma' | 'pharma'): Promise<NewArrivalScanResult> {
  return site === 'pharma' ? scanPharmaNewArrivals() : scanDermaNewArrivals();
}

// Allow standalone verification: node dist/scan-new-arrivals.js
const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('scan-new-arrivals.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('scan-new-arrivals.js');
if (isMain) {
  Promise.all([scanUnreviewedNewArrivals('derma'), scanUnreviewedNewArrivals('pharma')])
    .then(([derma, pharma]) => console.log(JSON.stringify({ derma, pharma }, null, 2)))
    .catch((err) => {
      console.error('[scan-new-arrivals] Failed:', err?.message || err);
      process.exit(1);
    });
}
