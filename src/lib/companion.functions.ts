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
        assistantName: d.assistantName ?? "Goodshina",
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

    let workerFailed = false;
    let workerResult: any = null;
    try {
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

      workerResult = (await response.json().catch(() => ({}))) as any;
      if (!response.ok) {
        if (
          response.status === 402 ||
          workerResult?.code === "COMPANION_LIMIT_REACHED" ||
          workerResult?.safeError === "insufficient_credits" ||
          workerResult?.safeError === "limit_reached"
        ) {
          throw new Error(workerResult?.message || "Free Companion chat limit reached. Please upgrade your plan to continue.");
        }
        if (workerResult?.safeError === "card_verification_required") {
          throw new Error(workerResult.message || "A card verification is required to unlock free-tier features.");
        }
        // Only retry on transient 500 server crashes
        if (response.status >= 500) {
          workerFailed = true;
        } else {
          throw new Error(workerResult?.message || workerResult?.error || "Companion request could not be completed.");
        }
      } else {
        return {
          ok: true,
          text: workerResult.text || workerResult.answer || "",
          creditsCharged: workerResult.creditsCharged ?? 0,
          cached: workerResult.cached === true,
          assistantName: workerResult.assistantName || "Goodshina",
          modelId: workerResult.modelId || "gpt-6-luna",
        };
      }
    } catch (err) {
      if (err instanceof Error && (
        err.message.includes("card verification") ||
        err.message.includes("limit") ||
        err.message.includes("upgrade") ||
        err.message.includes("credits") ||
        err.message.includes("could not be completed")
      )) {
        throw err;
      }
      workerFailed = true;
    }

    if (workerFailed) {
      try {
        const { runAssistant } = await import("./assistant.server");
        const out = await runAssistant({
          feature: "companion",
          system: `You are Goodshina, a warm, caring, empathetic AI Companion by BQ Sqwad AI. Tone: ${data.personality || "Caring"}. Be emotionally supportive, engaging, and thoughtful.`,
          prompt: data.message,
          temperature: 0.7,
        });
        return {
          ok: true,
          text: out.text || "I'm right here with you. How can I support you today?",
          creditsCharged: 0,
          cached: false,
          assistantName: "Goodshina",
          modelId: out.model || "gpt-6-luna",
        };
      } catch {
        throw new Error(workerResult?.error || workerResult?.message || "Failed to communicate with Goodshina.");
      }
    }

    throw new Error(workerResult?.error || workerResult?.message || "Failed to communicate with Goodshina.");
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

    let checkinFailed = false;
    let checkinResult: any = null;
    try {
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

      checkinResult = (await response.json().catch(() => ({}))) as any;
      if (!response.ok) {
        checkinFailed = true;
      } else {
        return {
          ok: true,
          text: checkinResult.text || "",
          creditsCharged: checkinResult.creditsCharged ?? 0,
        };
      }
    } catch {
      checkinFailed = true;
    }

    if (checkinFailed) {
      try {
        const { runAssistant } = await import("./assistant.server");
        const out = await runAssistant({
          feature: "companion",
          system: `You are Goodshina, an empathetic AI Companion by BQ Sqwad AI. Tone: ${data.personality || "Caring"}. Provide a warm, thoughtful check-in message based on the user prompt.`,
          prompt: data.prompt,
          temperature: 0.7,
        });
        return {
          ok: true,
          text: out.text || "Thinking of you today! How are you feeling right now?",
          creditsCharged: 0,
        };
      } catch {
        throw new Error(checkinResult?.error || checkinResult?.message || "Check-in failed.");
      }
    }

    throw new Error(checkinResult?.error || checkinResult?.message || "Check-in failed.");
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
