const cacheName = 'smoke-workshop-shell-v1';
const shell = '/smoke/';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('message', event => {
  if (event.data?.type !== 'smoke-shell' || !Array.isArray(event.data.assets)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const assets = [];
    for (const candidate of event.data.assets.slice(0, 60)) {
      if (typeof candidate !== 'string') continue;
      const url = new URL(candidate, self.location.origin);
      if (url.origin === self.location.origin && /^\/assets\/[\w.-]+\.(js|css|webp|png|wav)$/.test(url.pathname)) assets.push(url.pathname);
    }
    await Promise.allSettled([...new Set([shell, ...assets])].map(path => cache.add(path)));
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname === shell) {
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch { return (await caches.match(shell, { cacheName })) || Response.error(); }
    })());
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cached = await caches.match(request, { cacheName });
      if (cached) return cached;
      const response = await fetch(request);
      // A pack may first be selected long after the initial shell was cached.
      if (response.status === 200 && /^\/assets\/(closed|stick|thumb)-[\w-]+\.webp$/.test(url.pathname) && !url.search) {
        const copy = response.clone();
        event.waitUntil(caches.open(cacheName).then(cache => cache.put(request, copy)).catch(() => {}));
      }
      return response;
    })());
  }
});
