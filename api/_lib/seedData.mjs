export const ACI_GARNITUR_GROUP = {
  id: 'aci-garnitur',
  name: 'Acı & Garnitür Seçimi',
  required: false,
  minSelections: 0,
  maxSelections: 2,
  options: [
    { id: 'acili', name: 'Acılı', priceDelta: 0, isActive: true },
    { id: 'acisiz', name: 'Acısız', priceDelta: 0, isActive: true },
    { id: 'sumakli-sogan', name: 'Sumaklı Soğanlı', priceDelta: 0, isActive: true },
    { id: 'koz-biber', name: 'Ekstra Köz Biber', priceDelta: 0, isActive: true },
  ],
};

export const CIKARILACAK_MALZEMELER_GROUP = {
  id: 'cikarilacak-malzemeler',
  name: 'Çıkarılacak Malzemeler',
  required: false,
  minSelections: 0,
  maxSelections: 4,
  options: [
    { id: 'sogansiz', name: 'Soğan Olmasın', priceDelta: 0, isActive: true },
    { id: 'bibersiz', name: 'Biber Olmasın', priceDelta: 0, isActive: true },
    { id: 'maydanozsuz', name: 'Maydanoz Olmasın', priceDelta: 0, isActive: true },
    { id: 'domatessiz', name: 'Domates Olmasın', priceDelta: 0, isActive: true },
  ],
};

function defaultModifiersForCategory(categoryName) {
  if (
    categoryName === 'Kebaplar & Izgaralar' ||
    categoryName === 'Tavuk Izgaralar' ||
    categoryName === 'Dürümler'
  ) {
    return [structuredClone(ACI_GARNITUR_GROUP), structuredClone(CIKARILACAK_MALZEMELER_GROUP)];
  }
  if (categoryName === 'Salatalar') {
    return [structuredClone(CIKARILACAK_MALZEMELER_GROUP)];
  }
  return [];
}

function defaultPortionLabelForCategory(categoryName) {
  return categoryName === 'Dürümler' ? '1 Dürüm' : '1 Porsiyon';
}

export const SEED_CATEGORIES = [
  { name: 'Kebaplar & Izgaralar', slug: 'kebaplar-izgaralar', sortOrder: 1, isActive: true },
  { name: 'Tavuk Izgaralar', slug: 'tavuk-izgaralar', sortOrder: 2, isActive: true },
  { name: 'Dürümler', slug: 'durumler', sortOrder: 3, isActive: true },
  { name: 'Mezeler', slug: 'mezeler', sortOrder: 4, isActive: true },
  { name: 'Salatalar', slug: 'salatalar', sortOrder: 5, isActive: true },
  { name: 'İçecekler & Yan Ürünler', slug: 'icecekler-yan-urunler', sortOrder: 6, isActive: true },
];

const CSV_RAW_ITEMS = [
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Adana Kebap',
    basePrice: 500,
    description: 'Kırmızı biberin acılığıyla öne çıkan, şişte ızgaralanmış kıyma kebabı.',
    imageFile: 'kp-media/adana.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Urfa Kebap',
    basePrice: 500,
    description: 'Acısız kıyma kebabı, şişte ızgaralanır.',
    imageFile: 'kp-media/urfa.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Çöp Şiş',
    basePrice: 650,
    description: 'Küçük et lokmaları, ince şişlerde ızgaralanır.',
    imageFile: 'kp-media/cop-sis.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Kuzu Şiş',
    basePrice: 650,
    description: 'Kuşbaşı kuzu eti, şişte dışı kızarana dek ızgaralanır.',
    imageFile: 'kp-media/kuzu-sis.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Dana Şiş',
    basePrice: 850,
    description: 'Kuşbaşı dana eti, şişte ızgaralanır.',
    imageFile: 'kp-media/dana-sis.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Kuzu Pirzola',
    basePrice: 900,
    description: 'Kemikli kuzu pirzola, ızgarada kızartılır.',
    imageFile: 'kp-media/kuzu-pirzola.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Kaburga',
    basePrice: 900,
    description: 'Izgarada kızaran, kemikli kaburga.',
    imageFile: 'kp-media/kaburga.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Ciğer Şiş',
    basePrice: 600,
    description: 'Lokmalık ciğer parçaları, şişte ızgaralanır.',
    imageFile: 'kp-media/ciger-sis.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Patlıcanlı Kebap',
    basePrice: 600,
    description: 'Közlenen patlıcan dilimleri ve ızgara kebap aynı şişte pişer.',
    imageFile: 'kp-media/patlicanli-kebap.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Domatesli Kebap',
    basePrice: 600,
    description: 'Izgara kebap, közlenen domatesin hafif ekşi tadıyla buluşur.',
    imageFile: 'kp-media/domatesli-kebap.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Beyti Kebap',
    basePrice: 700,
    description: 'Sarımsakla lezzetlenen kıyma kebabı, şişte ızgaralanır.',
    imageFile: 'kp-media/beyti.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Beyti Sarma',
    basePrice: 800,
    description: 'Lavaşa sarılıp dilimlenen Beyti kebabı, domates sosu ve yoğurtla sunulur.',
    imageFile: 'kp-media/beyti-sarma.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Alinazik',
    basePrice: 700,
    description: 'Köz patlıcanlı yoğurdun üzerinde ızgara et.',
    imageFile: 'kp-media/alinazik.jpg',
  },
  {
    category: 'Kebaplar & Izgaralar',
    name: 'Izgara Dana Bonfile',
    basePrice: 900,
    description: 'Dana bonfile, ızgarada mühürlenerek hazırlanır.',
    imageFile: 'kp-media/steak-bonfile.jpg',
  },
  {
    category: 'Tavuk Izgaralar',
    name: 'Izgara Tavuk Kanat',
    basePrice: 400,
    description: 'Izgarada kızaran, derisi hafif çıtır tavuk kanatları.',
    imageFile: 'kp-media/kanat.jpg',
  },
  {
    category: 'Tavuk Izgaralar',
    name: 'Tavuk Şiş',
    basePrice: 400,
    description: 'Lokmalık tavuk parçaları, şişte ızgaralanır.',
    imageFile: 'kp-media/tavuk-sis.jpg',
  },
  {
    category: 'Tavuk Izgaralar',
    name: 'Tavuk Pirzola',
    basePrice: 500,
    description: 'Kemikli tavuk but pirzola, ızgarada kızartılır.',
    imageFile: 'kp-media/tavuk-pirzola.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Adana Dürüm',
    basePrice: 250,
    description: 'Acılı Adana kebabı, ince lavaşa sarılır.',
    imageFile: 'kp-media/adana-durum.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Urfa Dürüm',
    basePrice: 250,
    description: 'Acısız Urfa kebabı, ince lavaşa sarılır.',
    imageFile: 'kp-media/urfa-durum.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Çöp Şiş Dürüm',
    basePrice: 350,
    description: 'İnce şişlerde pişen küçük et lokmaları lavaşa sarılır.',
    imageFile: 'kp-media/cop-sis-durum.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Kuzu Şiş Dürüm',
    basePrice: 250,
    description: 'Izgarada pişen kuşbaşı kuzu eti, lavaşa sarılır.',
    imageFile: 'kp-media/kuzu-sis-durum.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Ciğer Dürüm',
    basePrice: 300,
    description: 'Izgaralanmış ciğer lokmaları, ince lavaşa sarılır.',
    imageFile: 'kp-media/ciger-durum.jpg',
  },
  {
    category: 'Dürümler',
    name: 'Tavuk Şiş Dürüm',
    basePrice: 200,
    description: 'Izgara tavuk lokmaları, ince lavaşa sarılır.',
    imageFile: 'kp-media/tavuk-sis-durum.jpg',
  },
  {
    category: 'Mezeler',
    name: 'Ezme',
    basePrice: 150,
    description: 'İnce kıyılmış domates ve biberle hazırlanan, yoğun kıvamlı meze.',
    imageFile: 'kp-media/ezme.jpg',
  },
  {
    category: 'Salatalar',
    name: 'Çoban Salata',
    basePrice: 150,
    description: 'Domates, salatalık, soğan ve maydanozla hazırlanan ferah salata.',
    imageFile: 'kp-media/coban.jpg',
  },
  {
    category: 'Salatalar',
    name: 'Gavurdağı Salatası',
    basePrice: 200,
    description: 'İnce doğranmış domates ve cevizle hazırlanan, nar ekşili salata.',
    imageFile: 'kp-media/gavurdagi.jpg',
  },
  {
    category: 'Mezeler',
    name: 'Babaganuş',
    basePrice: 150,
    description: 'Köz patlıcanla hazırlanan, hafif isli meze.',
    imageFile: 'kp-media/babaganus.jpg',
  },
  {
    category: 'Salatalar',
    name: 'Bostana Salatası',
    basePrice: 150,
    description: 'İncecik doğranmış sebzelerle hazırlanan, sulu Urfa usulü salata.',
    imageFile: 'kp-media/bostana.jpg',
  },
  {
    category: 'Mezeler',
    name: 'Atom',
    basePrice: 150,
    description: 'Yoğurt üzerine kızdırılmış acı kuru biberle hazırlanan meze.',
    imageFile: 'kp-media/atom.jpg',
  },
  {
    category: 'Mezeler',
    name: 'Haydari',
    basePrice: 150,
    description: 'Süzme yoğurt ve kuru nane ile hazırlanan, koyu kıvamlı meze.',
    imageFile: 'kp-media/haydari.jpg',
  },
  {
    category: 'Mezeler',
    name: 'Çiğ Köfte',
    basePrice: 150,
    description: 'Bulgur ve baharatla yoğrulan, elde şekillendirilmiş çiğ köfte.',
    imageFile: 'kp-media/cig-kofte.jpg',
  },
];

const EXTRA_SEED_ITEMS = [
  {
    category: 'İçecekler & Yan Ürünler',
    name: 'Ayran (175 ml)',
    basePrice: 60,
    description: 'Soğuk 175 ml kapalı ayran.',
    imageFile: '',
    portionLabel: '175 ml',
    modifierGroups: [],
  },
  {
    category: 'İçecekler & Yan Ürünler',
    name: 'Coca Cola (33 cl)',
    basePrice: 80,
    description: '33 cl kutu Coca Cola.',
    imageFile: '',
    portionLabel: '33 cl',
    modifierGroups: [],
  },
  {
    category: 'İçecekler & Yan Ürünler',
    name: 'Fanta (33 cl)',
    basePrice: 75,
    description: '33 cl kutu Fanta.',
    imageFile: '',
    portionLabel: '33 cl',
    modifierGroups: [],
  },
  {
    category: 'İçecekler & Yan Ürünler',
    name: 'Meyhane Pilavı',
    basePrice: 150,
    description: 'Sebzeli ve tereyağlı geleneksel bulgur meyhane pilavı.',
    imageFile: '',
    portionLabel: '1 Porsiyon',
    modifierGroups: [],
  },
];

export const SEED_PRODUCTS = [
  ...CSV_RAW_ITEMS.map((item) => ({
    ...item,
    portionLabel: defaultPortionLabelForCategory(item.category),
    modifierGroups: defaultModifiersForCategory(item.category),
  })),
  ...EXTRA_SEED_ITEMS,
];

// 10 Aralık 2026 Trendyol Go canlı ürün ekranı fiyatları (28 aktif ürün)
export const TRENDYOL_LIVE_OVERRIDES = {
  'Adana Dürüm': 450,
  'Tavuk Şiş Dürüm': 350,
  'Ciğer Dürüm': 400,
  'Kuzu Şiş Dürüm': 450,
  'Çöp Şiş Dürüm': 500,
  'Adana Kebap': 575,
  'Tavuk Şiş': 540,
  'Tavuk Pirzola': 600,
  'Izgara Tavuk Kanat': 520,
  'Çöp Şiş': 747.5,
  'Ciğer Şiş': 830,
  'Patlıcanlı Kebap': 820,
  'Domatesli Kebap': 780,
  'Meyhane Pilavı': 180,
  'Kuzu Şiş': 850,
  'Kuzu Pirzola': 1100,
  'Dana Şiş': 1020,
  'Izgara Dana Bonfile': 1180,
  'Kaburga': 1035,
  'Beyti Kebap': 940,
  'Beyti Sarma': 980,
  'Alinazik': 920,
  'Çoban Salata': 180,
  'Gavurdağı Salatası': 250,
  'Ezme': 180,
  'Ayran (175 ml)': 70,
  'Coca Cola (33 cl)': 95,
  'Fanta (33 cl)': 85,
};

// Trendyol Go Store 492214 ürün ID eşleştirmeleri (12 Aralık 2026 canlı API doğrulaması)
export const TRENDYOL_REMOTE_IDS = {
  'Adana Kebap': '23120707',
  'Urfa Kebap': '23120754',
  'Çöp Şiş': '23120913',
  'Kuzu Şiş': '23143010',
  'Dana Şiş': '23143013',
  'Kuzu Pirzola': '23120933',
  'Kaburga': '23144680',
  'Ciğer Şiş': '23120931',
  'Patlıcanlı Kebap': '23120937',
  'Domatesli Kebap': '23120961',
  'Beyti Kebap': '23120972',
  'Beyti Sarma': '23120950',
  'Alinazik': '23120964',
  'Izgara Dana Bonfile': '23120985',
  'Izgara Tavuk Kanat': '23120981',
  'Tavuk Şiş': '23120977',
  'Tavuk Pirzola': '23121000',
  'Adana Dürüm': '23120998',
  'Urfa Dürüm': '23120996',
  'Çöp Şiş Dürüm': '23144739',
  'Kuzu Şiş Dürüm': '23121003',
  'Ciğer Dürüm': '23121013',
  'Tavuk Şiş Dürüm': '23121026',
  'Ezme': '23121031',
  'Çoban Salata': '23121030',
  'Gavurdağı Salatası': '23121035',
  'Babaganuş': '23121020',
  'Bostana Salatası': '23121038',
  'Atom': '23121021',
  'Haydari': '23121018',
  'Çiğ Köfte': '23121039',
  'Ayran (175 ml)': '22346269',
  'Coca Cola (33 cl)': '22346283',
  'Fanta (33 cl)': '22346313',
  'Meyhane Pilavı': '22662182',
};

export const DEFAULT_PLATFORMS = [
  {
    platform: 'yemeksepeti',
    displayName: 'Yemeksepeti',
    enabled: true,
    mode: 'sandbox',
    pricingRuleType: 'markup_percent',
    markupPercent: 15,
    roundingMode: 'none',
    config: {
      environment: 'stg',
      baseUrl: 'https://integration-middleware.stg.restaurant-partners.com',
      globalEntityId: 'YS_TR',
      chainCode: 'KASIKPAYI',
      posVendorId: 'KP-BEYOGLU-01',
      platformVendorId: 'hnty',
      username: '',
      password: '',
      callbackUrl: 'https://www.kasikpayi.com/api/webhooks/yemeksepeti/catalog-callback',
      publicImageBaseUrl: 'https://www.kasikpayi.com/kp-media',
    },
  },
  {
    platform: 'trendyol_go',
    displayName: 'Trendyol Go',
    enabled: true,
    mode: 'sandbox',
    pricingRuleType: 'markup_percent',
    markupPercent: 18,
    roundingMode: 'nearest_5',
    config: {
      environment: 'prod',
      supplierId: '6752449',
      storeId: '492214',
      apiKey: '',
      apiSecret: '',
      agentName: 'SelfIntegration',
      executorUser: 'info@kasikpayi.com',
    },
  },
  {
    platform: 'migros_yemek',
    displayName: 'Migros Yemek',
    enabled: true,
    mode: 'sandbox',
    pricingRuleType: 'markup_percent',
    markupPercent: 15,
    roundingMode: 'nearest_5',
    config: {
      environment: 'test',
      storeId: '23000000233601',
      storeGroupId: '87269',
      menuId: '119612',
      apiKey: '',
      secretKey: '',
      aesAlgorithm: 'aes-256-cbc',
      ivMode: 'zero',
    },
  },
];
