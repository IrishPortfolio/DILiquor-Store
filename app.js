// ==========================================
// 1. SUPABASE CONFIGURATION & PIN
// ==========================================
const SUPABASE_URL = 'https://fmxibchlqctcsmtfviyd.supabase.co';
const SUPABASE_KEY = 'sb_publishable_m66uuJHkW9XA6MuQeEbeYw_BdHjvWwM';
const STORE_PIN = '1234'; // Palitan mo ito ng secret PIN ninyo ng BF mo!

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let allProducts = [];
let realtimeStarted = false;
let autoRefreshTimer = null;
let isAddProdExpanded = false;

// ==========================================
// 2. PIN SECURITY CHECK
// ==========================================
function checkPin() {
  const input = document.getElementById('pin-input').value;
  if (input === STORE_PIN) {
    document.getElementById('lock-screen').style.display = 'none';
    document.getElementById('main-app').style.display = 'block';
    sessionStorage.setItem('tindahan_unlocked', 'true');
    initApp();
  } else {
    document.getElementById('pin-error').textContent = 'Maling PIN! Subukan ulit.';
  }
}

if (sessionStorage.getItem('tindahan_unlocked') === 'true') {
  document.getElementById('lock-screen').style.display = 'none';
  document.getElementById('main-app').style.display = 'block';
  initApp();
}

// ==========================================
// 3. TAB SWITCHER & COLLAPSIBLE ADD PRODUCT
// ==========================================
function switchTab(tabName) {
  const panels = document.querySelectorAll('.tab-panel');
  const buttons = document.querySelectorAll('.nav-tab');

  panels.forEach(panel => {
    panel.style.display = 'none';
  });

  buttons.forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.tab === tabName) {
      btn.classList.add('active');
    }
  });

  const activePanel = document.getElementById(`tab-${tabName}`);
  if (activePanel) {
    activePanel.style.display = 'block';
  }

  sessionStorage.setItem('tindahan_active_tab', tabName);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleAddProductForm() {
  isAddProdExpanded = !isAddProdExpanded;
  const bodyEl = document.getElementById('addprod-collapsible');
  const btnEl = document.getElementById('toggle-addprod-btn');
  if (!bodyEl || !btnEl) return;

  if (isAddProdExpanded) {
    bodyEl.style.display = 'block';
    btnEl.textContent = '✕ Isara';
  } else {
    bodyEl.style.display = 'none';
    btnEl.textContent = '➕ Magdagdag';
  }
}

// ==========================================
// 4. RECEIPT MODAL PREVIEW
// ==========================================
function openReceiptModal(url, titleText) {
  const modal = document.getElementById('receipt-modal');
  const img = document.getElementById('receipt-modal-img');
  const title = document.getElementById('receipt-modal-title');
  const link = document.getElementById('receipt-download-link');

  if (!modal || !img) return;
  title.textContent = titleText || '🧾 Resibo ng Restock';
  img.src = url;
  link.href = url;
  modal.style.display = 'flex';
}

function closeReceiptModal() {
  const modal = document.getElementById('receipt-modal');
  const img = document.getElementById('receipt-modal-img');
  if (modal) modal.style.display = 'none';
  if (img) img.src = '';
}

// ==========================================
// 5. LOAD DATA & LIVE SYNC MULA SA SUPABASE
// ==========================================
async function initApp() {
  setMonthLabel();
  setDefaultSaleDate();

  const savedTab = sessionStorage.getItem('tindahan_active_tab') || 'dashboard';
  switchTab(savedTab);

  await syncAllData();
  setupLiveSync();
  startAutoRefresh();
}

async function syncAllData() {
  await Promise.all([
    loadProducts(),
    loadMonthlyFinancials()
  ]);
  updateSyncLabel();
}

async function manualSync() {
  const label = document.getElementById('last-synced-label');
  if (label) label.textContent = 'Syncing...';
  await syncAllData();
}

function updateSyncLabel() {
  const label = document.getElementById('last-synced-label');
  if (!label) return;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit'
  });
  label.textContent = `Live • ${timeStr}`;
}

function setupLiveSync() {
  if (realtimeStarted) return;
  realtimeStarted = true;

  db.channel('tindahan-live-channel')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'products' },
      async () => {
        await loadProducts();
        updateSyncLabel();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sales' },
      async () => {
        await loadMonthlyFinancials();
        updateSyncLabel();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'restocks' },
      async () => {
        await loadMonthlyFinancials();
        updateSyncLabel();
      }
    )
    .subscribe();
}

function startAutoRefresh() {
  if (autoRefreshTimer) clearInterval(autoRefreshTimer);

  autoRefreshTimer = setInterval(async () => {
    if (!document.hidden && sessionStorage.getItem('tindahan_unlocked') === 'true') {
      await syncAllData();
    }
  }, 30000);

  document.addEventListener('visibilitychange', async () => {
    if (!document.hidden && sessionStorage.getItem('tindahan_unlocked') === 'true') {
      await syncAllData();
    }
  });
}

function setMonthLabel() {
  const now = new Date();
  const options = { month: 'long', year: 'numeric' };
  document.getElementById('current-month-label').textContent = now.toLocaleDateString('en-US', options);
}

function setDefaultSaleDate() {
  const dateInput = document.getElementById('sale-date');
  if (!dateInput) return;
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  dateInput.value = `${year}-${month}-${day}`;
}

async function loadProducts() {
  const { data, error } = await db
    .from('products')
    .select('*')
    .order('name', { ascending: true });

  if (error) {
    console.error('Error loading products:', error);
    return;
  }

  allProducts = data || [];
  renderSeparateInventories(allProducts);
  populateSaleDropdown(allProducts);
  populateRestockDropdown();
  updateStats(allProducts);
}

function buildInventoryRows(items, tbody) {
  tbody.innerHTML = '';
  if (items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#71717a;">Wala pang nakalagay na paninda rito.</td></tr>`;
    return;
  }

  items.forEach(item => {
    let statusBadge = `<span class="badge badge-ok">In Stock</span>`;
    if (item.stock === 0) {
      statusBadge = `<span class="badge badge-out">Out of Stock</span>`;
    } else if (item.stock <= 5) {
      statusBadge = `<span class="badge badge-low">Low Stock</span>`;
    }

    tbody.innerHTML += `
      <tr>
        <td><strong>${item.name}</strong></td>
        <td>₱${Number(item.price).toFixed(2)}</td>
        <td><strong>${item.stock}</strong> pcs</td>
        <td>${statusBadge}</td>
        <td>
          <button class="btn-delete" onclick="deleteItem(${item.id}, '${item.name.replace(/'/g, "\\'")}')">Delete</button>
        </td>
      </tr>
    `;
  });
}

function renderSeparateInventories(products) {
  const vapeKeyword = (document.getElementById('search-vape')?.value || '').toLowerCase();
  const alakKeyword = (document.getElementById('search-alak')?.value || '').toLowerCase();

  const vapeItems = products.filter(p => (p.category || 'Vape') === 'Vape' && p.name.toLowerCase().includes(vapeKeyword));
  const alakItems = products.filter(p => p.category === 'Alak' && p.name.toLowerCase().includes(alakKeyword));

  buildInventoryRows(vapeItems, document.getElementById('vape-inventory-body'));
  buildInventoryRows(alakItems, document.getElementById('alak-inventory-body'));
}

function populateSaleDropdown(products) {
  const select = document.getElementById('sale-product');
  select.innerHTML = '<option value="">-- Pumili ng item --</option>';

  const vapeGroup = document.createElement('optgroup');
  vapeGroup.label = '💨 Vape / Pods';

  const alakGroup = document.createElement('optgroup');
  alakGroup.label = '🍾 Alak (Liquor)';

  products.forEach(item => {
    if (item.stock > 0) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = `${item.name} (₱${item.price} - ${item.stock} left)`;
      if (item.category === 'Alak') {
        alakGroup.appendChild(opt);
      } else {
        vapeGroup.appendChild(opt);
      }
    }
  });

  if (vapeGroup.children.length > 0) select.appendChild(vapeGroup);
  if (alakGroup.children.length > 0) select.appendChild(alakGroup);
}

function populateRestockDropdown() {
  const catSelect = document.getElementById('restock-category');
  const prodSelect = document.getElementById('restock-product');
  if (!catSelect || !prodSelect) return;

  const selectedCat = catSelect.value;
  prodSelect.innerHTML = '<option value="">-- Pumili sa existing --</option>';

  const filtered = allProducts.filter(p => (p.category || 'Vape') === selectedCat);
  filtered.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = `${item.name} (Stock: ${item.stock})`;
    prodSelect.appendChild(opt);
  });

  handleRestockSelectChange();
}

function handleRestockSelectChange() {
  const prodSelect = document.getElementById('restock-product');
  const customInput = document.getElementById('restock-custom-name');
  const priceGroup = document.getElementById('custom-price-group');
  if (!prodSelect || !customInput || !priceGroup) return;

  if (prodSelect.value) {
    customInput.value = '';
    priceGroup.style.display = 'none';
  } else if (customInput.value.trim()) {
    priceGroup.style.display = 'block';
  }
}

function handleCustomNameInput() {
  const prodSelect = document.getElementById('restock-product');
  const customInput = document.getElementById('restock-custom-name');
  const priceGroup = document.getElementById('custom-price-group');
  if (!prodSelect || !customInput || !priceGroup) return;

  if (customInput.value.trim()) {
    prodSelect.value = '';
    priceGroup.style.display = 'block';
  } else {
    priceGroup.style.display = 'none';
  }
}

function updateStats(products) {
  const lowStock = products.filter(p => p.stock <= 5).length;
  document.getElementById('low-stock-count').textContent = lowStock;
}

// ==========================================
// 6. RESTOCK FORM (EXISTING OR MANUAL NEW ITEM + RECEIPT)
// ==========================================
document.getElementById('restock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById('restock-submit-btn');
  const category = document.getElementById('restock-category').value;
  const selectedId = document.getElementById('restock-product').value;
  const customName = document.getElementById('restock-custom-name').value.trim();
  const newItemPrice = parseFloat(document.getElementById('restock-new-price')?.value) || 0;
  const addQty = parseInt(document.getElementById('restock-qty').value);
  const costAmount = parseFloat(document.getElementById('restock-cost').value) || 0;
  const receiptInput = document.getElementById('restock-receipt');
  const receiptFile = receiptInput?.files?.[0] || null;

  let targetName = '';
  let existingProduct = null;

  if (selectedId) {
    existingProduct = allProducts.find(p => p.id === parseInt(selectedId));
    if (!existingProduct) {
      alert('Hindi mahanap ang napiling paninda.');
      return;
    }
    targetName = existingProduct.name;
  } else if (customName) {
    // Kung na-type na ang pangalan, tingnan kung may kapareho nang pangalan sa category na iyon
    existingProduct = allProducts.find(
      p => p.name.toLowerCase() === customName.toLowerCase() && (p.category || 'Vape') === category
    );
    targetName = existingProduct ? existingProduct.name : customName;
  } else {
    alert('Pumili sa existing paninda o mag-type nang mano-mano ng pangalan.');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Uploading & Saving...';

  let uploadedReceiptUrl = null;

  if (receiptFile) {
    const fileExt = receiptFile.name.split('.').pop();
    const fileName = `receipt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExt}`;

    const { error: uploadErr } = await db.storage
      .from('receipts')
      .upload(fileName, receiptFile, { cacheControl: '3600', upsert: false });

    if (uploadErr) {
      alert('Error sa pag-upload ng resibo: ' + uploadErr.message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'I-save ang Restock';
      return;
    }

    const { data: publicUrlData } = db.storage
      .from('receipts')
      .getPublicUrl(fileName);

    uploadedReceiptUrl = publicUrlData?.publicUrl || null;
  }

  // 1. I-update ang existing stock o gumawa ng bagong product row
  if (existingProduct) {
    const newStock = existingProduct.stock + addQty;
    const { error: stockErr } = await db
      .from('products')
      .update({ stock: newStock })
      .eq('id', existingProduct.id);

    if (stockErr) {
      alert('Error sa pag-update ng stock: ' + stockErr.message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'I-save ang Restock';
      return;
    }
  } else {
    const { error: insertProdErr } = await db
      .from('products')
      .insert([{
        category: category,
        name: targetName,
        price: newItemPrice,
        stock: addQty
      }]);

    if (insertProdErr) {
      alert('Error sa pag-save ng bagong item sa inventory: ' + insertProdErr.message);
      submitBtn.disabled = false;
      submitBtn.textContent = 'I-save ang Restock';
      return;
    }
  }

  // 2. I-record sa restocks para automatic mabawas sa monthly sales ng category
  const { error: restockErr } = await db
    .from('restocks')
    .insert([{
      category: category,
      product_name: targetName,
      quantity: addQty,
      cost_amount: costAmount,
      receipt_url: uploadedReceiptUrl
    }]);

  if (restockErr) {
    alert('Na-update ang stock pero may error sa pag-record ng gastos: ' + restockErr.message);
  }

  document.getElementById('restock-product').value = '';
  document.getElementById('restock-custom-name').value = '';
  if (document.getElementById('restock-new-price')) document.getElementById('restock-new-price').value = '';
  document.getElementById('custom-price-group').style.display = 'none';
  document.getElementById('restock-qty').value = '';
  document.getElementById('restock-cost').value = '';
  if (receiptInput) receiptInput.value = '';
  submitBtn.disabled = false;
  submitBtn.textContent = 'I-save ang Restock';

  await syncAllData();
});

// ==========================================
// 7. ADD NEW PRODUCT & DELETE
// ==========================================
document.getElementById('product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const category = document.getElementById('prod-category').value;
  const name = document.getElementById('prod-name').value.trim();
  const price = parseFloat(document.getElementById('prod-price').value);
  const stock = parseInt(document.getElementById('prod-stock').value);

  const { error } = await db.from('products').insert([{ category, name, price, stock }]);

  if (error) {
    alert('Error sa pag-save: ' + error.message);
  } else {
    document.getElementById('product-form').reset();
    await syncAllData();
  }
});

async function deleteItem(id, name) {
  const isConfirmed = confirm(`Sigurado ka bang gusto mong i-delete ang "${name}" sa inventory?`);
  if (!isConfirmed) return;

  const { error } = await db.from('products').delete().eq('id', id);

  if (error) {
    alert('Error sa pag-delete: ' + error.message);
  } else {
    await syncAllData();
  }
}

// ==========================================
// 8. RECORD A SALE & NET MONTHLY SALES
// ==========================================
document.getElementById('sale-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const productId = parseInt(document.getElementById('sale-product').value);
  const qty = parseInt(document.getElementById('sale-qty').value);
  const selectedDate = document.getElementById('sale-date').value;

  const product = allProducts.find(p => p.id === productId);
  if (!product) return;

  if (qty > product.stock) {
    alert(`Kulang ang stock! ${product.stock} piraso na lang ang natitira.`);
    return;
  }

  const totalAmount = product.price * qty;
  const newStock = product.stock - qty;
  const category = product.category || 'Vape';

  const now = new Date();
  const [y, m, d] = selectedDate.split('-').map(Number);
  const saleDateTime = new Date(
    y,
    m - 1,
    d,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds()
  ).toISOString();

  const { error: saleError } = await db.from('sales').insert([{
    category: category,
    product_name: product.name,
    quantity: qty,
    total_amount: totalAmount,
    created_at: saleDateTime
  }]);

  if (saleError) {
    alert('Error sa pag-record ng benta: ' + saleError.message);
    return;
  }

  await db.from('products').update({ stock: newStock }).eq('id', productId);

  document.getElementById('sale-form').reset();
  setDefaultSaleDate();
  await syncAllData();
});

async function loadMonthlyFinancials() {
  const now = new Date();
  const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [salesRes, restockRes] = await Promise.all([
    db.from('sales')
      .select('*')
      .gte('created_at', firstDayOfMonth)
      .order('created_at', { ascending: false }),
    db.from('restocks')
      .select('*')
      .gte('created_at', firstDayOfMonth)
      .order('created_at', { ascending: false })
  ]);

  if (salesRes.error) {
    console.error('Error loading sales:', salesRes.error);
    return;
  }

  const salesList = salesRes.data || [];
  const restockList = restockRes.data || [];

  let vapeGross = 0;
  let alakGross = 0;
  const salesBody = document.getElementById('sales-body');
  salesBody.innerHTML = '';

  if (salesList.length === 0) {
    salesBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#71717a;">Wala pang naka-record na benta ngayong buwan.</td></tr>`;
  }

  salesList.forEach(sale => {
    const amount = Number(sale.total_amount);
    const cat = sale.category || 'Vape';

    if (cat === 'Alak') {
      alakGross += amount;
    } else {
      vapeGross += amount;
    }

    const catBadge = cat === 'Alak'
      ? `<span class="badge cat-alak">🍾 Alak</span>`
      : `<span class="badge cat-vape">💨 Vape</span>`;

    const dateStr = new Date(sale.created_at).toLocaleDateString('en-PH', {
      month: 'short', day: 'numeric'
    });

    salesBody.innerHTML += `
      <tr>
        <td>${dateStr}</td>
        <td>${catBadge}</td>
        <td><strong>${sale.product_name}</strong></td>
        <td>${sale.quantity}</td>
        <td><strong>₱${amount.toFixed(2)}</strong></td>
      </tr>
    `;
  });

  let vapeRestockCost = 0;
  let alakRestockCost = 0;
  const restockBody = document.getElementById('restock-body');
  if (restockBody) {
    restockBody.innerHTML = '';
    if (restockList.length === 0) {
      restockBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#71717a;">Wala pang restock record ngayong buwan.</td></tr>`;
    }
  }

  restockList.forEach(item => {
    const cost = Number(item.cost_amount);
    const cat = item.category || 'Vape';

    if (cat === 'Alak') {
      alakRestockCost += cost;
    } else {
      vapeRestockCost += cost;
    }

    if (restockBody) {
      const catBadge = cat === 'Alak'
        ? `<span class="badge cat-alak">🍾 Alak</span>`
        : `<span class="badge cat-vape">💨 Vape</span>`;

      const dateStr = new Date(item.created_at).toLocaleDateString('en-PH', {
        month: 'short', day: 'numeric'
      });

      const receiptCell = item.receipt_url
        ? `<button type="button" class="btn-receipt" onclick="openReceiptModal('${item.receipt_url}', '🧾 ${item.product_name.replace(/'/g, "\\'")} (${dateStr})')">🧾 Resibo</button>`
        : `<span style="color:#71717a; font-size:0.75rem;">—</span>`;

      restockBody.innerHTML += `
        <tr>
          <td>${dateStr}</td>
          <td>${catBadge}</td>
          <td><strong>${item.product_name}</strong></td>
          <td>+${item.quantity}</td>
          <td style="color:#f87171;"><strong>-₱${cost.toFixed(2)}</strong></td>
          <td>${receiptCell}</td>
        </tr>
      `;
    }
  });

  const summaryEl = document.getElementById('sales-summary-text');
  if (summaryEl) {
    summaryEl.textContent = `${salesList.length} recorded sale${salesList.length === 1 ? '' : 's'} ngayong buwan`;
  }

  const restockSummaryEl = document.getElementById('restock-summary-text');
  if (restockSummaryEl) {
    restockSummaryEl.textContent = `${restockList.length} restock log${restockList.length === 1 ? '' : 's'} ngayong buwan`;
  }

  const vapeNet = vapeGross - vapeRestockCost;
  const alakNet = alakGross - alakRestockCost;
  const totalNet = vapeNet + alakNet;
  const totalRestock = vapeRestockCost + alakRestockCost;

  document.getElementById('vape-sales').textContent = `₱${vapeNet.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  document.getElementById('alak-sales').textContent = `₱${alakNet.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  document.getElementById('monthly-sales').textContent = `₱${totalNet.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

  document.getElementById('vape-restock-sub').textContent = `Restock: -₱${vapeRestockCost.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  document.getElementById('alak-restock-sub').textContent = `Restock: -₱${alakRestockCost.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  document.getElementById('total-restock-sub').textContent = `Total Restock: -₱${totalRestock.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
}

function filterInventory() {
  renderSeparateInventories(allProducts);
}

// ==========================================
// 9. END-OF-MONTH DOCUMENT REPORT GENERATOR (.DOC)
// ==========================================
async function downloadMonthlyDocReport() {
  const now = new Date();
  const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const monthTitle = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const generatedDate = now.toLocaleDateString('en-PH', {
    month: 'long', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  const [prodRes, salesRes, restockRes] = await Promise.all([
    db.from('products').select('*').order('category', { ascending: true }).order('name', { ascending: true }),
    db.from('sales').select('*').gte('created_at', firstDayOfMonth).order('created_at', { ascending: false }),
    db.from('restocks').select('*').gte('created_at', firstDayOfMonth).order('created_at', { ascending: false })
  ]);

  const products = prodRes.data || [];
  const salesList = salesRes.data || [];
  const restockList = restockRes.data || [];

  let vapeGross = 0;
  let alakGross = 0;
  salesList.forEach(s => {
    const amt = Number(s.total_amount) || 0;
    if (s.category === 'Alak') alakGross += amt;
    else vapeGross += amt;
  });

  let vapeRestock = 0;
  let alakRestock = 0;
  restockList.forEach(r => {
    const cost = Number(r.cost_amount) || 0;
    if (r.category === 'Alak') alakRestock += cost;
    else vapeRestock += cost;
  });

  const vapeNet = vapeGross - vapeRestock;
  const alakNet = alakGross - alakRestock;
  const totalGross = vapeGross + alakGross;
  const totalRestock = vapeRestock + alakRestock;
  const totalNet = vapeNet + alakNet;

  const fmtPeso = (num) => `₱${Number(num).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const inventoryRows = products.length
    ? products.map(p => {
        const status = p.stock === 0 ? 'Out of Stock' : (p.stock <= 5 ? 'Low Stock' : 'In Stock');
        return `
          <tr>
            <td>${p.category || 'Vape'}</td>
            <td>${p.name}</td>
            <td style="text-align:right;">${fmtPeso(p.price)}</td>
            <td style="text-align:center;">${p.stock} pcs</td>
            <td style="text-align:center;">${status}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="5" style="text-align:center;">Walang inventory items.</td></tr>`;

  const salesRows = salesList.length
    ? salesList.map(s => {
        const d = new Date(s.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
        return `
          <tr>
            <td>${d}</td>
            <td>${s.category || 'Vape'}</td>
            <td>${s.product_name}</td>
            <td style="text-align:center;">${s.quantity}</td>
            <td style="text-align:right;">${fmtPeso(s.total_amount)}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="5" style="text-align:center;">Walang sales ngayong buwan.</td></tr>`;

  const restockRows = restockList.length
    ? restockList.map(r => {
        const d = new Date(r.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
        return `
          <tr>
            <td>${d}</td>
            <td>${r.category || 'Vape'}</td>
            <td>${r.product_name}</td>
            <td style="text-align:center;">+${r.quantity} pcs</td>
            <td style="text-align:right;">-${fmtPeso(r.cost_amount)}</td>
            <td style="text-align:center;">${r.receipt_url ? 'May Resibo' : 'Wala'}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="6" style="text-align:center;">Walang restock logs ngayong buwan.</td></tr>`;

  const docHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>Monthly Inventory & Sales Report - ${monthTitle}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #18181b; padding: 24px; }
        h1 { margin: 0 0 4px; font-size: 22px; color: #111827; }
        .meta { color: #52525b; font-size: 12px; margin-bottom: 18px; }
        h2 { font-size: 15px; margin-top: 22px; margin-bottom: 8px; border-bottom: 2px solid #d4af37; padding-bottom: 4px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 12px; }
        th, td { border: 1px solid #d4d4d8; padding: 7px 9px; }
        th { background-color: #f4f4f5; text-align: left; font-weight: bold; }
        .summary-box td { background-color: #fafafa; }
      </style>
    </head>
    <body>
      <h1>🏪 Tindahan Tracker — Monthly Inventory & Sales Report</h1>
      <div class="meta">
        <strong>Period:</strong> ${monthTitle} &nbsp;|&nbsp;
        <strong>Generated:</strong> ${generatedDate}
      </div>

      <h2>1. Monthly Financial Summary (${monthTitle})</h2>
      <table class="summary-box">
        <thead>
          <tr>
            <th>Category</th>
            <th style="text-align:right;">Gross Sales</th>
            <th style="text-align:right;">Restock Gastos</th>
            <th style="text-align:right;">Net Sales</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Vape / Pods</strong></td>
            <td style="text-align:right;">${fmtPeso(vapeGross)}</td>
            <td style="text-align:right;">-${fmtPeso(vapeRestock)}</td>
            <td style="text-align:right;"><strong>${fmtPeso(vapeNet)}</strong></td>
          </tr>
          <tr>
            <td><strong>Alak (Liquor)</strong></td>
            <td style="text-align:right;">${fmtPeso(alakGross)}</td>
            <td style="text-align:right;">-${fmtPeso(alakRestock)}</td>
            <td style="text-align:right;"><strong>${fmtPeso(alakNet)}</strong></td>
          </tr>
          <tr>
            <td><strong>TOTAL</strong></td>
            <td style="text-align:right;"><strong>${fmtPeso(totalGross)}</strong></td>
            <td style="text-align:right;"><strong>-${fmtPeso(totalRestock)}</strong></td>
            <td style="text-align:right;"><strong>${fmtPeso(totalNet)}</strong></td>
          </tr>
        </tbody>
      </table>

      <h2>2. Current Inventory Snapshot (${products.length} Items)</h2>
      <table>
        <thead>
          <tr>
            <th>Category</th>
            <th>Paninda</th>
            <th style="text-align:right;">Presyo</th>
            <th style="text-align:center;">Stock</th>
            <th style="text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>${inventoryRows}</tbody>
      </table>

      <h2>3. Whole Month Sales Records (${salesList.length} Transactions)</h2>
      <table>
        <thead>
          <tr>
            <th>Petsa</th>
            <th>Category</th>
            <th>Paninda</th>
            <th style="text-align:center;">Qty</th>
            <th style="text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${salesRows}</tbody>
      </table>

      <h2>4. Whole Month Restock & Gastos Records (${restockList.length} Logs)</h2>
      <table>
        <thead>
          <tr>
            <th>Petsa</th>
            <th>Category</th>
            <th>Paninda</th>
            <th style="text-align:center;">Added Qty</th>
            <th style="text-align:right;">Gastos</th>
            <th style="text-align:center;">Resibo</th>
          </tr>
        </thead>
        <tbody>${restockRows}</tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeMonth = monthTitle.replace(/\s+/g, '_');
  a.href = url;
  a.download = `Tindahan_Report_${safeMonth}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
