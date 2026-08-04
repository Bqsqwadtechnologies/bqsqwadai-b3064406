/**
 * Voice preference storage.
 *
 * Signed-in accounts keep their voice on the profile (cross-device); visitors
 * who have not signed in keep it on this device only. Both paths feed
 * `setPreferredVoice` so every voice feature speaks with the same voice.
 */
import { DEFAULT_VOICE_ID, voiceById } from "./voices";
import { setPreferredVoice } from "./speech";

const KEY = "bq.settings.voiceId";

export function readLocalVoice(): string {
  if (typeof window === "undefined") return DEFAULT_VOICE_ID;
  const stored = window.localStorage.getItem(KEY);
  return voiceById(stored) ? stored! : DEFAULT_VOICE_ID;
}

export function writeLocalVoice(voiceId: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, voiceId);
  setPreferredVoice(voiceId);
}

/** Called after the profile loads (or on sign-out) to activate the right voice. */
export function applyVoicePreference(profileVoiceId?: string | null) {
  const resolved = voiceById(profileVoiceId)?.id ?? readLocalVoice();
  setPreferredVoice(resolved);
  return resolved;
}
