export const menus = [
  { price: 420, dishes: ['Mercimek Çorbası', 'Izgara Tavuk', 'Buhara Bulgur Pilavı', 'Antep Ezme'] },
  { price: 380, dishes: ['Mercimek Çorbası', 'Tavuk Pirzola', 'Şehriyeli Pirinç Pilavı', 'Antep Ezme'] },
  { price: 420, dishes: ['Mercimek Çorbası', 'Kıymalı Barut Tava', 'Buhara Bulgur Pilavı', 'Antep Ezme'] },
  { price: 380, dishes: ['Izgara Tavuk', 'Şehriyeli Pirinç Pilavı', 'Antep Ezme', 'İrmik Helvası'] },
];

export const standardMenuPrice = menus[1].price;
export const meatMenuPrice = menus[2].price;
export const mixedMenuPrice = Math.round(standardMenuPrice * 0.7 + meatMenuPrice * 0.3);
const prices = menus.map(({ price }) => price);
const low = Math.min(...prices);
const high = Math.max(...prices);
export const menuPriceRange = low === high ? String(low) : `${low}–${high}`;

export const menuMarkup = `<h2 id="gunluk-menu-baslik">GÜNLÜK MENÜ</h2>
<p class="kp-menu-intro">Örnek menüler ve kişi başı fiyatlar. Sipariş günündeki seçenekleri ve fiyatı teklif sırasında teyit edebilirsiniz.</p>
<div class="kp-menu-grid">${menus.map(({ price, dishes }, index) => `
  <article class="kp-menu-card">
    <div class="kp-menu-art" aria-hidden="true"><span><img src="/media/kasik-payi-menu-photos.webp" srcset="/media/kasik-payi-menu-photos-640.webp 640w, /media/kasik-payi-menu-photos-960.webp 960w, /media/kasik-payi-menu-photos.webp 1254w" sizes="(max-width: 620px) calc(100vw - 40px - clamp(14px, 6vw, 88px)), 532px" alt="" width="1254" height="1254" loading="lazy" decoding="async"></span></div>
    <header><h3>Menü ${index + 1}</h3><span>${price} TL</span></header>
    <ul>${dishes.map(dish => `<li>${dish}</li>`).join('')}</ul>
  </article>`).join('')}
</div>`;
