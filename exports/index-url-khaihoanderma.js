const DEFAULTS = {
  filePath: 'C:\\Users\\Admin\\Downloads\\khaihoanderma.txt',
  progressDbPath: 'C:\\Users\\Admin\\Downloads\\khaihoanderma-progress.json',
  exportPath: 'C:\\Users\\Admin\\Downloads\\index-url-output.json',
  gscUrl: 'https://search.google.com/u/0/search-console?resource_id=https%3A%2F%2Fkhaihoanderma.com%2F'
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

async function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function gotoSafe(url, label = '[nav]') {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      console.log(`${label} Navigating to: ${url}`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 });
      return;
    } catch (err) {
      console.warn(`${label} Attempt ${attempt + 1} warning: ${err.message || err}`);
      if (attempt >= 2) throw err;
      await wait(3000);
    }
  }
}

async function gotoGscSafe(url, label = '[gsc]') {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(`${label} (Attempt ${attempt}/3) Navigating to GSC: ${url}`);
      
      // Navigate to GSC with domcontentloaded; catch timeout so we can check if DOM rendered anyway
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch((e) => {
        console.warn(`${label} page.goto warning: ${e.message || e}`);
      });

      // Poll up to 30s for the GSC search input (must be enabled and editable, not the disabled Material ghost input)
      for (let s = 0; s < 30; s++) {
        const isReady = await page.evaluate(() => {
          const inp = document.querySelector('input[aria-label*="Inspect any URL"]:not([disabled]), input[aria-label*="Kiểm tra mọi URL"]:not([disabled]), header input[type="text"]:not([disabled]):not([readonly])');
          if (inp && !inp.disabled && !inp.readOnly) {
            const rect = inp.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          }
          return false;
        }).catch(() => false);

        if (isReady) {
          console.log(`${label} GSC inspection input is ready.`);
          await wait(1000);
          return true;
        }
        await wait(1000);
      }
      console.warn(`${label} Search input not ready after attempt ${attempt}`);
    } catch (err) {
      console.warn(`${label} Attempt ${attempt} warning: ${err.message || err}`);
    }
    await wait(2000);
  }

  // Final check: is input ready anyway?
  const finalCheck = await page.evaluate(() => {
    return Boolean(document.querySelector('input[aria-label*="Inspect any URL"]:not([disabled]), input[aria-label*="Kiểm tra mọi URL"]:not([disabled]), header input[type="text"]:not([disabled]):not([readonly])'));
  }).catch(() => false);

  if (finalCheck) {
    console.log(`${label} GSC ready via final DOM check.`);
    return true;
  }
  throw new Error(`Timeout: Không thể mở Google Search Console (${url})`);
}

const RECENT_REVIEW_MEMORY = {
  names: [],
  openings: [],
};

function pickRandomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function buildDermaReviewPersona() {
  const personas = [
    { gender: 'nữ', profile: 'sinh viên 20-23 tuổi, da dầu dễ nổi mụn, hay tìm hiểu kỹ thành phần trước khi mua' },
    { gender: 'nữ', profile: 'nhân viên văn phòng 26-32 tuổi, ngồi điều hòa nhiều nên da hay khô/sạm, thích đồ thấm nhanh' },
    { gender: 'nữ', profile: 'mẹ bỉm sữa 28-35 tuổi, ưu tiên sản phẩm dịu nhẹ, an toàn, rõ nguồn gốc chính hãng' },
    { gender: 'nam', profile: 'nam giới 24-34 tuổi, thích skincare tối giản, không bết dính, đánh giá ngắn gọn đi thẳng vào hiệu quả' },
    { gender: 'nữ', profile: 'khách đã quen dùng treatment/peel da, có kiến thức cơ bản về hoạt chất da liễu' },
    { gender: 'nữ', profile: 'khách da nhạy cảm từng bị kích ứng nhiều loại nên khá kỹ tính khi đánh giá' },
    { gender: 'nam', profile: 'nam sinh viên/mới đi làm 21-27 tuổi, mua theo gợi ý bạn bè hoặc dược sĩ tư vấn' },
    { gender: 'nữ', profile: 'khách ở tỉnh đặt mua online lần 2 vì lọ trước dùng hợp da' },
  ];

  const contexts = [
    'mới dùng thử được 4-5 ngày đầu, chia sẻ cảm nhận tức thì khi bôi lên da',
    'đã dùng đều đặn khoảng 2-3 tuần và bắt đầu thấy da cải thiện rõ',
    'dùng gần hết lọ/tuýp đầu tiên rồi mới quay lại đánh giá, chuẩn bị mua thêm',
    'mua về dùng kèm trong routine buổi tối thấy hợp, không bị nặng mặt hay châm chích',
    'lần đầu đặt ở shop Khải Hoàn Derma, kiểm tra hàng chuẩn chính hãng date mới rồi dùng thấy ổn',
    'được shop tư vấn đúng tình trạng da nên dùng thấy êm hơn hẳn loại cũ từng dùng',
  ];

  const styles = [
    'viết rất ngắn gọn, mộc mạc đời thường (12-20 chữ, 1 câu tự nhiên như khách nhắn nhanh)',
    'viết vừa phải, thực tế và cụ thể (22-38 chữ, 2 câu: 1 câu tình trạng da/trải nghiệm, 1 câu hiệu quả thực tế)',
    'viết chi tiết có tâm kiểu khách kỹ tính (35-52 chữ, 2-3 câu, nhắc rõ thành phần nổi bật và cảm giác trên da)',
    'viết gọn gàng, điềm đạm, khách quan, ít cảm thán (15-28 chữ, không dùng từ sáo rỗng)',
    'viết thân thiện kiểu người trẻ chia sẻ thật lòng (18-32 chữ, tự nhiên, tuyệt đối không viết kiểu quảng cáo)',
  ];

  const punctuationStyles = [
    'KHÔNG viết hoa chữ cái đầu câu và KHÔNG đặt dấu chấm cuối câu, chỉ ngắt nhịp bằng dấu phẩy tự nhiên kiểu nhắn trên điện thoại',
    'viết hoa đầu câu chuẩn chỉnh, dùng dấu chấm và dấu phẩy rõ ràng kiểu người kỹ tính',
    'ngắt ý bằng dấu phẩy và kết câu nhẹ bằng 1 dấu chấm than (!) tự nhiên, không lạm dụng nhiều dấu',
    'viết 2 câu ngắn tách nhau bằng dấu chấm, câu cuối không có dấu chấm để tạo cảm giác tự nhiên',
    'dùng dấu gạch ngang (-) hoặc dấu / nhẹ ở 1 chỗ khi liệt kê 2 cảm nhận (ví dụ: thấm nhanh - không bí da)',
    'dùng dấu ba chấm (...) nhẹ ở giữa hoặc cuối câu kiểu khách kể chuyện thật',
  ];

  const nameStyles = [
    'họ tên đầy đủ 3 chữ tự nhiên (ví dụ: Trần Ngọc Hân, Phạm Quốc Huy)',
    'chỉ gồm tên đệm + tên 2 chữ như khách hay điền form (ví dụ: Minh Thư, Hoàng Nam, Thanh Trúc)',
    'xưng hô + tên gần gũi (ví dụ: Chị Hà, Anh Tuấn, Bé Vy, Mẹ Sóc)',
    'tên + năm sinh/biệt danh nhẹ (ví dụ: Huyền 96, Thảo Nhi, Khánh An)',
    'họ tên viết thường không dấu kiểu khách gõ nhanh (ví dụ: linh nguyen, quang minh)',
  ];

  const angles = [
    'tập trung vào 1-2 hoạt chất/thành phần CÓ THẬT trong mô tả sản phẩm và tác dụng thực tế của nó trên da (giúp giàu ngữ nghĩa SEO tự nhiên)',
    'tập trung vào kết cấu/cảm giác khi dùng (thấm nhanh, dịu nhẹ, không bí, sạch thoáng...) kết hợp công dụng chính của sản phẩm',
    'tập trung vào việc giải quyết đúng vấn đề da được nêu trong mô tả sản phẩm',
    'kết hợp khen chất lượng chính hãng/tư vấn đúng loại và 1 công dụng rõ rệt nhất khi sử dụng',
  ];

  const surnames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Trương', 'Đinh'];

  return {
    persona: pickRandomItem(personas),
    context: pickRandomItem(contexts),
    style: pickRandomItem(styles),
    punctuationStyle: pickRandomItem(punctuationStyles),
    nameStyle: pickRandomItem(nameStyles),
    angle: pickRandomItem(angles),
    suggestedSurname: pickRandomItem(surnames),
  };
}

async function generateReviewWithAI(productTitle, productDesc, deepseekApiKey = '', deepseekModel = 'deepseek-chat') {
  const ctx = buildDermaReviewPersona();
  const avoidNamesText = RECENT_REVIEW_MEMORY.names.length > 0
    ? `\n- TUYỆT ĐỐI KHÔNG dùng lại các tên đã dùng gần đây: ${RECENT_REVIEW_MEMORY.names.slice(-20).join(', ')}.`
    : '';
  const avoidOpeningsText = RECENT_REVIEW_MEMORY.openings.length > 0
    ? `\n- TUYỆT ĐỐI KHÔNG mở đầu câu giống các kiểu vừa viết: ${RECENT_REVIEW_MEMORY.openings.slice(-12).map((s) => `"${s}"`).join(', ')}.`
    : '';

  const prompt = `Bạn đang nhập vai một khách hàng thật người Việt Nam (giới tính: ${ctx.persona.gender}) viết đánh giá 5 sao sau khi mua mỹ phẩm/dược mỹ phẩm tại Khải Hoàn Derma.

Hồ sơ cá nhân hóa riêng cho lượt đánh giá này:
- Chân dung khách: ${ctx.persona.profile}
- Bối cảnh trải nghiệm: ${ctx.context}
- Độ dài & văn phong: ${ctx.style}
- Quy cách DẤU CÂU & CHÍNH TẢ riêng lượt này: ${ctx.punctuationStyle}
- Kiểu TÊN KHÁCH HÀNG riêng lượt này: ${ctx.nameStyle} (gợi ý họ nếu dùng họ tên: ${ctx.suggestedSurname}, khớp giới tính ${ctx.persona.gender})
- Góc độ nhấn mạnh: ${ctx.angle}

Thông tin sản phẩm thực tế (NGUỒN SỰ THẬT DUY NHẤT):
- Tên sản phẩm: ${productTitle}
- Mô tả / Thành phần: ${productDesc}

QUY TẮC BẮT BUỘC:
1. CHÍNH XÁC 100% VỀ THÀNH PHẦN & CÔNG DỤNG (TỐT CHO SEO): Nhắc tự nhiên 1-2 tên hoạt chất, thành phần hoặc công dụng CÓ THẬT trong Tên sản phẩm và Mô tả phía trên. Tuyệt đối KHÔNG bịa thêm hoạt chất, mùi hương hay công dụng không tồn tại.
2. GIỌNG NGƯỜI THẬT — ĐA DẠNG CẢ DẤU CÂU: Tuân thủ đúng "Quy cách DẤU CÂU" ở trên để không bình luận nào giống bình luận nào. CẤM tuyệt đối văn mẫu AI ("Sản phẩm rất tốt", "giao hàng nhanh, đóng gói cẩn thận", "nha mọi người", "rất ưng ý", "mọi người nên mua", "xứng đáng 5 sao").
3. KHÔNG dùng emoji thừa, không viết hoa kiểu PR quảng cáo.
4. Tạo 1 tên khách hàng đúng theo "Kiểu TÊN KHÁCH HÀNG" ở trên và 1 email cá nhân tự nhiên khớp tên đó.${avoidNamesText}${avoidOpeningsText}

Trả về duy nhất JSON hợp lệ theo cấu trúc:
{
  "name": "Tên khách hàng",
  "email": "Email tương ứng",
  "review": "Nội dung đánh giá cá nhân hóa"
}`;

  const dsKey = deepseekApiKey || param('deepseekApiKey') || (typeof process !== 'undefined' && process.env?.DEEPSEEK_API_KEY) || '';
  const dsModel = deepseekModel || param('deepseekModel') || (typeof process !== 'undefined' && process.env?.DEEPSEEK_MODEL) || 'deepseek-chat';

  if (!dsKey) {
    throw new Error('Missing DEEPSEEK_API_KEY. Please configure in .env.');
  }

  let attempts = 0;
  while (attempts < 3) {
    attempts++;
    try {
      const response = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${dsKey}`,
        },
        body: JSON.stringify({
          model: dsModel,
          messages: [
            { role: 'system', content: 'Bạn là người tiêu dùng Việt Nam thật viết đánh giá sản phẩm tự nhiên. Luôn trả về duy nhất JSON hợp lệ.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 1.25,
        }),
      });
      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`DeepSeek API error ${response.status}: ${errText}`);
      }
      const data = await response.json();
      const contentText = data.choices?.[0]?.message?.content || '';

      if (!contentText) throw new Error('AI returned empty message content.');
      const cleanJson = contentText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleanJson);
      const name = String(parsed.name || '').trim();
      const email = String(parsed.email || '').trim();
      const review = String(parsed.review || '').trim();

      if (!name || !email || !review) {
        throw new Error('AI returned invalid JSON structure.');
      }

      RECENT_REVIEW_MEMORY.names.push(name);
      const opening = review.split(/\s+/).slice(0, 4).join(' ');
      if (opening) RECENT_REVIEW_MEMORY.openings.push(opening);

      return { name, email, review };
    } catch (err) {
      console.warn(`[AI-Warning] Attempt ${attempts} failed: ${err.message}`);
      if (attempts >= 3) throw err;
      await wait(2000);
    }
  }
}

async function main() {
  const config = {
    filePath: String(param('filePath') || DEFAULTS.filePath),
    progressDbPath: String(param('progressDbPath') || DEFAULTS.progressDbPath),
    exportPath: String(param('exportPath') || DEFAULTS.exportPath),
    gscUrl: String(param('gscUrl') || DEFAULTS.gscUrl),
    deepseekApiKey: String(param('deepseekApiKey') || (typeof process !== 'undefined' && process.env?.DEEPSEEK_API_KEY) || ''),
    deepseekModel: String(param('deepseekModel') || (typeof process !== 'undefined' && process.env?.DEEPSEEK_MODEL) || 'deepseek-chat'),
  };

  async function removeUrlFromFile(filePath, urlToRemove) {
    try {
      const content = await omni.file.read(filePath);
      const lines = content.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const remainingLines = lines.filter(line => line !== urlToRemove);
      await omni.file.write(filePath, remainingLines.join('\r\n'));
      console.log(`[index] Removed URL from queue file: ${urlToRemove}`);
    } catch (err) {
      console.error('[index] Failed to remove URL from file:', err.message || err);
    }
  }

  console.log('[index] Reading URL list from: ' + config.filePath);
  let fileContent = '';
  try {
    fileContent = await omni.file.read(config.filePath);
  } catch (err) {
    console.error('[index] Cannot read link file:', err.message || String(err));
    throw new Error('Không thể đọc file link tại ' + config.filePath);
  }

  const urls = fileContent.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  console.log(`[index] Found ${urls.length} URLs in text file.`);

  if (urls.length === 0) {
    console.log('[index] URL file is empty.');
    const output = {
      quotaExceeded: false,
      indexedCount: 0,
      alreadyIndexedCount: 0,
      unindexedUrls: [],
      finishedAt: new Date().toISOString()
    };
    await omni.file.write(config.exportPath, JSON.stringify(output, null, 2));
    return;
  }

  // Load progress database
  let progress = { indexed: [], reviewed: [] };
  try {
    const rawProgress = await omni.file.read(config.progressDbPath);
    if (rawProgress) {
      progress = JSON.parse(rawProgress);
    }
  } catch (e) {
    console.log('[index] Starting fresh progress tracking');
  }

  if (!Array.isArray(progress.indexed)) progress.indexed = [];
  if (!Array.isArray(progress.reviewed)) progress.reviewed = [];

  // ==========================================
  // PHASE 1: WooCommerce Product Reviews
  // ==========================================
  const pendingProducts = urls.filter((u) => /\/(product|san-pham)\//i.test(u) && !progress.reviewed.includes(u));
  if (pendingProducts.length === 0) {
    console.log('[review] Không có URL sản phẩm cần đánh giá (toàn bộ là bài viết hoặc đã đánh giá) -> Bỏ qua Phase 1, vào thẳng GSC Index!');
    reportStep('gsc_navigating', 'File bài viết: Bỏ qua đánh giá, vào thẳng GSC khai báo Index...');
  } else {
    console.log(`[review] Starting product review phase for ${pendingProducts.length} product URL(s)...`);
  }
  for (let i = 0; i < urls.length; i++) {
    if (pendingProducts.length === 0) break;
    const targetUrl = urls[i];
    const isProduct = /\/(product|san-pham)\//i.test(targetUrl);
    
    if (!isProduct) {
      console.log(`[review] URL [${i + 1}/${urls.length}] is not a product. Skipping review: ${targetUrl}`);
      continue;
    }

    if (progress.reviewed.includes(targetUrl)) {
      console.log(`[review] URL [${i + 1}/${urls.length}] already reviewed. Skipping: ${targetUrl}`);
      continue;
    }

    console.log(`\n--------------------------------------------`);
    console.log(`[review] Reviewing product [${i + 1}/${urls.length}]: ${targetUrl}`);
    reportStep('derma_start', `Đánh giá: ${targetUrl}`);

    try {
      await gotoSafe(targetUrl, '[review]');
      await wait(3000);

      // Adaptive DOM v2: Open review tab/section regardless of theme (WooCommerce tabs, Flatsome, accordion, custom sections)
      await page.evaluate(() => {
        const direct = document.querySelector('#tab-title-reviews a, a[href="#tab-reviews"], a[href="#reviews"], #reviews, #khp-review-form');
        if (direct) {
          direct.scrollIntoView({ behavior: 'instant', block: 'center' });
          if (direct.tagName === 'A' || direct.tagName === 'BUTTON') {
            try { direct.click(); } catch {}
          }
          return;
        }
        const intentTab = Array.from(document.querySelectorAll('a, button, [role="tab"], summary')).find((el) => {
          const t = (el.innerText || el.textContent || '').trim();
          return t.length <= 35 && /^(đánh giá|nhận xét|bình luận|reviews)/i.test(t);
        });
        if (intentTab) {
          intentTab.scrollIntoView({ behavior: 'instant', block: 'center' });
          try { intentTab.click(); } catch {}
        }
      }).catch(() => {});
      await wait(2000);

      // Adaptive existing-review detector (works on WooCommerce, Derma Shopee-style overview, custom Khải Hoàn themes, and Schema)
      const hasReviews = await page.evaluate(() => {
        if (document.querySelector('.khp-review-empty')) return false;
        const filterAll = document.querySelector('[data-khp-review-filter="all"]');
        if (filterAll) {
          const m = (filterAll.textContent || '').match(/\((\d+)\)/);
          if (m) return parseInt(m[1], 10) > 0;
        }
        const shopeeAll = Array.from(document.querySelectorAll('.shopee-rating-overview__filter')).find((el) => /tất cả/i.test(el.textContent || ''));
        if (shopeeAll) {
          const m = (shopeeAll.textContent || '').match(/\((\d+)\)/);
          if (m) return parseInt(m[1], 10) > 0;
        }
        const items = document.querySelectorAll('.commentlist > li, .khp-review-list > li, .khp-review-results li[id^="comment-"], .khp-review-results .khp-review-item, [data-khp-reviews] .khp-review-item, [itemprop="review"]');
        if (items.length > 0) return true;
        const bodyTxt = (document.body.innerText || '').toLowerCase();
        if (bodyTxt.includes('hãy là người đầu tiên nhận xét') || bodyTxt.includes('chưa có đánh giá nào')) return false;
        return false;
      }).catch(() => false);
      if (hasReviews) {
        console.log('[review] Product already has reviews on website. Skipping review.');
        progress.reviewed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        continue;
      }

      // Adaptive check: locate ANY review form (WooCommerce #commentform OR custom review form containing a textarea)
      const commentFormExists = await page.evaluate(() => {
        if (document.querySelector('#commentform, #khp-review-form, form.khp-review-compose, textarea#comment, textarea#khp-review-message')) return true;
        return Array.from(document.querySelectorAll('form')).some((f) => Boolean(f.querySelector('textarea')));
      }).catch(() => false);
      if (!commentFormExists) {
        console.log('[review] Review form not found/disabled. Skipping.');
        continue;
      }

      const aiKey = config.deepseekApiKey;
      if (!aiKey) {
        console.warn('[review] DEEPSEEK_API_KEY is missing. Skipping AI review generation.');
        continue;
      }

      // Adaptive product title & ingredients extractor (3-layer fallback so theme changes never break AI ingredient accuracy)
      const { productTitle, productDesc } = await page.evaluate(() => {
        const titleEl =
          document.querySelector('h1.product-title, h1.product_title, h1.entry-title, main h1, h1') ||
          document.querySelector('meta[property="og:title"]');
        const titleText = titleEl
          ? (titleEl.tagName === 'META' ? titleEl.getAttribute('content') : titleEl.textContent)
          : document.title;
        const descParts = [];
        for (const sel of [
          '.khd-product-facts',
          '.woocommerce-product-details__short-description',
          '.khp-product-excerpt',
          '.khp-product-facts',
          '#tab-description',
          '.custom-product-description .desc-content',
          '.custom-product-description',
          '[itemprop="description"]',
        ]) {
          const el = document.querySelector(sel);
          if (el && el.textContent.trim()) descParts.push(el.textContent.trim());
        }
        if (descParts.length === 0) {
          const mainEl = document.querySelector('main, article, .product');
          if (mainEl) descParts.push(mainEl.innerText || mainEl.textContent || '');
        }
        return {
          productTitle: String(titleText || '').trim(),
          productDesc: descParts.filter(Boolean).join('\n---\n').replace(/\s+/g, ' ').slice(0, 1500),
        };
      });

      console.log(`[review] Extracted product title: "${productTitle}"`);
      reportStep('audit_start', 'Đang viết đánh giá bằng AI...');
      
      const generated = await generateReviewWithAI(productTitle, productDesc, config.deepseekApiKey, config.deepseekModel);
      console.log(`[review] Submitting review for "${generated.name}": "${generated.review}"`);
      
      // Universal Adaptive Review Form Filler & Submitter (supports WooCommerce, Radio-Star, Select, SVG-Star, & redesigned themes!)
      const submitState = await page.evaluate((data) => {
        // Dismiss any overlapping login modal or cart drawer first
        const closeOverlay = document.querySelector('#kh-cd-close, .kh-cd-close, [data-khd-login-close], [data-khp-login-close]');
        if (closeOverlay && closeOverlay.getBoundingClientRect().width > 8) {
          try { closeOverlay.click(); } catch {}
        }

        const isExcludedForm = (f) => {
          const idCls = ((f.id || '') + ' ' + (f.className || '')).toLowerCase();
          return /login|register|search|cart|routine|checkout/i.test(idCls);
        };
        const findReviewForm = () => {
          const exact = document.querySelector('#commentform, #khp-review-form, form.khp-review-compose');
          if (exact) return { form: exact, layer: 'L1-exact' };
          const forms = Array.from(document.querySelectorAll('form')).filter((f) => Boolean(f.querySelector('textarea')) && !isExcludedForm(f));
          let best = null, bestScore = -1;
          for (const f of forms) {
            let sc = 0;
            if (f.closest('#reviews, #comments, [data-khp-reviews], .woocommerce-Reviews')) sc += 50;
            if (f.querySelector('[name*="rating" i], .stars, [class*="star" i]')) sc += 30;
            if (/đánh giá|nhận xét|bình luận|review|comment/i.test((f.id + ' ' + f.className + ' ' + f.textContent).slice(0, 400))) sc += 25;
            if (sc > bestScore) { bestScore = sc; best = f; }
          }
          return best ? { form: best, layer: 'L2-semantic-form' } : null;
        };

        const found = findReviewForm();
        if (!found) return { ok: false, reason: 'NO_REVIEW_FORM' };
        const { form, layer } = found;
        form.scrollIntoView({ behavior: 'instant', block: 'center' });

        const setNativeVal = (el, val) => {
          if (!el) return false;
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          el.focus();
          if (setter) setter.call(el, val); else el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('blur', { bubbles: true }));
          return true;
        };

        // 1. Universal 5-star selection (handles WooCommerce p.stars, radio inputs, select#rating, and generic star buttons)
        let starMethod = 'none';
        const radio5 = form.querySelector('input[type="radio"][name*="rating" i][value="5"], input[type="radio"][value="5"]');
        const label5 = form.querySelector('label[title*="5" i], .khp-review-radio-stars label:last-child');
        if (label5) { try { label5.click(); } catch {} }
        if (radio5) {
          radio5.checked = true;
          radio5.dispatchEvent(new Event('input', { bubbles: true }));
          radio5.dispatchEvent(new Event('change', { bubbles: true }));
          starMethod = 'radio5';
        }
        const starsWrap = form.querySelector('p.stars, .stars');
        const starEl = form.querySelector('p.stars a.star-5, .stars a.star-5, .comment-form-rating a.star-5, [data-rating="5"], [data-value="5"]');
        if (starsWrap) starsWrap.classList.add('selected');
        if (starEl) {
          form.querySelectorAll('p.stars a, .stars a').forEach((a) => a.classList.remove('active'));
          starEl.classList.add('active');
          try { starEl.click(); } catch {}
          starMethod = 'star-link-5';
        }
        const ratingSelect = form.querySelector('select#rating, select[name*="rating" i]');
        if (ratingSelect) {
          ratingSelect.value = '5';
          ratingSelect.dispatchEvent(new Event('input', { bubbles: true }));
          ratingSelect.dispatchEvent(new Event('change', { bubbles: true }));
          starMethod = starMethod === 'none' ? 'select-5' : starMethod + '+select';
        }

        // 2. Universal field discovery (review textarea, author name, optional email)
        const msgEl = form.querySelector('textarea#comment, textarea#khp-review-message, textarea[name="comment"], textarea');
        const authorEl =
          form.querySelector('input#author, input#khp-review-name, input[name="author"], input[name*="name" i]') ||
          Array.from(form.querySelectorAll('input[type="text"], input:not([type])')).find((inp) =>
            /tên|họ tên|name|author/i.test((inp.placeholder || '') + ' ' + (inp.getAttribute('aria-label') || '') + ' ' + (inp.id || '')),
          );
        const emailEl = form.querySelector('input#email, input[type="email"], input[name*="mail" i]');

        const okComment = setNativeVal(msgEl, data.review);
        const okAuthor = authorEl ? setNativeVal(authorEl, data.name) : true;
        const okEmail = emailEl ? setNativeVal(emailEl, data.email) : true;

        return { ok: okComment && okAuthor && okEmail, layer, starMethod, okComment, okAuthor, okEmail };
      }, generated);
      console.log('[review][adaptive-dom-v2] Filled form state:', JSON.stringify(submitState));
      await wait(1200);

      // 3. Universal safe form submission (strictly scoped to the discovered review form)
      const clicked = await page.evaluate(() => {
        const form =
          document.querySelector('#commentform, #khp-review-form, form.khp-review-compose') ||
          Array.from(document.querySelectorAll('form')).find((f) => Boolean(f.querySelector('textarea')));
        if (!form) return false;
        const ratingSelect = form.querySelector('select#rating, select[name*="rating" i]');
        if (ratingSelect && !ratingSelect.value) {
          ratingSelect.value = '5';
          ratingSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const radio5 = form.querySelector('input[type="radio"][value="5"]');
        if (radio5 && !radio5.checked) {
          radio5.checked = true;
          radio5.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const btn =
          form.querySelector('input#submit, input[type="submit"], button[type="submit"]') ||
          Array.from(form.querySelectorAll('button')).find((b) => /gửi|đánh giá|hoàn tất|submit|post/i.test(b.textContent || ''));
        if (btn) {
          btn.scrollIntoView({ behavior: 'instant', block: 'center' });
          if (typeof form.requestSubmit === 'function') {
            form.requestSubmit(btn);
          } else {
            btn.click();
          }
          return true;
        }
        HTMLFormElement.prototype.submit.call(form);
        return true;
      });

      if (!clicked) {
        console.warn('[review] Không tìm thấy form để gửi đánh giá.');
      }

      await wait(5000);
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await wait(2000);

      const currentUrl = await page.url();
      const commentValue = await page.locator('#commentform textarea#comment, textarea#khp-review-message, form textarea').first().inputValue().catch(() => '');
      const isSuccess = currentUrl.includes('unapproved=') || currentUrl.includes('comment-') || currentUrl.includes('#comment') || currentUrl.includes('#reviews') || commentValue === '';

      if (isSuccess) {
        console.log('[review] Review submitted successfully! URL:', currentUrl);
        reportStep('audit_done', 'Đã đánh giá xong');
        progress.reviewed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
      } else {
        console.warn('[review] Submit verification unclear (still continuing to GSC indexing). URL:', currentUrl);
      }
    } catch (err) {
      console.error('[review] Warning during product review (continuing to GSC indexing):', err.message || err);
    }
  }

  // ==========================================
  // PHASE 2: GSC Indexing (chỉ chạy khi bật Index GSC)
  // ==========================================
  const skipGscIndex = param('skipGscIndex') === true || param('skipGscIndex') === 'true' || param('skipGscIndex') === '1';
  if (skipGscIndex) {
    console.log('[index] GSC Indexing đang TẮT theo cài đặt bot -> Bỏ qua Phase 2 (không mở Google Search Console).');
    reportStep('audit_done', 'Đã hoàn tất Đánh giá (Index GSC đang TẮT)');
    const output = {
      totalUrls: urls.length,
      indexedCount: 0,
      alreadyIndexedCount: 0,
      skippedGscIndex: true,
      quotaExceeded: false,
      hasError: false,
      errorMessage: '',
      unindexedUrls: [],
      finishedAt: new Date().toISOString(),
    };
    await omni.file.write(config.exportPath, JSON.stringify(output, null, 2));
    return;
  }

  console.log('[index] Starting GSC indexing phase...');
  console.log(`[index] Navigating to GSC: ${config.gscUrl}`);
  reportStep('gsc_navigating', 'Đang mở Google Search Console...');
  await gotoGscSafe(config.gscUrl, '[index]');

  let successCount = 0;
  let alreadyIndexedCount = 0;
  let quotaExceeded = false;
  let hasError = false;
  let errorMessage = '';
  let unindexedUrls = [];

  const searchSelector = 'input[aria-label*="Inspect any URL"]:not([disabled]), input[aria-label*="Kiểm tra mọi URL"]:not([disabled]), header input[type="text"]:not([disabled]):not([readonly])';

  for (let i = 0; i < urls.length; i++) {
    const targetUrl = urls[i];
    if (progress.indexed.includes(targetUrl)) {
      console.log(`[index] URL [${i + 1}/${urls.length}] already indexed previously: ${targetUrl}`);
      alreadyIndexedCount++;
      continue;
    }

    console.log(`\n--------------------------------------------`);
    console.log(`[index] URL [${i + 1}/${urls.length}] Inspecting: ${targetUrl}`);
    reportStep('derma_start', `${i + 1}/${urls.length}: ${targetUrl}`);

    try {
      if (i > 0) {
        console.log('[index] Navigating to GSC home to reset state...');
        await gotoGscSafe(config.gscUrl, '[index-reset]');
      }
      const input = page.locator(searchSelector).first();
      await input.waitFor({ state: 'visible', timeout: 30000 });
      await input.click().catch(() => {});
      await page.waitForTimeout(800);

      await page.evaluate(({ selector, value }) => {
        const el = document.querySelector(selector);
        if (el) {
          el.focus();
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, { selector: searchSelector, value: targetUrl });

      await page.waitForTimeout(800);
      await input.press('Enter').catch(async () => {
        await page.keyboard.press('Enter');
      });

      console.log('[index] Pressed Enter. Waiting for inspection data...');
      reportStep('derma_page', { pageNum: i + 1, maxPages: urls.length });

      // Wait for Inspection Page results to load
      const requestBtnSelector = 'div[role="button"]:has-text("Request indexing"), div[role="button"]:has-text("Yêu cầu lập chỉ mục"), div[role="button"]:has-text("Request again"), div[role="button"]:has-text("Yêu cầu lại")';
      await page.locator(requestBtnSelector).first().waitFor({ state: 'visible', timeout: 50000 });
      
      console.log('[index] Waiting for GSC to load new URL status card...');
      let statusLoaded = false;
      let pageText = '';
      for (let attempt = 0; attempt < 60; attempt++) {
        await page.waitForTimeout(500);
        pageText = await page.evaluate(() => document.body.innerText);
        
        const isRetrieving = pageText.includes('Retrieving data') || 
                             pageText.includes('Đang truy xuất') || 
                             pageText.includes('Retrieving') || 
                             pageText.includes('truy xuất');
        if (isRetrieving) continue;
        
        const hasStatus = pageText.includes('URL is on Google') || 
                          pageText.includes('URL đã nằm trên Google') ||
                          pageText.includes('URL is not on Google') ||
                          pageText.includes('URL không nằm trên Google') ||
                          pageText.includes('URL is not in the index') ||
                          pageText.includes('URL không có trên Google') ||
                          pageText.includes('URL is in the index');
                          
        const hasNewUrl = pageText.includes(targetUrl);
        
        if (hasStatus && hasNewUrl) {
          statusLoaded = true;
          break;
        }
      }
      
      if (!statusLoaded) {
        console.log('[index] Warning: Status card load timed out or URL mismatch.');
      }

      const isNotIndexed = pageText.includes('URL is not on Google') || pageText.includes('URL không nằm trên Google') || pageText.includes('không có trên Google') || pageText.includes('not in the index');
      const isAlreadyIndexed = (pageText.includes('URL is on Google') || pageText.includes('URL đã nằm trên Google') || pageText.includes('URL đã có trên Google') || pageText.includes('URL is in the index')) && !isNotIndexed;

      if (isAlreadyIndexed) {
        console.log('[index] URL is already indexed. Skipping GSC request.');
        reportStep('derma_found', { keyword: targetUrl, pageNum: 1, position: 'Indexed' });
        alreadyIndexedCount++;
        progress.indexed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        await removeUrlFromFile(config.filePath, targetUrl);
        await page.waitForTimeout(3000);
        continue;
      }

      console.log('[index] URL is not indexed. Requesting Indexing...');
      reportStep('audit_start', 'Đang yêu cầu lập chỉ mục...');

      const requestBtn = page.locator(requestBtnSelector).first();
      await requestBtn.scrollIntoViewIfNeeded().catch(() => {});
      await requestBtn.click();

      console.log('[index] Live test started...');
      reportStep('audit_reading', { elapsed: 0, total: 180, url: 'Đang chạy Live Test...' });

      let submitted = false;
      const maxLiveTestSeconds = 150;
      const maxAttempts = Math.floor(maxLiveTestSeconds / 5);
      for (let w = 0; w < maxAttempts; w++) {
        await page.waitForTimeout(5000);
        const elapsed = (w + 1) * 5;
        reportStep('audit_reading', { 
          elapsed: elapsed, 
          total: maxLiveTestSeconds, 
          url: `Đang chạy Live Test: ${elapsed}/${maxLiveTestSeconds}s...` 
        });

        const pageText = await page.locator('body').innerText().catch(() => '');
        const hasFinished = pageText.includes('Indexing requested') ||
                            pageText.includes('Đã yêu cầu lập chỉ mục') ||
                            pageText.includes('Oops! Something went wrong') ||
                            pageText.includes('problem submitting') ||
                            pageText.includes('Quota exceeded') ||
                            pageText.includes('Hạn ngạch đã vượt quá') ||
                            pageText.includes('thử lại sau');

        if (hasFinished) {
          const isQuotaError = pageText.includes('Quota exceeded') || 
                               pageText.includes('Hạn ngạch đã vượt quá') || 
                               pageText.includes('problem submitting') ||
                               pageText.includes('Oops! Something went wrong') ||
                               pageText.includes('thử lại sau');

          if (isQuotaError) {
            console.log('[index] Google Search Console daily indexing quota exceeded.');
            quotaExceeded = true;
            unindexedUrls = urls.slice(i);
          } else {
            console.log('[index] Indexing requested successfully.');
            submitted = true;
          }

          const actionBtn = page.locator('button:visible, div[role="button"]:visible').filter({ hasText: /Dismiss|Got it|Đã hiểu|Bỏ qua|Đóng|Close/i }).first();
          if (await actionBtn.count() > 0 && await actionBtn.isVisible()) {
            await actionBtn.click().catch(() => {});
            await page.waitForTimeout(2000);
          }

          await page.locator('body').click({ position: { x: 10, y: 10 } }).catch(() => {});
          await page.waitForTimeout(1000);
          break;
        }
      }

      if (quotaExceeded) break;

      if (submitted) {
        reportStep('audit_done', 'Hoàn tất gửi yêu cầu');
        successCount++;
        progress.indexed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        await removeUrlFromFile(config.filePath, targetUrl);
        
        const delaySec = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
        console.log(`[index] Waiting for random delay of ${delaySec} seconds...`);
        for (let d = 0; d < delaySec; d += 5) {
          reportStep('audit_reading', { 
            elapsed: d, 
            total: delaySec, 
            url: `Nghỉ giãn cách: ${d}/${delaySec}s...` 
          });
          await page.waitForTimeout(5000);
        }
      } else {
        console.warn(`[index] Live test did not complete for URL: ${targetUrl}`);
        unindexedUrls.push(targetUrl);
      }

    } catch (inspectErr) {
      console.error(`[index] Error inspecting URL ${targetUrl}:`, inspectErr.message || inspectErr);
      unindexedUrls.push(targetUrl);
      hasError = true;
      errorMessage = inspectErr.message || String(inspectErr);
      await page.waitForTimeout(3000);
      continue;
    }
  }

  if (!quotaExceeded && !hasError) {
    unindexedUrls = urls.filter(u => !progress.indexed.includes(u));
  }

  const finalOutput = {
    quotaExceeded,
    hasError,
    errorMessage,
    indexedCount: successCount,
    alreadyIndexedCount,
    unindexedUrls,
    finishedAt: new Date().toISOString()
  };

  await omni.file.write(config.exportPath, JSON.stringify(finalOutput, null, 2));
  console.log('[index] Exported execution results.');
}

await main();
