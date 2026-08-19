// BQ Sqwad AI Production Service Worker
// Version: 1.0.2 (Production Hardening)

importScripts('https://storage.googleapis.com/workbox-cdn/releases/6.4.1/workbox-sw.js');

const CACHE_VERSION = "1.0.3";
const CACHE_STATIC = `bq-sqwad-ai-static-${CACHE_VERSION}`;
const CACHE_OFFLINE = `bq-sqwad-ai-offline-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";

// Assets to precache for offline support
const PRECACHE_ASSETS = [
  "/",
  "/chat",
  "/offline.html",
  "/manifest.webmanifest",
  "/favicon.png",
  "/icon-192.png",
  "/icon-512.png"
];

// Force immediate activation and control
self.addEventListener("install", (event) => {
  console.log('[ServiceWorker] Installing version', CACHE_VERSION);
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_STATIC).then((cache) => cache.addAll(PRECACHE_ASSETS)),
      caches.open(CACHE_OFFLINE).then((cache) => cache.add(OFFLINE_URL))
    ])
    .then(() => self.skipWaiting())
    .catch(err => {
      console.error('[ServiceWorker] Precache failed:', err);
    })
  );
});

// Cleanup old caches and claim clients
self.addEventListener('activate', (event) => {
  console.log('[ServiceWorker] Activating and claiming clients');
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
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
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const preloadResp = await event.preloadResponse;
        if (preloadResp) return preloadResp;
        return await fetch(event.request);
      } catch (error) {
        console.log('[ServiceWorker] Network request failed, serving offline page');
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

  const url = new URL(event.request.url);
  const isPrivateApi = url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/public/');
  const isFirebase = url.hostname.includes('firebase') || url.hostname.includes('googleapis');
  const isPaystack = url.hostname.includes('paystack');
  const isAiGateway = url.pathname.includes('chat') || url.pathname.includes('generate') || url.pathname.includes('studio');
  
  if (isPrivateApi || isFirebase || isAiGateway || isPaystack) {
    return;
  }
});
