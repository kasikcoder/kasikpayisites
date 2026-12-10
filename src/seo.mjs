import { blogPath, blogOverview, blogPosts, blogTopics, recentBlogPosts } from './blog.mjs';
import { menuPriceRange, menus } from '../public/runtime/kasik-payi-menu.mjs';

export const origin = 'https://www.kasikpayi.com';
export const brand = 'Kaşık Payı';
export const instagram = 'https://www.instagram.com/kasikpayicatering/';
export const phone = '+905355053500';
export const whatsapp = 'https://wa.me/905355053500';
export const menuPath = '/menu/';
export const aboutPath = '/hakkimizda/';
export const corporatePath = '/kurumsal-catering/';
export const calculatorPath = '/catering-fiyat-hesaplama/';

const image = (file, width, height, alt) => ({
  url: origin + '/media/' + file,
  width,
  height,
  alt,
});

const siteUpdatedAt = '2026-12-08';

const servicePages = {
  '/': {
    label: 'Ana sayfa',
    title: 'İstanbul Catering ve Sıcak Yemek | Kaşık Payı',
    description: 'Beyoğlu mutfağımızdan İstanbul’a 3–50 kişilik sıcak ofis, toplantı ve davet yemeği. Örnek menüleri inceleyin, adresinize teklif alın.',
    image: image('kasik-payi-hero.webp', 1100, 733, 'Kaşık Payı mutfağında sıcak yemek hazırlanıyor'),
    updatedAt: '2026-12-08',
  },
  '/taksim-beyoglu-catering/': {
    label: 'Taksim ve Beyoğlu’nda catering',
    title: 'Beyoğlu, Taksim ve Karaköy Catering | Kaşık Payı',
    description: 'Taksim, Talimhane, Şişhane, Karaköy, Galata ve Cihangir’de 3–50 kişilik yemek teslimatını planlayın. Açık adresinize göre uygunluk ve saat için teklif alın.',
    image: image('kp-hikaye-sofra-1024.webp', 1024, 1024, 'Izgara tavuk, pilav, çorba ve mezelerden oluşan Kaşık Payı sofrası'),
    serviceType: 'Taksim ve Beyoğlu’nda catering ve toplu yemek teslimatı',
    updatedAt: '2026-12-08',
  },
  '/ofis-yemegi/': {
    label: 'Ofis yemeği',
    title: 'Günlük Ofis Yemeği, İstanbul | Kaşık Payı',
    description: 'Beyoğlu mutfağından İstanbul ofislerine 3–50 kişilik sıcak öğle yemeği. Tek günlük deneme, seçili iş günlerinde düzenli teslimat ve aylık fatura seçeneği.',
    image: image('kp-rehber-menu.webp', 760, 760, 'Kaşık Payı ofis menüsünden ızgara tavuk ve bulgur pilavı'),
    serviceType: 'Günlük ve düzenli ofis yemeği teslimatı',
    updatedAt: '2026-12-08',
  },
  [corporatePath]: {
    label: 'Kurumsal catering',
    title: 'İstanbul Kurumsal Catering (3–50 Kişi) | Kaşık Payı',
    description: `İstanbul’da 3–50 kişilik şirketler için kurumsal catering: ${menuPriceRange} TL 4 kap sıcak menüler, tek günlük deneme, adrese teslimat ve aylık fatura.`,
    image: image('kp-neden-mutfak-1024.webp', 1024, 1024, 'Kaşık Payı mutfağında kurumsal ofis yemeği ve ızgara tavuk hazırlanıyor'),
    serviceType: 'Kurumsal catering ve şirket yemeği hizmeti',
    updatedAt: '2026-12-08',
  },
  '/etkinlik-catering/': {
    label: 'Toplantı ve davet catering’i',
    title: 'İstanbul Toplantı ve Davet Catering | Kaşık Payı',
    description: 'Taksim, Beyoğlu ve İstanbul’da 3–50 kişilik toplantı, söz, nişan, doğum günü ve özel davet catering’i. Sıcak yemek ve ikram menüleri için teklif alın.',
    image: image('kp-rehber-davet.webp', 760, 760, 'Kaşık Payı etkinlik sofrasında ızgara tavuk, bulgur pilavı ve mezeler'),
    serviceType: 'Toplantı, doğum günü ve özel davet catering’i',
    updatedAt: '2026-12-08',
  },
  [menuPath]: {
    label: 'Catering menüleri',
    title: `Catering Menü ve 2026 Fiyatları (${menuPriceRange} TL) | Kaşık Payı`,
    description: `Kişi başı ${menuPriceRange} TL örnek catering menülerini karşılaştırın: mercimek çorbası, ızgara tavuk, tavuk pirzola ve kıymalı barut tava. 3–50 kişilik teklif.`,
    image: image('kp-rehber-menu.webp', 760, 760, 'Izgara tavuk ve bulgur pilavından oluşan Kaşık Payı menüsü'),
    type: 'menu',
    updatedAt: '2026-12-08',
  },
  [calculatorPath]: {
    label: 'Catering fiyat hesaplama',
    title: '2026 Catering ve Ofis Yemeği Fiyat Hesaplama | Kaşık Payı',
    description: `3–50 kişilik ofis, toplantı ve davet bütçesini hesaplayın. ${menuPriceRange} TL örnek menüleri KDV dahil görün ve yemek kartı bütçesiyle karşılaştırın.`,
    image: image('kp-rehber-menu.webp', 760, 760, 'Kaşık Payı 4 kap örnek ofis yemeği menüsü'),
    type: 'tool',
    updatedAt: '2026-12-08',
  },
  [aboutPath]: {
    label: 'Kaşık Payı hakkında',
    title: 'Kaşık Payı Hakkında | Beyoğlu Catering Mutfağı ve İletişim',
    description: 'Kaşık Payı’nın Beyoğlu hazırlık mutfağı, 3–50 kişilik sıcak ofis ve davet yemeği yaklaşımı, faturalı hizmet ilkeleri ve WhatsApp iletişim bilgileri.',
    image: image('kp-hikaye-sofra-1024.webp', 1024, 1024, 'Izgara tavuk, pilav, çorba ve mezelerden oluşan Kaşık Payı sofrası'),
    type: 'about',
    updatedAt: siteUpdatedAt,
  },
};

const blogPage = (entry, type) => ({
  ...entry,
  type,
  title: (entry.title ?? entry.label) + ' | ' + brand,
  image: image(entry.photo.file, entry.photo.width, entry.photo.height, entry.photo.alt),
});

export const pages = {
  ...servicePages,
  [blogPath]: blogPage(blogOverview, 'collection'),
  ...Object.fromEntries(blogPosts.map(post => [post.path, blogPage(post, 'article')])),
};

const websiteId = origin + '/#website';
const businessId = origin + '/#isletme';
const commercialServices = ['/ofis-yemegi/', corporatePath, '/etkinlik-catering/'];
const serviceAreas = [
  { '@type': 'Place', name: 'Taksim', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Şişhane', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Karaköy', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Galata', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Cihangir', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Gümüşsuyu', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Kabataş', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'Place', name: 'Talimhane', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beyoğlu' } },
  { '@type': 'AdministrativeArea', name: 'Beyoğlu', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'AdministrativeArea', name: 'Şişli', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'Place', name: 'Nişantaşı', containedInPlace: { '@type': 'AdministrativeArea', name: 'Şişli' } },
  { '@type': 'AdministrativeArea', name: 'Beşiktaş', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'Place', name: 'Levent', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beşiktaş' } },
  { '@type': 'Place', name: 'Etiler', containedInPlace: { '@type': 'AdministrativeArea', name: 'Beşiktaş' } },
  { '@type': 'Place', name: 'Maslak', containedInPlace: { '@type': 'AdministrativeArea', name: 'Sarıyer' } },
  { '@type': 'AdministrativeArea', name: 'Kağıthane', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'Place', name: 'Mecidiyeköy', containedInPlace: { '@type': 'AdministrativeArea', name: 'Şişli' } },
  { '@type': 'Place', name: 'Fulya', containedInPlace: { '@type': 'AdministrativeArea', name: 'Şişli' } },
  { '@type': 'AdministrativeArea', name: 'Fatih', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'AdministrativeArea', name: 'Kadıköy', containedInPlace: { '@type': 'City', name: 'İstanbul' } },
  { '@type': 'City', name: 'İstanbul' },
  {
    '@type': 'GeoCircle',
    geoMidpoint: { '@type': 'GeoCoordinates', latitude: 41.036451, longitude: 28.983029 },
    geoRadius: 15000,
  },
];

export function structuredData(path, page, extra = {}) {
  const url = origin + path;
  const serviceId = url + '#hizmet';
  const breadcrumbId = url + '#sayfa-yolu';
  const home = path === '/';
  const article = page.type === 'article';
  const collection = page.type === 'collection';
  const menu = page.type === 'menu';
  const about = page.type === 'about';
  const tool = page.type === 'tool';
  const menuId = origin + menuPath + '#ornek-menuler';
  const toolId = origin + calculatorPath + '#hesaplayici';
  const webpageId = url + '#webpage';
  const articleId = url + '#makale';
  const imageId = url + '#gorsel';
  const prices = menus.map(item => item.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceRange = `${menuPriceRange} TL`;
  const faqs = extra.faqs?.length ? extra.faqs : page.faqs;
  const topicObj = article ? blogTopics.find(topic => topic.id === page.topic) : null;
  const modifiedDate = page.updatedAt ?? page.publishedAt ?? siteUpdatedAt;
  const readMinutes = extra.wordCount ? Math.max(2, Math.round(extra.wordCount / 190)) : 0;
  const breadcrumbs = [
    { name: 'Ana sayfa', item: origin + '/' },
    ...(article ? [{ name: blogOverview.label, item: origin + blogPath }] : []),
    { name: page.label, item: url },
  ];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'FoodEstablishment',
        '@id': businessId,
        additionalType: 'https://www.wikidata.org/wiki/Q41958',
        name: brand,
        alternateName: 'Kaşıkpayı Catering',
        slogan: 'Her gün taze, ev yemeği tadında ofis ve davet yemekleri',
        url: origin + '/',
        telephone: phone,
        logo: origin + '/media/kasik-payi-wordmark.webp',
        image: [pages['/'].image.url, origin + '/media/kp-hikaye-sofra.webp'],
        description: 'Beyoğlu mutfağından İstanbul’a 3–50 kişilik ofis yemekleri, kurumsal catering, toplantı ve davet menüleri hazırlayan catering işletmesi.',
        servesCuisine: ['Türk mutfağı', 'Ev yemekleri'],
        priceRange,
        currenciesAccepted: 'TRY',
        paymentAccepted: 'Nakit, Kredi Kartı, Havale/EFT, Kurumsal Aylık Fatura',
        knowsAbout: [
          'Ofis yemeği',
          'Kurumsal catering',
          'Şirket yemeği aboneliği',
          'Toplu yemek fiyatları 2026',
          'Butik catering',
          'Taşıma yemek hizmeti',
          'Personel yemeği',
          'Kutu yemek (box menü)',
          'Ajans ve startup ofis yemeği',
          'Catering fiyat hesaplama',
          'Toplu ev yemeği siparişi',
          '4 çeşit tabldot yemek',
          'Toplantı catering',
          'Evde davet yemeği',
          'Beyoğlu catering',
          'Taksim toplu yemek',
          'Şişhane ofis yemeği',
          '2026 yemek bedeli istisnası',
          'Catering gıda güvenliği',
          'Türk mutfağı',
        ],
        hasMenu: origin + menuPath,
        hasMap: 'https://www.google.com/maps/search/?api=1&query=41.036451,28.983029',
        geo: {
          '@type': 'GeoCoordinates',
          latitude: 41.036451,
          longitude: 28.983029,
        },
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Kaşık Payı yemek hizmetleri',
          itemListElement: commercialServices.map(servicePath => ({
            '@type': 'Offer',
            itemOffered: { '@id': origin + servicePath + '#hizmet' },
          })),
        },
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Şehit Muhtar Mah. Zambak Sk. No: 8',
          addressLocality: 'Beyoğlu',
          addressRegion: 'İstanbul',
          postalCode: '34435',
          addressCountry: 'TR',
        },
        areaServed: serviceAreas,
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: phone,
          contactType: 'sales',
          availableLanguage: 'tr',
          url: whatsapp,
        },
        potentialAction: {
          '@type': 'OrderAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: whatsapp,
            actionPlatform: [
              'https://schema.org/DesktopWebPlatform',
              'https://schema.org/MobileWebPlatform',
            ],
          },
          deliveryMethod: 'https://purl.org/goodrelations/v1#DeliveryModeOwnFleet',
        },
        sameAs: [instagram],
      },
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: origin + '/',
        name: brand,
        alternateName: 'Kaşıkpayı Catering',
        description: servicePages['/'].description,
        publisher: { '@id': businessId },
        inLanguage: 'tr',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${origin}${blogPath}?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': collection ? 'CollectionPage' : about ? 'AboutPage' : 'WebPage',
        '@id': webpageId,
        url,
        name: page.title,
        description: page.description,
        dateModified: modifiedDate,
        isPartOf: { '@id': websiteId },
        inLanguage: 'tr',
        primaryImageOfPage: {
          '@type': 'ImageObject',
          '@id': imageId,
          contentUrl: page.image.url,
          width: page.image.width,
          height: page.image.height,
          caption: page.image.alt,
        },
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: home
            ? ['h1', '#teslimat-bolgeleri p', '#sik-sorulan-sorular summary', '#sik-sorulan-sorular p']
            : article
              ? ['h1', '.kp-blog-heading p']
              : ['h1', '.kp-service-hero p', '.kp-tldr'],
        },
        mainEntity: {
          '@id': home || about
            ? businessId
            : article
              ? articleId
              : collection
                ? url + '#rehberler'
                : menu
                  ? menuId
                  : tool
                    ? toolId
                    : serviceId,
        },
        ...(!home && { breadcrumb: { '@id': breadcrumbId } }),
      },
      ...[...new Set([...commercialServices, ...(page.serviceType ? [path] : [])])].map(servicePath => {
        const service = pages[servicePath];
        const serviceUrl = origin + servicePath;
        return {
          '@type': 'Service',
          '@id': serviceUrl + '#hizmet',
          name: service.label,
          serviceType: service.serviceType,
          category: 'Catering ve Toplu Yemek Hizmeti',
          description: service.description,
          url: serviceUrl,
          provider: { '@id': businessId },
          areaServed: serviceAreas,
          offers: {
            '@type': 'AggregateOffer',
            lowPrice: minPrice,
            highPrice: maxPrice,
            offerCount: menus.length,
            priceCurrency: 'TRY',
            url: origin + menuPath,
          },
        };
      }),
      ...(tool ? [{
        '@type': 'WebApplication',
        '@id': toolId,
        name: 'Kaşık Payı 2026 Catering ve Ofis Yemeği Fiyat Hesaplayıcı',
        url,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        inLanguage: 'tr',
        isAccessibleForFree: true,
        description: page.description,
        provider: { '@id': businessId },
        offers: {
          '@type': 'Offer',
          price: 0,
          priceCurrency: 'TRY',
        },
      }] : []),
      ...(article ? [{
        '@type': 'BlogPosting',
        '@id': articleId,
        url,
        headline: page.label,
        articleSection: topicObj.title,
        about: { '@id': origin + topicObj.service + '#hizmet' },
        description: page.description,
        ...(page.introduction && { abstract: page.introduction }),
        inLanguage: 'tr',
        isAccessibleForFree: true,
        ...(page.publishedAt && { datePublished: page.publishedAt }),
        ...((page.updatedAt ?? page.publishedAt) && { dateModified: page.updatedAt ?? page.publishedAt }),
        ...(page.keywords?.length && { keywords: page.keywords.join(', ') }),
        ...(extra.wordCount && { wordCount: extra.wordCount }),
        ...(readMinutes && { timeRequired: `PT${readMinutes}M` }),
        mainEntityOfPage: { '@id': webpageId },
        author: { '@type': 'FoodEstablishment', '@id': businessId, name: brand, url: origin + aboutPath },
        publisher: { '@id': businessId },
        image: { '@id': imageId },
      }] : []),
      ...(faqs?.length ? [{
        '@type': 'FAQPage',
        '@id': url + '#sss',
        url,
        inLanguage: 'tr',
        mainEntity: faqs.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      }] : []),
      ...(menu ? [{
        '@type': 'Menu',
        '@id': menuId,
        url,
        name: 'Kaşık Payı örnek catering menüleri',
        description: page.description,
        inLanguage: 'tr',
        hasMenuSection: menus.map(({ price, dishes }, index) => ({
          '@type': 'MenuSection',
          name: 'Menü ' + (index + 1),
          description: `4 kap sıcak ofis ve davet menüsü (${dishes.join(', ')}) — kişi başı ${price} TL örnek fiyat`,
          offers: {
            '@type': 'Offer',
            price,
            priceCurrency: 'TRY',
          },
          hasMenuItem: dishes.map(name => ({ '@type': 'MenuItem', name })),
        })),
      }] : []),
      ...(collection ? [{
        '@type': 'ItemList',
        '@id': url + '#rehberler',
        itemListElement: blogTopics.flatMap(topic => recentBlogPosts.filter(post => post.topic === topic.id)).map((post, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: post.label,
          url: origin + post.path,
        })),
      }] : []),
      ...(!home ? [
        {
          '@type': 'BreadcrumbList',
          '@id': breadcrumbId,
          itemListElement: breadcrumbs.map((crumb, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            ...crumb,
          })),
        },
      ] : []),
    ],
  };
}
