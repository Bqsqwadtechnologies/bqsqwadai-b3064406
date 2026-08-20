/**
 * Speech-to-text for the AI chat's dictation mic. Accepts a single complete
 * audio recording (WAV, encoded client-side) and forwards it to the Lovable
 * AI Gateway's Whisper-compatible transcription endpoint. Never streams
 * partial audio — the client always uploads one finished recording.
 */
import { createFileRoute } from "@tanstack/react-router";
import { getOpenAiApiKey } from "@/lib/ai-gateway.server";
import { createTraceContext, logTrace, logError } from "@/lib/tracing.server";

const MAX_BYTES = 20 * 1024 * 1024; // 20MB cap
const MIN_BYTES = 2048; // reject near-empty recordings
const TRANSCRIBE_URL = "https://api.openai.com/v1/audio/transcriptions";
const MODEL = "whisper-1";

const ALLOWED_MIME_PREFIXES = ["audio/", "video/webm", "application/octet-stream"];

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ctx = createTraceContext(request.headers.get("x-request-id") || undefined);
        logTrace(ctx, "Transcription request received");
        const contentType = request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().includes("multipart/form-data")) {
          return Response.json(
            { error: "Expected multipart/form-data with an audio file." },
            { status: 400 },
          );
        }

        const apiKey = getOpenAiApiKey();
        if (!apiKey) {
          return Response.json(
            { error: "OpenAI Transcription is not configured on the server." },
            { status: 500 },
          );
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "Could not read the uploaded audio." }, { status: 400 });
        }

        const file = form.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "No audio file was provided." }, { status: 400 });
        }
        if (file.size === 0) {
          return Response.json({ error: "That recording was empty." }, { status: 400 });
        }
        if (file.size < MIN_BYTES) {
          return Response.json(
            { error: "That recording was empty. Please try speaking again." },
            { status: 400 },
          );
        }
        if (file.size > MAX_BYTES) {
          return Response.json(
            { error: "That recording is too large (max 20MB)." },
            { status: 413 },
          );
        }
        const mime = (file.type || "").toLowerCase();
        if (mime && !ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))) {
          return Response.json({ error: "Only audio recordings are accepted." }, { status: 400 });
        }

        const rawLanguage = form.get("language");
        const language =
          typeof rawLanguage === "string" && /^[a-z]{2}$/i.test(rawLanguage.trim())
            ? rawLanguage.trim().toLowerCase()
            : undefined;

        const upstreamForm = new FormData();
        upstreamForm.append("file", file, "recording.wav");
        upstreamForm.append("model", MODEL);
        if (language) upstreamForm.append("language", language);

        let upstream: Response;
        try {
          upstream = await fetch(TRANSCRIBE_URL, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}` },
            body: upstreamForm,
          });
        } catch {
          return Response.json(
            { error: "Could not reach the transcription service. Please try again." },
            { status: 502 },
          );
        }

        if (!upstream.ok) {
          let message = "Transcription failed. Please try again.";
          try {
            const body = await upstream.json();
            message =
              (typeof body?.error === "string" && body.error) || body?.error?.message || message;
          } catch {
            /* ignore parse errors, use default message */
          }
          const status = upstream.status;
          if (status === 402) {
            message = "Out of AI credits for transcription. Please add credits and try again.";
          } else if (status === 429) {
            message = "Transcription is rate-limited right now. Please try again shortly.";
          }
          return Response.json({ error: message }, { status });
        }

        let data: { text?: string };
        try {
          data = await upstream.json();
        } catch {
          return Response.json(
            { error: "The transcription service returned an unexpected response." },
            { status: 502 },
          );
        }

        const text = typeof data?.text === "string" ? data.text.trim() : "";
        return Response.json({ text });
      },
    },
  },
});
