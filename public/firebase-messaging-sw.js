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

messaging.onBackgroundMessage(async (payload) => {
  // The server sends data-only FCM messages so this worker consistently owns
  // the notification presentation and uses the uploaded notification asset.
  const data = payload.data || {};
  const notification = payload.notification || {};
  const icon = "/bq-notification-logo.png";
  await self.registration.showNotification(
    notification.title || data.title || "BQ Sqwad AI",
    {
      body: notification.body || data.body || "",
      icon,
      badge: icon,
      data,
      tag: data.notificationId || data.requestId || undefined,
      renotify: false,
    },
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.waitUntil(clients.openWindow(link));
});
