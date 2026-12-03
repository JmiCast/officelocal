// Registers sw.js and waits until it controls this page: the editor iframe
// must not be created before that, or its requests would reach the network.

import { t } from './i18n.js';

export async function ensureServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    throw new Error(t('Este navegador no admite service workers, necesarios para editar sin servidor.'));
  }

  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  if (navigator.serviceWorker.controller) return;

  // First visit: wait for the worker to claim the page.
  // After a forced reload (shift+reload) that never happens, hence the timeout.
  const claimed = await new Promise((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true });
    setTimeout(() => resolve(false), 3000);
  });
  if (!claimed) location.reload();
}
