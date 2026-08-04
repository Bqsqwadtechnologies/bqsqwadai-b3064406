/**
 * Server-side text-to-speech for every BQ Sqwad AI voice feature.
 *
 * Two engines, resolved per request:
 *  - Lovable AI Gateway (`openai/gpt-4o-mini-tts`) for the shared voice
 *    catalogue — available to every account, free or paid.
 *  - ElevenLabs for a business's own cloned brand voice (§5), when the
 *    workspace has that connector linked.
 *
 * The browser never sees a key: it POSTs to /api/tts and gets audio bytes back.
 * When no engine is configured the route answers 503 and the client falls back
 * to on-device speech, so voice output never disappears.
 */
import { resolveVoice, type VoiceOption } from "./voices";

const GATEWAY_TTS_URL = "https://ai.gateway.lovable.dev/v1/audio/speech";
const GATEWAY_TTS_MODEL = "openai/gpt-4o-mini-tts";

/** Model input caps are generous but finite — one utterance per request. */
const MAX_CHARS = 1800;

export type SpeakRequest = {
  text: string;
  voiceId?: string | undefined;
  lang?: string | undefined;
  /** ElevenLabs voice id for a business custom brand voice (§5). */
  customVoiceId?: string | undefined;
};

export type SpeakResult = { audio: ArrayBuffer; contentType: string; engine: string };

function trimForSpeech(text: string): string {
  const clean = text
    // Markdown noise reads badly out loud.
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > MAX_CHARS ? `${clean.slice(0, MAX_CHARS)}…` : clean;
}

async function speakWithElevenLabs(
  text: string,
  elevenVoiceId: string,
  apiKey: string,
): Promise<SpeakResult> {
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
      elevenVoiceId,
    )}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
    },
  );
  if (!response.ok) {
    throw new Error(`Custom voice failed [${response.status}]: ${await response.text()}`);
  }
  return {
    audio: await response.arrayBuffer(),
    contentType: "audio/mpeg",
    engine: "elevenlabs",
  };
}

async function speakWithGateway(
  text: string,
  voice: VoiceOption,
  lang: string | undefined,
  apiKey: string,
): Promise<SpeakResult> {
  const instructions = lang
    ? `${voice.instructions} The text is in "${lang}" — pronounce it naturally in that language, doing your best even if it is not your native accent.`
    : voice.instructions;

  const response = await fetch(GATEWAY_TTS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: GATEWAY_TTS_MODEL,
      input: text,
      voice: voice.provider,
      instructions,
      response_format: "mp3",
    }),
  });
  if (!response.ok) {
    throw new Error(`Speech failed [${response.status}]: ${await response.text()}`);
  }
  return { audio: await response.arrayBuffer(), contentType: "audio/mpeg", engine: "lovable-ai" };
}

/** Synthesize one utterance. Throws with the provider's message on failure. */
export async function synthesizeSpeech(input: SpeakRequest): Promise<SpeakResult> {
  const text = trimForSpeech(input.text);
  if (!text) throw new Error("Nothing to speak.");

  const elevenKey = process.env.ELEVENLABS_API_KEY;
  if (input.customVoiceId && elevenKey) {
    return speakWithElevenLabs(text, input.customVoiceId, elevenKey);
  }

  const gatewayKey = process.env.LOVABLE_API_KEY;
  if (!gatewayKey) throw new Error("unavailable");

  const voice = resolveVoice(input.voiceId, input.lang);
  return speakWithGateway(text, voice, input.lang, gatewayKey);
}
