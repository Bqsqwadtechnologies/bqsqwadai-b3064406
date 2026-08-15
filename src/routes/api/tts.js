/**
 * Voice output endpoint shared by Live Voice, Live Camera narration, the Audio
 * Translator and the Business assistant preview.
 *
 * Open to every signed-in-or-not visitor because voice selection is a standard
 * platform feature (never credit-gated), but a business custom brand voice is
 * only usable by its owner, so that path verifies the caller's token.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
const bodySchema = z.object({
    text: z.string().trim().min(1).max(4000),
    voiceId: z.string().trim().max(60).optional(),
    lang: z.string().trim().max(20).optional(),
    /** Present only for a business's own cloned brand voice. */
    idToken: z.string().min(20).optional(),
    assistantId: z.string().trim().max(80).optional(),
});
export const Route = createFileRoute("/api/tts")({
    server: {
        handlers: {
            POST: async ({ request }) => {
                let parsed;
                try {
                    parsed = bodySchema.parse(await request.json());
                }
                catch {
                    return Response.json({ error: "Invalid speech request." }, { status: 400 });
                }
                // Abuse guard: speech synthesis is metered per caller (IP or account).
                const caller = request.headers.get("cf-connecting-ip") ??
                    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
                    "anonymous";
                const { rateLimit } = await import("@/lib/guard.server");
                const limit = await rateLimit("tts", caller, 90, 60000);
                if (!limit.allowed) {
                    return Response.json({ error: "Too many speech requests. Please wait a moment." }, { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } });
                }
                try {
                    let customVoiceId;
                    // §5 — a cloned brand voice is scoped to the business that owns it.
                    if (parsed.voiceId?.startsWith("custom:") && parsed.idToken && parsed.assistantId) {
                        const admin = await import("@/lib/firebase-admin.server");
                        const voices = await import("@/lib/business-voice.server");
                        const user = await admin.verifyIdToken(parsed.idToken);
                        customVoiceId =
                            (await voices.resolveCustomVoiceForOwner(user.uid, parsed.voiceId)) ?? undefined;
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
                }
                catch (error) {
                    const message = error instanceof Error ? error.message : "Speech failed.";
                    // "unavailable" = no engine configured; the client speaks on-device.
                    const status = message === "unavailable" ? 503 : 502;
                    return Response.json({ error: message }, { status });
                }
            },
        },
    },
});
