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

messaging.onBackgroundMessage((payload) => {
  const notification = payload.notification || {};
  self.registration.showNotification(notification.title || "BQ Sqwad AI", {
    body: notification.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: payload.data || {},
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/";
  event.waitUntil(clients.openWindow(link));
});
