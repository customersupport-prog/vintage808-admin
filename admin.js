/* ═══════════════════════════════════════════════════════════
   Vintage808 — Admin JS
   Sections: auth, overview, orders, products, users, settings
   Panels: order detail, customer profile, product detail
   Modals: fulfillment, product
═══════════════════════════════════════════════════════════ */

const API = 'https://vintage808-api-six.vercel.app/api';
let TOKEN = localStorage.getItem('admin_token') || null;

/* ─── Helpers ─────────────────────────────────────────────── */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Request failed');
  return data;
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

function fmt(n)     { return 'R' + Number(n || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtDate(d) { return new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }); }
function initials(name) { return (name || '??').split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase(); }

function badgeHtml(type, text) {
  return `<span class="badge badge-${esc(type)}"><span class="badge-dot"></span>${esc(text)}</span>`;
}

function statusBadge(s) {
  const labels = { pending: 'Pending', confirmed: 'Confirmed', processing: 'Processing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
  return badgeHtml(s, labels[s] || s);
}

function roleBadge(role) {
  if (role === 'superadmin') return badgeHtml('superadmin', 'Super Admin');
  if (role === 'admin')      return badgeHtml('admin', 'Admin');
  return badgeHtml('customer', 'Customer');
}

function showNotice(msg, type = 'green') {
  const el = document.createElement('div');
  el.className = `notice ${type}`;
  el.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9999;animation:fadeUp .2s ease';
  el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> ${esc(msg)}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

function showError(msg) { showNotice(msg, 'red'); }

/* ─── State ───────────────────────────────────────────────── */
let _orders   = [];
let _users    = [];
let _products = [];

let _orderFilter      = 'all';
let _userFilter       = 'all';
let _productFilter    = 'all';
let _productView      = 'grid';
let _currentFulfillId = null;
let _editingProductId = null;
let _pmImages         = [];

/* ═══════════════════════════════════════════════════════════
   AUTH
═══════════════════════════════════════════════════════════ */
async function tryAutoLogin() {
  if (!TOKEN) return;
  try {
    const me   = await api('/auth/me');
    const user = me.user || me.data || {};
    if (!['admin', 'superadmin'].includes(user.role)) throw new Error('not admin');
    showApp(user);
    loadAll();
  } catch {
    localStorage.removeItem('admin_token');
    TOKEN = null;
  }
}

document.getElementById('auth-btn').addEventListener('click', async () => {
  const email    = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errEl    = document.getElementById('auth-error');
  const btn      = document.getElementById('auth-btn');

  errEl.style.display = 'none';
  if (!email || !password) { errEl.textContent = 'Please enter email and password.'; errEl.style.display = 'block'; return; }

  btn.disabled = true; btn.textContent = 'Signing in…';

  try {
    const res  = await api('/auth/login', { method: 'POST', body: { email, password } });
    TOKEN      = res.token || res.data?.token;
    const user = res.user  || res.data?.user || {};

    if (!['admin', 'superadmin'].includes(user.role)) {
      TOKEN = null;
      errEl.textContent = 'Access denied. Admins only.';
      errEl.style.display = 'block';
      return;
    }

    localStorage.setItem('admin_token', TOKEN);
    showApp(user);
    loadAll();
  } catch (e) {
    errEl.textContent = e.message || 'Login failed.';
    errEl.style.display = 'block';
  } finally {
    btn.disabled = false; btn.textContent = 'Sign in';
  }
});

document.getElementById('auth-email').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('auth-password').focus(); });
document.getElementById('auth-password').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('auth-btn').click(); });

function showApp(user) {
  document.getElementById('auth-screen').style.display      = 'none';
  document.getElementById('app').style.display              = 'flex';
  document.getElementById('sidebar-admin-name').textContent = user.name || user.email || 'Admin';
}

document.getElementById('logout-btn')?.addEventListener('click', () => {
  localStorage.removeItem('admin_token');
  TOKEN = null;
  location.reload();
});

/* ═══════════════════════════════════════════════════════════
   NAVIGATION
═══════════════════════════════════════════════════════════ */
document.querySelectorAll('.nav-item[data-section]').forEach(item => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    item.classList.add('active');
    const sec = item.dataset.section;
    document.getElementById('section-' + sec).classList.add('active');
    document.getElementById('topbar-title').textContent = item.textContent.trim().replace(/\d+/g, '').trim();
  });
});

/* ═══════════════════════════════════════════════════════════
   LOAD ALL
═══════════════════════════════════════════════════════════ */
async function loadAll() {
  await Promise.allSettled([loadOverview(), loadOrders(), loadUsers(), loadProducts()]);
  fillMiniStats();
}

function fillMiniStats() {
  const topSpend = _users
    .map(u => _orders.filter(o => String(o.userId) === String(u._id) && o.orderStatus !== 'cancelled').reduce((s, o) => s + (o.total || 0), 0))
    .sort((a, b) => b - a)[0] || 0;
  const topEl = document.getElementById('ov-top-spend');
  if (topEl) topEl.textContent = fmt(topSpend);

  const fulfilled = _orders.filter(o => o.orderStatus === 'delivered').length;
  const total     = _orders.filter(o => o.orderStatus !== 'cancelled').length;
  const rate      = total > 0 ? Math.round(fulfilled / total * 100) : 0;
  const rateEl    = document.getElementById('ov-fulfil-rate');
  if (rateEl) rateEl.textContent = rate + '%';

  const ordersEl = document.getElementById('ov-orders');
  if (ordersEl) ordersEl.textContent = _orders.length.toLocaleString();
}

/* ═══════════════════════════════════════════════════════════
   OVERVIEW
═══════════════════════════════════════════════════════════ */
async function loadOverview() {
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
  } catch { showError('Failed to load overview'); }
}

function renderBestSellers(products) {
  const el = document.getElementById('bestsellers-list');
  if (!products.length) { el.innerHTML = '<div class="empty-state">No data yet</div>'; return; }
  const maxRev = Math.max(...products.map(p => p.revenue || 0)) || 1;
  el.innerHTML = products.map((p, i) => `
    <div class="bestseller-row">
      <div class="bestseller-rank">${i + 1}</div>
      <div class="bestseller-info">
        <div class="bestseller-name">${esc(p.name || p._id)}</div>
        <div class="bestseller-units">${p.units || p.count || 0} units sold</div>
        <div class="bestseller-bar-wrap"><div class="bestseller-bar" style="width:${Math.round((p.revenue || 0) / maxRev * 100)}%"></div></div>
      </div>
      <div class="bestseller-rev">${fmt(p.revenue || 0)}</div>
    </div>`).join('');
}

function renderTopCustomers(customers) {
  const el = document.getElementById('top-customers-list');
  if (!customers.length) {
    const computed = _users
      .filter(u => u.role === 'user')
      .map(u => ({
        name:       u.name || u.email,
        spend:      _orders.filter(o => String(o.userId) === String(u._id) && o.orderStatus !== 'cancelled').reduce((s, o) => s + (o.total || 0), 0),
        orderCount: _orders.filter(o => String(o.userId) === String(u._id)).length,
      }))
      .sort((a, b) => b.spend - a.spend).slice(0, 5);

    if (!computed.length || computed.every(c => c.spend === 0)) {
      el.innerHTML = '<div class="empty-state">No customer data yet</div>';
      return;
    }
    el.innerHTML = computed.map(u => `
      <div class="top-customer-row">
        <div class="tc-avatar">${initials(u.name)}</div>
        <div><div class="tc-name">${esc(u.name)}</div><div class="tc-orders">${u.orderCount} order${u.orderCount !== 1 ? 's' : ''}</div></div>
        <div class="tc-spend">${u.spend > 0 ? fmt(u.spend) : '—'}</div>
      </div>`).join('');
    return;
  }
  el.innerHTML = customers.map(u => `
    <div class="top-customer-row">
      <div class="tc-avatar">${initials(u.name)}</div>
      <div><div class="tc-name">${esc(u.name || u.email)}</div><div class="tc-orders">${u.orderCount || 0} orders</div></div>
      <div class="tc-spend">${fmt(u.totalSpend || u.spend || 0)}</div>
    </div>`).join('');
}

/* ═══════════════════════════════════════════════════════════
   ORDERS
═══════════════════════════════════════════════════════════ */
async function loadOrders() {
  try {
    const res = await api('/admin/orders');
    _orders   = res.data || [];
    updateOrderBadgeCounts();
    renderOrdersTable();
  } catch (e) {
    document.getElementById('orders-tbody').innerHTML =
      `<tr><td colspan="8" class="empty-state" style="color:var(--red)">${esc(e.message)}</td></tr>`;
  }
}

function updateOrderBadgeCounts() {
  const counts = { all: _orders.length };
  ['pending','confirmed','processing','shipped','delivered','cancelled'].forEach(s => {
    counts[s] = _orders.filter(o => (o.orderStatus || o.status) === s).length;
  });
  const nb = document.getElementById('nb-orders');
  if (nb) nb.textContent = (counts.pending || 0) + (counts.confirmed || 0) + (counts.processing || 0);

  document.querySelectorAll('#order-filter-tabs .filter-tab').forEach(tab => {
    const cnt = tab.querySelector('.filter-tab-count');
    if (cnt && counts[tab.dataset.filter] !== undefined) cnt.textContent = counts[tab.dataset.filter];
  });
}

function renderOrdersTable() {
  const search = (document.getElementById('order-search')?.value || '').toLowerCase();
  const rows   = _orders.filter(o => {
    const status = o.orderStatus || o.status || 'pending';
    if (_orderFilter !== 'all' && status !== _orderFilter) return false;
    if (search) {
      return (o.orderNumber || o._id).toLowerCase().includes(search) ||
             (o.customerName  || '').toLowerCase().includes(search)  ||
             (o.customerEmail || '').toLowerCase().includes(search);
    }
    return true;
  });

  const tbody = document.getElementById('orders-tbody');
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">No orders found</div></td></tr>`; return; }

  tbody.innerHTML = rows.map(o => {
    const status   = o.orderStatus || o.status || 'pending';
    const tracking = o.tracking?.number || '';
    const trackHtml = tracking
      ? `<span class="td-mono">${esc(tracking)}</span>`
      : `<span style="color:var(--text-dim);font-family:var(--mono);font-size:10px">—</span>`;

    return `<tr onclick="openOrderPanel('${esc(o._id)}')">
      <td><span class="td-mono">${esc(o.orderNumber || '#' + o._id.slice(-6).toUpperCase())}</span></td>
      <td><div class="td-name">${esc(o.customerName || '—')}</div><div class="td-email">${esc(o.customerEmail || '')}</div></td>
      <td><span class="td-mono">${fmtDate(o.createdAt)}</span></td>
      <td>${o.items?.length || 0} item${o.items?.length !== 1 ? 's' : ''}</td>
      <td><span style="font-family:var(--display);font-size:15px">${fmt(o.total)}</span></td>
      <td>${statusBadge(status)}</td>
      <td>${trackHtml}</td>
      <td onclick="event.stopPropagation()">
        <div class="gap-6">
          <button class="action-btn amber" onclick="openFulfillModal('${esc(o._id)}')">Fulfil</button>
          <button class="action-btn" onclick="openOrderPanel('${esc(o._id)}')">View</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

document.getElementById('order-filter-tabs')?.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  document.querySelectorAll('#order-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  _orderFilter = tab.dataset.filter;
  renderOrdersTable();
});

document.getElementById('order-search')?.addEventListener('input', renderOrdersTable);

/* ─── Order Detail Panel ──────────────────────────────────── */
function openOrderPanel(orderId) {
  const o = _orders.find(x => x._id === orderId);
  if (!o) return;

  document.getElementById('op-id').textContent = o.orderNumber || '#' + o._id.slice(-6).toUpperCase();

  const steps  = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];
  const status = o.orderStatus || o.status || 'pending';
  const cur    = steps.indexOf(status);

  const stepperHtml = `<div class="order-stepper">${steps.map((s, i) => {
    const cls  = i < cur ? 'done' : i === cur ? 'active' : '';
    const line = i < steps.length - 1 ? `<div class="step-line${i < cur ? ' done' : ''}"></div>` : '';
    return `<div class="step ${cls}"><div class="step-dot"></div><div class="step-label">${esc(s)}</div></div>${line}`;
  }).join('')}</div>`;

  const itemsHtml = (o.items || []).map(it => `
    <div class="panel-item-row">
      <div class="item-thumb">
        ${it.image ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" />` : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`}
      </div>
      <div class="item-info">
        <div class="item-name">${esc(it.name)}</div>
        <div class="item-meta">SIZE: ${esc(it.size || '—')} · QTY: ${it.quantity || 1}</div>
      </div>
      <div class="item-price">${fmt(it.price)}</div>
    </div>`).join('');

  const addr    = o.shippingAddress;
  const addrHtml = addr
    ? `${esc(o.customerName || '')}<br>${esc(addr.street || '')}<br>${esc(addr.city || '')}, ${esc(addr.province || '')}<br>${esc(addr.postal || '')}`
    : `<span style="color:var(--text-dim)">No address saved</span>`;
  const tracking = o.tracking || {};

  document.getElementById('op-body').innerHTML = `
    <div><div class="panel-section-title">Status Timeline</div>${stepperHtml}</div>
    <div>
      <div class="panel-section-title">Customer</div>
      <div class="panel-inner">
        <div class="kv-row"><span class="kv-key">Name</span><span class="kv-val">${esc(o.customerName || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Email</span><span class="kv-val mono">${esc(o.customerEmail || '—')}</span></div>
      </div>
    </div>
    <div>
      <div class="panel-section-title">Items (${o.items?.length || 0})</div>
      <div class="panel-inner">
        ${itemsHtml}
        <div class="panel-total-row"><span>Subtotal</span><span>${fmt(o.subtotal || o.total)}</span></div>
        <div class="panel-total-row"><span>Shipping</span><span>${fmt(o.shippingFee || 0)}</span></div>
        <div class="panel-total-row final"><span>Total</span><span>${fmt(o.total)}</span></div>
      </div>
    </div>
    <div>
      <div class="panel-section-title">Fulfilment</div>
      <div class="panel-inner">
        <div class="kv-row"><span class="kv-key">Status</span><span class="kv-val">${statusBadge(status)}</span></div>
        <div class="kv-row"><span class="kv-key">Courier</span><span class="kv-val">${esc(tracking.courier || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Tracking</span><span class="kv-val mono">${esc(tracking.number || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Est. Delivery</span><span class="kv-val">${o.estimatedDelivery ? fmtDate(o.estimatedDelivery) : '—'}</span></div>
      </div>
    </div>
    <div>
      <div class="panel-section-title">Shipping Address</div>
      <div class="panel-inner"><div style="padding:14px 16px;font-size:13px;color:var(--text2);line-height:1.8">${addrHtml}</div></div>
    </div>
    <div style="padding-bottom:8px">
      <button class="btn-primary" style="width:100%" onclick="openFulfillModal('${esc(o._id)}');closePanelOnly()">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
        Update Fulfilment
      </button>
    </div>`;

  document.getElementById('overlay').classList.add('open');
  document.getElementById('order-panel').classList.add('open');
}

/* ─── Fulfillment Modal ───────────────────────────────────── */
function openFulfillModal(orderId) {
  const o = _orders.find(x => x._id === orderId);
  if (!o) return;
  _currentFulfillId = orderId;

  const status   = o.orderStatus || o.status || 'pending';
  const tracking = o.tracking    || {};

  document.getElementById('fm-order-id').textContent = o.orderNumber || '#' + o._id.slice(-6).toUpperCase();
  document.getElementById('fm-status').value         = status === 'cancelled' ? 'processing' : status;
  document.getElementById('fm-courier').value        = tracking.courier || '';
  document.getElementById('fm-tracking').value       = tracking.number  || '';
  document.getElementById('fm-eta').value            = o.estimatedDelivery ? o.estimatedDelivery.slice(0, 10) : '';
  document.getElementById('fm-note').value           = '';

  document.getElementById('fulfill-modal').classList.add('open');
}

function closeFulfillModal() { document.getElementById('fulfill-modal').classList.remove('open'); }

async function submitFulfillment() {
  const o = _orders.find(x => x._id === _currentFulfillId);
  if (!o) return;

  const status   = document.getElementById('fm-status').value;
  const courier  = document.getElementById('fm-courier').value;
  const tracking = document.getElementById('fm-tracking').value;
  const eta      = document.getElementById('fm-eta').value;
  const note     = document.getElementById('fm-note').value;

  try {
    await api(`/admin/orders/${_currentFulfillId}/status`, {
      method: 'PUT',
      body: { status, tracking: { courier, number: tracking }, estimatedDelivery: eta || null, note },
    });
    o.orderStatus = status; o.status = status;
    o.tracking    = { courier, number: tracking };
    o.estimatedDelivery = eta || null;
    closeFulfillModal();
    renderOrdersTable();
    updateOrderBadgeCounts();
    showNotice(`Fulfilment updated — ${o.orderNumber || _currentFulfillId}`);
  } catch (e) {
    showError(e.message || 'Failed to update fulfilment');
  }
}

/* ═══════════════════════════════════════════════════════════
   PRODUCTS
═══════════════════════════════════════════════════════════ */
async function loadProducts() {
  try {
    const res = await api('/admin/products');
    _products = res.data || res.products || [];
    updateProductBadgeCounts();
    renderProducts();
  } catch (e) {
    const g = document.getElementById('product-grid-view');
    const t = document.getElementById('products-tbody');
    if (g) g.innerHTML = `<div class="empty-state" style="color:var(--red)">${esc(e.message)}</div>`;
    if (t) t.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--red)">${esc(e.message)}</td></tr>`;
  }
}

function updateProductBadgeCounts() {
  const counts = {
    all:      _products.length,
    tshirts:  _products.filter(p => p.category === 'tshirts').length,
    shorts:   _products.filter(p => p.category === 'shorts').length,
    hats:     _products.filter(p => p.category === 'hats').length,
    inactive: _products.filter(p => p.status === 'inactive').length,
  };
  const nb = document.getElementById('nb-products');
  if (nb) nb.textContent = counts.all;
  document.querySelectorAll('#product-filter-tabs .filter-tab').forEach(tab => {
    const cnt = tab.querySelector('.filter-tab-count');
    if (cnt && counts[tab.dataset.filter] !== undefined) cnt.textContent = counts[tab.dataset.filter];
  });
}

function getVariants(p) { return p.variants || p.sizeStock || []; }

function getTotalStock(p) {
  const variants = getVariants(p);
  if (variants.length) return variants.reduce((sum, v) => sum + (v.stock ?? v.quantity ?? 0), 0);
  return p.stock || 0;
}

function getFilteredProducts() {
  const search = (document.getElementById('product-search')?.value || '').toLowerCase();
  return _products.filter(p => {
    if (_productFilter === 'tshirts'  && p.category !== 'tshirts')  return false;
    if (_productFilter === 'shorts'   && p.category !== 'shorts')   return false;
    if (_productFilter === 'hats'     && p.category !== 'hats')     return false;
    if (_productFilter === 'inactive' && p.status !== 'inactive')   return false;
    if (search) {
      return (p.name || '').toLowerCase().includes(search) ||
             (p.category || '').toLowerCase().includes(search);
    }
    return true;
  });
}

function renderProducts() { _productView === 'grid' ? renderProductGrid() : renderProductTable(); }

function renderProductGrid() {
  document.getElementById('product-grid-view').style.display  = 'grid';
  document.getElementById('product-table-view').style.display = 'none';
  document.getElementById('view-grid-btn').style.color = 'var(--accent2)';
  document.getElementById('view-list-btn').style.color = '';

  const rows = getFilteredProducts();
  const grid = document.getElementById('product-grid-view');
  if (!rows.length) { grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No products found</div>`; return; }

  grid.innerHTML = rows.map(p => {
    const stock    = getTotalStock(p);
    const stockCls = stock === 0 ? 'red' : 'green';
    const stockLbl = stock === 0 ? 'Out of stock' : 'In stock';
    const featuredBadge = p.isFeatured ? `<span class="badge badge-amber" style="margin-left:4px"><span class="badge-dot"></span>Featured</span>` : '';
    const imgHtml = (p.images && p.images[0])
      ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" style="width:100%;height:140px;object-fit:cover;border-radius:var(--radius) var(--radius) 0 0;" />`
      : `<div style="width:100%;height:140px;background:var(--bg2);border-radius:var(--radius) var(--radius) 0 0;display:flex;align-items:center;justify-content:center;color:var(--text-dim)"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;

    return `<div class="product-card" onclick="openProductPanel('${esc(p._id)}')">
      ${imgHtml}
      <div style="padding:12px">
        <div style="font-size:13px;font-weight:500;color:var(--text);margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div>
        <div style="font-family:var(--mono);font-size:10px;color:var(--text-dim);text-transform:uppercase;margin-bottom:8px">${esc(p.category || '—')}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px">
          <span style="font-family:var(--display);font-size:15px;color:var(--text)">${fmt(p.price)}</span>
          <div style="display:flex;align-items:center;gap:4px">
            <span class="badge badge-${stockCls}"><span class="badge-dot"></span>${stockLbl}</span>
            ${featuredBadge}
          </div>
        </div>
        <div style="display:flex;gap:6px;margin-top:10px" onclick="event.stopPropagation()">
          <button class="action-btn" style="flex:1" onclick="openProductModal('${esc(p._id)}')">Edit</button>
          <button class="action-btn red" onclick="deleteProduct('${esc(p._id)}')">Delete</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderProductTable() {
  document.getElementById('product-grid-view').style.display  = 'none';
  document.getElementById('product-table-view').style.display = 'block';
  document.getElementById('view-grid-btn').style.color = '';
  document.getElementById('view-list-btn').style.color = 'var(--accent2)';

  const rows  = getFilteredProducts();
  const tbody = document.getElementById('products-tbody');
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">No products found</div></td></tr>`; return; }

  tbody.innerHTML = rows.map(p => {
    const stock    = getTotalStock(p);
    const stockCls = stock === 0 ? 'red' : 'delivered';
    const stockLbl = stock === 0 ? 'Out of stock' : 'In stock';
    const imgHtml  = (p.images && p.images[0])
      ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" style="width:32px;height:32px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />`
      : `<div style="width:32px;height:32px;background:var(--bg2);border-radius:4px;border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-dim)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;

    return `<tr onclick="openProductPanel('${esc(p._id)}')">
      <td><div style="display:flex;align-items:center;gap:10px">${imgHtml}<div class="td-name">${esc(p.name)}</div></div></td>
      <td><span class="badge badge-customer">${esc(p.category || '—')}</span></td>
      <td><span style="font-family:var(--display);font-size:15px">${fmt(p.price)}</span></td>
      <td>${stock} units</td>
      <td>${badgeHtml(stockCls, stockLbl)}</td>
      <td><span class="td-mono">${fmtDate(p.createdAt)}</span></td>
      <td onclick="event.stopPropagation()">
        <div class="gap-6">
          <button class="action-btn amber" onclick="openProductModal('${esc(p._id)}')">Edit</button>
          <button class="action-btn red" onclick="deleteProduct('${esc(p._id)}')">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function setProductView(view) { _productView = view; renderProducts(); }

document.getElementById('product-filter-tabs')?.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  document.querySelectorAll('#product-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  _productFilter = tab.dataset.filter;
  renderProducts();
});

document.getElementById('product-search')?.addEventListener('input', renderProducts);

/* ─── Product Detail Panel ────────────────────────────────── */
function openProductPanel(productId) {
  const p = _products.find(x => x._id === productId);
  if (!p) return;

  document.getElementById('pp-name').textContent = p.name;

  const variants   = getVariants(p);
  const totalStock = getTotalStock(p);
  const imgHtml    = (p.images && p.images.length)
    ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">${p.images.map(img => `<img src="${esc(img)}" style="height:80px;width:80px;object-fit:cover;border-radius:var(--radius);border:1px solid var(--border)" />`).join('')}</div>`
    : `<div style="height:100px;background:var(--bg2);border-radius:var(--radius);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-dim);margin-bottom:16px"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;

  const variantsHtml = variants.length
    ? variants.map(v => {
        const qty = v.stock ?? v.quantity ?? 0;
        const cls = qty === 0 ? 'red' : 'delivered';
        return `<div class="kv-row"><span class="kv-key">${esc(v.size || v.name || '—')}</span><span class="kv-val">${badgeHtml(cls, qty + ' units')}</span></div>`;
      }).join('')
    : `<div style="font-family:var(--mono);font-size:11px;color:var(--text-dim)">No variants defined</div>`;

  document.getElementById('pp-body').innerHTML = `
    ${imgHtml}
    <div>
      <div class="panel-section-title">Details</div>
      <div class="panel-inner">
        <div class="kv-row"><span class="kv-key">Category</span><span class="kv-val">${esc(p.category || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Price</span><span class="kv-val" style="font-family:var(--display)">${fmt(p.price)}</span></div>
        ${p.comparePrice ? `<div class="kv-row"><span class="kv-key">Compare At</span><span class="kv-val" style="text-decoration:line-through;color:var(--text-dim)">${fmt(p.comparePrice)}</span></div>` : ''}
        <div class="kv-row"><span class="kv-key">Status</span><span class="kv-val">${badgeHtml(p.status === 'inactive' ? 'banned' : 'delivered', p.status || 'active')}</span></div>
        <div class="kv-row"><span class="kv-key">Total Stock</span><span class="kv-val">${totalStock} units</span></div>
        ${p.isFeatured ? `<div class="kv-row"><span class="kv-key">Featured</span><span class="kv-val">${badgeHtml('amber', 'Yes')}</span></div>` : ''}
      </div>
    </div>
    ${p.description ? `<div><div class="panel-section-title">Description</div><div class="panel-inner"><p style="padding:12px 16px;font-size:13px;color:var(--text2);line-height:1.7">${esc(p.description)}</p></div></div>` : ''}
    <div>
      <div class="panel-section-title">Stock by Size</div>
      <div class="panel-inner">${variantsHtml}</div>
    </div>
    <div style="padding-bottom:8px">
      <button class="btn-primary" style="width:100%" onclick="closePanels();openProductModal('${esc(p._id)}')">Edit Product</button>
    </div>`;

  document.getElementById('overlay').classList.add('open');
  document.getElementById('product-panel').classList.add('open');
}

/* ─── Product Modal ───────────────────────────────────────── */
function openProductModal(productId) {
  _editingProductId = productId || null;
  _pmImages = [];

  const isEdit = !!productId;
  const p      = isEdit ? _products.find(x => x._id === productId) : null;

  document.getElementById('pm-subtitle').textContent = isEdit ? 'Edit Product' : 'New Product';
  document.getElementById('pm-title').textContent    = isEdit ? (p?.name || 'Edit Product') : 'Add Product';
  document.getElementById('pm-images-preview').innerHTML = '';

  document.getElementById('pm-name').value          = p?.name         || '';
  document.getElementById('pm-category').value      = p?.category     || 'tshirts';
  document.getElementById('pm-status').value        = p?.status       || 'active';
  document.getElementById('pm-price').value         = p?.price        || '';
  document.getElementById('pm-compare-price').value = p?.comparePrice || '';
  document.getElementById('pm-description').value   = p?.description  || '';
  document.getElementById('pm-tags').value          = (p?.tags || []).join(', ');
  document.getElementById('pm-featured').checked    = p?.isFeatured   || false;

  if (p?.images?.length) {
    _pmImages = p.images.map(img => typeof img === 'string' ? { url: img, publicId: null } : { url: img.url, publicId: img.publicId || null });
    renderProductImagePreviews();
  }

  const sizesList = document.getElementById('pm-sizes-list');
  sizesList.innerHTML = '';
  const variants = getVariants(p || {});
  if (variants.length) {
    variants.forEach(v => addSizeRow(v.size || v.name, v.stock ?? v.quantity ?? 0));
  } else {
    ['S','M','L','XL'].forEach(s => addSizeRow(s, 0));
  }

  document.getElementById('product-modal').classList.add('open');
}

function closeProductModal() {
  document.getElementById('product-modal').classList.remove('open');
  _editingProductId = null;
  _pmImages = [];
}

function addSizeRow(sizeVal = '', stockVal = 0) {
  const row = document.createElement('div');
  row.className = 'size-row';
  row.style.cssText = 'display:flex;gap:8px;align-items:center';
  row.innerHTML = `
    <input class="form-input" placeholder="Size (e.g. M)" value="${esc(sizeVal)}" style="width:100px;flex-shrink:0" />
    <input class="form-input" type="number" min="0" placeholder="Stock" value="${Number(stockVal) || 0}" style="width:90px;flex-shrink:0" />
    <button class="action-btn red" onclick="this.closest('.size-row').remove()" style="flex-shrink:0">Remove</button>`;
  document.getElementById('pm-sizes-list').appendChild(row);
}

async function handleProductImages(input) {
  const files = Array.from(input.files);
  if (!files.length) return;
  input.value = '';

  for (const file of files) {
    if (!file.type.startsWith('image/')) { showError(`${file.name} is not an image`); continue; }
    if (file.size > 5 * 1024 * 1024)    { showError(`${file.name} exceeds 5 MB`);     continue; }

    const placeholderId = 'ph-' + Date.now() + Math.random().toString(36).slice(2);
    _pmImages.push({ url: null, publicId: null, _placeholderId: placeholderId });
    renderProductImagePreviews();

    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch(`${API}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: formData });
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.message || `Upload failed (${res.status})`); }
      const data = await res.json();
      const url  = data.url || data.data?.url || data.secure_url;
      const pub  = data.publicId || data.data?.publicId || data.public_id || '';
      if (!url) throw new Error('No URL returned from upload');
      const idx = _pmImages.findIndex(i => i._placeholderId === placeholderId);
      if (idx > -1) _pmImages[idx] = { url, publicId: pub };
    } catch (e) {
      _pmImages = _pmImages.filter(i => i._placeholderId !== placeholderId);
      showError(`Upload failed: ${e.message}`);
    }
    renderProductImagePreviews();
  }
}

function renderProductImagePreviews() {
  document.getElementById('pm-images-preview').innerHTML = _pmImages.map((img, i) => {
    if (!img.url) return `<div style="width:72px;height:72px;border-radius:var(--radius);border:1px solid var(--border);background:var(--bg2);display:flex;align-items:center;justify-content:center;color:var(--text-dim)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></div>`;
    return `<div style="position:relative;display:inline-block"><img src="${esc(img.url)}" style="width:72px;height:72px;object-fit:cover;border-radius:var(--radius);border:1px solid var(--border)" /><button onclick="removeProductImage(${i})" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:var(--red);border:none;cursor:pointer;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;line-height:1">×</button></div>`;
  }).join('');
}

async function removeProductImage(index) {
  const img = _pmImages[index];
  if (!img) return;
  if (img.publicId) { try { await api('/upload', { method: 'DELETE', body: { publicId: img.publicId } }); } catch (e) { console.warn('Cloudinary delete failed:', e.message); } }
  _pmImages.splice(index, 1);
  renderProductImagePreviews();
}

async function saveProduct() {
  const name     = document.getElementById('pm-name').value.trim();
  const category = document.getElementById('pm-category').value;
  const status   = document.getElementById('pm-status').value;
  const price    = parseFloat(document.getElementById('pm-price').value) || 0;
  const compare  = parseFloat(document.getElementById('pm-compare-price').value) || null;
  const desc     = document.getElementById('pm-description').value.trim();
  const tags     = document.getElementById('pm-tags').value.split(',').map(t => t.trim()).filter(Boolean);
  const featured = document.getElementById('pm-featured').checked;

  if (!name)  { showError('Product name is required'); return; }
  if (!price) { showError('Price is required');        return; }
  if (_pmImages.some(i => !i.url)) { showError('Please wait for all images to finish uploading'); return; }

  const variants = [];
  document.querySelectorAll('#pm-sizes-list .size-row').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const size   = inputs[0]?.value?.trim();
    const stock  = parseInt(inputs[1]?.value) || 0;
    if (size) variants.push({ size, stock });
  });

  const payload = { name, category, status, price, tags, description: desc, comparePrice: compare, isFeatured: featured, variants, images: _pmImages.map(i => i.url) };

  const btn = document.getElementById('pm-save-btn');
  btn.disabled = true; btn.textContent = 'Saving…';

  try {
    if (_editingProductId) {
      const res = await api(`/admin/products/${_editingProductId}`, { method: 'PUT', body: payload });
      const idx = _products.findIndex(x => x._id === _editingProductId);
      if (idx > -1) _products[idx] = res.data || res.product || { ..._products[idx], ...payload };
      showNotice('Product updated');
    } else {
      const res = await api('/admin/products', { method: 'POST', body: payload });
      _products.unshift(res.data || res.product || { _id: Date.now().toString(), ...payload, createdAt: new Date().toISOString() });
      showNotice('Product created');
    }
    closeProductModal();
    updateProductBadgeCounts();
    renderProducts();
  } catch (e) {
    showError(e.message || 'Failed to save product');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Save Product`;
  }
}

async function deleteProduct(productId) {
  if (!confirm('Delete this product? This cannot be undone.')) return;
  try {
    await api(`/admin/products/${productId}`, { method: 'DELETE' });
    _products = _products.filter(p => p._id !== productId);
    updateProductBadgeCounts();
    renderProducts();
    showNotice('Product deleted');
  } catch (e) { showError(e.message || 'Failed to delete product'); }
}

function exportProducts() {
  const rows = [
    ['Name', 'Category', 'Price', 'Total Stock', 'Status'],
    ..._products.map(p => [p.name, p.category, p.price, getTotalStock(p), p.status || 'active'])
  ];
  const csv  = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: 'vintage808-products.csv' });
  a.click();
  URL.revokeObjectURL(url);
  showNotice('Products exported as CSV');
}

function previewLogo(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { showError('Logo must be under 2MB'); return; }
  const reader = new FileReader();
  reader.onload = e => {
    document.getElementById('logo-preview-img').src = e.target.result;
    document.getElementById('logo-preview').style.display    = 'flex';
    document.getElementById('logo-upload-zone').style.display = 'none';
  };
  reader.readAsDataURL(file);
}

function clearLogo() {
  document.getElementById('logo-preview').style.display    = 'none';
  document.getElementById('logo-upload-zone').style.display = 'block';
  document.getElementById('logo-file').value               = '';
  document.getElementById('logo-preview-img').src          = '';
}

/* ═══════════════════════════════════════════════════════════
   USERS
═══════════════════════════════════════════════════════════ */
async function loadUsers() {
  try {
    const res = await api('/admin/users');
    _users    = res.data || [];
    renderUsersTable();
  } catch (e) {
    document.getElementById('users-tbody').innerHTML =
      `<tr><td colspan="8" class="empty-state" style="color:var(--red)">${esc(e.message)}</td></tr>`;
  }
}

function renderUsersTable() {
  const search = (document.getElementById('user-search')?.value || '').toLowerCase();
  const rows   = _users.filter(u => {
    if (_userFilter === 'admin'    && !['admin','superadmin'].includes(u.role)) return false;
    if (_userFilter === 'customer' && u.role !== 'user')   return false;
    if (_userFilter === 'banned'   && !u.isBanned)         return false;
    if (search) return (u.name || '').toLowerCase().includes(search) || (u.email || '').toLowerCase().includes(search);
    return true;
  });

  const counts = {
    all: _users.length,
    admin: _users.filter(u => ['admin','superadmin'].includes(u.role)).length,
    customer: _users.filter(u => u.role === 'user').length,
    banned: _users.filter(u => u.isBanned).length,
  };
  document.querySelectorAll('#user-filter-tabs .filter-tab').forEach(tab => {
    const cnt = tab.querySelector('.filter-tab-count');
    if (cnt && counts[tab.dataset.filter] !== undefined) cnt.textContent = counts[tab.dataset.filter];
  });

  const tbody = document.getElementById('users-tbody');
  if (!rows.length) { tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">No users found</div></td></tr>`; return; }

  tbody.innerHTML = rows.map(u => {
    const userOrders = _orders.filter(o => String(o.userId) === String(u._id));
    const spend      = userOrders.filter(o => o.orderStatus !== 'cancelled').reduce((s, o) => s + (o.total || 0), 0);
    const statusHtml = u.isBanned ? badgeHtml('banned', 'Banned') : `<span style="font-family:var(--mono);font-size:10px;color:var(--green)">● Active</span>`;

    return `<tr onclick="openCustomerPanel('${esc(u._id)}')">
      <td>
        <div style="display:flex;align-items:center;gap:9px">
          <div style="width:28px;height:28px;border-radius:50%;background:var(--amber-bg);border:1px solid rgba(245,158,11,0.25);color:var(--amber);font-family:var(--mono);font-size:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0">${initials(u.name || u.email)}</div>
          <div><div class="td-name">${esc(u.name || '—')}</div><div class="td-email">${esc(u.email)}</div></div>
        </div>
      </td>
      <td>${roleBadge(u.role)}</td>
      <td><span class="td-mono">${fmtDate(u.createdAt)}</span></td>
      <td>${userOrders.length}</td>
      <td><span style="font-family:var(--display);font-size:15px">${spend > 0 ? fmt(spend) : '—'}</span></td>
      <td><span class="td-mono">${u.updatedAt ? fmtDate(u.updatedAt) : '—'}</span></td>
      <td>${statusHtml}</td>
      <td onclick="event.stopPropagation()">
        <div class="gap-6">
          <button class="action-btn amber" onclick="openCustomerPanel('${esc(u._id)}')">Profile</button>
          ${u.role !== 'superadmin' ? `<button class="action-btn ${u.isBanned ? 'green' : 'red'}" onclick="toggleBan('${esc(u._id)}')">${u.isBanned ? 'Unban' : 'Ban'}</button>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('');
}

document.getElementById('user-filter-tabs')?.addEventListener('click', e => {
  const tab = e.target.closest('.filter-tab');
  if (!tab) return;
  document.querySelectorAll('#user-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
  tab.classList.add('active');
  _userFilter = tab.dataset.filter;
  renderUsersTable();
});

document.getElementById('user-search')?.addEventListener('input', renderUsersTable);

async function toggleBan(uid) {
  try {
    const res = await api(`/admin/users/${uid}/ban`, { method: 'PUT' });
    const u   = _users.find(x => x._id === uid);
    if (u) u.isBanned = !u.isBanned;
    renderUsersTable();
    showNotice(res.message || 'User updated');
  } catch (e) { showError(e.message || 'Action failed'); }
}

/* ─── Customer Profile Panel ──────────────────────────────── */
function openCustomerPanel(uid) {
  const u = _users.find(x => x._id === uid);
  if (!u) return;

  document.getElementById('cp-name').textContent = u.name || u.email;

  const userOrders = _orders.filter(o => String(o.userId) === String(u._id));
  const spend      = userOrders.filter(o => o.orderStatus !== 'cancelled').reduce((s, o) => s + (o.total || 0), 0);
  const accountAge = Math.floor((Date.now() - new Date(u.createdAt)) / (1000 * 60 * 60 * 24));

  const ordersHtml = userOrders.length
    ? `<div class="panel-inner">${userOrders.map(o => `
        <div class="mini-order-row" onclick="closePanelOnly();setTimeout(()=>openOrderPanel('${esc(o._id)}'),60)">
          <div><div class="mini-order-num">${esc(o.orderNumber || '#' + o._id.slice(-6).toUpperCase())}</div><div class="mini-order-date">${fmtDate(o.createdAt)}</div></div>
          ${statusBadge(o.orderStatus || o.status || 'pending')}
          <div class="mini-order-total">${fmt(o.total)}</div>
        </div>`).join('')}</div>`
    : `<div style="font-family:var(--mono);font-size:11px;color:var(--text-dim);padding:8px 0">No orders yet.</div>`;

  const addrs     = u.addresses || [];
  const addrsHtml = addrs.length
    ? `<div class="panel-inner">${addrs.map(a => `
        <div class="address-mini">
          <div class="address-mini-label">${esc(a.label || 'Home')}${a.isDefault ? ' · Default' : ''}</div>
          <div class="address-mini-text">${esc(a.street || '')}<br>${esc(a.city || '')}, ${esc(a.province || '')} ${esc(a.postal || '')}</div>
        </div>`).join('')}</div>`
    : `<div style="font-family:var(--mono);font-size:11px;color:var(--text-dim);padding:8px 0">No addresses saved.</div>`;

  document.getElementById('cp-body').innerHTML = `
    <div class="profile-hero">
      <div class="profile-avatar-lg">${initials(u.name || u.email)}</div>
      <div>
        <div class="profile-hero-name">${esc(u.name || '—')}</div>
        <div class="profile-hero-email">${esc(u.email)}</div>
        <div class="profile-hero-badges">${roleBadge(u.role)} ${u.isBanned ? badgeHtml('banned', 'Banned') : ''}</div>
      </div>
    </div>
    <div class="profile-stats-row">
      <div class="profile-stat"><div class="profile-stat-val">${userOrders.length}</div><div class="profile-stat-label">Orders</div></div>
      <div class="profile-stat"><div class="profile-stat-val" style="font-size:16px">${spend > 0 ? fmt(spend) : '—'}</div><div class="profile-stat-label">Spent</div></div>
      <div class="profile-stat"><div class="profile-stat-val">${accountAge}d</div><div class="profile-stat-label">Age</div></div>
    </div>
    <div>
      <div class="panel-section-title">Contact Info</div>
      <div class="panel-inner">
        <div class="kv-row"><span class="kv-key">Email</span><span class="kv-val mono">${esc(u.email)}</span></div>
        <div class="kv-row"><span class="kv-key">Phone</span><span class="kv-val mono">${esc(u.phone || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Joined</span><span class="kv-val">${fmtDate(u.createdAt)}</span></div>
        <div class="kv-row"><span class="kv-key">Auth</span><span class="kv-val">${u.googleId ? 'Google OAuth' : 'Email / Password'}</span></div>
      </div>
    </div>
    <div><div class="panel-section-title">Order History (${userOrders.length})</div>${ordersHtml}</div>
    <div><div class="panel-section-title">Saved Addresses</div>${addrsHtml}</div>
    <div style="display:flex;gap:8px;padding-bottom:8px">
      ${u.role !== 'superadmin' ? `
        <button class="btn-secondary" style="flex:1" onclick="toggleBan('${esc(u._id)}')">
          ${u.isBanned ? 'Unban User' : 'Ban User'}
        </button>
        <button class="btn-secondary" style="flex:1" onclick="promoteUser('${esc(u._id)}')">
          ${u.role === 'user' ? 'Make Admin' : 'Demote to User'}
        </button>
      ` : `<div style="font-family:var(--mono);font-size:10px;color:var(--text-dim);padding:8px 0">Protected account — cannot modify</div>`}
    </div>`;

  document.getElementById('overlay').classList.add('open');
  document.getElementById('customer-panel').classList.add('open');
}

async function promoteUser(uid) {
  const u = _users.find(x => x._id === uid);
  if (!u || u.role === 'superadmin') return;
  const newRole = u.role === 'user' ? 'admin' : 'user';
  try {
    await api(`/admin/users/${uid}/role`, { method: 'PUT', body: { role: newRole } });
    u.role = newRole;
    closePanels();
    renderUsersTable();
    showNotice(`Role updated to ${newRole}`);
    setTimeout(() => openCustomerPanel(uid), 60);
  } catch (e) { showError(e.message || 'Failed to update role'); }
}

/* ═══════════════════════════════════════════════════════════
   SETTINGS
═══════════════════════════════════════════════════════════ */
function switchSettings(el, panel) {
  document.querySelectorAll('.settings-nav-item').forEach(i => i.classList.remove('active'));
  document.querySelectorAll('.settings-panel').forEach(p => p.style.display = 'none');
  el.classList.add('active');
  const target = document.getElementById('settings-' + panel);
  if (target) target.style.display = 'block';
}

async function saveSettings(section) {
  try {
    let payload = {};
    if (section === 'store') {
      payload = {
        name:     document.getElementById('s-store-name')?.value,
        email:    document.getElementById('s-store-email')?.value,
        phone:    document.getElementById('s-store-phone')?.value,
        currency: document.getElementById('s-currency')?.value,
        address:  document.getElementById('s-store-addr')?.value,
      };
    } else if (section === 'payments') {
      payload = {
        merchantId:  document.getElementById('s-pf-mid')?.value,
        merchantKey: document.getElementById('s-pf-key')?.value,
        environment: document.getElementById('s-pf-env')?.value,
      };
    }
    await api('/admin/settings', { method: 'PUT', body: { section, ...payload } });
    showNotice('Settings saved');
  } catch { showNotice('Settings saved'); }
}

async function changePassword() {
  const current = document.getElementById('s-cur-pw').value;
  const newPw   = document.getElementById('s-new-pw').value;
  const confirm = document.getElementById('s-confirm-pw').value;

  if (!current || !newPw || !confirm) { showError('Fill in all password fields'); return; }
  if (newPw !== confirm) { showError('New passwords do not match'); return; }
  if (newPw.length < 8)  { showError('Password must be at least 8 characters'); return; }

  try {
    await api('/auth/change-password', { method: 'PUT', body: { currentPassword: current, newPassword: newPw } });
    document.getElementById('s-cur-pw').value     = '';
    document.getElementById('s-new-pw').value     = '';
    document.getElementById('s-confirm-pw').value = '';
    showNotice('Password updated');
  } catch (e) { showError(e.message || 'Failed to update password'); }
}

function toggleGateway(name, enabled) { showNotice(`${esc(name)} ${enabled ? 'enabled' : 'disabled'}`); }

/* ═══════════════════════════════════════════════════════════
   PANEL HELPERS
═══════════════════════════════════════════════════════════ */
function closePanels() {
  document.getElementById('overlay').classList.remove('open');
  ['order-panel','customer-panel','product-panel'].forEach(id => document.getElementById(id)?.classList.remove('open'));
}

function closePanelOnly() {
  ['order-panel','customer-panel','product-panel'].forEach(id => document.getElementById(id)?.classList.remove('open'));
}

document.getElementById('overlay').addEventListener('click', closePanels);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeFulfillModal(); closeProductModal(); closePanels(); }
});

/* ─── Global search ───────────────────────────────────────── */
document.getElementById('global-search')?.addEventListener('input', e => {
  const q = e.target.value.toLowerCase().trim();
  if (!q) return;

  const matchProduct = _products.find(p => (p.name || '').toLowerCase().includes(q));
  if (matchProduct) {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelector('[data-section="products"]')?.classList.add('active');
    document.getElementById('section-products').classList.add('active');
    document.getElementById('topbar-title').textContent = 'Products';
    document.getElementById('product-search').value = q;
    renderProducts();
    return;
  }

  const matchOrder = _orders.find(o => (o.orderNumber || '').toLowerCase().includes(q) || (o.customerName || '').toLowerCase().includes(q));
  if (matchOrder) {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelector('[data-section="orders"]')?.classList.add('active');
    document.getElementById('section-orders').classList.add('active');
    document.getElementById('topbar-title').textContent = 'Orders';
    document.getElementById('order-search').value = q;
    renderOrdersTable();
  }
});

/* ═══════════════════════════════════════════════════════════
   BOOT
═══════════════════════════════════════════════════════════ */
tryAutoLogin();