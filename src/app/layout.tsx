import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'GIL VICENTE FC (FUTEBOL FEMININO)',
  description: 'Aplicação Oficial de Wellness, RPE e Pesagem - Gil Vicente FC Futebol Feminino',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GIL VICENTE FC',
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  themeColor: '#090d16',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt" className="dark scroll-smooth">
      <body className="min-h-[100dvh] bg-dark-bg text-slate-100 antialiased selection:bg-brand-lime selection:text-slate-950 pb-safe">
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var CURRENT_BUILD = '20261206_pwa_ios_android_v2';

                // Clean up temporary ?refresh= cache-buster query param so URL stays clean
                try {
                  if (window.location.search && window.location.search.indexOf('refresh=') !== -1) {
                    var cleanUrl = new URL(window.location.href);
                    cleanUrl.searchParams.delete('refresh');
                    window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
                  }
                } catch (e) {}

                // Purge stale caches automatically when a new PWA build is deployed
                try {
                  if (localStorage.getItem('femperf_build') !== CURRENT_BUILD) {
                    localStorage.setItem('femperf_build', CURRENT_BUILD);
                    if ('caches' in window) {
                      caches.keys().then(function(names) {
                        names.forEach(function(n) { caches.delete(n); });
                      });
                    }
                  }
                } catch (e) {}

                // Helper: cache-busting reload that preserves existing query params (?admin=true, ?kiosk=true, etc.)
                function buildCacheBustUrl(ts) {
                  try {
                    var u = new URL(window.location.href);
                    u.searchParams.set('refresh', String(ts));
                    return u.pathname + u.search + u.hash;
                  } catch (e) {
                    return window.location.pathname + '?refresh=' + ts;
                  }
                }

                // Auto-recover from stale ChunkLoadError after a new deploy in pinned iOS/Android PWAs
                function triggerSafeChunkRecovery() {
                  try {
                    var lastReload = Number(sessionStorage.getItem('femperf_chunk_recovery_ts') || '0');
                    var now = Date.now();
                    if (now - lastReload < 30000) return; // Prevent reload loops
                    sessionStorage.setItem('femperf_chunk_recovery_ts', String(now));
                    var cleanup = ('caches' in window)
                      ? caches.keys().then(function(names) { return Promise.all(names.map(function(n) { return caches.delete(n); })); })
                      : Promise.resolve();
                    cleanup.finally(function() {
                      window.location.replace(buildCacheBustUrl(now));
                    });
                  } catch (e) {
                    window.location.reload();
                  }
                }

                window.addEventListener('error', function(ev) {
                  var msg = (ev && ev.message) ? String(ev.message) : '';
                  var target = ev && ev.target;
                  var isScriptLoadErr = target && target.tagName === 'SCRIPT' && target.src && target.src.indexOf('/_next/static/') !== -1;
                  if (isScriptLoadErr || msg.indexOf('ChunkLoadError') !== -1 || msg.indexOf('Loading chunk') !== -1) {
                    triggerSafeChunkRecovery();
                  }
                }, true);

                window.addEventListener('unhandledrejection', function(ev) {
                  var reason = ev && ev.reason;
                  var msg = reason ? String(reason.message || reason) : '';
                  if (msg.indexOf('ChunkLoadError') !== -1 || msg.indexOf('Loading chunk') !== -1) {
                    triggerSafeChunkRecovery();
                  }
                });

                // Service Worker lifecycle: update silently, only reload when replacing an existing SW controller
                if ('serviceWorker' in navigator) {
                  var hadController = Boolean(navigator.serviceWorker.controller);
                  var refreshing = false;

                  navigator.serviceWorker.addEventListener('controllerchange', function() {
                    if (!hadController) {
                      hadController = true;
                      return; // Do NOT force-reload on first-time SW install
                    }
                    if (!refreshing) {
                      refreshing = true;
                      window.location.replace(buildCacheBustUrl(Date.now()));
                    }
                  });

                  var lastSwCheck = 0;
                  function checkSwUpdateThrottled() {
                    var now = Date.now();
                    if (now - lastSwCheck < 60000) return;
                    lastSwCheck = now;
                    navigator.serviceWorker.getRegistration().then(function(reg) {
                      if (reg) {
                        reg.update().catch(function() {});
                        if (reg.waiting && navigator.serviceWorker.controller) {
                          reg.waiting.postMessage('SKIP_WAITING');
                        }
                      }
                    }).catch(function() {});
                  }

                  window.addEventListener('load', function() {
                    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(function(reg) {
                      lastSwCheck = Date.now();
                      reg.update().catch(function() {});

                      if (reg.waiting && navigator.serviceWorker.controller) {
                        reg.waiting.postMessage('SKIP_WAITING');
                      }

                      reg.addEventListener('updatefound', function() {
                        var newWorker = reg.installing;
                        if (newWorker) {
                          newWorker.addEventListener('statechange', function() {
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                              newWorker.postMessage('SKIP_WAITING');
                            }
                          });
                        }
                      });
                    }).catch(function(err) {
                      console.warn('Erro no registo do ServiceWorker:', err);
                    });
                  });

                  // Check for SW updates whenever an existing pinned PWA wakes up (iOS & Android)
                  document.addEventListener('visibilitychange', function() {
                    if (document.visibilityState === 'visible') {
                      checkSwUpdateThrottled();
                    }
                  });
                  window.addEventListener('pageshow', checkSwUpdateThrottled);
                  window.addEventListener('focus', checkSwUpdateThrottled);
                }
              })();
            `,
          }}
        />
      </body>
    </html>
  );
}
