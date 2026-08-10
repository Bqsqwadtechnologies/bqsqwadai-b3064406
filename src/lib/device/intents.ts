/**
 * Structured device intents.
 *
 * The assistant never executes free-form commands. It can only ask for one of
 * the intents below, each with declared parameters, permissions, confirmation
 * rules and the capability it depends on.
 */
import type { CapabilityKey } from "./capabilities";

export type DeviceIntentType =
  | "FLASHLIGHT_ON"
  | "FLASHLIGHT_OFF"
  | "BRIGHTNESS_SET"
  | "CALL_NUMBER"
  | "CALL_CONTACT"
  | "OPEN_MESSAGES"
  | "GET_CURRENT_LOCATION"
  | "OPEN_MAP"
  | "SEARCH_NEARBY"
  | "GET_DIRECTIONS"
  | "OPEN_CAMERA"
  | "OPEN_SETTINGS";

export type DeviceIntent = {
  type: DeviceIntentType;
  /** Percentage 0-100 for BRIGHTNESS_SET. */
  level?: number;
  /** Raw phone number for CALL_NUMBER. */
  number?: string;
  /** Contact name for CALL_CONTACT. */
  contact?: string;
  /** Message body for OPEN_MESSAGES. */
  message?: string;
  /** Place name, address or category. */
  place?: string;
  /** Settings area hint for OPEN_SETTINGS. */
  area?: string;
};

export type IntentSpec = {
  label: string;
  capability: CapabilityKey;
  /** Sensitive or irreversible enough to need an explicit tap. */
  requiresConfirmation: boolean;
  permission?: "camera" | "location" | "contacts";
};

export const INTENT_SPECS: Record<DeviceIntentType, IntentSpec> = {
  FLASHLIGHT_ON: { label: "Turn on the torch", capability: "flashlight", requiresConfirmation: false, permission: "camera" },
  FLASHLIGHT_OFF: { label: "Turn off the torch", capability: "flashlight", requiresConfirmation: false, permission: "camera" },
  BRIGHTNESS_SET: { label: "Change screen brightness", capability: "brightness", requiresConfirmation: false },
  CALL_NUMBER: { label: "Place a call", capability: "call", requiresConfirmation: true },
  CALL_CONTACT: { label: "Call a contact", capability: "contacts", requiresConfirmation: true, permission: "contacts" },
  OPEN_MESSAGES: { label: "Write a text message", capability: "messages", requiresConfirmation: true },
  GET_CURRENT_LOCATION: { label: "Find your location", capability: "location", requiresConfirmation: true, permission: "location" },
  OPEN_MAP: { label: "Open a map", capability: "maps", requiresConfirmation: false },
  SEARCH_NEARBY: { label: "Search near you", capability: "location", requiresConfirmation: true, permission: "location" },
  GET_DIRECTIONS: { label: "Get directions", capability: "location", requiresConfirmation: true, permission: "location" },
  OPEN_CAMERA: { label: "Open the camera", capability: "camera", requiresConfirmation: false },
  OPEN_SETTINGS: { label: "Open phone settings", capability: "settings", requiresConfirmation: false },
};

export type DeviceActionStatus =
  | "EXECUTED"
  | "OPENED_SYSTEM_INTERFACE"
  | "REQUIRES_PERMISSION"
  | "NOT_SUPPORTED"
  | "FAILED"
  | "CANCELLED"
  | "AWAITING_CONFIRMATION";

export type NearbyPlace = {
  name: string;
  address?: string;
  lat: number;
  lon: number;
  distanceKm: number;
  category?: string;
  openingHours?: string;
};

export type DeviceActionResult = {
  status: DeviceActionStatus;
  /** Short, honest sentence shown to the user. */
  message: string;
  coords?: { lat: number; lon: number; accuracy?: number };
  address?: string;
  destination?: { name: string; lat: number; lon: number };
  route?: { distanceKm: number; durationMin: number };
  places?: NearbyPlace[];
  navigationUrl?: string;
};

/** Nigerian + international phone number normalisation. */
export function normalisePhone(raw: string): string | null {
  const cleaned = raw.replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  const digits = cleaned.replace(/\D/g, "");
  if (cleaned.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? cleaned : null;
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

const NEARBY_CATEGORIES: Array<{ match: RegExp; place: string }> = [
  { match: /hospital|clinic|medical/i, place: "hospital" },
  { match: /pharmac|chemist|drug store/i, place: "pharmacy" },
  { match: /atm|cash machine|cash point/i, place: "atm" },
  { match: /bank/i, place: "bank" },
  { match: /petrol|fuel|gas station|filling station/i, place: "fuel" },
  { match: /restaurant|food|eat|place to eat/i, place: "restaurant" },
  { match: /hotel|lodge/i, place: "hotel" },
  { match: /police/i, place: "police" },
  { match: /supermarket|grocer|market/i, place: "supermarket" },
  { match: /school/i, place: "school" },
  { match: /church|mosque/i, place: "place_of_worship" },
];

/**
 * Local intent recognition. Simple device commands must not pay for a round
 * trip to the model, so the obvious phrasings are matched on-device and run
 * immediately. Anything ambiguous falls through to the AI Agent.
 */
export function parseDeviceIntent(input: string): DeviceIntent | null {
  const text = input.trim().toLowerCase();
  if (!text || text.length > 200) return null;

  // --- torch -------------------------------------------------------------
  if (/\b(flash ?light|torch)\b/.test(text)) {
    if (/\b(off|out|kill|stop|disable|switch off|turn off)\b/.test(text))
      return { type: "FLASHLIGHT_OFF" };
    if (/\b(on|enable|start|switch on|turn on|light up)\b/.test(text)) return { type: "FLASHLIGHT_ON" };
  }

  // --- brightness --------------------------------------------------------
  if (/bright(ness)?|dim(mer)?|screen light/.test(text)) {
    const pct = text.match(/(\d{1,3})\s*%/) ?? text.match(/to\s+(\d{1,3})\b/);
    if (pct?.[1]) return { type: "BRIGHTNESS_SET", level: Math.min(100, Number(pct[1])) };
    if (/max(imum)?|full|highest|brightest/.test(text)) return { type: "BRIGHTNESS_SET", level: 100 };
    if (/min(imum)?|lowest|darkest/.test(text)) return { type: "BRIGHTNESS_SET", level: 10 };
    if (/reduce|lower|down|less|dim/.test(text)) return { type: "BRIGHTNESS_SET", level: 30 };
    if (/increase|raise|up|more|brighter/.test(text)) return { type: "BRIGHTNESS_SET", level: 80 };
  }

  // --- calls -------------------------------------------------------------
  const call = text.match(/^(?:please\s+)?(?:can you\s+)?(?:call|dial|ring|phone)\s+(.+)$/);
  if (call?.[1]) {
    const target = call[1].replace(/\bfor me\b|\bplease\b/g, "").trim();
    const number = normalisePhone(target);
    if (number && /\d/.test(target)) return { type: "CALL_NUMBER", number };
    if (target.length >= 2 && target.length <= 40) return { type: "CALL_CONTACT", contact: target };
  }

  // --- messages ----------------------------------------------------------
  const sms = text.match(/^(?:text|message|sms)\s+([a-z0-9+\s]{2,40}?)\s+(?:that|saying|:)\s+(.+)$/);
  if (sms?.[1] && sms[2]) {
    const number = normalisePhone(sms[1]);
    return {
      type: "OPEN_MESSAGES",
      ...(number && /\d/.test(sms[1]) ? { number } : { contact: sms[1].trim() }),
      message: input.trim().slice(input.toLowerCase().indexOf(sms[2])),
    };
  }

  // --- location ----------------------------------------------------------
  if (/^(where am i|where i am|show me (my|where i am)|what.s my location|my location)\b/.test(text))
    return { type: "GET_CURRENT_LOCATION" };
  if (/show me (my )?location|share my location|current location/.test(text))
    return { type: "GET_CURRENT_LOCATION" };

  // --- nearby ------------------------------------------------------------
  if (/(near(est|by)?( me)?|closest|around me|close to me)/.test(text)) {
    for (const entry of NEARBY_CATEGORIES) {
      if (entry.match.test(text)) return { type: "SEARCH_NEARBY", place: entry.place };
    }
    if (/what.s near me|what is near me/.test(text)) return { type: "SEARCH_NEARBY", place: "any" };
  }

  // --- directions --------------------------------------------------------
  const dir = text.match(
    /^(?:give me |get me )?(?:directions? to|navigate to|take me to|route to|how do i get to)\s+(.+)$/,
  );
  if (dir?.[1]) return { type: "GET_DIRECTIONS", place: dir[1].trim() };

  // --- map ---------------------------------------------------------------
  const map = text.match(/^(?:show me|open|find)\s+(?:the\s+)?(?:map of|map for)\s+(.+)$/);
  if (map?.[1]) return { type: "OPEN_MAP", place: map[1].trim() };

  // --- camera ------------------------------------------------------------
  if (/^(open|start|launch)\s+(my\s+)?camera\b/.test(text)) return { type: "OPEN_CAMERA" };

  // --- settings ----------------------------------------------------------
  if (/^open\s+(my\s+)?(phone\s+)?settings\b/.test(text)) return { type: "OPEN_SETTINGS" };

  return null;
}

export function summariseIntent(intent: DeviceIntent): string {
  switch (intent.type) {
    case "BRIGHTNESS_SET":
      return `Set brightness to ${intent.level ?? 50}%`;
    case "CALL_NUMBER":
      return `Call ${intent.number}`;
    case "CALL_CONTACT":
      return `Call ${intent.contact}`;
    case "OPEN_MESSAGES":
      return `Text ${intent.contact ?? intent.number ?? "someone"}`;
    case "SEARCH_NEARBY":
      return `Find ${intent.place === "any" ? "places" : intent.place} near you`;
    case "GET_DIRECTIONS":
      return `Directions to ${intent.place}`;
    case "OPEN_MAP":
      return `Map of ${intent.place}`;
    default:
      return INTENT_SPECS[intent.type].label;
  }
}