(function () {
  if (!Api.isLoggedIn()) {
    location.replace('login.html');
    return;
  }
  let user = Api.currentUser();
  if (!user?.isAdmin) {
    toast('This page is for admins only.', 'error');
    setTimeout(() => location.replace('dashboard.html'), 1200);
    return;
  }

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (d) => new Date(d).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
  const qs = (obj) => Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const TYPE_LABELS = {
    airtime: 'Airtime', data: 'Data', electricity: 'Electricity', cable: 'Cable TV', exam: 'Exam PIN',
    'wallet-funding': 'Wallet funding', 'transfer-out': 'Transfer sent', 'transfer-in': 'Transfer received',
    withdrawal: 'Withdrawal', airtime2cash: 'Airtime to cash', 'admin-adjustment': 'Admin adjustment'
  };
  const SERVICE_TYPES = ['airtime', 'data', 'electricity', 'cable', 'exam'];
  const NETWORK_NAMES = { mtn: 'MTN', glo: 'GLO', airtel: 'AIRTEL', '9mobile': '9MOBILE' };
  const titleCase = (t) => String(t).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  const badge = (s) => `<span class="badge ${s === 'success' ? 'badge-success' : s === 'failed' ? 'badge-danger' : 'badge-neutral'}">${esc(s)}</span>`;

  // ---------- header ----------
  function renderUser() {
    const initial = (user.fullName || 'U').trim().charAt(0).toUpperCase();
    $('sidebar-avatar').textContent = initial;
    $('sidebar-username').textContent = user.fullName || 'there';
    $('sidebar-balance').textContent = formatNaira(user.walletBalance);
    $('topbar-avatar').textContent = initial;
    $('topbar-username').textContent = user.fullName || 'there';
    $('topbar-balance').textContent = formatNaira(user.walletBalance);
  }
  async function refreshUser() {
    try {
      const data = await Api.get('/auth/me');
      user = data.user;
      renderUser();
    } catch (e) { /* handled by Api */ }
  }
  $('logout-btn').addEventListener('click', () => Api.logout());

  // ---------- modal ----------
  const modalRoot = $('modal-root');
  const modalBox = $('modal-box');
  function openModal(html) { modalBox.innerHTML = html; modalRoot.style.display = 'flex'; document.body.classList.add('modal-open'); }
  function closeModal() { modalRoot.style.display = 'none'; modalBox.innerHTML = ''; document.body.classList.remove('modal-open'); }
  modalRoot.addEventListener('click', (e) => { if (e.target === modalRoot) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  // ---------- navigation ----------
  const loaders = {};
  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $(`view-${name}`)?.classList.add('active');
    document.querySelectorAll('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    loaders[name]?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    closeSidebar();
  }
  document.querySelectorAll('[data-view]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); showView(el.dataset.view); }));
  const sidebar = $('sidebar');
  const backdrop = $('sidebar-backdrop');
  function closeSidebar() { sidebar.classList.remove('open'); backdrop.classList.remove('open'); }
  $('sidebar-toggle')?.addEventListener('click', () => { sidebar.classList.add('open'); backdrop.classList.add('open'); });
  backdrop.addEventListener('click', closeSidebar);

  // ---------- pager ----------
  function renderPager(id, state, total, onPage) {
    const el = $(id);
    el.innerHTML = `<span>${total} result${total === 1 ? '' : 's'}. Page ${state.page} of ${state.pages}</span>
      <span class="pager-btns"><button class="btn btn-sm btn-soft" data-p="prev" ${state.page <= 1 ? 'disabled' : ''}>Previous</button>
      <button class="btn btn-sm btn-soft" data-p="next" ${state.page >= state.pages ? 'disabled' : ''}>Next</button></span>`;
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      state.page += b.dataset.p === 'next' ? 1 : -1;
      onPage();
    }));
  }

  // =================================================== OVERVIEW ====
  async function loadProviderBalance() {
    const card = $('provider-card');
    const status = $('vtpass-status');
    status.textContent = 'Checking...';
    try {
      const r = await Api.get('/admin/provider-balance');
      $('vtpass-balance').textContent = formatNaira(r.balance);
      $('vtpass-open').href = r.dashboardUrl;
      $('vtpass-mode').textContent = r.mock ? 'mock data' : 'live';
      card.classList.toggle('low', !!r.low);
      status.textContent = (r.low
        ? `Low balance (below ${formatNaira(r.threshold)}). Top up your provider wallet or customer orders will start failing. `
        : 'Funds available for customer orders. ') + `Updated ${new Date(r.checkedAt).toLocaleTimeString('en-NG')}.`;
    } catch (err) {
      $('vtpass-balance').textContent = '—';
      status.textContent = err.message;
    }
  }
  $('vtpass-refresh').addEventListener('click', loadProviderBalance);
  // Forget remembered prices and read the supplier's lists again (e.g. after the account was moved to the API plan)
  async function refreshPrices(btn) {
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Refreshing...'; }
    try {
      const r = await Api.post('/admin/provider/refresh', {});
      toast(r.message);
      loadProviderBalance();
      if ($('view-pricing').classList.contains('active')) loadPriceLists();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = old; }
    }
  }
  $('provider-refresh-prices').addEventListener('click', (e) => refreshPrices(e.currentTarget));
  $('pl-refresh').addEventListener('click', (e) => refreshPrices(e.currentTarget));
  $('provider-check-btn').addEventListener('click', async () => {
    const out = $('provider-check-out');
    out.style.display = 'block';
    out.textContent = 'Checking provider...';
    try { out.textContent = JSON.stringify(await Api.get('/admin/provider-check'), null, 2); } catch (err) { out.textContent = err.message; }
  });
  setInterval(() => { if (!document.hidden && $('view-overview').classList.contains('active')) loadProviderBalance(); }, 120000);

  function statCard(label, value, sub) {
    return `<div class="stat-card"><div class="stat-label">${esc(label)}</div><div class="stat-value">${value}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;
  }

  async function loadOverview() {
    loadProviderBalance();
    try {
      const s = await Api.get('/admin/stats');
      const a = s.attention;
      const attn = (n, label, view, filter) =>
        `<button class="attn-card ${n ? 'hot' : ''}" data-go="${view}" data-filter='${esc(JSON.stringify(filter || {}))}'><div class="n">${n}</div><div class="l">${esc(label)}</div></button>`;
      $('attn-grid').innerHTML =
        attn(a.pendingOrders, 'Orders still processing', 'transactions', { type: 'services', status: 'pending' }) +
        attn(a.failedOrders24h, 'Failed orders (24h)', 'transactions', { type: 'services', status: 'failed' }) +
        attn(a.pendingWithdrawals, 'Withdrawals to review', 'withdrawals') +
        attn(a.pendingA2C, 'Airtime-to-cash to review', 'airtime2cash');
      $('attn-grid').querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
        const f = JSON.parse(b.dataset.filter || '{}');
        if (b.dataset.go === 'transactions') {
          $('tx-type').value = f.type || ''; $('tx-status').value = f.status || '';
          $('tx-q').value = ''; $('tx-from').value = ''; $('tx-to').value = '';
        }
        showView(b.dataset.go);
      }));

      const sales = (label, p) => statCard(label, formatNaira(p.sales), `${p.orders} order${p.orders === 1 ? '' : 's'} · profit ${formatNaira(p.profit)}${p.profitCoverage < 100 ? ` <span title="Profit only counts orders where the provider's price was recorded">(${p.profitCoverage}% of sales counted)</span>` : ''}`);
      $('sales-grid').innerHTML = sales('Today', s.today) + sales('Last 7 days', s.week) + sales('Last 30 days', s.month);

      const max = Math.max(...s.daily.map((d) => d.sales), 1);
      $('daily-chart').innerHTML = s.daily.length
        ? s.daily.map((d) => `<div class="bar-col" title="${esc(d.date)}: ${formatNaira(d.sales)} (${d.orders} orders)"><div class="bar" style="height:${Math.max((d.sales / max) * 100, 2)}%"></div><small>${esc(d.date.slice(5))}</small></div>`).join('')
        : '<div class="muted">No sales yet.</div>';

      $('by-service-body').innerHTML = s.byService.length
        ? s.byService.map((r) => `<tr><td>${esc(TYPE_LABELS[r.type] || r.type)}<small>${r.orders} orders</small></td><td style="text-align:right;"><strong>${formatNaira(r.sales)}</strong></td></tr>`).join('')
        : '<tr><td class="muted">No sales yet.</td></tr>';

      $('people-grid').innerHTML =
        statCard('Customers', s.totalUsers, `${s.newUsers7d} joined in the last 7 days`) +
        statCard('Money in customer wallets', formatNaira(s.walletFloat), 'What you owe customers') +
        statCard('All transactions', s.totalTransactions);
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  loaders.overview = loadOverview;

  // =================================================== TRANSACTIONS ====
  const txState = { page: 1, pages: 1 };
  const txFilters = () => ({ q: $('tx-q').value.trim(), type: $('tx-type').value, status: $('tx-status').value, from: $('tx-from').value, to: $('tx-to').value });
  let txRows = [];

  async function loadTransactions() {
    try {
      const r = await Api.get(`/admin/transactions?${qs({ ...txFilters(), page: txState.page, limit: 25 })}`);
      txRows = r.transactions;
      txState.pages = r.pages; txState.page = r.page;
      $('admin-tx-body').innerHTML = r.transactions.map((t) => `
        <tr class="clickable" data-id="${esc(t.id)}">
          <td>${fmtDate(t.createdAt)}</td>
          <td>${esc(t.userName)}<small>${esc(t.userEmail)}</small></td>
          <td>${esc(t.description)}<small>${esc(t.reference || '')}</small></td>
          <td>${esc(TYPE_LABELS[t.type] || t.type)}</td>
          <td>${formatNaira(t.amount)}</td>
          <td>${badge(t.status)}${t.status === 'pending' && t.meta?.providerId ? '' : ''}</td>
          <td>${t.status === 'pending' && SERVICE_TYPES.includes(t.type)
            ? `<button class="btn btn-primary btn-sm tx-resolve" data-id="${esc(t.id)}" data-action="success">Mark paid</button> <button class="btn btn-danger btn-sm tx-resolve" data-id="${esc(t.id)}" data-action="refund">Refund</button>` : ''}</td>
        </tr>`).join('');
      $('admin-tx-empty').style.display = r.transactions.length ? 'none' : 'block';
      renderPager('tx-pager', txState, r.total, loadTransactions);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  $('admin-tx-body').addEventListener('click', async (e) => {
    const btn = e.target.closest('.tx-resolve');
    if (btn) {
      e.stopPropagation();
      const refund = btn.dataset.action === 'refund';
      if (!confirm(refund ? 'Refund the customer and mark this order failed? Only do this after checking the provider did NOT deliver it.' : 'Mark this order as delivered? Only do this after checking the provider delivered it.')) return;
      try {
        const r = await Api.post(`/admin/transactions/${btn.dataset.id}/resolve`, { action: btn.dataset.action });
        toast(r.message);
        loadTransactions();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const row = e.target.closest('tr[data-id]');
    if (row) openTxDetail(row.dataset.id);
  });

  function openTxDetail(id) {
    const t = txRows.find((x) => x.id === id);
    if (!t) return;
    const m = t.meta || {};
    const metaRows = Object.entries(m).filter(([k, v]) => v !== null && v !== undefined && v !== '' && !['token', 'cards'].includes(k))
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</dd>`).join('');
    openModal(`
      <h3 class="rcpt-title">${esc(TYPE_LABELS[t.type] || t.type)}: ${formatNaira(t.amount)}</h3>
      <dl class="kv">
        <dt>Status</dt><dd>${badge(t.status)}</dd>
        <dt>Date</dt><dd>${fmtDate(t.createdAt)}</dd>
        <dt>Customer</dt><dd>${esc(t.userName)}<br>${esc(t.userEmail)}<br>${esc(t.userPhone)}</dd>
        <dt>Description</dt><dd>${esc(t.description)}</dd>
        <dt>Reference</dt><dd>${esc(t.reference || '')}</dd>
        <dt>Transaction ID</dt><dd>${esc(t.id)}</dd>
        ${m.providerCost != null ? `<dt>Provider charged</dt><dd>${formatNaira(m.providerCost)} <small>(profit ${formatNaira(t.amount - m.providerCost)})</small></dd>` : ''}
        ${m.token ? `<dt>Token / PIN</dt><dd>${esc(m.token)}</dd>` : ''}
        ${metaRows}
      </dl>
      <div class="modal-actions"><button class="btn btn-primary" id="tx-detail-close">Close</button></div>`);
    $('tx-detail-close').addEventListener('click', closeModal);
  }

  $('tx-apply').addEventListener('click', () => { txState.page = 1; loadTransactions(); });
  $('tx-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { txState.page = 1; loadTransactions(); } });
  $('tx-reset').addEventListener('click', () => { ['tx-q', 'tx-type', 'tx-status', 'tx-from', 'tx-to'].forEach((i) => ($(i).value = '')); txState.page = 1; loadTransactions(); });
  $('tx-export').addEventListener('click', () => Api.download(`/admin/transactions.csv?${qs(txFilters())}`, 'transactions.csv').catch((e) => toast(e.message, 'error')));
  loaders.transactions = loadTransactions;

  // =================================================== USERS ====
  const userState = { page: 1, pages: 1 };
  let userRows = [];
  async function loadUsers() {
    try {
      const r = await Api.get(`/admin/users?${qs({ q: $('user-q').value.trim(), status: $('user-status').value, page: userState.page, limit: 20 })}`);
      userRows = r.users;
      userState.pages = r.pages; userState.page = r.page;
      $('users-body').innerHTML = r.users.map((u) => `
        <tr class="clickable" data-id="${esc(u.id)}">
          <td>${esc(u.fullName)} ${u.isAdmin ? '<span class="badge badge-neutral">admin</span>' : ''} ${u.suspended ? '<span class="badge badge-danger">suspended</span>' : ''}</td>
          <td>${esc(u.email)}${u.emailVerified === false ? '<small>not verified</small>' : ''}</td>
          <td>${esc(u.phone)}</td>
          <td>${formatNaira(u.walletBalance)}</td>
          <td>${fmtDate(u.createdAt)}</td>
          <td><button class="btn btn-sm btn-soft">Manage</button></td>
        </tr>`).join('');
      $('users-empty').style.display = r.users.length ? 'none' : 'block';
      renderPager('users-pager', userState, r.total, loadUsers);
    } catch (err) { toast(err.message, 'error'); }
  }
  $('user-apply').addEventListener('click', () => { userState.page = 1; loadUsers(); });
  $('user-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { userState.page = 1; loadUsers(); } });
  $('users-body').addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-id]');
    if (row) openUser(row.dataset.id);
  });
  loaders.users = loadUsers;

  async function openUser(id) {
    try {
      const d = await Api.get(`/admin/users/${id}`);
      const u = d.user;
      const self = u.id === user.id;
      openModal(`
        <h3 class="rcpt-title">${esc(u.fullName)}</h3>
        <dl class="kv">
          <dt>Email</dt><dd>${esc(u.email)} ${u.emailVerified === false ? '(not verified)' : ''}</dd>
          <dt>Phone</dt><dd>${esc(u.phone)}</dd>
          <dt>Wallet</dt><dd><strong>${formatNaira(u.walletBalance)}</strong></dd>
          <dt>Joined</dt><dd>${fmtDate(u.createdAt)}</dd>
          <dt>Orders</dt><dd>${d.orders} successful, ${formatNaira(d.totalSpent)} spent</dd>
          <dt>Status</dt><dd>${u.suspended ? `Suspended${u.suspendedReason ? `: ${esc(u.suspendedReason)}` : ''}` : 'Active'}${u.isAdmin ? ', admin' : ''}</dd>
        </dl>
        <h4 class="sub-title">Latest activity</h4>
        <div class="table-scroll" style="max-height:200px;overflow:auto;"><table class="tx-table compact"><tbody>
          ${d.recent.map((t) => `<tr><td>${esc(t.description)}<small>${fmtDate(t.createdAt)}</small></td><td>${formatNaira(t.amount)}</td><td>${badge(t.status)}</td></tr>`).join('') || '<tr><td class="muted">No activity.</td></tr>'}
        </tbody></table></div>
        <div class="modal-actions wrap">
          <button class="btn btn-soft" id="u-adjust">Adjust wallet</button>
          ${self ? '' : `<button class="btn ${u.suspended ? 'btn-primary' : 'btn-danger'}" id="u-suspend">${u.suspended ? 'Reactivate' : 'Suspend'}</button>
          <button class="btn btn-soft" id="u-admin">${u.isAdmin ? 'Remove admin' : 'Make admin'}</button>`}
          <button class="btn btn-primary" id="u-close">Close</button>
        </div>`);
      $('u-close').addEventListener('click', closeModal);
      $('u-adjust').addEventListener('click', async () => {
        const amount = prompt('Amount in naira. Use a minus sign to take money off (e.g. -500).');
        if (amount === null || !Number(amount)) return;
        const reason = prompt('Reason (kept in the log):', 'Manual adjustment');
        if (reason === null) return;
        try { const r = await Api.post(`/admin/users/${id}/wallet-adjust`, { amount: Number(amount), reason }); toast(r.message); openUser(id); loadUsers(); }
        catch (err) { toast(err.message, 'error'); }
      });
      $('u-suspend')?.addEventListener('click', async () => {
        const suspend = !u.suspended;
        const reason = suspend ? prompt('Reason for suspending (optional):', '') : '';
        if (suspend && reason === null) return;
        try { const r = await Api.post(`/admin/users/${id}/suspend`, { suspended: suspend, reason }); toast(r.message); closeModal(); loadUsers(); }
        catch (err) { toast(err.message, 'error'); }
      });
      $('u-admin')?.addEventListener('click', async () => {
        if (!confirm(u.isAdmin ? 'Remove admin access from this user?' : 'Give this user FULL admin access?')) return;
        try { const r = await Api.post(`/admin/users/${id}/admin`, { isAdmin: !u.isAdmin }); toast(r.message); closeModal(); loadUsers(); }
        catch (err) { toast(err.message, 'error'); }
      });
    } catch (err) { toast(err.message, 'error'); }
  }

  // =================================================== SERVICES & PLANS ====
  let sc = null;
  let scNetwork = 'mtn';

  const switchHtml = (type, key, on, label, sub) => `
    <label class="switch-row"><span><strong>${esc(label)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
      <span class="switch"><input type="checkbox" data-type="${type}" data-key="${esc(key)}" ${on ? 'checked' : ''} /><span class="slider"></span></span></label>`;

  // Services shown as a checklist, grouped. Tick = ON for customers.
  const CHECK_GROUPS = [
    { title: 'Buying', items: [
      ['airtime', 'Airtime'], ['data', 'Data'], ['electricity', 'Electricity bills'], ['cable', 'Cable TV'],
      ['exam', 'Exam PINs', 'Off until you have tested one purchase.']] },
    { title: 'Wallet & payments', items: [
      ['funding', 'Wallet funding and "pay with card / transfer" at checkout', 'Turn off to make customers pay from their wallet only.'],
      ['transfer', 'Wallet-to-wallet transfers']] },
    { title: 'Withdrawals', items: [
      ['withdrawal', 'Withdrawals (paid manually by you)', 'Turn off and customers lose the Withdraw page AND the bank-account settings. Existing requests stay in Admin > Withdrawals.']] },
    { title: 'Airtime to cash', items: [
      ['airtime-to-cash', 'Airtime to cash (you check and approve each one)', 'Turn off to remove the whole Airtime-to-Cash page.'],
      ['airtime-to-cash-auto', 'Automatic verification option', 'NOT connected to any provider yet, so it is OFF. Even if ticked it falls back to manual review unless AIRTIME2CASH_API_URL is set.']] }
  ];

  function renderChecklist() {
    const on = Object.fromEntries(sc.services.map((s) => [s.key, s.on]));
    $('sc-services').innerHTML = CHECK_GROUPS.map((g) => `
      <div class="check-group"><div class="check-group-title">${esc(g.title)}</div>
        ${g.items.map(([key, label, note]) => `
          <label class="check-item"><input type="checkbox" data-type="service" data-key="${esc(key)}" ${on[key] ? 'checked' : ''} />
            <span><strong>${esc(label)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</span></label>`).join('')}
      </div>`).join('');
  }

  function renderServices() {
    $('site-maintenance').checked = sc.site.maintenance;
    $('site-maintenance-msg').value = sc.site.maintenanceMessage || '';
    $('site-notice-input').value = sc.site.notice || '';
    $('site-app-enabled').checked = sc.site.appDownloadEnabled !== false;
    $('site-app-url').value = sc.site.appDownloadUrl || '';
    $('site-email-orders').checked = sc.site.emailOrders !== false;
    $('site-email-logins').checked = sc.site.emailLogins !== false;
    $('site-email-admin').checked = sc.site.emailAdminAlerts !== false;

    renderChecklist();
    $('sc-networks').innerHTML = sc.networks.map((n) => switchHtml('network', n.key, n.on, NETWORK_NAMES[n.key])).join('');

    $('sc-data-tabs').innerHTML = Object.keys(NETWORK_NAMES).map((n) => `<button type="button" class="chip ${n === scNetwork ? 'active' : ''}" data-net="${n}">${NETWORK_NAMES[n]}</button>`).join('');
    const d = sc.data[scNetwork] || { categories: [], plans: [] };
    $('sc-data-cats').innerHTML = d.categories.length
      ? d.categories.map((c) => switchHtml('category', `${scNetwork}|${c.name}`, c.on, titleCase(c.name), `${c.count} plans. Turning this off hides every plan of this type.`)).join('')
      : '<p class="muted">No plans returned by the provider for this network.</p>';
    renderPlanList();

    $('sc-discos').innerHTML = sc.discos.length ? sc.discos.map((x) => switchHtml('disco', x.id, x.on, x.name)).join('') : '<p class="muted">The provider returned no electricity companies.</p>';
    $('sc-cables').innerHTML = sc.cables.map((c) => `
      ${switchHtml('cable', c.key, c.on, c.key.toUpperCase(), `${c.plans.length} packages`)}
      <details style="margin:4px 0 10px;"><summary class="muted" style="cursor:pointer;">Packages</summary><div class="switch-list">
        ${c.plans.map((p) => switchHtml('plan', `cable:${p.id}`, p.on, p.name, formatNaira(p.amount))).join('')}</div></details>`).join('');
    $('sc-exam').innerHTML = sc.exam.length ? sc.exam.map((p) => switchHtml('plan', `exam:${p.id}`, p.on, p.name, formatNaira(p.amount))).join('') : '<p class="muted">The provider lists no exam PINs.</p>';
  }

  function visiblePlans() {
    const q = $('sc-plan-q').value.trim().toLowerCase();
    return (sc.data[scNetwork]?.plans || []).filter((p) => !q || `${p.name} ${p.category} ${p.amount}`.toLowerCase().includes(q));
  }
  function renderPlanList() {
    const list = visiblePlans();
    $('sc-data-plans').innerHTML = list.length
      ? list.map((p) => switchHtml('plan', `data:${p.id}`, p.on, `${p.name}`, `${titleCase(p.category)} · ${formatNaira(p.amount)}`)).join('')
      : '<p class="muted">No plans match.</p>';
  }

  async function loadServices() {
    try {
      sc = await Api.get('/admin/service-control');
      renderServices();
    } catch (err) { toast(err.message, 'error'); }
  }
  loaders.services = loadServices;

  async function toggle(type, keys, enabled) {
    await Api.post('/admin/service-control/toggle', { type, keys, enabled });
  }

  $('view-services').addEventListener('change', async (e) => {
    const input = e.target.closest('input[data-type]');
    if (!input) return;
    const { type, key } = input.dataset;
    try {
      await toggle(type, [key], input.checked);
      toast(input.checked ? 'Turned on.' : 'Turned off.');
      await loadServices();
    } catch (err) {
      input.checked = !input.checked;
      toast(err.message, 'error');
    }
  });
  $('sc-data-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-net]');
    if (!b) return;
    scNetwork = b.dataset.net;
    renderServices();
  });
  $('sc-plan-q').addEventListener('input', renderPlanList);
  async function bulkPlans(enabled) {
    const keys = visiblePlans().map((p) => `data:${p.id}`);
    if (!keys.length) return;
    if (!confirm(`Turn ${enabled ? 'ON' : 'OFF'} ${keys.length} plan(s)?`)) return;
    try { await toggle('plan', keys, enabled); toast('Done.'); loadServices(); } catch (err) { toast(err.message, 'error'); }
  }
  $('sc-plans-off').addEventListener('click', () => bulkPlans(false));
  $('sc-plans-on').addEventListener('click', () => bulkPlans(true));

  $('site-save').addEventListener('click', async () => {
    try {
      await Api.put('/admin/site', {
        maintenance: $('site-maintenance').checked,
        maintenanceMessage: $('site-maintenance-msg').value,
        notice: $('site-notice-input').value,
        appDownloadEnabled: $('site-app-enabled').checked,
        appDownloadUrl: $('site-app-url').value.trim(),
        emailOrders: $('site-email-orders').checked,
        emailLogins: $('site-email-logins').checked,
        emailAdminAlerts: $('site-email-admin').checked
      });
      toast('Saved.');
    } catch (err) { toast(err.message, 'error'); }
  });

  // =================================================== WITHDRAWALS ====
  async function loadWithdrawals() {
    try {
      const { withdrawals } = await Api.get('/admin/withdrawals');
      $('withdrawals-body').innerHTML = withdrawals.map((w) => `
        <tr>
          <td>${esc(w.userName)}<small>${esc(w.userEmail)}</small></td>
          <td>${formatNaira(w.amount)}</td>
          <td><strong>${esc(w.accountName)}</strong><small>${esc(w.bankName)} · <span class="mono">${esc(w.accountNumber)}</span></small>
            <button class="btn btn-sm btn-soft" data-copy="${esc(`${w.bankName} | ${w.accountNumber} | ${w.accountName} | ${w.amount}`)}">Copy details</button></td>
          <td>${w.status === 'processing' ? '<span class="badge badge-neutral">processing</span>' : badge(w.status)}${w.adminNote ? `<small>${esc(w.adminNote)}</small>` : ''}${w.processedBy?.email ? `<small>by ${esc(w.processedBy.email)}</small>` : ''}</td>
          <td>${fmtDate(w.createdAt)}</td>
          <td>${w.status === 'pending' ? `<button class="btn btn-soft btn-sm" data-wa="processing" data-id="${esc(w.id)}">Start processing</button> ` : ''}${w.status === 'pending' || w.status === 'processing' ? `<button class="btn btn-primary btn-sm" data-wa="approve" data-id="${esc(w.id)}">Mark paid</button> <button class="btn btn-danger btn-sm" data-wa="reject" data-id="${esc(w.id)}">Reject</button>` : ''}</td>
        </tr>`).join('');
      $('withdrawals-empty').style.display = withdrawals.length ? 'none' : 'block';
    } catch (err) { toast(err.message, 'error'); }
  }
  $('withdrawals-body').addEventListener('click', async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(copy.dataset.copy); toast('Bank details copied.'); } catch (err) { toast('Could not copy.', 'error'); }
      return;
    }
    const b = e.target.closest('[data-wa]');
    if (!b) return;
    const action = b.dataset.wa;
    let note = '';
    if (action === 'approve') {
      note = prompt('You have sent the money. Add the payment reference or a note for the customer (optional):', '');
      if (note === null) return;
    } else if (action === 'reject') {
      note = prompt('Reason for rejecting. The customer sees this and the full amount goes back to their wallet:', '');
      if (note === null) return;
    } else if (!confirm('Tell the customer their money is being sent now?')) return;
    try { const r = await Api.post(`/admin/withdrawals/${b.dataset.id}/${action}`, { note }); toast(r.message); loadWithdrawals(); }
    catch (err) { toast(err.message, 'error'); }
  });
  loaders.withdrawals = loadWithdrawals;

  // =================================================== PAYMENT METHODS ====
  const PM_LABELS = {
    asbify: ['Asbify checkout', 'Customers pay by bank transfer into a one-time account. Main gateway: shown first.'],
    flutterwave: ['Flutterwave', 'Card, bank transfer and USSD.'],
    reserved: ['Permanent accounts (Asbify)', 'Each customer gets their own bank account number. Transfers are added to their wallet automatically.'],
    manual: ['Manual bank funding', 'Customers transfer to your bank account and send a notice for you to approve.']
  };
  let pm = null;

  function pmFeeExample() {
    const p = Number($('pm-fee-percent').value) || 0, fl = Number($('pm-fee-flat').value) || 0, cap = Number($('pm-fee-cap').value) || 0;
    const fee = (amt) => { let f = (amt * p) / 100 + fl; if (cap > 0) f = Math.min(f, cap); return Math.min(f, amt); };
    $('pm-fee-example').textContent = p || fl
      ? `Example: a ₦5,000 transfer credits ${formatNaira(5000 - fee(5000))}; ₦50,000 credits ${formatNaira(50000 - fee(50000))}.`
      : 'No fee: customers get the full amount they send.';
  }

  function pmAccountRow(a = {}) {
    return `<div class="pm-acct" data-id="${esc(a.id || '')}">
      <input class="pm-a-bank" placeholder="Bank name (e.g. Moniepoint)" value="${esc(a.bankName || '')}" maxlength="60" />
      <input class="pm-a-name" placeholder="Account name" value="${esc(a.accountName || '')}" maxlength="100" />
      <input class="pm-a-num" placeholder="10-digit account number" value="${esc(a.accountNumber || '')}" inputmode="numeric" maxlength="10" />
      <label class="pm-a-on"><input type="checkbox" ${a.on === false ? '' : 'checked'} /> Show</label>
      <button type="button" class="btn btn-sm btn-soft pm-a-remove">Remove</button>
    </div>`;
  }

  function renderPaymentMethods() {
    const s = pm.setup;
    const warn = [];
    if (!pm.fundingOn) warn.push('Wallet funding is switched off under <strong>Services &amp; plans</strong>, so no method is shown to customers.');
    if (!s.live) warn.push('PROVIDER_MODE is not <strong>live</strong>: payments are simulated.');
    if ((pm.methods.asbify || pm.methods.reserved) && !s.asbifySecret) warn.push('<strong>ASBIFY_SECRET_KEY</strong> is not set on the server.');
    if (pm.methods.asbify && !s.asbifyPublic) warn.push('<strong>ASBIFY_PUBLIC_KEY</strong> is not set on the server.');
    if (pm.methods.flutterwave && !s.flutterwave) warn.push('<strong>FLW_SECRET_KEY</strong> is not set on the server.');
    if (!s.apiPublicUrl) warn.push('<strong>API_PUBLIC_URL</strong> is not set, so permanent accounts cannot be created.');
    $('pm-setup').style.display = 'block';
    $('pm-setup').innerHTML = (warn.length ? `<strong>Check before going live:</strong><ul style="margin:6px 0 10px 18px;padding:0;">${warn.map((w) => `<li>${w}</li>`).join('')}</ul>` : '') +
      (s.asbifyWebhook ? `Asbify webhook URL: <span class="mono">${esc(s.asbifyWebhook)}</span> <button type="button" class="btn btn-sm btn-soft" data-copy-text="${esc(s.asbifyWebhook)}">Copy</button>` : '');

    $('pm-methods').innerHTML = Object.keys(PM_LABELS).map((k) => `
      <label class="switch-row"><span><strong>${PM_LABELS[k][0]}</strong><small>${PM_LABELS[k][1]}</small></span>
        <span class="switch"><input type="checkbox" data-pm-method="${k}" ${pm.methods[k] ? 'checked' : ''} /><span class="slider"></span></span></label>`).join('');
    $('pm-banks').innerHTML = Object.keys(pm.bankNames).map((k) => `
      <label class="switch-row"><span><strong>${esc(pm.bankNames[k])}</strong></span>
        <span class="switch"><input type="checkbox" data-pm-bank="${k}" ${pm.reservedBanks[k] ? 'checked' : ''} /><span class="slider"></span></span></label>`).join('');
    $('pm-with-accounts').textContent = `${pm.withAccounts} customer${pm.withAccounts === 1 ? ' has' : 's have'} accounts so far.`;
    $('pm-fee-percent').value = pm.reservedFee.percent;
    $('pm-fee-flat').value = pm.reservedFee.flat;
    $('pm-fee-cap').value = pm.reservedFee.cap;
    pmFeeExample();

    const m = pm.manual;
    $('pm-accounts').innerHTML = m.accounts.length ? m.accounts.map(pmAccountRow).join('') : pmAccountRow();
    $('pm-instructions').value = m.instructions || '';
    $('pm-feenote').value = m.feeNote || '';
    $('pm-whatsapp').value = m.whatsapp || '';
    $('pm-min').value = m.minAmount || 1000;
    const badgeEl = $('mf-pending-badge');
    badgeEl.textContent = pm.pendingManual;
    badgeEl.style.display = pm.pendingManual ? '' : 'none';
  }

  async function loadPaymentMethods() {
    try { pm = await Api.get('/admin/payment-settings'); renderPaymentMethods(); }
    catch (err) { toast(err.message, 'error'); }
  }
  async function savePayments(body, okMsg) {
    try { const r = await Api.put('/admin/payment-settings', body); toast(okMsg || r.message); await loadPaymentMethods(); }
    catch (err) { toast(err.message, 'error'); loadPaymentMethods(); }
  }
  $('view-paymethods').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.pmMethod) savePayments({ methods: { [t.dataset.pmMethod]: t.checked } }, `${PM_LABELS[t.dataset.pmMethod][0]} turned ${t.checked ? 'on' : 'off'}.`);
    if (t.dataset.pmBank) savePayments({ reservedBanks: { [t.dataset.pmBank]: t.checked } }, `${pm.bankNames[t.dataset.pmBank]} accounts turned ${t.checked ? 'on' : 'off'}.`);
  });
  ['pm-fee-percent', 'pm-fee-flat', 'pm-fee-cap'].forEach((id) => $(id).addEventListener('input', pmFeeExample));
  $('pm-fee-save').addEventListener('click', () => savePayments({ reservedFee: { percent: $('pm-fee-percent').value, flat: $('pm-fee-flat').value, cap: $('pm-fee-cap').value } }, 'Fee saved.'));
  $('pm-add-account').addEventListener('click', () => $('pm-accounts').insertAdjacentHTML('beforeend', pmAccountRow()));
  $('pm-accounts').addEventListener('click', (e) => { if (e.target.closest('.pm-a-remove')) e.target.closest('.pm-acct').remove(); });
  $('view-paymethods').addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy-text]');
    if (c) { try { await navigator.clipboard.writeText(c.dataset.copyText); toast('Copied.'); } catch (err) { toast(c.dataset.copyText); } }
  });
  $('pm-manual-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const accounts = [...document.querySelectorAll('#pm-accounts .pm-acct')]
      .map((row) => ({ id: row.dataset.id || undefined, bankName: row.querySelector('.pm-a-bank').value.trim(), accountName: row.querySelector('.pm-a-name').value.trim(), accountNumber: row.querySelector('.pm-a-num').value.trim(), on: row.querySelector('.pm-a-on input').checked }))
      .filter((a) => a.bankName || a.accountName || a.accountNumber);
    savePayments({ manual: { accounts, instructions: $('pm-instructions').value, feeNote: $('pm-feenote').value, whatsapp: $('pm-whatsapp').value, minAmount: $('pm-min').value } }, 'Manual funding saved.');
  });
  loaders.paymethods = loadPaymentMethods;

  // ---- Manual funding notices ----
  async function loadManualFunding() {
    try {
      const status = $('mfa-status').value;
      const { notices } = await Api.get(`/admin/manual-funding${status ? `?status=${status}` : ''}`);
      $('mfa-body').innerHTML = notices.map((n) => `
        <tr>
          <td>${esc(n.userName)}<small>${esc(n.userEmail)}${n.userPhone ? ` · ${esc(n.userPhone)}` : ''}</small></td>
          <td><strong>${formatNaira(n.amount)}</strong>${n.amountCredited != null && n.amountCredited !== n.amount ? `<small>Credited ${formatNaira(n.amountCredited)}</small>` : ''}</td>
          <td>${esc(n.toAccount?.bankName || '')}<small class="mono">${esc(n.toAccount?.accountNumber || '')}</small></td>
          <td>${esc(n.senderName)}<small class="mono">${esc(n.reference)}</small></td>
          <td>${badge(n.status === 'pending' ? 'waiting' : n.status === 'success' ? 'success' : 'failed')}${n.adminNote ? `<small>${esc(n.adminNote)}</small>` : ''}${n.reviewedBy?.email ? `<small>by ${esc(n.reviewedBy.email)}</small>` : ''}</td>
          <td>${fmtDate(n.createdAt)}</td>
          <td>${n.status === 'pending' ? `<button class="btn btn-accent btn-sm" data-mf="approve" data-ref="${esc(n.reference)}" data-amount="${n.amount}">Approve</button> <button class="btn btn-soft btn-sm" data-mf="reject" data-ref="${esc(n.reference)}">Reject</button>` : ''}</td>
        </tr>`).join('');
      $('mfa-empty').style.display = notices.length ? 'none' : 'block';
      const pending = status === 'pending' ? notices.length : notices.filter((n) => n.status === 'pending').length;
      if (status === 'pending' || status === '') { $('mf-pending-badge').textContent = pending; $('mf-pending-badge').style.display = pending ? '' : 'none'; }
    } catch (err) { toast(err.message, 'error'); }
  }
  $('mfa-status').addEventListener('change', loadManualFunding);
  $('mfa-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mf]');
    if (!b) return;
    let body;
    if (b.dataset.mf === 'approve') {
      const amount = prompt('Check your bank first. Amount you actually received (₦). This is added to the customer\'s wallet:', b.dataset.amount);
      if (amount === null) return;
      const note = prompt('Note for the customer (optional):', '');
      if (note === null) return;
      body = { amount, note };
    } else {
      const note = prompt('Why are you rejecting it? The customer sees this:', 'We have not received this payment.');
      if (note === null) return;
      body = { note };
    }
    b.disabled = true;
    try { const r = await Api.post(`/admin/manual-funding/${encodeURIComponent(b.dataset.ref)}/${b.dataset.mf}`, body); toast(r.message); }
    catch (err) { toast(err.message, 'error'); }
    loadManualFunding();
  });
  loaders.manualfunding = loadManualFunding;
  // Show the waiting count in the menu as soon as the admin panel opens.
  Api.get('/admin/payment-settings').then((r) => { pm = r; $('mf-pending-badge').textContent = r.pendingManual; $('mf-pending-badge').style.display = r.pendingManual ? '' : 'none'; }).catch(() => {});

  // =================================================== AIRTIME TO CASH ====
  async function loadA2C() {
    try {
      const { requests } = await Api.get('/admin/airtime-to-cash');
      $('a2c-body').innerHTML = requests.map((r) => `
        <tr>
          <td>${esc(r.userName)}<small>${esc(r.userEmail)}</small></td>
          <td>${esc((r.network || '').toUpperCase())}</td>
          <td>${formatNaira(r.amountSent)}</td>
          <td>${formatNaira(r.cashValue)}</td>
          <td>from ${esc(r.phoneUsed || '')}${r.sendToNumber ? `<small>to ${esc(r.sendToNumber)}</small>` : ''}</td>
          <td>${esc(r.method || '')}</td>
          <td>${badge(r.status)}${r.adminNote ? `<small>${esc(r.adminNote)}</small>` : ''}</td>
          <td>${r.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-aa="approve" data-id="${esc(r.id)}">Approve</button> <button class="btn btn-danger btn-sm" data-aa="reject" data-id="${esc(r.id)}">Reject</button>` : ''}</td>
        </tr>`).join('');
      $('a2c-empty').style.display = requests.length ? 'none' : 'block';
    } catch (err) { toast(err.message, 'error'); }
  }
  $('a2c-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-aa]');
    if (!b) return;
    const approve = b.dataset.aa === 'approve';
    if (approve && !confirm('Only approve after you have confirmed the airtime arrived. This credits the user\'s wallet. Continue?')) return;
    const note = prompt(approve ? 'Note (optional):' : 'Reason for rejecting:', '');
    if (note === null) return;
    try { const r = await Api.post(`/admin/airtime-to-cash/${b.dataset.id}/${b.dataset.aa}`, { note }); toast(r.message); loadA2C(); }
    catch (err) { toast(err.message, 'error'); }
  });
  loaders.airtime2cash = loadA2C;

  // =================================================== FLUTTERWAVE TRANSACTIONS (live from Flutterwave) ====
  const payState = { page: 1, pages: 1 };
  const ymd = (d) => new Date(d).toISOString().slice(0, 10);
  const setRange = (daysBack) => { $('pay-to').value = ymd(Date.now()); $('pay-from').value = ymd(Date.now() - daysBack * 864e5); };
  const payFilters = () => ({ q: $('pay-q').value.trim(), status: $('pay-status').value, type: $('pay-kind').value, from: $('pay-from').value, to: $('pay-to').value });
  const flwBadge = (st) => `<span class="badge ${st === 'successful' ? 'badge-success' : st === 'failed' ? 'badge-danger' : 'badge-neutral'}">${esc(st || 'unknown')}</span>`;

  async function loadPayments(fresh) {
    if (!$('pay-from').value) setRange(6);
    $('pay-info').textContent = 'Reading transactions from Flutterwave...';
    try {
      const r = await Api.get(`/admin/flutterwave/transactions?${qs({ ...payFilters(), page: payState.page, limit: 25, refresh: fresh ? '1' : '' })}`);
      if (r.mock) { $('pay-info').textContent = r.note; $('pay-body').innerHTML = ''; $('pay-empty').style.display = 'block'; return; }
      const s = r.stats;
      payState.pages = r.pages; payState.page = r.page;

      if (r.balance && Number.isFinite(r.balance.available)) {
        $('flw-balance-card').style.display = 'flex';
        $('flw-balance').textContent = formatNaira(r.balance.available);
        $('flw-balance-sub').textContent = Number.isFinite(r.balance.ledger) ? `Ledger balance ${formatNaira(r.balance.ledger)}` : '';
      }
      const nc = $('flw-notcredited');
      if (r.notCredited > 0) {
        nc.style.display = 'block';
        nc.innerHTML = `<strong>${r.notCredited} successful payment${r.notCredited === 1 ? '' : 's'} made through the website ${r.notCredited === 1 ? 'is' : 'are'} not credited yet.</strong> Find ${r.notCredited === 1 ? 'it' : 'them'} below (marked "Not credited yet") and press <strong>Credit now</strong>.`;
      } else nc.style.display = 'none';

      $('pay-stats').innerHTML =
        statCard('Total successful', formatNaira(s.successful.sum), `${s.successful.count} transaction${s.successful.count === 1 ? '' : 's'}`) +
        statCard('Average successful', formatNaira(s.successful.average), `Largest: ${formatNaira(s.successful.largest)}`) +
        statCard('Flutterwave fees', formatNaira(s.successful.fees), 'On successful payments, as reported') +
        statCard('Failed', formatNaira(s.failed.sum), `${s.failed.count} transaction${s.failed.count === 1 ? '' : 's'}`) +
        statCard('Pending / other', formatNaira(s.pending.sum), `${s.pending.count} transaction${s.pending.count === 1 ? '' : 's'}`) +
        statCard('Success rate', s.successRate === null ? '-' : `${s.successRate}%`, 'Of payments that finished') +
        statCard('All transactions', String(s.total), `${r.range.from} to ${r.range.to}`);
      $('pay-methods-list').innerHTML = s.methods.length
        ? s.methods.map((m) => `<span class="chip" style="cursor:default;margin:0 6px 6px 0;">${esc(m.method)}: <strong>${formatNaira(m.sum)}</strong> (${m.count})</span>`).join('')
        : 'No successful payments in this list.';

      $('pay-body').innerHTML = r.transactions.map((t) => `
        <tr>
          <td>${fmtDate(t.createdAt)}</td>
          <td>${esc(t.customerName || '-')}<small>${esc(t.customerEmail)}</small></td>
          <td><span class="mono">${esc(t.txRef)}</span><small class="mono">${esc(t.flwRef)}</small></td>
          <td>${esc(t.typeLabel)}</td>
          <td>${formatNaira(t.amount)}${t.fee ? `<small>fee ${formatNaira(t.fee)}</small>` : ''}</td>
          <td>${flwBadge(t.status)}</td>
          <td>${t.website === 'credited' ? '<span class="badge badge-success">Credited</span>' + (t.forOrder ? `<small>${esc(t.forOrder)}</small>` : '')
            : t.website === 'not-credited' ? '<span class="badge badge-danger">Not credited yet</span>'
            : '<small>Not from this website</small>'}</td>
          <td>${t.website === 'not-credited' && t.status === 'successful' ? `<button class="btn btn-primary btn-sm" data-recheck="${esc(t.txRef)}">Credit now</button>` : ''}</td>
        </tr>`).join('');
      $('pay-empty').style.display = r.transactions.length ? 'none' : 'block';
      $('pay-info').textContent = `${r.total} transaction${r.total === 1 ? '' : 's'} from Flutterwave, ${r.range.from} to ${r.range.to}. Updated ${new Date(r.fetchedAt).toLocaleTimeString('en-NG')}.${r.truncated ? ' Too many transactions to read in one go: the oldest are left out. Choose a shorter range for exact totals.' : ''}`;
      $('pay-fields').textContent = r.fieldsSeen && r.fieldsSeen.length ? `Technical: fields received from Flutterwave: ${r.fieldsSeen.join(', ')}` : '';
      renderPager('pay-pager', payState, r.total, () => loadPayments(false));
    } catch (err) {
      $('pay-info').textContent = err.message;
      toast(err.message, 'error');
    }
  }
  $('pay-body').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-recheck]');
    if (!b) return;
    b.disabled = true;
    try { const r = await Api.post(`/admin/payments/${encodeURIComponent(b.dataset.recheck)}/recheck`, {}); toast(r.message, r.state === 'success' ? undefined : 'error'); loadPayments(true); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  });
  $('flw-ranges').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    document.querySelectorAll('#flw-ranges .chip').forEach((c) => c.classList.toggle('active', c === b));
    setRange(Number(b.dataset.range));
    payState.page = 1; loadPayments(false);
  });
  $('pay-apply').addEventListener('click', () => { document.querySelectorAll('#flw-ranges .chip').forEach((c) => c.classList.remove('active')); payState.page = 1; loadPayments(false); });
  $('pay-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { payState.page = 1; loadPayments(false); } });
  $('pay-refresh').addEventListener('click', () => { payState.page = 1; loadPayments(true); });
  $('pay-export').addEventListener('click', () => Api.download(`/admin/flutterwave/transactions.csv?${qs(payFilters())}`, 'flutterwave-transactions.csv').catch((e) => toast(e.message, 'error')));

  // =================================================== ASBIFY TRANSACTIONS (what Asbify told the server) ====
  const asbState = { page: 1, pages: 1 };
  let gwTab = 'asbify';
  const setAsbRange = (daysBack) => { $('asb-to').value = ymd(Date.now()); $('asb-from').value = ymd(Date.now() - daysBack * 864e5); };
  const asbFilters = () => ({ q: $('asb-q').value.trim(), kind: $('asb-kind').value, status: $('asb-status').value, from: $('asb-from').value, to: $('asb-to').value });
  const ASB_STATUS = { paid: ['badge-success', 'Paid'], received: ['badge-success', 'Received'], partial: ['badge-warning', 'Part paid'], pending: ['badge-neutral', 'Not paid yet'], expired: ['badge-danger', 'Expired'], unknown: ['badge-neutral', 'Unknown'] };
  const asbBadge = (st) => { const [c, l] = ASB_STATUS[st] || ['badge-neutral', st]; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const s1 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  async function loadAsbify(fresh) {
    if (!$('asb-from').value) setAsbRange(6);
    $('asb-info').textContent = fresh ? 'Rechecking unpaid checkouts with Asbify...' : 'Loading...';
    try {
      const r = await Api.get(`/admin/asbify/transactions?${qs({ ...asbFilters(), page: asbState.page, limit: 25, refresh: fresh ? '1' : '' })}`);
      const s = r.stats;
      asbState.pages = r.pages; asbState.page = r.page;

      const nc = $('asb-notcredited');
      if (s.notCredited.count > 0) {
        nc.style.display = 'block';
        nc.innerHTML = `<strong>${s1(s.notCredited.count, 'payment')} (${formatNaira(s.notCredited.sum)}) reached Asbify but ${s.notCredited.count === 1 ? 'was' : 'were'} not credited.</strong> Find ${s.notCredited.count === 1 ? 'it' : 'them'} below, marked "Not credited", and press <strong>Credit now</strong> (checkouts) or <strong>Credit</strong> (transfers into an account number no customer had).`;
      } else nc.style.display = 'none';

      const n = s.notices || {};
      $('asb-stats').innerHTML =
        statCard('Total received', formatNaira(s.received.sum), `${s1(s.received.count, 'payment')} credited or paid`) +
        statCard('Permanent account transfers', formatNaira(s.deposits.sum), `${s1(s.deposits.count, 'transfer')} · fees kept ${formatNaira(s.deposits.fees)}`) +
        statCard('Checkouts paid', formatNaira(s.checkouts.sum), s1(s.checkouts.count, 'checkout')) +
        statCard('Not credited', formatNaira(s.notCredited.sum), s1(s.notCredited.count, 'payment')) +
        statCard('Waiting for payment', formatNaira(s.waiting.sum), `${s1(s.waiting.count, 'checkout')} not paid yet`) +
        statCard('Notices from Asbify', String((n.credited || 0) + (n.duplicate || 0) + (n.ignored || 0) + (n.checkout || 0) + (n.error || 0)),
          `${n.duplicate || 0} repeated · ${n.ignored || 0} unmatched${n.rejected ? ` · <span style="color:var(--danger,#c33)">${n.rejected} rejected (bad signature)</span>` : ''}`);
      $('asb-banks').innerHTML = s.byBank.length
        ? s.byBank.map((b) => `<span class="chip" style="cursor:default;margin:0 6px 6px 0;">${esc(b.bank)}: <strong>${formatNaira(b.sum)}</strong> (${b.count})</span>`).join('')
        : 'Nothing received in this period.';

      $('asb-body').innerHTML = r.transactions.map((t) => {
        const who = t.customerName || t.customerEmail
          ? `${esc(t.customerName || '-')}<small>${esc(t.customerEmail)}</small>`
          : `<span class="muted">No customer</span>`;
        const from = t.kind === 'deposit' ? `<small>${esc([t.payer && `From ${t.payer}`, t.accountNumber && `to ${t.accountNumber}`].filter(Boolean).join(' '))}</small>` : '';
        const site = t.website === 'credited'
          ? '<span class="badge badge-success">Credited</span>' + (t.recordedBy ? `<small>recorded by ${esc(t.recordedBy)}</small>` : '') + (t.forOrder ? `<small>${esc(t.forOrder)}</small>` : '')
          : t.website === 'resolved' ? `<span class="badge badge-success">Credited by hand</span>${t.resolvedBy ? `<small>${esc(t.resolvedBy)}</small>` : ''}`
          : t.website === 'not-credited' ? `<span class="badge badge-danger">Not credited</span>${t.reason ? `<span class="asb-reason">${esc(t.reason)}</span>` : ''}`
          : t.website === 'waiting' ? '<small>Waiting for payment</small>'
          : '<small>Not paid</small>';
        let action = '';
        if (t.kind === 'checkout' && t.website !== 'credited' && t.website !== 'failed') action = `<button class="btn ${t.website === 'not-credited' ? 'btn-primary' : 'btn-soft'} btn-sm" data-asb-recheck="${esc(t.reference)}">${t.website === 'not-credited' ? 'Credit now' : 'Recheck'}</button>`;
        if (t.noticeId && t.website === 'not-credited') action = `<button class="btn btn-primary btn-sm" data-asb-credit="${esc(t.noticeId)}" data-acct="${esc(t.accountNumber)}" data-ref="${esc(t.reference)}" data-amount="${esc(t.received)}" data-payer="${esc(t.payer)}">Credit</button>`;
        return `<tr>
          <td>${fmtDate(t.at)}</td>
          <td>${t.kind === 'deposit' ? esc(t.bank) : 'Checkout'}${from}</td>
          <td>${who}</td>
          <td>${formatNaira(t.received)}${t.fee ? `<small>fee ${formatNaira(t.fee)} · credited ${formatNaira(t.amount)}</small>` : ''}</td>
          <td>${asbBadge(t.asbifyStatus)}</td>
          <td>${site}</td>
          <td><span class="asb-ref">${esc(t.reference)}</span>${t.asbifyRef ? `<small class="asb-ref">${esc(t.asbifyRef)}</small>` : ''}</td>
          <td>${action}</td>
        </tr>`;
      }).join('');
      $('asb-empty').style.display = r.transactions.length ? 'none' : 'block';
      $('asb-info').textContent = `${s1(r.total, 'transaction')}, ${r.range.from} to ${r.range.to}. Updated ${new Date(r.fetchedAt).toLocaleTimeString('en-NG')}.`
        + (r.live ? '' : ' Asbify is in test mode (keys not set), so checkout statuses are not real.')
        + (r.checkedLive ? ` ${s1(r.checkedLive, 'unpaid checkout')} checked live with Asbify.` : '');
      renderPager('asb-pager', asbState, r.total, () => loadAsbify(false));
    } catch (err) {
      $('asb-info').textContent = err.message;
      toast(err.message, 'error');
    }
  }

  const openRecord = (v = {}) => {
    $('asb-r-acct').value = v.acct || ''; $('asb-r-ref').value = v.ref || ''; $('asb-r-amount').value = v.amount || ''; $('asb-r-payer').value = v.payer || ''; $('asb-r-notice').value = v.notice || '';
    $('asb-record').hidden = false;
    $('asb-record').scrollIntoView({ behavior: 'smooth', block: 'center' });
    (v.acct ? $('asb-r-acct') : $('asb-r-acct')).focus();
    if (v.notice) $('asb-r-hint').textContent = 'Asbify sent this notice, but the account number did not match a customer. Check the account number against the customer\'s permanent account before crediting.';
    else $('asb-r-hint').textContent = 'The usual permanent account fee is taken off, the same as an automatic credit.';
  };
  $('asb-record-open').addEventListener('click', () => ($('asb-record').hidden ? openRecord() : ($('asb-record').hidden = true)));
  $('asb-r-cancel').addEventListener('click', () => { $('asb-record').hidden = true; });
  $('asb-record').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { accountNumber: $('asb-r-acct').value.trim(), reference: $('asb-r-ref').value.trim(), amount: $('asb-r-amount').value.trim(), payer: $('asb-r-payer').value.trim(), noticeId: $('asb-r-notice').value };
    if (!confirm(`Credit ₦${body.amount} received in account ${body.accountNumber} (Asbify ref ${body.reference})?\n\nOnly do this after you have seen the transfer on your Asbify dashboard.`)) return;
    $('asb-r-save').disabled = true;
    try {
      const r = await Api.post('/admin/asbify/deposits/record', body);
      toast(r.message);
      $('asb-record').hidden = true;
      loadAsbify(false);
    } catch (err) { toast(err.message, 'error'); }
    finally { $('asb-r-save').disabled = false; }
  });
  $('asb-body').addEventListener('click', async (e) => {
    const c = e.target.closest('[data-asb-credit]');
    if (c) return openRecord({ acct: c.dataset.acct, ref: c.dataset.ref, amount: c.dataset.amount, payer: c.dataset.payer, notice: c.dataset.asbCredit });
    const b = e.target.closest('[data-asb-recheck]');
    if (!b) return;
    b.disabled = true;
    try { const r = await Api.post(`/admin/payments/${encodeURIComponent(b.dataset.asbRecheck)}/recheck`, {}); toast(r.message, r.state === 'success' ? undefined : 'error'); loadAsbify(true); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  });
  $('asb-ranges').addEventListener('click', (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    document.querySelectorAll('#asb-ranges .chip').forEach((x) => x.classList.toggle('active', x === b));
    setAsbRange(Number(b.dataset.range));
    asbState.page = 1; loadAsbify(false);
  });
  $('asb-apply').addEventListener('click', () => { document.querySelectorAll('#asb-ranges .chip').forEach((x) => x.classList.remove('active')); asbState.page = 1; loadAsbify(false); });
  $('asb-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { asbState.page = 1; loadAsbify(false); } });
  ['asb-kind', 'asb-status'].forEach((id) => $(id).addEventListener('change', () => { asbState.page = 1; loadAsbify(false); }));
  $('asb-refresh').addEventListener('click', () => { asbState.page = 1; loadAsbify(true); });
  $('asb-export').addEventListener('click', () => Api.download(`/admin/asbify/transactions.csv?${qs(asbFilters())}`, 'asbify-transactions.csv').catch((err) => toast(err.message, 'error')));

  // Asbify / Flutterwave tabs (Asbify first)
  const flwLoaded = { done: false };
  function showGateway(gw) {
    gwTab = gw;
    document.querySelectorAll('.gw-tab').forEach((t) => t.classList.toggle('active', t.dataset.gw === gw));
    $('gw-asbify').hidden = gw !== 'asbify';
    $('gw-flutterwave').hidden = gw !== 'flutterwave';
    if (gw === 'asbify') loadAsbify(false);
    else { flwLoaded.done = true; loadPayments(false); }
  }
  document.querySelectorAll('.gw-tab').forEach((t) => t.addEventListener('click', () => showGateway(t.dataset.gw)));
  loaders.payments = () => showGateway(gwTab);

  // =================================================== AIRTIME TO CASH SETUP ====
  const A2C_LINES = ['mtn', 'airtel', 'glo', '9mobile'];
  function previewA2c() {
    const on = A2C_LINES.filter((n) => $(`a2c-line-${n}`).value.trim()).map((n) => NETWORK_NAMES[n]);
    const rate = Number($('a2c-setup-rate').value) || 0;
    $('a2c-setup-preview').innerHTML = on.length
      ? `Customers will see: <strong>${on.join(', ')}</strong>. A customer sending ₦1,000 of airtime is paid <strong>${formatNaira(1000 * rate / 100)}</strong>.`
      : '<strong>No network has a number yet</strong>, so customers cannot use airtime to cash in manual mode.';
  }
  async function loadA2cSetup() {
    try {
      const r = await Api.get('/admin/a2c-setup');
      A2C_LINES.forEach((n) => { $(`a2c-line-${n}`).value = r.lines[n] || ''; });
      $('a2c-setup-rate').value = r.ratePercent;
      previewA2c();
    } catch (err) { toast(err.message, 'error'); }
  }
  A2C_LINES.forEach((n) => $(`a2c-line-${n}`).addEventListener('input', previewA2c));
  $('a2c-setup-rate').addEventListener('input', previewA2c);
  $('a2c-setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const lines = Object.fromEntries(A2C_LINES.map((n) => [n, $(`a2c-line-${n}`).value.trim()]));
      const r = await Api.put('/admin/a2c-setup', { lines, ratePercent: Number($('a2c-setup-rate').value) });
      toast(r.message);
      loadA2cSetup();
    } catch (err) { toast(err.message, 'error'); }
  });
  loaders.a2csetup = loadA2cSetup;

  // =================================================== PRICING ====
  async function loadPricing() {
    try {
      const { pricing: p } = await Api.get('/admin/pricing');
      $('markup-airtime').value = p.airtime.markupPercent;
      $('markup-data').value = p.data.markupPercent;
      $('markup-electricity').value = p.electricity.markupPercent;
      $('markup-cable').value = p.cable.markupPercent;
      $('exam-fee').value = p.exam.flatFee;
      $('a2c-rate').value = p.airtimeToCash.ratePercent;
      $('min-withdrawal').value = p.withdrawal.minAmount;
    } catch (err) { toast(err.message, 'error'); }
  }
  $('pricing-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await Api.put('/admin/pricing', {
        airtime: { markupPercent: Number($('markup-airtime').value) },
        data: { markupPercent: Number($('markup-data').value) },
        electricity: { markupPercent: Number($('markup-electricity').value) },
        cable: { markupPercent: Number($('markup-cable').value) },
        exam: { flatFee: Number($('exam-fee').value) },
        airtimeToCash: { ratePercent: Number($('a2c-rate').value) },
        withdrawal: { minAmount: Number($('min-withdrawal').value) }
      });
      toast('Pricing saved.');
      loadPriceLists();
    } catch (err) { toast(err.message, 'error'); }
  });
  // ---- Price lists: supplier price vs your website price ----
  // Each fixed-price plan has a "Your price" box. Empty = use the markup; the % is worked out from what you type.
  const pct = (price, cost) => (cost > 0 ? ((price - cost) / cost) * 100 : 0);
  function plTable(rows, showType) {
    if (!rows.length) return '<p class="muted">The supplier returned nothing for this list.</p>';
    return `<div class="table-scroll"><table class="tx-table compact pl-table"><thead><tr><th>ID</th><th>Name</th>${showType ? '<th>Type</th>' : ''}<th>Supplier price</th><th>Your price (₦)</th><th>Markup</th><th>Your profit</th></tr></thead><tbody>
      ${rows.map((p) => {
        const orig = p.custom || p.belowCost ? String(p.setPrice) : '';
        return `<tr data-key="${esc(p.kind)}:${esc(p.id)}" data-cost="${p.supplierPrice}" data-markup-price="${p.markupPrice}" data-orig="${esc(orig)}">
          <td class="mono">${esc(p.id)}</td><td>${esc(p.name)}</td>${showType ? `<td>${esc(titleCase(p.category || ''))}</td>` : ''}
          <td>${formatNaira(p.supplierPrice)}</td>
          <td><input class="pl-price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(orig)}" placeholder="${p.markupPrice}" aria-label="Your price for ${esc(p.name)}" />
            <small class="pl-note">${p.belowCost ? '<span class="pl-warn">Below supplier price: markup price used</span>' : p.custom ? 'Your price' : 'Markup price'}</small></td>
          <td class="pl-pct">${pct(p.price, p.supplierPrice).toFixed(1)}%</td>
          <td class="pl-profit">${formatNaira(p.price - p.supplierPrice)}</td>
        </tr>`;
      }).join('')}
    </tbody></table></div>`;
  }
  function plRowUpdate(tr) {
    const cost = Number(tr.dataset.cost);
    const typed = tr.querySelector('.pl-price').value.trim();
    const n = Number(typed);
    const below = typed !== '' && n < cost;
    const price = typed === '' || below || !(n > 0) ? Number(tr.dataset.markupPrice) : n;
    tr.querySelector('.pl-pct').textContent = `${pct(price, cost).toFixed(1)}%`;
    tr.querySelector('.pl-profit').textContent = formatNaira(price - cost);
    tr.querySelector('.pl-note').innerHTML = below ? '<span class="pl-warn">Below supplier price: markup price used</span>' : typed === '' ? 'Markup price' : 'Your price';
    tr.classList.toggle('pl-changed', typed !== tr.dataset.orig);
    const changed = document.querySelectorAll('#price-lists tr.pl-changed').length;
    $('pl-save').disabled = !changed;
    $('pl-save').textContent = changed ? `Save ${changed} price${changed === 1 ? '' : 's'}` : 'Save plan prices';
  }
  $('price-lists').addEventListener('input', (e) => { if (e.target.classList.contains('pl-price')) plRowUpdate(e.target.closest('tr')); });
  $('pl-save').addEventListener('click', async () => {
    const prices = {};
    document.querySelectorAll('#price-lists tr.pl-changed').forEach((tr) => { const v = tr.querySelector('.pl-price').value.trim(); prices[tr.dataset.key] = v === '' ? null : Number(v); });
    if (!Object.keys(prices).length) return;
    $('pl-save').disabled = true;
    try {
      const r = await Api.put('/admin/pricing/plans', { prices });
      toast(r.message);
      if (r.warning) toast(r.warning, 'error');
      loadPriceLists();
    } catch (err) { toast(err.message, 'error'); $('pl-save').disabled = false; }
  });

  const plBox = (title, sub, inner, open) => `<details class="pl-box" ${open ? 'open' : ''}><summary><strong>${esc(title)}</strong><small>${esc(sub)}</small></summary><div class="pl-inner">${inner}</div></details>`;

  async function loadPriceLists() {
    $('price-lists').innerHTML = '<p class="muted">Loading the supplier\'s lists...</p>';
    $('pl-save').disabled = true;
    $('pl-save').textContent = 'Save plan prices';
    try {
      const c = await Api.get('/admin/pricing/catalog');
      const m = c.markups;
      if (c.basis) {
        const b = c.basis;
        const when = b.readAt ? new Date(b.readAt).toLocaleString() : '';
        $('pl-basis').textContent = b.pricingPage
          ? `Data and exam prices come from the "${b.column}" column of arrifqubundle.com/pricing (${b.matched} of ${b.total} data plans matched, read ${when}). Any others, and all cable prices, come from the supplier's API.${b.pageError ? ` Last refresh failed: ${b.pageError}` : ''}`
          : `Warning: the pricing page could not be used, so these are the API's prices for account type "${b.accountType || 'unknown'}" and may be higher than you really pay.${b.pageError ? ` Reason: ${b.pageError}` : ''}`;
      }
      const examples = (rows, pct) => `<table class="tx-table compact"><thead><tr><th>Customer buys</th><th>Customer pays (+${pct}%)</th><th>Your profit</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${formatNaira(r.face)}</td><td><strong>${formatNaira(r.price)}</strong></td><td>${formatNaira(r.price - r.face)}</td></tr>`).join('')}</tbody></table>`;
      const nets = `<table class="tx-table compact"><thead><tr><th>Network</th><th>Supplier ID</th></tr></thead><tbody>${c.networks.map((n) => `<tr><td>${esc(n.label)}</td><td class="mono">${esc(n.id ?? 'not found')}</td></tr>`).join('')}</tbody></table>`;
      const dataInner = Object.keys(NETWORK_NAMES).map((n) => plBox(`${NETWORK_NAMES[n]} data plans`, `${c.data[n].length} plans`, plTable(c.data[n], true))).join('');
      const cableInner = ['dstv', 'gotv', 'startimes'].map((n) => plBox(n.toUpperCase(), `${c.cable[n].length} packages`, plTable(c.cable[n], false))).join('');
      const discoRows = `<table class="tx-table compact"><thead><tr><th>ID</th><th>Electricity company</th></tr></thead><tbody>${c.discos.map((d) => `<tr><td class="mono">${esc(d.id)}</td><td>${esc(d.name)}</td></tr>`).join('')}</tbody></table>`;
      $('price-lists').innerHTML =
        plBox('Airtime', `markup ${m.airtime}%`, `<p class="muted">Airtime has no fixed price list: customers type any amount. Your markup is added to whatever they type. Networks and their supplier IDs:</p>${nets}<p class="muted" style="margin-top:12px;">Examples at your saved markup:</p>${examples(c.airtimeExamples, m.airtime)}`) +
        plBox('Data plans', `markup ${m.data}%`, dataInner) +
        plBox('Cable subscriptions', `markup ${m.cable}%`, cableInner) +
        plBox('Electricity', `markup ${m.electricity}%`, `<p class="muted">Electricity has no fixed price list either: customers type the amount. Companies and their supplier IDs:</p>${discoRows}<p class="muted" style="margin-top:12px;">Examples at your saved markup:</p>${examples(c.electricityExamples, m.electricity)}`) +
        plBox('Exam PINs', `flat fee ${formatNaira(m.examFlatFee)}`, plTable(c.exam, false));
    } catch (err) {
      $('price-lists').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    }
  }
  loaders.pricing = () => { loadPricing(); loadPriceLists(); };

  // =================================================== ANNOUNCEMENTS ====
  const annBody = () => ({
    audience: $('ann-audience').value,
    email: $('ann-email').value.trim(),
    title: $('ann-title').value.trim(),
    message: $('ann-message').value.trim(),
    buttonText: $('ann-btn-text').value.trim(),
    buttonUrl: $('ann-btn-url').value.trim(),
    sendEmail: $('ann-email-on').checked,
    sendPopup: $('ann-popup-on').checked
  });

  function renderPreview() {
    $('prev-title').textContent = $('ann-title').value.trim() || 'Your title';
    $('prev-message').innerHTML = esc($('ann-message').value.trim() || 'Your message appears here.').replace(/\n/g, '<br>');
    const t = $('ann-btn-text').value.trim();
    $('prev-btn').style.display = t ? 'inline-block' : 'none';
    $('prev-btn').textContent = t;
    $('ann-count').textContent = `${$('ann-message').value.length} / 2000`;
  }
  ['ann-title', 'ann-message', 'ann-btn-text'].forEach((id) => $(id).addEventListener('input', renderPreview));

  let audienceCount = 0;
  async function refreshAudience() {
    const one = $('ann-audience').value === 'user';
    $('ann-email-field').style.display = one ? 'block' : 'none';
    try {
      const email = one ? $('ann-email').value.trim() : '';
      if (one && !email) { $('ann-audience-hint').textContent = ''; audienceCount = 0; return; }
      const r = await Api.get(`/admin/announcements/audience${one ? `?email=${encodeURIComponent(email)}` : ''}`);
      audienceCount = r.count;
      $('ann-audience-hint').textContent = one
        ? (r.count ? `Found: ${r.name}` : 'No customer has this email.')
        : `This will reach ${r.count} customer${r.count === 1 ? '' : 's'} (verified and not suspended).`;
    } catch (e) { /* ignore */ }
  }
  $('ann-audience').addEventListener('change', refreshAudience);
  $('ann-email').addEventListener('change', refreshAudience);

  async function loadAnnouncements() {
    renderPreview();
    refreshAudience();
    try {
      const { announcements } = await Api.get('/admin/announcements');
      $('ann-body').innerHTML = announcements.map((a) => `
        <tr>
          <td>${fmtDate(a.createdAt)}</td>
          <td><strong>${esc(a.title)}</strong><small>${esc(String(a.message).slice(0, 80))}${a.message.length > 80 ? '...' : ''}</small></td>
          <td>${a.audience === 'all' ? 'All customers' : esc(a.targetEmail)}<small>${a.stats?.recipients ?? 0} customer(s)</small></td>
          <td>${a.sendEmail ? `${a.stats?.emailsSent ?? 0} sent${a.stats?.emailsFailed ? `, <span style="color:var(--danger)">${a.stats.emailsFailed} failed</span>` : ''}` : 'off'}</td>
          <td>${a.sendPopup ? a.stats?.popups ?? 0 : 'off'}</td>
          <td>${esc(a.createdBy?.email || '')}</td>
          <td>${a.status === 'done' ? badge('success') : '<span class="badge badge-neutral">sending</span>'}</td>
        </tr>`).join('');
      $('ann-empty').style.display = announcements.length ? 'none' : 'block';
      return announcements;
    } catch (err) { toast(err.message, 'error'); return []; }
  }

  $('ann-test').addEventListener('click', async () => {
    try { const r = await Api.post('/admin/announcements/test', annBody()); toast(r.message); }
    catch (err) { toast(err.message, 'error'); }
  });

  $('ann-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = annBody();
    await refreshAudience();
    if (!audienceCount) return toast(body.audience === 'user' ? 'No customer has that email.' : 'There are no customers to send to.', 'error');
    const how = [body.sendEmail && 'email', body.sendPopup && 'popup'].filter(Boolean).join(' + ');
    if (!confirm(`Send "${body.title}" to ${audienceCount} customer${audienceCount === 1 ? '' : 's'} by ${how}?\n\nThis cannot be undone.`)) return;
    try {
      const r = await Api.post('/admin/announcements', body);
      toast(r.message);
      $('ann-form').reset();
      renderPreview();
      refreshAudience();
      // watch the sending progress for a while
      let tries = 0;
      const timer = setInterval(async () => {
        const list = await loadAnnouncements();
        tries += 1;
        if (tries > 20 || !list.some((a) => a.status !== 'done')) clearInterval(timer);
      }, 4000);
      loadAnnouncements();
    } catch (err) { toast(err.message, 'error'); }
  });
  loaders.announcements = loadAnnouncements;

  // =================================================== LOGS ====
  const logState = { page: 1, pages: 1 };
  const logFilters = () => ({ q: $('log-q').value.trim(), category: $('log-category').value, level: $('log-level').value, from: $('log-from').value, to: $('log-to').value });
  async function loadLogs() {
    try {
      const r = await Api.get(`/admin/logs?${qs({ ...logFilters(), page: logState.page, limit: 50 })}`);
      logState.pages = r.pages; logState.page = r.page;
      $('logs-body').innerHTML = r.logs.map((l, i) => `
        <tr class="clickable" data-i="${i}">
          <td>${fmtDate(l.createdAt)}</td>
          <td><span class="pill ${esc(l.level)}">${esc(l.level)}</span></td>
          <td>${esc(l.category)}</td>
          <td>${esc(l.message)}<small>${esc(l.action)}</small></td>
          <td>${esc(l.userEmail || '')}${l.actorEmail ? `<small>by admin ${esc(l.actorEmail)}</small>` : ''}${l.ip ? `<small>${esc(l.ip)}</small>` : ''}</td>
        </tr>
        <tr class="log-detail" id="logd-${i}"><td colspan="5">${esc(JSON.stringify(l.meta || {}, null, 2))}</td></tr>`).join('');
      $('logs-empty').style.display = r.logs.length ? 'none' : 'block';
      renderPager('logs-pager', logState, r.total, loadLogs);
    } catch (err) { toast(err.message, 'error'); }
  }
  $('logs-body').addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-i]');
    if (row) $(`logd-${row.dataset.i}`)?.classList.toggle('open');
  });
  $('log-apply').addEventListener('click', () => { logState.page = 1; loadLogs(); });
  $('log-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { logState.page = 1; loadLogs(); } });
  $('log-reset').addEventListener('click', () => { ['log-q', 'log-category', 'log-level', 'log-from', 'log-to'].forEach((i) => ($(i).value = '')); logState.page = 1; loadLogs(); });
  $('log-export').addEventListener('click', () => Api.download(`/admin/logs.csv?${qs(logFilters())}`, 'activity-log.csv').catch((e) => toast(e.message, 'error')));
  loaders.logs = loadLogs;

  // =================================================== SYSTEM ====
  async function loadSystem() {
    try {
      const { checks } = await Api.get('/admin/system');
      $('system-checks').innerHTML = checks.map((c) => `
        <div class="check-row"><span class="left"><span class="dot ${c.ok ? '' : 'bad'}"></span>${esc(c.label)}</span><span class="val">${esc(c.value)}</span></div>`).join('');
    } catch (err) { toast(err.message, 'error'); }
  }
  $('system-refresh').addEventListener('click', loadSystem);
  loaders.system = loadSystem;

  // ---------- start ----------
  renderUser();
  refreshUser();
  // links in alert emails look like admin.html#withdrawals
  const startView = (location.hash || '').replace('#', '');
  if (startView && $(`view-${startView}`)) showView(startView); else loadOverview();
  window.addEventListener('hashchange', () => { const v = (location.hash || '').replace('#', ''); if (v && $(`view-${v}`)) showView(v); });
})();
