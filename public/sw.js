// BQ Sqwad AI Production Service Worker
// Derived from PWABuilder template

importScripts('https://storage.googleapis.com/workbox-cdn/releases/6.4.1/workbox-sw.js');

const CACHE_STATIC = "bq-sqwad-ai-static-v1";
const CACHE_OFFLINE = "bq-sqwad-ai-offline-v1";
const OFFLINE_URL = "/offline.html";

// Force immediate activation
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_OFFLINE)
      .then((cache) => cache.add(OFFLINE_URL))
  );
});

// Cleanup old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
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
  );
  // Claim clients immediately
  self.clients.claim();
});

if (workbox.navigationPreload.isSupported()) {
  workbox.navigationPreload.enable();
}

self.addEventListener('fetch', (event) => {
  // Only handle navigation requests
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const preloadResp = await event.preloadResponse;
        if (preloadResp) {
          return preloadResp;
        }

        const networkResp = await fetch(event.request);
        return networkResp;
      } catch (error) {
        // Network failed, serve offline page
        const cache = await caches.open(CACHE_OFFLINE);
        const cachedResp = await cache.match(OFFLINE_URL);
        return cachedResp;
      }
    })());
    return;
  }

  // IMPORTANT: DO NOT cache AI or Firebase requests
  const url = new URL(event.request.url);
  const isPrivateApi = url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/public/');
  const isFirebase = url.hostname.includes('firebase') || url.hostname.includes('googleapis');
  const isAiGateway = url.pathname.includes('chat') || url.pathname.includes('generate') || url.pathname.includes('studio');
  
  if (isPrivateApi || isFirebase || isAiGateway) {
    return; // Let it go to network normally
  }

  // Optional: Cache static assets if needed in the future
  // For now, we follow the template's focus on offline fallback
});
