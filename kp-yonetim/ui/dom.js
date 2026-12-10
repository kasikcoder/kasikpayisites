const SVG_NS = 'http://www.w3.org/2000/svg';

export const LOCAL_PRODUCT_IMAGES = [
  { file: '/kp-media/adana.jpg', label: 'Adana Kebap' },
  { file: '/kp-media/adana-durum.jpg', label: 'Adana Dürüm' },
  { file: '/kp-media/urfa.jpg', label: 'Urfa Kebap' },
  { file: '/kp-media/urfa-durum.jpg', label: 'Urfa Dürüm' },
  { file: '/kp-media/cop-sis.jpg', label: 'Çöp Şiş' },
  { file: '/kp-media/cop-sis-durum.jpg', label: 'Çöp Şiş Dürüm' },
  { file: '/kp-media/kuzu-sis.jpg', label: 'Kuzu Şiş' },
  { file: '/kp-media/kuzu-sis-durum.jpg', label: 'Kuzu Şiş Dürüm' },
  { file: '/kp-media/dana-sis.jpg', label: 'Dana Şiş' },
  { file: '/kp-media/kuzu-pirzola.jpg', label: 'Kuzu Pirzola' },
  { file: '/kp-media/kaburga.jpg', label: 'Kaburga' },
  { file: '/kp-media/ciger-sis.jpg', label: 'Ciğer Şiş' },
  { file: '/kp-media/ciger-durum.jpg', label: 'Ciğer Dürüm' },
  { file: '/kp-media/patlicanli-kebap.jpg', label: 'Patlıcanlı Kebap' },
  { file: '/kp-media/domatesli-kebap.jpg', label: 'Domatesli Kebap' },
  { file: '/kp-media/beyti.jpg', label: 'Beyti Kebap' },
  { file: '/kp-media/beyti-sarma.jpg', label: 'Beyti Sarma' },
  { file: '/kp-media/alinazik.jpg', label: 'Alinazik' },
  { file: '/kp-media/steak-bonfile.jpg', label: 'Izgara Dana Bonfile' },
  { file: '/kp-media/kanat.jpg', label: 'Izgara Tavuk Kanat' },
  { file: '/kp-media/tavuk-sis.jpg', label: 'Tavuk Şiş' },
  { file: '/kp-media/tavuk-sis-durum.jpg', label: 'Tavuk Şiş Dürüm' },
  { file: '/kp-media/tavuk-pirzola.jpg', label: 'Tavuk Pirzola' },
  { file: '/kp-media/ezme.jpg', label: 'Ezme' },
  { file: '/kp-media/coban.jpg', label: 'Çoban Salata' },
  { file: '/kp-media/gavurdagi.jpg', label: 'Gavurdağı Salatası' },
  { file: '/kp-media/babaganus.jpg', label: 'Babaganuş' },
  { file: '/kp-media/bostana.jpg', label: 'Bostana Salatası' },
  { file: '/kp-media/atom.jpg', label: 'Atom' },
  { file: '/kp-media/haydari.jpg', label: 'Haydari' },
  { file: '/kp-media/cig-kofte.jpg', label: 'Çiğ Köfte' }
];

export const PLATFORM_ORDER = ['yemeksepeti', 'trendyol_go', 'migros_yemek'];

export const PLATFORM_INFO = {
  yemeksepeti: {
    canonical: 'yemeksepeti',
    label: 'Yemeksepeti',
    shortLabel: 'Yemeksepeti',
    payloadTitle: 'Catalog Import JSON (Yemeksepeti)',
    apiEndpoint: 'PUT /v2/chains/{chainCode}/catalog',
    portalNote: 'Yeni ürün, kategori, açıklama ve görsel değişiklikleri Catalog Import / Partner Portal onayı gerektirir.'
  },
  trendyol_go: {
    canonical: 'trendyol_go',
    label: 'Trendyol Go',
    shortLabel: 'Trendyol Go',
    payloadTitle: 'Batch Price & Stock JSON (Trendyol Go)',
    apiEndpoint: 'POST /integrator/product/meal/suppliers/{supplierId}/products/price',
    portalNote: 'Fiyat ve anlık satış durumu SelfIntegration API ile güncellenir; yeni ürün veya içerik değişikliği panel onayı bekler.'
  },
  migros_yemek: {
    canonical: 'migros_yemek',
    label: 'Migros Yemek',
    shortLabel: 'Migros Yemek',
    payloadTitle: 'Gourmet API Payload JSON (Migros Yemek)',
    apiEndpoint: 'POST /Menu/UpdateBatchPrice',
    portalNote: 'Fiyat ve stok güncellemeleri XApiKey + AES şifreli gövde ile iletilir; yapısal katalog değişiklikleri operasyon ekibi onayına tabidir.'
  }
};

export function canonicalPlatformId(key) {
  const raw = String(key || '').toLowerCase().trim();
  if (raw.includes('yemeksepeti') || raw === 'ys') return 'yemeksepeti';
  if (raw.includes('trendyol') || raw === 'tgo' || raw === 'ty') return 'trendyol_go';
  if (raw.includes('migros') || raw === 'my') return 'migros_yemek';
  return raw;
}

export function getPlatformMeta(key) {
  const canonical = canonicalPlatformId(key);
  return PLATFORM_INFO[canonical] || {
    canonical,
    label: String(key || 'Platform'),
    shortLabel: String(key || 'Platform'),
    payloadTitle: `${key} Payload JSON`,
    apiEndpoint: 'REST API',
    portalNote: 'Yapısal değişiklikler platform portalından onay gerektirebilir.'
  };
}

export function text(value) {
  return document.createTextNode(value == null ? '' : String(value));
}

function appendChild(parent, child) {
  if (child == null || child === false || child === true) return;
  if (Array.isArray(child)) {
    for (const nested of child) {
      appendChild(parent, nested);
    }
    return;
  }
  if (child instanceof Node) {
    parent.appendChild(child);
    return;
  }
  parent.appendChild(document.createTextNode(String(child)));
}

export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props && typeof props === 'object') {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'className') {
        node.className = String(value);
      } else if (key === 'text') {
        node.textContent = String(value);
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [dKey, dVal] of Object.entries(value)) {
          if (dVal != null) node.dataset[dKey] = String(dVal);
        }
      } else if (key === 'style' && typeof value === 'object') {
        for (const [sKey, sVal] of Object.entries(value)) {
          if (sVal != null) node.style.setProperty(sKey, String(sVal));
        }
      } else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'value' && ('value' in node)) {
        node.value = String(value);
      } else if (key === 'checked' && ('checked' in node)) {
        node.checked = Boolean(value);
      } else if (key === 'selected' && ('selected' in node)) {
        node.selected = Boolean(value);
      } else if (key === 'disabled' && ('disabled' in node)) {
        node.disabled = Boolean(value);
      } else if (key === 'hidden') {
        if (value === 'until-found') node.setAttribute('hidden', 'until-found');
        else node.hidden = Boolean(value);
      } else if (key === 'autofocus') {
        if (value) node.setAttribute('autofocus', '');
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  for (const child of children) {
    appendChild(node, child);
  }
  return node;
}

export function replaceChildren(parent, ...children) {
  const frag = document.createDocumentFragment();
  for (const child of children) {
    appendChild(frag, child);
  }
  parent.replaceChildren(frag);
}

const ICON_PATHS = {
  check: ['M5 12.5l4.2 4.2L19 7'],
  alert: ['M12 8v4.5', 'M12 16.5h.01', 'M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'],
  clock: ['M12 6v6l4 2', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'],
  edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
  plus: ['M12 5v14', 'M5 12h14'],
  upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  copy: ['M9 9h11v11H9z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
  sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M2 14h4', 'M10 12h4', 'M18 16h4'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
  eyeOff: ['M3 3l18 18', 'M10.6 10.6a3 3 0 0 0 4.2 4.2', 'M9.9 4.2A10.7 10.7 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-3.3 4.6', 'M6.6 6.6C4 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4-.9'],
  refresh: ['M21 12a9 9 0 1 1-2.64-6.36', 'M21 3v6h-6'],
  restore: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5', 'M12 7v5l3 2'],
  link: ['M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.4 4.5', 'M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 1 0 7.07 7.07L12.6 19.5'],
  shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z', 'm9 12 2 2 4-4'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14v10H5z'],
  database: ['M12 3c4.97 0 9 1.34 9 3s-4.03 3-9 3-9-1.34-9-3 4.03-3 9-3Z', 'M3 6v6c0 1.66 4.03 3 9 3s9-1.34 9-3V6', 'M3 12v6c0 1.66 4.03 3 9 3s9-1.34 9-3v-6'],
  logOut: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9']
};

export function svgIcon(name, size = 16) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const paths = ICON_PATHS[name] || ICON_PATHS.check;
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

const currencyFmt = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const dateFmt = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'short',
  timeStyle: 'short'
});

export function formatCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${currencyFmt.format(num)} ₺`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return dateFmt.format(date);
}

export function resolveImageUrl(imageFile) {
  if (!imageFile) return '';
  const raw = String(imageFile).trim();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  const clean = raw.replace(/^\/+/, '');
  const parts = clean.split('/');
  const base = parts[parts.length - 1] || '';
  if (!base) return '';
  if (base.toLowerCase() === 'logo.png') {
    return '/kp-media/logo.png';
  }
  const normalizedBase = base.replace(/\.(png|jpeg|webp)$/i, '.jpg');
  const finalName = /\.[a-z0-9]+$/i.test(normalizedBase) ? normalizedBase : `${normalizedBase}.jpg`;
  return `/kp-media/${finalName}`;
}

export function roundPrice(value, rounding = 'none') {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.max(0, num);
  const mode = String(rounding || 'none').toLowerCase();
  if (mode === '1' || mode === 'nearest_1' || mode === '1tl') {
    return Math.round(clamped);
  }
  if (mode === '5' || mode === 'nearest_5' || mode === '5tl') {
    return Math.round(clamped / 5) * 5;
  }
  if (mode === 'ceil_5') {
    const scaled = Number((clamped / 5).toFixed(9));
    return Math.ceil(scaled) * 5;
  }
  if (mode === '0.5' || mode === '0.50') {
    return Math.round(clamped * 2) / 2;
  }
  if (mode === '90' || mode === '.90') {
    return Math.max(0.9, Math.floor(clamped) + 0.9);
  }
  return Math.round(clamped * 100) / 100;
}

export function calculateRulePrice(basePrice, pricingRule = {}) {
  const base = Number(basePrice) || 0;
  const ruleType = pricingRule?.pricingRuleType || pricingRule?.type || 'markup_percent';
  const marginPct = Number(pricingRule?.marginPct ?? pricingRule?.markupPercent ?? pricingRule?.commissionPct ?? 0);
  const rounding = pricingRule?.rounding ?? pricingRule?.roundingMode ?? 'none';
  const raw = ruleType === 'base' ? base : base * (1 + marginPct / 100);
  return roundPrice(raw, rounding);
}

export function setupDialogHandlers(dialog, onClose) {
  if (!dialog) return;
  dialog.addEventListener('close', () => {
    const val = dialog.returnValue;
    dialog.returnValue = '';
    if (typeof onClose === 'function') {
      onClose(val);
    }
  });
  dialog.addEventListener('click', (event) => {
    const closeBtn = event.target.closest('[data-dialog-close]');
    if (closeBtn && dialog.open) {
      dialog.close('cancel');
    }
  });
}

/**
 * Keeps aria-invalid and aria-describedby error references synchronized with
 * :user-invalid (or WeakMap fallback in older browsers), announcing errors only
 * after user interaction.
 */
export function initFormValidationSync(root = document, announceErrorFn = null) {
  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const linkError = (input, shown) => {
    const errorId = input.dataset?.error;
    if (!errorId) return;
    const ids = (input.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
  };

  const syncControl = (control, shouldAnnounce = false) => {
    if (!control?.matches?.('input, select, textarea')) return;
    let isInvalid = false;

    if (supportsUserInvalid) {
      isInvalid = control.matches(':user-invalid');
    } else {
      const state = dirtyState.get(control);
      isInvalid = Boolean(state?.hasInteracted && state?.hasBlurred && !control.validity.valid);
      control.classList.toggle('user-invalid-fallback', isInvalid);
      control.classList.toggle('user-valid-fallback', Boolean(state?.hasBlurred && control.validity.valid));
    }

    if (isInvalid) {
      control.setAttribute('aria-invalid', 'true');
      linkError(control, true);
      flagged.add(control);
      if (shouldAnnounce && !announced.has(control) && typeof announceErrorFn === 'function') {
        const errorEl = control.dataset?.error ? document.getElementById(control.dataset.error) : null;
        if (errorEl) {
          const labelText = control.labels?.[0]?.textContent?.trim() || '';
          const msg = `${labelText ? `${labelText}: ` : ''}${errorEl.textContent.trim()}`;
          announceErrorFn(msg);
          announced.add(control);
        }
      }
    } else if (flagged.has(control) || control.getAttribute('aria-invalid') !== 'true') {
      control.setAttribute('aria-invalid', 'false');
      linkError(control, false);
      flagged.delete(control);
      announced.delete(control);
    }
  };

  const markInitialControls = (container = root) => {
    container.querySelectorAll('input, select, textarea').forEach((control) => {
      if (!control.hasAttribute('aria-invalid')) {
        control.setAttribute('aria-invalid', 'false');
      }
    });
  };

  markInitialControls(root);

  root.addEventListener('blur', (e) => {
    const target = e.target;
    if (!target?.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasBlurred = true;
      dirtyState.set(target, st);
    }
    syncControl(target, true);
  }, true);

  root.addEventListener('input', (e) => {
    const target = e.target;
    if (!target?.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(target, st);
    }
    if (target.hasAttribute('aria-invalid')) {
      syncControl(target, false);
    }
  });

  root.addEventListener('change', (e) => {
    const target = e.target;
    if (!target?.matches?.('input, select, textarea')) return;
    if (!supportsUserInvalid) {
      const st = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      st.hasBlurred = true;
      dirtyState.set(target, st);
    }
    syncControl(target, true);
  }, true);

  root.addEventListener('invalid', (e) => {
    const target = e.target;
    if (!supportsUserInvalid) {
      dirtyState.set(target, { hasInteracted: true, hasBlurred: true });
    }
    announced.add(target);
    syncControl(target, false);
  }, true);

  root.addEventListener('reset', (e) => {
    const form = e.target;
    setTimeout(() => {
      if (!form?.elements) return;
      for (const control of form.elements) {
        dirtyState.delete(control);
        control.classList?.remove('user-invalid-fallback', 'user-valid-fallback');
        syncControl(control, false);
      }
    });
  }, true);

  return { markInitialControls, syncControl };
}
