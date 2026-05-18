/* ═══════════════════════════════════════════════════════════
   Vintage808 Admin — overview.js
   Dashboard stats, best sellers, top customers
═══════════════════════════════════════════════════════════ */

window.loadOverview = async function() {
  try {
    const res  = await api('/admin/dashboard');
    const data = res.data;

    document.getElementById('ov-revenue').textContent     = fmt(data.totalRevenue);
    document.getElementById('ov-revenue-sub').textContent = `All time · ${data.totalOrders} orders`;
    document.getElementById('ov-users').textContent       = data.totalUsers.toLocaleString();

    const avg = data.totalOrders > 0 ? data.totalRevenue / data.totalOrders : 0;
    document.getElementById('ov-avg').textContent     = fmt(avg);
    document.getElementById('ov-avg-sub').textContent = `Across ${data.totalOrders} orders`;

    renderBestSellers(data.topProducts   || []);
    renderTopCustomers(data.topCustomers || []);
  } catch {
    showError('Failed to load overview');
  }
};

function renderBestSellers(products) {
  const el = document.getElementById('bestsellers-list');
  if (!el) return;

  if (!products.length) {
    el.innerHTML = '<div class="empty-state">No data yet</div>';
    return;
  }

  const maxRev = Math.max(...products.map(p => p.revenue || 0)) || 1;
  el.innerHTML = products.map((p, i) => `
    <div class="bestseller-row">
      <div class="bestseller-rank">${i + 1}</div>
      <div class="bestseller-swatch">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
      </div>
      <div class="bestseller-info">
        <div class="bestseller-name">${esc(p.name || p._id)}</div>
        <div class="bestseller-units">${p.units || p.count || 0} units sold</div>
        <div class="bestseller-bar-wrap">
          <div class="bestseller-bar" style="width:${Math.round((p.revenue || 0) / maxRev * 100)}%"></div>
        </div>
      </div>
      <div class="bestseller-rev">${fmt(p.revenue || 0)}</div>
    </div>
  `).join('');
}

function renderTopCustomers(customers) {
  const el = document.getElementById('top-customers-list');
  if (!el) return;

  // If API didn't return top customers, compute from local state
  if (!customers.length) {
    const computed = _users
      .filter(u => u.role === 'user')
      .map(u => ({
        name:       u.name || u.email,
        email:      u.email,
        spend:      _orders
          .filter(o => String(o.userId) === String(u._id) && o.orderStatus !== 'cancelled')
          .reduce((s, o) => s + (o.total || 0), 0),
        orderCount: _orders.filter(o => String(o.userId) === String(u._id)).length,
      }))
      .sort((a, b) => b.spend - a.spend)
      .slice(0, 5);

    if (!computed.length || computed.every(c => c.spend === 0)) {
      el.innerHTML = '<div class="empty-state">No customer data yet</div>';
      return;
    }

    el.innerHTML = computed.map(u => `
      <div class="top-customer-row">
        <div class="tc-avatar">${initials(u.name)}</div>
        <div>
          <div class="tc-name">${esc(u.name)}</div>
          <div class="tc-orders">${u.orderCount} order${u.orderCount !== 1 ? 's' : ''}</div>
        </div>
        <div class="tc-spend">${u.spend > 0 ? fmt(u.spend) : '—'}</div>
      </div>
    `).join('');
    return;
  }

  el.innerHTML = customers.map(u => `
    <div class="top-customer-row">
      <div class="tc-avatar">${initials(u.name)}</div>
      <div>
        <div class="tc-name">${esc(u.name || u.email)}</div>
        <div class="tc-orders">${u.orderCount || 0} orders</div>
      </div>
      <div class="tc-spend">${fmt(u.totalSpend || u.spend || 0)}</div>
    </div>
  `).join('');
}