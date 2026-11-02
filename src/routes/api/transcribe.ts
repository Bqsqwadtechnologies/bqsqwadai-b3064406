/** Authenticated proxy: the Worker owns model selection, pricing, settlement and credentials. */
import { createFileRoute } from "@tanstack/react-router";

const WORKER = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";
const MAX_BYTES = 4_000_000;
const MIN_BYTES = 2_048;

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") || "";
        if (!authorization.startsWith("Bearer ") || authorization.length < 30) {
          return Response.json({ code: "auth_required", error: "Sign in to transcribe this recording." }, { status: 401 });
        }
        if (!(request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
          return Response.json({ code: "invalid_upload", error: "An audio recording is required." }, { status: 400 });
        }
        let form: FormData;
        try { form = await request.formData(); }
        catch { return Response.json({ code: "invalid_upload", error: "The audio upload could not be read." }, { status: 400 }); }
        const file = form.get("file");
        if (!(file instanceof File)) return Response.json({ code: "audio_missing", error: "No audio recording was provided." }, { status: 400 });
        if (file.size < MIN_BYTES) return Response.json({ code: "audio_empty", error: "That recording was empty. Please try again." }, { status: 400 });
        if (file.size > MAX_BYTES) return Response.json({ code: "audio_too_large", error: "The recording is too large. Record a shorter message." }, { status: 413 });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const header = String.fromCharCode(...bytes.slice(0, 12));
        if (!header.startsWith("RIFF") || !header.includes("WAVE")) return Response.json({ code: "audio_format_invalid", error: "The recording format is not supported." }, { status: 400 });
        const duration = Math.max(1, Math.min(120, Number(request.headers.get("x-bq-audio-duration-seconds") || 0) || Math.ceil((bytes.byteLength - 44) / 32_000)));
        try {
          const upstream = await fetch(WORKER + "/ai/transcribe", { method: "POST", headers: { Authorization: authorization, "Content-Type": "audio/wav", "X-BQ-Audio-Duration-Seconds": String(duration) }, body: bytes, signal: request.signal });
          const payload = await upstream.json().catch(() => ({ code: "transcription_response_invalid", error: "The transcription service returned an invalid response." }));
          return Response.json(payload, { status: upstream.status });
        } catch {
          return Response.json({ code: "transcription_service_unreachable", error: "The transcription service could not be reached. Please retry." }, { status: 502 });
        }
      },
    },
  },
});