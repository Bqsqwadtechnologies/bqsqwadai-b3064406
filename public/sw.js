// BQ Sqwad AI Production Service Worker
// Derived from PWABuilder template

importScripts('https://storage.googleapis.com/workbox-cdn/releases/6.4.1/workbox-sw.js');

const CACHE_STATIC = "bq-sqwad-ai-static-v1";
const CACHE_OFFLINE = "bq-sqwad-ai-offline-v1";
const OFFLINE_URL = "/offline.html";

// Force immediate activation and control
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_OFFLINE)
      .then((cache) => {
        // Robust installation: attempt to cache offline page but don't crash if it fails
        return cache.add(OFFLINE_URL).catch(err => {
          console.warn('[ServiceWorker] Failed to cache offline page during install:', err);
        });
      })
      .then(() => self.skipWaiting())
  );
});

// Cleanup old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      // Claim clients immediately so PWABuilder sees it as controlling the page
      self.clients.claim().then(() => {
        console.log('[ServiceWorker] Clients claimed');
      }),
      // Cleanup old caches
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_STATIC && cacheName !== CACHE_OFFLINE) {
              console.log('[ServiceWorker] Removing old cache', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
    ])
  );
});

if (workbox && workbox.navigationPreload && workbox.navigationPreload.isSupported()) {
  workbox.navigationPreload.enable();
}

self.addEventListener('fetch', (event) => {
  // Only handle navigation requests for offline fallback
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        // Try navigation preload if available
        const preloadResp = await event.preloadResponse;
        if (preloadResp) {
          return preloadResp;
        }

        // Try network
        return await fetch(event.request);
      } catch (error) {
        // Network failed, serve offline page from cache
        console.log('[ServiceWorker] Network request failed, serving offline page:', error);
        const cache = await caches.open(CACHE_OFFLINE);
        const cachedResp = await cache.match(OFFLINE_URL);
        return cachedResp || new Response("Offline. Please check your connection.", {
          status: 503,
          statusText: "Service Unavailable",
          headers: new Headers({ "Content-Type": "text/plain" })
        });
      }
    })());
    return;
  }

  // IMPORTANT SECURITY: DO NOT intercept or cache AI, Firebase, or Payment requests
  const url = new URL(event.request.url);
  const isPrivateApi = url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/public/');
  const isFirebase = url.hostname.includes('firebase') || url.hostname.includes('googleapis');
  const isPaystack = url.hostname.includes('paystack');
  const isAiGateway = url.pathname.includes('chat') || url.pathname.includes('generate') || url.pathname.includes('studio');
  
  if (isPrivateApi || isFirebase || isAiGateway || isPaystack) {
    return; // Pass through to network
  }
});
