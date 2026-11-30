# Kaşık Payı

Türkçe ana sayfa, dört catering hizmet sayfası, etkileşimli 2026 fiyat hesaplayıcısı, menü ve fiyat karşılaştırma sayfası, işletme tanıtımı ve 55 yazılı catering rehberi (64 canonical sayfa). Ana sayfa mevcut Framer animasyonlarını kullanır. Menü, teslimat, hizmet, iletişim içeriği, `/llms.txt`, `/llms-full.txt`, `/feed.xml` (RSS), `/manifest.webmanifest` ve yapılandırılmış veriler ilk HTML yanıtında ve statik derlemede bulunur.

```sh
npm install
npm run dev -- --port 4188
npm run build
npm run test:sites
npm run test:seo
npm run ping:indexnow
```

Derleme çıktısı `dist/client` altında bulunur. Canonical adresler, sosyal paylaşım etiketleri, JSON-LD ve site haritası `src/seo.mjs` içindeki sayfa bilgilerinden üretilir. Ana sayfada paylaşılan HTML parçaları `src/` altında, örnek menü ve fiyatlar `public/runtime/kasik-payi-menu.mjs` dosyasındadır.

## Hedef aramalar

| Sayfa | Arama ve kullanıcı ihtiyacı |
| --- | --- |
| `/` | Kaşık Payı, Kaşıkpayı Catering, İstanbul catering ve günlük menü |
| `/catering-fiyat-hesaplama/` | 2026 catering fiyat hesaplama, ofis yemeği maliyeti, yemek kartı 300 TL farkı, davet porsiyon hesabı |
| `/kurumsal-catering/` | İstanbul kurumsal catering, şirket yemeği, aylık fatura, 2026 tam vergi istisnası |
| `/taksim-beyoglu-catering/` | Taksim catering, Beyoğlu catering, Karaköy ve Şişhane toplu yemek teslimatı |
| `/ofis-yemegi/` | Taksim ofis yemeği, Beyoğlu günlük öğle yemeği, düzenli ofis yemeği |
| `/etkinlik-catering/` | Beyoğlu toplantı catering, Taksim doğum günü, nişan ve özel davet yemeği |
| `/menu/` | Catering menüleri, kişi başı örnek fiyatlar ve menüye özel teklif |
| `/hakkimizda/` | Kaşık Payı’nın hazırlık mutfağı, iletişim bilgileri ve rehberlerin yayıncısı |
| `/blog/` | Canlı arama ve konu filtreli 55 ofis, toplantı, davet ve teslimat rehberi |

## Canlıya aktarma ve ölçüm

Bu Vite uygulamasını yayınlamak için `dist/client` içeriğini kullanın. Canonical yayın adresi `src/seo.mjs` dosyasında tanımlanır. Rehberlerin başlık ve görsel bilgileri `src/blog.mjs` içinde, tam yazıları `blog/<yazı-adresi>/index.html` dosyalarındadır.

Herkese açık bir test ortamı için `KASIKPAYI_NOINDEX=1 npm run build` bütün HTML sayfalarını ve ana sayfanın çalıştırma verisini `noindex, follow` ile hazırlar. Vercel önizleme derlemeleri de `noindex, follow` kullanır. Canlı yayın için normal `npm run build` kullanılır. Canlı Vercel alan adı `https://www.kasikpayi.com` ve `vercel.json` eski HTML ve site haritası adreslerini kalıcı olarak yönlendirir. Derlemeyle üretilen `dist/client/_redirects`, Cloudflare’ın statik varlık katmanında alt sayfaların eğik çizgisiz ve `index.html` adreslerini kalıcı olarak canonical URL’lerine yönlendirir.

Sorgu araştırması, rehber haritası, Google ve OpenAI kaynakları, yayın sonrası kontroller ve performans ölçümü [SEO ve GEO araştırmasında](SEO-GEO-PLAYBOOK.md) yer alıyor.
