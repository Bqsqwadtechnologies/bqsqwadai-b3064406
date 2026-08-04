/**
 * BQ Sqwad AI voice catalogue.
 *
 * Every voice here is available to every account — free or paid. The catalogue
 * is shared by the browser (Settings preview, Live Voice, Live Camera, Audio
 * Translator) and by the server TTS route, so a voice id means the same thing
 * on both sides. Business accounts reuse the same catalogue for their customer
 * facing assistant, plus optional custom brand voices (Premium/Enterprise).
 */

export type VoiceTone = "warm" | "professional" | "energetic" | "calm" | "regional";

export type VoiceOption = {
  /** Stable id stored on the user/assistant record. Never reuse an id. */
  id: string;
  name: string;
  /** Provider voice the gateway understands. */
  provider: string;
  gender: "female" | "male" | "neutral";
  tone: VoiceTone;
  /** Short human description shown in Settings. */
  blurb: string;
  /** Accent label ("Neutral English", "West African English", …). */
  accent: string;
  /**
   * Languages this voice sounds most natural in (BCP-47 primary subtags).
   * A voice can still speak any language — see resolveVoice's best-effort rule.
   */
  languages: string[];
  /** Style steering sent to the model; also carries the accent. */
  instructions: string;
};

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "aurora",
    name: "Aurora",
    provider: "shimmer",
    gender: "female",
    tone: "warm",
    blurb: "Warm and friendly — the BQ Sqwad default.",
    accent: "Neutral English",
    languages: ["en"],
    instructions: "Speak warmly and encouragingly, at a natural conversational pace.",
  },
  {
    id: "atlas",
    name: "Atlas",
    provider: "onyx",
    gender: "male",
    tone: "professional",
    blurb: "Deep, composed and professional — great for briefings.",
    accent: "Neutral English",
    languages: ["en"],
    instructions: "Speak clearly and professionally, calm and measured, like a trusted advisor.",
  },
  {
    id: "spark",
    name: "Spark",
    provider: "nova",
    gender: "female",
    tone: "energetic",
    blurb: "Bright and energetic — upbeat and fast-moving.",
    accent: "Neutral English",
    languages: ["en"],
    instructions: "Speak with bright, upbeat energy and a lively rhythm, without rushing words.",
  },
  {
    id: "still",
    name: "Still",
    provider: "sage",
    gender: "neutral",
    tone: "calm",
    blurb: "Soft and calm — ideal for reading and late-night use.",
    accent: "Neutral English",
    languages: ["en"],
    instructions: "Speak softly and slowly, gentle and reassuring, with generous pauses.",
  },
  {
    id: "ziking",
    name: "Ziking",
    provider: "ash",
    gender: "male",
    tone: "regional",
    blurb: "Confident West African English — Landly City's own.",
    accent: "West African English",
    languages: ["en"],
    instructions:
      "Speak in confident, clear West African English (Nigerian) with natural local rhythm and stress.",
  },
  {
    id: "star",
    name: "Star",
    provider: "coral",
    gender: "female",
    tone: "regional",
    blurb: "Youthful British English — light and expressive.",
    accent: "British English",
    languages: ["en"],
    instructions: "Speak in light, expressive British English with a youthful, friendly tone.",
  },
  {
    id: "sol",
    name: "Sol",
    provider: "verse",
    gender: "male",
    tone: "regional",
    blurb: "Native Spanish and Portuguese pronunciation.",
    accent: "Latin American Spanish",
    languages: ["es", "pt"],
    instructions:
      "Speak with natural native Latin American Spanish or Brazilian Portuguese pronunciation and rhythm.",
  },
  {
    id: "lumi",
    name: "Lumi",
    provider: "ballad",
    gender: "female",
    tone: "regional",
    blurb: "Natural French, German and Italian pronunciation.",
    accent: "European",
    languages: ["fr", "de", "it"],
    instructions:
      "Speak with natural European pronunciation for French, German or Italian, warm and articulate.",
  },
  {
    id: "kaze",
    name: "Kaze",
    provider: "fable",
    gender: "neutral",
    tone: "regional",
    blurb: "Clear Arabic, Hindi, Chinese and Japanese pronunciation.",
    accent: "Asia & Middle East",
    languages: ["ar", "hi", "zh", "ja", "ko"],
    instructions:
      "Speak with clear, natural pronunciation for Arabic, Hindi, Chinese, Japanese or Korean, at a steady pace.",
  },
  {
    id: "echo",
    name: "Echo",
    provider: "echo",
    gender: "male",
    tone: "professional",
    blurb: "Crisp newsreader delivery — easy to follow on a call.",
    accent: "Neutral English",
    languages: ["en"],
    instructions: "Speak crisply and neutrally, like a newsreader, with precise articulation.",
  },
];

/** The voice used when an account has never chosen one. Unchanged behaviour. */
export const DEFAULT_VOICE_ID = "aurora";

const BY_ID = new Map(VOICE_OPTIONS.map((v) => [v.id, v]));

export function voiceById(id: string | null | undefined): VoiceOption | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Primary language subtag: "en-GB" / "en_US" → "en". */
export function langKey(lang: string | null | undefined): string {
  return (lang ?? "en").toLowerCase().replace("_", "-").split("-")[0] ?? "en";
}

/** §4 — the voice that natively matches a language, when one exists. */
export function defaultVoiceForLang(lang: string | null | undefined): VoiceOption {
  const key = langKey(lang);
  const native = VOICE_OPTIONS.find((v) => v.languages.includes(key));
  return native ?? BY_ID.get(DEFAULT_VOICE_ID)!;
}

/**
 * §4 — resolve the voice to speak with.
 *
 * A voice the user picked always wins (best-effort pronunciation, never a
 * failure); we only fall back to a language-native voice when the account has
 * no preference at all.
 */
export function resolveVoice(preferredId: string | null | undefined, lang?: string): VoiceOption {
  return voiceById(preferredId) ?? defaultVoiceForLang(lang);
}

/** Short preview line per language, used by the Settings play button. */
export function previewLine(lang: string | null | undefined, appName = "BQ Sqwad AI"): string {
  const samples: Record<string, string> = {
    en: `Hi, I'm ${appName}. I'm the AI that grows with you.`,
    es: `Hola, soy ${appName}. Soy la IA que crece contigo.`,
    pt: `Olá, eu sou ${appName}. Sou a IA que cresce com você.`,
    fr: `Bonjour, je suis ${appName}. Je suis l'IA qui grandit avec vous.`,
    de: `Hallo, ich bin ${appName}. Ich bin die KI, die mit dir wächst.`,
    it: `Ciao, sono ${appName}. Sono l'IA che cresce con te.`,
    ar: `مرحبًا، أنا ${appName}. أنا الذكاء الاصطناعي الذي ينمو معك.`,
    hi: `नमस्ते, मैं ${appName} हूँ। मैं आपके साथ बढ़ने वाली एआई हूँ।`,
    zh: `你好，我是 ${appName}。我是与你一同成长的人工智能。`,
    ja: `こんにちは、${appName} です。あなたと共に成長するAIです。`,
    ko: `안녕하세요, ${appName}입니다. 당신과 함께 성장하는 AI입니다.`,
  };
  return samples[langKey(lang)] ?? samples.en!;
}
