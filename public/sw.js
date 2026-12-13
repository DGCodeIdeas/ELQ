const CACHE_NAME = 'eloqui-pwa-shell-v7';
const ASSET_CACHE = 'eloqui-pwa-assets-v7';
const FONT_CACHE = 'eloqui-fonts-cache';

let swLowDataMode = false;
let swExplicitDownloadUntil = 0;

const STATIC_PRECACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/screenshot-desktop.png',
  '/screenshot-mobile.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        STATIC_PRECACHE.map((url) =>
          cache.add(url).catch(() => {})
        )
      );
    }).then(() => {
      // Activate immediately on initial install so first-time users get offline caching right away;
      // on subsequent updates (when an active controller exists), wait for explicit SKIP_WAITING from update banner.
      if (!self.registration.active) {
        return self.skipWaiting();
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([CACHE_NAME, ASSET_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => !validCaches.has(key))
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'SET_LOW_DATA_MODE') {
    swLowDataMode = Boolean(event.data.enabled);
    return;
  }

  if (event.data.type === 'ALLOW_EXPLICIT_FONT_DOWNLOAD') {
    const duration = typeof event.data.durationMs === 'number' ? event.data.durationMs : 20000;
    swExplicitDownloadUntil = Date.now() + Math.max(1000, Math.min(60000, duration));
    return;
  }

  if (event.data.type === 'CACHE_URLS' && Array.isArray(event.data.urls)) {
    if (swLowDataMode) return;
    const urls = event.data.urls.filter((u) => typeof u === 'string' && u.length > 0);
    event.waitUntil(
      caches.open(ASSET_CACHE).then(async (cache) => {
        await Promise.all(
          urls.map(async (url) => {
            try {
              const existing = await cache.match(url);
              if (existing) return;
              const res = await fetch(url);
              if (res.ok || res.type === 'opaque') {
                await cache.put(url, res);
              }
            } catch {}
          })
        );
      })
    );
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept service worker script or Vite dev HMR client
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/@vite/')) {
    return;
  }

  // 1. Ignore backend API, OBML routes, OAuth callbacks, and Firebase Cloud endpoints
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/obml') ||
    url.pathname.startsWith('/auth/') ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com') ||
    (url.hostname.includes('googleapis.com') && !url.hostname.includes('fonts.googleapis.com'))
  ) {
    return;
  }

  const isExplicitFontDownload = Date.now() <= swExplicitDownloadUntil;
  const isSaveDataRequest = !isExplicitFontDownload && (swLowDataMode || event.request.headers.get('Save-Data') === 'on');

  // 2. Font assets (Google Fonts, Bunny, Fontshare, WOFF2) -> Cache First (skip remote network download under Save-Data)
  if (
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('fonts.bunny.net') ||
    url.hostname.includes('fontshare.com') ||
    /\.(woff2?|ttf|otf)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cachedResponse = await cache.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }
        if (isSaveDataRequest) {
          return new Response('/* Skipped remote font fetch in Save-Data / Low-Data Mode */', {
            headers: { 'Content-Type': 'text/css' }
          });
        }
        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse.ok || networkResponse.type === 'opaque') {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return cachedResponse || new Response('/* Font offline fallback */', {
            status: 503,
            headers: { 'Content-Type': 'text/css' }
          });
        }
      })
    );
    return;
  }

  // 3. Navigation requests -> Network First with cached app shell fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/index.html', clone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response('<!DOCTYPE html><html><body><h1>Eloqui Offline</h1><p>Reconnect briefly to initialize offline mode.</p></body></html>', {
              headers: { 'Content-Type': 'text/html' }
            })
          );
        })
    );
    return;
  }

  // 4. Same-origin Angular JS/CSS bundles & static assets
  const isSameOrigin = url.origin === self.location.origin;
  const isStaticExt = /\.(js|mjs|css|png|jpg|jpeg|webp|svg|ico|json)$/i.test(url.pathname);
  const isHashedImmutable = /-[A-Z0-9]{8,}\.(js|css)$/i.test(url.pathname);

  if (isSameOrigin && isHashedImmutable) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const res = await fetch(event.request);
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      })
    );
    return;
  }

  if (isSameOrigin && isStaticExt) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached && isSaveDataRequest) {
          return cached;
        }
        const networkPromise = fetch(event.request)
          .then((res) => {
            if (res.ok || res.type === 'opaque') {
              cache.put(event.request, res.clone());
            }
            return res;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
  }
});
