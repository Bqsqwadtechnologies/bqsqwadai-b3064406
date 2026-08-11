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
  | "VOLUME_SET"
  | "CALL_NUMBER"
  | "EMERGENCY_CALL"
  | "CALL_CONTACT"
  | "OPEN_MESSAGES"
  | "GET_CURRENT_LOCATION"
  | "OPEN_MAP"
  | "SEARCH_NEARBY"
  | "GET_DIRECTIONS"
  | "OPEN_CAMERA"
  | "OPEN_SETTINGS"
  | "OPEN_APP"
  | "SHARE_CONTENT"
  | "SET_ALARM"
  | "SET_TIMER"
  | "WIFI_TOGGLE"
  | "POWER_OFF";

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
  /** App key for OPEN_APP / SHARE_CONTENT, e.g. facebook, instagram, whatsapp. */
  app?: string;
  /** Alarm time (24h) for SET_ALARM. */
  hour?: number;
  minute?: number;
  /** Duration in seconds for SET_TIMER. */
  seconds?: number;
  /** On/off flag for WIFI_TOGGLE. */
  on?: boolean;
};

export type IntentSpec = {
  label: string;
  capability: CapabilityKey;
  /** Sensitive or irreversible enough to need an explicit tap. */
  requiresConfirmation: boolean;
  permission?: "camera" | "location" | "contacts" | "phone" | "sms";
  /** Low-risk actions may run without a tap when Direct Actions is enabled. */
  trustable?: boolean;
};

export const INTENT_SPECS: Record<DeviceIntentType, IntentSpec> = {
  FLASHLIGHT_ON: {
    label: "Turn on the torch",
    capability: "flashlight",
    requiresConfirmation: false,
    permission: "camera",
    trustable: true,
  },
  FLASHLIGHT_OFF: {
    label: "Turn off the torch",
    capability: "flashlight",
    requiresConfirmation: false,
    permission: "camera",
    trustable: true,
  },
  BRIGHTNESS_SET: {
    label: "Change screen brightness",
    capability: "brightness",
    requiresConfirmation: false,
    trustable: true,
  },
  VOLUME_SET: {
    label: "Change the volume",
    capability: "volume",
    requiresConfirmation: false,
    trustable: true,
  },
  CALL_NUMBER: {
    label: "Place a call",
    capability: "call",
    requiresConfirmation: true,
    permission: "phone",
  },
  EMERGENCY_CALL: {
    // Never auto-run: an emergency number always goes through the dialler with
    // the user pressing call.
    label: "Call emergency services",
    capability: "call",
    requiresConfirmation: true,
    permission: "phone",
  },
  CALL_CONTACT: {
    label: "Call a contact",
    capability: "contacts",
    requiresConfirmation: true,
    permission: "contacts",
  },
  OPEN_MESSAGES: {
    label: "Write a text message",
    capability: "messages",
    requiresConfirmation: true,
    permission: "sms",
  },
  GET_CURRENT_LOCATION: {
    label: "Find your location",
    capability: "location",
    requiresConfirmation: true,
    permission: "location",
    trustable: true,
  },
  OPEN_MAP: {
    label: "Open a map",
    capability: "maps",
    requiresConfirmation: false,
    trustable: true,
  },
  SEARCH_NEARBY: {
    label: "Search near you",
    capability: "location",
    requiresConfirmation: true,
    permission: "location",
    trustable: true,
  },
  GET_DIRECTIONS: {
    label: "Get directions",
    capability: "location",
    requiresConfirmation: true,
    permission: "location",
    trustable: true,
  },
  OPEN_CAMERA: {
    label: "Open the camera",
    capability: "camera",
    requiresConfirmation: false,
    trustable: true,
  },
  OPEN_SETTINGS: {
    label: "Open phone settings",
    capability: "settings",
    requiresConfirmation: false,
  },
  OPEN_APP: {
    label: "Open an app",
    capability: "apps",
    requiresConfirmation: false,
    trustable: true,
  },
  SHARE_CONTENT: { label: "Share something", capability: "share", requiresConfirmation: true },
  SET_ALARM: {
    label: "Set an alarm",
    capability: "alarm",
    requiresConfirmation: false,
    trustable: true,
  },
  SET_TIMER: {
    label: "Set a timer",
    capability: "alarm",
    requiresConfirmation: false,
    trustable: true,
  },
  WIFI_TOGGLE: { label: "Change Wi-Fi", capability: "wifi", requiresConfirmation: false },
  POWER_OFF: { label: "Power off the phone", capability: "power", requiresConfirmation: true },
};

export type DeviceActionStatus =
  | "EXECUTED"
  | "OPENED_SYSTEM_INTERFACE"
  | "REQUIRES_PERMISSION"
  | "REQUIRES_CONFIRMATION"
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
  /**
   * Several saved contacts matched the requested name — the surface asks which
   * one instead of guessing and calling the wrong person.
   */
  contactChoices?: Array<{ name: string; number: string }>;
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

/** Apps BQ Sqwad AI knows how to open through an official link. */
export const KNOWN_APPS: Record<string, { label: string; match: RegExp }> = {
  facebook: { label: "Facebook", match: /\bfacebook\b|\bfb\b/i },
  instagram: { label: "Instagram", match: /\binstagram\b|\binsta\b|\big\b/i },
  whatsapp: { label: "WhatsApp", match: /\bwhats\s?app\b/i },
  youtube: { label: "YouTube", match: /\byou\s?tube\b/i },
  x: { label: "X", match: /\btwitter\b|\bx app\b/i },
  tiktok: { label: "TikTok", match: /\btik\s?tok\b/i },
  telegram: { label: "Telegram", match: /\btelegram\b/i },
  maps: { label: "Maps", match: /\b(google )?maps\b/i },
  gmail: { label: "Gmail", match: /\bgmail\b/i },
  spotify: { label: "Spotify", match: /\bspotify\b/i },
  linkedin: { label: "LinkedIn", match: /\blinked\s?in\b/i },
};

function matchApp(text: string): string | null {
  for (const [key, entry] of Object.entries(KNOWN_APPS)) {
    if (entry.match.test(text)) return key;
  }
  return null;
}


/* ----------------------- call intent classification ----------------------- */

export type CallClassification =
  | { kind: "call"; intent: DeviceIntent; confidence: number }
  | { kind: "clarify"; question: string; confidence: number }
  | { kind: "chat" };

/** Words that follow "call/ring/dial/phone" in ordinary English idioms. */
const CALL_IDIOM_TARGETS =
  /^(it|that|this|those|these|them all|me|us|off|out|back|round|around|by|in|on|up|time|shots?|the shots|a day|it a day|the bell|the alarm|the police on|attention|names?|the cops on|the tune|the play|the game|later|now|again|the ball|the shot)\b/;

/** The sentence is a question or discussion about the WORD, not a command. */
const CALL_DISCUSSION =
  /\?|\b(what|why|how|when|whether|does|do you|mean|meaning|define|should i|can i|could i|would you say|explain)\b/;

/** Trailing clauses that turn a command into ordinary conversation. */
const CALL_TRAILING_CLAUSE =
  /\b(later|tomorrow|tonight|when|if|after|before|because|so that|next week|in an hour|some ?time)\b/;

const CALL_RELATIONSHIPS =
  /^(mom|mum|mummy|mommy|mama|dad|daddy|papa|father|mother|brother|sister|bro|sis|wife|husband|son|daughter|uncle|aunt|auntie|grandma|grandpa|boss|doctor|driver|landlord|pastor|teacher|my [a-z]+)$/;

const CALL_PRONOUNS = /^(him|her|them|he|she|they)$/;

/**
 * Classify a possible call request from the COMPLETE message.
 *
 * - high confidence  -> execute the call
 * - medium           -> ask the user what they meant, never dial
 * - otherwise        -> normal conversation
 */
export function classifyCallRequest(
  input: string,
  context: { recentText?: string } = {},
): CallClassification {
  const original = input.trim();
  const text = original.toLowerCase();
  if (!text || text.length > 200) return { kind: "chat" };

  const match = text.match(
    /^(?:hey |ok |okay )?(?:bq[\s,]+)?(?:please\s+)?(?:can you\s+|could you\s+|would you\s+|i want you to\s+|i need you to\s+)?(call|dial|ring|phone)\s+(.+)$/,
  );
  if (!match?.[2]) return { kind: "chat" };

  const verb = match[1]!;
  const target = match[2]
    .replace(/\bfor me\b|\bplease\b|\bnow\b|\bright now\b/g, "")
    .replace(/[.!,]+$/, "")
    .trim();
  if (!target) return { kind: "chat" };

  // "Call it a day", "What does call mean?", "Call me later"…
  if (CALL_DISCUSSION.test(text)) return { kind: "chat" };
  if (CALL_IDIOM_TARGETS.test(target)) return { kind: "chat" };
  if (CALL_TRAILING_CLAUSE.test(target)) return { kind: "chat" };

  // A real number is unambiguous, for every verb.
  const number = normalisePhone(target);
  if (number && /\d{4,}/.test(target.replace(/[^\d]/g, ""))) {
    return { kind: "call", intent: { type: "CALL_NUMBER", number }, confidence: 0.98 };
  }
  if (/\d/.test(target) && !number) return { kind: "chat" };

  if (target.length < 2 || target.length > 40) return { kind: "chat" };
  if (/\s/.test(target) && target.split(/\s+/).length > 3) return { kind: "chat" };

  const stripped = target.replace(/^(my|our)\s+/, "");

  // Context: "Who is Daddy?" / "That's your saved contact named Daddy." then
  // "Call him." resolves the pronoun to that contact.
  if (CALL_PRONOUNS.test(target)) {
    const recent = context.recentText?.toLowerCase() ?? "";
    const contactMatch = recent.match(/contact(?: named| called)?\s+([a-z][a-z' -]{1,30})/);
    if (contactMatch?.[1]) {
      return {
        kind: "call",
        intent: { type: "CALL_CONTACT", contact: contactMatch[1].trim() },
        confidence: 0.85,
      };
    }
    return {
      kind: "clarify",
      question:
        "Do you want me to place a phone call? If so, tell me who — for example \u201ccall Daddy\u201d — and I will dial them.",
      confidence: 0.5,
    };
  }

  const explicitContact = /^(?:contact|my contact)\s+(.+)$/.exec(target);
  if (explicitContact?.[1]) {
    return {
      kind: "call",
      intent: { type: "CALL_CONTACT", contact: explicitContact[1].trim() },
      confidence: 0.95,
    };
  }

  if (CALL_RELATIONSHIPS.test(stripped)) {
    return {
      kind: "call",
      intent: { type: "CALL_CONTACT", contact: stripped },
      confidence: 0.92,
    };
  }

  // A capitalised name in the ORIGINAL text is a strong signal ("Ring John").
  const originalMatch = original.match(
    /(?:call|dial|ring|phone)\s+(.+)$/i,
  );
  const originalTarget = (originalMatch?.[1] ?? target)
    .replace(/\b(for me|please|now)\b/gi, "")
    .replace(/[.!,]+$/, "")
    .trim();
  const looksLikeName =
    /^[A-Z][a-z'\-]+(?:\s+[A-Z][a-z'\-]+)?$/.test(originalTarget) &&
    !/\s(the|a|an|it|me)\s/.test(` ${target} `);
  if (looksLikeName) {
    return {
      kind: "call",
      intent: { type: "CALL_CONTACT", contact: target },
      confidence: 0.9,
    };
  }

  // Single plain word after an explicit dialling verb: still likely a contact.
  if (/^[a-z][a-z'\-]{1,20}$/.test(target)) {
    return {
      kind: "clarify",
      question: `Do you want me to phone a contact called \u201c${target}\u201d, or were you using \u201c${verb}\u201d in another way?`,
      confidence: 0.55,
    };
  }

  return { kind: "chat" };
}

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
    if (/\b(on|enable|start|switch on|turn on|light up)\b/.test(text))
      return { type: "FLASHLIGHT_ON" };
  }

  // --- brightness --------------------------------------------------------
  if (/bright(ness)?|dim(mer)?|screen light/.test(text)) {
    const pct = text.match(/(\d{1,3})\s*%/) ?? text.match(/to\s+(\d{1,3})\b/);
    if (pct?.[1]) return { type: "BRIGHTNESS_SET", level: Math.min(100, Number(pct[1])) };
    if (/max(imum)?|full|highest|brightest/.test(text))
      return { type: "BRIGHTNESS_SET", level: 100 };
    if (/min(imum)?|lowest|darkest/.test(text)) return { type: "BRIGHTNESS_SET", level: 10 };
    if (/reduce|lower|down|less|dim/.test(text)) return { type: "BRIGHTNESS_SET", level: 30 };
    if (/increase|raise|up|more|brighter/.test(text)) return { type: "BRIGHTNESS_SET", level: 80 };
  }

  // --- volume ------------------------------------------------------------
  if (/\bvolume\b|\bsound\b|\bmute\b|\blouder\b|\bquieter\b/.test(text)) {
    const pct = text.match(/(\d{1,3})\s*%/) ?? text.match(/to\s+(\d{1,3})\b/);
    if (pct?.[1]) return { type: "VOLUME_SET", level: Math.min(100, Number(pct[1])) };
    if (/\bmute\b|silence|\bsound off\b/.test(text)) return { type: "VOLUME_SET", level: 0 };
    if (/max(imum)?|full|loudest/.test(text)) return { type: "VOLUME_SET", level: 100 };
    if (/louder|increase|raise|up|more/.test(text)) return { type: "VOLUME_SET", level: 80 };
    if (/quieter|lower|reduce|down|less/.test(text)) return { type: "VOLUME_SET", level: 25 };
  }

  // --- emergency ---------------------------------------------------------
  const mentionsEmergency =
    /\b(emergency|ambulance|fire service|fire brigade|emergency services)\b/.test(text) ||
    /\b(112|911|999|199)\b/.test(text);
  const asksToDial = /\b(call|dial|ring|phone|get me|i need|help me)\b/.test(text);
  if (mentionsEmergency && asksToDial && !CALL_DISCUSSION.test(text)) {
    const explicit = /\b(112|911|999|199)\b/.exec(text);
    return explicit
      ? { type: "EMERGENCY_CALL", number: explicit[1]! }
      : { type: "EMERGENCY_CALL" };
  }

  // --- calls -------------------------------------------------------------
  // Never keyword-matched: a phone call is only executed when the COMPLETE
  // sentence clearly asks for one (see classifyCallRequest).
  const callIntent = classifyCallRequest(input);
  if (callIntent.kind === "call") return callIntent.intent;

  // --- messages ----------------------------------------------------------
  const sms = text.match(
    /^(?:text|message|sms)\s+([a-z0-9+\s]{2,40}?)\s+(?:that|saying|:)\s+(.+)$/,
  );
  if (sms?.[1] && sms[2]) {
    const number = normalisePhone(sms[1]);
    return {
      type: "OPEN_MESSAGES",
      ...(number && /\d/.test(sms[1]) ? { number } : { contact: sms[1].trim() }),
      message: input.trim().slice(input.toLowerCase().indexOf(sms[2])),
    };
  }

  // --- location ----------------------------------------------------------
  if (
    /^(where am i|where i am|show me (my|where i am)|what.s my location|my location)\b/.test(text)
  )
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

  // --- open an app -------------------------------------------------------
  const open = text.match(/^(?:open|launch|start|go to)\s+(?:my\s+|the\s+)?(.+?)(?:\s+app)?$/);
  if (open?.[1]) {
    const app = matchApp(open[1]);
    if (app) return { type: "OPEN_APP", app };
  }

  // --- social share / post ----------------------------------------------
  const post = text.match(/^(?:post|share)\s+(?:this|that|it)?\s*(?:on|to)\s+(.+)$/);
  if (post?.[1]) {
    const app = matchApp(post[1]);
    if (app) return { type: "SHARE_CONTENT", app };
  }

  // --- alarms and timers -------------------------------------------------
  const alarm = text.match(/\balarm\b.*?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (/\balarm\b/.test(text) && alarm?.[1]) {
    let hour = Number(alarm[1]);
    const minute = alarm[2] ? Number(alarm[2]) : 0;
    if (alarm[3] === "pm" && hour < 12) hour += 12;
    if (alarm[3] === "am" && hour === 12) hour = 0;
    if (hour <= 23 && minute <= 59) return { type: "SET_ALARM", hour, minute };
  }
  const timer = text.match(/\btimer\b.*?\b(\d{1,3})\s*(second|sec|minute|min|hour|hr)/);
  if (timer?.[1] && timer[2]) {
    const amount = Number(timer[1]);
    const unit = timer[2];
    const seconds = unit.startsWith("sec")
      ? amount
      : unit.startsWith("min")
        ? amount * 60
        : amount * 3600;
    if (seconds > 0 && seconds <= 86_400) return { type: "SET_TIMER", seconds };
  }

  // --- wi-fi -------------------------------------------------------------
  if (/\bwi-?fi\b|\bwireless\b/.test(text) && /\b(on|off|enable|disable)\b/.test(text)) {
    return { type: "WIFI_TOGGLE", on: /\b(on|enable)\b/.test(text) };
  }

  // --- power -------------------------------------------------------------
  if (
    /\b(power off|shut ?down|switch off my phone|turn off my phone|restart my phone)\b/.test(text)
  )
    return { type: "POWER_OFF" };

  // --- settings ----------------------------------------------------------
  if (/^open\s+(my\s+)?(phone\s+)?settings\b/.test(text)) return { type: "OPEN_SETTINGS" };

  return null;
}

export function summariseIntent(intent: DeviceIntent): string {
  switch (intent.type) {
    case "BRIGHTNESS_SET":
      return `Set brightness to ${intent.level ?? 50}%`;
    case "VOLUME_SET":
      return intent.level === 0 ? "Mute the volume" : `Set volume to ${intent.level ?? 50}%`;
    case "EMERGENCY_CALL":
      return `Open the dialler for emergency services${intent.number ? ` (${intent.number})` : ""}`;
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
    case "OPEN_APP":
      return `Open ${KNOWN_APPS[intent.app ?? ""]?.label ?? intent.app ?? "the app"}`;
    case "SHARE_CONTENT":
      return `Share to ${KNOWN_APPS[intent.app ?? ""]?.label ?? intent.app ?? "an app"}`;
    case "SET_ALARM":
      return `Set an alarm for ${String(intent.hour ?? 0).padStart(2, "0")}:${String(intent.minute ?? 0).padStart(2, "0")}`;
    case "SET_TIMER":
      return `Set a ${Math.round((intent.seconds ?? 0) / 60) || 1} minute timer`;
    case "WIFI_TOGGLE":
      return `Turn Wi-Fi ${intent.on ? "on" : "off"}`;
    default:
      return INTENT_SPECS[intent.type].label;
  }
}
