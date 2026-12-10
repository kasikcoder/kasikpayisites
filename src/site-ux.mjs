const timers = new WeakMap();
let lastAnnouncement = '';

function track(eventName, params = {}) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, {
      page_path: window.location.pathname,
      ...params,
    });
  }
}

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(timers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let message = ok ? 'Kopyalandı' : 'Kopyalanamadı';
  if (message === lastAnnouncement) message += '\u00A0';
  lastAnnouncement = message;
  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  requestAnimationFrame(() => {
    if (tip) tip.textContent = message;
  });
  timers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    if (tip) tip.textContent = '';
  }, 2200));
}

async function copyTarget(button, target) {
  const text = target
    ? (target.matches('input, textarea') ? target.value : (target.innerText || target.textContent || '').trim())
    : (button.getAttribute('data-copy-text') || '').trim();
  if (!text) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (!legacyCopy(text)) {
      throw new Error('Copy failed');
    }
    reportCopy(button, true);
    track(button.getAttribute('data-kp-track') || 'copy_text');
  } catch {
    if (legacyCopy(text)) {
      reportCopy(button, true);
      track(button.getAttribute('data-kp-track') || 'copy_text');
    } else {
      reportCopy(button, false);
    }
  }
}

// Register exactly one copy path: native Invoker Commands or fallback click listener.
if ('CommandEvent' in window) {
  document.addEventListener('command', (event) => {
    if (event.command?.startsWith('--copy')) {
      copyTarget(event.source, event.target);
    }
  }, true);
} else {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command^="--copy"]');
    if (!button) return;
    const targetId = button.getAttribute('commandfor');
    const target = targetId ? document.getElementById(targetId) : null;
    copyTarget(button, target);
  });
}

// Delegated lead & engagement click tracking for Google Ads / gtag (zero PII).
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  const href = link.getAttribute('href') || '';
  const customEvent = link.getAttribute('data-kp-track');
  if (customEvent) track(customEvent, { cta_text: (link.textContent || '').trim().slice(0, 60), transport_type: 'beacon' });
  if (/^https:\/\/wa\.me\/905355053500(?:[?#]|$)/.test(href)) {
    track('conversion', { send_to: 'AW-18615744127/MVnyCLuz8MYdEP_s1qxF', transport_type: 'beacon' });
    if (!customEvent) track('whatsapp_quote_click', {
      event_category: 'lead',
      cta_text: (link.textContent || link.getAttribute('aria-label') || '').trim().slice(0, 60),
      transport_type: 'beacon',
    });
  } else if (!customEvent && href.startsWith('https://wa.me/?text=')) {
    track('page_share', { method: 'whatsapp', transport_type: 'beacon' });
  } else if (href.startsWith('tel:')) {
    track('phone_call_click', { event_category: 'lead', transport_type: 'beacon' });
  }
});

// Instant Turkish-aware search & category filter on /blog/ (supports ?q= from SearchAction).
const searchForm = document.querySelector('[data-kp-blog-search]');
if (searchForm) {
  const input = searchForm.querySelector('input[type="search"]');
  const statusEl = document.getElementById('kp-blog-search-status');
  const emptyEl = document.getElementById('kp-blog-empty');
  const clearBtn = searchForm.querySelector('[data-kp-search-clear]');
  const filterButtons = Array.from(searchForm.querySelectorAll('[data-kp-topic-filter]'));
  const suggestionButtons = Array.from(searchForm.querySelectorAll('[data-kp-query-chip]'));
  const sections = Array.from(document.querySelectorAll('.kp-blog-topic'));
  const featured = document.querySelector('.kp-blog-featured');
  const items = sections.flatMap((section) =>
    Array.from(section.querySelectorAll('li')).map((li) => ({
      li,
      section,
      topic: section.id,
      haystack: foldTurkish(`${li.textContent || ''} ${li.getAttribute('data-keywords') || ''}`),
    })),
  );

  let activeTopic = 'all';
  let searchTrackTimer;

  function foldTurkish(str) {
    return String(str)
      .toLocaleLowerCase('tr-TR')
      .replaceAll('ç', 'c')
      .replaceAll('ğ', 'g')
      .replaceAll('ı', 'i')
      .replaceAll('i̇', 'i')
      .replaceAll('ö', 'o')
      .replaceAll('ş', 's')
      .replaceAll('ü', 'u')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function applyFilter(syncUrl = false) {
    const rawQuery = (input?.value || '').trim();
    const tokens = foldTurkish(rawQuery).split(' ').filter(Boolean);
    let visibleCount = 0;

    for (const item of items) {
      const topicMatch = activeTopic === 'all' || item.topic === activeTopic;
      const textMatch = tokens.every((token) => item.haystack.includes(token));
      const show = topicMatch && textMatch;
      item.li.hidden = !show;
      if (show) visibleCount += 1;
    }

    for (const section of sections) {
      const hasVisible = Array.from(section.querySelectorAll('li')).some((li) => !li.hidden);
      section.hidden = !hasVisible;
    }

    if (featured) {
      featured.hidden = Boolean(rawQuery) || activeTopic !== 'all';
    }
    if (clearBtn) {
      clearBtn.hidden = !rawQuery && activeTopic === 'all';
    }
    if (emptyEl) {
      emptyEl.hidden = visibleCount > 0;
    }

    filterButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-kp-topic-filter') === activeTopic ? 'true' : 'false');
    });

    if (statusEl) {
      statusEl.textContent = rawQuery || activeTopic !== 'all'
        ? `${items.length} rehberden ${visibleCount} sonuç gösteriliyor.`
        : `Toplam ${items.length} catering ve ofis yemeği rehberi listeleniyor.`;
    }

    if (syncUrl && window.history?.replaceState) {
      const url = new URL(window.location.href);
      if (rawQuery) url.searchParams.set('q', rawQuery);
      else url.searchParams.delete('q');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    if (rawQuery.length >= 2) {
      clearTimeout(searchTrackTimer);
      searchTrackTimer = setTimeout(() => {
        track('blog_search', { result_count: visibleCount });
      }, 900);
    }
  }

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    applyFilter(true);
    document.getElementById('rehberler')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  input?.addEventListener('input', () => applyFilter(true));
  input?.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && input.value) {
      input.value = '';
      applyFilter(true);
    }
  });

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTopic = btn.getAttribute('data-kp-topic-filter') || 'all';
      applyFilter(false);
    });
  });

  suggestionButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (input) {
        input.value = btn.getAttribute('data-kp-query-chip') || '';
        activeTopic = 'all';
        applyFilter(true);
        input.focus();
      }
    });
  });

  clearBtn?.addEventListener('click', () => {
    if (input) input.value = '';
    activeTopic = 'all';
    applyFilter(true);
    input?.focus();
  });

  const initialQ = new URLSearchParams(window.location.search).get('q');
  if (initialQ && input) {
    input.value = initialQ;
    applyFilter(false);
  }
}
