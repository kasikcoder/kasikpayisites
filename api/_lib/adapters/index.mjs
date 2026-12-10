import migrosYemekAdapter from './migrosYemek.mjs';
import trendyolGoAdapter from './trendyolGo.mjs';
import yemeksepetiAdapter from './yemeksepeti.mjs';

export const ADAPTERS = Object.freeze({
  yemeksepeti: yemeksepetiAdapter,
  trendyol_go: trendyolGoAdapter,
  migros_yemek: migrosYemekAdapter,
});

const PLATFORM_ALIASES = {
  yemeksepeti: 'yemeksepeti',
  trendyol_go: 'trendyol_go',
  trendyolGo: 'trendyol_go',
  'trendyol-go': 'trendyol_go',
  migros_yemek: 'migros_yemek',
  migrosYemek: 'migros_yemek',
  'migros-yemek': 'migros_yemek',
};

function normalizePlatformKey(platform) {
  const key = PLATFORM_ALIASES[String(platform ?? '').trim()];
  if (!key || !ADAPTERS[key]) {
    throw new Error(`Desteklenmeyen platform adaptörü: ${platform}`);
  }
  return key;
}

function resolveSelectedPlatforms(selectedPlatforms) {
  if (!Array.isArray(selectedPlatforms) || selectedPlatforms.length === 0) {
    return Object.keys(ADAPTERS);
  }
  const unique = [];
  const seen = new Set();
  for (const p of selectedPlatforms) {
    const key = normalizePlatformKey(p);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(key);
    }
  }
  return unique;
}

function resolvePlatformConfig(platformConfigs, platformKey) {
  if (!platformConfigs) return { platform: platformKey, mode: 'sandbox', config: {} };
  if (Array.isArray(platformConfigs)) {
    return (
      platformConfigs.find(
        (cfg) => PLATFORM_ALIASES[cfg?.platform ?? cfg?.platformKey] === platformKey
      ) || { platform: platformKey, mode: 'sandbox', config: {} }
    );
  }
  if (typeof platformConfigs === 'object') {
    if (platformConfigs[platformKey]) {
      return platformConfigs[platformKey];
    }
    for (const [k, v] of Object.entries(platformConfigs)) {
      if (PLATFORM_ALIASES[k] === platformKey) {
        return v;
      }
    }
  }
  return { platform: platformKey, mode: 'sandbox', config: {} };
}

function filterProducts(products = [], onlyProductIds = null) {
  const list = Array.isArray(products) ? products : [];
  if (!onlyProductIds) return list;
  const idSet = new Set(
    (onlyProductIds instanceof Set ? Array.from(onlyProductIds) : onlyProductIds).map((id) =>
      Number.isFinite(Number(id)) ? Number(id) : String(id)
    )
  );
  if (idSet.size === 0) return list;
  return list.filter((p) => idSet.has(p?.id ?? p?.productId));
}

export function getAdapter(platform) {
  return ADAPTERS[normalizePlatformKey(platform)];
}

export function listPlatformCapabilities() {
  return Object.values(ADAPTERS).map((adapter) => ({ ...adapter.capabilities }));
}

export function previewSync(products = [], platformConfigs = {}, selectedPlatforms = null) {
  const platforms = resolveSelectedPlatforms(selectedPlatforms);
  const plans = {};
  const totals = {
    totalProducts: Array.isArray(products) ? products.length : 0,
    unchanged: 0,
    apiRealtime: 0,
    panelRequired: 0,
    sandboxSim: 0,
  };

  for (const platformKey of platforms) {
    const adapter = getAdapter(platformKey);
    const config = resolvePlatformConfig(platformConfigs, platformKey);
    const plan = adapter.buildDiffPlan(products, config);
    plans[platformKey] = plan;

    totals.unchanged += Number(plan.summary?.unchanged ?? 0);
    totals.apiRealtime += Number(plan.summary?.apiRealtime ?? 0);
    totals.panelRequired += Number(plan.summary?.panelRequired ?? 0);
    totals.sandboxSim += Number(plan.summary?.sandboxSim ?? 0);
  }

  return {
    platforms: plans,
    totals,
    generatedAt: new Date().toISOString(),
  };
}

export async function executePublish(
  products = [],
  platformConfigs = {},
  selectedPlatforms = null,
  options = {}
) {
  const platforms = resolveSelectedPlatforms(selectedPlatforms);
  const targetProducts = filterProducts(products, options?.onlyProductIds);
  const results = {};
  const modeByPlatform = {};

  let allOk = true;
  let totalSynced = 0;
  let totalPanelPending = 0;
  let totalFailed = 0;

  for (const platformKey of platforms) {
    const adapter = getAdapter(platformKey);
    const baseConfig = resolvePlatformConfig(platformConfigs, platformKey);
    const effectiveConfig = options?.modeOverride
      ? { ...baseConfig, mode: options.modeOverride }
      : baseConfig;

    modeByPlatform[platformKey] = effectiveConfig?.mode === 'live' ? 'live' : 'sandbox';

    const plan =
      options?.plans?.[platformKey] || adapter.buildDiffPlan(targetProducts, effectiveConfig);
    const res = await adapter.publish(plan, targetProducts, effectiveConfig, options);

    results[platformKey] = {
      ...res,
      planSummary: plan.summary,
    };

    if (!res.ok) {
      allOk = false;
    }
    totalSynced += Array.isArray(res.syncedProductIds) ? res.syncedProductIds.length : 0;
    totalPanelPending += Array.isArray(res.panelPendingProductIds)
      ? res.panelPendingProductIds.length
      : 0;
    totalFailed += Array.isArray(res.failedItems) ? res.failedItems.length : 0;
  }

  return {
    ok: allOk,
    modeByPlatform,
    results,
    summary: {
      totalSynced,
      totalPanelPending,
      totalFailed,
    },
    executedAt: new Date().toISOString(),
  };
}

export default {
  ADAPTERS,
  getAdapter,
  listPlatformCapabilities,
  previewSync,
  executePublish,
};
