import { t } from './i18n';
import { toast } from './ui/dom';

/**
 * Service worker kaydı (M8, GDD 21): oyun telefona yüklenebilir ve internetsiz açılır.
 * Yeni sürüm arka planda iner; oyun ortasında sayfa yenilenmez, bir sonraki açılışta etkin olur.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    const firstInstall = !navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state !== 'installed') return;
            toast(t(firstInstall ? 'pwa.offlineReady' : 'pwa.updateReady'));
          });
        });
      })
      .catch(() => {
        // Kayıt başarısız (ör. güvensiz bağlantı): oyun yine çalışır, yalnızca çevrimdışı olmaz.
      });
  });
}
