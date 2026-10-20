/**
 * Organization AI Studio — Pay-As-You-Go prepaid balance (server only).
 *
 * - Rates, currency and minimum deposit are admin-configured (Firestore), never in code.
 * - Balance lives in studioPaygAccounts/{orgId}; every movement is written to
 *   studioPaygLedger with an operation id so it can be audited.
 * - Test Mode bypass only applies when the acting user is a platform admin.
 */
import { adminGetDoc, adminListDocs, adminSetDoc, adminAtomicDocuments, type VerifiedUser } from "@/lib/firebase-admin.server";
import type { PaygAccount, PaygMeter, PaygRate, PaygSettings } from "@/lib/studio-schema";
import { PAYG_METERS } from "@/lib/studio-schema";

export class DepositRequiredError extends Error {
  constructor(public needed: number, public balance: number, public currency: string) {
    super(`DEPOSIT_REQUIRED|${needed}|${balance}|${currency}|Your organization's pay-as-you-go balance is too low for this action. Please deposit funds.`);
    this.name = "DepositRequiredError";
  }
}

const now = () => new Date().toISOString();
const rid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);
const round5 = (n: number) => Math.round(n * 100000) / 100000;

export async function getSettings(): Promise<PaygSettings> {
  const d = await adminGetDoc("config/studioPayg");
  return {
    enabled: d?.enabled === true,
    currency: String(d?.currency ?? ""),
    minDeposit: Number(d?.minDeposit ?? 0) || 0,
    depositPresets: Array.isArray(d?.depositPresets) ? (d!.depositPresets as unknown[]).map(Number).filter((n) => n > 0) : [5, 10, 20, 100, 500],
    updatedAt: String(d?.updatedAt ?? ""),
  };
}
export async function saveSettings(s: Omit<PaygSettings, "updatedAt">) {
  await adminSetDoc("config/studioPayg", { ...s, updatedAt: now() } as never, false);
}

export async function listRates(): Promise<PaygRate[]> {
  const rows = await adminListDocs("studioPaygRates");
  return rows.map((r) => ({
    meter: String(r.id) as PaygMeter,
    unitPrice: Number(r.unitPrice ?? 0) || 0,
    active: r.active === true,
    updatedAt: String(r.updatedAt ?? ""),
  }));
}
export async function saveRate(r: Omit<PaygRate, "updatedAt">) {
  if (!PAYG_METERS.some((m) => m.id === r.meter)) throw new Error("Unknown meter.");
  await adminSetDoc(`studioPaygRates/${r.meter}`, { unitPrice: r.unitPrice, active: r.active, updatedAt: now() } as never, false);
}

function toAccount(orgId: string, d: Record<string, unknown> | null): PaygAccount {
  return {
    orgId,
    mode: d?.mode === "payg" ? "payg" : "plan",
    balance: Number(d?.balance ?? 0) || 0,
    testMode: d?.testMode === true,
    updatedAt: String(d?.updatedAt ?? ""),
  };
}
export async function getAccount(orgId: string): Promise<PaygAccount> {
  return toAccount(orgId, await adminGetDoc(`studioPaygAccounts/${orgId}`));
}
export async function listAccounts(): Promise<PaygAccount[]> {
  const rows = await adminListDocs("studioPaygAccounts");
  return rows.map((r) => toAccount(String(r.id), r));
}

export async function listLedger(orgId: string, limit = 50) {
  const { adminQuery } = await import("@/lib/firebase-admin.server");
  const rows = await adminQuery({
    from: [{ collectionId: "studioPaygLedger" }],
    where: { fieldFilter: { field: { fieldPath: "orgId" }, op: "EQUAL", value: { stringValue: orgId } } },
    limit: 500,
  });
  return rows
    .map((r) => ({ id: String(r.id), kind: String(r.kind), meter: String(r.meter ?? ""), quantity: Number(r.quantity ?? 0), amount: Number(r.amount ?? 0), balanceAfter: Number(r.balanceAfter ?? 0), note: String(r.note ?? ""), createdAt: String(r.createdAt ?? "") }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Owner switches the organization between plan and pay-as-you-go. */
export async function setMode(orgId: string, mode: "plan" | "payg") {
  const s = await getSettings();
  if (mode === "payg" && (!s.enabled || !s.currency)) throw new Error("Pay-as-you-go isn't available yet.");
  await adminSetDoc(`studioPaygAccounts/${orgId}`, { mode, updatedAt: now() } as never);
}

/** Price for an action, or null when the meter isn't priced (free / covered). */
export async function quote(meter: PaygMeter, quantity: number): Promise<number | null> {
  const d = await adminGetDoc(`studioPaygRates/${meter}`);
  if (!d || d.active !== true) return null;
  return round5((Number(d.unitPrice ?? 0) || 0) * quantity);
}

/**
 * Balance check without charging (e.g. before going live). Returns silently
 * when the org isn't on pay-as-you-go, the meter isn't priced, or an admin is
 * acting under Test Mode.
 */
export async function ensureBalance(user: VerifiedUser, orgId: string, meter: PaygMeter, quantity: number) {
  const acct = await getAccount(orgId);
  if (acct.mode !== "payg") return;
  if (acct.testMode && (user.isAdmin || user.isSuperAdmin)) return;
  const cost = await quote(meter, quantity);
  if (cost === null || cost <= 0) return;
  if (acct.balance < cost) throw new DepositRequiredError(cost, acct.balance, (await getSettings()).currency);
}

/** Charges the prepaid balance in real time. No-op outside pay-as-you-go. */
export async function charge(user: VerifiedUser, orgId: string, meter: PaygMeter, quantity: number, note = "") {
  const acct = await getAccount(orgId);
  if (acct.mode !== "payg") return { charged: 0 };
  const cost = await quote(meter, quantity);
  if (cost === null || cost <= 0) return { charged: 0 };
  const opId = rid();
  const accountPath = "studioPaygAccounts/" + orgId;
  const ledgerPath = "studioPaygLedger/" + opId;
  if (acct.testMode && (user.isAdmin || user.isSuperAdmin)) {
    const record = { orgId, kind: "bypass", meter, quantity, amount: 0, balanceAfter: acct.balance, actorUid: user.uid, note: ("Test Mode bypass (would cost " + cost + ") " + note).trim(), opId, createdAt: now() };
    await adminAtomicDocuments([ledgerPath], () => ({ patches: { [ledgerPath]: record as never }, result: true }));
    return { charged: 0 };
  }
  const currency = (await getSettings()).currency;
  const charged = await adminAtomicDocuments([accountPath, ledgerPath], (docs) => {
    const balance = Number(docs[accountPath]?.balance ?? 0) || 0;
    if (balance < cost) throw new DepositRequiredError(cost, balance, currency);
    const next = round5(balance - cost);
    return {
      patches: {
        [accountPath]: { balance: next, updatedAt: now() } as never,
        [ledgerPath]: { orgId, kind: "charge", meter, quantity, amount: -cost, balanceAfter: next, actorUid: user.uid, note, opId, createdAt: now() } as never,
      },
      result: next,
    };
  });
  return { charged: cost, balance: charged };
}

/** Admin override: set or adjust the balance. */
export async function overrideBalance(orgId: string, op: "set" | "adjust", value: number, actorUid: string, reason: string) {
  if (!Number.isFinite(value)) throw new Error("A finite balance amount is required.");
  const accountPath = "studioPaygAccounts/" + orgId;
  const opId = rid();
  const ledgerPath = "studioPaygLedger/" + opId;
  return adminAtomicDocuments([accountPath, ledgerPath], (docs) => {
    const balance = Number(docs[accountPath]?.balance ?? 0) || 0;
    const next = round5(op === "set" ? value : balance + value);
    if (next < 0) throw new Error("Balance can't go below zero.");
    return {
      patches: {
        [accountPath]: { balance: next, updatedAt: now() } as never,
        [ledgerPath]: { orgId, kind: "override", meter: "", quantity: 0, amount: round5(next - balance), balanceAfter: next, actorUid, note: reason, opId, createdAt: now() } as never,
      },
      result: { before: balance, after: next },
    };
  });
}

export async function setTestMode(orgId: string, on: boolean) {
  await adminSetDoc(`studioPaygAccounts/${orgId}`, { testMode: on, updatedAt: now() } as never);
}

/* -------------------------------- deposits -------------------------------- */

export async function createDeposit(user: VerifiedUser, orgId: string, amount: number, origin: string, preferredCurrency?: string) {
  const s = await getSettings();
  if (!s.enabled || !s.currency) throw new Error("Pay-as-you-go isn't available yet.");
  if (!(amount > 0) || amount < s.minDeposit) throw new Error(`The minimum deposit is ${s.minDeposit} ${s.currency}.`);
  if (!user.email) throw new Error("Your account needs an email address to pay.");
  const paystack = await import("@/lib/paystack.server");
  const settle = paystack.settlementAmount(amount, s.currency, preferredCurrency);
  const reference = `BQPAYG-${Date.now()}-${rid().slice(0, 8)}`;
  await adminSetDoc(`studioPaygDeposits/${reference}`, {
    orgId, uid: user.uid, amount, currency: s.currency, chargeAmount: settle.amount, chargeCurrency: settle.currency, status: "pending", createdAt: now(),
  } as never, false);
  const init = await paystack.initializeTransaction({
    email: user.email,
    amount: settle.amount,
    currency: settle.currency,
    reference,
    callbackUrl: `${origin}/organization/studio?deposit=${reference}`,
    metadata: { kind: "studio_payg", orgId, credit: amount, creditCurrency: s.currency },
  });
  return { url: init.authorization_url, reference };
}

/** Verifies with Paystack and credits exactly once. Safe to call from webhook and browser return. */
export async function fulfilDeposit(reference: string): Promise<{ status: string; orgId?: string }> {
  const dep = await adminGetDoc(`studioPaygDeposits/${reference}`);
  if (!dep) return { status: "unknown" };
  const orgId = String(dep.orgId);
  if (dep.status === "fulfilled") {
    // Older releases marked deposits fulfilled before the wallet write and
    // swallowed ledger errors. Never auto-credit again: require reconciliation
    // if there is no auditable ledger entry for this payment reference.
    const { adminQuery } = await import("@/lib/firebase-admin.server");
    const priorLedger = await adminQuery({
      from: [{ collectionId: "studioPaygLedger" }],
      where: { fieldFilter: { field: { fieldPath: "opId" }, op: "EQUAL", value: { stringValue: reference } } },
      limit: 1,
    });
    return priorLedger.length > 0
      ? { status: "fulfilled", orgId }
      : { status: "reconciliation_required", orgId };
  }
  const paystack = await import("@/lib/paystack.server");
  const v = await paystack.verifyTransaction(reference);
  if (v.status !== "success") return { status: v.status || "pending", orgId };
  if (v.currency.toUpperCase() !== String(dep.chargeCurrency).toUpperCase() || paystack.fromSubunits(v.amount) + 0.01 < Number(dep.chargeAmount)) {
    await adminSetDoc(`studioPaygDeposits/${reference}`, { status: "mismatch", updatedAt: now() } as never);
    return { status: "mismatch", orgId };
  }
  const credit = Number(dep.amount);
  if (!Number.isFinite(credit) || credit <= 0) return { status: "invalid_amount", orgId };
  const depositPath = "studioPaygDeposits/" + reference;
  const accountPath = "studioPaygAccounts/" + orgId;
  const ledgerPath = "studioPaygLedger/" + reference;
  // Balance, fulfillment marker and audit record commit in one Firestore batch.
  const credited = await adminAtomicDocuments([depositPath, accountPath, ledgerPath], (docs) => {
    const currentDeposit = docs[depositPath];
    if (currentDeposit?.status === "fulfilled") return { patches: {}, result: false };
    const balance = Number(docs[accountPath]?.balance ?? 0) || 0;
    const next = round5(balance + credit);
    return {
      patches: {
        [depositPath]: { status: "fulfilled", fulfilledAt: now(), updatedAt: now() } as never,
        [accountPath]: { balance: next, updatedAt: now() } as never,
        [ledgerPath]: { orgId, kind: "deposit", meter: "", quantity: 0, amount: credit, balanceAfter: next, actorUid: String(dep.uid), note: "Paystack " + reference, opId: reference, createdAt: now() } as never,
      },
      result: true,
    };
  });
  return { status: "fulfilled", orgId, ...(credited ? {} : { duplicate: true }) };
}
