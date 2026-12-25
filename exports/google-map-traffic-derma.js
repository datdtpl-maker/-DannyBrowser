const DEFAULTS = {
  keywordFilePath: 'C:\\Users\\Admin\\Desktop\\key map google.txt',
  targetBusinessName: 'Nhà thuốc Khải Hoàn Skincare',
  targetLocationKeyword: 'Phan Thiết',
  targetAddressSnippet: '01 Vạn Thủy Tú',
  mapDwellMinSeconds: 210,  // ~3.5 minutes
  mapDwellMaxSeconds: 360,  // ~6 minutes
  exportPath: 'C:\\Users\\Admin\\Desktop\\key_derma\\google-map-output.json',
};

const PHAN_THIET_LOCATIONS = [
  'Chợ Phan Thiết, Đức Nghĩa, Phan Thiết',
  'Co.opmart Phan Thiết, Nguyễn Tất Thành',
  'Lotte Mart Phan Thiết, KĐT Hùng Vương',
  'Công viên Võ Văn Kiệt, Phú Thủy, Phan Thiết',
  'Bến xe Phan Thiết, Trần Quý Cáp',
  'Bệnh viện Đa khoa tỉnh Bình Thuận, Trường Chinh',
  'Cảng cá Phan Thiết, Đức Thắng',
  'Trường Dục Thanh, Trưng Nhị, Phan Thiết',
  'Bãi biển Đồi Dương, Lê Lợi, Phan Thiết',
  'Đường Trần Hưng Đạo, Phan Thiết',
  'Đường Thủ Khoa Huân, Phan Thiết',
  'Đường Nguyễn Tất Thành, Phan Thiết',
  'Đường Tuyên Quang, Phan Thiết',
  'Đường Lê Hồng Phong, Phan Thiết',
  'Đường Hải Thượng Lãn Ông, Phan Thiết',
  'Đường Mậu Thân, Phan Thiết',
  'Đường Hùng Vương, Phú Thủy, Phan Thiết',
  'Đường Tôn Đức Thắng, Phan Thiết',
  'Đường Nguyễn Thị Minh Khai, Đức Nghĩa',
  'Đường Võ Thị Sáu, Phan Thiết',
  'Khu đô thị Hùng Vương, Phan Thiết',
  'Khu đô thị Bắc Phan Thiết, Xuân An',
  'Cầu Trần Hưng Đạo, Phan Thiết',
  'Chợ Phú Thủy, Lê Văn Phấn, Phan Thiết',
  'Chợ Đồn, Hàm Tiến, Phan Thiết',
  'UBND Thành phố Phan Thiết, Trần Hưng Đạo',
  'Bưu điện Phan Thiết, Lê Hồng Phong',
  'Khách sạn Cà Ty, Phan Thiết',
  'Novaworld Phan Thiết, Tiến Thành',
  'Vòng xoay tượng đài Chiến Thắng, Phan Thiết',
  'Ga Phan Thiết, Phong Nẫm',
  'Đường Huỳnh Thúc Kháng, Mũi Né',
  'Tháp Po Sah Inư, Phú Hài, Phan Thiết',
  'Chợ Lạc Đạo, Phan Thiết',
  'Chợ Thanh Hải, Phan Thiết',
];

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

function randomInt(min, max) {
  const low = Math.ceil(Number(min));
  const high = Math.floor(Number(max));
  return low + Math.floor(Math.random() * (high - low + 1));
}

function remainingMs(deadline) {
  return Math.max(0, deadline - Date.now());
}

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, Math.floor(ms))));
}

async function safeMouseMove(x, y, options) {
  try {
    await page.mouse.move(x, y, options);
  } catch (error) {
    console.log('[mouse] move error:', error.message || String(error));
  }
}

function getKhảiHoànDetailPanelScript() {
  return `
    function getKhảiHoànDetailPanel() {
      const allContainers = Array.from(document.querySelectorAll('div, section, article, aside, main, [role="region"], [role="main"]'));
      const candidates = [];

      for (const el of allContainers) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 240 || rect.width > window.innerWidth * 0.88 || rect.height < 180) continue;
        if (rect.right <= 10 || rect.left >= window.innerWidth - 10 || rect.bottom <= 10 || rect.top >= window.innerHeight - 10) continue;

        const text = (el.innerText || '').toLowerCase();
        if (!text.includes('khải hoàn') && !text.includes('01 vạn thủy tú')) continue;

        let score = 0;
        if (text.includes('01 vạn thủy tú') || text.includes('vạn thủy tú')) score += 30;
        if (text.includes('khải hoàn')) score += 20;
        if (text.includes('đường đi') || text.includes('chỉ đường')) score += 15;
        if (text.includes('trang web') || text.includes('website')) score += 15;
        if (text.includes('bài đánh giá') || text.includes('14 bài đánh giá') || text.includes('đánh giá')) score += 12;
        if (text.includes('tổng quan')) score += 10;
        if (text.includes('ảnh')) score += 8;
        if (text.includes('lấy mụn') || text.includes('skincare') || text.includes('spa')) score += 5;
        if (text.includes('đang mở cửa') || text.includes('đóng cửa')) score += 5;
        if (text.includes('lưu') || text.includes('chia sẻ') || text.includes('gọi')) score += 5;

        const isScrollable = el.scrollHeight > el.clientHeight + 10;
        if (isScrollable) score += 25;
        if (rect.left >= 200) score += 20;

        candidates.push({ el, score, rect, isScrollable });
      }

      if (candidates.length === 0) return null;
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      const bestEl = best.el;

      let scrollableEl = bestEl;
      if (!best.isScrollable) {
        const scrollableChildren = Array.from(bestEl.querySelectorAll('*')).filter(c => {
          const style = window.getComputedStyle(c);
          const isScroll = (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflow === 'auto' || style.overflow === 'scroll');
          return (isScroll || c.scrollHeight > c.clientHeight + 10) && c.clientHeight > 100;
        });
        if (scrollableChildren.length > 0) {
          scrollableChildren.sort((a, b) => (b.clientHeight * b.clientWidth) - (a.clientHeight * a.clientWidth));
          scrollableEl = scrollableChildren[0];
        }
      }

      const rect = bestEl.getBoundingClientRect();
      const scrollRect = (scrollableEl || bestEl).getBoundingClientRect();

      return {
        el: bestEl,
        scrollableEl: scrollableEl || bestEl,
        rect: {
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          centerX: Math.round(rect.left + rect.width / 2),
          centerY: Math.round(rect.top + Math.min(rect.height * 0.35, 260))
        },
        scrollRect: {
          left: Math.round(scrollRect.left),
          right: Math.round(scrollRect.right),
          top: Math.round(scrollRect.top),
          bottom: Math.round(scrollRect.bottom),
          width: Math.round(scrollRect.width),
          height: Math.round(scrollRect.height),
          centerX: Math.round(scrollRect.left + scrollRect.width / 2),
          centerY: Math.round(scrollRect.top + scrollRect.height / 2),
          scrollbarX: Math.round(scrollRect.right - 8)
        }
      };
    }
  `;
}

async function moveMouseNaturally() {
  try {
    const info = await page.evaluate(() => {
      const allContainers = Array.from(document.querySelectorAll('div, section, article, aside, main, [role="region"], [role="main"]'));
      const candidates = [];
      for (const el of allContainers) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 240 || rect.width > window.innerWidth * 0.88 || rect.height < 180) continue;
        if (rect.right <= 10 || rect.left >= window.innerWidth - 10 || rect.bottom <= 10 || rect.top >= window.innerHeight - 10) continue;
        const text = (el.innerText || '').toLowerCase();
        if (!text.includes('khải hoàn') && !text.includes('01 vạn thủy tú')) continue;
        let score = 0;
        if (text.includes('01 vạn thủy tú')) score += 30;
        if (text.includes('khải hoàn')) score += 20;
        if (text.includes('đường đi') || text.includes('trang web')) score += 15;
        if (el.scrollHeight > el.clientHeight + 10) score += 25;
        if (rect.left >= 200) score += 20;
        candidates.push({ el, score, rect });
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        const r = candidates[0].rect;
        return { found: true, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }
      return { found: false };
    });

    let targetX, targetY;
    if (info && info.found && info.right > info.left + 50) {
      const paddingX = Math.max(25, (info.right - info.left) * 0.15);
      targetX = randomInt(Math.floor(info.left + paddingX), Math.floor(info.right - paddingX));
      targetY = randomInt(Math.max(120, Math.floor(info.top + 80)), Math.min(850, Math.floor(info.bottom - 80)));
    } else {
      targetX = randomInt(480, 680);
      targetY = randomInt(260, 580);
    }

    await safeMouseMove(targetX, targetY, { steps: randomInt(12, 20) });
  } catch {
    await safeMouseMove(520, 380, { steps: 10 });
  }
}

// Scroll specifically inside the active Drawer container or page with native mouse wheel + DOM
async function scrollDrawerOrPage(deltaY) {
  try {
    const cardInfo = await page.evaluate((dy) => {
      const allContainers = Array.from(document.querySelectorAll('div, section, article, aside, main, [role="region"], [role="main"]'));
      const candidates = [];
      for (const el of allContainers) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 240 || rect.width > window.innerWidth * 0.88 || rect.height < 180) continue;
        if (rect.right <= 10 || rect.left >= window.innerWidth - 10 || rect.bottom <= 10 || rect.top >= window.innerHeight - 10) continue;
        const text = (el.innerText || '').toLowerCase();
        if (!text.includes('khải hoàn') && !text.includes('01 vạn thủy tú')) continue;
        let score = 0;
        if (text.includes('01 vạn thủy tú')) score += 30;
        if (text.includes('khải hoàn')) score += 20;
        if (text.includes('đường đi') || text.includes('trang web')) score += 15;
        const isScroll = el.scrollHeight > el.clientHeight + 10;
        if (isScroll) score += 25;
        if (rect.left >= 200) score += 20;
        candidates.push({ el, score, rect, isScroll });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        const best = candidates[0];
        let scrollEl = best.el;
        if (!best.isScroll) {
          const children = Array.from(best.el.querySelectorAll('*')).filter(c => {
            const style = window.getComputedStyle(c);
            const can = (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflow === 'auto' || style.overflow === 'scroll');
            return (can || c.scrollHeight > c.clientHeight + 10) && c.clientHeight > 100;
          });
          if (children.length > 0) {
            children.sort((a, b) => (b.clientHeight * b.clientWidth) - (a.clientHeight * a.clientWidth));
            scrollEl = children[0];
          }
        }

        if (scrollEl && typeof scrollEl.scrollBy === 'function') {
          scrollEl.scrollBy({ top: dy, behavior: 'smooth' });
        }
        const sRect = scrollEl.getBoundingClientRect();
        return {
          found: true,
          centerX: Math.round(sRect.left + sRect.width / 2),
          centerY: Math.round(sRect.top + sRect.height / 2)
        };
      } else {
        window.scrollBy({ top: dy, behavior: 'smooth' });
        return { found: false, centerX: 540, centerY: 380 };
      }
    }, deltaY);

    const cx = (cardInfo && cardInfo.centerX) || 540;
    const cy = (cardInfo && cardInfo.centerY) || 380;

    // Hover directly over the detail panel
    await safeMouseMove(cx + randomInt(-20, 20), cy + randomInt(-30, 30), { steps: 8 });
    await wait(80);

    // Native mouse wheel events (Smooth scrolling that physically drives the scrollbar!)
    const steps = Math.abs(deltaY) > 300 ? 3 : 1;
    const stepDelta = Math.round(deltaY / steps);
    for (let s = 0; s < steps; s++) {
      await page.mouse.wheel(0, stepDelta).catch(() => {});
      await wait(120 + randomInt(40, 80));
    }
  } catch (err) {
    console.log('[map] scrollDrawerOrPage error:', err.message || err);
  }
  await wait(350);
}

// Scroll specifically the LEFT search results list (Never over the map, strictly X: 180-240)
async function scrollSearchResultsList(deltaY) {
  try {
    await page.evaluate((dy) => {
      const feeds = Array.from(document.querySelectorAll('div[role="feed"], div[data-async-context*="local"], div.Gy9eaf, div.rl_container, div#search, div#rso, div[jscontroller]'));
      let scrollFeed = null;
      for (const f of feeds) {
        const rect = f.getBoundingClientRect();
        if (rect.left < 150 && rect.width > 200 && rect.width < 500 && rect.height > 200) {
          if (f.scrollHeight > f.clientHeight + 10) {
            scrollFeed = f;
            break;
          }
        }
      }

      if (scrollFeed && typeof scrollFeed.scrollBy === 'function') {
        scrollFeed.scrollBy({ top: dy, behavior: 'smooth' });
      } else {
        window.scrollBy({ top: dy, behavior: 'smooth' });
      }
    }, deltaY);

    // Keep mouse strictly in the LEFT list area (X: 180-230, Y: 350-550) - NEVER ON THE RIGHT MAP!
    const mouseX = randomInt(180, 230);
    const mouseY = randomInt(350, 550);
    await safeMouseMove(mouseX, mouseY, { steps: 8 });
    await wait(60);

    const steps = Math.abs(deltaY) > 300 ? 3 : 1;
    const stepDelta = Math.round(deltaY / steps);
    for (let s = 0; s < steps; s++) {
      await page.mouse.wheel(0, stepDelta).catch(() => {});
      await wait(120 + randomInt(30, 60));
    }
  } catch {}
  await wait(300);
}

async function isVisibleSafe(locator) {
  try {
    return (await locator.count()) > 0 && (await locator.first().isVisible());
  } catch {
    return false;
  }
}

async function waitWithinBudget(ms, deadline) {
  const budget = remainingMs(deadline);
  if (budget <= 0) return false;
  await wait(Math.min(ms, budget));
  return remainingMs(deadline) > 0;
}

async function loadKeyword(config) {
  const customKeyword = param('keyword');
  if (customKeyword && String(customKeyword).trim()) {
    return String(customKeyword).trim();
  }

  const filePath = String(param('keywordFilePath') || config.keywordFilePath);
  try {
    const raw = await omni.file.read(filePath);
    const lines = String(raw || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const picked = lines[Math.floor(Math.random() * lines.length)];
      console.log(`[map] Picked random keyword: "${picked}" from ${lines.length} keywords.`);
      return picked;
    }
  } catch (err) {
    console.log(`[map] Failed to read keyword file (${filePath}):`, err.message || err);
  }

  return 'lấy nhân mụn Phan Thiết';
}

async function maybeAcceptGoogleConsent() {
  try {
    const consentSelectors = [
      'button:has-text("Tôi đồng ý")',
      'button:has-text("I agree")',
      'button:has-text("Accept all")',
      'button:has-text("Chấp nhận tất cả")',
    ];
    for (const selector of consentSelectors) {
      const btn = page.locator(selector).first();
      if (await isVisibleSafe(btn)) {
        console.log('[google] Accepting consent dialog...');
        await btn.click().catch(() => {});
        await wait(1500);
        break;
      }
    }
  } catch {}
}

async function searchGoogle(keyword) {
  console.log('[map] Opening Google homepage in Vietnamese...');
  reportStep('google_open', 'Đang mở Google (Tiếng Việt)...');
  await page.setExtraHTTPHeaders({
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  }).catch(() => {});
  
  try {
    await page.goto('https://www.google.com/?hl=vi&gl=vn', { waitUntil: 'domcontentloaded', timeout: 45000 });
  } catch (gotoErr) {
    console.log('[map] page.goto warning, navigating to direct search URL...');
    await page.goto(`https://www.google.com/search?q=${encodeURIComponent(keyword)}&hl=vi&gl=vn`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await wait(3000);
    return;
  }

  await maybeAcceptGoogleConsent();
  await wait(1500);

  console.log(`[map] Searching keyword: "${keyword}"`);
  reportStep('search_keyword', keyword);
  
  const searchInput = page.locator('textarea[name="q"], input[name="q"], input[aria-label*="Tìm kiếm"]').first();
  let inputReady = false;
  for (let i = 0; i < 6; i++) {
    if (await isVisibleSafe(searchInput)) {
      inputReady = true;
      break;
    }
    await wait(1500);
    await maybeAcceptGoogleConsent();
  }

  if (!inputReady) {
    console.log('[map] Search input not found, navigating directly to search result URL...');
    await page.goto(`https://www.google.com/search?q=${encodeURIComponent(keyword)}&hl=vi&gl=vn`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await wait(3000);
    return;
  }

  await searchInput.click().catch(() => {});
  await wait(300 + randomInt(100, 300));

  // Natural human typing
  for (const char of keyword) {
    await page.keyboard.type(char, { delay: randomInt(40, 90) });
  }
  await wait(600 + randomInt(200, 600));
  await searchInput.press('Enter').catch(() => {});

  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await wait(2500 + randomInt(500, 1500));

  // Check captcha
  const bodyText = await page.evaluate(() => document.body.innerText).catch(() => '');
  if (bodyText.includes('unusual traffic') || bodyText.includes('không phải người máy') || bodyText.includes('recaptcha')) {
    throw new Error('Google yêu cầu xác minh CAPTCHA (Cần xoay IP mới)');
  }
}

// Find and click strictly on Khải Hoàn Skincare card to OPEN the Profile Details
async function clickTargetPlaceCardStrictly() {
  try {
    const res = await page.evaluate(() => {
      try {
        const cards = Array.from(document.querySelectorAll('div[jscontroller] [role="heading"], div.rllt__details, div[data-cid], div.VkpGBb, div.dbg0pd, g-card, div.I6TXqe, div.g, div[role="article"], a[href*="maps/place"]'));
        
        for (const card of cards) {
          const text = (card.innerText || '').toLowerCase();
          if (text.includes('khải hoàn') && (text.includes('skincare') || text.includes('spa') || text.includes('nhà thuốc') || text.includes('vạn thủy tú') || text.includes('phan thiết'))) {
            let clickable = card.querySelector('[role="heading"], div.dbg0pd, .OSrXXb, h2, h3') || card.querySelector('a') || card;
            if (clickable && (clickable.tagName === 'IMG' || clickable.querySelector('img'))) {
              const textOnly = card.querySelector('[role="heading"], div.dbg0pd, .OSrXXb, span, h2, h3');
              if (textOnly) clickable = textOnly;
            }
            if (clickable && typeof clickable.scrollIntoView === 'function') {
              clickable.scrollIntoView({ block: 'center' });
            }
            if (clickable && typeof clickable.click === 'function') {
              clickable.click();
            }
            return { success: true, name: (card.innerText || '').split('\n')[0].trim() };
          }
        }
        return { success: false };
      } catch (innerErr) {
        return { success: false, error: String(innerErr) };
      }
    });

    await dismissAnyPhotoModalIfOpen();
    return res;
  } catch (err) {
    console.log('[map] clickTargetPlaceCardStrictly safe catch:', err.message || String(err));
    return { success: false };
  }
}

// Helper: Click STRICTLY inside the opened Khải Hoàn Skincare Drawer / Place Panel
async function clickInsideKhảiHoànDrawer(targetType) {
  try {
    return await page.evaluate((type) => {
      try {
        const allContainers = Array.from(document.querySelectorAll('div, section, article, aside, main, [role="region"], [role="main"]'));
        const candidates = [];
        for (const el of allContainers) {
          const rect = el.getBoundingClientRect();
          if (rect.width < 240 || rect.width > window.innerWidth * 0.88 || rect.height < 180) continue;
          if (rect.right <= 10 || rect.left >= window.innerWidth - 10 || rect.bottom <= 10 || rect.top >= window.innerHeight - 10) continue;
          const text = (el.innerText || '').toLowerCase();
          if (!text.includes('khải hoàn') && !text.includes('01 vạn thủy tú')) continue;
          let score = 0;
          if (text.includes('01 vạn thủy tú')) score += 30;
          if (text.includes('khải hoàn')) score += 20;
          if (text.includes('đường đi') || text.includes('trang web')) score += 15;
          if (el.scrollHeight > el.clientHeight + 10) score += 25;
          if (rect.left >= 200) score += 20;
          candidates.push({ el, score, rect });
        }

        let targetDrawer = document.body;
        if (candidates.length > 0) {
          candidates.sort((a, b) => b.score - a.score);
          targetDrawer = candidates[0].el;
        }

        if (type === 'duong_di') {
          const allButtons = Array.from(targetDrawer.querySelectorAll('button, a, div[role="button"], span'));
          for (const el of allButtons) {
            const label = (el.getAttribute('aria-label') || el.innerText || '').toLowerCase().trim();
            if (label.includes('đường đi') || label.includes('chỉ đường') || label.includes('directions')) {
              const clickable = el.closest('button, a, div[role="button"]') || el;
              if (typeof clickable.scrollIntoView === 'function') clickable.scrollIntoView({ block: 'center' });
              clickable.click();
              return { success: true, clicked: 'duong_di' };
            }
          }
        } else if (type === 'trang_web') {
          const allButtons = Array.from(targetDrawer.querySelectorAll('button, a, div[role="button"], span'));
          for (const el of allButtons) {
            const label = (el.getAttribute('aria-label') || el.innerText || '').toLowerCase().trim();
            const href = el.getAttribute('href') || '';
            if (label.includes('trang web') || label.includes('website') || href.includes('khaihoan')) {
              const clickable = el.closest('button, a, div[role="button"]') || el;
              if (typeof clickable.scrollIntoView === 'function') clickable.scrollIntoView({ block: 'center' });
              clickable.click();
              return { success: true, clicked: 'trang_web' };
            }
          }
        } else if (type === 'dich_vu') {
          const allDivs = Array.from(targetDrawer.querySelectorAll('div, button, a, span'));
          for (const el of allDivs) {
            const text = (el.innerText || '').toLowerCase();
            if (text.includes('dịch vụ:') || text.includes('cấy tảo xoắn') || text.includes('nặn mụn') || text.includes('liệu trình')) {
              if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
              el.click();
              return { success: true, clicked: 'dich_vu' };
            }
          }
        } else if (type === 'danh_gia') {
          const allTabs = Array.from(targetDrawer.querySelectorAll('button, a, div[role="tab"], div, span'));
          for (const el of allTabs) {
            const text = (el.innerText || '').toLowerCase();
            if (text.includes('bài đánh giá') || text.includes('đánh giá') || text.includes('reviews')) {
              if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
              el.click();
              return { success: true, clicked: 'danh_gia' };
            }
          }
        }

        return { success: false, reason: 'button_not_found' };
      } catch (innerErr) {
        return { success: false, error: String(innerErr) };
      }
    }, targetType);
  } catch (err) {
    console.log('[map] clickInsideKhảiHoànDrawer safe catch:', err.message || String(err));
    return { success: false };
  }
}

async function findAndOpenMapProfile(config) {
  console.log('[map] Looking for Google Maps Local Pack or "Doanh nghiệp khác"...');
  reportStep('map_search', 'Đang tìm kiếm Profile Google Map...');

  // 1. Check if Khải Hoàn Skincare is directly visible on the search page
  const directClick = await clickTargetPlaceCardStrictly();
  if (directClick && directClick.success) {
    console.log(`[map] Clicked directly on search page: "${directClick.name}"`);
    reportStep('map_found', `Đã tìm thấy: ${directClick.name}! Đang mở Profile...`);
    await wait(3500 + randomInt(500, 1500));
    return true;
  }

  // 2. Scroll down slightly to locate "Các địa điểm khác" / "Doanh nghiệp khác" button
  console.log('[map] Scrolling down to find "Các địa điểm khác" / "Doanh nghiệp khác" button...');
  for (let s = 0; s < 3; s++) {
    await scrollSearchResultsList(260 + randomInt(50, 100));
    await wait(500);
  }

  const morePlacesSelectors = [
    'a:has-text("Các địa điểm khác")',
    'button:has-text("Các địa điểm khác")',
    'div[role="button"]:has-text("Các địa điểm khác")',
    'span:has-text("Các địa điểm khác")',
    'a:has-text("Doanh nghiệp khác")',
    'button:has-text("Doanh nghiệp khác")',
    'div[role="button"]:has-text("Doanh nghiệp khác")',
    'span:has-text("Doanh nghiệp khác")',
    'a:has-text("Địa điểm khác")',
    'button:has-text("Địa điểm khác")',
    'a:has-text("Xem thêm địa điểm")',
    'button:has-text("Xem thêm địa điểm")',
    'a:has-text("Xem tất cả địa điểm")',
    'button:has-text("Xem tất cả địa điểm")',
    'g-more-link a',
    'g-more-link button',
    'g-more-link',
    'a[data-async-trigger*="local"]',
    'a[data-async-context*="local"]',
    'a:has-text("More businesses")',
    'a:has-text("More places")',
  ];

  let clickedMore = false;
  for (const selector of morePlacesSelectors) {
    const btn = page.locator(selector).first();
    if (await isVisibleSafe(btn)) {
      await btn.scrollIntoViewIfNeeded().catch(() => {});
      await wait(500);
      await btn.click({ force: true }).catch(() => {});
      clickedMore = true;
      console.log(`[map] Clicked more places via selector: ${selector}`);
      break;
    }
  }

  if (!clickedMore) {
    try {
      clickedMore = await page.evaluate(() => {
        const allLinks = Array.from(document.querySelectorAll('a, button, div[role="button"], span, g-more-link'));
        for (const el of allLinks) {
          const t = (el.innerText || el.getAttribute('aria-label') || '').toLowerCase().trim();
          if (
            t.includes('các địa điểm khác') ||
            t.includes('doanh nghiệp khác') ||
            t.includes('địa điểm khác') ||
            t.includes('xem thêm địa điểm') ||
            t.includes('xem tất cả địa điểm') ||
            t.includes('more businesses') ||
            t.includes('more places')
          ) {
            const clickable = el.closest('a, button, div[role="button"], g-more-link') || el;
            if (typeof clickable.scrollIntoView === 'function') clickable.scrollIntoView({ block: 'center' });
            clickable.click();
            return true;
          }
        }
        return false;
      });
    } catch {}
  }

  await wait(3500 + randomInt(500, 1500));

  // 3. Search inside Local Finder / Places View (Scan pages 1 -> 5)
  const maxPages = 5;
  for (let pageIndex = 1; pageIndex <= maxPages; pageIndex++) {
    console.log(`[map] Scanning Places list strictly (Page ${pageIndex}/${maxPages})...`);
    reportStep('map_scanning', `Đang tìm Map trang ${pageIndex}...`);

    for (let scrollStep = 0; scrollStep < 5; scrollStep++) {
      await scrollSearchResultsList(280 + randomInt(80, 150));
      await wait(800 + randomInt(300, 700));
    }

    // STRICT Search & Click on Khải Hoàn Skincare
    const cardClickResult = await clickTargetPlaceCardStrictly();
    if (cardClickResult && cardClickResult.success) {
      console.log(`[map] STRICT TARGET FOUND & CLICKED: "${cardClickResult.name}" on page ${pageIndex}!`);
      reportStep('map_found', `Đã mở Profile Map: ${cardClickResult.name}!`);
      await wait(4000 + randomInt(1000, 2000));
      return true;
    }

    console.log(`[map] Khải Hoàn not found on page ${pageIndex}, checking Next Page button...`);
    const nextBtn = page.locator('a#pnnext, button#pnnext, td.d6cvqb a, a:has-text("Tiếp"), button[aria-label*="tiếp"]').first();
    if (await isVisibleSafe(nextBtn)) {
      await nextBtn.scrollIntoViewIfNeeded().catch(() => {});
      await wait(600);
      await nextBtn.click({ force: true }).catch(() => {});
      await wait(3500 + randomInt(500, 1500));
    } else {
      console.log('[map] No Next Page button found. End of places list.');
      break;
    }
  }

  // 4. Fallback: Search directly for brand on Google Maps
  console.log('[map] Fallback: Searching exact brand name "Nhà thuốc Khải Hoàn Skincare Phan Thiết"...');
  const searchInput = page.locator('textarea[name="q"], input[name="q"]').first();
  if (await isVisibleSafe(searchInput)) {
    await searchInput.click().catch(() => {});
    await wait(400);
    await searchInput.fill(config.targetBusinessName + ' ' + config.targetLocationKeyword).catch(() => {});
    await searchInput.press('Enter').catch(() => {});
    await wait(4000);

    const directResult = await clickTargetPlaceCardStrictly();
    if (directResult && directResult.success) {
      console.log(`[map] Fallback clicked target: "${directResult.name}"`);
      await wait(3500);
      return true;
    }
  }

  return false;
}

// Stage 3 Helper: Click actively into Khải Hoàn web/social links (khaihoanderma / khaihoanskincare / facebook) and deep browse both websites
async function performWebOrSocialEngagement(deadline, startMs, dwellSeconds) {
  console.log('[map-stage3] Phase 3: Navigating and deep browsing Khải Hoàn Web & Social destinations...');
  reportStep('map_interacting', { action: 'Mở website & mạng xã hội của Khải Hoàn', elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });

  // 1. Scroll drawer down to show Web/Social section
  for (let s = 0; s < 3; s++) {
    await moveMouseNaturally();
    await scrollDrawerOrPage(350 + randomInt(100, 200));
    await wait(600);
  }

  // --- DESTINATION 1: First website (khaihoanderma.com) ---
  const firstUrl = 'https://khaihoanderma.com/';
  console.log(`[map-stage3] Destination 1: ${firstUrl}`);
  reportStep('map_interacting', { action: `Mở website 1: ${firstUrl}`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });

  // Try clicking link in drawer or direct navigation
  try {
    const clicked = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href], div[role="button"], button'));
      for (const a of anchors) {
        const href = a.getAttribute('href') || '';
        const text = (a.innerText || a.getAttribute('aria-label') || '').toLowerCase();
        if (href.includes('khaihoanderma') || text.includes('khải hoàn derma') || text === 'trang web' || text.startsWith('trang web')) {
          a.click();
          return true;
        }
      }
      return false;
    });
    if (!clicked) {
      await page.goto(firstUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
    }
  } catch {
    await page.goto(firstUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
  }
  await wait(3500);

  // Browse Website 1 (Trang chủ & click vào sản phẩm/dịch vụ)
  for (let hs = 0; hs < 3; hs++) {
    if (remainingMs(deadline) <= 25000) break;
    await moveMouseNaturally();
    await scrollDrawerOrPage(320 + randomInt(80, 200));
    reportStep('map_interacting', { action: 'Lướt xem trang chủ Web Khải Hoàn Derma', elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
    await waitWithinBudget(3000 + randomInt(1000, 2000), deadline);
  }

  // Click a product/treatment on Website 1
  if (remainingMs(deadline) > 30000) {
    const productSelectors = [
      'a[href*="/san-pham/"]',
      'a[href*="/product/"]',
      'a[href*="/dich-vu/"]',
      'a[href*="/bang-gia/"]',
      '.product-title a',
      '.woocommerce-loop-product__link',
      'article a',
      'h3.entry-title a'
    ];
    for (const pSel of productSelectors) {
      const pLinks = page.locator(pSel);
      const count = await pLinks.count();
      if (count > 0) {
        const pIdx = Math.floor(Math.random() * Math.min(count, 5));
        const chosenLink = pLinks.nth(pIdx);
        const pText = (await chosenLink.innerText().catch(() => '')) || 'sản phẩm';
        reportStep('map_interacting', { action: `Xem chi tiết: ${pText.trim().substring(0, 30)}...`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
        await chosenLink.scrollIntoViewIfNeeded().catch(() => {});
        await wait(600);
        await chosenLink.click({ force: true }).catch(() => {});
        await wait(3500);
        break;
      }
    }

    for (let ps = 0; ps < 3; ps++) {
      if (remainingMs(deadline) <= 20000) break;
      await moveMouseNaturally();
      await scrollDrawerOrPage(280 + randomInt(80, 180));
      reportStep('map_interacting', { action: 'Đọc công dụng, thành phần sản phẩm trị mụn', elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
      await waitWithinBudget(3000 + randomInt(1000, 2000), deadline);
    }
  }

  // --- DESTINATION 2: Second website / Social signal (khaihoanskincare.com or Facebook Fanpage) ---
  if (remainingMs(deadline) > 18000) {
    const secondTargetChoices = ['https://khaihoanskincare.com/', 'https://www.facebook.com/NhaThuocKhaiHoanPT/'];
    const secondUrl = secondTargetChoices[Math.floor(Math.random() * secondTargetChoices.length)];
    const isFb = secondUrl.includes('facebook');
    const label2 = isFb ? 'Fanpage Facebook Khải Hoàn' : 'Web thứ 2: khaihoanskincare.com';

    console.log(`[map-stage3] Destination 2: ${secondUrl}`);
    reportStep('map_interacting', { action: `Mở ${label2} (Tăng tín hiệu Social)`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });

    await page.goto(secondUrl, { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => {});
    await wait(3500);

    while (remainingMs(deadline) > 8000) {
      await moveMouseNaturally();
      await scrollDrawerOrPage(300 + randomInt(80, 180));
      reportStep('map_interacting', { action: `Tương tác lướt xem ${label2}`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
      await waitWithinBudget(3500 + randomInt(1500, 2500), deadline);
    }
  }

  // Complete remaining budget with smooth human scrolling
  while (remainingMs(deadline) > 5000) {
    await moveMouseNaturally();
    await scrollDrawerOrPage(250 + randomInt(50, 150));
    await waitWithinBudget(2500, deadline);
  }
}

async function dismissAnyPhotoModalIfOpen() {
  try {
    const isModalOpen = await page.evaluate(() => {
      const modal = document.querySelector('div[role="dialog"], div[aria-modal="true"], div.gallery-overlay');
      if (modal) {
        const rect = modal.getBoundingClientRect();
        return rect.width > 200 && rect.height > 200;
      }
      return false;
    });
    if (isModalOpen) {
      console.log('[map] Detected photo modal open! Dismissing immediately...');
      const closeBtn = page.locator('button[aria-label="Đóng"], button[aria-label="Close"], button[aria-label="Quay lại"], div[role="button"][aria-label="Đóng"]').first();
      if (await isVisibleSafe(closeBtn)) {
        await closeBtn.click({ force: true }).catch(() => {});
      }
      await page.keyboard.press('Escape').catch(() => {});
      await wait(500);
    }
  } catch {}
}

// Hover safely into the Khải Hoàn detail card to activate scrolling without clicking any images
async function focusAndActivateDrawer() {
  console.log('[map] Moving mouse into Khải Hoàn Detail Card to focus...');
  reportStep('map_interacting', { action: 'Rê chuột vào bảng thông tin Khải Hoàn (Profile Map)' });
  
  await dismissAnyPhotoModalIfOpen();

  try {
    const box = await page.evaluate(() => {
      const allContainers = Array.from(document.querySelectorAll('div, section, article, aside, main, [role="region"], [role="main"]'));
      const candidates = [];
      for (const el of allContainers) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 240 || rect.width > window.innerWidth * 0.88 || rect.height < 180) continue;
        if (rect.right <= 10 || rect.left >= window.innerWidth - 10 || rect.bottom <= 10 || rect.top >= window.innerHeight - 10) continue;
        const text = (el.innerText || '').toLowerCase();
        if (!text.includes('khải hoàn') && !text.includes('01 vạn thủy tú')) continue;
        let score = 0;
        if (text.includes('01 vạn thủy tú')) score += 30;
        if (text.includes('khải hoàn')) score += 20;
        if (text.includes('đường đi') || text.includes('trang web')) score += 15;
        if (el.scrollHeight > el.clientHeight + 10) score += 25;
        if (rect.left >= 200) score += 20;
        candidates.push({ el, score, rect });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        const best = candidates[0];
        const r = best.rect;
        return {
          found: true,
          centerX: Math.round(r.left + r.width / 2),
          // Position safely in the text content area, avoiding top cover photo banner
          centerY: Math.round(r.top + Math.min(r.height * 0.65, 420))
        };
      }
      return { found: false, centerX: 540, centerY: 420 };
    });

    const targetX = box.centerX || 540;
    const targetY = box.centerY || 420;

    console.log(`[map] Hovering safely into text section of detail card at (${targetX}, ${targetY})...`);
    await safeMouseMove(targetX, targetY, { steps: 16 });
    await wait(300);
    // DO NOT CLICK to prevent triggering photo viewer
  } catch (err) {
    console.log('[map] focusAndActivateDrawer error:', err.message || err);
  }
}

// FULL PROFILE INTERACTION: Rê chuột kích hoạt Drawer -> Lướt tổng quan -> Đường đi -> Đọc Đánh giá & Dịch vụ -> Lướt 2 Website & Social
async function interactWithMapProfile(config) {
  const dwellSeconds = randomInt(
    Number(param('mapDwellMinSeconds') || config.mapDwellMinSeconds),
    Number(param('mapDwellMaxSeconds') || config.mapDwellMaxSeconds)
  );
  const deadline = Date.now() + dwellSeconds * 1000;
  const startMs = Date.now();

  console.log(`[map] Starting comprehensive Profile & Dual Web interaction for ${dwellSeconds}s (~${Math.round(dwellSeconds/60)} mins)...`);

  // BƯỚC 0: Rê chuột & click vào khu vực khoanh tròn màu vàng (bảng thông tin Profile) để kích hoạt lướt chuột
  await focusAndActivateDrawer();

  // Lướt xem tổng quan thông tin, biểu đồ giờ cao điểm, địa chỉ 01 Vạn Thủy Tú (20 - 30s)
  for (let ov = 0; ov < 3; ov++) {
    await moveMouseNaturally();
    await scrollDrawerOrPage(280 + randomInt(80, 150));
    reportStep('map_interacting', { action: `Xem thông tin giờ mở cửa, địa chỉ 01 Vạn Thủy Tú (${ov+1}/3)`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
    await wait(3000 + randomInt(1000, 2000));
  }
  await scrollDrawerOrPage(-1500);
  await wait(1000);

  // ==========================================
  // GIAI ĐOẠN 1: BẤM NÚT "ĐƯỜNG ĐI" & NHẬP VỊ TRÍ PHAN THIẾT (40 - 50s)
  // ==========================================
  console.log('[map-stage1] Phase 1: Clicking scoped "Đường đi" button inside Khải Hoàn Profile...');
  reportStep('map_interacting', { action: 'Bấm nút "Đường đi" đến Khải Hoàn', elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
  
  // Make sure drawer is scrolled to top first to expose action buttons
  await scrollDrawerOrPage(-2000);
  await wait(1000);

  const clickDir = await clickInsideKhảiHoànDrawer('duong_di');
  if (clickDir && clickDir.success) {
    console.log('[map-stage1] Successfully clicked "Đường đi" inside Khải Hoàn drawer!');
    await wait(3000);

    // Pick unique Phan Thiết starting location per profile
    const profileIdNum = Number(param('profileId') || 37);
    const locIndex = Math.abs(profileIdNum - 1) % PHAN_THIET_LOCATIONS.length;
    const startingPoint = PHAN_THIET_LOCATIONS[locIndex];
    console.log(`[map-stage1] Profile ${profileIdNum} selected starting location: "${startingPoint}"`);
    reportStep('map_interacting', { action: `Nhập điểm đi: ${startingPoint.split(',')[0]}`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });

    // Fill origin input with human typing
    const originInput = page.locator('div#directions-searchbox-0 input, input[placeholder*="bắt đầu"], input[aria-label*="bắt đầu"], input[placeholder*="Starting point"], input[aria-label*="Starting point"], input.tactile-searchbox-input').first();
    if (await isVisibleSafe(originInput)) {
      await originInput.click().catch(() => {});
      await wait(400);
      await originInput.fill('').catch(() => {});
      for (const char of startingPoint) {
        await page.keyboard.type(char, { delay: randomInt(35, 75) });
      }
      await wait(1200); // Wait for Google autocomplete suggestions list to render

      // Click specifically the FIRST suggestion in the dropdown list (e.g. LOTTE Cinema Phan Thiết)
      let suggestionClicked = false;
      const suggestionSelectors = [
        'div[role="listbox"] div[role="option"]',
        'div.suggest-left-cell',
        'div[data-item-id="0"]',
        'div.sbsb_c',
        'ul[role="listbox"] li',
        'div.sbtc'
      ];
      for (const sel of suggestionSelectors) {
        const firstOpt = page.locator(sel).first();
        if (await isVisibleSafe(firstOpt)) {
          console.log(`[map-stage1] Selecting first dropdown suggestion via: ${sel}`);
          await firstOpt.click({ force: true }).catch(() => {});
          suggestionClicked = true;
          break;
        }
      }

      if (!suggestionClicked) {
        console.log('[map-stage1] No dropdown suggestion found, pressing Enter...');
        await originInput.press('Enter').catch(() => {});
      }
      await wait(4000);
    }

    // Dwell peacefully on the route for ~20s (COMPLETELY STATIC: NO MOUSE MOVEMENT, NO MOUSE WHEEL ZOOM, NO CLICKS ON MAP!)
    console.log('[map-stage1] Route displayed cleanly. Dwelling statically on route without moving mouse...');
    reportStep('map_interacting', { action: `Xem lộ trình từ ${startingPoint.split(',')[0]} đến Khải Hoàn`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
    await waitWithinBudget(18000 + randomInt(3000, 5000), deadline);
    
    // Return cleanly to Khải Hoàn profile
    console.log('[map-stage1] Closing directions to return to Khải Hoàn profile...');
    const backBtn = page.locator('button[aria-label="Đóng đường đi"], button[aria-label="Đóng"], button[aria-label="Quay lại"], button[data-tooltip="Quay lại"]').first();
    if (await isVisibleSafe(backBtn)) {
      await backBtn.click({ force: true }).catch(() => {});
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
    await wait(2500);
  }

  // ==========================================
  // GIAI ĐOẠN 2: XEM DỊCH VỤ & ĐỌC ĐÁNH GIÁ 5 SAO (35 - 50s)
  // (TUYỆT ĐỐI KHÔNG BẤM VÀO HÌNH ẢNH ĐỂ TRÁNH POPUP CHE KHUẤT)
  // ==========================================
  console.log('[map-stage2] Phase 2: Reading Reviews & Services of Khải Hoàn...');
  reportStep('map_interacting', { action: 'Xem dịch vụ & bài đánh giá 5 sao', elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });

  await scrollDrawerOrPage(-1000);
  await wait(800);
  await clickInsideKhảiHoànDrawer('dich_vu');
  await wait(2000);
  await clickInsideKhảiHoànDrawer('danh_gia');
  await wait(2000);

  for (let r = 0; r < 4; r++) {
    await moveMouseNaturally();
    await scrollDrawerOrPage(260 + randomInt(80, 180));
    reportStep('map_interacting', { action: `Đọc nhận xét đánh giá khách hàng (${r+1}/4)`, elapsed: Math.floor((Date.now() - startMs)/1000), total: dwellSeconds });
    await wait(3500 + randomInt(1500, 3000));
  }

  // ==========================================
  // GIAI ĐOẠN 3: BẤM TRUY CẬP 2 WEBSITE & TĂNG TÍN HIỆU SOCIAL (60 - 150s)
  // ==========================================
  await performWebOrSocialEngagement(deadline, startMs, dwellSeconds);

  await waitWithinBudget(remainingMs(deadline), deadline);
  console.log('[map] Full Profile & Dual Website Engagement finished successfully!');
  reportStep('map_done', 'Hoàn tất trọn vẹn Google Map Profile & Tương tác 2 Website');
}

async function ensureWindowMaximized() {
  try {
    if (typeof page.context === 'function') {
      const ctx = page.context();
      if (ctx && typeof ctx.newCDPSession === 'function') {
        const cdp = await ctx.newCDPSession(page);
        const { windowId } = await cdp.send('Browser.getWindowForTarget');
        await cdp.send('Browser.setWindowBounds', {
          windowId,
          bounds: { windowState: 'maximized' }
        });
        await cdp.detach().catch(() => {});
      }
    }
  } catch {}
  try {
    await page.setViewportSize({ width: 1920, height: 1080 });
  } catch {}
}

async function main() {
  await ensureWindowMaximized();
  const config = {
    keywordFilePath: String(param('keywordFilePath') || DEFAULTS.keywordFilePath),
    targetBusinessName: String(param('targetBusinessName') || DEFAULTS.targetBusinessName),
    targetLocationKeyword: String(param('targetLocationKeyword') || DEFAULTS.targetLocationKeyword),
    targetAddressSnippet: String(param('targetAddressSnippet') || DEFAULTS.targetAddressSnippet),
    mapDwellMinSeconds: Number(param('mapDwellMinSeconds') || DEFAULTS.mapDwellMinSeconds),
    mapDwellMaxSeconds: Number(param('mapDwellMaxSeconds') || DEFAULTS.mapDwellMaxSeconds),
    exportPath: String(param('exportPath') || DEFAULTS.exportPath),
  };

  console.log(`[map] Initializing Google Map Traffic Automation (Dwell budget: ${config.mapDwellMinSeconds}-${config.mapDwellMaxSeconds}s)...`);
  const keyword = await loadKeyword(config);
  
  await searchGoogle(keyword);
  const found = await findAndOpenMapProfile(config);
  
  if (found) {
    await interactWithMapProfile(config);
  } else {
    console.warn('[map] Warning: Target Map Profile was not found in search results.');
    reportStep('map_not_found', 'Không tìm thấy Profile Map trong kết quả');
    await wait(10000);
    throw new Error("Không tìm thấy Profile Map trong kết quả tìm kiếm");
  }

  try {
    const output = {
      keyword,
      targetBusinessName: config.targetBusinessName,
      found: Boolean(found),
      url: await page.url().catch(() => ''),
      title: await page.title().catch(() => ''),
      finishedAt: new Date().toISOString(),
    };

    console.log('[map] Execution Output:', JSON.stringify(output, null, 2));
    if (omni?.file?.export) {
      await omni.file.export(output, {
        path: config.exportPath,
        format: 'json',
        onConflict: 'overwrite',
      }).catch(() => {});
    }
  } catch {}
}

try {
  await main();
} catch (fatalError) {
  const message = fatalError?.message || String(fatalError);
  console.error('[map-fatal-error]', message);
  reportStep('error', message);
  throw fatalError;
}
