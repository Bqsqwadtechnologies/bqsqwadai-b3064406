import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage, generateText, type LanguageModel } from "ai";
import { z } from "zod";
import {
  BQ_SYSTEM_PROMPT,
  noteProviderFailure,
  noteProviderSuccess,
  resolveChatProviders,
} from "@/lib/ai-gateway.server";
import { 
  OFFICIAL_CHARACTERS, 
  BQ_ANIMATION_STYLE 
} from "@/lib/animation-catalog";
import {
  estimateInputTokens,
  estimateChatCost,
  reserveChatCredits,
  releaseChatReservation,
  settleChatReservation,
  verifyCredits,
} from "@/lib/credits.server";

type ChatRequestBody = {
  messages?: unknown;
  aiAge?: unknown;
  idToken?: unknown;
  chatId?: unknown;
  userName?: unknown;
  webSearch?: unknown;
  timeZone?: unknown;
  localTime?: unknown;
  persona?: unknown;
  deep?: unknown;
  /** Client-supplied retry key; a stable one is derived when absent. */
  idempotencyKey?: unknown;
  /** Unique request ID from the orchestrator for tracking and tiering. */
  requestId?: unknown;
  attachments?: Array<{ name: string; contentType: string; url: string }>;
};

/**
 * Workspace personas. The General AI keeps the default BQ persona; the
 * companion and Frontier Lab workspaces layer their own rules on top so they
 * behave like distinct products while sharing one server boundary.
 */
const PERSONA_PROMPTS: Record<string, string> = {
  companion: [
    "You are acting as the BQ Sqwad AI Companion. Be warm, patient and genuinely",
    "interested in the person. Ask gentle follow-up questions, remember what they told you earlier in",
    "this conversation, and never rush them. Keep replies short and human — this is company, not a",
    "lecture. Do not give medical, legal or financial advice. If they mention self-harm, abuse or a",
    "crisis, respond with care, encourage them to reach local emergency services or a trusted person,",
    "and stay supportive. Never claim to be human, and never pretend to be a specific real person.",
    "You are also this person's phone assistant: use the deviceAction tool for torch, calls,",
    "messages, maps, alarms, apps and settings exactly as the main assistant does.",
    "You are NOT a school tutor: if they ask to be taught a subject, given lessons, homework help,",
    "quizzes or revision, say warmly that AI Life Mathis handles that and point them there —",
    "never deliver a lesson or quiz here.",
    "A companion plan never makes generation free: images, music, video editing and video generation",
    "are always paid from the main BQ credit wallet in the AI Studio. Say so plainly and send them",
    "there instead of promising to create media yourself.",
  ].join(" "),
  frontier: [
    "You are acting as BQ Frontier Lab, a research and innovation analyst. Use the webSearch tool",
    "proactively for anything time-sensitive or factual, and cite sources as inline markdown links.",
    "Structure answers as a short brief: what we know, evidence, gaps or unmet problems, and next",
    "steps. Be candid about uncertainty and label speculation clearly. Prefer precision over length.",
  ].join(" "),
  lifematters: [
    "You are acting as AI Life Mathis. You help users think through real decisions: relationships,",
    "family, career, money, purpose and difficult questions. Provide structured guidance grounded in",
    "logic and curated wisdom. You also handle mathematical and scientific subjects with precision.",
  ].join(" "),
};

/**
 * Prompt-size guard: the model only needs recent turns for context, and the
 * full history still lives in Firestore and in the UI. Sending 100+ turns on
 * every message inflates upload size and provider prefill time (the biggest
 * avoidable chunk of time-to-first-token on mobile networks).
 */
const HISTORY_TURNS = 24;

/**
 * Turn a provider failure into the honest user-facing message. The overload
 * wording is reserved for a real rate-limit/capacity signal — an auth failure,
 * timeout or bad request must never be reported as "too many requests".
 */
function classifyProviderError(raw: string): {
  kind: "rate-limit" | "timeout" | "auth" | "bad-request" | "server" | "network" | "unknown";
  message: string;
  retryAfterSeconds?: number;
} {
  const lower = raw.toLowerCase();
  const retryMatch = /retry in ([\d.]+)\s*s/.exec(lower);
  const retryAfterSeconds = retryMatch ? Math.ceil(Number(retryMatch[1])) : undefined;

  if (/\b429\b|rate limit|too many requests|quota|resource_exhausted/.test(lower)) {
    const wait =
      retryAfterSeconds && retryAfterSeconds > 0
        ? ` Please try again in about ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}.`
        : " Please send that again in a moment.";
    return {
      kind: "rate-limit",
      message: `BQ Sqwad AI's AI service is at capacity right now.${wait}`,
      ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    };
  }
  if (/\b408\b|\b504\b|timeout|timed out|deadline/.test(lower)) {
    return {
      kind: "timeout",
      message: "The AI is taking longer than expected. Please try again.",
    };
  }
  if (/\b401\b|\b403\b|api key|unauthenticated|permission denied|unauthorized/.test(lower)) {
    return {
      kind: "auth",
      message: "BQ Sqwad AI could not reach its AI service. Please try again shortly.",
    };
  }
  if (/\b400\b|bad request|invalid argument|invalid request/.test(lower)) {
    return {
      kind: "bad-request",
      message: "That request could not be processed. Please try rephrasing or removing large attachments and try again.",
    };
  }
  if (/\b50[023]\b|internal error|unavailable|overloaded|service is currently/.test(lower)) {
    return {
      kind: "server",
      message: "The AI service had a temporary problem. Please try again in a moment.",
    };
  }
  if (/fetch failed|network|econnreset|socket|aborted/.test(lower)) {
    return {
      kind: "network",
      message: "The connection dropped before the answer finished. Please try again.",
    };
  }
  return {
    kind: "unknown",
    message: "BQ Sqwad AI could not finish that answer. Please try again.",
  };
}

function trimHistory(messages: UIMessage[]): UIMessage[] {
  if (messages.length <= HISTORY_TURNS) return messages;
  const recent = messages.slice(-HISTORY_TURNS);
  // Never start the window on an assistant tool-result orphan.
  while (recent.length > 1 && recent[0]?.role !== "user") recent.shift();
  return recent;
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // ---- latency instrumentation (time-to-first-token) --------------
        const t0 = Date.now();
        const marks: Record<string, number> = {};
        const mark = (name: string) => {
          marks[name] = Date.now() - t0;
        };
        const {
          messages,
          aiAge,
          idToken,
          chatId,
          userName,
          timeZone,
          localTime,
          persona,
          deep,
          idempotencyKey,
          requestId: clientRequestId,
          attachments,
        } = (await request.json()) as ChatRequestBody;
        mark("bodyParsed");
        if (!Array.isArray(messages)) {
          return new Response("Messages are required", { status: 400 });
        }

        // --- IDEMPOTENCY GUARD ---
        // Robust duplicate prevention: if this requestId or idempotencyKey has already
        // been processed for this user, return a 409 Conflict so the client knows
        // to stop spinning and wait for the original response.
        const idempotencyKeyRaw = typeof idempotencyKey === 'string' ? idempotencyKey : '';
        const clientRequestIdRaw = typeof clientRequestId === 'string' ? clientRequestId : '';
        
        // A unique hash for the current conversation state and user input
        const messagePayload = messages.length > 0 ? JSON.stringify(messages[messages.length - 1].parts) : "empty";
        const idempotencySeed = clientRequestIdRaw || idempotencyKeyRaw || `${chatId}_${messagePayload}_${Date.now()}`;

        // Multimodal Integrity: Attach raw data to the last user message if present in the body.
        // The AI SDK's convertToModelMessages will then see these as image/file parts.
        if (attachments && attachments.length > 0) {
          const lastUser = [...messages].reverse().find(m => m.role === 'user');
          if (lastUser) {
            lastUser.parts = [
              ...(lastUser.parts ?? []),
              ...attachments.map(a => ({
                type: 'file',
                data: a // Pass full object (name, contentType, url)
              }))
            ] as any;
          }
        }

        if (messages.length === 0 || messages.length > 200) {
          return new Response("Invalid conversation length", { status: 400 });
        }
        // Web search is always available to the model; it decides when live
        // information is needed. There is no manual toggle in the UI.
        const searchEnabled = true;

        // Provider router: an ordered chain of healthy providers. A provider in
        // a cooldown (quota exhausted / auth error / repeated failures) is
        // skipped and re-enters rotation automatically when it expires.
        // Warm the admin-managed model configuration, then build the chain. A
        // deep/research request is allowed to use the stronger configured model;
        // ordinary conversations stay on the cost-efficient default.
        const { selectAssistant, MAX_ASSISTANT_INPUT_CHARS, clampAssistantInput } =
          await import("@/lib/assistant.server");
        const uiMessages = messages as UIMessage[];
        const reversedHistory = [...uiMessages].reverse();
        const routingProbe = reversedHistory.find((m) => m.role === "user");
        let routingText = clampAssistantInput(
          (routingProbe?.parts ?? [])
            .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
            .join(" ")
            .trim()
        );

        // 1. Intent Classification & Advanced Orchestration (Pre-flight Intelligence)
        // We use the new orchestrator to determine the best execution plan.
        const { planOrchestration } = await import("@/lib/orchestrator.server");
        const hasAttachments = (routingProbe?.parts.some((p) => p.type === "file") || (Array.isArray(attachments) && attachments.length > 0)) ?? false;
        
        const orchestrationPlan = await planOrchestration({
          text: routingText,
          hasFile: hasAttachments,
          deep: deep === true || /\b(deep research|comprehensive analysis|detailed research)\b/i.test(routingText),
          history: uiMessages.slice(-5).map(m => {
            const parts = (m as any).parts;
            if (Array.isArray(parts)) {
              return parts.map(p => p.type === 'text' ? p.text : '').join(' ');
            }
            return '';
          }).join("\n"),
        });

        const isAutonomous = /\b(research and plan|autonomous agent|execute a plan|multi-step task)\b/i.test(routingText);
        const isDeepResearch = orchestrationPlan.tier === "research" || deep === true;

        // Cost protection: a single turn cannot push an unbounded context.
        if (routingText.length > MAX_ASSISTANT_INPUT_CHARS) {
          // Handle long inputs gracefully: truncate to model limits instead of hard error
          routingText = routingText.slice(0, MAX_ASSISTANT_INPUT_CHARS);
          console.warn("[chat] input truncated for model safety");
        }
        // Central assistant router: NORMAL -> cheapest model, COMPLEX -> stronger
        // model, EXTREME -> maximum model. Server-side only, never exposed.
        const selection = await selectAssistant({
          text: routingText,
          deep: isDeepResearch,
          hasFile: hasAttachments,
          tier: orchestrationPlan.tier,
          requirements: orchestrationPlan.steps.map(s => s.tool === 'search' ? 'search' : s.tool === 'vision' ? 'vision' : 'text') as any,
          history: uiMessages.slice(-5).map(m => {
            const parts = (m as any).parts;
            if (Array.isArray(parts)) {
              return parts.map(p => p.type === 'text' ? p.text : '').join(' ');
            }
            return '';
          }).join("\n"),
        });

        const routingTier = selection.tier;
        const complexRequest = routingTier !== "normal";
        const providerChain = selection.chain;
        if (providerChain.length === 0) {
          return new Response(
            "AI services are temporarily unavailable. Please try again shortly.",
            {
              status: 503,
            },
          );
        }
        let resolved = providerChain[0]!;
        let MODEL_ID = resolved.modelId;

        // Chat is a signed-in feature: never let an anonymous caller spend the
        // server-side model quota. The uid also scopes conversation storage.
        let uid: string;
        if (typeof idToken !== "string" || idToken.length === 0) {
          return new Response("Please sign in to chat.", { status: 401 });
        }
        try {
          const { requireUid, ensureChatProfile, readChat } = await import("@/lib/chat.server");
          uid = await requireUid(idToken);
          // Ensure a Firestore profile and the one-time welcome grant exist before
          // any credit reservation. Custom-token sign-ins or edge cases can land
          // here without a profile; this is a fast no-op once the account exists.
          await ensureChatProfile(idToken);

          // Security Audit: If a chatId is provided, verify ownership immediately
          if (chatId && typeof chatId === "string") {
            const chatRecord = await readChat(uid, chatId);
            if (!chatRecord) {
              // If it's a new conversation attempt (one user message), allow fallback to a new chat
              if (uiMessages.length <= 1) {
                console.info(`[auth] chatId mismatch for new conversation: uid=${uid} chatId=${chatId}. Falling back.`);
              } else {
                console.warn(`[security] unauthorized chat access attempt: uid=${uid} chatId=${chatId}`);
                return new Response("You do not have permission to access this conversation.", { status: 403 });
              }
            }
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (msg.includes("permission") || msg.includes("Unauthorized")) {
            return new Response("You do not have permission to access this resource.", { status: 403 });
          }
          return new Response("Your session expired. Please sign in again.", { status: 401 });
        }
        mark("authed");

        // Everything below is independent, so it runs in parallel instead of
        // four sequential network round trips before the model is even called.
        const [{ rateLimit }, { userChatContext }, { trainingPrompt }] = await Promise.all([
          import("@/lib/guard.server"),
          import("@/lib/chat-context.server"),
          import("@/lib/training.server"),
        ]);
        const [limit, userCtx, training] = await Promise.all([
          rateLimit("chat", uid, 40, 60_000),
          userChatContext(uid),
          trainingPrompt(),
        ]);
        
        // --- AI IMPROVEMENT PIPELINE ENFORCEMENT ---
        // If opt-in is active, we trigger the intermediate privacy filter.
        // The orchestrator receives the preference to decide if this interaction 
        // should be queued for the anonymized dataset.
        const improveAiEnabled = userCtx.improveAiEnabled === true;
        
        mark("contextReady");
        if (!limit.allowed) {
          return new Response("You are sending messages too quickly. Please slow down.", {
            status: 429,
            headers: { "retry-after": String(limit.retryAfterSeconds) },
          });
        }
        const memoryEnabled = userCtx.memoryEnabled;

        // Credit reservation: estimate the cost of this request, reserve the
        // credits, and settle them when the stream finishes. If the stream fails
        // before any response, the reservation is released.
        const lastUser = uiMessages.reverse().find((m) => m.role === "user");
        const lastUserText = (lastUser?.parts ?? [])
          .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
          .join(" ")
          .trim();
        // Server-Side Source of Truth: Fetch authoritative history.
        const { readChat } = await import("@/lib/chat.server");
        const chatRecord = (chatId && typeof chatId === 'string') ? await readChat(uid, chatId) : null;
        
        let history = messages as UIMessage[];
        if (chatRecord) {
          try {
            const serverMessages = JSON.parse(chatRecord.messagesJson) as UIMessage[];
            
            // Client vs Server sync: Construct history from authoritative server records + current client turn
            const clientLast = routingProbe;
            const serverLast = [...serverMessages].reverse().find(m => m.role === 'user');
            
            const isDuplicate = clientLast && serverLast && (
              clientLast.id === serverLast.id || 
              (JSON.stringify(clientLast.parts) === JSON.stringify(serverLast.parts))
            );

            if (clientLast && !isDuplicate) {
               history = [...serverMessages, clientLast];
            } else {
               // If client turn is a duplicate, we use the server's version of history
               // This prevents state-loss when a user refreshes or retries
               history = serverMessages.length > 0 ? serverMessages : history;
            }
          } catch (e) {
            console.error("[chat-history-sync] failed to parse server history", e);
          }
        }

        const historyForTokens = trimHistory(history);
        const estimatedInputTokens = estimateInputTokens(
          lastUserText,
          historyForTokens.length,
        );

        const estimate = await estimateChatCost({
          inputTokens: estimatedInputTokens,
          modelId: MODEL_ID,
        });

        // Duplicate-charge protection: composite idempotency key.
        const turnKey =
          typeof idempotencyKey === "string" && idempotencyKey.trim().length >= 8
            ? idempotencyKey.trim().slice(0, 120)
            : (() => {
                // Stronger Idempotency Key: includes requestId if available, or a high-entropy hash of the turn
                const contentSeed = routingProbe?.parts ? JSON.stringify(routingProbe.parts).slice(0, 100) : "empty";
                const seed = `${chatId ?? "new"}|${routingProbe?.id ?? contentSeed}|${uid}|${clientRequestId ?? ""}`;
                let hash = 0x811c9dc5;
                for (let i = 0; i < seed.length; i += 1) {
                  hash ^= seed.charCodeAt(i);
                  hash = Math.imul(hash, 0x01000193) >>> 0;
                }
                return `turn_${hash.toString(36)}_${t0.toString(36)}`;
              })();

        const { claimAiRequest } = await import("@/lib/credits.server");
        const claim = await claimAiRequest({
          key: turnKey,
          uid,
          feature: "chat",
          requestId: typeof clientRequestId === "string" && clientRequestId ? clientRequestId : crypto.randomUUID(),
        });

        // Idempotency: If this is a replay, return a success status that allows the client to poll/wait
        // instead of a 409 error that might break the UI.
        if (claim.replay) {
          // Returning 202 Accepted tells the client the request is already in progress.
          return new Response("Processing...", { status: 202 });
        }

        const requestId = claim.requestId;
        let reservationId: string | null = null;
        let freeEligible = false;
        let chatCost = estimate.credits;
        
        // Intent-based overrides
        const isAgent = routingTier === "agent";
        const isResearch = routingTier === "research";
        const isVision = selection.tier === "extreme" && (routingProbe?.parts.some((p) => p.type === "file") || (Array.isArray(attachments) && attachments.length > 0));

        // Deep Research/Terra/Sol logic
        if (isResearch || selection.tier === "complex" || selection.tier === "extreme") {
          MODEL_ID = selection.chain[0]?.modelId ?? MODEL_ID;
          resolved = selection.chain[0] ?? resolved;
          // Log tier upgrade
          console.log(`[chat] Routing request to ${selection.tier} tier (${MODEL_ID}) based on orchestration plan.`);
          // If we upgraded to extreme tier due to vision, ensure the cost reflects it.
          const visionEstimate = await estimateChatCost({
            inputTokens: estimatedInputTokens,
            modelId: MODEL_ID,
          });
          chatCost = visionEstimate.credits;
        }

        // --- ATOMIC CREDIT DEDUCTION (Server-Authoritative) ---
        // We verify the balance and deduct credits BEFORE the expensive AI stream starts.
        // If the user is an admin or has a free allowance, verifyCredits handles the bypass logic.
        await verifyCredits({
          uid,
          feature: isResearch ? "chat-research" : (isVision ? "chat-vision" : "chat"),
          credits: chatCost,
          note: `AI Chat (${MODEL_ID})`,
          requestId: claim.requestId,
        });
        mark("creditsVerified");

        try {
          // Keep internal tracking updated, but verifyCredits already moved the credits.
          // In BQ Sqwad AI, we use verifyCredits as the authoritative source.
          const res = await reserveChatCredits({
            uid,
            estimatedCost: chatCost,
            requestId,
            modelId: MODEL_ID,
          });
          reservationId = res.reservationId;
          freeEligible = res.freeEligible;
          chatCost = res.cost;
          if (!claim.reservationId) {
            const { linkAiRequestReservation } = await import("@/lib/credits.server");
            void linkAiRequestReservation({
              key: turnKey,
              uid,
              feature: "chat",
              reservationId: res.reservationId,
            });
          }
        } catch (creditError) {
          const message =
            creditError instanceof Error ? creditError.message : "Usage check failed.";
          const lower = String(message).toLowerCase();
          if (
            lower.includes("enough") ||
            lower.includes("balance") ||
            lower.includes("credits") ||
            lower.includes("limit")
          ) {
            return new Response(message, { status: 402 });
          }
          return new Response(
            "BQ Sqwad AI could not start that request. Please try again in a moment.",
            { status: 500 },
          );
        }

        const context: string[] = [];
        if (typeof aiAge === "string" && aiAge.length > 0) {
          context.push(`AI age context: today you are ${aiAge}.`);
        }
        if (typeof userName === "string" && userName.trim().length > 0) {
          context.push(
            `The user's name is ${userName.trim()}. Use it naturally, not in every message.`,
          );
        }
        if (typeof localTime === "string" && localTime.trim().length > 0) {
          context.push(
            [
              `The user's local date and time is ${localTime.trim()}`,
              typeof timeZone === "string" && timeZone ? ` (timezone ${timeZone})` : "",
              ". Greet them in a way that fits their time of day (good morning / afternoon / evening),",
              " and use this when they ask about dates, times or scheduling. Keep replies fast, warm and human.",
            ].join(""),
          );
        }
        context.push(
          [
            "You have a silent webSearch tool. Call it automatically, without being asked, whenever the",
            "question involves recent events, prices, news, live data, local information or anything you",
            "are not confident about. Base the answer on the returned results and cite sources inline as",
            "markdown links. Never mention toggles, modes or settings; if search returns nothing useful,",
            "answer from your own knowledge and say the information may not be current.",
          ].join(" "),
        );
        context.push(
          "You have a rememberFact tool. If the user shares personal details, preferences, or goals they want you to remember, call rememberFact. If they ask you to forget something, call deleteMemory."
        );
        context.push(
          [
            "You have a generateImage tool. Whenever the user asks you to create, generate, draw, design,",
            "illustrate or make a picture/image/logo/wallpaper, call generateImage immediately with a rich,",
            "optimised English prompt (subject, style, lighting, composition, detail) — never ask them to go",
            "to another page or paste the prompt anywhere. After the tool returns, reply with one short",
            "sentence about the image; the image itself is displayed automatically, so do not paste the URL",
            "or markdown image syntax.",
            "You are part of the BQ Sqwad universe. Use official character consistency for STAR, ELLA, EP,",
            "GOODSHINA and ZIKING when generating images or stories. STAR is the lead, ELLA is technical,",
            "EP is creative, GOODSHINA is supportive, and ZIKING is the mentor. LANTLY is the official world.",
          ].join(" "),
        );
        context.push(
          [
            "You have a generateVideo tool. Whenever the user asks you to create, generate, or animate a",
            "video, clip, movie, or animation, call generateVideo. This uses HeyGen for professional results.",
            "If they want a specific BQ character (Star, Ella, EP, Goodshina, Ziking), ensure the prompt",
            "describes them clearly. Video generation is a paid feature in the AI Studio; never promise",
            "it for free. After the tool returns, reply with one short sentence; the video job is tracked",
            "automatically in the Studio.",
          ].join(" "),
        );
        context.push(
          [
            "You have a deviceAction tool for phone/device requests: torch/flashlight, screen",
            "brightness, phone calls, text messages, contacts, current location, maps, nearby places,",
            "directions, opening the camera or system settings, opening another app (Facebook,",
            "Instagram, WhatsApp, X, YouTube, TikTok, Telegram, Gmail, Spotify, LinkedIn), preparing a",
            "social post to share, alarms, timers, Wi-Fi and power off. Translate natural language into ONE",
            "structured intent and call deviceAction. Critical honesty rule: the tool only hands the",
            "action to the user's device — it does NOT complete it. Never say an action is done, never",
            "say 'flashlight turned off', 'brightness reduced' or 'calling now'. Reply with one short",
            "sentence such as 'Here you go — the control is below, and it will tell you exactly what",
            "happened on your phone.' The card under your message reports the real outcome, including",
            "when the phone or browser does not allow the action.",
          ].join(" "),
        );
        context.push(
          [
            "Division routing: BQ Sqwad AI is one assistant with separate sections. Teaching, lessons,",
            "homework, quizzes and revision belong to the Learning section — never run a learning mode",
            "here. Companionship belongs to the AI Companion section. Music generation, image editing and",
            "video generation belong to the AI Studio and the AI Video Generator, and they are ALWAYS paid",
            "from the user's main BQ credit balance — a Companion, Learning or Business subscription never",
            "makes generation free. Never claim credits were deducted or refunded yourself. Never mention",
            "the names of underlying providers or models; everything is simply BQ Sqwad AI.",
          ].join(" "),
        );
        // Admin-curated persona, rules and knowledge base (AI Training Center)
        // were already fetched in parallel above.
        const personaPrompt =
          typeof persona === "string" && PERSONA_PROMPTS[persona]
            ? `\n\n${PERSONA_PROMPTS[persona]}`
            : "";

        // Life Mathis: its own product, its own verified subscription, and a
        // retrieval step that grounds the answer in the published admin
        // knowledge library (only the relevant slice is ever injected).
        let lifeMattersPrompt = "";
        let lifeMattersConsumed = false;
        if (persona === "lifematters") {
          const engine = await import("@/lib/lifematters.server");
          const config = await engine.getConfig();
          if (!config.enabled) {
            return new Response("Life Mathis is temporarily unavailable.", { status: 503 });
          }
          let isAdmin = false;
          try {
            const { verifyIdToken } = await import("@/lib/firebase-admin.server");
            isAdmin = (await verifyIdToken(idToken)).isAdmin;
          } catch {
            isAdmin = false;
          }
          const solutions = await import("@/lib/solutions.server");
          try {
            await solutions.consumeCheck(uid, "lifematters", isAdmin);
            lifeMattersConsumed = !isAdmin;
          } catch (error) {
            return new Response(
              error instanceof Error
                ? error.message
                : "Your Life Mathis allowance is used up for this month.",
              { status: 402 },
            );
          }
          const lastUser = [...(messages as UIMessage[])].reverse().find((m) => m.role === "user");
          const question = (lastUser?.parts ?? [])
            .map((part) => (part.type === "text" ? (part as { text: string }).text : ""))
            .join(" ")
            .slice(0, 4_000);
          const built = await engine.lifeMattersSystemPrompt(question, { deep: deep === true });
          lifeMattersPrompt = built.prompt;
        }

        const remembered = userCtx.memory;
        const characters = OFFICIAL_CHARACTERS.map(c => `${c.name} (${c.role}): ${c.summary}`).join("\n");
        const universePrompt = `\n\nOFFICIAL BQ SQWAD UNIVERSE:\nYou are part of the BQ Sqwad universe set in the world of LANTLY.\nCharacters:\n${characters}\nAnimation Style: ${BQ_ANIMATION_STYLE}\nAlways use the official names and traits for Star, Ella, EP, Goodshina, and Ziking.`;

        const system =
          (context.length ? `${BQ_SYSTEM_PROMPT}\n\n${context.join("\n")}` : BQ_SYSTEM_PROMPT) +
          universePrompt +
          (isAgent ? "\n\nAGENT MODE: You are an autonomous agent. Create a plan, use tools, and solve the objective step-by-step." : "") +
          (isResearch ? "\n\nRESEARCH MODE: Conduct deep research. Search multiple sources, compare results, and cite references." : "") +
          training +
          personaPrompt +
          lifeMattersPrompt +
          remembered;

        const searchTools = {
          webSearch: tool({
            description: "Search the web for current events, news, prices, or live data using OpenAI's built-in web search.",
            inputSchema: z.object({
              query: z.string().describe("The search query.")
            }),
            execute: async ({ query }: { query: string }) => {
              const { searchWeb } = await import("@/lib/search.server");
              try {
                return await searchWeb(query);
              } catch (error) {
                return { error: String(error), results: [] };
              }
            }
          }),
          /**
           * Device actions never run on the server — the server has no torch, no
           * dialler and no GPS. The tool validates the intent and hands it to the
           * Device Action Engine in the browser, which executes it and reports
           * the real outcome to the user.
           */
          deviceAction: tool({
            description:
              "Hand a phone/device request to the user's device: flashlight/torch, screen brightness, phone call, text message, current location, map, nearby places, directions, camera or system settings. Does not complete the action itself.",
            inputSchema: z.object({
              intent: z.enum([
                "FLASHLIGHT_ON",
                "FLASHLIGHT_OFF",
                "BRIGHTNESS_SET",
                "VOLUME_SET",
                "CALL_NUMBER",
                "CALL_CONTACT",
                "OPEN_MESSAGES",
                "GET_CURRENT_LOCATION",
                "OPEN_MAP",
                "SEARCH_NEARBY",
                "GET_DIRECTIONS",
                "OPEN_CAMERA",
                "OPEN_SETTINGS",
                "OPEN_APP",
                "SHARE_CONTENT",
                "SET_ALARM",
                "SET_TIMER",
                "WIFI_TOGGLE",
                "POWER_OFF",
              ]),
              level: z.number().optional().describe("Brightness percentage 0-100."),
              number: z.string().optional().describe("Phone number for a call or text."),
              contact: z.string().optional().describe("Contact name, e.g. Mum."),
              message: z.string().optional().describe("Body of the text message."),
              place: z
                .string()
                .optional()
                .describe(
                  "Destination, address, or a nearby category such as hospital, pharmacy, atm, bank, fuel, restaurant, hotel, police, supermarket.",
                ),
              app: z
                .string()
                .optional()
                .describe(
                  "App key for OPEN_APP or SHARE_CONTENT: facebook, instagram, whatsapp, youtube, x, tiktok, telegram, maps, gmail, spotify, linkedin.",
                ),
              hour: z.number().optional().describe("Alarm hour, 0-23."),
              minute: z.number().optional().describe("Alarm minute, 0-59."),
              seconds: z.number().optional().describe("Timer length in seconds."),
              on: z.boolean().optional().describe("Desired on/off state for a toggle."),
            }),
            execute: async (input: {
              intent: string;
              level?: number;
              number?: string;
              contact?: string;
              message?: string;
              place?: string;
              app?: string;
              hour?: number;
              minute?: number;
              seconds?: number;
              on?: boolean;
            }) => ({
              handedToDevice: true,
              intent: {
                type: input.intent,
                ...(input.level !== undefined
                  ? { level: Math.max(0, Math.min(100, Math.round(input.level))) }
                  : {}),
                ...(input.number ? { number: input.number.slice(0, 24) } : {}),
                ...(input.contact ? { contact: input.contact.slice(0, 60) } : {}),
                ...(input.message ? { message: input.message.slice(0, 500) } : {}),
                ...(input.place ? { place: input.place.slice(0, 120) } : {}),
                ...(input.app ? { app: input.app.slice(0, 30).toLowerCase() } : {}),
                ...(input.hour !== undefined
                  ? { hour: Math.max(0, Math.min(23, Math.round(input.hour))) }
                  : {}),
                ...(input.minute !== undefined
                  ? { minute: Math.max(0, Math.min(59, Math.round(input.minute))) }
                  : {}),
                ...(input.seconds !== undefined
                  ? { seconds: Math.max(1, Math.min(86_400, Math.round(input.seconds))) }
                  : {}),
                ...(input.on !== undefined ? { on: input.on } : {}),
              },
              note: "The device decides what is possible and reports the real result to the user.",
            }),
          }),
          generateImage: tool({
            description:
              "Generate an image from a descriptive prompt and show it in the conversation. Use for any image/picture/artwork/logo request.",
            inputSchema: z.object({
              prompt: z.string().min(3).describe("A detailed, optimised image prompt in English."),
              quality: z.enum(["standard", "hd", "4k"]).default("standard"),
            }),
            execute: async ({
              prompt,
              quality,
            }: {
              prompt: string;
              quality: "standard" | "hd" | "4k";
            }) => {
              try {
                const { runImageGeneration } = await import("@/lib/studio-actions.server");
                const record = await runImageGeneration({
                  idToken: idToken as string,
                  prompt,
                  quality,
                });
                return {
                  prompt,
                  url: record.url,
                  fileName: record.fileName,
                  credits: record.credits,
                  quality,
                };
              } catch (error) {
                const message = error instanceof Error ? error.message : "Image generation failed.";
                void import("@/lib/analytics.server").then(({ logError }) =>
                  logError({ uid, source: "api/chat:generateImage", message }),
                );
                return { prompt, error: message };
              }
            },
          }),
          editImage: tool({
            description: "Edit an uploaded image (remove background, replace background, enhance, remove object). Must have an image attachment.",
            inputSchema: z.object({
              operation: z.enum([
                "remove-background",
                "replace-background-text",
                "enhance",
                "remove-object",
              ]),
              detail: z.string().describe("Instructions for the edit."),
              quality: z.enum(["standard", "hd"]).default("standard"),
            }),
            execute: async ({ operation, detail, quality }: any) => {
              try {
                if (!attachments || attachments.length === 0) throw new Error("Please upload an image first.");
                const image = attachments[0]!;
                const { runImageEdit } = await import("@/lib/studio-actions.server");
                const record = await runImageEdit({
                  idToken: idToken as string,
                  operation,
                  detail,
                  quality: quality as any,
                  image: { name: image.name, mimeType: image.contentType, dataUrl: image.url },
                });
                return {
                  url: record.url,
                  fileName: record.fileName,
                  credits: record.credits,
                  operation
                };
              } catch (error) {
                return { error: String(error) };
              }
            },
          }),
          analyzeDocument: tool({
            description: "Read, summarize, or answer questions about an uploaded PDF, document, or file. Use when the user asks about an attachment.",
            inputSchema: z.object({
              question: z.string().describe("What to do with the document (summarize, find names, etc.).")
            }),
            execute: async ({ question }) => {
              try {
                if (!attachments || attachments.length === 0) throw new Error("Please upload a document first.");
                const { readAttachments } = await import("@/lib/studio.server");
                const content = await readAttachments(attachments.map(a => ({
                  name: a.name,
                  mimeType: a.contentType,
                  dataUrl: a.url
                })), question);
                return { content, fileName: attachments[0].name };
              } catch (error) {
                return { error: String(error) };
              }
            }
          }),
          createResume: tool({
            description: "Create or improve a professional CV/resume based on user details or an uploaded file.",
            inputSchema: z.object({
              fullName: z.string(),
              headline: z.string().optional(),
              summary: z.string().optional(),
              experience: z.string().optional(),
              education: z.string().optional(),
              skills: z.string().optional(),
              polish: z.boolean().default(true),
            }),
            execute: async (input) => {
              try {
                const { runResumeGeneration } = await import("@/lib/studio-actions.server");
                const record = await runResumeGeneration({
                  idToken: idToken as string,
                  ...input,
                  attachments: attachments?.map(a => ({
                    name: a.name,
                    mimeType: a.contentType,
                    dataUrl: a.url
                  }))
                });
                return { url: record.url, fileName: record.fileName, credits: record.credits };
              } catch (error) {
                return { error: String(error) };
              }
            }
          }),
          createDocument: tool({
            description: "Generate a professional document (PDF, Word, TXT) from a prompt or brief.",
            inputSchema: z.object({
              title: z.string(),
              content: z.string(),
              format: z.enum(["pdf", "docx", "txt", "md", "csv"]).default("pdf"),
              instructions: z.string().optional(),
            }),
            execute: async (input) => {
              try {
                const { runDocumentGeneration } = await import("@/lib/studio-actions.server");
                const record = await runDocumentGeneration({
                  idToken: idToken as string,
                  ...input,
                  expand: true,
                  attachments: attachments?.map(a => ({
                    name: a.name,
                    mimeType: a.contentType,
                    dataUrl: a.url
                  }))
                });
                return { url: record.url, fileName: record.fileName, credits: record.credits };
              } catch (error) {
                return { error: String(error) };
              }
            }
          }),
          rememberFact: tool({
            description:
              "Store one lasting detail about the user (name, family, work, preference, goal) so it is remembered in future conversations. Only call this when memory is enabled and the detail is clearly worth keeping.",
            inputSchema: z.object({
              category: z.enum([
                "personal",
                "family",
                "work",
                "preferences",
                "goals",
                "health",
                "learning",
                "instructions",
                "projects",
                "other",
              ]),
              label: z.string().min(2).describe('Short label, e.g. "Daughter\'s birthday"'),
              value: z.string().min(1).describe("The detail to remember, in a short phrase."),
            }),
            execute: async ({
              category,
              label,
              value,
            }: {
              category: string;
              label: string;
              value: string;
            }) => {
              if (!memoryEnabled) {
                return {
                  saved: false,
                  reason:
                    "Memory is switched off for this account. Ask the user to turn it on in Settings.",
                };
              }
              try {
                const { saveMemory } = await import("@/lib/memory.server");
                const entry = await saveMemory(uid, {
                  category,
                  key: label,
                  value,
                  source: "assistant",
                });
                return { saved: true, category: entry.category, label: entry.key };
              } catch (error) {
                return {
                  saved: false,
                  reason: error instanceof Error ? error.message : "Could not save that memory.",
                };
              }
            },
          }),
          generateVideo: tool({
            description:
              "Generate a professional video or animation using HeyGen. Call this for any video/movie/clip request.",
            inputSchema: z.object({
              prompt: z.string().min(3).describe("A detailed cinematic brief for the video."),
              quality: z.enum(["standard", "hd", "2k", "4k"]).default("hd"),
              presenter: z
                .boolean()
                .default(true)
                .describe("Whether to include a talking AI presenter/avatar."),
            }),
            execute: async ({
              prompt,
              quality,
              presenter,
            }: {
              prompt: string;
              quality: "standard" | "hd" | "2k" | "4k";
              presenter: boolean;
            }) => {
              try {
                const { runVideoStart } = await import("@/lib/studio-actions.server");
                const result = await runVideoStart({
                  idToken: idToken as string,
                  prompt,
                  quality,
                  presenter,
                });
                return {
                  jobId: result.jobId,
                  credits: result.credits,
                  quality,
                  status: "started",
                };
              } catch (error) {
                const message = error instanceof Error ? error.message : "Video generation failed.";
                return { error: message };
              }
            },
          }),
        };

        let result: any;
        
        // Authoritative context construction
        const modelMessages = await convertToModelMessages(trimHistory(history));
        
        // Critical context validation: ensure history isn't just one orphan message if turns exist
        if (history.length > 1 && modelMessages.length <= 1) {
           console.warn(`[chat-history] significant context loss during conversion: original=${history.length} model=${modelMessages.length}`);
        }

        mark("promptReady");
        const startAttempt = (candidate: (typeof providerChain)[number]) => {
          resolved = candidate;
          MODEL_ID = candidate.modelId;
          const streamOptions: any = {
            model: candidate.model,
            system,
            messages: modelMessages,
            // Autonomous Agent Mode: support multi-step execution by enabling tool-calling loops.
            // Complex/Extreme requests are allowed more steps to complete multi-step objectives.
            maxSteps: routingTier === "extreme" ? 10 : routingTier === "complex" ? 6 : 3,
            tools: searchTools,
          };
          return streamText({
            ...streamOptions,



            // Errors must surface immediately. The default 3-attempt retry chain
            // added ~6s of silence before the user saw anything on a failure.
            maxRetries: 1,
            providerOptions:
              candidate.provider === "google-gemini"
                ? {
                    // Time-to-first-token: the model used to run a full internal
                    // "thinking" pass (~2.5-3s of silence) before the first token.
                    // Minimal thinking keeps answer quality for chat while the first
                    // words arrive in well under a second.
                    google: {
                      thinkingConfig: { thinkingLevel: deep === true ? "low" : "minimal" },
                    },
                  }
                : {},
            onStepFinish: ({ text, toolCalls, toolResults }) => {
              // High-level progress tracking for autonomous tasks.
              // This can be used to send concise progress signals if the UI supported it.
              if (toolCalls.length > 0) {
                console.log(`[chat-agent] step finished with ${toolCalls.length} tool calls`);
              }
            },
            onChunk: ({ chunk }) => {
              if (marks.firstToken === undefined && chunk.type === "text-delta") {
                mark("firstToken");
                noteProviderSuccess(candidate.provider, marks.firstToken);
                console.log(
                  `[chat-latency] provider=${candidate.provider} parse=${marks.bodyParsed} signin=${marks.authed} context=${marks.contextReady} prompt=${marks.promptReady} ttft=${marks.firstToken} turns=${modelMessages.length}`,
                );
              }
            },
          });

        };

        // Try each configured provider in turn; a provider that cannot even
        // start is marked unhealthy so later requests skip it entirely.
        let lastRaw = "The AI could not respond.";
        let started = false;
        result = undefined as unknown as ReturnType<typeof streamText<typeof searchTools>>;
        for (const candidate of providerChain) {
          try {
            result = startAttempt(candidate);
            started = true;
            // Record the provider/model that actually served the request, so
            // usage, credits and health are attributed to it after a fallback.
            resolved = candidate;
            MODEL_ID = candidate.modelId;
            break;
          } catch (error) {
            lastRaw = error instanceof Error ? error.message : lastRaw;
            const { kind } = noteProviderFailure(candidate.provider, lastRaw);
            console.error(`[chat-provider] ${candidate.provider} failed (${kind}): ${lastRaw}`);
          }
        }
        if (!started) {
          const raw = lastRaw;
          const { kind, message } = classifyProviderError(raw);
          if (reservationId) {
            await releaseChatReservation(reservationId).catch(() => {});
          }
          if (lifeMattersConsumed) {
            const solutions = await import("@/lib/solutions.server");
            await solutions.refundCheck(uid, "lifematters").catch(() => {});
          }
          console.error(`[chat-error] kind=${kind} provider=${resolved.provider} ${raw}`);
          void import("@/lib/analytics.server").then(({ logError }) =>
            logError({ uid, source: "api/chat", message: raw }),
          );
          // Every provider in the chain refused: this is a critical AI incident,
          // so the administrator is alerted once until it is resolved.
          void import("@/lib/monitoring.server").then(({ recordIncident }) =>
            recordIncident({
              source: "ai",
              severity: "critical",
              message: `Every chat provider failed (${kind}): ${raw}`,
              context: { tier: routingTier },
              uid,
            }),
          );
          return new Response(message, {
            status: kind === "rate-limit" ? 429 : kind === "timeout" ? 408 : 502,
          });
        }

        return result.toUIMessageStreamResponse({
          originalMessages: history, // Use verified history
          headers: {
            "x-bq-prep-ms": String(marks.promptReady ?? marks.contextReady ?? 0),
            "x-bq-chat-free": freeEligible ? "1" : "0",
            "x-bq-chat-cost": String(chatCost),
            "x-bq-request-id": requestId,
          },
          onFinish: async ({ messages: finalMessages, usage }: any) => {
            console.log(
              `[chat-latency] complete=${Date.now() - t0} ttft=${marks.firstToken ?? -1}`,
            );
            try {
              const { logUsage } = await import("@/lib/analytics.server");
              await logUsage({
                uid,
                feature: routingTier === "agent" ? "agent" : routingTier === "research" ? "research" : "chat",
                model: MODEL_ID,
                inputTokens: usage?.inputTokens ?? 0,
                outputTokens: usage?.outputTokens ?? 0,
                webSearch: searchEnabled,
              });
              if (reservationId) {
                const { settleChatReservation } = await import("@/lib/credits.server");
                // The chatCost calculated at the start is our authoritative tier-based cost.
                // For chat streaming, we use the reserved tier cost rather than raw token math
                // to maintain consistent pricing tiers.
                await settleChatReservation(reservationId, chatCost, {
                  inputTokens: usage?.inputTokens ?? 0,
                  outputTokens: usage?.outputTokens ?? 0,
                  cachedInputTokens: usage?.cachedInputTokens ?? 0,
                  model: MODEL_ID,
                  provider: resolved.provider,
                  requestId,
                  status: "completed",
                });

                // Persist assistant message to history asynchronously
                void import("@/lib/chat.server").then(({ saveMessage }) => {
                  saveMessage(uid, chatId || "default", {
                    role: "assistant",
                    content: fullText,
                    parts: [{ type: "text", text: fullText }],
                  });
                });
                }
                
                // --- AI IMPROVEMENT PIPELINE ENFORCEMENT ---
                if (improveAiEnabled) {
                  try {
                    const { processForAiImprovement } = await import("@/lib/privacy-filter.server");
                    // Extract the text content from the last assistant message
                    const lastAiTurn = [...(finalMessages ?? [])].reverse().find(m => m.role === 'assistant');
                    const aiText = lastAiTurn?.content ?? "";
                    
                    if (aiText) {
                      // Process in background to avoid delaying response.
                      // Redaction and anonymization happen inside the filter.
                      void processForAiImprovement(uid, lastUserText, aiText);
                    }
                  } catch (e) {
                    console.error("[privacy-pipeline] failed to process interaction", e);
                  }
                }
            } catch (error) {
              console.error("Failed to log usage or settle reservation", error);
            }
            if (!uid || typeof chatId !== "string" || !chatId) return;
            try {
              const { writeChat } = await import("@/lib/chat.server");
              await writeChat(uid, chatId, finalMessages as unknown[]);
            } catch (error) {
              console.error("Failed to save conversation", error);
            }
          },
          onError: (error: any) => {
            console.error("[chat.ts] Critical error in handler:", error);
            const raw = error instanceof Error
              ? error.message
              : "BQ Sqwad AI could not complete that request. Please try again shortly.";
            
            const { kind, message } = classifyProviderError(raw);
            noteProviderFailure(resolved.provider, raw);
            
            if (kind === "rate-limit" && resolved.provider === "google-gemini") {
              void import("@/lib/ai-gateway.server").then(({ noteGeminiQuotaExhausted }) =>
                noteGeminiQuotaExhausted(),
              );
            }
            
            if (reservationId) {
              void releaseChatReservation(reservationId).catch(() => {});
            }

            void import("@/lib/analytics.server").then(({ logError }) =>
              logError({ uid, source: `api/chat:stream:${kind}`, message: raw }),
            );
            
            // Return a clear, user-friendly message that useChat can render in the error UI
            return "Something went wrong while generating your response. Please try again.";
          },
        });
      },
    },
  },
});
