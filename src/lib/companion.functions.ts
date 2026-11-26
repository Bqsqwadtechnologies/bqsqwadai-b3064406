import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const WORKER_BASE = "https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev";

const tokenSchema = z.object({
  idToken: z.string().min(20),
});

export const getCompanionState = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);

    // Concurrently fetch catalog, settings, profile, and history
    const headers = {
      Authorization: `Bearer ${data.idToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    const [catalogRes, profileRes, settingsRes, historyRes] = await Promise.all([
      fetch(`${WORKER_BASE}/companion/catalog`, { headers }).catch(() => null),
      fetch(`${WORKER_BASE}/companion/profile`, { headers }).catch(() => null),
      fetch(`${WORKER_BASE}/companion/settings`, { headers }).catch(() => null),
      fetch(`${WORKER_BASE}/companion/history`, { headers }).catch(() => null),
    ]);

    const catalog = catalogRes && catalogRes.ok ? await catalogRes.json().catch(() => ({})) : {};
    const profile = profileRes && profileRes.ok ? await profileRes.json().catch(() => ({})) : {};
    const settings = settingsRes && settingsRes.ok ? await settingsRes.json().catch(() => ({})) : {};
    const history = historyRes && historyRes.ok ? await historyRes.json().catch(() => ({})) : {};

    // Fallback directly to Firestore if worker history required plan or was empty
    let messages = Array.isArray(history?.items) ? history.items : [];
    if (messages.length === 0) {
      const docs = await admin.adminQuery({
        structuredQuery: {
          from: [{ collectionId: "companionMessages" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "uid" },
              op: "EQUAL",
              value: { stringValue: user.uid },
            },
          },
          orderBy: [{ field: { fieldPath: "createdAt" }, direction: "ASCENDING" }],
          limit: 100,
        },
      }).catch(() => []);

      messages = docs.map((d: any) => ({
        id: String(d.__name || "").split("/").pop(),
        role: d.role ?? "user",
        text: d.text ?? "",
        assistantName: d.assistantName ?? "ChatGPT 6 Luna",
        cached: d.cached === true,
        createdAt: d.createdAt,
      }));
    }

    return {
      activePlanId: catalog?.activePlanId ?? "companionfree",
      adminTestMode: catalog?.adminTestMode === true,
      cardVerified: catalog?.cardVerified === true,
      plans: catalog?.plans ?? [],
      personality: profile?.profile?.personality ?? "Caring",
      memoryEnabled: profile?.profile?.memoryEnabled ?? true,
      settings: settings?.settings ?? { notifications: true, saveHistory: true, safeMode: true },
      messages,
    };
  });

export const sendCompanionMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        message: z.string().min(1).max(12000),
        personality: z.string().max(40).optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    await admin.verifyIdToken(data.idToken);

    const response = await fetch(`${WORKER_BASE}/companion/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.idToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        message: data.message,
        personality: data.personality || "Caring",
      }),
    });

    const result = await response.json().catch(() => ({})) as any;
    if (!response.ok) {
      if (result?.safeError === "card_verification_required") {
        throw new Error(result.message || "A card verification is required to unlock free-tier features.");
      }
      throw new Error(result?.error || result?.message || "Failed to communicate with ChatGPT 6 Luna.");
    }

    return {
      ok: true,
      text: result.text || result.answer || "",
      creditsCharged: result.creditsCharged ?? 0,
      cached: result.cached === true,
      assistantName: result.assistantName || "ChatGPT 6 Luna",
      modelId: result.modelId || "gpt-6-luna",
    };
  });

export const triggerCompanionCheckin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        prompt: z.string().min(1).max(500),
        personality: z.string().max(40).optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    await admin.verifyIdToken(data.idToken);

    const response = await fetch(`${WORKER_BASE}/companion/checkin`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.idToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        prompt: data.prompt,
        personality: data.personality || "Caring",
      }),
    });

    const result = await response.json().catch(() => ({})) as any;
    if (!response.ok) {
      throw new Error(result?.error || result?.message || "Check-in failed.");
    }

    return {
      ok: true,
      text: result.text || "",
      creditsCharged: result.creditsCharged ?? 0,
    };
  });

export const saveCompanionProfile = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    tokenSchema
      .extend({
        personality: z.string().max(40),
        memoryEnabled: z.boolean().optional(),
      })
      .parse(input)
  )
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    await admin.verifyIdToken(data.idToken);

    const response = await fetch(`${WORKER_BASE}/companion/profile`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${data.idToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        personality: data.personality,
        memoryEnabled: data.memoryEnabled,
      }),
    });

    return { ok: response.ok };
  });

export const clearCompanionHistory = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => tokenSchema.parse(input))
  .handler(async ({ data }) => {
    const admin = await import("./firebase-admin.server");
    const user = await admin.verifyIdToken(data.idToken);

    // Wipe from Cloudflare Worker and directly from Firestore
    await fetch(`${WORKER_BASE}/companion/history`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${data.idToken}` },
    }).catch(() => {});

    const docs = await admin.adminQuery({
      structuredQuery: {
        from: [{ collectionId: "companionMessages" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "uid" },
            op: "EQUAL",
            value: { stringValue: user.uid },
          },
        },
        limit: 100,
      },
    }).catch(() => []);

    for (const d of docs) {
      const docId = String((d as any).__name || "").split("/").pop();
      if (docId) await admin.adminDeleteDoc(`companionMessages/${docId}`).catch(() => {});
    }

    return { ok: true, cleared: docs.length };
  });
