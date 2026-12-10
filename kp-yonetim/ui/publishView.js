import {
  el,
  replaceChildren,
  svgIcon,
  calculateRulePrice,
  getPlatformMeta,
  canonicalPlatformId
} from './dom.js';

function buildPlatformPayloadPreview(platformState, products) {
  const canonical = canonicalPlatformId(platformState.key);
  const creds = platformState.credentials || {};
  const mappedItems = products.map((product) => {
    const pData = product.platforms?.[platformState.key] || {};
    const effectivePrice = pData.priceOverride != null && pData.priceOverride !== ''
      ? Number(pData.priceOverride)
      : calculateRulePrice(product.basePrice, platformState.pricingRule);
    const active = product.active !== false && pData.active !== false;
    return {
      product,
      effectivePrice,
      active
    };
  });

  if (canonical === 'yemeksepeti') {
    return {
      schema: 'CatalogImportV2',
      chainId: creds.chainId || creds.vendorId || 'kasik-payi-beyoglu',
      vendorId: creds.vendorId || 'kp-ys-001',
      categories: Array.from(new Set(products.map((p) => p.category || 'Genel'))).map((cat) => ({
        name: cat,
        items: mappedItems
          .filter((m) => (m.product.category || 'Genel') === cat)
          .map((m) => ({
            remoteCode: m.product.sku || m.product.id,
            title: m.product.name,
            description: m.product.description || '',
            price: m.effectivePrice,
            available: m.active,
            imageFile: m.product.imageFile || null,
            modifierGroups: m.product.modifierGroups || []
          }))
      }))
    };
  }

  if (canonical === 'trendyol_go') {
    return {
      schema: 'SelfIntegrationBatchPriceAndStock',
      sellerId: creds.sellerId || 'SELLER_ID',
      storeId: creds.storeId || 'STORE_ID',
      items: mappedItems.map((m) => ({
        barcode: m.product.sku || m.product.id,
        title: m.product.name,
        sellingPrice: m.effectivePrice,
        originalPrice: Number(m.product.basePrice) || m.effectivePrice,
        status: m.active ? 'ACTIVE' : 'PASSIVE'
      }))
    };
  }

  return {
    schema: 'MigrosGourmetMenuSync',
    restaurantCode: creds.restaurantCode || creds.storeCode || 'KP-MGR-01',
    posProvider: creds.posProvider || 'Kaşık Payı Hub',
    items: mappedItems.map((m) => ({
      externalId: m.product.sku || m.product.id,
      name: m.product.name,
      category: m.product.category || 'Genel',
      price: m.effectivePrice,
      isAvailable: m.active,
      portionLabel: m.product.portionLabel || ''
    }))
  };
}

function summarizeDiffForPlatform(platformKey, diffItems) {
  const items = diffItems.filter((d) => d.platformKey === platformKey);
  const apiReady = items.filter((d) => d.kind !== 'structural' && !d.requiresPortal);
  const portalRequired = items.filter((d) => d.kind === 'structural' || d.requiresPortal);
  return {
    total: items.length,
    apiReadyCount: apiReady.length,
    portalCount: portalRequired.length,
    items
  };
}

export function renderPublishView(container, state, actions) {
  const platforms = state.platforms;
  const diffItems = state.diffSummary?.items || [];

  if (!state.selectedPublishPlatforms) {
    state.selectedPublishPlatforms = new Set(platforms.map((p) => p.key));
  }
  if (!state.publishDiffFilter) {
    state.publishDiffFilter = 'all';
  }
  if (!state.exportPreviewPlatform && platforms[0]) {
    state.exportPreviewPlatform = platforms[0].key;
  }

  const platformCards = platforms.map((plat) => {
    const meta = getPlatformMeta(plat.key);
    const summary = summarizeDiffForPlatform(plat.key, diffItems);
    const isChecked = state.selectedPublishPlatforms.has(plat.key);
    const isLive = plat.mode === 'live' || plat.mode === 'canli';

    const checkbox = el('input', {
      type: 'checkbox',
      id: `pub-select-${plat.key}`,
      checked: isChecked,
      onChange: (e) => {
        if (e.target.checked) state.selectedPublishPlatforms.add(plat.key);
        else state.selectedPublishPlatforms.delete(plat.key);
        renderPublishView(container, state, actions);
      }
    });

    return el(
      'article',
      { className: 'platform-summary-card' },
      el(
        'div',
        { className: 'platform-summary-card__head' },
        el(
          'label',
          { className: 'checkbox-row', for: checkbox.id },
          checkbox,
          el('span', { style: { 'font-size': '1rem' } }, meta.label)
        ),
        el(
          'span',
          { className: `badge ${isLive ? 'badge--green' : 'badge--gold'}` },
          isLive ? 'Canlı API' : 'Sandbox Simülasyonu'
        )
      ),
      el(
        'div',
        { className: 'diff-counters' },
        el(
          'div',
          { className: 'diff-counter-row' },
          el('span', null, 'Değişiklik Yok / Eşit Durum'),
          el('span', { className: `badge ${summary.total === 0 ? 'badge--green' : 'badge--neutral'} num` },
            summary.total === 0 ? 'Tamamen Eşit' : `${Math.max(0, state.products.length - summary.total)} ürün`
          )
        ),
        el(
          'div',
          { className: 'diff-counter-row' },
          el('span', null, 'API ile Anında Güncellenecek'),
          el('span', { className: `badge ${summary.apiReadyCount > 0 ? 'badge--green' : 'badge--neutral'} num` },
            String(summary.apiReadyCount)
          )
        ),
        el(
          'div',
          { className: 'diff-counter-row' },
          el('span', null, 'Panel Onayı / Dışa Aktarım Gereken'),
          el('span', { className: `badge ${summary.portalCount > 0 ? 'badge--gold' : 'badge--neutral'} num` },
            String(summary.portalCount)
          )
        )
      ),
      el('p', { className: 'field-hint', style: { margin: '0' } }, meta.portalNote)
    );
  });

  const selectedKeys = Array.from(state.selectedPublishPlatforms);
  const selectedTotalDiffs = diffItems.filter((d) => state.selectedPublishPlatforms.has(d.platformKey)).length;

  const publishHeader = el(
    'div',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Çoklu Platform Yayın Merkezi'),
        el('p', null, 'API ile anında güncellenebilir fiyat/durum değişikliklerini canlıya alın; yapısal değişiklikleri JSON/CSV olarak dışa aktarın.')
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-lg',
          disabled: selectedKeys.length === 0 || state.isPublishing,
          onClick: () => actions.openPublishConfirm(selectedKeys)
        },
        svgIcon('upload', 18),
        selectedTotalDiffs > 0
          ? `Seçili Platformlarda Canlıya Al (${selectedTotalDiffs} Fark)`
          : 'Seçili Platformlarda Canlıya Al'
      )
    ),
    el('div', { className: 'cards-grid-3' }, ...platformCards)
  );

  const filteredDiffs = state.publishDiffFilter === 'all'
    ? diffItems
    : diffItems.filter((d) => d.platformKey === state.publishDiffFilter);

  const filterBtns = [
    { key: 'all', label: `Tümü (${diffItems.length})` },
    ...platforms.map((p) => {
      const cnt = diffItems.filter((d) => d.platformKey === p.key).length;
      return { key: p.key, label: `${getPlatformMeta(p.key).label} (${cnt})` };
    })
  ].map((opt) =>
    el(
      'button',
      {
        type: 'button',
        className: 'segmented-btn',
        'aria-pressed': String(state.publishDiffFilter === opt.key),
        onClick: () => {
          state.publishDiffFilter = opt.key;
          renderPublishView(container, state, actions);
        }
      },
      opt.label
    )
  );

  let diffTableContent;
  if (filteredDiffs.length === 0) {
    diffTableContent = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Bekleyen değişiklik yok'),
      el('p', null, 'Seçili platformlar kaynak menü ve fiyat kurallarıyla tamamen eşit durumda.')
    );
  } else {
    const diffRows = filteredDiffs.map((item) => {
      const meta = getPlatformMeta(item.platformKey);
      const isStructural = item.kind === 'structural' || item.requiresPortal;
      return el(
        'tr',
        null,
        el('td', null, el('strong', null, meta.label)),
        el('th', { scope: 'row' }, item.productName || item.productId),
        el(
          'td',
          null,
          el(
            'span',
            { className: `badge ${isStructural ? 'badge--gold' : 'badge--green'}` },
            svgIcon(isStructural ? 'clock' : 'check', 12),
            isStructural ? 'Yapısal Değişiklik' : 'Fiyat / Durum'
          )
        ),
        el('td', { className: 'num' }, item.oldValueDisplay || '—'),
        el('td', { className: 'num', style: { 'font-weight': '700' } }, item.newValueDisplay || '—'),
        el('td', null, item.reason || (isStructural ? meta.portalNote : meta.apiEndpoint))
      );
    });

    diffTableContent = el(
      'div',
      {
        tabindex: '0',
        role: 'region',
        'aria-labelledby': 'publish-diff-caption',
        className: 'table-wrapper'
      },
      el(
        'table',
        { className: 'data-table' },
        el('caption', { id: 'publish-diff-caption', className: 'table-caption num' }, `Platform Fark Detayları (${filteredDiffs.length} kayıt)`),
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { scope: 'col' }, 'Platform'),
            el('th', { scope: 'col' }, 'Ürün'),
            el('th', { scope: 'col' }, 'Değişiklik Türü'),
            el('th', { scope: 'col' }, 'Mevcut Değer'),
            el('th', { scope: 'col' }, 'Yeni Değer'),
            el('th', { scope: 'col' }, 'Endpoint / Portal Gereksinimi')
          )
        ),
        el('tbody', null, ...diffRows)
      )
    );
  }

  const diffSection = el(
    'div',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Detaylı Değişiklik (Diff) Dökümü'),
        el('p', null, 'Hangi değişikliklerin doğrudan API ile, hangilerinin portal/export ile uygulanacağını inceleyin.')
      ),
      el('div', { className: 'segmented-group', role: 'group', 'aria-label': 'Platform fark filtresi' }, ...filterBtns)
    ),
    diffTableContent
  );

  const activeExportPlatform = platforms.find((p) => p.key === state.exportPreviewPlatform) || platforms[0];
  const exportMeta = activeExportPlatform ? getPlatformMeta(activeExportPlatform.key) : getPlatformMeta('yemeksepeti');
  const backendPayload = state.exportPayloads?.[activeExportPlatform?.key];
  const previewJsonObj = backendPayload || (activeExportPlatform ? buildPlatformPayloadPreview(activeExportPlatform, state.products) : {});
  const previewJsonText = JSON.stringify(previewJsonObj, null, 2);

  const exportPlatformBtns = platforms.map((p) =>
    el(
      'button',
      {
        type: 'button',
        className: 'segmented-btn',
        'aria-pressed': String(activeExportPlatform?.key === p.key),
        onClick: () => {
          state.exportPreviewPlatform = p.key;
          renderPublishView(container, state, actions);
        }
      },
      getPlatformMeta(p.key).label
    )
  );

  const exportKey = activeExportPlatform?.key || 'yemeksepeti';
  const jsonDownloadHref = `/api/sync/export/${encodeURIComponent(exportKey)}?format=json`;
  const csvDownloadHref = `/api/sync/export/${encodeURIComponent(exportKey)}?format=csv`;

  const exportSection = el(
    'div',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Payload Önizleme & Dışa Aktarım (Export)'),
        el('p', null, `${exportMeta.payloadTitle} — Tek tıkla JSON veya CSV indirip portal üzerinden yükleyin.`)
      ),
      el('div', { className: 'segmented-group', role: 'group', 'aria-label': 'Payload platform seçimi' }, ...exportPlatformBtns)
    ),
    el(
      'div',
      { className: 'payload-toolbar' },
      el('span', { className: 'field-hint' }, `Hedef uç nokta: ${exportMeta.apiEndpoint}`),
      el(
        'div',
        { className: 'toolbar-actions' },
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => actions.copyText(previewJsonText, `${exportMeta.label} JSON payload panoya kopyalandı.`)
          },
          svgIcon('copy', 14),
          'JSON Kopyala'
        ),
        el(
          'a',
          {
            href: jsonDownloadHref,
            download: `kasikpayi-${exportKey}.json`,
            className: 'btn btn-secondary btn-sm'
          },
          svgIcon('download', 14),
          'JSON İndir'
        ),
        el(
          'a',
          {
            href: csvDownloadHref,
            download: `kasikpayi-${exportKey}.csv`,
            className: 'btn btn-primary btn-sm'
          },
          svgIcon('download', 14),
          'CSV İndir'
        )
      )
    ),
    el('pre', { className: 'code-preview' }, el('code', null, previewJsonText))
  );

  replaceChildren(container, publishHeader, diffSection, exportSection);
}

export function openPublishConfirmModal({ dialog, bodyEl, submitBtn, selectedKeys, state, onConfirm }) {
  const diffItems = state.diffSummary?.items || [];
  const rows = selectedKeys.map((key) => {
    const plat = state.platforms.find((p) => p.key === key);
    const meta = getPlatformMeta(key);
    const sum = summarizeDiffForPlatform(key, diffItems);
    const isLive = plat?.mode === 'live' || plat?.mode === 'canli';

    return el(
      'div',
      { className: 'diff-counter-row' },
      el(
        'div',
        null,
        el('strong', null, meta.label),
        ' · ',
        el('span', { className: 'field-hint' }, isLive ? 'Canlı API Modu' : 'Sandbox Simülasyonu')
      ),
      el(
        'span',
        { className: 'num' },
        `${sum.apiReadyCount} API güncelleme · ${sum.portalCount} panel/export`
      )
    );
  });

  replaceChildren(
    bodyEl,
    el('p', { style: { margin: '0' } }, 'Aşağıdaki platformlar için yayınlama işlemi başlatılacak. Sandbox modundaki platformlar güvenli simülasyon kaydı oluşturur; canlı moddaki platformlara API isteği gönderilir.'),
    el('div', { className: 'diff-counters' }, ...rows)
  );

  const form = dialog.querySelector('form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    submitBtn.disabled = true;
    try {
      await onConfirm(selectedKeys);
      dialog.close('published');
    } finally {
      submitBtn.disabled = false;
    }
  };

  dialog.showModal();
}
