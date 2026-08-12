/**
 * BQ Sqwad Animation — client-safe catalogue and pricing.
 *
 * This module is the SINGLE source of truth for:
 *   • the cartoon generation rate (20 credits per second);
 *   • the official BQ Sqwad characters and their permanent IDs;
 *   • the official LANDLY world locations and BQ Sqwad Headquarters areas;
 *   • the original BQ Sqwad vehicle library seeds;
 *   • the expression / movement / voice-profile vocabularies.
 *
 * The studio UI and the server-side generation handler both read these values,
 * so the price shown can never differ from the price charged.
 */

/** Cartoon generation cost: duration in seconds x 20 credits. */
export const ANIMATION_CREDITS_PER_SECOND = 20;

/** Durations a customer may select for a cartoon render. */
export const ANIMATION_DURATIONS = [5, 10, 15, 20, 30, 60, 120] as const;

export function animationCost(seconds: number): number {
  const duration = Math.max(1, Math.round(Number(seconds) || 0));
  return duration * ANIMATION_CREDITS_PER_SECOND;
}

export function assertSelectableAnimationDuration(seconds: number): number {
  const duration = Math.round(Number(seconds));
  if (!ANIMATION_DURATIONS.includes(duration as (typeof ANIMATION_DURATIONS)[number])) {
    throw new Error(
      `Choose one of the supported animation lengths: ${ANIMATION_DURATIONS.join(", ")} seconds.`,
    );
  }
  return duration;
}

export function formatAnimationDuration(seconds: number): string {
  const value = Math.max(1, Math.round(seconds));
  if (value < 60) return `${value} seconds`;
  return value % 60 === 0
    ? `${value / 60} ${value === 60 ? "minute" : "minutes"}`
    : `${value} seconds`;
}

/* -------------------------------------------------------------------------- */
/* Official characters                                                         */
/* -------------------------------------------------------------------------- */

export type OfficialCharacterSeed = {
  /** Permanent, never-reassigned character identifier. */
  id: string;
  name: string;
  role: string;
  team: string;
  summary: string;
};

export const OFFICIAL_CHARACTERS: OfficialCharacterSeed[] = [
  {
    id: "BQ-STAR-001",
    name: "Star",
    role: "Team leader",
    team: "BQ Sqwad",
    summary:
      "Brave, warm-hearted young leader of BQ Sqwad. Keeps the team calm, plans every mission and never leaves anyone behind.",
  },
  {
    id: "BQ-ELLA-001",
    name: "Ella",
    role: "Care and safety",
    team: "BQ Sqwad",
    summary:
      "Kind, observant and quick-thinking. Handles first aid, comfort and safety checks on every Landly mission.",
  },
  {
    id: "BQ-EP-001",
    name: "EP",
    role: "Engineering and gadgets",
    team: "BQ Sqwad",
    summary:
      "Curious young inventor. Builds, repairs and upgrades BQ Sqwad technology and explains how things work.",
  },
  {
    id: "BQ-GOODSHINA-001",
    name: "Goodshina",
    role: "Energy and encouragement",
    team: "BQ Sqwad",
    summary:
      "Cheerful, funny and endlessly encouraging. Lifts the team when a mission gets difficult.",
  },
  {
    id: "BQ-ZIKING-001",
    name: "Ziking",
    role: "Speed and scouting",
    team: "BQ Sqwad",
    summary:
      "Fast, focused scout. First to spot trouble in Landly and first to report back to Star.",
  },
];

export function officialCharacterSeed(id: string): OfficialCharacterSeed | null {
  return OFFICIAL_CHARACTERS.find((c) => c.id === id) ?? null;
}

/* -------------------------------------------------------------------------- */
/* Vocabularies                                                                */
/* -------------------------------------------------------------------------- */

export const EXPRESSIONS = [
  "Happy",
  "Excited",
  "Curious",
  "Confident",
  "Worried",
  "Surprised",
  "Sad",
  "Angry",
  "Laughing",
  "Crying",
  "Thinking",
  "Determined",
  "Celebrating",
] as const;

export const MOVEMENTS = [
  "Walking",
  "Running",
  "Jumping",
  "Standing",
  "Sitting",
  "Hand gestures",
  "Speaking gestures",
  "Excited movement",
  "Sad movement",
  "Hero movement",
  "Rescue movement",
  "Dancing",
  "Facial movement",
] as const;

export const VOICE_PROFILE_KINDS = [
  "Main Voice",
  "Excited Voice",
  "Calm Voice",
  "Emergency Voice",
  "Narration Voice",
] as const;

export const ASSET_FOLDERS = [
  "Characters",
  "Voices",
  "Images",
  "Documents",
  "Movements",
  "Costumes",
  "Vehicles",
  "Landly Locations",
  "Backgrounds",
  "Music",
  "Sound Effects",
  "Stories",
  "Episodes",
  "Videos",
] as const;

export const APPROVAL_STATUSES = ["draft", "review", "approved", "active"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const GENERATION_STATES = [
  "draft",
  "confirming",
  "queued",
  "processing",
  "rendering",
  "completed",
  "failed",
] as const;
export type GenerationState = (typeof GENERATION_STATES)[number];

/* -------------------------------------------------------------------------- */
/* Landly world                                                                */
/* -------------------------------------------------------------------------- */

export type LandlySeed = {
  id: string;
  name: string;
  category: string;
  description: string;
};

export const LANDLY_LOCATIONS: LandlySeed[] = [
  {
    id: "LANDLY-CITY-001",
    name: "Landly City Centre",
    category: "Public area",
    description:
      "The bright, friendly heart of Landly: wide clean streets, colourful shopfronts and safe pedestrian crossings.",
  },
  {
    id: "LANDLY-HQ-001",
    name: "BQ Sqwad Headquarters",
    category: "Headquarters",
    description:
      "The official BQ Sqwad base in Landly, with a command centre, mission room, AI control centre, vehicle garage, technology laboratory and training centre.",
  },
  {
    id: "LANDLY-SCHOOL-001",
    name: "Landly School",
    category: "School",
    description:
      "A warm two-storey school with a wide yard, safe crossing outside the gate and a bright science classroom.",
  },
  {
    id: "LANDLY-HOSPITAL-001",
    name: "Landly Care Centre",
    category: "Hospital",
    description: "Calm, child-friendly medical centre used for safety and first-aid stories.",
  },
  {
    id: "LANDLY-PARK-001",
    name: "Landly Park",
    category: "Park",
    description: "Green park with play areas, a small lake and shaded paths.",
  },
  {
    id: "LANDLY-TECH-001",
    name: "Landly Technology Centre",
    category: "Technology",
    description: "Futuristic research building where EP tests new BQ Sqwad technology.",
  },
  {
    id: "LANDLY-ROADS-001",
    name: "Landly Main Road",
    category: "Road",
    description:
      "The main road through Landly: traffic lights, zebra crossings, bus stops and clear road signs — the setting for road-safety stories.",
  },
  {
    id: "LANDLY-TRAINING-001",
    name: "Landly Training Grounds",
    category: "Training",
    description: "Open training area behind headquarters with obstacle courses and rescue drills.",
  },
];

export const HQ_AREAS = [
  "Main entrance",
  "Command centre",
  "Mission room",
  "AI control centre",
  "Character rooms",
  "Vehicle garage",
  "Technology laboratory",
  "Training centre",
  "Safety and medical area",
  "Equipment room",
] as const;

/* -------------------------------------------------------------------------- */
/* Vehicles                                                                    */
/* -------------------------------------------------------------------------- */

export type VehicleSeed = {
  id: string;
  name: string;
  owner: string;
  description: string;
};

/** Completely original BQ Sqwad vehicles. */
export const VEHICLES: VehicleSeed[] = [
  {
    id: "BQ-VEH-001",
    name: "Star Command Rover",
    owner: "BQ-STAR-001",
    description:
      "Six-wheeled command rover with a raised glass canopy, mission screens and blue-and-white BQ Sqwad panels.",
  },
  {
    id: "BQ-VEH-002",
    name: "Care Response Unit",
    owner: "BQ-ELLA-001",
    description:
      "Compact care vehicle with a fold-out treatment bay, soft interior lighting and a gentle two-tone siren.",
  },
  {
    id: "BQ-VEH-003",
    name: "EP Workshop Pod",
    owner: "BQ-EP-001",
    description:
      "Mobile workshop pod with tool arms, a 3D fabricator and a rooftop repair drone dock.",
  },
  {
    id: "BQ-VEH-004",
    name: "Shina Sky Lifter",
    owner: "BQ-GOODSHINA-001",
    description:
      "Bright quad-rotor lifter used for cheerful aerial rescues and Landly overhead views.",
  },
  {
    id: "BQ-VEH-005",
    name: "Ziking Scout Cycle",
    owner: "BQ-ZIKING-001",
    description: "Fast single-rider scout cycle with a forward scanner and a low, aerodynamic body.",
  },
];

/* -------------------------------------------------------------------------- */
/* Episode structure                                                           */
/* -------------------------------------------------------------------------- */

export const EPISODE_STRUCTURE = [
  "INTRO",
  "MISSION",
  "ADVENTURE",
  "PROBLEM",
  "DISCOVERY",
  "SOLUTION",
  "ENDING",
] as const;

export const TIMELINE_TRACKS = [
  "Characters",
  "Voice",
  "Dialogue",
  "Movement",
  "Camera",
  "Background",
  "Vehicles",
  "Music",
  "SFX",
  "Effects",
] as const;

/** Original BQ Sqwad house style, injected into every generation prompt. */
export const BQ_ANIMATION_STYLE =
  "Original BQ Sqwad house style: professional 3D children's animation, cinematic lighting, " +
  "smooth motion, expressive faces, child-friendly proportions, friendly futuristic technology, " +
  "detailed Landly environments and clear educational storytelling. Entirely original designs — " +
  "no characters, vehicles, logos or world designs taken from any existing show.";

/* -------------------------------------------------------------------------- */
/* Provider status                                                             */
/* -------------------------------------------------------------------------- */

export const PROVIDER_STATES = ["connected", "not_configured", "error", "demo"] as const;
export type ProviderState = (typeof PROVIDER_STATES)[number];

export const PROVIDER_STATE_LABEL: Record<ProviderState, string> = {
  connected: "CONNECTED",
  not_configured: "NOT CONFIGURED",
  error: "ERROR",
  demo: "DEMO MODE",
};

export type ProviderStatus = {
  id: "animation" | "voice" | "image" | "ai";
  label: string;
  state: ProviderState;
  lastSuccessAt?: string | null;
  lastFailureAt?: string | null;
  lastError?: string | null;
};