/**
 * Organization AI Studio (live church production) — shared, client-safe types.
 * Prices, limits and activation all come from the admin at runtime; nothing
 * here carries a price or a default limit.
 */
import type { OrgRole } from "@/lib/organization-schema";

export const STUDIO_ROLES = ["owner", "operator", "viewer"] as const;
export type StudioRole = (typeof STUDIO_ROLES)[number];
export const STUDIO_ROLE_LABEL: Record<StudioRole, string> = {
  owner: "Organization Owner",
  operator: "Studio Operator",
  viewer: "Viewer",
};

/** Org owners/admins are studio owners; everybody else is a viewer unless promoted. */
export function baseStudioRole(orgRole: OrgRole): StudioRole {
  return orgRole === "owner" || orgRole === "org_admin" ? "owner" : "viewer";
}

export const STUDIO_SECTIONS = [
  "live",
  "outputs",
  "program",
  "media",
  "cameras",
  "channels",
  "lower_thirds",
  "schedule",
  "analytics",
  "settings",
  "billing",
  "guide",
] as const;
export type StudioSection = (typeof STUDIO_SECTIONS)[number];

export type SavedItem = { id: string; trigger: string; text: string; kind: "saved" | "announcement" | "lyrics" | "giving" };
export type ProgramItem = { id: string; title: string; kind: string; minutes: number; notes: string; done: boolean };
export type MediaItem = { id: string; title: string; kind: "video" | "image" | "song" | "background" | "logo" | "other"; url: string; sizeMb: number };
export type CameraSource = { id: string; name: string; kind: "phone" | "webcam" | "encoder" | "rtmp" | "srt"; notes: string; backup: boolean };

/** A destination the church connects itself (through its own encoder / multistream service). Nothing is sent from our servers. */
export type StudioOutput = { id: string; name: string; platform: OutputPlatform; watchUrl: string; notes: string };
export const OUTPUT_PLATFORMS = [
  { id: "facebook", label: "Facebook" }, { id: "youtube", label: "YouTube" }, { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" }, { id: "x", label: "X (Twitter)" }, { id: "restream", label: "Restream" },
  { id: "castr", label: "Castr" }, { id: "streamyard", label: "StreamYard" }, { id: "hardware", label: "Hardware encoder / multistream device" },
  { id: "other", label: "Other" },
] as const;
export type OutputPlatform = (typeof OUTPUT_PLATFORMS)[number]["id"];

/** Live state of the AI Show Runner, saved on the server so it survives reloads. */
export type ShowState = {
  sessionId: string; running: boolean; auto: boolean; paused: boolean; title: string;
  index: number; segmentStartedAt: number; pausedAt: number; startedAt: number;
  log: { at: number; text: string }[];
};
export function blankShow(): ShowState {
  return { sessionId: "", running: false, auto: true, paused: false, title: "", index: 0, segmentStartedAt: 0, pausedAt: 0, startedAt: 0, log: [] };
}

export type LowerThirdStyle = {
  position: "bottom" | "top" | "side" | "full";
  fontSize: number;
  textColor: string;
  background: string;
  animation: "fade" | "slide" | "none";
  durationSec: number;
  mode: "approve" | "auto";
  translation: string;
};

export type StudioWorkspace = {
  orgId: string;
  name: string;
  logoUrl: string;
  isReligious: boolean;
  theme: "dark" | "light";
  operators: string[]; // member uids / emails promoted to operator
  viewers: string[];
  saved: SavedItem[];
  program: ProgramItem[];
  media: MediaItem[];
  cameras: CameraSource[];
  outputs: StudioOutput[];
  lowerThird: LowerThirdStyle;
  watchPageEnabled: boolean;
  givingUrl: string;
  prayerUrl: string;
  updatedAt: string;
};

/** Admin-set per-plan studio limits. 0 = not included. */
export type StudioPlanLimits = {
  planId: string;
  channels: number;
  cameras: number;
  streamingHours: number;
  storageMb: number;
  aiMinutes: number;
  updatedAt: string;
};

export type StudioAddon = {
  id: string;
  name: string;
  kind: "storage" | "channels" | "cameras" | "streaming_hours";
  amount: number;
  price: number;
  currency: string;
  billingPeriod: "one_time" | "monthly" | "yearly";
  active: boolean;
  sortOrder: number;
  updatedAt: string;
};

export type ChannelProvider = "youtube" | "facebook" | "instagram" | "tiktok" | "x" | "rtmp";
export const CHANNEL_PROVIDERS: { id: ChannelProvider; label: string; note: string }[] = [
  { id: "youtube", label: "YouTube Live", note: "Connect with Google. Requires live streaming enabled on the channel (can take 24h the first time)." },
  { id: "facebook", label: "Facebook Live", note: "Add key to enable. Requires a Meta app with Live Video permissions approved." },
  { id: "instagram", label: "Instagram Live", note: "Add key to enable. Instagram limits third-party live streaming to approved partners." },
  { id: "tiktok", label: "TikTok LIVE", note: "Add key to enable. TikTok only issues stream keys to eligible accounts." },
  { id: "x", label: "X (Twitter)", note: "Add key to enable. Requires X Media Studio Producer access." },
  { id: "rtmp", label: "Your own encoder / multistream", note: "Use the Outputs tab: connect your encoder, Restream or multistream device yourself." },
];

export type YouTubeChannelPublic = {
  connected: boolean;
  channelId: string;
  title: string;
  thumbnail: string;
  connectedAt: string;
  error: string;
};

export type BroadcastView = {
  id: string;
  title: string;
  description: string;
  privacy: "public" | "unlisted" | "private";
  scheduledStart: string;
  lifeCycle: string;
  thumbnail: string;
  boundStreamId: string;
  watchUrl: string;
};

export type StreamHealth = {
  streamId: string;
  status: string;
  health: string;
  issues: { severity: string; reason: string; description: string }[];
  ingestAddress: string;
  streamName: string;
  resolution: string;
  frameRate: string;
  concurrentViewers: number | null;
};

export function blankLowerThird(): LowerThirdStyle {
  return {
    position: "bottom",
    fontSize: 32,
    textColor: "#ffffff",
    background: "rgba(0,0,0,0.75)",
    animation: "fade",
    durationSec: 8,
    mode: "approve",
    translation: "KJV",
  };
}

/** Public-domain translations only (no licence needed). */
export const BIBLE_TRANSLATIONS = [
  { id: "KJV", label: "King James Version" },
  { id: "WEB", label: "World English Bible" },
  { id: "WEBBE", label: "World English Bible (British Edition)" },
  { id: "BBE", label: "Bible in Basic English" },
  { id: "OEB-US", label: "Open English Bible (US)" },
] as const;

const BOOKS =
  "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms?|Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation";

/** Finds spoken/typed Bible references like "John 3:16" or "1 Corinthians 13 verse 4". */
export function detectVerseRefs(text: string): string[] {
  const re = new RegExp(`\\b(${BOOKS})\\s+(\\d{1,3})(?:\\s*(?::|verse|v\\.?)\\s*(\\d{1,3})(?:\\s*[-–]\\s*(\\d{1,3}))?)?`, "gi");
  const out = new Set<string>();
  for (const m of text.matchAll(re)) {
    if (!m[3]) continue;
    out.add(`${m[1]} ${m[2]}:${m[3]}${m[4] ? `-${m[4]}` : ""}`);
  }
  return [...out];
}

/** Saved-content mode: only items whose trigger word is spoken are returned. */
export function matchSaved(text: string, saved: SavedItem[]): SavedItem[] {
  const lower = ` ${text.toLowerCase()} `;
  return saved.filter((s) => s.trigger.trim() && lower.includes(` ${s.trigger.trim().toLowerCase()}`));
}

/* --------------------------- Pay-as-you-go billing --------------------------- */

/** Billable meters. Prices are set by the admin; an unpriced meter is free. */
export const PAYG_METERS = [
  { id: "streaming_hour", label: "Live streaming (per hour)", unit: "hour" },
  { id: "storage_gb", label: "Media storage added (per GB)", unit: "GB" },
  { id: "ai_request", label: "AI service summary / key points (per request)", unit: "request" },
  { id: "verse_lookup", label: "Verse lookup (per lookup)", unit: "lookup" },
  { id: "broadcast", label: "Scheduled broadcast (per broadcast)", unit: "broadcast" },
  { id: "live_captions_minute", label: "Live captions & verse detection (per minute listening)", unit: "minute" },
  { id: "analytics_report", label: "Service analytics report (per report)", unit: "report" },
] as const;

/** Pre-stream check result shown before going live. */
export type PreflightItem = { id: string; label: string; ok: boolean; detail: string; blocking: boolean };
export type ServiceAnalytics = {
  broadcastId: string; title: string; startedAt: string; endedAt: string | null; minutes: number;
  peakViewers: number | null; cost: number; endedOnYouTube: boolean; stoppedForBalance: boolean;
};
export type PaygMeter = (typeof PAYG_METERS)[number]["id"];

export type PaygRate = { meter: PaygMeter; unitPrice: number; active: boolean; updatedAt: string };
export type PaygSettings = { enabled: boolean; currency: string; minDeposit: number; depositPresets: number[]; updatedAt: string };
export type PaygAccount = { orgId: string; mode: "plan" | "payg"; balance: number; testMode: boolean; updatedAt: string };

/** Parses a "deposit required" error thrown by the server. */
export function parseDepositRequired(message: string): { needed: number; balance: number; currency: string; text: string } | null {
  const i = message.indexOf("DEPOSIT_REQUIRED|");
  if (i < 0) return null;
  const [, needed, balance, currency, ...rest] = message.slice(i).split("|");
  return { needed: Number(needed), balance: Number(balance), currency: currency ?? "", text: rest.join("|") };
}
