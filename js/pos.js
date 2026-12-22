/**
 * ABC POS - POS Entry, Items Management, Invoicing, Printing & Settings
 * Module: js/pos.js
 */

let currentLogoDataUrl = null;

let editingInvoiceId = null;

/* ফোন নম্বর দিয়ে গ্রুপ করা কাস্টমার ডিরেক্টরি (অটোকমপ্লিটের জন্য) */
let customerDirectory = [];

const customerSuggestState = { activeInput: null, items: [], activeIndex: -1 };

let customerSuggestInitialized = false;

function getBusinessInfo() {
  return {
    name: (settings.businessName && settings.businessName.trim()) ? settings.businessName.trim() : BUSINESS.name,
    tagline: (settings.businessTagline && settings.businessTagline.trim()) ? settings.businessTagline.trim() : BUSINESS.tagline,
    phone: (settings.businessPhone && settings.businessPhone.trim()) ? settings.businessPhone.trim() : BUSINESS.phone,
    address: (settings.businessAddress && settings.businessAddress.trim()) ? settings.businessAddress.trim() : BUSINESS.address,
    website: (settings.businessWebsite && settings.businessWebsite.trim()) ? settings.businessWebsite.trim() : BUSINESS.website,
    logo: settings.businessLogo || null,
    services: BUSINESS.services,
    social: BUSINESS.social,
    review: BUSINESS.review
  };
}

function setLogoPreview(dataUrl) {
  currentLogoDataUrl = dataUrl || null;
  const img = document.getElementById('settingLogoImg');
  const placeholder = document.getElementById('settingLogoPlaceholder');
  if (dataUrl) {
    if (img) { img.src = dataUrl; img.style.display = 'block'; }
    if (placeholder) placeholder.style.display = 'none';
  } else {
    if (img) { img.src = ''; img.style.display = 'none'; }
    if (placeholder) placeholder.style.display = 'block';
  }
}

function handleLogoFileUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    const img = new Image();
    img.onload = function () {
      const maxDim = 240;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const compressed = canvas.toDataURL('image/png');
      setLogoPreview(compressed);
      const urlInput = document.getElementById('settingBizLogoUrl');
      if (urlInput) urlInput.value = '';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleLogoUrlInput(event) {
  const url = (event.target.value || '').trim();
  if (url) {
    setLogoPreview(url);
    const fileInput = document.getElementById('settingBizLogoFile');
    if (fileInput) fileInput.value = '';
  } else {
    setLogoPreview(null);
  }
}

function removeBusinessLogo() {
  setLogoPreview(null);
  const fileInput = document.getElementById('settingBizLogoFile');
  if (fileInput) fileInput.value = '';
  const urlInput = document.getElementById('settingBizLogoUrl');
  if (urlInput) urlInput.value = '';
}

function applyBusinessBranding() {
  const biz = getBusinessInfo();
  const brandH1 = document.querySelector('.brand-text h1');
  if (brandH1) brandH1.textContent = biz.name;
  const brandTagline = document.querySelector('.brand-text .tagline');
  if (brandTagline) brandTagline.textContent = biz.tagline + ' (মাল্টি-টেন্যান্ট ক্লাউড POS)';

  const logoEl = document.querySelector('.header .logo');
  if (logoEl) {
    if (biz.logo) {
      logoEl.innerHTML = `<img src="${biz.logo}" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:14px;">`;
      logoEl.style.background = 'transparent';
    } else {
      logoEl.textContent = (biz.name || 'A').trim().charAt(0).toUpperCase();
      logoEl.style.background = 'linear-gradient(135deg, var(--primary), var(--primary-dark))';
    }
  }
}

function refreshPresetOptions() {
  document.querySelectorAll('.item-row').forEach(row => {
    const select = row.querySelector('select');
    if (!select) return;
    const selected = select.value;
    populatePresetSelect(select, selected);
    if (select.value === '__custom__') {
      const customInput = row.querySelector('.customName');
      if (selected !== '__custom__') customInput.value = selected;
      customInput.style.display = 'block';
    } else {
      updateItem(select);
    }
  });
}

function populatePresetSelect(select, selectedValue = '') {
  const presets = [...new Set((settings.presetItems || '').split('\n')
    .map(item => item.trim()).filter(Boolean))];
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '-- বাছাই --';
  select.appendChild(placeholder);
  presets.forEach(name => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  });
  const customOption = document.createElement('option');
  customOption.value = '__custom__';
  customOption.textContent = '✏️ কাস্টম...';
  select.appendChild(customOption);
  select.value = selectedValue && !presets.includes(selectedValue) && selectedValue !== '__custom__'
    ? '__custom__'
    : selectedValue;
}

function populateSettingsFormFromCurrent() {
  const presetEl = document.getElementById('presetItems');
  if (presetEl) presetEl.value = settings.presetItems || '';
  const expCatEl = document.getElementById('expenseCategories');
  if (expCatEl) expCatEl.value = settings.expenseCategories || '';
  renderPresetPriceFields();
  populateExpenseCategoryOptions();
}

function addItem(name = '', qty = 1, price, costPrice) {
  const container = document.getElementById('itemsContainer');
  const presets = (settings.presetItems || '').split('\n').map(item => item.trim()).filter(Boolean);
  const row = document.createElement('div');
  row.className = 'item-row';

  const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const isCustom = name && !presets.includes(name);
  const initialPrice = price == null ? Number((settings.sellingPrices || {})[name] || 0) : safeNum(price);
  const initialCost = costPrice == null
    ? Number((settings.costPrices || {})[name] || 0)
    : safeNum(costPrice);
  row.innerHTML = `
<div class="item-description">
  <select aria-label="আইটেম প্রিসেট"></select>
  <input type="text" class="customName" placeholder="নাম" value="${isCustom ? escAttr(name) : ''}" style="display:${isCustom ? 'block' : 'none'}">
  <div class="item-cost-display">ক্রয়: ${formatMoney(initialCost)} / ইউনিট</div>
  <input type="hidden" class="itemCostPrice" value="${initialCost}">
</div>
<input type="number" class="itemQty" value="${qty}" min="1" oninput="calculateRowTotal(this.closest('.item-row')); calculateTotal()" placeholder="পরিমাণ">
<input type="number" class="itemPrice" value="${initialPrice}" min="0" step="0.01" oninput="calculateRowTotal(this.closest('.item-row')); calculateTotal()" placeholder="বিক্রয়মূল্য">
<div class="item-total-display">৳০</div>
<button class="remove-btn" onclick="this.parentElement.remove(); calculateTotal()">×</button>
  `;
  const select = row.querySelector('select');
  populatePresetSelect(select, isCustom ? '__custom__' : name);
  select.addEventListener('change', () => {
    updateItem(select);
    calculateTotal();
  });
  container.appendChild(row);
  calculateRowTotal(row);
  calculateTotal();
}

function updateItem(sel) {
  const row = sel.closest('.item-row');
  const customInput = row.querySelector('.customName');
  const priceInput = row.querySelector('.itemPrice');
  const costInput = row.querySelector('.itemCostPrice');
  const costDisplay = row.querySelector('.item-cost-display');
  if (sel.value === '__custom__') {
    customInput.style.display = 'block';
    customInput.focus();
    costInput.value = '0';
    costDisplay.textContent = 'ক্রয়: ৳০ / ইউনিট';
    priceInput.value = '0';
  } else {
    customInput.style.display = 'none';
    customInput.value = '';
    const costPrice = Number((settings.costPrices || {})[sel.value] || 0);
    costInput.value = String(costPrice);
    costDisplay.textContent = 'ক্রয়: ' + formatMoney(costPrice) + ' / ইউনিট';
    priceInput.value = Object.prototype.hasOwnProperty.call(settings.sellingPrices || {}, sel.value)
      ? settings.sellingPrices[sel.value]
      : '0';
  }
  calculateRowTotal(row.closest('.item-row'));
}

function calculateRowTotal(row) {
  const qty = Math.max(0, safeNum(row.querySelector('.itemQty').value));
  const price = Math.max(0, safeNum(row.querySelector('.itemPrice').value));
  const total = qty * price;
  const display = row.querySelector('.item-total-display');
  if (display) display.textContent = formatMoney(total);
  return total;
}

function computeBillTotals() {
  let subtotal = 0;
  document.querySelectorAll('.item-row').forEach(row => {
    subtotal += safeNum(calculateRowTotal(row));
  });

  const discountEl = document.getElementById('discountAmount');
  const discountTypeEl = document.getElementById('discountType');
  const discountAmount = Math.max(0, parseFloat(discountEl ? discountEl.value : 0) || 0);
  const discountType = discountTypeEl ? discountTypeEl.value : 'amount';

  let discount = 0;
  if (discountType === 'percent') {
    discount = (subtotal * discountAmount) / 100;
  } else {
    discount = discountAmount;
  }
  discount = Math.min(subtotal, Math.max(0, discount));

  const total = Math.max(0, subtotal - discount);
  return { subtotal, discount, total };
}

function calculateTotal() {
  const { subtotal, discount, total } = computeBillTotals();

  const subtotalEl = document.getElementById('subtotalDisplay');
  const discountDisplayEl = document.getElementById('discountDisplay');
  const grandEl = document.getElementById('grandTotal');
  if (subtotalEl) subtotalEl.textContent = formatMoney(subtotal);
  if (discountDisplayEl) discountDisplayEl.textContent = '-' + formatMoney(discount);
  if (grandEl) grandEl.textContent = formatMoney(total);

  updateMergedDueBanner(total);

  return { subtotal, discount, total };
}

function getItems() {
  const items = [];
  document.querySelectorAll('.item-row').forEach(row => {
    const sel = row.querySelector('select');
    const customInput = row.querySelector('.customName');
    const qty = parseFloat(row.querySelector('.itemQty').value) || 0;
    const price = parseFloat(row.querySelector('.itemPrice').value) || 0;
    const costPrice = parseFloat(row.querySelector('.itemCostPrice').value) || 0;
    let name = '';
    if (sel.value === '__custom__') {
      name = customInput.value.trim();
    } else {
      name = sel.value;
    }
    if (name && qty > 0 && price >= 0) {
      items.push({ name, qty, price, costPrice, total: qty * price });
    }
  });
  return items;
}

/* ───────── কাস্টমার ডিরেক্টরি: একই ফোনের সব নাম একসাথে রাখা হয় ───────── */

function normalizeCustomerPhone(value) {
  if (value === undefined || value === null) return '';
  const ascii = String(value).replace(/[০-৯]/g, ch => String('০১২৩৪৫৬৭৮৯'.indexOf(ch)));
  let digits = ascii.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('880')) digits = '0' + digits.slice(3);
  else if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
  return digits;
}

function buildCustomerDirectory() {
  const index = new Map();

  const addEntry = (rawName, rawPhone) => {
    const name = String(rawName === undefined || rawName === null ? '' : rawName).trim();
    const phone = String(rawPhone === undefined || rawPhone === null ? '' : rawPhone).trim();
    const key = normalizeCustomerPhone(phone);
    if (!key) return;
    let group = index.get(key);
    if (!group) {
      group = { key, phone, names: new Map(), entries: 0 };
      index.set(key, group);
    }
    group.entries += 1;
    if (!group.phone && phone) group.phone = phone;
    if (name) group.names.set(name, (group.names.get(name) || 0) + 1);
  };

  if (Array.isArray(invoices)) invoices.forEach(inv => addEntry(inv && inv.customer, inv && inv.phone));
  if (Array.isArray(creditors)) creditors.forEach(c => addEntry(c && c.name, c && c.phone));
  if (Array.isArray(partnerSales)) partnerSales.forEach(s => addEntry(s && s.customer, s && s.phone));

  customerDirectory = [...index.values()].map(group => ({
    key: group.key,
    phone: group.phone || group.key,
    entries: group.entries,
    names: [...group.names.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }));

  return customerDirectory;
}

function collectCustomerSuggestions(entries, query, isPhoneField) {
  const text = String(query === undefined || query === null ? '' : query).trim().toLowerCase();
  const phoneQuery = normalizeCustomerPhone(query);
  const results = [];

  entries.forEach(group => {
    const phoneHit = phoneQuery
      ? (group.key === phoneQuery ? 3 : group.key.startsWith(phoneQuery) ? 2 : group.key.includes(phoneQuery) ? 1 : 0)
      : 0;
    group.names.forEach(entry => {
      let score = 0;
      if (isPhoneField) {
        score = phoneHit;
      } else if (!text && !phoneQuery) {
        score = 1;
      } else {
        const nameText = entry.name.toLowerCase();
        if (text && nameText.startsWith(text)) score = 4;
        else if (text && nameText.includes(text)) score = 3;
        else if (phoneHit) score = phoneHit;
      }
      if (!score) return;
      results.push({
        name: entry.name,
        phone: group.phone,
        count: entry.count,
        entries: group.entries,
        score
      });
    });
  });

  results.sort((a, b) => b.score - a.score || b.count - a.count || b.entries - a.entries
    || a.name.localeCompare(b.name));

  const seen = new Set();
  return results.filter(item => {
    const key = item.name + '\u0000' + item.phone;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

function customerSuggestListFor(input) {
  if (!input) return null;
  return document.getElementById(input.id === 'customerPhone' ? 'customerPhoneList' : 'customerNameList');
}

function hideCustomerSuggestions() {
  [['customerName', 'customerNameList'], ['customerPhone', 'customerPhoneList']].forEach(([inputId, listId]) => {
    const list = document.getElementById(listId);
    const input = document.getElementById(inputId);
    if (list) {
      list.hidden = true;
      list.replaceChildren();
    }
    if (input) {
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
  });
  customerSuggestState.activeInput = null;
  customerSuggestState.items = [];
  customerSuggestState.activeIndex = -1;
}

function highlightCustomerSuggestion(list, index) {
  const options = list ? [...list.querySelectorAll('.customer-suggest-item')] : [];
  if (!options.length) return;
  const next = Math.max(0, Math.min(options.length - 1, index));
  options.forEach((option, i) => {
    const active = i === next;
    option.classList.toggle('active', active);
    option.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active && customerSuggestState.activeInput) {
      customerSuggestState.activeInput.setAttribute('aria-activedescendant', option.id);
    }
  });
  customerSuggestState.activeIndex = next;
}

function applyCustomerSuggestion(item) {
  if (!item) return;
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  if (nameInput) nameInput.value = item.name || '';
  if (phoneInput) phoneInput.value = item.phone || '';
  hideCustomerSuggestions();
  updateCustomerProfitBadge();
}

function showCustomerSuggestions(input) {
  if (!input) return;
  const list = customerSuggestListFor(input);
  if (!list) return;
  buildCustomerDirectory();
  const items = collectCustomerSuggestions(customerDirectory, input.value, input.id === 'customerPhone');
  if (!items.length) {
    hideCustomerSuggestions();
    return;
  }

  hideCustomerSuggestions();
  customerSuggestState.activeInput = input;
  customerSuggestState.items = items;
  customerSuggestState.activeIndex = -1;

  list.innerHTML = items.map((item, index) => `
    <div class="customer-suggest-item" role="option" id="${input.id}Suggest${index}" aria-selected="false" data-index="${index}">
      <span class="customer-suggest-name">${escapeHtml(item.name)}</span>
      <span class="customer-suggest-meta">📱 ${escapeHtml(item.phone)}${item.entries > 1 ? ' · ' + toBnNum(item.entries) + ' বার' : ''}</span>
    </div>
  `).join('');
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

function handleCustomerSuggestionKeydown(event) {
  const input = event.currentTarget;
  const list = customerSuggestListFor(input);
  const isOpen = customerSuggestState.activeInput === input && list && !list.hidden;

  if (event.key === 'Escape') {
    if (isOpen) {
      event.preventDefault();
      hideCustomerSuggestions();
    }
    return;
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (!isOpen) {
      showCustomerSuggestions(input);
      return;
    }
    highlightCustomerSuggestion(list, customerSuggestState.activeIndex + 1);
    return;
  }
  if (event.key === 'ArrowUp') {
    if (!isOpen) return;
    event.preventDefault();
    highlightCustomerSuggestion(list, Math.max(0, customerSuggestState.activeIndex - 1));
    return;
  }
  if (event.key === 'Enter' && isOpen) {
    const active = customerSuggestState.items[customerSuggestState.activeIndex];
    if (active) {
      event.preventDefault();
      applyCustomerSuggestion(active);
    }
  }
}

function attachCustomerSuggestionList(listId) {
  const list = document.getElementById(listId);
  if (!list) return;
  list.addEventListener('mousedown', event => {
    const option = event.target && event.target.closest ? event.target.closest('.customer-suggest-item') : null;
    if (!option) return;
    event.preventDefault();
    const item = customerSuggestState.items[Number(option.dataset.index)];
    if (item) applyCustomerSuggestion(item);
  });
}

function initCustomerSuggestions() {
  if (customerSuggestInitialized) return;
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  if (!nameInput || !phoneInput) return;
  customerSuggestInitialized = true;
  buildCustomerDirectory();

  [nameInput, phoneInput].forEach(input => {
    input.setAttribute('autocomplete', 'off');
    input.addEventListener('focus', () => showCustomerSuggestions(input));
    input.addEventListener('input', () => {
      showCustomerSuggestions(input);
      updateCustomerProfitBadge();
    });
    input.addEventListener('keydown', handleCustomerSuggestionKeydown);
    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement !== input) hideCustomerSuggestions();
      }, 150);
    });
  });

  attachCustomerSuggestionList('customerNameList');
  attachCustomerSuggestionList('customerPhoneList');

  document.addEventListener('click', event => {
    const host = event.target && event.target.closest ? event.target.closest('.customer-autocomplete') : null;
    if (!host) hideCustomerSuggestions();
  });

  updateCustomerProfitBadge();
}

/* ───────── হেডারে কাস্টমারের আগের বিক্রয়ের মোট প্রফিট ───────── */

function customerHistoryProfit(name, phone) {
  const nameKey = String(name === undefined || name === null ? '' : name).trim().toLowerCase();
  const phoneKey = normalizeCustomerPhone(phone);
  if (!nameKey && !phoneKey) return { total: 0, bills: 0 };

  let total = 0;
  let bills = 0;
  (Array.isArray(invoices) ? invoices : []).forEach(invoice => {
    if (!invoice) return;
    const invoiceName = String(invoice.customer === undefined || invoice.customer === null ? '' : invoice.customer)
      .trim().toLowerCase();
    const invoicePhone = normalizeCustomerPhone(invoice.phone);
    // ফোন থাকলে ফোনই কাস্টমারের পরিচয় (একই ফোনের সব নাম একসাথে); ফোন না থাকলে নাম মেলানো হয়
    const matchesByPhone = Boolean(phoneKey && invoicePhone === phoneKey);
    const matchesByName = Boolean(nameKey && invoiceName === nameKey && (!phoneKey || !invoicePhone));
    if (!matchesByPhone && !matchesByName) return;
    const storedProfit = invoice.netProfit !== undefined && invoice.netProfit !== null && invoice.netProfit !== ''
      ? Number(invoice.netProfit) : NaN;
    total += Number.isFinite(storedProfit) ? storedProfit : safeNum(invoice.total) - safeNum(invoice.costTotal);
    bills += 1;
  });

  return { total: Number(total.toFixed(2)), bills };
}

function updateCustomerProfitBadge() {
  syncMergedDueWithInputs();
  updateCustomerDueAlert();
  const badge = document.getElementById('customerProfitBadge');
  const valueEl = document.getElementById('customerProfitValue');
  if (!badge || !valueEl) return;

  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  const history = customerHistoryProfit(nameInput ? nameInput.value : '', phoneInput ? phoneInput.value : '');

  if (!history.bills) {
    badge.hidden = true;
    badge.classList.remove('loss');
    badge.removeAttribute('title');
    valueEl.textContent = formatMoney(0);
    return;
  }

  valueEl.textContent = formatMoney(history.total);
  badge.classList.toggle('loss', history.total < 0);
  badge.title = toBnNum(history.bills) + 'টি আগের বিলের হিসাব';
  badge.hidden = false;
}

/* ───────── কাস্টমারের বাকি, লাল অ্যালার্ট ও "যোগ করুন" ফ্লো ───────── */

let currentCustomerDueInvoices = [];
let mergedDueState = null; // { phoneKey, nameKey, total, entries: [{ id, invoiceNo, due }] }

function invoicePayableTotal(inv) {
  if (!inv) return 0;
  return roundMoney(Math.max(0, safeNum(inv.total)) + Math.max(0, safeNum(inv.mergedDueTotal)));
}

function customerOutstandingInvoices(name, phone, excludeId) {
  const nameKey = String(name === undefined || name === null ? '' : name).trim().toLowerCase();
  const phoneKey = normalizeCustomerPhone(phone);
  if (!nameKey && !phoneKey) return [];

  return (Array.isArray(invoices) ? invoices : []).filter(inv => {
    if (!inv) return false;
    if (excludeId !== undefined && excludeId !== null && String(inv.id) === String(excludeId)) return false;
    if (invoiceDueAmount(inv) <= 0.001) return false;
    const invPhone = normalizeCustomerPhone(inv.phone);
    const invName = String(inv.customer === undefined || inv.customer === null ? '' : inv.customer).trim().toLowerCase();
    const matchesByPhone = Boolean(phoneKey && invPhone === phoneKey);
    const matchesByName = Boolean(nameKey && invName === nameKey && (!phoneKey || !invPhone));
    return matchesByPhone || matchesByName;
  }).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
}

function customerDueTotal(list) {
  return roundMoney((Array.isArray(list) ? list : []).reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));
}

function updateCustomerDueAlert() {
  const badge = document.getElementById('customerDueAlert');
  if (!badge) return;
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  currentCustomerDueInvoices = customerOutstandingInvoices(
    nameInput ? nameInput.value : '', phoneInput ? phoneInput.value : '', editingInvoiceId);
  const total = customerDueTotal(currentCustomerDueInvoices);
  if (!currentCustomerDueInvoices.length || total <= 0.001) {
    badge.hidden = true;
    badge.textContent = '';
    return;
  }
  badge.hidden = false;
  badge.textContent = '🔴 বাকি আছে: ' + formatMoney(total);
}

function syncMergedDueWithInputs() {
  if (!mergedDueState) return;
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  const phoneKey = normalizeCustomerPhone(phoneInput ? phoneInput.value : '');
  const nameKey = String(nameInput ? nameInput.value : '').trim().toLowerCase();
  const sameCustomer = mergedDueState.phoneKey
    ? phoneKey === mergedDueState.phoneKey
    : Boolean(mergedDueState.nameKey && nameKey === mergedDueState.nameKey);
  if (!sameCustomer) {
    mergedDueState = null;
    updateMergedDueBanner();
  }
}

function updateMergedDueBanner(totalOverride) {
  const banner = document.getElementById('mergedDueBanner');
  const text = document.getElementById('mergedDueText');
  if (!banner || !text) return;
  if (!mergedDueState || !Array.isArray(mergedDueState.entries) || !mergedDueState.entries.length) {
    banner.hidden = true;
    text.textContent = '';
    return;
  }
  const billTotal = totalOverride === undefined || totalOverride === null
    ? computeBillTotals().total
    : safeNum(totalOverride);
  text.innerHTML = `পূর্বের বাকি যোগ হয়েছে: <strong>${formatMoney(mergedDueState.total)}</strong>`
    + ` · মোট পরিশোধযোগ্য: <strong>${formatMoney(roundMoney(billTotal + mergedDueState.total))}</strong>`;
  banner.hidden = false;
}

function clearMergedDue() {
  mergedDueState = null;
  updateMergedDueBanner();
  showToast('পূর্বের বাকি এই বিল থেকে বাদ দেওয়া হয়েছে');
}

function openCustomerDuePopup() {
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  const customerName = nameInput ? nameInput.value.trim() : '';
  const customerPhone = phoneInput ? phoneInput.value.trim() : '';
  buildCustomerDirectory();
  const list = customerOutstandingInvoices(customerName, customerPhone, editingInvoiceId);
  if (!list.length) {
    showToast('এই কাস্টমারের কোনো বাকি নেই');
    return;
  }
  currentCustomerDueInvoices = list;

  const body = document.getElementById('customerDueBody');
  if (body) {
    const total = customerDueTotal(list);
    body.innerHTML = `
<div style="background:var(--gray-50,#f8fafc);padding:12px;border-radius:10px;margin-bottom:10px;">
  <div style="font-weight:800;color:var(--dark);font-size:15px;">👤 ${escapeHtml(customerName || 'কাস্টমার')}</div>
  ${customerPhone ? `<div class="due-meta">📱 ${escapeHtml(customerPhone)}</div>` : ''}
  <div style="margin-top:6px;font-weight:800;color:#b91c1c;">মোট বাকি: ${formatMoney(total)}</div>
</div>
` + list.map(inv => {
      const due = invoiceDueAmount(inv);
      const itemNames = (Array.isArray(inv.items) ? inv.items : [])
        .map(item => `${escapeHtml(item.name || '')} × ${toBnNum(safeNum(item.qty))}`).join(', ');
      return `<div class="customer-history-item due" style="cursor:default;">
  <div class="customer-history-top">
    <span>${escapeHtml(inv.invoiceNo || 'N/A')}</span>
    <span class="customer-history-tag due">বাকি ${formatMoney(due)}</span>
  </div>
  <div class="customer-history-meta">📅 ${formatDate(inv.date)} • ⏰ ${formatTime(inv.date)}</div>
  ${itemNames ? `<div class="customer-history-meta">🛠️ ${itemNames}</div>` : ''}
  <div class="customer-history-meta">মোট বিল ${formatMoney(invoicePayableTotal(inv))}${safeNum(inv.settledReceived) > 0 ? ' • জমা ' + formatMoney(inv.settledReceived) : ''}</div>
</div>`;
    }).join('');
  }

  const mergeBtn = document.getElementById('customerDueMergeBtn');
  const modal = document.getElementById('customerDueModal');
  if (modal) modal.classList.add('active');
}

function closeCustomerDuePopup() {
  const modal = document.getElementById('customerDueModal');
  if (modal) modal.classList.remove('active');
}

function mergeCustomerDueIntoBill() {
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  const customerName = nameInput ? nameInput.value.trim() : '';
  const customerPhone = phoneInput ? phoneInput.value.trim() : '';
  const list = currentCustomerDueInvoices.length
    ? currentCustomerDueInvoices
    : customerOutstandingInvoices(customerName, customerPhone, editingInvoiceId);
  const entries = list
    .map(inv => ({ id: inv.id, invoiceNo: inv.invoiceNo || '', due: invoiceDueAmount(inv) }))
    .filter(entry => entry.due > 0.001);
  if (!entries.length) {
    closeCustomerDuePopup();
    return showToast('যোগ করার মতো কোনো বাকি নেই', 'error');
  }
  mergedDueState = {
    phoneKey: normalizeCustomerPhone(customerPhone),
    nameKey: customerName.toLowerCase(),
    total: roundMoney(entries.reduce((sum, entry) => sum + entry.due, 0)),
    entries
  };
  closeCustomerDuePopup();
  calculateTotal();
  showToast('✓ ' + formatMoney(mergedDueState.total) + ' পূর্বের বাকি এই বিলে যোগ হয়েছে');
}

function restoreMergedDueForDeletedInvoice(removedInvoice) {
  if (!removedInvoice || !Array.isArray(removedInvoice.mergedDueEntries)) return;
  removedInvoice.mergedDueEntries.forEach(entry => {
    const prev = invoices.find(inv => String(inv.id) === String(entry.id));
    if (!prev) return;
    if (prev.mergedIntoInvoiceNo && prev.mergedIntoInvoiceNo !== removedInvoice.invoiceNo) return;
    const amount = roundMoney(safeNum(entry.amount));
    if (amount <= 0.001) return;
    prev.dueAmount = roundMoney(safeNum(prev.dueAmount) + amount);
    prev.paymentStatus = 'due';
    if (removedInvoice.cashBalanceApplied === true) {
      prev.settledReceived = roundMoney(Math.max(0, safeNum(prev.settledReceived) - amount));
    }
    if (Array.isArray(prev.settlements)) {
      prev.settlements = prev.settlements.filter(s => !(s && s.intoInvoiceNo === removedInvoice.invoiceNo));
    }
    delete prev.mergedIntoInvoiceNo;
    prev.lastSettlementAt = new Date().toISOString();
    if (currentUserId) saveInvoiceToFirebase(prev);
  });
}

function settleMergedDueInvoices(newInvoice, entries, paidInCash) {
  const now = new Date().toISOString();
  entries.forEach((entry, index) => {
    const prev = invoices.find(inv => String(inv.id) === String(entry.id));
    if (!prev) return;
    const due = invoiceDueAmount(prev);
    if (due <= 0.001) return;
    prev.dueAmount = 0;
    prev.paymentStatus = 'paid';
    prev.settlements = Array.isArray(prev.settlements) ? prev.settlements : [];
    prev.settlements.push({
      id: 'merge-' + Date.now() + '-' + index,
      date: now,
      received: paidInCash ? due : 0,
      discount: 0,
      applied: due,
      source: paidInCash ? 'merged_cash' : 'merged_transfer',
      intoInvoiceNo: newInvoice.invoiceNo
    });
    if (paidInCash) prev.settledReceived = roundMoney(safeNum(prev.settledReceived) + due);
    prev.mergedIntoInvoiceNo = newInvoice.invoiceNo;
    prev.lastSettlementAt = now;
    if (currentUserId) saveInvoiceToFirebase(prev);
  });
}

function generateDueSlipHTML(payload) {
  const biz = getBusinessInfo();
  const rows = payload.entries.map(entry => `
<tr>
  <td>${escapeHtml(entry.invoiceNo || 'N/A')}</td>
  <td>${escapeHtml(entry.date || '')}</td>
  <td>${escapeHtml(entry.items || '')}</td>
  <td class="text-right">৳${toBnNum(safeNum(entry.total))}</td>
  <td class="text-right">৳${toBnNum(safeNum(entry.due))}</td>
</tr>`).join('');
  return `
<div class="print-header">
  <div class="biz-name">${escapeHtml(biz.name)}</div>
  <div class="biz-tag">${escapeHtml(biz.tagline)}</div>
  <div class="biz-addr">${escapeHtml(biz.address)}</div>
  <div class="biz-addr">${escapeHtml(biz.phone)}</div>
</div>
<div class="print-inv-no">বাকির বিবরণ</div>
<div class="print-meta">
  <div><span>তারিখ:</span> ${formatDate(new Date().toISOString())}</div>
  <div><span>সময়:</span> ${formatTime(new Date().toISOString())}</div>
</div>
<div class="print-meta" style="margin-top:-4px;">
  <div><span>কাস্টমার:</span> ${escapeHtml(payload.customer || '')}</div>
  ${payload.phone ? `<div><span>ফোন:</span> ${escapeHtml(payload.phone)}</div>` : ''}
</div>
<table class="print-table">
  <thead>
    <tr><th>ইনভয়েস</th><th>তারিখ</th><th>বিবরণ</th><th class="text-right">বিল</th><th class="text-right">বাকি</th></tr>
  </thead>
  <tbody>${rows}</tbody>
</table>
<div class="print-totals">
  <div class="final-total">মোট বাকি: ৳${toBnNum(safeNum(payload.total))}</div>
</div>
<div class="print-footer">
  <div class="thanks">${em('🙏', '>>')} আমাদের সেবার জন্য ধন্যবাদ!</div>
  <div class="print-computer-gen">এটি একটি কম্পিউটার জেনারেটেড বিবরণ</div>
</div>`;
}

function printCustomerDueSlip() {
  const nameInput = document.getElementById('customerName');
  const phoneInput = document.getElementById('customerPhone');
  const customer = nameInput ? nameInput.value.trim() : '';
  const phone = phoneInput ? phoneInput.value.trim() : '';
  const list = currentCustomerDueInvoices.length
    ? currentCustomerDueInvoices
    : customerOutstandingInvoices(customer, phone, editingInvoiceId);
  if (!list.length) return showToast('প্রিন্ট করার মতো কোনো বাকি নেই', 'error');
  const payload = {
    customer,
    phone,
    total: customerDueTotal(list),
    entries: list.map(inv => ({
      invoiceNo: inv.invoiceNo || '',
      date: formatDate(inv.date),
      items: (Array.isArray(inv.items) ? inv.items : []).map(item => item.name).join(', '),
      total: invoicePayableTotal(inv),
      due: invoiceDueAmount(inv)
    }))
  };
  runPrint(() => generateDueSlipHTML(payload), payload, 'printCustomerDueSlip');
}

/* ───────── কাস্টমার তালিকা (গ্রুপ করা ডিরেক্টরি) ───────── */

function getCustomerGroups() {
  const map = new Map();
  (Array.isArray(invoices) ? invoices : []).forEach(inv => {
    if (!inv) return;
    const phoneKey = normalizeCustomerPhone(inv.phone);
    const nameKey = String(inv.customer === undefined || inv.customer === null ? '' : inv.customer).trim();
    const key = phoneKey ? 'p:' + phoneKey : (nameKey ? 'n:' + nameKey.toLowerCase() : '');
    if (!key) return;
    let group = map.get(key);
    if (!group) {
      group = { key, name: '', phone: '', lastDate: '', invoices: [], totalSales: 0, totalCost: 0, totalProfit: 0, totalDue: 0 };
      map.set(key, group);
    }
    const phone = String(inv.phone === undefined || inv.phone === null ? '' : inv.phone).trim();
    if (phone && !group.phone) group.phone = phone;
    if (String(inv.date || '') >= String(group.lastDate || '')) {
      group.lastDate = inv.date || '';
      if (nameKey) group.name = nameKey;
    } else if (nameKey && !group.name) {
      group.name = nameKey;
    }
    const fin = normalizeInvoiceFinancials(inv);
    group.invoices.push({ invoice: inv, fin });
    group.totalSales += safeNum(fin.total);
    group.totalCost += safeNum(fin.costTotal);
    group.totalProfit += safeNum(fin.netProfit);
    group.totalDue += invoiceDueAmount(inv);
  });

  return [...map.values()].map(group => ({
    ...group,
    totalSales: roundMoney(group.totalSales),
    totalCost: roundMoney(group.totalCost),
    totalProfit: roundMoney(group.totalProfit),
    totalDue: roundMoney(group.totalDue)
  })).sort((a, b) => b.totalDue - a.totalDue
    || String(b.lastDate || '').localeCompare(String(a.lastDate || ''))
    || String(a.name || '').localeCompare(String(b.name || '')));
}

function renderCustomerList() {
  const wrap = document.getElementById('customerList');
  if (!wrap) return;
  const groups = getCustomerGroups();
  const countEl = document.getElementById('customerListCount');
  const dueEl = document.getElementById('customerListDue');
  if (countEl) countEl.textContent = toBnNum(groups.length) + ' জন';
  if (dueEl) dueEl.textContent = formatMoney(roundMoney(groups.reduce((sum, g) => sum + g.totalDue, 0)));

  if (!groups.length) {
    wrap.innerHTML = '<div class="empty"><div class="icon">👥</div><div>কোনো কাস্টমার নেই</div></div>';
    return;
  }

  wrap.innerHTML = groups.map((group, index) => `
<div class="customer-item${group.totalDue > 0.001 ? ' has-due' : ''}" onclick="openCustomerDetail(${index})">
  <div class="customer-item-top">
    <div>
      <div class="due-customer">👤 ${escapeHtml(group.name || 'নামহীন কাস্টমার')}</div>
      <div class="due-meta">${group.phone ? '📱 ' + escapeHtml(group.phone) + ' • ' : ''}${toBnNum(group.invoices.length)}টি ইনভয়েস</div>
    </div>
    ${group.totalDue > 0.001
      ? `<div class="due-amount">বাকি ${formatMoney(group.totalDue)}</div>`
      : '<div class="customer-paid-tag">✅ বাকি নেই</div>'}
  </div>
  <div class="due-meta">মোট বিক্রয় ${formatMoney(group.totalSales)} • মোট লাভ ${formatMoney(group.totalProfit)}</div>
</div>`).join('');
}

let customerDetailEntries = [];

function openCustomerDetail(index) {
  const groups = getCustomerGroups();
  const group = groups[index];
  if (!group) return showToast('কাস্টমার পাওয়া যায়নি', 'error');

  // বাকি থাকা এন্ট্রি আগে, তারপর নতুন থেকে পুরোনো
  customerDetailEntries = group.invoices.slice().sort((a, b) => {
    const dueA = invoiceDueAmount(a.invoice) > 0.001 ? 1 : 0;
    const dueB = invoiceDueAmount(b.invoice) > 0.001 ? 1 : 0;
    if (dueA !== dueB) return dueB - dueA;
    return String(b.invoice.date || '').localeCompare(String(a.invoice.date || ''));
  });

  const body = document.getElementById('customerDetailBody');
  if (body) {
    const historyHtml = customerDetailEntries.map((entry, i) => {
      const inv = entry.invoice;
      const fin = entry.fin;
      const due = invoiceDueAmount(inv);
      const itemNames = (Array.isArray(inv.items) ? inv.items : [])
        .map(item => `${escapeHtml(item.name || '')} × ${toBnNum(safeNum(item.qty))}`).join(', ');
      return `<button type="button" class="customer-history-item${due > 0.001 ? ' due' : ''}" onclick="viewCustomerHistoryInvoice(${i})">
  <div class="customer-history-top">
    <span>${escapeHtml(inv.invoiceNo || 'N/A')}</span>
    <span class="customer-history-tag${due > 0.001 ? ' due' : ''}">${due > 0.001 ? 'বাকি ' + formatMoney(due) : 'নগদ'}</span>
  </div>
  <div class="customer-history-meta">📅 ${formatDate(inv.date)} • ⏰ ${formatTime(inv.date)}</div>
  ${itemNames ? `<div class="customer-history-meta">🛠️ ${itemNames}</div>` : ''}
  <div class="customer-history-meta">বিল ${formatMoney(fin.total)} • কস্ট ${formatMoney(fin.costTotal)} • লাভ ${formatMoney(fin.netProfit)}</div>
</button>`;
    }).join('');

    body.innerHTML = `
<div style="background:var(--gray-50,#f8fafc);padding:12px;border-radius:10px;margin-bottom:10px;">
  <div style="font-weight:800;color:var(--dark);font-size:16px;">👤 ${escapeHtml(group.name || 'নামহীন কাস্টমার')}</div>
  ${group.phone ? `<div class="due-meta">📱 ${escapeHtml(group.phone)}</div>` : ''}
  ${group.totalDue > 0.001 ? `<div style="margin-top:6px;font-weight:800;color:#b91c1c;">মোট বাকি: ${formatMoney(group.totalDue)}</div>` : ''}
</div>
<div class="customer-summary-grid">
  <div class="customer-summary-cell"><div class="label">মোট সার্ভিস/ইনভয়েস</div><div class="value">${toBnNum(group.invoices.length)}টি</div></div>
  <div class="customer-summary-cell"><div class="label">মোট বিক্রয়</div><div class="value">${formatMoney(group.totalSales)}</div></div>
  <div class="customer-summary-cell"><div class="label">মোট কস্ট</div><div class="value">${formatMoney(group.totalCost)}</div></div>
  <div class="customer-summary-cell"><div class="label">মোট লাভ</div><div class="value" style="color:${group.totalProfit >= 0 ? '#16a34a' : '#dc2626'};">${formatMoney(group.totalProfit)}</div></div>
</div>
<div style="font-size:12px;font-weight:800;color:var(--gray-700);margin:4px 0 8px;">📜 লেনদেনের ইতিহাস (বাকি আগে)</div>
${historyHtml}`;
  }

  const modal = document.getElementById('customerDetailModal');
  if (modal) modal.classList.add('active');
}

function closeCustomerDetail() {
  const modal = document.getElementById('customerDetailModal');
  if (modal) modal.classList.remove('active');
}

function viewCustomerHistoryInvoice(index) {
  const entry = customerDetailEntries[index];
  if (!entry || !entry.invoice) return;
  const id = entry.invoice.id;
  closeCustomerDetail();
  viewInvoice(id);
}

function normalizeInvoiceFinancials(invoice) {
  const costPrices = settings.costPrices || {};
  const items = (Array.isArray(invoice.items) ? invoice.items : []).map(item => {
    const qty = Math.max(0, safeNum(item.qty));
    const price = Math.max(0, safeNum(item.price));
    const normalized = { ...item, qty, price, total: Number((qty * price).toFixed(2)) };
    if (item.costPrice !== undefined && item.costPrice !== null && item.costPrice !== '') {
      normalized.costPrice = Math.max(0, safeNum(item.costPrice));
    }
    return normalized;
  });
  const subtotal = items.length
    ? Number(items.reduce((sum, item) => sum + item.total, 0).toFixed(2))
    : Math.max(0, safeNum(invoice.subtotal));
  const discount = Math.min(subtotal, Math.max(0, safeNum(invoice.discount)));
  const total = items.length
    ? Number(Math.max(0, subtotal - discount).toFixed(2))
    : Math.max(0, safeNum(invoice.total));
  const hasCompleteItemCosts = items.length > 0 && items.every(item =>
    item.costPrice !== undefined || Object.prototype.hasOwnProperty.call(costPrices, item.name));
  const storedCost = invoice.costTotal !== undefined && invoice.costTotal !== null && invoice.costTotal !== ''
    && Number.isFinite(Number(invoice.costTotal));
  const costTotal = hasCompleteItemCosts || !storedCost
    ? Number(items.reduce((sum, item) => {
      const unitCost = item.costPrice !== undefined
        ? item.costPrice
        : Object.prototype.hasOwnProperty.call(costPrices, item.name) ? costPrices[item.name] : 0;
      return sum + Math.max(0, safeNum(unitCost)) * item.qty;
    }, 0).toFixed(2))
    : Math.max(0, safeNum(invoice.costTotal));

  return { ...invoice, items, subtotal, discount, total, costTotal, netProfit: Number((total - costTotal).toFixed(2)) };
}

function calculateInvoiceCost(invoice) {
  const costPrices = settings.costPrices || {};
  const presets = new Set((settings.presetItems || '').split('\n').map(item => item.trim()).filter(Boolean));
  const missingCostItems = [...new Set(invoice.items
    .filter(item => presets.has(item.name)
      && !Object.prototype.hasOwnProperty.call(costPrices, item.name)
      && (item.costPrice === undefined || item.costPrice === null || item.costPrice === ''))
    .map(item => item.name))];

  if (missingCostItems.length) return { missingCostItems };

  let costTotal = 0;
  invoice.items = invoice.items.map(item => {
    const qty = safeNum(item.qty);
    const price = safeNum(item.price);
    const costPrice = Math.max(0, safeNum(item.costPrice !== undefined
      ? item.costPrice
      : Object.prototype.hasOwnProperty.call(costPrices, item.name) ? costPrices[item.name] : 0));
    const lineTotal = qty * price;
    const itemCost = costPrice * qty;
    costTotal += itemCost;
    return { ...item, costPrice, qty, price, total: Number(lineTotal.toFixed(2)), costTotal: Number(itemCost.toFixed(2)) };
  });

  invoice.subtotal = Number(invoice.items.reduce((sum, item) => sum + safeNum(item.total), 0).toFixed(2));
  invoice.discount = Math.min(invoice.subtotal, Math.max(0, safeNum(invoice.discount)));
  invoice.total = Number(Math.max(0, invoice.subtotal - invoice.discount).toFixed(2));
  invoice.costTotal = Number(costTotal.toFixed(2));
  invoice.netProfit = Number((safeNum(invoice.total) - invoice.costTotal).toFixed(2));

  return { missingCostItems: [] };
}

function updateCurrentInvoiceNo() {
  document.getElementById('currentInvNo').textContent = generateInvoiceNo(nextInvoiceNumber);
}

async function saveInvoiceOnly() {
  const name = document.getElementById('customerName').value.trim();
  const phone = document.getElementById('customerPhone').value.trim();
  const items = getItems();

  if (!name) return showToast('কাস্টমারের নাম দিন', 'error');
  if (items.length === 0) return showToast('কমপক্ষে একটি আইটেম যোগ করুন', 'error');
  if (!phone) return showToast('ফোন নম্বর দিন', 'error');

  const { subtotal, discount, total } = calculateTotal();
  const discountAmount = Math.max(0, parseFloat(document.getElementById('discountAmount').value) || 0);
  const discountType = document.getElementById('discountType').value;

  const isEdit = Boolean(editingInvoiceId);
  const existing = isEdit ? invoices.find(i => i.id === editingInvoiceId) : null;
  const paymentTypeEl = document.querySelector('input[name="invoicePaymentType"]:checked');
  const paymentType = paymentTypeEl ? paymentTypeEl.value : 'cash';

  // "যোগ করুন" দিয়ে আগের বাকি যোগ করা হলে সেই বাকি ইনভয়েসগুলো এখানেই পরিশোধ হবে
  let mergeEntries = [];
  if (mergedDueState && !isEdit) {
    const phoneKey = normalizeCustomerPhone(phone);
    const sameCustomer = mergedDueState.phoneKey
      ? phoneKey === mergedDueState.phoneKey
      : mergedDueState.nameKey === name.toLowerCase();
    if (sameCustomer) {
      mergeEntries = mergedDueState.entries
        .map(entry => {
          const prev = invoices.find(inv => String(inv.id) === String(entry.id));
          return { id: entry.id, invoiceNo: entry.invoiceNo, due: invoiceDueAmount(prev) };
        })
        .filter(entry => entry.due > 0.001);
    }
  }
  const mergedTotal = roundMoney(mergeEntries.reduce((sum, entry) => sum + entry.due, 0));

  const invoice = {
    id: isEdit ? editingInvoiceId : Date.now(),
    invoiceNo: isEdit && existing && existing.invoiceNo ? existing.invoiceNo : generateInvoiceNo(nextInvoiceNumber),
    customer: name, phone: phone, items: items, subtotal: subtotal, total: total,
    discount: discount, discountAmount: discountAmount, discountType: discountType,
    paymentType: paymentType,
    paymentStatus: paymentType === 'due' ? 'due' : 'paid',
    dueAmount: paymentType === 'due' ? roundMoney(total + mergedTotal) : 0,
    cashBalanceApplied: paymentType === 'cash',
    mergedDueTotal: mergedTotal,
    mergedDueEntries: mergeEntries.map(entry => ({ id: entry.id, invoiceNo: entry.invoiceNo, amount: entry.due })),
    date: isEdit && existing && existing.date ? existing.date : new Date().toISOString()
  };
  if (isEdit && existing) {
    invoice.mergedDueTotal = roundMoney(safeNum(existing.mergedDueTotal));
    invoice.mergedDueEntries = Array.isArray(existing.mergedDueEntries) ? existing.mergedDueEntries : [];
  }

  const costResult = calculateInvoiceCost(invoice);
  if (costResult.missingCostItems.length) {
    return showToast('সেটিংসে কস্টিং প্রাইস সেট করুন: ' + costResult.missingCostItems.join(', '), 'error');
  }

  try {
    if (isEdit) {
      const idx = invoices.findIndex(i => i.id === editingInvoiceId);
      if (idx >= 0) invoices[idx] = invoice; else invoices.unshift(invoice);
    } else {
      invoices.unshift(invoice);
      nextInvoiceNumber++;
      localStorage.setItem('pos_next_inv_no', nextInvoiceNumber.toString());
    }
    // যোগ করা আগের বাকি ইনভয়েসগুলো পরিশোধ/হস্তান্তর হিসেবে বন্ধ করা হয়
    if (mergeEntries.length) settleMergedDueInvoices(invoice, mergeEntries, paymentType === 'cash');
    localStorage.setItem('pos_invoices', JSON.stringify(invoices));
    resetForm();
    updateStats();
    renderInvoices();
    renderSalesMetrics();
    updateCurrentInvoiceNo();

    // নগদ বিক্রয়ের অঙ্ক স্বয়ংক্রিয়ভাবে অপারেশনাল ক্যাশ ব্যালেন্সে যোগ/সমন্বয় হয়
    // পুরোনো (ক্যাশ-ট্র্যাকিংয়ের আগের) ইনভয়েস এডিট করলে ব্যালেন্স দ্বিগুণ হয় না
    const payableTotal = invoicePayableTotal(invoice);
    const cashTracked = !isEdit || (existing && existing.cashBalanceApplied === true);
    const cashAppliedNow = paymentType === 'cash' && cashTracked ? payableTotal : 0;
    const cashAppliedBefore = isEdit && existing && existing.cashBalanceApplied === true
      ? invoicePayableTotal(existing) : 0;
    const cashDelta = roundMoney(cashAppliedNow - cashAppliedBefore);
    if (cashDelta) applyOperationalCashDelta(cashDelta, 'sale');

    const action = isEdit ? 'আপডেট হয়েছে: ' : 'সেভ হয়েছে: ';
    const cashNote = paymentType === 'cash' ? ' · ক্যাশ ব্যালেন্সে যোগ হয়েছে' : ' · বাকি হিসেবে রেকর্ড হয়েছে';
    if (currentUserId) {
      showToast('✓ ইনভয়েস লোকালি ' + action + invoice.invoiceNo + cashNote + ' — ক্লাউডে সিঙ্ক হচ্ছে');
      saveInvoiceToFirebase(invoice);
    } else {
      showToast('✓ ইনভয়েস লোকাল স্টোরেজে ' + action + invoice.invoiceNo + cashNote);
    }
  } catch (error) {
    console.error('Invoice save error:', error);
    showToast('ইনভয়েস সেভ করা যায়নি: ' + (error.message || error), 'error');
  }
}

const DEFAULT_WHATSAPP_PHONE = '01877987587';

// ফোন নম্বর থেকে WhatsApp লিংকের জন্য ঠিকানা তৈরি করে (বাংলা অঙ্কও চলে)
function normalizeWhatsAppPhone(rawPhone) {
  const BN_DIGITS = { '\u09e6': '0', '\u09e7': '1', '\u09e8': '2', '\u09e9': '3', '\u09ea': '4', '\u09eb': '5', '\u09ec': '6', '\u09ed': '7', '\u09ee': '8', '\u09ef': '9' };
  const raw = (rawPhone != null && String(rawPhone).trim() !== '') ? String(rawPhone) : DEFAULT_WHATSAPP_PHONE;
  let waPhone = raw.replace(/[\u09e6-\u09ef]/g, d => BN_DIGITS[d]).replace(/\D/g, '');
  if (waPhone.startsWith('880')) { } else if (waPhone.startsWith('0')) waPhone = '880' + waPhone.substring(1);
  else if (waPhone.length === 10) waPhone = '880' + waPhone;
  if (!waPhone) waPhone = DEFAULT_WHATSAPP_PHONE.replace(/^0/, '880');
  return waPhone;
}

function buildWhatsAppUrl(phone, msg) {
  return `https://wa.me/${normalizeWhatsAppPhone(phone)}?text=${encodeURIComponent(msg)}`;
}

function openWhatsAppMessage(phone, msg, whatsappWindow = null) {
  const url = buildWhatsAppUrl(phone, msg);
  if (whatsappWindow && !whatsappWindow.closed) {
    whatsappWindow.location.href = url;
    return;
  }
  if (!window.open(url, '_blank')) window.location.href = url;
}

function sendWhatsAppMessage(inv, whatsappWindow = null) {
  let msg;
  try {
    msg = generateWhatsAppMessage({ ...inv, items: Array.isArray(inv && inv.items) ? inv.items : [] });
  } catch (err) {
    console.error('generateWhatsAppMessage error:', err);
    msg = `*ইনভয়েস নং: ${(inv && inv.invoiceNo) || 'N/A'}*\n\nমোট টাকার পরিমাণ = ৳${toBnNum(safeNum(inv && inv.total))} টাকা`;
  }

  try {
    openWhatsAppMessage(inv && inv.phone, msg, whatsappWindow);
  } catch (err) {
    console.error('sendWhatsAppMessage error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

function generateWhatsAppMessage(inv) {
  const E = EMOJI_OK;
  const biz = getBusinessInfo();
  let msg = `${E ? '🧾' : '>>'} *ইনভয়েস নং: ${inv.invoiceNo}*\n\n`;
  msg += `${E ? '👤' : '>>'} জনাব/জনাবা, *${inv.customer}* আপনার *${biz.name}*-এর কাজের বিলের পরিমাণ নিম্নরূপ:\n\n`;

  inv.items.forEach((item, i) => {
    msg += `${E ? '▸' : '>>'} ${item.name}\n`;
    msg += `   ${E ? '➜' : '>>'} ${toBnNum(safeNum(item.qty))} × ৳${toBnNum(safeNum(item.price))} = *৳${toBnNum(safeNum(item.total))}*\n\n`;
  });

  msg += `━━━━━━━━━━━━━━━━━━\n`;
  if (inv.subtotal && inv.subtotal !== inv.total) {
    msg += `সাবটোটাল: ৳${toBnNum(safeNum(inv.subtotal))}\n`;
    msg += `ডিসকাউন্ট: ৳${toBnNum(safeNum(inv.discount))}\n`;
    msg += `━━━━━━━━━━━━━━━━━━\n`;
  }
  msg += `*মোট টাকার পরিমাণ = ৳${toBnNum(safeNum(inv.total))} টাকা*\n`;
  const msgMergedDue = Math.max(0, safeNum(inv.mergedDueTotal));
  if (msgMergedDue > 0.001) {
    msg += `পূর্বের বাকি যোগ হয়েছে: ৳${toBnNum(msgMergedDue)}\n`;
    msg += `*মোট পরিশোধযোগ্য: ৳${toBnNum(invoicePayableTotal(inv))}*\n`;
  }
  msg += `━━━━━━━━━━━━━━━━━━\n`;

  // বাকি (Due) বিক্রয় হলে মেসেজেই স্পষ্ট করে মোট বিল ও বাকির পরিমাণ যায়
  const msgDue = invoiceDueAmount(inv);
  if (msgDue > 0.001) {
    msg += `${E ? '📌' : '>>'} এই বিলটি *বাকি (বাকিতে বিক্রয়)* হিসেবে রেকর্ড করা হয়েছে।\n`;
    msg += `মোট বিলের পরিমাণ: ৳${toBnNum(invoicePayableTotal(inv))}\n`;
    msg += `*বাকি রয়েছে: ৳${toBnNum(msgDue)}*\n`;
    msg += `অনুগ্রহ করে বাকি টাকাটি পরিশোধ করে আমাদের সহযোগিতা করবেন।\n`;
  }

  msg += `\n`;

  msg += `╔════════════════════╗\n`;
  msg += `    আমাদের সাথে যুক্ত থাকতে পারেন:\n`;
  msg += `╚════════════════════╝\n`;
  msg += `${E ? '➜' : '>>'}${BUSINESS.social.youtube.url}\n`;
  msg += `${E ? '➜' : '>>'}${BUSINESS.social.facebook.url}\n`;
  msg += `${E ? '➜' : '>>'}${BUSINESS.social.tiktok.url}\n`;
  msg += `${E ? '➜' : '>>'}${BUSINESS.social.instagram.url}\n\n`;

  msg += `${E ? '➜' : '>>'} আমাদের সেবা সম্পর্কে জানাতে: ${BUSINESS.review}\n\n`;

  msg += `━━━━━━━━━━━━━━━━━━\n`;
  msg += `*${biz.name}* - ${biz.tagline}`;

  return msg;
}

function resendWhatsApp() {
  if (!currentInvoiceId) return;
  const inv = invoices.find(i => String(i.id) === String(currentInvoiceId));
  if (!inv) return;
  try {
    sendWhatsAppMessage(inv);
  } catch (err) {
    console.error('resendWhatsApp error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

function resetForm() {
  editingInvoiceId = null;
  mergedDueState = null;
  updateMergedDueBanner();
  document.getElementById('customerName').value = 'ABC Computer (Walk-in)';
  document.getElementById('customerPhone').value = '01877987587';
  document.getElementById('itemsContainer').innerHTML = '';
  document.getElementById('discountAmount').value = '0';
  document.getElementById('discountType').value = 'amount';
  const cashRadio = document.querySelector('input[name="invoicePaymentType"][value="cash"]');
  if (cashRadio) cashRadio.checked = true;
  hideCustomerSuggestions();
  updateCustomerProfitBadge();
  addItem();
  calculateTotal();
  updateCurrentInvoiceNo();
}

function generatePrintHTML(inv) {
  const isSmallBill = inv.items.length <= 4;
  const biz = getBusinessInfo();

  let itemsHtml = inv.items.map((item, i) => `
<tr>
  <td class="text-center">${toBnNum(i + 1)}</td>
  <td>${escapeHtml(item.name)}</td>
  <td class="text-center">${toBnNum(safeNum(item.qty))}</td>
  <td class="text-right">৳${toBnNum(safeNum(item.price))}</td>
  <td class="text-right">৳${toBnNum(safeNum(item.total))}</td>
</tr>
  `).join('');

  let totalsHtml = '';
  if (inv.subtotal && inv.subtotal !== inv.total) {
    totalsHtml += `<div class="line"><span>সাবটোটাল:</span><span>৳${toBnNum(safeNum(inv.subtotal))}</span></div>`;
    totalsHtml += `<div class="line discount"><span>ডিসকাউন্ট:</span><span>-৳${toBnNum(safeNum(inv.discount))}</span></div>`;
  }
  if (safeNum(inv.mergedDueTotal) > 0.001) {
    totalsHtml += `<div class="line"><span>মূল বিল:</span><span>৳${toBnNum(safeNum(inv.total))}</span></div>`;
    totalsHtml += `<div class="line"><span>পূর্বের বাকি:</span><span>৳${toBnNum(safeNum(inv.mergedDueTotal))}</span></div>`;
  }

  const logoHtml = biz.logo ? `
<div class="print-logo-wrap">
  <img src="${biz.logo}" alt="Logo" class="print-logo-img">
</div>
  ` : '';

  return `
<div class="print-header">
  ${logoHtml}
  <div class="biz-name">${biz.logo ? '' : em('🖥️', '>>')} ${escapeHtml(biz.name)}</div>
  <div class="biz-tag">${escapeHtml(biz.tagline)}</div>
  <div class="biz-addr">${em('📍', '>>')} ${escapeHtml(biz.address)}</div>
  <div class="biz-addr">${em('📞', '>>')} ${escapeHtml(biz.phone)} ${biz.website ? `| ${em('🌐', '>>')} ${escapeHtml(biz.website)}` : ''}</div>
  ${biz.services ? `<div class="biz-services">✦ ${escapeHtml(biz.services)} ✦</div>` : ''}
</div>

<div class="print-inv-no">ইনভয়েস নং: ${inv.invoiceNo || 'N/A'}</div>

<div class="print-meta">
  <div><span>তারিখ:</span> ${formatDate(inv.date)}</div>
  <div><span>সময়:</span> ${formatTime(inv.date)}</div>
</div>
<div class="print-meta" style="margin-top:-4px;">
  <div><span>কাস্টমার:</span> ${inv.customer}</div>
  ${inv.phone ? `<div><span>ফোন:</span> ${inv.phone}</div>` : ''}
</div>

<table class="print-table">
  <thead>
    <tr>
      <th style="width:8%;">#</th>
      <th style="width:42%;">বিবরণ</th>
      <th style="width:12%;" class="text-center">পরিমাণ</th>
      <th style="width:18%;" class="text-right">দাম</th>
      <th style="width:20%;" class="text-right">মোট</th>
    </tr>
  </thead>
  <tbody>
    ${itemsHtml}
  </tbody>
</table>

<div class="print-totals">
  ${totalsHtml}
  <div class="final-total">সর্বমোট: ৳${toBnNum(invoicePayableTotal(inv))}</div>
</div>

<div class="print-footer">
  <div class="thanks">${em('🙏', '>>')} আমাদের সেবার জন্য ধন্যবাদ!</div>

  <div class="print-footer-content ${isSmallBill ? 'small-bill' : 'large-bill'}">
    <div class="print-social-text">
      <div style="font-weight:700;margin-bottom:4px;">${em('📲', '>>')} আমাদের সাথে যুক্ত থাকুন:</div>
      <div class="print-social-row">
        <span>${em('▶️', '>>')} / ${BUSINESS.social.youtube.handle}</span>
        <span>${em('📘', '>>')} / ${BUSINESS.social.facebook.handle}</span>
        <span>${em('🎵', '>>')} / ${BUSINESS.social.tiktok.handle}</span>
        <span>${em('📸', '>>')} / ${BUSINESS.social.instagram.handle}</span>
      </div>
      <div class="review-line">${em('⭐', '>>')} স্ক্যান করে রিভিউ দিন</div>
    </div>

    <img src="QR.PNG" class="print-qr-img ${isSmallBill ? 'large' : ''}" alt="QR Code">
  </div>

  <div class="print-computer-gen">এটি একটি কম্পিউটার জেনারেটেড ইনভয়েস</div>
</div>
  `;
}

function runPrint(buildHtml, inv, callerName) {
  try {
    showToast('প্রিন্ট প্রস্তুত হচ্ছে...', 'loading');
    const printArea = document.getElementById('printArea');
    if (!printArea) {
      console.error(callerName + ': #printArea element not found');
      return showToast('প্রিন্ট এরিয়া পাওয়া যায়নি', 'error');
    }
    printArea.innerHTML = buildHtml(inv);
    const hideToast = () => {
      const t = document.getElementById('toast');
      if (toastTimeoutId) clearTimeout(toastTimeoutId);
      toastTimeoutId = null;
      if (t) t.className = 'toast';
    };
    let printed = false;
    const startPrint = () => {
      if (printed) return;
      printed = true;
      try { window.print(); } catch (err) { console.error(callerName + ': window.print() failed', err); }
      finally { hideToast(); }
    };
    const qrImage = printArea.querySelector('.print-qr-img');
    const logoImage = printArea.querySelector('.print-logo-img');
    const pendingImgs = [qrImage, logoImage].filter(img => img && !img.complete);
    if (pendingImgs.length > 0) {
      let done = 0;
      const onDone = () => {
        done++;
        if (done >= pendingImgs.length) startPrint();
      };
      pendingImgs.forEach(img => {
        img.addEventListener('load', onDone, { once: true });
        img.addEventListener('error', onDone, { once: true });
      });
      setTimeout(startPrint, 2500);
    } else {
      setTimeout(startPrint, 100);
    }
  } catch (err) {
    console.error(callerName + ' error:', err);
    showToast('প্রিন্ট করা যায়নি', 'error');
  }
}

function printInvoice(id) {
  const inv = invoices.find(i => String(i.id) === String(id));
  if (!inv) return showToast('ইনভয়েস খুঁজে পাওয়া যায়নি', 'error');
  runPrint(i => generatePrintHTML(i), inv, 'printInvoice');
}

function printCurrent() {
  const name = document.getElementById('customerName').value.trim();
  const phone = document.getElementById('customerPhone').value.trim();
  const items = getItems();
  if (!name || items.length === 0) return showToast('প্রথমে বিল তৈরি করুন', 'error');

  const { subtotal, discount, total } = calculateTotal();
  const editing = editingInvoiceId ? invoices.find(i => i.id === editingInvoiceId) : null;
  const inv = {
    invoiceNo: editing && editing.invoiceNo ? editing.invoiceNo : generateInvoiceNo(nextInvoiceNumber),
    customer: name, phone, items, subtotal, discount, total,
    date: editing && editing.date ? editing.date : new Date().toISOString()
  };

  runPrint(i => generatePrintHTML(i), inv, 'printCurrent');
}

function renderInvoices() {
  updateCustomerProfitBadge();
  renderDueList();
  renderCustomerList();
  const list = document.getElementById('invoiceList');
  const monthFilterEl = document.getElementById('monthFilter');
  const searchFilterEl = document.getElementById('searchFilter');
  const monthFilter = monthFilterEl ? monthFilterEl.value : '';
  const search = (searchFilterEl ? searchFilterEl.value : '').toLowerCase();

  let filtered = invoices.filter(inv => {
    if (monthFilter) {
      const d = new Date(inv.date);
      const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      if (ym !== monthFilter) return false;
    }
    if (search) {
      const invNo = (inv.invoiceNo || '').toLowerCase();
      const customer = (inv.customer || '').toLowerCase();
      const phone = (inv.phone || '');
      if (!customer.includes(search) && !phone.includes(search) && !invNo.includes(search)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML = '<div class="empty"><div class="icon">📭</div><div>কোনো ইনভয়েস নেই</div></div>';
    return;
  }

  list.innerHTML = filtered.map(inv => `
<div class="invoice-item" onclick="viewInvoice(${inv.id})">
  <div class="top">
    <div>
      <div class="inv-no">${inv.invoiceNo || 'N/A'}</div>
      <div class="customer" style="margin-top:4px;">👤 ${inv.customer}</div>
    </div>
    <div class="amount">${formatMoney(inv.total)}</div>
  </div>
  <div class="meta">${formatDate(inv.date)} ${inv.phone ? '• 📱 ' + inv.phone : ''}</div>
  <div class="actions" onclick="event.stopPropagation()">
    <button style="background:#25d366;color:white;" onclick="quickResend(${inv.id})">📱 WhatsApp</button>
    <button style="background:#f59e0b;color:white;" onclick="editInvoice(${inv.id})">✏️ এডিট</button>
    <button style="background:#3b82f6;color:white;" onclick="printInvoice(${inv.id})">🖨️ প্রিন্ট</button>
    <button style="background:#ef4444;color:white;" onclick="deleteInvoice(${inv.id})">🗑️</button>
  </div>
</div>
  `).join('');

  updateStats();
}

function quickResend(id) {
  currentInvoiceId = id;
  resendWhatsApp();
}

/* ================= বাকির তালিকা (Customer Due List) ================= */

let salesActiveView = 'sales';
let pendingDueSettlement = null; // { ids: [...], customer: '', phone: '' }
let currentDueGroups = [];

// একটা ইনভয়েসে এখন কত টাকা বাকি আছে
function invoiceDueAmount(inv) {
  if (!inv) return 0;
  if (inv.dueAmount !== undefined && inv.dueAmount !== null && inv.dueAmount !== '') {
    return Math.max(0, roundMoney(safeNum(inv.dueAmount)));
  }
  if (inv.paymentStatus === 'due' || inv.paymentType === 'due') {
    return Math.max(0, roundMoney(safeNum(inv.total)));
  }
  return 0;
}

// বাকি থাকা ইনভয়েসগুলো নতুন থেকে পুরোনো ক্রমে
function getDueInvoices() {
  return invoices
    .filter(inv => invoiceDueAmount(inv) > 0.001)
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function switchSalesView(view) {
  salesActiveView = view === 'due' ? 'due' : (view === 'customers' ? 'customers' : 'sales');
  applySalesView();
}

// বিক্রয় ও ইনভয়েস / বাকির তালিকা / কাস্টমার তালিকা — একসাথে একটাই দেখায়
function applySalesView() {
  const views = {
    sales: document.getElementById('salesMainView'),
    due: document.getElementById('salesDueView'),
    customers: document.getElementById('salesCustomersView')
  };
  const salesPanel = document.querySelector('[data-tab-panel="sales"]');
  const activeSalesTab = salesPanel ? !salesPanel.hidden : false;
  Object.keys(views).forEach(key => {
    if (views[key]) views[key].hidden = salesActiveView !== key;
  });
  document.querySelectorAll('[data-sales-view]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.salesView === salesActiveView);
  });
  if (!activeSalesTab) return;
  if (salesActiveView === 'due') renderDueList();
  if (salesActiveView === 'customers') renderCustomerList();
}

// ফোন (ফোন না থাকলে নাম) দিয়ে একই কাস্টমারের সব বাকি একসাথে গ্রুপ করা হয়
function dueCustomerGroupKey(inv) {
  if (!inv) return '';
  const phoneKey = normalizeCustomerPhone(inv.phone);
  if (phoneKey) return 'p:' + phoneKey;
  const nameKey = String(inv.customer === undefined || inv.customer === null ? '' : inv.customer).trim().toLowerCase();
  return nameKey ? 'n:' + nameKey : '';
}

function formatDueDayLabel(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return '';
  const months = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
  return toBnNum(date.getDate()) + ' ' + months[date.getMonth()];
}

// বাকির তালিকার জন্য গ্রুপ: এক কাস্টমার = এক সারি (একাধিক তারিখের বাকি একসাথে)
function getGroupedDueCustomers() {
  const map = new Map();
  getDueInvoices().forEach(inv => {
    const key = dueCustomerGroupKey(inv);
    if (!key) return;
    let group = map.get(key);
    if (!group) {
      group = { key, name: '', phone: '', latestDate: '', invoices: [], totalDue: 0 };
      map.set(key, group);
    }
    const name = String(inv.customer === undefined || inv.customer === null ? '' : inv.customer).trim();
    const phone = String(inv.phone === undefined || inv.phone === null ? '' : inv.phone).trim();
    if (!group.phone && phone) group.phone = normalizeCustomerPhone(phone) || phone;
    if (name && (!group.name || String(inv.date || '') >= String(group.latestDate || ''))) {
      group.name = name;
      group.latestDate = inv.date || '';
    }
    group.invoices.push(inv);
    group.totalDue += invoiceDueAmount(inv);
  });

  return [...map.values()].map(group => {
    // পুরোনো বিল আগে — আংশিক পরিশোধে আগের বাকি আগে মেটে
    group.invoices.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))
      || String(a.id || '').localeCompare(String(b.id || '')));
    const oldest = group.invoices[0] || {};
    const newest = group.invoices[group.invoices.length - 1] || {};
    return {
      ...group,
      totalDue: roundMoney(group.totalDue),
      count: group.invoices.length,
      oldestDate: oldest.date || '',
      newestDate: newest.date || ''
    };
  }).sort((a, b) => String(b.newestDate || '').localeCompare(String(a.newestDate || ''))
    || b.totalDue - a.totalDue
    || String(a.name || '').localeCompare(String(b.name || '')));
}

function renderDueList() {
  const wrap = document.getElementById('dueList');
  if (!wrap) return;
  const groups = getGroupedDueCustomers();
  currentDueGroups = groups;
  const total = roundMoney(groups.reduce((sum, group) => sum + group.totalDue, 0));
  const totalEl = document.getElementById('dueListTotal');
  const countEl = document.getElementById('dueListCount');
  if (totalEl) totalEl.textContent = formatMoney(total);
  if (countEl) countEl.textContent = toBnNum(groups.length) + ' জন';

  if (!groups.length) {
    wrap.innerHTML = '<div class="empty"><div class="icon">✅</div><div>এই মুহূর্তে কোনো বাকি নেই</div></div>';
    return;
  }

  wrap.innerHTML = groups.map((group, index) => {
    const dateRange = group.oldestDate && group.newestDate && formatDate(group.oldestDate) !== formatDate(group.newestDate)
      ? formatDate(group.oldestDate) + ' – ' + formatDate(group.newestDate)
      : formatDate(group.newestDate || group.oldestDate);
    const breakdown = group.invoices
      .map(inv => `${formatDueDayLabel(inv.date)}: ${formatMoney(invoiceDueAmount(inv))}`)
      .join(' + ');
    const detailsHtml = group.invoices.map(inv => {
      const due = invoiceDueAmount(inv);
      const settledReceived = safeNum(inv.settledReceived);
      const settledDiscount = safeNum(inv.settledDiscount);
      const itemNames = (Array.isArray(inv.items) ? inv.items : [])
        .map(item => `${escapeHtml(item.name || '')} × ${toBnNum(safeNum(item.qty))}`).join(', ');
      return `<div class="due-detail-row">
  <div class="due-item-top">
    <div>
      <div class="due-inv">${escapeHtml(inv.invoiceNo || 'N/A')}</div>
      <div class="due-meta">📅 ${formatDate(inv.date)} • ⏰ ${formatTime(inv.date)}</div>
    </div>
    <div class="due-amount" style="font-size:14px;">বাকি ${formatMoney(due)}</div>
  </div>
  ${itemNames ? `<div class="due-meta">🛠️ ${itemNames}</div>` : ''}
  <div class="due-meta">মোট বিল ${formatMoney(invoicePayableTotal(inv))}${settledReceived > 0 ? ' • জমা ' + formatMoney(settledReceived) : ''}${settledDiscount > 0 ? ' • ছাড় ' + formatMoney(settledDiscount) : ''}</div>
  <div style="margin-top:6px;"><button type="button" class="mini-btn pay" onclick="viewInvoice(${safeNum(inv.id)})">🧾 ইনভয়েস দেখুন</button></div>
</div>`;
    }).join('');

    return `
<div class="due-item due-group">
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
    <button type="button" class="due-pay" onclick="openDueSettlementByGroup(${index})">✅ পরিশোধ করুন</button>
    <button type="button" class="due-wa" onclick="sendGroupDueReminder(${index})">📱 WhatsApp রিমাইন্ডার</button>
    <button type="button" class="due-detail-btn" id="dueGroupToggle${index}" onclick="toggleDueGroupDetails(${index})">🔽 বিস্তারিত দেখুন</button>
  </div>
  <div class="due-group-details" id="dueGroupDetails${index}" hidden>
    ${detailsHtml}
  </div>
</div>`;
  }).join('');
}

function toggleDueGroupDetails(index) {
  const details = document.getElementById('dueGroupDetails' + index);
  if (!details) return;
  details.hidden = !details.hidden;
  const btn = document.getElementById('dueGroupToggle' + index);
  if (btn) btn.textContent = details.hidden ? '🔽 বিস্তারিত দেখুন' : '🔼 বিস্তারিত লুকান';
}

function sortDueInvoicesForSettlement(list) {
  return (Array.isArray(list) ? list : []).slice().sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || '')) || String(a.id || '').localeCompare(String(b.id || '')));
}

function pendingDueInvoices() {
  if (!pendingDueSettlement || !Array.isArray(pendingDueSettlement.ids)) return [];
  const ids = new Set(pendingDueSettlement.ids.map(id => String(id)));
  return sortDueInvoicesForSettlement(invoices.filter(inv =>
    inv && ids.has(String(inv.id)) && invoiceDueAmount(inv) > 0.001));
}

function openDueSettlementForInvoices(ids, customerName, customerPhone) {
  const idSet = new Set((Array.isArray(ids) ? ids : []).map(id => String(id)));
  const list = sortDueInvoicesForSettlement(invoices.filter(inv =>
    inv && idSet.has(String(inv.id)) && invoiceDueAmount(inv) > 0.001));
  if (!list.length) return showToast('এই বিলে কোনো বাকি নেই');
  const totalDue = roundMoney(list.reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));
  const name = customerName || (list[list.length - 1].customer || '');
  const phone = customerPhone || (list[list.length - 1].phone || '');
  pendingDueSettlement = {
    ids: list.map(inv => inv.id),
    customer: name,
    phone: phone
  };
  const info = document.getElementById('dueSettleInfo');
  if (info) {
    const breakdown = list.map(inv => `${formatDueDayLabel(inv.date)}: ${formatMoney(invoiceDueAmount(inv))}`).join(' + ');
    info.innerHTML = `<div><strong>${escapeHtml(name || 'কাস্টমার')}</strong>${phone ? ' · 📱 ' + escapeHtml(phone) : ''}</div>
      <div>${list.length > 1
        ? toBnNum(list.length) + 'টি বিল · ' + list.map(inv => escapeHtml(inv.invoiceNo || 'N/A')).join(', ')
        : 'ইনভয়েস ' + escapeHtml(list[0].invoiceNo || 'N/A') + ' · মোট বিল: ' + formatMoney(invoicePayableTotal(list[0]))}</div>
      <div class="due-meta" style="font-weight:700;color:var(--gray-700);">${breakdown} = ${formatMoney(totalDue)}</div>
      <div style="color:#dc2626;font-weight:800;">${list.length > 1 ? 'মোট বাকি' : 'বর্তমান বাকি'}: ${formatMoney(totalDue)}</div>`;
  }
  const receivedEl = document.getElementById('dueSettleReceived');
  const discountEl = document.getElementById('dueSettleDiscount');
  if (receivedEl) receivedEl.value = String(totalDue);
  if (discountEl) discountEl.value = '0';
  updateDueSettlePreview();
  const modal = document.getElementById('dueSettleModal');
  if (modal) modal.classList.add('active');
}

function openDueSettlement(id) {
  const inv = invoices.find(i => String(i.id) === String(id));
  if (!inv) return showToast('ইনভয়েস পাওয়া যায়নি', 'error');
  if (invoiceDueAmount(inv) <= 0.001) return showToast('এই ইনভয়েসে কোনো বাকি নেই');
  openDueSettlementForInvoices([inv.id], inv.customer || '', inv.phone || '');
}

function openDueSettlementByGroup(index) {
  const group = currentDueGroups[index];
  if (!group) return showToast('বাকির হিসাব পাওয়া যায়নি', 'error');
  openDueSettlementForInvoices(group.invoices.map(inv => inv.id), group.name, group.phone);
}

function closeDueSettlementModal() {
  const modal = document.getElementById('dueSettleModal');
  if (modal) modal.classList.remove('active');
  pendingDueSettlement = null;
}

function readDueSettleInputs() {
  const receivedEl = document.getElementById('dueSettleReceived');
  const discountEl = document.getElementById('dueSettleDiscount');
  const received = Math.max(0, roundMoney(safeNum(receivedEl ? receivedEl.value : 0)));
  const discount = Math.max(0, roundMoney(safeNum(discountEl ? discountEl.value : 0)));
  return { received, discount };
}

function updateDueSettlePreview() {
  const el = document.getElementById('dueSettlePreview');
  const list = pendingDueInvoices();
  if (!list.length || !el) return;
  const due = roundMoney(list.reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));
  const { received, discount } = readDueSettleInputs();
  const remaining = Math.max(0, roundMoney(due - received - discount));
  el.innerHTML = `মোট বাকি: <strong>${formatMoney(due)}</strong> · প্রাপ্ত: <strong>${formatMoney(received)}</strong> · ডিসকাউন্ট: <strong>${formatMoney(discount)}</strong> · বাকি থাকবে: <strong>${formatMoney(remaining)}</strong>`
    + (remaining <= 0.001 && (received + discount) > 0
      ? ' · <span style="color:#16a34a;font-weight:800;">' + (list.length > 1 ? 'সব বিল সম্পূর্ণ পরিশোধ হবে' : 'সম্পূর্ণ পরিশোধ হবে') + '</span>'
      : (received + discount) > due + 0.001 ? ' · <span style="color:#dc2626;font-weight:800;">বাকির চেয়ে বেশি</span>' : '');
}

function confirmDueSettlement() {
  const list = pendingDueInvoices();
  if (!list.length) {
    closeDueSettlementModal();
    return showToast('পরিশোধের জন্য কোনো বাকি পাওয়া যায়নি', 'error');
  }
  const totalDue = roundMoney(list.reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));
  const { received, discount } = readDueSettleInputs();
  if (received + discount <= 0) return showToast('প্রাপ্ত টাকা অথবা ডিসকাউন্টের পরিমাণ দিন', 'error');
  if (received + discount - totalDue > 0.001) {
    return showToast('প্রাপ্ত টাকা + ডিসকাউন্ট বর্তমান বাকি ' + formatMoney(totalDue) + ' এর চেয়ে বেশি হতে পারবে না', 'error');
  }

  const applied = roundMoney(received + discount);
  const now = new Date().toISOString();
  let remainingApplied = applied;
  let remainingDiscount = discount;
  const touched = [];
  const receipts = [];

  // পুরোনো বিল আগে (FIFO): প্রতিটি বিলের যতটা বাকি মেটে, ঠিক ততটাই তার বিপরীতে রেকর্ড হয়
  list.forEach((inv, index) => {
    if (remainingApplied <= 0.001) return;
    const invDue = invoiceDueAmount(inv);
    if (invDue <= 0.001) return;
    const alloc = roundMoney(Math.min(invDue, remainingApplied));
    if (alloc <= 0.001) return;
    const discountPart = roundMoney(Math.min(remainingDiscount, alloc));
    const receivedPart = roundMoney(alloc - discountPart);
    remainingApplied = roundMoney(remainingApplied - alloc);
    remainingDiscount = roundMoney(Math.max(0, remainingDiscount - discountPart));

    inv.settlements = Array.isArray(inv.settlements) ? inv.settlements : [];
    inv.settlements.push({
      id: 'stl-' + Date.now() + '-' + index,
      date: now,
      received: receivedPart,
      discount: discountPart,
      applied: alloc,
      source: list.length > 1 ? 'group_settlement' : 'settlement'
    });
    inv.settledReceived = roundMoney(safeNum(inv.settledReceived) + receivedPart);
    inv.settledDiscount = roundMoney(safeNum(inv.settledDiscount) + discountPart);
    inv.dueAmount = roundMoney(Math.max(0, invDue - alloc));
    inv.paymentStatus = inv.dueAmount > 0.001 ? 'due' : 'paid';
    inv.lastSettlementAt = now;
    touched.push(inv);
    receipts.push(receivedPart);
  });

  if (!touched.length) return showToast('পরিশোধ রেকর্ড করা যায়নি', 'error');
  const cashReceived = roundMoney(receipts.reduce((sum, amount) => sum + amount, 0));
  const remainingTotal = roundMoney(list.reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));

  localStorage.setItem('pos_invoices', JSON.stringify(invoices));
  // শুধু হাতে আসা টাকাই ক্যাশে যোগ হয়; ডিসকাউন্ট ক্যাশে যোগ হয় না
  if (cashReceived > 0 && typeof applyOperationalCashDelta === 'function') {
    applyOperationalCashDelta(cashReceived, 'due_settlement');
  } else if (cashReceived > 0) {
    setExpectedCashBalance(expectedCashBalance + cashReceived);
  }
  if (currentUserId) touched.forEach(inv => saveInvoiceToFirebase(inv));

  const label = touched.length > 1
    ? toBnNum(touched.length) + 'টি বিল'
    : (touched[0].invoiceNo || '');
  closeDueSettlementModal();
  renderInvoices();
  renderSalesMetrics();
  updateStats();
  try { renderFinanceSummary(); } catch (e) { }
  showToast('✓ ' + label + ' — ' + formatMoney(applied) + ' পরিশোধ হয়েছে'
    + (cashReceived > 0 ? ' · ক্যাশে ' + formatMoney(cashReceived) + ' যোগ হয়েছে' : '')
    + (discount > 0 ? ' · ছাড় ' + formatMoney(discount) : '')
    + (remainingTotal > 0.001 ? ' · বাকি ' + formatMoney(remainingTotal) : ' · সম্পূর্ণ পরিশোধ'));
}

function buildDueReminderMessage(inv) {
  const biz = getBusinessInfo();
  const due = invoiceDueAmount(inv);
  const received = safeNum(inv.settledReceived);
  let msg = `আসসালামু আলাইকুম 🧾\n\n`;
  msg += `জনাব/জনাবা *${inv.customer || ''}*,\n`;
  msg += `*${biz.name}*-এ আপনার কাজের বিলের হিসাব নিচে দেওয়া হলো:\n\n`;
  msg += `ইনভয়েস নং: *${inv.invoiceNo || 'N/A'}*\n`;
  msg += `তারিখ: ${formatDate(inv.date)}\n`;
  msg += `মোট বিলের পরিমাণ: ৳${toBnNum(safeNum(inv.total))}\n`;
  if (received > 0) msg += `জমা হয়েছে: ৳${toBnNum(received)}\n`;
  msg += `*বাকি রয়েছে: ৳${toBnNum(due)}*\n\n`;
  msg += `অনুগ্রহ করে বাকি টাকাটি পরিশোধ করে আমাদের সহযোগিতা করবেন।\n`;
  msg += `ধন্যবাদ।\n\n`;
  msg += `━━━━━━━━━━━━━━━━━━\n`;
  msg += `*${biz.name}* - ${biz.tagline}\n`;
  msg += `📞 ${biz.phone}`;
  return msg;
}

function sendDueReminder(id) {
  const inv = invoices.find(i => String(i.id) === String(id));
  if (!inv) return showToast('ইনভয়েস পাওয়া যায়নি', 'error');
  const due = invoiceDueAmount(inv);
  if (due <= 0.001) return showToast('এই ইনভয়েসে কোনো বাকি নেই');
  try {
    openWhatsAppMessage(inv.phone, buildDueReminderMessage(inv));
  } catch (err) {
    console.error('sendDueReminder error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

// একই কাস্টমারের সব বাকি একসাথে একটি মেসেজে (গ্রুপ করা বাকির তালিকার রিমাইন্ডার)
function buildGroupDueReminderMessage(group) {
  const biz = getBusinessInfo();
  const E = EMOJI_OK;
  const list = (group && Array.isArray(group.invoices) ? group.invoices : [])
    .filter(inv => invoiceDueAmount(inv) > 0.001)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const totalDue = roundMoney(list.reduce((sum, inv) => sum + invoiceDueAmount(inv), 0));
  const multi = list.length > 1;
  const name = (group && group.name) || 'কাস্টমার';
  let msg = `আসসালামু আলাইকুম ${E ? '🧾' : ''}\n\n`;
  msg += `জনাব/জনাবা *${name}*,\n`;
  msg += `*${biz.name}*-এ আপনার ${multi ? 'একাধিক বিলের' : 'বিলের'} বাকির হিসাব নিচে দেওয়া হলো:\n\n`;
  msg += `${E ? '📋' : '>>'} বাকির বিবরণ (${toBnNum(list.length)}টি বিল):\n`;
  list.forEach(inv => {
    const due = invoiceDueAmount(inv);
    const invNo = inv.invoiceNo ? ` (${inv.invoiceNo})` : '';
    const dateLabel = formatDate(inv.date);
    msg += `${E ? '▸' : '>>'} ${dateLabel ? dateLabel + ' তারিখের বিল' : 'বিল'}${invNo}: *৳${toBnNum(due)}*\n`;
  });
  msg += `━━━━━━━━━━━━━━━━━━\n`;
  msg += `*মোট বাকি: ৳${toBnNum(totalDue)}*\n\n`;
  msg += `অনুগ্রহ করে মোট বাকি টাকাটি পরিশোধ করে আমাদের সহযোগিতা করবেন।\n`;
  msg += `ধন্যবাদ।\n\n`;
  msg += `━━━━━━━━━━━━━━━━━━\n`;
  msg += `*${biz.name}* - ${biz.tagline}\n`;
  msg += `${E ? '📞' : 'phone:'} ${biz.phone}`;
  return msg;
}

function sendGroupDueReminder(index) {
  const group = currentDueGroups[index];
  if (!group) return showToast('বাকির হিসাব পাওয়া যায়নি', 'error');
  const list = (group.invoices || []).filter(inv => invoiceDueAmount(inv) > 0.001);
  if (!list.length) return showToast('এই কাস্টমারের কোনো বাকি নেই');
  try {
    openWhatsAppMessage(group.phone, buildGroupDueReminderMessage({ ...group, invoices: list }));
  } catch (err) {
    console.error('sendGroupDueReminder error:', err);
    showToast('WhatsApp খোলা যায়নি', 'error');
  }
}

function editInvoice(id) {
  const inv = invoices.find(i => i.id === id);
  if (!inv) return showToast('ইনভয়েস খুঁজে পাওয়া যায়নি', 'error');

  editingInvoiceId = inv.id;
  currentInvoiceId = inv.id;
  mergedDueState = null;
  updateMergedDueBanner();

  document.getElementById('customerName').value = inv.customer || '';
  document.getElementById('customerPhone').value = inv.phone || '';

  const container = document.getElementById('itemsContainer');
  container.innerHTML = '';
  if (Array.isArray(inv.items) && inv.items.length) {
    inv.items.forEach(item => addItem(item.name || '', item.qty || 1, item.price || 0, item.costPrice));
  } else {
    addItem();
  }

  document.getElementById('discountAmount').value = String(inv.discountAmount != null ? inv.discountAmount : 0);
  document.getElementById('discountType').value = inv.discountType === 'percent' ? 'percent' : 'amount';
  calculateTotal();

  document.getElementById('currentInvNo').textContent = inv.invoiceNo || generateInvoiceNo(nextInvoiceNumber);

  closeInvoiceModal();
  updateStats();
  renderInvoices();

  try { document.getElementById('customerName').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { }
  showToast('✏️ ইনভয়েস এডিট মোডে খোলা হয়েছে: ' + (inv.invoiceNo || ''));
}

function viewInvoice(id) {
  const inv = invoices.find(i => i.id === id);
  if (!inv) return;
  const financials = normalizeInvoiceFinancials(inv);
  currentInvoiceId = id;
  const biz = getBusinessInfo();
  const detail = document.getElementById('invoiceDetail');
  detail.innerHTML = `
<div style="background:linear-gradient(135deg,var(--dark),var(--dark-2));color:white;padding:12px 16px;border-radius:10px;margin-bottom:12px;text-align:center;">
  <div style="font-size:11px;opacity:0.8;">ইনভয়েস নম্বর</div>
  <div style="font-size:22px;font-weight:700;color:var(--primary);letter-spacing:1px;">${inv.invoiceNo || 'N/A'}</div>
</div>
<div style="background:var(--gray-50);padding:15px;border-radius:10px;">
  ${biz.logo ? `
    <div style="text-align:center;margin-bottom:8px;">
      <img src="${biz.logo}" alt="Logo" style="max-height:45px;max-width:140px;object-fit:contain;display:inline-block;">
    </div>
  ` : ''}
  <div style="text-align:center;font-weight:700;color:var(--dark);font-size:16px;">${escapeHtml(biz.name)}</div>
  <div style="text-align:center;font-size:11px;color:var(--gray-500);margin-bottom:10px;">${escapeHtml(biz.address)} • ${escapeHtml(biz.phone)}</div>
  <h3 style="color:var(--dark);margin-top:10px;">👤 ${escapeHtml(inv.customer)}</h3>
  ${inv.phone ? `<p style="color:var(--gray-500);font-size:13px;">📱 ${inv.phone}</p>` : ''}
  <p style="color:#94a3b8;font-size:12px;margin:5px 0;">📅 ${formatDate(inv.date)} • ⏰ ${formatTime(inv.date)}</p>
  <hr style="margin:10px 0;border:none;border-top:1px dashed #cbd5e1;">
  ${financials.items.map(i => `
    <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--gray-100);">
      <span>${i.name} × ${toBnNum(safeNum(i.qty))}</span>
      <span style="font-weight:700;">${formatMoney(i.total)}</span>
    </div>
  `).join('')}
  <div style="display:flex;justify-content:space-between;padding:5px 0;color:var(--gray-500);">
    <span>সাবটোটাল</span>
    <span>${formatMoney(financials.subtotal)}</span>
  </div>
  ${safeNum(financials.discount) > 0 ? `
    <div style="display:flex;justify-content:space-between;padding:5px 0;color:var(--danger);">
      <span>ডিসকাউন্ট</span>
      <span>-${formatMoney(financials.discount)}</span>
    </div>
  ` : ''}
  <div style="display:flex;justify-content:space-between;padding:10px 0;margin-top:8px;border-top:2px solid var(--primary);font-size:18px;font-weight:700;color:var(--success);">
    <span>সর্বমোট</span>
    <span>${formatMoney(financials.total)}</span>
  </div>
  ${safeNum(inv.mergedDueTotal) > 0.001 ? `
  <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;font-weight:700;color:var(--gray-600,#475569);">
    <span>➕ পূর্বের বাকি যোগ হয়েছে</span>
    <span>${formatMoney(safeNum(inv.mergedDueTotal))}</span>
  </div>
  <div style="display:flex;justify-content:space-between;padding:8px 0;font-size:16px;font-weight:800;color:var(--dark);">
    <span>মোট পরিশোধযোগ্য</span>
    <span>${formatMoney(invoicePayableTotal(inv))}</span>
  </div>` : ''}
  ${invoiceDueAmount(inv) > 0.001 ? `
  <div style="display:flex;justify-content:space-between;padding:6px 0;font-size:13px;font-weight:800;color:#dc2626;">
    <span>বাকি আছে</span>
    <span>${formatMoney(invoiceDueAmount(inv))}</span>
  </div>` : ''}
  <div style="margin-top:12px;padding:12px;background:#ecfdf5;border-radius:10px;">
    <div style="display:flex;justify-content:space-between;font-weight:700;color:var(--dark);">
        <span>মোট কস্ট</span>
        <span>${formatMoney(financials.costTotal)}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-weight:700;color:${financials.netProfit >= 0 ? 'var(--success)' : 'var(--danger)'};margin-top:6px;">
      <span>লাভ</span>
      <span>${formatMoney(financials.netProfit)}</span>
    </div>
  </div>
</div>
  `;
  document.getElementById('invoiceModal').classList.add('active');
}

function closeInvoiceModal() {
  document.getElementById('invoiceModal').classList.remove('active');
}

async function deleteInvoice(id) {
  if (!confirm('এই ইনভয়েসটি মুছে ফেলবেন?')) return;

  try {
    const removedInvoice = invoices.find(i => i.id === id);
    invoices = invoices.filter(i => i.id !== id);
    localStorage.setItem('pos_invoices', JSON.stringify(invoices));
    updateStats();
    renderInvoices();
    renderSalesMetrics();
    if (removedInvoice && removedInvoice.cashBalanceApplied === true) {
      applyOperationalCashDelta(-invoicePayableTotal(removedInvoice), 'sale_delete');
    }
    // এই বিলে যোগ করা আগের বাকি ফেরত বাকি হিসেবে ফিরে আসে (টাকা দ্বিগুণ/হারায় না)
    restoreMergedDueForDeletedInvoice(removedInvoice);

    if (currentUserId) {
      showToast('✓ ইনভয়েস লোকালি মুছে ফেলা হয়েছে — ক্লাউডে সিঙ্ক হচ্ছে');
      deleteInvoiceFromFirebase(id);
    } else {
      showToast('✓ ইনভয়েস মুছে ফেলা হয়েছে');
    }
  } catch (error) {
    console.error('Invoice delete error:', error);
    showToast('ইনভয়েস মুছে ফেলা যায়নি: ' + (error.message || error), 'error');
  }
}

function openSettings() {
  if (currentAccess.role === 'Partner/Staff') {
    return showToast('পার্টনার অ্যাকাউন্ট থেকে ব্যবসার সেটিংস খোলা যাবে না।', 'error');
  }
  populateSettingsFormFromCurrent();
  document.getElementById('settingsModal').classList.add('active');
}

function capturePresetPriceDraft() {
  settings.costPrices = settings.costPrices || {};
  settings.sellingPrices = settings.sellingPrices || {};
  document.querySelectorAll('.preset-cost-input, .preset-selling-input').forEach(input => {
    const name = input.dataset.itemName;
    const prices = input.classList.contains('preset-cost-input') ? settings.costPrices : settings.sellingPrices;
    if (input.value === '') { delete prices[name]; } else { prices[name] = input.value; }
  });
}

function renderPresetPriceFields() {
  const container = document.getElementById('presetPriceFields');
  const presets = [...new Set((document.getElementById('presetItems').value || '')
    .split('\n').map(item => item.trim()).filter(Boolean))];
  container.innerHTML = '';

  if (!presets.length) {
    container.textContent = 'আগে প্রি-সেট আইটেম যোগ করুন।';
    return;
  }

  presets.forEach(name => {
    const row = document.createElement('div');
    row.className = 'preset-price-row';
    const title = document.createElement('span');
    title.textContent = name;
    const costInput = document.createElement('input');
    costInput.type = 'number';
    costInput.min = '0';
    costInput.step = '0.01';
    costInput.placeholder = 'কস্ট';
    costInput.className = 'preset-cost-input';
    costInput.dataset.itemName = name;
    if (Object.prototype.hasOwnProperty.call(settings.costPrices || {}, name)) {
      costInput.value = settings.costPrices[name];
    }
    const sellingInput = document.createElement('input');
    sellingInput.type = 'number';
    sellingInput.min = '0';
    sellingInput.step = '0.01';
    sellingInput.placeholder = 'বিক্রয়';
    sellingInput.className = 'preset-selling-input';
    sellingInput.dataset.itemName = name;
    if (Object.prototype.hasOwnProperty.call(settings.sellingPrices || {}, name)) {
      sellingInput.value = settings.sellingPrices[name];
    }
    row.append(title, costInput, sellingInput);
    container.appendChild(row);
  });
}

function closeSettings() {
  document.getElementById('settingsModal').classList.remove('active');
}

async function saveSettings() {
  const costPrices = {};
  const sellingPrices = {};
  let invalidPrice = false;
  document.querySelectorAll('.preset-cost-input, .preset-selling-input').forEach(input => {
    if (input.value === '') return;
    const price = Number(input.value);
    if (!Number.isFinite(price) || price < 0) {
      invalidPrice = true;
      return;
    }
    if (input.classList.contains('preset-cost-input')) costPrices[input.dataset.itemName] = price;
    else sellingPrices[input.dataset.itemName] = price;
  });
  if (invalidPrice) {
    return showToast('কস্ট ও বিক্রয়মূল্য শূন্য বা তার বেশি সংখ্যা হতে হবে', 'error');
  }

  const bName = (document.getElementById('settingBizName')?.value || '').trim();
  const bTag = (document.getElementById('settingBizTagline')?.value || '').trim();
  const bPhone = (document.getElementById('settingBizPhone')?.value || '').trim();
  const bAddr = (document.getElementById('settingBizAddress')?.value || '').trim();
  const bWeb = (document.getElementById('settingBizWebsite')?.value || '').trim();
  const bLogo = currentLogoDataUrl || (document.getElementById('settingBizLogoUrl')?.value || '').trim();

  settings.businessName = bName;
  settings.businessTagline = bTag;
  settings.businessPhone = bPhone;
  settings.businessAddress = bAddr;
  settings.businessWebsite = bWeb;
  settings.businessLogo = bLogo;

  settings.presetItems = document.getElementById('presetItems').value;
  settings.expenseCategories = document.getElementById('expenseCategories').value;
  settings.costPrices = costPrices;
  settings.sellingPrices = sellingPrices;
  localStorage.setItem('pos_settings', JSON.stringify(settings));
  applyBusinessBranding();
  populateExpenseCategoryOptions();
  closeSettings();
  document.getElementById('itemsContainer').innerHTML = '';
  addItem();

  if (currentUserId) {
    showToast('✓ সেটিংস লোকালি সেভ হয়েছে — Firebase ক্লাউডে সিঙ্ক হচ্ছে');
    saveSettingsToFirebase();
  } else {
    showToast('✓ সেটিংস লোকাল স্টোরেজে সেভ হয়েছে');
  }
}

function exportData() {
  const data = { business: BUSINESS, invoices, settings, exportDate: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `abc-computer-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  showToast('✓ ব্যাকআপ ডাউনলোড হয়েছে');
}
