import crypto from 'node:crypto';
import {
  computeItemSyncHash,
  computePlatformPrice,
  computeStructuralHash,
} from '../pricing.mjs';
import { validateExternalUrlSsrf } from '../security.mjs';

export const platformKey = 'trendyol_go';
export const displayName = 'Trendyol Go';

export const capabilities = {
  platformKey,
  displayName,
  supportsFullCatalogPush: false,
  supportsPriceApi: true,
  supportsStatusApi: true,
  supportsModifierStatusApi: false,
  selfIntegrationAllowed: true,
  portalUrl: 'https://partner.tgoyemek.com',
  moderationNotes:
    'Trendyol Go Meal API yalnızca fiyat (1..1000 toplu) ve aktif/pasif durum güncellemelerini anlık API ile destekler. Yeni ürün ekleme, isim, açıklama, görsel ve çıkarılacak/ekstra malzeme düzenlemeleri partner.tgoyemek.com üzerinden moderasyon onayına gönderilmelidir.',
};

const PROD_BASE_URL = 'https://api.tgoapis.com';
const STAGE_BASE_URL = 'https://stageapi.tgoapis.com';
const DEFAULT_TIMEOUT_MS = 12000;
const MAX_BATCH_PRICE_ITEMS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getConfigObject(platformConfig = {}) {
  const cfg = platformConfig?.config ?? platformConfig ?? {};
  const creds = platformConfig?.credentials ?? {};
  return { ...cfg, ...creds };
}

function resolveMode(platformConfig = {}) {
  return platformConfig?.mode === 'live' ? 'live' : 'sandbox';
}

function resolveBaseUrl(config = {}) {
  if (config.baseUrl && String(config.baseUrl).trim()) {
    return String(config.baseUrl).trim().replace(/\/+$/, '');
  }
  const env = String(config.environment ?? config.env ?? 'stage').toLowerCase();
  return env === 'prod' || env === 'production' ? PROD_BASE_URL : STAGE_BASE_URL;
}

function parseModifierGroups(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function extractMapping(product = {}) {
  if (product?.mappings && typeof product.mappings === 'object' && !Array.isArray(product.mappings)) {
    return product.mappings[platformKey] || {};
  }
  if (product?.platformMappings?.[platformKey]) {
    return product.platformMappings[platformKey];
  }
  if (product?.platforms?.[platformKey]) {
    return product.platforms[platformKey];
  }
  if (Array.isArray(product?.platform_mappings)) {
    return product.platform_mappings.find((m) => m?.platform === platformKey) || {};
  }
  return {};
}

function normalizeProduct(product = {}, platformConfig = {}) {
  const mapping = extractMapping(product);
  const metadata = mapping.metadata && typeof mapping.metadata === 'object' ? mapping.metadata : {};
  const modifierGroups = parseModifierGroups(product.modifierGroups ?? product.modifier_groups);
  const name = String(product.name ?? '').trim();
  const description = String(product.description ?? '').trim();
  const categoryName = String(
    product.categoryName ?? product.category_name ?? product.category ?? 'Genel'
  ).trim();
  const imageFile = String(product.imageFile ?? product.image_file ?? product.image ?? '').trim();
  const portionLabel = String(product.portionLabel ?? product.portion_label ?? '').trim();
  const basePrice = Number(product.basePrice ?? product.base_price ?? 0);
  const priceOverride = mapping.priceOverride ?? mapping.price_override ?? null;

  const effectivePrice =
    mapping.effectivePrice != null && priceOverride == null && !platformConfig?.pricingRuleType
      ? Number(mapping.effectivePrice)
      : computePlatformPrice(basePrice, platformConfig, priceOverride);

  const productActive = product.isActive ?? product.is_active ?? true;
  const mappingEnabled =
    mapping.enabled !== undefined
      ? Boolean(mapping.enabled)
      : mapping.isListed !== undefined
        ? Boolean(mapping.isListed)
        : mapping.is_listed !== undefined
          ? Boolean(mapping.is_listed)
          : true;
  const isActive =
    mapping.effectiveActive !== undefined
      ? Boolean(mapping.effectiveActive) && Boolean(productActive) && Boolean(mappingEnabled)
      : Boolean(productActive) && Boolean(mappingEnabled);

  const externalProductId =
    mapping.remoteItemId ??
    mapping.remote_item_id ??
    mapping.externalProductId ??
    mapping.external_product_id ??
    metadata.productId ??
    null;

  const lastSyncedHash = mapping.lastSyncedHash ?? mapping.last_synced_hash ?? null;
  const lastSyncedStructuralHash =
    mapping.lastSyncedStructuralHash ??
    mapping.last_synced_structural_hash ??
    mapping.lastStructuralHash ??
    null;
  const lastSyncedPrice =
    mapping.lastSyncedPrice ?? mapping.last_synced_price ?? null;
  const lastSyncedActive =
    mapping.lastSyncedActive ??
    mapping.last_synced_active ??
    metadata.lastSyncedActive ??
    null;

  const syncHash = computeItemSyncHash({
    name,
    description,
    effectivePrice,
    isActive,
    imageFile,
    portionLabel,
    modifierGroups,
  });
  const structuralHash = computeStructuralHash({
    name,
    description,
    imageFile,
    portionLabel,
    modifierGroups,
  });

  return {
    productId: product.id ?? product.productId ?? null,
    mappingId: mapping.id ?? null,
    sku: String(product.sku ?? product.id ?? ''),
    name,
    description,
    categoryName,
    basePrice,
    effectivePrice,
    isActive,
    imageFile,
    portionLabel,
    modifierGroups,
    removableIngredients: product.removableIngredients ?? product.removable_ingredients ?? '',
    externalProductId: externalProductId ? String(externalProductId) : null,
    restaurantId: metadata.restaurantId ?? null,
    lastSyncedHash,
    lastSyncedStructuralHash,
    lastSyncedPrice: lastSyncedPrice == null ? null : Number(lastSyncedPrice),
    lastSyncedActive: lastSyncedActive == null ? null : Boolean(lastSyncedActive),
    syncHash,
    structuralHash,
  };
}

function classifyChange(item) {
  if (!item.externalProductId && !item.lastSyncedHash && item.lastSyncedPrice == null) {
    return 'new_item';
  }
  if (
    item.lastSyncedStructuralHash &&
    item.lastSyncedStructuralHash !== item.structuralHash
  ) {
    return 'structural';
  }
  if (item.lastSyncedHash && item.lastSyncedHash === item.syncHash) {
    return 'unchanged';
  }
  const priceDiffers =
    item.lastSyncedPrice == null || Number(item.lastSyncedPrice) !== Number(item.effectivePrice);
  const activeDiffers =
    item.lastSyncedActive == null || Boolean(item.lastSyncedActive) !== Boolean(item.isActive);

  if (
    item.lastSyncedHash &&
    !item.lastSyncedStructuralHash &&
    !priceDiffers &&
    !activeDiffers
  ) {
    return 'structural';
  }
  return 'price_or_status';
}

function hasLiveCredentials(config = {}) {
  const missing = [];
  if (!config.supplierId) missing.push('supplierId');
  if (!config.storeId) missing.push('storeId');
  if (!config.apiKey) missing.push('apiKey');
  if (!config.apiSecret) missing.push('apiSecret');
  return { ok: missing.length === 0, missing };
}

function buildHeaders(config = {}) {
  const supplierId = String(config.supplierId ?? '').trim();
  const apiKey = String(config.apiKey ?? '').trim();
  const apiSecret = String(config.apiSecret ?? '').trim();
  const agentName = String(config.agentName || 'SelfIntegration').trim();
  const executorUser = String(config.executorUser || agentName).trim();
  const basicToken = Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64');

  return {
    Authorization: `Basic ${basicToken}`,
    'User-Agent': `${supplierId} - ${agentName}`,
    'x-agentname': agentName,
    'x-executor-user': executorUser,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function toNumericIfPossible(value) {
  if (typeof value === 'number') return value;
  const str = String(value ?? '').trim();
  return /^\d+$/.test(str) ? Number(str) : str;
}

async function requestWithRetry(
  url,
  options = {},
  { timeoutMs = DEFAULT_TIMEOUT_MS, max409Retries = 3 } = {}
) {
  let attempt = 0;
  while (true) {
    const started = Date.now();
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }

    if ((res.status === 409 || res.status === 429) && attempt < max409Retries) {
      attempt += 1;
      const retryAfter = Number(res.headers.get('retry-after')) || 0;
      const delayMs = Math.max(retryAfter * 1000, 400 * 2 ** (attempt - 1));
      await sleep(delayMs);
      continue;
    }

    return {
      ok: res.ok,
      status: res.status,
      data: json,
      latencyMs: Date.now() - started,
      retries: attempt,
    };
  }
}

function extractRemovableIngredientsText(item) {
  if (item.removableIngredients) {
    return Array.isArray(item.removableIngredients)
      ? item.removableIngredients.join(', ')
      : String(item.removableIngredients);
  }
  const removableGroup = item.modifierGroups.find((g) => {
    const id = String(g?.id ?? '').toLowerCase();
    const name = String(g?.name ?? '').toLowerCase();
    return id.includes('cikarilacak') || name.includes('çıkarılacak') || name.includes('cikarilacak');
  });
  if (!removableGroup || !Array.isArray(removableGroup.options)) {
    return '';
  }
  return removableGroup.options
    .filter((o) => o?.isActive !== false)
    .map((o) => String(o?.name ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

function escapeCsvCell(value, delimiter = ';') {
  const str = value == null ? '' : String(value);
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatTurkishPrice(value) {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

export function buildDiffPlan(products = [], platformConfig = {}) {
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const credCheck = hasLiveCredentials(config);
  const supplierId = String(config.supplierId || '<supplierId>');
  const storeId = String(config.storeId || '<storeId>');

  const items = [];
  const batchPriceItems = [];

  for (const product of Array.isArray(products) ? products : []) {
    const norm = normalizeProduct(product, platformConfig);
    const changeKind = classifyChange(norm);

    let deliveryChannel = 'none';
    let reason = 'Değişiklik yok; son senkronizasyonla aynı.';
    const apiActions = [];
    const panelActions = [];

    if (changeKind === 'unchanged') {
      deliveryChannel = 'none';
    } else if (changeKind === 'new_item') {
      deliveryChannel = 'panel_required';
      reason =
        'Trendyol Go Meal API yeni ürün oluşturma uç noktası sunmaz; ürün partner.tgoyemek.com panelinden eklenip moderasyona gönderilmelidir.';
      panelActions.push({
        type: 'create_product_in_portal',
        portalUrl: capabilities.portalUrl,
        fields: {
          sku: norm.sku,
          name: norm.name,
          categoryName: norm.categoryName,
          sellingPrice: norm.effectivePrice,
          description: norm.description,
          removableIngredients: extractRemovableIngredientsText(norm),
        },
      });
    } else if (changeKind === 'structural') {
      deliveryChannel = 'panel_required';
      reason =
        'Ürün adı, açıklama, görsel veya malzeme/opsiyon değişiklikleri Meal API ile gönderilemez; partner.tgoyemek.com moderasyonu gerektirir.';
      panelActions.push({
        type: 'update_content_in_portal',
        portalUrl: capabilities.portalUrl,
        externalProductId: norm.externalProductId,
        fields: {
          name: norm.name,
          description: norm.description,
          imageFile: norm.imageFile,
          removableIngredients: extractRemovableIngredientsText(norm),
        },
      });
      if (
        norm.externalProductId &&
        (norm.lastSyncedPrice == null || norm.lastSyncedPrice !== norm.effectivePrice)
      ) {
        apiActions.push({
          type: 'batch_price_update',
          endpoint: `/integrator/product/meal/suppliers/${supplierId}/products/price`,
          payload: {
            restaurantId: toNumericIfPossible(norm.restaurantId || storeId),
            productId: toNumericIfPossible(norm.externalProductId),
            sellingPrice: norm.effectivePrice,
          },
        });
      }
    } else {
      const priceChanged =
        norm.lastSyncedPrice == null || Number(norm.lastSyncedPrice) !== Number(norm.effectivePrice);
      const statusChanged =
        norm.lastSyncedActive == null || Boolean(norm.lastSyncedActive) !== Boolean(norm.isActive);

      if (mode === 'live' && (!credCheck.ok || !norm.externalProductId)) {
        deliveryChannel = 'panel_required';
        reason = !credCheck.ok
          ? `Canlı mod kimlik bilgileri eksik: ${credCheck.missing.join(', ')}`
          : 'Ürünün Trendyol Go externalProductId (remoteItemId) eşleşmesi eksik; önce mağaza ürün listesi çekilip eşleştirilmelidir.';
        panelActions.push({
          type: 'map_or_update_in_portal',
          portalUrl: capabilities.portalUrl,
          missingCredentials: credCheck.missing,
        });
      } else {
        deliveryChannel = 'api_realtime';
        const effectiveTargetId = norm.externalProductId || `SIM-${norm.sku}`;
        reason =
          mode === 'sandbox'
            ? 'Fiyat / aktif-pasif durum değişikliği Trendyol Go Meal API protokolü ile simüle edilebilir.'
            : 'Fiyat ve aktif/pasif durum değişikliği Trendyol Go Meal API ile anlık yayınlanabilir.';

        if (priceChanged || !statusChanged) {
          const priceEntry = {
            restaurantId: toNumericIfPossible(norm.restaurantId || config.storeId || 0),
            productId: toNumericIfPossible(effectiveTargetId),
            sellingPrice: norm.effectivePrice,
          };
          batchPriceItems.push(priceEntry);
          apiActions.push({
            type: 'batch_price_update',
            method: 'POST',
            endpoint: `/integrator/product/meal/suppliers/${supplierId}/products/price`,
            payload: priceEntry,
          });
        }

        if (statusChanged) {
          apiActions.push({
            type: 'status_update',
            method: 'PUT',
            endpoint: `/integrator/product/meal/suppliers/${supplierId}/stores/${storeId}/products/${effectiveTargetId}/status`,
            payload: { status: norm.isActive ? 'ACTIVE' : 'PASSIVE' },
          });
        }
      }
    }

    items.push({
      productId: norm.productId,
      mappingId: norm.mappingId,
      sku: norm.sku,
      name: norm.name,
      categoryName: norm.categoryName,
      effectivePrice: norm.effectivePrice,
      isActive: norm.isActive,
      externalProductId: norm.externalProductId,
      syncHash: norm.syncHash,
      structuralHash: norm.structuralHash,
      changeKind,
      deliveryChannel,
      reason,
      apiActions,
      panelActions,
    });
  }

  const unchanged = items.filter((i) => i.changeKind === 'unchanged').length;
  const apiRealtime = items.filter(
    (i) => i.changeKind !== 'unchanged' && i.deliveryChannel === 'api_realtime'
  ).length;
  const panelRequired = items.filter(
    (i) => i.changeKind !== 'unchanged' && i.deliveryChannel === 'panel_required'
  ).length;

  return {
    platform: platformKey,
    mode,
    canPublishRealtime: mode === 'live' && credCheck.ok && apiRealtime > 0,
    summary: {
      total: items.length,
      unchanged,
      apiRealtime,
      panelRequired,
    },
    items,
    generatedPayloadPreview: {
      baseUrl: resolveBaseUrl(config),
      batchPriceEndpoint: `/integrator/product/meal/suppliers/${supplierId}/products/price`,
      batchPricePayload: { items: batchPriceItems.slice(0, MAX_BATCH_PRICE_ITEMS) },
      statusEndpointTemplate: `/integrator/product/meal/suppliers/${supplierId}/stores/${storeId}/products/{productId}/status`,
    },
  };
}

export async function testConnection(platformConfig = {}) {
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const baseUrl = resolveBaseUrl(config);
  const timeoutMs = Number(config.timeoutMs) || DEFAULT_TIMEOUT_MS;

  if (mode === 'sandbox') {
    const credCheck = hasLiveCredentials(config);
    return {
      ok: true,
      mode: 'sandbox',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'stage'),
      baseUrl,
      statusCode: 200,
      latencyMs: 12,
      message:
        'Trendyol Go Sandbox bağlantısı doğrulandı (simülasyon modu). Canlı API için supplierId, storeId, apiKey ve apiSecret tanımlanmalıdır.',
      capabilities,
      diagnostics: {
        authScheme: 'Basic Base64(apiKey:apiSecret)',
        requiredHeaders: ['Authorization', 'User-Agent', 'x-agentname', 'x-executor-user'],
        storesEndpoint: `${baseUrl}/integrator/store/meal/suppliers/${config.supplierId || '{supplierId}'}/stores`,
        productsEndpoint: `${baseUrl}/integrator/product/meal/suppliers/${config.supplierId || '{supplierId}'}/stores/${config.storeId || '{storeId}'}/products`,
        credentialsComplete: credCheck.ok,
        missingForLive: credCheck.missing,
      },
    };
  }

  const ssrf = validateExternalUrlSsrf(baseUrl);
  if (!ssrf.ok) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'prod'),
      baseUrl,
      statusCode: 403,
      latencyMs: 0,
      message: `Güvenlik politikası: Geçersiz veya iç ağ baseUrl engellendi (${ssrf.reason}).`,
      details: { rule: 'ssrf_blocked', reason: ssrf.reason },
    };
  }

  const credCheck = hasLiveCredentials(config);
  if (!credCheck.ok) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'prod'),
      baseUrl,
      statusCode: 400,
      latencyMs: 0,
      message: `Canlı bağlantı testi için eksik alanlar var: ${credCheck.missing.join(', ')}`,
      missingFields: credCheck.missing,
      details: {},
    };
  }

  const headers = buildHeaders(config);
  const supplierId = encodeURIComponent(String(config.supplierId).trim());
  const storeId = encodeURIComponent(String(config.storeId).trim());
  const storesUrl = `${baseUrl}/integrator/store/meal/suppliers/${supplierId}/stores`;

  try {
    const storesRes = await requestWithRetry(
      storesUrl,
      { method: 'GET', headers },
      { timeoutMs, max409Retries: 1 }
    );
    if (!storesRes.ok) {
      return {
        ok: false,
        mode: 'live',
        platform: platformKey,
        environment: String(config.environment ?? config.env ?? 'prod'),
        baseUrl,
        statusCode: storesRes.status,
        latencyMs: storesRes.latencyMs,
        message: `Trendyol Go mağaza sorgusu başarısız (HTTP ${storesRes.status}).`,
        details: storesRes.data,
      };
    }

    const productsUrl = `${baseUrl}/integrator/product/meal/suppliers/${supplierId}/stores/${storeId}/products`;
    const prodRes = await requestWithRetry(
      productsUrl,
      { method: 'GET', headers },
      { timeoutMs, max409Retries: 1 }
    );

    const storeCount = Array.isArray(storesRes.data?.restaurants)
      ? storesRes.data.restaurants.length
      : Array.isArray(storesRes.data?.content)
        ? storesRes.data.content.length
        : Array.isArray(storesRes.data)
          ? storesRes.data.length
          : null;

    const remoteProductCount = Array.isArray(prodRes.data?.products)
      ? prodRes.data.products.length
      : Array.isArray(prodRes.data?.content)
        ? prodRes.data.content.length
        : Array.isArray(prodRes.data)
          ? prodRes.data.length
          : null;

    return {
      ok: prodRes.ok,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'prod'),
      baseUrl,
      statusCode: prodRes.status,
      latencyMs: storesRes.latencyMs + prodRes.latencyMs,
      message: prodRes.ok
        ? `Trendyol Go canlı bağlantısı başarılı (${remoteProductCount ?? '?'} uzak ürün doğrulandı).`
        : `Mağaza doğrulandı ancak ürün listesi alınamadı (HTTP ${prodRes.status}).`,
      details: {
        storeCount,
        remoteProductCount,
      },
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'prod'),
      baseUrl,
      statusCode: 0,
      latencyMs: 0,
      message: `Trendyol Go bağlantı hatası: ${err?.message || String(err)}`,
      details: { error: err?.name || 'FetchError' },
    };
  }
}

export async function publish(planOrNull, products = [], platformConfig = {}) {
  const plan = planOrNull || buildDiffPlan(products, platformConfig);
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const baseUrl = resolveBaseUrl(config);
  const supplierId = String(config.supplierId || '').trim();
  const storeId = String(config.storeId || '').trim();
  const timeoutMs = Number(config.timeoutMs) || DEFAULT_TIMEOUT_MS;

  const apiItems = plan.items.filter((i) => i.deliveryChannel === 'api_realtime');
  const panelItems = plan.items.filter((i) => i.deliveryChannel === 'panel_required');
  const panelPendingProductIds = panelItems.map((i) => i.productId).filter((id) => id != null);

  const logs = [];
  const syncedProductIds = [];
  const failedItems = [];

  const pricePayloads = [];
  const statusItems = [];

  for (const item of apiItems) {
    for (const action of item.apiActions || []) {
      if (action.type === 'batch_price_update' && action.payload) {
        pricePayloads.push({ productId: item.productId, sku: item.sku, payload: action.payload });
      } else if (action.type === 'status_update' && action.payload) {
        statusItems.push({ item, action });
      }
    }
  }

  if (mode === 'sandbox') {
    const batchRequestId = `tgo-sim-${crypto.randomUUID()}`;
    const generatedPayload = {
      batchPriceRequests: [],
      statusUpdates: statusItems.map(({ item, action }) => ({
        endpoint: action.endpoint,
        method: 'PUT',
        body: action.payload,
        productId: item.productId,
      })),
    };

    for (let i = 0; i < pricePayloads.length; i += MAX_BATCH_PRICE_ITEMS) {
      const chunk = pricePayloads.slice(i, i + MAX_BATCH_PRICE_ITEMS).map((p) => p.payload);
      generatedPayload.batchPriceRequests.push({
        endpoint: `/integrator/product/meal/suppliers/${supplierId || '<supplierId>'}/products/price`,
        method: 'POST',
        body: { items: chunk },
        simulatedBatchRequestId: batchRequestId,
      });
    }

    for (const item of apiItems) {
      if (item.productId != null) syncedProductIds.push(item.productId);
    }

    logs.push({
      level: 'info',
      step: 'sandbox_simulation',
      message: `Sandbox simülasyonu tamamlandı: ${pricePayloads.length} fiyat, ${statusItems.length} durum güncellemesi (batchRequestId=${batchRequestId}), ${panelItems.length} panel moderasyonu bekliyor.`,
    });

    return {
      ok: true,
      platform: platformKey,
      mode: 'sandbox',
      remoteJobId: batchRequestId,
      syncedProductIds,
      panelPendingProductIds,
      panelInstructions: panelItems.map((i) => ({
        productId: i.productId,
        sku: i.sku,
        name: i.name,
        portalUrl: capabilities.portalUrl,
        reason: i.reason,
        panelActions: i.panelActions,
      })),
      failedItems,
      logs,
      generatedPayload,
    };
  }

  const ssrf = validateExternalUrlSsrf(baseUrl);
  if (!ssrf.ok) {
    const errMsg = `Güvenlik politikası: Canlı modda iç/özel ağ baseUrl engellendi (${ssrf.reason}).`;
    for (const item of apiItems) {
      failedItems.push({ productId: item.productId, sku: item.sku, name: item.name, error: errMsg });
    }
    return {
      ok: false,
      platform: platformKey,
      mode: 'live',
      remoteJobId: null,
      syncedProductIds: [],
      panelPendingProductIds,
      failedItems,
      logs: [{ level: 'error', step: 'ssrf_check', message: errMsg }],
      generatedPayload: plan.generatedPayloadPreview,
    };
  }

  const credCheck = hasLiveCredentials(config);
  if (!credCheck.ok && apiItems.length > 0) {
    for (const item of apiItems) {
      failedItems.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        error: `Eksik kimlik bilgisi: ${credCheck.missing.join(', ')}`,
      });
    }
    return {
      ok: false,
      platform: platformKey,
      mode: 'live',
      remoteJobId: null,
      syncedProductIds: [],
      panelPendingProductIds,
      failedItems,
      logs: [
        {
          level: 'error',
          step: 'credentials_check',
          message: `Trendyol Go canlı yayın iptal edildi: ${credCheck.missing.join(', ')} eksik.`,
        },
      ],
      generatedPayload: plan.generatedPayloadPreview,
    };
  }

  const headers = buildHeaders(config);
  const encSupplierId = encodeURIComponent(supplierId);
  const encStoreId = encodeURIComponent(storeId);
  const batchIds = [];
  const generatedPayload = { batchPriceRequests: [], statusUpdates: [] };
  const itemFailureMap = new Map();

  for (let i = 0; i < pricePayloads.length; i += MAX_BATCH_PRICE_ITEMS) {
    const chunkEntries = pricePayloads.slice(i, i + MAX_BATCH_PRICE_ITEMS);
    const body = { items: chunkEntries.map((c) => c.payload) };
    const priceUrl = `${baseUrl}/integrator/product/meal/suppliers/${encSupplierId}/products/price`;
    generatedPayload.batchPriceRequests.push({ endpoint: priceUrl, body });

    try {
      const res = await requestWithRetry(
        priceUrl,
        { method: 'POST', headers, body: JSON.stringify(body) },
        { timeoutMs, max409Retries: 3 }
      );

      if (!res.ok) {
        const errMsg = `Fiyat toplu güncelleme hatası (HTTP ${res.status}): ${JSON.stringify(res.data)}`;
        logs.push({ level: 'error', step: 'batch_price_update', message: errMsg });
        for (const entry of chunkEntries) {
          itemFailureMap.set(entry.productId, errMsg);
        }
        continue;
      }

      const batchRequestId = res.data?.batchRequestId || res.data?.id || null;
      if (batchRequestId) {
        batchIds.push(batchRequestId);
        const pollUrl = `${baseUrl}/integrator/product/meal/suppliers/${encSupplierId}/batch-requests/${encodeURIComponent(batchRequestId)}`;
        let batchStatus = null;
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await sleep(450 + attempt * 350);
          const pollRes = await requestWithRetry(
            pollUrl,
            { method: 'GET', headers },
            { timeoutMs, max409Retries: 1 }
          );
          if (pollRes.ok && pollRes.data) {
            batchStatus = pollRes.data;
            const statusText = String(pollRes.data.status || '').toUpperCase();
            if (statusText === 'COMPLETED' || statusText === 'FAILED') {
              break;
            }
          }
        }
        logs.push({
          level: 'info',
          step: 'batch_price_poll',
          message: `Batch ${batchRequestId} durumu: ${batchStatus?.status || 'SUBMITTED'}`,
          batchStatus,
        });

        const failedRemoteIds = new Set();
        if (Array.isArray(batchStatus?.items)) {
          for (const bi of batchStatus.items) {
            if (
              bi?.status === 'FAILED' ||
              (Array.isArray(bi?.failureReasons) && bi.failureReasons.length > 0)
            ) {
              const failedProdId = String(bi?.requestItem?.productId ?? bi?.productId ?? '');
              failedRemoteIds.add(failedProdId);
            }
          }
        }
        for (const entry of chunkEntries) {
          if (failedRemoteIds.has(String(entry.payload.productId))) {
            itemFailureMap.set(entry.productId, `Trendyol batch hatası (${batchRequestId})`);
          }
        }
      }
    } catch (err) {
      const msg = `Fiyat güncelleme ağ hatası: ${err?.message || String(err)}`;
      logs.push({ level: 'error', step: 'batch_price_update', message: msg });
      for (const entry of chunkEntries) {
        itemFailureMap.set(entry.productId, msg);
      }
    }
    await sleep(150);
  }

  for (const { item, action } of statusItems) {
    const extId = encodeURIComponent(String(item.externalProductId));
    const statusUrl = `${baseUrl}/integrator/product/meal/suppliers/${encSupplierId}/stores/${encStoreId}/products/${extId}/status`;
    generatedPayload.statusUpdates.push({ endpoint: statusUrl, body: action.payload });

    try {
      const res = await requestWithRetry(
        statusUrl,
        { method: 'PUT', headers, body: JSON.stringify(action.payload) },
        { timeoutMs, max409Retries: 3 }
      );
      if (!res.ok) {
        const msg = `Durum güncelleme hatası (HTTP ${res.status}): ${JSON.stringify(res.data)}`;
        itemFailureMap.set(item.productId, msg);
        logs.push({ level: 'error', step: 'status_update', productId: item.productId, message: msg });
      } else {
        logs.push({
          level: 'info',
          step: 'status_update',
          productId: item.productId,
          message: `${item.name} -> ${action.payload.status} (retry=${res.retries})`,
        });
      }
    } catch (err) {
      const msg = `Durum güncelleme ağ hatası: ${err?.message || String(err)}`;
      itemFailureMap.set(item.productId, msg);
      logs.push({ level: 'error', step: 'status_update', productId: item.productId, message: msg });
    }
    await sleep(120);
  }

  for (const item of apiItems) {
    if (itemFailureMap.has(item.productId)) {
      failedItems.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        error: itemFailureMap.get(item.productId),
      });
    } else if (item.productId != null) {
      syncedProductIds.push(item.productId);
    }
  }

  return {
    ok: failedItems.length === 0,
    platform: platformKey,
    mode: 'live',
    remoteJobId: batchIds[0] || null,
    remoteJobIds: batchIds,
    syncedProductIds,
    panelPendingProductIds,
    panelInstructions: panelItems.map((i) => ({
      productId: i.productId,
      sku: i.sku,
      name: i.name,
      portalUrl: capabilities.portalUrl,
      reason: i.reason,
      panelActions: i.panelActions,
    })),
    failedItems,
    logs,
    generatedPayload,
  };
}

export function exportPortalPayload(products = [], platformConfig = {}, format = 'csv') {
  const config = getConfigObject(platformConfig);
  const normalized = (Array.isArray(products) ? products : []).map((p) =>
    normalizeProduct(p, platformConfig)
  );

  if (String(format).toLowerCase() === 'json') {
    return {
      platform: platformKey,
      format: 'json',
      filename: 'trendyol-go-menu.json',
      contentType: 'application/json; charset=utf-8',
      content: JSON.stringify(
        {
          platform: platformKey,
          supplierId: config.supplierId || null,
          storeId: config.storeId || null,
          portalUrl: capabilities.portalUrl,
          exportedAt: new Date().toISOString(),
          items: normalized.map((item) => ({
            sku: item.sku,
            externalProductId: item.externalProductId,
            name: item.name,
            categoryName: item.categoryName,
            sellingPrice: item.effectivePrice,
            status: item.isActive ? 'ACTIVE' : 'PASSIVE',
            description: item.description,
            removableIngredients: extractRemovableIngredientsText(item),
          })),
        },
        null,
        2
      ),
    };
  }

  const header = [
    'SKU',
    'Ürün Adı',
    'Kategori',
    'Satış Fiyatı',
    'Durum',
    'Açıklama',
    'Çıkarılacak Malzemeler',
  ].join(';');

  const rows = normalized.map((item) =>
    [
      escapeCsvCell(item.sku),
      escapeCsvCell(item.name),
      escapeCsvCell(item.categoryName),
      escapeCsvCell(formatTurkishPrice(item.effectivePrice)),
      escapeCsvCell(item.isActive ? 'ACTIVE' : 'PASSIVE'),
      escapeCsvCell(item.description),
      escapeCsvCell(extractRemovableIngredientsText(item)),
    ].join(';')
  );

  return {
    platform: platformKey,
    format: 'csv',
    filename: 'trendyol-go-menu.csv',
    contentType: 'text/csv; charset=utf-8',
    content: `\uFEFF${[header, ...rows].join('\n')}`,
  };
}

export const trendyolGoAdapter = {
  platformKey,
  displayName,
  capabilities,
  buildDiffPlan,
  testConnection,
  publish,
  exportPortalPayload,
};

export default trendyolGoAdapter;
