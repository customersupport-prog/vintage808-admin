/* ═══════════════════════════════════════════════════════════
   Vintage808 Admin — core.js
   Shared state, helpers, auth, navigation, boot
═══════════════════════════════════════════════════════════ */

const API = 'https://vintage808-api.vercel.app/api';
let TOKEN = localStorage.getItem('admin_token') || null;

/* ─── Shared state (read by all modules) ─────────────────── */
window._orders    = [];
window._users     = [];
window._returns   = [];
window._products  = [];
window._discounts = [];

/* ─── API helper ─────────────────────────────────────────── */
window.api = async function(path, { method = 'GET', body } = {}) {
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
};

/* ─── Formatting helpers ─────────────────────────────────── */
window.esc = function(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
};

window.fmt = function(n) {
  return 'R' + Number(n || 0).toLocaleString('en-ZA', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
};

window.fmtDate = function(d) {
  return new Date(d).toLocaleDateString('en-ZA', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
};

window.initials = function(name) {
  return (name || '??').split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
};

window.badgeHtml = function(type, text) {
  return `<span class="badge badge-${esc(type)}"><span class="badge-dot"></span>${esc(text)}</span>`;
};

window.statusBadge = function(s) {
  const labels = {
    pending: 'Pending', confirmed: 'Confirmed', processing: 'Processing',
    shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
  };
  return badgeHtml(s, labels[s] || s);
};

window.roleBadge = function(role) {
  if (role === 'superadmin') return badgeHtml('superadmin', 'Super Admin');
  if (role === 'admin')      return badgeHtml('admin', 'Admin');
  return badgeHtml('customer', 'Customer');
};

/* ─── Toast notifications ────────────────────────────────── */
window.showNotice = function(msg, type = 'green') {
  const el = document.createElement('div');
  el.className = `notice ${type}`;
  el.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9999;animation:fadeUp .2s ease';
  el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> ${esc(msg)}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
};

window.showError = function(msg) { showNotice(msg, 'red'); };

/* ─── Panel helpers ──────────────────────────────────────── */
window.closePanels = function() {
  document.getElementById('overlay').classList.remove('open');
  ['order-panel', 'customer-panel', 'product-panel'].forEach(id => {
    document.getElementById(id)?.classList.remove('open');
  });
};

window.closePanelOnly = function() {
  ['order-panel', 'customer-panel', 'product-panel'].forEach(id => {
    document.getElementById(id)?.classList.remove('open');
  });
};

document.getElementById('overlay')?.addEventListener('click', closePanels);

/* ─── Auth ───────────────────────────────────────────────── */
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

function showApp(user) {
  document.getElementById('auth-screen').style.display    = 'none';
  document.getElementById('app').style.display            = 'flex';
  document.getElementById('sidebar-admin-name').textContent = user.name || user.email || 'Admin';
}

document.getElementById('auth-btn')?.addEventListener('click', async () => {
  const email    = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errEl    = document.getElementById('auth-error');
  const btn      = document.getElementById('auth-btn');

  errEl.style.display = 'none';
  if (!email || !password) {
    errEl.textContent   = 'Please enter email and password.';
    errEl.style.display = 'block';
    return;
  }

  btn.disabled = true; btn.textContent = 'Signing in…';

  try {
    const res  = await api('/auth/login', { method: 'POST', body: { email, password } });
    TOKEN      = res.token || res.data?.token;
    const user = res.user  || res.data?.user || {};

    if (!['admin', 'superadmin'].includes(user.role)) {
      TOKEN = null;
      errEl.textContent   = 'Access denied. Admins only.';
      errEl.style.display = 'block';
      return;
    }

    localStorage.setItem('admin_token', TOKEN);
    showApp(user);
    loadAll();
  } catch (e) {
    errEl.textContent   = e.message || 'Login failed.';
    errEl.style.display = 'block';
  } finally {
    btn.disabled = false; btn.textContent = 'Sign in';
  }
});

document.getElementById('auth-email')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('auth-password').focus();
});
document.getElementById('auth-password')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('auth-btn').click();
});

document.getElementById('logout-btn')?.addEventListener('click', () => {
  localStorage.removeItem('admin_token');
  TOKEN = null;
  location.reload();
});

/* ─── Navigation ─────────────────────────────────────────── */
document.querySelectorAll('.nav-item[data-section]').forEach(item => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    item.classList.add('active');
    const sec = item.dataset.section;
    document.getElementById('section-' + sec)?.classList.add('active');
    document.getElementById('topbar-title').textContent =
      item.textContent.trim().replace(/\d+/g, '').trim();

    if (sec === 'inventory') { updateInventoryStats(); renderInventoryTable(); }
  });
});

/* ─── Global search ──────────────────────────────────────── */
document.getElementById('global-search')?.addEventListener('input', e => {
  const q = e.target.value.toLowerCase().trim();
  if (!q) return;

  const matchProduct = _products.find(p => (p.name || '').toLowerCase().includes(q));
  if (matchProduct) {
    document.querySelector('[data-section="products"]')?.click();
    document.getElementById('product-search').value = q;
    renderProducts();
    return;
  }

  const matchOrder = _orders.find(o =>
    (o.orderNumber || '').toLowerCase().includes(q) ||
    (o.customerName || '').toLowerCase().includes(q)
  );
  if (matchOrder) {
    document.querySelector('[data-section="orders"]')?.click();
    document.getElementById('order-search').value = q;
    renderOrdersTable();
  }
});

/* ─── Keyboard shortcuts ─────────────────────────────────── */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeFulfillModal?.();
    closeProductModal?.();
    closeStockModal?.();
    closeDiscountModal?.();
    closePanels();
  }
});

/* ─── Load all data ──────────────────────────────────────── */
window.loadAll = async function() {
  await Promise.allSettled([
    loadOverview(),
    loadOrders(),
    loadUsers(),
    loadReturns(),
    loadProducts(),
    loadDiscounts(),
  ]);
  fillMiniStats();
};

function fillMiniStats() {
  const pending = _returns.filter(r => r.status === 'pending').length;
  const pendingEl = document.getElementById('ov-returns');
  if (pendingEl) pendingEl.textContent = pending;

  const fulfilled = _orders.filter(o => o.orderStatus === 'delivered').length;
  const total     = _orders.filter(o => o.orderStatus !== 'cancelled').length;
  const rate      = total > 0 ? Math.round(fulfilled / total * 100) : 0;
  const rateEl    = document.getElementById('ov-fulfil-rate');
  if (rateEl) rateEl.textContent = rate + '%';

  const ordersEl = document.getElementById('ov-orders');
  if (ordersEl) ordersEl.textContent = _orders.length.toLocaleString();
}

/* ─── Boot ───────────────────────────────────────────────── */
tryAutoLogin();