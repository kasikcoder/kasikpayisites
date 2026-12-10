import crypto from 'node:crypto';
import { decryptMigrosPayload, encryptMigrosPayload } from '../crypto.mjs';
import {
  computeItemSyncHash,
  computePlatformPrice,
  computeStructuralHash,
} from '../pricing.mjs';
import { validateExternalUrlSsrf } from '../security.mjs';

export const platformKey = 'migros_yemek';
export const displayName = 'Migros Yemek';

export const capabilities = {
  platformKey,
  displayName,
  supportsFullCatalogPush: false,
  supportsPriceApi: true,
  supportsStatusApi: true,
  supportsModifierStatusApi: true,
  selfIntegrationAllowed: false,
  portalUrl: 'https://restoran.migrosonline.com',
  moderationNotes:
    'Migros Yemek API (XApiKey + Rijndael/AES şifreli gövde) yalnızca mevcut eşlenmiş ürünlerin toplu fiyatını (UpdateBatchPrice), ürün durumunu (UpdateProductStatusByStoreId) ve opsiyon aktif/pasif durumunu anlık güncelleyebilir. Yeni ürün, kategori, açıklama, görsel ve opsiyon grubu değişiklikleri restoran.migrosonline.com paneli ve Migros operasyon onayı gerektirir.',
};

const TEST_BASE_URL = 'https://test.gourmet.migrosonline.com';
const PROD_BASE_URL = 'https://gourmet.migrosonline.com';
const DEFAULT_TIMEOUT_MS = 12000;
const SANDBOX_FALLBACK_AES_KEY = 'kasikpayi-migros-sandbox-preview';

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
  const env = String(config.environment ?? config.env ?? 'test').toLowerCase();
  return env === 'prod' || env === 'production' ? PROD_BASE_URL : TEST_BASE_URL;
}

function getAesOptions(config = {}) {
  return {
    algorithm: config.aesAlgorithm || 'aes-256-cbc',
    ivMode: config.ivMode || 'zero',
  };
}

function wrapMigrosBody(payload, config = {}, { allowSandboxFallback = false } = {}) {
  const secretKey = String(config.secretKey || '').trim();
  const aesOptions = getAesOptions(config);
  if (secretKey) {
    return {
      encrypted: true,
      sandboxDemoKeyUsed: false,
      body: encryptMigrosPayload(payload, secretKey, aesOptions),
    };
  }
  if (allowSandboxFallback) {
    return {
      encrypted: true,
      sandboxDemoKeyUsed: true,
      body: encryptMigrosPayload(payload, SANDBOX_FALLBACK_AES_KEY, aesOptions),
    };
  }
  return {
    encrypted: false,
    sandboxDemoKeyUsed: false,
    body: payload,
  };
}

function unwrapMigrosResponse(data, config = {}) {
  const secretKey = String(config.secretKey || '').trim();
  if (
    secretKey &&
    data &&
    typeof data === 'object' &&
    'value' in data &&
    typeof data.value === 'string'
  ) {
    try {
      return decryptMigrosPayload(data, secretKey, getAesOptions(config));
    } catch {
      return data;
    }
  }
  return data;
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

  const externalMenuItemId =
    mapping.externalMenuItemId ??
    mapping.external_menu_item_id ??
    metadata.menuItemId ??
    metadata.externalMenuItemId ??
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
    externalProductId:
      externalProductId != null && String(externalProductId).trim() !== ''
        ? String(externalProductId)
        : null,
    externalMenuItemId:
      externalMenuItemId != null && String(externalMenuItemId).trim() !== ''
        ? String(externalMenuItemId)
        : null,
    discountedPrice:
      metadata.discountedPrice != null ? Number(metadata.discountedPrice) : effectivePrice,
    optionStatusUpdates: Array.isArray(metadata.optionStatusUpdates)
      ? metadata.optionStatusUpdates
      : [],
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
  if (!config.apiKey) missing.push('apiKey');
  if (!config.storeId) missing.push('storeId');
  if (!config.storeGroupId) missing.push('storeGroupId');
  if (!config.menuId) missing.push('menuId');
  return { ok: missing.length === 0, missing };
}

function toNumericIfPossible(value) {
  if (typeof value === 'number') return value;
  const str = String(value ?? '').trim();
  return /^\d+$/.test(str) ? Number(str) : str;
}

function toMigrosPriceAmount(tlPrice, config = {}) {
  const num = Number(tlPrice || 0);
  if (String(config.priceUnit || '').toLowerCase() === 'tl') {
    return Number(num.toFixed(2));
  }
  return Math.round((num + Number.EPSILON) * 100);
}

function buildHeaders(config = {}) {
  return {
    XApiKey: String(config.apiKey || '').trim(),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

async function postMigros(baseUrl, path, payload, config = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const url = `${baseUrl}${path}`;
  const wrapped = wrapMigrosBody(payload, config, { allowSandboxFallback: false });
  const started = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(config),
    body: JSON.stringify(wrapped.body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text };
  }
  const unwrapped = unwrapMigrosResponse(parsed, config);
  return {
    ok: res.ok,
    status: res.status,
    data: unwrapped,
    encryptedRequest: wrapped.encrypted,
    latencyMs: Date.now() - started,
  };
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
  const storeId = toNumericIfPossible(config.storeId || 0);
  const storeGroupId = toNumericIfPossible(config.storeGroupId || 0);
  const menuId = toNumericIfPossible(config.menuId || 0);

  const items = [];
  const batchPrices = [];

  for (const product of Array.isArray(products) ? products : []) {
    const norm = normalizeProduct(product, platformConfig);
    const changeKind = classifyChange(norm);

    let deliveryChannel = 'none';
    let reason = 'Değişiklik yok; son senkronizasyonla aynı.';
    const apiActions = [];
    const panelActions = [];

    if (changeKind === 'unchanged') {
      deliveryChannel = 'none';
    } else if (changeKind === 'new_item' || changeKind === 'structural') {
      deliveryChannel = 'panel_required';
      reason =
        changeKind === 'new_item'
          ? 'Migros Yemek API yeni ürün oluşturmayı desteklemez; restoran.migrosonline.com panelinden eklenip Migros operasyon onayından geçmelidir.'
          : 'Kategori, ürün adı, açıklama, görsel veya opsiyon grubu değişiklikleri restoran.migrosonline.com paneli ve Migros operasyon onayı gerektirir.';
      panelActions.push({
        type: changeKind === 'new_item' ? 'create_product_in_portal' : 'update_content_in_portal',
        portalUrl: capabilities.portalUrl,
        externalProductId: norm.externalProductId,
        externalMenuItemId: norm.externalMenuItemId,
        fields: {
          sku: norm.sku,
          name: norm.name,
          categoryName: norm.categoryName,
          effectivePrice: norm.effectivePrice,
          description: norm.description,
          imageFile: norm.imageFile,
        },
      });
    } else {
      const priceDiffers =
        norm.lastSyncedPrice == null || Number(norm.lastSyncedPrice) !== Number(norm.effectivePrice);
      const activeDiffers =
        norm.lastSyncedActive == null || Boolean(norm.lastSyncedActive) !== Boolean(norm.isActive);
      const hasProductId = Boolean(norm.externalProductId);
      const hasMenuItemId = Boolean(norm.externalMenuItemId);

      const canUpdateLive =
        mode === 'live' &&
        credCheck.ok &&
        hasProductId &&
        (!priceDiffers || hasMenuItemId);

      if (mode === 'live' && !canUpdateLive) {
        deliveryChannel = 'panel_required';
        if (!credCheck.ok) {
          reason = `Canlı Migros Yemek kimlik bilgileri eksik: ${credCheck.missing.join(', ')}`;
        } else if (!hasProductId) {
          reason =
            'Ürünün Migros productId (remoteItemId) eşleşmesi eksik; önce GetMenuDetailsByStoreAndStoreGroupId ile eşlenmelidir.';
        } else {
          reason =
            'UpdateBatchPrice çağrısı için ürünün menuItemId eşleşmesi eksik; önce menü detayından menuItemId eşlenmelidir.';
        }
        panelActions.push({
          type: 'map_migros_ids_or_update_portal',
          portalUrl: capabilities.portalUrl,
          missingCredentials: credCheck.missing,
          missingProductId: !hasProductId,
          missingMenuItemId: priceDiffers && !hasMenuItemId,
        });
      } else {
        deliveryChannel = mode === 'live' ? 'api_realtime' : 'sandbox_sim';
        reason =
          mode === 'live'
            ? 'Fiyat / ürün durumu değişikliği Migros Yemek API ile anlık yayınlanabilir.'
            : 'Sandbox modu: Migros Yemek AES şifreli fiyat / durum isteği simüle edilir.';

        const targetProdId = toNumericIfPossible(norm.externalProductId || `SIM-${norm.sku}`);
        const targetMenuItemId = toNumericIfPossible(
          norm.externalMenuItemId || `SIM-MI-${norm.sku}`
        );

        if (priceDiffers || !activeDiffers) {
          const priceEntry = {
            menuItemId: targetMenuItemId,
            productId: targetProdId,
            defaultPrimaryPrice: toMigrosPriceAmount(norm.effectivePrice, config),
            defaultPrimaryDiscountedPrice: toMigrosPriceAmount(norm.discountedPrice, config),
          };
          batchPrices.push(priceEntry);
          apiActions.push({
            type: 'update_batch_price',
            method: 'POST',
            endpoint: '/Menu/UpdateBatchPrice',
            payload: priceEntry,
          });
        }

        if (activeDiffers) {
          apiActions.push({
            type: 'update_product_status',
            method: 'POST',
            endpoint: '/Menu/UpdateProductStatusByStoreId',
            payload: {
              storeId,
              productId: targetProdId,
              status: norm.isActive ? 'ACTIVE' : 'PASSIVE',
            },
          });
        }

        for (const optUpdate of norm.optionStatusUpdates) {
          if (optUpdate?.optionItemId != null) {
            const activate = optUpdate.isActive !== false;
            apiActions.push({
              type: 'option_item_status',
              method: 'POST',
              endpoint: activate
                ? '/OptionItem/ActivateOptionItemStatusByStore'
                : '/OptionItem/DeActivateOptionItemStatusByStore',
              payload: {
                storeId,
                optionItemId: toNumericIfPossible(optUpdate.optionItemId),
              },
            });
          }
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
      externalMenuItemId: norm.externalMenuItemId,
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
  const sandboxSim = items.filter(
    (i) => i.changeKind !== 'unchanged' && i.deliveryChannel === 'sandbox_sim'
  ).length;

  const plaintextBatchPreview = {
    storeId,
    storeGroupId,
    menuId,
    prices: batchPrices,
  };
  const encryptedPreview = wrapMigrosBody(plaintextBatchPreview, config, {
    allowSandboxFallback: mode === 'sandbox',
  });

  return {
    platform: platformKey,
    mode,
    canPublishRealtime: mode === 'live' && credCheck.ok && apiRealtime > 0,
    summary: {
      total: items.length,
      unchanged,
      apiRealtime,
      panelRequired,
      sandboxSim,
    },
    items,
    generatedPayloadPreview: {
      baseUrl: resolveBaseUrl(config),
      endpoint: '/Menu/UpdateBatchPrice',
      plaintextPayload: plaintextBatchPreview,
      encryptedEnvelope: encryptedPreview.body,
      sandboxDemoKeyUsed: encryptedPreview.sandboxDemoKeyUsed,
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
    const probePayload = {
      storeId: toNumericIfPossible(config.storeId || 23000000100358),
      storeGroupId: toNumericIfPossible(config.storeGroupId || 213),
    };
    const encryptedProbe = wrapMigrosBody(probePayload, config, { allowSandboxFallback: true });
    const roundtripOk = Boolean(encryptedProbe.body?.value);

    return {
      ok: true,
      mode: 'sandbox',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'test'),
      baseUrl,
      statusCode: 200,
      latencyMs: 11,
      message:
        'Migros Yemek Sandbox bağlantısı ve Rijndael/AES şifreleme zarfı ({ value }) doğrulandı.',
      capabilities,
      diagnostics: {
        headerAuth: 'XApiKey',
        aesAlgorithm: getAesOptions(config).algorithm,
        ivMode: getAesOptions(config).ivMode,
        aesEnvelopeVerified: roundtripOk,
        hasSecretKey: Boolean(config.secretKey),
        menuEndpoint: `${baseUrl}/Menu/GetMenuDetailsByStoreAndStoreGroupId`,
        encryptedProbePreview: encryptedProbe.body,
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
      environment: String(config.environment ?? config.env ?? 'test'),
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
      environment: String(config.environment ?? config.env ?? 'test'),
      baseUrl,
      statusCode: 400,
      latencyMs: 0,
      message: `Canlı bağlantı testi için eksik alanlar var: ${credCheck.missing.join(', ')}`,
      missingFields: credCheck.missing,
      details: {},
    };
  }

  try {
    const res = await postMigros(
      baseUrl,
      '/Menu/GetMenuDetailsByStoreAndStoreGroupId',
      {
        storeId: toNumericIfPossible(config.storeId),
        storeGroupId: toNumericIfPossible(config.storeGroupId),
      },
      config,
      timeoutMs
    );

    const menuItemsCount = Array.isArray(res.data?.data?.menuItems)
      ? res.data.data.menuItems.length
      : Array.isArray(res.data?.menuItems)
        ? res.data.menuItems.length
        : Array.isArray(res.data?.products)
          ? res.data.products.length
          : null;

    return {
      ok: res.ok,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'test'),
      baseUrl,
      statusCode: res.status,
      latencyMs: res.latencyMs,
      message: res.ok
        ? `Migros Yemek canlı menü sorgusu başarılı (${menuItemsCount ?? '?'} öğe).`
        : `Migros Yemek bağlantı hatası (HTTP ${res.status}).`,
      details: {
        encryptedRequest: res.encryptedRequest,
        menuItemsCount,
        response: res.data,
      },
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'test'),
      baseUrl,
      statusCode: 0,
      latencyMs: 0,
      message: `Migros Yemek bağlantı hatası: ${err?.message || String(err)}`,
      details: { error: err?.name || 'FetchError' },
    };
  }
}

export async function publish(planOrNull, products = [], platformConfig = {}) {
  const plan = planOrNull || buildDiffPlan(products, platformConfig);
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const baseUrl = resolveBaseUrl(config);
  const storeId = toNumericIfPossible(config.storeId || 0);
  const storeGroupId = toNumericIfPossible(config.storeGroupId || 0);
  const menuId = toNumericIfPossible(config.menuId || 0);
  const timeoutMs = Number(config.timeoutMs) || DEFAULT_TIMEOUT_MS;

  const targetItems = plan.items.filter(
    (i) => i.deliveryChannel === 'api_realtime' || i.deliveryChannel === 'sandbox_sim'
  );
  const panelItems = plan.items.filter((i) => i.deliveryChannel === 'panel_required');
  const panelPendingProductIds = panelItems.map((i) => i.productId).filter((id) => id != null);

  const syncedProductIds = [];
  const failedItems = [];
  const logs = [];

  const priceEntries = [];
  const statusCalls = [];
  const optionCalls = [];

  for (const item of targetItems) {
    for (const action of item.apiActions || []) {
      if (action.type === 'update_batch_price') {
        priceEntries.push({ item, payload: action.payload });
      } else if (action.type === 'update_product_status') {
        statusCalls.push({ item, payload: action.payload });
      } else if (action.type === 'option_item_status') {
        optionCalls.push({ item, endpoint: action.endpoint, payload: action.payload });
      }
    }
  }

  const batchPlaintext = {
    storeId,
    storeGroupId,
    menuId,
    prices: priceEntries.map((e) => e.payload),
  };

  if (mode === 'sandbox') {
    const simJobId = `migros-sim-${crypto.randomUUID()}`;
    const encryptedBatch = wrapMigrosBody(batchPlaintext, config, { allowSandboxFallback: true });
    const encryptedStatuses = statusCalls.map((s) => ({
      productId: s.item.productId,
      endpoint: '/Menu/UpdateProductStatusByStoreId',
      plaintext: s.payload,
      encryptedEnvelope: wrapMigrosBody(s.payload, config, { allowSandboxFallback: true }).body,
    }));

    for (const item of targetItems) {
      if (item.productId != null) syncedProductIds.push(item.productId);
    }

    logs.push({
      level: 'info',
      step: 'sandbox_simulation',
      message: `Migros Yemek Sandbox simülasyonu: ${priceEntries.length} fiyat, ${statusCalls.length} ürün durumu, ${optionCalls.length} opsiyon durumu AES zarfı ile üretildi; ${panelItems.length} kalem portal onayı bekliyor.`,
    });

    return {
      ok: true,
      platform: platformKey,
      mode: 'sandbox',
      remoteJobId: simJobId,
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
      generatedPayload: {
        batchPrice: {
          endpoint: '/Menu/UpdateBatchPrice',
          plaintext: batchPlaintext,
          encryptedEnvelope: encryptedBatch.body,
          sandboxDemoKeyUsed: encryptedBatch.sandboxDemoKeyUsed,
        },
        statusUpdates: encryptedStatuses,
        optionUpdates: optionCalls.map((o) => ({
          endpoint: o.endpoint,
          plaintext: o.payload,
          encryptedEnvelope: wrapMigrosBody(o.payload, config, { allowSandboxFallback: true }).body,
        })),
      },
    };
  }

  const ssrf = validateExternalUrlSsrf(baseUrl);
  if (!ssrf.ok) {
    const errMsg = `Güvenlik politikası: Canlı modda iç/özel ağ baseUrl engellendi (${ssrf.reason}).`;
    for (const item of targetItems) {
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
  if (!credCheck.ok && targetItems.length > 0) {
    for (const item of targetItems) {
      failedItems.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        error: `Eksik Migros kimlik bilgisi: ${credCheck.missing.join(', ')}`,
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
          message: `Migros Yemek canlı yayın iptal edildi: ${credCheck.missing.join(', ')} eksik.`,
        },
      ],
      generatedPayload: plan.generatedPayloadPreview,
    };
  }

  const itemFailureMap = new Map();
  const jobId = `migros-${Date.now()}`;
  const generatedPayload = { batchPrice: null, statusUpdates: [], optionUpdates: [] };

  if (priceEntries.length > 0) {
    const wrappedBatch = wrapMigrosBody(batchPlaintext, config, { allowSandboxFallback: false });
    generatedPayload.batchPrice = {
      endpoint: `${baseUrl}/Menu/UpdateBatchPrice`,
      encrypted: wrappedBatch.encrypted,
      body: wrappedBatch.body,
    };

    try {
      const res = await postMigros(
        baseUrl,
        '/Menu/UpdateBatchPrice',
        batchPlaintext,
        config,
        timeoutMs
      );
      if (!res.ok) {
        const msg = `UpdateBatchPrice hatası (HTTP ${res.status}): ${JSON.stringify(res.data)}`;
        logs.push({ level: 'error', step: 'update_batch_price', message: msg });
        for (const entry of priceEntries) {
          itemFailureMap.set(entry.item.productId, msg);
        }
      } else {
        logs.push({
          level: 'info',
          step: 'update_batch_price',
          message: `${priceEntries.length} ürün fiyatı UpdateBatchPrice ile güncellendi.`,
          response: res.data,
        });
      }
    } catch (err) {
      const msg = `UpdateBatchPrice ağ hatası: ${err?.message || String(err)}`;
      logs.push({ level: 'error', step: 'update_batch_price', message: msg });
      for (const entry of priceEntries) {
        itemFailureMap.set(entry.item.productId, msg);
      }
    }
    await sleep(120);
  }

  for (const s of statusCalls) {
    const wrappedStatus = wrapMigrosBody(s.payload, config, { allowSandboxFallback: false });
    generatedPayload.statusUpdates.push({
      endpoint: `${baseUrl}/Menu/UpdateProductStatusByStoreId`,
      encrypted: wrappedStatus.encrypted,
      body: wrappedStatus.body,
    });

    try {
      const res = await postMigros(
        baseUrl,
        '/Menu/UpdateProductStatusByStoreId',
        s.payload,
        config,
        timeoutMs
      );
      if (!res.ok) {
        const msg = `UpdateProductStatusByStoreId hatası (HTTP ${res.status}): ${JSON.stringify(res.data)}`;
        itemFailureMap.set(s.item.productId, msg);
        logs.push({
          level: 'error',
          step: 'update_product_status',
          productId: s.item.productId,
          message: msg,
        });
      } else {
        logs.push({
          level: 'info',
          step: 'update_product_status',
          productId: s.item.productId,
          message: `${s.item.name} -> ${s.payload.status}`,
        });
      }
    } catch (err) {
      const msg = `UpdateProductStatusByStoreId ağ hatası: ${err?.message || String(err)}`;
      itemFailureMap.set(s.item.productId, msg);
      logs.push({
        level: 'error',
        step: 'update_product_status',
        productId: s.item.productId,
        message: msg,
      });
    }
    await sleep(100);
  }

  for (const o of optionCalls) {
    const wrappedOpt = wrapMigrosBody(o.payload, config, { allowSandboxFallback: false });
    generatedPayload.optionUpdates.push({
      endpoint: `${baseUrl}${o.endpoint}`,
      encrypted: wrappedOpt.encrypted,
      body: wrappedOpt.body,
    });
    try {
      const res = await postMigros(baseUrl, o.endpoint, o.payload, config, timeoutMs);
      if (!res.ok) {
        logs.push({
          level: 'warn',
          step: 'option_item_status',
          productId: o.item.productId,
          message: `Opsiyon durum güncellemesi başarısız (HTTP ${res.status}): ${JSON.stringify(res.data)}`,
        });
      }
    } catch (err) {
      logs.push({
        level: 'warn',
        step: 'option_item_status',
        productId: o.item.productId,
        message: `Opsiyon durum güncellemesi ağ hatası: ${err?.message || String(err)}`,
      });
    }
    await sleep(80);
  }

  for (const item of targetItems) {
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
    remoteJobId: jobId,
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
    const batchPayload = {
      storeId: toNumericIfPossible(config.storeId || 0),
      storeGroupId: toNumericIfPossible(config.storeGroupId || 0),
      menuId: toNumericIfPossible(config.menuId || 0),
      prices: normalized
        .filter((i) => i.externalProductId && i.externalMenuItemId)
        .map((i) => ({
          menuItemId: toNumericIfPossible(i.externalMenuItemId),
          productId: toNumericIfPossible(i.externalProductId),
          defaultPrimaryPrice: toMigrosPriceAmount(i.effectivePrice, config),
          defaultPrimaryDiscountedPrice: toMigrosPriceAmount(i.discountedPrice, config),
        })),
    };
    const encryptedEnvelope = config.secretKey
      ? encryptMigrosPayload(batchPayload, config.secretKey, getAesOptions(config))
      : null;

    return {
      platform: platformKey,
      format: 'json',
      filename: 'migros-yemek-menu.json',
      contentType: 'application/json; charset=utf-8',
      content: JSON.stringify(
        {
          platform: platformKey,
          portalUrl: capabilities.portalUrl,
          exportedAt: new Date().toISOString(),
          batchPricePayload: batchPayload,
          encryptedBatchPriceEnvelope: encryptedEnvelope,
          items: normalized.map((item) => ({
            sku: item.sku,
            name: item.name,
            categoryName: item.categoryName,
            effectivePriceTl: item.effectivePrice,
            priceKurus: toMigrosPriceAmount(item.effectivePrice, config),
            status: item.isActive ? 'ACTIVE' : 'PASSIVE',
            productId: item.externalProductId,
            menuItemId: item.externalMenuItemId,
            description: item.description,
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
    'Fiyat (TL)',
    'Fiyat (Kuruş)',
    'Durum',
    'Migros Product ID',
    'Migros MenuItem ID',
    'Açıklama',
  ].join(';');

  const rows = normalized.map((item) =>
    [
      escapeCsvCell(item.sku),
      escapeCsvCell(item.name),
      escapeCsvCell(item.categoryName),
      escapeCsvCell(formatTurkishPrice(item.effectivePrice)),
      escapeCsvCell(toMigrosPriceAmount(item.effectivePrice, config)),
      escapeCsvCell(item.isActive ? 'ACTIVE' : 'PASSIVE'),
      escapeCsvCell(item.externalProductId || ''),
      escapeCsvCell(item.externalMenuItemId || ''),
      escapeCsvCell(item.description),
    ].join(';')
  );

  return {
    platform: platformKey,
    format: 'csv',
    filename: 'migros-yemek-menu.csv',
    contentType: 'text/csv; charset=utf-8',
    content: `\uFEFF${[header, ...rows].join('\n')}`,
  };
}

export const migrosYemekAdapter = {
  platformKey,
  displayName,
  capabilities,
  buildDiffPlan,
  testConnection,
  publish,
  exportPortalPayload,
};

export default migrosYemekAdapter;
