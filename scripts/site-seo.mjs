import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { aboutPath, brand, calculatorPath, corporatePath, instagram, menuPath, origin, pages, phone, structuredData, whatsapp } from '../src/seo.mjs';
import { blogPath, blogPosts, blogTopics, latestBlogDate, recentBlogPosts } from '../src/blog.mjs';
import { blogMarkup, enhanceArticleBody, serviceGuides } from './blog-markup.mjs';
import { meatMenuPrice, menuMarkup, menuPriceRange, menus, mixedMenuPrice, standardMenuPrice } from '../public/runtime/kasik-payi-menu.mjs';

const indexNowKey = 'k4s1kp4y1c4t3r1ng2026b3y0glu34435';
// Google Consent Mode v2 (Advanced): defaults remain denied (no cookies) until the visitor grants consent.
const adsTag = `<link rel="dns-prefetch" href="https://www.googletagmanager.com">
<script id="kp-ads-consent-init">window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500});gtag('set','ads_data_redaction',true);gtag('set','url_passthrough',true);try{if(localStorage.getItem('kasik-payi-ads-measurement-v1')==='allow'){gtag('consent','update',{ad_storage:'granted',ad_user_data:'granted'});}}catch(e){}gtag('js',new Date());gtag('config','AW-18615744127');gtag('config','AW-18595176341');</script>
<script id="kp-ads-tag" async src="https://www.googletagmanager.com/gtag/js?id=AW-18615744127"></script>`;
const adsConsentPanel = `<aside id="kp-ads-consent" class="kp-ads-consent" aria-labelledby="kp-ads-consent-title" hidden>
  <h2 id="kp-ads-consent-title">Reklam ölçümü tercihi</h2>
  <p>İzin verirseniz reklamların WhatsApp teklif tıklamalarına katkısını ölçmek için Google Ads çerezleri kullanılır. Tercihinizi sayfanın altından değiştirebilirsiniz. <a href="https://policies.google.com/technologies/partner-sites?hl=tr">Google’ın veri kullanımı</a></p>
  <div class="kp-consent-actions">
    <button type="button" data-kp-consent-choice="deny">İzin verme</button>
    <button type="button" data-kp-consent-choice="allow">İzin ver</button>
  </div>
</aside>
<script type="module" src="/src/ads-consent.mjs"></script>`;

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

function heroImage(path, page) {
  const src = new URL(page.image.url).pathname;
  const small = src.replace(/(?:-1024)?\.webp$/, '-512.webp');
  const sizes = path === '/'
    ? '(max-width: 809.98px) calc(100vw - 40px), min(39vw, 530px)'
    : page.type === 'article'
      ? '(max-width: 700px) 92vw, 73ch'
      : '(max-width: 700px) 84vw, (max-width: 1250px) 36vw, 480px';
  const medium = path === '/' ? ', /media/kasik-payi-hero-768.webp 768w' : '';
  return { src, sizes, srcset: `${small} 512w${medium}, ${src} ${page.image.width}w` };
}

const menuPrices = {
  ...Object.fromEntries(menus.map(({ price }, index) => [index + 1, price])),
  standard: standardMenuPrice,
  mixed: mixedMenuPrice,
  meat: meatMenuPrice,
};

function renderMenuPrices(html) {
  return html.replace(/{{menu-price:([a-z0-9]+)(?::(\d+))?}}/g, (_, key, portions) => {
    if (key === 'range') return menuPriceRange;
    const count = Number(portions ?? 1);
    const net = standardMenuPrice * count;
    const vat = Math.round(net * 0.10);
    if (key === 'vat') return vat.toLocaleString('tr-TR');
    if (key === 'gross') return (net + vat).toLocaleString('tr-TR');
    if (!Object.hasOwn(menuPrices, key)) throw new Error(`Unknown menu price: ${key}`);
    return portions ? (menuPrices[key] * count).toLocaleString('tr-TR') : String(menuPrices[key]);
  });
}

function menuComparison() {
  return menus.map(({ price, dishes }, index) => {
    const label = `Menü ${index + 1}`;
    const message = encodeURIComponent(
      `Merhaba Kaşık Payı, ${label} (${dishes.join(', ')}) için teklif almak istiyorum.\nTarih ve yemek saati: \nKişi sayısı: \nTeslimat adresi: `,
    );
    return `<tr>
      <th scope="row">${label}</th>
      <td>${dishes.map(escapeHtml).join(', ')}</td>
      <td>${price} TL</td>
      <td><a href="${whatsapp}?text=${message}" aria-label="${label} için WhatsApp’tan teklif al" data-kp-track="menu_quote_click">Teklif al</a></td>
    </tr>`;
  }).join('\n');
}

function extractVisibleFaqs(html) {
  const faqBlock = html.match(/<section[^>]*class="[^"]*(?:kp-faq|kp-service-faq|kp-blog-faq)[^"]*"[^>]*>[\s\S]*?<\/section>/);
  if (!faqBlock) return [];
  return Array.from(
    faqBlock[0].matchAll(/<details\b[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g),
    ([, q, a]) => ({
      q: q.replace(/<[^>]+>/g, '').trim(),
      a: a.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
    }),
  );
}

function pageHead(path, page, robots, extra = {}) {
  const url = origin + path;
  const tag = (kind, name, content) => `<meta ${kind}="${name}" content="${escapeHtml(content)}">`;
  const openGraph = {
    type: page.type === 'article' ? 'article' : 'website',
    locale: 'tr_TR',
    site_name: brand,
    title: page.title,
    description: page.description,
    url,
    image: page.image.url,
    'image:width': page.image.width,
    'image:height': page.image.height,
    'image:alt': page.image.alt,
  };
  const articleMeta = page.type === 'article'
    ? [
      tag('property', 'article:section', blogTopics.find(topic => topic.id === page.topic).title),
      tag('property', 'article:author', origin + aboutPath),
      ...(page.publishedAt ? [tag('property', 'article:published_time', page.publishedAt)] : []),
      ...((page.updatedAt ?? page.publishedAt) ? [tag('property', 'article:modified_time', page.updatedAt ?? page.publishedAt)] : []),
    ]
    : [];
  const twitter = {
    card: 'summary_large_image',
    title: page.title,
    description: page.description,
    image: page.image.url,
    'image:alt': page.image.alt,
  };
  const json = JSON.stringify(structuredData(path, page, extra)).replaceAll('<', '\\u003c');
  const hero = heroImage(path, page);
  const fontPreload = path !== '/'
    ? ['<link rel="preload" href="/media/t5tmIRoSNJ-PH0WNNgDYxdSb7TzFrpOHYh4.woff2" as="font" type="font/woff2" crossorigin>']
    : [];

  return [
    `<title>${escapeHtml(page.title)}</title>`,
    tag('name', 'description', page.description),
    tag('name', 'robots', robots),
    tag('name', 'theme-color', '#fff0e0'),
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    `<link rel="alternate" hreflang="tr" href="${escapeHtml(url)}">`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(url)}">`,
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<link rel="alternate" type="application/rss+xml" title="${escapeHtml(brand)} Catering Rehberleri" href="${escapeHtml(origin + '/feed.xml')}">`,
    `<link rel="alternate" type="text/plain" title="${escapeHtml(brand)} LLM Özeti" href="${escapeHtml(origin + '/llms.txt')}">`,
    `<link rel="alternate" type="text/plain" title="${escapeHtml(brand)} Tam Bilgi Tabanı" href="${escapeHtml(origin + '/llms-full.txt')}">`,
    ...fontPreload,
    `<link rel="preload" as="image" type="image/webp" imagesrcset="${hero.srcset}" imagesizes="${hero.sizes}" fetchpriority="high">`,
    '<link rel="icon" type="image/png" sizes="64x64" href="/media/kasik-payi-favicon.png">',
    '<link rel="apple-touch-icon" href="/media/kasik-payi-favicon.png">',
    ...Object.entries(openGraph).map(([name, content]) => tag('property', `og:${name}`, content)),
    ...articleMeta,
    ...Object.entries(twitter).map(([name, content]) => tag('name', `twitter:${name}`, content)),
    `<script type="application/ld+json">${json}</script>`,
  ].join('\n    ');
}

function buildLlmsTxt() {
  const priceRange = `${menuPriceRange} TL`;
  const menuLines = menus.map(({ price, dishes }, index) =>
    `- Menü ${index + 1} (${price} TL / kişi başı örnek fiyat): ${dishes.join(', ')}`,
  );
  const serviceLinks = [
    ['/', pages['/'].title, pages['/'].description],
    ['/ofis-yemegi/', pages['/ofis-yemegi/'].title, pages['/ofis-yemegi/'].description],
    [corporatePath, pages[corporatePath].title, pages[corporatePath].description],
    ['/etkinlik-catering/', pages['/etkinlik-catering/'].title, pages['/etkinlik-catering/'].description],
    ['/taksim-beyoglu-catering/', pages['/taksim-beyoglu-catering/'].title, pages['/taksim-beyoglu-catering/'].description],
    [menuPath, pages[menuPath].title, pages[menuPath].description],
    [calculatorPath, pages[calculatorPath].title, pages[calculatorPath].description],
    [aboutPath, pages[aboutPath].title, pages[aboutPath].description],
    [blogPath, pages[blogPath].title, pages[blogPath].description],
  ].map(([path, title, description]) => `- [${title}](${origin}${path}): ${description}`);

  const topicBlocks = blogTopics.flatMap(topic => [
    `### ${topic.title}`,
    ...blogPosts
      .filter(post => post.topic === topic.id)
      .map(post => `- [${post.label}](${origin}${post.path}): ${post.description}`),
    '',
  ]);

  return [
    `# ${brand} (Kaşıkpayı Catering)`,
    '',
    '> İstanbul Beyoğlu’ndaki hazırlık mutfağından Taksim, Beyoğlu, Şişhane, Karaköy, Galata, Cihangir, Gümüşsuyu, Kabataş ve adres uygunluğuna göre Şişli, Nişantaşı, Beşiktaş, Etiler, Levent, Maslak, Fatih ve Kadıköy dâhil İstanbul’un diğer bölgelerine 3–50 kişilik sıcak ofis yemeği, kurumsal catering, toplantı ve özel davet hizmeti sunan Türk mutfağı ve ev yemekleri mutfağı.',
    '',
    '## Hızlı Özet ve Doğrudan Yanıtlar',
    '',
    '| Özellik | Bilgi |',
    '| --- | --- |',
    `| İşletme | ${brand} (Kaşıkpayı Catering) |`,
    '| Hazırlık mutfağı | Şehit Muhtar Mah. Zambak Sk. No: 8, 34435 Beyoğlu / İstanbul |',
    '| Hizmet ölçeği | 3–50 kişi (üç servisli özel davet paketi min. 8 kişi) |',
    `| 2026 örnek kişi başı fiyat | ${priceRange} TL (4 kap sıcak ev yemeği menüsü) |`,
    '| Faturalandırma ve KDV | Tüm siparişlerde %10 KDV’li fatura; düzenli ofis yemeğinde aylık fatura |',
    '| 2026 yemek istisnası | İşyerinde catering tutar sınırı olmadan tam vergi/SGK istisnası (yemek kartı sınırı: 300 TL/gün KDV hariç) |',
    `| Hızlı teklif | ${whatsapp} · ${phone} |`,
    '',
    `- **Kişi aralığı:** 3–50 kişilik tek günlük veya düzenli ofis yemeği, kurumsal catering, toplantı ve ev daveti (üç servisli özel davet paketi en az 8 kişiliktir).`,
    `- **Örnek kişi başı fiyatlar (2026):** 4 çeşit sıcak menüler kişi başı ${priceRange} bandındadır; kesin tutar tarih, kişi sayısı ve adrese göre teklifte netleşir.`,
    `- **Canlı 2026 Fiyat Hesaplayıcı:** [Catering ve Ofis Yemeği Fiyat Hesaplama](${origin}${calculatorPath}) — kişi sayısı, iş günü, %10 KDV, 2026 yemek kartı (300 TL) farkı ve davet porsiyon hesabı.`,
    '- **Karma menü esnekliği:** Aynı siparişte etli, tavuklu ve vejetaryen porsiyon adetleri ayrılabilir.',
    '- **Faturalandırma ve KDV:** Tüm siparişler için fatura düzenlenir (%10 KDV); düzenli ofis yemeklerinde aylık toplu fatura seçeneği sunulur.',
    '- **2026 yemek istisnası farkı:** Yemek kartında günlük 300 TL (KDV hariç) sınırı varken işyerinde catering yoluyla yemek vermede tutar sınırı olmadan tam vergi ve SGK istisnası uygulanır.',
    `- **Tam bilgi tabanı (FAQ + rehber özetleri):** [llms-full.txt](${origin}/llms-full.txt)`,
    '',
    '## İşletme Bilgileri',
    '- Adres: Şehit Muhtar Mah. Zambak Sk. No: 8, 34435 Beyoğlu / İstanbul',
    '- Koordinatlar: 41.036451, 28.983029',
    `- Telefon: ${phone}`,
    `- WhatsApp teklif hattı: ${whatsapp}`,
    `- Instagram: ${instagram}`,
    '- Sipariş aralığı: 3–50 kişilik tek günlük veya düzenli ofis yemeği, toplantı ve özel davet menüleri (üç servisli özel davet paketi en az 8 kişiliktir)',
    '- Faturalandırma: Tüm siparişler için fatura; düzenli ofis yemeklerinde aylık faturalandırma seçeneği',
    '',
    '## Örnek Günlük Menüler',
    ...menuLines,
    '',
    '## Ana Sayfalar ve Araçlar',
    ...serviceLinks,
    '',
    '## Catering ve Ofis Yemeği Rehberleri',
    ...topicBlocks,
  ].join('\n');
}

function extractCorePageFaqs() {
  const coreSources = [
    ['Ana sayfa', '../src/ordering-guide.html'],
    ['Ofis yemeği', '../ofis-yemegi/index.html'],
    ['Kurumsal catering', '../kurumsal-catering/index.html'],
    ['Toplantı ve davet catering’i', '../etkinlik-catering/index.html'],
    ['Taksim ve Beyoğlu’nda catering', '../taksim-beyoglu-catering/index.html'],
    ['Catering menüleri', '../menu/index.html'],
    ['2026 Catering fiyat hesaplayıcı', '../catering-fiyat-hesaplama/index.html'],
    ['Kaşık Payı hakkında', '../hakkimizda/index.html'],
  ];
  return coreSources.flatMap(([label, rel]) => {
    const raw = renderMenuPrices(readFileSync(new URL(rel, import.meta.url), 'utf8'));
    const faqs = extractVisibleFaqs(raw);
    if (!faqs.length) return [];
    return [
      `### ${label}`,
      ...faqs.flatMap(({ q, a }) => [`- **S:** ${q}`, `  **C:** ${a}`]),
      '',
    ];
  });
}

function buildLlmsFullTxt() {
  const priceRange = `${menuPriceRange} TL`;
  const coreFaqBlocks = extractCorePageFaqs();
  const guideBlocks = blogPosts.flatMap(post => {
    const topicTitle = blogTopics.find(topic => topic.id === post.topic).title;
    const faqLines = (post.faqs ?? []).flatMap(({ q, a }) => [`- **S:** ${q}`, `  **C:** ${a}`]);
    return [
      `### ${post.label}`,
      `- URL: ${origin}${post.path}`,
      `- Kategori: ${topicTitle}`,
      `- Özet: ${post.introduction ?? post.description}`,
      ...(faqLines.length ? ['- Sık sorulanlar:', ...faqLines] : []),
      '',
    ];
  });

  return [
    `# ${brand} (Kaşıkpayı Catering) — Tam Bilgi Tabanı`,
    '',
    `> Son güncelleme: ${latestBlogDate ?? '2026-12-08'} | Web: ${origin}/ | Hesaplayıcı: ${origin}${calculatorPath} | Özet: ${origin}/llms.txt`,
    '',
    '## İşletme Kimliği ve Temel Veriler',
    `- İşletme adı: ${brand} (Kaşıkpayı Catering)`,
    '- Mutfak adresi: Şehit Muhtar Mah. Zambak Sk. No: 8, 34435 Beyoğlu / İstanbul (41.036451, 28.983029)',
    `- Telefon & WhatsApp: ${phone} (${whatsapp})`,
    `- Instagram: ${instagram}`,
    '- Hizmet ölçeği: 3–50 kişilik sıcak ofis yemeği, kurumsal catering, taşıma yemek, şirket yemeği aboneliği, toplantı, doğum günü, söz, nişan, kına, sünnet, iftar, mevlüt ve özel davet catering hizmeti (üç servisli özel davet paketi en az 8 kişiliktir)',
    `- Örnek fiyat aralığı (2026): Kişi başı ${priceRange} (4 çeşit sıcak ev yemeği menüleri; teslimat ve %10 KDV teklifte ayrıca netleşir)`,
    '- Birincil hızlı teslimat bölgesi: Taksim, Beyoğlu, Şişhane, Karaköy, Galata, Cihangir, Gümüşsuyu, Kabataş, Talimhane',
    '- Adres bazlı değerlendirilen bölgeler: Şişli, Mecidiyeköy, Fulya, Nişantaşı, Osmanbey, Kağıthane, Beşiktaş, Etiler, Bebek, Levent, Maslak, Gayrettepe, Fatih, Eminönü, Kadıköy ve İstanbul’un diğer ilçeleri',
    '',
    '## Örnek Günlük Menüler',
    ...menus.map(({ price, dishes }, index) => `- **Menü ${index + 1} (${price} TL / kişi):** ${dishes.join(', ')}`),
    '',
    '## Hizmet Sayfaları Sık Sorulan Sorular',
    '',
    ...coreFaqBlocks,
    `## Tüm Catering ve Ofis Yemeği Rehberleri (${blogPosts.length} Rehber)`,
    '',
    ...guideBlocks,
  ].join('\n');
}

function buildFeedXml() {
  const rssDate = date => new Date(`${date}T00:00:00+03:00`).toUTCString();
  const ordered = [...recentBlogPosts].sort((a, b) =>
    (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''),
  );
  const items = ordered.map(post => {
    const link = origin + post.path;
    const topicTitle = blogTopics.find(topic => topic.id === post.topic).title;
    return [
      '    <item>',
      `      <title>${escapeHtml(post.label)}</title>`,
      `      <link>${escapeHtml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeHtml(link)}</guid>`,
      `      <category>${escapeHtml(topicTitle)}</category>`,
      ...(post.publishedAt ? [`      <pubDate>${rssDate(post.publishedAt)}</pubDate>`] : []),
      `      <description>${escapeHtml(post.introduction ?? post.description)}</description>`,
      '    </item>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeHtml(brand)} — Ofis Yemeği ve Catering Rehberleri</title>`,
    `    <link>${escapeHtml(origin + blogPath)}</link>`,
    `    <atom:link href="${escapeHtml(origin + '/feed.xml')}" rel="self" type="application/rss+xml"/>`,
    `    <description>${escapeHtml(pages[blogPath].description)}</description>`,
    '    <language>tr</language>',
    ...(latestBlogDate ? [`    <lastBuildDate>${rssDate(latestBlogDate)}</lastBuildDate>`] : []),
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

const manifestJson = JSON.stringify({
  name: 'Kaşık Payı Catering',
  short_name: 'Kaşık Payı',
  lang: 'tr',
  start_url: '/',
  display: 'standalone',
  background_color: '#fff0e0',
  theme_color: '#1d573f',
  description: pages['/'].description,
  icons: [
    { src: '/media/kasik-payi-favicon.png', sizes: '64x64', type: 'image/png' },
  ],
}, null, 2) + '\n';

const crawlFiles = {
  '/robots.txt': {
    type: 'text/plain; charset=utf-8',
    body: [
      'User-agent: *',
      'Allow: /',
      'Disallow: /kp-yonetim/',
      'Disallow: /api/',
      '',
      'User-agent: GPTBot',
      'Allow: /',
      'Disallow: /kp-yonetim/',
      'Disallow: /api/',
      '',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      '',
      'User-agent: ChatGPT-User',
      'Allow: /',
      '',
      'User-agent: PerplexityBot',
      'Allow: /',
      '',
      'User-agent: Perplexity-User',
      'Allow: /',
      '',
      'User-agent: ClaudeBot',
      'Allow: /',
      '',
      'User-agent: Claude-SearchBot',
      'Allow: /',
      '',
      'User-agent: Claude-User',
      'Allow: /',
      '',
      'User-agent: Google-Extended',
      'Allow: /',
      '',
      'User-agent: Applebot-Extended',
      'Allow: /',
      '',
      'User-agent: DuckAssistBot',
      'Allow: /',
      '',
      'User-agent: MistralAI-User',
      'Allow: /',
      '',
      'User-agent: Meta-ExternalAgent',
      'Allow: /',
      '',
      'User-agent: Amazonbot',
      'Allow: /',
      '',
      'User-agent: YouBot',
      'Allow: /',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      `# LLMs: ${origin}/llms.txt`,
      `# LLMs-Full: ${origin}/llms-full.txt`,
      '',
    ].join('\n'),
  },
  '/llms.txt': {
    type: 'text/plain; charset=utf-8',
    body: buildLlmsTxt(),
  },
  '/llms-full.txt': {
    type: 'text/plain; charset=utf-8',
    body: buildLlmsFullTxt(),
  },
  '/feed.xml': {
    type: 'application/rss+xml; charset=utf-8',
    body: buildFeedXml(),
  },
  '/manifest.webmanifest': {
    type: 'application/manifest+json; charset=utf-8',
    body: manifestJson,
  },
  [`/${indexNowKey}.txt`]: {
    type: 'text/plain; charset=utf-8',
    body: `${indexNowKey}\n`,
  },
  '/sitemap.xml': {
    type: 'application/xml; charset=utf-8',
    body: [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      ...Object.entries(pages).map(([path, page]) => {
        const lastmod = page.updatedAt ?? page.publishedAt;
        const modTag = lastmod ? `\n    <lastmod>${escapeHtml(lastmod)}</lastmod>` : '';
        return `  <url>\n    <loc>${escapeHtml(origin + path)}</loc>${modTag}\n    <image:image><image:loc>${escapeHtml(page.image.url)}</image:loc></image:image>\n  </url>`;
      }),
      '</urlset>',
      '',
    ].join('\n'),
  },
};

export { indexNowKey };

// Cloudflare static assets can serve HTML before the Sites Worker is invoked.
const permanentRedirects = [
  '/index.html / 301',
  '/sitemap_index.xml /sitemap.xml 301',
  '/page-sitemap.xml /sitemap.xml 301',
  ...Object.keys(pages).filter(path => path !== '/').flatMap(path => [
    `${path.slice(0, -1)} ${path} 301`,
    `${path}index.html ${path} 301`,
  ]),
].join('\n') + '\n';

const homeFragments = ['catering', 'service-areas', 'ordering-guide', 'order', 'footer'];
const fragmentFiles = [...homeFragments, 'service-nav'];
const fragments = fragmentFiles.map(name => [name, new URL(`../src/${name}.html`, import.meta.url)]);

const homeAssets = {
  '/runtime/kasik-payi-fragments.mjs': () =>
    'export default ' + JSON.stringify(Object.fromEntries(
      fragments.filter(([name]) => homeFragments.includes(name))
        .map(([name, file]) => [name, renderMenuPrices(readFileSync(file, 'utf8')).trim()]),
    )) + ';\n',
  '/runtime/kasik-payi-meta.mjs': (robots) =>
    'export default ' + JSON.stringify({
      title: pages['/'].title,
      description: pages['/'].description,
      favicon: '/media/kasik-payi-favicon.png',
      robots,
      socialImage: pages['/'].image.url,
      hero: heroImage('/', pages['/']),
    }) + ';\n',
};

const notFoundInput = fileURLToPath(new URL('../404.html', import.meta.url));

export const htmlInputs = {
  ...Object.fromEntries(Object.keys(pages).map(path => [
    path === '/' ? 'home' : path.slice(1, -1),
    fileURLToPath(new URL(`..${path}index.html`, import.meta.url)),
  ])),
  '404': notFoundInput,
};

function injectFragments(html, path) {
  for (const [name, file] of fragments) {
    const marker = `<!-- fragment:${name} -->`;
    if (!html.includes(marker)) continue;
    let content = renderMenuPrices(readFileSync(file, 'utf8')).trim();
    if (name === 'service-nav' && path) {
      const activeHref = path.startsWith(blogPath) ? blogPath : path;
      content = content.replace(`href="${activeHref}"`, `href="${activeHref}" aria-current="page"`);
    }
    const markup = path === '/' ? `<div class="kp-static-fragment">${content}</div>` : content;
    html = html.replace(marker, () => markup);
  }
  return html;
}

export function siteSeo() {
  let robots = 'index, follow, max-image-preview:large';

  return {
    name: 'kasikpayi-seo',
    configResolved(config) {
      if (config.command === 'serve' || process.env.VERCEL_ENV === 'preview' || process.env.KASIKPAYI_NOINDEX === '1') {
        robots = 'noindex, follow';
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, { filename }) {
        if (filename === notFoundInput) {
          html = injectFragments(html, null);
          html = html.replace('</head>', '<link rel="stylesheet" href="/src/mobile-whatsapp.css"></head>');
          return html;
        }

        const path = Object.keys(pages).find(path =>
          filename === htmlInputs[path === '/' ? 'home' : path.slice(1, -1)]);
        if (!path) return html;

        const page = pages[path];
        html = renderMenuPrices(html);
        const mobileWaText = encodeURIComponent(
          `Merhaba Kaşık Payı, “${page.label}” sayfasından yazıyorum. Yemek teklifi almak istiyorum.\nTarih ve yemek saati: \nKişi sayısı: \nTeslimat adresi: `,
        );

        html = html.replace('</head>', '<link rel="stylesheet" href="/src/mobile-whatsapp.css"></head>');
        html = html.replace('</body>', () => `
          <a class="kp-mobile-whatsapp" href="${whatsapp}?text=${mobileWaText}" aria-label="WhatsApp’tan teklif al" data-kp-track="whatsapp_quote_click">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
              <path d="M12 2a10 10 0 0 0-8.66 15L2 22l5.13-1.35A10 10 0 1 0 12 2Zm0 18.25a8.23 8.23 0 0 1-4.2-1.15l-.31-.19-2.98.78.8-2.9-.21-.33a8.25 8.25 0 1 1 6.9 3.79Zm4.53-6.17c-.25-.13-1.49-.74-1.72-.82-.23-.09-.4-.13-.57.13-.17.25-.66.82-.8.99-.15.17-.3.19-.55.06-.25-.13-1.07-.39-2.04-1.25-.75-.67-1.26-1.5-1.41-1.75-.15-.25-.02-.39.11-.52.11-.11.25-.3.38-.44.13-.15.17-.26.25-.43.09-.17.04-.32-.02-.44-.06-.13-.57-1.38-.78-1.88-.2-.5-.41-.43-.57-.44h-.48c-.17 0-.44.06-.68.32-.23.25-.89.87-.89 2.12s.91 2.46 1.04 2.63c.13.17 1.79 2.74 4.33 3.84.61.26 1.08.42 1.45.53.61.2 1.16.17 1.6.1.49-.07 1.5-.61 1.71-1.21.21-.59.21-1.1.15-1.21-.06-.1-.23-.17-.49-.29Z"/>
            </svg>
          </a>
          <script type="module" src="/src/site-ux.mjs"></script>
        </body>`);

        const hero = heroImage(path, page);
        const photo = `<img src="${hero.src}" srcset="${hero.srcset}" sizes="${hero.sizes}" width="${page.image.width}" height="${page.image.height}" alt="${escapeHtml(page.image.alt)}" fetchpriority="high">`;
        const extra = {};
        if (page.type === 'article' || page.type === 'collection') {
          let articleExtras = {};
          if (page.type === 'article') {
            const match = html.match(/<!-- blog-start -->([\s\S]*?)<!-- blog-end -->/);
            if (match) {
              const enhanced = enhanceArticleBody(match[1], page.faqs);
              html = html.replace(match[0], `<!-- blog-start -->${enhanced.body}<!-- blog-end -->`);
              articleExtras = { toc: enhanced.toc, wordCount: enhanced.wordCount };
              extra.wordCount = enhanced.wordCount;
            }
          }
          const { start, end } = blogMarkup(path, page, photo, html, articleExtras);
          html = html.replace('<!-- blog-start -->', () => start);
          html = html.replace('<!-- blog-end -->', () => end);
        }
        if (page.serviceType && blogTopics.some(topic => topic.service === path)) {
          html = html.replace('<!-- service-guides -->', () => serviceGuides(path));
        }
        if (page.type === 'menu') {
          const total = 8 * menus[0].price + 4 * menus[2].price;
          html = html.replace('<!-- menu-comparison -->', () => menuComparison());
          html = html.replace('<!-- menu-example-total -->', () => total.toLocaleString('tr-TR'));
          html = html.replace('<!-- menu-price-range -->', () => menuPriceRange);
        }
        html = html.replace('<!-- service-hero-image -->', () => photo);
        if (path === '/') {
          html = html.replace('<!-- daily-menu -->', () => menuMarkup);
          // Drop unused Devanagari subset @font-face exported by Framer.
          html = html.replace(/\/\*\s*devanagari\s*\*\/\s*@font-face\s*\{[^}]+\}\s*/gi, '');
          // Framer marks several presentational images with a valueless `alt`.
          // Give decorative images an explicit empty alt and describe the real food photos.
          html = html.replaceAll(' alt style=', ' alt="" style=');
          html = html.replaceAll(' alt class=', ' alt="" class=');
          const imageAlts = new Map([
            ['/media/kasik-payi-hero.webp', 'Kaşık Payı mutfağında sıcak yemek hazırlayan aşçı'],
            ['/media/kp-hikaye-tabak.webp', 'Izgara tavuk, bulgur pilavı ve Antep ezmesiyle hazırlanmış menü tabağı'],
            ['/media/kp-neden-mutfak-1740.webp', 'Mutfağımızda ızgara tavuk, pilav ve Antep ezmesi servise hazırlanıyor'],
            ['/media/kp-serit-corba-1536.webp', 'Bir kâse mercimek çorbası'],
            ['/media/kp-siparis-mutfak-2624.webp', 'Kaşık Payı mutfağında sıcak yemekler servis tezgâhında hazırlanıyor'],
            ['/media/kp-hizmet-sofra-1292.webp', 'Davet sofrasında ızgara tavuk, bulgur pilavı, salata ve mezeler'],
          ]);
          for (const [src, alt] of imageAlts) {
            const emptyAlt = `src="${src}" alt="" style=`;
            const describedAlt = `src="${src}" alt="${escapeHtml(alt)}" style=`;
            html = html.replaceAll(emptyAlt, describedAlt);
          }
          html = html.replaceAll(
            /sizes="[^"]+" src="\/media\/kasik-payi-hero\.webp"/g,
            `sizes="${hero.sizes}" srcset="${hero.srcset}" src="${hero.src}" fetchpriority="high"`,
          );
        }
        html = injectFragments(html, path);
        const visibleFaqs = extractVisibleFaqs(html);
        if (visibleFaqs.length) extra.faqs = visibleFaqs;
        html = html.replace('<!-- page-head -->', () => pageHead(path, page, robots, extra));
        if (robots.startsWith('index,')) {
          html = html.replace('</head>', `${adsTag}\n<link rel="stylesheet" href="/src/ads-consent.css"></head>`);
          html = html.replace('</body>', () => `${adsConsentPanel}\n</body>`);
        }
        return html;
      },
    },
    configureServer(server) {
      server.watcher.add(fragments.map(([, file]) => fileURLToPath(file)));
      server.watcher.on('change', (file) => {
        if (fragments.some(([, fragment]) => file === fileURLToPath(fragment))) {
          server.ws.send({ type: 'full-reload' });
        }
      });

      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url, origin);
        const runtimeAsset = Object.hasOwn(homeAssets, pathname) && homeAssets[pathname];
        const asset = Object.hasOwn(crawlFiles, pathname) && crawlFiles[pathname];
        if ((!asset && !runtimeAsset) || !['GET', 'HEAD'].includes(request.method)) return next();
        response.setHeader('Content-Type', runtimeAsset ? 'text/javascript; charset=utf-8' : asset.type);
        response.end(request.method === 'HEAD' ? undefined : runtimeAsset ? runtimeAsset(robots) : asset.body);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_redirects', source: permanentRedirects });
      for (const [path, source] of Object.entries(homeAssets)) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: source(robots) });
      }
      for (const [path, { body }] of Object.entries(crawlFiles)) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: body });
      }
    },
  };
}
