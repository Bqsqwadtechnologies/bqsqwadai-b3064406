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
import { findNearby, findPlace, lookupAddress, planRoute } from "@/lib/places.functions";

/* ------------------------------------------------------------------ torch */

type TorchTrack = MediaStreamTrack & {
  applyConstraints: (constraints: MediaTrackConstraints) => Promise<void>;
};

let torchStream: MediaStream | null = null;
let torchOn = false;

export function isTorchOn(): boolean {
  return torchOn;
}

async function setTorch(on: boolean): Promise<DeviceActionResult> {
  try {
    if (!on) {
      if (!torchStream) {
        return {
          status: "EXECUTED",
          message: "The torch is already off — nothing to turn off.",
        };
      }
      const track = torchStream.getVideoTracks()[0] as TorchTrack | undefined;
      if (track) {
        try {
          await track.applyConstraints({
            advanced: [{ torch: false } as unknown as MediaTrackConstraintSet],
          });
        } catch {
          /* stopping the track below switches the LED off anyway */
        }
      }
      torchStream.getTracks().forEach((t) => t.stop());
      torchStream = null;
      torchOn = false;
      return { status: "EXECUTED", message: "Torch is now off." };
    }

    if (!torchStream) {
      torchStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
    }
    const track = torchStream.getVideoTracks()[0] as TorchTrack | undefined;
    if (!track) throw new Error("No camera track available.");
    const caps = track.getCapabilities?.() as unknown as { torch?: boolean } | undefined;
    if (!caps || caps.torch !== true) {
      torchStream.getTracks().forEach((t) => t.stop());
      torchStream = null;
      return {
        status: "NOT_SUPPORTED",
        message:
          "This device's camera does not expose torch control to the app. You can switch the torch on from your phone's quick settings.",
      };
    }
    await track.applyConstraints({
      advanced: [{ torch: true } as unknown as MediaTrackConstraintSet],
    });
    torchOn = true;
    return { status: "EXECUTED", message: "Torch is now on." };
  } catch (error) {
    torchStream?.getTracks().forEach((t) => t.stop());
    torchStream = null;
    torchOn = false;
    const name = (error as { name?: string } | null)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return {
        status: "REQUIRES_PERMISSION",
        message:
          "Camera permission is needed to control the torch. Allow camera access and ask me again.",
      };
    }
    return {
      status: "FAILED",
      message:
        error instanceof Error
          ? `The torch could not be changed: ${error.message}`
          : "The torch could not be changed.",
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
  try {
    const coords = await currentPosition();
    lastFix = { coords, at: Date.now() };
    return { coords };
  } catch (error) {
    const code = (error as GeolocationPositionError | null)?.code;
    if (code === 1) {
      return {
        status: "REQUIRES_PERMISSION",
        message:
          "Location permission is off, so I can't tell where you are. Turn location on for BQ Sqwad AI in your browser or phone settings, then ask me again — I won't keep asking.",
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
  const manager = (navigator as unknown as {
    contacts?: {
      select: (
        props: string[],
        options?: { multiple?: boolean },
      ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
    };
  }).contacts;
  if (!manager) return null;
  const picked = await manager.select(["name", "tel"], { multiple: false });
  const entry = picked[0];
  const number = entry?.tel?.[0];
  if (!entry || !number) return null;
  return { name: entry.name?.[0] ?? "Contact", number };
}

/* -------------------------------------------------------------- execution */

export async function executeIntent(
  intent: DeviceIntent,
  device: DeviceProfile = detectDevice(),
): Promise<DeviceActionResult> {
  const result = await run(intent, device);
  logActivity({ intent: intent.type, label: summariseIntent(intent), status: result.status });
  return result;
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
      const opened = openSystemUrl(`tel:${number}`);
      return opened
        ? {
            status: "OPENED_SYSTEM_INTERFACE",
            message: `I opened your phone dialler with ${number}. Press the call button to connect — apps aren't allowed to dial for you.`,
          }
        : { status: "FAILED", message: "Your phone dialler could not be opened." };
    }

    case "CALL_CONTACT": {
      try {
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
      return {
        status: "NOT_SUPPORTED",
        message:
          "Web apps can't open Android or iOS system settings. Swipe down for quick settings, or open the Settings app yourself.",
      };
  }
}

async function locationIntent(intent: DeviceIntent): Promise<DeviceActionResult> {
  // A place lookup that names a destination does not need your GPS.
  if (intent.type === "OPEN_MAP" && intent.place) {
    const { place, error } = await findPlace({ data: { query: intent.place } });
    if (!place) {
      return { status: "FAILED", message: error ?? `I couldn't find "${intent.place}" on the map.` };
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
    return { status: "FAILED", message: "Tell me where you want to go and I'll work out the route." };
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