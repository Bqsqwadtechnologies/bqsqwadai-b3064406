// BQ Sqwad AI Service Worker
// Version: 2.4.4 — restore original site logo artwork; install remains fail-safe.

const CACHE_VERSION = "2.4.5";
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
  "/bq-notification-logo.png?v=20261029-bq-notification-v8",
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
  event.waitUntil(
    precache()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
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

// Explicit push rendering ensures the uploaded BQ notification artwork is used
// consistently instead of a browser/FCM fallback icon.
async function getUploadedNotificationLogoUrl() {
  const fallback = new URL(
    "/bq-notification-logo.png?v=20261029-bq-notification-v8",
    self.location.origin,
  ).href;

  try {
    const response = await fetch("/api/public/app-config?notificationLogo=1", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!response.ok) return fallback;

    const config = await response.json();
    const candidate = typeof config.logoUrl === "string" ? config.logoUrl : "";
    if (/^https:\/\//i.test(candidate)) {
      const url = new URL(candidate);
      if (
        url.hostname === "firebasestorage.googleapis.com" ||
        url.hostname === "storage.googleapis.com" ||
        url.origin === self.location.origin
      ) {
        return url.href;
      }
    }
  } catch {
    /* Fall back to the bundled public BQ logo if the config service is offline. */
  }

  return fallback;
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {};
      try {
        payload = event.data ? event.data.json() : {};
      } catch {
        try {
          payload = { body: event.data ? event.data.text() : "" };
        } catch {
          payload = {};
        }
      }

      const data = payload && typeof payload.data === "object" ? payload.data : payload;
      const title = String(data.title || payload.notification?.title || "BQ Sqwad AI").slice(
        0,
        120,
      );
      const body = String(
        data.body || payload.notification?.body || "You have a new BQ Sqwad AI update.",
      ).slice(0, 2000);
      const logo = await getUploadedNotificationLogoUrl();
      let target = String(data.link || data.url || payload.fcmOptions?.link || "/");

      try {
        const parsed = new URL(target, self.location.origin);
        target =
          parsed.origin === self.location.origin
            ? parsed.pathname + parsed.search + parsed.hash
            : "/";
      } catch {
        target = "/";
      }

      await self.registration.showNotification(title, {
        body,
        icon: logo,
        badge: logo,
        data: { url: target },
        tag: String(data.notificationId || data.id || "bq-sqwad-ai-update").slice(0, 160),
        renotify: false,
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      let target = "/";
      try {
        const parsed = new URL(String(event.notification.data?.url || "/"), self.location.origin);
        target = parsed.origin === self.location.origin ? parsed.href : self.location.origin + "/";
      } catch {
        target = self.location.origin + "/";
      }

      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          if ("navigate" in client) await client.navigate(target);
          return client.focus();
        }
      }

      return self.clients.openWindow(target);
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
