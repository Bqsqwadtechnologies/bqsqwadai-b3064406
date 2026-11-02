/**
 * Voice output endpoint shared by Live Voice, Live Camera narration, the Audio
 * Translator and the Business assistant preview.
 *
 * Every request requires a valid BQ account because speech synthesis uses a
 * paid provider. Custom brand voices are additionally scoped to their owner.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(4000),
  voiceId: z.string().trim().max(60).optional(),
  lang: z.string().trim().max(20).optional(),
  /** Present only for a business's own cloned brand voice. */
  idToken: z.string().min(20),
  assistantId: z.string().trim().max(80).optional(),
});

export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Invalid speech request." }, { status: 400 });
        }

        // TTS uses a paid provider, so every request must belong to a real
        // BQ account. Never let an anonymous visitor spend provider capacity.
        let uid: string;
        try {
          const admin = await import("@/lib/firebase-admin.server");
          const user = await admin.verifyIdToken(parsed.idToken);
          const profile = await admin.adminGetDoc(`users/${user.uid}`);
          if (!profile || profile.suspended === true || profile.disabled === true) {
            return Response.json({ error: "This BQ account is unavailable." }, { status: 403 });
          }
          uid = user.uid;
        } catch {
          return Response.json({ error: "Please sign in to use voice output." }, { status: 401 });
        }

        // Apply a per-account limit so rotating IP addresses cannot bypass it.
        const { rateLimit } = await import("@/lib/guard.server");
        const limit = await rateLimit("tts", uid, 90, 60_000);
        if (!limit.allowed) {
          return Response.json(
            { error: "Too many speech requests. Please wait a moment." },
            { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
          );
        }

        try {
          let customVoiceId: string | undefined;
          // §5 — a cloned brand voice is scoped to the business that owns it.
          if (parsed.voiceId?.startsWith("custom:") && parsed.assistantId) {
            const voices = await import("@/lib/business-voice.server");
            customVoiceId =
              (await voices.resolveCustomVoiceForOwner(uid, parsed.voiceId)) ?? undefined;
            if (!customVoiceId) {
              return Response.json({ error: "That custom voice is not available to this account." }, { status: 403 });
            }
          }

          const { synthesizeSpeech } = await import("@/lib/tts.server");
          const result = await synthesizeSpeech({
            text: parsed.text,
            voiceId: parsed.voiceId?.replace(/^custom:/, "") || undefined,
            lang: parsed.lang,
            customVoiceId,
          });
          return new Response(result.audio, {
            headers: {
              "Content-Type": result.contentType,
              "Cache-Control": "private, max-age=600",
              "X-Voice-Engine": result.engine,
            },
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Speech failed.";
          // "unavailable" = no engine configured; the client speaks on-device.
          const status = message === "unavailable" ? 503 : 502;
          return Response.json({ error: message }, { status });
        }
      },
    },
  },
});
