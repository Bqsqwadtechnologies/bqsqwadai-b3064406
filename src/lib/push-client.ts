/**
 * Background push registration (browser side).
 *
 * Nothing here pretends push works: when the browser has no push support, the
 * user declines the OS prompt, or the project has no web-push key configured,
 * the caller receives an honest status and the app keeps using in-app alerts.
 */
import { getFirebaseApp } from "@/lib/firebase";
import { registerDeviceForPush } from "@/lib/monitoring.functions";
import { getPushPublicKey } from "@/lib/alerts.functions";

let serverKey: string | null = null;
/** Loads the project web-push key saved on the server (public by design). */
export async function loadPushKey(): Promise<string | null> {
  if (serverKey) return serverKey;
  try { serverKey = (await getPushPublicKey()).key; } catch { serverKey = null; }
  return serverKey;
}

export type PushStatus = "enabled" | "blocked" | "unsupported" | "unconfigured" | "failed";
export type PushResult = { status: PushStatus; message: string };

const vapidKey = (): string | null => {
  const key =
    import.meta.env["VITE_FIREBASE_VAPID_KEY"] ??
    import.meta.env["VITE_WEB_PUSH_KEY"];
  if (typeof key === "string" && key.length > 20) return key;
  return serverKey;
};

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "Notification" in window &&
    "PushManager" in window
  );
}

export function pushConfigured(): boolean {
  return vapidKey() !== null;
}

export async function enableBackgroundPush(idToken: string): Promise<PushResult> {
  if (!pushSupported()) {
    return {
      status: "unsupported",
      message:
        "This browser cannot receive background push. Alerts still appear in the admin console and by email.",
    };
  }
  const key = vapidKey() ?? (await loadPushKey());
  if (!key) {
    return {
      status: "unconfigured",
      message:
        "Background push needs a web-push key for this project. Until it is added, critical alerts are delivered in-app and by email only.",
    };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return {
        status: "blocked",
        message:
          "Notifications are blocked for this device. Allow notifications in your browser or phone settings, then try again.",
      };
    }
    const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const { getMessaging, getToken } = await import("firebase/messaging");
    const token = await getToken(getMessaging(getFirebaseApp()), {
      vapidKey: key,
      serviceWorkerRegistration: registration,
    });
    if (!token) {
      return { status: "failed", message: "Your device did not return a push token." };
    }
    const result = await registerDeviceForPush({
      data: { idToken, token, platform: navigator.userAgent.slice(0, 40) },
    });
    return {
      status: "enabled",
      message: result.admin
        ? "This device will now receive critical admin alerts in the background."
        : "This device will now receive your notifications in the background.",
    };
  } catch (error) {
    return {
      status: "failed",
      message:
        error instanceof Error
          ? `Push could not be enabled: ${error.message}`
          : "Push could not be enabled on this device.",
    };
  }
}
