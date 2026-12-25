import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const KEYDERMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keyderma.txt';
const KEYPHARMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma.txt';
const SUGGEST_DERMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-derma.json';
const SUGGEST_PHARMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\suggest-keywords-pharma.json';

const BLOCKED_SUGGEST_TERMS = [
  'shopee',
  'lazada',
  'tiki',
  'tiktok',
  'facebook',
  'youtube',
  'long châu',
  'long chau',
  'pharmacity',
  'an khang',
  'hasaki',
  'guardian',
  'watson',
  'medigo',
  'nhà thuốc 365',
  'lừa đảo',
  'lua dao',
  'giả',
  'fake',
  'tuyển dụng',
  'murad',
  'obagi',
  'paula',
  'la roche',
  'laroche',
  'bioderma',
  'vichy',
  'svr',
  'eucerin',
  'cerave',
  'neutrogena',
  'the ordinary',
  'kiehl',
  'skinceuticals',
  'innisfree',
  'klairs',
  'cosrx',
  'anessa',
  'senka',
  'cetaphil',
  'avene',
  'megaduo',
  'klenzit',
  'differin',
  'epiduo',
  'derma forte',
  'simple',
  'là gì',
  'la gi',
  'định nghĩa',
  'tác hại của',
];

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function readTopSeeds(filePath: string, limit = 20): string[] {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  const seeds: string[] = [];
  const seen = new Set<string>();
  for (const line of raw) {
    // Keep clean short seed (first 3-4 words, strip brand suffix so Google returns natural customer queries)
    const cleaned = line
      .replace(/khải hoàn\s*(derma|pharma)?|khai hoan\s*(derma|pharma)?|chính hãng/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const shortSeed = cleaned.split(/\s+/).slice(0, 4).join(' ').trim();
    if (shortSeed.length < 4) continue;
    const key = shortSeed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      seeds.push(shortSeed);
      if (seeds.length >= limit) break;
    }
  }
  return seeds;
}

function isCleanSuggestion(query: string): boolean {
  const lower = query.trim().replace(/\bở đầu\b/gi, 'ở đâu').toLowerCase();
  if (lower.length < 6 || lower.length > 85) return false;
  const words = lower.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 10) return false;
  if (BLOCKED_SUGGEST_TERMS.some((bad) => lower.includes(bad))) return false;
  return true;
}

export async function fetchGoogleSuggestions(seed: string): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=vi&gl=vn&q=${encodeURIComponent(seed)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  return (data[1] as unknown[])
    .map((x) => String(x || '').trim())
    .filter(isCleanSuggestion);
}

const DERMA_FALLBACK_VN_SEEDS = [
  'serum trị nám',
  'kem trị mụn ẩn',
  'sữa rửa mặt cho da dầu mụn',
  'kem chống nắng nâng tone',
  'serum phục hồi sau peel',
  'kem dưỡng b5 phục hồi',
  'tretinoin trị mụn',
  'serum niacinamide',
  'gel chấm mụn viêm',
  'retinol chống lão hóa',
  'serum aha làm sáng da',
  'kem phục hồi da tổn thương',
];

const PHARMA_COMMERCIAL_VN_SEEDS = [
  'collagen elasten chính hãng',
  'liposomal glutathione codeage',
  'elevit bầu chính hãng',
  'elevit sau sinh bayer',
  'lineabon d3 k2 giá',
  'kem quasix trị đỏ da',
  'magnesium bisglycinate webber',
  'canxi mason natural d3',
  'optimum dim bioperine',
  'an cung ngưu samsung',
  'skinlite cream trị nám',
  'deriva bpo trị mụn',
  'acnotin 10mg giá',
  'imiquad 5% trị mụn cóc',
  'klena duo forte gel',
  'dầu gội selsun trị gàu',
  'dầu gội nizoral trị gàu',
  'men vi sinh bioamicus',
];

export async function syncGoogleSuggestForSite(
  siteKey: 'derma' | 'pharma',
  seedFilePath = siteKey === 'derma' ? KEYDERMA_PATH : KEYPHARMA_PATH,
  outPath = siteKey === 'derma' ? SUGGEST_DERMA_PATH : SUGGEST_PHARMA_PATH,
) {
  const fileSeeds = readTopSeeds(seedFilePath, 20);
  const seeds = siteKey === 'derma'
    ? Array.from(new Set([...DERMA_FALLBACK_VN_SEEDS, ...fileSeeds])).slice(0, 26)
    : Array.from(new Set([...PHARMA_COMMERCIAL_VN_SEEDS, ...fileSeeds])).slice(0, 28);
  const seen = new Set<string>();
  const suggestions: Array<{ keyword: string; seed: string }> = [];

  for (const seed of seeds) {
    try {
      const items = await fetchGoogleSuggestions(seed);
      for (const kw of items.slice(0, 5)) {
        const key = kw.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ keyword: kw, seed });
        }
      }
    } catch {
      // ignore transient network errors per seed
    }
    await sleep(160);
  }

  const output = {
    generatedAt: new Date().toISOString(),
    source: 'google-autocomplete-vn',
    siteKey,
    seedCount: seeds.length,
    count: suggestions.length,
    keywords: suggestions,
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');

  return {
    siteKey,
    seedCount: seeds.length,
    count: suggestions.length,
    outPath,
    preview: suggestions.slice(0, 8).map((s) => s.keyword),
  };
}

export async function syncAllGoogleSuggestIfStale(maxAgeDays = 7) {
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  const isStale = (p: string) => {
    if (!existsSync(p)) return true;
    try {
      return Date.now() - statSync(p).mtimeMs >= maxAgeMs;
    } catch {
      return true;
    }
  };

  const results: { derma?: { skipped: boolean; detail: string }; pharma?: { skipped: boolean; detail: string } } = {};

  for (const siteKey of ['derma', 'pharma'] as const) {
    const outPath = siteKey === 'derma' ? SUGGEST_DERMA_PATH : SUGGEST_PHARMA_PATH;
    if (isStale(outPath)) {
      try {
        const res = await syncGoogleSuggestForSite(siteKey);
        results[siteKey] = { skipped: false, detail: `${res.count} kw mới` };
      } catch (e: any) {
        results[siteKey] = { skipped: true, detail: `err: ${e?.message || e}` };
      }
    } else {
      try {
        const parsed = JSON.parse(readFileSync(outPath, 'utf8'));
        results[siteKey] = { skipped: true, detail: `${parsed.count || 0} kw (cache)` };
      } catch {
        results[siteKey] = { skipped: true, detail: 'cache' };
      }
    }
  }

  return results;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('sync-google-suggest.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('sync-google-suggest.js');
if (isMain) {
  Promise.all([syncGoogleSuggestForSite('derma'), syncGoogleSuggestForSite('pharma')])
    .then(([derma, pharma]) => console.log(JSON.stringify({ derma, pharma }, null, 2)))
    .catch((err) => {
      console.error('[sync-google-suggest] Failed:', err?.message || err);
      process.exit(1);
    });
}
