const storageKey = 'kasik-payi-ads-measurement-v1';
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

function applyConsent(choice) {
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', choice === 'allow' ? measurement : denied);
  }
}

const choice = savedChoice();
if (choice) applyConsent(choice);
if (panel) panel.hidden = choice !== null;

let settingsTrigger;
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-kp-consent-settings]');
  if (!trigger || !panel) return;
  settingsTrigger = trigger;
  panel.hidden = false;
  panel.querySelector('button')?.focus();
});

panel?.addEventListener('click', (event) => {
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
  applyConsent(value);
});

window.addEventListener('storage', (event) => {
  if (event.key !== storageKey) return;
  if (event.newValue === 'allow' || event.newValue === 'deny') {
    applyConsent(event.newValue);
  }
});
