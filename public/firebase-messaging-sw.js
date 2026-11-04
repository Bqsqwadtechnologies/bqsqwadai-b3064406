self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/* BQ Sqwad AI background push worker. Shows alerts while the app is closed. */
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDaVf8JR6fbgdtfg9cw6svPm1nfOzACEu8",
  authDomain: "bqsqwadai.firebaseapp.com",
  projectId: "bqsqwadai",
  storageBucket: "bqsqwadai.firebasestorage.app",
  messagingSenderId: "848359744340",
  appId: "1:848359744340:web:a12167039c5c4cd9839ec1",
});

const messaging = firebase.messaging();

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

messaging.onBackgroundMessage(async (payload) => {
  // The server sends data-only FCM messages so this worker controls the display.
  const data = payload.data || {};
  const notification = payload.notification || {};
  const icon = await getUploadedNotificationLogoUrl();

  await self.registration.showNotification(notification.title || data.title || "BQ Sqwad AI", {
    body: notification.body || data.body || "",
    icon,
    badge: icon,
    data,
    tag: data.notificationId || data.requestId || undefined,
    renotify: false,
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const raw = (event.notification.data && event.notification.data.link) || "/";
      let target = self.location.origin + "/";

      try {
        const parsed = new URL(String(raw), self.location.origin);
        if (parsed.origin === self.location.origin) target = parsed.href;
      } catch {
        /* Keep the safe same-origin home URL. */
      }

      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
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
