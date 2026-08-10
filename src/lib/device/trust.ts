/**
 * "Direct Actions" (Trusted Assistant) preference.
 *
 * Off by default. When the user turns it on, low-risk actions they have already
 * permitted run immediately without a second tap. Calls and messages have their
 * own switch because they cost money and reach other people. The user can turn
 * both off at any time, and this never bypasses an OS permission prompt.
 */

const KEY = "bq.device.trust";

export type TrustSettings = {
  /** Torch, maps, opening apps, location — run without a confirm tap. */
  directActions: boolean;
  /** Calls and text messages — still routed through the OS dialler/messaging app. */
  directCalls: boolean;
};

const DEFAULTS: TrustSettings = { directActions: false, directCalls: false };

export function readTrust(): TrustSettings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<TrustSettings>) : {};
    return { ...DEFAULTS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return DEFAULTS;
  }
}

export function writeTrust(next: Partial<TrustSettings>): TrustSettings {
  const merged = { ...readTrust(), ...next };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(merged));
      window.dispatchEvent(new Event("bq:device-trust"));
    } catch {
      /* ignore */
    }
  }
  return merged;
}
