const CACHE = 'kilder-v3';

// Fixed allowlist of supported locales (kept in sync with src/i18n/routing.ts
// LOCALES). English lives at the bare `/offline`; every other locale uses its
// `/<locale>/offline` route. Only these exact precached paths are ever served,
// so arbitrary input is never treated as a locale.
const OFFLINE_BY_LOCALE = {
  da: '/da/offline',
  de: '/de/offline',
  es: '/es/offline',
  it: '/it/offline',
  fr: '/fr/offline',
  sv: '/sv/offline',
  no: '/no/offline',
};

const OFFLINE_URLS = ['/offline', ...Object.values(OFFLINE_BY_LOCALE)];

function offlineUrlFor(pathname) {
  const first = pathname.split('/')[1] ?? '';
  return Object.prototype.hasOwnProperty.call(OFFLINE_BY_LOCALE, first) ? OFFLINE_BY_LOCALE[first] : '/offline';
}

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
        const cached = await caches.match(offlineUrlFor(url.pathname));
        return cached || Response.error();
      }),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Kilder', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Kilder';
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: data.url || '/' },
    tag: data.tag,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(target).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
