/**
 * Permission ledger.
 *
 * We never invent permissions and never claim one was granted: the browser or
 * native OS is the only authority. This module remembers what the OS last told
 * us so BQ Sqwad AI can stop nagging, detect a revoked permission, and retry a
 * pending action once access is genuinely granted.
 */
import { callBridge, deviceBridge, type NativePermission } from "./bridge";

export type PermissionKey = NativePermission;
export type PermissionState = "granted" | "denied" | "prompt" | "unsupported";

const KEY = "bq.device.permissions";

type Ledger = Partial<Record<PermissionKey, { state: PermissionState; at: string; asked: number }>>;

function read(): Ledger {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Ledger) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function write(ledger: Ledger): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(ledger));
    window.dispatchEvent(new Event("bq:device-permissions"));
  } catch {
    /* storage blocked — the OS remains the source of truth anyway */
  }
}

export function rememberedPermission(key: PermissionKey): PermissionState | null {
  return read()[key]?.state ?? null;
}

export function recordPermission(key: PermissionKey, state: PermissionState): void {
  const ledger = read();
  const previous = ledger[key];
  ledger[key] = {
    state,
    at: new Date().toISOString(),
    asked: (previous?.asked ?? 0) + (state === "prompt" ? 1 : 0),
  };
  write(ledger);
}

export function permissionLedger(): Array<{
  key: PermissionKey;
  state: PermissionState;
  at: string;
}> {
  const ledger = read();
  return (Object.keys(ledger) as PermissionKey[])
    .map((key) => ({ key, state: ledger[key]!.state, at: ledger[key]!.at }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function forgetPermissions(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("bq:device-permissions"));
}

const WEB_PERMISSION_NAMES: Partial<Record<PermissionKey, PermissionName>> = {
  camera: "camera" as PermissionName,
  microphone: "microphone" as PermissionName,
  location: "geolocation" as PermissionName,
  notifications: "notifications" as PermissionName,
};

/**
 * Asks the platform for the live state. Also detects revocation: if the OS now
 * says "prompt"/"denied" for something we previously recorded as granted, the
 * ledger is corrected.
 */
export async function checkPermission(key: PermissionKey): Promise<PermissionState> {
  const bridge = deviceBridge();
  if (bridge?.hasPermission) {
    try {
      const state = await bridge.hasPermission(key);
      recordPermission(key, state);
      return state;
    } catch {
      /* fall through to web checks */
    }
  }

  if (key === "notifications" && typeof Notification !== "undefined") {
    const state: PermissionState =
      Notification.permission === "default" ? "prompt" : Notification.permission;
    recordPermission(key, state);
    return state;
  }

  const name = WEB_PERMISSION_NAMES[key];
  if (name && typeof navigator !== "undefined" && navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({ name });
      const state = status.state as PermissionState;
      recordPermission(key, state);
      return state;
    } catch {
      /* Safari/Firefox refuse some names — treat as unknown, ask on use */
    }
  }

  return rememberedPermission(key) ?? "prompt";
}

/**
 * Requests a permission through the real OS prompt. Web permissions that have
 * no standalone request API (camera, location) are granted implicitly by the
 * action itself, so we return "prompt" and let the action trigger the dialog.
 */
export async function requestPermission(key: PermissionKey): Promise<PermissionState> {
  const bridge = deviceBridge();
  if (bridge?.requestPermission) {
    const outcome = await callBridge(async (b) => ({
      ok: (await b.requestPermission!(key)) === "granted",
    }));
    const state = await checkPermission(key);
    if (outcome?.ok && state !== "granted") recordPermission(key, "granted");
    return outcome?.ok ? "granted" : state;
  }

  if (key === "notifications" && typeof Notification !== "undefined") {
    try {
      const result = await Notification.requestPermission();
      const state: PermissionState = result === "default" ? "prompt" : result;
      recordPermission(key, state);
      return state;
    } catch {
      return "denied";
    }
  }

  return checkPermission(key);
}

/** Human sentence for a denied permission, plus how to fix it. */
export function permissionHelp(key: PermissionKey): string {
  switch (key) {
    case "camera":
      return "Camera access is required. Open your browser or phone settings for BQ Sqwad AI and allow the camera, then ask me again.";
    case "location":
      return "Location access is required. Allow location for BQ Sqwad AI in settings, then ask me again.";
    case "contacts":
      return "Contacts access is required to look up a name. Allow contacts for BQ Sqwad AI, or just give me the number.";
    case "microphone":
      return "Microphone access is required for voice. Allow the microphone for BQ Sqwad AI in settings.";
    case "notifications":
      return "Notification permission is required so I can tell you when a background action finishes.";
    case "phone":
      return "Phone permission is required to place calls directly. Allow it for BQ Sqwad AI, or I can open the dialler instead.";
    case "sms":
      return "Messaging permission is required to send a text directly. Allow it, or I can open your messaging app with the text ready.";
    case "settings":
      return "Changing this setting needs a system permission that only the installed app version can request.";
  }
}
