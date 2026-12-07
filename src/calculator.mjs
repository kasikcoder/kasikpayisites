import { standardMenuPrice, mixedMenuPrice, meatMenuPrice } from '../public/runtime/kasik-payi-menu.mjs';

const form = document.querySelector('[data-kp-calculator]');

if (form) {
  const fmt = new Intl.NumberFormat('tr-TR');
  const peopleRange = form.querySelector('#kp-people-range');
  const peopleNum = form.querySelector('#kp-people-num');
  const daysRange = form.querySelector('#kp-days-range');
  const daysNum = form.querySelector('#kp-days-num');
  const districtSelect = form.querySelector('#kp-district');
  const compareCheck = form.querySelector('#kp-compare-card');
  const cardRow = form.querySelector('#kp-card-row');
  const cardDailyInput = form.querySelector('#kp-card-daily');

  const outBadge = document.getElementById('kp-out-badge');
  const outTotalLabel = document.getElementById('kp-out-total-label');
  const outNet = document.getElementById('kp-out-net');
  const outVat = document.getElementById('kp-out-vat');
  const outGross = document.getElementById('kp-out-gross');
  const outSubLabel = document.getElementById('kp-out-sub-label');
  const outSub = document.getElementById('kp-out-sub');
  const taxBox = document.getElementById('kp-tax-box');
  const outTax = document.getElementById('kp-out-tax');
  const outDelivery = document.getElementById('kp-out-delivery');
  const waBtn = document.getElementById('kp-calc-wa');
  const shareBtn = document.getElementById('kp-calc-share');
  const summaryEl = document.getElementById('kp-calc-summary-text');

  const menuLabels = {
    [standardMenuPrice]: `Tavuk ağırlıklı 4 kap (${standardMenuPrice} TL)`,
    [mixedMenuPrice]: `Karma haftalık dağılım (%70 tavuk, %30 et — ${mixedMenuPrice} TL)`,
    [meatMenuPrice]: `Etli 4 kap (${meatMenuPrice} TL)`,
  };

  const clamp = (val, min, max, fallback) => {
    const n = Number.parseInt(String(val).replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  function syncSlider(slider, value) {
    slider.value = String(value);
    slider.style.setProperty('--attr-min', slider.min || '0');
    slider.style.setProperty('--attr-max', slider.max || '100');
    slider.style.setProperty('--control-value', String(value));
  }

  let trackTimer;
  function trackCalc(mode, people, days) {
    clearTimeout(trackTimer);
    trackTimer = setTimeout(() => {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'calculator_calculate', {
          service_mode: mode,
          people_count: people,
          monthly_days: days,
        });
      }
    }, 800);
  }

  function update(shouldTrack = false) {
    const mode = form.querySelector('input[name="mode"]:checked')?.value || 'ofis';
    const people = clamp(peopleRange.value, 3, 50, 10);
    const days = mode === 'ofis' ? clamp(daysRange.value, 1, 26, 22) : 1;
    const reservePct = mode === 'davet' ? clamp(form.querySelector('input[name="reserve"]:checked')?.value, 0, 10, 5) : 0;
    const selectedPlan = form.querySelector('input[name="menuPlan"]:checked');
    const unitPrice = Number(selectedPlan?.value ?? standardMenuPrice);
    const district = districtSelect.value;
    const compareCard = Boolean(compareCheck?.checked);
    const cardDailyGross = clamp(cardDailyInput?.value, 150, 1500, 350);

    syncSlider(peopleRange, people);
    peopleRange.setAttribute('aria-valuetext', `${people} kişi`);
    if (document.activeElement !== peopleNum) peopleNum.value = String(people);

    syncSlider(daysRange, days);
    daysRange.setAttribute('aria-valuetext', `${days} iş günü`);
    if (document.activeElement !== daysNum && mode === 'ofis') daysNum.value = String(days);

    form.querySelectorAll('[data-mode-only]').forEach((el) => {
      el.hidden = el.getAttribute('data-mode-only') !== mode;
    });
    if (cardRow) cardRow.hidden = !compareCard;

    form.querySelectorAll('.kp-preset').forEach((btn) => {
      const target = btn.getAttribute('data-target');
      const val = Number(btn.getAttribute('data-val'));
      const active = target === 'people' ? val === people : val === days;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const reservePortions = mode === 'davet' && reservePct > 0
      ? Math.max(1, Math.round((people * reservePct) / 100))
      : 0;
    const dailyPortions = people + reservePortions;
    const totalPortions = dailyPortions * days;
    const netTotal = totalPortions * unitPrice;
    const vatTotal = Math.round(netTotal * 0.10);
    const grossTotal = netTotal + vatTotal;
    const dailyNet = dailyPortions * unitPrice;

    const modeTitle = mode === 'ofis'
      ? 'Düzenli ofis yemeği'
      : mode === 'toplanti'
        ? 'Tek günlük ofis / toplantı'
        : 'Evde / özel davet';

    outBadge.textContent = mode === 'ofis'
      ? `${modeTitle} · ${people} kişi · ${days} iş günü`
      : mode === 'davet' && reservePortions > 0
        ? `${modeTitle} · ${people} davetli + ${reservePortions} yedek (${dailyPortions} porsiyon)`
        : `${modeTitle} · ${people} kişi · Tek gün`;

    outTotalLabel.textContent = mode === 'ofis'
      ? 'Aylık yemek bedeli (KDV hariç)'
      : 'Yemek bedeli (KDV hariç)';
    outNet.textContent = `${fmt.format(netTotal)} TL`;
    outVat.textContent = `${fmt.format(vatTotal)} TL`;
    outGross.textContent = `${fmt.format(grossTotal)} TL`;

    if (mode === 'ofis') {
      outSubLabel.textContent = 'Günlük yemek tutarı (KDV hariç)';
      outSub.textContent = `${fmt.format(dailyNet)} TL (${fmt.format(totalPortions)} porsiyon/ay)`;
    } else if (mode === 'davet') {
      outSubLabel.textContent = 'Önerilen porsiyon & teslimat';
      outSub.textContent = `${dailyPortions} porsiyon · Servisten 25–30 dk önce`;
    } else {
      outSubLabel.textContent = 'Kişi başı (KDV dahil)';
      outSub.textContent = `${fmt.format(Math.round(unitPrice * 1.10))} TL · Servisten 20 dk önce`;
    }

    if (mode === 'ofis' && compareCard) {
      taxBox.hidden = false;
      const cardMonthlyGross = people * days * cardDailyGross;
      const dailyLimitGross = 330; // 300 TL KDV hariç + %10 KDV
      const excessPerDay = Math.max(0, cardDailyGross - dailyLimitGross);
      const excessMonthly = excessPerDay * people * days;
      const diff = cardMonthlyGross - grossTotal;
      const diffSentence = diff > 0
        ? `Kaşık Payı ile bu örnek menü aylık yaklaşık ${fmt.format(diff)} TL daha düşük bütçelidir.`
        : diff < 0
          ? `Seçili menünün KDV dahil aylık tutarı yemek kartı örneğinden ${fmt.format(Math.abs(diff))} TL daha yüksektir.`
          : 'Aylık KDV dahil tutar yemek kartıyla aynı seviyededir.';
      const excessSentence = excessMonthly > 0
        ? ` Günlük 330 TL (KDV dahil) istisna sınırını aşan aylık ${fmt.format(excessMonthly)} TL vergi/SGK matrahına girer.`
        : ' Günlük 330 TL (KDV dahil) istisna sınırının içindedir.';
      outTax.textContent = `Günlük ${fmt.format(cardDailyGross)} TL yemek kartında aylık toplam ${fmt.format(cardMonthlyGross)} TL olur.${excessSentence} ${diffSentence} İşyerinde cateringde GVK md. 23/8 uyarınca tutar sınırı olmadan tam istisna uygulanır (mali müşavirinizle teyit ediniz).`;
    } else if (mode === 'davet' && people < 8) {
      taxBox.hidden = false;
      outTax.textContent = 'Not: Kaşık Payı’nın üç servisli özel davet paketi en az 8 kişiliktir. 3–7 kişilik ev buluşmaları için 4 kap sıcak menü paketleriyle sipariş verebilirsiniz.';
    } else {
      taxBox.hidden = true;
    }

    outDelivery.textContent = district.includes('Birincil')
      ? `${district.split(' (')[0]} birincil hızlı teslimat bölgemizdir. Kesin menü, teslimat aralığı ve varsa ulaşım bedeli teklifte teyit edilir.`
      : `${district} için açık adres ve yemek saatine göre teslimat uygunluğu ve varsa ulaşım bedeli teklifte yazılı netleştirilir.`;

    const menuLabel = menuLabels[unitPrice] || `${unitPrice} TL örnek menü`;
    const waLines = [
      'Merhaba Kaşık Payı, fiyat hesaplayıcıdan teklif almak istiyorum.',
      `Hizmet: ${modeTitle}`,
      `Kişi sayısı: ${people}${reservePortions ? ` (+${reservePortions} yedek = ${dailyPortions} porsiyon)` : ''}`,
      ...(mode === 'ofis' ? [`Aylık gün: ${days} iş günü (${totalPortions} porsiyon)`] : []),
      `Örnek menü: ${menuLabel}`,
      `Teslimat bölgesi: ${district}`,
      `Tahmini yemek bedeli: ${fmt.format(netTotal)} TL + %10 KDV (${fmt.format(grossTotal)} TL)`,
      'Tarih ve yemek saati: ',
      'Açık adres: ',
    ].join('\n');

    waBtn.href = `https://wa.me/905355053500?text=${encodeURIComponent(waLines)}`;

    const shareText = `Kaşık Payı 2026 bütçe hesabı (${modeTitle}): ${people} kişi${mode === 'ofis' ? `, ${days} iş günü` : ''}, ${menuLabel} → ${fmt.format(netTotal)} TL + %10 KDV (${fmt.format(grossTotal)} TL). Canlı hesapla: https://www.kasikpayi.com/catering-fiyat-hesaplama/`;
    shareBtn.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

    summaryEl.textContent = [
      'Kaşık Payı 2026 Bütçe Özeti',
      `Hizmet: ${modeTitle}`,
      `Kişi sayısı: ${people} kişi${mode === 'ofis' ? ` | Aylık gün: ${days} iş günü (${fmt.format(totalPortions)} porsiyon)` : reservePortions ? ` (+${reservePortions} yedek = ${dailyPortions} porsiyon)` : ''}`,
      `Menü profili: ${menuLabel}`,
      `Bölge: ${district}`,
      `Yemek bedeli (KDV hariç): ${fmt.format(netTotal)} TL`,
      `%10 KDV: ${fmt.format(vatTotal)} TL | KDV dahil toplam: ${fmt.format(grossTotal)} TL`,
      'Detay ve canlı hesaplama: https://www.kasikpayi.com/catering-fiyat-hesaplama/',
    ].join('\n');

    if (shouldTrack) trackCalc(mode, people, days);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    update(true);
    document.getElementById('hesap-sonuc')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  peopleRange.addEventListener('input', () => update(true));
  peopleNum.addEventListener('input', () => {
    const val = clamp(peopleNum.value, 3, 50, 10);
    peopleRange.value = String(val);
    update(true);
  });
  peopleNum.addEventListener('blur', () => {
    peopleNum.value = peopleRange.value;
  });

  daysRange.addEventListener('input', () => update(true));
  daysNum.addEventListener('input', () => {
    const val = clamp(daysNum.value, 1, 26, 22);
    daysRange.value = String(val);
    update(true);
  });
  daysNum.addEventListener('blur', () => {
    daysNum.value = daysRange.value;
  });

  cardDailyInput?.addEventListener('input', () => update(true));
  cardDailyInput?.addEventListener('blur', () => {
    cardDailyInput.value = String(clamp(cardDailyInput.value, 150, 1500, 350));
    update(false);
  });

  form.addEventListener('change', (e) => {
    if (e.target !== peopleNum && e.target !== daysNum && e.target !== cardDailyInput) {
      update(true);
    }
  });

  form.querySelectorAll('.kp-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target');
      const val = btn.getAttribute('data-val');
      if (target === 'people') {
        peopleRange.value = val;
        peopleNum.value = val;
      } else if (target === 'days') {
        daysRange.value = val;
        daysNum.value = val;
      }
      update(true);
    });
  });

  update(false);
}
