/**
 * Voice transcription on bqsqwadai.com (website and Android).
 * Verifies the caller, checks the balance, transcribes server-side and
 * charges 0.00001 credits per started 30 seconds after a successful result.
 */
import { createFileRoute } from "@tanstack/react-router";
import { bearerToken } from "@/lib/native-api.server";
import { transcriptionCredits, wavDurationSeconds } from "@/lib/transcription-pricing";

const MAX_BYTES = 4_000_000;
const MIN_BYTES = 2_048;
const MAX_SECONDS = 120;
const MODEL = "openai/gpt-4o-transcribe";

function fail(code: string, error: string, status: number) {
  return Response.json({ code, error }, { status });
}

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const idToken = bearerToken(request);
        if (idToken.length < 20) return fail("auth_required", "Sign in to transcribe this recording.", 401);
        let uid: string;
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          uid = (await verifyIdToken(idToken)).uid;
        } catch {
          return fail("auth_required", "Sign in to transcribe this recording.", 401);
        }

        const contentType = (request.headers.get("content-type") || "").toLowerCase();
        let bytes: Uint8Array;
        let language = "";
        if (contentType.includes("multipart/form-data")) {
          let form: FormData;
          try { form = await request.formData(); }
          catch { return fail("invalid_upload", "The audio upload could not be read.", 400); }
          const file = form.get("file");
          if (!(file instanceof File)) return fail("audio_missing", "No audio recording was provided.", 400);
          if (file.size > MAX_BYTES) return fail("audio_too_large", "The recording is too large. Record a shorter message.", 413);
          bytes = new Uint8Array(await file.arrayBuffer());
          language = String(form.get("language") ?? "").trim().slice(0, 8);
        } else if (contentType.includes("audio/wav") || contentType.includes("audio/x-wav")) {
          const buffer = await request.arrayBuffer();
          if (buffer.byteLength > MAX_BYTES) return fail("audio_too_large", "The recording is too large. Record a shorter message.", 413);
          bytes = new Uint8Array(buffer);
        } else {
          return fail("invalid_upload", "An audio recording is required.", 400);
        }
        if (bytes.byteLength < MIN_BYTES) return fail("audio_empty", "That recording was empty. Please try again.", 400);
        const header = String.fromCharCode(...bytes.slice(0, 12));
        if (!header.startsWith("RIFF") || !header.includes("WAVE")) {
          return fail("audio_format_invalid", "The recording format is not supported.", 400);
        }
        if (!/^[a-z]{2,3}(-[A-Za-z]{2})?$/.test(language)) language = "";

        const claimed = Number(request.headers.get("x-bq-audio-duration-seconds") || 0);
        const measured = wavDurationSeconds(bytes);
        const duration = Math.max(1, Math.min(MAX_SECONDS, Math.max(measured, Number.isFinite(claimed) ? claimed : 0)));
        const credits = transcriptionCredits(duration);

        const { getBalance, spendCredits } = await import("@/lib/credits.server");
        const balance = await getBalance(uid).catch(() => null);
        if (!balance) return fail("account_missing", "Your account could not be loaded. Please sign in again.", 401);
        if (balance.total < credits) {
          return fail("insufficient_credits", "You don't have enough credits to transcribe this recording.", 402);
        }

        const key = process.env.LOVABLE_API_KEY;
        if (!key) return fail("transcription_unavailable", "Voice transcription isn't available right now.", 503);
        const upstreamForm = new FormData();
        upstreamForm.append("model", MODEL);
        upstreamForm.append("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "recording.wav");
        if (language) upstreamForm.append("language", language.slice(0, 2));

        let text = "";
        try {
          const upstream = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}` },
            body: upstreamForm,
            signal: request.signal,
          });
          if (!upstream.ok) {
            console.error(`Transcription failed with HTTP ${upstream.status}`);
            if (upstream.status === 429) return fail("transcription_busy", "Too many requests. Please try again shortly.", 429);
            return fail("transcription_failed", "That recording could not be transcribed. Please try again.", 502);
          }
          const json = (await upstream.json().catch(() => ({}))) as { text?: string };
          text = String(json.text ?? "").trim();
        } catch {
          return fail("transcription_service_unreachable", "Transcription could not be reached. Please retry.", 502);
        }
        if (!text) return fail("no_speech_detected", "Could not hear any speech. Please try again.", 422);

        const requestId = (request.headers.get("x-request-id") || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80)
          || `tr_${crypto.randomUUID()}`;
        try {
          await spendCredits({
            uid,
            feature: "voice_transcription",
            credits,
            note: `Voice transcription (${duration}s)`,
            requestId,
          });
        } catch {
          return fail("insufficient_credits", "You don't have enough credits to transcribe this recording.", 402);
        }
        const { logUsage } = await import("@/lib/analytics.server");
        await logUsage({ uid, feature: "voice_transcription", model: MODEL }).catch(() => undefined);
        return Response.json({ text, duration, creditsCharged: credits });
      },
    },
  },
});
