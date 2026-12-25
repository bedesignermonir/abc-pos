/**
 * ABC POS - Partner Dashboard, POS Entry & Admin Partner Management
 * Module: js/partner.js
 */

let partnerMemberSyncRunning = false;
let partnerDetailState = { uid: '', date: '' };
let partnerLedgerTxns = [];
let partnerHistoryTxns = [];
let partnerActiveView = 'sales';
let partnerDueGroups = [];

function refreshPartnerSaleCatalog() {
  const container = document.getElementById('partnerItemsContainer');
  if (!container) return;
  container.querySelectorAll('.partner-item-row').forEach(row => {
    const select = row.querySelector('.partner-item-select');
    if (!select) return;
    const selected = select.value;
    const names = [...new Set((partnerCatalog.presetItems || '').split('\n').map(name => name.trim()).filter(Boolean))];
    select.replaceChildren(new Option('-- আইটেম বাছাই --', ''));
    names.forEach(name => select.add(new Option(name, name)));
    select.add(new Option('✏️ কাস্টম আইটেম', '__custom__'));
    select.value = names.includes(selected) || selected === '__custom__' ? selected : '';
    updatePartnerSaleItem(select, false);
  });
  calculatePartnerSale();
}

function addPartnerSaleItem(selectedName = '') {
  const container = document.getElementById('partnerItemsContainer');
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'partner-item-row';
  const select = document.createElement('select');
  select.className = 'partner-item-select';
  select.setAttribute('aria-label', 'পণ্য বা সেবার নাম');
  const names = [...new Set((partnerCatalog.presetItems || '').split('\n').map(name => name.trim()).filter(Boolean))];
  select.add(new Option('-- আইটেম বাছাই --', ''));
  names.forEach(name => select.add(new Option(name, name)));
  select.add(new Option('✏️ কাস্টম আইটেম', '__custom__'));
  select.value = names.includes(selectedName) ? selectedName : '';
  select.addEventListener('change', () => updatePartnerSaleItem(select, true));
  const choice = document.createElement('div');
  choice.className = 'partner-item-choice';

  const customName = document.createElement('input');
  customName.type = 'text';
  customName.className = 'partner-custom-name';
  customName.maxLength = 160;
  customName.placeholder = 'কাস্টম নাম';
  customName.setAttribute('aria-label', 'কাস্টম আইটেমের নাম');
  customName.hidden = true;
  customName.addEventListener('input', calculatePartnerSale);

  const quantity = document.createElement('input');
  quantity.type = 'number';
  quantity.className = 'partner-item-qty';
  quantity.min = '1';
  quantity.step = '1';
  quantity.value = '1';
  quantity.setAttribute('aria-label', 'পরিমাণ');
  quantity.addEventListener('input', calculatePartnerSale);

  const price = document.createElement('input');
  price.type = 'number';
  price.className = 'partner-item-price';
  price.min = '0';
  price.step = '0.01';
  price.value = '0';
  price.setAttribute('aria-label', 'প্রতি ইউনিট বিক্রয় মূল্য');
  price.addEventListener('input', calculatePartnerSale);

  const cost = document.createElement('input');
  cost.type = 'number';
  cost.className = 'partner-item-cost';
  cost.min = '0';
  cost.step = '0.01';
  cost.value = '0';
  cost.readOnly = true;
  cost.setAttribute('aria-label', 'প্রতি ইউনিট কস্ট');

  const lineTotal = document.createElement('span');
  lineTotal.className = 'partner-line-total';
  lineTotal.textContent = formatMoney(0);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'partner-remove-item';
  remove.textContent = '×';
  remove.setAttribute('aria-label', 'আইটেম সরান');
  remove.addEventListener('click', () => {
    if (container.querySelectorAll('.partner-item-row').length === 1) {
      select.value = '';
      customName.value = '';
      customName.hidden = true;
      quantity.value = '1';
      price.value = '0';
      cost.value = '0';
      lineTotal.textContent = formatMoney(0);
    } else {
      row.remove();
    }
    calculatePartnerSale();
  });

  choice.append(select, customName);
  row.append(choice, quantity, price, cost, lineTotal, remove);
  container.appendChild(row);
  if (selectedName) updatePartnerSaleItem(select, true);
  calculatePartnerSale();
}

function updatePartnerSaleItem(select, applyPresetPrices) {
  const row = select.closest('.partner-item-row');
  const customName = row.querySelector('.partner-custom-name');
  const priceInput = row.querySelector('.partner-item-price');
  const costInput = row.querySelector('.partner-item-cost');
  customName.hidden = select.value !== '__custom__';
  if (select.value !== '__custom__') customName.value = '';
  if (applyPresetPrices) {
    const name = select.value;
    priceInput.value = name && name !== '__custom__' ? safeNum(partnerCatalog.sellingPrices[name]) : 0;
    costInput.value = name && name !== '__custom__' ? safeNum(partnerCatalog.costPrices[name]) : 0;
  } else if (select.value === '__custom__') {
    costInput.value = '0';
  }
  calculatePartnerSale();
}

function getPartnerSaleDraft() {
  const rows = [...document.querySelectorAll('#partnerItemsContainer .partner-item-row')];
  const items = rows.map(row => {
    const select = row.querySelector('.partner-item-select');
    const name = select.value === '__custom__'
      ? row.querySelector('.partner-custom-name').value.trim()
      : select.value;
    const qty = Math.floor(safeNum(row.querySelector('.partner-item-qty').value));
    const price = Math.max(0, safeNum(row.querySelector('.partner-item-price').value));
    const costPrice = Math.max(0, safeNum(row.querySelector('.partner-item-cost').value));
    const total = Number((qty * price).toFixed(2));
    const costTotal = Number((qty * costPrice).toFixed(2));
    return { name, qty, price, costPrice, total, costTotal };
  }).filter(item => item.name && item.qty > 0);
  const subtotal = Number(items.reduce((sum, item) => sum + item.total, 0).toFixed(2));
  const costTotal = Number(items.reduce((sum, item) => sum + item.costTotal, 0).toFixed(2));
  const discountAmount = Math.max(0, safeNum(document.getElementById('partnerDiscountAmount').value));
  const discountType = document.getElementById('partnerDiscountType').value;
  const requestedDiscount = discountType === 'percent' ? subtotal * discountAmount / 100 : discountAmount;
  const discount = Number(Math.min(Math.max(0, subtotal - costTotal), Math.max(0, requestedDiscount)).toFixed(2));
  const total = Number(Math.max(0, subtotal - discount).toFixed(2));
  const netProfit = Number(Math.max(0, total - costTotal).toFixed(2));
  const sharePercent = Math.min(100, Math.max(0, safeNum(currentAccess.sharePercent ?? 40)));
  const partnerShare = Number((netProfit * sharePercent / 100).toFixed(2));
  const ownerShare = Number((netProfit - partnerShare).toFixed(2));
  return { items, subtotal, discount, discountAmount, discountType, total, costTotal, netProfit, sharePercent, partnerShare, ownerShare };
}

function calculatePartnerProfitShares(sale, fallbackPercent = 40) {
  const netProfit = Math.max(0, safeNum(sale.netProfit !== undefined
    ? sale.netProfit
    : safeNum(sale.total) - safeNum(sale.costTotal)));
  const savedPercent = sale.profitSharePercent !== undefined && sale.profitSharePercent !== null
    ? sale.profitSharePercent
    : fallbackPercent;
  const sharePercent = Math.min(100, Math.max(0, safeNum(savedPercent)));
  const partnerShare = Number((netProfit * sharePercent / 100).toFixed(2));
  return { partnerShare, ownerShare: Number((netProfit - partnerShare).toFixed(2)) };
}

function calculatePartnerSale() {
  const container = document.getElementById('partnerItemsContainer');
  if (!container) return null;
  const draft = getPartnerSaleDraft();
  [...container.querySelectorAll('.partner-item-row')].forEach(row => {
    const qty = Math.max(0, Math.floor(safeNum(row.querySelector('.partner-item-qty').value)));
    const price = Math.max(0, safeNum(row.querySelector('.partner-item-price').value));
    row.querySelector('.partner-line-total').textContent = formatMoney(qty * price);
  });
  document.getElementById('partnerSubtotal').textContent = formatMoney(draft.subtotal);
  document.getElementById('partnerDiscount').textContent = '-' + formatMoney(draft.discount);
  document.getElementById('partnerCostTotal').textContent = formatMoney(draft.costTotal);
  document.getElementById('partnerNetProfit').textContent = formatMoney(draft.netProfit);
  document.getElementById('partnerSalePartnerShare').textContent = formatMoney(draft.partnerShare);
  document.getElementById('partnerSaleOwnerShare').textContent = formatMoney(draft.ownerShare);
  document.getElementById('partnerSaleGrandTotal').textContent = formatMoney(draft.total);
  return draft;
}

async function attachPartnerListeners(uid) {
  await firestorePersistenceReady;
  if (currentUserId !== uid || currentAccess.role !== 'Partner/Staff') return;
  stopBusinessListeners();
  // ১) আগেই সদস্যপদ যাচাই — members ডক না থাকলেও আর "permission denied" অ্যালার্ট স্প্যাম হবে না
  let memberDoc = null;
  try {
    const memberSnap = await getMembersRef().doc(uid).get();
    if (memberSnap.exists) memberDoc = memberSnap.data();
  } catch (e) {
    console.warn('[partner] tenant membership pre-check failed:', e && (e.code || e.message));
  }
  partnerSales = [];
  partnerExpenses = [];
  partnerSettlements = [];
  partnerCatalog = { presetItems: '', costPrices: {}, sellingPrices: {} };
  const partnerItemsContainer = document.getElementById('partnerItemsContainer');
  if (partnerItemsContainer) partnerItemsContainer.replaceChildren();
  addPartnerSaleItem();
  renderPartnerDashboard();
  const salesUnsubscribe = getPartnerSalesRef().where('partnerUid', '==', uid)
    .onSnapshot(snapshot => {
      partnerSales = snapshot.docs.map(doc => ({ ...doc.data(), docId: doc.id }))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      renderPartnerDashboard();
    }, error => handleFirestoreSyncError('পার্টনার বিক্রয়', error));
  const expensesUnsubscribe = getPartnerExpensesRef().where('partnerUid', '==', uid)
    .onSnapshot(snapshot => {
      partnerExpenses = snapshot.docs.map(doc => ({ ...doc.data(), docId: doc.id }))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      renderPartnerDashboard();
    }, error => handleFirestoreSyncError('পার্টনার খরচ', error));
  const settlementsUnsubscribe = getBusinessRef().collection('settlements').where('partnerUid', '==', uid)
    .onSnapshot(snapshot => {
      partnerSettlements = snapshot.docs.map(doc => doc.data());
      renderPartnerDashboard();
    }, error => handleFirestoreSyncError('পার্টনার সেটেলমেন্ট', error));
  const businessUnsubscribe = getBusinessRef().onSnapshot(snapshot => {
    if (!snapshot.exists) return;
    const business = snapshot.data();
    businessCashBalance = Math.max(0, safeNum(business.operationalCashBalance));
    partnerCatalog = {
      presetItems: business.presetItems || '',
      costPrices: business.costPrices || {},
      sellingPrices: business.sellingPrices || {}
    };
    refreshPartnerSaleCatalog();
    renderPartnerDashboard();
  }, error => handleFirestoreSyncError('অপারেশনাল ক্যাশ', error));
  const memberUnsubscribe = getMembersRef().doc(uid).onSnapshot(snapshot => {
    if (!snapshot.exists) {
      // members ডক নেই — র-এরর/অ্যালার্ট স্প্যাম নয়; users প্রোফাইলের লাভের ভাগ দিয়ে চালিয়ে যাও
      const fallbackShare = currentAccess && currentAccess.sharePercent;
      if (fallbackShare !== undefined && fallbackShare !== null) currentAccess.sharePercent = fallbackShare;
      setSyncStatus(navigator.onLine ? 'pending' : 'offline',
        'পার্টনার সদস্যপদ রেকর্ড পাওয়া যায়নি · এডমিন থেকে "ভাগ সংরক্ষণ" করান');
      renderPartnerDashboard();
      calculatePartnerSale();
      return;
    }
    const member = snapshot.data();
    if (member.sharePercent !== undefined) currentAccess.sharePercent = member.sharePercent;
    renderPartnerDashboard();
    calculatePartnerSale();
  }, error => {
    handleFirestoreSyncError('পার্টনারের লাভের ভাগ', error);
  });
  businessUnsubscribers.push(salesUnsubscribe, expensesUnsubscribe, settlementsUnsubscribe, businessUnsubscribe, memberUnsubscribe);
  const metricsInput = document.getElementById('partnerMetricsDate');
  if (metricsInput && !metricsInput.value) metricsInput.value = localDateKey();
  const dateInput = document.getElementById('partnerHistoryDate');
  if (dateInput && !dateInput.value) dateInput.value = localDateKey();
}

function renderPartnerDashboard() {
  const metricsDateInput = document.getElementById('partnerMetricsDate');
  if (metricsDateInput && !metricsDateInput.value) metricsDateInput.value = localDateKey();
  const selectedDate = (metricsDateInput && metricsDateInput.value) || localDateKey();
  const isToday = selectedDate === localDateKey();

  const dateSales = partnerSales.filter(sale => localDateKey(sale.date) === selectedDate);
  const totalSales = dateSales.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const partnerPercent = Math.min(100, Math.max(0, safeNum(currentAccess.sharePercent ?? 40)));
  const dateShares = dateSales.reduce((shares, sale) => {
    const saleShares = calculatePartnerProfitShares(sale, partnerPercent);
    shares.partner += saleShares.partnerShare;
    shares.owner += saleShares.ownerShare;
    return shares;
  }, { partner: 0, owner: 0 });

  const settledSales = new Set(partnerSettlements.flatMap(settlement => settlement.salesIds || []));
  const settledExpenses = new Set(partnerSettlements.flatMap(settlement => settlement.expenseIds || []));

  // Only unsettled cash sales can contribute to the amount due for handover.
  const handoverEligibleSales = dateSales.filter(sale =>
    !settledSales.has(sale.docId) && sale.paymentType !== 'due' && safeNum(sale.dueAmount) <= 0);

  const pendingSalesTotal = handoverEligibleSales.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const pendingPartnerProfit = handoverEligibleSales.reduce(
    (sum, sale) => sum + calculatePartnerProfitShares(sale, partnerPercent).partnerShare, 0);

  const dateExpenses = partnerExpenses.filter(expense => localDateKey(expense.date) === selectedDate);
  const pendingPartnerExpenses = dateExpenses
    .filter(expense => !settledExpenses.has(expense.docId))
    .reduce((sum, expense) => sum + safeNum(expense.amount), 0);

  const handoverDue = Number(Math.max(0, pendingSalesTotal - pendingPartnerProfit - pendingPartnerExpenses).toFixed(2));

  const salesCardLabel = document.getElementById('partnerSalesCardLabel');
  if (salesCardLabel) {
    salesCardLabel.textContent = isToday ? 'আজকের বিক্রি' : 'মোট বিক্রি';
  }
  document.getElementById('partnerTodaySales').textContent = formatMoney(totalSales);
  document.getElementById('partnerTodayShare').textContent = formatMoney(dateShares.partner);
  document.getElementById('ownerTodayShare').textContent = formatMoney(dateShares.owner);
  document.getElementById('partnerSharePercent').textContent = toBnNum(partnerPercent);
  document.getElementById('ownerSharePercent').textContent = toBnNum(100 - partnerPercent);
  document.getElementById('partnerPendingCash').textContent = formatMoney(Math.max(0, handoverDue));

  const pendingSublabel = document.getElementById('partnerPendingCashSublabel');
  if (pendingSublabel) {
    pendingSublabel.textContent = 'বিক্রি ' + formatMoney(pendingSalesTotal) + ' − আমার অংশ ' + formatMoney(pendingPartnerProfit) + ' − খরচ ' + formatMoney(pendingPartnerExpenses);
  }

  const historyDateInput = document.getElementById('partnerHistoryDate');
  if (historyDateInput && !historyDateInput.value) historyDateInput.value = localDateKey();
  const selectedHistoryDay = historyDateInput && historyDateInput.value;
  const partnerSearchInput = document.getElementById('partnerSearchFilter');
  const partnerSearch = (partnerSearchInput ? partnerSearchInput.value : '').trim().toLowerCase();
  const historySales = partnerSales.filter(sale => {
    if (selectedHistoryDay && localDateKey(sale.date) !== selectedHistoryDay) return false;
    if (!partnerSearch) return true;
    const customer = String(sale.customer || '').toLowerCase();
    const phone = String(sale.phone || '');
    const invoiceNo = String(sale.invoiceNo || '').toLowerCase();
    return customer.includes(partnerSearch) || phone.includes(partnerSearch) || invoiceNo.includes(partnerSearch);
  });
  const historyExpenses = partnerExpenses.filter(expense =>
    !selectedHistoryDay || localDateKey(expense.date) === selectedHistoryDay);

  const salesList = document.getElementById('partnerSalesHistory');
  if (salesList) {
    partnerHistoryTxns = historySales.map(sale => buildPartnerSaleTxn(sale, partnerPercent, {
      settled: settledSales.has(sale.docId)
    }));
    salesList.innerHTML = partnerHistoryTxns.length
      ? '<div class="invoice-list partner-history-list">' + partnerHistoryTxns.map((txn, index) =>
        buildPartnerTxnRowHtml(txn, index, 'openPartnerHistoryTxn',
          `<span class="partner-inv-tag">আমার অংশ ${formatMoney(txn.partnerShare)}</span>`,
          'sendPartnerHistoryTxnWhatsApp', 'printPartnerHistoryTxn')).join('') + '</div>'
      : '<div class="empty">এই তারিখে কোনো বিক্রির রেকর্ড নেই</div>';
  }
  const expenseList = document.getElementById('partnerExpensesHistory');
  if (expenseList) {
    expenseList.innerHTML = historyExpenses.length ? historyExpenses.map(expense => `
      <div class="role-record">${escapeHtml(expense.description)} · ${toBnNum(expense.qty)} × ${formatMoney(safeNum(expense.amount) / Math.max(1, safeNum(expense.qty)))} = ${formatMoney(expense.amount)}
        <div>${formatDate(expense.date)} · ${settledExpenses.has(expense.docId) ? 'হিসাবে যুক্ত' : 'হস্তান্তর বাকি'}</div>
      </div>`).join('') : '<div class="empty">এই তারিখে কোনো খরচের রেকর্ড নেই</div>';
  }
  renderPartnerDueList();
  renderPartnerCustomerList();
  applyPartnerView();
}

function applyPartnerView() {
  const views = {
    sales: document.getElementById('partnerSalesMainView'),
    due: document.getElementById('partnerDueView'),
    customers: document.getElementById('partnerCustomersView')
  };
  Object.keys(views).forEach(key => {
    if (views[key]) views[key].hidden = partnerActiveView !== key;
  });
  document.querySelectorAll('[data-partner-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.partnerView === partnerActiveView);
  });
}

function switchPartnerView(view) {
  partnerActiveView = view === 'due' ? 'due' : (view === 'customers' ? 'customers' : 'sales');
  applyPartnerView();
  if (partnerActiveView === 'due') renderPartnerDueList();
  if (partnerActiveView === 'customers') renderPartnerCustomerList();
}

function partnerSaleDueAmount(sale) {
  if (!sale) return 0;
  if (sale.dueAmount !== undefined && sale.dueAmount !== null && sale.dueAmount !== '') {
    return Math.max(0, Number(safeNum(sale.dueAmount).toFixed(2)));
  }
  return (sale.paymentType === 'due' || sale.paymentStatus === 'due')
    ? Math.max(0, Number(safeNum(sale.total).toFixed(2))) : 0;
}

function getPartnerDueGroups() {
  const map = new Map();
  (Array.isArray(partnerSales) ? partnerSales : []).forEach(sale => {
    const due = partnerSaleDueAmount(sale);
    if (due <= 0.001) return;
    const name = String(sale.customer || '').trim();
    const phone = String(sale.phone || '').trim();
    const phoneKey = normalizeCustomerPhone(phone);
    const nameKey = name.toLowerCase();
    const key = phoneKey ? 'p:' + phoneKey : (nameKey ? 'n:' + nameKey : '');
    if (!key) return;
    let group = map.get(key);
    if (!group) {
      group = { key, name: '', phone: '', latestDate: '', invoices: [], totalDue: 0 };
      map.set(key, group);
    }
    if (!group.phone && phone) group.phone = phoneKey || phone;
    if (name && (!group.name || String(sale.date || '') >= String(group.latestDate || ''))) {
      group.name = name;
      group.latestDate = sale.date || '';
    }
    group.invoices.push({
      id: sale.docId || sale.id || sale.invoiceNo || '',
      invoiceNo: sale.invoiceNo || 'N/A',
      customer: name,
      phone,
      date: sale.date || '',
      total: safeNum(sale.total),
      dueAmount: due,
      paymentType: 'due',
      paymentStatus: 'due'
    });
    group.totalDue += due;
  });
  return [...map.values()].map(group => {
    group.invoices.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    group.totalDue = Number(group.totalDue.toFixed(2));
    group.count = group.invoices.length;
    group.oldestDate = group.invoices.length ? group.invoices[0].date : '';
    group.newestDate = group.invoices.length ? group.invoices[group.invoices.length - 1].date : '';
    return group;
  }).sort((a, b) => String(b.newestDate || '').localeCompare(String(a.newestDate || ''))
    || b.totalDue - a.totalDue
    || String(a.name || '').localeCompare(String(b.name || '')));
}

function renderPartnerDueList() {
  const wrap = document.getElementById('partnerDueList');
  if (!wrap) return;
  partnerDueGroups = getPartnerDueGroups();
  const total = partnerDueGroups.reduce((sum, group) => sum + group.totalDue, 0);
  const totalEl = document.getElementById('partnerDueListTotal');
  const countEl = document.getElementById('partnerDueListCount');
  if (totalEl) totalEl.textContent = formatMoney(total);
  if (countEl) countEl.textContent = toBnNum(partnerDueGroups.length) + ' জন';
  if (!partnerDueGroups.length) {
    wrap.innerHTML = '<div class="empty"><div class="icon">✅</div><div>এই মুহূর্তে কোনো বাকি নেই</div></div>';
    return;
  }
  wrap.innerHTML = partnerDueGroups.map((group, index) => {
    const dateRange = group.oldestDate && group.newestDate && formatDate(group.oldestDate) !== formatDate(group.newestDate)
      ? formatDate(group.oldestDate) + ' – ' + formatDate(group.newestDate)
      : formatDate(group.newestDate || group.oldestDate);
    const breakdown = group.invoices
      .map(inv => `${formatDueDayLabel(inv.date)}: ${formatMoney(inv.dueAmount)}`)
      .join(' + ');
    return `<div class="due-item due-group">
  <div class="due-item-top">
    <div>
      <div class="due-customer">👤 ${escapeHtml(group.name || 'নামহীন কাস্টমার')}</div>
      <div class="due-meta">${group.phone ? '📱 ' + escapeHtml(group.phone) + ' • ' : ''}🧾 ${toBnNum(group.count)}টি বাকি বিল</div>
    </div>
    <div class="due-amount">বাকি ${formatMoney(group.totalDue)}</div>
  </div>
  <div class="due-meta">📅 ${dateRange}</div>
  <div class="due-breakdown">${breakdown} = ${formatMoney(group.totalDue)}</div>
  <div class="due-actions">
    <button type="button" class="due-wa" onclick="sendPartnerDueReminder(${index})">📱 WhatsApp রিমাইন্ডার</button>
  </div>
</div>`;
  }).join('');
}

function sendPartnerDueReminder(index) {
  const group = partnerDueGroups[Number(index)];
  if (!group) return showToast('বাকির হিসাব পাওয়া যায়নি', 'error');
  const list = group.invoices.filter(inv => safeNum(inv.dueAmount) > 0.001);
  if (!list.length) return showToast('এই কাস্টমারের কোনো বাকি নেই', 'error');
  try {
    // অ্যাডমিনের একই বাকি-রিমাইন্ডার বিল্ডার ও টেমপ্লেট
    openWhatsAppMessage(group.phone, buildGroupDueReminderMessage({ ...group, invoices: list }));
  } catch (err) {
    console.error('sendPartnerDueReminder error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

function getPartnerCustomerGroups() {
  const map = new Map();
  (Array.isArray(partnerSales) ? partnerSales : []).forEach(sale => {
    const name = String(sale.customer || '').trim();
    const phone = String(sale.phone || '').trim();
    const phoneKey = normalizeCustomerPhone(phone);
    const nameKey = name.toLowerCase();
    const key = phoneKey ? 'p:' + phoneKey : (nameKey ? 'n:' + nameKey : '');
    if (!key) return;
    let group = map.get(key);
    if (!group) {
      group = { key, name: '', phone: '', lastDate: '', invoiceCount: 0, totalSales: 0, totalDue: 0 };
      map.set(key, group);
    }
    if (!group.phone && phone) group.phone = phoneKey || phone;
    if (name && String(sale.date || '') >= String(group.lastDate || '')) {
      group.name = name;
      group.lastDate = sale.date || '';
    } else if (name && !group.name) {
      group.name = name;
    }
    group.invoiceCount += 1;
    group.totalSales += safeNum(sale.total);
    group.totalDue += partnerSaleDueAmount(sale);
  });
  return [...map.values()].map(group => ({
    ...group,
    totalSales: Number(group.totalSales.toFixed(2)),
    totalDue: Number(group.totalDue.toFixed(2))
  })).sort((a, b) => b.totalDue - a.totalDue
    || String(b.lastDate || '').localeCompare(String(a.lastDate || ''))
    || String(a.name || '').localeCompare(String(b.name || '')));
}

function renderPartnerCustomerList() {
  const wrap = document.getElementById('partnerCustomerList');
  if (!wrap) return;
  const groups = getPartnerCustomerGroups();
  const countEl = document.getElementById('partnerCustomerListCount');
  const dueEl = document.getElementById('partnerCustomerListDue');
  if (countEl) countEl.textContent = toBnNum(groups.length) + ' জন';
  if (dueEl) dueEl.textContent = formatMoney(groups.reduce((sum, group) => sum + group.totalDue, 0));
  if (!groups.length) {
    wrap.innerHTML = '<div class="empty"><div class="icon">👥</div><div>কোনো কাস্টমার নেই</div></div>';
    return;
  }
  wrap.innerHTML = groups.map(group => `
<div class="customer-item${group.totalDue > 0.001 ? ' has-due' : ''}">
  <div class="customer-item-top">
    <div>
      <div class="due-customer">👤 ${escapeHtml(group.name || 'নামহীন কাস্টমার')}</div>
      <div class="due-meta">${group.phone ? '📱 ' + escapeHtml(group.phone) + ' • ' : ''}${toBnNum(group.invoiceCount)}টি ইনভয়েস</div>
    </div>
    ${group.totalDue > 0.001
      ? `<div class="due-amount">বাকি ${formatMoney(group.totalDue)}</div>`
      : '<div class="customer-paid-tag">✅ বাকি নেই</div>'}
  </div>
  <div class="due-meta">মোট বিক্রয় ${formatMoney(group.totalSales)}</div>
</div>`).join('');
}

function savePartnerSale(event) {
  event.preventDefault();
  const partnerUid = auth.currentUser && auth.currentUser.uid;
  if (currentAccess.role !== 'Partner/Staff' || !partnerUid || partnerUid !== currentUserId) return showToast(PENDING_APPROVAL_MESSAGE, 'error');
  const customer = document.getElementById('partnerCustomer').value.trim();
  const phone = document.getElementById('partnerPhone').value.trim();
  const paymentType = document.querySelector('input[name="partnerPaymentType"]:checked').value;
  const draft = calculatePartnerSale();
  if (!customer) return showToast('কাস্টমারের নাম দিন।', 'error');
  if (!draft || !draft.items.length) return showToast('কমপক্ষে একটি আইটেম বাছাই বা লিখুন।', 'error');
  if (draft.items.some(item => item.qty < 1 || !Number.isFinite(item.price) || item.price < 0 || item.costPrice < 0)) {
    return showToast('প্রতিটি আইটেমের সঠিক পরিমাণ, বিক্রয়মূল্য ও কস্ট লিখুন।', 'error');
  }
  if (draft.costTotal > draft.total) return showToast('মোট কস্ট বিক্রয়মূল্যের বেশি হতে পারবে না।', 'error');
  if (draft.total <= 0) return showToast('সর্বমোট বিক্রয় শূন্যের বেশি হতে হবে।', 'error');
  const saleId = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const sale = {
    id: saleId,
    partnerUid,
    partnerEmail: auth.currentUser.email || '',
    customer,
    phone,
    items: draft.items,
    subtotal: draft.subtotal,
    discount: draft.discount,
    discountAmount: draft.discountAmount,
    discountType: draft.discountType,
    total: draft.total,
    costTotal: draft.costTotal,
    netProfit: draft.netProfit,
    profitSharePercent: draft.sharePercent,
    partnerShare: draft.partnerShare,
    ownerShare: draft.ownerShare,
    paymentType,
    paymentStatus: paymentType === 'due' ? 'due' : 'paid',
    dueAmount: paymentType === 'due' ? draft.total : 0,
    cashBalanceApplied: paymentType === 'cash',
    invoiceNo: 'P-' + saleId,
    date: new Date().toISOString(),
    settled: false,
    createdAt: new Date().toISOString()
  };
  const dueCreditor = paymentType === 'due' ? {
    id: Date.now(),
    name: customer,
    taken: draft.total,
    paid: 0,
    due: draft.total,
    date: sale.date,
    source: 'pos_sale',
    sourcePartnerSaleId: saleId,
    invoiceNo: sale.invoiceNo
  } : null;
  if (dueCreditor) sale.dueLedgerId = dueCreditor.id;
  try {
    // Cloud-first: offline ফরকিরিয়েট ব্লক করা হয়
    if (!navigator.onLine) {
      return showToast('ইন্টারনেট সংযোগ নেই! আপনার হিসাব বা সেলস ক্লাউডে সিঙ্ক করার জন্য ইন্টারনেট সংযোগ প্রয়োজন।', 'error');
    }
    const cashDelta = paymentType === 'cash'
      ? Number((safeNum(draft.total) - safeNum(draft.partnerShare)).toFixed(2)) : 0;
    const applySaleWrites = (batch) => {
      batch.set(getPartnerSalesRef().doc(saleId), sale);
      batch.update(getBusinessRef(), {
        operationalCashBalance: firebase.firestore.FieldValue.increment(cashDelta),
        lastLedgerId: saleId,
        lastLedgerType: 'partner_sale',
        updatedAt: new Date().toISOString()
      });
      if (dueCreditor) batch.set(getCreditorsRef().doc(String(dueCreditor.id)), dueCreditor);
    };
    // প্রতিবার নতুন ব্যাচ তৈরি হয় — টোকেন রিফ্রেশের পর রিট্রাইও কাজ করবে
    trackFirestoreWrite(() => {
      const batch = db.batch();
      applySaleWrites(batch);
      return batch.commit();
    }, 'পার্টনার বিক্রয়');
    if (dueCreditor) {
      creditors.unshift(dueCreditor);
      saveCreditors();
    }
    businessCashBalance = Math.max(0, Number((safeNum(businessCashBalance) + cashDelta).toFixed(2)));
    document.getElementById('partnerSaleForm').reset();
    document.getElementById('partnerItemsContainer').replaceChildren();
    addPartnerSaleItem();
    calculatePartnerSale();
    showToast(paymentType === 'due'
      ? 'বাকি বিক্রয় সংরক্ষিত হয়েছে · পাওনাদার লেজারে যোগ হয়েছে'
      : 'নগদ বিক্রয় সংরক্ষিত হয়েছে · ক্যাশ ব্যালেন্স আপডেট হচ্ছে');
  } catch (error) {
    showFirestoreOperationError(error, 'বিক্রয় সংরক্ষণ হয়নি');
  }
}

function savePartnerExpense(event) {
  event.preventDefault();
  const partnerUid = auth.currentUser && auth.currentUser.uid;
  if (currentAccess.role !== 'Partner/Staff' || !partnerUid || partnerUid !== currentUserId) return showToast(PENDING_APPROVAL_MESSAGE, 'error');

  const description = document.getElementById('partnerExpenseDescription').value.trim();
  const qty = Math.floor(safeNum(document.getElementById('partnerExpenseQty').value));
  const amount = Number(safeNum(document.getElementById('partnerExpenseAmount').value).toFixed(2));

  if (!description || qty < 1 || amount <= 0) return showToast('খরচের বিবরণ, পরিমাণ ও সঠিক অঙ্ক লিখুন।', 'error');
  if (amount > businessCashBalance) return showToast('অপারেশনাল ক্যাশে পর্যাপ্ত ব্যালেন্স নেই।', 'error');

  const expenseId = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const expense = {
    id: expenseId,
    partnerUid,
    partnerEmail: auth.currentUser.email || '',
    description,
    qty,
    amount,
    date: new Date().toISOString(),
    settled: false,
    createdAt: new Date().toISOString()
  };

  try {
    // Cloud-first: offline ফরকিরিয়েট ব্লক করা হয়
    if (!navigator.onLine) {
      return showToast('ইন্টারনেট সংযোগ নেই! আপনার হিসাব বা সেলস ক্লাউডে সিঙ্ক করার জন্য ইন্টারনেট সংযোগ প্রয়োজন।', 'error');
    }
    // ইনক্রিমেন্ট হলে matchingExpenseLedger সার্ভারের মানের সঙ্গে সর্বদা মেলে
    const applyExpenseWrites = (batch) => {
      batch.set(getPartnerExpensesRef().doc(expenseId), expense);
      batch.update(getBusinessRef(), {
        operationalCashBalance: firebase.firestore.FieldValue.increment(-amount),
        lastLedgerId: expenseId,
        lastLedgerType: 'partner_expense',
        updatedAt: new Date().toISOString()
      });
    };
    // প্রতিবার নতুন ব্যাচ — রিট্রাই নিরাপদ
    trackFirestoreWrite(() => {
      const batch = db.batch();
      applyExpenseWrites(batch);
      return batch.commit();
    }, 'পার্টনার খরচ');

    // লোকাল ডেটা আপডেট করা হচ্ছে যাতে ফায়ারবেসের রেসপন্স আসার আগেই স্ক্রিনে পরিবর্তন দেখা যায়
    partnerExpenses.unshift({ ...expense, docId: expenseId });
    businessCashBalance = Math.max(0, businessCashBalance - amount);

    document.getElementById('partnerExpenseForm').reset();
    document.getElementById('partnerExpenseQty').value = '1';

    // স্ক্রিনে কার্ড এবং লিস্ট রিফ্রেশ করা হচ্ছে
    renderPartnerDashboard();

    showToast('খরচ সংরক্ষিত হয়েছে · অপারেশনাল ক্যাশ থেকে কাটা হচ্ছে');
  } catch (error) {
    showFirestoreOperationError(error, 'খরচ সংরক্ষণ হয়নি');
  }
}

function attachAdminManagementListeners() {
  stopBusinessListeners();
  const listeners = [
    db.collection('users').onSnapshot(snapshot => {
      adminUserProfiles = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
      renderAdminManagement();
      void syncApprovedPartnersToMembers(); // self-healing migration — fire-and-forget
    }, error => handleFirestoreSyncError('অ্যাকাউন্ট তালিকা', error)),
    getMembersRef().onSnapshot(snapshot => {
      adminMembers = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
      renderAdminManagement();
    }, error => handleFirestoreSyncError('পার্টনার তালিকা', error)),
    getPartnerSalesRef().onSnapshot(snapshot => {
      adminPartnerSales = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
      renderAdminManagement();
    }, error => handleFirestoreSyncError('পার্টনার বিক্রয়', error)),
    getPartnerExpensesRef().onSnapshot(snapshot => {
      adminPartnerExpenses = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
      renderAdminManagement();
    }, error => handleFirestoreSyncError('পার্টনার খরচ', error)),
    getBusinessRef().collection('settlements').onSnapshot(snapshot => {
      adminSettlements = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
      renderAdminManagement();
    }, error => handleFirestoreSyncError('পার্টনার সেটেলমেন্ট', error)),
    getBusinessRef().onSnapshot(snapshot => {
      if (snapshot.exists) businessCashBalance = Math.max(0, safeNum(snapshot.data().operationalCashBalance));
      renderAdminManagement();
    }, error => handleFirestoreSyncError('অপারেশনাল ক্যাশ', error))
  ];
  businessUnsubscribers.push(...listeners);
  const adminDateInput = document.getElementById('adminMetricsDate');
  if (adminDateInput && !adminDateInput.value) adminDateInput.value = localDateKey();
  // ★ Self-healing sync: অ্যাডমিন প্যানেল লোড হলেই অনুমোদিত পার্টনারদের
  // members ডক নিশ্চিত করা হয় — তাই তালিকা কখনো ফাঁকা থাকবে না
  void syncApprovedPartnersToMembers();
}

async function syncApprovedPartnersToMembers() {
  if (!isMasterAdmin() || partnerMemberSyncRunning || !navigator.onLine) return;
  partnerMemberSyncRunning = true;
  try {
    const membersByUid = new Map(adminMembers.map(member => [member.uid || member.id, member]));
    const approvedPartners = adminUserProfiles.filter(profile => profile.uid !== currentUserId
      && String(profile.accountStatus || profile.status || '').trim().toLowerCase() === 'approved'
      && ['partner/staff', 'partner', 'staff'].includes(String(profile.role || '').trim().toLowerCase()));
    const needsSync = approvedPartners.filter(profile => {
      const member = membersByUid.get(profile.uid);
      return !member
        || String(member.status || '').trim().toLowerCase() !== 'active'
        || !['partner/staff', 'partner', 'staff'].includes(String(member.role || '').trim().toLowerCase());
    });
    if (!needsSync.length) return;
    const batch = db.batch();
    needsSync.forEach(profile => {
      const member = membersByUid.get(profile.uid) || {};
      const sharePercent = member.sharePercent ?? profile.sharePercent ?? member.profitShare ?? 40;
      batch.set(getMembersRef().doc(profile.uid), {
        uid: profile.uid,
        email: profile.email || member.email || '',
        displayName: profile.displayName || member.displayName || '',
        role: 'Partner',
        status: 'active',
        sharePercent,
        ownerSharePercent: member.ownerSharePercent ?? profile.ownerSharePercent ?? 100 - sharePercent,
        profitShare: member.profitShare ?? sharePercent,
        tenantId: BUSINESS_TENANT_ID,
        syncedAt: new Date().toISOString()
      }, { merge: true });
    });
    await batch.commit();
    console.info('[admin] self-heal: ' + needsSync.length + ' approved partner(s) synced to tenant members');
    renderAdminManagement();
  } catch (error) {
    // migration ব্যর্থ হলেও অ্যালার্ট স্প্যাম নয় — মার্জড রেন্ডারিং তো কাজ করছে
    console.warn('[admin] partner→members self-heal skipped:', error && (error.code || error.message));
  } finally {
    partnerMemberSyncRunning = false;
  }
}

function getPartnerInitials(name, email) {
  const source = String(name || email || 'পা').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const local = String(email || source).split('@')[0] || source;
  return local.slice(0, 2).toUpperCase();
}

function buildPartnerAvatarHtml(member, extraClass = '') {
  const name = (member && (member.displayName || member.email || member.uid)) || '';
  const photo = String((member && member.photoURL) || '').trim();
  const initials = getPartnerInitials(member && member.displayName, member && member.email);
  return `<div class="partner-avatar ${extraClass}${photo ? '' : ' no-photo'}">${photo
    ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}" onerror="this.parentElement.classList.add('no-photo');this.remove();">`
    : ''}<span class="partner-avatar-initials">${escapeHtml(initials)}</span></div>`;
}

function getEffectiveAdminPartners() {
  const isPartnerRoleVal = roleVal => ['partner/staff', 'partner', 'staff']
    .includes(String(roleVal || '').trim().toLowerCase());
  const isActiveStatusVal = statusVal => String(statusVal || '').trim().toLowerCase() === 'active';
  const membersByUid = new Map(adminMembers
    .filter(member => isActiveStatusVal(member.status) && isPartnerRoleVal(member.role))
    .map(member => [member.uid || member.id, member]));
  const partnerProfilesByUid = new Map(adminUserProfiles
    .filter(profile => profile.uid !== currentUserId
      && String(profile.accountStatus || profile.status || '').trim().toLowerCase() === 'approved'
      && isPartnerRoleVal(profile.role))
    .map(profile => [profile.uid, profile]));
  return [...new Set([...membersByUid.keys(), ...partnerProfilesByUid.keys()])]
    .filter(Boolean)
    .map(uid => {
      const member = membersByUid.get(uid) || {};
      const profile = partnerProfilesByUid.get(uid) || {};
      return {
        ...member,
        uid,
        displayName: member.displayName || profile.displayName || '',
        email: member.email || profile.email || '',
        photoURL: member.photoURL || profile.photoURL || '',
        status: 'active',
        role: member.role || profile.role || 'Partner/Staff',
        sharePercent: member.sharePercent ?? profile.sharePercent ?? member.profitShare ?? 40
      };
    });
}

function findAdminPartner(uid) {
  return getEffectiveAdminPartners().find(member => member.uid === uid) || null;
}

function mergePartnerRecordsList(primary, fallback, uid, sourceIdKey) {
  const recordsById = new Map();
  [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(fallback) ? fallback : [])]
    .filter(record => record && record.partnerUid === uid)
    .forEach(record => {
      const recordId = record[sourceIdKey] || record.docId || record.id
        || [record.date, record.invoiceNo || record.description || ''].join('-');
      recordsById.set(String(recordId), {
        ...record,
        docId: record.docId || record[sourceIdKey] || String(recordId)
      });
    });
  return [...recordsById.values()];
}

// পার্টনার বিক্রি ও সেটেলড ইনভয়েসকে লেজার/মডালের জন্য একই রূপে সাজায়
// (কোনো হিসাব বদলায় না — partnerShare/ownerShare আগের calculatePartnerProfitShares থেকেই আসে)
function buildPartnerSaleTxn(sale, fallbackPercent = 40, meta = {}) {
  const shares = calculatePartnerProfitShares(sale, fallbackPercent);
  const savedPercent = sale.profitSharePercent !== undefined && sale.profitSharePercent !== null
    ? sale.profitSharePercent
    : fallbackPercent;
  const sharePercent = Math.min(100, Math.max(0, safeNum(savedPercent)));
  const items = (Array.isArray(sale.items) ? sale.items : []).map(item => {
    const qty = Math.max(0, safeNum(item.qty));
    const price = Math.max(0, safeNum(item.price));
    const unitCost = Math.max(0, safeNum(item.costPrice));
    return {
      name: String(item.name === undefined || item.name === null ? '' : item.name),
      qty, price,
      total: Number((qty * price).toFixed(2)),
      costTotal: Number((unitCost * qty).toFixed(2))
    };
  });
  const itemSubtotal = Number(items.reduce((sum, item) => sum + item.total, 0).toFixed(2));
  const total = Math.max(0, safeNum(sale.total));
  const hasSubtotal = sale.subtotal !== undefined && sale.subtotal !== null && sale.subtotal !== '';
  const subtotal = Number((hasSubtotal ? safeNum(sale.subtotal) : (items.length ? itemSubtotal : total + Math.max(0, safeNum(sale.discount)))).toFixed(2));
  const hasDiscount = sale.discount !== undefined && sale.discount !== null && sale.discount !== '';
  const discount = Number((hasDiscount ? Math.max(0, safeNum(sale.discount)) : Math.max(0, subtotal - total)).toFixed(2));
  const hasCost = sale.costTotal !== undefined && sale.costTotal !== null && sale.costTotal !== '';
  const costTotal = Number(Math.max(0, hasCost
    ? safeNum(sale.costTotal)
    : items.reduce((sum, item) => sum + item.costTotal, 0)).toFixed(2));
  const hasNetProfit = sale.netProfit !== undefined && sale.netProfit !== null && sale.netProfit !== '';
  const netProfit = Math.max(0, Number((hasNetProfit ? safeNum(sale.netProfit) : total - costTotal).toFixed(2)));
  const rawDue = sale.dueAmount !== undefined && sale.dueAmount !== null && sale.dueAmount !== ''
    ? safeNum(sale.dueAmount)
    : (sale.paymentType === 'due' || sale.paymentStatus === 'due' ? total : 0);
  const dueAmount = Math.max(0, Number(rawDue.toFixed(2)));
  const isDue = dueAmount > 0.001 || sale.paymentType === 'due' || sale.paymentStatus === 'due';
  const paymentLabel = isDue
    ? 'বাকি ' + formatMoney(dueAmount > 0.001 ? dueAmount : total)
    : 'নগদ';
  const settled = Boolean(meta.settled);
  return {
    key: String(sale.docId || sale.id || sale.invoiceNo || [sale.date, sale.customer || ''].join('|')),
    customer: sale.customer || '',
    phone: sale.phone || '',
    invoiceNo: sale.invoiceNo || '',
    date: sale.date || '',
    items, subtotal, discount, total, costTotal, netProfit,
    sharePercent, partnerShare: shares.partnerShare, ownerShare: shares.ownerShare,
    dueAmount, isDue, paymentLabel, settled,
    handoverLabel: settled ? 'হস্তান্তরিত' : 'হস্তান্তর বাকি'
  };
}

function computePartnerRecordData(member, selectedDate) {
  const dateKey = selectedDate || localDateKey();
  const sharePercent = Math.min(100, Math.max(0, safeNum(member.sharePercent ?? 40)));
  const sales = mergePartnerRecordsList(adminPartnerSales, invoices, member.uid, 'sourcePartnerSaleId');
  const expensesForPartner = mergePartnerRecordsList(adminPartnerExpenses, expenses, member.uid, 'sourcePartnerExpenseId');
  const memberSettlements = adminSettlements.filter(settlement => settlement.partnerUid === member.uid);
  const settledSales = new Set(memberSettlements.flatMap(settlement => settlement.salesIds || []));
  const settledExpenses = new Set(memberSettlements.flatMap(settlement => settlement.expenseIds || []));
  const unsettledSales = sales.filter(sale => !settledSales.has(sale.docId)
    && sale.paymentType !== 'due' && safeNum(sale.dueAmount) <= 0);
  const unsettledExpenses = expensesForPartner.filter(expense => !settledExpenses.has(expense.docId));
  const allSalesAmount = sales.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const partnerProfitEarned = Number(sales.reduce((sum, sale) =>
    sum + calculatePartnerProfitShares(sale, sharePercent).partnerShare, 0).toFixed(2));
  const partnerProfitPaid = Number(memberSettlements.reduce((sum, settlement) =>
    sum + safeNum(settlement.partnerShare), 0).toFixed(2));
  const partnerProfitDue = Math.max(0, Number((partnerProfitEarned - partnerProfitPaid).toFixed(2)));
  const pending = Number(Math.max(0,
    unsettledSales.reduce((sum, sale) =>
      sum + safeNum(sale.total) - calculatePartnerProfitShares(sale, sharePercent).partnerShare, 0)
    - unsettledExpenses.reduce((sum, expense) => sum + safeNum(expense.amount), 0)).toFixed(2));
  const itemCount = sales.reduce((sum, sale) =>
    sum + (sale.items || []).reduce((count, item) => count + safeNum(item.qty), 0), 0);

  const memberDateSales = sales.filter(sale => localDateKey(sale.date) === dateKey);
  const memberDateTotal = memberDateSales.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const memberDatePartnerShare = memberDateSales.reduce((sum, sale) =>
    sum + calculatePartnerProfitShares(sale, sharePercent).partnerShare, 0);
  const memberDateOwnerShare = memberDateSales.reduce((sum, sale) =>
    sum + calculatePartnerProfitShares(sale, sharePercent).ownerShare, 0);
  const memberDateCustomerDue = memberDateSales.reduce((sum, sale) => sum + Math.max(0,
    safeNum(sale.dueAmount !== undefined ? sale.dueAmount : sale.paymentType === 'due' ? sale.total : 0)), 0);
  const memberDateUnsettledSales = memberDateSales.filter(sale => !settledSales.has(sale.docId)
    && sale.paymentType !== 'due' && safeNum(sale.dueAmount) <= 0);
  const memberDateUnsettledExpenses = expensesForPartner.filter(expense => localDateKey(expense.date) === dateKey
    && !settledExpenses.has(expense.docId));
  const memberDateHandoverDue = Number(Math.max(0,
    memberDateUnsettledSales.reduce((sum, sale) =>
      sum + safeNum(sale.total) - calculatePartnerProfitShares(sale, sharePercent).partnerShare, 0)
    - memberDateUnsettledExpenses.reduce((sum, expense) => sum + safeNum(expense.amount), 0)).toFixed(2));
  const dateTransactions = memberDateSales.map(sale => buildPartnerSaleTxn(sale, sharePercent, {
    settled: settledSales.has(sale.docId)
  }));

  return {
    sales, expenses: expensesForPartner, settledSales, settledExpenses,
    unsettledSales, unsettledExpenses, allSalesAmount,
    partnerProfitEarned, partnerProfitPaid, partnerProfitDue, pending, itemCount,
    memberDateSales, memberDateTotal, memberDatePartnerShare, memberDateOwnerShare,
    memberDateCustomerDue, memberDateHandoverDue, dateTransactions
  };
}

// ইনভয়েস-লিস্টের মতো এক সারি — ক্লিক করলে পপআপ মডালে আইটেমওয়ারি বিবরণ খোলে
function buildPartnerTxnRowHtml(txn, index, openFnName, extraTag = '', waFnName = '', printFnName = '') {
  const waCall = waFnName ? `${waFnName}(${index})` : '';
  const printCall = printFnName ? `${printFnName}(${index})` : '';
  const actions = [];
  if (waCall) actions.push(`<button type="button" style="background:#25d366;color:white;" onclick="event.stopPropagation();${waCall}">📱 WhatsApp</button>`);
  if (printCall) actions.push(`<button type="button" style="background:#3b82f6;color:white;" onclick="event.stopPropagation();${printCall}">🖨️ প্রিন্ট</button>`);
  return `<div class="invoice-item partner-ledger-row" role="button" tabindex="0" onclick="${openFnName}(${index})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${openFnName}(${index});}">
    <div class="top">
      <div class="partner-ledger-row-main">
        <div class="inv-no">${escapeHtml(txn.invoiceNo || 'N/A')}</div>
        <div class="customer" style="margin-top:4px;">👤 ${escapeHtml(txn.customer || 'কাস্টমার')}</div>
      </div>
      <div class="amount">${formatMoney(txn.total)}</div>
    </div>
    <div class="meta">${formatDate(txn.date)}${txn.date ? ' • ⏰ ' + formatTime(txn.date) : ''}${txn.phone ? ' • 📱 ' + escapeHtml(txn.phone) : ''}</div>
    <div class="partner-inv-tags">
      <span class="partner-inv-tag ${txn.isDue ? 'due' : 'paid'}">${txn.paymentLabel}</span>
      <span class="partner-inv-tag ${txn.settled ? 'settled' : 'pending'}">${txn.handoverLabel}</span>
      ${extraTag}
    </div>
    ${actions.length ? `<div class="actions" onclick="event.stopPropagation()" onkeydown="event.stopPropagation()">
      ${actions.join('\n      ')}
    </div>` : ''}
  </div>`;
}

// পার্টনার/অ্যাডমিন — দুজনেই অ্যাডমিনের হুবহু একই WhatsApp বিল্ডার ও টেমপ্লেট ব্যবহার করে
let activePartnerTxnWhatsApp = null;

function buildPartnerWhatsAppInvoice(txn) {
  if (!txn) return null;
  const items = (Array.isArray(txn.items) ? txn.items : []).map(item => {
    const qty = Math.max(0, safeNum(item.qty));
    const price = Math.max(0, safeNum(item.price));
    return {
      name: String(item.name === undefined || item.name === null ? '' : item.name),
      qty,
      price,
      total: Number((qty * price).toFixed(2)),
      costPrice: Math.max(0, safeNum(item.costPrice))
    };
  });
  const total = Math.max(0, safeNum(txn.total));
  const hasSubtotal = txn.subtotal !== undefined && txn.subtotal !== null && txn.subtotal !== '';
  const subtotal = Number((hasSubtotal ? safeNum(txn.subtotal) : total).toFixed(2));
  const discount = Math.max(0, safeNum(txn.discount));
  const hasDue = txn.dueAmount !== undefined && txn.dueAmount !== null && txn.dueAmount !== '';
  const rawDue = hasDue ? safeNum(txn.dueAmount) : (txn.isDue ? total : 0);
  const isDue = Boolean(txn.isDue) || rawDue > 0.001;
  const dueAmount = isDue ? Number(Math.max(0, rawDue > 0.001 ? rawDue : total).toFixed(2)) : 0;
  return {
    invoiceNo: txn.invoiceNo || '',
    customer: txn.customer || '',
    phone: txn.phone || '',
    items, subtotal, discount, total, dueAmount,
    date: txn.date || '',
    mergedDueTotal: 0,
    paymentType: isDue ? 'due' : 'cash',
    paymentStatus: isDue ? 'due' : 'paid'
  };
}

function sendPartnerTxnWhatsApp(txn) {
  const inv = buildPartnerWhatsAppInvoice(txn);
  if (!inv) return showToast('ইনভয়েসের তথ্য পাওয়া যায়নি।', 'error');
  try {
    // অ্যাডমিনের শেয়ার্ড বিল্ডার: একই টেমপ্লেট, বাকির ফরম্যাট ও সোশ্যাল হ্যান্ডেল (teamabccom)
    sendWhatsAppMessage(inv);
  } catch (err) {
    console.error('sendPartnerTxnWhatsApp error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

function sendPartnerHistoryTxnWhatsApp(index) {
  sendPartnerTxnWhatsApp(partnerHistoryTxns[Number(index)]);
}

function sendPartnerLedgerTxnWhatsApp(index) {
  sendPartnerTxnWhatsApp(partnerLedgerTxns[Number(index)]);
}

function sendActivePartnerTxnWhatsApp() {
  sendPartnerTxnWhatsApp(activePartnerTxnWhatsApp);
}

// অ্যাডমিনের হুবহু A5 প্রিন্ট পাইপলাইন (SVG লোগো, দুই রঙের থিম, সোশ্যাল, QR, মাল্টি-পেজ)
function buildPartnerPrintInvoice(txn) {
  const inv = buildPartnerWhatsAppInvoice(txn);
  if (!inv) return null;
  inv.date = (txn && txn.date) || new Date().toISOString();
  inv.mergedDueTotal = 0;
  return inv;
}

function printPartnerTxn(txn) {
  const inv = buildPartnerPrintInvoice(txn);
  if (!inv) return showToast('ইনভয়েসের তথ্য পাওয়া যায়নি।', 'error');
  try {
    runPrint(i => generatePrintHTML(i), inv, 'printPartnerTxn');
  } catch (err) {
    console.error('printPartnerTxn error:', err);
    showToast('প্রিন্ট করা যায়নি', 'error');
  }
}

function printPartnerHistoryTxn(index) {
  printPartnerTxn(partnerHistoryTxns[Number(index)]);
}

function printPartnerLedgerTxn(index) {
  printPartnerTxn(partnerLedgerTxns[Number(index)]);
}

function printActivePartnerTxn() {
  printPartnerTxn(activePartnerTxnWhatsApp);
}

function buildPartnerWhatsAppInvoiceFromSale(sale) {
  if (!sale) return null;
  const savedPercent = sale.profitSharePercent !== undefined && sale.profitSharePercent !== null
    ? sale.profitSharePercent
    : (currentAccess && currentAccess.sharePercent !== undefined ? currentAccess.sharePercent : 40);
  const sharePercent = Math.min(100, Math.max(0, safeNum(savedPercent)));
  return buildPartnerWhatsAppInvoice(buildPartnerSaleTxn(sale, sharePercent, {
    settled: Boolean(sale.settled)
  }));
}

// বামে লেবেল/আইটেম, ডানে টাকার অঙ্ক — লম্বা তালিকাও পরিষ্কার থাকে
function buildPartnerTxnModalHtml(txn) {
  if (!txn) return '';
  const itemsHtml = txn.items.length ? txn.items.map((item, index) => `
    <div class="ptxn-row">
      <div class="ptxn-label">
        <span class="ptxn-serial">${toBnNum(index + 1)}.</span>
        <span class="ptxn-name">${escapeHtml(item.name || 'আইটেম')} × ${toBnNum(item.qty)}${item.price > 0 ? `<small>প্রতি ${formatMoney(item.price)}</small>` : ''}</span>
      </div>
      <div class="ptxn-value">${formatMoney(item.total)}</div>
    </div>`).join('')
    : '<div class="ptxn-row"><span class="ptxn-label">কোনো আইটেম নেই</span><span class="ptxn-value">—</span></div>';
  return `<div class="ptxn-head">
      <div class="ptxn-head-main">
        <strong>👤 ${escapeHtml(txn.customer || 'কাস্টমার')}</strong>
        <span>${escapeHtml(txn.invoiceNo || 'N/A')} • 📅 ${formatDate(txn.date)}${txn.date ? ' • ⏰ ' + formatTime(txn.date) : ''}${txn.phone ? ' • 📱 ' + escapeHtml(txn.phone) : ''}</span>
      </div>
      <span class="ptxn-status ${txn.isDue ? 'due' : 'paid'}">${txn.paymentLabel}</span>
    </div>
    <div class="ptxn-section">
      <div class="ptxn-section-title">আইটেম তালিকা</div>
      <div class="ptxn-list">${itemsHtml}</div>
    </div>
    <div class="ptxn-section">
      <div class="ptxn-list">
        <div class="ptxn-row"><span class="ptxn-label">সাবটোটাল</span><span class="ptxn-value">${formatMoney(txn.subtotal)}</span></div>
        <div class="ptxn-row ptxn-discount"><span class="ptxn-label">ডিসকাউন্ট</span><span class="ptxn-value">${txn.discount > 0 ? '-' + formatMoney(txn.discount) : formatMoney(0)}</span></div>
        <div class="ptxn-row ptxn-grand"><span class="ptxn-label">সর্বমোট</span><span class="ptxn-value">${formatMoney(txn.total)}</span></div>
        ${txn.dueAmount > 0.001 ? `<div class="ptxn-row ptxn-due"><span class="ptxn-label">বাকি (Due)</span><span class="ptxn-value">${formatMoney(txn.dueAmount)}</span></div>` : ''}
      </div>
    </div>
    <div class="ptxn-section ptxn-fin">
      <div class="ptxn-list">
        <div class="ptxn-row"><span class="ptxn-label">মোট কস্ট</span><span class="ptxn-value">${formatMoney(txn.costTotal)}</span></div>
        <div class="ptxn-row"><span class="ptxn-label">নিট লাভ</span><span class="ptxn-value">${formatMoney(txn.netProfit)}</span></div>
        <div class="ptxn-row"><span class="ptxn-label">পার্টনারের অংশ (${toBnNum(txn.sharePercent)}%)</span><span class="ptxn-value ptxn-share">${formatMoney(txn.partnerShare)}</span></div>
        <div class="ptxn-row"><span class="ptxn-label">মালিকের অংশ</span><span class="ptxn-value">${formatMoney(txn.ownerShare)}</span></div>
        <div class="ptxn-row"><span class="ptxn-label">হস্তান্তর অবস্থা</span><span class="ptxn-value">${txn.handoverLabel}</span></div>
      </div>
    </div>`;
}

function openPartnerTxnModal(index) {
  const txn = partnerLedgerTxns[Number(index)];
  if (!txn) return showToast('লেনদেনের তথ্য পাওয়া যায়নি।', 'error');
  const body = document.getElementById('partnerTxnBody');
  if (!body) return;
  activePartnerTxnWhatsApp = txn;
  body.innerHTML = buildPartnerTxnModalHtml(txn);
  const modal = document.getElementById('partnerTxnModal');
  if (modal) modal.classList.add('active');
}

function openPartnerHistoryTxn(index) {
  const txn = partnerHistoryTxns[Number(index)];
  if (!txn) return showToast('লেনদেনের তথ্য পাওয়া যায়নি।', 'error');
  const body = document.getElementById('partnerTxnBody');
  if (!body) return;
  activePartnerTxnWhatsApp = txn;
  body.innerHTML = buildPartnerTxnModalHtml(txn);
  const modal = document.getElementById('partnerTxnModal');
  if (modal) modal.classList.add('active');
}

function closePartnerTxnModal() {
  activePartnerTxnWhatsApp = null;
  const modal = document.getElementById('partnerTxnModal');
  if (modal) modal.classList.remove('active');
}

function renderPartnerLedgerResult() {
  const result = document.getElementById('partnerLedgerResult');
  if (!result) return;
  partnerLedgerTxns = [];
  if (!partnerDetailState.uid || !partnerDetailState.date) {
    result.innerHTML = '';
    return;
  }
  const member = findAdminPartner(partnerDetailState.uid);
  if (!member) {
    result.innerHTML = '';
    return;
  }
  const data = computePartnerRecordData(member, partnerDetailState.date);
  partnerLedgerTxns = data.dateTransactions;
  const txnRows = partnerLedgerTxns.length
    ? partnerLedgerTxns.map((txn, index) => buildPartnerTxnRowHtml(txn, index, 'openPartnerTxnModal', '', 'sendPartnerLedgerTxnWhatsApp', 'printPartnerLedgerTxn')).join('')
    : '<div class="partner-ledger-empty">এই তারিখে কোনো বিক্রির রেকর্ড নেই</div>';
  result.innerHTML = `<div class="partner-ledger-date-label">📅 ${formatDate(partnerDetailState.date)}-এর হিসাব</div>
    <div class="partner-ledger-txlist">${txnRows}</div>
    <div class="partner-ledger-summary">
      <div class="partner-ledger-sum-title">এই তারিখের সারসংক্ষেপ</div>
      <div class="partner-ledger-sum-row"><span>মোট বিক্রি</span><strong>${formatMoney(data.memberDateTotal)}</strong></div>
      <div class="partner-ledger-sum-row"><span>পার্টনারের লাভ</span><strong>${formatMoney(data.memberDatePartnerShare)}</strong></div>
      <div class="partner-ledger-sum-row"><span>মালিকের অংশ</span><strong>${formatMoney(data.memberDateOwnerShare)}</strong></div>
      <div class="partner-ledger-sum-row partner-ledger-due"><span>বাকি (Due)</span><strong>${formatMoney(data.memberDateCustomerDue)}</strong></div>
      <div class="partner-ledger-sum-row"><span>হস্তান্তর বাকি</span><strong>${formatMoney(data.memberDateHandoverDue)}</strong></div>
    </div>`;
}

function requestPartnerLedgerDate() {
  const row = document.getElementById('partnerLedgerDateRow');
  if (row) row.hidden = false;
  const input = document.getElementById('partnerLedgerDate');
  if (!input) return;
  try {
    if (typeof input.showPicker === 'function') input.showPicker();
    else input.focus();
  } catch (error) {
    try { input.focus(); } catch (focusError) { }
  }
}

function onPartnerLedgerDateChange(value) {
  partnerDetailState.date = value || '';
  renderPartnerLedgerResult();
}

function renderPartnerDetail(uid) {
  const member = findAdminPartner(uid);
  if (!member) return;
  const body = document.getElementById('partnerDetailBody');
  if (!body) return;
  const data = computePartnerRecordData(member, partnerDetailState.date || localDateKey());
  const safeUid = escapeHtml(member.uid);
  const sharePercent = Math.min(100, Math.max(0, safeNum(member.sharePercent ?? 40)));
  const challengeText = escapeHtml(member.email || member.displayName || member.uid);
  const disabled = (data.unsettledSales.length + data.unsettledExpenses.length) && !settlingPartnerIds.has(member.uid) ? '' : 'disabled';
  const photo = String(member.photoURL || '').trim();
  const hasDate = Boolean(partnerDetailState.date);
  body.innerHTML = `<div class="partner-detail-body">
    <div class="partner-detail-head">
      ${buildPartnerAvatarHtml(member, 'partner-avatar-lg')}
      <div class="partner-detail-identity">
        <strong>${escapeHtml(member.displayName || member.email || member.uid)}</strong>
        <span>${escapeHtml(member.email || '')}</span>
      </div>
    </div>
    <div class="partner-detail-box">
      <div class="partner-box-title">✏️ পার্টনারের নাম ও ছবি</div>
      <div class="partner-field-row">
        <label for="partnerNameInput-${safeUid}">নাম (শুধু নাম এডমিন পরিবর্তন করতে পারবেন)</label>
        <div class="partner-input-action">
          <input id="partnerNameInput-${safeUid}" type="text" maxlength="80" value="${escapeHtml(member.displayName || '')}" placeholder="পার্টনারের নাম">
          <button type="button" onclick="savePartnerName('${safeUid}')">নাম সংরক্ষণ</button>
        </div>
      </div>
      <div class="partner-field-row">
        <label for="partnerEmailReadonly-${safeUid}">ইমেইল (পরিবর্তনযোগ্য নয়)</label>
        <input id="partnerEmailReadonly-${safeUid}" class="partner-email-readonly" type="email" value="${escapeHtml(member.email || '')}" readonly aria-readonly="true" tabindex="-1">
      </div>
      <div class="partner-field-row">
        <label>পার্টনারের ছবি</label>
        <div class="partner-photo-actions">
          <label class="partner-photo-upload-btn">📷 ছবি আপলোড<input type="file" accept="image/*" onchange="handlePartnerPhotoUpload('${safeUid}', this)" hidden></label>
          ${photo ? `<button type="button" class="partner-photo-remove-btn" onclick="removePartnerPhoto('${safeUid}')">ছবি সরান</button>` : ''}
          <span class="partner-photo-hint">ছবি না থাকলে নামের আদ্যক্ষর দেখানো হবে</span>
        </div>
      </div>
    </div>
    <div class="partner-share-box">
      <div class="partner-share-head">
        <div><span>পার্টনারের অংশ / শেয়ার হার</span><strong>${toBnNum(sharePercent)}%</strong></div>
        <button type="button" class="mini-btn edit" onclick="editPartnerShare('${safeUid}')">✏️ এডিট</button>
      </div>
      <div id="partnerShareEditRow-${safeUid}" class="partner-share-edit" hidden>
        <label>নতুন শেয়ার (%)<input id="share-${safeUid}" type="number" min="0" max="100" step="0.01" value="${sharePercent}"></label>
        <button type="button" onclick="savePartnerShare('${safeUid}')">সংরক্ষণ</button>
        <button type="button" class="btn-reset" onclick="cancelPartnerShareEdit('${safeUid}')">বাতিল</button>
      </div>
    </div>
    <div class="partner-summary-grid">
      <div class="partner-summary-cell"><span>এ পর্যন্ত মোট আয় / বিক্রি</span><strong>${formatMoney(data.allSalesAmount)}</strong></div>
      <div class="partner-summary-cell"><span>পার্টনারের মোট প্রাপ্য অংশ</span><strong>${formatMoney(data.partnerProfitEarned)}</strong></div>
      <div class="partner-summary-cell"><span>পার্টনার পেয়েছে / পরিশোধিত</span><strong>${formatMoney(data.partnerProfitPaid)}</strong></div>
      <div class="partner-summary-cell partner-due-red-box"><span>পার্টনারের বকেয়া প্রাপ্য অংশ</span><strong>${formatMoney(data.partnerProfitDue)}</strong></div>
    </div>
    <div class="partner-summary-grid">
      <div class="partner-summary-cell partner-due-red-box"><span>হস্তান্তর বাকি</span><strong>${formatMoney(data.pending)}</strong></div>
      <div class="partner-summary-cell"><span>প্রদান করা বাকি</span><strong>${formatMoney(data.partnerProfitDue)}</strong></div>
    </div>
    <div class="partner-ledger-box">
      <div class="partner-ledger-head">
        <div><strong>তারিখভিত্তিক লেনদেন</strong><span>ডিফল্টভাবে লেনদেন দেখানো হয় না। তারিখ বেছে নিলে সেই দিনের হিসাব দেখা যাবে।</span></div>
        <button type="button" class="partner-ledger-btn" onclick="requestPartnerLedgerDate()">📅 লেনদেন দেখুন</button>
      </div>
      <div id="partnerLedgerDateRow" class="partner-ledger-date-row" ${hasDate ? '' : 'hidden'}>
        <label for="partnerLedgerDate">তারিখ নির্বাচন করুন</label>
        <input id="partnerLedgerDate" type="date" value="${escapeHtml(partnerDetailState.date || '')}" onchange="onPartnerLedgerDateChange(this.value)">
      </div>
      <div id="partnerLedgerResult"></div>
    </div>
    <div class="role-actions partner-detail-actions">
      <button type="button" ${disabled} onclick="markPartnerPaid('${safeUid}')">বুঝে পেলাম / Mark as Paid</button>
      <button type="button" class="mini-btn del delete-partner-button" data-partner-uid="${safeUid}" data-challenge="${challengeText}" ${deletingPartnerIds.has(member.uid) ? 'disabled' : ''}>ডিলিট পার্টনার</button>
      <button type="button" class="btn-reset" onclick="closePartnerDetail()">বন্ধ</button>
    </div>
  </div>`;
  body.querySelectorAll('.delete-partner-button').forEach(button => {
    button.addEventListener('click', () => {
      void deletePartnerAccount(button.dataset.partnerUid, button.dataset.challenge);
    });
  });
  if (hasDate) renderPartnerLedgerResult();
}

function openPartnerDetail(uid) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন পার্টনারের বিবরণ দেখতে পারবেন।', 'error');
  const member = findAdminPartner(uid);
  if (!member) return showToast('পার্টনারের তথ্য পাওয়া যায়নি।', 'error');
  partnerDetailState = { uid, date: '' };
  renderPartnerDetail(uid);
  const modal = document.getElementById('partnerDetailModal');
  if (modal) modal.classList.add('active');
}

function closePartnerDetail() {
  closePartnerTxnModal();
  partnerLedgerTxns = [];
  partnerDetailState = { uid: '', date: '' };
  const modal = document.getElementById('partnerDetailModal');
  if (modal) modal.classList.remove('active');
}

function refreshPartnerDetailModal() {
  const modal = document.getElementById('partnerDetailModal');
  if (!modal || !modal.classList.contains('active') || !partnerDetailState.uid) return;
  const member = findAdminPartner(partnerDetailState.uid);
  if (!member) {
    closePartnerDetail();
    return;
  }
  renderPartnerDetail(partnerDetailState.uid);
}

function editPartnerShare(uid) {
  const row = document.getElementById('partnerShareEditRow-' + uid);
  if (!row) return;
  row.hidden = false;
  const input = document.getElementById('share-' + uid);
  if (input) {
    try { input.focus(); input.select(); } catch (error) { }
  }
}

function cancelPartnerShareEdit(uid) {
  const row = document.getElementById('partnerShareEditRow-' + uid);
  if (row) row.hidden = true;
}

async function savePartnerName(uid) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন পার্টনারের নাম পরিবর্তন করতে পারবেন।', 'error');
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। নাম সংরক্ষণ করতে সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  const input = document.getElementById('partnerNameInput-' + uid);
  const name = input ? input.value.trim() : '';
  if (!name) return showToast('পার্টনারের নাম দিন।', 'error');
  if (name.length > 80) return showToast('নাম ৮০ অক্ষরের মধ্যে হতে হবে।', 'error');
  try {
    const now = new Date().toISOString();
    const batch = db.batch();
    // ইমেইল কখনো স্পর্শ করা হয় না — শুধু displayName আপডেট হয়
    batch.set(getMembersRef().doc(uid), { displayName: name, updatedAt: now }, { merge: true });
    const profile = adminUserProfiles.find(item => item.uid === uid);
    if (profile) batch.set(getUserRef(uid), { displayName: name, updatedAt: now }, { merge: true });
    await batch.commit();
    const member = adminMembers.find(item => (item.uid || item.id) === uid);
    if (member) member.displayName = name;
    if (profile) profile.displayName = name;
    showToast('পার্টনারের নাম সংরক্ষিত হয়েছে ✓');
    renderAdminManagement();
  } catch (error) {
    showFirestoreOperationError(error, 'পার্টনারের নাম সংরক্ষণ হয়নি');
  }
}

function compressPartnerImageFile(file, maxSize = 320, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//i.test(file.type || '')) return reject(new Error('ছবি ফাইল বাছাই করুন।'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('ছবির সাইজ ৮MB-এর কম হতে হবে।'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবিটি খোলা যায়নি।'));
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
          const width = Math.max(1, Math.round((img.width || 1) * scale));
          const height = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('ছবি প্রক্রিয়া করা যায়নি।'));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (error) {
          reject(new Error('ছবি প্রক্রিয়া করা যায়নি।'));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function tryUploadPartnerPhotoToStorage(uid, dataUrl) {
  try {
    if (typeof firebase === 'undefined' || !firebase.storage || typeof app === 'undefined') return '';
    const storage = firebase.storage(app);
    const ref = storage.ref('partners/' + uid + '/avatar_' + Date.now() + '.jpg');
    await ref.putString(dataUrl, 'data_url');
    return await ref.getDownloadURL();
  } catch (error) {
    console.warn('[partner] Storage upload failed, using compressed Firestore photo:', error && (error.code || error.message));
    return '';
  }
}

async function persistPartnerPhoto(uid, photoURL) {
  const now = new Date().toISOString();
  const batch = db.batch();
  batch.set(getMembersRef().doc(uid), { photoURL, updatedAt: now }, { merge: true });
  const profile = adminUserProfiles.find(item => item.uid === uid);
  if (profile) batch.set(getUserRef(uid), { photoURL, updatedAt: now }, { merge: true });
  await batch.commit();
  const member = adminMembers.find(item => (item.uid || item.id) === uid);
  if (member) member.photoURL = photoURL;
  if (profile) profile.photoURL = photoURL;
}

async function handlePartnerPhotoUpload(uid, input) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন পার্টনারের ছবি পরিবর্তন করতে পারবেন।', 'error');
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (!navigator.onLine) {
    input.value = '';
    return showToast('ইন্টারনেট নেই। ছবি আপলোড করতে সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  }
  showToast('ছবি আপলোড হচ্ছে...', 'loading');
  try {
    const dataUrl = await compressPartnerImageFile(file);
    let photoURL = await tryUploadPartnerPhotoToStorage(uid, dataUrl);
    const storedInStorage = Boolean(photoURL);
    if (!photoURL) photoURL = dataUrl;
    await persistPartnerPhoto(uid, photoURL);
    showToast(storedInStorage
      ? 'পার্টনারের ছবি আপলোড হয়েছে ✓'
      : 'ছবি কম্প্রেস করে সেভ হয়েছে ✓');
    renderAdminManagement();
  } catch (error) {
    showToast((error && error.message) || 'ছবি আপলোড হয়নি', 'error');
  } finally {
    input.value = '';
  }
}

async function removePartnerPhoto(uid) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন পার্টনারের ছবি পরিবর্তন করতে পারবেন।', 'error');
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। ছবি সরাতে সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  try {
    await persistPartnerPhoto(uid, '');
    showToast('পার্টনারের ছবি সরানো হয়েছে ✓');
    renderAdminManagement();
  } catch (error) {
    showFirestoreOperationError(error, 'পার্টনারের ছবি সরানো হয়নি');
  }
}

function renderAdminManagement() {
  if (!isMasterAdmin()) return;

  const dateInput = document.getElementById('adminMetricsDate');
  if (dateInput && !dateInput.value) dateInput.value = localDateKey();
  const selectedDate = (dateInput && dateInput.value) || localDateKey();
  const isToday = selectedDate === localDateKey();

  const dateSales = adminPartnerSales.filter(sale => localDateKey(sale.date) === selectedDate);
  const dateInvoices = invoices.filter(invoice => !invoice.partnerUid && !invoice.sourcePartnerSaleId
    && localDateKey(invoice.date) === selectedDate);
  const salesForMetrics = [...dateSales, ...dateInvoices];
  const totalSales = salesForMetrics.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const totalCost = salesForMetrics.reduce((sum, sale) => {
    const itemCost = (sale.items || []).reduce((itemSum, item) =>
      itemSum + safeNum(item.costPrice) * safeNum(item.qty), 0);
    const saleCost = sale.costTotal !== undefined && sale.costTotal !== null
      ? sale.costTotal
      : itemCost;
    return sum + Math.max(0, safeNum(saleCost));
  }, 0);
  const netProfit = totalSales - totalCost;
  const totalPartnerShare = Number(dateSales.reduce((sum, sale) => {
    const member = adminMembers.find(item => item.uid === sale.partnerUid);
    return sum + calculatePartnerProfitShares(sale, member ? (member.sharePercent ?? 40) : 40).partnerShare;
  }, 0).toFixed(2));
  const ownerNetShare = Number((netProfit - totalPartnerShare).toFixed(2));

  const salesCardLabel = document.getElementById('adminSalesCardLabel');
  if (salesCardLabel) {
    salesCardLabel.textContent = isToday ? 'আজকের বিক্রি' : 'মোট বিক্রি';
  }
  const salesEl = document.getElementById('adminTodaySales');
  if (salesEl) salesEl.textContent = formatMoney(totalSales);
  const costEl = document.getElementById('adminTodayCost');
  if (costEl) costEl.textContent = formatMoney(totalCost);
  const profitEl = document.getElementById('adminTodayNetProfit');
  if (profitEl) profitEl.textContent = formatMoney(netProfit);
  const ownerShareEl = document.getElementById('adminTodayOwnerShare');
  if (ownerShareEl) ownerShareEl.textContent = formatMoney(ownerNetShare);

  const pendingUsers = adminUserProfiles.filter(profile => profile.uid !== currentUserId
    && String(profile.accountStatus || profile.status || '').trim().toLowerCase() !== 'approved');
  const pendingList = document.getElementById('pendingUsersList');
  if (pendingList) {
    pendingList.innerHTML = pendingUsers.length ? pendingUsers.map(profile => `
      <div class="role-row">
        <div><strong>${escapeHtml(profile.displayName || profile.email || profile.uid)}</strong><div>${escapeHtml(profile.email || '')}</div></div>
        <div class="role-actions">
          <select id="approval-role-${escapeHtml(profile.uid)}" aria-label="অনুমোদনের ভূমিকা">
            <option value="Partner/Staff">Partner/Staff</option><option value="Admin">Admin</option>
          </select>
          <button type="button" onclick="approveAccount('${escapeHtml(profile.uid)}')">অনুমোদন</button>
        </div>
      </div>`).join('') : '<div class="empty">অনুমোদনের অপেক্ষায় কোনো অ্যাকাউন্ট নেই</div>';
  }

  // ★ পার্টনার তালিকা মার্জ: businesses/{tenantId}/members + users (case-insensitive)
  // — কোনো case-sensitive ফিল্টার বা broken compound query নেই, তাই অনুমোদিত
  // পার্টনার কখনো লুকানো থাকবে না ("blank list" bug fix)
  const effectiveMembers = getEffectiveAdminPartners();
  const membersList = document.getElementById('adminPartnersList');
  if (membersList) {
    // প্রতি কার্ডে sales + expenses দুটো সোর্স থেকেই মার্জ করা হয় —
    // কোনো একটি কালেকশন ডেনাইড/খালি হলেও পার্টনার ব্ল্যাঙ্ক দেখাবে না
    membersList.innerHTML = effectiveMembers.length ? effectiveMembers.map(member => {
      const data = computePartnerRecordData(member, selectedDate);
      const sharePercent = Math.min(100, Math.max(0, safeNum(member.sharePercent ?? 40)));
      const disabled = (data.unsettledSales.length + data.unsettledExpenses.length) && !settlingPartnerIds.has(member.uid) ? '' : 'disabled';
      const safeUid = escapeHtml(member.uid);
      const challengeText = escapeHtml(member.email || member.displayName || member.uid);
      return `<article class="partner-record-card" data-partner-uid="${safeUid}">
        <div class="partner-card-top">
          ${buildPartnerAvatarHtml(member, 'partner-card-avatar')}
          <div class="partner-card-identity">
            <strong>${escapeHtml(member.displayName || member.email || member.uid)}</strong>
            <span>${escapeHtml(member.email || '')}</span>
          </div>
        </div>
        <button type="button" class="partner-payout-due-btn" onclick="openPartnerDetail('${safeUid}')" title="পার্টনার থেকে মালিকের হস্তান্তর বাকি দেখুন">
          <span>হস্তান্তর বাকি</span>
          <strong>${formatMoney(data.pending)}</strong>
        </button>
        <div class="partner-handover-row">
          <span>প্রদান করা বাকি</span>
          <strong>${formatMoney(data.partnerProfitDue)}</strong>
        </div>
        <div class="partner-record-summary">আইটেম ${toBnNum(data.itemCount)} · শেয়ার ${toBnNum(sharePercent)}% · অপারেশনাল ক্যাশ ${formatMoney(businessCashBalance)}</div>
        <div class="role-actions partner-record-actions">
          <button type="button" class="partner-details-btn" onclick="openPartnerDetail('${safeUid}')">📄 বিস্তারিত</button>
          <button type="button" ${disabled} onclick="markPartnerPaid('${safeUid}')">বুঝে পেলাম / Mark as Paid</button>
          <button type="button" class="mini-btn del delete-partner-button" data-partner-uid="${safeUid}" data-challenge="${challengeText}" ${deletingPartnerIds.has(member.uid) ? 'disabled' : ''}>ডিলিট পার্টনার</button>
        </div>
      </article>`;
    }).join('') : '<div class="empty">কোনো সক্রিয় পার্টনার নেই</div>';
    membersList.querySelectorAll('.delete-partner-button').forEach(button => {
      button.addEventListener('click', () => {
        void deletePartnerAccount(button.dataset.partnerUid, button.dataset.challenge);
      });
    });
  }
  refreshPartnerDetailModal();
}

async function approveAccount(uid) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন অনুমোদন দিতে পারবেন।', 'error');
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। অনুমোদনের জন্য সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  const roleSelect = document.getElementById('approval-role-' + uid);
  const role = roleSelect && roleSelect.value === 'Admin' ? 'Admin' : 'Partner';
  const profile = adminUserProfiles.find(item => item.uid === uid);
  if (!profile) return showToast('অ্যাকাউন্টের তথ্য পাওয়া যায়নি।', 'error');
  try {
    const batch = db.batch();
    batch.set(getUserRef(uid), {
      accountStatus: 'approved', role, tenantId: BUSINESS_TENANT_ID,
      approvedBy: currentUser.email, approvedAt: new Date().toISOString()
    }, { merge: true });
    const memberRef = getMembersRef().doc(uid);
    if (role === 'Partner') {
      // ★ দুটোতেই লেখা হচ্ছে: users/{uid} (role/accountStatus/tenantId) +
      // businesses/{tenantId}/members/{uid} (status active, sharePercent/profitShare)
      batch.set(memberRef, {
        uid, email: profile.email || '', displayName: profile.displayName || '',
        role, status: 'active',
        sharePercent: profile.sharePercent ?? 40,
        ownerSharePercent: profile.ownerSharePercent ?? 60,
        profitShare: profile.sharePercent ?? 40,
        tenantId: BUSINESS_TENANT_ID,
        approvedBy: currentUser.email,
        approvedAt: new Date().toISOString()
      }, { merge: true });
      batch.set(getUserRef(uid), { sharePercent: profile.sharePercent ?? 40 }, { merge: true });
    } else {
      batch.delete(memberRef);
    }
    await batch.commit();
    showToast('অ্যাকাউন্ট অনুমোদিত হয়েছে · পার্টনার তালিকায় যুক্ত হয়েছে ✓');
  } catch (error) {
    showFirestoreOperationError(error, 'অ্যাকাউন্ট অনুমোদন হয়নি');
  }
}

async function savePartnerShare(uid) {
  if (!isMasterAdmin()) return;
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। লাভের ভাগ সংরক্ষণ করতে সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  const input = document.getElementById('share-' + uid);
  const percent = safeNum(input && input.value);
  if (percent < 0 || percent > 100) return showToast('লাভের ভাগ ০ থেকে ১০০-এর মধ্যে হতে হবে।', 'error');
  try {
    const now = new Date().toISOString();
    const batch = db.batch();
    batch.set(getMembersRef().doc(uid), {
      sharePercent: percent, ownerSharePercent: 100 - percent, updatedAt: now
    }, { merge: true });
    const profile = adminUserProfiles.find(item => item.uid === uid);
    if (profile) batch.set(getUserRef(uid), { sharePercent: percent, ownerSharePercent: 100 - percent }, { merge: true });
    await batch.commit();
    const member = adminMembers.find(item => (item.uid || item.id) === uid);
    if (member) { member.sharePercent = percent; member.ownerSharePercent = 100 - percent; }
    if (profile) { profile.sharePercent = percent; profile.ownerSharePercent = 100 - percent; }
    showToast('লাভের ভাগ সংরক্ষিত হয়েছে ✓');
    renderAdminManagement();
  } catch (error) {
    showFirestoreOperationError(error, 'লাভের ভাগ সংরক্ষণ হয়নি');
  }
}

async function deletePartnerAccount(uid, challengeLabel) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন পার্টনার মুছে ফেলতে পারবেন।', 'error');
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। পার্টনার মুছতে সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  if (deletingPartnerIds.has(uid)) return;
  if (settlingPartnerIds.has(uid)) return showToast('সেটেলমেন্ট চলাকালে পার্টনার মুছে ফেলা যাবে না।', 'error');
  const member = adminMembers.find(item => item.uid === uid);
  if (!member) return showToast('পার্টনারের তথ্য পাওয়া যায়নি।', 'error');
  const confirmationPhrase = 'DELETE ' + (challengeLabel || uid);
  const confirmation = prompt(
    'এই কাজটি স্থায়ীভাবে পার্টনারের Firestore অ্যাকাউন্টের তথ্য ও সংশ্লিষ্ট লেনদেন মুছে দেবে। Firebase Authentication-এর সাইন-ইন পরিচয়টি মুছবে না, তবে অ্যাপের পার্টনার অ্যাক্সেস থাকবে না।\n' +
    'নিশ্চিত করতে হুবহু লিখুন: ' + confirmationPhrase
  );
  if (confirmation === null) return;
  if (confirmation !== confirmationPhrase) {
    return showToast('নিশ্চিতকরণ বাক্য মেলেনি। কোনো তথ্য মুছে ফেলা হয়নি।', 'error');
  }

  deletingPartnerIds.add(uid);
  renderAdminManagement();
  try {
    const partnerUserRef = getUserRef(uid);
    const ownerSalesRef = getSalesRef();
    const ownerExpensesRef = getExpensesRef();
    const snapshots = await Promise.all([
      getPartnerSalesRef().where('partnerUid', '==', uid).get(),
      getPartnerExpensesRef().where('partnerUid', '==', uid).get(),
      getBusinessRef().collection('settlements').where('partnerUid', '==', uid).get(),
      partnerUserRef.collection('sales').get(),
      partnerUserRef.collection('expenses').get(),
      partnerUserRef.collection('creditors').get(),
      partnerUserRef.collection('cash_register').get(),
      partnerUserRef.collection('settings').get(),
      ownerSalesRef.where('partnerUid', '==', uid).get(),
      ownerExpensesRef.where('partnerUid', '==', uid).get()
    ]);
    const recordRefs = [...new Set(snapshots.flatMap(snapshot => snapshot.docs.map(doc => doc.ref)))];
    for (let offset = 0; offset < recordRefs.length; offset += 400) {
      const batch = db.batch();
      recordRefs.slice(offset, offset + 400).forEach(ref => batch.delete(ref));
      await batch.commit();
    }

    const accountBatch = db.batch();
    accountBatch.delete(getMembersRef().doc(uid));
    accountBatch.delete(partnerUserRef);
    await accountBatch.commit();
    showToast('পার্টনারের Firestore অ্যাকাউন্টের তথ্য ও সংশ্লিষ্ট রেকর্ড স্থায়ীভাবে মুছে ফেলা হয়েছে।');
  } catch (error) {
    showFirestoreOperationError(error, 'পার্টনার ও সংশ্লিষ্ট রেকর্ড সম্পূর্ণ মুছে ফেলা যায়নি');
  } finally {
    deletingPartnerIds.delete(uid);
    renderAdminManagement();
  }
}

async function markPartnerPaid(uid) {
  if (!isMasterAdmin()) return showToast('শুধু মাস্টার অ্যাডমিন সেটেলমেন্ট করতে পারবেন।', 'error');
  if (!navigator.onLine) return showToast('ইন্টারনেট নেই। সেটেলমেন্টের জন্য সংযোগ ফিরে এলে আবার চেষ্টা করুন।', 'error');
  if (settlingPartnerIds.has(uid)) return;
  const priorSettlements = adminSettlements.filter(settlement => settlement.partnerUid === uid);
  const settledSales = new Set(priorSettlements.flatMap(settlement => settlement.salesIds || []));
  const settledExpenses = new Set(priorSettlements.flatMap(settlement => settlement.expenseIds || []));
  const sales = adminPartnerSales.filter(sale => sale.partnerUid === uid && !settledSales.has(sale.docId));
  const expensesForSettlement = adminPartnerExpenses.filter(expense => expense.partnerUid === uid && !settledExpenses.has(expense.docId));
  if (!sales.length && !expensesForSettlement.length) return showToast('সেটেল করার মতো কোনো বাকি রেকর্ড নেই।', 'error');
  settlingPartnerIds.add(uid);
  renderAdminManagement();
  const settlementId = uid + '-' + (sales[0] ? sales[0].docId : expensesForSettlement[0].docId);
  const totalSales = sales.reduce((sum, sale) => sum + safeNum(sale.total), 0);
  const totalExpenses = expensesForSettlement.reduce((sum, expense) => sum + safeNum(expense.amount), 0);
  const collectedSales = sales.filter(sale => sale.paymentType !== 'due' && safeNum(sale.dueAmount) <= 0);
  const member = adminMembers.find(item => item.uid === uid);
  const partnerShare = Number(collectedSales.reduce((sum, sale) =>
    sum + calculatePartnerProfitShares(sale, member ? (member.sharePercent ?? 40) : 40).partnerShare, 0).toFixed(2));
  const cashCollected = Number(Math.max(0,
    collectedSales.reduce((sum, sale) => sum + safeNum(sale.total), 0) - partnerShare - totalExpenses).toFixed(2));
  const entries = [
    ...sales.map(sale => ({ type: 'sale', record: sale })),
    ...expensesForSettlement.map(expense => ({ type: 'expense', record: expense }))
  ];
  try {
    for (let offset = 0; offset < entries.length; offset += 200) {
      const batch = db.batch();
      entries.slice(offset, offset + 200).forEach(({ type, record }, index) => {
        if (type === 'sale') {
          const invoiceId = Date.now() + offset + index;
          const ownerInvoice = {
            ...record, id: invoiceId, invoiceNo: record.invoiceNo || 'PARTNER-' + record.docId,
            partnerUid: uid, sourcePartnerSaleId: record.docId, settled: true, settlementId,
            settlementAt: new Date().toISOString()
          };
          batch.set(getSalesRef().doc('partner-' + uid + '-' + record.docId), ownerInvoice, { merge: true });
        } else {
          const ownerExpense = {
            id: Date.now() + offset + index,
            category: 'পার্টনার খরচ', desc: record.description,
            items: [{ category: 'পার্টনার খরচ', desc: record.description, qty: record.qty, amount: record.amount }],
            amount: safeNum(record.amount), source: 'cash', sourceLabel: 'পার্টনার ক্যাশ',
            date: record.date, partnerUid: uid, sourcePartnerExpenseId: record.docId, settlementId
          };
          batch.set(getExpensesRef().doc('partner-' + uid + '-' + record.docId), ownerExpense, { merge: true });
        }
      });
      await batch.commit();
    }
    await getBusinessRef().collection('settlements').doc(settlementId).set({
      partnerUid: uid, saleCount: sales.length, expenseCount: expensesForSettlement.length,
      salesIds: sales.map(sale => sale.docId), expenseIds: expensesForSettlement.map(expense => expense.docId),
      totalSales, totalExpenses, partnerShare, cashCollected,
      settledBy: currentUser.email, createdAt: new Date().toISOString()
    });
    showToast('সেটেলমেন্ট সম্পন্ন · ' + formatMoney(cashCollected) + ' বুঝে নেওয়া হয়েছে ✓');
  } catch (error) {
    showFirestoreOperationError(error, 'সেটেলমেন্ট সম্পূর্ণ হয়নি · বাকি রেকর্ড আবার চেষ্টা করুন');
  } finally {
    settlingPartnerIds.delete(uid);
    renderAdminManagement();
  }
}
