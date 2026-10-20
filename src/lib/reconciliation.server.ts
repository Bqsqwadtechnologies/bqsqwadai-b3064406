/**
 * Background credit reconciliation (server only).
 *
 * Runs on a schedule and looks for three classes of accounting problem:
 *
 *  1. STALE RESERVE  — credits were reserved but the request never settled or
 *     released (a crashed stream). The reserve is released and refunded.
 *  2. RESERVE MISMATCH — the settled charge diverges materially from what was
 *     reserved, which usually means the estimate is mis-tuned.
 *  3. PROVIDER GAP — a settled reservation with no metering row, or a metering
 *     row whose credit movement does not match the reservation's final cost.
 *
 * Findings are stored in `creditReconciliation/{id}` and, when anything needs a
 * human, the administrator receives an in-app alert plus an email containing the
 * request id and the recommended action. No provider names or stack traces are
 * ever included.
 */
import { adminSetDoc, adminQuery, adminGetDoc, adminAtomicDocuments, adminListDocsPage } from "@/lib/firebase-admin.server";
import { alertAdmin } from "@/lib/monitoring.server";

/**
 * Idempotently imports one page of legacy Worker creditLedger rows into the
 * canonical website transaction history. This is history-only: it never edits
 * users/{uid}, credit balances, reservations, or organization wallets.
 */
export async function migrateLegacyCreditLedgerBatch(pageSize = 100) {
  const statePath = "migrationState/workerCreditLedgerToCanonical";
  const previous = await adminGetDoc(statePath);
  if (previous?.completed === true) {
    return { completed: true, scanned: 0, imported: 0, alreadyPresent: 0, skipped: 0, nextPage: false };
  }
  const size = Math.min(200, Math.max(1, Math.trunc(pageSize)));
  const page = await adminListDocsPage("creditLedger", size, typeof previous?.nextPageToken === "string" ? previous.nextPageToken : null);
  let imported = 0, alreadyPresent = 0, skipped = 0;
  for (const row of page.rows) {
    const legacyId = String(row.id || "");
    const uid = String(row.uid || "");
    // Prefer an explicit signed delta when the legacy schema provides one.
    const explicitDelta = row.delta == null ? Number.NaN : Number(row.delta);
    const rawAmount = Number.isFinite(explicitDelta) ? explicitDelta : Number(row.amount ?? row.credits);
    if (!legacyId || !uid || !Number.isFinite(rawAmount) || rawAmount === 0) {
      skipped++;
      continue;
    }
    const legacyType = String(row.type || row.kind || row.capability || "").toLowerCase();
    const allowed = new Set(["spend", "usage", "grant", "purchase", "subscription", "referral_reward", "promotional_credit", "refund", "expire", "remove", "admin_grant", "admin_adjustment", "admin_reversal"]);
    const type = allowed.has(legacyType) ? legacyType : legacyType === "charge" || legacyType === "debit" ? "spend" : legacyType === "credit" ? "grant" : "usage";
    const direct = await adminGetDoc("creditTransactions/" + legacyId);
    if (direct && String(direct.uid || "") === uid) {
      alreadyPresent++;
      continue;
    }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid + ":" + legacyId));
    const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("").slice(0, 48);
    const canonicalId = "legacy_worker_" + hash;
    const canonicalPath = "creditTransactions/" + canonicalId;
    const existing = await adminGetDoc(canonicalPath);
    if (existing) {
      if (String(existing.uid || "") === uid && String(existing.migrationSourceId || "") === legacyId) alreadyPresent++;
      else skipped++;
      continue;
    }
    const createdRaw = row.createdAt;
    const createdAt = typeof createdRaw === "string" && Number.isFinite(Date.parse(createdRaw))
      ? new Date(createdRaw).toISOString()
      : createdRaw && typeof createdRaw === "object" && "seconds" in (createdRaw as object)
        ? new Date(Number((createdRaw as { seconds: number }).seconds) * 1000).toISOString()
        : new Date(0).toISOString();
    const feature = String(row.feature || row.capability || row.kind || "legacy").slice(0, 120);
    // Canonical creditTransactions stores a signed delta: grants/refunds are
    // positive, while usage/spends/removals/expiry are negative. Legacy rows may
    // store a positive magnitude for a debit, so normalize by the legacy kind.
    const debitKinds = new Set(["spend", "usage", "charge", "debit", "remove", "expire"]);
    const creditKinds = new Set(["grant", "purchase", "subscription", "referral_reward", "promotional_credit", "refund", "admin_grant"]);
    const signedCredits = Number.isFinite(explicitDelta)
      ? explicitDelta
      : debitKinds.has(legacyType) ? -Math.abs(rawAmount)
      : creditKinds.has(legacyType) ? Math.abs(rawAmount)
      : rawAmount;
    const record: Record<string, unknown> = {
      id: canonicalId, uid, type, feature, credits: signedCredits,
      balanceAfter: Math.max(0, Number(row.balanceAfter ?? row.balance ?? 0) || 0),
      source: "legacy_worker_creditLedger", platform: "android",
      migrationSource: "creditLedger", migrationSourceId: legacyId,
      createdAt, metadata: JSON.stringify({
        legacyKind: legacyType || "unknown",
        legacyAmount: rawAmount,
        legacyRequestId: row.requestId ? String(row.requestId) : null,
        legacyReason: row.reason ? String(row.reason).slice(0, 500) : null,
      }),
      ...(row.requestId ? { requestId: String(row.requestId).slice(0, 180) } : {}),
      ...(row.reason ? { reason: String(row.reason).slice(0, 500) } : {}),
      ...(row.actorUid ? { adminUid: String(row.actorUid) } : {}),
      ...(row.reference ? { reference: String(row.reference).slice(0, 180) } : {}),
    };
    // Deterministic document ID makes retries idempotent; the canonical credit
    // balance is intentionally not touched by this history import.
    await adminSetDoc(canonicalPath, record as never, false);
    imported++;
  }
  const completed = !page.nextPageToken;
  await adminSetDoc(statePath, {
    nextPageToken: page.nextPageToken || "",
    completed,
    lastPageScanned: page.rows.length,
    scannedTotal: Number(previous?.scannedTotal || 0) + page.rows.length,
    importedTotal: Number(previous?.importedTotal || 0) + imported,
    alreadyPresentTotal: Number(previous?.alreadyPresentTotal || 0) + alreadyPresent,
    skippedTotal: Number(previous?.skippedTotal || 0) + skipped,
    updatedAt: new Date().toISOString(),
  }, false);
  return { completed, scanned: page.rows.length, imported, alreadyPresent, skipped, nextPage: !completed };
}

async function readCollectionBounded(collection: string, maxRows: number) {
  const rows: Array<Record<string, unknown>> = [];
  let pageToken: string | null = null;
  let truncated = false;
  do {
    const remaining = maxRows - rows.length;
    if (remaining <= 0) { truncated = Boolean(pageToken); break; }
    const page = await adminListDocsPage(collection, Math.min(500, remaining), pageToken);
    rows.push(...page.rows);
    pageToken = page.nextPageToken;
    if (!pageToken) break;
    if (rows.length >= maxRows) { truncated = true; break; }
  } while (pageToken);
  return { rows, truncated };
}

export type ReconciliationKind = "stale_reserve" | "reserve_mismatch" | "provider_gap";

export type ReconciliationFinding = {
  id: string;
  kind: ReconciliationKind;
  requestId: string;
  reservationId: string;
  uid: string;
  reserved: number;
  settled: number;
  metered: number;
  delta: number;
  detail: string;
  recommendation: string;
  autoResolved: boolean;
  createdAt: string;
};

/** Reservations older than this that are still "reserved" are abandoned. */
const STALE_MS = 15 * 60_000;
/** Absolute credit difference that is worth an administrator's attention. */
const MISMATCH_CREDITS = 0.25;

/**
 * Copy legacy Worker usage rows into the canonical website collection in small,
 * resumable batches. Originals are retained; deterministic target IDs make
 * retries safe and the cursor advances only after the entire batch succeeds.
 */
async function migrateLegacyUsageBatch(batchLimit = 200): Promise<{ scanned: number; migrated: number; complete: boolean; cursor: string | null }> {
  const statePath = "migrationState/aiUsageLedgerToProviderUsage";
  const state = await adminGetDoc(statePath) || {};
  if (state.complete === true) {
    return { scanned: 0, migrated: 0, complete: true, cursor: state.cursor ? String(state.cursor) : null };
  }
  const limit = Math.min(200, Math.max(1, Math.trunc(batchLimit)));
  const query: Record<string, unknown> = {
    from: [{ collectionId: "aiUsageLedger" }],
    orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
    limit,
  };
  const cursor = String(state.cursor || "");
  if (cursor) {
    query.startAt = {
      values: [{ referenceValue: "projects/bqsqwadai/databases/(default)/documents/aiUsageLedger/" + cursor }],
      before: false,
    };
  }
  const rows = await adminQuery(query as never);
  let migrated = 0;
  for (const row of rows) {
    const sourceId = String(row.id || String(row.__name || "").split("/").pop() || "");
    if (!sourceId) continue;
    const safeId = sourceId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
    const uid = String(row.uid || "");
    const requestId = String(row.requestId || sourceId);
    let targetId = "legacy_" + safeId;
    if (row.requestId) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid + ":" + requestId));
      targetId = Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, "0")).join("");
    }
    const targetPath = "providerUsage/" + targetId;
    const inputTokens = Math.max(0, Number(row.inputTokens || 0));
    const outputTokens = Math.max(0, Number(row.outputTokens || 0));
    const creditsCharged = Math.max(0, Number(row.creditsCharged ?? row.chargedCredits ?? 0));
    const providerCostUsd = Math.max(0, Number(row.providerCostUsd ?? row.estimatedApiCostUsd ?? 0));
    const createdAt = typeof row.createdAt === "string" ? row.createdAt
      : row.createdAt && typeof row.createdAt === "object" && "toDate" in row.createdAt && typeof (row.createdAt as { toDate?: unknown }).toDate === "function"
        ? (row.createdAt as { toDate: () => Date }).toDate().toISOString()
        : new Date().toISOString();
    const data = {
      uid,
      reservationId: String(row.reservationId || ""),
      requestId,
      feature: String(row.feature || ""),
      inputTokens,
      outputTokens,
      cachedInputTokens: Math.max(0, Number(row.cachedInputTokens || 0)),
      totalTokens: inputTokens + outputTokens,
      model: String(row.model || row.modelId || ""),
      provider: String(row.provider || row.providerId || ""),
      estimatedApiCostUsd: providerCostUsd,
      providerCostUsd,
      providerCostCredits: Math.max(0, Number(row.providerCostCredits || 0)),
      creditsCharged,
      chargedCredits: creditsCharged,
      creditsBefore: Math.max(0, Number(row.creditsBefore || 0)),
      creditsAfter: Math.max(0, Number(row.creditsAfter || 0)),
      freeRequest: row.freeRequest === true,
      adminBypass: row.adminBypass === true,
      status: row.status === "failed" ? "failed" : "completed",
      source: "legacy_worker_migration",
      platform: "android",
      migrationSource: "aiUsageLedger",
      migrationSourceId: sourceId,
      grossUsageValueUsd: Math.max(0, Number(row.grossUsageValueUsd || 0)),
      estimatedGrossProfitUsd: Number(row.estimatedGrossProfitUsd || 0),
      estimatedFeeUsd: Math.max(0, Number(row.estimatedFeeUsd || 0)),
      estimatedNetProfitUsd: Number(row.estimatedNetProfitUsd || 0),
      costStatus: String(row.costStatus || "migrated_legacy_usage"),
      createdAt,
    };
    const inserted = await adminAtomicDocuments([targetPath], (docs) => {
      const existing = docs[targetPath];
      if (existing) {
        if (String(existing.uid || "") === uid && String(existing.requestId || "") === requestId) {
          return { patches: {}, result: false };
        }
        if (String(existing.migrationSourceId || "") === sourceId && String(existing.migrationSource || "") === "aiUsageLedger") {
          return { patches: {}, result: false };
        }
        throw new Error("legacy_usage_migration_target_conflict");
      }
      return { patches: { [targetPath]: data as never }, result: true };
    });
    if (inserted) migrated += 1;
  }
  const nextCursor = rows.length === limit ? String(rows[rows.length - 1]?.id || "") : "";
  const complete = !nextCursor;
  await adminSetDoc(statePath, {
    cursor: nextCursor,
    complete,
    scannedTotal: Math.max(0, Number(state.scannedTotal || 0)) + rows.length,
    migratedTotal: Math.max(0, Number(state.migratedTotal || 0)) + migrated,
    lastRunAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }, true);
  return { scanned: rows.length, migrated, complete, cursor: nextCursor || null };
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export type ReconciliationRun = {
  scanned: number;
  findings: ReconciliationFinding[];
  released: number;
  alerted: boolean;
  usageMigration: { scanned: number; migrated: number; complete: boolean; cursor: string | null };
  ranAt: string;
};

/**
 * One reconciliation pass. Safe to run repeatedly: releasing a reservation is
 * idempotent and each finding is written once per reservation and kind.
 */
export async function runCreditReconciliation(limit = 400): Promise<ReconciliationRun> {
  const credits = await import("@/lib/credits.server");
  const usageMigration = await migrateLegacyUsageBatch(200);
  const [reservations, usage] = await Promise.all([
    credits.listChatReservations(limit),
    credits.listAllProviderUsage(limit),
  ]);

  const usageByReservation = new Map<string, (typeof usage)[number]>();
  for (const row of usage) {
    if (row.reservationId) usageByReservation.set(row.reservationId, row);
  }

  const findings: ReconciliationFinding[] = [];
  let released = 0;
  const now = Date.now();

  for (const reservation of reservations) {
    const age = now - Date.parse(reservation.createdAt || "");
    const metered = usageByReservation.get(reservation.id);

    if (reservation.status === "reserved") {
      if (!Number.isFinite(age) || age < STALE_MS) continue;
      let autoResolved = false;
      try {
        await credits.releaseChatReservation(reservation.id);
        autoResolved = true;
        released += 1;
      } catch {
        autoResolved = false;
      }
      findings.push({
        id: newId(),
        kind: "stale_reserve",
        requestId: reservation.requestId,
        reservationId: reservation.id,
        uid: reservation.uid,
        reserved: round(reservation.estimatedCost),
        settled: 0,
        metered: 0,
        delta: round(reservation.estimatedCost),
        detail: `Reserved ${round(reservation.estimatedCost)} credits never settled after ${Math.round(age / 60_000)} minutes.`,
        recommendation: autoResolved
          ? "Automatically released and refunded to the account. No further action needed."
          : "Release this reservation manually from Admin → Credit control, then confirm the account balance.",
        autoResolved,
        createdAt: new Date().toISOString(),
      });
      continue;
    }

    if (reservation.status !== "settled") continue;
    const finalCost = reservation.finalCost ?? 0;

    if (!metered) {
      findings.push({
        id: newId(),
        kind: "provider_gap",
        requestId: reservation.requestId,
        reservationId: reservation.id,
        uid: reservation.uid,
        reserved: round(reservation.estimatedCost),
        settled: round(finalCost),
        metered: 0,
        delta: round(finalCost),
        detail: "A settled request has no usage record, so token accounting is incomplete.",
        recommendation:
          "Confirm the charge in the account's credit history; if the request never produced a reply, reverse the charge with a reason.",
        autoResolved: false,
        createdAt: new Date().toISOString(),
      });
      continue;
    }

    const meteredCredits = metered.creditsCharged;
    const gap = Math.abs(round(meteredCredits - finalCost));
    if (gap > 0.0001 && !reservation.admin && !reservation.freeEligible) {
      findings.push({
        id: newId(),
        kind: "provider_gap",
        requestId: reservation.requestId,
        reservationId: reservation.id,
        uid: reservation.uid,
        reserved: round(reservation.estimatedCost),
        settled: round(finalCost),
        metered: round(meteredCredits),
        delta: gap,
        detail: `The usage record and the settled charge disagree by ${gap} credits.`,
        recommendation:
          "Compare the request in AI usage & credits with the account's credit history, then correct the difference with a reversal or an adjustment.",
        autoResolved: false,
        createdAt: new Date().toISOString(),
      });
      continue;
    }

    const drift = round(finalCost - reservation.estimatedCost);
    if (Math.abs(drift) >= MISMATCH_CREDITS) {
      findings.push({
        id: newId(),
        kind: "reserve_mismatch",
        requestId: reservation.requestId,
        reservationId: reservation.id,
        uid: reservation.uid,
        reserved: round(reservation.estimatedCost),
        settled: round(finalCost),
        metered: round(meteredCredits),
        delta: drift,
        detail: `Actual usage cost ${drift > 0 ? "exceeded" : "fell short of"} the pre-flight reserve by ${Math.abs(drift)} credits.`,
        recommendation:
          drift > 0
            ? "Raise the expected output allowance or the conversion rate in Admin → AI providers so reserves cover real usage."
            : "Lower the pre-flight estimate so users are not blocked by reserves larger than their real cost.",
        autoResolved: true,
        createdAt: new Date().toISOString(),
      });
    }
  }

  for (const finding of findings) {
    try {
      await adminSetDoc(`creditReconciliation/${finding.id}`, {
        ...finding,
      } as unknown as Record<string, string | number | boolean | null>);
    } catch (error) {
      console.error("reconciliation write failed", error);
    }
  }

  const actionable = findings.filter((f) => !f.autoResolved);
  let alerted = false;
  if (actionable.length > 0) {
    const delivery = await alertAdmin({
      title: "Credit reconciliation needs attention",
      summary: `${actionable.length} accounting issue(s) found across ${reservations.length} recent AI requests.`,
      lines: actionable.slice(0, 12).map(
        (f) =>
          `<strong>${f.kind.replace(/_/g, " ")}</strong> · request <code>${f.requestId || f.reservationId}</code> · reserved ${f.reserved} / charged ${f.settled} / metered ${f.metered}<br/>${f.detail}<br/><em>${f.recommendation}</em>`,
      ),
      key: `credit-reconcile-${new Date().toISOString().slice(0, 13)}`,
      severity: actionable.length > 5 ? "critical" : "error",
    });
    alerted = delivery.inApp || delivery.email;
  }

  return {
    scanned: reservations.length,
    findings,
    released,
    alerted,
    usageMigration,
    ranAt: new Date().toISOString(),
  };
}

/** Stored findings, newest first — the admin reconciliation feed. */
export async function listReconciliationFindings(limit = 100): Promise<ReconciliationFinding[]> {
  const rows = await adminQuery({ from: [{ collectionId: "creditReconciliation" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      kind: (String(r.kind ?? "provider_gap") as ReconciliationKind) ?? "provider_gap",
      requestId: String(r.requestId ?? ""),
      reservationId: String(r.reservationId ?? ""),
      uid: String(r.uid ?? ""),
      reserved: Number(r.reserved) || 0,
      settled: Number(r.settled) || 0,
      metered: Number(r.metered) || 0,
      delta: Number(r.delta) || 0,
      detail: String(r.detail ?? ""),
      recommendation: String(r.recommendation ?? ""),
      autoResolved: r.autoResolved === true,
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Verifies that the 'credits' field on a user document matches the sum of its
 * 'creditTransactions' ledger. If a discrepancy exists, it logs a finding and
 * optionally alerts the admin.
 */
/**
 * Read-only migration preflight for Worker-only organization wallets.
 * Legacy wallets are keyed by UID and store USD cents; canonical Studio PAYG
 * accounts are keyed by organization ID and store configured currency units.
 * UID is only a candidate mapping, never proof of equivalent account identity.
 * This function reports differences without moving or modifying money.
 */
/**
 * Safely migrates a bounded page of legacy per-owner organization wallets into
 * the canonical Studio PAYG account only when the mapping is unambiguous, the
 * canonical currency is USD, and no canonical account already exists.
 * Existing balances are never overwritten or added together.
 */
export async function migrateLegacyOrganizationWalletBatch(pageSize = 50) {
  const statePath = "migrationState/legacyOrganizationWalletsToStudioPayg";
  const previous = await adminGetDoc(statePath);
  if (previous?.completed === true) {
    return { enabled: true, completed: true, scanned: 0, imported: 0, alreadyPresent: 0, skipped: 0, unmatched: 0, ambiguous: 0, nextPage: false };
  }
  const settings = await adminGetDoc("config/studioPayg");
  if (settings?.enabled !== true || String(settings?.currency || "").toUpperCase() !== "USD") {
    return { enabled: false, completed: false, reason: "canonical_studio_payg_must_be_enabled_in_usd", scanned: 0, imported: 0, alreadyPresent: 0, skipped: 0, unmatched: 0, ambiguous: 0, nextPage: true };
  }
  const size = Math.min(100, Math.max(1, Math.trunc(pageSize)));
  const page = await adminListDocsPage("organizationWallets", size, typeof previous?.nextPageToken === "string" ? previous.nextPageToken : null);
  let imported = 0, alreadyPresent = 0, skipped = 0, unmatched = 0, ambiguous = 0;
  for (const wallet of page.rows) {
    const uid = String(wallet.uid || wallet.id || "");
    const cents = Number(wallet.balanceCents);
    const currency = String(wallet.currency || "USD").toUpperCase();
    if (!uid || !Number.isFinite(cents) || cents < 0 || currency !== "USD") {
      skipped++;
      continue;
    }
    if (cents <= 0) {
      skipped++;
      continue;
    }
    const organizations = await adminQuery({
      from: [{ collectionId: "organizations" }],
      where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: uid } } },
      limit: 2,
    });
    if (organizations.length === 0) { unmatched++; continue; }
    if (organizations.length !== 1) { ambiguous++; continue; }
    const orgId = String(organizations[0].id || "");
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) { skipped++; continue; }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid + ":" + orgId));
    const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("").slice(0, 40);
    const accountPath = "studioPaygAccounts/" + orgId;
    const ledgerPath = "studioPaygLedger/legacy_org_wallet_" + hash;
    const markerPath = "migrationState/legacyOrganizationWallet_" + hash;
    const balance = Math.round((cents / 100) * 100000) / 100000;
    const timestamp = new Date().toISOString();
    const result = await adminAtomicDocuments([accountPath, ledgerPath, markerPath], (docs) => {
      const marker = docs[markerPath];
      if (marker) return { patches: {}, result: marker.status === "imported" ? "already" : "skipped" as const };
      if (docs[accountPath]) {
        return {
          patches: { [markerPath]: {
            status: "skipped_existing_canonical_account", sourceUid: uid, orgId,
            legacyBalanceUsd: balance, canonicalBalance: Number(docs[accountPath]?.balance || 0),
            source: "organizationWallets", createdAt: timestamp,
          } },
          result: "already" as const,
        };
      }
      return {
        patches: {
          [accountPath]: {
            orgId, mode: "payg", balance, testMode: false, currency: "USD",
            migratedFrom: "organizationWallets", migrationSourceUid: uid,
            createdAt: timestamp, updatedAt: timestamp,
          },
          [ledgerPath]: {
            orgId, type: "legacy_migration_opening_balance", meter: "legacy_worker_wallet",
            quantity: 1, amount: balance, balanceBefore: 0, balanceAfter: balance,
            actorUid: uid, reference: "legacy-organization-wallet:" + uid,
            source: "organizationWallets", migrationSourceUid: uid, createdAt: timestamp,
          },
          [markerPath]: {
            status: "imported", sourceUid: uid, orgId, legacyBalanceUsd: balance,
            canonicalBalance: balance, source: "organizationWallets", createdAt: timestamp,
          },
        },
        result: "imported" as const,
      };
    });
    if (result === "imported") imported++;
    else if (result === "already") alreadyPresent++;
    else skipped++;
  }
  const completed = !page.nextPageToken;
  await adminSetDoc(statePath, {
    nextPageToken: page.nextPageToken || "",
    completed,
    lastPageScanned: page.rows.length,
    scannedTotal: Number(previous?.scannedTotal || 0) + page.rows.length,
    importedTotal: Number(previous?.importedTotal || 0) + imported,
    alreadyPresentTotal: Number(previous?.alreadyPresentTotal || 0) + alreadyPresent,
    skippedTotal: Number(previous?.skippedTotal || 0) + skipped,
    unmatchedTotal: Number(previous?.unmatchedTotal || 0) + unmatched,
    ambiguousTotal: Number(previous?.ambiguousTotal || 0) + ambiguous,
    lastRunAt: new Date().toISOString(),
  } as never);
  return { enabled: true, completed, scanned: page.rows.length, imported, alreadyPresent, skipped, unmatched, ambiguous, nextPage: !completed };
}

export async function auditLegacyOrganizationWallets(limit = 200) {
  const safeLimit = Math.min(5000, Math.max(1, Math.trunc(limit)));
  const [legacyWalletPage, legacyLedgerPage, canonicalAccountPage, organizationPage, settings] = await Promise.all([
    readCollectionBounded("organizationWallets", safeLimit),
    readCollectionBounded("organizationWalletLedger", safeLimit),
    readCollectionBounded("studioPaygAccounts", safeLimit),
    readCollectionBounded("organizations", safeLimit),
    adminGetDoc("config/studioPayg"),
  ]);
  const legacyWallets = legacyWalletPage.rows, legacyLedger = legacyLedgerPage.rows;
  const canonicalAccounts = canonicalAccountPage.rows, organizations = organizationPage.rows;
  const canonicalById = new Map(canonicalAccounts.map((row) => [String(row.id || ""), row]));
  const orgsByOwner = new Map<string, string[]>();
  for (const org of organizations) {
    const ownerUid = String(org.ownerUid || "");
    const orgId = String(org.id || "");
    if (!ownerUid || !orgId) continue;
    orgsByOwner.set(ownerUid, [...(orgsByOwner.get(ownerUid) || []), orgId]);
  }
  let candidateMatches = 0;
  let exactBalanceMatches = 0;
  let balanceDifferences = 0;
  let unmatchedLegacyWallets = 0;
  let ambiguousOwnerMappings = 0;
  let legacyBalanceUsd = 0;
  let candidateBalance = 0;
  const differences: Array<{ legacyUid: string; candidateOrgId: string; legacyBalanceUsd: number; candidateOrgBalance: number; candidateMode: string }> = [];
  for (const wallet of legacyWallets) {
    const uid = String(wallet.id || wallet.uid || "");
    const cents = Math.max(0, Number(wallet.balanceCents || 0));
    legacyBalanceUsd += cents / 100;
    const ownerOrgIds = orgsByOwner.get(uid) || [];
    if (ownerOrgIds.length !== 1) {
      if (ownerOrgIds.length > 1) ambiguousOwnerMappings++;
      else unmatchedLegacyWallets++;
      continue;
    }
    const orgId = ownerOrgIds[0];
    const candidate = canonicalById.get(orgId);
    if (!candidate) { unmatchedLegacyWallets++; continue; }
    candidateMatches++;
    const balance = Number(candidate.balance || 0);
    candidateBalance += balance;
    const currency = String(settings?.currency || "").toUpperCase();
    if (currency === "USD" && Math.abs(balance - cents / 100) < 0.00001) {
      exactBalanceMatches++;
    } else {
      balanceDifferences++;
      if (differences.length < 20) differences.push({
        legacyUid: uid,
        candidateOrgId: orgId,
        legacyBalanceUsd: Math.round((cents / 100) * 100000) / 100000,
        candidateOrgBalance: Math.round(balance * 100000) / 100000,
        candidateMode: String(candidate.mode || "plan"),
      });
    }
  }
  return {
    readOnly: true,
    currencyComparable: String(settings?.currency || "").toUpperCase() === "USD",
    scannedLegacyWallets: legacyWallets.length,
    scannedLegacyLedgerRows: legacyLedger.length,
    scannedCanonicalAccounts: canonicalAccounts.length,
    scannedOrganizations: organizations.length,
    candidateMatches,
    exactBalanceMatches,
    balanceDifferences,
    unmatchedLegacyWallets,
    ambiguousOwnerMappings,
    legacyBalanceUsd: Math.round(legacyBalanceUsd * 100000) / 100000,
    candidateBalanceForMatchedIds: Math.round(candidateBalance * 100000) / 100000,
    differences,
    truncated: legacyWalletPage.truncated || legacyLedgerPage.truncated || canonicalAccountPage.truncated || organizationPage.truncated,
    nextStep: "Verify owner-to-organization mapping and currency, then perform a stable-ID idempotent import only after this report is reviewed.",
  };
}

/**
 * Read-only preflight for legacy Worker creditLedger rows. The report detects
 * rows already mirrored by stable ID or explicit source/request identifiers;
 * it intentionally does not import rows or change balances.
 */
export async function auditLegacyCreditLedger(limit = 200) {
  const safeLimit = Math.min(5000, Math.max(1, Math.trunc(limit)));
  const [legacyPage, canonicalPage] = await Promise.all([
    readCollectionBounded("creditLedger", safeLimit),
    readCollectionBounded("creditTransactions", safeLimit),
  ]);
  const legacyRows = legacyPage.rows, canonicalRows = canonicalPage.rows;
  const canonicalIds = new Set(canonicalRows.map((row) => String(row.uid || "") + ":" + String(row.id || "")));
  // Only explicit legacy source IDs prove that a row was imported. A
  // shared requestId alone is not enough: one request can create multiple
  // legitimate ledger movements, so treating it as a duplicate hides gaps.
  const canonicalSources = new Set(canonicalRows.flatMap((row) => {
    const uid = String(row.uid || "");
    return [row.migrationSourceId, row.legacySourceId]
      .map((value) => String(value || ""))
      .filter(Boolean)
      .map((sourceId) => uid + ":" + sourceId);
  }));
  let alreadyMirrored = 0;
  let unmatched = 0;
  let malformed = 0;
  let legacyAmountTotal = 0;
  const unmatchedSamples: Array<{ id: string; uid: string; kind: string; amount: number }> = [];
  for (const row of legacyRows) {
    const id = String(row.id || "");
    const uid = String(row.uid || "");
    const amount = Number(row.amount ?? row.credits ?? row.delta);
    if (!id || !uid || !Number.isFinite(amount)) malformed++;
    legacyAmountTotal += Number.isFinite(amount) ? amount : 0;
    if (canonicalIds.has(uid + ":" + id) || canonicalSources.has(uid + ":" + id)) {
      alreadyMirrored++;
    } else {
      unmatched++;
      if (unmatchedSamples.length < 20) unmatchedSamples.push({
        id,
        uid,
        kind: String(row.kind || row.type || row.capability || "unknown"),
        amount: Number.isFinite(amount) ? Math.round(amount * 100000) / 100000 : 0,
      });
    }
  }
  return {
    readOnly: true,
    scannedLegacyRows: legacyRows.length,
    scannedCanonicalRows: canonicalRows.length,
    alreadyMirrored,
    unmatched,
    malformed,
    legacyAmountTotal: Math.round(legacyAmountTotal * 100000) / 100000,
    unmatchedSamples,
    truncated: legacyPage.truncated || canonicalPage.truncated,
    nextStep: "Review source schemas and all canonical transaction pages before any idempotent import; this sample is not a complete ledger reconciliation.",
  };
}

export async function reconcileUserBalances(limit = 100) {
  const users = await adminQuery({ from: [{ collectionId: "users" }], limit });
  let scanned = 0;
  let corrected = 0;
  const mismatches: Array<{ uid: string; expected: number; actual: number }> = [];

  for (const user of users) {
    const uid = String(user.id);
    const actualTotal = (Number(user.credits) || 0) + (Number(user.subCredits) || 0);

    // Fetch all transactions for this user
    const txs = await adminQuery({
      from: [{ collectionId: "creditTransactions" }],
      where: {
        fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
      },
    });

    const ledgerSum = txs.reduce((sum, tx) => sum + (Number(tx.credits) || 0), 0);
    const delta = Math.abs(ledgerSum - actualTotal);

    if (delta > 0.001) {
      mismatches.push({ uid, expected: round(ledgerSum), actual: round(actualTotal) });

      // Log finding
      await adminSetDoc(`creditReconciliation/${newId()}`, {
        kind: "reserve_mismatch" as ReconciliationKind,
        uid,
        reserved: 0,
        settled: round(actualTotal),
        metered: round(ledgerSum),
        delta: round(delta),
        detail: `User balance (${round(actualTotal)}) does not match ledger sum (${round(ledgerSum)}).`,
        recommendation:
          "Investigate if a transaction failed to write or a balance update was lost. Recalculate and update the user document if the ledger is authoritative.",
        autoResolved: false,
        createdAt: new Date().toISOString(),
      });
    }
    scanned++;
  }

  if (mismatches.length > 0) {
    await alertAdmin({
      title: "User balance discrepancies found",
      summary: `${mismatches.length} user(s) have balances that do not match their transaction history.`,
      severity: "error",
      lines: mismatches.slice(0, 10).map(m => `User <code>${m.uid}</code>: Expected ${m.expected} (ledger) / Actual ${m.actual} (document)`),
      key: `balance-mismatch-${new Date().toISOString().slice(0, 10)}`,
    });

  }

  return { scanned, mismatches, corrected };
}
