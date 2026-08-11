/**
 * Capacitor → DeviceActionBridge adapter.
 *
 * The native Android plugin (`BQDeviceActions`) speaks Capacitor's calling
 * convention: one options object per call. The Device Action Engine speaks the
 * `DeviceActionBridge` contract with positional arguments. This module is the
 * only place that translates between the two, and it installs the translated
 * bridge on `window.BQNative` so every existing surface — Chat, Voice, Live AI,
 * Companion Mode — picks up native execution without any change of its own.
 *
 * In a browser or installed PWA nothing is installed and the engine keeps using
 * its web fallbacks. Nothing here reports success on its own: `ok` always comes
 * straight back from the Android API.
 */
import type { BridgeOutcome, DeviceActionBridge, NativePermission } from "./bridge";
import { KNOWN_APPS } from "./intents";

export type NativeCapabilityState =
  | "available"
  | "permission_required"
  | "restricted"
  | "not_supported";

export type NativeCapabilityReport = {
  platform: "android";
  sdk: number;
  model: string;
} & Record<string, NativeCapabilityState | string | number>;

type NativeCall = (options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
type NativePlugin = Record<string, NativeCall>;

type CapacitorHost = {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: Record<string, NativePlugin | undefined>;
  };
  BQNative?: DeviceActionBridge;
};

function host(): CapacitorHost | null {
  return typeof window === "undefined" ? null : (window as unknown as CapacitorHost);
}

/** True only inside the real Capacitor Android/iOS shell. */
export function isNativeShell(): boolean {
  const cap = host()?.Capacitor;
  return cap?.isNativePlatform?.() === true;
}

export function nativePlatform(): "android" | "ios" | null {
  if (!isNativeShell()) return null;
  const platform = host()?.Capacitor?.getPlatform?.();
  return platform === "android" || platform === "ios" ? platform : null;
}

function plugin(): NativePlugin | null {
  return host()?.Capacitor?.Plugins?.["BQDeviceActions"] ?? null;
}

/** Android package names for the apps BQ Sqwad AI can launch natively. */
const ANDROID_PACKAGES: Record<string, string> = {
  facebook: "com.facebook.katana",
  instagram: "com.instagram.android",
  whatsapp: "com.whatsapp",
  youtube: "com.google.android.youtube",
  x: "com.twitter.android",
  tiktok: "com.zhiliaoapp.musically",
  telegram: "org.telegram.messenger",
  maps: "com.google.android.apps.maps",
  gmail: "com.google.android.gm",
  spotify: "com.spotify.music",
  linkedin: "com.linkedin.android",
};

function toOutcome(raw: Record<string, unknown> | null | undefined): BridgeOutcome {
  if (!raw) return { ok: false, message: "The device did not respond." };
  return {
    ok: raw["ok"] === true,
    ...(typeof raw["message"] === "string" ? { message: raw["message"] } : {}),
    ...(raw["permissionRequired"] === true ? { permissionRequired: true } : {}),
  };
}

async function invoke(
  method: string,
  options?: Record<string, unknown>,
): Promise<BridgeOutcome> {
  const native = plugin();
  const call = native?.[method];
  if (typeof call !== "function") {
    return { ok: false, message: "This device build does not support that action." };
  }
  try {
    return toOutcome(await call(options));
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Android rejected the action.",
    };
  }
}

/** Reads the honest, device-specific capability report from Android. */
export async function nativeCapabilities(): Promise<NativeCapabilityReport | null> {
  const native = plugin();
  const call = native?.["capabilities"];
  if (typeof call !== "function") return null;
  try {
    return (await call()) as NativeCapabilityReport;
  } catch {
    return null;
  }
}

/**
 * Installs the native bridge. Safe to call on every surface and on every
 * navigation: it does nothing outside the native shell and never installs twice.
 */
export function installNativeBridge(): DeviceActionBridge | null {
  const current = host();
  if (!current || !isNativeShell()) return null;
  if (current.BQNative) return current.BQNative;
  const native = plugin();
  if (!native) return null;

  const platform = nativePlatform() ?? "android";

  const bridge: DeviceActionBridge = {
    platform,
    turnFlashlightOn: () => invoke("turnFlashlightOn"),
    turnFlashlightOff: () => invoke("turnFlashlightOff"),
    setBrightness: async (level) => {
      // Try the system-wide slider first; it falls back to app brightness when
      // Android has not been given the "Modify system settings" grant.
      const system = await invoke("setSystemBrightness", { level });
      if (system.ok) return system;
      return invoke("setBrightness", { level });
    },
    setVolume: (level) => invoke("setVolume", { level }),
    makeCall: (number) => invoke("makeCall", { number }),
    sendSms: (number, message) => invoke("sendSms", { number, message }),
    findContact: async (name) => {
      const call = plugin()?.["findContact"];
      if (typeof call !== "function") return [];
      try {
        const raw = await call({ name });
        const contacts = raw["contacts"];
        return Array.isArray(contacts)
          ? contacts
              .filter(
                (entry): entry is { name: string; number: string } =>
                  typeof entry === "object" &&
                  entry !== null &&
                  typeof (entry as { number?: unknown }).number === "string",
              )
              .map((entry) => ({ name: entry.name ?? name, number: entry.number }))
          : [];
      } catch {
        return [];
      }
    },
    openApp: (app, url) =>
      invoke("openApp", {
        ...(ANDROID_PACKAGES[app] ? { package: ANDROID_PACKAGES[app] } : {}),
        ...(url ? { url } : {}),
        label: KNOWN_APPS[app]?.label ?? app,
      }),
    openMaps: (query) => invoke("openMaps", { query }),
    openSettings: (area) => invoke("openSettings", { area: area ?? "" }),
    setAlarm: (hour, minute, label) => invoke("setAlarm", { hour, minute, label }),
    setTimer: (seconds, label) => invoke("setTimer", { seconds, label }),
    setWifi: () => invoke("setWifi"),
    powerOff: () => invoke("powerOff"),
    requestPermission: async (permission: NativePermission) => {
      const call = plugin()?.["requestPermissions"];
      if (typeof call !== "function") return "prompt";
      try {
        const raw = await call({ permissions: [permission] });
        const state = raw[permission];
        return state === "granted" ? "granted" : state === "denied" ? "denied" : "prompt";
      } catch {
        return "prompt";
      }
    },
    hasPermission: async (permission: NativePermission) => {
      const call = plugin()?.["checkPermissions"];
      if (typeof call !== "function") return "prompt";
      try {
        const raw = await call();
        const state = raw[permission];
        return state === "granted" ? "granted" : state === "denied" ? "denied" : "prompt";
      } catch {
        return "prompt";
      }
    },
  };

  current.BQNative = bridge;
  return bridge;
}

/** Extra native-only actions that have no web equivalent at all. */
export const nativeOnly = {
  setVolume: (level: number) => invoke("setVolume", { level }),
  lockScreen: () => invoke("lockScreen"),
  isAvailable: () => isNativeShell() && plugin() !== null,
};
