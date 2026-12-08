const storageKey = 'kasik-payi-ads-measurement-v1';
const tagSource = document.getElementById('kp-ads-tag').src;
const adsId = new URL(tagSource).searchParams.get('id');
const previousAdsId = 'AW-18595176341';
const denied = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};
const measurement = { ...denied, ad_storage: 'granted', ad_user_data: 'granted' };
const panel = document.getElementById('kp-ads-consent');

function savedChoice() {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === 'allow' || value === 'deny' ? value : null;
  } catch {
    return null;
  }
}

function loadAds() {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', denied);
  window.gtag('consent', 'update', measurement);
  window.gtag('js', new Date());
  window.gtag('config', adsId);
  window.gtag('config', previousAdsId);

  const script = document.createElement('script');
  script.src = tagSource;
  script.async = true;
  document.head.append(script);
}

const choice = savedChoice();
if (choice === 'allow') loadAds();
panel.hidden = choice !== null;

let settingsTrigger;
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-kp-consent-settings]');
  if (!trigger) return;
  settingsTrigger = trigger;
  panel.hidden = false;
  panel.querySelector('button').focus();
});

panel.addEventListener('click', (event) => {
  const button = event.target.closest('[data-kp-consent-choice]');
  if (!button) return;
  const value = button.dataset.kpConsentChoice;
  try {
    window.localStorage.setItem(storageKey, value);
  } catch {
    // The choice still applies on this page when storage is unavailable.
  }
  panel.hidden = true;
  settingsTrigger?.focus();
  if (value === 'allow') {
    loadAds();
  } else if (window.gtag) {
    window.gtag('consent', 'update', denied);
    window.gtag = undefined;
    window.location.reload();
  }
});

window.addEventListener('storage', (event) => {
  if (event.key !== storageKey || event.newValue !== 'deny' || !window.gtag) return;
  window.gtag('consent', 'update', denied);
  window.gtag = undefined;
  window.location.reload();
});
