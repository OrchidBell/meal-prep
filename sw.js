const CACHE_PREFIX = 'mealprep:' + self.registration.scope + ':';
const VERSION = '5';
const CACHE = CACHE_PREFIX + VERSION;
const ASSETS = ['./', './index.html', './meal-planner.js?v=' + VERSION, './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  const clearOldCaches = caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key))
  ));
  event.waitUntil(clearOldCaches.then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    const entry = new URL('index.html', self.registration.scope);
    const isAppPage = url.pathname === entry.pathname || url.pathname === new URL(self.registration.scope).pathname;
    if (isAppPage) {
      event.respondWith(fetch(request, { cache: 'no-cache' }).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(entry.href)) || Response.error();
      }));
    }
    return;
  }
  event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(response => response || fetch(request)));
});
