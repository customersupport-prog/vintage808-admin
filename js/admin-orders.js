/* ═══════════════════════════════════════════════════════════
   Vintage808 Admin — orders.js
   Orders table, order detail panel, fulfillment modal
═══════════════════════════════════════════════════════════ */

let _orderFilter       = 'all';
let _currentFulfillId  = null;

/* ─── Load ───────────────────────────────────────────────── */
window.loadOrders = async function() {
  try {
    const res = await api('/admin/orders');
    _orders   = res.data || [];
    updateOrderBadgeCounts();
    renderOrdersTable();
  } catch (e) {
    const tbody = document.getElementById('orders-tbody');
    if (tbody) tbody.innerHTML =
      `<tr><td colspan="8" class="empty-state" style="color:var(--red)">${esc(e.message)}</td></tr>`;
  }
};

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

/* ─── Table ──────────────────────────────────────────────── */
window.renderOrdersTable = function() {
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
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">No orders found</div></td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(o => {
    const status   = o.orderStatus || o.status || 'pending';
    const tracking = o.tracking?.number || '';

    return `<tr onclick="openOrderPanel('${esc(o._id)}')">
      <td><span class="td-mono">${esc(o.orderNumber || '#' + o._id.slice(-6).toUpperCase())}</span></td>
      <td>
        <div class="td-name">${esc(o.customerName  || '—')}</div>
        <div class="td-email">${esc(o.customerEmail || '')}</div>
      </td>
      <td><span class="td-mono">${fmtDate(o.createdAt)}</span></td>
      <td>${o.items?.length || 0} item${o.items?.length !== 1 ? 's' : ''}</td>
      <td><span style="font-family:var(--display);font-size:15px">${fmt(o.total)}</span></td>
      <td>${statusBadge(status)}</td>
      <td>${tracking
        ? `<span class="td-mono">${esc(tracking)}</span>`
        : `<span style="color:var(--text-dim);font-size:10px;font-family:var(--mono)">—</span>`
      }</td>
      <td onclick="event.stopPropagation()">
        <div class="gap-6">
          <button class="action-btn amber" onclick="openFulfillModal('${esc(o._id)}')">Fulfil</button>
          <button class="action-btn"       onclick="openOrderPanel('${esc(o._id)}')">View</button>
        </div>
      </td>
    </tr>`;
  }).join('');
};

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
window.openOrderPanel = function(orderId) {
  const o = _orders.find(x => x._id === orderId);
  if (!o) return;

  document.getElementById('op-id').textContent = o.orderNumber || '#' + o._id.slice(-6).toUpperCase();

  const steps  = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];
  const status = o.orderStatus || o.status || 'pending';
  const cur    = steps.indexOf(status);

  const stepperHtml = `<div class="order-stepper">
    ${steps.map((s, i) => {
      const cls  = i < cur ? 'done' : i === cur ? 'active' : '';
      const line = i < steps.length - 1
        ? `<div class="step-line${i < cur ? ' done' : ''}"></div>` : '';
      return `<div class="step ${cls}">
        <div class="step-dot"></div>
        <div class="step-label">${esc(s)}</div>
      </div>${line}`;
    }).join('')}
  </div>`;

  const itemsHtml = (o.items || []).map(it => `
    <div class="panel-item-row">
      <div class="item-thumb">
        ${it.image
          ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" />`
          : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
               <rect x="3" y="3" width="18" height="18" rx="2"/>
               <circle cx="8.5" cy="8.5" r="1.5"/>
               <polyline points="21 15 16 10 5 21"/>
             </svg>`}
      </div>
      <div class="item-info">
        <div class="item-name">${esc(it.name)}</div>
        <div class="item-meta">SIZE: ${esc(it.size || '—')} · QTY: ${it.quantity || 1}</div>
      </div>
      <div class="item-price">${fmt(it.price)}</div>
    </div>
  `).join('');

  const addr     = o.shippingAddress;
  const addrHtml = addr
    ? `${esc(o.customerName || '')}<br>${esc(addr.street || '')}<br>${esc(addr.city || '')}, ${esc(addr.province || '')}<br>${esc(addr.postal || '')}`
    : `<span style="color:var(--text-dim)">No address saved</span>`;
  const tracking = o.tracking || {};

  document.getElementById('op-body').innerHTML = `
    <div>
      <div class="panel-section-title">Status Timeline</div>
      ${stepperHtml}
    </div>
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
      <div class="panel-inner">
        <div style="padding:14px 16px;font-size:13px;color:var(--text2);line-height:1.8">${addrHtml}</div>
      </div>
    </div>
    <div style="padding-bottom:8px">
      <button class="btn-primary" style="width:100%"
        onclick="openFulfillModal('${esc(o._id)}');closePanelOnly()">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <rect x="1" y="3" width="15" height="13"/>
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
          <circle cx="5.5" cy="18.5" r="2.5"/>
          <circle cx="18.5" cy="18.5" r="2.5"/>
        </svg>
        Update Fulfilment
      </button>
    </div>`;

  document.getElementById('overlay').classList.add('open');
  document.getElementById('order-panel').classList.add('open');
};

/* ─── Fulfillment Modal ───────────────────────────────────── */
window.openFulfillModal = function(orderId) {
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
};

window.closeFulfillModal = function() {
  document.getElementById('fulfill-modal').classList.remove('open');
};

window.submitFulfillment = async function() {
  const status   = document.getElementById('fm-status').value;
  const courier  = document.getElementById('fm-courier').value.trim();
  const tracking = document.getElementById('fm-tracking').value.trim();
  const eta      = document.getElementById('fm-eta').value;
  const note     = document.getElementById('fm-note').value.trim();

  try {
    await api(`/orders/${_currentFulfillId}/fulfil`, {
      method: 'PATCH',
      body: {
        orderStatus:       status,
        courier:           courier  || undefined,
        trackingNumber:    tracking || undefined,
        trackingUrl:       undefined,
        estimatedDelivery: eta      || undefined,
        note:              note     || undefined,
      },
    });

    // Update local cache
    const o = _orders.find(x => x._id === _currentFulfillId);
    if (o) {
      o.orderStatus       = status;
      o.status            = status;
      o.tracking          = { courier, number: tracking };
      o.estimatedDelivery = eta || null;
    }

    closeFulfillModal();
    updateOrderBadgeCounts();
    renderOrdersTable();
    showNotice(`Fulfilment updated — ${o?.orderNumber || _currentFulfillId}`);
  } catch (e) {
    showError(e.message || 'Failed to update fulfilment');
  }
};