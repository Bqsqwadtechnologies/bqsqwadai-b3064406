/**
 * BQ Sqwad AI — Floating assistant capability + explicit user opt-in.
 *
 * Honest by design. A page in a browser tab cannot draw over other Android
 * apps: that needs the installed BQ Sqwad AI app (SYSTEM_ALERT_WINDOW plus a
 * foreground service). So this module reports what the CURRENT platform can
 * really do and never pretends otherwise:
 *
 *  - browser tab      → the floating assistant works inside BQ Sqwad AI only.
 *  - installed app    → it also survives switching between BQ Sqwad AI screens
 *                       and, where Android grants it, stays reachable from the
 *                       app's own window; system-wide overlay still requires the
 *                       Android overlay permission in the packaged app.
 *
 * Nothing here is enabled silently: the user must opt in, and can turn it off
 * again in Settings.
 */
import { readLocalVoiceSettings, writeLocalVoiceSettings } from "./voice-settings";

export type FloatingCapability = {
  /** Running as an installed app (home-screen / standalone window). */
  installed: boolean;
  /** The app can be installed right now (a browser install prompt is ready). */
  installable: boolean;
  /** True when the small assistant can follow the user across other apps. */
  systemOverlay: boolean;
  /** Plain-language explanation shown to the user. */
  explanation: string;
};

let installEvent: (Event & { prompt: () => Promise<void> }) | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribeFloating(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call once on the client so we know whether the app can be installed. */
export function watchInstallability() {
  if (typeof window === "undefined") return () => undefined;
  const onPrompt = (event: Event) => {
    event.preventDefault();
    installEvent = event as Event & { prompt: () => Promise<void> };
    emit();
  };
  const onInstalled = () => {
    installEvent = null;
    emit();
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function floatingCapability(): FloatingCapability {
  const installed = isStandalone();
  const installable = installEvent !== null;
  return {
    installed,
    installable,
    // No web page — installed or not — may draw over other Android apps.
    systemOverlay: false,
    explanation: installed
      ? "BQ Sqwad AI is installed. The small floating assistant stays with you everywhere inside the app. Appearing on top of other Android apps needs Android's “Display over other apps” permission, which only the packaged Android build can request — we will never fake it."
      : "In a browser tab the floating assistant stays available inside BQ Sqwad AI. Install BQ Sqwad AI to your home screen for the full app experience; floating on top of other Android apps requires the Android app's overlay permission.",
  };
}

/** Show the browser's own install prompt (only possible once it offers one). */
export async function promptInstall(): Promise<boolean> {
  if (!installEvent) return false;
  try {
    await installEvent.prompt();
    return true;
  } catch {
    return false;
  } finally {
    installEvent = null;
    emit();
  }
}

export function floatingEnabled(): boolean {
  return readLocalVoiceSettings().floating;
}

export function setFloatingEnabled(enabled: boolean) {
  writeLocalVoiceSettings({ floating: enabled });
  emit();
}

/** True once the user has answered the "Enable Floating BQ Sqwad AI?" prompt. */
const ASKED_KEY = "bq.floating.asked";

export function floatingAsked(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(ASKED_KEY) === "1";
  } catch {
    return true;
  }
}

export function markFloatingAsked() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ASKED_KEY, "1");
  } catch {
    /* storage blocked */
  }
}
