import fs from 'node:fs';
import path from 'node:path';
import {
  decryptConfigSecrets,
  encryptConfigSecrets,
  isEncryptedSecret,
  isSecretField,
  maskCredentials,
} from './crypto.mjs';
import {
  computeItemSyncHash,
  computePlatformPrice,
  computeStructuralHash,
  roundPrice,
} from './pricing.mjs';
import {
  DEFAULT_PLATFORMS,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  TRENDYOL_LIVE_OVERRIDES,
  TRENDYOL_REMOTE_IDS,
} from './seedData.mjs';

const TMP_STATE_PATH = '/tmp/kasikpayi-admin-state.json';
const DEFAULT_KV_KEY = 'kasikpayi:admin:state:v1';

function isServerlessEnv() {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  );
}

function createAppError(message, statusCode = 400, code = 'BAD_REQUEST') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function nowIso() {
  return new Date().toISOString();
}

function slugifyTurkish(input) {
  const map = {
    ç: 'c',
    Ç: 'c',
    ğ: 'g',
    Ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    Ö: 'o',
    ş: 's',
    Ş: 's',
    ü: 'u',
    Ü: 'u',
  };
  return (
    String(input ?? '')
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => map[ch] || ch)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'oge'
  );
}

function generateUniqueSku(name, existingSkus) {
  const base = `KP-${slugifyTurkish(name).toUpperCase().slice(0, 18)}`;
  if (!existingSkus.has(base)) {
    existingSkus.add(base);
    return base;
  }
  let idx = 2;
  while (existingSkus.has(`${base}-${idx}`)) {
    idx += 1;
  }
  const candidate = `${base}-${idx}`;
  existingSkus.add(candidate);
  return candidate;
}

function safeDecryptConfig(rawConfig, dataDir) {
  try {
    return decryptConfigSecrets(rawConfig || {}, dataDir);
  } catch {
    // Graceful fallback if ephemeral /tmp key rotated across serverless cold starts
    const fallback = {};
    for (const [k, v] of Object.entries(rawConfig || {})) {
      if (isSecretField(k) && isEncryptedSecret(v)) {
        fallback[k] = '';
      } else {
        fallback[k] = v;
      }
    }
    return fallback;
  }
}

function resolveKvConfig() {
  const upstashUrl = String(process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const upstashToken = String(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (upstashUrl && upstashToken) {
    return {
      backend: 'upstash-rest',
      url: upstashUrl.replace(/\/+$/, ''),
      token: upstashToken,
      key: String(process.env.KP_STATE_KEY || DEFAULT_KV_KEY),
    };
  }

  const kvUrl = String(process.env.KV_REST_API_URL || '').trim();
  const kvToken = String(process.env.KV_REST_API_TOKEN || '').trim();
  if (kvUrl && kvToken) {
    return {
      backend: 'vercel-kv-rest',
      url: kvUrl.replace(/\/+$/, ''),
      token: kvToken,
      key: String(process.env.KP_STATE_KEY || DEFAULT_KV_KEY),
    };
  }

  return null;
}

async function kvCommand(kvCfg, commandArgs) {
  const res = await fetch(kvCfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kvCfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commandArgs),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`KV REST error (HTTP ${res.status}): ${errText}`);
  }
  return res.json();
}

function createInitialState(dataDir, options = {}) {
  const ts = nowIso();
  const state = {
    version: 1,
    nextIds: {
      category: 1,
      product: 1,
      mapping: 1,
      syncJob: 1,
      syncJobItem: 1,
      revision: 1,
      webhookEvent: 1,
      securityEvent: 1,
    },
    categories: [],
    products: [],
    platforms: {},
    mappings: [],
    syncJobs: [],
    revisions: [],
    webhookEvents: [],
    securityEvents: [],
  };

  for (const p of DEFAULT_PLATFORMS) {
    let configData = structuredClone(p.config);
    let mode = p.mode;
    if (p.platform === 'trendyol_go') {
      if (process.env.KP_TGO_API_KEY) configData.apiKey = process.env.KP_TGO_API_KEY.trim();
      if (process.env.KP_TGO_API_SECRET) {
        configData.apiSecret = process.env.KP_TGO_API_SECRET.trim();
      }
      if (process.env.KP_TGO_ENV) configData.environment = process.env.KP_TGO_ENV.trim();
      if (process.env.KP_TGO_MODE === 'live' || process.env.KP_TGO_MODE === 'sandbox') {
        mode = process.env.KP_TGO_MODE;
      }
    }
    state.platforms[p.platform] = {
      platform: p.platform,
      displayName: p.displayName,
      enabled: Boolean(p.enabled),
      mode,
      pricingRuleType: p.pricingRuleType,
      markupPercent: Number(p.markupPercent),
      roundingMode: p.roundingMode,
      config: encryptConfigSecrets(configData, dataDir),
      lastSyncAt: null,
      lastSyncStatus: null,
      updatedAt: ts,
    };
  }

  if (options.seed === false) {
    return state;
  }

  const catIdByName = new Map();
  for (const c of SEED_CATEGORIES) {
    const id = state.nextIds.category++;
    state.categories.push({
      id,
      name: c.name,
      slug: c.slug,
      sortOrder: c.sortOrder,
      isActive: c.isActive !== false,
      createdAt: ts,
      updatedAt: ts,
    });
    catIdByName.set(c.name, id);
  }

  const existingSkus = new Set();
  const sortByCat = new Map();
  const platformNames = Object.keys(state.platforms);

  for (const item of SEED_PRODUCTS) {
    const categoryId = catIdByName.get(item.category);
    const sortOrder = (sortByCat.get(categoryId) ?? 0) + 1;
    sortByCat.set(categoryId, sortOrder);

    const id = state.nextIds.product++;
    const sku = generateUniqueSku(item.name, existingSkus);
    const modifierGroups = Array.isArray(item.modifierGroups)
      ? structuredClone(item.modifierGroups)
      : [];
    const structuralHash = computeStructuralHash({
      name: item.name,
      description: item.description,
      imageFile: item.imageFile,
      portionLabel: item.portionLabel,
      modifierGroups,
    });

    state.products.push({
      id,
      sku,
      categoryId,
      name: item.name,
      description: item.description,
      basePrice: Number(item.basePrice),
      isActive: true,
      imageFile: item.imageFile || '',
      portionLabel: item.portionLabel || '1 Porsiyon',
      modifierGroups,
      sortOrder,
      structuralHash,
      createdAt: ts,
      updatedAt: ts,
    });

    for (const platformName of platformNames) {
      let enabled = true;
      let priceOverride = null;
      let remoteItemId = null;
      let syncStatus = 'pending';
      const metadata = {};

      if (platformName === 'trendyol_go') {
        if (Object.hasOwn(TRENDYOL_REMOTE_IDS, item.name)) {
          remoteItemId = String(TRENDYOL_REMOTE_IDS[item.name]);
        }
        if (Object.hasOwn(TRENDYOL_LIVE_OVERRIDES, item.name)) {
          priceOverride = TRENDYOL_LIVE_OVERRIDES[item.name];
          metadata.source = 'trendyol-go-raporu-2026-12-10';
        } else {
          enabled = false;
          syncStatus = 'disabled';
          metadata.note = '10 Aralık 2026 Trendyol Go canlı listesinde pasif/kapalı';
        }
      }

      state.mappings.push({
        id: state.nextIds.mapping++,
        productId: id,
        platform: platformName,
        enabled,
        priceOverride,
        remoteItemId,
        remoteCategoryId: null,
        syncStatus,
        lastSyncedHash: null,
        lastSyncedStructuralHash: null,
        lastSyncedPrice: null,
        lastSyncedAt: null,
        lastError: null,
        metadata,
        updatedAt: ts,
      });
    }
  }

  const initialSnapshot = {
    categories: structuredClone(state.categories),
    products: structuredClone(state.products),
    mappings: structuredClone(state.mappings),
  };

  state.revisions.push({
    id: state.nextIds.revision++,
    summary: 'Başlangıç menüsü (Yemeksepeti CSV + 10 Aralık Trendyol Go raporu)',
    source: 'seed',
    snapshot: initialSnapshot,
    createdAt: ts,
  });

  return state;
}

export function createStore(options = {}) {
  const kvCfg = options.memoryOnly || options.stateFilePath ? null : resolveKvConfig();
  const defaultLocalStatePath = isServerlessEnv()
    ? TMP_STATE_PATH
    : path.join(path.resolve(process.cwd(), '.data'), 'admin-state.json');

  let activeFilePath = options.stateFilePath
    ? path.resolve(options.stateFilePath)
    : defaultLocalStatePath;

  const dataDir = options.dataDir
    ? path.resolve(options.dataDir)
    : options.stateFilePath
      ? path.dirname(activeFilePath)
      : isServerlessEnv()
        ? '/tmp'
        : path.resolve(process.cwd(), '.data');

  let memoryState = null;
  let lockChain = Promise.resolve();

  function withLock(fn) {
    const run = lockChain.then(fn, fn);
    lockChain = run.catch(() => {});
    return run;
  }

  function hydrateStateDefaults(state) {
    if (!Array.isArray(state.securityEvents)) state.securityEvents = [];
    const prodNameById = new Map(
      (state.products || []).map((p) => [Number(p.id), String(p.name || '')])
    );
    for (const m of state.mappings || []) {
      if (m.platform === 'trendyol_go' && !m.remoteItemId) {
        const name = prodNameById.get(Number(m.productId));
        if (name && Object.hasOwn(TRENDYOL_REMOTE_IDS, name)) {
          m.remoteItemId = String(TRENDYOL_REMOTE_IDS[name]);
        }
      }
    }
    const tgo = state.platforms?.trendyol_go;
    if (tgo && tgo.config) {
      const dec = safeDecryptConfig(tgo.config, dataDir);
      let changed = false;
      if (!dec.supplierId) {
        dec.supplierId = '6752449';
        changed = true;
      }
      if (!dec.storeId) {
        dec.storeId = '492214';
        changed = true;
      }
      if (process.env.KP_TGO_API_KEY && !dec.apiKey) {
        dec.apiKey = process.env.KP_TGO_API_KEY.trim();
        changed = true;
      }
      if (process.env.KP_TGO_API_SECRET && !dec.apiSecret) {
        dec.apiSecret = process.env.KP_TGO_API_SECRET.trim();
        changed = true;
      }
      if (changed) {
        tgo.config = encryptConfigSecrets(dec, dataDir);
      }
      if (
        (process.env.KP_TGO_MODE === 'live' || process.env.KP_TGO_MODE === 'sandbox') &&
        tgo.mode !== process.env.KP_TGO_MODE
      ) {
        tgo.mode = process.env.KP_TGO_MODE;
      }
    }
    return state;
  }

  async function loadState() {
    if (options.memoryOnly) {
      if (!memoryState) {
        memoryState = createInitialState(dataDir, options);
      }
      return hydrateStateDefaults(memoryState);
    }

    if (kvCfg) {
      const resp = await kvCommand(kvCfg, ['GET', kvCfg.key]);
      if (resp && typeof resp.result === 'string' && resp.result.trim()) {
        try {
          const parsed = JSON.parse(resp.result);
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.products)) {
            return hydrateStateDefaults(parsed);
          }
        } catch {
          // Re-seed if corrupted
        }
      }
      const seeded = createInitialState(dataDir, options);
      await saveState(seeded);
      return seeded;
    }

    if (fs.existsSync(activeFilePath)) {
      try {
        const raw = fs.readFileSync(activeFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.products)) {
          return hydrateStateDefaults(parsed);
        }
      } catch {
        // Re-seed if corrupted
      }
    }

    const seeded = createInitialState(dataDir, options);
    await saveState(seeded);
    return seeded;
  }

  async function saveState(state) {
    if (options.memoryOnly) {
      memoryState = state;
      return;
    }

    const serialized = JSON.stringify(state);
    if (kvCfg) {
      await kvCommand(kvCfg, ['SET', kvCfg.key, serialized]);
      return;
    }

    const writeToFile = (targetPath) => {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true, mode: 0o700 });
      const tmpTarget = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpTarget, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpTarget, targetPath);
    };

    try {
      writeToFile(activeFilePath);
    } catch (err) {
      if (
        activeFilePath !== TMP_STATE_PATH &&
        (err?.code === 'EROFS' ||
          err?.code === 'EACCES' ||
          err?.code === 'EPERM' ||
          err?.code === 'ENOENT')
      ) {
        activeFilePath = TMP_STATE_PATH;
        writeToFile(activeFilePath);
      } else {
        throw err;
      }
    }
  }

  function mapPlatformObj(p, includeSecrets = false) {
    const decrypted = safeDecryptConfig(p.config, dataDir);
    return {
      platform: String(p.platform),
      displayName: String(p.displayName),
      enabled: Boolean(p.enabled),
      mode: String(p.mode),
      pricingRuleType: String(p.pricingRuleType),
      markupPercent: Number(p.markupPercent),
      roundingMode: String(p.roundingMode),
      config: includeSecrets ? decrypted : maskCredentials(decrypted),
      lastSyncAt: p.lastSyncAt || null,
      lastSyncStatus: p.lastSyncStatus || null,
      updatedAt: String(p.updatedAt),
    };
  }

  function getPlatformMap(state, includeSecrets = false) {
    const map = {};
    for (const key of Object.keys(state.platforms).sort()) {
      map[key] = mapPlatformObj(state.platforms[key], includeSecrets);
    }
    return map;
  }

  function enrichMapping(mapping, productObj, platformCfg) {
    const priceOverride =
      mapping.priceOverride == null ? null : Number(mapping.priceOverride);
    const effectivePrice = computePlatformPrice(
      productObj.basePrice,
      platformCfg,
      priceOverride
    );
    const effectiveActive = Boolean(productObj.isActive) && Boolean(mapping.enabled);
    const syncHash = computeItemSyncHash({
      name: productObj.name,
      description: productObj.description,
      effectivePrice,
      isActive: effectiveActive,
      imageFile: productObj.imageFile,
      portionLabel: productObj.portionLabel,
      modifierGroups: productObj.modifierGroups,
    });

    const lastSyncedHash = mapping.lastSyncedHash ? String(mapping.lastSyncedHash) : null;
    const lastSyncedStructuralHash = mapping.lastSyncedStructuralHash
      ? String(mapping.lastSyncedStructuralHash)
      : null;
    const lastSyncedPrice =
      mapping.lastSyncedPrice == null ? null : Number(mapping.lastSyncedPrice);

    return {
      id: Number(mapping.id),
      productId: Number(mapping.productId),
      platform: String(mapping.platform),
      enabled: Boolean(mapping.enabled),
      priceOverride,
      effectivePrice,
      effectiveActive,
      remoteItemId: mapping.remoteItemId ? String(mapping.remoteItemId) : null,
      remoteCategoryId: mapping.remoteCategoryId ? String(mapping.remoteCategoryId) : null,
      syncStatus: String(mapping.syncStatus),
      syncHash,
      lastSyncedHash,
      lastSyncedStructuralHash,
      lastSyncedPrice,
      lastSyncedAt: mapping.lastSyncedAt ? String(mapping.lastSyncedAt) : null,
      lastError: mapping.lastError ? String(mapping.lastError) : null,
      metadata: mapping.metadata && typeof mapping.metadata === 'object' ? mapping.metadata : {},
      needsSync: !lastSyncedHash || lastSyncedHash !== syncHash,
      hasStructuralChange:
        lastSyncedStructuralHash != null &&
        lastSyncedStructuralHash !== productObj.structuralHash,
      priceChanged: lastSyncedPrice != null && lastSyncedPrice !== effectivePrice,
      updatedAt: String(mapping.updatedAt),
    };
  }

  function assembleProduct(state, p, catById, mappingsByProduct, platformMap) {
    const cat = catById.get(Number(p.categoryId));
    const productObj = {
      id: Number(p.id),
      sku: String(p.sku),
      categoryId: Number(p.categoryId),
      categoryName: cat ? String(cat.name) : '',
      categorySlug: cat ? String(cat.slug) : '',
      name: String(p.name),
      description: String(p.description || ''),
      basePrice: Number(p.basePrice),
      isActive: Boolean(p.isActive),
      imageFile: String(p.imageFile || ''),
      portionLabel: String(p.portionLabel || ''),
      modifierGroups: Array.isArray(p.modifierGroups) ? p.modifierGroups : [],
      sortOrder: Number(p.sortOrder ?? 0),
      structuralHash: String(p.structuralHash),
      createdAt: String(p.createdAt),
      updatedAt: String(p.updatedAt),
      mappings: {},
    };

    for (const m of mappingsByProduct.get(productObj.id) || []) {
      const pCfg = platformMap[m.platform] || {};
      productObj.mappings[m.platform] = enrichMapping(m, productObj, pCfg);
    }

    return productObj;
  }

  function assembleProductsList(state) {
    const platformMap = getPlatformMap(state, false);
    const catById = new Map(state.categories.map((c) => [Number(c.id), c]));
    const mappingsByProduct = new Map();
    for (const m of state.mappings) {
      const pid = Number(m.productId);
      if (!mappingsByProduct.has(pid)) {
        mappingsByProduct.set(pid, []);
      }
      mappingsByProduct.get(pid).push(m);
    }

    return [...state.products]
      .sort((a, b) => {
        const catA = catById.get(Number(a.categoryId))?.sortOrder ?? 0;
        const catB = catById.get(Number(b.categoryId))?.sortOrder ?? 0;
        if (catA !== catB) return catA - catB;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.id - b.id;
      })
      .map((p) => assembleProduct(state, p, catById, mappingsByProduct, platformMap));
  }

  function generateUniqueCategorySlug(state, name, excludeId = null) {
    const base = slugifyTurkish(name);
    let candidate = base;
    let idx = 2;
    while (
      state.categories.some(
        (c) => c.slug === candidate && (excludeId == null || Number(c.id) !== Number(excludeId))
      )
    ) {
      candidate = `${base}-${idx}`;
      idx += 1;
    }
    return candidate;
  }

  function resolveCategoryId(state, input) {
    if (input?.categoryId != null) {
      const cat = state.categories.find((c) => Number(c.id) === Number(input.categoryId));
      if (!cat) {
        throw createAppError('Seçilen kategori bulunamadı.', 404, 'CATEGORY_NOT_FOUND');
      }
      return Number(cat.id);
    }
    if (input?.categoryName) {
      const targetName = String(input.categoryName).trim().toLowerCase();
      const cat = state.categories.find((c) => c.name.trim().toLowerCase() === targetName);
      if (!cat) {
        throw createAppError(
          `"${input.categoryName}" kategorisi bulunamadı.`,
          404,
          'CATEGORY_NOT_FOUND'
        );
      }
      return Number(cat.id);
    }
    throw createAppError('Ürün için geçerli bir kategori belirtilmelidir.', 400, 'INVALID_CATEGORY');
  }

  function refreshProductMappingSyncStatusesInState(state, productId, ts) {
    const prod = state.products.find((p) => Number(p.id) === Number(productId));
    if (!prod) return;
    const cat = state.categories.find((c) => Number(c.id) === Number(prod.categoryId));
    const platformMap = getPlatformMap(state, false);
    const prodObj = {
      ...prod,
      categoryName: cat?.name || '',
      categorySlug: cat?.slug || '',
    };

    for (const m of state.mappings) {
      if (Number(m.productId) !== Number(productId)) continue;
      const enriched = enrichMapping(m, prodObj, platformMap[m.platform] || {});
      let nextStatus = m.syncStatus;
      if (!enriched.enabled) {
        nextStatus = 'disabled';
      } else if (!enriched.lastSyncedHash) {
        nextStatus = 'pending';
      } else if (enriched.syncHash !== enriched.lastSyncedHash) {
        nextStatus = 'dirty';
      } else {
        nextStatus = 'synced';
      }

      if (nextStatus !== m.syncStatus) {
        m.syncStatus = nextStatus;
        m.updatedAt = ts;
      }
    }
  }

  function applyMappingPatchInState(state, productId, mappingsInput, ts) {
    if (!mappingsInput || typeof mappingsInput !== 'object') return;
    for (const [platform, patch] of Object.entries(mappingsInput)) {
      if (!patch || typeof patch !== 'object') continue;
      const existing = state.mappings.find(
        (m) => Number(m.productId) === Number(productId) && m.platform === platform
      );
      if (!existing) continue;

      if (patch.enabled !== undefined) {
        existing.enabled = Boolean(patch.enabled);
      }
      if (patch.priceOverride !== undefined) {
        if (patch.priceOverride === null || patch.priceOverride === '') {
          existing.priceOverride = null;
        } else {
          const num = Number(patch.priceOverride);
          if (!Number.isFinite(num) || num < 0) {
            throw createAppError('Geçersiz platform özel fiyat değeri.', 400, 'INVALID_PRICE');
          }
          existing.priceOverride = Number(num.toFixed(2));
        }
      }
      if (patch.remoteItemId !== undefined) {
        existing.remoteItemId = patch.remoteItemId ? String(patch.remoteItemId) : null;
      }
      if (patch.remoteCategoryId !== undefined) {
        existing.remoteCategoryId = patch.remoteCategoryId ? String(patch.remoteCategoryId) : null;
      }
      if (patch.metadata !== undefined) {
        existing.metadata =
          patch.metadata && typeof patch.metadata === 'object' ? patch.metadata : {};
      }
      existing.updatedAt = ts;
    }
  }

  function updateProductInState(state, id, input) {
    const productId = Number(id);
    const existing = state.products.find((p) => Number(p.id) === productId);
    if (!existing) {
      throw createAppError('Ürün bulunamadı.', 404, 'PRODUCT_NOT_FOUND');
    }

    const nextName =
      input?.name !== undefined ? String(input.name).trim() : String(existing.name);
    if (!nextName) {
      throw createAppError('Ürün adı boş olamaz.', 400, 'INVALID_PRODUCT');
    }

    let nextBasePrice = Number(existing.basePrice);
    if (input?.basePrice !== undefined) {
      nextBasePrice = Number(input.basePrice);
      if (!Number.isFinite(nextBasePrice) || nextBasePrice < 0) {
        throw createAppError(
          'Taban fiyat sıfır veya pozitif geçerli bir sayı olmalıdır.',
          400,
          'INVALID_PRICE'
        );
      }
      nextBasePrice = Number(nextBasePrice.toFixed(2));
    }

    let nextCategoryId = Number(existing.categoryId);
    if (input?.categoryId !== undefined || input?.categoryName !== undefined) {
      nextCategoryId = resolveCategoryId(state, input);
    }

    const nextSku =
      input?.sku !== undefined ? String(input.sku).trim() : String(existing.sku);
    if (!nextSku) {
      throw createAppError('SKU kodu boş olamaz.', 400, 'INVALID_SKU');
    }
    if (
      nextSku !== existing.sku &&
      state.products.some((p) => p.sku === nextSku && Number(p.id) !== productId)
    ) {
      throw createAppError(`"${nextSku}" SKU kodu zaten kullanımda.`, 409, 'DUPLICATE_SKU');
    }

    const nextDescription =
      input?.description !== undefined
        ? String(input.description).trim()
        : String(existing.description || '');
    const nextIsActive =
      input?.isActive !== undefined ? Boolean(input.isActive) : Boolean(existing.isActive);
    const nextImageFile =
      input?.imageFile !== undefined
        ? String(input.imageFile).trim()
        : String(existing.imageFile || '');
    const nextPortionLabel =
      input?.portionLabel !== undefined
        ? String(input.portionLabel).trim()
        : String(existing.portionLabel || '');
    const nextModifierGroups =
      input?.modifierGroups !== undefined
        ? Array.isArray(input.modifierGroups)
          ? input.modifierGroups
          : []
        : existing.modifierGroups;
    const nextSortOrder =
      input?.sortOrder !== undefined ? Number(input.sortOrder) : Number(existing.sortOrder);

    const structuralHash = computeStructuralHash({
      name: nextName,
      description: nextDescription,
      imageFile: nextImageFile,
      portionLabel: nextPortionLabel,
      modifierGroups: nextModifierGroups,
    });

    const ts = nowIso();
    existing.sku = nextSku;
    existing.categoryId = nextCategoryId;
    existing.name = nextName;
    existing.description = nextDescription;
    existing.basePrice = nextBasePrice;
    existing.isActive = nextIsActive;
    existing.imageFile = nextImageFile;
    existing.portionLabel = nextPortionLabel;
    existing.modifierGroups = nextModifierGroups;
    existing.sortOrder = nextSortOrder;
    existing.structuralHash = structuralHash;
    existing.updatedAt = ts;

    if (input?.mappings) {
      applyMappingPatchInState(state, productId, input.mappings, ts);
    }
    refreshProductMappingSyncStatusesInState(state, productId, ts);
  }

  function pushRevisionInState(state, summary, snapshot = null, source = 'manual') {
    const cleanSummary = String(summary ?? '').trim() || 'Menü revizyonu';
    const finalSnapshot = snapshot || {
      categories: structuredClone(state.categories),
      products: structuredClone(state.products),
      mappings: structuredClone(state.mappings),
    };
    const ts = nowIso();
    const rev = {
      id: state.nextIds.revision++,
      summary: cleanSummary,
      source: String(source || 'manual'),
      snapshot: finalSnapshot,
      createdAt: ts,
    };
    state.revisions.push(rev);
    if (state.revisions.length > 50) {
      state.revisions = state.revisions.slice(-50);
    }
    return rev;
  }

  return {
    getStorageInfo() {
      if (options.memoryOnly) {
        return {
          backend: 'memory',
          persistent: false,
          location: 'in-memory',
          serverless: isServerlessEnv(),
        };
      }
      if (kvCfg) {
        return {
          backend: kvCfg.backend,
          persistent: true,
          location: kvCfg.key,
          serverless: isServerlessEnv(),
        };
      }
      return {
        backend: 'file-json',
        persistent: !isServerlessEnv(),
        location: activeFilePath,
        serverless: isServerlessEnv(),
      };
    },

    async listCategories() {
      const state = await loadState();
      return [...state.categories].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    },

    async createCategory(input) {
      return withLock(async () => {
        const state = await loadState();
        const name = String(input?.name ?? '').trim();
        if (!name) {
          throw createAppError('Kategori adı boş olamaz.', 400, 'INVALID_CATEGORY');
        }
        if (state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          throw createAppError(`"${name}" adında bir kategori zaten mevcut.`, 409, 'DUPLICATE_CATEGORY');
        }

        const ts = nowIso();
        const maxSort = state.categories.reduce((m, c) => Math.max(m, Number(c.sortOrder || 0)), 0);
        const cat = {
          id: state.nextIds.category++,
          name,
          slug: input?.slug
            ? slugifyTurkish(input.slug)
            : generateUniqueCategorySlug(state, name),
          sortOrder: input?.sortOrder != null ? Number(input.sortOrder) : maxSort + 1,
          isActive: input?.isActive !== false,
          createdAt: ts,
          updatedAt: ts,
        };
        state.categories.push(cat);
        await saveState(state);
        return cat;
      });
    },

    async updateCategory(id, input) {
      return withLock(async () => {
        const state = await loadState();
        const categoryId = Number(id);
        const existing = state.categories.find((c) => Number(c.id) === categoryId);
        if (!existing) {
          throw createAppError('Kategori bulunamadı.', 404, 'CATEGORY_NOT_FOUND');
        }

        const nextName =
          input?.name !== undefined ? String(input.name).trim() : String(existing.name);
        if (!nextName) {
          throw createAppError('Kategori adı boş olamaz.', 400, 'INVALID_CATEGORY');
        }
        if (
          state.categories.some(
            (c) => c.name.toLowerCase() === nextName.toLowerCase() && Number(c.id) !== categoryId
          )
        ) {
          throw createAppError(
            `"${nextName}" adında bir kategori zaten mevcut.`,
            409,
            'DUPLICATE_CATEGORY'
          );
        }

        existing.name = nextName;
        existing.slug =
          input?.slug !== undefined
            ? slugifyTurkish(input.slug)
            : input?.name !== undefined
              ? generateUniqueCategorySlug(state, nextName, categoryId)
              : existing.slug;
        existing.sortOrder =
          input?.sortOrder !== undefined ? Number(input.sortOrder) : Number(existing.sortOrder);
        existing.isActive =
          input?.isActive !== undefined ? Boolean(input.isActive) : Boolean(existing.isActive);
        existing.updatedAt = nowIso();

        await saveState(state);
        return existing;
      });
    },

    async listProducts() {
      const state = await loadState();
      return assembleProductsList(state);
    },

    async getProduct(id) {
      const productId = Number(id);
      if (!Number.isInteger(productId) || productId <= 0) return null;
      const state = await loadState();
      const prod = state.products.find((p) => Number(p.id) === productId);
      if (!prod) return null;
      const catById = new Map(state.categories.map((c) => [Number(c.id), c]));
      const platformMap = getPlatformMap(state, false);
      const mappingsByProduct = new Map([
        [productId, state.mappings.filter((m) => Number(m.productId) === productId)],
      ]);
      return assembleProduct(state, prod, catById, mappingsByProduct, platformMap);
    },

    async createProduct(input) {
      return withLock(async () => {
        const state = await loadState();
        const name = String(input?.name ?? '').trim();
        if (!name) {
          throw createAppError('Ürün adı boş olamaz.', 400, 'INVALID_PRODUCT');
        }
        const basePrice = Number(input?.basePrice);
        if (!Number.isFinite(basePrice) || basePrice < 0) {
          throw createAppError(
            'Taban fiyat sıfır veya pozitif geçerli bir sayı olmalıdır.',
            400,
            'INVALID_PRICE'
          );
        }

        const categoryId = resolveCategoryId(state, input);
        const description = String(input?.description ?? '').trim();
        const isActive = input?.isActive !== false;
        const imageFile = String(input?.imageFile ?? '').trim();
        const portionLabel = String(input?.portionLabel ?? '1 Porsiyon').trim();
        const modifierGroups = Array.isArray(input?.modifierGroups)
          ? input.modifierGroups
          : [];
        const ts = nowIso();

        const existingSkus = new Set(state.products.map((p) => p.sku));
        let sku = input?.sku ? String(input.sku).trim() : '';
        if (!sku) {
          sku = generateUniqueSku(name, existingSkus);
        } else if (existingSkus.has(sku)) {
          throw createAppError(`"${sku}" SKU kodu zaten kullanımda.`, 409, 'DUPLICATE_SKU');
        }

        const maxSort = state.products
          .filter((p) => Number(p.categoryId) === categoryId)
          .reduce((m, p) => Math.max(m, Number(p.sortOrder || 0)), 0);
        const sortOrder = input?.sortOrder != null ? Number(input.sortOrder) : maxSort + 1;

        const structuralHash = computeStructuralHash({
          name,
          description,
          imageFile,
          portionLabel,
          modifierGroups,
        });

        const productId = state.nextIds.product++;
        const prod = {
          id: productId,
          sku,
          categoryId,
          name,
          description,
          basePrice: Number(basePrice.toFixed(2)),
          isActive,
          imageFile,
          portionLabel,
          modifierGroups,
          sortOrder,
          structuralHash,
          createdAt: ts,
          updatedAt: ts,
        };
        state.products.push(prod);

        const inputMappings = input?.mappings || {};
        for (const pName of Object.keys(state.platforms)) {
          const overrideCfg = inputMappings[pName] || {};
          const enabled = overrideCfg.enabled !== false;
          const priceOverride =
            overrideCfg.priceOverride != null && overrideCfg.priceOverride !== ''
              ? Number(Number(overrideCfg.priceOverride).toFixed(2))
              : null;
          state.mappings.push({
            id: state.nextIds.mapping++,
            productId,
            platform: pName,
            enabled,
            priceOverride,
            remoteItemId: null,
            remoteCategoryId: null,
            syncStatus: enabled ? 'pending' : 'disabled',
            lastSyncedHash: null,
            lastSyncedStructuralHash: null,
            lastSyncedPrice: null,
            lastSyncedAt: null,
            lastError: null,
            metadata: overrideCfg.metadata || {},
            updatedAt: ts,
          });
        }

        await saveState(state);
        const catById = new Map(state.categories.map((c) => [Number(c.id), c]));
        const platformMap = getPlatformMap(state, false);
        const mappingsByProduct = new Map([
          [productId, state.mappings.filter((m) => Number(m.productId) === productId)],
        ]);
        return assembleProduct(state, prod, catById, mappingsByProduct, platformMap);
      });
    },

    async updateProduct(id, input) {
      return withLock(async () => {
        const state = await loadState();
        updateProductInState(state, id, input);
        await saveState(state);
        const productId = Number(id);
        const prod = state.products.find((p) => Number(p.id) === productId);
        const catById = new Map(state.categories.map((c) => [Number(c.id), c]));
        const platformMap = getPlatformMap(state, false);
        const mappingsByProduct = new Map([
          [productId, state.mappings.filter((m) => Number(m.productId) === productId)],
        ]);
        return assembleProduct(state, prod, catById, mappingsByProduct, platformMap);
      });
    },

    async deleteProduct(id) {
      return withLock(async () => {
        const state = await loadState();
        const productId = Number(id);
        const idx = state.products.findIndex((p) => Number(p.id) === productId);
        if (idx === -1) {
          throw createAppError('Ürün bulunamadı.', 404, 'PRODUCT_NOT_FOUND');
        }
        const [removed] = state.products.splice(idx, 1);
        state.mappings = state.mappings.filter((m) => Number(m.productId) !== productId);
        await saveState(state);
        return { deleted: true, id: productId, name: String(removed.name) };
      });
    },

    async bulkRevise(input) {
      if (!input || typeof input !== 'object') {
        throw createAppError('Toplu revizyon verisi geçersiz.', 400, 'INVALID_BULK_REVISE');
      }
      return withLock(async () => {
        const state = await loadState();
        const mode = String(input.mode || input.action || 'items');
        const ts = nowIso();

        let revisionId = null;
        if (input.createRevision !== false) {
          const preRev = pushRevisionInState(
            state,
            input.summary || `Toplu revizyon öncesi yedek (${mode})`,
            null,
            'bulk_revise'
          );
          revisionId = preRev.id;
        }

        const targetIds = new Set();

        if (Array.isArray(input.items) && mode === 'items') {
          for (const item of input.items) {
            if (item?.id == null) continue;
            const pid = Number(item.id);
            updateProductInState(state, pid, item);
            targetIds.add(pid);
          }
          await saveState(state);
          return {
            updatedCount: targetIds.size,
            updatedProductIds: [...targetIds],
            revisionId,
          };
        }

        let candidates = state.products;
        if (Array.isArray(input.productIds) && input.productIds.length > 0) {
          const idSet = new Set(input.productIds.map(Number));
          candidates = state.products.filter((p) => idSet.has(Number(p.id)));
        } else if (input.categoryId != null) {
          candidates = state.products.filter(
            (p) => Number(p.categoryId) === Number(input.categoryId)
          );
        }

        const roundingMode = input.roundingMode || 'none';

        for (const prod of candidates) {
          const pid = Number(prod.id);
          const currentBase = Number(prod.basePrice);

          if (mode === 'base_percent' || mode === 'percent') {
            const percent = Number(input.percent);
            if (!Number.isFinite(percent)) {
              throw createAppError('Geçersiz yüzdelik değişim oranı.', 400, 'INVALID_PERCENT');
            }
            prod.basePrice = Math.max(
              0,
              roundPrice(currentBase * (1 + percent / 100), roundingMode)
            );
            prod.updatedAt = ts;
            refreshProductMappingSyncStatusesInState(state, pid, ts);
            targetIds.add(pid);
          } else if (mode === 'base_fixed' || mode === 'fixed_delta') {
            const delta = Number(input.amount ?? input.delta ?? 0);
            if (!Number.isFinite(delta)) {
              throw createAppError('Geçersiz sabit fiyat farkı.', 400, 'INVALID_AMOUNT');
            }
            prod.basePrice = Math.max(0, roundPrice(currentBase + delta, roundingMode));
            prod.updatedAt = ts;
            refreshProductMappingSyncStatusesInState(state, pid, ts);
            targetIds.add(pid);
          } else if (mode === 'set_active') {
            prod.isActive = Boolean(input.isActive);
            prod.updatedAt = ts;
            refreshProductMappingSyncStatusesInState(state, pid, ts);
            targetIds.add(pid);
          } else if (
            mode === 'platform_override' ||
            mode === 'set_override' ||
            mode === 'clear_override'
          ) {
            const platform = String(input.platform ?? '').trim();
            if (!platform) {
              throw createAppError('Platform adı belirtilmelidir.', 400, 'INVALID_PLATFORM');
            }
            const nextOverride =
              mode === 'clear_override' || input.priceOverride == null
                ? null
                : roundPrice(Number(input.priceOverride), roundingMode);
            const patch = { priceOverride: nextOverride };
            if (input.enabled !== undefined) {
              patch.enabled = Boolean(input.enabled);
            }
            applyMappingPatchInState(state, pid, { [platform]: patch }, ts);
            refreshProductMappingSyncStatusesInState(state, pid, ts);
            targetIds.add(pid);
          } else {
            throw createAppError(`Desteklenmeyen toplu revizyon modu: ${mode}`, 400, 'INVALID_MODE');
          }
        }

        await saveState(state);
        return {
          updatedCount: targetIds.size,
          updatedProductIds: [...targetIds],
          revisionId,
        };
      });
    },

    async listPlatforms(includeSecrets = false) {
      const state = await loadState();
      return Object.keys(state.platforms)
        .sort()
        .map((key) => mapPlatformObj(state.platforms[key], Boolean(includeSecrets)));
    },

    async updatePlatform(platform, payload) {
      return withLock(async () => {
        const state = await loadState();
        const platformName = String(platform ?? '').trim();
        const existing = state.platforms[platformName];
        if (!existing) {
          throw createAppError(
            `Geçersiz veya bulunmayan platform: "${platformName}".`,
            404,
            'PLATFORM_NOT_FOUND'
          );
        }

        const nextMode =
          payload?.mode !== undefined ? String(payload.mode) : String(existing.mode);
        if (nextMode !== 'sandbox' && nextMode !== 'live') {
          throw createAppError(
            'Platform çalışma modu yalnızca "sandbox" veya "live" olabilir.',
            400,
            'INVALID_MODE'
          );
        }

        const nextMarkup =
          payload?.markupPercent !== undefined
            ? Number(payload.markupPercent)
            : Number(existing.markupPercent);
        if (!Number.isFinite(nextMarkup)) {
          throw createAppError('Geçersiz kâr/fiyat artış oranı.', 400, 'INVALID_MARKUP');
        }

        const existingDecrypted = safeDecryptConfig(existing.config, dataDir);
        const mergedConfig = { ...existingDecrypted };

        if (payload?.config && typeof payload.config === 'object') {
          for (const [key, val] of Object.entries(payload.config)) {
            if (isSecretField(key)) {
              if (val === undefined || (val && typeof val === 'object' && 'hasValue' in val)) {
                continue;
              }
              mergedConfig[key] = val == null ? '' : String(val);
            } else {
              mergedConfig[key] = val;
            }
          }
        }

        const ts = nowIso();
        existing.displayName =
          payload?.displayName !== undefined
            ? String(payload.displayName).trim() || existing.displayName
            : existing.displayName;
        existing.enabled =
          payload?.enabled !== undefined ? Boolean(payload.enabled) : Boolean(existing.enabled);
        existing.mode = nextMode;
        existing.pricingRuleType =
          payload?.pricingRuleType !== undefined
            ? String(payload.pricingRuleType)
            : existing.pricingRuleType;
        existing.markupPercent = nextMarkup;
        existing.roundingMode =
          payload?.roundingMode !== undefined
            ? String(payload.roundingMode)
            : existing.roundingMode;
        existing.config = encryptConfigSecrets(mergedConfig, dataDir);
        existing.updatedAt = ts;

        const productIds = new Set(
          state.mappings
            .filter((m) => m.platform === platformName)
            .map((m) => Number(m.productId))
        );
        for (const pid of productIds) {
          refreshProductMappingSyncStatusesInState(state, pid, ts);
        }

        await saveState(state);
        return mapPlatformObj(existing, false);
      });
    },

    async updateMappingSyncResult(mappingId, result = {}) {
      return withLock(async () => {
        const state = await loadState();
        let existing = null;
        if (mappingId && typeof mappingId === 'object') {
          existing = state.mappings.find(
            (m) =>
              Number(m.productId) === Number(mappingId.productId) &&
              m.platform === String(mappingId.platform)
          );
        } else {
          existing = state.mappings.find((m) => Number(m.id) === Number(mappingId));
        }
        if (!existing) {
          throw createAppError('Platform ürün eşleşmesi bulunamadı.', 404, 'MAPPING_NOT_FOUND');
        }

        const ts = nowIso();
        if (result.enabled !== undefined) existing.enabled = Boolean(result.enabled);
        if (result.priceOverride !== undefined) {
          existing.priceOverride =
            result.priceOverride == null ? null : Number(Number(result.priceOverride).toFixed(2));
        }
        if (result.remoteItemId !== undefined) {
          existing.remoteItemId = result.remoteItemId ? String(result.remoteItemId) : null;
        }
        if (result.remoteCategoryId !== undefined) {
          existing.remoteCategoryId = result.remoteCategoryId
            ? String(result.remoteCategoryId)
            : null;
        }
        if (result.syncStatus !== undefined) existing.syncStatus = String(result.syncStatus);
        if (result.lastSyncedHash !== undefined) {
          existing.lastSyncedHash = result.lastSyncedHash ? String(result.lastSyncedHash) : null;
        }
        if (result.lastSyncedStructuralHash !== undefined) {
          existing.lastSyncedStructuralHash = result.lastSyncedStructuralHash
            ? String(result.lastSyncedStructuralHash)
            : null;
        }
        if (result.lastSyncedPrice !== undefined) {
          existing.lastSyncedPrice =
            result.lastSyncedPrice == null
              ? null
              : Number(Number(result.lastSyncedPrice).toFixed(2));
        }
        if (result.lastSyncedAt !== undefined) {
          existing.lastSyncedAt = result.lastSyncedAt ? String(result.lastSyncedAt) : null;
        } else if (existing.syncStatus === 'synced') {
          existing.lastSyncedAt = ts;
        }
        if (result.lastError !== undefined) {
          existing.lastError = result.lastError ? String(result.lastError) : null;
        }
        if (result.metadata !== undefined) {
          existing.metadata = result.metadata || {};
        }
        existing.updatedAt = ts;

        await saveState(state);

        const prod = state.products.find((p) => Number(p.id) === Number(existing.productId));
        const cat = state.categories.find((c) => Number(c.id) === Number(prod?.categoryId));
        const platformCfg = mapPlatformObj(state.platforms[existing.platform], false);
        return enrichMapping(
          existing,
          { ...prod, categoryName: cat?.name || '', categorySlug: cat?.slug || '' },
          platformCfg
        );
      });
    },

    async createSyncJob(jobData = {}) {
      return withLock(async () => {
        const state = await loadState();
        const platform = String(jobData.platform ?? '').trim();
        if (!platform) {
          throw createAppError(
            'Senkronizasyon işi için platform belirtilmelidir.',
            400,
            'INVALID_PLATFORM'
          );
        }

        const jobType = String(jobData.jobType || 'full_catalog');
        const mode = String(jobData.mode || 'sandbox');
        const status = String(jobData.status || 'completed');
        const rawItems = Array.isArray(jobData.items) ? jobData.items : [];
        const totalItems =
          jobData.totalItems != null ? Number(jobData.totalItems) : rawItems.length;
        const successCount =
          jobData.successCount != null
            ? Number(jobData.successCount)
            : rawItems.filter((i) => i.status === 'success' || i.status === 'synced').length;
        const errorCount =
          jobData.errorCount != null
            ? Number(jobData.errorCount)
            : rawItems.filter((i) => i.status === 'error' || i.status === 'failed').length;
        const startedAt = jobData.startedAt ? String(jobData.startedAt) : nowIso();
        const finishedAt =
          jobData.finishedAt !== undefined
            ? jobData.finishedAt
              ? String(jobData.finishedAt)
              : null
            : status === 'pending' || status === 'running'
              ? null
              : nowIso();

        const syncJobId = state.nextIds.syncJob++;
        const ts = nowIso();
        const items = rawItems.map((item) => ({
          id: state.nextIds.syncJobItem++,
          syncJobId,
          productId: item.productId != null ? Number(item.productId) : null,
          mappingId: item.mappingId != null ? Number(item.mappingId) : null,
          productName: String(item.productName ?? ''),
          action: String(item.action || 'upsert'),
          effectivePrice: item.effectivePrice != null ? Number(item.effectivePrice) : null,
          status: String(item.status || 'success'),
          remoteItemId: item.remoteItemId ? String(item.remoteItemId) : null,
          syncHash: item.syncHash ? String(item.syncHash) : null,
          errorMessage: item.errorMessage ? String(item.errorMessage) : null,
          details: item.details || {},
          createdAt: ts,
        }));

        const job = {
          id: syncJobId,
          platform,
          jobType,
          mode,
          status,
          totalItems,
          successCount,
          errorCount,
          requestPayload: jobData.requestPayload ?? null,
          responsePayload: jobData.responsePayload ?? null,
          errorMessage: jobData.errorMessage ? String(jobData.errorMessage) : null,
          startedAt,
          finishedAt,
          items,
        };

        state.syncJobs.push(job);
        if (state.syncJobs.length > 100) {
          state.syncJobs = state.syncJobs.slice(-100);
        }

        if (
          state.platforms[platform] &&
          (status === 'completed' || status === 'partial' || status === 'failed')
        ) {
          state.platforms[platform].lastSyncAt = finishedAt || ts;
          state.platforms[platform].lastSyncStatus = status;
          state.platforms[platform].updatedAt = ts;
        }

        await saveState(state);
        return job;
      });
    },

    async listSyncJobs(limit = 50) {
      const safeLimit = Math.max(1, Math.min(500, Number(limit) || 50));
      const state = await loadState();
      return [...state.syncJobs].reverse().slice(0, safeLimit);
    },

    async createRevision(summary, snapshot = null, source = 'manual') {
      return withLock(async () => {
        const state = await loadState();
        const rev = pushRevisionInState(state, summary, snapshot, source);
        await saveState(state);
        return rev;
      });
    },

    async listRevisions(limit = 50) {
      const safeLimit = Math.max(1, Math.min(500, Number(limit) || 50));
      const state = await loadState();
      return [...state.revisions]
        .reverse()
        .slice(0, safeLimit)
        .map((r) => ({
          id: Number(r.id),
          summary: String(r.summary),
          source: String(r.source),
          createdAt: String(r.createdAt),
          counts: {
            categories: Array.isArray(r.snapshot?.categories) ? r.snapshot.categories.length : 0,
            products: Array.isArray(r.snapshot?.products) ? r.snapshot.products.length : 0,
            mappings: Array.isArray(r.snapshot?.mappings) ? r.snapshot.mappings.length : 0,
          },
          snapshot: r.snapshot,
        }));
    },

    async restoreRevision(revisionId) {
      return withLock(async () => {
        const state = await loadState();
        const rev = state.revisions.find((r) => Number(r.id) === Number(revisionId));
        if (!rev) {
          throw createAppError('Revizyon bulunamadı.', 404, 'REVISION_NOT_FOUND');
        }
        const snapshot = rev.snapshot;
        if (!snapshot || !Array.isArray(snapshot.categories) || !Array.isArray(snapshot.products)) {
          throw createAppError('Revizyon anlık görüntüsü bozuk veya eksik.', 400, 'INVALID_SNAPSHOT');
        }

        const backup = pushRevisionInState(
          state,
          `Geri yükleme öncesi otomatik yedek (#${rev.id})`,
          null,
          'auto_backup'
        );

        const ts = nowIso();
        state.categories = snapshot.categories.map((c) => ({
          ...structuredClone(c),
          updatedAt: ts,
        }));
        state.products = snapshot.products.map((p) => {
          const modGroups = Array.isArray(p.modifierGroups) ? p.modifierGroups : [];
          return {
            ...structuredClone(p),
            structuralHash:
              p.structuralHash ||
              computeStructuralHash({
                name: p.name,
                description: p.description,
                imageFile: p.imageFile,
                portionLabel: p.portionLabel,
                modifierGroups: modGroups,
              }),
            updatedAt: ts,
          };
        });

        const validPlatforms = new Set(Object.keys(state.platforms));
        const restoredMappings = Array.isArray(snapshot.mappings) ? snapshot.mappings : [];
        state.mappings = restoredMappings
          .filter((m) => validPlatforms.has(String(m.platform)))
          .map((m) => ({
            ...structuredClone(m),
            updatedAt: ts,
          }));

        await saveState(state);
        return {
          restoredRevisionId: Number(rev.id),
          backupRevisionId: backup.id,
          categoriesCount: state.categories.length,
          productsCount: state.products.length,
          mappingsCount: state.mappings.length,
        };
      });
    },

    async recordWebhookEvent(platform, eventType, payload = {}) {
      const cleanPlatform = String(platform ?? '').trim();
      const cleanType = String(eventType ?? '').trim();
      if (!cleanPlatform || !cleanType) {
        throw createAppError(
          'Webhook kaydı için platform ve olay türü zorunludur.',
          400,
          'INVALID_WEBHOOK'
        );
      }

      return withLock(async () => {
        const state = await loadState();
        const externalId =
          payload?.externalId || payload?.jobId || payload?.menuId || payload?.id || null;
        const status = String(payload?.status || 'received');
        const ts = nowIso();

        const evt = {
          id: state.nextIds.webhookEvent++,
          platform: cleanPlatform,
          eventType: cleanType,
          externalId: externalId ? String(externalId) : null,
          status,
          payload: payload ?? {},
          receivedAt: ts,
        };
        state.webhookEvents.push(evt);
        if (state.webhookEvents.length > 200) {
          state.webhookEvents = state.webhookEvents.slice(-200);
        }
        await saveState(state);
        return evt;
      });
    },

    async listWebhookEvents(limit = 50) {
      const safeLimit = Math.max(1, Math.min(500, Number(limit) || 50));
      const state = await loadState();
      return [...state.webhookEvents].reverse().slice(0, safeLimit);
    },

    async recordSecurityEvent(evt = {}) {
      return withLock(async () => {
        const state = await loadState();
        const ts = nowIso();
        const entry = {
          id: state.nextIds.securityEvent++,
          type: String(evt.type || 'security_notice'),
          severity: String(evt.severity || 'info'),
          ip: evt.ip ? String(evt.ip) : null,
          path: evt.path ? String(evt.path) : null,
          method: evt.method ? String(evt.method) : null,
          rule: evt.rule ? String(evt.rule) : null,
          message: String(evt.message || ''),
          createdAt: ts,
        };
        state.securityEvents.push(entry);
        if (state.securityEvents.length > 250) {
          state.securityEvents = state.securityEvents.slice(-250);
        }
        await saveState(state);
        return entry;
      });
    },

    async listSecurityEvents(limit = 50) {
      const safeLimit = Math.max(1, Math.min(250, Number(limit) || 50));
      const state = await loadState();
      return [...(state.securityEvents || [])].reverse().slice(0, safeLimit);
    },

    async getBootstrapData() {
      const state = await loadState();
      const categories = [...state.categories].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.id - b.id
      );
      const products = assembleProductsList(state);
      const platforms = Object.keys(state.platforms)
        .sort()
        .map((k) => mapPlatformObj(state.platforms[k], false));
      const recentSyncJobs = [...state.syncJobs].reverse().slice(0, 20);
      const recentRevisions = [...state.revisions]
        .reverse()
        .slice(0, 20)
        .map((r) => ({
          id: Number(r.id),
          summary: String(r.summary),
          source: String(r.source),
          createdAt: String(r.createdAt),
          counts: {
            categories: Array.isArray(r.snapshot?.categories) ? r.snapshot.categories.length : 0,
            products: Array.isArray(r.snapshot?.products) ? r.snapshot.products.length : 0,
            mappings: Array.isArray(r.snapshot?.mappings) ? r.snapshot.mappings.length : 0,
          },
        }));
      const recentWebhookEvents = [...state.webhookEvents].reverse().slice(0, 20);

      const activeProducts = products.filter((p) => p.isActive).length;
      const platformSummaries = {};
      for (const p of platforms) {
        let enabledCount = 0;
        let dirtyCount = 0;
        let syncedCount = 0;
        let errorCount = 0;
        for (const prod of products) {
          const m = prod.mappings[p.platform];
          if (!m) continue;
          if (m.enabled) enabledCount += 1;
          if (m.syncStatus === 'synced' && !m.needsSync) syncedCount += 1;
          else if (m.syncStatus === 'error') errorCount += 1;
          else if (m.enabled && m.needsSync) dirtyCount += 1;
        }
        platformSummaries[p.platform] = {
          enabledCount,
          syncedCount,
          dirtyCount,
          errorCount,
        };
      }

      return {
        categories,
        products,
        platforms,
        stats: {
          totalCategories: categories.length,
          totalProducts: products.length,
          activeProducts,
          platformSummaries,
        },
        recentSyncJobs,
        recentRevisions,
        recentWebhookEvents,
      };
    },
  };
}

let defaultStore = null;

export function getDefaultStore() {
  if (!defaultStore) {
    defaultStore = createStore();
  }
  return defaultStore;
}
