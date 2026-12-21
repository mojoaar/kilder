const CACHE = 'kilder-v1';
const OFFLINE_URLS = ['/offline', '/da/offline'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(OFFLINE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isStatic(pathname) {
  return pathname.startsWith('/_next/static/') || pathname.startsWith('/fonts/') || pathname.startsWith('/icons/');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Private data and feeds are never cached by the service worker.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/feeds/')) return;

  if (isStatic(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = url.pathname.startsWith('/da') ? '/da/offline' : '/offline';
        const cached = await caches.match(offline);
        return cached || Response.error();
      }),
    );
  }
});
