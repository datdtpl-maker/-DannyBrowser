// TypeScript (Node.js ESM, Windows) — MCP Keyword-Hunter Gold Vault & Thuốc Sỉ sync for Khải Hoàn Derma & Pharma

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const HUNTER_DERMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\hunter-keywords-derma.json';
export const HUNTER_PHARMA_PATH = 'C:\\Users\\Admin\\Desktop\\key_derma\\hunter-keywords-pharma.json';
const DEFAULT_MCP_URL = 'http://192.168.1.67:8080/mcp';

const DERMA_CATALOG_TXT = 'C:\\Users\\Admin\\Desktop\\key_derma\\keyderma.txt';
const PHARMA_CATALOG_TXT = 'C:\\Users\\Admin\\Desktop\\key_derma\\keypharma.txt';
const DERMA_HIGH_AOV_JSON = 'C:\\Users\\Admin\\Desktop\\key_derma\\derma-high-aov-products.json';
const PHARMA_HIGH_AOV_JSON = 'C:\\Users\\Admin\\Desktop\\key_derma\\pharma-high-aov-products.json';

export type HunterKeywordEntry = {
  keyword: string;
  score: number;
  searchVolume: number;
  intent: string;
  source: 'gold_vault' | 'thuocsi_nen_ban';
  entityName: string;
  catalogMatched: boolean;
};

export type HunterPoolFile = {
  syncedAt: string;
  site: 'derma' | 'pharma';
  mcpUrl: string;
  serverOverview: {
    goldOpportunitiesGte7: number;
    thuocsiShouldSell: number;
    totalRawKeywords: number;
  };
  totalKeywords: number;
  keywords: HunterKeywordEntry[];
};

const NOISE_BLOCK_RE =
  /(vivo|oppo|iqoo|realme|xiaomi|samsung|iphone|redmi|poco|điện thoại|nồi chiên|nồi cơm|máy ép|máy xay|lò vi sóng|bếp từ|giáng sinh|noel|20\/11|nhà giáo|quà tặng|hoa sáp|thiệp|quả bóng vàng|in js|máy tính|phần mềm ứng dụng|thú y|chó mèo|gia súc|cây trồng|nông nghiệp|phân bón|trồng trọt|cỏ dại|gia cầm|cá cảnh|\.\.\.)/i;

const COMPETITOR_BLOCK_RE =
  /(long châu|pharmacity|an khang|thái minh|trung ương 3|tw3|nam hà|hà tây|hà nội|shopee|lazada|tiki|hasaki|watsons|guardian|medigo|trung tâm thuốc|bách hóa xanh|bình đông|tâm bình|nam dược|sanofi|united pharma|livespo|himalaya|bổ phế|thiên môn bổ phổi|kẹo hồng sâm|kẹo ong vàng|biolac|multi-opc|corbiere|plusszs|xuân nữ|hoạt huyết)/i;

const DERMA_TOPIC_RE =
  /(klenzit|adapalene|differin|azelaic|tretinoin|retinol|dapsone|isotretinoin|oratane|acnotin|panthenol|niacinamide|salicylic|\bb5\b|\bbha\b|\baha\b|chấm mụn|trị mụn|thâm đỏ|thâm mụn|phục hồi da|corticoid|peel da|viêm nang lông|nấm da|kem chống nắng|sunpre|tẩy trang|micellar|sữa rửa mặt|treamax|dermedic|obagi|cerave|laroche|bioderma|aldocont|thâm nách|thâm mông|rạn da)/i;

const PHARMA_STOCKED_BRAND_RE =
  /(collagen elasten|elasten|liposomal glutathion|glutathione codeage|codeage|lineabon|vitamin d3 k2|d3 k2 drops|magnesium bisglycinate|webber naturals|mason natural|canxi hữu cơ|calcium citrate|glucosamin 1500|condition kolmar|nước giải rượu condition|elevit|optimum dim|bioperine|peginpol|acnotin|acuroff|acneskinz|acnecrush|medilight|deriva|nizoral|selsun|imiquad|skinlite|ketoconazole|quasix|tretinoin|isotretinoin|nấm da)/i;

const PHARMA_TOPIC_RE =
  /(collagen|elasten|glutathion|glutathione|codeage|vitamin d3|d3 k2|lineabon|magnesium|magie|webber|canxi|calcium|mason|glucosamin|glucosamine|condition|giải rượu|elevit|optimum dim|bioperine|peginpol|nhuận tràng|acnotin|acuroff|acneskinz|acnecrush|isotretinoin|medilight|đại tràng|men vi sinh|men tiêu hóa|omega 3|nấm da|ketoconazole|nizoral|selsun|deriva|skinlite|imiquad|quasix)/i;

const STOP_TOKENS = new Set([
  'thuoc', 'vien', 'uong', 'kem', 'gel', 'boi', 'chai', 'hop', 'ong', 'goi', 'tuyp', 'cho', 'cua', 'giup',
  'ho', 'tro', 'chinh', 'hang', 'khai', 'hoan', 'pharma', 'derma', 'gia', 'bao', 'nhieu', 'mua', 'dau',
  'cach', 'dung', 'su', 'review', 'tot', 'nhat', 'khong', 'co', 'tri', 'dieu', 'da', 'nguoi', 'tre', 'em',
  'bo', 'sung', 'chong', 'giam', 'lam', 'sang', 'dep', 'nuoc', 'siro', 'xit', 'bot', 'la', 'va', 'cac', 'loai',
  'viem', 'mui', 'hong', 'cam', 'cum', 'sot', 'khang', 'sinh', 'mat', 'nho', 'ngam', 'ban', 'nha', 'duoc', 'pham',
  'tac', 'cong', 'thanh', 'phan', 'ngay', 'dem', 'sau', 'khi', 'hay', 'nen', 'bi', 'may', 'tuoi', 'nhung',
]);

function stripDiacritics(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function extractSignificantTokens(text: string): string[] {
  return stripDiacritics(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_TOKENS.has(w) && !/^\d+(mg|ml|mcg|gr|g|v|o)?$/.test(w));
}

async function loadCatalogTokenSet(txtPath: string, highAovPath: string): Promise<Set<string>> {
  const tokens = new Set<string>();
  try {
    const raw = await readFile(txtPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) continue;
      for (const tok of extractSignificantTokens(clean)) tokens.add(tok);
    }
  } catch {}
  try {
    const raw = await readFile(highAovPath, 'utf8');
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed.products || parsed.items || []);
    for (const item of arr) {
      const text = `${item?.title || item?.name || ''} ${item?.slug || ''}`;
      for (const tok of extractSignificantTokens(text)) tokens.add(tok);
    }
  } catch {}
  return tokens;
}

function countCatalogOverlap(text: string, catalogTokens: Set<string>): number {
  const toks = new Set(extractSignificantTokens(text));
  let hits = 0;
  for (const t of toks) {
    if (catalogTokens.has(t)) hits++;
  }
  return hits;
}

function cleanKeywordText(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\bở đầu\b/gi, 'ở đâu')
    .replace(/\bgiả bao nhiêu\b/gi, 'giá bao nhiêu')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidCommercialKeyword(kw: string): boolean {
  if (!kw || kw.length < 6 || kw.length > 90) return false;
  if (NOISE_BLOCK_RE.test(kw)) return false;
  if (COMPETITOR_BLOCK_RE.test(kw)) return false;
  // Reject broken/cut-off keywords ("5 azelaic acid", "kem phục hồi b5 la", "hữu cơ cho")
  if (/^\d+\s+[a-zA-ZÀ-ỹ]/i.test(kw) && !/^(5|7|10)\s+(cách|dấu hiệu|lợi ích|lý do|lưu ý|triệu chứng)/i.test(kw)) return false;
  if (/\s+(cho|của|và|với|tại|từ|bị|là|la|ở)$/i.test(kw)) return false;
  return true;
}

/**
 * Closed-loop AI Keyword Evaluator: pulls any pending raw keywords from Keyword-Hunter's
 * antigravity_queue, scores them with DeepSeek (1.0-10.0), and submits verdicts directly
 * into Keyword-Hunter SQLite Gold Vault so newly harvested Derma/Pharma seeds graduate automatically!
 */
export async function evaluatePendingHunterQueueWithDeepSeek(
  mcpUrl = (process.env.KEYWORD_HUNTER_MCP_URL || DEFAULT_MCP_URL).trim(),
  limit = 20,
): Promise<{ evaluated: number; goldCount: number; skippedReason?: string }> {
  const apiKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  const model = (process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim();
  if (!apiKey) return { evaluated: 0, goldCount: 0, skippedReason: 'no_deepseek_key' };

  try {
    await callKeywordHunterMcp(
      'initialize',
      {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'codex-deepseek-evaluator', version: '1.0.0' },
      },
      mcpUrl,
    );

    const pendingRaw = await callKeywordHunterMcp(
      'tools/call',
      { name: 'hunter_fetch_pending_batch', arguments: { limit } },
      mcpUrl,
    );
    const parsed = parseMcpToolJson(pendingRaw);
    const items: any[] = Array.isArray(parsed)
      ? parsed
      : (parsed?.items || parsed?.pending_items || parsed?.keywords || parsed?.batch || []);

    if (items.length === 0) {
      return { evaluated: 0, goldCount: 0, skippedReason: 'queue_empty' };
    }

    const compactList = items.slice(0, limit).map((x: any) => ({
      id: x.id ?? x.keyword_id ?? x.rowid,
      keyword: x.keyword,
      search_volume: x.search_volume ?? x.volume ?? 0,
      topic: x.topic || x.topic_name || '',
    }));

    const prompt = `Bạn là chuyên gia SEO Thương mại Điện tử ngành Dược Mỹ Phẩm & Nhà Thuốc tại Việt Nam (cho 2 website khaihoanderma.com và khaihoanpharma.com).
Hãy chấm điểm từng từ khóa dưới đây theo tiêu chí:
- opportunity_score (1.0 - 10.0): >= 7.0 là Cơ hội Vàng (ý định mua hàng cao, tìm hiểu hoạt chất/sản phẩm thật, không rác, không tên đối thủ Long Châu/Pharmacity/Shopee). Chấm <= 4.0 cho từ khóa rác, cắt cụt chữ, nông nghiệp, hoặc ngoài ngành.
- search_intent: "TRANSACTIONAL" | "COMMERCIAL" | "INFORMATIONAL"
- entity_name: tên sản phẩm/hoạt chất chuẩn (ngắn gọn, tiếng Việt)
- ai_summary: 1 câu ngắn nêu lý do chuyển đổi SEO.

Danh sách cần chấm:
${JSON.stringify(compactList)}

Trả về DUY NHẤT JSON hợp lệ theo dạng:
{"evaluations":[{"id":123,"keyword":"...","opportunity_score":8.5,"search_intent":"COMMERCIAL","entity_name":"...","ai_summary":"..."}]}`;

    const dsRes = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You output strict valid JSON only.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!dsRes.ok) {
      return { evaluated: 0, goldCount: 0, skippedReason: `deepseek_http_${dsRes.status}` };
    }
    const dsJson: any = await dsRes.json();
    const content = dsJson?.choices?.[0]?.message?.content || '{}';
    const evalParsed = JSON.parse(content);
    const evals: any[] = Array.isArray(evalParsed?.evaluations) ? evalParsed.evaluations : [];
    if (evals.length === 0) {
      return { evaluated: 0, goldCount: 0, skippedReason: 'empty_ai_response' };
    }

    await callKeywordHunterMcp(
      'tools/call',
      { name: 'hunter_submit_evaluations', arguments: { evaluations: evals } },
      mcpUrl,
    );
    const goldCount = evals.filter((e) => Number(e?.opportunity_score || 0) >= 7.0).length;
    console.log(`[keyword-hunter-ai] DeepSeek evaluated ${evals.length} pending keywords -> ${goldCount} Gold (>=7.0) saved to SQLite!`);
    return { evaluated: evals.length, goldCount };
  } catch (err: any) {
    return { evaluated: 0, goldCount: 0, skippedReason: err?.message || 'eval_error' };
  }
}

async function callKeywordHunterMcp(method: string, params: Record<string, unknown>, endpoint: string): Promise<any> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Math.floor(Math.random() * 1_000_000),
      method,
      params,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} từ keyword-hunter MCP`);
  }
  const text = await res.text();
  const dataLines = text
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  const payload = dataLines.length > 0 ? JSON.parse(dataLines[dataLines.length - 1]) : JSON.parse(text);
  if (payload?.error) {
    throw new Error(payload.error.message || JSON.stringify(payload.error));
  }
  return payload?.result;
}

function parseMcpToolJson(result: any): any {
  const txt = result?.content?.[0]?.text;
  if (typeof txt !== 'string') return result;
  return JSON.parse(txt);
}

async function isFileStale(filePath: string, maxAgeDays: number): Promise<{ stale: boolean; existingCount: number }> {
  try {
    const st = await stat(filePath);
    const ageDays = (Date.now() - st.mtimeMs) / (1000 * 60 * 60 * 24);
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<HunterPoolFile>;
    const existingCount = Array.isArray(parsed.keywords) ? parsed.keywords.length : 0;
    return { stale: ageDays >= maxAgeDays || existingCount === 0, existingCount };
  } catch {
    return { stale: true, existingCount: 0 };
  }
}

export async function syncAllKeywordHunterIfStale(maxAgeDays = 1, force = false): Promise<{
  skipped: boolean;
  mcpOnline: boolean;
  mcpUrl: string;
  derma: { count: number; detail: string };
  pharma: { count: number; detail: string };
  overview?: { goldOpportunitiesGte7: number; thuocsiShouldSell: number; totalRawKeywords: number };
}> {
  const mcpUrl = (process.env.KEYWORD_HUNTER_MCP_URL || DEFAULT_MCP_URL).trim();
  const [dStale, pStale] = await Promise.all([
    isFileStale(HUNTER_DERMA_PATH, maxAgeDays),
    isFileStale(HUNTER_PHARMA_PATH, maxAgeDays),
  ]);

  if (!force && !dStale.stale && !pStale.stale) {
    return {
      skipped: true,
      mcpOnline: true,
      mcpUrl,
      derma: { count: dStale.existingCount, detail: `${dStale.existingCount} kw Vàng (cache)` },
      pharma: { count: pStale.existingCount, detail: `${pStale.existingCount} kw Vàng (cache)` },
    };
  }

  try {
    await callKeywordHunterMcp(
      'initialize',
      {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'codex-omnilogin-bot', version: '1.0.0' },
      },
      mcpUrl,
    );

    // Closed-loop: automatically score any pending raw keywords via DeepSeek BEFORE pulling Gold Vault!
    await evaluatePendingHunterQueueWithDeepSeek(mcpUrl, 20).catch(() => {});

    const [overviewRaw, goldRaw, thuocsiRaw, dermaTokens, pharmaTokens] = await Promise.all([
      callKeywordHunterMcp('tools/call', { name: 'hunter_get_system_overview', arguments: {} }, mcpUrl),
      callKeywordHunterMcp('tools/call', { name: 'hunter_query_gold_vault', arguments: { min_score: 7.0, limit: 200 } }, mcpUrl),
      callKeywordHunterMcp('tools/call', { name: 'hunter_query_thuocsi_products', arguments: { verdict: 'NÊN BÁN', limit: 100 } }, mcpUrl),
      loadCatalogTokenSet(DERMA_CATALOG_TXT, DERMA_HIGH_AOV_JSON),
      loadCatalogTokenSet(PHARMA_CATALOG_TXT, PHARMA_HIGH_AOV_JSON),
    ]);

    const overview = parseMcpToolJson(overviewRaw);
    const goldParsed = parseMcpToolJson(goldRaw);
    const thuocsiParsed = parseMcpToolJson(thuocsiRaw);

    const goldItems: any[] = Array.isArray(goldParsed)
      ? goldParsed
      : (goldParsed?.opportunities || goldParsed?.items || goldParsed?.results || []);
    const thuocsiItems: any[] = Array.isArray(thuocsiParsed?.items) ? thuocsiParsed.items : [];

    const serverOverview = {
      goldOpportunitiesGte7: Number(overview?.metrics?.gold_opportunities_gte_7 || goldItems.length || 0),
      thuocsiShouldSell: Number(thuocsiParsed?.stats?.should_sell || thuocsiItems.length || 0),
      totalRawKeywords: Number(overview?.metrics?.total_raw_keywords || 0),
    };

    const dermaMap = new Map<string, HunterKeywordEntry & { rankScore: number }>();
    const pharmaMap = new Map<string, HunterKeywordEntry & { rankScore: number }>();

    const upsert = (
      map: Map<string, HunterKeywordEntry & { rankScore: number }>,
      entry: HunterKeywordEntry,
      rankScore: number,
    ) => {
      const key = stripDiacritics(entry.keyword);
      const prev = map.get(key);
      if (!prev || rankScore > prev.rankScore) {
        map.set(key, { ...entry, rankScore });
      }
    };

    // 1. Ingest Gold Vault opportunities (score >= 7.0) matched to Derma & Pharma domains + catalogs
    for (const item of goldItems) {
      const kw = cleanKeywordText(item?.keyword || '');
      const score = Number(item?.opportunity_score ?? item?.score ?? 0);
      if (score < 7.0 || !isValidCommercialKeyword(kw)) continue;

      const intent = String(item?.search_intent || item?.intent || 'COMMERCIAL').toUpperCase();
      const vol = Number(item?.search_volume || 0);
      const entityName = cleanKeywordText(item?.entity_name || '');
      const topic = cleanKeywordText(item?.topic || item?.category || '');
      const combined = `${kw} ${entityName} ${topic}`;

      const dOverlap = countCatalogOverlap(kw, dermaTokens);
      const pOverlap = countCatalogOverlap(kw, pharmaTokens);
      const isDermaMatch = DERMA_TOPIC_RE.test(kw) || (dOverlap >= 2 && /da liễu|dược mỹ phẩm|trị mụn|thâm|phục hồi/i.test(topic));
      // Keep Pharma focused on pharmacy/TPCN & real Pharma catalog products (avoid duplicating Derma Klenzit/B5/Azelaic skincare cluster into Pharma)
      const isPureDermaSkincare = /(klenzit|azelaic|kem b5|phục hồi da b5|phục hồi b5|peel da|thâm mông|thâm nách|rạn da)/i.test(kw);
      const isPharmaMatch = !isPureDermaSkincare && (PHARMA_TOPIC_RE.test(kw) || (pOverlap >= 2 && /dược phẩm|thuốc|tpcn|da liễu/i.test(topic)));

      const intentBonus = intent === 'TRANSACTIONAL' ? 2.0 : intent === 'COMMERCIAL' ? 1.2 : 0.3;
      const volBonus = Math.min(2.5, Math.log10(vol + 10) * 0.55);

      if (isDermaMatch) {
        upsert(
          dermaMap,
          {
            keyword: kw,
            score,
            searchVolume: vol,
            intent,
            source: 'gold_vault',
            entityName,
            catalogMatched: dOverlap >= 1,
          },
          score + intentBonus + volBonus + Math.min(4, dOverlap * 1.8),
        );
      }

      if (isPharmaMatch) {
        if (/^(thuốc và dược phẩm|thuốc dược phẩm|dược phẩm có phải thuốc không|thuốc dược mỹ phẩm)$/i.test(kw)) {
          continue;
        }
        upsert(
          pharmaMap,
          {
            keyword: kw,
            score,
            searchVolume: vol,
            intent,
            source: 'gold_vault',
            entityName,
            catalogMatched: pOverlap >= 1,
          },
          score + intentBonus + volBonus + Math.min(4, pOverlap * 1.8),
        );
      }
    }

    // 2. Ingest Thuốc Sỉ "NÊN BÁN" commercial suggest queries STRICTLY matching stocked Khải Hoàn Pharma products (0% unrelated/agriculture noise!)
    for (const item of thuocsiItems) {
      const prodName = cleanKeywordText(item?.original_name || item?.search_keyword || '');
      const seedKw = cleanKeywordText(item?.search_keyword || '');
      if (NOISE_BLOCK_RE.test(prodName) || COMPETITOR_BLOCK_RE.test(prodName)) continue;

      const combinedProd = `${prodName} ${seedKw}`;
      const pOverlap = countCatalogOverlap(combinedProd, pharmaTokens);
      const exactStockedMatch = PHARMA_STOCKED_BRAND_RE.test(combinedProd);
      // Require strong proof product is actually stocked on khaihoanpharma.com (>=2 distinct catalog tokens OR exact stocked brand/ingredient)
      if (!exactStockedMatch && pOverlap < 2) continue;

      const aiScore = Math.max(7.8, Number(item?.ai_score ?? item?.score ?? 8.4));
      let samples: string[] = [];
      try {
        const parsed = typeof item?.suggest_samples_json === 'string'
          ? JSON.parse(item.suggest_samples_json)
          : item?.suggest_samples_json;
        if (Array.isArray(parsed)) samples = parsed.map((s) => cleanKeywordText(String(s || '')));
      } catch {}

      const commercialCandidates = [
        ...(seedKw.length >= 6 ? [seedKw] : []),
        ...samples.filter((s) => /giá|mua ở đâu|chính hãng|công dụng|cách dùng|uống|tốt không|review|trẻ em|bà bầu/i.test(s)),
        ...samples,
      ].filter((kw) => isValidCommercialKeyword(kw) && (PHARMA_STOCKED_BRAND_RE.test(kw) || countCatalogOverlap(kw, pharmaTokens) >= 2));

      let addedForProduct = 0;
      for (const kw of commercialCandidates) {
        if (addedForProduct >= 4) break;
        const kwOverlap = countCatalogOverlap(kw, pharmaTokens);
        upsert(
          pharmaMap,
          {
            keyword: kw,
            score: aiScore,
            searchVolume: Number(item?.commercial_suggest_count || 10) * 100,
            intent: /giá|mua|chính hãng/i.test(kw) ? 'TRANSACTIONAL' : 'COMMERCIAL',
            source: 'thuocsi_nen_ban',
            entityName: prodName,
            catalogMatched: true,
          },
          aiScore + (exactStockedMatch ? 2.5 : 1.2) + Math.min(4, (pOverlap + kwOverlap) * 1.4),
        );
        addedForProduct++;
      }
    }

    const finalize = (map: Map<string, HunterKeywordEntry & { rankScore: number }>, limit: number): HunterKeywordEntry[] =>
      Array.from(map.values())
        .sort((a, b) => b.rankScore - a.rankScore)
        .slice(0, limit)
        .map(({ rankScore: _r, ...rest }) => rest);

    const dermaList = finalize(dermaMap, 80);
    const pharmaList = finalize(pharmaMap, 80);

    const nowIso = new Date().toISOString();
    await mkdir(dirname(HUNTER_DERMA_PATH), { recursive: true });

    if (dermaList.length > 0) {
      const payload: HunterPoolFile = {
        syncedAt: nowIso,
        site: 'derma',
        mcpUrl,
        serverOverview,
        totalKeywords: dermaList.length,
        keywords: dermaList,
      };
      await writeFile(HUNTER_DERMA_PATH, JSON.stringify(payload, null, 2), 'utf8');
    }

    if (pharmaList.length > 0) {
      const payload: HunterPoolFile = {
        syncedAt: nowIso,
        site: 'pharma',
        mcpUrl,
        serverOverview,
        totalKeywords: pharmaList.length,
        keywords: pharmaList,
      };
      await writeFile(HUNTER_PHARMA_PATH, JSON.stringify(payload, null, 2), 'utf8');
    }

    return {
      skipped: false,
      mcpOnline: true,
      mcpUrl,
      overview: serverOverview,
      derma: { count: dermaList.length, detail: `${dermaList.length} kw Vàng mới` },
      pharma: { count: pharmaList.length, detail: `${pharmaList.length} kw Vàng+ThuốcSỉ mới` },
    };
  } catch (err: any) {
    return {
      skipped: true,
      mcpOnline: false,
      mcpUrl,
      derma: { count: dStale.existingCount, detail: `${dStale.existingCount} kw (offline cache)` },
      pharma: { count: pStale.existingCount, detail: `${pStale.existingCount} kw (offline cache)` },
    };
  }
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('sync-keyword-hunter.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('sync-keyword-hunter.js');
if (isMain) {
  const force = process.argv.includes('--force');
  syncAllKeywordHunterIfStale(1, force)
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error('[sync-keyword-hunter] Failed:', err?.message || err);
      process.exit(1);
    });
}
