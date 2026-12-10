// Offline support. App files are fetched fresh when online (so updates show
// up at once) and served from the cache when offline. Bump VERSION on every
// release.
const VERSION = 'swirl-v17';

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/main.js',
  './js/rules.js',
  './js/levels.js',
  './js/solver.js',
  './js/audio.js',
  './js/quotes.js',
  './js/pars.js',
  './js/xmas.js',
  './js/cabinets.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  ...[39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78].map((m) => './sounds/p' + m + '.mp3'),
];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
      // Fill the cache in the background; never hold the app up for it.
      const cache = await caches.open(VERSION);
      await Promise.race([
        Promise.allSettled(ASSETS.map((u) => cache.add(new Request(u, { cache: 'reload' })))),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isSound = url.pathname.includes('/sounds/');
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      if (isSound) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
      }
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        return hit || cache.match('./index.html');
      }
    })()
  );
});
