import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getOpenAiApiKey } from "./ai-gateway.server";

const tokenOnly = z.object({ idToken: z.string().min(20) });

async function requireAdmin(idToken: string) {
  const admin = await import("./firebase-admin.server");
  const user = await admin.verifyIdToken(idToken);
  const { enforceRateLimit } = await import("./guard.server");
  await enforceRateLimit("admin-extra-fn", user.uid, 120, 60_000);
  if (!user.isAdmin) {
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      action: "admin.access_denied",
      target: "admin-extra.functions",
    });
    throw new Error("Forbidden: administrator access required");
  }
  return user;
}

/* ------------------------------- AI training ------------------------------ */

export const getTrainingConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { getTraining } = await import("./training.server");
    return getTraining(true);
  });

const knowledgeEntry = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(2).max(120),
  content: z.string().trim().min(2).max(20_000),
  enabled: z.boolean(),
  updatedAt: z
    .string()
    .max(40)
    .default(() => new Date().toISOString()),
});

export const saveTrainingConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        persona: z.string().trim().max(4000),
        rules: z.array(z.string().trim().min(2).max(400)).max(50),
        knowledge: z.array(knowledgeEntry).max(200),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { saveTraining } = await import("./training.server");
    return saveTraining({
      persona: data.persona,
      rules: data.rules,
      knowledge: data.knowledge,
    });
  });

/* -------------------------------- Referrals ------------------------------- */

export const getReferralAdmin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { listAllReferrals } = await import("./referrals.server");
    const rows = await listAllReferrals(500);
    const byReferrer: Record<string, { email: string; invited: number; credits: number }> = {};
    for (const row of rows) {
      const bucket = (byReferrer[row.referrerUid] ??= {
        email: row.referrerEmail,
        invited: 0,
        credits: 0,
      });
      bucket.invited += 1;
      bucket.credits += row.creditsAwarded;
    }
    return {
      rows: rows.slice(0, 100),
      totals: {
        invited: rows.length,
        verified: rows.filter((r) => r.status !== "pending").length,
        paid: rows.filter((r) => r.status === "paid").length,
        credits: rows.reduce((s, r) => s + r.creditsAwarded, 0),
      },
      leaderboard: Object.entries(byReferrer)
        .map(([uid, value]) => ({ uid, ...value }))
        .sort((a, b) => b.invited - a.invited)
        .slice(0, 10),
    };
  });

/* ------------------------------ Payments view ----------------------------- */

export const getPaymentAdmin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const credits = await import("./credits.server");
    const { paystackConfigured } = await import("./paystack.server");
    const purchases = await credits.listPurchases(undefined, 300);
    const completed = purchases.filter((p) => p.status === "completed");
    return {
      providerReady: paystackConfigured(),
      purchases: purchases.slice(0, 100),
      totals: {
        revenue: completed.reduce((s, p) => s + p.amount, 0),
        creditsSold: completed.reduce((s, p) => s + p.credits, 0),
        pending: purchases.filter((p) => p.status === "pending").length,
        refunded: purchases.filter((p) => p.status === "refunded").length,
        currency: purchases[0]?.currency ?? "USD",
      },
    };
  });

/* --------------------------- User lookup by ID ---------------------------- */

export const adminFindUser = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), query: z.string().trim().min(2).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const admin = await import("./firebase-admin.server");
    const needle = data.query.toLowerCase();
    const users = await admin.adminQuery({ from: [{ collectionId: "users" }], limit: 1000 });
    const matches = users
      .filter((u) =>
        [u.userId, u.email, u.uid, u.username, u.fullName, u.referralCode]
          .map((v) => String(v ?? "").toLowerCase())
          .some((v) => v.includes(needle)),
      )
      .slice(0, 20)
      .map((u) => ({
        uid: String(u.uid ?? u.id ?? ""),
        userId: String(u.userId ?? ""),
        email: String(u.email ?? ""),
        fullName: String(u.fullName ?? ""),
        credits: Number(u.credits) || 0,
        subCredits: Number(u.subCredits) || 0,
        subscriptionPlan: String(u.subscriptionPlan ?? "free"),
        suspended: u.suspended === true,
        referralCode: String(u.referralCode ?? ""),
      }));
    return { matches };
  });

/* --------------------------- Video providers ------------------------------ */

/**
 * Provider console payload: config, live connection status, usage counts and
 * recent generation errors. The API key itself is never returned.
 */
export const getVideoProviderAdmin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const providers = await import("./video-provider.server");
    const heygen = await import("./heygen.server");
    const catalog = await import("./video-catalog.server");
    const analytics = await import("./analytics.server");
    const heygenReady = heygen.heygenConfigured();
    const [config, models, usage, errors] = await Promise.all([
      providers.getVideoProviderConfig(true),
      catalog.getVideoModels(true),
      analytics.listUsageLogs(500),
      analytics.listErrorLogs(120),
    ]);
    const videoUsage = usage.filter((u) => u.feature.startsWith("video-"));
    const byModel: Record<string, number> = {};
    for (const item of videoUsage) byModel[item.model] = (byModel[item.model] ?? 0) + 1;
    return {
      config,
      models,
      kyma: {
        configured: heygenReady,
        ok: heygenReady,
        message: heygenReady
          ? "Video engine connected."
          : "Video engine is not configured yet.",
      },
      usage: {
        total: videoUsage.length,
        kyma: videoUsage.filter((u) => u.feature.startsWith("video-")).length,
        byModel: Object.entries(byModel)
          .map(([model, count]) => ({ model, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 10),
      },
      errors: errors
        .filter((e) => /kling|veo|kyma|video/i.test(`${e.source} ${e.message}`))
        .slice(0, 20),
    };
  });

export const saveVideoProviderAdmin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        preference: z.enum(["heygen"]).optional(),
        klingEnabled: z.boolean().optional(),
        klingModel: z.string().trim().max(60).optional(),
        fallback: z.boolean().optional(),
        presenterForced: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const user = await requireAdmin(data.idToken);
    const providers = await import("./video-provider.server");
    const { logAudit } = await import("./audit.server");
    const { idToken: _token, ...patch } = data;
    const config = await providers.saveVideoProviderConfig(patch);
    await logAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      action: "admin.video_provider_update",
      target: "config/videoProvider",
    });
    return config;
  });

/**
 * Update one entry of the central video-model registry (activation, credit
 * rate, durations, provider model). This is the only place video pricing can
 * change, and every change is written to the audit trail.
 */
export const saveVideoModelAdmin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().trim().min(2).max(60),
        displayName: z.string().trim().min(1).max(80).optional(),
        provider: z.enum(["heygen"]).optional(),
        providerModel: z.string().trim().min(1).max(80).optional(),
        active: z.boolean().optional(),
        creditPerSecond: z.number().positive().max(500).optional(),
        durations: z.array(z.number().int().min(1).max(60)).min(1).max(12).optional(),
        providerDurations: z.array(z.number().int().min(1).max(60)).min(1).max(12).optional(),
        resolution: z.string().trim().min(2).max(24).optional(),
        audio: z.boolean().optional(),
        imageToVideo: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const user = await requireAdmin(data.idToken);
    const catalog = await import("./video-catalog.server");
    const { logAudit } = await import("./audit.server");
    const { idToken: _token, ...patch } = data;
    const models = await catalog.saveVideoModel(patch);
    await logAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      action: "admin.video_model_update",
      target: `config/videoModels#${patch.id}`,
    });
    return models;
  });

/* --------------------------- AI provider health --------------------------- */

/**
 * Secure diagnostics for the AI provider router: status, latency, success and
 * failure counts, rate-limit and cooldown state. No keys, no user content.
 */
export const getAiProviderHealth = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { chatProviderDiagnostics } = await import("./ai-gateway.server");
    const { deviceCommandLayerStatus } = await import("./device-command.server");
    const mainChatKey = process.env.service_account_api_key;
    return {
      providers: chatProviderDiagnostics(),
      /** Honest configuration state of the two dedicated layers. */
      layers: {
        mainChat: {
          label: "Main chat (OpenAI service account)",
          configured: Boolean(mainChatKey && mainChatKey.trim().length > 10),
        },
        deviceCommands: {
          label: "Phone/device command receiver (Gemini)",
          configured: deviceCommandLayerStatus().configured,
        },
      },
      checkedAt: new Date().toISOString(),
    };
  });


/* --------------------- AI models + credit metering ------------------------ */

export const getAiModelSettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const { getAiModelConfig } = await import("./ai-models.server");
    return getAiModelConfig(true);
  });

export const saveAiModelSettings = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        geminiChatModel: z.string().trim().min(2).max(80),
        gatewayChatModel: z.string().trim().min(2).max(80),
        openaiDefaultModel: z.string().trim().min(2).max(80),
        openaiStrongModel: z.string().trim().min(2).max(80),
        openaiExtremeModel: z.string().trim().min(2).max(80),
        metering: z.object({
          creditsPerInputToken: z.number().min(0).max(1),
          creditsPerOutputToken: z.number().min(0).max(1),
          creditsPerCachedInputToken: z.number().min(0).max(1),
          minimumCredits: z.number().min(0).max(100),
          fallbackCredits: z.number().min(0).max(100),
          precision: z.number().int().min(0).max(7),
          conversionRate: z.number().min(0.0001).max(1000),
          minimumBalance: z.number().min(0).max(10_000),
          maxRequestTokens: z.number().int().min(1_000).max(2_000_000),
          maxOutputTokens: z.number().int().min(128).max(2_048),
          usdPerMillionInputTokens: z.number().min(0).max(10_000),
          usdPerMillionOutputTokens: z.number().min(0).max(10_000),
          modelMultipliers: z.record(z.string().min(1).max(60), z.number().min(0).max(1000)),
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const { saveAiModelConfig } = await import("./ai-models.server");
    const { idToken: _idToken, ...next } = data;
    const saved = await saveAiModelConfig(next);
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: "ai.models_updated",
      target: `${saved.openaiDefaultModel} / ${saved.openaiStrongModel}`,
    });
    return saved;
  });

/** Live check of the model ids the configured OpenAI project can actually use. */
export const listOpenAiModels = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenOnly.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const key = getOpenAiApiKey();
    if (!key) return { available: [] as string[], error: "No OpenAI key configured." };
    try {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!res.ok) return { available: [] as string[], error: `Listing failed (${res.status}).` };
      const body = (await res.json()) as { data?: Array<{ id?: string }> };
      const available = (body.data ?? [])
        .map((m) => String(m.id ?? ""))
        .filter((id) => id.startsWith("gpt-") || id.startsWith("o"))
        .sort();
      return { available, error: null as string | null };
    } catch (error) {
      return {
        available: [] as string[],
        error: error instanceof Error ? error.message : "Could not reach OpenAI.",
      };
    }
  });


/* ------------------------ App diagnostics / support ----------------------- */

export const getClientDiagnosticsAdmin = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({
      idToken: z.string().min(20),
      limit: z.number().int().min(1).max(200).optional(),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const actor = await requireAdmin(data.idToken);
    const admin = await import("./firebase-admin.server");
    const rows = await admin.adminQuery({
      from: [{ collectionId: "adminIssues" }],
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: 500,
    });
    const diagnostics = rows
      .filter((row) => row.category === "client_diagnostic" || row.safeCode !== undefined)
      .map((row) => ({
        id: String(row.id ?? ""),
        refCode: String(row.refCode ?? ""),
        severity: String(row.severity ?? "info"),
        state: String(row.state ?? "open"),
        route: String(row.route ?? "unknown"),
        step: String(row.step ?? "unknown"),
        httpStatus: Number(row.httpStatus ?? row.status ?? 0),
        safeCode: String(row.safeCode ?? row.code ?? "unknown"),
        appVersion: String(row.appVersion ?? "unknown"),
        androidVersion: String(row.androidVersion ?? "unknown"),
        signedIn: row.signedIn === true,
        note: typeof row.note === "string" ? row.note.slice(0, 500) : "",
        createdAt: String(row.createdAt ?? ""),
      }))
      .sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""))
      .slice(0, data.limit ?? 100);
    const { logAudit } = await import("./audit.server");
    await logAudit({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: "admin.client_diagnostics_read",
      target: "adminIssues/client_diagnostic",
      metadata: { count: diagnostics.length },
    });
    return { diagnostics };
  });
