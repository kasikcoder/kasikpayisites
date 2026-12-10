import {
  el,
  replaceChildren,
  svgIcon,
  formatCurrency,
  resolveImageUrl,
  calculateRulePrice,
  roundPrice,
  getPlatformMeta,
  LOCAL_PRODUCT_IMAGES
} from './dom.js';

function getPlatformSyncMeta(product, platformState, diffItem) {
  const pKey = platformState.key;
  const pData = product.platforms?.[pKey] || {};
  const isProductActive = product.active !== false;
  const isChannelActive = isProductActive && pData.active !== false;

  if (diffItem) {
    if (diffItem.kind === 'structural' || diffItem.requiresPortal) {
      return {
        label: 'Panel Onayı',
        tone: 'gold',
        icon: 'clock'
      };
    }
    return {
      label: 'Güncellenecek',
      tone: 'gold',
      icon: 'alert'
    };
  }

  if (!isChannelActive) {
    return {
      label: 'Pasif',
      tone: 'red',
      icon: 'alert'
    };
  }

  return {
    label: 'Eşit',
    tone: 'green',
    icon: 'check'
  };
}

function getEffectivePrice(product, platformState) {
  const pData = product.platforms?.[platformState.key] || {};
  if (pData.priceOverride != null && pData.priceOverride !== '' && Number.isFinite(Number(pData.priceOverride))) {
    return {
      price: Number(pData.priceOverride),
      isOverride: true
    };
  }
  return {
    price: calculateRulePrice(product.basePrice, platformState.pricingRule),
    isOverride: false
  };
}

function buildSyncBadge(meta) {
  return el(
    'span',
    { className: `badge badge--${meta.tone}` },
    svgIcon(meta.icon, 12),
    meta.label
  );
}

function filterProducts(products, filters, diffLookup) {
  const query = (filters.query || '').trim().toLocaleLowerCase('tr-TR');
  const category = filters.category || 'all';
  const status = filters.status || 'all';

  return products.filter((item) => {
    if (query) {
      const hay = `${item.name || ''} ${item.sku || ''} ${item.description || ''} ${item.category || ''}`.toLocaleLowerCase('tr-TR');
      if (!hay.includes(query)) return false;
    }
    if (category !== 'all' && (item.category || '') !== category) {
      return false;
    }
    if (status === 'active' && item.active === false) return false;
    if (status === 'passive' && item.active !== false) return false;
    if (status === 'pending') {
      const hasDiff = diffLookup.has(item.id);
      if (!hasDiff) return false;
    }
    if (status === 'override') {
      const hasOverride = Object.values(item.platforms || {}).some(
        (p) => p && p.priceOverride != null && p.priceOverride !== ''
      );
      if (!hasOverride) return false;
    }
    return true;
  });
}

export function renderMenuView(container, state, actions) {
  const platforms = state.platforms;
  const products = state.products;
  const diffItems = state.diffSummary?.items || [];

  const diffByProduct = new Map();
  for (const d of diffItems) {
    if (!diffByProduct.has(d.productId)) {
      diffByProduct.set(d.productId, new Map());
    }
    diffByProduct.get(d.productId).set(d.platformKey, d);
  }

  const categories = Array.from(
    new Set(products.map((p) => p.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'tr-TR'));

  const filtered = filterProducts(products, state.filters, diffByProduct);
  const activeCount = products.filter((p) => p.active !== false).length;
  const pendingCount = state.diffSummary?.totalChanges ?? diffItems.length;
  const avgBasePrice = products.length
    ? products.reduce((sum, p) => sum + (Number(p.basePrice) || 0), 0) / products.length
    : 0;

  const kpiStrip = el(
    'div',
    { className: 'kpi-strip' },
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Toplam Menü Ürünü'),
      el('span', { className: 'kpi-value num' }, String(products.length))
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Satışa Açık Ürün'),
      el('span', { className: 'kpi-value kpi-value--green num' }, String(activeCount))
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Bekleyen Kanal Değişikliği'),
      el('span', { className: `kpi-value ${pendingCount > 0 ? 'kpi-value--gold' : 'kpi-value--green'} num` }, String(pendingCount))
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Ortalama Kaynak Fiyat'),
      el('span', { className: 'kpi-value num' }, formatCurrency(avgBasePrice))
    )
  );

  const searchInput = el('input', {
    type: 'search',
    id: 'menu-search-input',
    name: 'q',
    placeholder: 'Ürün adı veya SKU ara…',
    value: state.filters.query || '',
    autocorrect: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    onInput: (e) => {
      actions.updateFilters({ query: e.target.value });
    }
  });

  const categorySelect = el(
    'select',
    {
      id: 'menu-category-filter',
      name: 'category',
      onChange: (e) => actions.updateFilters({ category: e.target.value })
    },
    el('option', { value: 'all', selected: state.filters.category === 'all' }, 'Tüm Kategoriler'),
    ...categories.map((cat) =>
      el('option', { value: cat, selected: state.filters.category === cat }, cat)
    )
  );

  const statusSelect = el(
    'select',
    {
      id: 'menu-status-filter',
      name: 'status',
      onChange: (e) => actions.updateFilters({ status: e.target.value })
    },
    el('option', { value: 'all', selected: state.filters.status === 'all' }, 'Tüm Durumlar'),
    el('option', { value: 'active', selected: state.filters.status === 'active' }, 'Sadece Satışa Açık'),
    el('option', { value: 'passive', selected: state.filters.status === 'passive' }, 'Pasif / Kapalı'),
    el('option', { value: 'pending', selected: state.filters.status === 'pending' }, 'Yayın Bekleyenler'),
    el('option', { value: 'override', selected: state.filters.status === 'override' }, 'Özel Fiyat İstisnası Olanlar')
  );

  const toolbar = el(
    'div',
    { className: 'toolbar-card' },
    el(
      'search',
      null,
      el(
        'form',
        {
          className: 'search-form',
          onSubmit: (e) => {
            e.preventDefault();
            actions.updateFilters({ query: searchInput.value });
          }
        },
        el('div', { className: 'filter-field filter-field--search' },
          el('label', { for: 'menu-search-input' }, 'Menüde Ara'),
          searchInput
        ),
        el('div', { className: 'filter-field' },
          el('label', { for: 'menu-category-filter' }, 'Kategori'),
          categorySelect
        ),
        el('div', { className: 'filter-field' },
          el('label', { for: 'menu-status-filter' }, 'Durum Filtresi'),
          statusSelect
        )
      )
    ),
    el(
      'div',
      { className: 'toolbar-actions' },
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => actions.openBulkModal()
        },
        svgIcon('sliders', 16),
        'Toplu Fiyat / Durum Revizyonu'
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => actions.openProductModal(null)
        },
        svgIcon('plus', 16),
        'Yeni Ürün Ekle'
      )
    )
  );

  const pendingBar = pendingCount > 0
    ? el(
        'div',
        { className: 'pending-bar' },
        el(
          'div',
          { className: 'pending-bar__info' },
          svgIcon('alert', 18),
          el('span', { className: 'num' }, `${pendingCount} kanal güncellemesi yayınlanmayı bekliyor.`),
          el('span', { className: 'field-hint' }, `(${state.diffSummary?.apiReadyCount || 0} API anlık, ${state.diffSummary?.portalCount || 0} panel onayı / aktarım)`)
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: () => actions.switchTab('publish')
          },
          svgIcon('upload', 16),
          'Değişiklikleri Önizle & Canlıya Al'
        )
      )
    : null;

  let matrixBlock;
  if (products.length === 0) {
    matrixBlock = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Menüde henüz ürün yok'),
      el('p', null, 'İlk ürünü ekleyerek Yemeksepeti, Trendyol Go ve Migros Yemek matrisini yönetmeye başlayın.'),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => actions.openProductModal(null)
        },
        svgIcon('plus', 16),
        'Yeni Ürün Ekle'
      )
    );
  } else if (filtered.length === 0) {
    matrixBlock = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Filtreyle eşleşen ürün bulunamadı'),
      el('p', null, 'Arama metnini veya kategori/durum filtresini sıfırlayarak tüm menüyü görüntüleyebilirsiniz.'),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => actions.updateFilters({ query: '', category: 'all', status: 'all' })
        },
        'Filtreleri Temizle'
      )
    );
  } else {
    const p1 = platforms[0] || { key: 'yemeksepeti', label: 'Yemeksepeti' };
    const p2 = platforms[1] || { key: 'trendyol_go', label: 'Trendyol Go' };
    const p3 = platforms[2] || { key: 'migros_yemek', label: 'Migros Yemek' };

    const labelVars = {
      '--label-1': '"Ürün"',
      '--label-2': '"Kategori"',
      '--label-3': '"Kaynak Fiyat"',
      '--label-4': `"${getPlatformMeta(p1.key).label}"`,
      '--label-5': `"${getPlatformMeta(p2.key).label}"`,
      '--label-6': `"${getPlatformMeta(p3.key).label}"`,
      '--label-7': '"İşlemler"'
    };

    const rows = filtered.map((product) => {
      const productDiffs = diffByProduct.get(product.id) || new Map();
      const thumbUrl = resolveImageUrl(product.imageFile);

      const thumbNode = thumbUrl
        ? el('img', {
            src: thumbUrl,
            alt: product.name || 'Ürün görseli',
            className: 'product-thumb',
            width: 46,
            height: 46,
            loading: 'lazy',
            decoding: 'async'
          })
        : el(
            'div',
            { className: 'product-thumb product-thumb--empty', 'aria-hidden': 'true' },
            (product.name || 'KP').trim().slice(0, 2).toLocaleUpperCase('tr-TR')
          );

      const productHeaderCell = el(
        'th',
        { scope: 'row' },
        el(
          'div',
          { className: 'product-cell' },
          thumbNode,
          el(
            'div',
            { className: 'product-meta' },
            el(
              'div',
              { className: 'product-title-row' },
              el('span', { className: 'product-name' }, product.name || 'İsimsiz Ürün'),
              product.active === false
                ? el('span', { className: 'badge badge--red' }, 'Genel Pasif')
                : null
            ),
            el(
              'div',
              { className: 'product-sub' },
              product.portionLabel ? el('span', null, product.portionLabel) : null,
              product.sku ? el('span', { className: 'sku-chip' }, product.sku) : null
            )
          )
        )
      );

      const platformCells = [p1, p2, p3].map((plat) => {
        const pData = product.platforms?.[plat.key] || {};
        const isChannelOpen = product.active !== false && pData.active !== false;
        const { price, isOverride } = getEffectivePrice(product, plat);
        const diffItem = productDiffs.get(plat.key);
        const syncMeta = getPlatformSyncMeta(product, plat, diffItem);
        const marginPct = Number(plat.pricingRule?.marginPct ?? 0);
        const ruleHint = isOverride
          ? 'Özel Fiyat'
          : (marginPct === 0 ? 'Kaynak ile aynı' : `Kural +${marginPct}%`);

        const toggleBtn = el(
          'button',
          {
            type: 'button',
            className: 'switch-btn',
            'aria-pressed': String(isChannelOpen),
            'aria-label': `${product.name} — ${getPlatformMeta(plat.key).label} satış durumu: ${isChannelOpen ? 'Açık' : 'Kapalı'}. Değiştirmek için tıklayın.`,
            disabled: Boolean(state.busyProductIds?.[product.id]),
            onClick: () => actions.toggleProductPlatform(product, plat.key, !isChannelOpen)
          },
          el('span', { className: 'switch-dot', 'aria-hidden': 'true' }),
          isChannelOpen ? 'Açık' : 'Kapalı'
        );

        return el(
          'td',
          null,
          el(
            'div',
            { className: 'platform-cell' },
            el(
              'div',
              { className: 'platform-cell__top' },
              el('span', { className: 'price-value num' }, formatCurrency(price)),
              buildSyncBadge(syncMeta)
            ),
            el(
              'div',
              { className: 'platform-cell__top' },
              el('span', { className: `price-source-note ${isOverride ? 'price-source-note--override' : ''}` }, ruleHint),
              toggleBtn
            )
          )
        );
      });

      return el(
        'tr',
        null,
        productHeaderCell,
        el('td', null, el('span', { className: 'badge badge--neutral' }, product.category || 'Kategorisiz')),
        el('td', null, el('span', { className: 'price-value num' }, formatCurrency(product.basePrice))),
        ...platformCells,
        el(
          'td',
          null,
          el(
            'div',
            { className: 'row-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                onClick: () => actions.openProductModal(product)
              },
              svgIcon('edit', 14),
              'Düzenle'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-soft-danger btn-sm',
                onClick: () => actions.confirmDeleteProduct(product)
              },
              svgIcon('trash', 14),
              'Sil'
            )
          )
        )
      );
    });

    matrixBlock = el(
      'div',
      {
        tabindex: '0',
        role: 'region',
        'aria-labelledby': 'menu-table-caption',
        className: 'table-wrapper table-wrapper--matrix'
      },
      el(
        'table',
        { className: 'data-table', style: labelVars },
        el(
          'caption',
          { id: 'menu-table-caption', className: 'table-caption num' },
          `Çoklu Platform Menü ve Fiyat Matrisi (${filtered.length} / ${products.length} ürün gösteriliyor)`
        ),
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { scope: 'col' }, 'Ürün'),
            el('th', { scope: 'col' }, 'Kategori'),
            el('th', { scope: 'col' }, 'Kaynak Fiyat (TL)'),
            el('th', { scope: 'col' }, getPlatformMeta(p1.key).label),
            el('th', { scope: 'col' }, getPlatformMeta(p2.key).label),
            el('th', { scope: 'col' }, getPlatformMeta(p3.key).label),
            el('th', { scope: 'col' }, 'İşlemler')
          )
        ),
        el('tbody', null, ...rows)
      )
    );
  }

  replaceChildren(container, kpiStrip, toolbar, pendingBar, matrixBlock);
}

function serializeModifierOptions(options) {
  if (!Array.isArray(options)) return '';
  return options
    .map((opt) => {
      if (typeof opt === 'string') return opt;
      const name = opt.name || opt.label || '';
      const price = Number(opt.priceDelta ?? opt.price ?? opt.extraPrice ?? 0);
      return price > 0 ? `${name} (+${price})` : name;
    })
    .filter(Boolean)
    .join(', ');
}

function parseModifierOptions(rawText) {
  return String(rawText || '')
    .split(',')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, idx) => {
      const match = chunk.match(/^(.*?)\s*\(\s*\+?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:₺|TL)?\s*\)$/i);
      const name = match ? match[1].trim() : chunk;
      const priceDelta = match ? (Number(match[2].replace(',', '.')) || 0) : 0;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `opt-${idx + 1}`;
      return {
        id: slug,
        name,
        priceDelta,
        isActive: true
      };
    });
}

function basenameFile(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return '';
  const parts = raw.split('/');
  return parts[parts.length - 1] || '';
}

function fileStem(filePath) {
  return basenameFile(filePath).replace(/\.[^.]+$/, '').toLowerCase();
}

export function openProductModal({ dialog, form, bodyEl, titleEl, submitBtn, product, state, validationSync, onSave }) {
  const isEdit = Boolean(product && product.id);
  titleEl.textContent = isEdit ? `Ürünü Düzenle: ${product.name}` : 'Yeni Menü Ürünü Ekle';
  submitBtn.textContent = isEdit ? 'Değişiklikleri Kaydet' : 'Ürünü Oluştur';

  const categories = Array.from(
    new Set([
      ...(Array.isArray(state.categories) ? state.categories.map((c) => c.name || c) : []),
      'Kebaplar & Izgaralar',
      'Tavuk Izgaralar',
      'Dürümler',
      'Mezeler',
      'Salatalar',
      'İçecekler & Yan Ürünler',
      ...state.products.map((p) => p.category).filter(Boolean)
    ])
  );

  const imageCatalog = Array.isArray(state.images) && state.images.length
    ? state.images.map((img) => (typeof img === 'string' ? { file: resolveImageUrl(img), label: basenameFile(img) } : { ...img, file: resolveImageUrl(img.file) }))
    : LOCAL_PRODUCT_IMAGES;

  const rawCurrentImage = product?.imageFile || '';
  const currentBase = basenameFile(rawCurrentImage);
  const currentStem = fileStem(rawCurrentImage);
  const matchedCatalogImg = imageCatalog.find(
    (img) => img.file === rawCurrentImage || basenameFile(img.file) === currentBase || (currentStem && fileStem(img.file) === currentStem)
  );
  const currentImage = matchedCatalogImg ? matchedCatalogImg.file : (rawCurrentImage ? resolveImageUrl(rawCurrentImage) : '');

  const allImages = [
    { file: '', label: 'Görsel Yok (Seçilmedi)' },
    ...(currentImage && !matchedCatalogImg ? [{ file: currentImage, label: currentImage }] : []),
    ...imageCatalog
  ];

  const modifierState = Array.isArray(product?.modifierGroups)
    ? product.modifierGroups.map((g, i) => ({
        id: g.id || `group-${i + 1}`,
        name: g.name || '',
        minSelect: Number(g.minSelections ?? g.minSelect ?? 0),
        maxSelect: Number(g.maxSelections ?? g.maxSelect ?? 1),
        optionsText: serializeModifierOptions(g.options)
      }))
    : [];

  const previewImg = el('img', {
    src: currentImage ? resolveImageUrl(currentImage) : '/kp-media/logo.png',
    alt: 'Seçili ürün görseli önizlemesi',
    className: 'image-preview-box',
    width: 84,
    height: 84
  });

  const imageSelect = el(
    'select',
    {
      id: 'pf-image',
      name: 'imageFile',
      onChange: (e) => {
        previewImg.src = e.target.value ? resolveImageUrl(e.target.value) : '/kp-media/logo.png';
      }
    },
    ...allImages.map((img) =>
      el('option', { value: img.file, selected: img.file === currentImage }, img.file ? `${img.label} (${basenameFile(img.file)})` : img.label)
    )
  );

  const modifierContainer = el('div', { className: 'modifier-list' });

  const renderModifiers = () => {
    if (modifierState.length === 0) {
      replaceChildren(
        modifierContainer,
        el('p', { className: 'field-hint' }, 'Henüz opsiyon grubu eklenmedi (örn. Acı Tercihi, Lavaş Seçimi).')
      );
      return;
    }

    const cards = modifierState.map((group, idx) =>
      el(
        'div',
        { className: 'modifier-card' },
        el(
          'div',
          { className: 'modifier-card__head' },
          el('strong', null, `Opsiyon Grubu #${idx + 1}`),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-soft-danger btn-sm',
              onClick: () => {
                modifierState.splice(idx, 1);
                renderModifiers();
              }
            },
            'Grubu Kaldır'
          )
        ),
        el(
          'div',
          { className: 'form-grid-2' },
          el(
            'div',
            { className: 'field' },
            el('label', { for: `mod-name-${idx}` }, 'Grup Adı'),
            el('input', {
              type: 'text',
              id: `mod-name-${idx}`,
              value: group.name,
              placeholder: 'Örn: Acı Tercihi',
              onInput: (e) => { group.name = e.target.value; }
            })
          ),
          el(
            'div',
            { className: 'form-grid-2' },
            el(
              'div',
              { className: 'field' },
              el('label', { for: `mod-min-${idx}` }, 'Min Seçim'),
              el('input', {
                type: 'number',
                id: `mod-min-${idx}`,
                min: '0',
                step: '1',
                value: String(group.minSelect),
                onInput: (e) => { group.minSelect = Number(e.target.value) || 0; }
              })
            ),
            el(
              'div',
              { className: 'field' },
              el('label', { for: `mod-max-${idx}` }, 'Maks Seçim'),
              el('input', {
                type: 'number',
                id: `mod-max-${idx}`,
                min: '1',
                step: '1',
                value: String(group.maxSelect),
                onInput: (e) => { group.maxSelect = Number(e.target.value) || 1; }
              })
            )
          )
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { for: `mod-opts-${idx}` }, 'Seçenekler (virgülle ayırın, ek fiyat için (+15) yazın)'),
          el('input', {
            type: 'text',
            id: `mod-opts-${idx}`,
            value: group.optionsText,
            placeholder: 'Örn: Normal, Bol Acılı, Ekstra Lavaş (+20)',
            onInput: (e) => { group.optionsText = e.target.value; }
          })
        )
      )
    );

    replaceChildren(modifierContainer, ...cards);
  };

  renderModifiers();

  const platformInputs = state.platforms.map((plat) => {
    const pData = product?.platforms?.[plat.key] || {};
    const rulePrice = calculateRulePrice(product?.basePrice || 0, plat.pricingRule);
    const activeChk = el('input', {
      type: 'checkbox',
      id: `pf-plat-active-${plat.key}`,
      name: `plat_active_${plat.key}`,
      checked: pData.active !== false
    });
    const overrideInput = el('input', {
      type: 'number',
      id: `pf-plat-price-${plat.key}`,
      name: `plat_price_${plat.key}`,
      min: '0',
      step: '0.5',
      inputmode: 'decimal',
      value: pData.priceOverride != null && pData.priceOverride !== '' ? String(pData.priceOverride) : '',
      placeholder: `Kural: ${rulePrice} ₺`
    });
    const hintSpan = el('span', { className: 'field-hint num', dataset: { ruleHintFor: plat.key } }, `Boş bırakılırsa kural fiyatı: ${formatCurrency(rulePrice)}`);

    return {
      key: plat.key,
      activeChk,
      overrideInput,
      hintSpan,
      node: el(
        'div',
        { className: 'platform-override-card' },
        el('strong', null, getPlatformMeta(plat.key).label),
        el(
          'label',
          { className: 'checkbox-row', for: activeChk.id },
          activeChk,
          'Bu platformda satışa açık'
        ),
        el(
          'div',
          { className: 'field' },
          el('label', { for: overrideInput.id }, 'Özel Fiyat İstisnası (TL)'),
          overrideInput,
          hintSpan
        )
      )
    };
  });

  const basePriceInput = el('input', {
    type: 'number',
    id: 'pf-base-price',
    name: 'basePrice',
    min: '0',
    step: '0.5',
    inputmode: 'decimal',
    required: true,
    value: product?.basePrice != null ? String(product.basePrice) : '',
    'data-error': 'pf-base-price-error',
    onInput: (e) => {
      const val = Number(e.target.value) || 0;
      for (const item of platformInputs) {
        const plat = state.platforms.find((p) => p.key === item.key);
        const rp = calculateRulePrice(val, plat?.pricingRule);
        item.overrideInput.placeholder = `Kural: ${rp} ₺`;
        item.hintSpan.textContent = `Boş bırakılırsa kural fiyatı: ${formatCurrency(rp)}`;
      }
    }
  });

  const nameInput = el('input', {
    type: 'text',
    id: 'pf-name',
    name: 'name',
    required: true,
    minlength: '2',
    autofocus: true,
    value: product?.name || '',
    'data-error': 'pf-name-error'
  });

  const categoryInput = el('input', {
    type: 'text',
    id: 'pf-category',
    name: 'category',
    list: 'product-categories-list',
    required: true,
    value: product?.category || 'Kebaplar & Izgaralar',
    'data-error': 'pf-category-error'
  });

  const categoryDatalist = el(
    'datalist',
    { id: 'product-categories-list' },
    ...categories.map((cat) => el('option', { value: cat }))
  );

  const skuInput = el('input', {
    type: 'text',
    id: 'pf-sku',
    name: 'sku',
    value: product?.sku || '',
    autocorrect: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    placeholder: 'Örn: KP-ADN-01'
  });

  const portionInput = el('input', {
    type: 'text',
    id: 'pf-portion',
    name: 'portionLabel',
    value: product?.portionLabel || '1 Porsiyon',
    placeholder: 'Örn: 1 Porsiyon · 180 g'
  });

  const activeInput = el('input', {
    type: 'checkbox',
    id: 'pf-active',
    name: 'active',
    checked: product ? product.active !== false : true
  });

  const descriptionInput = el('textarea', {
    id: 'pf-description',
    name: 'description',
    placeholder: 'Müşteriye görünecek ürün açıklaması…'
  }, product?.description || '');

  replaceChildren(
    bodyEl,
    el(
      'div',
      { className: 'form-grid-2' },
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'pf-name' }, 'Ürün Adı *'),
        nameInput,
        el('span', { id: 'pf-name-error', className: 'error-msg' }, 'Lütfen en az 2 karakterlik bir ürün adı girin.')
      ),
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'pf-category' }, 'Kategori *'),
        categoryInput,
        categoryDatalist,
        el('span', { id: 'pf-category-error', className: 'error-msg' }, 'Lütfen ürün kategorisini belirtin.')
      )
    ),
    el(
      'div',
      { className: 'form-grid-2' },
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'pf-base-price' }, 'Kaynak Fiyat (TL) *'),
        basePriceInput,
        el('span', { id: 'pf-base-price-error', className: 'error-msg' }, 'Geçerli ve 0 veya üzeri bir fiyat girin.')
      ),
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'pf-portion' }, 'Porsiyon / Gramaj Etiketi'),
        portionInput
      )
    ),
    el(
      'div',
      { className: 'form-grid-2' },
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'pf-sku' }, 'SKU / Katalog Kodu'),
        skuInput
      ),
      el(
        'div',
        { className: 'field', style: { 'justify-content': 'end' } },
        el(
          'label',
          { className: 'checkbox-row', for: 'pf-active' },
          activeInput,
          'Ürün genel olarak satışa açık'
        )
      )
    ),
    el(
      'div',
      { className: 'field' },
      el('label', { for: 'pf-description' }, 'Açıklama'),
      descriptionInput
    ),
    el(
      'fieldset',
      { className: 'fieldset-card' },
      el('legend', null, 'Ürün Görseli (Yerel Katalog)'),
      el(
        'div',
        { className: 'image-picker-row' },
        previewImg,
        el(
          'div',
          { className: 'field' },
          el('label', { for: 'pf-image' }, 'Görsel Dosyası Seç'),
          imageSelect,
          el('span', { className: 'field-hint' }, 'Değişiklikler yapısal güncelleme olarak yayın kuyruğuna eklenir.')
        )
      )
    ),
    el(
      'fieldset',
      { className: 'fieldset-card' },
      el('legend', null, 'Platform Fiyat İstisnaları ve Kanal Durumu'),
      el('div', { className: 'platform-override-grid' }, ...platformInputs.map((p) => p.node))
    ),
    el(
      'fieldset',
      { className: 'fieldset-card' },
      el('legend', null, 'Seçenek / Opsiyon Grupları'),
      modifierContainer,
      el(
        'div',
        null,
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              modifierState.push({ name: '', minSelect: 0, maxSelect: 1, optionsText: '' });
              renderModifiers();
            }
          },
          svgIcon('plus', 14),
          'Opsiyon Grubu Ekle'
        )
      )
    )
  );

  validationSync.markInitialControls(form);

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      const firstInvalid = form.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    const mappingsPayload = {};
    for (const item of platformInputs) {
      const rawOverride = item.overrideInput.value.trim();
      mappingsPayload[item.key] = {
        enabled: item.activeChk.checked,
        priceOverride: rawOverride === '' ? null : Number(rawOverride)
      };
    }

    const cleanImageVal = imageSelect.value ? basenameFile(imageSelect.value) : '';
    const catNameVal = categoryInput.value.trim();

    const payload = {
      name: nameInput.value.trim(),
      categoryName: catNameVal,
      category: catNameVal,
      sku: skuInput.value.trim() || undefined,
      basePrice: Number(basePriceInput.value),
      portionLabel: portionInput.value.trim(),
      isActive: activeInput.checked,
      description: descriptionInput.value.trim(),
      imageFile: cleanImageVal,
      modifierGroups: modifierState
        .filter((g) => g.name.trim())
        .map((g, idx) => ({
          id: g.id || `group-${idx + 1}`,
          name: g.name.trim(),
          required: g.minSelect > 0,
          minSelections: g.minSelect,
          maxSelections: Math.max(g.minSelect, g.maxSelect),
          options: parseModifierOptions(g.optionsText)
        })),
      mappings: mappingsPayload
    };

    submitBtn.disabled = true;
    try {
      await onSave(payload, isEdit ? product.id : null);
      dialog.close('saved');
    } finally {
      submitBtn.disabled = false;
    }
  };

  dialog.showModal();
}

export function openBulkModal({ dialog, form, bodyEl, submitBtn, state, onApply }) {
  const categories = Array.from(
    new Set(state.products.map((p) => p.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'tr-TR'));

  const bulkState = {
    scope: 'all',
    category: categories[0] || '',
    selectedIds: new Set(state.products.map((p) => p.id)),
    target: 'base',
    operation: 'percent_inc',
    value: 10,
    rounding: 'nearest_1'
  };

  const categoryField = el(
    'div',
    { className: 'field', hidden: true },
    el('label', { for: 'bulk-category' }, 'Hedef Kategori'),
    el(
      'select',
      {
        id: 'bulk-category',
        name: 'category',
        onChange: (e) => {
          bulkState.category = e.target.value;
          updatePreview();
        }
      },
      ...categories.map((c) => el('option', { value: c }, c))
    )
  );

  const checklistBox = el(
    'div',
    { className: 'field', hidden: true },
    el('label', null, 'Etkilenecek Ürünleri Seçin'),
    el(
      'div',
      { className: 'bulk-product-checklist' },
      ...state.products.map((prod) => {
        const chk = el('input', {
          type: 'checkbox',
          checked: bulkState.selectedIds.has(prod.id),
          onChange: (e) => {
            if (e.target.checked) bulkState.selectedIds.add(prod.id);
            else bulkState.selectedIds.delete(prod.id);
            updatePreview();
          }
        });
        return el('label', { className: 'checkbox-row' }, chk, prod.name);
      })
    )
  );

  const valueInput = el('input', {
    type: 'number',
    id: 'bulk-value',
    name: 'value',
    step: '0.5',
    value: String(bulkState.value),
    onInput: (e) => {
      bulkState.value = Number(e.target.value) || 0;
      updatePreview();
    }
  });

  const valueField = el(
    'div',
    { className: 'field' },
    el('label', { for: 'bulk-value' }, 'Değer (% veya TL)'),
    valueInput
  );

  const roundingSelect = el(
    'select',
    {
      id: 'bulk-rounding',
      name: 'rounding',
      onChange: (e) => {
        bulkState.rounding = e.target.value;
        updatePreview();
      }
    },
    el('option', { value: 'none' }, 'Yuvarlama Yok'),
    el('option', { value: 'nearest_1', selected: true }, 'En Yakın 1 TL'),
    el('option', { value: 'nearest_5' }, 'En Yakın 5 TL'),
    el('option', { value: 'ceil_5' }, 'Yukarı 5 TL Katı')
  );

  const roundingField = el(
    'div',
    { className: 'field' },
    el('label', { for: 'bulk-rounding' }, 'Fiyat Yuvarlama'),
    roundingSelect
  );

  const previewBox = el('div', { className: 'bulk-preview-box' });

  const getAffectedProducts = () => {
    if (bulkState.scope === 'category') {
      return state.products.filter((p) => p.category === bulkState.category);
    }
    if (bulkState.scope === 'selected') {
      return state.products.filter((p) => bulkState.selectedIds.has(p.id));
    }
    return state.products;
  };

  const computeNewPrice = (oldPrice) => {
    const base = Number(oldPrice) || 0;
    const val = Number(bulkState.value) || 0;
    let next = base;
    if (bulkState.operation === 'percent_inc') next = base * (1 + val / 100);
    else if (bulkState.operation === 'percent_dec') next = base * (1 - val / 100);
    else if (bulkState.operation === 'amount_delta') next = base + val;
    return roundPrice(next, bulkState.rounding);
  };

  const updatePreview = () => {
    const isStatusOp = bulkState.operation === 'activate' || bulkState.operation === 'deactivate';
    valueField.hidden = isStatusOp;
    roundingField.hidden = isStatusOp;
    categoryField.hidden = bulkState.scope !== 'category';
    checklistBox.hidden = bulkState.scope !== 'selected';

    const affected = getAffectedProducts();
    submitBtn.textContent = `Revizyonu Uygula (${affected.length} Ürün)`;
    submitBtn.disabled = affected.length === 0;

    if (affected.length === 0) {
      replaceChildren(
        previewBox,
        el('div', { style: { padding: '14px', color: 'var(--ink-muted)' } }, 'Seçilen kapsama uyan ürün yok.')
      );
      return;
    }

    const previewRows = affected.map((prod) => {
      let oldLabel = '';
      let newLabel = '';

      if (isStatusOp) {
        const targetOpen = bulkState.operation === 'activate';
        const curOpen = bulkState.target === 'base' || bulkState.target === 'all'
          ? prod.active !== false
          : (prod.active !== false && prod.platforms?.[bulkState.target]?.active !== false);
        oldLabel = curOpen ? 'Satışa Açık' : 'Kapalı';
        newLabel = targetOpen ? 'Satışa Açık' : 'Kapalı';
      } else {
        let oldPrice = Number(prod.basePrice) || 0;
        if (bulkState.target !== 'base' && bulkState.target !== 'all') {
          const plat = state.platforms.find((p) => p.key === bulkState.target);
          oldPrice = plat ? getEffectivePrice(prod, plat).price : oldPrice;
        }
        const newPrice = computeNewPrice(oldPrice);
        oldLabel = formatCurrency(oldPrice);
        newLabel = formatCurrency(newPrice);
      }

      return el(
        'tr',
        null,
        el('td', null, prod.name),
        el('td', { className: 'num' }, oldLabel),
        el('td', { className: 'num', style: { 'font-weight': '700', color: 'var(--brand-green)' } }, newLabel)
      );
    });

    replaceChildren(
      previewBox,
      el(
        'table',
        { className: 'data-table' },
        el(
          'thead',
          null,
          el('tr', null, el('th', { scope: 'col' }, 'Ürün'), el('th', { scope: 'col' }, 'Mevcut'), el('th', { scope: 'col' }, 'Yeni'))
        ),
        el('tbody', null, ...previewRows)
      )
    );
  };

  const scopeRadios = [
    { value: 'all', label: 'Tüm Ürünler' },
    { value: 'category', label: 'Seçili Kategori' },
    { value: 'selected', label: 'Seçili Ürünler' }
  ].map((opt, index) => {
    const radio = el('input', {
      type: 'radio',
      name: 'bulkScope',
      value: opt.value,
      checked: index === 0,
      onChange: () => {
        bulkState.scope = opt.value;
        updatePreview();
      }
    });
    return el('label', { className: 'radio-pill' }, radio, opt.label);
  });

  const targetSelect = el(
    'select',
    {
      id: 'bulk-target',
      name: 'target',
      onChange: (e) => {
        bulkState.target = e.target.value;
        updatePreview();
      }
    },
    el('option', { value: 'base', selected: true }, 'Kaynak Fiyat (Kural Bağlı Kanallar)'),
    el('option', { value: 'all' }, 'Tüm Platformlar (Özel / Durum)'),
    ...state.platforms.map((p) =>
      el('option', { value: p.key }, getPlatformMeta(p.key).label)
    )
  );

  const operationSelect = el(
    'select',
    {
      id: 'bulk-operation',
      name: 'operation',
      onChange: (e) => {
        bulkState.operation = e.target.value;
        updatePreview();
      }
    },
    el('option', { value: 'percent_inc', selected: true }, '+% Fiyat Artışı'),
    el('option', { value: 'percent_dec' }, '-% Fiyat İndirimi'),
    el('option', { value: 'amount_delta' }, '±TL Sabit Tutar Ekle / Çıkar'),
    el('option', { value: 'activate' }, 'Toplu Satışa Aç'),
    el('option', { value: 'deactivate' }, 'Toplu Satışa Kapat')
  );

  replaceChildren(
    bodyEl,
    el(
      'fieldset',
      { className: 'fieldset-card' },
      el('legend', null, '1. Kapsam Seçimi'),
      el('div', { className: 'radio-group' }, ...scopeRadios),
      categoryField,
      checklistBox
    ),
    el(
      'div',
      { className: 'form-grid-2' },
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'bulk-target' }, '2. Hedef Alan / Kanal'),
        targetSelect
      ),
      el(
        'div',
        { className: 'field' },
        el('label', { for: 'bulk-operation' }, '3. Uygulanacak İşlem'),
        operationSelect
      )
    ),
    el('div', { className: 'form-grid-2' }, valueField, roundingField),
    el(
      'div',
      { className: 'field' },
      el('label', null, 'Canlı Önce / Sonra Önizleme'),
      previewBox
    )
  );

  updatePreview();

  form.onsubmit = async (event) => {
    event.preventDefault();
    const affected = getAffectedProducts();
    if (!affected.length) return;
    submitBtn.disabled = true;
    try {
      await onApply({
        scope: bulkState.scope,
        category: bulkState.category,
        productIds: affected.map((p) => p.id),
        target: bulkState.target,
        operation: bulkState.operation,
        value: bulkState.value,
        rounding: bulkState.rounding
      });
      dialog.close('applied');
    } finally {
      submitBtn.disabled = false;
    }
  };

  dialog.showModal();
}
