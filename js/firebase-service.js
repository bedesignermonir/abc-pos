/**
 * ABC POS - Firebase Multi-Tenant Architecture & Real-Time Sync
 * Module: js/firebase-service.js
 */

const firebaseConfig = {
  apiKey: 'AIzaSyCyqeeiDFEfhQLB4VrGra-UKVXORbnHyGA',
  authDomain: 'abc-pos-webapp.firebaseapp.com',
  projectId: 'abc-pos-webapp',
  storageBucket: 'abc-pos-webapp.firebasestorage.app',
  messagingSenderId: '316988028882',
  appId: '1:316988028882:web:319f8a418a5bf1fea8fa0b',
  measurementId: 'G-6TBPGJM44V'
};

const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);

let analytics = null;

const analyticsReady = firebase.analytics.isSupported()
  .then(supported => {
    if (!supported) return null;
    analytics = firebase.analytics(app);
    window.firebaseServices.analytics = analytics;
    return analytics;
  })
  .catch(error => {
    console.warn('Firebase Analytics is unavailable in this browser:', error);
    return null;
  });

const auth = firebase.auth(app);

const db = firebase.firestore(app);

const firestorePersistenceReady = db.enablePersistence({ synchronizeTabs: true })
  .then(() => { console.info('Firestore multi-tab offline persistence enabled.'); return true; })
  .catch(error => {
    if (error.code === 'failed-precondition') {
      console.warn('Firestore persistence is disabled because another tab already owns the cache; using in-memory cache.');
    } else if (error.code === 'unimplemented') {
      console.warn('Firestore persistence is unsupported in this browser; using in-memory cache.');
    } else {
      console.warn('Firestore persistence could not be enabled; using in-memory cache:', error);
    }
    return false;
  });

let _permAlertShownAt = 0;

let _tenantRecoveryUid = null;

let _tenantRecoveryAttempts = 0;

let _tenantRecoveryInFlight = false;

let _tenantRecoveryTimer = null;

let _tenantRecoveryNoticeShown = false;

let _tenantRecoverySlowTimer = null;

const MAX_TENANT_RECOVERY_ATTEMPTS = 2;

const TENANT_RECOVERY_SLOW_DELAY = 60000;

function getUserRef(uid = currentUserId) {
  if (!uid) throw new Error('ব্যবহারকারী লগইন করেননি');
  return db.collection('users').doc(uid);
}

function getSalesRef(uid = currentUserId) { return getUserRef(uid).collection('sales'); }

function getExpensesRef(uid = currentUserId) { return getUserRef(uid).collection('expenses'); }

function getCreditorsRef(uid = currentUserId) { return getUserRef(uid).collection('creditors'); }

function getCashRegisterRef(uid = currentUserId) { return getUserRef(uid).collection('cash_register'); }

function getSettingsRef(uid = currentUserId) { return getUserRef(uid).collection('settings').doc('doc'); }

function getPresetsRef(uid = currentUserId) { return getUserRef(uid).collection('settings').doc('presets'); }

function getBusinessRef() { return db.collection('businesses').doc(BUSINESS_TENANT_ID); }

function getMembersRef() { return getBusinessRef().collection('members'); }

function getPartnerSalesRef() { return getBusinessRef().collection('partner_sales'); }

function getPartnerExpensesRef() { return getBusinessRef().collection('partner_expenses'); }

function setSyncStatus(state, message) {
  const status = document.getElementById('syncStatus');
  const button = document.getElementById('syncNowButton');
  if (status) { status.dataset.state = state; status.textContent = message; }
  if (button) {
    button.disabled = state === 'syncing';
    button.textContent = state === 'synced' ? '✓ সব সিঙ্ক হয়েছে · আবার সিঙ্ক করুন' : '🔄 এখনই সিঙ্ক করুন';
  }
}

function isFirestoreOfflineError(error) {
  const message = String(error && error.message || '');
  return !navigator.onLine
    || ['unavailable', 'network-request-failed', 'deadline-exceeded'].includes(error && error.code)
    || /client is offline|network unavailable|network error/i.test(message);
}

function showFirestoreOperationError(error, fallbackMessage) {
  if (isFirestoreOfflineError(error)) {
    setSyncStatus('offline', 'ইন্টারনেট নেই · ডেটা লোকালি সংরক্ষিত, পরে সিঙ্ক হবে');
    console.warn('Firestore operation is queued for reconnect:', error);
    scheduleFirestoreReconnect();
    return;
  }
  showToast(fallbackMessage + (error && error.message ? ': ' + error.message : ''), 'error');
}

function checkSyncStatus() {
  if (!currentUserId) {
    setSyncStatus('offline', 'লোকাল ডেটা · Google-এ সাইন-ইন করুন');
    return;
  }
  if (!navigator.onLine) {
    setSyncStatus('offline', 'ইন্টারনেট নেই · ডেটা লোকালি সংরক্ষিত');
    return;
  }
  const states = Object.values(firestoreSnapshotStates);
  if (!states.length) {
    setSyncStatus('pending', 'Firebase-এর সঙ্গে সংযোগ হচ্ছে…');
  } else if (states.some(state => state.fromCache)) {
    setSyncStatus('pending', 'লোকাল ডেটা দেখানো হচ্ছে · Firebase-এ সিঙ্ক হচ্ছে');
  } else if (states.some(state => state.hasPendingWrites)) {
    setSyncStatus('pending', 'ডেটা Firebase-এ সিঙ্ক হচ্ছে…');
  } else {
    setSyncStatus('synced', 'Firebase-এর সঙ্গে সিঙ্ক হয়েছে');
  }
}

function forceSyncNow() {
  if (!currentUserId) {
    setSyncStatus('offline', 'সিঙ্ক করতে Google-এ সাইন-ইন করুন');
    openAuthModal();
    return;
  }
  if (!navigator.onLine) {
    setSyncStatus('offline', 'ইন্টারনেট নেই · সংযোগ ফিরে এলে আবার চেষ্টা করুন');
    return;
  }
  setSyncStatus('pending', 'পেন্ডিং ডেটা Firebase-এ সিঙ্ক হচ্ছে…');
  resetTenantPermissionRecovery(currentUserId);
  void db.enableNetwork()
    .then(() => currentAccess.role === 'Partner/Staff'
      ? attachPartnerListeners(currentUserId) : attachFirestoreListeners(currentUserId))
    .catch(error => {
      console.warn('Firebase sync requested; waiting for automatic reconnect:', error);
      setSyncStatus(isFirestoreOfflineError(error) ? 'offline' : 'pending',
        'ডেটা লোকালি সংরক্ষিত · সংযোগ হলে Firebase-এ সিঙ্ক হবে');
    });
}

function isFirestorePermissionError(error) {
  const code = String((error && error.code) || '');
  const message = String((error && error.message) || '');
  return code === 'permission-denied'
    || /missing or insufficient permissions|insufficient permission/i.test(message);
}

function showPermissionDeniedAlert(label) {
  const now = Date.now();
  if (now - _permAlertShownAt < 8000) return; // একসাথে অনেক listener fail করলে একটাই অ্যালার্ট
  _permAlertShownAt = now;
  alert('⛔ ' + (label || 'ডেটা') + ' সংরক্ষণ/পড়া যায়নি: "Missing or insufficient permissions"\n\n'
    + 'স্বয়ংক্রিয় সেশন যাচাইয়ের চেষ্টা শেষ হয়েছে।\n'
    + 'Firebase Console-এ Firestore Rules প্রকাশিত আছে কি না এবং ব্যবসার মালিক/এডমিনের কাছে আপনার সক্রিয় সদস্যপদ আছে কি না নিশ্চিত করুন।');
}

function resetTenantPermissionRecovery(uid) {
  if (_tenantRecoveryTimer) clearTimeout(_tenantRecoveryTimer);
  _tenantRecoveryTimer = null;
  if (_tenantRecoverySlowTimer) clearTimeout(_tenantRecoverySlowTimer);
  _tenantRecoverySlowTimer = null;
  _tenantRecoveryUid = uid || null;
  _tenantRecoveryAttempts = 0;
  _tenantRecoveryInFlight = false;
  _tenantRecoveryNoticeShown = false;
}

function autoReauthenticateTenantMembership() {
  const refreshUser = auth && auth.currentUser;
  if (!refreshUser || !currentUserId) return;
  if (_tenantRecoveryUid !== refreshUser.uid) resetTenantPermissionRecovery(refreshUser.uid);
  if (_tenantRecoveryTimer || _tenantRecoveryInFlight) return;
  if (_tenantRecoveryAttempts >= MAX_TENANT_RECOVERY_ATTEMPTS) {
    setSyncStatus('error', 'অনুমতি সমস্যা · Firestore Rules ও সক্রিয় সদস্যপদ যাচাই করুন');
    if (!_tenantRecoveryNoticeShown) {
      _tenantRecoveryNoticeShown = true;
      showPermissionDeniedAlert('পার্টনার সিঙ্ক');
    }
    // চিরস্থায়ীভাবে আটকে যাবে না — হারিয়ে যাওয়া Listen স্ট্রিম/টোকেন এক মিনিট পর আবার নিজে থেকেই যাচাই হবে
    scheduleTenantSlowRecovery(refreshUser.uid);
    return;
  }

  const attempt = ++_tenantRecoveryAttempts;
  const delay = 1000 * (2 ** (attempt - 1));
  _tenantRecoveryTimer = setTimeout(() => {
    _tenantRecoveryTimer = null;
    void runTenantPermissionRecovery(refreshUser.uid);
  }, delay);
}

async function runTenantPermissionRecovery(uid) {
  if (_tenantRecoveryInFlight || !auth.currentUser || auth.currentUser.uid !== uid || currentUserId !== uid) return;
  _tenantRecoveryInFlight = true;
  try {
    await db.enableNetwork().catch(() => { });
    await auth.currentUser.getIdToken(true);
    const profileSnapshot = await getUserRef(uid).get();
    if (currentUserId !== uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
    const profile = profileSnapshot.exists ? profileSnapshot.data() : {};
    const accountStatus = String(profile.accountStatus || profile.status || '').trim().toLowerCase();
    const roleValue = String(profile.role || '').trim().toLowerCase();
    const approvedRole = roleValue === 'admin'
      ? 'Admin'
      : ['partner', 'partner/staff', 'staff'].includes(roleValue) ? 'Partner/Staff' : null;
    if (accountStatus !== 'approved' || !approvedRole) {
      setSyncStatus('error', 'অ্যাকাউন্ট অনুমোদিত নয় · এডমিনের অনুমোদন প্রয়োজন');
      return;
    }

    currentAccess = {
      ...profile,
      role: approvedRole,
      status: 'approved',
      accountStatus: 'approved'
    };
    applyRoleVisibility();
    firestoreSnapshotStates = {};
    const attachFn = approvedRole === 'Partner/Staff'
      ? attachPartnerListeners : attachFirestoreListeners;
    await attachFn(uid);
    if (approvedRole === 'Admin' && isMasterAdmin(auth.currentUser)) {
      await ensureBusinessWorkspace();
      attachAdminManagementListeners();
    }
  } catch (error) {
    console.warn('[reauth] tenant membership re-check failed:', error && (error.code || error.message));
    setSyncStatus('error', 'অনুমতি সমস্যা · Firestore Rules ও সক্রিয় সদস্যপদ যাচাই করুন');
    if (currentUserId === uid) scheduleTenantSlowRecovery(uid);
  } finally {
    _tenantRecoveryInFlight = false;
  }
}

// ধীর (৬০ সেকেন্ড) ব্যাকগ্রাউন্ড পুনরুদ্ধার — একবারই চলে, অ্যালার্ট স্প্যাম করে না
function scheduleTenantSlowRecovery(uid) {
  if (!uid || _tenantRecoverySlowTimer) return;
  _tenantRecoverySlowTimer = setTimeout(() => {
    _tenantRecoverySlowTimer = null;
    if (!currentUserId || currentUserId !== uid || !navigator.onLine) return;
    _tenantRecoveryAttempts = 0;
    _tenantRecoveryInFlight = false;
    void autoReauthenticateTenantMembership();
  }, TENANT_RECOVERY_SLOW_DELAY);
}

function handleFirestoreSyncError(label, error) {
  if (!currentUserId) return;
  const isOffline = isFirestoreOfflineError(error);
  const isPerm = isFirestorePermissionError(error);
  // নেটওয়ার্ক/অফলাইন ত্রুটি — লোকাল persistেন্স ক্যাশ ডেটা দেখায়; র-লগ স্প্যাম নয়
  if (isOffline) {
    console.warn('[sync-offline] ' + label + ':', error && (error.code || error.message));
    setSyncStatus(navigator.onLine ? 'pending' : 'offline',
      'ইন্টারনেট/সার্ভার সংযোগ বিচ্ছিন্ন · অফলাইন ক্যাশ ডেটা ব্যবহার হচ্ছে');
    scheduleFirestoreReconnect();
    return;
  }
  // পারমিশন এরর — বাংলা অ্যালার্ট ও স্বয়ংক্রিয় টেন্যান্ট রি-অথেনটিকেশন
  if (isPerm) {
    console.warn('[sync-permission] ' + label + ': session refresh + tenant re-check queued');
    setSyncStatus('error', 'অনুমতি সমস্যা · সেশন যাচাই করা হচ্ছে…');
    void autoReauthenticateTenantMembership();
    return;
  }
  console.warn('[sync-error] ' + label + ':', error && (error.code || error.message));
  setSyncStatus('error', 'Firebase ' + label + ' সিঙ্ক হয়নি · আবার চেষ্টা করুন');
}

function handleFirestoreSnapshot(snapshot, label) {
  firestoreSnapshotStates[label] = {
    fromCache: snapshot.metadata.fromCache,
    hasPendingWrites: snapshot.metadata.hasPendingWrites
  };
  checkSyncStatus();
  if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
    firestoreReconnectAttempts = 0;
    if (firestoreReconnectTimer) {
      clearTimeout(firestoreReconnectTimer);
      firestoreReconnectTimer = null;
    }
  }
}

function applyPresetSettingsFromCloud(remote) {
  let changed = false;
  ['presetItems', 'expenseCategories', 'costPrices', 'sellingPrices'].forEach(key => {
    if (remote[key] !== undefined && JSON.stringify(remote[key]) !== JSON.stringify(settings[key])) {
      settings[key] = remote[key];
      changed = true;
    }
  });
  if (!changed) return;

  localStorage.setItem('pos_settings', JSON.stringify(settings));
  if (isMasterAdmin()) {
    trackFirestoreWrite(() => getBusinessRef().set({
      presetItems: settings.presetItems || '',
      costPrices: settings.costPrices || {},
      sellingPrices: settings.sellingPrices || {},
      updatedAt: new Date().toISOString()
    }, { merge: true }), 'পার্টনার প্রি-সেট ক্যাটালগ');
  }
  refreshPresetOptions();
  populateExpenseCategoryOptions();
  const settingsModal = document.getElementById('settingsModal');
  if (settingsModal && settingsModal.classList.contains('active')) {
    populateSettingsFormFromCurrent();
  }
  updateStats();
  renderInvoices();
  renderFinanceSummary();
}

function migrateLegacyPresetSettingsIfNeeded(uid = currentUserId) {
  if (!uid || uid !== currentUserId || presetsSnapshotExists !== false || !legacySettingsSnapshot || !legacySettingsSnapshot.exists || presetMigrationStarted) {
    return;
  }
  const legacy = legacySettingsSnapshot.data();
  const presets = {};
  ['presetItems', 'expenseCategories', 'costPrices', 'sellingPrices'].forEach(key => {
    if (legacy[key] !== undefined) presets[key] = legacy[key];
  });
  if (!Object.keys(presets).length) return;

  presetMigrationStarted = true;
  applyPresetSettingsFromCloud(presets);
  const presetsRef = getPresetsRef(uid);
  trackFirestoreWrite(
    () => presetsRef.set(presets, { merge: true }),
    'প্রি-সেট তালিকা স্থানান্তর'
  );
}

function scheduleFirestoreReconnect() {
  if (!currentUserId || firestoreReconnectTimer) return;
  const delay = Math.min(30000, 1000 * (2 ** Math.min(firestoreReconnectAttempts, 5)));
  firestoreReconnectAttempts += 1;
  firestoreReconnectTimer = setTimeout(() => {
    firestoreReconnectTimer = null;
    void reconnectFirestore();
  }, delay);
}

async function reconnectFirestore() {
  const uid = currentUserId;
  if (!uid) return;
  if (!navigator.onLine) {
    setSyncStatus('offline', 'ইন্টারনেট নেই · ডেটা লোকালি সংরক্ষিত, সংযোগ এলে আবার চেষ্টা হবে');
    return;
  }
  if (firestoreReconnectTimer) {
    clearTimeout(firestoreReconnectTimer);
    firestoreReconnectTimer = null;
  }
  try {
    await db.enableNetwork();
    const attachFn = currentAccess.role === 'Partner/Staff'
      ? attachPartnerListeners : attachFirestoreListeners;
    await attachFn(uid);
  } catch (error) {
    console.error('Firestore reconnect failed:', error);
    setSyncStatus('error', 'Firebase পুনরায় সংযোগ করতে পারেনি · আবার চেষ্টা করা হবে');
    scheduleFirestoreReconnect();
  }
}

async function attachFirestoreListeners(uid) {
  await firestorePersistenceReady;
  if (currentUserId !== uid) return;
  firestoreUnsubscribers.forEach(unsub => { try { unsub(); } catch (e) { } });
  firestoreUnsubscribers = [];
  firestoreSnapshotStates = Object.create(null);
  presetsSnapshotExists = null;
  legacySettingsSnapshot = null;
  presetMigrationStarted = false;
  setSyncStatus(navigator.onLine ? 'pending' : 'offline',
    navigator.onLine ? 'Firebase-এর সঙ্গে সংযোগ হচ্ছে…' : 'ইন্টারনেট নেই · ডেটা লোকালি সংরক্ষিত');

  const unsubSales = getSalesRef(uid).orderBy('date', 'desc').onSnapshot({ includeMetadataChanges: true }, snap => {
    invoices = snap.docs.map(doc => normalizeInvoiceFinancials(doc.data()));
    localStorage.setItem('pos_invoices', JSON.stringify(invoices));
    let maxNum = 0;
    invoices.forEach(inv => {
      const match = String(inv.invoiceNo || '').match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1]);
        if (n > maxNum) maxNum = n;
      }
    });
    nextInvoiceNumber = maxNum > 0 ? maxNum + 1 : 1;
    localStorage.setItem('pos_next_inv_no', nextInvoiceNumber.toString());
    updateStats();
    renderInvoices();
    renderSalesMetrics();
    updateCurrentInvoiceNo();
    if (isMasterAdmin()) renderAdminManagement();
    handleFirestoreSnapshot(snap, 'বিক্রয়');
  }, err => handleFirestoreSyncError('বিক্রয়', err));
  firestoreUnsubscribers.push(unsubSales);

  const unsubExpenses = getExpensesRef(uid).orderBy('date', 'desc').onSnapshot({ includeMetadataChanges: true }, snap => {
    expenses = snap.docs.map(doc => doc.data());
    saveExpenses();
    renderExpenseList();
    renderFinanceSummary();
    if (isMasterAdmin()) renderAdminManagement();
    handleFirestoreSnapshot(snap, 'খরচ');
  }, err => handleFirestoreSyncError('খরচ', err));
  firestoreUnsubscribers.push(unsubExpenses);

  const unsubCreditors = getCreditorsRef(uid).onSnapshot({ includeMetadataChanges: true }, snap => {
    creditors = snap.docs.map(doc => doc.data());
    if (typeof normalizeCreditorBalances === "function") normalizeCreditorBalances();
    saveCreditors();
    renderCreditorList();
    updateNetAssetsCard();
    renderFinanceSummary();
    handleFirestoreSnapshot(snap, 'পাওনাদার');
  }, err => handleFirestoreSyncError('পাওনাদার', err));
  firestoreUnsubscribers.push(unsubCreditors);

  const unsubCash = getCashRegisterRef(uid).orderBy('date', 'desc').limit(30).onSnapshot({ includeMetadataChanges: true }, snap => {
    cashHistoryRecords = snap.docs.map(doc => doc.data());
    renderCashHistory();
    if (cashHistoryRecords.length) {
      // loadRegister নিজেই নোট-কাউন্টসহ রেকর্ড লোকালি সংরক্ষণ করে; পুরোনো স্ন্যাপশট নতুন কাউন্ট মুছে দেয় না
      loadRegister(cashHistoryRecords[0]);
      updateRegisterTotals();
      updateNetAssetsCard();
    }
    handleFirestoreSnapshot(snap, 'ক্যাশ');
  }, err => handleFirestoreSyncError('ক্যাশ', err));
  firestoreUnsubscribers.push(unsubCash);

  const unsubSettings = getSettingsRef(uid).onSnapshot({ includeMetadataChanges: true }, snap => {
    legacySettingsSnapshot = snap;
    if (snap.exists) {
      const remote = snap.data();
      let changed = false;
      ['businessName', 'businessTagline', 'businessPhone', 'businessAddress', 'businessWebsite', 'businessLogo'].forEach(k => {
        if (remote[k] !== undefined && JSON.stringify(remote[k]) !== JSON.stringify(settings[k])) {
          settings[k] = remote[k];
          changed = true;
        }
      });
      if (changed) {
        localStorage.setItem('pos_settings', JSON.stringify(settings));
        refreshPresetOptions();
        applyBusinessBranding();
        updateStats();
        renderInvoices();
        renderFinanceSummary();
      }
    }
    migrateLegacyPresetSettingsIfNeeded(uid);
    handleFirestoreSnapshot(snap, 'সেটিংস');
  }, err => handleFirestoreSyncError('সেটিংস', err));
  firestoreUnsubscribers.push(unsubSettings);

  const unsubPresets = getPresetsRef(uid).onSnapshot({ includeMetadataChanges: true }, snap => {
    if (snap.exists) {
      presetsSnapshotExists = true;
      applyPresetSettingsFromCloud(snap.data());
    } else if (!snap.metadata.fromCache) {
      presetsSnapshotExists = false;
      migrateLegacyPresetSettingsIfNeeded(uid);
    }
    handleFirestoreSnapshot(snap, 'প্রি-সেট');
  }, err => handleFirestoreSyncError('প্রি-সেট', err));
  firestoreUnsubscribers.push(unsubPresets);
}

function stopBusinessListeners() {
  businessUnsubscribers.forEach(unsubscribe => { try { unsubscribe(); } catch (error) { } });
  businessUnsubscribers = [];
}

function stopUserDataListeners() {
  firestoreUnsubscribers.forEach(unsubscribe => { try { unsubscribe(); } catch (error) { } });
  firestoreUnsubscribers = [];
  stopBusinessListeners();
}

async function ensureBusinessWorkspace() {
  const businessRef = getBusinessRef();
  try {
    const snapshot = await businessRef.get();
    if (!snapshot.exists) {
      await businessRef.set({
        name: BUSINESS.name,
        operationalCashBalance: Math.max(0, registerCashTotal()),
        presetItems: settings.presetItems || '',
        costPrices: settings.costPrices || {},
        sellingPrices: settings.sellingPrices || {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    } else {
      await businessRef.set({
        presetItems: settings.presetItems || '',
        costPrices: settings.costPrices || {},
        sellingPrices: settings.sellingPrices || {},
        updatedAt: new Date().toISOString()
      }, { merge: true });
    }
  } catch (error) {
    showFirestoreOperationError(error, 'ব্যবসার সেটেলমেন্ট হিসাব লোড হয়নি');
  }
}

async function getFirestoreSnapshotWithFallback(query, label) {
  if (!navigator.onLine) {
    try {
      return await query.get({ source: 'cache' });
    } catch (error) {
      console.warn('Firestore cache unavailable for ' + label + ':', error);
      if (isFirestoreOfflineError(error)) {
        showFirestoreOperationError(error, label + ' ডেটা লোড হয়নি');
        throw error;
      }
      throw new Error(label + ' এর ক্যাশ ডেটা পাওয়া যায়নি। ইন্টারনেট সংযোগ করে আবার চেষ্টা করুন।');
    }
  }
  try {
    return await query.get();
  } catch (serverError) {
    console.warn('Firestore server fetch failed for ' + label + '; trying cache:', serverError);
    try {
      const cachedSnapshot = await query.get({ source: 'cache' });
      if (currentUserId) {
        setSyncStatus('pending', label + ' · ক্যাশ ডেটা দেখানো হচ্ছে, Firebase-এ পুনরায় চেষ্টা হচ্ছে');
        scheduleFirestoreReconnect();
      }
      return cachedSnapshot;
    } catch (cacheError) {
      console.error('Firestore cache fallback failed for ' + label + ':', cacheError);
      if (isFirestoreOfflineError(cacheError)) {
        showFirestoreOperationError(cacheError, label + ' ডেটা লোড হয়নি');
        throw cacheError;
      }
      throw new Error(label + ' Firebase থেকে বা ক্যাশ থেকে লোড হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
    }
  }
}

async function refreshFromFirebase() {
  if (!currentUserId) {
    showToast('অনুরোধ করতে অনুগ্রহ করে প্রথমে লগইন করুন', 'error');
    openAuthModal();
    return false;
  }
  setSyncStatus(navigator.onLine ? 'pending' : 'offline',
    navigator.onLine ? 'Firebase থেকে ডেটা রিফ্রেশ হচ্ছে…' : 'ক্যাশ ডেটা লোড হচ্ছে…');
  try {
    await firestorePersistenceReady;
    const [salesSnap, credSnap, expSnap, cashSnap, setSnap, presetsSnap] = await Promise.all([
      getFirestoreSnapshotWithFallback(getSalesRef().orderBy('date', 'desc'), 'বিক্রয়'),
      getFirestoreSnapshotWithFallback(getCreditorsRef(), 'পাওনাদার'),
      getFirestoreSnapshotWithFallback(getExpensesRef().orderBy('date', 'desc'), 'খরচ'),
      getFirestoreSnapshotWithFallback(getCashRegisterRef().orderBy('date', 'desc').limit(30), 'ক্যাশ'),
      getFirestoreSnapshotWithFallback(getSettingsRef(), 'সেটিংস'),
      getFirestoreSnapshotWithFallback(getPresetsRef(), 'প্রি-সেট')
    ]);

    invoices = salesSnap.docs.map(doc => normalizeInvoiceFinancials(doc.data()));
    localStorage.setItem('pos_invoices', JSON.stringify(invoices));

    let maxNum = 0;
    invoices.forEach(inv => {
      const match = String(inv.invoiceNo || '').match(/(\d+)$/);
      if (match) {
        const n = parseInt(match[1]);
        if (n > maxNum) maxNum = n;
      }
    });
    nextInvoiceNumber = maxNum > 0 ? maxNum + 1 : 1;
    localStorage.setItem('pos_next_inv_no', nextInvoiceNumber.toString());

    creditors = credSnap.docs.map(doc => doc.data());
    if (typeof normalizeCreditorBalances === "function") normalizeCreditorBalances();
    saveCreditors();

    expenses = expSnap.docs.map(doc => doc.data());
    saveExpenses();

    cashHistoryRecords = cashSnap.docs.map(doc => doc.data());
    renderCashHistory();
    if (cashHistoryRecords.length) {
      // নোটভিত্তিক কাউন্ট অপরিবর্তিত রাখতে loadRegister-ই লোকাল স্টোরেজ লেখে
      loadRegister(cashHistoryRecords[0]);
      updateRegisterTotals();
    }

    if (presetsSnap.exists) {
      applyPresetSettingsFromCloud(presetsSnap.data());
    } else if (setSnap.exists) {
      applyPresetSettingsFromCloud(setSnap.data());
    }
    if (setSnap.exists) {
      const remote = setSnap.data();
      ['businessName', 'businessTagline', 'businessPhone', 'businessAddress', 'businessWebsite', 'businessLogo'].forEach(key => {
        if (remote[key] !== undefined) settings[key] = remote[key];
      });
      localStorage.setItem('pos_settings', JSON.stringify(settings));
      applyBusinessBranding();
    }

    updateStats();
    renderInvoices();
    renderSalesMetrics();
    renderCreditorList();
    renderExpenseList();
    renderFinanceSummary();
    updateCurrentInvoiceNo();
    const usedCache = [salesSnap, credSnap, expSnap, cashSnap, setSnap, presetsSnap].some(snap => snap.metadata.fromCache);
    if (usedCache) {
      setSyncStatus(navigator.onLine ? 'pending' : 'offline', 'ক্যাশ ডেটা দেখানো হচ্ছে · Firebase-এ সিঙ্ক বাকি');
      showToast('ক্যাশ ডেটা দেখানো হয়েছে · সংযোগ ফিরে এলে Firebase-এ সিঙ্ক হবে');
    } else {
      setSyncStatus('synced', 'Firebase-এর সঙ্গে সিঙ্ক হয়েছে');
      showToast('✓ Firebase ক্লাউড থেকে সব ডাটা সফলভাবে রিফ্রেশ হয়েছে');
    }
    return true;
  } catch (error) {
    console.error('Refresh error:', error);
    setSyncStatus(navigator.onLine ? 'error' : 'offline', navigator.onLine
      ? 'Firebase ডেটা রিফ্রেশ হয়নি · আবার চেষ্টা করুন'
      : 'ইন্টারনেট নেই · লোকাল ডেটা অক্ষত আছে');
    if (!isFirestoreOfflineError(error)) {
      showToast('ডেটা রিফ্রেশ হয়নি। লোকাল ডেটা অক্ষত আছে; ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।', 'error');
    }
    return false;
  }
}

async function testFirebaseConnection() {
  if (!currentUserId) {
    showToast('কানেকশন টেস্ট করতে প্রথমে লগইন করুন', 'error');
    openAuthModal();
    return;
  }
  if (!navigator.onLine) {
    setSyncStatus('offline', 'ইন্টারনেট নেই · সংযোগ ফিরে এলে পরীক্ষা করুন');
    showToast('ইন্টারনেট সংযোগ ছাড়া Firebase পরীক্ষা করা যাবে না।', 'error');
    return;
  }
  try {
    await firestorePersistenceReady;
    await db.enableNetwork();
    void attachFirestoreListeners(currentUserId);
    setSyncStatus('pending', 'Firebase সংযোগ পরীক্ষা হচ্ছে · ডেটা লোকালি নিরাপদ আছে');
    showToast('Firebase সংযোগ পরীক্ষা শুরু হয়েছে · স্ট্যাটাস আপডেট হলে দেখা যাবে');
  } catch (error) {
    showFirestoreOperationError(error, 'Firebase পারমিশন ত্রুটি');
  }
}

function trackFirestoreWrite(writeOperation, label) {
  if (!currentUserId) return true;
  setSyncStatus(navigator.onLine ? 'pending' : 'offline',
    navigator.onLine ? 'ডেটা Firebase-এ সিঙ্ক হচ্ছে…' : 'ডেটা লোকালি সেভ · সংযোগ এলে সিঙ্ক হবে');
  const runWrite = (isRetry) => Promise.resolve(firestorePersistenceReady)
    .then(() => writeOperation())
    .then(() => { checkSyncStatus(); })
    .catch(async error => {
      // স্টেল/মেয়াদোত্তীর্ণ আইডি টোকেন হলে একবার রিফ্রেশ করে আবার চেষ্টা — লেখা চিরকাল আটকে থাকে না
      if (isFirestorePermissionError(error) && !isRetry && auth.currentUser) {
        console.warn('Firestore ' + label + ' write permission-denied; refreshing token and retrying once:',
          error && (error.code || error.message));
        try {
          await auth.currentUser.getIdToken(true);
        } catch (tokenError) {
          console.warn('Firestore token refresh before retry failed:', tokenError && (tokenError.code || tokenError.message));
        }
        if (currentUserId) return runWrite(true);
        return;
      }
      console.warn('Firestore ' + label + ' write remains unsynced:', error);
      if (isFirestoreOfflineError(error)) {
        setSyncStatus(navigator.onLine ? 'pending' : 'offline',
          'ডেটা লোকালি সেভ · সংযোগ হলে Firebase-এ সিঙ্ক হবে');
        scheduleFirestoreReconnect();
        return;
      }
      if (isFirestorePermissionError(error)) {
        setSyncStatus('error', 'অনুমতি সমস্যা · সেশন ও সদস্যপদ যাচাই হচ্ছে…');
        void autoReauthenticateTenantMembership();
      }
      showFirestoreOperationError(error, label + ' Firebase-এ সিঙ্ক হয়নি');
    });
  void runWrite(false);
  return true;
}

function saveInvoiceToFirebase(invoice) {
  return trackFirestoreWrite(() => getSalesRef().doc(String(invoice.id)).set(invoice, { merge: true }), 'ইনভয়েস');
}

function deleteInvoiceFromFirebase(id) {
  return trackFirestoreWrite(() => getSalesRef().doc(String(id)).delete(), 'ইনভয়েস মুছে ফেলা');
}

function getAuditLogsRef() { return getBusinessRef().collection('audit_logs'); }

function saveAuditLogToFirebase(log) {
  if (!log || !log.id) return false;
  return trackFirestoreWrite(() => getAuditLogsRef().doc(String(log.id)).set(log), 'অডিট লগ');
}

function savePartnerSaleToFirebase(sale) {
  if (!sale) return false;
  const docId = sale.docId || sale.id;
  if (!docId) return false;
  return trackFirestoreWrite(() => getPartnerSalesRef().doc(String(docId)).set(sale, { merge: true }), 'পার্টনার বিক্রয়');
}

function savePartnerDueCollectionToFirebase(collectionDoc) {
  if (!collectionDoc || !collectionDoc.id) return false;
  return trackFirestoreWrite(() => getBusinessRef().collection('settlements').doc(String(collectionDoc.id)).set(collectionDoc), 'পার্টনার বাকি আদায়');
}

function saveCreditorToFirebase(creditor) {
  return trackFirestoreWrite(() => getCreditorsRef().doc(String(creditor.id)).set(creditor, { merge: true }), 'পাওনাদার');
}

function removeCreditorFromFirebase(id) {
  return trackFirestoreWrite(() => getCreditorsRef().doc(String(id)).delete(), 'পাওনাদার মুছে ফেলা');
}

function saveExpenseToFirebase(expense) {
  return trackFirestoreWrite(() => getExpensesRef().doc(String(expense.id)).set(expense, { merge: true }), 'খরচ');
}

function removeExpenseFromFirebase(id) {
  return trackFirestoreWrite(() => getExpensesRef().doc(String(id)).delete(), 'খরচ মুছে ফেলা');
}

function saveCashRegisterToFirebase(record) {
  return trackFirestoreWrite(() => getCashRegisterRef().doc(String(record.id)).set(record, { merge: true }), 'ক্যাশ রেজিস্টার');
}

function saveSettingsToFirebase() {
  const uid = currentUserId;
  if (!uid) return false;
  const settingsRef = getSettingsRef(uid);
  const presetsRef = getPresetsRef(uid);
  const settingsSaved = trackFirestoreWrite(() => settingsRef.set({
    businessName: settings.businessName || '',
    businessTagline: settings.businessTagline || '',
    businessPhone: settings.businessPhone || '',
    businessAddress: settings.businessAddress || '',
    businessWebsite: settings.businessWebsite || '',
    businessLogo: settings.businessLogo || '',
    updatedAt: new Date().toISOString()
  }, { merge: true }), 'ব্যবসার সেটিংস');
  const presetsSaved = trackFirestoreWrite(() => presetsRef.set({
    presetItems: settings.presetItems || '',
    expenseCategories: settings.expenseCategories || '',
    costPrices: settings.costPrices || {},
    sellingPrices: settings.sellingPrices || {},
    updatedAt: new Date().toISOString()
  }, { merge: true }), 'প্রি-সেট তালিকা');
  const catalogSaved = isMasterAdmin()
    ? trackFirestoreWrite(() => getBusinessRef().set({
      presetItems: settings.presetItems || '',
      costPrices: settings.costPrices || {},
      sellingPrices: settings.sellingPrices || {},
      updatedAt: new Date().toISOString()
    }, { merge: true }), 'পার্টনার প্রি-সেট ক্যাটালগ')
    : true;
  return settingsSaved && presetsSaved && catalogSaved;
}

window.firebaseServices = { app, auth: null, db: null, analytics: null, persistenceReady: null };

window.firebaseServices.analyticsReady = analyticsReady;

try {
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
    .catch(pErr => console.warn('Auth persistence set failed:', pErr));
} catch (pErr) {
  console.warn('Auth persistence unsupported:', pErr);
}

window.firebaseServices.auth = auth;

window.firebaseServices.db = db;

window.firebaseServices.persistenceReady = firestorePersistenceReady;
