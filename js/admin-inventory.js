/* ═══════════════════════════════════════════════════════════
   Vintage808 Admin — inventory.js
   Inventory table and stock adjust modal
═══════════════════════════════════════════════════════════ */

/* ─── Stats ──────────────────────────────────────────────── */
window.updateInventoryStats = function() {
  const all = _products.flatMap(p => getVariants(p));
  document.getElementById('inv-total-skus')?.setAttribute('textContent',  all.length);
  document.getElementById('inv-low-stock')?.setAttribute('textContent',   all.filter(v => { const q = v.stock??v.quantity??0; return q>0&&q<=5; }).length);
  document.getElementById('inv-out-of-stock')?.setAttribute('textContent',all.filter(v => (v.stock??v.quantity??0)===0).length);

  // Use textContent directly — setAttribute doesn't update the DOM text
  const skuEl  = document.getElementById('inv-total-skus');
  const lowEl  = document.getElementById('inv-low-stock');
  const outEl  = document.getElementById('inv-out-of-stock');
  if (skuEl)  skuEl.textContent  = all.length;
  if (lowEl)  lowEl.textContent  = all.filter(v => { const q=v.stock??v.quantity??0; return q>0&&q<=5; }).length;
  if (outEl)  outEl.textContent  = all.filter(v => (v.stock??v.quantity??0)===0).length;
};

/* ─── Table ──────────────────────────────────────────────── */
window.renderInventoryTable = function() {
  const q    = (document.getElementById('inv-search')?.value || '').toLowerCase();
  const rows = _products.flatMap(p =>
    getVariants(p).map(v => ({ ...v, productName: p.name, productId: p._id, category: p.category, thresh: p.lowStockThreshold || 5 }))
  ).filter(v => !q || v.productName.toLowerCase().includes(q) || (v.size || '').toLowerCase().includes(q));

  const tbody = document.getElementById('inventory-tbody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">No inventory data</div></td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(v => {
    const qty = v.stock ?? v.quantity ?? 0;
    const cls = qty === 0 ? 'red' : qty <= v.thresh ? 'amber' : 'delivered';
    const lbl = qty === 0 ? 'Out of stock' : qty <= v.thresh ? 'Low stock' : 'OK';
    const bar = `<div style="display:flex;align-items:center;gap:8px">
      <div style="flex:1;max-width:80px;height:4px;background:var(--border2);border-radius:2px;overflow:hidden">
        <div style="height:100%;width:${Math.min(100, qty * 5)}%;background:${qty===0?'var(--red)':qty<=v.thresh?'var(--amber)':'var(--green)'};border-radius:2px"></div>
      </div>
      <span style="font-family:var(--mono);font-size:12px;color:var(--text)">${qty}</span>
    </div>`;

    return `<tr>
      <td><div class="td-name">${esc(v.productName)}</div></td>
      <td><span class="badge badge-customer">${esc(v.category || '—')}</span></td>
      <td><span class="td-mono">${esc(v.size || v.name || '—')}</span></td>
      <td>${bar}</td>
      <td><span class="td-mono">${v.thresh}</span></td>
      <td>${badgeHtml(cls, lbl)}</td>
      <td>
        <button class="action-btn amber" onclick="openStockModal('${esc(v.productId)}','${esc(v.size||v.name||'')}')">Adjust</button>
      </td>
    </tr>`;
  }).join('');
};

document.getElementById('inv-search')?.addEventListener('input', renderInventoryTable);

/* ─── Stock Adjust Modal ──────────────────────────────────── */
window.populateStockProductSelect = function() {
  const sel = document.getElementById('sm-product');
  if (!sel) return;
  sel.innerHTML = _products.map(p => `<option value="${esc(p._id)}">${esc(p.name)}</option>`).join('');
  populateStockSizes();
};

window.populateStockSizes = function() {
  const productId = document.getElementById('sm-product')?.value;
  const p         = _products.find(x => x._id === productId);
  const sel       = document.getElementById('sm-size');
  if (!sel || !p) return;
  const variants  = getVariants(p);
  sel.innerHTML   = variants.length
    ? variants.map(v => `<option value="${esc(v.size||v.name)}">${esc(v.size||v.name)} (${v.stock??v.quantity??0} in stock)</option>`).join('')
    : '<option value="">No sizes defined</option>';
};

window.openStockModal = function(productId, sizeVal) {
  if (productId) {
    const sel = document.getElementById('sm-product');
    if (sel) {
      sel.value = productId;
      populateStockSizes();
      if (sizeVal) {
        const sizeEl = document.getElementById('sm-size');
        if (sizeEl) sizeEl.value = sizeVal;
      }
    }
  }
  document.getElementById('sm-qty').value  = '';
  document.getElementById('sm-note').value = '';
  document.getElementById('stock-modal').classList.add('open');
};

window.closeStockModal = function() {
  document.getElementById('stock-modal').classList.remove('open');
};

window.submitStockAdjust = async function() {
  const productId = document.getElementById('sm-product').value;
  const size      = document.getElementById('sm-size').value;
  const type      = document.getElementById('sm-type').value;
  const qty       = parseInt(document.getElementById('sm-qty').value) || 0;
  const note      = document.getElementById('sm-note').value;

  if (!productId || !size) { showError('Select a product and size'); return; }

  try {
    await api(`/admin/products/${productId}/stock`, {
      method: 'PUT',
      body: { size, type, quantity: qty, note },
    });

    // Optimistic local update
    const p = _products.find(x => x._id === productId);
    if (p) {
      const variant = getVariants(p).find(v => (v.size || v.name) === size);
      if (variant) {
        const cur = variant.stock ?? variant.quantity ?? 0;
        variant.stock    = type === 'set' ? Math.max(0, qty) : type === 'add' ? cur + qty : Math.max(0, cur - qty);
        variant.quantity = variant.stock;
      }
    }

    closeStockModal();
    updateInventoryStats();
    renderInventoryTable();
    renderProducts();
    showNotice(`Stock updated — ${size}`);
  } catch (e) {
    showError(e.message || 'Failed to update stock');
  }
};