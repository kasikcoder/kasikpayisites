import { blogPath, blogPosts, blogTopics } from '../src/blog.mjs';
import { aboutPath, brand, calculatorPath, corporatePath, menuPath, origin, pages, whatsapp } from '../src/seo.mjs';

const trDateFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const featuredSlugs = [
  '/blog/tabldot-yemek-fiyatlari-2026/',
  '/blog/yemek-karti-mi-ofis-yemegi-mi/',
  '/blog/istanbul-catering-firmalari-secimi/',
  '/blog/tasima-yemek-hizmeti-nedir-2026/',
  '/blog/kucuk-sirketler-icin-personel-yemegi/',
];

const quickSearchChips = [
  '2026 fiyat',
  '300 TL',
  'taşıma yemek',
  'KDV',
  'box menü',
  'nişan',
  'vejetaryen',
  'Karaköy',
  'Beşiktaş',
  'deneme siparişi',
];

function formatTrDate(isoDate) {
  return trDateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function slugifyHeading(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ç', 'c')
    .replaceAll('ğ', 'g')
    .replaceAll('ı', 'i')
    .replaceAll('ö', 'o')
    .replaceAll('ş', 's')
    .replaceAll('ü', 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    || 'bolum';
}

export function enhanceArticleBody(html, faqs) {
  const usedIds = new Set();
  const headings = [];
  let tableIndex = 0;
  let quoteIndex = 0;

  let transformed = html.replace(/<h2(?:\s+id="([^"]+)")?>([\s\S]*?)<\/h2>/g, (match, existingId, inner) => {
    const plain = inner.replace(/<[^>]+>/g, '').trim();
    let id = existingId || slugifyHeading(plain);
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${existingId || slugifyHeading(plain)}-${suffix++}`;
    }
    usedIds.add(id);
    headings.push({ id, label: plain });
    return `<h2 id="${id}">${inner}</h2>`;
  });

  // Wrap any bare <table> elements not already inside .kp-table-wrap for keyboard and mobile scrolling.
  transformed = transformed.replace(
    /(<div class="kp-table-wrap"[\s\S]*?<\/table>\s*<\/div>)|(<table\b[\s\S]*?<\/table>)/g,
    (match, alreadyWrapped, bareTable) => {
      if (alreadyWrapped) return alreadyWrapped;
      tableIndex += 1;
      const captionMatch = bareTable.match(/<caption(?:\s+id="([^"]+)")?>([\s\S]*?)<\/caption>/);
      let tableHtml = bareTable;
      let labelAttr = `aria-label="Tablo ${tableIndex}"`;
      if (captionMatch) {
        const capId = captionMatch[1] || `tablo-${tableIndex}`;
        if (!captionMatch[1]) {
          tableHtml = bareTable.replace('<caption>', `<caption id="${capId}">`);
        }
        labelAttr = `aria-labelledby="${capId}"`;
      }
      return `<div class="kp-table-wrap" tabindex="0" role="region" ${labelAttr}>${tableHtml}</div>`;
    },
  );

  // Enhance every quote template blockquote with one-click copy (Invoker Command) + direct WhatsApp launch.
  transformed = transformed.replace(/<blockquote>([\s\S]*?)<\/blockquote>/g, (match, inner) => {
    const plain = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain.length < 35) return match;
    quoteIndex += 1;
    const quoteId = `teklif-metni-${quoteIndex}`;
    const waHref = `${whatsapp}?text=${encodeURIComponent(plain)}`;
    return `<div class="kp-quote-card">
      <blockquote id="${quoteId}">${inner}</blockquote>
      <div class="kp-quote-actions">
        <span class="kp-copy-wrap">
          <button type="button" class="kp-quote-copy" command="--copy" commandfor="${quoteId}" data-kp-track="quote_template_copy">Mesajı kopyala</button>
          <span class="kp-copy-tip" role="status"></span>
        </span>
        <a class="kp-quote-wa" href="${waHref}" data-kp-track="whatsapp_quote_click">WhatsApp’ta aç <span aria-hidden="true">→</span></a>
      </div>
    </div>`;
  });

  // Insert a crisp inline calculator & menu promo card after the 2nd section to boost internal CTR.
  const sectionCloseMatches = [...transformed.matchAll(/<\/section>/g)];
  if (sectionCloseMatches.length >= 3) {
    const insertAt = sectionCloseMatches[1].index + '</section>'.length;
    const midCta = `
<aside class="kp-mid-cta" aria-label="Hızlı fiyat hesaplama">
  <strong>Ekibiniz için 2026 bütçesini 10 saniyede hesaplayın</strong>
  <p>3–50 kişilik 4 kap sıcak menüler kişi başı 260–330 TL. Kişi sayınıza göre %10 KDV tutarını, 2026 yemek kartı (300 TL) farkını ve davet porsiyon adedini anında görün.</p>
  <div class="kp-mid-cta-actions">
    <a class="kp-guide-button" href="${calculatorPath}">Fiyat hesapla <span aria-hidden="true">→</span></a>
    <a href="${menuPath}">4 örnek menüyü karşılaştır</a>
    <a href="${corporatePath}">Kurumsal catering</a>
  </div>
</aside>`;
    transformed = transformed.slice(0, insertAt) + midCta + transformed.slice(insertAt);
  }

  if (faqs?.length) {
    headings.push({ id: 'sss-baslik', label: 'Sık sorulan sorular' });
  }

  const toc = headings.length >= 3
    ? `<nav class="kp-toc" aria-label="İçindekiler">
      <strong>İçindekiler</strong>
      <ol>${headings.map(({ id, label }) => `<li><a href="#${id}">${escapeHtml(label)}</a></li>`).join('')}</ol>
    </nav>`
    : '';

  const textForCount = [
    transformed.replace(/<[^>]+>/g, ' '),
    ...(faqs ?? []).flatMap(({ q, a }) => [q, a]),
  ].join(' ');
  const wordCount = textForCount.trim().split(/\s+/).filter(Boolean).length;

  return { body: transformed, toc, wordCount };
}

function faqSection(faqs) {
  if (!faqs?.length) return '';
  return `<section class="kp-blog-faq" aria-labelledby="sss-baslik">
    <h2 id="sss-baslik">Sık sorulan sorular</h2>
    ${faqs.map(({ q, a }) => `<details>
      <summary>${escapeHtml(q)}</summary>
      <p>${escapeHtml(a)}</p>
    </details>`).join('\n')}
  </section>`;
}

function breadcrumbs(path, page) {
  const blogLink = page.type === 'article'
    ? `<li><a href="${blogPath}">${pages[blogPath].label}</a></li>`
    : '';
  return `<nav class="kp-breadcrumb" aria-label="Sayfa yolu">
    <ol><li><a href="/">Ana sayfa</a></li>${blogLink}<li aria-current="page">${page.label}</li></ol>
  </nav>`;
}

function guideLinks(posts) {
  return `<ul class="kp-blog-links">
    ${posts.map(post => `<li><a href="${post.path}">${post.label}</a></li>`).join('\n')}
  </ul>`;
}

export function serviceGuides(path) {
  const topic = blogTopics.find(topic => topic.service === path);
  const posts = blogPosts.filter(post => post.topic === topic.id);
  return `<section aria-labelledby="rehber-baslik">
    <h2 id="rehber-baslik">Planlama rehberleri</h2>
    ${guideLinks(posts)}
  </section>`;
}

export function blogMarkup(path, page, image, articleHtml, extras = {}) {
  const crumb = breadcrumbs(path, page);

  if (path === blogPath) {
    const topicLinks = blogTopics.map(topic => {
      const count = blogPosts.filter(post => post.topic === topic.id).length;
      return `<a href="#${topic.id}">${topic.title} (${count})</a>`;
    }).join('');

    const filterButtons = [
      `<button type="button" class="kp-blog-filter-btn" data-kp-topic-filter="all" aria-pressed="true">Tümü (${blogPosts.length})</button>`,
      ...blogTopics.map(topic => {
        const count = blogPosts.filter(post => post.topic === topic.id).length;
        return `<button type="button" class="kp-blog-filter-btn" data-kp-topic-filter="${topic.id}" aria-pressed="false">${topic.title} (${count})</button>`;
      }),
    ].join('');

    const chips = quickSearchChips
      .map(term => `<button type="button" class="kp-blog-chip" data-kp-query-chip="${escapeHtml(term)}">${escapeHtml(term)}</button>`)
      .join('');

    const searchBox = `<search>
      <form class="kp-blog-search" action="${blogPath}" method="GET" data-kp-blog-search aria-label="Rehberlerde ara">
        <div class="kp-blog-search-row">
          <div class="kp-blog-search-field">
            <label for="kp-blog-q">Rehberlerde konu, semt veya fiyat ara</label>
            <input type="search" id="kp-blog-q" name="q" class="kp-blog-search-input" placeholder="Örn: 2026 fiyat, KDV, taşıma yemek, nişan, Karaköy, Beşiktaş..." autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">
          </div>
        </div>
        <div class="kp-blog-filters" role="group" aria-label="Kategori filtresi">${filterButtons}<button type="button" class="kp-blog-chip" data-kp-search-clear hidden>Filtreyi temizle</button></div>
        <div class="kp-blog-chips" aria-label="Popüler aramalar">${chips}</div>
        <p class="kp-blog-search-status" id="kp-blog-search-status" role="status" aria-live="polite">Toplam ${blogPosts.length} catering ve ofis yemeği rehberi listeleniyor.</p>
      </form>
    </search>
    <div class="kp-blog-empty" id="kp-blog-empty" hidden>
      <p>Aradığınız terimle eşleşen rehber bulunamadı. <a href="${calculatorPath}">2026 fiyat hesaplayıcıyı deneyebilir</a> veya doğrudan <a href="${whatsapp}">WhatsApp’tan sorabilirsiniz</a>.</p>
    </div>`;

    const featuredPosts = featuredSlugs
      .map(slug => blogPosts.find(post => post.path === slug))
      .filter(Boolean);
    const featured = `<section class="kp-blog-featured" aria-labelledby="one-cikan-baslik">
      <h2 id="one-cikan-baslik">En çok aranan rehberler ve araçlar</h2>
      <ul>
        <li><a href="${calculatorPath}"><strong>2026 catering fiyat ve yemek kartı hesaplayıcı</strong><span>3–50 kişilik ofis yemeği, %10 KDV, 300 TL yemek kartı karşılaştırması ve davet porsiyonunu anında hesaplayın.</span></a></li>
        ${featuredPosts.map(post => `<li>
          <a href="${post.path}"><strong>${post.label}</strong><span>${post.description}</span></a>
        </li>`).join('\n')}
      </ul>
    </section>`;
    const sections = blogTopics.map(topic => `<section id="${topic.id}" class="kp-blog-topic" aria-labelledby="${topic.id}-baslik">
      <header><h2 id="${topic.id}-baslik">${topic.title}</h2>
      <a href="${topic.service}">${pages[topic.service].label} <span aria-hidden="true">→</span></a></header>
      <ul>
        ${blogPosts.filter(post => post.topic === topic.id).map(post => `<li data-keywords="${escapeHtml((post.keywords ?? []).join(' '))}">
          <h3><a href="${post.path}">${post.label}</a></h3>
          <p>${post.description}</p>
        </li>`).join('\n')}
      </ul>
    </section>`).join('\n');
    return {
      start: `<main id="icerik" class="kp-service-shell">
        ${crumb}
        <section class="kp-service-hero kp-blog-hero" aria-labelledby="sayfa-baslik">
          <div>
            <h1 id="sayfa-baslik">${page.label}</h1>
            <p>İlk ofis siparişinden davet sofrasına, 2026 yemek istisnasından Beyoğlu ve İstanbul teslimatına ${blogPosts.length} uygulamalı rehberle menünüzü planlayın.</p>
            <div class="kp-service-actions">
              <a class="kp-guide-button" href="${calculatorPath}">2026 fiyat hesapla <span aria-hidden="true">→</span></a>
              <a href="${corporatePath}">Kurumsal catering</a>
            </div>
            <nav class="kp-blog-topics" aria-label="Rehber konuları">${topicLinks}</nav>
          </div>
          ${image}
        </section>
        ${searchBox}
        ${featured}
        <div class="kp-blog-index" id="rehberler">${sections}</div>`,
      end: '</main>',
    };
  }

  const topic = blogTopics.find(topic => topic.id === page.topic);
  const service = pages[topic.service];
  const editorialPaths = new Set(Array.from(
    articleHtml.matchAll(/href="(\/blog\/[^"#]+\/)"/g),
    ([, href]) => href,
  ));
  const editorial = blogPosts.filter(post => post.path !== path && editorialPaths.has(post.path));
  const sameTopic = blogPosts.filter(post => post.topic === topic.id);
  const currentIndex = sameTopic.findIndex(post => post.path === path);
  const rotatedTopic = currentIndex >= 0
    ? [...sameTopic.slice(currentIndex + 1), ...sameTopic.slice(0, currentIndex)]
    : sameTopic;
  const globalIndex = blogPosts.findIndex(post => post.path === path);
  const otherTopics = blogPosts.filter(post => post.topic !== topic.id);
  const crossPick = otherTopics.length
    ? [otherTopics[globalIndex % otherTopics.length], otherTopics[(globalIndex + 5) % otherTopics.length]]
    : [];
  const related = [
    ...editorial,
    ...rotatedTopic.filter(post => post.path !== path && !editorialPaths.has(post.path)),
    ...crossPick,
  ].filter((post, idx, arr) => post.path !== path && arr.findIndex(item => item.path === post.path) === idx).slice(0, 6);

  const quoteMessage = encodeURIComponent(
    `Merhaba Kaşık Payı, “${page.label}” rehberinizi okudum. Yemek teklifi almak istiyorum.\nTarih ve yemek saati: \nKişi sayısı: \nTeslimat adresi: `,
  );
  const canonicalUrl = origin + path;
  const shareHref = `https://wa.me/?text=${encodeURIComponent(`${page.label} — ${canonicalUrl}`)}`;
  const visibleDate = page.updatedAt ?? page.publishedAt;
  const dateLabel = page.publishedAt ? formatTrDate(page.publishedAt) : visibleDate ? `Güncelleme: ${formatTrDate(visibleDate)}` : '';
  const dateTag = visibleDate
    ? `<time datetime="${visibleDate}">${dateLabel}</time>`
    : '';
  const readMinutes = extras.wordCount ? Math.max(2, Math.round(extras.wordCount / 190)) : 0;
  const readTag = readMinutes ? `<span class="kp-blog-reading">~${readMinutes} dk okuma</span>` : '';

  return {
    start: `<div class="kp-read-progress" aria-hidden="true"></div>
      <main id="icerik" class="kp-service-shell">
      ${crumb}
      <article class="kp-blog-article" id="makale" aria-labelledby="sayfa-baslik">
        <header class="kp-blog-heading">
          <a class="kp-blog-topic-link" href="${blogPath}#${topic.id}">${topic.title}</a>
          <h1 id="sayfa-baslik">${page.label}</h1>
          <p>${page.introduction ?? page.description}</p>
          <div class="kp-blog-meta">
            <a class="kp-blog-author" href="${aboutPath}" rel="author">${brand}</a>${dateTag}${readTag}
          </div>
        </header>
        ${image}
        ${extras.toc ?? ''}
        <div class="kp-service-flow">`,
    end: `${faqSection(page.faqs)}
        </div>
      </article>
      <aside class="kp-blog-article kp-blog-next" aria-labelledby="sonraki-baslik">
        <h2 id="sonraki-baslik">Siparişinizi planlayın</h2>
        <div class="kp-service-actions">
          <a class="kp-guide-button" href="${whatsapp}?text=${quoteMessage}">WhatsApp’tan teklif al <span aria-hidden="true">→</span></a>
          <a href="${calculatorPath}">2026 fiyat hesapla</a>
          <a href="${menuPath}">Örnek menüleri gör</a>
          <a href="${topic.service}">${service.label}</a>
        </div>
        <div class="kp-share-bar" aria-label="Rehberi paylaş">
          <span class="kp-share-label">Ekiple paylaş:</span>
          <a class="kp-share-wa" href="${shareHref}" data-kp-track="page_share">WhatsApp’ta paylaş</a>
          <span class="kp-copy-wrap">
            <button type="button" class="kp-share-copy" command="--copy" commandfor="kp-share-url" data-kp-track="share_link_copy">Bağlantıyı kopyala</button>
            <span class="kp-copy-tip" role="status"></span>
          </span>
          <span id="kp-share-url" class="kp-visually-hidden">${escapeHtml(canonicalUrl)}</span>
        </div>
        <h2>İlgili rehberler</h2>
        ${guideLinks(related)}
        <p><a href="${blogPath}#${topic.id}">Tüm ${topic.title.toLocaleLowerCase('tr-TR')} rehberleri</a></p>
      </aside>
    </main>`,
  };
}
