/**
 * Streaming conversational turn for the shared BQ Sqwad Voice Engine.
 *
 * One endpoint serves Live Voice and Live Camera: the caller sends the spoken
 * turn (plus the current camera frame when the question needs eyes) and the
 * reply is streamed back as plain text so the UI can show it progressively and
 * start speaking the first sentence long before generation finishes.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  idToken: z.string().min(20),
  question: z.string().trim().min(1).max(2000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) }))
    .max(16)
    .optional(),
  /** Current camera frame — only sent when the turn actually needs vision. */
  imageDataUrl: z.string().startsWith("data:image/").max(8_000_000).optional(),
  style: z
    .enum(["concise", "balanced", "detailed", "friendly", "professional"])
    .default("balanced"),
  language: z.string().trim().max(20).default("en-US"),
  responseMode: z.enum(["normal", "smart"]).default("normal"),
});

const STYLE_RULES: Record<string, string> = {
  concise: "Answer in one or two short sentences. No preamble.",
  balanced: "Answer in two or three natural sentences. Lead with the answer, no preamble.",
  detailed: "Answer thoroughly but stay spoken-friendly, up to about 120 words.",
  friendly: "Answer warmly and personally, like a close friend on a call.",
  professional: "Answer precisely and professionally, calm and measured.",
};

export const Route = createFileRoute("/api/voice-turn")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Invalid voice request." }, { status: 400 });
        }

        let uid: string;
        try {
          const { requireUid } = await import("@/lib/chat.server");
          uid = await requireUid(parsed.idToken);
        } catch {
          return Response.json({ error: "Please sign in again to use voice." }, { status: 401 });
        }

        // Every pre-flight check runs in parallel: they are independent, and
        // running them in sequence added a fixed delay to every spoken turn.
        const [{ rateLimit }, { adminGetDoc }] = await Promise.all([
          import("@/lib/guard.server"),
          import("@/lib/firebase-admin.server"),
        ]);
        const [limit, profile] = await Promise.all([
          rateLimit("voice-turn", uid, 60, 60_000),
          adminGetDoc(`users/${uid}`),
        ]);
        if (!limit.allowed) {
          return Response.json(
            { error: "You are speaking faster than we can answer. Give it a second." },
            { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
          );
        }
        if (profile?.suspended === true) {
          return Response.json({ error: "Your account is suspended." }, { status: 403 });
        }

        const { memoryPrompt } = await import("@/lib/memory.server");
        const memory = await memoryPrompt(uid, profile?.memoryEnabled !== false);

        if (parsed.imageDataUrl) {
          const { getBalance, getPricing } = await import("@/lib/credits.server");
          const [pricing, balance] = await Promise.all([getPricing(), getBalance(uid)]);
          if (!pricing.camera.enabled) {
            return Response.json(
              { error: "Live Camera is temporarily disabled." },
              { status: 503 },
            );
          }
          if (balance.total < 1) {
            return Response.json(
              { error: "You are out of credits. Top up to keep using Live Camera." },
              { status: 402 },
            );
          }
        }

        const { streamText, tool } = await import("ai");
        // Live Voice uses the SAME central assistant router as every other
        // surface: one model-selection path, no separate voice provider setup.
        const { BQ_SYSTEM_PROMPT, noteProviderFailure, noteProviderSuccess } =
          await import("@/lib/ai-gateway.server");
        const { selectAssistant } = await import("@/lib/assistant.server");
        const providers = (
          await selectAssistant({
            text: parsed.question,
            hasFile: Boolean(parsed.imageDataUrl),
          })
        ).chain;
        if (providers.length === 0) {
          return Response.json(
            { error: "AI services are temporarily unavailable. Please try again shortly." },
            { status: 503 },
          );
        }

        const system = [
          BQ_SYSTEM_PROMPT,
          `USER ACCOUNT CONTEXT:
          Name: ${profile?.displayName || "User"}
          Account Created: ${profile?.createdAt || "Unknown"}
          Credits: ${profile?.credits || 0}
          Plan: ${profile?.plan || "Free"}
          Voice Selection: ${parsed.style}
          `,
          memory,
          parsed.responseMode === "smart"
            ? `You are in Smart Practice mode for mock interviews, practice conversations, accessibility, and permitted open-resource work. Return text only; the UI will display the answer and will not speak it. Give a direct, concise answer first, use readable short paragraphs or numbered steps when useful, and never claim to have seen content that is not in the current camera/screen frame. Do not provide covert answers for closed-book or proctored assessments or help the user misrepresent AI assistance; offer practice or explanatory help instead.`
            : `You are in a live, spoken conversation. Reply in natural spoken language with no markdown, lists, emoji or stage directions — every word is read aloud.`,
          parsed.responseMode === "smart" ? "Prefer a clear, compact on-screen answer. Use numbered items for multiple questions and include a short explanation only when it improves understanding." : (STYLE_RULES[parsed.style] ?? STYLE_RULES.balanced),
          `LANGUAGE: Detect the language, dialect, and register the user just spoke in. Respond EXACTLY in that same language—including Nigerian English, Nigerian Pidgin, Igbo, Yoruba, Hausa, French, Spanish, Chinese, or a mix of them. NEVER translate their dialect to formal English or "correct" their speech unless explicitly asked. Your response must preserve their specific cultural and regional tone.
          
          IF the user spoke in Pidgin, your entire response MUST be in Pidgin.
          IF the user spoke in Igbo/Yoruba, your entire response MUST be in that language.
          
          Preferred language hint: ${parsed.language && parsed.language !== "auto" ? parsed.language : "Auto-detect"}. Always prioritize the ACTUALLY SPOKEN language over this hint.`,
          `Keep spoken answers short unless the user asks for detail: a few natural sentences, answer first.`,
          parsed.imageDataUrl
            ? `You can also see the user's live screen or camera. The CURRENT frame always wins over anything seen earlier: name what is in view with a confidence word, read visible text verbatim, and mention left/right/near/far only when it matters. If the question is not about the view, just answer it and do not describe the scene.`
            : `You have no visual context in this turn — never claim to see anything.`,
          `The user may interrupt you at any moment, so lead with the answer.`,
          `If the user shares a new lasting detail about themselves, their preferences, or their world, remember it. If they ask you to forget something, call forgetFact.`,
        ].join("\n\n");

        const history = (parsed.history ?? []).map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.text,
        }));

        const started = Date.now();
        const primary = providers[0]!;
        const billingFeature = parsed.imageDataUrl ? "live-camera" : "live-voice";
        const billingRequestId = crypto.randomUUID();
        const { canonicalProvider, planIncludesUsage, priceProviderTokens } = await import("@/lib/usage-billing.server");
        const { resolveTokenRule } = await import("@/lib/token-pricing.server");
        const providerId = canonicalProvider(String(primary.provider || ""), String(primary.modelId || ""));
        const tokenRule = await resolveTokenRule({
          model: String(primary.modelId || ""),
          provider: providerId,
          feature: billingFeature,
          planId: String(profile?.plan || "") || undefined,
          customerClass: profile?.customerClass === "free" ? "free" : "paid",
        });
        if (!tokenRule) {
          return Response.json({ error: "Live AI token pricing is not configured. Please contact support." }, { status: 503 });
        }
        if (parsed.imageDataUrl && (typeof tokenRule.inputImageCreditsPerToken !== "number" || !Number.isFinite(tokenRule.inputImageCreditsPerToken) || tokenRule.inputImageCreditsPerToken < 0)) {
          return Response.json({ error: "Live Camera image-token pricing is not configured in Admin Live Credit Pricing." }, { status: 503 });
        }
        try {
          const { withFallback } = await import("@/lib/ai-fallback.server");
          const result = (streamText as any)({
            model: withFallback(primary.model, providers.slice(1).map((p: any) => p.model)),
            system,
            messages: [
              ...history,
              parsed.imageDataUrl
                ? {
                    role: "user" as const,
                    content: [
                      { type: "text" as const, text: parsed.question },
                      { type: "image" as const, image: new URL(parsed.imageDataUrl) },
                    ],
                  }
                : { role: "user" as const, content: parsed.question },
            ],
            tools: {
              rememberFact: {
                description: "Save a new lasting detail about the user, their preferences, or their world to long-term memory.",
                parameters: z.object({
                  fact: z.string().describe("The specific detail to remember."),
                }),
                execute: async ({ fact }: { fact: string }) => {
                  const { saveMemory } = await import("@/lib/memory.server");
                  await saveMemory(uid, { key: fact.slice(0, 30), value: fact, category: "other" });
                  return { success: true };
                },
              } as any,
              forgetFact: {
                description: "Remove a detail from the user's long-term memory.",
                parameters: z.object({
                  fact: z.string().describe("The detail to forget."),
                }),
                execute: async ({ fact }: { fact: string }) => {
                  const { listMemories, deleteMemory } = await import("@/lib/memory.server");
                  const memories = await listMemories(uid);
                  const entry = memories.find((m) => m.value.includes(fact) || m.key.includes(fact));
                  if (entry) {
                    await deleteMemory(uid, entry.id);
                  }
                  return { success: true };
                },
              } as any,
            },
            maxSteps: 5,
            abortSignal: request.signal,
            onFinish: async ({ usage }: any) => {
              try {
                const inputDetails = usage?.inputTokenDetails || {};
                const outputDetails = usage?.outputTokenDetails || {};
                const inputTokens = Math.max(0, Number(usage?.inputTokens ?? 0));
                const outputTokens = Math.max(0, Number(usage?.outputTokens ?? 0));
                const reasoningTokens = Math.max(0, Number(outputDetails.reasoningTokens ?? outputDetails.reasoning_tokens ?? usage?.reasoningTokens ?? usage?.reasoning_tokens ?? 0));
                const cachedInputTokens = Math.max(0, Number(inputDetails.cacheReadTokens ?? inputDetails.cachedTokens ?? 0));
                const audioInputTokens = Math.max(0, Number(inputDetails.audioTokens ?? usage?.inputAudioTokens ?? 0));
                const audioOutputTokens = Math.max(0, Number(outputDetails.audioTokens ?? usage?.outputAudioTokens ?? 0));
                const inputImageTokens = Math.max(0, Number(inputDetails.imageTokens ?? usage?.inputImageTokens ?? 0));
                const outputImageTokens = Math.max(0, Number(outputDetails.imageTokens ?? usage?.outputImageTokens ?? 0));
                const measured = await priceProviderTokens({
                  model: String(primary.modelId || ""),
                  provider: providerId,
                  feature: billingFeature,
                  planId: String(profile?.plan || "") || undefined,
                  customerClass: profile?.customerClass === "free" ? "free" : "paid",
                  inputTokens,
                  outputTokens,
                  reasoningTokens,
                  cachedInputTokens,
                  audioInputTokens,
                  audioOutputTokens,
                  inputImageTokens,
                  outputImageTokens,
                });
                const included = await planIncludesUsage(uid, billingFeature);
                if (!included && measured.credits > 0) {
                  const { spendCredits } = await import("@/lib/credits.server");
                  await spendCredits({
                    uid,
                    feature: billingFeature,
                    credits: measured.credits,
                    type: "usage",
                    requestId: billingRequestId,
                    note: `Live token usage · ${providerId}/${primary.modelId} · ${measured.ruleVersion}`,
                    metadata: {
                      provider: providerId,
                      model: primary.modelId,
                      ruleVersion: measured.ruleVersion,
                      inputTokens,
                      outputTokens,
                      reasoningTokens,
                      cachedInputTokens,
                      audioInputTokens,
                      audioOutputTokens,
                      inputImageTokens,
                      outputImageTokens,
                      providerCostUsd: measured.providerCostUsd,
                    },
                  });
                }
                const { logUsage } = await import("@/lib/analytics.server");
                const userAgent = request.headers.get("user-agent") ?? "";
                const clientHint = (request.headers.get("x-bq-client") ?? "").toLowerCase();
                const platform = clientHint === "android" ||
                  (/android/i.test(userAgent) && /(?:;\s*wv\)|capacitor)/i.test(userAgent))
                  ? "android" as const
                  : "web" as const;
                await logUsage({
                  uid,
                  feature: billingFeature,
                  model: primary.modelId,
                  provider: providerId,
                  platform,
                  inputTokens,
                  outputTokens,
                  creditsCharged: included ? 0 : measured.credits,
                  providerCostUsd: measured.providerCostUsd,
                });
              } catch (error) {
                console.error("voice-turn usage settlement failed");
              }
              noteProviderSuccess(primary.provider, Date.now() - started);
            },
          });
          return result.toTextStreamResponse({
            headers: { "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
          });
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          const message = error instanceof Error ? error.message : "Voice request failed.";
          noteProviderFailure(primary.provider, message);
          const { logError } = await import("@/lib/analytics.server");
          await logError({ uid, source: "voice-engine", message });
          return Response.json(
            { error: "The assistant could not answer that. Please try again." },
            { status: 502 },
          );
        }
      },
    },
  },
});
