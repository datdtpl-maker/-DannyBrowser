const DEFAULTS = {
  filePath: 'C:\\Users\\Admin\\Downloads\\khaihoanpharma.txt',
  progressDbPath: 'C:\\Users\\Admin\\Downloads\\khaihoanpharma-progress.json',
  exportPath: 'C:\\Users\\Admin\\Downloads\\index-url-pharma-output.json',
  gscUrl: 'https://search.google.com/u/0/search-console?resource_id=https%3A%2F%2Fkhaihoanpharma.com%2F'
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

function buildPharmaReviewPersona() {
  const personas = [
    { gender: 'nữ', profile: 'nhân viên văn phòng 26-34 tuổi, mua dùng trực tiếp sau khi hỏi dược sĩ tư vấn liều dùng' },
    { gender: 'nam', profile: 'nam giới 28-40 tuổi, thích đánh giá thẳng thắn, ngắn gọn, chú trọng hàng chính hãng và hiệu quả thực tế' },
    { gender: 'nữ', profile: 'mẹ có con nhỏ hoặc mua dự phòng cho tủ thuốc gia đình, cực kỳ quan tâm tem mác và hạn sử dụng xa' },
    { gender: 'nữ', profile: 'sinh viên/người trẻ 20-26 tuổi, tìm mua đúng loại thuốc/dược mỹ phẩm đang điều trị' },
    { gender: 'nam', profile: 'khách mua hộ cho bố mẹ hoặc người thân trong nhà, cần nhà thuốc hướng dẫn cách dùng rõ ràng' },
    { gender: 'nữ', profile: 'khách quen đã từng đặt mua ở Khải Hoàn Pharma vài lần nên yên tâm chất lượng' },
    { gender: 'nam', profile: 'khách đi công tác/du lịch hoặc bận rộn đặt giao tận nơi vì cần dùng ngay' },
  ];

  const contexts = [
    'dùng theo đúng hướng dẫn của dược sĩ vài ngày đầu thấy đỡ rõ, không bị khó chịu',
    'đã dùng gần hết 1 hộp/tuýp/chai thấy cải thiện đúng như mô tả nên vào đánh giá',
    'nhận hàng kiểm tra kỹ tem chính hãng, hạn dùng còn rất xa, nhà thuốc tư vấn cách dùng tận tình',
    'mua về dùng dự phòng trong nhà, hôm rồi có dịp dùng thử thấy hiệu quả nhanh',
    'trước mua chỗ khác hay hết hàng, đặt ở Khải Hoàn Pharma có sẵn hàng chuẩn, dùng yên tâm',
    'được dược sĩ giải thích kỹ thành phần và liều dùng phù hợp tình trạng nên thấy rất an tâm',
  ];

  const styles = [
    'viết ngắn gọn, mộc mạc như khách thật phản hồi nhanh (12-20 chữ, 1 câu)',
    'viết tự nhiên, thực tế (22-38 chữ, 2 câu: nêu trải nghiệm thực tế và hiệu quả/dịch vụ nhà thuốc)',
    'viết chi tiết kiểu khách kỹ tính (35-50 chữ, 2-3 câu, nhắc chính xác hoạt chất/công dụng và cảm nhận)',
    'viết điềm đạm, chín chắn, không cảm thán lố (16-28 chữ)',
    'viết gần gũi, đời thường, tuyệt đối không giống văn quảng cáo (18-32 chữ)',
  ];

  const punctuationStyles = [
    'KHÔNG viết hoa đầu câu và KHÔNG đặt dấu chấm cuối câu, chỉ ngắt bằng dấu phẩy kiểu nhắn nhanh trên điện thoại',
    'viết chuẩn chỉnh có dấu chấm, dấu phẩy đầy đủ kiểu người lớn tuổi/kỹ tính',
    'viết 2 câu ngắn, câu 1 kết bằng dấu chấm, câu 2 để mở không chấm cuối câu',
    'dùng dấu gạch ngang (-) hoặc dấu / nhẹ ở 1 chỗ khi khen 2 điểm (vd: date xa - hàng chuẩn)',
    'dùng 1 dấu chấm than (!) nhẹ cuối câu thể hiện sự hài lòng thật, không spam',
    'dùng dấu ba chấm (...) nhẹ 1 chỗ kiểu khách kể lại trải nghiệm thực tế',
  ];

  const nameStyles = [
    'họ tên đầy đủ 3 chữ tự nhiên (ví dụ: Lê Thị Mai, Vũ Đức Thắng)',
    'chỉ gồm tên đệm + tên 2 chữ (ví dụ: Anh Thư, Quốc Dũng, Ngọc Lan)',
    'xưng hô + tên thân mật (ví dụ: Chú Hùng, Cô Hoa, Chị Trang, Mẹ Bắp)',
    'tên + năm sinh/biệt danh đời thường (ví dụ: Nam 91, Phương Thảo, Hùng Nguyễn)',
    'tên viết thường không dấu kiểu khách gõ nhanh (ví dụ: minh tuan, hoa le)',
  ];

  const angles = [
    'tập trung vào đúng thành phần/hoạt chất CÓ THẬT trong mô tả và công dụng thực tế mang lại (giúp tăng độ tin cậy y dược & SEO)',
    'tập trung vào trải nghiệm sử dụng thực tế (dễ uống/dễ bôi/êm dịu/hiệu quả nhanh) đúng với dạng bào chế của sản phẩm',
    'tập trung vào sự uy tín của nhà thuốc (hàng chuẩn, date mới, dược sĩ tư vấn đúng cách dùng) kèm hiệu quả thực tế',
    'kể ngắn tình trạng gặp phải phù hợp với chỉ định trong mô tả và kết quả sau khi dùng',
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
  const ctx = buildPharmaReviewPersona();
  const avoidNamesText = RECENT_REVIEW_MEMORY.names.length > 0
    ? `\n- TUYỆT ĐỐI KHÔNG dùng lại các tên đã dùng gần đây: ${RECENT_REVIEW_MEMORY.names.slice(-20).join(', ')}.`
    : '';
  const avoidOpeningsText = RECENT_REVIEW_MEMORY.openings.length > 0
    ? `\n- TUYỆT ĐỐI KHÔNG mở đầu câu giống các kiểu vừa viết: ${RECENT_REVIEW_MEMORY.openings.slice(-12).map((s) => `"${s}"`).join(', ')}.`
    : '';

  const prompt = `Bạn đang nhập vai một khách hàng thật người Việt Nam (giới tính: ${ctx.persona.gender}) viết đánh giá 5 sao sau khi mua thuốc / dược phẩm / chăm sóc sức khỏe tại Nhà thuốc Khải Hoàn Pharma.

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
1. CHÍNH XÁC TUYỆT ĐỐI VỀ Y DƯỢC, THÀNH PHẦN & CÔNG DỤNG (TỐT CHO SEO): Nhắc tự nhiên 1-2 hoạt chất, hàm lượng, dạng bào chế (viên uống, gel bôi, dầu gội, miếng dán...) và công dụng CÓ THẬT trong Tên sản phẩm và Mô tả phía trên. TUYỆT ĐỐI KHÔNG bịa thêm hoạt chất, liều lượng hay chỉ định bệnh lý không có trong mô tả.
2. GIỌNG NGƯỜI THẬT — ĐA DẠNG CẢ DẤU CÂU: Tuân thủ đúng "Quy cách DẤU CÂU" ở trên để không bình luận nào giống bình luận nào. CẤM văn mẫu AI ("Sản phẩm rất tốt", "giao hàng nhanh, đóng gói cẩn thận", "nha mọi người", "rất ưng ý", "mọi người nên mua", "xứng đáng 5 sao").
3. KHÔNG dùng emoji thừa, không viết kiểu PR quảng cáo.
4. Tạo 1 tên khách hàng đúng theo "Kiểu TÊN KHÁCH HÀNG" ở trên.${avoidNamesText}${avoidOpeningsText}

Trả về duy nhất JSON hợp lệ theo cấu trúc:
{
  "name": "Tên khách hàng",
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
            { role: 'system', content: 'Bạn là khách hàng Việt Nam thật viết đánh giá sau khi mua hàng tại nhà thuốc. Luôn trả về duy nhất JSON hợp lệ.' },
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
      const review = String(parsed.review || '').trim();

      if (!name || !review) {
        throw new Error('AI returned invalid JSON structure.');
      }

      RECENT_REVIEW_MEMORY.names.push(name);
      const opening = review.split(/\s+/).slice(0, 4).join(' ');
      if (opening) RECENT_REVIEW_MEMORY.openings.push(opening);

      return { name, review };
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
      console.log(`[index-pharma] Removed URL from queue file: ${urlToRemove}`);
    } catch (err) {
      console.error('[index-pharma] Failed to remove URL from file:', err.message || err);
    }
  }

  console.log('[index-pharma] Reading URL list from: ' + config.filePath);
  let fileContent = '';
  try {
    fileContent = await omni.file.read(config.filePath);
  } catch (err) {
    console.error('[index-pharma] Cannot read link file:', err.message || String(err));
    throw new Error('Không thể đọc file link tại ' + config.filePath);
  }

  const urls = fileContent.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  console.log(`[index-pharma] Found ${urls.length} URLs in text file.`);

  if (urls.length === 0) {
    console.log('[index-pharma] URL file is empty.');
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
    console.log('[index-pharma] Starting fresh progress tracking');
  }

  if (!Array.isArray(progress.indexed)) progress.indexed = [];
  if (!Array.isArray(progress.reviewed)) progress.reviewed = [];

  // ==========================================
  // PHASE 1: Khải Hoàn Pharma Product Reviews (chỉ chạy cho URL sản phẩm /san-pham/ hoặc /product/; bài viết bỏ qua, vào thẳng GSC)
  // ==========================================
  const pendingProducts = urls.filter((u) => /\/(san-pham|product)\//i.test(u) && !progress.reviewed.includes(u));
  if (pendingProducts.length === 0) {
    console.log('[review-pharma] Không có URL sản phẩm cần đánh giá (toàn bộ là bài viết hoặc đã đánh giá) -> Bỏ qua Phase 1, vào thẳng GSC Index!');
    reportStep('gsc_navigating', 'File bài viết: Bỏ qua đánh giá, vào thẳng GSC khai báo Index...');
  } else {
    console.log(`[review-pharma] Starting product review phase for ${pendingProducts.length} product URL(s)...`);
  }
  for (let i = 0; i < urls.length; i++) {
    if (pendingProducts.length === 0) break;
    const targetUrl = urls[i];
    const isProduct = /\/(san-pham|product)\//i.test(targetUrl);
    
    if (!isProduct) {
      console.log(`[review-pharma] URL [${i + 1}/${urls.length}] is not a product. Skipping review: ${targetUrl}`);
      continue;
    }

    if (progress.reviewed.includes(targetUrl)) {
      console.log(`[review-pharma] URL [${i + 1}/${urls.length}] already reviewed. Skipping: ${targetUrl}`);
      continue;
    }

    console.log(`\n--------------------------------------------`);
    console.log(`[review-pharma] Reviewing product [${i + 1}/${urls.length}]: ${targetUrl}`);
    reportStep('derma_start', `Đánh giá: ${targetUrl}`);

    try {
      await gotoSafe(targetUrl, '[review-pharma]');
      await wait(3000);

      // Scroll to review section
      const reviewSection = page.locator('#reviews, #khp-review-form, #tab-reviews, #tab-title-reviews a').first();
      if (await reviewSection.count() > 0) {
        await reviewSection.scrollIntoViewIfNeeded().catch(() => {});
        await wait(1500);
      }

      // Check if reviews already exist on Khải Hoàn Pharma
      const hasReviews = await page.evaluate(() => {
        // If empty reviews placeholder is present -> definitely no reviews
        if (document.querySelector('.khp-review-empty')) return false;

        // Check filter "Tất cả (N)"
        const filterAll = document.querySelector('[data-khp-review-filter="all"]');
        if (filterAll) {
          const m = (filterAll.textContent || '').match(/\((\d+)\)/);
          if (m && parseInt(m[1]) === 0) return false;
          if (m && parseInt(m[1]) > 0) return true;
        }

        const text = (document.body.innerText || '').toLowerCase();
        if (text.includes('chưa có đánh giá') || text.includes('0 đánh giá') || text.includes('tất cả (0)')) {
          return false;
        }

        const m = text.match(/(\d+)\s+đánh giá/i);
        if (m && parseInt(m[1]) > 0) return true;

        const items = document.querySelectorAll('.khp-review-list > li, .khp-review-results li[id^="comment-"], .khp-review-results .khp-review-item, [data-khp-reviews] .khp-review-item, .commentlist > li');
        return items.length > 0;
      });

      if (hasReviews) {
        console.log('[review-pharma] Product already has reviews on website. Skipping review.');
        progress.reviewed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        continue;
      }

      // Adaptive check: locate ANY review form (custom #khp-review-form OR WooCommerce #commentform OR any review textarea form)
      const formExists = await page.evaluate(() => {
        if (document.querySelector('#khp-review-form, #khp-shop-review-form, form.khp-review-compose, #commentform, textarea#khp-review-message, textarea#comment')) return true;
        return Array.from(document.querySelectorAll('form')).some((f) => Boolean(f.querySelector('textarea')));
      }).catch(() => false);
      if (!formExists) {
        console.log('[review-pharma] Review form not found/disabled. Skipping.');
        continue;
      }

      const aiKey = config.deepseekApiKey;
      if (!aiKey) {
        console.warn('[review-pharma] DEEPSEEK_API_KEY is missing. Skipping AI review generation.');
        continue;
      }

      // Adaptive extractor: title, ingredients & product facts (3-layer fallback immune to theme changes)
      const { productTitle, productDesc } = await page.evaluate(() => {
        const titleEl =
          document.querySelector('h1.product-title, h1.product_title, h1.entry-title, main h1, h1') ||
          document.querySelector('meta[property="og:title"]');
        const titleText = titleEl
          ? (titleEl.tagName === 'META' ? titleEl.getAttribute('content') : titleEl.textContent)
          : document.title;
        const descParts = [];
        for (const sel of [
          '.khp-product-excerpt',
          '.woocommerce-product-details__short-description',
          '.khp-product-facts',
          '.custom-product-description .desc-content',
          '.custom-product-description',
          '#tab-description',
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

      console.log(`[review-pharma] Extracted product title: "${productTitle}"`);
      reportStep('audit_start', 'Đang viết đánh giá bằng AI...');
      
      const generated = await generateReviewWithAI(productTitle, productDesc, config.deepseekApiKey, config.deepseekModel);
      console.log(`[review-pharma] Submitting review for "${generated.name}": "${generated.review}"`);

      // Universal Adaptive Review Form Filler (supports #khp-review-form radio stars, WooCommerce #commentform, select, & redesigned themes!)
      const pharmaFormState = await page.evaluate((data) => {
        // Dismiss any overlapping phone login modal or cart drawer first
        const closeOverlay = document.querySelector('#kh-cd-close, .kh-cd-close, [data-khp-login-close]');
        if (closeOverlay && closeOverlay.getBoundingClientRect().width > 8) {
          try { closeOverlay.click(); } catch {}
        }

        const isExcludedForm = (f) => {
          const idCls = ((f.id || '') + ' ' + (f.className || '')).toLowerCase();
          return /login|register|search|cart|checkout/i.test(idCls);
        };
        const findReviewForm = () => {
          const exact = document.querySelector('#khp-review-form, form.khp-review-compose, #commentform');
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

        // 1. Universal 5-star selection (radio, WooCommerce star-5, select, data-rating)
        let checked5 = false;
        const radio5 = form.querySelector('input[type="radio"][name*="rating" i][value="5"], input[type="radio"][value="5"]');
        const label5 = form.querySelector('label[title*="5" i], .khp-review-radio-stars label:last-child');
        if (label5) { try { label5.click(); } catch {} }
        if (radio5) {
          radio5.checked = true;
          radio5.dispatchEvent(new Event('input', { bubbles: true }));
          radio5.dispatchEvent(new Event('change', { bubbles: true }));
          checked5 = true;
        }
        const starEl = form.querySelector('p.stars a.star-5, .stars a.star-5, .comment-form-rating a.star-5, [data-rating="5"], [data-value="5"]');
        if (starEl) {
          const starsWrap = form.querySelector('p.stars, .stars');
          if (starsWrap) starsWrap.classList.add('selected');
          starEl.classList.add('active');
          try { starEl.click(); } catch {}
          checked5 = true;
        }
        const ratingSelect = form.querySelector('select#rating, select[name*="rating" i]');
        if (ratingSelect) {
          ratingSelect.value = '5';
          ratingSelect.dispatchEvent(new Event('input', { bubbles: true }));
          ratingSelect.dispatchEvent(new Event('change', { bubbles: true }));
          checked5 = true;
        }

        // 2. Universal field discovery (author name, optional email, review textarea)
        const nameEl =
          form.querySelector('input#khp-review-name, input#author, input[name="author"], input[name*="name" i]') ||
          Array.from(form.querySelectorAll('input[type="text"], input:not([type])')).find((inp) =>
            /tên|họ tên|name|author/i.test((inp.placeholder || '') + ' ' + (inp.getAttribute('aria-label') || '') + ' ' + (inp.id || '')),
          );
        const emailEl = form.querySelector('input#email, input[type="email"], input[name*="mail" i]');
        const msgEl = form.querySelector('textarea#khp-review-message, textarea#comment, textarea[name="comment"], textarea');

        const okName = nameEl ? setNativeVal(nameEl, data.name) : true;
        const okEmail = emailEl ? setNativeVal(emailEl, data.email) : true;
        const okMsg = setNativeVal(msgEl, data.review);
        return { ok: Boolean(checked5 && okName && okEmail && okMsg), layer, checked5 };
      }, generated);
      console.log('[review-pharma][adaptive-dom-v2] Filled form state:', JSON.stringify(pharmaFormState));
      await wait(1000);

      // 3. Universal safe submission scoped strictly to the discovered review form
      await page.evaluate(() => {
        const form =
          document.querySelector('#khp-review-form, form.khp-review-compose, #commentform') ||
          Array.from(document.querySelectorAll('form')).find((f) => Boolean(f.querySelector('textarea')));
        if (!form) return;
        const radio5 = form.querySelector('input[type="radio"][value="5"]');
        if (radio5 && !radio5.checked) {
          radio5.checked = true;
          radio5.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const ratingSelect = form.querySelector('select#rating, select[name*="rating" i]');
        if (ratingSelect && !ratingSelect.value) {
          ratingSelect.value = '5';
          ratingSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const btn =
          form.querySelector('button[type="submit"], input[type="submit"], input#submit') ||
          Array.from(form.querySelectorAll('button')).find((b) => /gửi|đánh giá|hoàn tất|submit|post/i.test(b.textContent || '')) ||
          form.querySelector('button');
        if (btn && typeof form.requestSubmit === 'function') {
          form.requestSubmit(btn);
        } else if (btn) {
          btn.click();
        } else {
          HTMLFormElement.prototype.submit.call(form);
        }
      });

      await wait(4000);
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await wait(2000);

      const currentUrl = await page.url();
      const reviewStatusText = await page.evaluate(() => {
        const st = document.querySelector('.khp-review-status, [role="status"]');
        return (st && st.textContent ? st.textContent : '').trim();
      }).catch(() => '');
      const commentVal = await page.locator('textarea#khp-review-message, textarea#comment, form textarea').first().inputValue().catch(() => '');
      const isSuccess =
        /cảm ơn|thành công|đã gửi|chờ duyệt|hiển thị/i.test(reviewStatusText) ||
        currentUrl.includes('unapproved=') ||
        currentUrl.includes('comment-') ||
        currentUrl.includes('#reviews') ||
        commentVal === '';

      if (isSuccess) {
        console.log('[review-pharma] Review submitted successfully!');
        reportStep('audit_done', 'Đã đánh giá xong');
        progress.reviewed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
      } else {
        console.warn('[review-pharma] Submit check warning, marking as reviewed to continue.');
        progress.reviewed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
      }
    } catch (err) {
      console.error('[review-pharma] Warning during product review (continuing to GSC indexing):', err.message || err);
    }
  }

  // ==========================================
  // PHASE 2: GSC Indexing for Khải Hoàn Pharma (chỉ chạy khi bật Index GSC)
  // ==========================================
  const skipGscIndex = param('skipGscIndex') === true || param('skipGscIndex') === 'true' || param('skipGscIndex') === '1';
  if (skipGscIndex) {
    console.log('[index-pharma] GSC Indexing đang TẮT theo cài đặt bot -> Bỏ qua Phase 2 (không mở Google Search Console).');
    reportStep('audit_done', 'Đã hoàn tất Đánh giá Pharma (Index GSC đang TẮT)');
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

  console.log('[index-pharma] Starting GSC indexing phase...');
  console.log(`[index-pharma] Navigating to GSC: ${config.gscUrl}`);
  reportStep('gsc_navigating', 'Đang mở Google Search Console (Khải Hoàn Pharma)...');
  await gotoGscSafe(config.gscUrl, '[index-pharma]');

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
      console.log(`[index-pharma] URL [${i + 1}/${urls.length}] already indexed previously: ${targetUrl}`);
      alreadyIndexedCount++;
      continue;
    }

    console.log(`\n--------------------------------------------`);
    console.log(`[index-pharma] Processing URL [${i + 1}/${urls.length}]: ${targetUrl}`);
    reportStep('derma_start', `${i + 1}/${urls.length}: ${targetUrl}`);
    reportStep('derma_page', { pageNum: i + 1, maxPages: urls.length });

    try {
      if (i > 0) {
        console.log('[index-pharma] Navigating to GSC home to reset search state...');
        await gotoGscSafe(config.gscUrl, '[index-pharma-reset]');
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

      console.log('[index-pharma] Submitted URL for inspection, waiting for results...');
      reportStep('audit_start', 'Đang kiểm tra trạng thái lập chỉ mục...');

      let statusLoaded = false;
      let pageText = '';
      for (let attempt = 0; attempt < 60; attempt++) {
        await page.waitForTimeout(1000);
        pageText = (await page.evaluate(() => document.body.innerText).catch(() => '')) || '';

        const isRetrieving = pageText.includes('Retrieving data') || 
                             pageText.includes('Đang truy xuất') || 
                             pageText.includes('Retrieving') || 
                             pageText.includes('truy xuất');
        if (isRetrieving) continue;

        const hasStatus = pageText.includes('URL is on Google') || 
                          pageText.includes('URL đã nằm trên Google') ||
                          pageText.includes('URL nằm trên Google') ||
                          pageText.includes('URL có trên Google') ||
                          pageText.includes('URL is not on Google') ||
                          pageText.includes('URL không nằm trên Google') ||
                          pageText.includes('URL không có trên Google') ||
                          pageText.includes('URL is not in the index') ||
                          pageText.includes('URL is in the index');

        const hasNewUrl = pageText.includes(targetUrl);

        if (hasStatus && (hasNewUrl || attempt > 12)) {
          statusLoaded = true;
          break;
        }
      }

      if (!statusLoaded) {
        console.log('[index-pharma] Warning: Status card load timed out or took longer than expected.');
      }

      const isNotIndexed = pageText.includes('URL is not on Google') || 
                           pageText.includes('URL không nằm trên Google') || 
                           pageText.includes('URL không có trên Google') || 
                           pageText.includes('not in the index');
      const isAlreadyIndexed = (
        pageText.includes('URL is on Google') || 
        pageText.includes('URL đã nằm trên Google') || 
        pageText.includes('URL nằm trên Google') || 
        pageText.includes('URL có trên Google') || 
        pageText.includes('URL is in the index')
      ) && !isNotIndexed;

      if (isAlreadyIndexed) {
        console.log('[index-pharma] URL is ALREADY indexed on Google. Skipping.');
        reportStep('derma_found', targetUrl);
        alreadyIndexedCount++;
        progress.indexed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        await removeUrlFromFile(config.filePath, targetUrl);
        await page.waitForTimeout(3000);
        continue;
      }

      console.log('[index-pharma] URL is not indexed. Requesting Indexing...');
      reportStep('audit_start', 'Đang yêu cầu lập chỉ mục...');

      const requestBtnSelector = 'div[role="button"]:has-text("Request indexing"), div[role="button"]:has-text("Request Indexing"), div[role="button"]:has-text("Yêu cầu lập chỉ mục"), button:has-text("Request indexing"), button:has-text("Request Indexing"), button:has-text("Yêu cầu lập chỉ mục"), div[role="button"]:has-text("Request again"), div[role="button"]:has-text("Yêu cầu lại")';
      const requestBtn = page.locator(requestBtnSelector).first();
      if (await requestBtn.count() > 0 && await requestBtn.isVisible()) {
        await requestBtn.scrollIntoViewIfNeeded().catch(() => {});
        await requestBtn.click();
      } else {
        await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('div[role="button"], button')).find(b => {
            const t = (b.textContent || '').trim();
            return /Request indexing|Yêu cầu lập chỉ mục|Request again|Yêu cầu lại/i.test(t);
          });
          if (btn) btn.click();
        });
      }

      console.log('[index-pharma] Live test started...');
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

        const livePageText = (await page.locator('body').innerText().catch(() => '')) || '';
        const hasFinished = livePageText.includes('Indexing requested') ||
                            livePageText.includes('Đã yêu cầu lập chỉ mục') ||
                            livePageText.includes('Oops! Something went wrong') ||
                            livePageText.includes('problem submitting') ||
                            livePageText.includes('Quota exceeded') ||
                            livePageText.includes('Hạn ngạch đã vượt quá') ||
                            livePageText.includes('thử lại sau');

        if (hasFinished) {
          const isQuotaError = livePageText.includes('Quota exceeded') || 
                               livePageText.includes('Hạn ngạch đã vượt quá') || 
                               livePageText.includes('problem submitting') ||
                               livePageText.includes('Oops! Something went wrong') ||
                               livePageText.includes('thử lại sau');

          if (isQuotaError) {
            console.log('[index-pharma] Google Search Console daily indexing quota exceeded.');
            quotaExceeded = true;
            unindexedUrls = urls.slice(i);
          } else {
            console.log('[index-pharma] Indexing requested successfully.');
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

      if (quotaExceeded) {
        console.warn('[index-pharma] Quota exceeded. Stopping remaining URLs.');
        break;
      }

      if (submitted) {
        reportStep('audit_done', 'Hoàn tất gửi yêu cầu');
        successCount++;
        progress.indexed.push(targetUrl);
        await omni.file.write(config.progressDbPath, JSON.stringify(progress, null, 2));
        await removeUrlFromFile(config.filePath, targetUrl);
        
        const delaySec = Math.floor(Math.random() * (90 - 60 + 1)) + 60;
        console.log(`[index-pharma] Waiting for random delay of ${delaySec} seconds...`);
        for (let d = 0; d < delaySec; d += 5) {
          reportStep('audit_reading', { 
            elapsed: d, 
            total: delaySec, 
            url: `Nghỉ giãn cách: ${d}/${delaySec}s...` 
          });
          await page.waitForTimeout(5000);
        }
      } else {
        console.warn(`[index-pharma] Live test did not complete for URL: ${targetUrl}`);
        unindexedUrls.push(targetUrl);
      }

    } catch (inspectErr) {
      console.error(`[index-pharma] Error inspecting URL ${targetUrl}:`, inspectErr.message || inspectErr);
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
  console.log('[index-pharma] Exported execution results.');
}

await main();
