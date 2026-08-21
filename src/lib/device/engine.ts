/**
 * Device Action Engine.
 *
 * The single place where a structured intent turns into a real device action.
 * Rules that are never bent:
 *  1. Capability is checked before anything is attempted.
 *  2. Permission is requested through the real browser/OS prompt.
 *  3. The result reports what actually happened — EXECUTED only when the
 *     device state truly changed.
 */
import { capability, detectDevice, type DeviceProfile } from "./capabilities";
import {
  INTENT_SPECS,
  normalisePhone,
  summariseIntent,
  type DeviceActionResult,
  type DeviceIntent,
} from "./intents";
import { logActivity } from "./activity-log";
import { callBridge, bridgeSupports, deviceBridge } from "./bridge";
import { checkPermission, permissionHelp, recordPermission } from "./permissions";
import { readTrust } from "./trust";
import { KNOWN_APPS, parseDeviceIntent } from "./intents";
import { newActionId, saveAction, updateAction, type ActionState } from "./action-store";
import { findNearby, findPlace, lookupAddress, planRoute } from "@/lib/places.functions";

/* ------------------------------------------------------------------ torch */

type TorchTrack = MediaStreamTrack & {
  applyConstraints: (constraints: MediaTrackConstraints) => Promise<void>;
};

let torchStream: MediaStream | null = null;
let activeTrack: TorchTrack | null = null;
let torchOn = false;
let torchListeners: Array<(on: boolean) => void> = [];

export function registerActiveTrack(track: MediaStreamTrack | null) {
  activeTrack = track as TorchTrack | null;
  if (track) {
    // Check initial state
    const settings = track.getSettings?.() as unknown as { torch?: boolean } | undefined;
    if (settings?.torch !== undefined && settings.torch !== torchOn) {
      torchOn = settings.torch;
      torchListeners.forEach(l => l(torchOn));
    }
  }
}

export function onTorchChange(listener: (on: boolean) => void) {
  torchListeners.push(listener);
  return () => {
    torchListeners = torchListeners.filter(l => l !== listener);
  };
}


export function isTorchOn(): boolean {
  return torchOn;
}

async function setTorch(on: boolean): Promise<DeviceActionResult> {
  // A native shell owns the real camera/torch API; use it when it exists.
  if (bridgeSupports(on ? "turnFlashlightOn" : "turnFlashlightOff")) {
    const outcome = await callBridge((bridge) =>
      on ? bridge.turnFlashlightOn!() : bridge.turnFlashlightOff!(),
    );
    if (outcome) {
      torchOn = outcome.ok ? on : torchOn;
      if (outcome.ok) return { status: "EXECUTED", message: `Torch is now ${on ? "on" : "off"}.` };
      if (outcome.permissionRequired) {
        recordPermission("camera", "denied");
        return { status: "REQUIRES_PERMISSION", message: permissionHelp("camera") };
      }
      return {
        status: "FAILED",
        message: outcome.message ?? "Your phone refused the torch change.",
      };
    }
  }

  // Web fallback using the MediaStreamTrack constraints
  try {
    if (!on) {
      if (!torchOn) {
        return { status: "EXECUTED", message: "The torch is already off." };
      }
      
      const track = (activeTrack || torchStream?.getVideoTracks()[0]) as TorchTrack | undefined;

      if (track) {
        try {
          await track.applyConstraints({
            advanced: [{ torch: false } as unknown as MediaTrackConstraintSet],
          });
        } catch { /* LED off on track stop */ }
      }
      
      if (torchStream) {
        torchStream.getTracks().forEach((t) => t.stop());
        torchStream = null;
      }
      
      torchOn = false;
      torchListeners.forEach(l => l(false));
      return { status: "EXECUTED", message: "Torch is now off." };
    }

    if (torchOn) {
      return { status: "EXECUTED", message: "The torch is already on." };
    }

    let track = activeTrack as TorchTrack | undefined;
    if (!track) {
      if (!torchStream) {
        torchStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
      }
      track = torchStream.getVideoTracks()[0] as TorchTrack | undefined;
    }


    if (!track) throw new Error("No camera track available.");
    
    // Check for torch capability
    const caps = track.getCapabilities?.() as unknown as { torch?: boolean } | undefined;
    if (!caps || caps.torch !== true) {
      if (torchStream) {
        torchStream.getTracks().forEach((t) => t.stop());
        torchStream = null;
      }
      return {
        status: "NOT_SUPPORTED",
        message: "This device's camera does not expose torch control to the browser. Please use your phone's quick settings.",
      };
    }

    await track.applyConstraints({
      advanced: [{ torch: true } as unknown as MediaTrackConstraintSet],
    });
    
    torchOn = true;
    torchListeners.forEach(l => l(true));
    recordPermission("camera", "granted");
    return { status: "EXECUTED", message: "Torch is now on." };
  } catch (error) {
    if (torchStream) {
      torchStream.getTracks().forEach((t) => t.stop());
      torchStream = null;
    }
    torchOn = false;
    torchListeners.forEach(l => l(false));
    const name = (error as { name?: string } | null)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      recordPermission("camera", "denied");
      return {
        status: "REQUIRES_PERMISSION",
        message: "Camera permission is needed for torch control. Allow camera access and ask again.",
      };
    }
    return {
      status: "FAILED",
      message: "The torch could not be switched on. Check if another app is using the camera.",
    };
  }
}


/* --------------------------------------------------------------- location */

export type Coords = { lat: number; lon: number; accuracy?: number };

let lastFix: { coords: Coords; at: number } | null = null;

function currentPosition(): Promise<Coords> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      (error) => reject(error),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

/** Single-shot location read. Nothing is tracked in the background. */
async function getLocation(): Promise<{ coords: Coords } | DeviceActionResult> {
  if (lastFix && Date.now() - lastFix.at < 60_000) return { coords: lastFix.coords };
  // Native builds have a more accurate fused-location provider.
  const bridge = deviceBridge();
  if (bridge?.getLocation) {
    try {
      const coords = await bridge.getLocation();
      lastFix = { coords, at: Date.now() };
      recordPermission("location", "granted");
      return { coords };
    } catch {
      /* fall back to the web geolocation API below */
    }
  }
  try {
    const coords = await currentPosition();
    lastFix = { coords, at: Date.now() };
    recordPermission("location", "granted");
    return { coords };
  } catch (error) {
    const code = (error as GeolocationPositionError | null)?.code;
    if (code === 1) {
      recordPermission("location", "denied");
      return {
        status: "REQUIRES_PERMISSION",
        message: permissionHelp("location"),
      };
    }
    if (code === 3) {
      return {
        status: "FAILED",
        message: "Your device took too long to get a GPS fix. Try again outdoors or near a window.",
      };
    }
    return { status: "FAILED", message: "Your location is unavailable on this device right now." };
  }
}

function isResult(value: unknown): value is DeviceActionResult {
  return typeof value === "object" && value !== null && "status" in value;
}

export function mapsUrl(lat: number, lon: number, label?: string): string {
  const query = label ? `${lat},${lon}(${encodeURIComponent(label)})` : `${lat},${lon}`;
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function directionsUrl(from: Coords | null, to: { lat: number; lon: number }): string {
  const origin = from ? `&origin=${from.lat},${from.lon}` : "";
  return `https://www.google.com/maps/dir/?api=1${origin}&destination=${to.lat},${to.lon}&travelmode=driving`;
}

/* ---------------------------------------------------------------- dialing */

function openSystemUrl(url: string): boolean {
  try {
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } catch {
    return false;
  }
}

export async function pickContact(): Promise<{ name: string; number: string } | null> {
  const manager = (
    navigator as unknown as {
      contacts?: {
        select: (
          props: string[],
          options?: { multiple?: boolean },
        ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    }
  ).contacts;
  if (!manager) return null;
  const picked = await manager.select(["name", "tel"], { multiple: false });
  const entry = picked[0];
  const number = entry?.tel?.[0];
  if (!entry || !number) return null;
  return { name: entry.name?.[0] ?? "Contact", number };
}

/* -------------------------------------------------------------- execution */

const STATE_FOR_STATUS: Record<DeviceActionResult["status"], ActionState> = {
  EXECUTED: "completed",
  OPENED_SYSTEM_INTERFACE: "completed",
  REQUIRES_PERMISSION: "pending_permission",
  REQUIRES_CONFIRMATION: "authorized",
  NOT_SUPPORTED: "unsupported",
  FAILED: "failed",
  CANCELLED: "cancelled",
  AWAITING_CONFIRMATION: "authorized",
};

/**
 * The one entry point every BQ Sqwad AI interface uses — chat, voice, live
 * camera and the companion. It records the action, executes it, then reports
 * only what the device actually did.
 */
export async function executeIntent(
  intent: DeviceIntent,
  device: DeviceProfile = detectDevice(),
): Promise<DeviceActionResult> {
  const id = newActionId();
  const label = summariseIntent(intent);
  saveAction({ id, at: new Date().toISOString(), state: "processing", label, intent });
  let result: DeviceActionResult;
  try {
    result = await run(intent, device);
  } catch (error) {
    result = {
      status: "FAILED",
      message:
        error instanceof Error
          ? error.message
          : "The action could not be completed on this device.",
    };
  }
  updateAction(id, {
    state: STATE_FOR_STATUS[result.status],
    message: result.message,
    ...(result.status === "REQUIRES_PERMISSION"
      ? { awaiting: INTENT_SPECS[intent.type].permission ?? "device" }
      : {}),
  });
  logActivity({ intent: intent.type, label, status: result.status });
  return result;
}

/**
 * Shared natural-language entry point for the voice, live and companion
 * surfaces: recognises a device command locally and executes it, or returns
 * null so the request continues to the AI Agent as a normal question.
 */
export async function runDeviceCommand(
  text: string,
): Promise<{ intent: DeviceIntent; result: DeviceActionResult } | null> {
  const intent = parseDeviceIntent(text);
  if (!intent) return null;
  const result = await executeIntent(intent);
  return { intent, result };
}

/**
 * Whether this intent may run straight away. Sensitive intents need a tap unless
 * the user switched on Direct Actions (and, for calls/messages, direct calling).
 */
export function canRunWithoutConfirmation(intent: DeviceIntent): boolean {
  const spec = INTENT_SPECS[intent.type];
  if (!spec.requiresConfirmation) return true;
  const trust = readTrust();
  if (!trust.directActions) return false;
  const reachesSomeoneElse =
    intent.type === "CALL_NUMBER" ||
    intent.type === "CALL_CONTACT" ||
    intent.type === "OPEN_MESSAGES" ||
    intent.type === "SHARE_CONTENT";
  if (reachesSomeoneElse) return trust.directCalls;
  return spec.trustable === true;
}

async function run(intent: DeviceIntent, device: DeviceProfile): Promise<DeviceActionResult> {
  const spec = INTENT_SPECS[intent.type];
  const cap = capability(spec.capability, device);
  if (cap.level === "unsupported") {
    return {
      status: "NOT_SUPPORTED",
      message:
        cap.note ??
        `${spec.label} isn't something this device lets the app do. I won't pretend otherwise.`,
    };
  }

  switch (intent.type) {
    case "FLASHLIGHT_ON":
      return setTorch(true);
    case "FLASHLIGHT_OFF":
      return setTorch(false);

    case "BRIGHTNESS_SET":
      if (bridgeSupports("setBrightness")) {
        const outcome = await callBridge((bridge) =>
          bridge.setBrightness!(Math.max(0, Math.min(100, intent.level ?? 50))),
        );
        if (outcome?.ok) {
          return { status: "EXECUTED", message: `Brightness set to ${intent.level ?? 50}%.` };
        }
        if (outcome) {
          return {
            status: outcome.permissionRequired ? "REQUIRES_PERMISSION" : "FAILED",
            message: outcome.permissionRequired
              ? permissionHelp("settings")
              : (outcome.message ?? "Your phone refused the brightness change."),
          };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message: `I can't change your screen brightness${
          intent.level !== undefined ? ` to ${intent.level}%` : ""
        } from the app — phones block that for web apps. Swipe down from the top of your screen and use the brightness slider in quick settings.`,
      };

    case "CALL_NUMBER": {
      const number = intent.number ? normalisePhone(intent.number) : null;
      if (!number) {
        return { status: "FAILED", message: "That doesn't look like a valid phone number." };
      }
      return dialNumber(number);
    }

    case "VOLUME_SET": {
      const level = Math.max(0, Math.min(100, intent.level ?? 50));
      if (bridgeSupports("setVolume")) {
        const outcome = await callBridge((bridge) => bridge.setVolume!(level));
        if (outcome?.ok) {
          return {
            status: "EXECUTED",
            message: level === 0 ? "Volume is muted." : `Media volume set to ${level}%.`,
          };
        }
        if (outcome) {
          return {
            status: outcome.permissionRequired ? "REQUIRES_PERMISSION" : "FAILED",
            message:
              outcome.message ?? "Your phone refused the volume change — Do Not Disturb may be on.",
          };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message:
          "I can't change your phone's volume from the web app — use the volume buttons. I can still change how loudly I speak in Settings → Voice.",
      };
    }

    case "EMERGENCY_CALL": {
      // An emergency number is NEVER dialled automatically: it is placed in the
      // dialler and the user presses call, exactly as Android and iOS require.
      const number = intent.number ?? "112";
      const opened = openSystemUrl(`tel:${number}`);
      return opened
        ? {
            status: "OPENED_SYSTEM_INTERFACE",
            message: `I've put ${number} in your dialler — press call to reach emergency services. If you can't dial, ask someone nearby to help right now.`,
          }
        : {
            status: "FAILED",
            message: `I could not open your dialler. Dial ${number} from your phone app now.`,
          };
    }

    default:
      return run2(intent, device);
  }
}

/** Shared dialling path for a validated number. */
async function dialNumber(number: string): Promise<DeviceActionResult> {
  {
      // Direct dialling only when a native layer exposes it AND the user turned
      // Direct Actions on. Otherwise the OS dialler stays in charge.
      if (bridgeSupports("makeCall") && readTrust().directCalls) {
        const outcome = await callBridge((bridge) => bridge.makeCall!(number));
        if (outcome?.ok) return { status: "EXECUTED", message: `Calling ${number}.` };
        if (outcome?.permissionRequired) {
          recordPermission("phone", "denied");
          return { status: "REQUIRES_PERMISSION", message: permissionHelp("phone") };
        }
      }
      const opened = openSystemUrl(`tel:${number}`);
      return opened
        ? {
            status: "OPENED_SYSTEM_INTERFACE",
            message: `I opened your phone dialler with ${number}. Press the call button to connect — apps aren't allowed to dial for you.`,
          }
        : { status: "FAILED", message: "Your phone dialler could not be opened." };
  }
}

async function run2(intent: DeviceIntent, device: DeviceProfile): Promise<DeviceActionResult> {
  switch (intent.type) {
    case "CALL_CONTACT": {
      try {
        // Native contact lookup by name: only the matching entries are read,
        // and nothing is ever uploaded off the device.
        if (bridgeSupports("findContact") && intent.contact) {
          const bridge = deviceBridge()!;
          const matches = (await bridge.findContact!(intent.contact)).filter((m) =>
            Boolean(normalisePhone(m.number)),
          );
          recordPermission("contacts", matches.length >= 0 ? "granted" : "denied");
          if (matches.length === 0) {
            return {
              status: "FAILED",
              message: `I couldn't find a saved contact called "${intent.contact}" with a phone number. Give me the number and I'll dial it.`,
            };
          }
          if (matches.length > 1) {
            return {
              status: "FAILED",
              message: `Which ${intent.contact}? I found ${matches.length} saved contacts with that name — pick the right one and I'll call straight away.`,
              contactChoices: matches.slice(0, 6).map((m) => ({
                name: m.name,
                number: normalisePhone(m.number)!,
              })),
            };
          }
          const only = matches[0]!;
          const number = normalisePhone(only.number)!;
          if (bridgeSupports("makeCall") && readTrust().directCalls) {
            const outcome = await callBridge((b) => b.makeCall!(number));
            if (outcome?.ok) return { status: "EXECUTED", message: `Calling ${only.name}.` };
            if (outcome?.permissionRequired) {
              recordPermission("phone", "denied");
              return { status: "REQUIRES_PERMISSION", message: permissionHelp("phone") };
            }
          }
          const handed = openSystemUrl(`tel:${number}`);
          return handed
            ? {
                status: "OPENED_SYSTEM_INTERFACE",
                message: `I opened the dialler for ${only.name} (${number}). Press call to connect.`,
              }
            : { status: "FAILED", message: "Your phone dialler could not be opened." };
        }

        const contact = await pickContact();
        if (!contact) {
          return { status: "CANCELLED", message: "No contact was chosen, so nothing was called." };
        }
        const number = normalisePhone(contact.number);
        if (!number) {
          return { status: "FAILED", message: `${contact.name} has no usable phone number saved.` };
        }
        const opened = openSystemUrl(`tel:${number}`);
        return opened
          ? {
              status: "OPENED_SYSTEM_INTERFACE",
              message: `I opened the dialler for ${contact.name}. Press call to connect.`,
            }
          : { status: "FAILED", message: "Your phone dialler could not be opened." };
      } catch (error) {
        const name = (error as { name?: string } | null)?.name;
        if (name === "NotAllowedError") {
          return {
            status: "REQUIRES_PERMISSION",
            message: "Contacts access was declined. Tell me the number instead and I'll dial it.",
          };
        }
        return {
          status: "NOT_SUPPORTED",
          message:
            "This browser can't open your contacts. Give me the phone number and I'll open the dialler.",
        };
      }
    }

    case "OPEN_MESSAGES": {
      let target = intent.number ? normalisePhone(intent.number) : null;
      if (!target && intent.contact) {
        try {
          const contact = await pickContact();
          if (!contact) {
            return { status: "CANCELLED", message: "No contact was chosen, so nothing was sent." };
          }
          target = normalisePhone(contact.number);
        } catch {
          target = null;
        }
      }
      const body = intent.message ? `?body=${encodeURIComponent(intent.message)}` : "";
      const opened = openSystemUrl(`sms:${target ?? ""}${body}`);
      return opened
        ? {
            status: "OPENED_SYSTEM_INTERFACE",
            message: target
              ? `I opened your messaging app to ${target} with the text ready. Tap send when you're happy with it.`
              : "I opened your messaging app with the text ready — pick the person and tap send.",
          }
        : { status: "FAILED", message: "Your messaging app could not be opened." };
    }

    case "GET_CURRENT_LOCATION":
    case "OPEN_MAP":
    case "SEARCH_NEARBY":
    case "GET_DIRECTIONS":
      return locationIntent(intent);

    case "OPEN_CAMERA":
      return {
        status: "OPENED_SYSTEM_INTERFACE",
        message: "Opening the BQ live camera assistant.",
        navigationUrl: "/camera",
      };

    case "OPEN_SETTINGS":
      if (bridgeSupports("openSettings")) {
        const outcome = await callBridge((bridge) => bridge.openSettings!(intent.area));
        if (outcome?.ok) {
          return { status: "OPENED_SYSTEM_INTERFACE", message: "I opened your phone settings." };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message:
          "Web apps can't open Android or iOS system settings. Swipe down for quick settings, or open the Settings app yourself.",
      };

    case "OPEN_APP":
      return openApp(intent.app ?? "");

    case "SHARE_CONTENT":
      return shareContent(intent);

    case "SET_ALARM": {
      if (bridgeSupports("setAlarm")) {
        const outcome = await callBridge((bridge) =>
          bridge.setAlarm!(intent.hour ?? 7, intent.minute ?? 0),
        );
        if (outcome?.ok) {
          return {
            status: "EXECUTED",
            message: `Alarm set for ${String(intent.hour ?? 7).padStart(2, "0")}:${String(
              intent.minute ?? 0,
            ).padStart(2, "0")}.`,
          };
        }
        if (outcome) {
          return {
            status: "FAILED",
            message: outcome.message ?? "Your clock app refused the alarm.",
          };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message:
          "A web app can't create a real phone alarm — only your Clock app can. Open Clock and I'll tell you the time to set: " +
          `${String(intent.hour ?? 7).padStart(2, "0")}:${String(intent.minute ?? 0).padStart(2, "0")}.`,
      };
    }

    case "SET_TIMER": {
      const seconds = Math.max(1, Math.min(86_400, intent.seconds ?? 60));
      if (bridgeSupports("setTimer")) {
        const outcome = await callBridge((bridge) => bridge.setTimer!(seconds));
        if (outcome?.ok) {
          return { status: "EXECUTED", message: `Timer started for ${formatDuration(seconds)}.` };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message: `I can't start a phone timer from the web app — your Clock app owns that. Set ${formatDuration(
          seconds,
        )} in Clock, or keep BQ Sqwad AI open and I'll remind you when you ask.`,
      };
    }

    case "WIFI_TOGGLE": {
      if (bridgeSupports("setWifi")) {
        const outcome = await callBridge((bridge) => bridge.setWifi!(intent.on === true));
        if (outcome?.ok) {
          return { status: "EXECUTED", message: `Wi-Fi is now ${intent.on ? "on" : "off"}.` };
        }
        if (outcome?.permissionRequired) {
          return { status: "REQUIRES_PERMISSION", message: permissionHelp("settings") };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message:
          "Android and iOS don't let apps switch Wi-Fi on or off. Swipe down and tap the Wi-Fi tile in quick settings.",
      };
    }

    case "POWER_OFF": {
      if (bridgeSupports("powerOff")) {
        const outcome = await callBridge((bridge) => bridge.powerOff!());
        if (outcome?.ok) return { status: "EXECUTED", message: "Powering off your phone." };
        if (outcome?.permissionRequired) {
          return { status: "REQUIRES_PERMISSION", message: permissionHelp("settings") };
        }
      }
      return {
        status: "NOT_SUPPORTED",
        message:
          "Your phone does not allow BQ Sqwad AI to power off the device from this environment. Hold the power button, or use the power menu in quick settings.",
      };
    }

    default:
      return {
        status: "NOT_SUPPORTED",
        message: "I don't have a safe way to do that on this device.",
      };
  }
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  return `${(seconds / 3600).toFixed(1).replace(/\.0$/, "")} hours`;
}

/** Official deep links / web links only — no security bypasses of any kind. */
const APP_LINKS: Record<string, { deep?: string; web: string }> = {
  facebook: { deep: "fb://", web: "https://www.facebook.com/" },
  instagram: { deep: "instagram://app", web: "https://www.instagram.com/" },
  whatsapp: { deep: "whatsapp://", web: "https://web.whatsapp.com/" },
  youtube: { deep: "youtube://", web: "https://www.youtube.com/" },
  x: { deep: "twitter://", web: "https://x.com/" },
  tiktok: { deep: "snssdk1128://", web: "https://www.tiktok.com/" },
  telegram: { deep: "tg://", web: "https://web.telegram.org/" },
  maps: { web: "https://www.google.com/maps" },
  gmail: { deep: "googlegmail://", web: "https://mail.google.com/" },
  spotify: { deep: "spotify://", web: "https://open.spotify.com/" },
  linkedin: { deep: "linkedin://", web: "https://www.linkedin.com/" },
};

const SHARE_LINKS: Record<string, (text: string) => string> = {
  facebook: (text) =>
    `https://www.facebook.com/sharer/sharer.php?quote=${encodeURIComponent(text)}&u=https://bqsqwadai.com`,
  x: (text) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
  whatsapp: (text) => `https://wa.me/?text=${encodeURIComponent(text)}`,
  telegram: (text) =>
    `https://t.me/share/url?url=https://bqsqwadai.com&text=${encodeURIComponent(text)}`,
  linkedin: () => "https://www.linkedin.com/feed/",
  instagram: () => "https://www.instagram.com/",
};

async function openApp(key: string): Promise<DeviceActionResult> {
  const app = APP_LINKS[key];
  const label = KNOWN_APPS[key]?.label ?? key;
  if (!app) {
    return {
      status: "NOT_SUPPORTED",
      message: `I don't have a safe link for "${key}". Tell me the app name or website and I'll open that.`,
    };
  }
  if (bridgeSupports("openApp")) {
    const outcome = await callBridge((bridge) => bridge.openApp!(key, app.deep ?? app.web));
    if (outcome?.ok) return { status: "EXECUTED", message: `${label} is open.` };
    if (outcome && !outcome.ok) {
      return {
        status: "OPENED_SYSTEM_INTERFACE",
        message: outcome.message ?? `${label} doesn't look installed, so I opened it on the web.`,
        navigationUrl: app.web,
      };
    }
  }
  // In a browser we cannot detect installation, so we hand over the link and say
  // exactly what will happen instead of claiming the app opened.
  const opened = openSystemUrl(app.deep ?? app.web);
  return opened
    ? {
        status: "OPENED_SYSTEM_INTERFACE",
        message: `I handed ${label} to your phone. If the app is installed it opens; if not, use the web link below.`,
        navigationUrl: app.web,
      }
    : { status: "FAILED", message: `${label} could not be opened from here.` };
}

async function shareContent(intent: DeviceIntent): Promise<DeviceActionResult> {
  const text = (intent.message ?? "").trim();
  const key = intent.app ?? "";
  const label = KNOWN_APPS[key]?.label ?? "your apps";
  if (!text) {
    return {
      status: "FAILED",
      message: `Tell me what you'd like to post to ${label} and I'll prepare it.`,
    };
  }
  // System share sheet first: it is the only sanctioned way to post into an app
  // the user is already signed in to. We never automate a platform login.
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return {
        status: "OPENED_SYSTEM_INTERFACE",
        message: `I opened your share sheet with the post ready. Pick ${label} and tap post — only you can publish it.`,
      };
    } catch (error) {
      if ((error as { name?: string } | null)?.name === "AbortError") {
        return { status: "CANCELLED", message: "Sharing was cancelled, so nothing was posted." };
      }
    }
  }
  const link = SHARE_LINKS[key];
  if (!link) {
    return {
      status: "NOT_SUPPORTED",
      message: `${label} doesn't allow posting from another app. Copy your text and post it in the app — I won't pretend to publish it.`,
    };
  }
  const opened = openSystemUrl(link(text));
  return opened
    ? {
        status: "OPENED_SYSTEM_INTERFACE",
        message: `I opened ${label} with your post prepared. Tap post to publish it yourself.`,
      }
    : { status: "FAILED", message: `${label} could not be opened.` };
}

async function locationIntent(intent: DeviceIntent): Promise<DeviceActionResult> {
  // A place lookup that names a destination does not need your GPS.
  if (intent.type === "OPEN_MAP" && intent.place) {
    const { place, error } = await findPlace({ data: { query: intent.place } });
    if (!place) {
      return {
        status: "FAILED",
        message: error ?? `I couldn't find "${intent.place}" on the map.`,
      };
    }
    return {
      status: "EXECUTED",
      message: `Here is ${place.name}.`,
      destination: { name: place.name, lat: place.lat, lon: place.lon },
      ...(place.address ? { address: place.address } : {}),
      navigationUrl: mapsUrl(place.lat, place.lon, place.name),
    };
  }

  const located = await getLocation();
  if (isResult(located)) return located;
  const coords = located.coords;

  if (intent.type === "GET_CURRENT_LOCATION") {
    const { address } = await lookupAddress({ data: { lat: coords.lat, lon: coords.lon } }).catch(
      () => ({ address: null }),
    );
    return {
      status: "EXECUTED",
      message: address
        ? `You're near ${address}.`
        : `You're at ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}.`,
      coords,
      ...(address ? { address } : {}),
      navigationUrl: mapsUrl(coords.lat, coords.lon, "You are here"),
    };
  }

  if (intent.type === "SEARCH_NEARBY") {
    const { places, error } = await findNearby({
      data: { lat: coords.lat, lon: coords.lon, category: intent.place ?? "any" },
    });
    if (places.length === 0) {
      return {
        status: error ? "FAILED" : "EXECUTED",
        message:
          error ??
          `I couldn't find any ${intent.place === "any" ? "places" : intent.place} mapped within 5 km of you.`,
        coords,
      };
    }
    return {
      status: "EXECUTED",
      message: `The closest is ${places[0]!.name}, about ${places[0]!.distanceKm} km away.`,
      coords,
      places,
    };
  }

  // GET_DIRECTIONS
  if (!intent.place) {
    return {
      status: "FAILED",
      message: "Tell me where you want to go and I'll work out the route.",
    };
  }
  const { place, error } = await findPlace({
    data: { query: intent.place, near: { lat: coords.lat, lon: coords.lon } },
  });
  if (!place) {
    return { status: "FAILED", message: error ?? `I couldn't find "${intent.place}".` };
  }
  const { route } = await planRoute({
    data: { from: { lat: coords.lat, lon: coords.lon }, to: { lat: place.lat, lon: place.lon } },
  }).catch(() => ({ route: null }));
  return {
    status: "EXECUTED",
    message: route
      ? `${place.name} is about ${route.distanceKm} km away — roughly ${route.durationMin} min by car.`
      : `Here is ${place.name}. I couldn't calculate the driving time just now.`,
    coords,
    destination: { name: place.name, lat: place.lat, lon: place.lon },
    ...(place.address ? { address: place.address } : {}),
    ...(route ? { route } : {}),
    navigationUrl: directionsUrl(coords, place),
  };
}
