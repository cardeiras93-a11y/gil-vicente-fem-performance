const CACHE_NAME = 'femperf-pwa-v2-20261206';
const ASSETS_TO_CACHE = [
  '/favicon.ico',
  '/gil-vicente-crest.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <title>Gil Vicente FC • Sem Ligação</title>
  <style>
    body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#090d16;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px;box-sizing:border-box}
    .card{max-width:360px;width:100%;background:#111827;border:1px solid rgba(239,68,68,.35);border-radius:20px;padding:24px;text-align:center}
    h1{font-size:16px;margin:0 0 8px;text-transform:uppercase;letter-spacing:.04em}
    p{font-size:13px;color:#94a3b8;line-height:1.5;margin:0 0 18px}
    button{width:100%;padding:12px 16px;border:0;border-radius:12px;background:#dc2626;color:#fff;font-weight:800;font-size:13px;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>Gil Vicente FC • Sem Ligação</h1>
    <p>Não foi possível ligar ao servidor neste momento. Verifica a tua ligação à internet (Wi-Fi ou dados móveis) e tenta novamente.</p>
    <button onclick="window.location.replace('/?refresh=' + Date.now())">Tentar Novamente</button>
  </div>
</body>
</html>`;

// Install: activate immediately and pre-cache only essential static icons
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        ASSETS_TO_CACHE.map((url) =>
          fetch(url)
            .then((res) => {
              if (res && res.status === 200 && res.type === 'basic') {
                return cache.put(url, res);
              }
            })
            .catch(() => {})
        )
      );
    })
  );
});

// Activate: delete ALL old caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : undefined))))
      .then(() => self.clients.claim())
  );
});

// Allow client app to trigger instant update or cache purge
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING' || (event.data && event.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
  if (event.data === 'CLEAR_CACHES' || (event.data && event.data.type === 'CLEAR_CACHES')) {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
  }
});

// Fetch: strictly same-origin, never intercept APIs/manifest/SW/cross-origin iframes
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // 1. NEVER intercept cross-origin requests (SofaScore widgets, external CDNs, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  // 2. NEVER intercept API routes, Service Worker, Manifest, or Next.js data/HMR endpoints
  // Letting the browser handle these natively prevents iOS Standalone wake-up stalls
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/manifest.json' ||
    url.pathname.startsWith('/_next/data/') ||
    url.pathname.startsWith('/_next/webpack-hmr')
  ) {
    return;
  }

  // 3. HTML Page Navigations: Network-First (pure fetch without Request mutation for iOS WebKit safety)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              // Cache the root shell for emergency offline fallback only
              if (url.pathname === '/') {
                cache.put('/', copy).catch(() => {});
              }
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedExact = await caches.match(event.request);
          if (cachedExact) return cachedExact;
          const cachedRoot = await caches.match('/');
          if (cachedRoot) return cachedRoot;
          return new Response(OFFLINE_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        })
    );
    return;
  }

  // 4. Next.js static chunks (content-hashed): Network-First with cache fallback
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy).catch(() => {}));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          return new Response('', { status: 503, statusText: 'Offline' });
        })
    );
    return;
  }

  // 5. Same-origin static assets (icons, SVGs, images): Stale-While-Revalidate
  if (/\.(png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        const networkFetch = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy).catch(() => {}));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse || new Response('', { status: 503 }));

        return cachedResponse || networkFetch;
      })
    );
  }
});

// Handle incoming Web Push notifications on mobile devices (App closed or running in background)
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || '⚽ Gil Vicente FC • Lembrete';
  const options = {
    body: data.body || 'Tens questionários pendentes por responder hoje!',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [300, 100, 300],
    tag: data.tag || 'gvfc-reminder-push',
    renotify: true,
    requireInteraction: false,
    data: {
      url: data.url || '/',
      date: new Date().toISOString(),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Handle clicking on mobile notifications
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if (client.url === targetUrl || client.url.includes(self.location.origin)) {
            client.focus();
            if ('navigate' in client && client.url !== targetUrl) {
              return client.navigate(targetUrl);
            }
            return;
          }
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
