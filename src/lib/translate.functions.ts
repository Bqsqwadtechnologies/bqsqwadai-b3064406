import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Languages offered by the Audio Translator. */
export const TRANSLATE_LANGUAGES: Array<{ code: string; label: string; voice: string }> = [
  { code: "en", label: "English", voice: "en-US" },
  { code: "fr", label: "French", voice: "fr-FR" },
  { code: "es", label: "Spanish", voice: "es-ES" },
  { code: "pt", label: "Portuguese", voice: "pt-PT" },
  { code: "de", label: "German", voice: "de-DE" },
  { code: "ar", label: "Arabic", voice: "ar-SA" },
  { code: "zh", label: "Chinese (Mandarin)", voice: "zh-CN" },
  { code: "hi", label: "Hindi", voice: "hi-IN" },
  { code: "sw", label: "Swahili", voice: "sw-KE" },
  { code: "yo", label: "Yoruba", voice: "yo-NG" },
  { code: "ig", label: "Igbo", voice: "ig-NG" },
  { code: "ha", label: "Hausa", voice: "ha-NG" },
];

const transcribeInput = z.object({
  idToken: z.string().min(20),
  /** data: URL of the recorded or uploaded audio clip. */
  audioDataUrl: z.string().startsWith("data:").max(20_000_000),
  fileName: z.string().max(200).optional(),
});

const translateInput = z.object({
  idToken: z.string().min(20),
  text: z.string().trim().min(1).max(20_000),
  targets: z.array(z.string().min(2).max(8)).min(1).max(6),
});

/** Speech-to-text for the Audio Translator (server side only). */
export const transcribeAudio = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => transcribeInput.parse(data))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Audio transcription is not configured on the server.");

    const { requireUid } = await import("@/lib/chat.server");
    const uid = await requireUid(data.idToken);

    const comma = data.audioDataUrl.indexOf(",");
    const header = data.audioDataUrl.slice(5, comma);
    const mime = header.split(";")[0] || "audio/webm";
    const bytes = Uint8Array.from(atob(data.audioDataUrl.slice(comma + 1)), (c) =>
      c.charCodeAt(0),
    );

    const form = new FormData();
    form.append("model", "openai/gpt-4o-transcribe");
    form.append(
      "file",
      new Blob([bytes], { type: mime }),
      data.fileName?.trim() || `clip.${mime.includes("mp3") ? "mp3" : "webm"}`,
    );

    const response = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error(`Transcription failed [${response.status}]: ${detail}`);
      if (response.status === 429) throw new Error("Too many requests — please try again shortly.");
      if (response.status === 402) throw new Error("AI credits are exhausted on this workspace.");
      throw new Error("That audio could not be transcribed. Try a clearer or shorter clip.");
    }
    const json = (await response.json()) as { text?: string };
    const text = (json.text ?? "").trim();
    if (!text) throw new Error("No speech was detected in that audio.");

    const { logUsage } = await import("@/lib/analytics.server");
    await logUsage({ uid, feature: "audio-translator", model: "openai/gpt-4o-transcribe" });

    return { text };
  });

/** Translate a transcript into one or more languages. */
export const translateText = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => translateInput.parse(data))
  .handler(async ({ data }) => {
    const { requireUid } = await import("@/lib/chat.server");
    const uid = await requireUid(data.idToken);

    const { resolveChatModel } = await import("@/lib/ai-gateway.server");
    const resolved = resolveChatModel();
    if (!resolved) throw new Error("Translation is not configured on the server.");

    const names = data.targets
      .map((code) => TRANSLATE_LANGUAGES.find((l) => l.code === code))
      .filter((l): l is (typeof TRANSLATE_LANGUAGES)[number] => Boolean(l));
    if (names.length === 0) throw new Error("Choose at least one language.");

    const { generateText } = await import("ai");
    const prompt = [
      "Translate the text below. Return ONLY a JSON object whose keys are the language codes",
      `and whose values are the translations. Language codes: ${names
        .map((l) => `${l.code} (${l.label})`)
        .join(", ")}.`,
      "Keep the meaning, tone and names intact. No commentary, no markdown fences.",
      "",
      "TEXT:",
      data.text,
    ].join("\n");

    let raw = "";
    try {
      const response = await generateText({ model: resolved.model, prompt });
      raw = response.text.trim();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Translation failed.";
      const { logError } = await import("@/lib/analytics.server");
      await logError({ uid, source: "audio-translator", message });
      throw new Error("The translation could not be completed. Please try again.");
    }

    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    let parsed: Record<string, string> = {};
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, string>;
      } catch {
        parsed = {};
      }
    }

    const translations = names.map((lang) => ({
      code: lang.code,
      label: lang.label,
      voice: lang.voice,
      text: (parsed[lang.code] ?? "").trim() || (names.length === 1 ? raw : ""),
    }));

    const { logUsage } = await import("@/lib/analytics.server");
    await logUsage({ uid, feature: "audio-translator", model: resolved.modelId });

    return { translations };
  });