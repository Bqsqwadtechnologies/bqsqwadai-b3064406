/**
 * DeviceActionBridge — the single seam between BQ Sqwad AI and a real native
 * layer.
 *
 * When the app runs as a native Android/iOS shell (Capacitor or a WebView that
 * injects `window.BQNative`), the bridge is present and the Device Action
 * Engine routes actions through it. In a browser or installed PWA the bridge is
 * absent and the engine uses supported web APIs, otherwise it says honestly
 * that the environment does not allow the action. Nothing here ever fakes a
 * result: every method resolves with what the OS actually reported.
 */

export type BridgeOutcome = {
  ok: boolean;
  /** Optional detail from the native layer, shown to the user as-is. */
  message?: string;
  /** True when the OS refused because a permission is missing. */
  permissionRequired?: boolean;
};

export type NativePermission =
  | "camera"
  | "location"
  | "contacts"
  | "microphone"
  | "notifications"
  | "phone"
  | "sms"
  | "settings";

/**
 * The contract a native shell must implement. Every member is optional so a
 * partial native build degrades to web fallbacks instead of breaking.
 */
export type DeviceActionBridge = {
  readonly platform?: "android" | "ios";
  turnFlashlightOn?: () => Promise<BridgeOutcome>;
  turnFlashlightOff?: () => Promise<BridgeOutcome>;
  /** 0-100. */
  setBrightness?: (level: number) => Promise<BridgeOutcome>;
  /** 0-100 media volume. */
  setVolume?: (level: number) => Promise<BridgeOutcome>;
  makeCall?: (number: string) => Promise<BridgeOutcome>;
  sendSms?: (number: string, message: string) => Promise<BridgeOutcome>;
  findContact?: (name: string) => Promise<Array<{ name: string; number: string }>>;
  openApp?: (app: string, url?: string) => Promise<BridgeOutcome>;
  openMaps?: (query: string) => Promise<BridgeOutcome>;
  openSettings?: (area?: string) => Promise<BridgeOutcome>;
  setAlarm?: (hour: number, minute: number, label?: string) => Promise<BridgeOutcome>;
  setTimer?: (seconds: number, label?: string) => Promise<BridgeOutcome>;
  setWifi?: (on: boolean) => Promise<BridgeOutcome>;
  powerOff?: () => Promise<BridgeOutcome>;
  getLocation?: () => Promise<{ lat: number; lon: number; accuracy?: number }>;
  requestPermission?: (permission: NativePermission) => Promise<"granted" | "denied" | "prompt">;
  hasPermission?: (permission: NativePermission) => Promise<"granted" | "denied" | "prompt">;
  notify?: (title: string, body: string) => Promise<BridgeOutcome>;
};

type BridgeHost = {
  BQNative?: DeviceActionBridge;
  Capacitor?: { Plugins?: { BQDeviceActions?: DeviceActionBridge } };
};

/** Returns the native bridge when one is really installed, otherwise null. */
export function deviceBridge(): DeviceActionBridge | null {
  if (typeof window === "undefined") return null;
  const host = window as unknown as BridgeHost;
  return host.BQNative ?? host.Capacitor?.Plugins?.BQDeviceActions ?? null;
}

export function hasBridge(): boolean {
  return deviceBridge() !== null;
}

/** True when the native layer really implements this capability. */
export function bridgeSupports(method: keyof DeviceActionBridge): boolean {
  const bridge = deviceBridge();
  return typeof bridge?.[method] === "function";
}

/** Calls a bridge method defensively — a throwing native layer never crashes the UI. */
export async function callBridge(
  run: (bridge: DeviceActionBridge) => Promise<BridgeOutcome>,
): Promise<BridgeOutcome | null> {
  const bridge = deviceBridge();
  if (!bridge) return null;
  try {
    return await run(bridge);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "The device rejected the action.",
    };
  }
}
