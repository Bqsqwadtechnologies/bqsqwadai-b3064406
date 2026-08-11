/**
 * Device capability matrix.
 *
 * Every device action is checked against this before the assistant claims it
 * can do anything. The rule is simple: if the platform does not really allow
 * an action from a web app, we report that honestly instead of faking it.
 */

export type Platform = "android" | "ios" | "desktop" | "unknown";
export type Surface = "browser" | "pwa" | "native";
export type CapabilityLevel = "supported" | "limited" | "unsupported";

export type DeviceProfile = {
  platform: Platform;
  surface: Surface;
  browser: string;
  secureContext: boolean;
  hasCamera: boolean;
  hasGeolocation: boolean;
  hasContactPicker: boolean;
  canDial: boolean;
};

const UNKNOWN_PROFILE: DeviceProfile = {
  platform: "unknown",
  surface: "browser",
  browser: "unknown",
  secureContext: false,
  hasCamera: false,
  hasGeolocation: false,
  hasContactPicker: false,
  canDial: false,
};

function detectBrowser(ua: string): string {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/safari/i.test(ua)) return "Safari";
  return "Browser";
}

export function detectDevice(): DeviceProfile {
  if (typeof window === "undefined" || typeof navigator === "undefined") return UNKNOWN_PROFILE;
  const ua = navigator.userAgent ?? "";
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  const isAndroid = /android/i.test(ua);
  const platform: Platform = isAndroid ? "android" : isIOS ? "ios" : "desktop";
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  // A Capacitor/WebView build exposes this global; the same engine then routes
  // actions through the native bridge instead of browser fallbacks.
  const native = Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);

  return {
    platform,
    surface: native ? "native" : standalone ? "pwa" : "browser",
    browser: detectBrowser(ua),
    secureContext: window.isSecureContext === true,
    hasCamera: typeof navigator.mediaDevices?.getUserMedia === "function",
    hasGeolocation: typeof navigator.geolocation?.getCurrentPosition === "function",
    hasContactPicker: "contacts" in navigator && "ContactsManager" in window,
    // Even desktops can hand a number off to an installed calling app.
    canDial: true,
  };
}

export type CapabilityKey =
  | "flashlight"
  | "brightness"
  | "volume"
  | "call"
  | "contacts"
  | "messages"
  | "location"
  | "maps"
  | "camera"
  | "settings"
  | "apps"
  | "share"
  | "alarm"
  | "wifi"
  | "power";

export type Capability = {
  level: CapabilityLevel;
  /** Plain-language explanation shown to the user when it is not "supported". */
  note?: string;
};

export function capability(key: CapabilityKey, device: DeviceProfile): Capability {
  const native = device.surface === "native";
  switch (key) {
    case "flashlight":
      if (native) return { level: "supported" };
      if (!device.secureContext || !device.hasCamera)
        return {
          level: "unsupported",
          note: "Torch control needs camera access over a secure connection.",
        };
      if (device.platform === "ios")
        return {
          level: "unsupported",
          note: "iOS does not let any browser app control the torch. Use Control Centre (swipe down from the top-right) instead.",
        };
      if (device.platform === "android")
        return {
          level: "limited",
          note: "Torch control works on most Android browsers, but only while camera access is allowed.",
        };
      return { level: "unsupported", note: "This device has no controllable torch." };
    case "brightness":
      if (native) return { level: "limited", note: "Native builds can adjust app brightness." };
      return {
        level: "unsupported",
        note: "Browsers are not allowed to change system screen brightness. Use your phone's quick-settings brightness slider.",
      };
    case "volume":
      if (native) return { level: "supported" };
      return {
        level: "unsupported",
        note: "Browsers cannot change the phone's media volume. Use the volume buttons, or I can change the volume of what I'm playing.",
      };
    case "call":
      return {
        level: device.platform === "desktop" ? "limited" : "supported",
        note:
          device.platform === "desktop"
            ? "On a computer the number opens in whichever calling app is installed."
            : undefined,
      };
    case "messages":
      return { level: device.platform === "desktop" ? "limited" : "supported" };
    case "contacts":
      if (device.hasContactPicker) return { level: "supported" };
      return {
        level: "unsupported",
        note: "This browser has no contact picker, so the number has to be typed or dictated.",
      };
    case "location":
      if (!device.hasGeolocation || !device.secureContext)
        return { level: "unsupported", note: "Location needs a secure connection." };
      return { level: "supported" };
    case "maps":
      return { level: "supported" };
    case "camera":
      return device.hasCamera
        ? { level: "supported" }
        : { level: "unsupported", note: "No camera was found on this device." };
    case "settings":
      if (native) return { level: "limited" };
      return {
        level: "unsupported",
        note: "Web apps cannot open Android or iOS system settings directly.",
      };
    case "apps":
      // Deep links work on every platform; whether the app is installed is only
      // known once the link is tried, so this is "limited" outside native.
      return native
        ? { level: "supported" }
        : {
            level: "limited",
            note: "I can open an app through its link. If it isn't installed, the website opens instead.",
          };
    case "share":
      if (native) return { level: "supported" };
      return typeof navigator !== "undefined" && typeof navigator.share === "function"
        ? { level: "supported" }
        : {
            level: "limited",
            note: "This browser has no system share sheet, so I'll open the app with your text ready to paste.",
          };
    case "alarm":
      if (native) return { level: "supported" };
      return {
        level: "limited",
        note: "A web app can't create a real phone alarm. I can open your clock app, or run a timer while BQ Sqwad AI stays open.",
      };
    case "wifi":
      if (native && device.platform === "android") return { level: "limited" };
      return {
        level: "unsupported",
        note: "Android and iOS block apps from switching Wi-Fi on or off. Use quick settings for that.",
      };
    case "power":
      return {
        level: "unsupported",
        note: "Your phone does not allow BQ Sqwad AI to power off the device. Hold the power button instead.",
      };
  }
}

export function describeDevice(device: DeviceProfile): string {
  const platform =
    device.platform === "android"
      ? "Android"
      : device.platform === "ios"
        ? "iPhone / iPad"
        : device.platform === "desktop"
          ? "Desktop"
          : "Unknown device";
  const surface =
    device.surface === "native"
      ? "native app"
      : device.surface === "pwa"
        ? "installed app"
        : device.browser;
  return `${platform} · ${surface}`;
}
