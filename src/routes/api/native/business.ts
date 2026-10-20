/**
 * AI Business bridge for the BQ Sqwad AI Android app.
 *
 * The website talks to the Business workspace through TanStack server functions
 * (`src/lib/business-workspace.functions.ts`). A native client cannot speak that
 * RPC protocol, so this route exposes exactly the same server logic over plain
 * HTTP: same Firestore collections, same subscription gate
 * (`requireBusinessAccess`), same per-feature gate (`requireFeature`), same
 * ownership checks and the same Firebase ID-token verification.
 *
 * No provider secrets, channel tokens or pricing decisions are ever made on the
 * phone: the client only sends an action name plus validated inputs.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { nativeError, verifyNativeUser } from "@/lib/native-api.server";

type NativeUser = { uid: string; email: string | null; isAdmin?: boolean };

/** Loads the shared business modules and re-verifies the subscription. */
async function businessCtx(user: NativeUser, route: string) {
  const business = await import("@/lib/business.server");
  const workspace = await import("@/lib/business-workspace.server");
  const access = await business.requireBusinessAccess(user, route, null);
  return { business, workspace, access };
}

/** The full workspace snapshot the native Business screen renders from. */
async function snapshot(user: NativeUser) {
  const { business, workspace, access } = await businessCtx(user, "/api/native/business");
  const pricing = await business.getBusinessPricing();
  const tier = pricing.tiers.find((t) => t.id === access.tierId) ?? null;
  const periodStart = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const [assistants, channels, conversations, knowledge, leads, bookings, analytics] =
    await Promise.all([
      workspace.listAssistants(user.uid),
      workspace.listChannels(user.uid),
      workspace.listConversations(user.uid, 100),
      workspace.listKnowledge(user.uid),
      workspace.listCapturedLeads(user.uid),
      workspace.listBookings(user.uid),
      workspace.workspaceAnalytics(user.uid, periodStart),
    ]);

  const catalog = await import("@/lib/business-catalog");
  const gated = [...catalog.DIFFERENTIATORS, "custom_voice" as const];
  const bypass = await (await import("@/lib/admin-plan-switch.server")).adminBypass(user).catch(() => false);
  const features = bypass
    ? [...new Set([...(catalog.TIER_FEATURES["business_premium"] ?? []), ...gated])]
    : [
        ...(catalog.TIER_FEATURES[access.tierId ?? ""] ?? []),
        ...gated.filter((f) => catalog.featureUnlocked(access.tierId, f, access.addons)),
      ].filter((f, i, arr) => arr.indexOf(f) === i);

  return {
    access,
    isAdmin: user.isAdmin === true,
    tier,
    // The server stays the single source of truth for what a plan costs.
    plans: pricing.tiers,
    currency: pricing.currency,
    features,
    assistants,
    channels,
    conversations,
    knowledge,
    leads,
    bookings,
    analytics,
  };
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("saveAssistant"),
    id: z.string().trim().max(120).optional(),
    name: z.string().trim().min(2).max(80),
    department: z.string().trim().max(80).optional(),
    persona: z.string().trim().max(4000).default(""),
    greeting: z.string().trim().min(2).max(400),
    enabled: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("setAssistantEnabled"),
    id: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal("addKnowledge"),
    assistantId: z.string().trim().min(1).max(120),
    title: z.string().trim().min(2).max(200),
    kind: z.enum(["faq", "file", "url", "text"]),
    content: z.string().trim().min(2).max(200_000),
  }),
  z.object({
    action: z.literal("removeKnowledge"),
    id: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("connectTelegram"),
    assistantId: z.string().trim().min(1).max(120),
    botToken: z.string().trim().min(20).max(200),
  }),
  z.object({
    action: z.literal("disconnectChannel"),
    id: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("resolveConversation"),
    id: z.string().trim().min(1).max(120),
    resolved: z.boolean(),
  }),
  z.object({
    action: z.literal("replyToConversation"),
    id: z.string().trim().min(1).max(120),
    text: z.string().trim().min(1).max(4000),
  }),
  z.object({
    action: z.literal("testAssistant"),
    assistantId: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(4000),
  }),
]);

async function runAction(user: NativeUser, input: z.infer<typeof actionSchema>) {
  const route = `/api/native/business/${input.action}`;
  const { workspace, access } = await businessCtx(user, route);

  switch (input.action) {
    case "saveAssistant": {
      const assistant = await workspace.saveAssistant(
        user.uid,
        {
        ...(input.id ? { id: input.id } : {}),
        name: input.name,
        department: input.department ?? "",
        persona: input.persona,
        greeting: input.greeting,
        language: "en",
        allowedDomains: [],
        enabled: input.enabled,
        },
        user,
      );
      return { assistant, assistants: await workspace.listAssistants(user.uid) };
    }

    case "setAssistantEnabled": {
      const existing = await workspace.getAssistantById(input.id);
      if (!existing || (existing.ownerUid !== user.uid && !user.isAdmin)) {
        throw new Error("Assistant not found.");
      }
      const assistant = await workspace.saveAssistant(
        user.uid,
        {
        id: existing.id,
        name: existing.name,
        department: existing.department,
        persona: existing.persona,
        greeting: existing.greeting,
        language: existing.language,
        allowedDomains: existing.allowedDomains,
        enabled: input.enabled,
        },
        user,
      );
      return { assistant, assistants: await workspace.listAssistants(user.uid) };
    }

    case "addKnowledge": {
      await workspace.requireFeature(user, access, "knowledge", route, null);
      let content = input.content;
      if (input.kind === "url") {
        const { safeFetchText } = await import("@/lib/safe-fetch.server");
        const { body: html } = await safeFetchText(input.content, {
          maxBytes: 2_000_000,
          timeoutMs: 10_000,
        });
        content = html
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 60_000);
        if (content.length < 40) throw new Error("That page had no readable text.");
      }
      await workspace.addKnowledge(
        user.uid,
        { assistantId: input.assistantId, title: input.title, kind: input.kind, content },
        user,
      );
      return { knowledge: await workspace.listKnowledge(user.uid) };
    }

    case "removeKnowledge": {
      await workspace.deleteKnowledge(input.id, user);
      return { knowledge: await workspace.listKnowledge(user.uid) };
    }

    case "connectTelegram": {
      await workspace.requireFeature(user, access, "channel_telegram", route, null);
      const me = (await fetch(`https://api.telegram.org/bot${input.botToken}/getMe`).then((r) =>
        r.json(),
      )) as { ok: boolean; result?: { id: number; username?: string } };
      if (!me.ok || !me.result) throw new Error("Telegram rejected that bot token.");

      const channel = await workspace.saveChannel(user.uid, {
        assistantId: input.assistantId,
        kind: "telegram",
        token: input.botToken,
        externalId: String(me.result.id),
        label: me.result.username ? `@${me.result.username}` : "Telegram bot",
        status: "pending",
      });

      // The webhook URL always comes from the server, never from the phone.
      const origin = process.env["PUBLIC_ORIGIN"] ?? "https://bqsqwadai.com";
      const hook = `${new URL(origin).origin}/api/public/telegram?c=${channel.id}`;
      const set = (await fetch(`https://api.telegram.org/bot${input.botToken}/setWebhook`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: hook,
          secret_token: channel.verifyToken,
          allowed_updates: ["message"],
        }),
      }).then((r) => r.json())) as { ok: boolean; description?: string };

      const saved = await workspace.saveChannel(user.uid, {
        assistantId: input.assistantId,
        kind: "telegram",
        token: input.botToken,
        externalId: String(me.result.id),
        label: me.result.username ? `@${me.result.username}` : "Telegram bot",
        status: set.ok ? "connected" : "error",
        ...(set.ok ? {} : { lastError: set.description ?? "Telegram rejected the webhook." }),
        ...(channel.verifyToken ? { verifyToken: channel.verifyToken } : {}),
      });
      return { channel: saved, channels: await workspace.listChannels(user.uid) };
    }

    case "disconnectChannel": {
      await workspace.deleteChannel(input.id, user);
      return { channels: await workspace.listChannels(user.uid) };
    }

    case "resolveConversation": {
      await workspace.setConversationResolved(input.id, input.resolved, user);
      return { conversations: await workspace.listConversations(user.uid, 100) };
    }

    case "replyToConversation": {
      await workspace.requireFeature(user, access, "inbox", route, null);
      return workspace.replyAsHuman(input.id, input.text, user);
    }

    case "testAssistant": {
      const assistant = await workspace.getAssistantById(input.assistantId);
      if (!assistant || (assistant.ownerUid !== user.uid && !user.isAdmin)) {
        throw new Error("Assistant not found.");
      }
      const { replyAsAssistant } = await import("@/lib/business-assistant.server");
      return replyAsAssistant({
        assistant,
        channel: "widget",
        contactId: `owner_test_${user.uid}`,
        contactName: "Owner test",
        message: input.message,
        origin: null,
      });
    }
  }
}

export const Route = createFileRoute("/api/native/business")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await verifyNativeUser(request);
        if (!user) return nativeError("Sign in required.", 401);
        try {
          const conversationId = new URL(request.url).searchParams.get("conversationId");
          if (conversationId) {
            const { workspace, access } = await businessCtx(user, "/api/native/business/inbox");
            await workspace.requireFeature(
              user,
              access,
              "inbox",
              "/api/native/business/inbox",
              null,
            );
            return Response.json({
              messages: await workspace.listMessages(user.uid, conversationId),
            });
          }
          return Response.json(await snapshot(user));
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load AI Business.";
          return nativeError(message, 403);
        }
      },

      POST: async ({ request }) => {
        const user = await verifyNativeUser(request);
        if (!user) return nativeError("Sign in required.", 401);
        let input: z.infer<typeof actionSchema>;
        try {
          input = actionSchema.parse(await request.json());
        } catch {
          return nativeError("That business request was not valid.", 400);
        }
        try {
          return Response.json(await runAction(user, input));
        } catch (error) {
          const message = error instanceof Error ? error.message : "That action failed.";
          return nativeError(message, 400);
        }
      },
    },
  },
});
