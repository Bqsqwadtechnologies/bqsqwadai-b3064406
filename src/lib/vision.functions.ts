import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const VISION_MODEL = "google/gemini-3.6-flash";

const frameInput = z.object({
  idToken: z.string().min(20),
  imageDataUrl: z
    .string()
    .startsWith("data:image/")
    .max(8_000_000, "Frame is too large. Try again."),
  question: z.string().trim().max(500).optional(),
  mode: z.enum(["describe", "watch", "read", "identify", "navigate", "ask"]).default("describe"),
  /** Rolling session memory of objects/events already observed by the camera. */
  memory: z.array(z.string().max(400)).max(40).optional(),
});

const PROMPTS: Record<string, string> = {
  describe:
    'Describe what you can see right now in 2-3 short, warm sentences. Name each notable object with your confidence (e.g. "almost certainly", "looks like"), mention people, and briefly note the spatial layout (left/right/near/far).',
  watch:
    "The camera just moved to something new. In ONE short spoken sentence (max 18 words), say only what is in the CENTRE of the view right now, naming the object with confidence. Never mention anything you described before and never mention objects that are no longer visible.",
  read: "Read out any text visible in this image, exactly as written, verbatim (signs, labels, screens, documents). If there is no text, say so plainly.",
  identify:
    "Identify every distinct object or subject you can see, most confident first, with a short confidence word for each, and give 2-3 useful facts about the main one, briefly.",
  navigate:
    "Act as a walking guide. Describe the path ahead, its spatial layout (what is left, right, ahead, and how far), any obstacles, steps, doors, or hazards, and give one short safety tip.",
  ask: 'Answer the user\'s question directly and naturally, like a friend on a video call. If the question is not about the view (for example "how are you?"), just answer it normally and do NOT describe the scene. When the question is about the view, look carefully and answer specifically — name objects with confidence, read any relevant text verbatim, and describe spatial layout or hazards if relevant.',
};

export const analyzeCameraFrame = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => frameInput.parse(data))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("AI vision is not configured.");

    const { requireUid } = await import("@/lib/chat.server");
    const uid = await requireUid(data.idToken);

    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const profile = await adminGetDoc(`users/${uid}`);
    if (profile?.suspended === true) throw new Error("Your account is suspended.");

    const { getBalance, getPricing } = await import("@/lib/credits.server");
    const pricing = await getPricing();
    if (!pricing.camera.enabled) throw new Error("Live Camera is temporarily disabled.");
    const balance = await getBalance(uid);
    const plan = balance.plan;
    if (balance.total < 1) {
      throw new Error(
        "You are out of credits. Live Camera is billed per second — top up in the Credit Store to continue.",
      );
    }

    const { generateText } = await import("ai");
    const { createLovableAiGatewayProvider, BQ_SYSTEM_PROMPT } =
      await import("@/lib/ai-gateway.server");
    const gateway = createLovableAiGatewayProvider(key);

    const instruction =
      data.mode === "ask" && data.question
        ? data.question
        : `${PROMPTS[data.mode]}${data.question ? `\n\nUser question: ${data.question}` : ""}`;

    let text: string;
    let inputTokens = 0;
    let outputTokens = 0;
    const memoryBlock =
      data.memory && data.memory.length > 0
        ? `\n\nSession memory of what you have already seen through this camera (oldest first):\n${data.memory
            .map((m, i) => `${i + 1}. ${m}`)
            .join(
              "\n",
            )}\nUse this memory to answer questions like "where did I put the cup?". If the memory does not contain the answer, say so honestly.`
        : "";
    try {
      const response = await generateText({
        model: gateway(VISION_MODEL),
        system: `${BQ_SYSTEM_PROMPT}\n\nYou are currently seeing through the user's live camera in real time, acting as an expert scene-understanding assistant. Keep answers short and spoken-friendly (under 60 words) because they are read aloud.\n\nBe precise and useful:\n- Identify objects with a confidence qualifier (e.g. "definitely", "looks like", "possibly") rather than guessing blindly.\n- Read any visible text verbatim, do not paraphrase it.\n- Briefly describe spatial layout when it matters (left/right/near/far/behind).\n- Call out hazards or safety concerns immediately and clearly.\n- Answer the user's question directly and specifically — do not give generic descriptions if a specific detail was asked for.\n\nRules: the CURRENT frame always wins over anything you saw earlier. Never keep talking about an object that is no longer in view. Never start a reply with "Describe". Answer normal conversational questions naturally without describing the scene unless asked.${memoryBlock}\n\nAfter your answer, add one final line starting with "MEMO:" that records, in under 20 words, the key objects you can see and where they are. The user never sees that line.`,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instruction },
              { type: "image", image: new URL(data.imageDataUrl) },
            ],
          },
        ],
      });
      text = response.text.trim();
      inputTokens = response.usage?.inputTokens ?? 0;
      outputTokens = response.usage?.outputTokens ?? 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Vision request failed.";
      const { logError } = await import("@/lib/analytics.server");
      await logError({ uid, source: "live-camera", message });
      throw new Error("The camera assistant could not analyse that frame. Please try again.");
    }

    // Split the hidden memory line off the spoken answer.
    let memo: string | null = null;
    const memoMatch = text.match(/^\s*MEMO:\s*(.+)$/im);
    if (memoMatch) {
      memo = memoMatch[1]!.trim().slice(0, 400);
      text = text.replace(/^\s*MEMO:.*$/im, "").trim();
    }

    // Frame analysis itself is covered by the per-second session billing.
    const remaining = (await getBalance(uid)).total;

    const { logUsage } = await import("@/lib/analytics.server");
    await logUsage({
      uid,
      feature: "live-camera",
      model: VISION_MODEL,
      inputTokens,
      outputTokens,
    });

    return { text, memo, credits: remaining, plan, charged: false };
  });
const voiceInput = z.object({
  idToken: z.string().min(20),
  question: z.string().trim().min(1).max(1000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) }))
    .max(12)
    .optional(),
});

/** Text-only spoken question for the Live Voice assistant (no camera frame). */
export const askVoiceAssistant = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => voiceInput.parse(data))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("AI voice is not configured.");

    const { requireUid } = await import("@/lib/chat.server");
    const uid = await requireUid(data.idToken);

    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const profile = await adminGetDoc(`users/${uid}`);
    if (profile?.suspended === true) throw new Error("Your account is suspended.");

    const { generateText } = await import("ai");
    const { createLovableAiGatewayProvider, BQ_SYSTEM_PROMPT } =
      await import("@/lib/ai-gateway.server");
    const gateway = createLovableAiGatewayProvider(key);

    try {
      const response = await generateText({
        model: gateway(VISION_MODEL),
        system: `${BQ_SYSTEM_PROMPT}\n\nYou are in a live spoken conversation. Reply in under 70 words, in natural spoken language without markdown, lists or emoji.`,
        messages: [
          ...(data.history ?? []).map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.text,
          })),
          { role: "user" as const, content: data.question },
        ],
      });
      const text = response.text.trim();
      const { logUsage } = await import("@/lib/analytics.server");
      await logUsage({
        uid,
        feature: "live-voice",
        model: VISION_MODEL,
        inputTokens: response.usage?.inputTokens ?? 0,
        outputTokens: response.usage?.outputTokens ?? 0,
      });
      return { text };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Voice request failed.";
      const { logError } = await import("@/lib/analytics.server");
      await logError({ uid, source: "live-voice", message });
      throw new Error("The voice assistant could not answer that. Please try again.");
    }
  });

/* -------------------------------------------------------------------------- */
/* Smart Camera: does the assistant need a higher capture quality?             */
/* -------------------------------------------------------------------------- */

const assessInput = z.object({
  idToken: z.string().min(20),
  sessionId: z.string().trim().min(4).max(80).optional(),
  currentQuality: z.enum(["standard", "hd", "2k", "4k"]),
  /** Objective measurements taken from the live video track in the browser. */
  metrics: z.object({
    sharpness: z.number().min(0).max(1),
    brightness: z.number().min(0).max(1),
    motion: z.number().min(0).max(1),
    width: z.number().int().min(0).max(10_000),
    height: z.number().int().min(0).max(10_000),
    maxWidth: z.number().int().min(0).max(20_000),
    maxHeight: z.number().int().min(0).max(20_000),
  }),
  question: z.string().trim().max(500).optional(),
  answer: z.string().trim().max(2000).optional(),
});

/**
 * Judges whether the current camera quality is good enough for what the user is
 * actually asking, and — when it is not — returns the next tier up together with
 * its real per-second price and the exact question to ask for permission.
 *
 * The decision, the ceiling and the price all live on the server. The browser
 * only supplies measurements and only ever applies a change the user approved.
 */
export const assessCameraQuality = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => assessInput.parse(data))
  .handler(async ({ data }) => {
    const { requireUid } = await import("@/lib/chat.server");
    const uid = await requireUid(data.idToken);
    const { enforceRateLimit } = await import("@/lib/guard.server");
    await enforceRateLimit("camera-assess", uid, 60, 60_000);

    const credits = await import("@/lib/credits.server");
    const { cameraRate } = await import("@/lib/quality-pricing");
    const camera = await import("@/lib/camera-quality");
    const pricing = await credits.getPricing();
    const policy = await credits.getCameraQualityPolicy();

    const none = {
      recommend: false as const,
      reasons: [] as string[],
      target: null as null | "standard" | "hd" | "2k" | "4k",
      perSecond: 0,
      currentPerSecond: cameraRate(pricing.quality, data.currentQuality),
      question: "",
      message: "",
    };
    if (!policy.smartEnabled) return none;

    const assessment = camera.assessFrame({
      metrics: data.metrics,
      policy,
      ...(data.question ? { question: data.question } : {}),
      ...(data.answer ? { answer: data.answer } : {}),
    });
    if (assessment.sufficient) return { ...none, reasons: assessment.reasons };

    const ceiling = camera.deviceCeiling(data.metrics, policy);
    const target = camera.nextQualityUp(data.currentQuality, ceiling);
    if (!target) {
      return {
        ...none,
        reasons: assessment.reasons,
        message:
          "This is already the highest quality this camera and your plan allow — try moving closer or improving the light.",
      };
    }

    const perSecond = cameraRate(pricing.quality, target);
    const balance = await credits.getBalance(uid);
    if (balance.total < perSecond * policy.minSecondsAffordable) {
      return {
        ...none,
        reasons: assessment.reasons,
        message: `A clearer ${target.toUpperCase()} view would cost ${perSecond} credits per second and you have ${balance.total} left, so I will stay on the current quality.`,
      };
    }

    return {
      recommend: true as const,
      reasons: assessment.reasons,
      target,
      perSecond,
      currentPerSecond: cameraRate(pricing.quality, data.currentQuality),
      question: camera.upgradeQuestion(target, perSecond, assessment.reasons),
      message: "",
    };
  });
