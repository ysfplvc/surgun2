/*
 * Sürgün service worker (M8). Derleme sırasında vite.config.ts içindeki eklenti
 * sürüm ve dosya listesi yer tutucularını doldurup dist/sw.js olarak yazar.
 *  - Kurulumda oyunun tüm dosyaları önbelleğe alınır: oyun çevrimdışı açılır.
 *  - Sayfa: önce ağ (yeni sürüm gelsin), ağ yoksa önbellek.
 *  - Diğer dosyalar: önce önbellek. Yazı tipleri ilk açılışta önbelleğe girer.
 *  - Yeni sürüm hemen devralmaz (oyun ortasında sayfa değişmesin); oyun kapanıp
 *    yeniden açılınca etkin olur.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `surgun2-${VERSION}`;
const FONT_CACHE = 'surgun2-fonts';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('surgun2-') && k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (c) => {
        const hit = await c.match(req, { ignoreVary: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true }).then((r) => r || caches.match('index.html', { ignoreVary: true }))),
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
