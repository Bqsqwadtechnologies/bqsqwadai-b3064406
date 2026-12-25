/**
 * AI Companion (Goodshina), served directly by this website backend for both
 * the website and the Android app. Same shared records the legacy Worker used:
 * `companionProfiles/{uid}`, `companionSettings/{uid}`, `companionMessages`,
 * `companionCheckins`, `userMemory/{uid}` and the plan catalogue in
 * `planCatalog/config`. Billing uses the same reserve → measure → settle flow
 * as the website chat, so a reply is never free and never over-charged.
 */
import type { VerifiedUser } from "@/lib/firebase-admin.server";

type Doc = Record<string, unknown>;
type Json = never;

const admin = () => import("@/lib/firebase-admin.server");
const clean = (value: unknown, max = 12000) => String(value ?? "").trim().slice(0, max);
const CHAT_PERSONALITIES = new Set(["Warm", "Caring", "Encouraging", "Calm", "Motivational", "Professional"]);
const CHECKIN_PERSONALITIES = new Set(["Warm", "Caring", "Encouraging", "Calm"]);
const COMPANION_PLAN_IDS = new Set(["companionfree", "companionbasic", "companionplus", "companionpremium", "companionultimate"]);
const ACTIVE_STATES = new Set(["active", "trialing", "grace"]);
const INPUT_CHARS = Math.floor(2000 * 3.5);

export class CompanionError extends Error {
  constructor(message: string, readonly status = 400, readonly code = "companion_error") {
    super(message);
  }
}

async function ensureEnabled(capability: string) {
  const { adminGetDoc } = await admin();
  const control = await adminGetDoc(`adminAdvancedOptions/capability_${capability}`).catch(() => null);
  if (control?.enabled === false || control?.killSwitch === true) {
    throw new CompanionError("Companion is turned off right now.", 503, "capability_disabled");
  }
}

async function queryByUid(collectionId: string, uid: string, limit: number): Promise<Doc[]> {
  const { adminQuery } = await admin();
  return (await adminQuery({
    from: [{ collectionId }],
    where: { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } } },
    limit,
  } as Json).catch(() => [])) as Doc[];
}

const byCreated = (a: Doc, b: Doc) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""));

// ---------------------------------------------------------------- catalog

async function activePlanId(user: VerifiedUser): Promise<string> {
  const { adminBypass } = await import("@/lib/admin-plan-switch.server");
  if (await adminBypass({ uid: user.uid, isAdmin: user.isAdmin })) return "admin-unlimited";
  const { adminGetDoc, adminListDocs } = await admin();
  const [root, rows] = await Promise.all([
    adminGetDoc(`entitlements/${user.uid}`).catch(() => null),
    adminListDocs(`entitlements/${user.uid}/plans`).catch(() => []),
  ]);
  const now = Date.now();
  const isActive = (item: Doc | null) => {
    if (!item) return false;
    const state = String(item.state ?? item.status ?? "").toLowerCase();
    const expiryValue = item.expiresAt ?? item.endDate ?? null;
    const expiry = expiryValue ? Date.parse(String(expiryValue)) : NaN;
    const notExpired = !expiryValue || (Number.isFinite(expiry) && expiry > now);
    const planId = String(item.planId ?? item.id ?? "").trim().toLowerCase();
    return ACTIVE_STATES.has(state) && notExpired && COMPANION_PLAN_IDS.has(planId);
  };
  const plans = (rows as Doc[]).filter(isActive)
    .sort((a, b) => String(b.updatedAt ?? b.expiresAt ?? "").localeCompare(String(a.updatedAt ?? a.expiresAt ?? "")));
  if (plans[0]) return String(plans[0].planId ?? plans[0].id).trim().toLowerCase();
  const rootPlan = String(root?.planId ?? "").trim().toLowerCase();
  const rootModule = String(root?.module ?? "").trim().toLowerCase();
  if (COMPANION_PLAN_IDS.has(rootPlan) && (!rootModule || rootModule === "companion") && isActive({ ...root, planId: rootPlan })) {
    return rootPlan;
  }
  return "companionfree";
}

export async function companionCatalog(user: VerifiedUser) {
  const { adminGetDoc } = await admin();
  const [planId, saved, profile] = await Promise.all([
    activePlanId(user),
    adminGetDoc("planCatalog/config").catch(() => null),
    adminGetDoc(`users/${user.uid}`).catch(() => null),
  ]);
  const catalog = (saved?.catalog ?? {}) as { sections?: Record<string, unknown> };
  let section = Array.isArray(catalog.sections?.companion) ? (catalog.sections!.companion as Doc[]) : [];
  if (!section.length) {
    const { COMPANION_PLANS } = await import("@/lib/companion-catalog");
    section = COMPANION_PLANS.filter((plan) => plan.enabled).map((plan) => ({
      id: plan.id.replace(/_/g, ""), name: plan.name, description: plan.tagline,
      price: { usdMonthly: plan.monthly, usdYearly: plan.yearly }, features: plan.features,
    }));
  }
  return {
    ok: true,
    activePlanId: planId,
    adminTestMode: false,
    cardVerified: profile?.cardVerified === true,
    plans: section.map((x) => ({
      id: x.id, name: x.name, description: x.description ?? "", price: x.price ?? {}, features: x.features ?? [],
      limits: x.limits ?? {}, basePlans: x.basePlans ?? [], billingPeriods: x.billingPeriods ?? [],
      trialDays: x.trialDays ?? 0, playEligible: x.playEligible === true, productId: x.productId ?? null,
    })),
  };
}

// ---------------------------------------------------------------- profile / settings / history / memory

export async function companionProfile(uid: string) {
  await ensureEnabled("companion");
  const { adminGetDoc } = await admin();
  const x = (await adminGetDoc(`companionProfiles/${uid}`)) ?? {};
  return {
    ok: true,
    profile: {
      personality: String(x.personality || "Warm"),
      name: String(x.name || "BQ Companion"),
      memoryEnabled: x.memoryEnabled !== false,
      checkInsEnabled: x.checkInsEnabled !== false,
      voiceEnabled: x.voiceEnabled === true,
      cameraEnabled: x.cameraEnabled === true,
      updatedAt: x.updatedAt ?? null,
    },
  };
}

export async function saveCompanionProfile(uid: string, b: Doc) {
  await ensureEnabled("companion");
  const { adminGetDoc, adminSetDoc } = await admin();
  const current = (await adminGetDoc(`companionProfiles/${uid}`)) ?? {};
  const flag = (key: string, defaultOn: boolean) =>
    b[key] === undefined ? (defaultOn ? current[key] !== false : current[key] === true) : (defaultOn ? b[key] !== false : b[key] === true);
  const profile = {
    uid,
    name: clean(b.name ?? current.name ?? "BQ Companion", 60),
    personality: clean(b.personality ?? current.personality ?? "Warm", 40),
    memoryEnabled: flag("memoryEnabled", true),
    checkInsEnabled: flag("checkInsEnabled", true),
    voiceEnabled: flag("voiceEnabled", false),
    cameraEnabled: flag("cameraEnabled", false),
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(`companionProfiles/${uid}`, profile as unknown as Record<string, Json>);
  return { ok: true, profile };
}

export async function companionSettings(uid: string) {
  await ensureEnabled("companion");
  const { adminGetDoc } = await admin();
  return { ok: true, settings: (await adminGetDoc(`companionSettings/${uid}`)) ?? { notifications: true, saveHistory: true } };
}

export async function saveCompanionSettings(uid: string, b: Doc) {
  await ensureEnabled("companion");
  const patch: Doc = {};
  for (const key of ["notifications", "saveHistory", "safeMode", "voiceName", "avatarStyle"]) {
    if (b[key] !== undefined) patch[key] = typeof b[key] === "string" ? clean(b[key], 80) : b[key] === true;
  }
  patch.updatedAt = new Date().toISOString();
  const { adminSetDoc } = await admin();
  await adminSetDoc(`companionSettings/${uid}`, patch as unknown as Record<string, Json>);
  return { ok: true };
}

export async function companionHistory(uid: string) {
  const rows = await queryByUid("companionMessages", uid, 100);
  rows.sort((a, b) => byCreated(b, a));
  return { ok: true, items: rows };
}

export async function clearCompanionHistory(uid: string) {
  const { adminDeleteDoc } = await admin();
  const rows = await queryByUid("companionMessages", uid, 100);
  for (const row of rows) {
    if (row.id) await adminDeleteDoc(`companionMessages/${row.id}`).catch(() => undefined);
  }
  return { ok: true, clearedCount: rows.length };
}

export async function companionCheckins(uid: string) {
  await ensureEnabled("companion");
  await ensureEnabled("companion_checkin");
  const rows = await queryByUid("companionCheckins", uid, 60);
  rows.sort((a, b) => byCreated(b, a));
  return { ok: true, items: rows };
}

export async function companionMemory(uid: string) {
  const { adminGetDoc } = await admin();
  const x = await adminGetDoc(`userMemory/${uid}`);
  return { enabled: x?.enabled !== false, items: Array.isArray(x?.items) ? (x!.items as unknown[]).slice(-80) : [] };
}

export async function saveCompanionMemory(uid: string, b: Doc) {
  const { adminGetDoc, adminSetDoc } = await admin();
  if (b.enabled != null) {
    await adminSetDoc(`userMemory/${uid}`, { uid, enabled: b.enabled === true, updatedAt: new Date().toISOString() } as unknown as Record<string, Json>);
    return { enabled: b.enabled === true };
  }
  const text = clean(b.text, 4000);
  if (!text) throw new CompanionError("memory_text_required");
  const x = await adminGetDoc(`userMemory/${uid}`);
  const items = Array.isArray(x?.items) ? (x!.items as unknown[]) : [];
  const item = { id: crypto.randomUUID(), text, source: clean(b.source || "companion", 40), createdAt: new Date().toISOString() };
  await adminSetDoc(`userMemory/${uid}`, {
    uid, enabled: x?.enabled !== false, items: [...items, item].slice(-200), updatedAt: new Date().toISOString(),
  } as unknown as Record<string, Json>);
  return item;
}

// ---------------------------------------------------------------- billed AI turns

/** Runs one Companion AI turn with a credit hold, then charges measured usage. */
async function billedTurn(uid: string, system: string, prompt: string, requestId: string) {
  const credits = await import("@/lib/credits.server");
  const estimate = await credits.estimateChatCost({
    uid, inputTokens: Math.ceil((system.length + prompt.length) / 3.5), modelId: "gpt-6-luna", expectedOutputTokens: 1000,
  });
  let reservation: Awaited<ReturnType<typeof credits.reserveChatCredits>>;
  try {
    reservation = await credits.reserveChatCredits({
      uid, estimatedCost: estimate.credits, requestId, modelId: "gpt-6-luna", feature: "companion", platform: "web",
    });
  } catch (error) {
    if (error instanceof Error && error.message === credits.INSUFFICIENT_CREDITS_MESSAGE) {
      throw new CompanionError(credits.INSUFFICIENT_CREDITS_MESSAGE, 402, "insufficient_credits");
    }
    throw error;
  }
  if (!reservation.reservationId) throw new CompanionError(credits.INSUFFICIENT_CREDITS_MESSAGE, 402, "insufficient_credits");
  const reservationId = reservation.reservationId;
  let out;
  try {
    const { runAssistant } = await import("@/lib/assistant.server");
    out = await runAssistant({ feature: "companion", uid, requestId, system, prompt, modelKey: "bq-7-star", temperature: 0.7 });
    if (!out.text.trim()) throw new Error("Goodshina returned an empty response.");
  } catch (error) {
    await credits.releaseChatReservation(reservationId).catch(() => undefined);
    throw error;
  }
  try {
    const { recordCompanionTurnUsage } = await import("@/lib/monthly-quota.server");
    await recordCompanionTurnUsage({ uid, inputTokens: out.inputTokens, outputTokens: out.outputTokens });
  } catch {
    // Turn statistics are informational; billing below is authoritative.
  }
  let charged = 0;
  try {
    await credits.settleChatReservation(reservationId, 0, {
      inputTokens: out.inputTokens, outputTokens: out.outputTokens, model: out.model, provider: out.provider,
      requestId, status: "completed", consumerFeature: "companion", pricingMode: "standard",
    });
    const settled = await credits.getChatReservation(reservationId);
    charged = Number(settled?.finalCost ?? 0);
  } catch {
    // If usage cannot be priced, release the hold rather than invent a charge.
    await credits.releaseChatReservation(reservationId).catch(() => undefined);
  }
  return { text: out.text.trim(), model: out.model, provider: out.provider, creditsCharged: charged };
}

const normalise = (text: string) => text.toLowerCase().trim().replace(/[?.!,;:]+$/, "");

export async function companionChat(uid: string, b: Doc) {
  await ensureEnabled("companion");
  const message = clean(b.message);
  if (!message) throw new CompanionError("message_required");
  const { adminGetDoc, adminSetDoc } = await admin();
  const [profile, settings, past] = await Promise.all([
    adminGetDoc(`companionProfiles/${uid}`).then((x) => x ?? {}),
    adminGetDoc(`companionSettings/${uid}`).then((x) => x ?? {}),
    queryByUid("companionMessages", uid, 100),
  ]);
  past.sort(byCreated);

  // Same question asked before: reuse the saved reply for free.
  const asked = normalise(message);
  for (let i = 0; i < past.length - 1; i++) {
    if (past[i].role === "user" && normalise(String(past[i].text ?? "")) === asked) {
      const next = past[i + 1];
      if (next?.role === "assistant" && (next.text || next.answer)) {
        const text = String(next.text || next.answer);
        return { ok: true, text, answer: text, creditsCharged: 0, cached: true, modelId: "gpt-6-luna", assistantName: "Goodshina" };
      }
    }
  }

  const requested = clean(b.personality || profile.personality || "Warm", 40);
  const personality = CHAT_PERSONALITIES.has(requested) ? requested : "Warm";
  const useMemory = settings.saveHistory !== false && profile.memoryEnabled !== false;
  const requestId = clean(b.requestId, 80).replace(/[^A-Za-z0-9_-]/g, "") || `comp_${crypto.randomUUID()}`;

  let searchEvidence = "";
  let searchCredits = 0;
  let sources: Array<{ title: string; url: string; snippet: string }> = [];
  if (b.webSearch === true) {
    try {
      const { searchWebCharged } = await import("@/lib/search.server");
      const found = await searchWebCharged({ uid, query: message, limit: 3, feature: "companion", requestId: `${requestId}_search` });
      searchCredits = found.creditsCharged;
      sources = found.results.slice(0, 3).map((x) => ({ title: clean(x.title, 200), url: clean(x.url, 500), snippet: clean(x.snippet, 600) }));
      if (sources.length) {
        searchEvidence = "\n\nLive Web Search Results (cite URLs where relevant):\n" +
          sources.map((x, i) => `[${i + 1}] ${x.title}\nURL: ${x.url}\n${x.snippet}`).join("\n\n");
      }
    } catch {
      // Search is optional; answer without it.
    }
  }

  const baseSystem = [
    "You are Goodshina, the named AI companion inside BQ SQWAD AI. You are powered by BQ SQWAD AI.",
    "Stay within companionship: emotional support, conversation, encouragement and everyday reflection.",
    "Be warm, supportive, respectful and concise.",
    "Do not claim to be human or a real-world person.",
    "Respect the user's boundaries and do not pressure them.",
    `Personality: ${personality}`,
  ].join("\n");
  const prompt = (message + searchEvidence).slice(0, INPUT_CHARS);
  const budget = Math.max(0, INPUT_CHARS - prompt.length - baseSystem.length - 40);
  const lines = useMemory ? past.slice(-20).map((x) => `${String(x.role || "user")}: ${clean(x.text, 1000)}`) : [];
  const kept: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (used + lines[i].length + 1 > budget) break;
    kept.unshift(lines[i]);
    used += lines[i].length + 1;
  }
  const system = [baseSystem, kept.length ? "Conversation memory:\n" + kept.join("\n") : ""].filter(Boolean).join("\n");

  const turn = await billedTurn(uid, system, prompt, requestId);
  if (settings.saveHistory !== false) {
    const now = Date.now();
    await adminSetDoc(`companionMessages/${crypto.randomUUID()}`, {
      uid, role: "user", text: message, createdAt: new Date(now).toISOString(),
    } as unknown as Record<string, Json>, false);
    await adminSetDoc(`companionMessages/${crypto.randomUUID()}`, {
      uid, role: "assistant", text: turn.text, createdAt: new Date(now + 1).toISOString(),
      providerId: turn.provider, modelId: turn.model, assistantName: "Goodshina", creditsCharged: turn.creditsCharged,
    } as unknown as Record<string, Json>, false);
  }
  const creditsCharged = Math.round((turn.creditsCharged + searchCredits) * 1e7) / 1e7;
  return {
    ok: true, text: turn.text, answer: turn.text, creditsCharged,
    searchCreditsCharged: searchCredits, tokenCreditsCharged: turn.creditsCharged,
    sources, cached: false, modelId: turn.model, assistantName: "Goodshina",
  };
}

export async function companionCheckin(uid: string, b: Doc) {
  await ensureEnabled("companion");
  await ensureEnabled("companion_checkin");
  const prompt = clean(b.prompt || "How are you doing today?", 500);
  const requested = clean(b.personality || "Warm", 40);
  const personality = CHECKIN_PERSONALITIES.has(requested) ? requested : "Warm";
  const system = "You are Goodshina, the named AI companion inside BQ SQWAD AI. Give a brief reflective check-in prompt. " +
    `Personality: ${personality}. Be supportive and respectful. Do not present yourself as a human.`;
  const requestId = clean(b.requestId, 80).replace(/[^A-Za-z0-9_-]/g, "") || `checkin_${crypto.randomUUID()}`;
  const turn = await billedTurn(uid, system, prompt, requestId);
  const { adminGetDoc, adminSetDoc } = await admin();
  const settings = (await adminGetDoc(`companionSettings/${uid}`)) ?? {};
  if (settings.saveHistory !== false) {
    await adminSetDoc(`companionCheckins/${crypto.randomUUID()}`, {
      uid, prompt, response: turn.text, createdAt: new Date().toISOString(),
    } as unknown as Record<string, Json>, false);
  }
  return { ok: true, text: turn.text, creditsCharged: turn.creditsCharged };
}
