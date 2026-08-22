// BQ Sqwad AI Service Worker
// Version: 2.0.0 — install must never fail, so activation always happens.

const CACHE_VERSION = "2.0.0";
const CACHE_STATIC = `bq-sqwad-ai-static-${CACHE_VERSION}`;
const CACHE_OFFLINE = `bq-sqwad-ai-offline-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";

// Only files that are guaranteed to exist. Each is cached individually so a
// single missing file can never reject install (the old addAll() did).
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/favicon.png",
  "/icon-192.png",
  "/icon-512.png",
];

async function precache() {
  const [staticCache, offlineCache] = await Promise.all([
    caches.open(CACHE_STATIC),
    caches.open(CACHE_OFFLINE),
  ]);
  await Promise.allSettled([
    ...PRECACHE_ASSETS.map((url) => staticCache.add(new Request(url, { cache: "reload" }))),
    offlineCache.add(new Request(OFFLINE_URL, { cache: "reload" })),
  ]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.allSettled(
        names
          .filter(
            (name) =>
              name.startsWith("bq-sqwad-ai-") && name !== CACHE_STATIC && name !== CACHE_OFFLINE,
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never touch AI, auth, API, or third-party traffic.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/_serverFn")) return;

  // HTML navigations: network first, offline page as the last resort.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match(OFFLINE_URL);
        return (
          offline ||
          new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } })
        );
      }),
    );
    return;
  }

  // Same-origin static assets: stale-while-revalidate.
  const dest = request.destination;
  if (dest === "style" || dest === "script" || dest === "image" || dest === "font") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_STATIC);
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })(),
    );
  }
});
