import {
  el,
  replaceChildren,
  svgIcon,
  formatCurrency,
  calculateRulePrice,
  getPlatformMeta,
  canonicalPlatformId
} from './dom.js';

const PLATFORM_GUIDES = {
  yemeksepeti: {
    summary: 'Teknik Kurulum & Onay Rehberi (Yemeksepeti)',
    steps: [
      'POS Middleware entegrasyonu için Yemeksepeti ile NDA ve teknik entegrasyon sözleşmesi tamamlanmalıdır; doğrudan restoran panelinden açık bir Self-Service API anahtarı verilmez.',
      'POS Middleware kullanılmıyorsa fiyat ve menü değişiklikleri Yemeksepeti Partner Portal veya Catalog Import JSON yüklemesi üzerinden yönetilir.',
      'Catalog Import JSON ile yeni ürün, kategori, açıklama ve görsel gönderimi portal/operasyon onayına tabidir; aktif/pasif ve fiyat güncellemeleri POS API tanımlıysa anlık işlenir.',
      'Webhook / sipariş geri bildirimleri için sunucunuzun HTTPS endpoint adresi Yemeksepeti entegrasyon ekibine tanımlatılmalıdır.'
    ]
  },
  trendyol_go: {
    summary: 'Teknik Kurulum & Onay Rehberi (Trendyol Go)',
    steps: [
      'partner.tgoyemek.com paneline giriş yapın ve Hesap Bilgileri / Entegrasyon Yönetimi bölümünden "SelfIntegration" seçeneğini seçerek API Key ve API Secret oluşturun.',
      'Satıcı ID (Seller ID) ve Şube / Mağaza ID (Store ID) değerlerini panelinizdeki mağaza detayından kopyalayıp aşağıdaki alanlara girin.',
      'SelfIntegration API üzerinden ürün fiyatları ve stok/satış durumu anlık batch isteği ile güncellenir.',
      'Yeni ürün ekleme, kategori düzenleme veya fotoğraf/açıklama değişiklikleri Trendyol Go içerik ekibi onayına tabidir; yayın merkezinden JSON/CSV çıktısı alınabilir.'
    ]
  },
  migros_yemek: {
    summary: 'Teknik Kurulum & Onay Rehberi (Migros Yemek)',
    steps: [
      'yemekoperasyonekibi@migrosonline.com adresine restoran unvanı, şube kodu ve kullanılacak POS Firması bilgisini ileterek Gourmet API için XApiKey talep edin.',
      'Tanımlanan XApiKey, Restoran / Şube Kodu ve POS Firması adını aşağıdaki kimlik alanlarına kaydedin.',
      'Gourmet API fiyat ve ürün müsaitlik (açık/kapalı) güncellemelerini doğrudan kabul eder.',
      'Menü yapısı, yeni ürün, kategori ve görsel değişiklikleri operasyon ekibi kontrolü veya portal yüklemesi gerektirir.'
    ]
  }
};

function getCredentialSchema(canonicalKey) {
  if (canonicalKey === 'yemeksepeti') {
    return [
      { name: 'environment', label: 'Ortam (stg / prod)', type: 'text', placeholder: 'stg' },
      { name: 'baseUrl', label: 'Middleware Base URL', type: 'url', placeholder: 'https://integration-middleware.stg.restaurant-partners.com' },
      { name: 'chainCode', label: 'Chain / Marka Kodu', type: 'text', placeholder: 'Örn: KASIKPAYI' },
      { name: 'posVendorId', label: 'POS Vendor ID', type: 'text', placeholder: 'Örn: KP-BEYOGLU-01' },
      { name: 'platformVendorId', label: 'Platform Vendor ID', type: 'text', placeholder: 'Yemeksepeti şube kodu' },
      { name: 'username', label: 'Middleware Kullanıcı Adı', type: 'text', placeholder: 'API kullanıcı adı' },
      { name: 'password', label: 'Middleware Parola / Secret', type: 'password', isSecret: true },
      { name: 'callbackUrl', label: 'Catalog Callback URL', type: 'url', placeholder: 'https://kasikpayi.com/api/webhooks/yemeksepeti/catalog-callback' }
    ];
  }
  if (canonicalKey === 'trendyol_go') {
    return [
      { name: 'environment', label: 'Ortam (stage / prod)', type: 'text', placeholder: 'stage' },
      { name: 'supplierId', label: 'Satıcı ID (Seller / Supplier ID)', type: 'text', placeholder: 'Örn: 123456' },
      { name: 'storeId', label: 'Şube / Mağaza ID (Store ID)', type: 'text', placeholder: 'Örn: 78901' },
      { name: 'agentName', label: 'Entegrasyon Tipi (Agent)', type: 'text', placeholder: 'SelfIntegration', defaultValue: 'SelfIntegration' },
      { name: 'executorUser', label: 'Yürütücü E-posta', type: 'email', placeholder: 'info@kasikpayi.com' },
      { name: 'apiKey', label: 'API Key', type: 'password', isSecret: true },
      { name: 'apiSecret', label: 'API Secret', type: 'password', isSecret: true }
    ];
  }
  return [
    { name: 'environment', label: 'Ortam (test / prod)', type: 'text', placeholder: 'test' },
    { name: 'storeId', label: 'Restoran / Mağaza ID (Store ID)', type: 'text', placeholder: 'Örn: MGR-3401' },
    { name: 'storeGroupId', label: 'Mağaza Grup ID', type: 'text', placeholder: 'Örn: GRP-01' },
    { name: 'menuId', label: 'Menü ID', type: 'text', placeholder: 'Migros Menü ID' },
    { name: 'apiKey', label: 'XApiKey (API Key)', type: 'password', isSecret: true },
    { name: 'secretKey', label: 'AES Şifreleme Anahtarı (Secret Key)', type: 'password', isSecret: true }
  ];
}

function buildSecretField(platKey, fieldDef, savedValue, hasSavedSecret) {
  const inputId = `cred-${platKey}-${fieldDef.name}`;
  const isMaskedSaved = Boolean(hasSavedSecret);
  const input = el('input', {
    type: 'password',
    id: inputId,
    name: fieldDef.name,
    autocomplete: 'new-password',
    autocorrect: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    value: '',
    placeholder: isMaskedSaved
      ? 'Kayıtlı gizli anahtar korunuyor — değiştirmek için yeni değer yazın'
      : (fieldDef.placeholder || 'Gizli anahtarı girin')
  });

  const toggleIcon = svgIcon('eye', 16);
  const toggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary',
      'aria-pressed': 'false',
      'aria-label': `${fieldDef.label} değerini göster`,
      onClick: () => {
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        toggleBtn.setAttribute('aria-pressed', String(!showing));
        toggleBtn.setAttribute('aria-label', `${fieldDef.label} değerini ${showing ? 'göster' : 'gizle'}`);
        replaceChildren(toggleBtn, svgIcon(showing ? 'eye' : 'eyeOff', 16));
      }
    },
    toggleIcon
  );

  const statusHint = isMaskedSaved
    ? el('span', { className: 'field-hint', style: { color: 'var(--brand-green)', 'font-weight': '700' } },
        `Kayıtlı anahtar mevcut${savedValue ? ` (${savedValue})` : ''}. Boş bırakırsanız mevcut gizli değer korunur.`
      )
    : el('span', { className: 'field-hint' }, 'Henüz gizli anahtar kaydedilmedi.');

  return {
    name: fieldDef.name,
    isSecret: true,
    input,
    node: el(
      'div',
      { className: 'field' },
      el('label', { for: inputId }, fieldDef.label),
      el('div', { className: 'secret-input-row' }, input, toggleBtn),
      statusHint
    )
  };
}

export function renderPlatformsView(container, state, actions, validationSync) {
  const platforms = state.platforms;

  const cards = platforms.map((plat) => {
    const canonical = canonicalPlatformId(plat.key);
    const meta = getPlatformMeta(plat.key);
    const guide = PLATFORM_GUIDES[canonical] || PLATFORM_GUIDES.yemeksepeti;
    const isLive = plat.mode === 'live' || plat.mode === 'canli';
    const currentMargin = Number(plat.pricingRule?.marginPct ?? 0);
    const currentRounding = String(plat.pricingRule?.rounding ?? 'none');

    const sampleEl = el(
      'span',
      { className: 'field-hint num' },
      `Örnek hesaplama: 500,00 ₺ kaynak → ${formatCurrency(calculateRulePrice(500, { marginPct: currentMargin, rounding: currentRounding }))}`
    );

    const marginInput = el('input', {
      type: 'number',
      id: `rule-margin-${plat.key}`,
      name: 'marginPct',
      min: '-50',
      max: '200',
      step: '0.5',
      required: true,
      value: String(currentMargin),
      'data-error': `rule-margin-err-${plat.key}`,
      onInput: () => updateSample()
    });

    const roundingSelect = el(
      'select',
      {
        id: `rule-rounding-${plat.key}`,
        name: 'rounding',
        onChange: () => updateSample()
      },
      el('option', { value: 'none', selected: currentRounding === 'none' }, 'Yuvarlama Yok (Kuruşlu)'),
      el('option', { value: 'nearest_1', selected: currentRounding === '1' || currentRounding === 'nearest_1' }, 'En Yakın 1 TL'),
      el('option', { value: 'nearest_5', selected: currentRounding === '5' || currentRounding === 'nearest_5' }, 'En Yakın 5 TL'),
      el('option', { value: 'ceil_5', selected: currentRounding === 'ceil_5' }, 'Yukarı 5 TL Katı')
    );

    function updateSample() {
      const m = Number(marginInput.value) || 0;
      const r = roundingSelect.value;
      const calc = calculateRulePrice(500, { marginPct: m, rounding: r });
      sampleEl.textContent = `Örnek hesaplama: 500,00 ₺ kaynak → ${formatCurrency(calc)}`;
    }

    const modeSandboxRadio = el('input', {
      type: 'radio',
      id: `mode-sandbox-${plat.key}`,
      name: `mode_${plat.key}`,
      value: 'sandbox',
      checked: !isLive
    });
    const modeLiveRadio = el('input', {
      type: 'radio',
      id: `mode-live-${plat.key}`,
      name: `mode_${plat.key}`,
      value: 'live',
      checked: isLive
    });

    const credSchema = getCredentialSchema(canonical);
    const credControls = credSchema.map((fieldDef) => {
      const savedVal = plat.credentials?.[fieldDef.name];
      if (fieldDef.isSecret) {
        const hasSecret = Boolean(
          (savedVal && typeof savedVal === 'object' && savedVal.hasValue) ||
          plat.credentials?.[`has_${fieldDef.name}`] ||
          plat.credentials?.[`${fieldDef.name}Set`] ||
          (typeof savedVal === 'string' && savedVal.length > 0)
        );
        const maskedLabel = savedVal && typeof savedVal === 'object'
          ? (savedVal.preview || '')
          : (typeof savedVal === 'string' && (savedVal.includes('*') || savedVal.includes('•')) ? savedVal : '');
        return buildSecretField(plat.key, fieldDef, maskedLabel, hasSecret);
      }

      const inputId = `cred-${plat.key}-${fieldDef.name}`;
      const input = el('input', {
        type: fieldDef.type || 'text',
        id: inputId,
        name: fieldDef.name,
        value: (typeof savedVal === 'string' || typeof savedVal === 'number') ? String(savedVal) : (fieldDef.defaultValue ?? ''),
        placeholder: fieldDef.placeholder || '',
        autocorrect: 'off',
        autocapitalize: 'none',
        spellcheck: 'false'
      });

      return {
        name: fieldDef.name,
        isSecret: false,
        input,
        node: el(
          'div',
          { className: 'field' },
          el('label', { for: inputId }, fieldDef.label),
          input
        )
      };
    });

    const testResult = state.platformTestResults?.[plat.key];
    const testResultBox = testResult
      ? el(
          'div',
          {
            className: `test-result-box ${testResult.ok ? 'test-result-box--ok' : 'test-result-box--err'}`,
            role: 'status'
          },
          el('strong', null, testResult.ok ? 'Bağlantı Testi Başarılı: ' : 'Bağlantı Testi Uyarısı: '),
          testResult.message || (testResult.ok ? 'Platform yanıt verdi.' : 'Bağlantı kurulamadı.')
        )
      : null;

    const saveBtn = el(
      'button',
      {
        type: 'submit',
        className: 'btn btn-primary',
        disabled: Boolean(state.busyPlatformKeys?.[plat.key])
      },
      svgIcon('check', 16),
      'Ayarları Kaydet'
    );

    const testBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.testingPlatformKeys?.[plat.key]),
        onClick: () => actions.testPlatform(plat.key)
      },
      svgIcon('link', 16),
      state.testingPlatformKeys?.[plat.key] ? 'Test Ediliyor…' : 'Bağlantıyı Test Et / Menüyü Çek'
    );

    const baselineBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        disabled: Boolean(state.busyPlatformKeys?.[plat.key]),
        onClick: () => actions.mapPlatformBaseline(plat.key)
      },
      svgIcon('check', 16),
      'Mevcut Menüyü Eşle (Baseline)'
    );

    const form = el(
      'form',
      {
        className: 'section-card',
        method: 'post',
        novalidate: true,
        'aria-labelledby': `plat-heading-${plat.key}`,
        onSubmit: async (e) => {
          e.preventDefault();
          if (!form.reportValidity()) {
            form.querySelector(':invalid')?.focus();
            return;
          }
          const credentialsPayload = {};
          for (const ctrl of credControls) {
            const val = ctrl.input.value.trim();
            if (ctrl.isSecret) {
              if (val !== '') {
                credentialsPayload[ctrl.name] = val;
              }
            } else {
              credentialsPayload[ctrl.name] = val;
            }
          }

          await actions.savePlatformConfig(plat.key, {
            mode: modeLiveRadio.checked ? 'live' : 'sandbox',
            pricingRuleType: 'markup_percent',
            markupPercent: Number(marginInput.value) || 0,
            roundingMode: roundingSelect.value,
            config: credentialsPayload
          });
        }
      },
      el(
        'div',
        { className: 'section-header' },
        el(
          'div',
          null,
          el('h2', { id: `plat-heading-${plat.key}` }, meta.label),
          el('p', null, `Son test / senkronizasyon: ${plat.lastSyncAt ? new Date(plat.lastSyncAt).toLocaleString('tr-TR') : 'Henüz yapılmadı'}`)
        ),
        el(
          'span',
          { className: `badge ${isLive ? 'badge--green' : 'badge--gold'}` },
          isLive ? 'Canlı API Modu' : 'Sandbox Simülasyonu'
        )
      ),
      el(
        'fieldset',
        { className: 'fieldset-card' },
        el('legend', null, 'Çalışma Modu'),
        el(
          'div',
          { className: 'radio-group' },
          el('label', { className: 'radio-pill', for: modeSandboxRadio.id }, modeSandboxRadio, 'Sandbox Simülasyonu'),
          el('label', { className: 'radio-pill', for: modeLiveRadio.id }, modeLiveRadio, 'Canlı API')
        )
      ),
      el(
        'fieldset',
        { className: 'fieldset-card' },
        el('legend', null, 'Fiyatlandırma Kuralı'),
        el(
          'div',
          { className: 'form-grid-2' },
          el(
            'div',
            { className: 'field' },
            el('label', { for: marginInput.id }, 'Kaynak Fiyat + % Komisyon Marjı'),
            marginInput,
            el('span', { id: `rule-margin-err-${plat.key}`, className: 'error-msg' }, 'Geçerli bir yüzde değeri girin (-50 ile 200 arası).')
          ),
          el(
            'div',
            { className: 'field' },
            el('label', { for: roundingSelect.id }, 'Fiyat Yuvarlama'),
            roundingSelect
          )
        ),
        sampleEl
      ),
      el(
        'fieldset',
        { className: 'fieldset-card' },
        el('legend', null, 'API Kimlik & Bağlantı Bilgileri'),
        el('div', { className: 'form-grid-2' }, ...credControls.map((c) => c.node))
      ),
      testResultBox,
      el(
        'div',
        { className: 'toolbar-actions' },
        saveBtn,
        testBtn,
        baselineBtn
      ),
      el(
        'details',
        { className: 'guide-details' },
        el('summary', null, guide.summary),
        el(
          'div',
          { className: 'guide-details__body' },
          el('ul', null, ...guide.steps.map((step) => el('li', null, step)))
        )
      )
    );

    return form;
  });

  replaceChildren(container, ...cards);
  if (validationSync) {
    validationSync.markInitialControls(container);
  }
}
