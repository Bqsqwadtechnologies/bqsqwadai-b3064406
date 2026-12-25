import { createFileRoute } from "@tanstack/react-router";

/**
 * Admin backend endpoints served directly by bqsqwadai.com (formerly hosted
 * on the legacy Android backend). Every action requires an authenticated
 * administrator with the matching permission.
 */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

async function requireAdmin(request: Request, permission: "training.manage" | "system.manage" | "pricing.manage") {
  const idToken = bearer(request);
  if (idToken.length < 20) throw Object.assign(new Error("Please sign in again."), { status: 401 });
  const { requirePermission } = await import("@/lib/admin-access.server");
  return requirePermission(idToken, permission);
}

const REQUIRED_GENERATION_OPERATIONS: Array<[string, string]> = [
  ["image_generation", "image.generate"], ["image_edit", "image.edit"],
  ["chat_background_upload", "chat.background_upload"], ["team_member_message", "team.member_message"],
  ["pdf", "file.pdf"], ["file_docx", "file.docx"], ["file_xlsx", "file.xlsx"], ["file_csv", "file.csv"],
  ["file_txt", "file.txt"], ["file_md", "file.md"], ["file_html", "file.html"], ["file_json", "file.json"],
  ["file_code", "file.code"], ["file_xml", "file.xml"], ["file_yaml", "file.yaml"],
  ["video_generation", "video.generate"], ["resume", "resume.generate"], ["web_search", "web.search"],
  ["deep_research", "web.research"], ["live_voice", "live.voice"], ["live_camera", "live.camera"],
  ["dictation", "speech.transcribe"], ["text_to_speech", "speech.synthesize"],
  ["connector_action", "feature.connector_action"],
];
const REQUIRED_TOKEN_MODELS = [
  "gpt-6-luna", "gpt-5.6-luna", "gpt-image-2.5-sunburst", "gpt-realtime-2.1-mini", "gpt-image-1-mini",
  "gpt-4o-mini-transcribe", "gpt-4o-mini-tts", "text-embedding-3-small", "omni-moderation-latest",
];

async function pricingAudit() {
  const { firestoreQuery } = await import("@/lib/legacy/firestore-compat.server");
  const [generationRows, tokenRows] = await Promise.all([
    firestoreQuery("generationCostRules", { limit: 500 }).catch(() => []),
    firestoreQuery("tokenPricingRules", { limit: 500 }).catch(() => []),
  ]);
  const missing: Array<{ feature: string; document: string; reason: string }> = [];
  const active = generationRows.filter((row) => String(row.status ?? "").toLowerCase() === "active");
  for (const [feature, operation] of REQUIRED_GENERATION_OPERATIONS) {
    const matches = active.filter((row) =>
      String(row.operation ?? "").trim().toLowerCase() === operation && (!row.model || String(row.model) === "*"));
    if (!matches.length) {
      missing.push({ feature, document: `generationCostRules/${operation}`, reason: "missing_active_rule" });
      continue;
    }
    const row = matches.sort((a, b) => Number(b.version ?? 0) - Number(a.version ?? 0))[0];
    const credits = Number(row.credits);
    const perUnit = Number(row.creditsPerUnit ?? 0);
    if (!Number.isFinite(credits) || credits < 0 || !Number.isFinite(perUnit) || perUnit < 0) {
      missing.push({ feature, document: `generationCostRules/${operation}`, reason: "invalid_credit_price" });
    }
  }
  for (const model of REQUIRED_TOKEN_MODELS) {
    const found = tokenRows.some((row) =>
      String(row.model ?? "") === model && String(row.status ?? "").toLowerCase() === "active");
    if (!found) missing.push({ feature: `token:${model}`, document: `tokenPricingRules/${model}`, reason: "missing_active_rule" });
  }
  return { missing, missingCount: missing.length, checkedAt: new Date().toISOString() };
}

async function trainingStorage() {
  const { firestoreQuery } = await import("@/lib/legacy/firestore-compat.server");
  const read = async (collection: string, filters: unknown[] = []) => {
    const rows = await firestoreQuery(collection, { filters, limit: 500 }).catch(() => []);
    return { rows, truncated: rows.length >= 500 };
  };
  const [assetResult, consentResult, contributionResult, candidateResult] = await Promise.all([
    read("businessTrainingAssets"),
    read("userConsents", [{ field: { fieldPath: "trainingConsent" }, op: "EQUAL", value: { booleanValue: true } }]),
    read("consented_contributions"),
    read("agentTrainingCandidates"),
  ]);
  const assets = assetResult.rows;
  const contributions = contributionResult.rows.filter((row) =>
    row.status !== "withdrawn" && row.contentDeleted !== true &&
    typeof row.prompt === "string" && row.prompt.trim() &&
    typeof row.response === "string" && row.response.trim());
  const typeCounts: Record<string, number> = {};
  for (const item of assets) {
    const type = String(item.type ?? "other").slice(0, 32);
    typeCounts[type] = (typeCounts[type] ?? 0) + 1;
  }
  return {
    assetCount: assets.length,
    uploadedCount: assets.filter((item) => item.status === "uploaded").length,
    pendingCount: assets.filter((item) => item.status === "upload_pending").length,
    totalBytes: assets.reduce((sum, item) => sum + Math.max(0, Number(item.size ?? 0) || 0), 0),
    workspaceCount: new Set(assets.map((item) => String(item.workspaceId ?? "")).filter(Boolean)).size,
    consentedUsers: consentResult.rows.length,
    contributionRecords: contributions.length,
    candidateCount: candidateResult.rows.filter((row) => row.reviewStatus !== "rejected").length,
    typeCounts,
    truncated: assetResult.truncated || consentResult.truncated || contributionResult.truncated || candidateResult.truncated,
    updatedAt: new Date().toISOString(),
  };
}

async function fileBoxRetention() {
  const { firestoreGet, firestoreQuery } = await import("@/lib/legacy/firestore-compat.server");
  const config = (await firestoreGet("adminAdvancedOptions/fileBoxRetention")) ?? {};
  const rows = await firestoreQuery("fileBox", { limit: 500 }).catch(() => []);
  const now = Date.now();
  let activeItems = 0;
  let expiredItems = 0;
  for (const row of rows) {
    for (const item of (Array.isArray(row.items) ? row.items : []) as Array<Record<string, unknown>>) {
      if (Date.parse(String(item.expiresAt ?? "")) > now) activeItems++; else expiredItems++;
    }
  }
  const days = Number(config.defaultRetentionDays);
  return {
    defaultRetentionDays: [7, 14, 30, 90].includes(days) ? days : 30,
    scannedAccounts: rows.length,
    activeItems,
    expiredItems,
    updatedAt: config.updatedAt ?? null,
  };
}

async function handle(request: Request, splat: string) {
  const path = "/" + splat.replace(/^\/+|\/+$/g, "");
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const body = method === "POST" ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
  const training = await import("@/lib/legacy/training-pipeline.server");

  if (path === "/pricing/audit" && method === "GET") {
    await requireAdmin(request, "pricing.manage");
    return json(await pricingAudit());
  }
  if (path === "/training-storage" && method === "GET") {
    await requireAdmin(request, "training.manage");
    return json(await trainingStorage());
  }
  if (path === "/training-candidates" && method === "GET") {
    await requireAdmin(request, "training.manage");
    return json(await training.listTrainingCandidates({
      status: url.searchParams.get("status") || "pending",
      limit: Number(url.searchParams.get("limit") || 50),
    }));
  }
  if (path === "/training-candidates/build" && method === "POST") {
    await requireAdmin(request, "training.manage");
    return json(await training.buildTrainingCandidates({ limit: 50 }));
  }
  if (path === "/training-candidates/export" && method === "POST") {
    await requireAdmin(request, "training.manage");
    return json(await training.exportApprovedTrainingJsonl({ max: 500 }));
  }
  if (path === "/training-candidates/status" && method === "POST") {
    const admin = await requireAdmin(request, "training.manage");
    return json(await training.setTrainingCandidateStatus(String(body.id ?? ""), String(body.status ?? ""), admin.uid));
  }
  if (path === "/business-conversations/export" && method === "POST") {
    await requireAdmin(request, "training.manage");
    return json(await training.exportBusinessConversationJsonl({ max: 500 }));
  }
  if (path === "/business-vault/export" && method === "POST") {
    await requireAdmin(request, "training.manage");
    const encryptionKey = process.env.BUSINESS_VAULT_ENCRYPTION_KEY;
    if (!encryptionKey) return json({ error: "The business vault export is not configured yet." }, 503);
    const { exportBusinessVaultJsonl } = await import("@/lib/legacy/business-vault.server");
    const { firestoreGet, firestoreQuery } = await import("@/lib/legacy/firestore-compat.server");
    return json(await exportBusinessVaultJsonl({ dbGet: firestoreGet, dbQuery: firestoreQuery, encryptionKey, max: 500 }));
  }
  if (path === "/file-box-retention" && method === "GET") {
    await requireAdmin(request, "system.manage");
    return json(await fileBoxRetention());
  }
  if (path === "/file-box-retention" && method === "POST") {
    const admin = await requireAdmin(request, "system.manage");
    const days = Number(body.defaultRetentionDays);
    if (![7, 14, 30, 90].includes(days)) return json({ error: "Choose 7, 14, 30 or 90 days." }, 400);
    const result = { defaultRetentionDays: days, updatedBy: admin.uid, updatedAt: new Date().toISOString() };
    const { firestoreSet } = await import("@/lib/legacy/firestore-compat.server");
    await firestoreSet("adminAdvancedOptions/fileBoxRetention", result, true);
    return json({ ok: true, ...result });
  }
  return json({ error: "Not found." }, 404);
}

async function safeHandle(request: Request, params: unknown) {
  try {
    return await handle(request, (params as { _splat?: string })._splat ?? "");
  } catch (error) {
    const status = Number((error as { status?: number }).status) ||
      ((error as { name?: string; code?: string }).code ? 403 : 500);
    const { AdminAccessError } = await import("@/lib/admin-access.server");
    if (error instanceof AdminAccessError) return json({ error: error.message, code: error.code }, 403);
    if (status === 401) return json({ error: "Please sign in again." }, 401);
    console.error("[admin-backend]", error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}

export const Route = createFileRoute("/api/admin/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => safeHandle(request, params),
      POST: ({ request, params }) => safeHandle(request, params),
    },
  },
});
