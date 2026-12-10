import {
  el,
  replaceChildren,
  svgIcon,
  formatDateTime
} from './dom.js';

function isKvPersistent(storageInfo) {
  if (!storageInfo) return false;
  if (typeof storageInfo === 'string') {
    const s = storageInfo.toLowerCase();
    return s.includes('kv') || s.includes('redis') || s.includes('upstash') || s.includes('persistent');
  }
  return Boolean(
    storageInfo.persistent === true ||
    storageInfo.kvConfigured === true ||
    storageInfo.redisConfigured === true ||
    ['kv', 'upstash', 'redis', 'vercel-kv'].includes(String(storageInfo.mode || storageInfo.type || storageInfo.backend || '').toLowerCase())
  );
}

function classifySecurityEvent(evt) {
  const kind = String(evt?.type || evt?.category || evt?.event || evt?.action || '').toLowerCase();
  const rule = String(evt?.rule || evt?.reason || '').toLowerCase();

  if (kind.includes('waf') || kind.includes('block') || kind.includes('sqli') || kind.includes('xss') || kind.includes('rate') || rule.includes('waf') || rule.includes('scanner')) {
    return { bucket: 'waf', label: evt?.rule || 'WAF Engeli', tone: 'red' };
  }
  if (kind.includes('lock') || kind.includes('brute')) {
    return { bucket: 'auth_fail', label: 'Hesap Kilidi (Brute-Force)', tone: 'red' };
  }
  if (kind.includes('fail') || kind.includes('invalid') || kind.includes('denied') || Number(evt?.status || evt?.statusCode) === 401 || Number(evt?.status || evt?.statusCode) === 423 || Number(evt?.status || evt?.statusCode) === 429) {
    return { bucket: 'auth_fail', label: 'Başarısız Giriş / Ret', tone: 'gold' };
  }
  if (kind.includes('login') || kind.includes('auth') || kind.includes('success')) {
    return { bucket: 'auth_ok', label: 'Başarılı Giriş', tone: 'green' };
  }
  if (kind.includes('logout')) {
    return { bucket: 'auth_ok', label: 'Güvenli Çıkış', tone: 'neutral' };
  }
  return { bucket: 'other', label: evt?.type || evt?.event || 'Güvenlik Olayı', tone: 'neutral' };
}

function buildCheckBadge(active, activeLabel = 'Aktif', inactiveLabel = 'Devre Dışı') {
  return el(
    'span',
    { className: `badge ${active ? 'badge--green' : 'badge--red'}` },
    svgIcon(active ? 'check' : 'alert', 12),
    active ? activeLabel : inactiveLabel
  );
}

export function renderSecurityView(container, state, actions) {
  const status = state.securityStatus || {};
  const waf = status.waf || status.protections || status.firewall || status.controls || {};
  const storage = status.storage || status.persistence || state.auth?.persistence || {};
  const env = status.environment || status.env || status.hardening || {};

  const kvActive = isKvPersistent(storage);
  const authSecretConfigured = Boolean(
    env.adminAuthSecretConfigured ??
    env.authSecretConfigured ??
    env.hasAdminAuthSecret ??
    status.adminAuthSecretConfigured ??
    status.authSecretConfigured ??
    false
  );

  const rawEvents = Array.isArray(status.securityEvents)
    ? status.securityEvents
    : (Array.isArray(status.events) ? status.events : (Array.isArray(status.recentEvents) ? status.recentEvents : []));

  const wafHitsCount = rawEvents.filter((e) => classifySecurityEvent(e).bucket === 'waf').length;
  const authFailCount = rawEvents.filter((e) => classifySecurityEvent(e).bucket === 'auth_fail').length;

  const rateLimitText = waf.rateLimitLabel ||
    (waf.rateLimitMax ? `${waf.rateLimitMax} istek / ${Math.round((waf.rateLimitWindowMs || 60000) / 1000)} sn` : '90 istek / dk');
  const bruteForceText = waf.bruteForceLabel ||
    (waf.maxLoginAttempts ? `${waf.maxLoginAttempts} hatalı deneme / ${waf.lockoutMinutes || 15} dk kilit` : '5 deneme / 15 dk kilit');

  // 1. KPI Strip
  const kpiStrip = el(
    'div',
    { className: 'kpi-strip' },
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Güvenlik Duvarı (WAF)'),
      el('span', { className: 'kpi-value kpi-value--green' }, waf.enabled === false ? 'Pasif' : 'Korumalı & Aktif')
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Depolama Kalıcılığı'),
      el('span', { className: `kpi-value ${kvActive ? 'kpi-value--green' : 'kpi-value--gold'}` }, kvActive ? 'Kalıcı Bulut (KV)' : 'Geçici Sunucu Belleği')
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'WAF & Giriş Engeli'),
      el('span', { className: `kpi-value ${(wafHitsCount + authFailCount) > 0 ? 'kpi-value--gold' : 'kpi-value--green'} num` }, String(wafHitsCount + authFailCount))
    ),
    el('div', { className: 'kpi-card' },
      el('span', { className: 'kpi-label' }, 'Toplam Güvenlik Kaydı'),
      el('span', { className: 'kpi-value num' }, String(rawEvents.length))
    )
  );

  // 2. WAF Protections Checklist & Storage/Environment Hardening Cards
  const protectionRows = [
    {
      title: 'Girdi & İstek Filtreleme (WAF)',
      desc: 'SQLi, XSS, Path Traversal, Prototype Pollution, SSRF ve Scanner User-Agent engellemesi',
      active: waf.payloadInspection !== false && waf.enabled !== false
    },
    {
      title: `Hız Sınırı (${rateLimitText})`,
      desc: 'IP bazlı kayan pencere (sliding window) API ve giriş hız kısıtlaması',
      active: waf.rateLimit !== false
    },
    {
      title: `Brute-Force Koruması (${bruteForceText})`,
      desc: 'Ardışık hatalı girişlerde geçici hesap/IP kilidi (HTTP 423 / 429)',
      active: waf.bruteForceProtection !== false
    },
    {
      title: 'HttpOnly + SameSite=Strict + CSRF + CSP',
      desc: 'Bellek içi CSRF başlığı (X-KP-CSRF-Token), çerez izolasyonu ve sıkı script-src/frame-ancestors CSP',
      active: waf.sessionAndCsrf !== false
    },
    {
      title: 'Arama Motoru İzolasyonu (X-Robots-Tag: noindex)',
      desc: 'noindex, nofollow, noarchive, nosnippet üstbilgileri ve robots.txt engeli',
      active: waf.noindex !== false
    }
  ];

  const wafCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Aktif Güvenlik Duvarı (WAF) & Korumalar'),
        el('p', null, 'Yönetim paneli ve API katmanında çalışan gerçek zamanlı savunma kontrolleri.')
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          disabled: Boolean(state.securityLoading),
          onClick: () => actions.refreshSecurityStatus()
        },
        svgIcon('refresh', 14),
        state.securityLoading ? 'Yenileniyor…' : 'Durumu Yenile'
      )
    ),
    el(
      'ul',
      { className: 'security-checklist' },
      ...protectionRows.map((item) =>
        el(
          'li',
          { className: 'security-check-item' },
          el(
            'div',
            { className: 'security-check-item__main' },
            el('span', { className: 'security-check-item__title' }, item.title),
            el('span', { className: 'field-hint' }, item.desc)
          ),
          buildCheckBadge(item.active)
        )
      )
    )
  );

  const storageCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Depolama & Ortam Sıkılaştırma Durumu'),
        el('p', null, 'Oturum imzalama anahtarı ve kalıcı veri katmanı yapılandırma kontrolleri.')
      )
    ),
    el(
      'ul',
      { className: 'security-checklist' },
      el(
        'li',
        { className: 'security-check-item' },
        el(
          'div',
          { className: 'security-check-item__main' },
          el('span', { className: 'security-check-item__title' }, 'ADMIN_AUTH_SECRET Ortam Değişkeni'),
          el('span', { className: 'field-hint' }, authSecretConfigured
            ? 'Sunucu ortam değişkeni üzerinden yüksek entropili imzalama anahtarı tanımlı.'
            : 'Ortam değişkeni tespit edilemedi; üretim ortamında ADMIN_AUTH_SECRET tanımlanmalıdır.')
        ),
        el(
          'span',
          { className: `badge ${authSecretConfigured ? 'badge--green' : 'badge--gold'}` },
          svgIcon(authSecretConfigured ? 'lock' : 'alert', 12),
          authSecretConfigured ? 'Tanımlı ve Aktif' : 'Varsayılan / Uyarı'
        )
      ),
      el(
        'li',
        { className: 'security-check-item' },
        el(
          'div',
          { className: 'security-check-item__main' },
          el('span', { className: 'security-check-item__title' }, 'Vercel KV / Upstash Redis Kalıcılığı'),
          el('span', { className: 'field-hint' }, kvActive
            ? 'Menü, oturum ve güvenlik olayları kalıcı bulut deposuna (KV) yazılıyor.'
            : 'KV bağlantısı yok; veriler geçici sunucu belleğinde tutuluyor (cold start sonrası sıfırlanabilir).')
        ),
        el(
          'span',
          { className: `badge ${kvActive ? 'badge--green' : 'badge--gold'}` },
          svgIcon(kvActive ? 'database' : 'alert', 12),
          kvActive ? 'Kalıcı Bulut (KV)' : 'Geçici Sunucu Belleği'
        )
      ),
      el(
        'li',
        { className: 'security-check-item' },
        el(
          'div',
          { className: 'security-check-item__main' },
          el('span', { className: 'security-check-item__title' }, 'Aktif Yönetici Oturumu & CSRF'),
          el('span', { className: 'field-hint' }, `Kullanıcı: ${state.auth?.user?.username || 'Yönetici'} · CSRF koruması bellek içinde aktif${status.clientIpMasked ? ` · İstemci IP: ${status.clientIpMasked}` : ''}`)
        ),
        el(
          'span',
          { className: `badge ${state.csrfToken ? 'badge--green' : 'badge--gold'}` },
          svgIcon('shield', 12),
          state.csrfToken ? 'CSRF Aktif' : 'Oturum Doğrulandı'
        )
      )
    ),
    state.securityError
      ? el('div', { className: 'test-result-box test-result-box--err', role: 'alert' }, `Güvenlik durumu alınırken uyarı: ${state.securityError}`)
      : null
  );

  // 3. Live securityEvents Table
  const activeFilter = state.securityEventFilter || 'all';
  const filteredEvents = rawEvents.filter((evt) => {
    if (activeFilter === 'all') return true;
    return classifySecurityEvent(evt).bucket === activeFilter;
  });

  const filterButtons = [
    { key: 'all', label: `Tümü (${rawEvents.length})` },
    { key: 'waf', label: `WAF Engeli (${wafHitsCount})` },
    { key: 'auth_fail', label: `Başarısız Giriş / Kilit (${authFailCount})` },
    { key: 'auth_ok', label: 'Başarılı Girişler' }
  ].map((opt) =>
    el(
      'button',
      {
        type: 'button',
        className: 'segmented-btn',
        'aria-pressed': String(activeFilter === opt.key),
        onClick: () => {
          state.securityEventFilter = opt.key;
          renderSecurityView(container, state, actions);
        }
      },
      opt.label
    )
  );

  let eventsTableBlock;
  if (filteredEvents.length === 0) {
    eventsTableBlock = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, rawEvents.length === 0 ? 'Henüz kaydedilmiş güvenlik olayı yok' : 'Bu filtrede güvenlik olayı bulunamadı'),
      el('p', null, 'Engellenen WAF istekleri, başarısız giriş denemeleri, kilitlenmeler ve başarılı oturum açılışları anlık olarak burada listelenir.')
    );
  } else {
    const labelVars = {
      '--label-1': '"Zaman"',
      '--label-2': '"Olay / Kural"',
      '--label-3': '"Maskelenmiş IP"',
      '--label-4': '"Hedef Yol"',
      '--label-5': '"Detay / Durum"'
    };

    const rows = filteredEvents.map((evt) => {
      const cls = classifySecurityEvent(evt);
      const maskedIp = evt.maskedIp || evt.ipMasked || evt.ip || '—';
      const pathText = `${evt.method ? `${evt.method} ` : ''}${evt.path || evt.url || '—'}`;
      const detailParts = [
        evt.message || evt.detail || evt.reason || '',
        evt.username ? `Kullanıcı: ${evt.username}` : '',
        evt.statusCode || evt.status ? `HTTP ${evt.statusCode || evt.status}` : ''
      ].filter(Boolean);

      return el(
        'tr',
        null,
        el('th', { scope: 'row', className: 'num' }, formatDateTime(evt.timestamp || evt.createdAt || evt.at)),
        el(
          'td',
          null,
          el(
            'span',
            { className: `badge badge--${cls.tone}` },
            svgIcon(cls.tone === 'green' ? 'check' : 'shield', 12),
            cls.label
          )
        ),
        el('td', null, el('span', { className: 'sku-chip num' }, String(maskedIp))),
        el('td', null, el('code', { className: 'sku-chip' }, pathText)),
        el('td', null, detailParts.join(' · ') || '—')
      );
    });

    eventsTableBlock = el(
      'div',
      {
        tabindex: '0',
        role: 'region',
        'aria-labelledby': 'security-events-caption',
        className: 'table-wrapper table-wrapper--stacked'
      },
      el(
        'table',
        { className: 'data-table', style: labelVars },
        el('caption', { id: 'security-events-caption', className: 'table-caption num' }, `Son Güvenlik & WAF Olayları (${filteredEvents.length} kayıt)`),
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { scope: 'col' }, 'Zaman'),
            el('th', { scope: 'col' }, 'Olay / Kural'),
            el('th', { scope: 'col' }, 'Maskelenmiş IP'),
            el('th', { scope: 'col' }, 'Hedef Yol (Path)'),
            el('th', { scope: 'col' }, 'Detay / Durum')
          )
        ),
        el('tbody', null, ...rows)
      )
    );
  }

  const eventsCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Canlı Güvenlik Olay Akışı (Audit & WAF Logları)'),
        el('p', null, 'Maskelenmiş istemci IP adresi, tetiklenen kural ve hedef yol bilgisiyle son güvenlik olayları.')
      ),
      el('div', { className: 'segmented-group', role: 'group', 'aria-label': 'Güvenlik olay filtresi' }, ...filterButtons)
    ),
    eventsTableBlock
  );

  replaceChildren(
    container,
    kpiStrip,
    el('div', { className: 'cards-grid-2' }, wafCard, storageCard),
    eventsCard
  );
}
