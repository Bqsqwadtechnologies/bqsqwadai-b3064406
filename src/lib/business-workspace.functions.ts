/**
 * Business AI Control Panel server functions.
 *
 * Every handler verifies the Firebase ID token, re-checks the subscription
 * against Firestore and enforces the tier's feature list + plan limits before
 * doing anything. Channel credentials are encrypted server-side and never
 * returned to the browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(20);
const tokenInput = z.object({ idToken: token });

async function ctx(idToken: string, route: string) {
  const admin = await import("./firebase-admin.server");
  const business = await import("./business.server");
  const workspace = await import("./business-workspace.server");
  let ip: string | null = null;
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    ip = getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    ip = null;
  }
  const user = await admin.verifyIdToken(idToken);
  const access = await business.requireBusinessAccess(user, route, ip);
  return { user, access, business, workspace, ip };
}

/* -------------------------------------------------------------------------- */
/* Workspace snapshot                                                          */
/* -------------------------------------------------------------------------- */

export const getWorkspace = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const { user, access, workspace, business } = await ctx(data.idToken, "/business/workspace");
    const pricing = await business.getBusinessPricing();
    const tier = pricing.tiers.find((t) => t.id === access.tierId) ?? null;
    const periodStart = new Date(Date.now() - 30 * 86_400_000).toISOString();

    const [
      assistants,
      channels,
      conversations,
      knowledge,
      leads,
      bookings,
      workflows,
      team,
      crm,
      documents,
      analytics,
    ] = await Promise.all([
      workspace.listAssistants(user.uid),
      workspace.listChannels(user.uid),
      workspace.listConversations(user.uid, 100),
      workspace.listKnowledge(user.uid),
      workspace.listCapturedLeads(user.uid),
      workspace.listBookings(user.uid),
      workspace.listWorkflows(user.uid),
      workspace.listTeam(user.uid),
      workspace.getCrmConfig(user.uid),
      workspace.listDocumentAnalyses(user.uid),
      workspace.workspaceAnalytics(user.uid, periodStart),
    ]);

    const catalog = await import("./business-catalog");
    // Tier features plus any advanced add-on the account has actually paid for,
    // so the UI shows exactly what the server-side gate will allow.
    // "custom_voice" is a paid add-on rather than a tier differentiator, so it
    // is checked alongside the differentiator list.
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
      isAdmin: user.isAdmin,
      tier,
      features,
      assistants,
      channels,
      conversations,
      knowledge,
      leads,
      bookings,
      workflows,
      team,
      crm,
      documents,
      analytics,
    };
  });

/** Read-only, account-scoped Business Studio entitlement and storage metrics. */
export const getBusinessStudioMetrics = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const business = await import("./business.server");
    const vault = await import("./business-vault.server");
    const user = await admin.verifyIdToken(data.idToken);
    // getAccess returns the actual subscription record, including an expired
    // plan's real expiry timestamp, without granting access to protected data.
    const [access, storage] = await Promise.all([
      business.getAccess(user.uid),
      vault.getBusinessStorage(user.uid),
    ]);
    return {
      access: {
        active: access.active,
        status: access.status,
        tierName: access.tierName,
        expiresAt: access.expiresAt,
      },
      serverNowIso: new Date().toISOString(),
      storage: vault.storageMeterView(storage, access.active),
    };
  });

/* -------------------------------------------------------------------------- */
/* Assistants                                                                  */
/* -------------------------------------------------------------------------- */

export const upsertAssistant = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        id: z.string().trim().max(120).optional(),
        name: z.string().trim().min(2).max(80),
        department: z.string().trim().max(80).optional(),
        persona: z.string().trim().max(4000),
        greeting: z.string().trim().min(2).max(400),
        language: z.string().trim().min(2).max(10).default("en"),
        allowedDomains: z.array(z.string().trim().max(120)).max(20).default([]),
        enabled: z.boolean().default(true),
        industry: z.string().trim().max(40).optional(),
        complianceMode: z.string().trim().max(40).optional(),
        abEnabled: z.boolean().optional(),
        abSplit: z.number().min(0).max(100).optional(),
        personaB: z.string().trim().max(4000).optional(),
        greetingB: z.string().trim().max(400).optional(),
        handoffThreshold: z.number().min(0).max(1).optional(),
        voiceId: z.string().trim().max(60).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, business, ip } = await ctx(
      data.idToken,
      "/business/assistants",
    );
    await workspace.requireFeature(user, access, "assistants", "/business/assistants", ip);

    if (!data.id) {
      const pricing = await business.getBusinessPricing();
      const limit = pricing.tiers.find((t) => t.id === access.tierId)?.limits.assistants ?? 1;
      const existing = await workspace.listAssistants(user.uid);
      if (!user.isAdmin && limit >= 0 && existing.length >= limit) {
        throw new Error(
          `Your plan includes ${limit} assistant${limit === 1 ? "" : "s"}. Upgrade or add an assistant add-on.`,
        );
      }
    }
    if (data.department) {
      await workspace.requireFeature(user, access, "departments", "/business/assistants", ip);
    }
    if (data.abEnabled) {
      await workspace.requireFeature(user, access, "ab_testing", "/business/assistants", ip);
    }
    if (data.industry && data.industry !== "generic") {
      await workspace.requireFeature(user, access, "industry_modules", "/business/assistants", ip);
    }
    if (data.complianceMode && data.complianceMode !== "none") {
      await workspace.requireFeature(user, access, "compliance", "/business/assistants", ip);
    }
    // §5 A cloned brand voice needs the custom-voice entitlement; catalogue
    // voices are free for every business on every tier.
    if (data.voiceId?.startsWith("custom:")) {
      await workspace.requireFeature(user, access, "custom_voice", "/business/assistants", ip);
    }

    const assistant = await workspace.saveAssistant(
      user.uid,
      {
        ...(data.id ? { id: data.id } : {}),
        name: data.name,
        department: data.department ?? "",
        persona: data.persona,
        greeting: data.greeting,
        language: data.language,
        allowedDomains: data.allowedDomains,
        enabled: data.enabled,
        ...(data.industry === undefined ? {} : { industry: data.industry }),
        ...(data.complianceMode === undefined ? {} : { complianceMode: data.complianceMode }),
        ...(data.abEnabled === undefined ? {} : { abEnabled: data.abEnabled }),
        ...(data.abSplit === undefined ? {} : { abSplit: data.abSplit }),
        ...(data.personaB === undefined ? {} : { personaB: data.personaB }),
        ...(data.greetingB === undefined ? {} : { greetingB: data.greetingB }),
        ...(data.handoffThreshold === undefined ? {} : { handoffThreshold: data.handoffThreshold }),
        ...(data.voiceId === undefined ? {} : { voiceId: data.voiceId }),
      },
      user,
    );
    return { assistant, assistants: await workspace.listAssistants(user.uid) };
  });

export const removeAssistant = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/assistants/delete");
    await workspace.deleteAssistant(data.id, user);
    return { assistants: await workspace.listAssistants(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Knowledge training                                                          */
/* -------------------------------------------------------------------------- */

export const uploadKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        title: z.string().trim().min(2).max(200),
        kind: z.enum(["faq", "file", "url", "text"]),
        content: z.string().trim().min(2).max(400_000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/knowledge");
    await workspace.requireFeature(user, access, "knowledge", "/business/knowledge", ip);

    let content = data.content;
    if (data.kind === "url") {
      const { safeFetchText } = await import("./safe-fetch.server");
      const { body: html } = await safeFetchText(data.content, {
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
      { assistantId: data.assistantId, title: data.title, kind: data.kind, content },
      user,
    );
    return { knowledge: await workspace.listKnowledge(user.uid) };
  });

export const removeKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/knowledge/delete");
    await workspace.deleteKnowledge(data.id, user);
    return { knowledge: await workspace.listKnowledge(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Channels                                                                    */
/* -------------------------------------------------------------------------- */

export const connectTelegram = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        botToken: z.string().trim().min(20).max(200),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/channels/telegram");
    await workspace.requireFeature(user, access, "channel_telegram", "/business/channels", ip);

    const me = await fetch(`https://api.telegram.org/bot${data.botToken}/getMe`).then(
      (r) => r.json() as Promise<{ ok: boolean; result?: { id: number; username?: string } }>,
    );
    if (!me.ok || !me.result) throw new Error("Telegram rejected that bot token.");

    const channel = await workspace.saveChannel(user.uid, {
      assistantId: data.assistantId,
      kind: "telegram",
      token: data.botToken,
      externalId: String(me.result.id),
      label: me.result.username ? `@${me.result.username}` : "Telegram bot",
      status: "pending",
    });

    const hook = `${new URL(data.origin).origin}/api/public/telegram?c=${channel.id}`;
    const set = await fetch(`https://api.telegram.org/bot${data.botToken}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: hook,
        secret_token: channel.verifyToken,
        allowed_updates: ["message"],
      }),
    }).then((r) => r.json() as Promise<{ ok: boolean; description?: string }>);

    const saved = await workspace.saveChannel(user.uid, {
      assistantId: data.assistantId,
      kind: "telegram",
      token: data.botToken,
      externalId: String(me.result.id),
      label: me.result.username ? `@${me.result.username}` : "Telegram bot",
      status: set.ok ? "connected" : "error",
      ...(set.ok ? {} : { lastError: set.description ?? "setWebhook failed" }),
      ...(channel.verifyToken ? { verifyToken: channel.verifyToken } : {}),
    });
    if (!set.ok) throw new Error(set.description ?? "Telegram refused the webhook.");
    return { channel: saved, channels: await workspace.listChannels(user.uid), webhook: hook };
  });

export const connectMetaChannel = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        kind: z.enum(["whatsapp", "messenger", "instagram"]),
        accessToken: z.string().trim().min(20).max(500),
        /** WhatsApp phone number id, Facebook page id or Instagram account id. */
        externalId: z.string().trim().min(3).max(80),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/channels/meta");
    const feature =
      data.kind === "whatsapp"
        ? "channel_whatsapp"
        : data.kind === "instagram"
          ? "channel_instagram"
          : "channel_messenger";
    await workspace.requireFeature(user, access, feature, "/business/channels", ip);

    // Real credential validation against the Graph API before we store anything.
    const probe = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(data.externalId)}?access_token=${encodeURIComponent(data.accessToken)}`,
    );
    if (!probe.ok) {
      const body = (await probe.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(body?.error?.message ?? "Meta rejected those credentials.");
    }
    const info = (await probe.json()) as { name?: string; username?: string };

    const channel = await workspace.saveChannel(user.uid, {
      assistantId: data.assistantId,
      kind: data.kind,
      token: data.accessToken,
      externalId: data.externalId,
      label: info.name ?? info.username ?? data.kind,
      status: "connected",
    });
    return {
      channel,
      channels: await workspace.listChannels(user.uid),
      webhook: `${new URL(data.origin).origin}/api/public/meta`,
      verifyToken: channel.verifyToken,
    };
  });

export const disconnectChannel = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/channels/delete");
    await workspace.deleteChannel(data.id, user);
    return { channels: await workspace.listChannels(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Inbox                                                                       */
/* -------------------------------------------------------------------------- */

export const getConversationPage = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({
      idToken: token,
      offset: z.number().int().min(0).max(10000).default(0),
      limit: z.number().int().min(1).max(100).default(50),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/inbox");
    await workspace.requireFeature(user, access, "inbox", "/business/inbox", ip);
    return workspace.listConversationsPage(user.uid, data.offset, data.limit);
  });

export const readConversation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/inbox");
    await workspace.requireFeature(user, access, "inbox", "/business/inbox", ip);
    return { messages: await workspace.listMessages(user.uid, data.id) };
  });

export const resolveConversation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: token, id: z.string().trim().min(1).max(120), resolved: z.boolean() })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/inbox/resolve");
    await workspace.setConversationResolved(data.id, data.resolved, user);
    return { conversations: await workspace.listConversations(user.uid, 100) };
  });

/** Human handoff — the owner replies in the thread and we push it to the customer. */
export const replyToConversation = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        id: z.string().trim().min(1).max(120),
        text: z.string().trim().min(1).max(4000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/inbox/reply");
    await workspace.requireFeature(user, access, "inbox", "/business/inbox", ip);
    return workspace.replyAsHuman(data.id, data.text, user);
  });

/** Owner-side test chat — exercises exactly the same runtime as the live widget. */
export const testAssistant = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        message: z.string().trim().min(1).max(4000),
        voice: z.boolean().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/test");
    if (data.voice) {
      await workspace.requireFeature(user, access, "voice", "/business/voice", ip);
    }
    const assistant = await workspace.getAssistantById(data.assistantId);
    if (!assistant || (assistant.ownerUid !== user.uid && !user.isAdmin)) {
      throw new Error("Assistant not found.");
    }
    const { replyAsAssistant } = await import("./business-assistant.server");
    const result = await replyAsAssistant({
      assistant,
      channel: "widget",
      contactId: `owner_test_${user.uid}`,
      contactName: data.voice ? "Voice test" : "Owner test",
      message: data.message,
      origin: null,
    });
    return result;
  });

/* -------------------------------------------------------------------------- */
/* Leads, bookings, CRM                                                        */
/* -------------------------------------------------------------------------- */

export const captureLead = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(200),
        phone: z.string().trim().max(40).optional(),
        note: z.string().trim().max(2000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/leads");
    await workspace.requireFeature(user, access, "leads", "/business/leads", ip);
    await workspace.createCapturedLead({
      ownerUid: user.uid,
      assistantId: data.assistantId,
      name: data.name,
      email: data.email,
      ...(data.phone ? { phone: data.phone } : {}),
      ...(data.note ? { note: data.note } : {}),
      source: "manual",
    });
    return { leads: await workspace.listCapturedLeads(user.uid) };
  });

export const bookAppointment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(200),
        startsAt: z.string().trim().min(8).max(40),
        note: z.string().trim().max(1000).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/bookings");
    await workspace.requireFeature(user, access, "booking", "/business/bookings", ip);
    await workspace.createBooking({
      ownerUid: user.uid,
      assistantId: data.assistantId,
      name: data.name,
      email: data.email,
      startsAt: new Date(data.startsAt).toISOString(),
      ...(data.note ? { note: data.note } : {}),
    });
    return { bookings: await workspace.listBookings(user.uid) };
  });

export const updateBooking = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        id: z.string().trim().min(1).max(120),
        status: z.enum(["booked", "cancelled", "done"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/bookings/update");
    await workspace.setBookingStatus(data.id, data.status, user);
    return { bookings: await workspace.listBookings(user.uid) };
  });

export const saveCrm = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        provider: z.enum(["hubspot", "webhook", "none"]),
        apiKey: z.string().trim().max(400).optional(),
        endpoint: z.string().trim().max(400).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/crm");
    await workspace.requireFeature(user, access, "crm", "/business/crm", ip);
    if (data.provider === "webhook" && data.endpoint) z.string().url().parse(data.endpoint);
    const crm = await workspace.saveCrmConfig(user.uid, {
      provider: data.provider,
      ...(data.apiKey ? { token: data.apiKey } : {}),
      ...(data.endpoint ? { endpoint: data.endpoint } : {}),
    });
    return { crm };
  });

/* -------------------------------------------------------------------------- */
/* Workflows                                                                   */
/* -------------------------------------------------------------------------- */

export const upsertWorkflow = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        id: z.string().trim().max(120).optional(),
        assistantId: z.string().trim().min(1).max(120),
        name: z.string().trim().min(2).max(120),
        trigger: z.enum(["keyword", "conversation_start", "lead_captured"]),
        keyword: z.string().trim().max(120).default(""),
        action: z.enum(["webhook", "capture_lead", "create_booking", "notify"]),
        endpoint: z.string().trim().max(400).default(""),
        enabled: z.boolean().default(true),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/workflows");
    await workspace.requireFeature(user, access, "workflows", "/business/workflows", ip);
    if (data.endpoint) z.string().url().parse(data.endpoint);
    await workspace.saveWorkflow(user.uid, {
      ...(data.id ? { id: data.id } : {}),
      assistantId: data.assistantId,
      name: data.name,
      trigger: data.trigger,
      keyword: data.keyword,
      action: data.action,
      endpoint: data.endpoint,
      enabled: data.enabled,
    });
    return { workflows: await workspace.listWorkflows(user.uid) };
  });

export const removeWorkflow = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/workflows/delete");
    await workspace.deleteWorkflow(data.id, user);
    return { workflows: await workspace.listWorkflows(user.uid) };
  });

export const runWorkflowTest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        assistantId: z.string().trim().min(1).max(120),
        text: z.string().trim().min(1).max(2000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/workflows/test");
    await workspace.requireFeature(user, access, "workflows", "/business/workflows", ip);
    const fired = await workspace.runWorkflows({
      ownerUid: user.uid,
      assistantId: data.assistantId,
      tierId: user.isAdmin ? "business_premium" : access.tierId,
      event: "keyword",
      text: data.text,
      contactName: "Workflow test",
      contactId: `test_${user.uid}`,
      conversationId: "",
    });
    return { fired, workflows: await workspace.listWorkflows(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Document analysis                                                           */
/* -------------------------------------------------------------------------- */

export const analyseDocument = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        name: z.string().trim().min(1).max(200),
        text: z.string().trim().min(20).max(200_000),
        question: z.string().trim().max(600).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/documents");
    await workspace.requireFeature(user, access, "documents", "/business/documents", ip);
    const { runAssistant } = await import("./assistant.server");
    const { text } = await runAssistant({
      feature: "business-document-analysis",
      uid: user.uid,
      hasFile: true,
      routingText: data.question ?? data.name,
      system:
        "You are a business document analyst. Produce: 1) a 3-line executive summary, 2) key figures and dates, 3) obligations or risks, 4) recommended next actions. Be specific and cite exact wording where relevant.",
      prompt: `Document: ${data.name}\n${data.question ? `Question: ${data.question}\n` : ""}\n---\n${data.text.slice(0, 120_000)}`,
    });
    const analysis = text.trim();
    await workspace.saveDocumentAnalysis({
      ownerUid: user.uid,
      name: data.name,
      summary: analysis.split("\n").filter(Boolean).slice(0, 2).join(" "),
      analysis,
    });
    return { analysis, documents: await workspace.listDocumentAnalyses(user.uid) };
  });

export const readDocument = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/documents/read");
    return { analysis: await workspace.readDocumentAnalysis(data.id, user) };
  });

/* -------------------------------------------------------------------------- */
/* Team seats                                                                  */
/* -------------------------------------------------------------------------- */

export const inviteTeamMember = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        email: z.string().trim().email().max(200),
        role: z.enum(["manager", "agent", "viewer"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, business, ip } = await ctx(data.idToken, "/business/team");
    if (data.role !== "agent") {
      await workspace.requireFeature(user, access, "team_permissions", "/business/team", ip);
    }
    const pricing = await business.getBusinessPricing();
    const limit = pricing.tiers.find((t) => t.id === access.tierId)?.limits.teamMembers ?? 1;
    const team = await workspace.listTeam(user.uid);
    if (!user.isAdmin && limit >= 0 && team.length + 1 >= limit + 1) {
      throw new Error(
        `Your plan includes ${limit} seats. Add an extra-user add-on to invite more.`,
      );
    }
    await workspace.addTeamMember(user.uid, { email: data.email, role: data.role });
    return { team: await workspace.listTeam(user.uid) };
  });

export const removeTeamMemberFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, workspace } = await ctx(data.idToken, "/business/team/remove");
    await workspace.removeTeamMember(data.id, user);
    return { team: await workspace.listTeam(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Advanced differentiators                                                    */
/* -------------------------------------------------------------------------- */

/** Parses "+10,000 AI messages" into a message allowance for forecasting. */
function addonMessages(name: string): number {
  const match = name.replace(/,/g, "").match(/([\d]+)\s*k?/i);
  if (/unlimited/i.test(name)) return 1_000_000;
  if (!match) return 0;
  const value = Number(match[1]);
  return /k\b/i.test(name) ? value * 1000 : value;
}

/**
 * One call that powers the whole Advanced tab: unified profiles, resolution
 * ledger, handoff queue, outreach log, audit trail and bill forecast.
 */
export const getAdvanced = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const { user, access, business } = await ctx(data.idToken, "/business/advanced");
    const intel = await import("./business-intel.server");
    const pricing = await business.getBusinessPricing();
    const tier = pricing.tiers.find((t) => t.id === access.tierId) ?? null;
    const sub = await business.getSubscription(user.uid);

    const catalog = await import("./business-catalog");
    // §9 audit trail is bundled from Premium up and sold as an add-on below it.
    const auditUnlocked =
      user.isAdmin || catalog.featureUnlocked(access.tierId, "audit_explain", access.addons);

    const [profiles, resolution, handoffs, outreach, audit] = await Promise.all([
      intel.listProfiles(user.uid, 200),
      intel.resolutionSnapshot(user.uid),
      intel.listHandoffs(user.uid),
      intel.listOutreach(user.uid),
      auditUnlocked ? intel.listExplanations(user.uid, 200) : Promise.resolve([]),
    ]);

    const forecast = await intel.usageForecast({
      ownerUid: user.uid,
      tierPrice: tier ? (access.cycle === "yearly" ? tier.yearly / 12 : tier.monthly) : 0,
      messagesIncluded: tier?.limits.messages ?? 0,
      cycleStartIso: sub?.startedAt ?? null,
      cycleDays: access.cycle === "yearly" ? 30 : 30,
      addons: pricing.addons
        .filter((a) => a.group === "usage" && a.enabled)
        .map((a) => ({ name: a.name, price: a.price, messages: addonMessages(a.name) })),
      addonsMonthly: access.addonMonthly,
    });

    const entitlements = catalog.DIFFERENTIATORS.map((feature) => ({
      feature,
      label: catalog.FEATURE_LABEL[feature],
      state: user.isAdmin
        ? ("included" as const)
        : catalog.featureState(access.tierId, feature, access.addons),
      price: catalog.featureAddon(feature)?.price ?? 0,
      perUnit: catalog.featureAddon(feature)?.perUnit === true,
      addonId: catalog.featureAddon(feature)?.id ?? null,
    }));

    return {
      profiles,
      resolution,
      handoffs,
      outreach,
      audit,
      forecast,
      entitlements,
      auditUnlocked,
      addonMonthly: access.addonMonthly,
    };
  });

/** Cross-channel transcript for one unified customer profile. */
export const readProfile = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, profileId: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/profile");
    await workspace.requireFeature(user, access, "unified_memory", "/business/advanced", ip);
    const intel = await import("./business-intel.server");
    const profile = await intel.getProfile(user.uid, data.profileId);
    if (!profile) throw new Error("Customer profile not found.");
    return {
      profile,
      messages: await workspace.listMessagesForProfile(user.uid, data.profileId, 300),
    };
  });

/** Manually correct a conversation outcome in the transparency ledger. */
export const setResolutionFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        conversationId: z.string().trim().min(1).max(120),
        resolution: z.enum(["open", "confirmed", "assumed", "escalated"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user } = await ctx(data.idToken, "/business/advanced/resolution");
    const intel = await import("./business-intel.server");
    await intel.setResolution(user.uid, data.conversationId, data.resolution);
    await intel.explain({
      ownerUid: user.uid,
      action: "message_sent",
      conversationId: data.conversationId,
      reason: `Outcome manually set to "${data.resolution}" by ${user.email ?? "the owner"}.`,
    });
    return { resolution: await intel.resolutionSnapshot(user.uid) };
  });

/** A/B results for one assistant. */
export const getAbStats = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, assistantId: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/ab");
    await workspace.requireFeature(user, access, "ab_testing", "/business/advanced", ip);
    const intel = await import("./business-intel.server");
    return { stats: await intel.abStats(user.uid, data.assistantId) };
  });

/** Human agent claims or closes a handoff, with the full transcript attached. */
export const updateHandoff = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        id: z.string().trim().min(1).max(120),
        status: z.enum(["open", "claimed", "closed"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/handoff");
    await workspace.requireFeature(user, access, "human_handoff", "/business/advanced", ip);
    const intel = await import("./business-intel.server");
    await intel.setHandoffStatus(user.uid, data.id, data.status, user.email ?? user.uid);
    return { handoffs: await intel.listHandoffs(user.uid) };
  });

/** Full context transfer: everything the human agent needs, in one payload. */
export const readHandoffContext = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/handoff");
    await workspace.requireFeature(user, access, "human_handoff", "/business/advanced", ip);
    const intel = await import("./business-intel.server");
    const handoff = (await intel.listHandoffs(user.uid)).find((h) => h.id === data.id);
    if (!handoff) throw new Error("Handoff not found.");
    const [thread, profile, audit] = await Promise.all([
      workspace.listMessages(user.uid, handoff.conversationId),
      intel.getProfile(user.uid, handoff.profileId),
      intel.listExplanations(user.uid, 200),
    ]);
    const crossChannel = handoff.profileId
      ? await workspace.listMessagesForProfile(user.uid, handoff.profileId, 300)
      : [];
    return {
      handoff,
      profile,
      thread,
      crossChannel,
      audit: audit.filter((a) => a.conversationId === handoff.conversationId),
    };
  });

/** Proactive outreach — consent and messaging windows enforced server-side. */
export const runOutreach = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        profileId: z.string().trim().min(1).max(120),
        assistantId: z.string().trim().min(1).max(120),
        channel: z.enum(["widget", "telegram", "whatsapp", "messenger", "instagram"]),
        trigger: z.enum([
          "cart_abandoned",
          "missed_appointment",
          "subscription_expiring",
          "ticket_unresolved",
          "custom",
        ]),
        message: z.string().trim().min(2).max(1500),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/outreach");
    await workspace.requireFeature(user, access, "proactive", "/business/advanced", ip);
    const intel = await import("./business-intel.server");
    const record = await intel.sendOutreach({
      ownerUid: user.uid,
      profileId: data.profileId,
      assistantId: data.assistantId,
      channel: data.channel,
      trigger: data.trigger,
      message: data.message,
    });
    await intel.explain({
      ownerUid: user.uid,
      action: "outreach_sent",
      subjectId: data.profileId,
      reason: `Proactive "${data.trigger}" message on ${data.channel}: ${record.status} — ${record.detail}`,
    });
    return { record, outreach: await intel.listOutreach(user.uid) };
  });

/** Record or withdraw outreach consent for a customer. */
export const updateConsent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        profileId: z.string().trim().min(1).max(120),
        channel: z.string().trim().min(1).max(20),
        optedOut: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user } = await ctx(data.idToken, "/business/advanced/consent");
    const intel = await import("./business-intel.server");
    await intel.setOutreachConsent(user.uid, data.profileId, data.channel, data.optedOut);
    return { profiles: await intel.listProfiles(user.uid, 200) };
  });

/**
 * §11 One-click multi-channel deploy: verifies every connected channel for an
 * assistant in one pass, activates the working ones and reports the rest.
 */
export const quickDeploy = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, assistantId: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/advanced/deploy");
    await workspace.requireFeature(user, access, "quick_deploy", "/business/advanced", ip);
    const assistant = await workspace.getAssistantById(data.assistantId);
    if (!assistant || (assistant.ownerUid !== user.uid && !user.isAdmin)) {
      throw new Error("Assistant not found.");
    }

    const channels = (await workspace.listChannels(user.uid)).filter(
      (c) => c.assistantId === data.assistantId,
    );
    const results: Array<{ kind: string; ok: boolean; detail: string }> = [];

    for (const channel of channels) {
      const creds = await workspace.channelToken(channel.id);
      if (!creds) {
        results.push({ kind: channel.kind, ok: false, detail: "No credentials stored." });
        continue;
      }
      let ok = false;
      let detail = "";
      try {
        if (channel.kind === "telegram") {
          const res = await fetch(`https://api.telegram.org/bot${creds.token}/getMe`);
          ok = res.ok;
          detail = ok ? "Bot reachable." : `Telegram rejected the token (${res.status}).`;
        } else {
          const res = await fetch(
            `https://graph.facebook.com/v21.0/me?access_token=${encodeURIComponent(creds.token)}`,
          );
          ok = res.ok;
          detail = ok ? "Meta token valid." : `Meta rejected the token (${res.status}).`;
        }
      } catch (error) {
        detail = error instanceof Error ? error.message : "Verification failed.";
      }
      await workspace.saveChannel(user.uid, {
        assistantId: data.assistantId,
        kind: channel.kind,
        token: creds.token,
        externalId: channel.externalId,
        label: channel.label,
        status: ok ? "connected" : "error",
        ...(ok ? {} : { lastError: detail }),
        ...(channel.verifyToken ? { verifyToken: channel.verifyToken } : {}),
      });
      results.push({ kind: channel.kind, ok, detail });
    }

    const intel = await import("./business-intel.server");
    await intel.explain({
      ownerUid: user.uid,
      action: "workflow_triggered",
      subjectId: data.assistantId,
      reason: `One-click deploy verified ${results.length} channel(s): ${
        results.map((r) => `${r.kind} ${r.ok ? "live" : "failed"}`).join(", ") || "none connected"
      }.`,
    });

    return {
      results,
      publicKey: assistant.publicKey,
      channels: await workspace.listChannels(user.uid),
    };
  });

/* -------------------------------------------------------------------------- */
/* §5 Custom brand voices                                                      */
/* -------------------------------------------------------------------------- */

export const listBrandVoices = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const { user } = await ctx(data.idToken, "/business/voices");
    const voices = await import("./business-voice.server");
    return { voices: await voices.listCustomVoices(user.uid) };
  });

export const createBrandVoice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: token,
        name: z.string().trim().min(2).max(60),
        language: z.string().trim().min(2).max(10).default("en"),
        consentConfirmed: z.literal(true),
        consentName: z.string().trim().min(2).max(120),
        sampleBase64: z.string().min(100),
        sampleMime: z.string().trim().max(60).default("audio/mpeg"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { user, access, workspace, ip } = await ctx(data.idToken, "/business/voices");
    await workspace.requireFeature(user, access, "custom_voice", "/business/voices", ip);
    const voices = await import("./business-voice.server");
    const voice = await voices.createCustomVoice({
      ownerUid: user.uid,
      ownerEmail: user.email ?? null,
      name: data.name,
      language: data.language,
      consentConfirmed: data.consentConfirmed,
      consentName: data.consentName,
      sampleBase64: data.sampleBase64,
      sampleMime: data.sampleMime,
    });
    return { voice, voices: await voices.listCustomVoices(user.uid) };
  });

export const removeBrandVoice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: token, id: z.string().trim().min(1).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { user } = await ctx(data.idToken, "/business/voices");
    const voices = await import("./business-voice.server");
    await voices.deleteCustomVoice(user.uid, data.id);
    return { voices: await voices.listCustomVoices(user.uid) };
  });
