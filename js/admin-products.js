/* ═══════════════════════════════════════════════════════════
   Vintage808 Admin — products.js
   Products grid/table, product modal, product detail panel,
   image upload
═══════════════════════════════════════════════════════════ */

let _productFilter    = 'all';
let _productView      = 'grid';
let _editingProductId = null;
let _pmImages         = []; // { url, publicId }

/* ─── Stock helpers ──────────────────────────────────────── */
window.getVariants = function(p) {
  return p.variants || p.sizeStock || [];
};

window.getTotalStock = function(p) {
  const variants = getVariants(p);
  if (variants.length) return variants.reduce((s, v) => s + (v.stock ?? v.quantity ?? 0), 0);
  return p.stock || 0;
};

window.isLowStock = function(p) {
  const variants = getVariants(p);
  const thresh   = p.lowStockThreshold || 5;
  if (variants.length) return variants.some(v => { const q = v.stock ?? v.quantity ?? 0; return q > 0 && q <= thresh; });
  return (p.stock || 0) > 0 && p.stock <= thresh;
};

/* ─── Load ───────────────────────────────────────────────── */
window.loadProducts = async function() {
  try {
    const res = await api('/admin/products');
    _products = res.data || res.products || [];
    updateProductBadgeCounts();
    renderProducts();
    populateStockProductSelect?.();
  } catch (e) {
    const g = document.getElementById('product-grid-view');
    const t = document.getElementById('products-tbody');
    if (g) g.innerHTML = `<div class="empty-state" style="color:var(--red)">${esc(e.message)}</div>`;
    if (t) t.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--red)">${esc(e.message)}</td></tr>`;
  }
};

function updateProductBadgeCounts() {
  const counts = {
    all:         _products.length,
    tshirts:     _products.filter(p => p.category === 'tshirts').length,
    shorts:      _products.filter(p => p.category === 'shorts').length,
    hats:        _products.filter(p => p.category === 'hats').length,
    'low-stock': _products.filter(p => isLowStock(p)).length,
  };
  const nb = document.getElementById('nb-products');
  if (nb) nb.textContent = counts.all;
  document.querySelectorAll('#product-filter-tabs .filter-tab').forEach(tab => {
    const cnt = tab.querySelector('.filter-tab-count');
    if (cnt && counts[tab.dataset.filter] !== undefined) cnt.textContent = counts[tab.dataset.filter];
  });
}

function getFilteredProducts() {
  const q = (document.getElementById('product-search')?.value || '').toLowerCase();
  return _products.filter(p => {
    if (_productFilter === 'tshirts'   && p.category !== 'tshirts')   return false;
    if (_productFilter === 'shorts'    && p.category !== 'shorts')    return false;
    if (_productFilter === 'hats'      && p.category !== 'hats')      return false;
    if (_productFilter === 'low-stock' && !isLowStock(p))             return false;
    if (q) return (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q);
    return true;
  });
}

/* ─── Render ─────────────────────────────────────────────── */
window.renderProducts = function() {
  _productView === 'grid' ? renderProductGrid() : renderProductTable();
};

window.setProductView = function(view) {
  _productView = view;
  renderProducts();
};

function renderProductGrid() {
  document.getElementById('product-grid-view').style.display  = 'grid';
  document.getElementById('product-table-view').style.display = 'none';

  const rows = getFilteredProducts();
  const grid = document.getElementById('product-grid-view');

  if (!rows.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No products found</div>`;
    return;
  }

  grid.innerHTML = rows.map(p => {
    const stock    = getTotalStock(p);
    const stockCls = stock === 0 ? 'red' : isLowStock(p) ? 'amber' : 'green';
    const stockLbl = stock === 0 ? 'Out of stock' : isLowStock(p) ? 'Low stock' : 'In stock';
    const imgHtml  = (p.images?.[0])
      ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" style="width:100%;height:140px;object-fit:cover;border-radius:var(--radius) var(--radius) 0 0;" />`
      : `<div style="width:100%;height:140px;background:var(--bg2);border-radius:var(--radius) var(--radius) 0 0;display:flex;align-items:center;justify-content:center;color:var(--text-dim)">
           <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
             <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
           </svg>
         </div>`;

    return `<div class="product-card" onclick="openProductPanel('${esc(p._id)}')">
      ${imgHtml}
      <div style="padding:12px">
        <div style="font-size:13px;font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px">${esc(p.name)}</div>
        <div style="font-family:var(--mono);font-size:10px;color:var(--text-dim);text-transform:uppercase;margin-bottom:8px">${esc(p.category || '—')}</div>
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span style="font-family:var(--display);font-size:15px">${fmt(p.price)}</span>
          <span class="badge badge-${stockCls}"><span class="badge-dot"></span>${stockLbl}</span>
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

  const rows  = getFilteredProducts();
  const tbody = document.getElementById('products-tbody');
  if (!tbody) return;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">No products found</div></td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(p => {
    const stock    = getTotalStock(p);
    const stockCls = stock === 0 ? 'red' : isLowStock(p) ? 'amber' : 'delivered';
    const stockLbl = stock === 0 ? 'Out of stock' : isLowStock(p) ? 'Low stock' : 'In stock';
    const imgHtml  = p.images?.[0]
      ? `<img src="${esc(p.images[0])}" style="width:32px;height:32px;object-fit:cover;border-radius:4px;border:1px solid var(--border)" />`
      : `<div style="width:32px;height:32px;background:var(--bg2);border-radius:4px;border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-dim)">
           <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
             <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
           </svg>
         </div>`;

    return `<tr onclick="openProductPanel('${esc(p._id)}')">
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          ${imgHtml}
          <div class="td-name">${esc(p.name)}</div>
        </div>
      </td>
      <td><span class="badge badge-customer">${esc(p.category || '—')}</span></td>
      <td><span style="font-family:var(--display);font-size:15px">${fmt(p.price)}</span></td>
      <td>${stock} units</td>
      <td>${badgeHtml(stockCls, stockLbl)}</td>
      <td><span class="td-mono">${fmtDate(p.createdAt)}</span></td>
      <td onclick="event.stopPropagation()">
        <div class="gap-6">
          <button class="action-btn amber" onclick="openProductModal('${esc(p._id)}')">Edit</button>
          <button class="action-btn red"   onclick="deleteProduct('${esc(p._id)}')">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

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
window.openProductPanel = function(productId) {
  const p = _products.find(x => x._id === productId);
  if (!p) return;

  document.getElementById('pp-name').textContent = p.name;

  const variants   = getVariants(p);
  const totalStock = getTotalStock(p);
  const imgHtml    = (p.images?.length)
    ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
         ${p.images.map(img => `<img src="${esc(img)}" alt="${esc(p.name)}" style="height:80px;width:80px;object-fit:cover;border-radius:var(--radius);border:1px solid var(--border)" />`).join('')}
       </div>`
    : `<div style="height:100px;background:var(--bg2);border-radius:var(--radius);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--text-dim);margin-bottom:16px">
         <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
           <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
         </svg>
       </div>`;

  const variantsHtml = variants.length
    ? variants.map(v => {
        const qty = v.stock ?? v.quantity ?? 0;
        const cls = qty === 0 ? 'red' : qty <= (p.lowStockThreshold || 5) ? 'amber' : 'delivered';
        return `<div class="kv-row">
          <span class="kv-key">${esc(v.size || v.name || '—')}</span>
          <span class="kv-val">${badgeHtml(cls, qty + ' units')}</span>
        </div>`;
      }).join('')
    : `<div style="font-family:var(--mono);font-size:11px;color:var(--text-dim)">No variants defined</div>`;

  document.getElementById('pp-body').innerHTML = `
    ${imgHtml}
    <div>
      <div class="panel-section-title">Details</div>
      <div class="panel-inner">
        <div class="kv-row"><span class="kv-key">Category</span><span class="kv-val">${esc(p.category || '—')}</span></div>
        <div class="kv-row"><span class="kv-key">Price</span><span class="kv-val" style="font-family:var(--display)">${fmt(p.price)}</span></div>
        <div class="kv-row"><span class="kv-key">Total Stock</span><span class="kv-val">${totalStock} units</span></div>
        <div class="kv-row"><span class="kv-key">Status</span><span class="kv-val">${badgeHtml(p.isActive === false ? 'banned' : 'delivered', p.isActive === false ? 'inactive' : 'active')}</span></div>
      </div>
    </div>
    ${p.description ? `
    <div>
      <div class="panel-section-title">Description</div>
      <div class="panel-inner"><p style="padding:12px 16px;font-size:13px;color:var(--text2);line-height:1.7">${esc(p.description)}</p></div>
    </div>` : ''}
    <div>
      <div class="panel-section-title">Stock by Size</div>
      <div class="panel-inner">${variantsHtml}</div>
    </div>
    <div style="display:flex;gap:8px;padding-bottom:8px">
      <button class="btn-primary" style="flex:1" onclick="closePanels();openProductModal('${esc(p._id)}')">Edit Product</button>
      <button class="btn-secondary" onclick="closePanels();openStockModal('${esc(p._id)}')">Adjust Stock</button>
    </div>`;

  document.getElementById('overlay').classList.add('open');
  document.getElementById('product-panel').classList.add('open');
};

/* ─── Product Modal (Add / Edit) ─────────────────────────── */
window.openProductModal = function(productId) {
  _editingProductId = productId || null;
  _pmImages = [];

  const p = productId ? _products.find(x => x._id === productId) : null;

  document.getElementById('pm-subtitle').textContent = p ? 'Edit Product' : 'New Product';
  document.getElementById('pm-title').textContent    = p ? (p.name || 'Edit Product') : 'Add Product';
  document.getElementById('pm-images-preview').innerHTML = '';

  document.getElementById('pm-name').value          = p?.name         || '';
  document.getElementById('pm-category').value      = p?.category     || 'tshirts';
  document.getElementById('pm-price').value         = p?.price        || '';
  document.getElementById('pm-compare-price').value = p?.comparePrice || '';
  document.getElementById('pm-description').value   = p?.description  || '';
  document.getElementById('pm-tags').value          = (p?.tags || []).join(', ');

  if (p?.images?.length) {
    _pmImages = p.images.map(img =>
      typeof img === 'string' ? { url: img, publicId: null } : { url: img.url, publicId: img.publicId || null }
    );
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
};

window.closeProductModal = function() {
  document.getElementById('product-modal').classList.remove('open');
  _editingProductId = null;
  _pmImages = [];
};

window.addSizeRow = function(sizeVal = '', stockVal = 0) {
  const row = document.createElement('div');
  row.className = 'size-row';
  row.style.cssText = 'display:flex;gap:8px;align-items:center';
  row.innerHTML = `
    <input class="form-input" placeholder="Size (e.g. M)" value="${esc(sizeVal)}" style="width:100px;flex-shrink:0" />
    <input class="form-input" type="number" min="0" placeholder="Stock" value="${Number(stockVal) || 0}" style="width:90px;flex-shrink:0" />
    <button class="action-btn red" onclick="this.closest('.size-row').remove()" style="flex-shrink:0">Remove</button>`;
  document.getElementById('pm-sizes-list').appendChild(row);
};

window.saveProduct = async function() {
  const name    = document.getElementById('pm-name').value.trim();
  const price   = parseFloat(document.getElementById('pm-price').value) || 0;
  const category = document.getElementById('pm-category').value;
  const compare  = parseFloat(document.getElementById('pm-compare-price').value) || null;
  const desc     = document.getElementById('pm-description').value.trim();
  const tags     = document.getElementById('pm-tags').value.split(',').map(t => t.trim()).filter(Boolean);

  if (!name)  { showError('Product name is required'); return; }
  if (!price) { showError('Price is required'); return; }
  if (_pmImages.some(i => !i.url)) { showError('Please wait for all images to finish uploading'); return; }

  const variants = [];
  document.querySelectorAll('#pm-sizes-list .size-row').forEach(row => {
    const inputs = row.querySelectorAll('input');
    const size   = inputs[0]?.value?.trim();
    const stock  = parseInt(inputs[1]?.value) || 0;
    if (size) variants.push({ size, stock });
  });

  const payload = {
    name, category, price, description: desc, tags,
    comparePrice: compare,
    variants,
    sizes:  variants.map(v => v.size),
    images: _pmImages.map(i => i.url),
    stock:  variants.reduce((s, v) => s + v.stock, 0),
  };

  const btn = document.getElementById('pm-save-btn');
  btn.disabled    = true;
  btn.textContent = 'Saving…';

  try {
    if (_editingProductId) {
      const res = await api(`/admin/products/${_editingProductId}`, { method: 'PUT', body: payload });
      const idx = _products.findIndex(x => x._id === _editingProductId);
      if (idx > -1) _products[idx] = res.data || { ..._products[idx], ...payload };
      showNotice('Product updated');
    } else {
      const res = await api('/admin/products', { method: 'POST', body: payload });
      _products.unshift(res.data || { _id: Date.now().toString(), ...payload, createdAt: new Date().toISOString() });
      showNotice('Product created');
    }

    closeProductModal();
    updateProductBadgeCounts();
    renderProducts();
    updateInventoryStats?.();
    renderInventoryTable?.();
  } catch (e) {
    showError(e.message || 'Failed to save product');
  } finally {
    btn.disabled    = false;
    btn.textContent = 'Save Product';
  }
};

window.deleteProduct = async function(productId) {
  if (!confirm('Delete this product? This cannot be undone.')) return;
  try {
    await api(`/admin/products/${productId}`, { method: 'DELETE' });
    _products = _products.filter(p => p._id !== productId);
    updateProductBadgeCounts();
    renderProducts();
    updateInventoryStats?.();
    renderInventoryTable?.();
    showNotice('Product deleted');
  } catch (e) {
    showError(e.message || 'Failed to delete product');
  }
};

window.exportProducts = function() {
  const rows = [
    ['Name','Category','Price','Total Stock','Tags'],
    ..._products.map(p => [p.name, p.category, p.price, getTotalStock(p), (p.tags||[]).join('; ')])
  ];
  const csv  = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: 'vintage808-products.csv' });
  a.click();
  URL.revokeObjectURL(url);
  showNotice('Products exported as CSV');
};

/* ─── Image upload ───────────────────────────────────────── */
window.handleProductImages = async function(input) {
  const API_BASE = 'https://vintage808-api.vercel.app/api';
  const TOKEN_   = localStorage.getItem('admin_token');
  const files    = Array.from(input.files);
  if (!files.length) return;
  input.value = '';

  for (const file of files) {
    if (!file.type.startsWith('image/')) { showError(`${file.name} is not an image`); continue; }
    if (file.size > 5 * 1024 * 1024)    { showError(`${file.name} exceeds 5 MB`);     continue; }

    const pid = 'ph-' + Date.now() + Math.random().toString(36).slice(2);
    _pmImages.push({ url: null, publicId: null, _pid: pid });
    renderProductImagePreviews();

    try {
      const fd = new FormData();
      fd.append('image', file);
      const res  = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        headers: TOKEN_ ? { Authorization: `Bearer ${TOKEN_}` } : {},
        body: fd,
      });
      if (!res.ok) { const err = await res.json().catch(()=>({})); throw new Error(err.message || `Upload failed (${res.status})`); }
      const data     = await res.json();
      const url      = data.url      || data.data?.url      || data.secure_url;
      const publicId = data.publicId || data.data?.publicId || data.public_id || '';
      if (!url) throw new Error('No URL returned');
      const idx = _pmImages.findIndex(i => i._pid === pid);
      if (idx > -1) _pmImages[idx] = { url, publicId };
    } catch (e) {
      _pmImages = _pmImages.filter(i => i._pid !== pid);
      showError(`Upload failed: ${e.message}`);
    }
    renderProductImagePreviews();
  }
};

function renderProductImagePreviews() {
  document.getElementById('pm-images-preview').innerHTML = _pmImages.map((img, i) => {
    if (!img.url) return `
      <div style="width:72px;height:72px;border-radius:var(--radius);border:1px solid var(--border);background:var(--bg2);display:flex;align-items:center;justify-content:center;color:var(--text-dim)">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation:spin 1s linear infinite"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
      </div>`;
    return `<div style="position:relative;display:inline-block">
      <img src="${esc(img.url)}" style="width:72px;height:72px;object-fit:cover;border-radius:var(--radius);border:1px solid var(--border)" />
      <button onclick="removeProductImage(${i})" style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:var(--red);border:none;cursor:pointer;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center">×</button>
    </div>`;
  }).join('');
}

window.removeProductImage = async function(index) {
  const img = _pmImages[index];
  if (!img) return;
  if (img.publicId) {
    try { await api('/upload', { method: 'DELETE', body: { publicId: img.publicId } }); }
    catch (e) { console.warn('Cloudinary delete failed:', e.message); }
  }
  _pmImages.splice(index, 1);
  renderProductImagePreviews();
};