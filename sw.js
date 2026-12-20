// XT250 Dash service worker: keeps the app and your saved map areas working with no signal.
const SHELL = 'xt250-shell-v1';   // the app itself + map library
const TILES = 'xt250-tiles-v1';   // map tiles, written by the page when you save an area
const LIB = [
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.allSettled([
      c.add(new Request('./', { cache: 'reload' })),
      ...LIB.map(u => c.add(new Request(u, { mode: 'cors' }))),
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const isSavedTileHost = u => u.hostname === 'basemap.nationalmap.gov' && u.pathname.includes('/tile/');

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  // The app page: always try for the newest version, fall back to the saved copy with no signal.
  const isPage = req.mode === 'navigate' ||
    (u.origin === location.origin && (u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')));
  if (isPage) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(SHELL); await c.put('./', res.clone()); }
        return res;
      } catch (e) {
        return (await caches.match('./', { cacheName: SHELL })) || Response.error();
      }
    })());
    return;
  }

  // Map library: saved copy first.
  if (u.hostname === 'unpkg.com') {
    event.respondWith((async () => {
      const hit = await caches.match(req.url, { cacheName: SHELL });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { const c = await caches.open(SHELL); c.put(req.url, res.clone()); }
      return res;
    })());
    return;
  }

  // USGS map tiles: saved copy first, then the network.
  if (isSavedTileHost(u)) {
    event.respondWith((async () => {
      const hit = await caches.match(req.url, { cacheName: TILES });
      return hit || fetch(req);
    })());
  }
});
