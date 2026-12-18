import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { blogPath, blogPosts, blogTopics, latestBlogDate, recentBlogPosts } from '../src/blog.mjs';
import { aboutPath, calculatorPath, corporatePath, menuPath, origin, pages } from '../src/seo.mjs';
import { indexNowKey } from '../scripts/site-seo.mjs';
import { meatMenuPrice, menuPriceRange, menus, mixedMenuPrice, standardMenuPrice } from '../public/runtime/kasik-payi-menu.mjs';

const build = new URL('../dist/client/', import.meta.url);
const read = name => readFile(new URL(name, build), 'utf8');

test('built pages expose matching canonical URLs, titles and structured data in HTML', async () => {
  const servicePaths = Object.keys(pages).filter(path => pages[path].serviceType);
  const titles = new Set();
  const descriptions = new Set();

  for (const [path, page] of Object.entries(pages)) {
    const html = await read(path.slice(1) + 'index.html');
    const canonical = origin + path;

    assert.ok(!titles.has(page.title), path + ' has a unique title');
    assert.ok(!descriptions.has(page.description), path + ' has a unique description');
    assert.ok(page.title.length <= 60, `${path} title too long (${page.title.length}): ${page.title}`);
    assert.ok(page.description.length >= 120 && page.description.length <= 158, `${path} description out of range (${page.description.length}): ${page.description}`);
    titles.add(page.title);
    descriptions.add(page.description);

    assert.match(html, /<html lang="tr"/);
    assert.equal(html.match(/<title>(.*?)<\/title>/)?.[1], page.title);
    assert.deepEqual(
      [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(([, href]) => href),
      [canonical],
    );
    assert.ok(html.includes(`<link rel="alternate" hreflang="tr" href="${canonical}">`), path + ' exposes hreflang tr');
    assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="${canonical}">`), path + ' exposes hreflang x-default');
    assert.ok(html.includes('<link rel="manifest" href="/manifest.webmanifest">'), path + ' links web app manifest');
    assert.ok(html.includes(`<link rel="alternate" type="application/rss+xml"`), path + ' links RSS feed');
    assert.ok(html.includes(`<link rel="alternate" type="text/plain" title="Kaşık Payı LLM Özeti" href="${origin}/llms.txt">`), path + ' links llms.txt');
    assert.ok(html.includes(`<link rel="alternate" type="text/plain" title="Kaşık Payı Tam Bilgi Tabanı" href="${origin}/llms-full.txt">`), path + ' links llms-full.txt');
    assert.equal(html.match(/<meta property="og:url" content="([^"]+)"/)?.[1], canonical);
    assert.match(html, /<meta name="robots" content="index, follow, max-image-preview:large">/);
    assert.equal(html.match(/<h1(?=[\s>])/g)?.length, 1);
    assert.doesNotMatch(html, /{{menu-price:/);
    assert.match(html, /href="tel:\+905355053500"/);
    assert.doesNotMatch(html, /<!-- (?:page-head|daily-menu|fragment:|blog-start|blog-end|service-guides|service-hero-image|menu-comparison|menu-example-total|menu-price-range)|deuxbakery\.framer\.website/);

    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    const byType = Object.fromEntries(schema['@graph'].map(entity => [entity['@type'], entity]));
    assert.equal(byType.FoodEstablishment['@id'], origin + '/#isletme');
    assert.equal(byType.FoodEstablishment.additionalType, 'https://www.wikidata.org/wiki/Q41958');
    assert.ok(byType.FoodEstablishment.paymentAccepted);
    assert.equal(byType.FoodEstablishment.address.postalCode, '34435');
    assert.ok(byType.FoodEstablishment.priceRange);
    assert.ok(byType.FoodEstablishment.geo?.latitude && byType.FoodEstablishment.geo?.longitude);
    assert.ok(byType.FoodEstablishment.areaServed.some(area => area['@type'] === 'GeoCircle'));
    assert.equal(byType.FoodEstablishment.potentialAction?.['@type'], 'OrderAction');
    assert.equal(byType.WebSite.potentialAction?.['@type'], 'SearchAction');
    assert.equal(byType.WebSite.potentialAction?.target?.urlTemplate, `${origin}${blogPath}?q={search_term_string}`);
    const webpage = byType.WebPage ?? byType.CollectionPage ?? byType.AboutPage;
    assert.equal(webpage.url, canonical);
    assert.equal(webpage.description, page.description);
    assert.ok(webpage.dateModified, path + ' exposes WebPage.dateModified');
    assert.equal(webpage.speakable?.['@type'], 'SpeakableSpecification', path + ' exposes SpeakableSpecification');
    assert.ok(byType.FoodEstablishment.areaServed.some(area => area.name === 'Taksim'));
    assert.equal(webpage.primaryImageOfPage.contentUrl, page.image.url);
    const [, srcset, sizes] = html.match(/rel="preload" as="image" type="image\/webp" imagesrcset="([^"]+)" imagesizes="([^"]+)"/);
    const candidates = srcset.split(', ').map(candidate => candidate.split(' ')[0]);
    assert.equal(candidates.at(-1), new URL(page.image.url).pathname);
    const hero = [...html.matchAll(/<img\s[^>]*>/g)].map(([tag]) => tag)
      .find(tag => tag.includes(`src="${candidates.at(-1)}"`) && tag.includes('fetchpriority="high"'));
    assert.ok(hero?.includes(`srcset="${srcset}"`), path + ' uses its preloaded image candidates');
    assert.ok(hero?.includes(`sizes="${sizes}"`), path + ' uses its preloaded image sizes');
    for (const candidate of candidates) await access(new URL(candidate.slice(1), build));
    const catalog = byType.FoodEstablishment.hasOfferCatalog.itemListElement;
    assert.deepEqual(catalog.map(offer => offer.itemOffered['@id']), [
      origin + '/ofis-yemegi/#hizmet',
      origin + corporatePath + '#hizmet',
      origin + '/etkinlik-catering/#hizmet',
    ]);
    for (const { itemOffered } of catalog) {
      const service = schema['@graph'].find(entity => entity['@id'] === itemOffered['@id']);
      assert.equal(service?.['@type'], 'Service');
      assert.equal(service.provider['@id'], byType.FoodEstablishment['@id']);
      assert.equal(service.offers?.['@type'], 'AggregateOffer');
      assert.equal(service.offers?.priceCurrency, 'TRY');
      assert.ok(html.includes(`href="${new URL(service.url).pathname}"`));
    }
    await access(new URL(new URL(page.image.url).pathname.slice(1), build));

    if (path === '/') {
      assert.match(html, /id="gunluk-menu"[\s\S]*Izgara Tavuk/);
      assert.match(html, /id="teslimat-bolgeleri"/);
      assert.match(html, /id="sik-sorulan-sorular"/);
      assert.ok(byType.FAQPage?.mainEntity.length >= 5, 'home page exposes FAQPage schema');
      assert.match(html, /href="\/#menu-olustur"/);
      assert.match(html, /id="menu-olustur"/);
      assert.doesNotMatch(html, / alt (?:class|style)=/);
      assert.doesNotMatch(html, /href="https:\/\/kasikpayi\.com\/#menu-olustur"/);
      assert.doesNotMatch(html, /SHOP NOW|Get this template|FREQUENTLY ASKED QUESTIONS/);
    } else if (path === aboutPath) {
      assert.equal(webpage.mainEntity['@id'], byType.FoodEstablishment['@id']);
      assert.equal(byType.BreadcrumbList.itemListElement.at(-1).item, canonical);
      assert.ok(byType.FAQPage?.mainEntity.length >= 3, '/hakkimizda/ exposes FAQPage schema');
      assert.match(html, /Hazırlık mutfağımız Şehit Muhtar Mahallesi/);
    } else if (path === calculatorPath) {
      assert.equal(byType.WebApplication?.['@id'], origin + calculatorPath + '#hesaplayici');
      assert.equal(webpage.mainEntity['@id'], byType.WebApplication['@id']);
      assert.equal(byType.WebApplication.offers?.price, 0);
      assert.ok(byType.FAQPage?.mainEntity.length >= 4, '/catering-fiyat-hesaplama/ exposes FAQPage schema');
      assert.ok(html.includes('data-kp-calculator'), 'calculator renders interactive form');
      assert.ok(html.includes('command="--copy"'), 'calculator exposes Invoker Command copy button');
    } else if (page.serviceType) {
      const service = schema['@graph'].find(entity => entity['@id'] === webpage.mainEntity['@id']);
      assert.equal(service?.['@type'], 'Service');
      assert.equal(service.url, canonical);
      assert.equal(service.provider['@id'], byType.FoodEstablishment['@id']);
      assert.equal(byType.BreadcrumbList.itemListElement.at(-1).item, canonical);
      assert.ok(byType.FAQPage?.mainEntity.length >= 3, path + ' exposes FAQPage schema');
    }

    if (path !== '/' && path !== aboutPath) {
      const activeHref = path.startsWith(blogPath) ? blogPath : path;
      assert.ok(html.includes(`href="${activeHref}" aria-current="page"`), path + ' marks active nav item');
    }

    for (const internalPath of [...servicePaths, blogPath, menuPath, calculatorPath, aboutPath]) {
      assert.ok(html.includes(`href="${internalPath}"`), path + ' links to ' + internalPath);
    }
  }
});

test('menu comparison and quote messages reflect the same menu data as the home page', async () => {
  const html = await read('menu/index.html');
  const home = await read('index.html');
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  const menu = schema.find(entity => entity['@type'] === 'Menu');
  assert.equal(schema.find(entity => entity['@type'] === 'WebPage').mainEntity['@id'], menu['@id']);
  assert.equal(schema.find(entity => entity['@type'] === 'FoodEstablishment').hasMenu, menu.url);
  assert.deepEqual(menu.hasMenuSection.map(section => section.hasMenuItem.map(item => item.name)),
    menus.map(({ dishes }) => dishes));
  assert.deepEqual(menu.hasMenuSection.map(section => section.offers?.price), menus.map(({ price }) => price));
  assert.ok(menu.hasMenuSection.every(section => section.offers?.priceCurrency === 'TRY'));
  const faq = schema.find(entity => entity['@type'] === 'FAQPage');
  assert.ok(faq?.mainEntity.length >= 3, '/menu/ exposes FAQPage schema');
  const rows = [...html.matchAll(/<tr>\s*<th scope="row">Menü \d+<\/th>([\s\S]*?)<\/tr>/g)];
  assert.equal(rows.length, menus.length);
  const homeMenu = home.split('id="gunluk-menu"')[1].split('</section>')[0];
  const cards = homeMenu.split('class="kp-menu-card"').slice(1);
  assert.equal(cards.length, menus.length);

  for (const [index, { price, dishes }] of menus.entries()) {
    const row = rows[index][1];
    const quote = new URL(row.match(/href="([^"]+)"/)[1]);
    assert.ok(row.includes(`${price} TL`));
    assert.ok(cards[index].includes(`<span>${price} TL</span>`));
    for (const dish of dishes) {
      assert.ok(row.includes(dish));
      assert.ok(homeMenu.includes(dish));
      assert.ok(quote.searchParams.get('text').includes(dish));
    }
  }
  const exampleTotal = 8 * menus[0].price + 4 * menus[2].price;
  assert.ok(html.includes(`${exampleTotal.toLocaleString('tr-TR')} TL olur`));
  const prices = menus.map(menu => menu.price);
  const low = Math.min(...prices).toLocaleString('tr-TR');
  const high = Math.max(...prices).toLocaleString('tr-TR');
  const range = low === high ? low : `${low}–${high}`;
  assert.ok(html.includes(`kişi başı ${range} TL`));
});

test('calculator publishes the same menu prices and initial quote with JavaScript disabled', async () => {
  const html = await read('catering-fiyat-hesaplama/index.html');
  const plans = [...html.matchAll(/name="menuPlan" value="(\d+)"/g)].map(([, value]) => Number(value));
  assert.deepEqual(plans, [standardMenuPrice, mixedMenuPrice, meatMenuPrice]);
  const net = standardMenuPrice * 10 * 22;
  const vat = Math.round(net * 0.10);
  const fmt = n => n.toLocaleString('tr-TR') + ' TL';
  assert.ok(html.includes(`<output id="kp-out-net">${fmt(net)}</output>`));
  assert.ok(html.includes(`<output id="kp-out-gross">${fmt(net + vat)}</output>`));
  const quote = new URL(html.match(/id="kp-calc-wa" href="([^"]+)"/)[1]);
  assert.ok(quote.searchParams.get('text').includes(fmt(net)));
  assert.ok((await read('llms.txt')).includes(menuPriceRange + ' TL'));
});

test('canonical pages and in-page sections resolve from internal HTML links', async () => {
  const documents = new Map(await Promise.all([...Object.keys(pages), '/qr-menu/'].map(async path => [
    path, await read(path.slice(1) + 'index.html'),
  ])));

  for (const [path, html] of documents) {
    for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([/#][^"]*)"/g)) {
      const { pathname, hash } = new URL(href, origin + path);
      assert.ok(documents.has(pathname), path + ' links to missing page ' + href);
      if (hash) {
        assert.ok(documents.get(pathname).includes(`id="${decodeURIComponent(hash.slice(1))}"`),
          path + ' links to missing section ' + href);
      }
    }
  }
});

test('sitemap, robots, llms, RSS, manifest, IndexNow and branded 404 stay in sync', async () => {
  assert.equal(origin, 'https://www.kasikpayi.com');
  const [sitemap, robots, llms, llmsFull, feed, manifest, indexNow, notFound] = await Promise.all([
    read('sitemap.xml'),
    read('robots.txt'),
    read('llms.txt'),
    read('llms-full.txt'),
    read('feed.xml'),
    read('manifest.webmanifest'),
    read(`${indexNowKey}.txt`),
    read('404.html'),
  ]);
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(([, d]) => d);
  assert.deepEqual(urls, Object.keys(pages).map(path => origin + path));
  assert.equal(lastmods.length, urls.length, 'every sitemap URL exposes lastmod');
  assert.equal(lastmods[urls.indexOf(origin + blogPath)], latestBlogDate, 'hub lastmod follows its latest guide');
  for (const bot of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot', 'Claude-SearchBot', 'Google-Extended', 'Applebot-Extended', 'DuckAssistBot', 'MistralAI-User', 'Meta-ExternalAgent', 'Amazonbot', 'YouBot']) {
    assert.match(robots, new RegExp(`User-agent: ${bot}\\nAllow: /`));
  }
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
  assert.ok(llms.includes('# Kaşık Payı'));
  assert.ok(llms.includes(`${origin}${calculatorPath}`));
  assert.ok(llms.includes(`${origin}${corporatePath}`));
  assert.ok(llms.includes(`${origin}/llms-full.txt`));
  assert.ok(llms.includes('Şehit Muhtar Mah. Zambak Sk. No: 8, 34435 Beyoğlu / İstanbul'));
  assert.ok(llmsFull.includes('Tam Bilgi Tabanı'));
  assert.ok(llmsFull.includes('Hizmet Sayfaları Sık Sorulan Sorular'));
  assert.match(feed, /<rss version="2\.0"/);
  assert.equal(JSON.parse(manifest).short_name, 'Kaşık Payı');
  assert.equal(indexNow.trim(), indexNowKey);
  assert.match(notFound, /<meta name="robots" content="noindex, follow">/);
  assert.ok(notFound.includes(`href="${calculatorPath}"`), '404 links to pricing calculator');
  const feedItems = new Map([...feed.matchAll(/<item>.*?<link>([^<]+)<[/]link>(.*?)<[/]item>/gs)]
    .map(([, url, markup]) => [url, markup]));
  const feedDates = [...feed.matchAll(/<pubDate>([^<]+)<[/]pubDate>/g)].map(([, date]) => Date.parse(date));
  assert.deepEqual(feedDates, [...feedDates].sort((a, b) => b - a), 'RSS items are ordered by publication date');
  for (const post of blogPosts) {
    assert.ok(llms.includes(origin + post.path), 'llms.txt lists ' + post.path);
    assert.ok(llmsFull.includes(origin + post.path), 'llms-full.txt lists ' + post.path);
    const item = feedItems.get(origin + post.path);
    assert.ok(item, 'feed.xml lists ' + post.path);
    assert.equal(item.includes('<pubDate>'), Boolean(post.publishedAt), post.path + ' uses a known publication date');
  }
});

test('static host permanently redirects HTML aliases to the corresponding sitemap URLs', async () => {
  const rules = (await read('_redirects')).trim().split('\n');
  const aliases = new Map(rules.map(rule => {
    const [alias, destination, status] = rule.split(' ');
    assert.equal(status, '301');
    assert.ok(Object.hasOwn(pages, destination) || destination === '/sitemap.xml');
    assert.ok(!Object.hasOwn(pages, alias));
    return [alias, destination];
  }));
  assert.equal(aliases.size, rules.length);
  assert.equal(aliases.get('/index.html'), '/');
  assert.equal(aliases.get('/sitemap_index.xml'), '/sitemap.xml');
  assert.equal(aliases.get('/page-sitemap.xml'), '/sitemap.xml');
  await access(new URL('sitemap.xml', build));
  for (const path of Object.keys(pages)) {
    if (path === '/') continue;
    assert.equal(aliases.get(path + 'index.html'), path);
    assert.equal(aliases.get(path.slice(0, -1)), path);
  }
});

test('blog guides are linked from their service and hub and have crawlable article content', async () => {
  const hub = await read('blog/index.html');
  assert.ok(hub.includes('<search>'), '/blog/ renders semantic search landmark');
  assert.ok(hub.includes('data-kp-blog-search'), '/blog/ exposes live search & filter form');
  const list = JSON.parse(hub.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])
    ['@graph'].find(entity => entity['@type'] === 'ItemList');
  const visiblePostUrls = Array.from(hub.matchAll(/<h3><a href="(\/blog\/[^"]+)"/g), ([, path]) => origin + path);
  assert.deepEqual(list.itemListElement.map(item => item.url), visiblePostUrls);
  assert.deepEqual(visiblePostUrls, blogTopics.flatMap(topic =>
    recentBlogPosts.filter(post => post.topic === topic.id).map(post => origin + post.path),
  ));

  const serviceHtml = Object.fromEntries(await Promise.all(blogTopics.map(async topic => [
    topic.id, await read(topic.service.slice(1) + 'index.html'),
  ])));

  for (const post of blogPosts) {
    const html = await read(post.path.slice(1) + 'index.html');
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
    const article = graph.find(entity => entity['@type'] === 'BlogPosting');
    const page = graph.find(entity => entity['@type'] === 'WebPage');
    const breadcrumb = graph.find(entity => entity['@type'] === 'BreadcrumbList');
    assert.equal(article.headline, post.label);
    assert.equal(article['@id'], page.mainEntity['@id']);
    assert.equal(article.image['@id'], page.primaryImageOfPage['@id']);
    assert.equal(article.author['@id'], origin + '/#isletme');
    assert.equal(article.author['@type'], 'FoodEstablishment');
    assert.equal(article.author.url, origin + aboutPath);
    assert.ok(html.includes(`href="${aboutPath}" rel="author"`));
    assert.deepEqual(breadcrumb.itemListElement.map(item => item.item), [
      origin + '/', origin + blogPath, origin + post.path,
    ]);
    assert.match(html, /<meta property="og:type" content="article">/);
    assert.match(html, /<meta property="article:section"/);
    assert.match(html, /<article class="kp-blog-article"[^>]*>[\s\S]*<h2\b[^>]*>[\s\S]*<\/article>/);
    assert.doesNotMatch(html, /<script[^>]+src="\/runtime\//, post.path + ' never loads Framer runtime JS');
    assert.ok(article.wordCount > 100, post.path + ' exposes BlogPosting.wordCount');
    assert.ok(article.datePublished, post.path + ' exposes BlogPosting.datePublished');
    assert.ok(article.abstract, post.path + ' exposes BlogPosting.abstract');
    assert.ok(html.includes('<nav class="kp-toc"'), post.path + ' renders Table of Contents');
    assert.ok(html.includes('class="kp-read-progress"'), post.path + ' renders CSS scroll progress bar');
    assert.ok(html.includes('class="kp-share-bar"'), post.path + ' renders team share bar');
    if (html.includes('<table')) {
      assert.ok(html.includes('class="kp-table-wrap"'), post.path + ' wraps tables for responsive scrolling');
    }
    if (html.includes('<blockquote')) {
      assert.ok(html.includes('class="kp-quote-card"'), post.path + ' upgrades quote template into copyable card');
    }
    assert.ok(hub.includes(`href="${post.path}"`));
    assert.ok(serviceHtml[post.topic].includes(`href="${post.path}"`));
    const waLinks = [...html.matchAll(/href="(https:\/\/wa\.me\/\d+\?text=[^"]+)"/g)].map(([, u]) => new URL(u));
    assert.ok(waLinks.some(u => u.searchParams.get('text')?.includes(post.label)), post.path + ' includes article title in WhatsApp CTA');
    if (post.introduction) assert.ok(html.includes(`<p>${post.introduction}</p>`));
    const expectedDate = post.updatedAt ?? post.publishedAt;
    if (expectedDate) {
      assert.equal(article.dateModified, expectedDate);
      if (post.publishedAt) {
        assert.equal(article.datePublished, post.publishedAt);
        assert.ok(html.includes(`<time datetime="${post.publishedAt}">`), post.path + ' shows the publication date');
      }
      const updateLabel = post.updatedAt && post.updatedAt !== post.publishedAt ? 'Güncelleme: ' : '';
      assert.ok(html.includes(`<time datetime="${expectedDate}">${updateLabel}`), post.path + ' shows the correct date label');
    }
    if (post.faqs?.length) {
      const faqSchema = graph.find(entity => entity['@type'] === 'FAQPage');
      assert.equal(faqSchema?.mainEntity.length, post.faqs.length);
      for (const { q, a } of post.faqs) {
        assert.ok(html.includes(`<summary>${q}</summary>`), post.path + ' renders FAQ question');
        assert.ok(html.includes(`<p>${a}</p>`), post.path + ' renders FAQ answer');
      }
    }

    for (const [, href] of html.matchAll(/href="(\/blog\/[^"#]*)/g)) {
      assert.ok(Object.hasOwn(pages, href), post.path + ' links to a known guide: ' + href);
    }
  }
});

test('Google Ads uses Consent Mode v2 (Advanced) with denied defaults until consent', async () => {
  const html = await read('index.html');
  assert.match(html, /id="kp-ads-consent"[^>]* hidden/);
  assert.match(html, /data-kp-consent-choice="deny"/);
  assert.match(html, /data-kp-consent-choice="allow"/);
  const initTag = /<script id="kp-ads-consent-init">([^<]+)<\/script>/;
  const tag = /<script id="kp-ads-tag" async src="([^"]+)"><\/script>/;
  for (const path of Object.keys(pages)) {
    const page = path === '/' ? html : await read(`${path.slice(1)}index.html`);
    const head = page.split('</head>')[0];
    const [, initCode] = head.match(initTag) ?? [];
    const [, src] = head.match(tag) ?? [];
    assert.ok(initCode?.includes("gtag('consent','default',{ad_storage:'denied'"), path + ' sets denied consent default');
    assert.ok(initCode?.includes("gtag('set','ads_data_redaction',true)"), path + ' enables ads_data_redaction');
    assert.ok(initCode?.includes("gtag('config','AW-18615744127')"), path + ' configures active Ads tag');
    assert.equal(src, 'https://www.googletagmanager.com/gtag/js?id=AW-18615744127', path);
  }

  const { runInNewContext } = await import('node:vm');
  const code = await readFile(new URL('../src/ads-consent.mjs', import.meta.url), 'utf8');
  const calls = [];
  let stored = null;
  let choose;
  const panel = { hidden: true, addEventListener: (type, listener) => { choose = listener; } };
  const window = {
    localStorage: { getItem: () => stored, setItem: (_, value) => { stored = value; } },
    gtag: (...args) => calls.push(args),
    addEventListener() {},
  };
  const document = {
    getElementById: id => id === 'kp-ads-consent' ? panel : null,
    addEventListener() {},
  };
  const pick = value => choose({ target: { closest: () => ({ dataset: { kpConsentChoice: value } }) } });

  runInNewContext(code, { document, window });
  assert.equal(panel.hidden, false);
  assert.deepEqual(calls, []);
  pick('deny');
  assert.equal(stored, 'deny');
  assert.equal(calls.at(-1)[0], 'consent');
  assert.equal(calls.at(-1)[1], 'update');
  assert.equal(calls.at(-1)[2].ad_storage, 'denied');
  pick('allow');
  assert.equal(stored, 'allow');
  assert.equal(calls.at(-1)[2].ad_storage, 'granted');
  assert.equal(calls.at(-1)[2].ad_user_data, 'granted');
  assert.equal(calls.at(-1)[2].ad_personalization, 'denied');
  pick('deny');
  assert.equal(stored, 'deny');
  assert.equal(calls.at(-1)[2].ad_storage, 'denied');
});

test('restaurant menu exposes prices and QR assets without client rendering', async () => {
  const html = await read('qr-menu/index.html');
  assert.ok(html.includes(`<link rel="canonical" href="${origin}/qr-menu/">`));
  assert.equal(html.match(/<strong>\d+ TL<\/strong>/g).length, 34);
  for (const [, src] of html.matchAll(/<img src="\/([^"]+)"/g)) {
    await access(new URL(src, build));
  }
  for (const ext of ['png', 'svg']) await access(new URL(`menu-qr.${ext}`, build));
});
