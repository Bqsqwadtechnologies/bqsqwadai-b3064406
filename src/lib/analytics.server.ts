import { adminQuery, adminSetDoc, adminDeleteDoc } from "@/lib/firebase-admin.server";

export type UsageLog = {
  id: string;
  uid: string;
  feature: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  webSearch: boolean;
  createdAt: string;
};

export type ErrorLog = {
  id: string;
  uid: string;
  source: string;
  message: string;
  createdAt: string;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  level: "info" | "warning" | "success";
  active: boolean;
  createdAt: string;
};

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

/** Fire-and-forget usage logging. Never throws into the request path. */
export async function logUsage(entry: {
  uid: string | null;
  feature: string;
  model: string;
  provider?: string;
  platform?: "web" | "android" | "unknown";
  inputTokens?: number;
  outputTokens?: number;
  webSearch?: boolean;
  creditsCharged?: number;
  creditSettlementReported?: boolean;
  providerCostUsd?: number;
}): Promise<void> {
  const inputTokens = Math.max(0, Math.round(entry.inputTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(entry.outputTokens ?? 0));
  const uid = entry.uid ?? "anonymous";
  const requestId = newId();
  const createdAt = new Date().toISOString();
  try {
    await adminSetDoc(`usageLogs/${requestId}`, {
      uid,
      feature: entry.feature,
      model: entry.model,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      webSearch: entry.webSearch === true,
      creditsCharged: Math.max(0, Number(entry.creditsCharged ?? 0)),
      ...(typeof entry.providerCostUsd === "number" ? { providerCostUsd: Math.max(0, entry.providerCostUsd) } : {}),
      provider: entry.provider ?? "unknown",
      platform: entry.platform ?? "unknown",
      requestId,
      createdAt,
    });
    // Mirror every analytics usage event into the admin's unified provider feed.
    // Missing provider token/cost reports remain explicitly marked as unreported.
    const { recordProviderUsage } = await import("@/lib/credits.server");
    await recordProviderUsage({
      uid,
      requestId,
      feature: entry.feature,
      inputTokens,
      outputTokens,
      cachedInputTokens: 0,
      model: entry.model,
      provider: entry.provider ?? "unknown",
      estimatedApiCostUsd: Math.max(0, Number(entry.providerCostUsd ?? 0)),
      creditsCharged: Math.max(0, Number(entry.creditsCharged ?? 0)),
      creditsBefore: 0,
      creditsAfter: 0,
      freeRequest: false,
      adminBypass: false,
      status: "completed",
      platform: entry.platform ?? "unknown",
      source: entry.platform ?? "unknown",
      usageReported: inputTokens > 0 || outputTokens > 0,
      costReported: typeof entry.providerCostUsd === "number",
      creditSettlementReported: entry.creditSettlementReported ?? (typeof entry.creditsCharged === "number"),
      balanceReported: false,
    });
  } catch {
    // Usage analytics must never break the AI response path.
    console.error("logUsage failed");
  }
}

export async function logError(entry: {
  uid?: string | null;
  source: string;
  message: string;
}): Promise<void> {
  try {
    await adminSetDoc(`errorLogs/${newId()}`, {
      uid: entry.uid ?? "anonymous",
      source: entry.source,
      message: entry.message.slice(0, 2000),
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("logError failed", error);
  }
}

export async function listUsageLogs(limit = 1000): Promise<UsageLog[]> {
  const rows = await adminQuery({ from: [{ collectionId: "usageLogs" }], limit });
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    uid: String(r.uid ?? ""),
    feature: String(r.feature ?? "chat"),
    model: String(r.model ?? ""),
    inputTokens: Number(r.inputTokens) || 0,
    outputTokens: Number(r.outputTokens) || 0,
    totalTokens: Number(r.totalTokens) || 0,
    webSearch: r.webSearch === true,
    createdAt: String(r.createdAt ?? ""),
  }));
}

export async function listErrorLogs(limit = 200): Promise<ErrorLog[]> {
  const rows = await adminQuery({ from: [{ collectionId: "errorLogs" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      source: String(r.source ?? ""),
      message: String(r.message ?? ""),
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type Payment = {
  id: string;
  uid: string;
  email: string;
  amount: number;
  currency: string;
  kind: string;
  createdAt: string;
};

export async function listPayments(limit = 500): Promise<Payment[]> {
  try {
    const rows = await adminQuery({ from: [{ collectionId: "payments" }], limit });
    return rows
      .map((r) => ({
        id: String(r.id ?? ""),
        uid: String(r.uid ?? ""),
        email: String(r.email ?? ""),
        amount: Number(r.amount) || 0,
        currency: String(r.currency ?? "USD"),
        kind: String(r.kind ?? "subscription"),
        createdAt: String(r.createdAt ?? ""),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function listAnnouncements(activeOnly = false): Promise<Announcement[]> {
  const rows = await adminQuery({ from: [{ collectionId: "announcements" }], limit: 100 });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      title: String(r.title ?? ""),
      body: String(r.body ?? ""),
      level: (["info", "warning", "success"].includes(String(r.level))
        ? String(r.level)
        : "info") as Announcement["level"],
      active: r.active === true,
      createdAt: String(r.createdAt ?? ""),
    }))
    .filter((a) => (activeOnly ? a.active : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createAnnouncement(input: {
  title: string;
  body: string;
  level: Announcement["level"];
}): Promise<void> {
  const id = newId();
  await adminSetDoc(`announcements/${id}`, {
    ...input,
    active: true,
    createdAt: new Date().toISOString(),
  });
  // Push the announcement to every registered device (admin can disable in Alerts).
  void import("@/lib/alerts.server").then((m) => m.broadcastAnnouncement(id, input.title, input.body)).catch(() => undefined);
}

export async function setAnnouncementActive(id: string, active: boolean): Promise<void> {
  await adminSetDoc(`announcements/${id}`, { active });
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await adminDeleteDoc(`announcements/${id}`);
}
