// Browser JS — DannyBrowser Studio Frontend Controller

const $ = (id) => document.getElementById(id);

const state = {
  profiles: [],
  groups: [],
  proxies: [],
  workflows: [],
  schedules: [],
  runs: [],
  selectedProfileIds: new Set(),
  activeWorkflowId: null,
  previewFp: null,
  batchCreateMode: false,
};

function toast(msg, isErr = false) {
  const el = $('toast');
  el.textContent = msg;
  el.className = isErr ? 'toast toast-err' : 'toast';
  el.hidden = false;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Navigation ---
const TAB_TITLES = {
  profiles: ['Quản lý Profile', 'Không giới hạn số lượng profile • Vân tay độc lập • Proxy tunnel không popup'],
  monitor: ['Live Monitor & SEO', 'Theo dõi màn hình trực tiếp các trình duyệt đang chạy và thống kê lưu lượng Derma / Pharma'],
  proxies: ['Quản lý Proxy', 'Hỗ trợ HTTP / HTTPS / SOCKS5 có xác thực tự động, kiểm tra IP sống/chết & xoay IP'],
  groups: ['Nhóm Profile', 'Phân loại dự án, tài khoản và luồng công việc khoa học'],
  extensions: ['Quản lý Extensions', 'Nạp tiện ích mở rộng (manifest.json) toàn cục hoặc gắn riêng theo từng Profile'],
  totp: ['Kho Bảo Mật 2FA / TOTP', 'Sinh mã xác thực 6 số realtime chuẩn RFC 6238 cho tài khoản Google / Facebook / Shopee'],
  kernels: ['Nhân Trình Duyệt & Omni Live-Link', 'Cập nhật nhân Anti-Detect Chromium, đồng bộ vân tay toàn hệ thống và nhận cập nhật tự động từ Omnilogin'],
  workflows: ['AI Workflow Studio', 'Tạo kịch bản bằng DeepSeek AI, viết mã Playwright hoặc Visual Steps & chạy đa luồng'],
  schedules: ['Lập lịch tự động', 'Tự động kích hoạt kịch bản theo chu kỳ định sẵn'],
  telegram: ['Telegram Bot (1:1)', 'Chạy toàn bộ logic Bơm Traffic Derma/Pharma & Đánh giá AI qua Telegram ngay trên DannyBrowser'],
  mcp: ['AI Coding & MCP Server', 'Kết nối trực tiếp Antigravity / Claude / Cursor để AI điều khiển trình duyệt'],
  settings: ['Cài đặt hệ thống', 'Đường dẫn nhân Chromium, chế độ hiển thị cửa sổ và API Key DeepSeek'],
};

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
    const [t, sub] = TAB_TITLES[tab] || ['DannyBrowser', ''];
    $('pageTitle').textContent = t;
    $('pageSubtitle').textContent = sub;
    if (tab === 'mcp') loadMcpInfo();
    if (tab === 'settings') loadSettings();
    if (tab === 'workflows') loadRuns();
    if (tab === 'telegram') loadTelegramStatus();
  });
});

// --- Overview & Refresh ---
async function refreshAll() {
  try {
    const [ov, groups, proxies, workflows, schedules] = await Promise.all([
      api('/api/overview'),
      api('/api/groups'),
      api('/api/proxies'),
      api('/api/workflows'),
      api('/api/schedules'),
    ]);
    state.groups = groups;
    state.proxies = proxies;
    state.workflows = workflows;
    state.schedules = schedules;

    globalTotalProfiles = Number(ov.counts.profiles || 0);
    $('kpiProfiles').textContent = globalTotalProfiles;
    $('kpiRunning').textContent = ov.counts.running;
    $('kpiProxies').textContent = `${ov.counts.proxiesAlive}/${ov.counts.proxies}`;
    if ($('kpiProxiesAlive')) $('kpiProxiesAlive').textContent = '';
    $('kpiWorkflows').textContent = ov.counts.workflows;
    $('navCountProfiles').textContent = ov.counts.profiles;
    $('navCountProxies').textContent = ov.counts.proxies;
    $('navCountGroups').textContent = ov.counts.groups;
    $('navCountWorkflows').textContent = ov.counts.workflows;
    $('sidebarRunning').textContent = ov.counts.running;
    $('sidebarMcpUrl').textContent = ov.mcpUrl.replace(/^https?:\/\//, '');

    renderGroupSelectors();
    renderGroups();
    renderProxies();
    renderWorkflows();
    renderSchedules();
    await loadProfiles();
  } catch (err) {
    toast('Lỗi tải dữ liệu: ' + err.message, true);
  }
}

async function loadProfiles() {
  const search = $('profileSearch').value.trim();
  const groupId = $('profileGroupFilter').value;
  const qs = new URLSearchParams();
  if (search) qs.set('search', search);
  if (groupId) qs.set('groupId', groupId);
  state.profiles = await api(`/api/profiles?${qs.toString()}`);
  renderProfiles();
}

let activeLoginFilter = '';
let globalTotalProfiles = 0;

function getVisibleProfiles() {
  let rows = state.profiles;
  if (activeLoginFilter === 'logged_in') rows = rows.filter((p) => p.login_status === 'logged_in');
  else if (activeLoginFilter === 'need_login') rows = rows.filter((p) => p.login_status === 'need_login');
  else if (activeLoginFilter === 'need_phone') rows = rows.filter((p) => p.login_status === 'need_phone');
  else if (activeLoginFilter === 'need_device') rows = rows.filter((p) => p.login_status === 'need_device');
  else if (activeLoginFilter === 'dead_account') rows = rows.filter((p) => p.login_status === 'dead_account');
  else if (activeLoginFilter === 'running') rows = rows.filter((p) => p.status === 'running');
  return rows;
}

function updateBulkSelectionBar() {
  const bar = $('bulkSelectionBar');
  if (!bar) return;
  const visibleRows = getVisibleProfiles();
  const visibleIds = new Set(visibleRows.map((p) => p.id));
  // Always keep selection strictly scoped to currently visible rows
  for (const id of Array.from(state.selectedProfileIds)) {
    if (!visibleIds.has(id)) state.selectedProfileIds.delete(id);
  }
  const cnt = state.selectedProfileIds.size;
  bar.hidden = cnt === 0;
  if ($('bulkSelectedCount')) $('bulkSelectedCount').textContent = cnt;
  const chkAll = $('checkAllProfiles');
  if (chkAll) {
    chkAll.checked = visibleRows.length > 0 && cnt === visibleRows.length;
    chkAll.indeterminate = cnt > 0 && cnt < visibleRows.length;
  }
}

function formatTimeAgo(iso) {
  if (!iso) return '';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 45) return 'vừa xong';
  if (sec < 3600) return `${Math.floor(sec / 60)}p trước`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}g trước`;
  return `${Math.floor(sec / 86400)}n trước`;
}

function renderProfiles() {
  const tbody = $('profilesTbody');
  const scopeTotal = state.profiles.length;
  const loggedInTotal = state.profiles.filter((p) => p.login_status === 'logged_in').length;
  const needLoginTotal = state.profiles.filter((p) => p.login_status === 'need_login').length;
  const needPhoneTotal = state.profiles.filter((p) => p.login_status === 'need_phone').length;
  const needDeviceTotal = state.profiles.filter((p) => p.login_status === 'need_device').length;
  const deadTotal = state.profiles.filter((p) => p.login_status === 'dead_account').length;
  const runningTotal = state.profiles.filter((p) => p.status === 'running').length;
  const hasGroupOrSearch = Boolean($('profileGroupFilter')?.value || $('profileSearch')?.value.trim());

  if ($('kpiProfiles')) {
    $('kpiProfiles').textContent =
      hasGroupOrSearch && globalTotalProfiles > 0 && scopeTotal !== globalTotalProfiles
        ? `${scopeTotal} / ${globalTotalProfiles}`
        : String(scopeTotal || globalTotalProfiles);
  }
  if ($('kpiLoggedIn')) $('kpiLoggedIn').textContent = loggedInTotal;
  if ($('kpiNeedLogin')) $('kpiNeedLogin').textContent = needLoginTotal;
  if ($('kpiNeedPhone')) $('kpiNeedPhone').textContent = needPhoneTotal;
  if ($('kpiNeedDevice')) $('kpiNeedDevice').textContent = needDeviceTotal;
  if ($('kpiDead')) $('kpiDead').textContent = deadTotal;
  if ($('kpiRunning')) $('kpiRunning').textContent = runningTotal;

  // Show exact live counts with colored semantic dots on every status filter chip
  const chipLabels = {
    '': `Toàn bộ (${scopeTotal})`,
    logged_in: `<span class="s-dot green"></span>Đã login (${loggedInTotal})`,
    need_login: `<span class="s-dot amber"></span>Cần login (${needLoginTotal})`,
    need_phone: `<span class="s-dot red"></span>Cần SĐT (${needPhoneTotal})`,
    need_device: `<span class="s-dot purple"></span>Duyệt thiết bị (${needDeviceTotal})`,
    dead_account: `<span class="s-dot gray"></span>Lỗi / Chết (${deadTotal})`,
    running: `<span class="s-dot blue"></span>Đang mở (${runningTotal})`,
  };
  document.querySelectorAll('#loginFilterChips .filter-chip').forEach((btn) => {
    const key = btn.dataset.login || '';
    if (key in chipLabels) btn.innerHTML = chipLabels[key];
  });

  const rows = getVisibleProfiles();

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:34px;color:var(--muted)">Không có profile nào khớp bộ lọc — bấm <strong>+ Nhập Mail</strong> hoặc <strong>+ Tạo Profile</strong>.</td></tr>`;
    updateBulkSelectionBar();
    return;
  }

  tbody.innerHTML = rows
    .map((p) => {
      let fp = {};
      try { fp = JSON.parse(p.fingerprint_json || '{}'); } catch {}
      const checked = state.selectedProfileIds.has(p.id) ? 'checked' : '';
      const isRun = p.status === 'running';
      const email = p.account_email || ((p.tags || '').match(/[a-zA-Z0-9._%+-]+@gmail\.com/i)?.[0] || '');
      const ago = formatTimeAgo(p.login_checked_at);
      const loginPill =
        p.login_status === 'logged_in'
          ? `<button type="button" class="tag-pill st-running" style="cursor:pointer" onclick="window.checkProfLogin(${p.id})" title="Bấm để check live cookie ngay (~0.3s)">● Đã login${ago ? ` • ${ago}` : ''}</button>`
          : p.login_status === 'need_phone'
          ? `<button type="button" class="tag-pill" style="cursor:pointer;background:#ef444422;color:#dc2626;border:1px solid #ef444466;font-weight:700" onclick="window.checkProfLogin(${p.id})" title="Google yêu cầu xác minh hoặc thêm SĐT khôi phục — mở tay hoặc tách nhóm xử lý">⚠ Cần SĐT${ago ? ` • ${ago}` : ''}</button>`
          : p.login_status === 'need_device'
          ? `<button type="button" class="tag-pill" style="cursor:pointer;background:#8b5cf622;color:#7c3aed;border:1px solid #8b5cf666;font-weight:700" onclick="window.checkProfLogin(${p.id})" title="Google yêu cầu phê duyệt đăng nhập ở thiết bị khác (chạm Có trên điện thoại/trình duyệt cũ)">📱 Duyệt thiết bị${ago ? ` • ${ago}` : ''}</button>`
          : p.login_status === 'dead_account'
          ? `<button type="button" class="tag-pill" style="cursor:pointer;background:#64748b22;color:#475569;border:1px solid #64748b66;font-weight:700" onclick="window.checkProfLogin(${p.id})" title="Tài khoản lỗi (Sai mật khẩu / Mail khôi phục / Passkey / Không tồn tại) — lọc mục Lỗi / Chết để xóa nhanh">✖ ${esc(p.login_error_note || 'Lỗi / Chết')}${ago ? ` • ${ago}` : ''}</button>`
          : p.login_status === 'need_login'
          ? `<button type="button" class="tag-pill st-unknown" style="cursor:pointer" onclick="window.checkProfLogin(${p.id})" title="Bấm để check live cookie ngay (~0.3s)">● Cần login${ago ? ` • ${ago}` : ''}</button>`
          : `<button type="button" class="tag-pill st-stopped" style="cursor:pointer" onclick="window.checkProfLogin(${p.id})" title="Bấm để check live cookie ngay (~0.3s)">Chưa check</button>`;
      const proxyShort = String(p.proxy_label || 'Direct')
        .replace(/^HTTP:\/\//i, '')
        .replace(/^SOCKS5:\/\//i, 'S5://')
        .replace('xxproxycom.ddns.net', 'xxproxy');
      const osShort = String(p.os || 'windows').toLowerCase() === 'windows' ? 'Win11' : String(p.os || '').toUpperCase();

      return `<tr data-prof-id="${p.id}" oncontextmenu="window.openRowContextMenu(event, ${p.id})">
        <td><input type="checkbox" class="prof-chk" data-id="${p.id}" ${checked} /></td>
        <td>
          <div class="prof-cell-main">
            <span class="prof-id-badge">#${p.id}</span>
            <span class="prof-name">${esc(p.name)}</span>
            ${isRun ? '<span class="tag-pill st-running">Live</span>' : ''}
          </div>
          <div class="acc-meta">
            <span class="tag-pill" style="background:${esc(p.group_color)}22;color:${esc(p.group_color)}">${esc(p.group_name)}</span>
          </div>
        </td>
        <td>
          <div class="acc-email">${email ? esc(email) : '<span style="color:var(--muted)">Chưa gắn Gmail</span>'}</div>
          <div class="acc-meta">
            ${loginPill}
            <button type="button" class="cookie-chip" onclick="window.openCookies(${p.id}, '${esc(p.name)}')" title="Bấm xem / nhập Cookies">${Number(p.cookies_count || 0).toLocaleString('vi-VN')} cookies</button>
          </div>
        </td>
        <td>
          <div class="mono" style="font-size:11.8px;color:var(--text)">${esc(proxyShort)}</div>
          <div class="sub-meta">${osShort} • Ch${esc(fp.chromeMajor || '141')} • ${fp.screenWidth || 1920}×${fp.screenHeight || 1080}</div>
        </td>
        <td>
          <div class="act-wrap">
            ${
              isRun
                ? `<button class="btn btn-sm btn-danger" onclick="window.closeProf(${p.id})">Đóng</button>`
                : `<button class="btn btn-sm btn-success" onclick="window.openProf(${p.id})">Mở</button>`
            }
          </div>
        </td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('.prof-chk').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = Number(chk.dataset.id);
      if (chk.checked) state.selectedProfileIds.add(id);
      else state.selectedProfileIds.delete(id);
      updateBulkSelectionBar();
    });
  });
  updateBulkSelectionBar();
}

function renderGroupSelectors() {
  const filterSel = $('profileGroupFilter');
  const curFilter = filterSel.value;
  filterSel.innerHTML = `<option value="">Tất cả nhóm (${state.groups.length})</option>` +
    state.groups.map((g) => `<option value="${g.id}">${esc(g.name)} (${g.profile_count})</option>`).join('');
  filterSel.value = curFilter;

  const chips = $('groupFilterChips');
  const crudBox = $('groupCrudBtns');
  if (chips) {
    const totalAll = state.groups.reduce((s, g) => s + Number(g.profile_count || 0), 0);
    const activeGrp = state.groups.find((g) => String(g.id) === String(curFilter));
    chips.innerHTML =
      `<button class="group-tab ${!curFilter ? 'active' : ''}" onclick="window.selectGroupChip('')"><span class="grp-dot" style="background:#3b82f6"></span><span>Tất cả nhóm</span><span class="grp-cnt">${totalAll || state.profiles.length}</span></button>` +
      state.groups
        .map(
          (g) =>
            `<button class="group-tab ${String(curFilter) === String(g.id) ? 'active' : ''}" onclick="window.selectGroupChip('${g.id}')"><span class="grp-dot" style="background:${esc(g.color || '#3b82f6')}"></span><span>${esc(g.name)}</span><span class="grp-cnt">${g.profile_count}</span></button>`,
        )
        .join('');
    if (crudBox) {
      crudBox.innerHTML =
        `<button class="chip-action" onclick="window.openGroupModal(null)" title="Tạo nhóm mới">+ Thêm</button>` +
        (activeGrp
          ? `<button class="chip-action" onclick="window.openGroupModal(${activeGrp.id})" title="Sửa tên/màu nhóm đang chọn">Sửa</button>` +
            `<button class="chip-action danger" onclick="window.delGroupConfirm(${activeGrp.id}, '${esc(activeGrp.name)}')" title="Xóa nhóm đang chọn">Xóa</button>`
          : '');
    }
  }

  const grpOpts = `<option value="">-- Không chọn nhóm --</option>` +
    state.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
  $('pmGroup').innerHTML = grpOpts;
  if ($('bmGroupId')) $('bmGroupId').innerHTML = grpOpts;
  if ($('bulkMoveGroupSelect')) {
    $('bulkMoveGroupSelect').innerHTML = `<option value="">Chuyển sang nhóm...</option>` +
      state.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
  }

  $('pmProxy').innerHTML = `<option value="">Direct (Mạng trực tiếp)</option>` +
    state.proxies.map((p) => `<option value="${p.id}">[${p.protocol.toUpperCase()}] ${esc(p.name)} (${esc(p.host)}:${p.port})</option>`).join('');
}

function renderGroups() {
  $('groupsGrid').innerHTML = state.groups
    .map(
      (g) => `<div class="group-card">
        <div class="row-actions between">
          <span class="tag-pill" style="background:${esc(g.color)}24;color:${esc(g.color)};border-color:${esc(g.color)}44">${esc(g.name)}</span>
          <strong class="mono">${g.profile_count} profile</strong>
        </div>
        <div class="hint">${esc(g.description || 'Chưa có mô tả')}</div>
        <div class="row-actions" style="margin-top:4px">
          <button class="btn btn-sm btn-secondary" onclick="window.filterByGroup(${g.id})">Xem Profile</button>
          <button class="btn btn-sm btn-secondary" onclick="window.openGroupModal(${g.id})">Sửa nhóm</button>
          <button class="btn btn-sm btn-danger-outline" onclick="window.delGroupConfirm(${g.id}, '${esc(g.name)}')">Xóa nhóm</button>
        </div>
      </div>`,
    )
    .join('');
}

function renderProxies() {
  const tbody = $('proxiesTbody');
  if (state.proxies.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748b">Chưa có proxy nào trong kho.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.proxies
    .map(
      (p) => `<tr>
        <td class="mono">#${p.id}</td>
        <td><strong>${esc(p.name)}</strong></td>
        <td class="mono">${esc(p.protocol.toUpperCase())}://${esc(p.host)}:${p.port}${p.username ? ` (${esc(p.username)})` : ''}</td>
        <td><span class="tag-pill st-${esc(p.status)}">${p.status === 'alive' ? '● Sống' : p.status === 'dead' ? '● Chết' : 'Chưa check'}</span></td>
        <td class="mono">${p.last_ip ? `${esc(p.last_ip)} • ${esc(p.country)}` : '—'}</td>
        <td class="mono">${p.latency_ms ? `${p.latency_ms}ms` : '—'}</td>
        <td>
          <div class="td-actions">
            <button class="btn btn-sm btn-secondary" onclick="window.checkPrx(${p.id})">Check sống</button>
            ${p.change_ip_url ? `<button class="btn btn-sm btn-secondary" onclick="window.rotatePrx(${p.id})">Xoay IP</button>` : ''}
            <button class="btn btn-sm btn-danger-outline" onclick="window.delPrx(${p.id})">Xóa</button>
          </div>
        </td>
      </tr>`,
    )
    .join('');
}

function renderWorkflows() {
  const list = $('workflowList');
  list.innerHTML = state.workflows
    .map(
      (w) => `<div class="wf-item ${w.id === state.activeWorkflowId ? 'active' : ''}" onclick="window.selectWorkflow(${w.id})">
        <div class="wf-item-name">${esc(w.name)}</div>
        <div class="wf-item-meta">${w.mode === 'steps' ? 'Visual Steps' : 'JS Code'} • ${esc(w.category)}</div>
      </div>`,
    )
    .join('');

  $('schWorkflow').innerHTML = state.workflows.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('');
  if (!state.activeWorkflowId && state.workflows.length > 0) {
    window.selectWorkflow(state.workflows[0].id);
  }
}

function renderSchedules() {
  const tbody = $('schedulesTbody');
  if (state.schedules.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748b">Chưa có lịch chạy tự động nào.</td></tr>`;
    return;
  }
  tbody.innerHTML = state.schedules
    .map((s) => {
      let ids = [];
      try { ids = JSON.parse(s.profile_ids_json || '[]'); } catch {}
      return `<tr>
        <td><strong>${esc(s.name)}</strong></td>
        <td>${esc(s.workflow_name)}</td>
        <td class="mono">${ids.length} profile (${s.threads} luồng)</td>
        <td>Mỗi ${s.interval_minutes} phút</td>
        <td class="mono">${s.next_run_at ? new Date(s.next_run_at).toLocaleString('vi-VN') : '—'}</td>
        <td><span class="tag-pill ${s.enabled ? 'st-running' : 'st-stopped'}">${s.enabled ? 'Đang bật' : 'Tạm dừng'}</span></td>
        <td>
          <div class="td-actions">
            <button class="btn btn-sm btn-secondary" onclick="window.toggleSchedule(${s.id}, ${s.enabled ? 0 : 1})">${s.enabled ? 'Tắt' : 'Bật'}</button>
            <button class="btn btn-sm btn-danger-outline" onclick="window.delSchedule(${s.id})">Xóa</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');
}

async function loadRuns() {
  state.runs = await api('/api/workflows/runs');
  $('runsTbody').innerHTML = state.runs
    .slice(0, 20)
    .map(
      (r) => `<tr>
        <td class="mono">#${r.id}</td>
        <td>${esc(r.workflow_name)}</td>
        <td>${esc(r.profile_name)} (#${r.profile_id})</td>
        <td><span class="tag-pill ${r.status === 'success' ? 'st-alive' : r.status === 'failed' ? 'st-dead' : 'st-unknown'}">${esc(r.status)}</span></td>
        <td class="mono">${(r.duration_ms / 1000).toFixed(1)}s</td>
        <td class="mono">${new Date(r.started_at).toLocaleTimeString('vi-VN')}</td>
      </tr>`,
    )
    .join('');
}

// --- Profile Actions ---
window.openProf = async (id) => {
  try {
    toast(`Đang khởi chạy Chrome cho Profile #${id}...`);
    const res = await api(`/api/profiles/${id}/open`, { method: 'POST', body: '{}' });
    toast(`Đã mở Profile #${id} (CDP port ${res.cdpPort})`);
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};

window.closeProf = async (id) => {
  await api(`/api/profiles/${id}/close`, { method: 'POST', body: '{}' });
  toast(`Đã đóng Profile #${id} và lưu cookies`);
  await refreshAll();
};

window.cloneProf = async (id) => {
  await api(`/api/profiles/${id}/clone`, { method: 'POST', body: '{}' });
  toast('Đã nhân bản profile mới với vân tay độc lập');
  await refreshAll();
};

window.delProf = async (id) => {
  if (!confirm(`Xóa vĩnh viễn Profile #${id} và toàn bộ dữ liệu trình duyệt của nó?`)) return;
  await api(`/api/profiles/${id}`, { method: 'DELETE' });
  state.selectedProfileIds.delete(id);
  toast(`Đã xóa Profile #${id}`);
  await refreshAll();
};

async function previewFp(os) {
  const realOs = os === 'random' ? 'windows' : os;
  state.previewFp = await api('/api/profiles/fingerprint/preview', { method: 'POST', body: JSON.stringify({ os: realOs }) });
  renderFpPreview(state.previewFp);
}

function renderFpPreview(fp) {
  if (!fp) return;
  $('pmFpPreview').innerHTML = [
    `UA: ${esc(fp.userAgent)}`,
    `Screen: ${fp.screenWidth}×${fp.screenHeight} (DPR ${fp.deviceScaleFactor}) • CPU: ${fp.hardwareConcurrency} cores • RAM: ${fp.deviceMemory}GB`,
    `WebGL: ${esc(fp.webglVendor)} | ${esc(fp.webglRenderer)}`,
    `TZ/Locale: ${esc(fp.timezone)} / ${esc(fp.locale)} • Canvas/Audio/ClientRects: Seed #${fp.seed} • WebRTC: Protected`,
  ].join('<br/>');
}

function openProfileModal(batch = false, existing = null) {
  state.batchCreateMode = batch;
  $('pmId').value = existing ? existing.id : '';
  $('modalProfileTitle').textContent = existing ? `Chỉnh sửa Profile #${existing.id}` : batch ? 'Tạo hàng loạt Profile (Không giới hạn)' : 'Tạo Profile mới';
  $('pmCountWrap').style.display = batch ? 'block' : 'none';
  $('pmFpBox').style.display = batch ? 'none' : 'block';
  $('pmName').value = existing ? existing.name : batch ? 'Profile' : `Profile ${state.profiles.length + 1}`;
  $('pmOs').value = existing ? existing.os : 'windows';
  $('pmGroup').value = existing?.group_id || '';
  $('pmProxy').value = existing?.proxy_id || '';
  $('pmStartupUrl').value = existing?.startup_url || '';
  $('pmNotes').value = existing?.notes || '';
  $('profileModal').hidden = false;
  if (existing) {
    try { state.previewFp = JSON.parse(existing.fingerprint_json); } catch {}
    renderFpPreview(state.previewFp);
  } else if (!batch) {
    previewFp($('pmOs').value);
  }
}

window.editProf = (id) => {
  const p = state.profiles.find((x) => x.id === id);
  if (p) openProfileModal(false, p);
};

window.openCookies = async (id, name) => {
  $('cmProfileId').value = id;
  $('cmProfileName').textContent = name;
  const cookies = await api(`/api/profiles/${id}/cookies`);
  $('cmCookiesJson').value = JSON.stringify(cookies, null, 2);
  $('cookiesModal').hidden = false;
};

$('btnQuickNewProfile').onclick = () => openProfileModal(false);
$('btnBatchCreate').onclick = () => openProfileModal(true);
$('closeProfileModal').onclick = $('cancelProfileModal').onclick = () => { $('profileModal').hidden = true; };
$('closeCookiesModal').onclick = $('cancelCookiesModal').onclick = () => { $('cookiesModal').hidden = true; };
$('pmOs').onchange = () => { if (!state.batchCreateMode) previewFp($('pmOs').value); };
$('btnRandomFp').onclick = () => previewFp($('pmOs').value);

$('saveProfileModal').onclick = async () => {
  try {
    const id = $('pmId').value;
    const payload = {
      name: $('pmName').value.trim(),
      os: $('pmOs').value,
      group_id: $('pmGroup').value ? Number($('pmGroup').value) : null,
      proxy_id: $('pmProxy').value ? Number($('pmProxy').value) : null,
      startup_url: $('pmStartupUrl').value.trim(),
      notes: $('pmNotes').value.trim(),
    };
    if (state.batchCreateMode) {
      payload.count = Number($('pmCount').value || 10);
      payload.startNumber = state.profiles.length + 1;
      const res = await api('/api/profiles', { method: 'POST', body: JSON.stringify(payload) });
      toast(`Đã tạo hàng loạt ${res.count} profile với vân tay độc lập!`);
    } else if (id) {
      if (state.previewFp) payload.fingerprint = state.previewFp;
      await api(`/api/profiles/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      toast(`Đã cập nhật Profile #${id}`);
    } else {
      if (state.previewFp) payload.fingerprint = state.previewFp;
      await api('/api/profiles', { method: 'POST', body: JSON.stringify(payload) });
      toast('Đã tạo Profile mới thành công!');
    }
    $('profileModal').hidden = true;
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};

$('saveCookiesModal').onclick = async () => {
  try {
    const id = Number($('cmProfileId').value);
    const parsed = JSON.parse($('cmCookiesJson').value || '[]');
    if (!Array.isArray(parsed)) throw new Error('Cookies phải là mảng JSON [...]');
    await api(`/api/profiles/${id}/cookies`, { method: 'POST', body: JSON.stringify({ cookies: parsed }) });
    toast(`Đã lưu ${parsed.length} cookies cho Profile #${id}`);
    $('cookiesModal').hidden = true;
  } catch (err) {
    toast(err.message, true);
  }
};

$('checkAllProfiles').onchange = (e) => {
  const on = e.target.checked;
  state.selectedProfileIds.clear();
  if (on) getVisibleProfiles().forEach((p) => state.selectedProfileIds.add(p.id));
  renderProfiles();
};
$('profileSearch').oninput = () => loadProfiles();
$('profileGroupFilter').onchange = () => loadProfiles();

$('btnBatchOpen').onclick = async () => {
  const ids = Array.from(state.selectedProfileIds);
  if (ids.length === 0) return toast('Hãy tick chọn ít nhất 1 profile', true);
  toast(`Đang mở ${ids.length} profile...`);
  for (const id of ids) {
    await api(`/api/profiles/${id}/open`, { method: 'POST', body: '{}' }).catch(() => {});
  }
  await refreshAll();
};

$('btnBatchDelete').onclick = async () => {
  const ids = Array.from(state.selectedProfileIds);
  if (ids.length === 0) return toast('Chưa chọn profile nào', true);
  if (!confirm(`Xóa vĩnh viễn ${ids.length} profile đã chọn?`)) return;
  for (const id of ids) await api(`/api/profiles/${id}`, { method: 'DELETE' }).catch(() => {});
  state.selectedProfileIds.clear();
  toast(`Đã xóa ${ids.length} profile`);
  await refreshAll();
};

$('btnCloseAll').onclick = async () => {
  const res = await api('/api/profiles/close-all', { method: 'POST', body: '{}' });
  toast(`Đã đóng sạch ${res.closed} trình duyệt`);
  await refreshAll();
};

$('btnBackupOmni').onclick = async () => {
  const btn = $('btnBackupOmni');
  btn.disabled = true;
  btn.textContent = 'Đang đồng bộ...';
  try {
    toast('Đang đồng bộ an toàn từ Omnilogin (giữ nguyên nhóm & phiên hiện có)...');
    const rep = await api('/api/omni-link/sync', { method: 'POST', body: JSON.stringify({ forceCookies: false }) });
    toast(rep.summary || 'Đã đồng bộ Omni hoàn tất!', !rep.ok);
    await refreshAll();
  } catch (err) {
    toast('Lỗi đồng bộ Omnilogin: ' + err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Đồng bộ Omni';
  }
};

async function loadTelegramStatus() {
  try {
    const st = await api('/api/telegram/status');
    const pill = $('tgStatusPill');
    const navPill = $('navTgPill');
    if (st.running) {
      pill.textContent = `● Online (@${st.botUsername})`;
      pill.className = 'tag-pill st-running';
      navPill.textContent = 'ON';
    } else {
      pill.textContent = 'Đang tắt';
      pill.className = 'tag-pill st-stopped';
      navPill.textContent = 'OFF';
    }
    if (st.tokenMasked) $('tgToken').placeholder = `Đã lưu: ${st.tokenMasked} (nhập mới để đổi)`;
    if (!$('tgChatId').value && (st.savedChatId || st.defaultChatIdFromCodex)) {
      $('tgChatId').value = st.savedChatId || st.defaultChatIdFromCodex;
    }
    $('tgErrorBox').textContent = st.lastError || '';
    $('codexTestProfile').innerHTML = state.profiles
      .map((p) => `<option value="${p.id}">Profile ${esc(p.name)} (ID #${p.id})</option>`)
      .join('');
  } catch {}
}

$('btnStartTg').onclick = async () => {
  try {
    const res = await api('/api/telegram/start', {
      method: 'POST',
      body: JSON.stringify({ token: $('tgToken').value.trim(), chatId: $('tgChatId').value.trim() }),
    });
    toast(`Đã bật Telegram Bot @${res.botUsername}! Kiểm tra tin nhắn Telegram ngay.`);
    await loadTelegramStatus();
  } catch (err) {
    toast(err.message, true);
    await loadTelegramStatus();
  }
};

$('btnStopTg').onclick = async () => {
  await api('/api/telegram/stop', { method: 'POST', body: '{}' });
  toast('Đã tắt Telegram Bot DannyBrowser');
  await loadTelegramStatus();
};

window.runCodexQuick = async (scriptFile) => {
  const pid = Number($('codexTestProfile').value);
  if (!pid) return toast('Chưa có profile nào — bấm Backup 1:1 từ Omnilogin trước!', true);
  $('codexTestOut').textContent = `Đang chạy ${scriptFile} trên Profile #${pid} (DannyBrowser)...`;
  try {
    const res = await api('/api/codex/run', {
      method: 'POST',
      body: JSON.stringify({ scriptFile, profileId: pid, windowMode: 'normal', closeAfter: false }),
    });
    $('codexTestOut').textContent = JSON.stringify(res, null, 2).slice(0, 3000);
    toast(res.ok ? `Chạy ${scriptFile} thành công!` : `Lỗi: ${res.error}`, !res.ok);
  } catch (err) {
    $('codexTestOut').textContent = 'Lỗi: ' + err.message;
  }
};

// --- Proxies ---
$('btnImportProxies').onclick = async () => {
  const bulkText = $('bulkProxyInput').value.trim();
  if (!bulkText) return toast('Dán danh sách proxy trước khi nhập', true);
  const res = await api('/api/proxies', { method: 'POST', body: JSON.stringify({ bulkText }) });
  $('bulkProxyInput').value = '';
  toast(`Đã nhập ${res.count} proxy vào kho`);
  await refreshAll();
};

$('btnAddSingleProxy').onclick = async () => {
  try {
    await api('/api/proxies', {
      method: 'POST',
      body: JSON.stringify({
        name: $('prxName').value.trim(),
        protocol: $('prxProto').value,
        host: $('prxHost').value.trim(),
        port: Number($('prxPort').value),
        username: $('prxUser').value.trim(),
        password: $('prxPass').value.trim(),
        change_ip_url: $('prxRotateUrl').value.trim(),
      }),
    });
    toast('Đã thêm proxy mới');
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};

window.checkPrx = async (id) => {
  toast(`Đang kiểm tra Proxy #${id}...`);
  const res = await api(`/api/proxies/${id}/check`, { method: 'POST', body: '{}' });
  toast(res.alive ? `Proxy #${id} SỐNG (${res.ip} • ${res.latencyMs}ms)` : `Proxy #${id} CHẾT: ${res.error || ''}`, !res.alive);
  await refreshAll();
};

$('btnCheckAllProxies').onclick = async () => {
  toast(`Đang kiểm tra ${state.proxies.length} proxy...`);
  await Promise.all(state.proxies.map((p) => api(`/api/proxies/${p.id}/check`, { method: 'POST', body: '{}' }).catch(() => {})));
  toast('Đã kiểm tra xong toàn bộ kho Proxy');
  await refreshAll();
};

window.rotatePrx = async (id) => {
  const res = await api(`/api/proxies/${id}/rotate`, { method: 'POST', body: '{}' });
  toast(res.ok ? `Đã xoay IP Proxy #${id}` : `Lỗi xoay IP: ${res.message}`, !res.ok);
};
window.delPrx = async (id) => {
  await api(`/api/proxies/${id}`, { method: 'DELETE' });
  await refreshAll();
};

// --- Groups ---
$('btnCreateGroup').onclick = async () => {
  try {
    await api('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ name: $('grpName').value, color: $('grpColor').value, description: $('grpDesc').value }),
    });
    $('grpName').value = '';
    $('grpDesc').value = '';
    toast('Đã tạo nhóm mới');
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};
window.filterByGroup = (id) => {
  $('profileGroupFilter').value = String(id);
  document.querySelector('.nav-item[data-tab="profiles"]').click();
  loadProfiles();
};
window.delGroup = async (id) => {
  if (!confirm('Xóa nhóm này? (Các profile trong nhóm vẫn được giữ nguyên)')) return;
  await api(`/api/groups/${id}`, { method: 'DELETE' });
  await refreshAll();
};

// --- AI Workflow Studio ---
window.selectWorkflow = (id) => {
  const wf = state.workflows.find((w) => w.id === id);
  if (!wf) return;
  state.activeWorkflowId = wf.id;
  $('wfName').value = wf.name;
  $('wfMode').value = wf.mode;
  $('wfCategory').value = wf.category;
  $('wfDesc').value = wf.description;
  $('wfCode').value = wf.mode === 'steps' ? wf.steps_json : wf.code;
  document.querySelectorAll('.wf-item').forEach((el) => el.classList.remove('active'));
  renderWorkflows();
};

$('btnNewWorkflow').onclick = () => {
  state.activeWorkflowId = null;
  $('wfName').value = 'Kịch bản mới';
  $('wfMode').value = 'code';
  $('wfCategory').value = 'Automation';
  $('wfDesc').value = '';
  $('wfCode').value = `log('Bắt đầu chạy trên ' + profile.name);\nawait page.goto('https://example.com', { waitUntil: 'domcontentloaded' });\nawait sleep(2000);\nreturn { ok: true, title: await page.title() };`;
  renderWorkflows();
};

$('btnSaveWorkflow').onclick = async () => {
  try {
    const mode = $('wfMode').value;
    const payload = {
      name: $('wfName').value.trim(),
      description: $('wfDesc').value.trim(),
      mode,
      category: $('wfCategory').value.trim() || 'General',
      code: mode === 'code' ? $('wfCode').value : '',
      steps_json: mode === 'steps' ? $('wfCode').value : '[]',
    };
    if (state.activeWorkflowId) {
      await api(`/api/workflows/${state.activeWorkflowId}`, { method: 'PUT', body: JSON.stringify(payload) });
      toast('Đã lưu cập nhật kịch bản');
    } else {
      const created = await api('/api/workflows', { method: 'POST', body: JSON.stringify(payload) });
      state.activeWorkflowId = created.id;
      toast('Đã tạo kịch bản mới');
    }
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};

$('btnDeleteWorkflow').onclick = async () => {
  if (!state.activeWorkflowId) return;
  if (!confirm('Xóa kịch bản này?')) return;
  await api(`/api/workflows/${state.activeWorkflowId}`, { method: 'DELETE' });
  state.activeWorkflowId = null;
  toast('Đã xóa kịch bản');
  await refreshAll();
};

$('btnAiGenerate').onclick = async () => {
  const prompt = $('aiWfPrompt').value.trim();
  const mode = $('aiWfMode').value;
  if (!prompt) return toast('Hãy nhập mô tả kịch bản cần AI viết', true);
  const btn = $('btnAiGenerate');
  btn.disabled = true;
  btn.textContent = 'Đang tạo bằng AI...';
  try {
    const gen = await api('/api/workflows/ai-generate', { method: 'POST', body: JSON.stringify({ prompt, mode }) });
    state.activeWorkflowId = null;
    $('wfName').value = gen.name;
    $('wfDesc').value = gen.description;
    $('wfMode').value = gen.mode;
    $('wfCode').value = gen.mode === 'steps' ? gen.steps_json : gen.code;
    toast('AI đã sinh kịch bản xong — bấm "Lưu kịch bản" để dùng ngay!');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Tạo bằng AI';
  }
};

$('btnRunWorkflowBatch').onclick = async () => {
  if (!state.activeWorkflowId) return toast('Hãy lưu hoặc chọn 1 kịch bản trước khi chạy', true);
  const target = $('wfRunTarget').value;
  const profileIds = target === 'all' ? state.profiles.map((p) => p.id) : Array.from(state.selectedProfileIds);
  if (profileIds.length === 0) return toast('Hãy tick chọn profile ở Tab Quản lý Profile (hoặc chọn Toàn bộ Profile)', true);
  try {
    await api('/api/workflows/run-batch', {
      method: 'POST',
      body: JSON.stringify({
        workflowId: state.activeWorkflowId,
        profileIds,
        threads: Number($('wfThreads').value || 3),
        windowMode: $('wfWindowMode').value,
        closeAfter: true,
      }),
    });
    toast(`Đã bắt đầu chạy trên ${profileIds.length} profile!`);
  } catch (err) {
    toast(err.message, true);
  }
};

$('btnStopWorkflowBatch').onclick = async () => {
  await api('/api/workflows/stop-batch', { method: 'POST', body: '{}' });
  toast('Đã gửi lệnh dừng toàn bộ luồng');
};

$('btnClearConsole').onclick = () => { $('liveConsole').textContent = ''; };

// --- Schedules ---
$('btnCreateSchedule').onclick = async () => {
  try {
    const rawIds = $('schProfileIds').value
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    const profile_ids = rawIds.length > 0 ? rawIds : state.profiles.map((p) => p.id);
    await api('/api/schedules', {
      method: 'POST',
      body: JSON.stringify({
        name: $('schName').value.trim(),
        workflow_id: Number($('schWorkflow').value),
        interval_minutes: Number($('schInterval').value || 60),
        threads: Number($('schThreads').value || 3),
        profile_ids,
      }),
    });
    $('schName').value = '';
    toast('Đã tạo lịch chạy tự động');
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
};
window.toggleSchedule = async (id, enabled) => {
  await api(`/api/schedules/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
  await refreshAll();
};
window.delSchedule = async (id) => {
  await api(`/api/schedules/${id}`, { method: 'DELETE' });
  await refreshAll();
};

// --- MCP Info & Test ---
async function loadMcpInfo() {
  const info = await api('/api/mcp/info');
  const snippet = {
    mcpServers: {
      'danny-browser': {
        serverUrl: info.endpoint,
      },
    },
  };
  $('mcpSnippet').textContent = JSON.stringify(snippet, null, 2);
  $('mcpToolsGrid').innerHTML = info.tools
    .map((t) => `<div class="tool-card"><div class="tool-name">${esc(t.name)}</div><div class="tool-desc">${esc(t.description)}</div></div>`)
    .join('');
}

$('btnCopyMcpConfig').onclick = () => {
  navigator.clipboard.writeText($('mcpSnippet').textContent);
  toast('Đã sao chép cấu hình MCP JSON');
};

$('btnTestMcp').onclick = async () => {
  try {
    const res = await fetch('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'browser_overview', arguments: {} } }),
    });
    const data = await res.json();
    $('mcpTestOut').textContent = data?.result?.content?.[0]?.text || JSON.stringify(data, null, 2);
    toast('MCP Server phản hồi HTTP 200 OK!');
  } catch (err) {
    $('mcpTestOut').textContent = 'Lỗi: ' + err.message;
  }
};

// --- Settings ---
async function loadSettings() {
  const s = await api('/api/settings');
  $('setChromePath').value = s.chrome_path || '';
  $('setWindowMode').value = s.window_mode || 'tile';
  $('setStartupUrl').value = s.default_startup_url || '';
  $('setDeepseekKey').value = '';
  $('setDeepseekKey').placeholder = s.deepseek_api_key_masked
    ? `Đã lưu: ${s.deepseek_api_key_masked} (nhập mới để thay)`
    : 'sk-... (tự dùng key từ C:\\Codex\\.env nếu để trống)';
}

$('btnSaveSettings').onclick = async () => {
  const payload = {
    chrome_path: $('setChromePath').value.trim(),
    window_mode: $('setWindowMode').value,
    default_startup_url: $('setStartupUrl').value.trim(),
  };
  if ($('setDeepseekKey').value.trim()) {
    payload.deepseek_api_key = $('setDeepseekKey').value.trim();
  }
  await api('/api/settings', { method: 'POST', body: JSON.stringify(payload) });
  toast('Đã lưu cài đặt hệ thống');
  await loadSettings();
};

// --- Live SSE Log Stream ---
function connectSse() {
  const es = new EventSource('/api/events');
  es.addEventListener('log', (e) => {
    try {
      const evt = JSON.parse(e.data);
      const box = $('liveConsole');
      box.textContent += (box.textContent ? '\n' : '') + evt.line;
      box.scrollTop = box.scrollHeight;
    } catch {}
  });
  es.addEventListener('batch', (e) => {
    try {
      const b = JSON.parse(e.data);
      const pill = $('batchProgressPill');
      const pBanner = $('profileBatchBanner');
      const pText = $('profileBatchText');
      if (b.active) {
        if (pill) {
          pill.textContent = `Đang chạy: ${b.completed}/${b.total} (${b.succeeded} OK, ${b.failed} lỗi)`;
          pill.className = 'tag-pill st-running';
        }
        if (pBanner && pText) {
          pBanner.hidden = false;
          pText.textContent = `⚡ ${b.workflowName}: xong ${b.completed}/${b.total} (${b.succeeded} thành công • ${b.failed} cần xử lý tay)`;
        }
      } else if (b.total > 0) {
        if (pill) {
          pill.textContent = `Xong: ${b.succeeded}/${b.total} thành công`;
          pill.className = 'tag-pill st-stopped';
        }
        if (pBanner) pBanner.hidden = true;
        toast(`Hoàn tất ${b.workflowName}: ${b.succeeded}/${b.total} thành công • ${b.failed} lỗi`);
        refreshAll();
        loadRuns();
      }
    } catch {}
  });
  es.addEventListener('cookie-health', (e) => {
    try {
      const evt = JSON.parse(e.data);
      const target = state.profiles.find((p) => p.id === evt.profileId);
      if (target) {
        target.login_status = evt.status;
        if (evt.errorNote !== undefined) target.login_error_note = evt.errorNote;
        target.login_checked_at = evt.checkedAt;
        if (evt.email) target.account_email = evt.email;
        renderProfiles();
      }
    } catch {}
  });
  es.addEventListener('cookie-batch', (e) => {
    try {
      const st = JSON.parse(e.data);
      const btn = $('btnCheckAllCookiesLive');
      if (btn && st.running) {
        btn.disabled = true;
        btn.textContent = `Check Live (${st.completed}/${st.total})...`;
      } else if (btn && !st.running) {
        btn.disabled = false;
        btn.textContent = 'Check Live Cookies';
      }
    } catch {}
  });
}

// --- Theme Toggle (Dark Studio default + Light mode) ---
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('db_theme', theme);
  const btn = $('btnToggleTheme');
  if (btn) btn.textContent = theme === 'dark' ? 'Kính Sáng' : 'Kính Tối';
}
applyTheme(localStorage.getItem('db_theme') || 'dark');
if ($('btnToggleTheme')) {
  $('btnToggleTheme').onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  };
}

// --- Live Monitor, Extensions, 2FA TOTP, Kernels & Omni Live-Link ---
let monitorTimer = null;
let totpTimer = null;

let zoomedMonitorProfileId = null;
let monitorShotsPaused = false;
if ($('btnToggleMonitorShots')) {
  $('btnToggleMonitorShots').onclick = () => {
    monitorShotsPaused = !monitorShotsPaused;
    $('btnToggleMonitorShots').textContent = monitorShotsPaused ? 'Bật lại ảnh trực tiếp' : 'Tạm dừng ảnh';
    $('btnToggleMonitorShots').classList.toggle('btn-primary', monitorShotsPaused);
    $('btnToggleMonitorShots').classList.toggle('btn-secondary', !monitorShotsPaused);
    loadMonitor();
  };
}
window.openScreenZoom = (pid, name, shot, url) => {
  zoomedMonitorProfileId = pid;
  if ($('zoomScreenTitle')) $('zoomScreenTitle').textContent = `Trực tiếp: Profile ${name} (#${pid})`;
  if ($('zoomScreenImg') && shot) $('zoomScreenImg').src = shot;
  if ($('zoomScreenUrl')) $('zoomScreenUrl').textContent = url || '';
  if ($('screenZoomModal')) $('screenZoomModal').hidden = false;
};
if ($('closeScreenZoomModal')) {
  $('closeScreenZoomModal').onclick = () => {
    zoomedMonitorProfileId = null;
    $('screenZoomModal').hidden = true;
  };
}
if ($('btnZoomCloseProf')) {
  $('btnZoomCloseProf').onclick = async () => {
    if (!zoomedMonitorProfileId) return;
    const pid = zoomedMonitorProfileId;
    zoomedMonitorProfileId = null;
    $('screenZoomModal').hidden = true;
    await window.closeProf(pid);
    await loadMonitor();
  };
}
if ($('selMonitorCols')) {
  $('selMonitorCols').onchange = () => {
    const grid = $('liveScreensGrid');
    if (!grid) return;
    grid.classList.remove('cols-1', 'cols-3');
    if ($('selMonitorCols').value === '3') grid.classList.add('cols-3');
    else if ($('selMonitorCols').value === '1') grid.classList.add('cols-1');
  };
}

async function loadMonitor() {
  if (document.hidden) return;
  try {
    const d = await api(`/api/monitor/live?shots=${monitorShotsPaused ? '0' : '1'}`);
    if ($('monRunningCount')) $('monRunningCount').textContent = d.runningCount;
    if ($('navCountRunning')) $('navCountRunning').textContent = d.runningCount;
    if ($('monPumpState')) {
      $('monPumpState').textContent = d.telegram?.pumpActive
        ? `${d.telegram.pumpLabel} • Vòng ${d.telegram.round} (${d.telegram.completed}/${d.telegram.total})`
        : 'Đang rảnh';
    }
    if ($('monDermaPages')) $('monDermaPages').textContent = d.traffic?.totals?.dermaPages || 0;
    if ($('monDermaHits')) $('monDermaHits').textContent = `${d.traffic?.totals?.dermaSerpHits || 0} trúng SERP Google`;
    if ($('monPharmaPages')) $('monPharmaPages').textContent = d.traffic?.totals?.pharmaPages || 0;
    if ($('monPharmaHits')) $('monPharmaHits').textContent = `${d.traffic?.totals?.pharmaSerpHits || 0} trúng SERP Google`;
    if ($('monProfilesReported')) $('monProfilesReported').textContent = d.traffic?.totals?.profilesReported || 0;

    const grid = $('liveScreensGrid');
    if (grid) {
      if (!d.screens || d.screens.length === 0) {
        grid.innerHTML = '<div class="hint">Chưa có profile nào đang mở. Bấm Mở ở tab Profile hoặc chạy bơm từ Telegram để theo dõi trực tiếp tại đây.</div>';
      } else {
        grid.innerHTML = d.screens
          .map(
            (s) => `<div class="screen-card">
              <div class="screen-head">
                <strong>Profile ${esc(s.profileName)} (#${s.profileId})</strong>
                <div class="row-actions">
                  <button class="btn btn-sm btn-secondary" onclick="window.openScreenZoom(${s.profileId}, '${esc(s.profileName).replace(/'/g, '&#39;')}', ${JSON.stringify(s.screenshot || '').replace(/"/g, '&quot;')}, ${JSON.stringify(s.url || '').replace(/"/g, '&quot;')})">Phóng to</button>
                  <button class="btn btn-sm btn-danger" onclick="window.closeProf(${s.profileId})">Đóng</button>
                </div>
              </div>
              ${s.screenshot ? `<img class="screen-img" src="${s.screenshot}" alt="Profile ${esc(s.profileName)}" onclick="window.openScreenZoom(${s.profileId}, '${esc(s.profileName).replace(/'/g, '&#39;')}', this.src, ${JSON.stringify(s.url || '').replace(/"/g, '&quot;')})" />` : `<div class="screen-img" style="display:grid;place-items:center;color:#64748b">Đang tải khung hình...</div>`}
              <div class="screen-foot" title="${esc(s.url)}">${esc(s.title || s.url)}</div>
            </div>`,
          )
          .join('');
        // Live-update Fullscreen Lightbox if Danny currently has a profile zoomed open!
        if (zoomedMonitorProfileId && $('screenZoomModal') && !$('screenZoomModal').hidden) {
          const cur = d.screens.find((x) => x.profileId === zoomedMonitorProfileId);
          if (cur) {
            if (cur.screenshot && $('zoomScreenImg')) $('zoomScreenImg').src = cur.screenshot;
            if ($('zoomScreenUrl')) $('zoomScreenUrl').textContent = cur.url || '';
          }
        }
      }
    }

    const tbody = $('monTrafficTbody');
    if (tbody) {
      const rows = d.traffic?.rows || [];
      tbody.innerHTML =
        rows.length === 0
          ? '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--muted)">Chưa có dữ liệu phiên bơm nào.</td></tr>'
          : rows
              .map(
                (r) => `<tr>
                  <td class="mono"><strong>#${r.profileId}</strong></td>
                  <td class="mono">${esc(r.dermaChannel)} • #${r.dermaRank || '—'} • ${r.dermaPages}tr</td>
                  <td>${esc(r.dermaKeyword)}</td>
                  <td class="mono">${esc(r.pharmaChannel)} • #${r.pharmaRank || '—'} • ${r.pharmaPages}tr</td>
                  <td>${esc(r.pharmaKeyword)}</td>
                  <td class="mono">${new Date(r.updatedAt).toLocaleString('vi-VN')}</td>
                </tr>`,
              )
              .join('');
    }
  } catch {}
}
if ($('btnRefreshMonitor')) $('btnRefreshMonitor').onclick = () => loadMonitor();

async function loadExtensions() {
  try {
    const items = await api('/api/extensions');
    if ($('navCountExtensions')) $('navCountExtensions').textContent = items.length;
    const tbody = $('extensionsTbody');
    if (!tbody) return;
    tbody.innerHTML =
      items.length === 0
        ? '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--muted)">Chưa cài Extension nào.</td></tr>'
        : items
            .map(
              (e) => `<tr>
                <td><strong>${esc(e.name)}</strong><div class="sub-meta">${esc(e.description || '')}</div></td>
                <td class="mono">${esc(e.version)}</td>
                <td class="mono">${esc(e.path)}</td>
                <td>${e.scope === 'all' ? 'Toàn bộ Profile' : `Riêng (${esc(e.profile_ids_json)})`}</td>
                <td><span class="tag-pill ${e.enabled ? 'st-running' : 'st-stopped'}">${e.enabled ? 'Đang bật' : 'Đã tắt'}</span></td>
                <td>
                  <div class="td-actions">
                    <button class="btn btn-sm btn-secondary" onclick="window.toggleExt(${e.id}, ${e.enabled ? 0 : 1})">${e.enabled ? 'Tắt' : 'Bật'}</button>
                    <button class="btn btn-sm btn-danger-outline" onclick="window.delExt(${e.id})">Xóa</button>
                  </div>
                </td>
              </tr>`,
            )
            .join('');
  } catch {}
}
if ($('btnAddExtension')) {
  $('btnAddExtension').onclick = async () => {
    try {
      const ids = ($('extProfileIds').value || '')
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      await api('/api/extensions', {
        method: 'POST',
        body: JSON.stringify({
          path: $('extPath').value.trim(),
          name: $('extName').value.trim(),
          scope: $('extScope').value,
          profile_ids: ids,
        }),
      });
      $('extPath').value = '';
      $('extName').value = '';
      toast('Đã cài đặt Extension thành công');
      await loadExtensions();
    } catch (err) {
      toast(err.message, true);
    }
  };
}
window.toggleExt = async (id, enabled) => {
  await api(`/api/extensions/${id}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
  await loadExtensions();
};
window.delExt = async (id) => {
  await api(`/api/extensions/${id}`, { method: 'DELETE' });
  await loadExtensions();
};

async function loadTotp() {
  try {
    const items = await api('/api/totp');
    if ($('navCountTotp')) $('navCountTotp').textContent = items.length;
    const grid = $('totpGrid');
    if (!grid) return;
    if (items.length === 0) {
      grid.innerHTML = '<div class="hint">Chưa có khóa 2FA nào. Thêm Base32 secret ở trên để tự sinh mã 6 số realtime.</div>';
      return;
    }
    grid.innerHTML = items
      .map((t) => {
        const rem = t.otp?.remainingSeconds || 0;
        const pct = Math.max(0, Math.min(100, Math.round((rem / 30) * 100)));
        const code = t.otp?.code || '------';
        const formatted = code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
        return `<div class="totp-card">
          <div class="row-actions between">
            <strong>${esc(t.label)}</strong>
            ${t.profile_id ? `<span class="tag-pill st-stopped">#${t.profile_id}</span>` : ''}
          </div>
          <div class="sub-meta">${esc(t.account || '2FA TOTP')}</div>
          <div class="totp-code" title="Bấm để sao chép mã 2FA" onclick="navigator.clipboard.writeText('${code}');toast('Đã copy mã 2FA: ${code}')">${formatted}</div>
          <div class="totp-bar-wrap"><div class="totp-bar" style="width:${pct}%"></div></div>
          <div class="row-actions between">
            <span class="sub-meta">Đổi mã sau ${rem}s</span>
            <button class="btn btn-sm btn-danger-outline" onclick="window.delTotp(${t.id})">Xóa</button>
          </div>
        </div>`;
      })
      .join('');
  } catch {}
}
if ($('btnAddTotp')) {
  $('btnAddTotp').onclick = async () => {
    try {
      await api('/api/totp', {
        method: 'POST',
        body: JSON.stringify({
          label: $('totpLabel').value.trim(),
          account: $('totpAccount').value.trim(),
          secret: $('totpSecret').value.trim(),
          profile_id: $('totpProfileId').value ? Number($('totpProfileId').value) : null,
        }),
      });
      $('totpLabel').value = '';
      $('totpAccount').value = '';
      $('totpSecret').value = '';
      $('totpProfileId').value = '';
      toast('Đã thêm khóa 2FA TOTP');
      await loadTotp();
    } catch (err) {
      toast(err.message, true);
    }
  };
}
window.delTotp = async (id) => {
  await api(`/api/totp/${id}`, { method: 'DELETE' });
  await loadTotp();
};

async function loadKernelsAndOmni(checkOnline = false) {
  try {
    const [k, o] = await Promise.all([
      api(`/api/kernels${checkOnline ? '?checkOnline=1' : ''}`),
      api('/api/omni-link/status'),
    ]);
    if ($('kernelActiveBadge')) $('kernelActiveBadge').textContent = `Chromium ${k.activeMajor} (${k.activeVersion})`;
    const hasUpdate = Boolean(k.latestOnlineStable && k.latestOnlineStable.updateAvailable);
    if ($('navKernelPill')) {
      $('navKernelPill').textContent = hasUpdate ? `${k.activeMajor}→${k.latestOnlineStable.major}` : String(k.activeMajor);
      $('navKernelPill').style.background = hasUpdate ? 'var(--accent, #2563eb)' : '';
      $('navKernelPill').style.color = hasUpdate ? '#fff' : '';
    }
    if ($('kernelActivePath')) $('kernelActivePath').textContent = k.activePath;
    if ($('kernelOnlineLatest')) {
      $('kernelOnlineLatest').textContent = k.latestOnlineStable
        ? `${k.latestOnlineStable.version} (${k.latestOnlineStable.source})${hasUpdate ? ' — CÓ BẢN MỚI' : ' — Đang mới nhất'}`
        : 'Bấm "Kiểm tra bản mới Online" để quét';
    }
    if ($('btnInstallLatestKernel')) {
      $('btnInstallLatestKernel').textContent = hasUpdate
        ? `Tải & Cài bản mới (${k.latestOnlineStable.version})`
        : `Tải & Cài Chromium mới nhất`;
      $('btnInstallLatestKernel').classList.toggle('btn-success', hasUpdate);
      $('btnInstallLatestKernel').classList.toggle('btn-primary', !hasUpdate);
    }
    const tbody = $('kernelsTbody');
    if (tbody) {
      tbody.innerHTML = (k.kernels || [])
        .map(
          (item) => `<tr>
            <td><strong>${esc(item.label)}</strong></td>
            <td class="mono">${esc(item.version)}</td>
            <td>${item.installedInApp ? '<span class="tag-pill st-running">Trong App</span>' : '<span class="tag-pill st-unknown">Kho máy</span>'}</td>
            <td class="mono">${esc(item.exePath)}</td>
            <td style="text-align:right">
              ${item.active ? '<span class="tag-pill st-running">Đang sử dụng</span>' : `<button class="btn btn-sm btn-primary" onclick="window.activateKernel(${JSON.stringify(item.exePath).replace(/"/g, '&quot;')})">Chuyển sang nhân này</button>`}
            </td>
          </tr>`,
        )
        .join('');
    }

    if ($('omniLinkStatePill')) {
      $('omniLinkStatePill').textContent = o.omniApiOnline ? 'Omni API Online (35353)' : `Thư mục gốc (${o.omniLocalFoldersCount} profiles)`;
      $('omniLinkStatePill').className = `tag-pill ${o.omniApiOnline ? 'st-running' : 'st-unknown'}`;
    }
    if ($('omniLinkSummary')) {
      $('omniLinkSummary').textContent = `${o.lastSummary}${o.lastSyncAt ? ` • Lần cuối: ${new Date(o.lastSyncAt).toLocaleString('vi-VN')}` : ''}`;
    }
    if ($('chkOmniAutoSync')) $('chkOmniAutoSync').checked = Boolean(o.autoSyncEnabled);
    if ($('selOmniInterval')) $('selOmniInterval').value = String(o.intervalMinutes || 15);
  } catch {}
}

window.activateKernel = async (exePath) => {
  try {
    toast('Đang chuyển đổi nhân trình duyệt & đồng bộ vân tay...');
    const r = await api('/api/kernels/activate', { method: 'POST', body: JSON.stringify({ exePath }) });
    toast(`Đã kích hoạt Chromium ${r.version} & đồng bộ ${r.profilesSynced} profile`);
    await loadKernelsAndOmni(false);
    await loadSettings();
  } catch (err) {
    toast(err.message, true);
  }
};
if ($('btnCheckKernelOnline')) {
  $('btnCheckKernelOnline').onclick = async () => {
    const btn = $('btnCheckKernelOnline');
    btn.disabled = true;
    try {
      toast('Đang quét bản cập nhật Chromium mới nhất Online...');
      const k = await api('/api/kernels?checkOnline=1');
      await loadKernelsAndOmni(false);
      if (k.latestOnlineStable?.updateAvailable) {
        toast(`Có bản mới: Chromium ${k.latestOnlineStable.version} — bấm "Tải & Cài bản mới" để nâng cấp & dùng ngay!`);
      } else {
        toast(`Đang dùng bản mới nhất: Chromium ${k.activeVersion}`);
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  };
}
if ($('btnInstallLatestKernel')) {
  $('btnInstallLatestKernel').onclick = async () => {
    const btn = $('btnInstallLatestKernel');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang tải & cài đặt...';
    try {
      toast('Đang tải & cài đặt Chromium mới nhất (1-2 phút, tự động kích hoạt sau khi xong)...');
      const r = await api('/api/kernels/install-latest', { method: 'POST', body: '{}' });
      if (r.alreadyLatest) {
        toast(`Đang dùng bản mới nhất Chromium ${r.version} (${r.profilesSynced} profile đã đồng bộ)`);
      } else {
        toast(`Đã nâng cấp Chromium ${r.previousVersion} → ${r.version}, tự kích hoạt & đồng bộ ${r.profilesSynced} vân tay!`);
      }
      await loadKernelsAndOmni(false);
      await loadSettings();
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      if (btn.textContent === 'Đang tải & cài đặt...') btn.textContent = origText;
    }
  };
}
if ($('btnSyncAllFingerprints')) {
  $('btnSyncAllFingerprints').onclick = async () => {
    const r = await api('/api/kernels/sync-fingerprints', { method: 'POST', body: '{}' });
    toast(`Đã đồng bộ vân tay ${r.profilesSynced} profile khớp 100% nhân đang chạy`);
    await refreshAll();
  };
}
if ($('btnSaveOmniLink')) {
  $('btnSaveOmniLink').onclick = async () => {
    await api('/api/omni-link/config', {
      method: 'POST',
      body: JSON.stringify({
        autoSyncEnabled: $('chkOmniAutoSync').checked,
        intervalMinutes: Number($('selOmniInterval').value || 15),
      }),
    });
    toast('Đã lưu cấu hình Omni Live-Link');
    await loadKernelsAndOmni(false);
  };
}
if ($('btnOmniSyncNow')) {
  $('btnOmniSyncNow').onclick = async () => {
    toast('Đang đồng bộ tăng dần từ Omnilogin...');
    const r = await api('/api/omni-link/sync', { method: 'POST', body: JSON.stringify({ forceCookies: false }) });
    toast(r.summary, !r.ok);
    await loadKernelsAndOmni(false);
    await refreshAll();
  };
}
if ($('btnOmniSyncCookies')) {
  $('btnOmniSyncCookies').onclick = async () => {
    toast('Đang đồng bộ lại cookies an toàn từ Omnilogin...');
    const r = await api('/api/omni-link/sync', { method: 'POST', body: JSON.stringify({ forceCookies: true }) });
    toast(r.summary, !r.ok);
    await loadKernelsAndOmni(false);
    await refreshAll();
  };
}

// Hook tab-specific live refresh intervals cleanly
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    clearInterval(monitorTimer);
    clearInterval(totpTimer);
    if (tab === 'monitor') {
      loadMonitor();
      monitorTimer = setInterval(loadMonitor, 5000);
    } else if (tab === 'extensions') {
      loadExtensions();
    } else if (tab === 'totp') {
      loadTotp();
      totpTimer = setInterval(loadTotp, 1000);
    } else if (tab === 'kernels') {
      loadKernelsAndOmni(false);
    }
  });
});

// --- Sidebar Collapse + Row Popover Menu + Group/Login Filters + Bulk Mail Import ---
if ($('btnCollapseSidebar')) {
  const savedCol = localStorage.getItem('db_sidebar_collapsed') === '1' || window.innerWidth < 1040;
  if (savedCol) $('appShell').classList.add('sidebar-collapsed');
  $('btnCollapseSidebar').onclick = () => {
    const col = $('appShell').classList.toggle('sidebar-collapsed');
    localStorage.setItem('db_sidebar_collapsed', col ? '1' : '0');
  };
}

let openRowMenuProfileId = null;

function ensureGlobalRowMenu() {
  let el = document.getElementById('globalRowActionMenu');
  if (!el) {
    el = document.createElement('div');
    el.id = 'globalRowActionMenu';
    el.className = 'action-menu';
    el.hidden = true;
    el.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(el);
  }
  return el;
}

window.closeRowMenus = () => {
  openRowMenuProfileId = null;
  const el = document.getElementById('globalRowActionMenu');
  if (el) el.hidden = true;
};

window.markSingleStatus = async (id, status, label) => {
  window.closeRowMenus();
  try {
    await api('/api/profiles/bulk-login-status', {
      method: 'POST',
      body: JSON.stringify({ profileIds: [id], status }),
    });
    toast(`Profile #${id} → ${label}`);
    await loadProfiles();
  } catch (err) {
    toast(err.message, true);
  }
};

let assignProxyTargetIds = [];

window.openAssignProxyModal = (ids, titleLabel) => {
  window.closeRowMenus();
  assignProxyTargetIds = Array.isArray(ids) ? ids.map(Number).filter((n) => n > 0) : [];
  if (assignProxyTargetIds.length === 0) return toast('Chưa chọn profile nào để gán Proxy', true);
  if ($('assignProxyTitle')) {
    $('assignProxyTitle').textContent = titleLabel || `Gán Proxy (${assignProxyTargetIds.length} profile)`;
  }
  const sel = $('apProxyId');
  if (sel) {
    sel.innerHTML = (state.proxies || [])
      .map((p) => `<option value="${p.id}">[${String(p.protocol || 'http').toUpperCase()}] ${esc(p.name || p.host)} (${esc(p.host)}:${p.port}) ${p.status === 'alive' ? '● Live' : ''}</option>`)
      .join('') || '<option value="">-- Kho Proxy đang trống --</option>';
  }
  const modeSel = $('apMode');
  if (modeSel) {
    modeSel.value = assignProxyTargetIds.length === 1 ? 'specific' : 'round-robin';
    if ($('apSpecificWrap')) $('apSpecificWrap').hidden = modeSel.value !== 'specific';
  }
  if ($('assignProxyModal')) $('assignProxyModal').hidden = false;
};

if ($('apMode')) {
  $('apMode').onchange = () => {
    if ($('apSpecificWrap')) $('apSpecificWrap').hidden = $('apMode').value !== 'specific';
  };
}
if ($('closeAssignProxyModal')) {
  $('closeAssignProxyModal').onclick = $('cancelAssignProxyModal').onclick = () => {
    $('assignProxyModal').hidden = true;
  };
}
if ($('saveAssignProxyModal')) {
  $('saveAssignProxyModal').onclick = async () => {
    try {
      const mode = $('apMode').value;
      const proxyId = mode === 'specific' ? Number($('apProxyId').value || 0) || null : null;
      if (mode === 'specific' && !proxyId) return toast('Hãy chọn 1 Proxy cụ thể', true);
      const r = await api('/api/profiles/bulk-assign-proxy', {
        method: 'POST',
        body: JSON.stringify({ profileIds: assignProxyTargetIds, mode, proxyId }),
      });
      $('assignProxyModal').hidden = true;
      const modeText = mode === 'direct' ? 'Direct (Mạng máy)' : mode === 'round-robin' ? `chia đều ${r.proxyPoolCount || ''} Proxy sống` : 'Proxy đã chọn';
      toast(`Đã gán ${modeText} cho ${r.updated} profile`);
      await loadProfiles();
    } catch (err) {
      toast('Lỗi gán Proxy: ' + err.message, true);
    }
  };
}

if ($('btnBulkAssignProxy')) {
  $('btnBulkAssignProxy').onclick = () => {
    const visibleIds = getVisibleProfiles().map((p) => p.id);
    const ids = Array.from(state.selectedProfileIds).filter((id) => visibleIds.includes(id));
    window.openAssignProxyModal(ids, `Gán Proxy cho ${ids.length} profile đã chọn`);
  };
}

window.markBulkStatus = async (ids, status, label) => {
  window.closeRowMenus();
  if (!ids || ids.length === 0) return;
  try {
    await api('/api/profiles/bulk-login-status', {
      method: 'POST',
      body: JSON.stringify({ profileIds: ids, status }),
    });
    toast(`Đã chuyển ${ids.length} profile → ${label}`);
    await loadProfiles();
  } catch (err) {
    toast(err.message, true);
  }
};

function positionFloatingMenu(el, x, y) {
  el.hidden = false;
  const menuRect = el.getBoundingClientRect();
  const menuW = Math.max(218, menuRect.width || 218);
  const menuH = Math.max(260, menuRect.height || 300);
  const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, x));
  const top = y + menuH + 8 > window.innerHeight ? Math.max(8, y - menuH) : Math.max(8, y);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

window.openRowContextMenu = (ev, id) => {
  ev.preventDefault();
  ev.stopPropagation();
  const el = ensureGlobalRowMenu();
  const visibleIds = getVisibleProfiles().map((p) => p.id);
  const selectedVisible = Array.from(state.selectedProfileIds).filter((x) => visibleIds.includes(x));

  // If right-clicking inside a multi-selection, show full Bulk Context Menu!
  if (selectedVisible.length > 1 && state.selectedProfileIds.has(id)) {
    openRowMenuProfileId = -1;
    const idsJson = JSON.stringify(selectedVisible);
    el.innerHTML = `
      <div class="action-menu-head">Thao tác ${selectedVisible.length} profile đang chọn</div>
      <button type="button" onclick='window.openAssignProxyModal(${idsJson}, "Gán Proxy (${selectedVisible.length} profile)")'>🌐 Gán Proxy (${selectedVisible.length} profile)...</button>
      <button type="button" onclick="window.closeRowMenus();$('btnBatchAutoLogin')?.click()">⚡ Auto Login Gmail</button>
      <button type="button" onclick="window.closeRowMenus();$('btnBatchOpen')?.click()">▶ Mở trình duyệt đã chọn</button>
      <button type="button" onclick="window.closeRowMenus();$('btnCheckAllCookiesLive')?.click()">🔍 Check Live Cookies</button>
      <div class="action-menu-sep"></div>
      <button type="button" onclick='window.markBulkStatus(${idsJson}, "need_phone", "⚠ Cần SĐT")'>⚠ Gắn Cần SĐT</button>
      <button type="button" onclick='window.markBulkStatus(${idsJson}, "need_device", "📱 Duyệt thiết bị")'>📱 Gắn Duyệt thiết bị</button>
      <button type="button" onclick='window.markBulkStatus(${idsJson}, "dead_account", "✖ Lỗi / Chết")'>✖ Gắn Lỗi / Chết</button>
      <div class="action-menu-sep"></div>
      <button type="button" class="danger" onclick="window.closeRowMenus();$('btnBatchDelete')?.click()">🗑 Xóa ${selectedVisible.length} profile</button>
    `;
    positionFloatingMenu(el, ev.clientX, ev.clientY);
    return;
  }

  const p = state.profiles.find((x) => x.id === id);
  if (!p) return;
  openRowMenuProfileId = id;
  const safeName = esc(p.name).replace(/'/g, '&#39;');
  const isRun = p.status === 'running';
  el.innerHTML = `
    <div class="action-menu-head">#${p.id} • ${safeName}</div>
    ${
      isRun
        ? `<button type="button" onclick="window.closeRowMenus();window.closeProf(${p.id})">⏹ Đóng trình duyệt</button>`
        : `<button type="button" onclick="window.closeRowMenus();window.openProf(${p.id})">▶ Mở trình duyệt</button>`
    }
    <button type="button" onclick="window.openAssignProxyModal([${p.id}], 'Gán Proxy — #${p.id} ${safeName}')">🌐 Gán Proxy...</button>
    <button type="button" onclick="window.closeRowMenus();window.editProf(${p.id})">✏️ Sửa thông tin &amp; Vân tay</button>
    <button type="button" onclick="window.closeRowMenus();window.openCookies(${p.id}, '${safeName}')">🍪 Quản lý Cookies (${p.cookies_count || 0})</button>
    <button type="button" onclick="window.closeRowMenus();window.checkProfLogin(${p.id})">🔍 Kiểm tra login Gmail</button>
    <div class="action-menu-sep"></div>
    <button type="button" onclick="window.markSingleStatus(${p.id}, 'need_phone', '⚠ Cần SĐT')">⚠ Gắn Cần SĐT</button>
    <button type="button" onclick="window.markSingleStatus(${p.id}, 'need_device', '📱 Duyệt thiết bị')">📱 Gắn Duyệt thiết bị</button>
    <button type="button" onclick="window.markSingleStatus(${p.id}, 'dead_account', '✖ Lỗi / Chết')">✖ Gắn Lỗi / Chết</button>
    <div class="action-menu-sep"></div>
    <button type="button" onclick="window.closeRowMenus();window.cloneProf(${p.id})">📋 Nhân bản Profile</button>
    <button type="button" class="danger" onclick="window.closeRowMenus();window.delProf(${p.id})">🗑 Xóa Profile</button>
  `;
  positionFloatingMenu(el, ev.clientX, ev.clientY);
};

window.toggleRowMenu = (ev, id) => {
  window.openRowContextMenu(ev, id);
};
window.addEventListener('scroll', () => window.closeRowMenus(), true);
document.addEventListener('click', () => window.closeRowMenus());

window.selectGroupChip = (gid) => {
  $('profileGroupFilter').value = gid;
  renderGroupSelectors();
  loadProfiles();
};

document.querySelectorAll('#loginFilterChips .filter-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#loginFilterChips .filter-chip').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeLoginFilter = btn.dataset.login || '';
    renderProfiles();
  });
});

window.checkProfLogin = async (id) => {
  try {
    toast(`Đang check live cookie Profile #${id} (không mở trình duyệt)...`);
    const r = await api(`/api/cookies-health/check/${id}`, { method: 'POST', body: '{}' });
    toast(
      r.status === 'logged_in'
        ? `Profile #${id}: LIVE — Đã login (${r.email || r.profileName}) • ${r.latencyMs}ms`
        : `Profile #${id}: Hết hạn / Cần đăng nhập lại (${r.latencyMs}ms)`,
      r.status !== 'logged_in',
    );
    await loadProfiles();
  } catch (err) {
    toast(err.message, true);
  }
};

if ($('btnCheckAllCookiesLive')) {
  $('btnCheckAllCookiesLive').onclick = async () => {
    const btn = $('btnCheckAllCookiesLive');
    btn.disabled = true;
    btn.textContent = 'Đang check live...';
    try {
      const visibleIds = getVisibleProfiles().map((p) => p.id);
      const selIds = Array.from(state.selectedProfileIds).filter((id) => visibleIds.includes(id));
      const targetIds = selIds.length > 0 ? selIds : visibleIds;
      const scopeLabel = selIds.length > 0 ? `${targetIds.length} profile đã chọn` : `${targetIds.length} profile đang hiển thị`;
      const r = await api('/api/cookies-health/check-all', {
        method: 'POST',
        body: JSON.stringify({ profileIds: targetIds.length > 0 ? targetIds : undefined, notifyTelegram: true }),
      });
      const needPhone = typeof r.needPhoneCount === 'number' ? r.needPhoneCount : 0;
      const needDevice = typeof r.needDeviceCount === 'number' ? r.needDeviceCount : 0;
      const needLogin = typeof r.needLoginCount === 'number' ? r.needLoginCount : Math.max(0, (r.expiredCount || 0) - needPhone - needDevice);
      toast(`Check Live xong ${scopeLabel} (${(r.elapsedMs / 1000).toFixed(1)}s): ${r.liveCount} Đã login • ${needLogin} Cần login • ${needPhone} Cần SĐT • ${needDevice} Duyệt thiết bị`);
      await loadProfiles();
    } catch (err) {
      toast('Lỗi check live cookie: ' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Check Live Cookies';
    }
  };
}

if ($('btnProfileStopBatch')) {
  $('btnProfileStopBatch').onclick = async () => {
    await api('/api/workflows/stop-batch', { method: 'POST', body: '{}' });
    toast('Đã gửi lệnh dừng Auto Login — đang đóng các luồng đang chạy...');
  };
}

if ($('btnBatchAutoLogin')) {
  $('btnBatchAutoLogin').onclick = async () => {
    const selIds = Array.from(state.selectedProfileIds);
    if (selIds.length === 0) return toast('Hãy tích chọn các profile cần Auto Login trước', true);
    let pendingIds = selIds.filter((id) => {
      const p = state.profiles.find((x) => x.id === id);
      if (!p || p.login_status === 'logged_in') return false;
      // Skip already-flagged 'need_phone' / 'need_device' profiles unless user explicitly filtered to that chip
      if (p.login_status === 'need_phone' && activeLoginFilter !== 'need_phone') return false;
      if (p.login_status === 'need_device' && activeLoginFilter !== 'need_device') return false;
      if (p.login_status === 'dead_account' && activeLoginFilter !== 'dead_account') return false;
      return true;
    });
    if (pendingIds.length === 0) {
      return toast('Không còn profile nào ở trạng thái Cần login (các profile Đã login, Cần SĐT hoặc Duyệt thiết bị đã được tách riêng)!');
    }
    const threads = Math.max(1, Number($('bulkAutoLoginThreads')?.value || 1));
    const limit = Math.max(0, Number($('bulkAutoLoginLimit')?.value || 0));
    if (limit > 0 && pendingIds.length > limit) {
      pendingIds = pendingIds.slice(0, limit);
    }
    try {
      const wfs = await api('/api/workflows');
      const autoWf = (Array.isArray(wfs) ? wfs : []).find((w) => String(w.name || '').toLowerCase().includes('auto login gmail'));
      if (!autoWf) return toast('Chưa thấy Workflow Auto Login Gmail — hãy bấm F5 tải lại trang', true);
      const btn = $('btnBatchAutoLogin');
      btn.disabled = true;
      btn.textContent = `Đang chạy (${pendingIds.length})...`;
      await api('/api/workflows/run-batch', {
        method: 'POST',
        body: JSON.stringify({
          workflowId: autoWf.id,
          profileIds: pendingIds,
          threads,
          closeAfter: true,
          windowMode: threads === 1 ? 'normal' : 'tile',
        }),
      });
      toast(`Đã chạy Auto Login Gmail cho ${pendingIds.length} profile (${threads === 1 ? 'tuần tự từng profile 1' : threads + ' luồng song song'})!`);
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = 'Auto Login Gmail';
      }, 2500);
    } catch (err) {
      toast('Lỗi khởi chạy Auto Login: ' + err.message, true);
      if ($('btnBatchAutoLogin')) {
        $('btnBatchAutoLogin').disabled = false;
        $('btnBatchAutoLogin').textContent = 'Auto Login Gmail';
      }
    }
  };
}

if ($('btnBulkMarkPhone')) {
  $('btnBulkMarkPhone').onclick = async () => {
    const visibleIds = getVisibleProfiles().map((p) => p.id);
    const ids = Array.from(state.selectedProfileIds).filter((id) => visibleIds.includes(id));
    if (ids.length === 0) return toast('Chọn ít nhất 1 profile trước nhé', true);
    await api('/api/profiles/bulk-login-status', {
      method: 'POST',
      body: JSON.stringify({ profileIds: ids, status: 'need_phone' }),
    });
    toast(`Đã chuyển ${ids.length} profile sang trạng thái ⚠ Cần SĐT`);
    state.selectedProfileIds.clear();
    await loadProfiles();
  };
}

if ($('btnBulkClearSel')) {
  $('btnBulkClearSel').onclick = () => {
    state.selectedProfileIds.clear();
    if ($('checkAllProfiles')) $('checkAllProfiles').checked = false;
    renderProfiles();
  };
}
if ($('btnBulkMoveGroup')) {
  $('btnBulkMoveGroup').onclick = async () => {
    const ids = Array.from(state.selectedProfileIds);
    const gid = $('bulkMoveGroupSelect').value;
    if (ids.length === 0 || !gid) return toast('Chọn profile và nhóm đích trước nhé', true);
    await api('/api/profiles/bulk-move-group', {
      method: 'POST',
      body: JSON.stringify({ profileIds: ids, groupId: Number(gid) }),
    });
    toast(`Đã chuyển ${ids.length} profile sang nhóm mới`);
    state.selectedProfileIds.clear();
    await refreshAll();
  };
}

if ($('btnOpenBulkMail')) {
  $('btnOpenBulkMail').onclick = () => {
    $('bmAccountsText').value = '';
    $('bmNewGroupName').value = '';
    $('bulkMailModal').hidden = false;
  };
}
if ($('closeBulkMailModal')) {
  $('closeBulkMailModal').onclick = $('cancelBulkMailModal').onclick = () => { $('bulkMailModal').hidden = true; };
}
if ($('saveBulkMailModal')) {
  $('saveBulkMailModal').onclick = async () => {
    try {
      const txt = $('bmAccountsText').value.trim();
      if (!txt) return toast('Hãy dán danh sách Gmail trước nhé', true);
      const r = await api('/api/profiles/bulk-import-accounts', {
        method: 'POST',
        body: JSON.stringify({
          accountsText: txt,
          groupId: $('bmGroupId').value ? Number($('bmGroupId').value) : null,
          newGroupName: $('bmNewGroupName').value.trim(),
          proxyMode: $('bmProxyMode').value,
          os: $('bmOs').value,
        }),
      });
      $('bulkMailModal').hidden = true;
      toast(`Đã tạo thành công ${r.count} profile mới (không giới hạn)`);
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  };
}

window.openGroupModal = (id) => {
  const g = id ? state.groups.find((x) => x.id === id) : null;
  $('groupModalTitle').textContent = g ? `Sửa nhóm "${g.name}"` : 'Tạo nhóm Profile mới';
  $('gmId').value = g ? String(g.id) : '';
  $('gmName').value = g ? g.name : '';
  $('gmColor').value = g ? (g.color || '#2563eb') : '#2563eb';
  $('gmDesc').value = g ? (g.description || '') : '';
  $('groupModal').hidden = false;
  setTimeout(() => $('gmName').focus(), 40);
};
if ($('closeGroupModal')) {
  $('closeGroupModal').onclick = $('cancelGroupModal').onclick = () => { $('groupModal').hidden = true; };
}
if ($('saveGroupModal')) {
  $('saveGroupModal').onclick = async () => {
    try {
      const id = $('gmId').value;
      const payload = {
        name: $('gmName').value.trim(),
        color: $('gmColor').value || '#2563eb',
        description: $('gmDesc').value.trim(),
      };
      if (!payload.name) return toast('Hãy nhập tên nhóm', true);
      if (id) {
        await api(`/api/groups/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast(`Đã cập nhật nhóm "${payload.name}"`);
      } else {
        await api('/api/groups', { method: 'POST', body: JSON.stringify(payload) });
        toast(`Đã tạo nhóm "${payload.name}"`);
      }
      $('groupModal').hidden = true;
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  };
}
window.delGroupConfirm = async (id, name) => {
  if (!confirm(`Xóa nhóm "${name}"? (Các profile trong nhóm sẽ không bị xóa, chỉ chuyển về chưa phân nhóm)`)) return;
  await api(`/api/groups/${id}`, { method: 'DELETE' });
  if ($('profileGroupFilter').value === String(id)) $('profileGroupFilter').value = '';
  toast(`Đã xóa nhóm "${name}"`);
  await refreshAll();
};

connectSse();
refreshAll();
loadTelegramStatus();
loadKernelsAndOmni(false);
loadExtensions();
loadTotp();
setInterval(() => { refreshAll(); loadTelegramStatus(); }, 10000);
