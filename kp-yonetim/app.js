import {
  el,
  replaceChildren,
  svgIcon,
  initFormValidationSync,
  setupDialogHandlers,
  calculateRulePrice,
  formatCurrency,
  getPlatformMeta,
  PLATFORM_ORDER
} from './ui/dom.js';
import { renderMenuView, openProductModal, openBulkModal } from './ui/menuView.js';
import { renderPublishView, openPublishConfirmModal } from './ui/publishView.js';
import { renderPlatformsView } from './ui/platformsView.js';
import { renderHistoryView } from './ui/historyView.js';
import { renderSecurityView } from './ui/securityView.js';

const DEFAULT_PLATFORMS = [
  { key: 'yemeksepeti', mode: 'sandbox', pricingRule: { marginPct: 15, rounding: 'none' }, credentials: {} },
  { key: 'trendyol_go', mode: 'sandbox', pricingRule: { marginPct: 15, rounding: '1' }, credentials: {} },
  { key: 'migros_yemek', mode: 'sandbox', pricingRule: { marginPct: 15, rounding: '1' }, credentials: {} }
];

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const state = {
  auth: {
    checking: true,
    authenticated: false,
    user: null,
    persistence: null
  },
  csrfToken: null,
  activeTab: 'menu',
  loading: true,
  error: null,
  categories: [],
  products: [],
  platforms: [...DEFAULT_PLATFORMS],
  images: null,
  diffSummary: { totalChanges: 0, apiReadyCount: 0, portalCount: 0, items: [] },
  exportPayloads: {},
  syncJobs: [],
  revisions: [],
  webhookEvents: [],
  securityStatus: null,
  securityLoading: false,
  securityError: null,
  securityEventFilter: 'all',
  filters: {
    query: '',
    category: 'all',
    status: 'all'
  },
  busyProductIds: {},
  busyPlatformKeys: {},
  testingPlatformKeys: {},
  platformTestResults: {},
  selectedPublishPlatforms: null,
  publishDiffFilter: 'all',
  exportPreviewPlatform: null,
  selectedJobId: null,
  isPublishing: false
};

const domRefs = {
  loginScreen: document.getElementById('login-screen'),
  appShell: document.getElementById('app-shell'),
  authCheckStatus: document.getElementById('auth-check-status'),
  loginErrorBox: document.getElementById('login-error-box'),
  loginForm: document.getElementById('login-form'),
  loginUsername: document.getElementById('login-username'),
  loginPassword: document.getElementById('login-password'),
  loginPasswordToggle: document.getElementById('login-password-toggle'),
  loginSubmitBtn: document.getElementById('login-submit-btn'),
  topbarUserText: document.getElementById('topbar-user-text'),
  topbarStoragePill: document.getElementById('topbar-storage-pill'),
  topbarStorageText: document.getElementById('topbar-storage-text'),
  topbarPill: document.getElementById('topbar-sync-pill'),
  topbarText: document.getElementById('topbar-sync-text'),
  refreshBtn: document.getElementById('btn-refresh-all'),
  logoutBtn: document.getElementById('btn-logout'),
  publishBadge: document.getElementById('tab-publish-badge'),
  globalBanner: document.getElementById('global-banner'),
  toastRegion: document.getElementById('toast-region'),
  announcer: document.getElementById('status-announcer'),
  views: {
    menu: document.getElementById('view-menu'),
    publish: document.getElementById('view-publish'),
    platforms: document.getElementById('view-platforms'),
    history: document.getElementById('view-history'),
    security: document.getElementById('view-security')
  },
  panels: {
    menu: document.getElementById('panel-menu'),
    publish: document.getElementById('panel-publish'),
    platforms: document.getElementById('panel-platforms'),
    history: document.getElementById('panel-history'),
    security: document.getElementById('panel-security')
  },
  tabs: Array.from(document.querySelectorAll('[role="tab"]')),
  productDialog: document.getElementById('product-dialog'),
  productForm: document.getElementById('product-form'),
  productDialogBody: document.getElementById('product-dialog-body'),
  productDialogTitle: document.getElementById('product-dialog-title'),
  productSubmitBtn: document.getElementById('product-submit-btn'),
  bulkDialog: document.getElementById('bulk-dialog'),
  bulkForm: document.getElementById('bulk-form'),
  bulkDialogBody: document.getElementById('bulk-dialog-body'),
  bulkSubmitBtn: document.getElementById('bulk-submit-btn'),
  publishConfirmDialog: document.getElementById('publish-confirm-dialog'),
  publishConfirmBody: document.getElementById('publish-confirm-body'),
  publishConfirmSubmit: document.getElementById('publish-confirm-submit'),
  confirmActionDialog: document.getElementById('confirm-action-dialog'),
  confirmActionTitle: document.getElementById('confirm-action-title'),
  confirmActionBody: document.getElementById('confirm-action-body'),
  confirmActionSubmit: document.getElementById('confirm-action-submit')
};

let announceTimer = null;
function announce(message, tone = 'info') {
  if (!message) return;

  if (domRefs.toastRegion) {
    const toast = el('div', { className: `toast ${tone === 'success' ? 'toast--success' : tone === 'error' ? 'toast--error' : ''}` }, message);
    domRefs.toastRegion.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  if (domRefs.announcer) {
    clearTimeout(announceTimer);
    domRefs.announcer.textContent = '';
    announceTimer = setTimeout(() => {
      domRefs.announcer.textContent = message;
    }, 50);
  }
}

const validationSync = initFormValidationSync(document, (errText) => {
  if (domRefs.announcer) {
    clearTimeout(announceTimer);
    domRefs.announcer.textContent = '';
    announceTimer = setTimeout(() => {
      domRefs.announcer.textContent = errText;
    }, 450);
  }
});

const allDialogs = [
  domRefs.productDialog,
  domRefs.bulkDialog,
  domRefs.publishConfirmDialog,
  domRefs.confirmActionDialog
];
allDialogs.forEach((dlg) => setupDialogHandlers(dlg));

function closeOpenDialogs() {
  for (const dlg of allDialogs) {
    if (dlg?.open) {
      dlg.close('session-ended');
    }
  }
}

function clearSensitiveState() {
  state.csrfToken = null;
  state.auth = {
    checking: false,
    authenticated: false,
    user: null,
    persistence: null
  };
  state.loading = false;
  state.error = null;
  state.categories = [];
  state.products = [];
  state.platforms = [...DEFAULT_PLATFORMS];
  state.images = null;
  state.diffSummary = { totalChanges: 0, apiReadyCount: 0, portalCount: 0, items: [] };
  state.exportPayloads = {};
  state.syncJobs = [];
  state.revisions = [];
  state.webhookEvents = [];
  state.securityStatus = null;
  state.securityLoading = false;
  state.securityError = null;
  state.platformTestResults = {};
  state.selectedPublishPlatforms = null;
  state.selectedJobId = null;

  Object.values(domRefs.views).forEach((viewEl) => {
    if (viewEl) replaceChildren(viewEl);
  });
}

function setLoginError(message) {
  if (!domRefs.loginErrorBox) return;
  if (!message) {
    domRefs.loginErrorBox.hidden = true;
    domRefs.loginErrorBox.textContent = '';
    return;
  }
  domRefs.loginErrorBox.textContent = message;
  domRefs.loginErrorBox.hidden = false;
}

function showLoginScreen({ errorMessage = '', focusUsername = true } = {}) {
  closeOpenDialogs();
  clearSensitiveState();
  domRefs.appShell.hidden = true;
  domRefs.loginScreen.hidden = false;
  if (domRefs.authCheckStatus) {
    domRefs.authCheckStatus.hidden = true;
  }
  if (domRefs.loginForm) {
    domRefs.loginForm.reset();
  }
  if (domRefs.loginPassword) {
    domRefs.loginPassword.value = '';
    domRefs.loginPassword.type = 'password';
  }
  if (domRefs.loginPasswordToggle) {
    domRefs.loginPasswordToggle.setAttribute('aria-pressed', 'false');
    domRefs.loginPasswordToggle.setAttribute('aria-label', 'Şifreyi göster');
    replaceChildren(domRefs.loginPasswordToggle, svgIcon('eye', 16));
  }
  setLoginError(errorMessage);
  if (focusUsername && domRefs.loginUsername) {
    domRefs.loginUsername.focus();
  }
}

function showAppShell() {
  domRefs.loginScreen.hidden = true;
  domRefs.appShell.hidden = false;
  setLoginError('');
  if (domRefs.authCheckStatus) {
    domRefs.authCheckStatus.hidden = true;
  }
  updateAuthTopbar();
}

function handleSessionExpired() {
  const msg = 'Oturum süresi doldu, lütfen tekrar giriş yapın.';
  showLoginScreen({ errorMessage: msg, focusUsername: true });
  announce(msg, 'error');
}

async function apiFetch(url, options = {}) {
  const { skipAuthRedirect = false, ...fetchOptions } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const headers = {
    Accept: 'application/json',
    ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
    ...(MUTATING_METHODS.has(method) && state.csrfToken ? { 'X-KP-CSRF-Token': state.csrfToken } : {}),
    ...(fetchOptions.headers || {})
  };

  const response = await fetch(url, {
    ...fetchOptions,
    method,
    credentials: 'same-origin',
    headers
  });

  const contentType = response.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  } else {
    const txt = await response.text().catch(() => '');
    data = txt ? { message: txt } : null;
  }

  if (response.status === 401 && !skipAuthRedirect) {
    handleSessionExpired();
    const expiredErr = new Error('Oturum süresi doldu, lütfen tekrar giriş yapın.');
    expiredErr.status = 401;
    expiredErr.payload = data;
    throw expiredErr;
  }

  if (!response.ok) {
    const errMsg = data?.error || data?.message || `İstek başarısız oldu (${response.status})`;
    const err = new Error(errMsg);
    err.status = response.status;
    err.payload = data;
    throw err;
  }
  return data;
}

function isStorageKvPersistent(persistence) {
  if (!persistence) return false;
  if (typeof persistence === 'string') {
    const s = persistence.toLowerCase();
    return s.includes('kv') || s.includes('redis') || s.includes('upstash') || s.includes('persistent');
  }
  return Boolean(
    persistence.persistent === true ||
    persistence.kvConfigured === true ||
    persistence.redisConfigured === true ||
    ['kv', 'upstash', 'redis', 'vercel-kv'].includes(String(persistence.mode || persistence.type || persistence.backend || '').toLowerCase())
  );
}

function updateAuthTopbar() {
  const username = state.auth?.user?.username || state.auth?.user?.name || 'Yönetici';
  if (domRefs.topbarUserText) {
    domRefs.topbarUserText.textContent = `Kullanıcı: ${username}`;
  }

  const persistence = state.securityStatus?.storage || state.securityStatus?.persistence || state.auth?.persistence;
  const kvPersistent = isStorageKvPersistent(persistence);
  if (domRefs.topbarStoragePill && domRefs.topbarStorageText) {
    domRefs.topbarStoragePill.className = `status-pill ${kvPersistent ? 'status-pill--synced' : 'status-pill--pending'}`;
    domRefs.topbarStorageText.textContent = kvPersistent ? 'Kalıcı Bulut (KV)' : 'Geçici Sunucu Belleği';
  }
}

function normalizePlatforms(rawPlatforms) {
  let list = [];
  if (Array.isArray(rawPlatforms)) {
    list = rawPlatforms.map((p) => ({
      ...p,
      key: p.key || p.id || p.platform
    }));
  } else if (rawPlatforms && typeof rawPlatforms === 'object') {
    list = Object.entries(rawPlatforms).map(([key, val]) => ({
      ...(val || {}),
      key: val?.key || val?.id || key
    }));
  }

  if (list.length === 0) {
    return [...DEFAULT_PLATFORMS];
  }

  return list.sort((a, b) => {
    const ai = PLATFORM_ORDER.indexOf(a.key);
    const bi = PLATFORM_ORDER.indexOf(b.key);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  }).map((p) => ({
    ...p,
    mode: p.mode || 'sandbox',
    pricingRule: {
      pricingRuleType: p.pricingRuleType || p.pricingRule?.pricingRuleType || 'markup_percent',
      marginPct: Number(p.markupPercent ?? p.pricingRule?.marginPct ?? p.pricing_rule?.marginPct ?? p.marginPct ?? 15),
      rounding: String(p.roundingMode ?? p.pricingRule?.rounding ?? p.pricing_rule?.rounding ?? p.rounding ?? 'none')
    },
    credentials: p.config || p.credentials || {}
  }));
}

function normalizeProducts(rawProducts) {
  if (!Array.isArray(rawProducts)) return [];
  return rawProducts.map((p) => {
    const rawMap = p.mappings || p.platforms || {};
    const platforms = {};
    for (const [k, m] of Object.entries(rawMap)) {
      if (!m || typeof m !== 'object') continue;
      platforms[k] = {
        ...m,
        active: m.enabled !== undefined ? Boolean(m.enabled) : m.active !== false,
        priceOverride: m.priceOverride ?? null,
        effectivePrice: m.effectivePrice ?? null
      };
    }

    return {
      ...p,
      id: p.id || p._id || p.sku || p.name,
      name: p.name || '',
      category: p.categoryName || p.category || 'Genel',
      sku: p.sku || '',
      basePrice: Number(p.basePrice ?? p.base_price ?? 0),
      description: p.description || '',
      portionLabel: p.portionLabel ?? p.portion_label ?? '',
      imageFile: p.imageFile ?? p.image_file ?? p.image ?? '',
      active: p.isActive !== undefined ? Boolean(p.isActive) : p.active !== false,
      modifierGroups: Array.isArray(p.modifierGroups ?? p.modifier_groups) ? (p.modifierGroups ?? p.modifier_groups) : [],
      platforms
    };
  });
}

function normalizeDiffSummary(rawDiff, products, platforms) {
  if (rawDiff && Array.isArray(rawDiff.items)) {
    const items = rawDiff.items.map((d) => ({
      ...d,
      platformKey: d.platformKey || d.platform || d.channel,
      productId: d.productId || d.id,
      productName: d.productName || d.name,
      kind: d.kind || (d.requiresPortal || d.structural ? 'structural' : 'price_status')
    }));
    const portalCount = rawDiff.portalCount ?? items.filter((d) => d.kind === 'structural' || d.requiresPortal).length;
    const apiReadyCount = rawDiff.apiReadyCount ?? items.filter((d) => d.kind !== 'structural' && !d.requiresPortal).length;
    return {
      totalChanges: rawDiff.totalChanges ?? items.length,
      apiReadyCount,
      portalCount,
      items
    };
  }

  const items = [];
  for (const prod of products) {
    for (const plat of platforms) {
      const pData = prod.platforms?.[plat.key] || {};
      const desiredPrice = pData.effectivePrice != null
        ? Number(pData.effectivePrice)
        : (pData.priceOverride != null && pData.priceOverride !== ''
          ? Number(pData.priceOverride)
          : calculateRulePrice(prod.basePrice, plat.pricingRule));
      const desiredActive = prod.active !== false && pData.active !== false;

      if (pData.needsSync !== undefined) {
        if (!pData.needsSync) continue;
        const isFirstSync = !pData.lastSyncedHash && !pData.lastSyncedAt;
        const isStructural = Boolean(pData.hasStructuralChange || isFirstSync);
        items.push({
          platformKey: plat.key,
          productId: prod.id,
          productName: prod.name,
          kind: isStructural ? 'structural' : 'price_status',
          requiresPortal: isStructural,
          oldValueDisplay: isFirstSync
            ? 'Yayınlanmadı'
            : (pData.lastSyncedPrice != null ? formatCurrency(pData.lastSyncedPrice) : 'Önceki durum'),
          newValueDisplay: `${formatCurrency(desiredPrice)} (${desiredActive ? 'Açık' : 'Kapalı'})`,
          reason: isStructural
            ? getPlatformMeta(plat.key).portalNote
            : getPlatformMeta(plat.key).apiEndpoint
        });
        continue;
      }

      const synced = pData.syncedSnapshot || pData.lastSynced || null;
      if (!synced) {
        items.push({
          platformKey: plat.key,
          productId: prod.id,
          productName: prod.name,
          kind: 'structural',
          requiresPortal: true,
          oldValueDisplay: 'Yayınlanmadı',
          newValueDisplay: `${formatCurrency(desiredPrice)} (${desiredActive ? 'Açık' : 'Kapalı'})`,
          reason: `${getPlatformMeta(plat.key).label} ilk katalog gönderimi / panel onayı`
        });
      } else {
        const structuralChanged = Boolean(
          synced.name !== prod.name ||
          synced.category !== prod.category ||
          synced.description !== prod.description ||
          synced.imageFile !== prod.imageFile
        );
        if (structuralChanged) {
          items.push({
            platformKey: plat.key,
            productId: prod.id,
            productName: prod.name,
            kind: 'structural',
            requiresPortal: true,
            oldValueDisplay: synced.name || 'Önceki içerik',
            newValueDisplay: prod.name,
            reason: 'Yapısal ürün bilgisi/görsel değişikliği — Panel onayı veya export gerekir'
          });
        } else if (Number(synced.price) !== desiredPrice || Boolean(synced.active) !== desiredActive) {
          items.push({
            platformKey: plat.key,
            productId: prod.id,
            productName: prod.name,
            kind: 'price_status',
            requiresPortal: false,
            oldValueDisplay: `${formatCurrency(synced.price)} (${synced.active ? 'Açık' : 'Kapalı'})`,
            newValueDisplay: `${formatCurrency(desiredPrice)} (${desiredActive ? 'Açık' : 'Kapalı'})`,
            reason: getPlatformMeta(plat.key).apiEndpoint
          });
        }
      }
    }
  }

  const portalCount = items.filter((i) => i.kind === 'structural' || i.requiresPortal).length;
  const apiReadyCount = items.length - portalCount;
  return {
    totalChanges: items.length,
    apiReadyCount,
    portalCount,
    items
  };
}

function applyBootstrapData(data) {
  if (data.csrfToken || data.csrf_token) {
    state.csrfToken = data.csrfToken || data.csrf_token;
  }
  if (data.persistence || data.storage) {
    state.auth.persistence = data.persistence || data.storage;
  }
  if (data.securityStatus || data.security) {
    state.securityStatus = data.securityStatus || data.security;
  }
  state.categories = Array.isArray(data.categories) ? data.categories : [];
  state.platforms = normalizePlatforms(data.platforms);
  state.products = normalizeProducts(data.products);
  state.images = data.images || data.availableImages || null;
  state.syncJobs = data.recentSyncJobs || data.syncJobs || data.sync_jobs || [];
  state.revisions = data.recentRevisions || data.revisions || data.menuRevisions || data.menu_revisions || [];
  state.webhookEvents = data.recentWebhookEvents || data.webhookEvents || data.webhook_events || data.webhooks || [];
  state.exportPayloads = data.exportPayloads || data.payloads || {};
  state.diffSummary = normalizeDiffSummary(data.diff || data.diffs || data.publishPreview, state.products, state.platforms);
  state.error = null;
}

async function loadSecurityStatus({ silent = false } = {}) {
  if (!state.auth.authenticated) return;
  if (!silent) {
    state.securityLoading = true;
    state.securityError = null;
    if (state.activeTab === 'security') renderActiveView();
  }
  try {
    const data = await apiFetch('/api/security/status');
    state.securityStatus = data?.securityStatus || data || {};
    state.securityError = null;
    updateAuthTopbar();
  } catch (err) {
    if (err.status === 401) return;
    state.securityError = err.message || 'Güvenlik durumu alınamadı.';
  } finally {
    state.securityLoading = false;
    if (state.activeTab === 'security') renderActiveView();
  }
}

async function loadBootstrap({ silent = false } = {}) {
  if (!state.auth.authenticated) return;
  if (!silent) {
    state.loading = true;
    renderAll();
  }
  try {
    const data = await apiFetch('/api/bootstrap');
    applyBootstrapData(data || {});
  } catch (err) {
    if (err.status === 401) return;
    state.error = err.message || 'Sunucu bağlantısı kurulamadı.';
    announce(`Veriler yüklenemedi: ${state.error}`, 'error');
  } finally {
    state.loading = false;
    if (state.auth.authenticated) {
      renderAll();
    }
  }
}

function updateTopbarAndBadges() {
  updateAuthTopbar();
  const pending = state.diffSummary?.totalChanges ?? 0;

  if (pending > 0) {
    domRefs.publishBadge.textContent = String(pending);
    domRefs.publishBadge.hidden = false;
  } else {
    domRefs.publishBadge.hidden = true;
  }

  if (state.error) {
    domRefs.topbarPill.className = 'status-pill status-pill--error';
    domRefs.topbarText.textContent = 'Bağlantı Hatası';
  } else if (state.loading) {
    domRefs.topbarPill.className = 'status-pill status-pill--neutral';
    domRefs.topbarText.textContent = 'Yükleniyor…';
  } else if (pending > 0) {
    domRefs.topbarPill.className = 'status-pill status-pill--pending num';
    domRefs.topbarText.textContent = `${pending} Değişiklik Bekliyor`;
  } else {
    domRefs.topbarPill.className = 'status-pill status-pill--synced';
    domRefs.topbarText.textContent = 'Tüm Kanallar Eşit';
  }

  if (state.error) {
    domRefs.globalBanner.hidden = false;
    replaceChildren(
      domRefs.globalBanner,
      el('span', null, `API Hatası: ${state.error}`),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => loadBootstrap()
        },
        'Tekrar Dene'
      )
    );
  } else {
    domRefs.globalBanner.hidden = true;
    replaceChildren(domRefs.globalBanner);
  }
}

function switchTab(tabKey, { focusTab = false } = {}) {
  if (!domRefs.panels[tabKey]) return;
  state.activeTab = tabKey;

  for (const tabBtn of domRefs.tabs) {
    const isSelected = tabBtn.dataset.tab === tabKey;
    tabBtn.setAttribute('aria-selected', String(isSelected));
    tabBtn.tabIndex = isSelected ? 0 : -1;
    if (isSelected && focusTab) {
      tabBtn.focus();
    }
  }

  for (const [key, panel] of Object.entries(domRefs.panels)) {
    if (key === tabKey) {
      panel.removeAttribute('hidden');
      panel.tabIndex = 0;
    } else {
      panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('tabindex');
    }
  }

  renderActiveView();
  if (tabKey === 'security') {
    loadSecurityStatus({ silent: Boolean(state.securityStatus) });
  }
}

function renderActiveView() {
  if (!state.auth.authenticated) return;
  if (state.loading && state.products.length === 0 && state.activeTab !== 'security') {
    replaceChildren(domRefs.views[state.activeTab], el('div', { className: 'loading-box' }, 'Menü ve platform verileri yükleniyor…'));
    return;
  }

  if (state.activeTab === 'menu') {
    renderMenuView(domRefs.views.menu, state, actions);
  } else if (state.activeTab === 'publish') {
    renderPublishView(domRefs.views.publish, state, actions);
  } else if (state.activeTab === 'platforms') {
    renderPlatformsView(domRefs.views.platforms, state, actions, validationSync);
  } else if (state.activeTab === 'history') {
    renderHistoryView(domRefs.views.history, state, actions);
  } else if (state.activeTab === 'security') {
    renderSecurityView(domRefs.views.security, state, actions);
  }
}

function renderAll() {
  if (!state.auth.authenticated) return;
  updateTopbarAndBadges();
  renderActiveView();
}

function openConfirmActionModal({ title, message, confirmLabel, onConfirm }) {
  domRefs.confirmActionTitle.textContent = title;
  domRefs.confirmActionSubmit.textContent = confirmLabel;
  replaceChildren(
    domRefs.confirmActionBody,
    el('p', { style: { margin: '0' } }, message)
  );

  domRefs.confirmActionSubmit.onclick = async () => {
    domRefs.confirmActionSubmit.disabled = true;
    try {
      await onConfirm();
      domRefs.confirmActionDialog.close('confirmed');
    } finally {
      domRefs.confirmActionSubmit.disabled = false;
    }
  };

  domRefs.confirmActionDialog.showModal();
}

function hasLiveCredentialsReady(plat) {
  if (!plat || !plat.enabled || plat.mode !== 'live') return false;
  const cfg = plat.credentials || plat.config || {};
  if (plat.key === 'trendyol_go') {
    const hasKey = Boolean(cfg.apiKey?.hasValue || cfg.apiKey);
    const hasSecret = Boolean(cfg.apiSecret?.hasValue || cfg.apiSecret);
    return Boolean(cfg.supplierId && cfg.storeId && hasKey && hasSecret);
  }
  if (plat.key === 'migros_yemek') {
    const hasKey = Boolean(cfg.apiKey?.hasValue || cfg.apiKey);
    const hasSecret = Boolean(cfg.secretKey?.hasValue || cfg.secretKey);
    return Boolean(cfg.storeId && hasKey && hasSecret);
  }
  if (plat.key === 'yemeksepeti') {
    const hasPass = Boolean(cfg.password?.hasValue || cfg.password);
    return Boolean(cfg.chainCode && cfg.platformVendorId && cfg.username && hasPass);
  }
  return false;
}

async function autoSyncLivePlatforms(candidateKeys = null, productIds = null) {
  const livePlatforms = (state.platforms || []).filter((p) => {
    if (!hasLiveCredentialsReady(p)) return false;
    if (Array.isArray(candidateKeys) && candidateKeys.length > 0) {
      return candidateKeys.includes(p.key);
    }
    return true;
  });
  if (livePlatforms.length === 0) return null;

  const body = { platforms: livePlatforms.map((p) => p.key) };
  if (Array.isArray(productIds) && productIds.length > 0) {
    body.productIds = productIds.map((id) => Number(id)).filter(Number.isFinite);
  }
  const result = await apiFetch('/api/sync/publish', {
    method: 'POST',
    body: JSON.stringify(body)
  });
  const labels = livePlatforms.map((p) => getPlatformMeta(p.key).label).join(', ');
  const failed = Number(result?.summary?.totalFailed || 0);
  const synced = Number(result?.summary?.totalSynced || 0);
  return { labels, failed, synced, result };
}

const actions = {
  switchTab: (tabKey) => switchTab(tabKey),

  refreshSecurityStatus: () => loadSecurityStatus(),

  updateFilters: (patch) => {
    state.filters = { ...state.filters, ...patch };
    renderMenuView(domRefs.views.menu, state, actions);
  },

  toggleProductPlatform: async (product, platformKey, nextActive) => {
    state.busyProductIds[product.id] = true;
    renderActiveView();
    try {
      await apiFetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          mappings: {
            [platformKey]: {
              enabled: nextActive
            }
          }
        })
      });
      const liveSync = await autoSyncLivePlatforms([platformKey], [product.id]).catch((syncErr) => ({
        syncError: syncErr.message
      }));
      await loadBootstrap({ silent: true });
      const baseMsg = `${product.name} — ${getPlatformMeta(platformKey).label} ${nextActive ? 'satışa açıldı' : 'satışa kapatıldı'}.`;
      if (liveSync?.syncError) {
        announce(`${baseMsg} Canlı aktarım hatası: ${liveSync.syncError}`, 'error');
      } else if (liveSync && liveSync.synced > 0) {
        announce(`${baseMsg} Canlıya alındı (${liveSync.labels}).`, 'success');
      } else {
        announce(baseMsg, 'success');
      }
    } catch (err) {
      if (err.status !== 401) {
        announce(`Durum güncellenemedi: ${err.message}`, 'error');
      }
    } finally {
      delete state.busyProductIds[product.id];
      renderActiveView();
    }
  },

  openProductModal: (product) => {
    openProductModal({
      dialog: domRefs.productDialog,
      form: domRefs.productForm,
      bodyEl: domRefs.productDialogBody,
      titleEl: domRefs.productDialogTitle,
      submitBtn: domRefs.productSubmitBtn,
      product,
      state,
      validationSync,
      onSave: async (payload, productId) => {
        try {
          const catName = payload.categoryName;
          const catExists = (state.categories || []).some(
            (c) => String(c.name || '').toLocaleLowerCase('tr-TR') === catName.toLocaleLowerCase('tr-TR')
          );
          if (!catExists && catName) {
            try {
              await apiFetch('/api/categories', {
                method: 'POST',
                body: JSON.stringify({ name: catName })
              });
            } catch (catErr) {
              if (catErr.status === 401) throw catErr;
            }
          }

          let baseMsg = '';
          if (productId) {
            await apiFetch(`/api/products/${encodeURIComponent(productId)}`, {
              method: 'PATCH',
              body: JSON.stringify(payload)
            });
            baseMsg = `${payload.name} güncellendi.`;
          } else {
            await apiFetch('/api/products', {
              method: 'POST',
              body: JSON.stringify(payload)
            });
            baseMsg = `${payload.name} menüye eklendi.`;
          }
          const liveSync = productId
            ? await autoSyncLivePlatforms(null, [productId]).catch((syncErr) => ({
                syncError: syncErr.message
              }))
            : null;
          await loadBootstrap({ silent: true });
          if (liveSync?.syncError) {
            announce(`${baseMsg} Canlı aktarım hatası: ${liveSync.syncError}`, 'error');
          } else if (liveSync && liveSync.failed > 0) {
            announce(`${baseMsg} ${liveSync.labels} canlı aktarımında ${liveSync.failed} hata oluştu.`, 'error');
          } else if (liveSync && liveSync.synced > 0) {
            announce(`${baseMsg} ${liveSync.labels} canlıya alındı (${liveSync.synced} ürün).`, 'success');
          } else {
            announce(baseMsg, 'success');
          }
        } catch (err) {
          if (err.status !== 401) {
            announce(`Kayıt başarısız: ${err.message}`, 'error');
          }
          throw err;
        }
      }
    });
  },

  confirmDeleteProduct: (product) => {
    openConfirmActionModal({
      title: 'Ürünü Sil',
      message: `"${product.name}" ürününü tüm platform matrisinden kalıcı olarak silmek istediğinize emin misiniz?`,
      confirmLabel: 'Ürünü Sil',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/products/${encodeURIComponent(product.id)}`, {
            method: 'DELETE'
          });
          await loadBootstrap({ silent: true });
          announce(`${product.name} silindi.`, 'success');
        } catch (err) {
          if (err.status !== 401) {
            announce(`Silme işlemi başarısız: ${err.message}`, 'error');
          }
          throw err;
        }
      }
    });
  },

  openBulkModal: () => {
    openBulkModal({
      dialog: domRefs.bulkDialog,
      form: domRefs.bulkForm,
      bodyEl: domRefs.bulkDialogBody,
      submitBtn: domRefs.bulkSubmitBtn,
      state,
      onApply: async (bulkPayload) => {
        try {
          const targets = state.products.filter((p) => bulkPayload.productIds.includes(p.id));
          const buildDbBulkRequest = () => {
            if (bulkPayload.target === 'base') {
              if (bulkPayload.operation === 'percent_inc' || bulkPayload.operation === 'percent_dec') {
                const sign = bulkPayload.operation === 'percent_dec' ? -1 : 1;
                return {
                  mode: 'base_percent',
                  productIds: bulkPayload.productIds,
                  percent: sign * (Number(bulkPayload.value) || 0),
                  roundingMode: bulkPayload.rounding
                };
              }
              if (bulkPayload.operation === 'amount_delta') {
                return {
                  mode: 'base_fixed',
                  productIds: bulkPayload.productIds,
                  amount: Number(bulkPayload.value) || 0,
                  roundingMode: bulkPayload.rounding
                };
              }
              if (bulkPayload.operation === 'activate' || bulkPayload.operation === 'deactivate') {
                return {
                  mode: 'set_active',
                  productIds: bulkPayload.productIds,
                  isActive: bulkPayload.operation === 'activate'
                };
              }
            }

            const applyMath = (oldPrice) => {
              const v = Number(bulkPayload.value) || 0;
              let raw = Number(oldPrice) || 0;
              if (bulkPayload.operation === 'percent_inc') raw = raw * (1 + v / 100);
              else if (bulkPayload.operation === 'percent_dec') raw = raw * (1 - v / 100);
              else if (bulkPayload.operation === 'amount_delta') raw = raw + v;
              const r = bulkPayload.rounding;
              if (r === 'nearest_1' || r === '1') return Math.round(Math.max(0, raw));
              if (r === 'nearest_5' || r === '5') return Math.round(Math.max(0, raw) / 5) * 5;
              if (r === 'ceil_5') return Math.ceil(Number((Math.max(0, raw) / 5).toFixed(9))) * 5;
              return Math.round(Math.max(0, raw) * 100) / 100;
            };

            const keys = bulkPayload.target === 'all'
              ? state.platforms.map((pl) => pl.key)
              : [bulkPayload.target];

            const items = targets.map((prod) => {
              const mappings = {};
              if (bulkPayload.operation === 'activate' || bulkPayload.operation === 'deactivate') {
                const open = bulkPayload.operation === 'activate';
                for (const k of keys) {
                  mappings[k] = { enabled: open };
                }
              } else {
                for (const k of keys) {
                  const pl = state.platforms.find((x) => x.key === k);
                  const cur = prod.platforms?.[k]?.priceOverride ?? calculateRulePrice(prod.basePrice, pl?.pricingRule);
                  mappings[k] = { priceOverride: applyMath(cur) };
                }
              }
              return { id: prod.id, mappings };
            });

            return { mode: 'items', items };
          };

          const dbRequest = buildDbBulkRequest();
          try {
            await apiFetch('/api/products/bulk', {
              method: 'POST',
              body: JSON.stringify(dbRequest)
            });
          } catch (err) {
            if (err.status !== 404 && err.status !== 405) throw err;
            for (const prod of targets) {
              const itemPatch = dbRequest.items?.find((x) => x.id === prod.id);
              const patch = itemPatch ? { mappings: itemPatch.mappings } : {};
              if (!itemPatch) {
                if (dbRequest.mode === 'set_active') patch.isActive = dbRequest.isActive;
                else if (dbRequest.mode === 'base_percent') {
                  patch.basePrice = Math.max(0, Number((prod.basePrice * (1 + dbRequest.percent / 100)).toFixed(2)));
                } else if (dbRequest.mode === 'base_fixed') {
                  patch.basePrice = Math.max(0, Number((prod.basePrice + dbRequest.amount).toFixed(2)));
                }
              }
              await apiFetch(`/api/products/${encodeURIComponent(prod.id)}`, {
                method: 'PATCH',
                body: JSON.stringify(patch)
              });
            }
          }
          const targetPlatKeys =
            bulkPayload.scope === 'platforms' && Array.isArray(bulkPayload.platforms)
              ? bulkPayload.platforms
              : null;
          const liveSync = await autoSyncLivePlatforms(targetPlatKeys, bulkPayload.productIds).catch(
            (syncErr) => ({
              syncError: syncErr.message
            })
          );
          await loadBootstrap({ silent: true });
          const baseMsg = `${bulkPayload.productIds.length} ürün için toplu revizyon uygulandı.`;
          if (liveSync?.syncError) {
            announce(`${baseMsg} Canlı aktarım hatası: ${liveSync.syncError}`, 'error');
          } else if (liveSync && liveSync.failed > 0) {
            announce(`${baseMsg} ${liveSync.labels} canlı aktarımında ${liveSync.failed} hata oluştu.`, 'error');
          } else if (liveSync && liveSync.synced > 0) {
            announce(`${baseMsg} ${liveSync.labels} canlıya alındı (${liveSync.synced} ürün).`, 'success');
          } else {
            announce(baseMsg, 'success');
          }
        } catch (err) {
          if (err.status !== 401) {
            announce(`Toplu revizyon başarısız: ${err.message}`, 'error');
          }
          throw err;
        }
      }
    });
  },

  openPublishConfirm: (selectedKeys) => {
    openPublishConfirmModal({
      dialog: domRefs.publishConfirmDialog,
      bodyEl: domRefs.publishConfirmBody,
      submitBtn: domRefs.publishConfirmSubmit,
      selectedKeys,
      state,
      onConfirm: async (platformsToPublish) => {
        state.isPublishing = true;
        try {
          const result = await apiFetch('/api/sync/publish', {
            method: 'POST',
            body: JSON.stringify({ platforms: platformsToPublish })
          });
          await loadBootstrap({ silent: true });
          announce(result?.message || 'Seçili platformlar için yayın işlemi tamamlandı.', 'success');
        } catch (err) {
          if (err.status !== 401) {
            announce(`Yayınlama hatası: ${err.message}`, 'error');
          }
          throw err;
        } finally {
          state.isPublishing = false;
          renderActiveView();
        }
      }
    });
  },

  savePlatformConfig: async (platformKey, payload) => {
    state.busyPlatformKeys[platformKey] = true;
    renderActiveView();
    try {
      try {
        await apiFetch(`/api/platforms/${encodeURIComponent(platformKey)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
      } catch (err) {
        if (err.status !== 405) throw err;
        await apiFetch(`/api/platforms/${encodeURIComponent(platformKey)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
      }
      await loadBootstrap({ silent: true });
      announce(`${getPlatformMeta(platformKey).label} ayarları kaydedildi.`, 'success');
    } catch (err) {
      if (err.status !== 401) {
        announce(`Platform ayarları kaydedilemedi: ${err.message}`, 'error');
      }
    } finally {
      delete state.busyPlatformKeys[platformKey];
      renderActiveView();
    }
  },

  testPlatform: async (platformKey) => {
    state.testingPlatformKeys[platformKey] = true;
    renderActiveView();
    try {
      const res = await apiFetch(`/api/platforms/${encodeURIComponent(platformKey)}/test`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      state.platformTestResults[platformKey] = {
        ok: res?.ok !== false,
        message: res?.message || `${getPlatformMeta(platformKey).label} bağlantısı doğrulandı (${res?.itemCount ?? state.products.length} ürün).`
      };
      announce(`${getPlatformMeta(platformKey).label} bağlantı testi tamamlandı.`, 'success');
    } catch (err) {
      if (err.status !== 401) {
        state.platformTestResults[platformKey] = {
          ok: false,
          message: err.message || 'Bağlantı testi başarısız.'
        };
        announce(`${getPlatformMeta(platformKey).label} bağlantı testi hatası: ${err.message}`, 'error');
      }
    } finally {
      delete state.testingPlatformKeys[platformKey];
      renderActiveView();
    }
  },

  mapPlatformBaseline: async (platformKey) => {
    state.busyPlatformKeys[platformKey] = true;
    renderActiveView();
    try {
      const res = await apiFetch(`/api/platforms/${encodeURIComponent(platformKey)}/baseline`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      await loadBootstrap({ silent: true });
      announce(res?.message || `${getPlatformMeta(platformKey).label} mevcut menü eşleştirmesi tamamlandı.`, 'success');
    } catch (err) {
      if (err.status !== 401) {
        announce(`Baseline eşleştirme hatası: ${err.message}`, 'error');
      }
    } finally {
      delete state.busyPlatformKeys[platformKey];
      renderActiveView();
    }
  },

  confirmRestoreRevision: (revision) => {
    openConfirmActionModal({
      title: 'Menü Revizyonuna Geri Dön',
      message: `${revision.id} numaralı revizyon anlık görüntüsüne geri dönmek istediğinize emin misiniz? Mevcut menü durumu bu revizyondaki ürün ve fiyatlarla değiştirilecektir.`,
      confirmLabel: 'Bu Revizyona Geri Dön',
      onConfirm: async () => {
        try {
          await apiFetch(`/api/revisions/${encodeURIComponent(revision.id)}/restore`, {
            method: 'POST',
            body: JSON.stringify({})
          });
          await loadBootstrap({ silent: true });
          announce(`${revision.id} numaralı revizyon geri yüklendi.`, 'success');
        } catch (err) {
          if (err.status !== 401) {
            announce(`Revizyon geri yüklenemedi: ${err.message}`, 'error');
          }
          throw err;
        }
      }
    });
  },

  copyText: async (txt, successMsg) => {
    try {
      await navigator.clipboard.writeText(txt);
      announce(successMsg, 'success');
    } catch {
      announce('Panoya kopyalama tarayıcı tarafından engellendi.', 'error');
    }
  }
};

// Accessible Tablist Interactions (Click + Arrow Keys + Home/End + beforematch)
domRefs.tabs.forEach((tabBtn, idx) => {
  tabBtn.addEventListener('click', () => {
    switchTab(tabBtn.dataset.tab);
  });

  tabBtn.addEventListener('keydown', (event) => {
    let nextIdx = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % domRefs.tabs.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + domRefs.tabs.length) % domRefs.tabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = domRefs.tabs.length - 1;

    if (nextIdx !== null) {
      event.preventDefault();
      switchTab(domRefs.tabs[nextIdx].dataset.tab, { focusTab: true });
    }
  });
});

Object.entries(domRefs.panels).forEach(([key, panel]) => {
  panel.addEventListener('beforematch', () => {
    switchTab(key);
  });
});

domRefs.refreshBtn?.addEventListener('click', () => {
  loadBootstrap();
  if (state.activeTab === 'security') {
    loadSecurityStatus();
  }
  announce('Veriler yenileniyor…', 'info');
});

domRefs.logoutBtn?.addEventListener('click', async () => {
  domRefs.logoutBtn.disabled = true;
  try {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
      skipAuthRedirect: true
    });
  } catch {
    // Even if logout call fails or session already ended, wipe client state immediately
  } finally {
    domRefs.logoutBtn.disabled = false;
    showLoginScreen({ errorMessage: '', focusUsername: true });
    announce('Güvenli çıkış yapıldı.', 'info');
  }
});

// Login Password Visibility Toggle
domRefs.loginPasswordToggle?.addEventListener('click', () => {
  const input = domRefs.loginPassword;
  const btn = domRefs.loginPasswordToggle;
  if (!input || !btn) return;
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  btn.setAttribute('aria-pressed', String(!showing));
  btn.setAttribute('aria-label', showing ? 'Şifreyi göster' : 'Şifreyi gizle');
  replaceChildren(btn, svgIcon(showing ? 'eye' : 'eyeOff', 16));
});

// Login Form Submission
domRefs.loginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  setLoginError('');

  if (!domRefs.loginForm.reportValidity()) {
    domRefs.loginForm.querySelector(':invalid')?.focus();
    return;
  }

  const username = domRefs.loginUsername.value.trim();
  const password = domRefs.loginPassword.value;

  domRefs.loginSubmitBtn.disabled = true;
  domRefs.loginSubmitBtn.textContent = 'Giriş Yapılıyor…';

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      skipAuthRedirect: true
    });

    domRefs.loginPassword.value = '';
    state.csrfToken = data?.csrfToken || data?.csrf_token || null;
    state.auth = {
      checking: false,
      authenticated: true,
      user: data?.user || { username: data?.username || username },
      persistence: data?.persistence || data?.storage || null
    };
    showAppShell();
    announce('Giriş başarılı, yönetim paneli yükleniyor.', 'success');
    await loadBootstrap();
  } catch (err) {
    let errText = err.message || 'Giriş başarısız oldu.';
    if (err.status === 401) {
      errText = err.payload?.error || err.payload?.message || 'Kullanıcı adı veya şifre hatalı. Lütfen bilgilerinizi kontrol edin.';
    } else if (err.status === 423 || err.status === 429) {
      const waitMin = err.payload?.retryAfterMinutes || (err.payload?.retryAfterSeconds ? Math.ceil(err.payload.retryAfterSeconds / 60) : null);
      errText = err.payload?.error || err.payload?.message || (
        waitMin
          ? `Çok fazla hatalı giriş denemesi. Güvenlik nedeniyle ${waitMin} dakika boyunca kilitlendi.`
          : 'Çok fazla hatalı giriş denemesi. Hesap geçici olarak kilitlendi, lütfen biraz sonra tekrar deneyin.'
      );
    }
    setLoginError(errText);
    announce(errText, 'error');
    domRefs.loginPassword.value = '';
    domRefs.loginPassword.focus();
  } finally {
    domRefs.loginSubmitBtn.disabled = false;
    domRefs.loginSubmitBtn.textContent = 'Giriş Yap';
  }
});

// Pre-Authentication Gate Check
async function checkAuthSession() {
  state.auth.checking = true;
  if (domRefs.authCheckStatus) {
    domRefs.authCheckStatus.hidden = false;
  }
  domRefs.appShell.hidden = true;
  domRefs.loginScreen.hidden = false;

  try {
    const data = await apiFetch('/api/auth/me', { skipAuthRedirect: true });
    if (data && data.authenticated !== false && (data.user || data.username)) {
      state.csrfToken = data.csrfToken || data.csrf_token || null;
      state.auth = {
        checking: false,
        authenticated: true,
        user: data.user || { username: data.username },
        persistence: data.persistence || data.storage || null
      };
      showAppShell();
      await loadBootstrap();
      return;
    }
    showLoginScreen({ focusUsername: false });
  } catch {
    showLoginScreen({ focusUsername: false });
  }
}

checkAuthSession();
