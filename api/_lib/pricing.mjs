import crypto from 'node:crypto';

const VALID_ROUNDING_MODES = new Set(['none', 'nearest_1', 'nearest_5', 'ceil_5']);

/**
 * Normalizes any numeric value to 2 decimal places without floating-point drift.
 */
function toTwoDecimals(value) {
  return Number((Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2));
}

/**
 * Converts Turkish formatted decimal strings (e.g. "575,00" or "1.250,50") to numbers.
 */
export function parseTurkishDecimal(str) {
  if (typeof str === 'number') {
    if (!Number.isFinite(str)) {
      throw new TypeError('Geçersiz sayısal fiyat değeri.');
    }
    return toTwoDecimals(str);
  }
  if (typeof str !== 'string') {
    throw new TypeError('Fiyat değeri metin veya sayı olmalıdır.');
  }

  let cleaned = str
    .replace(/TL|₺/gi, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned) {
    throw new TypeError('Boş fiyat değeri ayrıştırılamadı.');
  }

  if (cleaned.includes(',')) {
    // Turkish format: dots are thousand separators, comma is decimal separator
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Turkish integer grouping without decimals, e.g. "1.100"
    cleaned = cleaned.replace(/\./g, '');
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    throw new TypeError(`Geçersiz fiyat biçimi: "${str}"`);
  }

  return toTwoDecimals(parsed);
}

/**
 * Rounds a TL amount according to the configured platform rounding mode.
 * Supports: 'none' | 'nearest_1' | 'nearest_5' | 'ceil_5' (2 decimals otherwise).
 */
export function roundPrice(amount, roundingMode = 'none') {
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    throw new TypeError('Yuvarlanacak tutar geçerli bir sayı olmalıdır.');
  }

  const mode = VALID_ROUNDING_MODES.has(roundingMode) ? roundingMode : 'none';

  switch (mode) {
    case 'nearest_1':
      return toTwoDecimals(Math.round(num));
    case 'nearest_5':
      return toTwoDecimals(Math.round(num / 5) * 5);
    case 'ceil_5': {
      // Mitigate binary float drift (e.g. 500.00000000000006 / 5) before ceiling
      const scaled = Number((num / 5).toFixed(9));
      return toTwoDecimals(Math.ceil(scaled) * 5);
    }
    case 'none':
    default:
      return toTwoDecimals(num);
  }
}

/**
 * Computes effective numeric TL price (2 decimals) for a platform.
 * Uses priceOverride if provided; otherwise applies markup_percent or base pricing + roundingMode.
 */
export function computePlatformPrice(basePrice, platformConfig = {}, priceOverride = null) {
  if (priceOverride != null && priceOverride !== '') {
    const overrideNum = Number(priceOverride);
    if (!Number.isFinite(overrideNum) || overrideNum < 0) {
      throw new TypeError('Geçersiz platform özel fiyat değeri.');
    }
    return toTwoDecimals(overrideNum);
  }

  const baseNum = Number(basePrice);
  if (!Number.isFinite(baseNum) || baseNum < 0) {
    throw new TypeError('Geçersiz taban fiyat değeri.');
  }

  const ruleType =
    platformConfig?.pricingRuleType ?? platformConfig?.pricing_rule_type ?? 'base';
  const markupPercent = Number(
    platformConfig?.markupPercent ?? platformConfig?.markup_percent ?? 0
  );
  const roundingMode =
    platformConfig?.roundingMode ?? platformConfig?.rounding_mode ?? 'none';

  if (ruleType === 'markup_percent') {
    if (!Number.isFinite(markupPercent)) {
      throw new TypeError('Geçersiz fiyat artış oranı.');
    }
    const raw = baseNum * (1 + markupPercent / 100);
    return roundPrice(raw, roundingMode);
  }

  return roundPrice(baseNum, roundingMode);
}

/**
 * Recursively canonicalizes values so object key ordering is deterministic.
 */
function canonicalize(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      const entry = value[key];
      if (entry !== undefined) {
        sorted[key] = canonicalize(entry);
      }
    }
    return sorted;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? toTwoDecimals(value) : null;
  }
  return value;
}

function sha256Hex(payload) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(payload)), 'utf8')
    .digest('hex');
}

function normalizeModifierGroups(modifierGroups) {
  if (!Array.isArray(modifierGroups)) {
    return [];
  }
  return modifierGroups.map((group) => ({
    id: String(group?.id ?? '').trim(),
    name: String(group?.name ?? '').trim(),
    required: Boolean(group?.required),
    minSelections: Number(group?.minSelections ?? 0),
    maxSelections: Number(group?.maxSelections ?? 0),
    options: Array.isArray(group?.options)
      ? group.options.map((opt) => ({
          id: String(opt?.id ?? '').trim(),
          name: String(opt?.name ?? '').trim(),
          priceDelta: Number(opt?.priceDelta ?? 0),
          isActive: opt?.isActive !== false,
        }))
      : [],
  }));
}

/**
 * Computes deterministic SHA-256 hex digest for all sync-relevant item fields.
 */
export function computeItemSyncHash({
  name,
  description,
  effectivePrice,
  isActive,
  imageFile,
  portionLabel,
  modifierGroups,
}) {
  return sha256Hex({
    name: String(name ?? '').trim(),
    description: String(description ?? '').trim(),
    effectivePrice:
      effectivePrice == null ? null : toTwoDecimals(Number(effectivePrice)),
    isActive: Boolean(isActive),
    imageFile: String(imageFile ?? '').trim(),
    portionLabel: String(portionLabel ?? '').trim(),
    modifierGroups: normalizeModifierGroups(modifierGroups),
  });
}

/**
 * Computes deterministic SHA-256 hex digest of non-price/non-status fields
 * to distinguish structural changes from price/availability-only updates.
 */
export function computeStructuralHash({
  name,
  description,
  imageFile,
  portionLabel,
  modifierGroups,
}) {
  return sha256Hex({
    name: String(name ?? '').trim(),
    description: String(description ?? '').trim(),
    imageFile: String(imageFile ?? '').trim(),
    portionLabel: String(portionLabel ?? '').trim(),
    modifierGroups: normalizeModifierGroups(modifierGroups),
  });
}
