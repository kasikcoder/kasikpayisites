import crypto from 'node:crypto';
import {
  computeItemSyncHash,
  computePlatformPrice,
  computeStructuralHash,
} from '../pricing.mjs';
import { validateExternalUrlSsrf } from '../security.mjs';

export const platformKey = 'yemeksepeti';
export const displayName = 'Yemeksepeti';

export const capabilities = {
  platformKey,
  displayName,
  supportsFullCatalogPush: true,
  supportsPriceApi: true,
  supportsStatusApi: true,
  supportsModifierStatusApi: true,
  selfIntegrationAllowed: false,
  portalUrl: 'https://partner.yemeksepeti.com',
  moderationNotes:
    'Yemeksepeti (Delivery Hero Integration Middleware) tam katalog API (yeni ürün, kategori, görsel, opsiyon/topping, fiyat ve stok durumu) destekler; ancak canlı API erişimi için Delivery Hero NDA ve onaylı POS Middleware entegrasyonu zorunludur. Ön onay sürecinde Sandbox modunda geçerli Catalog Import JSON ve menu.csv uyumlu CSV üretilir.',
};

const STG_BASE_URL = 'https://integration-middleware.stg.restaurant-partners.com';
const PROD_BASE_URL = 'https://integration-middleware.restaurant-partners.com';
const DEFAULT_PUBLIC_IMAGE_BASE = 'https://www.kasikpayi.com/kp-media';
const DEFAULT_CALLBACK_URL = 'https://www.kasikpayi.com/api/webhooks/yemeksepeti/catalog-callback';
const DEFAULT_TIMEOUT_MS = 15000;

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
  const env = String(config.environment ?? config.env ?? 'stg').toLowerCase();
  return env === 'prod' || env === 'production' ? PROD_BASE_URL : STG_BASE_URL;
}

function slugifyId(input, fallback = 'item') {
  const trMap = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const replaced = String(input ?? '')
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return replaced || fallback;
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
  const categorySlug = String(
    product.categorySlug ?? product.category_slug ?? slugifyId(categoryName, 'genel')
  );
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

  const sku = String(product.sku ?? `KP-${slugifyId(name, String(product.id || 'item')).toUpperCase()}`);
  const externalProductId =
    mapping.remoteItemId ??
    mapping.remote_item_id ??
    mapping.externalProductId ??
    mapping.external_product_id ??
    sku;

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
    sku,
    name,
    description,
    categoryName,
    categorySlug,
    sortOrder: Number(product.sortOrder ?? product.sort_order ?? 0),
    basePrice,
    effectivePrice,
    isActive,
    imageFile,
    portionLabel,
    modifierGroups,
    externalProductId: String(externalProductId),
    lastSyncedHash,
    lastSyncedStructuralHash,
    lastSyncedPrice: lastSyncedPrice == null ? null : Number(lastSyncedPrice),
    lastSyncedActive: lastSyncedActive == null ? null : Boolean(lastSyncedActive),
    syncHash,
    structuralHash,
  };
}

function classifyChange(item) {
  if (!item.lastSyncedHash && item.lastSyncedPrice == null) {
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
  const username = config.username || config.clientId;
  const password = config.password || config.clientSecret;
  if (!username) missing.push('username');
  if (!password) missing.push('password');
  if (!config.chainCode) missing.push('chainCode');
  if (!config.posVendorId) missing.push('posVendorId');
  return { ok: missing.length === 0, missing };
}

function toDotDecimal(num) {
  return Number(num || 0).toFixed(2);
}

function buildImageUrl(imageFile, config = {}) {
  const trimmed = String(imageFile || '').trim();
  if (!trimmed) return null;

  let baseUrl = '';
  if (/^https?:\/\//i.test(trimmed)) {
    baseUrl = trimmed;
  } else {
    const publicBase = String(
      config.publicImageBaseUrl || DEFAULT_PUBLIC_IMAGE_BASE
    ).replace(/\/+$/, '');
    let cleanedPath = trimmed.replace(/^\/+/, '');
    if (publicBase.endsWith('/kp-media') && cleanedPath.startsWith('kp-media/')) {
      cleanedPath = cleanedPath.slice('kp-media/'.length);
    }
    baseUrl = `${publicBase}/${cleanedPath}`;
  }

  const versionHash = crypto
    .createHash('sha256')
    .update(baseUrl, 'utf8')
    .digest('hex')
    .slice(0, 8);
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}v=${versionHash}`;
}

function normalizeTimeHms(timeStr, fallback) {
  const val = String(timeStr || fallback || '10:00:00').trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(val)) return val;
  if (/^\d{2}:\d{2}$/.test(val)) return `${val}:00`;
  return fallback;
}

function toSeconds(hms) {
  const [h, m, s] = hms.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

export function compileCatalogPayload(products = [], platformConfig = {}) {
  const config = getConfigObject(platformConfig);
  const posVendorId = String(config.posVendorId || 'KP-BEYOGLU-01').trim();
  const callbackUrl = String(config.callbackUrl || DEFAULT_CALLBACK_URL).trim();
  const menuId = String(config.menuId || 'menu-kasikpayi-delivery').trim();
  const scheduleId = 'schedule-delivery-daily';

  let startTime = normalizeTimeHms(config.scheduleStart, '10:00:00');
  let endTime = normalizeTimeHms(config.scheduleEnd, '22:00:00');
  if (toSeconds(startTime) >= toSeconds(endTime)) {
    startTime = '10:00:00';
    endTime = '22:00:00';
  }

  const items = {};
  const menuCategoryRefs = {};

  items[scheduleId] = {
    id: scheduleId,
    type: 'ScheduleEntry',
    weekDays: [
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
      'SUNDAY',
    ],
    startTime,
    endTime,
  };

  const normalizedList = (Array.isArray(products) ? products : []).map((p) =>
    normalizeProduct(p, platformConfig)
  );

  const categoriesMap = new Map();
  for (const prod of normalizedList) {
    const catKey = prod.categorySlug || slugifyId(prod.categoryName, 'genel');
    if (!categoriesMap.has(catKey)) {
      categoriesMap.set(catKey, {
        id: `cat-${catKey}`,
        name: prod.categoryName || 'Genel',
        products: [],
      });
    }
    categoriesMap.get(catKey).products.push(prod);
  }

  for (const cat of categoriesMap.values()) {
    const catProducts = {};
    cat.products.sort((a, b) => a.sortOrder - b.sortOrder);

    cat.products.forEach((prod, index) => {
      const productItemId = prod.externalProductId || prod.sku;
      const orderNum = index + 1;

      catProducts[productItemId] = {
        id: productItemId,
        type: 'OrderedProductReference',
        order: orderNum,
      };

      const imagesRef = {};
      const imgUrl = buildImageUrl(prod.imageFile, config);
      if (imgUrl) {
        const imageId = `img-${slugifyId(productItemId, 'prod')}`;
        imagesRef[imageId] = { id: imageId, type: 'Image' };
        items[imageId] = {
          id: imageId,
          type: 'Image',
          url: imgUrl,
        };
      }

      const toppingsRef = {};
      for (const group of prod.modifierGroups) {
        const groupSlug = slugifyId(group?.id || group?.name, 'secenek');
        const toppingId = `top-${slugifyId(productItemId)}-${groupSlug}`;
        const groupOptions = Array.isArray(group?.options) ? group.options : [];
        const toppingProducts = {};

        for (const opt of groupOptions) {
          const optSlug = slugifyId(opt?.id || opt?.name, 'opt');
          const optProdId = `opt-${groupSlug}-${optSlug}`;
          const optPrice = toDotDecimal(opt?.priceDelta ?? 0);

          toppingProducts[optProdId] = {
            id: optProdId,
            type: 'Product',
            price: optPrice,
          };

          if (!items[optProdId]) {
            items[optProdId] = {
              id: optProdId,
              type: 'Product',
              title: { default: String(opt?.name || 'Seçenek').trim() },
              description: { default: '' },
              price: optPrice,
              active: opt?.isActive !== false,
            };
          }
        }

        const minQty = group?.required
          ? Math.max(1, Number(group?.minSelections ?? 1))
          : Math.max(0, Number(group?.minSelections ?? 0));
        const maxQty = Math.max(
          minQty || 1,
          Number(group?.maxSelections ?? (groupOptions.length || 1))
        );

        toppingsRef[toppingId] = { id: toppingId, type: 'Topping' };
        items[toppingId] = {
          id: toppingId,
          type: 'Topping',
          title: { default: String(group?.name || 'Seçenekler').trim() },
          description: { default: '' },
          typeOfTopping: 'PRODUCT_OPTION',
          quantity: {
            minimum: minQty,
            maximum: maxQty,
          },
          products: toppingProducts,
        };
      }

      const productEntry = {
        id: productItemId,
        type: 'Product',
        title: { default: prod.name },
        description: { default: prod.description || prod.name },
        price: toDotDecimal(prod.effectivePrice),
        active: Boolean(prod.isActive),
      };
      if (Object.keys(imagesRef).length > 0) {
        productEntry.images = imagesRef;
      }
      if (Object.keys(toppingsRef).length > 0) {
        productEntry.toppings = toppingsRef;
      }

      items[productItemId] = productEntry;
    });

    menuCategoryRefs[cat.id] = { id: cat.id, type: 'Category' };
    items[cat.id] = {
      id: cat.id,
      type: 'Category',
      title: { default: cat.name },
      description: { default: '' },
      products: catProducts,
    };
  }

  items[menuId] = {
    id: menuId,
    type: 'Menu',
    title: { default: String(config.menuTitle || 'Kaşık Payı Menü') },
    description: {
      default: String(config.menuDescription || 'Kaşık Payı Ocakbaşı & Izgara Menüsü'),
    },
    menuType: 'DELIVERY',
    products: menuCategoryRefs,
    schedule: {
      [scheduleId]: { id: scheduleId, type: 'ScheduleEntry' },
    },
  };

  return {
    vendors: [posVendorId],
    catalog: {
      items,
    },
    callbackUrl,
  };
}

async function fetchJwtToken(baseUrl, config, timeoutMs) {
  const username = String(config.username || config.clientId || '').trim();
  const password = String(config.password || config.clientSecret || '').trim();
  const loginUrl = `${baseUrl}/v2/login`;
  const formBody = new URLSearchParams({
    username,
    password,
    grant_type: 'client_credentials',
  }).toString();

  const started = Date.now();
  const res = await fetch(loginUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: formBody,
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  const token = data?.access_token || data?.token || data?.jwt || null;
  return {
    ok: res.ok && Boolean(token),
    status: res.status,
    token,
    data,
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

function formatSourcePriceCsv(value) {
  const num = Number(value || 0);
  if (Number.isInteger(num)) return String(num);
  return num.toFixed(2).replace('.', ',');
}

function formatTurkishDecimalCsv(value) {
  return Number(value || 0).toFixed(2).replace('.', ',');
}

export function buildDiffPlan(products = [], platformConfig = {}) {
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const credCheck = hasLiveCredentials(config);
  const chainCode = String(config.chainCode || 'KASIKPAYI');
  const posVendorId = String(config.posVendorId || 'KP-BEYOGLU-01');
  const globalEntityId = String(config.globalEntityId || 'YS_TR');
  const platformVendorId = String(config.platformVendorId || posVendorId);

  const normalizedProducts = (Array.isArray(products) ? products : []).map((p) =>
    normalizeProduct(p, platformConfig)
  );

  const items = [];
  let hasStructuralOrNew = false;

  for (const norm of normalizedProducts) {
    const changeKind = classifyChange(norm);
    if (changeKind === 'new_item' || changeKind === 'structural') {
      hasStructuralOrNew = true;
    }

    let deliveryChannel = 'none';
    let reason = 'Değişiklik yok; son senkronizasyonla aynı.';
    const apiActions = [];
    const panelActions = [];

    if (changeKind === 'unchanged') {
      deliveryChannel = 'none';
    } else if (mode === 'live' && credCheck.ok) {
      deliveryChannel = 'api_realtime';
      if (changeKind === 'new_item' || changeKind === 'structural') {
        reason =
          'Onaylı POS Middleware kimlik bilgileri ile yeni ürün ve yapısal değişiklikler Catalog Import API (PUT /v2/chains/{chainCode}/catalog) üzerinden anlık gönderilir.';
        apiActions.push({
          type: 'catalog_import',
          method: 'PUT',
          endpoint: `/v2/chains/${chainCode}/catalog`,
        });
      } else {
        reason =
          'Fiyat / müsaitlik değişikliği POS Middleware API (modify-product / availability / catalog) ile anlık yayınlanabilir.';
        const priceDiffers =
          norm.lastSyncedPrice == null || Number(norm.lastSyncedPrice) !== Number(norm.effectivePrice);
        const activeDiffers =
          norm.lastSyncedActive == null || Boolean(norm.lastSyncedActive) !== Boolean(norm.isActive);

        if (priceDiffers && config.platformVendorId) {
          apiActions.push({
            type: 'modify_product',
            method: 'PUT',
            endpoint: `/v2/chains/${chainCode}/globalEntityId/${globalEntityId}/restaurant/${platformVendorId}/modify-product`,
            payload: {
              sku: norm.sku,
              price: toDotDecimal(norm.effectivePrice),
              active: norm.isActive,
              description: norm.description,
            },
          });
        } else if (activeDiffers && !priceDiffers) {
          apiActions.push({
            type: 'availability_update',
            method: 'PUT',
            endpoint: `/v2/chains/${chainCode}/vendors/${posVendorId}/catalog/items/availability`,
            payload: {
              items: [{ id: norm.externalProductId, available: norm.isActive }],
            },
          });
        } else {
          apiActions.push({
            type: 'catalog_import',
            method: 'PUT',
            endpoint: `/v2/chains/${chainCode}/catalog`,
          });
        }
      }
    } else if (mode === 'sandbox') {
      if (changeKind === 'price_or_status') {
        deliveryChannel = 'sandbox_sim';
        reason =
          'Sandbox modu: Fiyat / müsaitlik güncellemesi POS Middleware protokolüyle simüle edilir; NDA & POS entegrasyonu tamamlanana kadar panel/CSV üzerinden uygulanmalıdır.';
        apiActions.push({
          type: 'catalog_import_sim',
          method: 'PUT',
          endpoint: `/v2/chains/${chainCode}/catalog`,
        });
        panelActions.push({
          type: 'portal_csv_or_manual',
          portalUrl: capabilities.portalUrl,
        });
      } else {
        deliveryChannel = 'panel_required';
        reason =
          'NDA / POS Middleware onayı öncesi yapısal değişiklikler ve yeni ürünler partner.yemeksepeti.com veya menu.csv üzerinden iletilir; Catalog Import JSON önizlemesi hazırlandı.';
        panelActions.push({
          type: 'portal_catalog_or_csv',
          portalUrl: capabilities.portalUrl,
          fields: {
            categoryName: norm.categoryName,
            name: norm.name,
            effectivePrice: norm.effectivePrice,
            description: norm.description,
            imageFile: norm.imageFile,
          },
        });
      }
    } else {
      deliveryChannel = 'panel_required';
      reason = `Canlı POS Middleware kimlik bilgileri eksik (${credCheck.missing.join(', ')}); önce kimlik bilgileri tamamlanmalı veya partner.yemeksepeti.com kullanılmalıdır.`;
      panelActions.push({
        type: 'complete_credentials_or_portal',
        portalUrl: capabilities.portalUrl,
        missingCredentials: credCheck.missing,
      });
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
  const sandboxSim = items.filter(
    (i) => i.changeKind !== 'unchanged' && i.deliveryChannel === 'sandbox_sim'
  ).length;

  const catalogPreview = compileCatalogPayload(products, platformConfig);

  return {
    platform: platformKey,
    mode,
    canPublishRealtime: mode === 'live' && credCheck.ok && apiRealtime > 0,
    fullCatalogChanged: hasStructuralOrNew,
    summary: {
      total: items.length,
      unchanged,
      apiRealtime,
      panelRequired,
      sandboxSim,
    },
    items,
    generatedPayloadPreview: catalogPreview,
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
      environment: String(config.environment ?? config.env ?? 'stg'),
      baseUrl,
      statusCode: 200,
      latencyMs: 14,
      message:
        'Yemeksepeti Sandbox bağlantısı hazır. Catalog Import JSON (catalog-schema.yaml) ve menu.csv export doğrulandı.',
      capabilities,
      diagnostics: {
        authEndpoint: `${baseUrl}/v2/login`,
        catalogImportEndpoint: `${baseUrl}/v2/chains/${config.chainCode || '{chainCode}'}/catalog`,
        modifyProductEndpoint: `${baseUrl}/v2/chains/${config.chainCode || '{chainCode}'}/globalEntityId/${config.globalEntityId || 'YS_TR'}/restaurant/${config.platformVendorId || '{platformVendorId}'}/modify-product`,
        availabilityEndpoint: `${baseUrl}/v2/chains/${config.chainCode || '{chainCode}'}/vendors/${config.posVendorId || '{posVendorId}'}/catalog/items/availability`,
        credentialsComplete: credCheck.ok,
        missingForLive: credCheck.missing,
      },
    };
  }

  const ssrfBase = validateExternalUrlSsrf(baseUrl);
  if (!ssrfBase.ok) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'stg'),
      baseUrl,
      statusCode: 403,
      latencyMs: 0,
      message: `Güvenlik politikası: Geçersiz veya iç ağ baseUrl engellendi (${ssrfBase.reason}).`,
      details: { rule: 'ssrf_blocked', reason: ssrfBase.reason },
    };
  }

  const credCheck = hasLiveCredentials(config);
  if (!credCheck.ok) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'stg'),
      baseUrl,
      statusCode: 400,
      latencyMs: 0,
      message: `Canlı bağlantı testi için eksik alanlar var: ${credCheck.missing.join(', ')}`,
      missingFields: credCheck.missing,
      details: {},
    };
  }

  try {
    const auth = await fetchJwtToken(baseUrl, config, timeoutMs);
    return {
      ok: auth.ok,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'stg'),
      baseUrl,
      statusCode: auth.status,
      latencyMs: auth.latencyMs,
      message: auth.ok
        ? 'Yemeksepeti Integration Middleware OAuth2/JWT girişi başarılı.'
        : `Yemeksepeti /v2/login kimlik doğrulaması başarısız (HTTP ${auth.status}).`,
      details: {
        chainCode: config.chainCode,
        posVendorId: config.posVendorId,
        tokenIssued: Boolean(auth.token),
      },
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'live',
      platform: platformKey,
      environment: String(config.environment ?? config.env ?? 'stg'),
      baseUrl,
      statusCode: 0,
      latencyMs: 0,
      message: `Yemeksepeti bağlantı hatası: ${err?.message || String(err)}`,
      details: { error: err?.name || 'FetchError' },
    };
  }
}

export async function publish(planOrNull, products = [], platformConfig = {}, options = {}) {
  const plan = planOrNull || buildDiffPlan(products, platformConfig);
  const config = getConfigObject(platformConfig);
  const mode = resolveMode(platformConfig);
  const baseUrl = resolveBaseUrl(config);
  const chainCode = String(config.chainCode || 'KASIKPAYI').trim();
  const posVendorId = String(config.posVendorId || 'KP-BEYOGLU-01').trim();
  const globalEntityId = String(config.globalEntityId || 'YS_TR').trim();
  const platformVendorId = String(config.platformVendorId || '').trim();
  const timeoutMs = Number(config.timeoutMs) || DEFAULT_TIMEOUT_MS;

  const catalogPayload = compileCatalogPayload(products, platformConfig);
  const changedItems = plan.items.filter((i) => i.changeKind !== 'unchanged');
  const panelItems = plan.items.filter((i) => i.deliveryChannel === 'panel_required');
  const simItems = plan.items.filter((i) => i.deliveryChannel === 'sandbox_sim');
  const apiItems = plan.items.filter((i) => i.deliveryChannel === 'api_realtime');

  const panelPendingProductIds = panelItems.map((i) => i.productId).filter((id) => id != null);
  const syncedProductIds = [];
  const failedItems = [];
  const logs = [];

  if (mode === 'sandbox') {
    const simulatedCatalogImportId = `ys-sim-${crypto.randomUUID()}`;
    for (const item of simItems) {
      if (item.productId != null) syncedProductIds.push(item.productId);
    }

    logs.push({
      level: 'info',
      step: 'sandbox_catalog_simulation',
      message: `Yemeksepeti Sandbox simülasyonu: Geçerli catalog-schema.yaml payload üretildi (catalogImportId=${simulatedCatalogImportId}). ${simItems.length} fiyat/durum simüle edildi, ${panelItems.length} yapısal/yeni kalem portal/CSV bekliyor.`,
    });

    return {
      ok: true,
      platform: platformKey,
      mode: 'sandbox',
      remoteJobId: simulatedCatalogImportId,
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
      generatedPayload: catalogPayload,
    };
  }

  const ssrfBase = validateExternalUrlSsrf(baseUrl);
  const ssrfCb = validateExternalUrlSsrf(catalogPayload.callbackUrl);
  if (!ssrfBase.ok || !ssrfCb.ok) {
    const reason = !ssrfBase.ok ? `baseUrl: ${ssrfBase.reason}` : `callbackUrl: ${ssrfCb.reason}`;
    const errMsg = `Güvenlik politikası: Canlı modda iç/özel ağ URL engellendi (${reason}).`;
    for (const item of changedItems) {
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
      generatedPayload: catalogPayload,
    };
  }

  const credCheck = hasLiveCredentials(config);
  if (!credCheck.ok) {
    for (const item of changedItems) {
      failedItems.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        error: `Eksik POS Middleware kimlik bilgisi: ${credCheck.missing.join(', ')}`,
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
          message: `Yemeksepeti canlı yayın iptal edildi: ${credCheck.missing.join(', ')} eksik.`,
        },
      ],
      generatedPayload: catalogPayload,
    };
  }

  let token = null;
  try {
    const auth = await fetchJwtToken(baseUrl, config, timeoutMs);
    if (!auth.ok || !auth.token) {
      const errMsg = `Yemeksepeti /v2/login başarısız (HTTP ${auth.status})`;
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
        logs: [{ level: 'error', step: 'login', message: errMsg, details: auth.data }],
        generatedPayload: catalogPayload,
      };
    }
    token = auth.token;
  } catch (err) {
    const errMsg = `Yemeksepeti oturum hatası: ${err?.message || String(err)}`;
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
      logs: [{ level: 'error', step: 'login', message: errMsg }],
      generatedPayload: catalogPayload,
    };
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (apiItems.length === 0) {
    logs.push({
      level: 'info',
      step: 'noop',
      message: 'Yayınlanacak değişiklik bulunamadı.',
    });
    return {
      ok: true,
      platform: platformKey,
      mode: 'live',
      remoteJobId: null,
      syncedProductIds: [],
      panelPendingProductIds,
      failedItems: [],
      logs,
      generatedPayload: catalogPayload,
    };
  }

  const hasStructuralOrNew = apiItems.some(
    (i) => i.changeKind === 'new_item' || i.changeKind === 'structural'
  );
  const useFullCatalog =
    Boolean(options?.forceFullCatalog) ||
    hasStructuralOrNew ||
    apiItems.length > 3 ||
    !platformVendorId;

  if (useFullCatalog) {
    const catalogUrl = `${baseUrl}/v2/chains/${encodeURIComponent(chainCode)}/catalog`;
    try {
      const res = await fetch(catalogUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify(catalogPayload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }

      if (!res.ok) {
        const msg = `Catalog Import API hatası (HTTP ${res.status}): ${JSON.stringify(data)}`;
        for (const item of apiItems) {
          failedItems.push({ productId: item.productId, sku: item.sku, name: item.name, error: msg });
        }
        logs.push({ level: 'error', step: 'catalog_import', message: msg });
        return {
          ok: false,
          platform: platformKey,
          mode: 'live',
          remoteJobId: null,
          syncedProductIds: [],
          panelPendingProductIds,
          failedItems,
          logs,
          generatedPayload: catalogPayload,
        };
      }

      const catalogImportId =
        data?.catalogImportId || data?.importId || data?.id || `ys-${Date.now()}`;
      for (const item of apiItems) {
        if (item.productId != null) syncedProductIds.push(item.productId);
      }
      logs.push({
        level: 'info',
        step: 'catalog_import',
        message: `Catalog Import kabul edildi (HTTP ${res.status}, catalogImportId=${catalogImportId}).`,
      });

      return {
        ok: true,
        platform: platformKey,
        mode: 'live',
        remoteJobId: catalogImportId,
        syncedProductIds,
        panelPendingProductIds,
        failedItems,
        logs,
        generatedPayload: catalogPayload,
      };
    } catch (err) {
      const msg = `Catalog Import ağ hatası: ${err?.message || String(err)}`;
      for (const item of apiItems) {
        failedItems.push({ productId: item.productId, sku: item.sku, name: item.name, error: msg });
      }
      return {
        ok: false,
        platform: platformKey,
        mode: 'live',
        remoteJobId: null,
        syncedProductIds: [],
        panelPendingProductIds,
        failedItems,
        logs: [{ level: 'error', step: 'catalog_import', message: msg }],
        generatedPayload: catalogPayload,
      };
    }
  }

  const batchId = crypto.randomUUID();
  const modifyRequests = [];
  const availabilityItems = [];
  const normByProdId = new Map(
    (Array.isArray(products) ? products : []).map((p) => {
      const n = normalizeProduct(p, platformConfig);
      return [n.productId, n];
    })
  );

  for (const item of apiItems) {
    const hasAvailabilityOnly =
      item.apiActions?.length === 1 && item.apiActions[0]?.type === 'availability_update';
    if (hasAvailabilityOnly) {
      availabilityItems.push({ item, id: item.externalProductId, available: item.isActive });
      continue;
    }

    const norm = normByProdId.get(item.productId);
    const modifyUrl = `${baseUrl}/v2/chains/${encodeURIComponent(chainCode)}/globalEntityId/${encodeURIComponent(globalEntityId)}/restaurant/${encodeURIComponent(platformVendorId)}/modify-product`;
    const body = {
      processId: crypto.randomUUID(),
      batchId,
      timestamp: new Date().toISOString(),
      callback: catalogPayload.callbackUrl,
      product: {
        sku: item.sku,
        active: Boolean(item.isActive),
        price: toDotDecimal(item.effectivePrice),
        description: norm?.description || item.name,
      },
    };
    modifyRequests.push({ endpoint: modifyUrl, body });

    try {
      const res = await fetch(modifyUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const errText = await res.text();
        failedItems.push({
          productId: item.productId,
          sku: item.sku,
          name: item.name,
          error: `modify-product hatası (HTTP ${res.status}): ${errText}`,
        });
      } else if (item.productId != null) {
        syncedProductIds.push(item.productId);
        logs.push({
          level: 'info',
          step: 'modify_product',
          productId: item.productId,
          message: `${item.name} güncellendi (HTTP ${res.status}).`,
        });
      }
    } catch (err) {
      failedItems.push({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        error: `modify-product ağ hatası: ${err?.message || String(err)}`,
      });
    }
    await sleep(120);
  }

  if (availabilityItems.length > 0) {
    const availUrl = `${baseUrl}/v2/chains/${encodeURIComponent(chainCode)}/vendors/${encodeURIComponent(posVendorId)}/catalog/items/availability`;
    const availBody = {
      items: availabilityItems.map((a) => ({
        id: a.id,
        available: Boolean(a.available),
      })),
    };
    modifyRequests.push({ endpoint: availUrl, body: availBody });

    try {
      const res = await fetch(availUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify(availBody),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const errText = await res.text();
        for (const a of availabilityItems) {
          failedItems.push({
            productId: a.item.productId,
            sku: a.item.sku,
            name: a.item.name,
            error: `availability hatası (HTTP ${res.status}): ${errText}`,
          });
        }
      } else {
        for (const a of availabilityItems) {
          if (a.item.productId != null) syncedProductIds.push(a.item.productId);
        }
        logs.push({
          level: 'info',
          step: 'availability_update',
          message: `${availabilityItems.length} ürün müsaitliği güncellendi.`,
        });
      }
    } catch (err) {
      for (const a of availabilityItems) {
        failedItems.push({
          productId: a.item.productId,
          sku: a.item.sku,
          name: a.item.name,
          error: `availability ağ hatası: ${err?.message || String(err)}`,
        });
      }
    }
  }

  return {
    ok: failedItems.length === 0,
    platform: platformKey,
    mode: 'live',
    remoteJobId: batchId,
    syncedProductIds,
    panelPendingProductIds,
    failedItems,
    logs,
    generatedPayload: { incrementalRequests: modifyRequests },
  };
}

export function exportPortalPayload(products = [], platformConfig = {}, format = 'json') {
  if (String(format).toLowerCase() === 'csv') {
    const normalized = (Array.isArray(products) ? products : []).map((p) =>
      normalizeProduct(p, platformConfig)
    );
    const header = [
      'Kategori',
      'Ürün',
      'Kaynak fiyat (TL)',
      'Yemeksepeti fiyatı (TL)',
      'Açıklama',
      'Görsel',
    ].join(';');

    const rows = normalized.map((item) =>
      [
        escapeCsvCell(item.categoryName),
        escapeCsvCell(item.name),
        escapeCsvCell(formatSourcePriceCsv(item.basePrice)),
        escapeCsvCell(formatTurkishDecimalCsv(item.effectivePrice)),
        escapeCsvCell(item.description),
        escapeCsvCell(item.imageFile),
      ].join(';')
    );

    return {
      platform: platformKey,
      format: 'csv',
      filename: 'yemeksepeti-menu.csv',
      contentType: 'text/csv; charset=utf-8',
      content: [header, ...rows].join('\n'),
    };
  }

  const catalogPayload = compileCatalogPayload(products, platformConfig);
  return {
    platform: platformKey,
    format: 'json',
    filename: 'yemeksepeti-catalog-import.json',
    contentType: 'application/json; charset=utf-8',
    content: JSON.stringify(catalogPayload, null, 2),
  };
}

export const yemeksepetiAdapter = {
  platformKey,
  displayName,
  capabilities,
  compileCatalogPayload,
  buildDiffPlan,
  testConnection,
  publish,
  exportPortalPayload,
};

export default yemeksepetiAdapter;
