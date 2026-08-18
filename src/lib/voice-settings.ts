/**
 * Authoritative voice configuration for BQ Sqwad AI.
 *
 * ONE source of truth shared by Live Voice, Live Camera, the Audio Translator
 * and Settings. Signed-in accounts keep it on their profile (cross-device);
 * visitors keep it on this device only. Nothing in the app may pick a voice,
 * language, style or speed of its own — every feature reads from here.
 */
import { DEFAULT_VOICE_ID, voiceById as getVoiceById } from "./voices";
export { voiceById } from "./voices";
import { setPreferredVoice } from "./speech";

export type ResponseStyle = "concise" | "balanced" | "detailed" | "friendly" | "professional";
export type ResponseSpeed = "slow" | "normal" | "fast";

export type VoiceSettings = {
  /** Catalogue voice id — never rotated, never randomised. */
  voiceId: string;
  /** BCP-47 tag used for recognition and spoken replies, or "auto" to detect. */
  language: string;
  style: ResponseStyle;
  speed: ResponseSpeed;
  /** Show live captions / transcript during a session. */
  captions: boolean;
  /** Keep the session running while navigating inside the app. */
  background: boolean;
  /** Fast Response Mode — optimise live voice for time-to-first-word. */
  fastMode: boolean;
  /** Floating mini assistant enabled by the user (explicit opt-in). */
  floating: boolean;
};

export const RESPONSE_STYLES: Array<{ id: ResponseStyle; label: string }> = [
  { id: "concise", label: "Concise" },
  { id: "balanced", label: "Balanced" },
  { id: "detailed", label: "Detailed" },
  { id: "friendly", label: "Friendly" },
  { id: "professional", label: "Professional" },
];

// Natural but assistant-brisk reading speeds (see DEFAULT_TTS_RATE in speech.ts).
export const RESPONSE_SPEEDS: Array<{ id: ResponseSpeed; label: string; rate: number }> = [
  { id: "slow", label: "Slow", rate: 1 },
  { id: "normal", label: "Normal", rate: 1.25 },
  { id: "fast", label: "Fast", rate: 1.4 },
];

export const VOICE_LANGUAGES: Array<{ id: string; label: string }> = [
  { id: "auto", label: "Auto-detect (recommended)" },
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "en-NG", label: "English (Nigeria)" },
  { id: "pcm-NG", label: "Nigerian Pidgin (where supported)" },
  { id: "ig-NG", label: "Igbo (where supported)" },
  { id: "yo-NG", label: "Yoruba (where supported)" },
  { id: "ha-NG", label: "Hausa (where supported)" },
  { id: "sw-KE", label: "Swahili" },
  { id: "es-ES", label: "Spanish" },
  { id: "pt-BR", label: "Portuguese (Brazil)" },
  { id: "fr-FR", label: "French" },
  { id: "de-DE", label: "German" },
  { id: "it-IT", label: "Italian" },
  { id: "ar-SA", label: "Arabic" },
  { id: "hi-IN", label: "Hindi" },
  { id: "zh-CN", label: "Chinese (Mandarin)" },
  { id: "ja-JP", label: "Japanese" },
  { id: "ko-KR", label: "Korean" },
];

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceId: DEFAULT_VOICE_ID,
  language: "auto",
  style: "balanced",
  speed: "normal",
  captions: true,
  background: false,
  fastMode: true,
  floating: false,
};

export function speedRate(speed: ResponseSpeed): number {
  return RESPONSE_SPEEDS.find((s) => s.id === speed)?.rate ?? 1;
}

/**
 * ISO-639-1 hint for the speech-recognition provider. Auto-detect and the
 * languages the provider has no reliable code for return `undefined`, so the
 * provider detects the language itself instead of being forced (and forcing is
 * exactly what turns Pidgin or Igbo speech into translated English).
 */
const RECOGNITION_HINTS = new Set([
  "en", "es", "pt", "fr", "de", "it", "ar", "hi", "zh", "ja", "ko", "sw",
]);

export function recognitionLanguage(language: string): string | undefined {
  if (!language || language === "auto") return undefined;
  const base = language.split("-")[0]?.toLowerCase();
  return base && RECOGNITION_HINTS.has(base) ? base : undefined;
}

const KEYS = {
  voiceId: "bq.settings.voiceId",
  language: "bq.settings.voiceLanguage",
  style: "bq.settings.voiceStyle",
  speed: "bq.settings.voiceSpeed",
  captions: "bq.settings.voiceCaptions",
  background: "bq.settings.voiceBackground",
  fastMode: "bq.settings.voiceFastMode",
  floating: "bq.settings.voiceFloating",
} as const;

function isStyle(value: unknown): value is ResponseStyle {
  return RESPONSE_STYLES.some((s) => s.id === value);
}
function isSpeed(value: unknown): value is ResponseSpeed {
  return RESPONSE_SPEEDS.some((s) => s.id === value);
}
function isLanguage(value: unknown): value is string {
  return typeof value === "string" && VOICE_LANGUAGES.some((l) => l.id === value);
}

/** Voice settings stored on this device (used before the profile arrives). */
export function readLocalVoiceSettings(): VoiceSettings {
  if (typeof window === "undefined") return { ...DEFAULT_VOICE_SETTINGS };
  const ls = window.localStorage;
  const storedVoice = ls.getItem(KEYS.voiceId);
  const style = ls.getItem(KEYS.style);
  const speed = ls.getItem(KEYS.speed);
  const language = ls.getItem(KEYS.language);
  return {
    voiceId: getVoiceById(storedVoice) ? storedVoice! : DEFAULT_VOICE_SETTINGS.voiceId,
    language: isLanguage(language) ? language : DEFAULT_VOICE_SETTINGS.language,
    style: isStyle(style) ? style : DEFAULT_VOICE_SETTINGS.style,
    speed: isSpeed(speed) ? speed : DEFAULT_VOICE_SETTINGS.speed,
    captions: ls.getItem(KEYS.captions) !== "0",
    background: ls.getItem(KEYS.background) === "1",
    fastMode: ls.getItem(KEYS.fastMode) !== "0",
    floating: ls.getItem(KEYS.floating) === "1",
  };
}

export function writeLocalVoiceSettings(patch: Partial<VoiceSettings>) {
  if (typeof window === "undefined") return;
  const ls = window.localStorage;
  if (patch.voiceId && getVoiceById(patch.voiceId)) {
    ls.setItem(KEYS.voiceId, patch.voiceId);
    setPreferredVoice(patch.voiceId);
  }
  if (isLanguage(patch.language)) ls.setItem(KEYS.language, patch.language);
  if (isStyle(patch.style)) ls.setItem(KEYS.style, patch.style);
  if (isSpeed(patch.speed)) ls.setItem(KEYS.speed, patch.speed);
  if (patch.captions !== undefined) ls.setItem(KEYS.captions, patch.captions ? "1" : "0");
  if (patch.background !== undefined) ls.setItem(KEYS.background, patch.background ? "1" : "0");
  if (patch.fastMode !== undefined) ls.setItem(KEYS.fastMode, patch.fastMode ? "1" : "0");
  if (patch.floating !== undefined) ls.setItem(KEYS.floating, patch.floating ? "1" : "0");
  // Dispatch a storage event so other components (like LiveAssistant) can react instantly.
  window.dispatchEvent(new Event("storage"));
}

/**
 * Merge the signed-in profile over this device's settings. A profile value the
 * account has never set never clobbers the local one, and an unknown/retired
 * voice id falls back for playback only — the user's saved preference is kept.
 */
export function resolveVoiceSettings(
  profile?: Record<string, unknown> | null,
): VoiceSettings {
  const local = readLocalVoiceSettings();
  const merged: VoiceSettings = {
    voiceId: getVoiceById(profile?.voiceId as string) ? (profile!.voiceId as string) : local.voiceId,
    language: isLanguage(profile?.voiceLanguage) ? (profile!.voiceLanguage as string) : local.language,
    style: isStyle(profile?.voiceStyle) ? (profile!.voiceStyle as ResponseStyle) : local.style,
    speed: isSpeed(profile?.voiceSpeed) ? (profile!.voiceSpeed as ResponseSpeed) : local.speed,
    captions:
      typeof profile?.voiceCaptions === "boolean" ? (profile!.voiceCaptions as boolean) : local.captions,
    background:
      typeof profile?.voiceBackground === "boolean"
        ? (profile!.voiceBackground as boolean)
        : local.background,
    fastMode:
      typeof profile?.voiceFastMode === "boolean" ? (profile!.voiceFastMode as boolean) : local.fastMode,
    floating:
      typeof profile?.voiceFloating === "boolean" ? (profile!.voiceFloating as boolean) : local.floating,
  };
  // Keep the shared TTS module and this device in sync with the account.
  writeLocalVoiceSettings(merged);
  setPreferredVoice(merged.voiceId);
  return merged;
}
