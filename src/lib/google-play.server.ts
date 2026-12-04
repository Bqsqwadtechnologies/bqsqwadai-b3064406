/**
 * Google Play billing on the website backend: catalog, purchase verification,
 * acknowledgement/consumption, renewals and entitlement updates for every
 * Google Play product sold in the BQ Sqwad AI Android app.
 *
 * Credentials: GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (server-only secret).
 * Google Play is always re-queried; the app and notifications are only hints.
 */
import { SignJWT, importPKCS8 } from "jose";
import { adminGetDoc, adminListDocs, adminSetDoc, adminUpdateAtomic } from "@/lib/firebase-admin.server";
import { grantCredits } from "@/lib/credits.server";
import { PLAY_CATALOG_ROWS, type PlayCatalogRow } from "@/lib/play-catalog.data";

const PACKAGE_NAME = "com.bqsqwad.ai.app";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAY_BASE = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;
const PLAY_ENTITLEMENT_SOURCES = new Set(["play", "google_play", "google_play_aggregate"]);

/** A product/base plan that is not sold through Google Play. Retrying never helps. */
export class PlayConfigError extends Error {}

/* -------------------------------------------------------------------------- */
/* Catalog                                                                     */
/* -------------------------------------------------------------------------- */

export type PlayMapping = PlayCatalogRow & {
  organizationWalletTopup?: boolean;
  organizationAmountCents?: number;
};

/** "weakly" is a misspelled legacy base plan ID in Play Console; treat it as weekly. */
export function normalizeBasePlanId(id: unknown): string {
  const value = String(id ?? "").trim();
  return value.toLowerCase() === "weakly" ? "weekly" : value;
}

/**
 * Canonical catalog plus admin-only extras from Firestore playCatalog/config
 * (for example organization wallet deposits). Canonical rows always win for a
 * known product ID so stale admin rows cannot re-list retired base plans.
 */
export async function loadPlayMappings(): Promise<PlayMapping[]> {
  const base: PlayMapping[] = PLAY_CATALOG_ROWS.map((row) => ({ ...row }));
  const known = new Set(base.map((row) => row.productId));
  let extras: PlayMapping[] = [];
  try {
    const config = await adminGetDoc("playCatalog/config");
    const products: Array<Record<string, unknown>> = Array.isArray(config?.products) ? config.products : [];
    extras = products
      .filter((p) => p && typeof p === "object" && p.enabled === true)
      .filter((p) => !known.has(String(p.productId || "")))
      // Only Business AI (monthly/yearly), Business add-ons and monthly credit
      // products may be sold. Retired consumer subscriptions (Companion,
      // Learning, TruthGuard, Life Mathis, Frontier) and yearly credit plans can
      // never be reintroduced through admin overrides.
      .filter((p) => {
        const module = String(p.module || p.product || "");
        const period = String(p.billingPeriod || p.basePlanId || "");
        if (module === "business") return true;
        if (module === "business-addons") return !/year|annual/i.test(period);
        if (module === "credits" || module === "general") return !/year|annual/i.test(period);
        return false;
      })
      .filter((p) => /^[a-z0-9_.-]+$/.test(String(p.productId || "")))
      .filter((p) => p.productType === "subs" || p.productType === "inapp")
      .map((p) => {
        const priceUsd = p.priceUsd ?? p.amount ?? p.price;
        const organizationWalletTopup = p.organizationWalletTopup === true;
        return {
          planId: String(p.planId || p.productId),
          name: String(p.name || p.planId || p.productId),
          module: String(p.module || p.product || "general"),
          productId: String(p.productId),
          basePlanId: p.basePlanId ? String(p.basePlanId) : null,
          productType: p.productType as "subs" | "inapp",
          billingPeriod: String(p.billingPeriod || (p.productType === "subs" ? "monthly" : "one_time")),
          priceUsd: priceUsd == null || priceUsd === "" ? null : Number(priceUsd),
          trialOfferId: p.trialOfferId ? String(p.trialOfferId) : null,
          trialDays: Number(p.trialDays || 0),
          creditGrant: Math.max(0, Number(p.creditGrant || 0)),
          consumable: p.consumable === true,
          entitlements: Array.isArray(p.entitlements) ? p.entitlements.map(String) : [],
          listed: true,
          organizationWalletTopup,
          organizationAmountCents: Math.max(
            0,
            Math.floor(Number(p.organizationAmountCents || (organizationWalletTopup ? Number(priceUsd || 0) * 100 : 0))),
          ),
        } satisfies PlayMapping;
      });
  } catch {
    extras = [];
  }
  return [...base, ...extras];
}

/** Products the app may offer for sale. Retired base plans are never listed. */
export async function playCatalogForApp(context?: string | null) {
  const organization = String(context || "").trim().toLowerCase() === "organization";
  const rows = (await loadPlayMappings())
    .filter((row) => row.listed)
    .filter((row) => (organization ? row.organizationWalletTopup === true : row.organizationWalletTopup !== true));
  return {
    version: 4,
    products: rows.map((row) => ({
      planId: row.planId,
      productId: row.productId,
      basePlanId: row.basePlanId,
      offerId: null,
      productType: row.productType,
      enabled: true,
      consumable: row.consumable,
      trialOfferId: row.trialOfferId,
      trialDays: row.trialDays,
      billingPeriod: row.billingPeriod,
      priceUsd: row.priceUsd,
      organizationWalletTopup: row.organizationWalletTopup === true,
      organizationAmountCents: row.organizationAmountCents ?? 0,
    })),
  };
}

function pickMapping(mappings: PlayMapping[], productId: string, basePlanId?: string | null): PlayMapping | null {
  const rows = mappings.filter((row) => row.productId === productId);
  if (!rows.length) return null;
  if (rows[0].productType === "inapp") return rows[0];
  const wanted = normalizeBasePlanId(basePlanId);
  if (wanted) return rows.find((row) => normalizeBasePlanId(row.basePlanId) === wanted) ?? null;
  return rows.length === 1 ? rows[0] : rows.find((row) => row.basePlanId === "monthly") ?? rows[0];
}

const isBusinessAddon = (mapping: PlayMapping) => /^business-addons?$/.test(mapping.module.toLowerCase());

/* -------------------------------------------------------------------------- */
/* Google Play API                                                             */
/* -------------------------------------------------------------------------- */

type PlayServiceAccount = { client_email: string; private_key: string; project_id?: string };
let cachedPlayToken: { token: string; exp: number } | null = null;

function getPlayServiceAccount(): PlayServiceAccount {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not configured in environment secrets.");
  const trimmed = raw.trim();
  const candidates = [trimmed, `{${trimmed}`, `${trimmed}}`, `{${trimmed}}`, trimmed.replace(/^['"`]|['"`]$/g, "")];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as PlayServiceAccount;
      if (parsed && typeof parsed === "object" && parsed.client_email && parsed.private_key) return parsed;
    } catch {
      // try next candidate shape
    }
  }
  throw new Error("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid JSON.");
}

/** Obtain a Google OAuth 2.0 access token scoped to Android Publisher. */
export async function getPlayAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedPlayToken && cachedPlayToken.exp > now + 60) return cachedPlayToken.token;
  const sa = getPlayServiceAccount();
  const key = await importPKCS8(sa.private_key.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/androidpublisher" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google Play token exchange failed (${response.status}): ${await response.text()}`);
  const body = (await response.json()) as { access_token: string; expires_in?: number };
  cachedPlayToken = { token: body.access_token, exp: now + Number(body.expires_in || 3600) };
  return cachedPlayToken.token;
}

async function callPlayApi(path: string, method = "GET", body?: unknown) {
  const token = await getPlayAccessToken();
  const response = await fetch(`${PLAY_BASE}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body != null ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(
      `google_play_http_${response.status}: ${String(
        (errorPayload as { error?: { message?: string } })?.error?.message || "",
      ).slice(0, 500)}`,
    );
  }
  return response.json().catch(() => ({}));
}

/** SHA-256 hex, used for purchase IDs, idempotency keys and account binding. */
export async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Base64Url(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  let binary = "";
  for (const byte of hash) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** The app binds every purchase to SHA-256(uid). A different binding means another account. */
async function assertAccountBinding(uid: string, externalId: unknown) {
  const value = String(externalId || "").trim();
  if (!value) return;
  if (value === (await sha256Hex(uid)) || value.replace(/=+$/g, "") === (await sha256Base64Url(uid))) return;
  throw new Error("This Google Play purchase belongs to another account.");
}

export type PlaySubscriptionV2 = {
  subscriptionState?: string;
  latestOrderId?: string;
  linkedPurchaseToken?: string;
  startTime?: string;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: Array<{
    productId?: string;
    expiryTime?: string;
    latestSuccessfulOrderId?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean };
    offerDetails?: { basePlanId?: string; offerId?: string };
  }>;
};

/** Read a subscription's current state from the Play Developer API (subscriptionsv2). */
export async function getPlaySubscription(purchaseToken: string): Promise<PlaySubscriptionV2> {
  return (await callPlayApi(`purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`)) as PlaySubscriptionV2;
}

/* -------------------------------------------------------------------------- */
/* Side effects shared by purchases and renewals                               */
/* -------------------------------------------------------------------------- */

// Play add-on plan IDs that map to differently named website add-on IDs.
const PLAY_TO_WEB_ADDON_ID: Record<string, string> = {
  bizaoadvmultimodal: "adv_multimodal",
  bizaoadvunifiedmemory: "adv_unified_memory",
  bizaoadvabtesting: "adv_ab_testing",
  bizaoadvhumanhandoff: "adv_human_handoff",
  bizaoadvproactive: "adv_proactive",
  bizaoadvindustrymodule: "adv_industry_module",
  bizaoadvcompliancemode: "adv_compliance_mode",
  bizaoadvcustomvoice: "adv_custom_voice",
  bizaoadvauditexplain: "adv_audit_explain",
};

/** Upsert (or expire) a Business add-on in the same businessAddons/{uid} store the website uses. */
async function writeBusinessAddon(
  uid: string,
  mapping: PlayMapping,
  opts: { active: boolean; expiryTime: string | null; basePlanId: string | null; reference: string },
) {
  const webId = PLAY_TO_WEB_ADDON_ID[mapping.planId] || mapping.planId;
  const qtyMatch = /qty-?(\d+)/i.exec(String(opts.basePlanId || ""));
  const quantity = qtyMatch ? Math.max(1, Math.min(25, Number(qtyMatch[1]))) : 1;
  await adminUpdateAtomic(`businessAddons/${uid}`, (current) => {
    let items: Array<Record<string, unknown>> = [];
    try {
      items = JSON.parse(String(current?.json || "[]"));
    } catch {
      items = [];
    }
    if (!Array.isArray(items)) items = [];
    const nowIso = new Date().toISOString();
    const existing = items.find((item) => item && (item.id === webId || item.playPlanId === mapping.planId));
    let next: Array<Record<string, unknown>>;
    if (opts.active) {
      const expiresAt =
        opts.expiryTime && Number.isFinite(Date.parse(opts.expiryTime))
          ? new Date(opts.expiryTime).toISOString()
          : new Date(Date.now() + 365 * 86_400_000).toISOString();
      const row = {
        id: webId,
        quantity,
        price: Number(mapping.priceUsd || 0),
        cycle: mapping.productType === "subs" ? "monthly" : "one_time",
        startedAt: (existing?.startedAt as string) || nowIso,
        expiresAt,
        source: "google_play",
        playPlanId: mapping.planId,
        lastReference: opts.reference,
      };
      next = [...items.filter((item) => item && item.id !== webId), row];
    } else {
      if (!existing) return { patch: { updatedAt: nowIso }, result: null };
      next = items.map((item) =>
        item && (item.id === webId || item.playPlanId === mapping.planId)
          ? { ...item, expiresAt: nowIso, revokedAt: nowIso }
          : item,
      );
    }
    return { patch: { json: JSON.stringify(next), updatedAt: nowIso }, result: null };
  });
}

/** Write billing receipt + payment records once per paid cycle (same shape as before). */
async function writeReceiptOnce(uid: string, mapping: PlayMapping, cycleId: string, basePlanId: string | null) {
  const reference = `GOOGLEPLAY-${cycleId}`;
  const receiptPath = `billingReceipts/${reference}${mapping.productType === "subs" ? "-subscription" : "-purchase"}`;
  const paymentPath = `payments/${reference}`;
  const nowIso = new Date().toISOString();
  const amount = Number(mapping.priceUsd || 0);
  const profile = await adminGetDoc(`users/${uid}`).catch(() => null);
  if (!(await adminGetDoc(receiptPath).catch(() => null))) {
    await adminSetDoc(receiptPath, {
      uid,
      module: mapping.module,
      planName: mapping.name,
      cycle: mapping.productType === "subs" ? mapping.billingPeriod : "one_time",
      amount,
      currency: "USD",
      reference,
      kind: mapping.productType === "subs" ? "subscription" : "credit_purchase",
      status: "paid",
      provider: "google_play",
      productId: mapping.productId,
      basePlanId,
      createdAt: nowIso,
    });
  }
  if (!(await adminGetDoc(paymentPath).catch(() => null))) {
    await adminSetDoc(paymentPath, {
      uid,
      email: String(profile?.email || ""),
      amount,
      currency: "USD",
      kind: mapping.module,
      provider: "google_play",
      reference,
      productId: mapping.productId,
      planId: mapping.planId,
      basePlanId,
      createdAt: nowIso,
    });
  }
}

/** Recompute the root entitlements/{uid} summary from the Google Play plan records. */
export async function reaggregatePlayEntitlement(uid: string) {
  const root = await adminGetDoc(`entitlements/${uid}`).catch(() => null);
  // Never overwrite a root record owned by another billing provider.
  if (root?.source && !PLAY_ENTITLEMENT_SOURCES.has(String(root.source))) return;
  const plans = (await adminListDocs(`entitlements/${uid}/plans`).catch(() => [])).filter((p) =>
    PLAY_ENTITLEMENT_SOURCES.has(String(p.source || "")),
  );
  const rank = (p: Record<string, unknown>) => {
    const state = String(p.state || "").toLowerCase();
    const expiry = Date.parse(String(p.expiresAt || ""));
    if (Number.isFinite(expiry) && expiry <= Date.now()) return 0;
    return state === "active" ? 3 : state === "grace" ? 2 : state === "cancelled" ? 1 : 0;
  };
  const best = plans
    .filter((p) => rank(p) > 0)
    .sort((a, b) => rank(b) - rank(a) || Date.parse(String(b.expiresAt || 0)) - Date.parse(String(a.expiresAt || 0)))[0];
  const nowIso = new Date().toISOString();
  if (!best) {
    await adminSetDoc(`entitlements/${uid}`, { uid, active: false, state: "inactive", source: "play", updatedAt: nowIso });
    return;
  }
  await adminSetDoc(`entitlements/${uid}`, {
    uid,
    active: true,
    planId: String(best.planId || best.id || ""),
    productId: String(best.productId || best.planId || ""),
    basePlanId: best.basePlanId ? String(best.basePlanId) : null,
    module: String(best.module || ""),
    // Cancelled-but-paid and grace-period plans keep access until expiry.
    state: "active",
    renewalState: String(best.state || "active"),
    endDate: best.expiresAt ? String(best.expiresAt) : null,
    expiresAt: best.expiresAt ? String(best.expiresAt) : null,
    autoRenewEnabled: best.autoRenewEnabled === true,
    includedFeatures: Array.isArray(best.includedFeatures) ? best.includedFeatures : [],
    source: "play",
    updatedAt: nowIso,
  });
}

/* -------------------------------------------------------------------------- */
/* Verification                                                                */
/* -------------------------------------------------------------------------- */

export type VerifyPlayInput = {
  uid: string;
  productId: string;
  purchaseToken: string;
  basePlanId?: string;
  offerId?: string;
  obfuscatedAccountId?: string;
};

export type VerifyPlayResult = {
  ok: boolean;
  alreadyProcessed?: boolean;
  creditsGranted?: number;
  newBalance?: number;
  organizationWalletTopupCents?: number;
  state?: string;
  productId: string;
  message?: string;
};

/**
 * Authoritatively verifies a Google Play purchase token, consumes/acknowledges it,
 * and updates credits, entitlements and purchase ledgers. Safe to call repeatedly.
 */
export async function verifyGooglePlayPurchase(input: VerifyPlayInput): Promise<VerifyPlayResult> {
  const { uid, productId, purchaseToken, basePlanId } = input;
  if (!uid || !productId || !purchaseToken) throw new Error("Missing required verification parameters.");
  if (input.obfuscatedAccountId) await assertAccountBinding(uid, input.obfuscatedAccountId);

  const mappings = await loadPlayMappings();
  const anyMapping = mappings.find((row) => row.productId === productId);
  if (!anyMapping) throw new Error(`Google Play product [${productId}] is not configured in the catalog.`);

  const purchaseId = await sha256Hex(purchaseToken);
  const existing = await adminGetDoc(`playPurchases/${purchaseId}`);
  if (existing?.uid && String(existing.uid) !== uid) throw new Error("This Google Play purchase belongs to another account.");

  if (anyMapping.productType === "subs") {
    try {
      await callPlayApi(
        `purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
        "POST",
        {},
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/already acknowledged|already been acknowledged/i.test(msg)) console.warn("Google Play subscription acknowledge error:", msg);
    }
    const sync = await syncPlaySubscription({ uid, productId, purchaseToken, basePlanId, mappings });
    if (!sync.entitled) throw new Error(`Google Play subscription is not active (state: ${sync.state}).`);
    return {
      ok: true,
      alreadyProcessed: sync.creditsGranted === 0 && sync.newCycle === false,
      productId,
      creditsGranted: sync.creditsGranted,
      newBalance: sync.newBalance,
      state: sync.state,
    };
  }

  // One-time products
  const mapping = anyMapping;
  if (existing?.verified === true) {
    return {
      ok: true,
      alreadyProcessed: true,
      productId,
      creditsGranted: 0,
      state: String(existing.state || "verified"),
      message: "Purchase was already processed.",
    };
  }
  const verified = (await callPlayApi(
    `purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`,
  )) as { purchaseState?: number; obfuscatedExternalAccountId?: string; orderId?: string };
  // purchaseState: 0 = Purchased, 1 = Canceled, 2 = Pending
  if (verified.purchaseState !== 0) throw new Error(`Google Play in-app purchase is not active (state: ${verified.purchaseState}).`);
  await assertAccountBinding(uid, verified.obfuscatedExternalAccountId);

  const businessAddon = isBusinessAddon(mapping);
  if (businessAddon) {
    await writeBusinessAddon(uid, mapping, { active: true, expiryTime: null, basePlanId: null, reference: purchaseId });
  }

  let organizationWalletTopupCents = 0;
  if (mapping.organizationWalletTopup === true) {
    const amountCents = Math.floor(Number(mapping.organizationAmountCents || 0));
    if (amountCents <= 0) throw new Error("organization_wallet_topup_amount_invalid");
    const ledgerPath = `organizationWalletLedger/play_${purchaseId}`;
    if (!(await adminGetDoc(ledgerPath).catch(() => null))) {
      const { before, after } = await adminUpdateAtomic(`organizationWallets/${uid}`, (wallet) => {
        const prior = Math.max(0, Number(wallet?.balanceCents || 0));
        const next = prior + amountCents;
        return {
          patch: { uid, balanceCents: next, currency: "USD", status: "active", updatedAt: new Date().toISOString() },
          result: { before: prior, after: next },
        };
      });
      await adminSetDoc(ledgerPath, {
        uid,
        type: "deposit",
        amountCents,
        balanceBeforeCents: before,
        balanceAfterCents: after,
        currency: "USD",
        productId,
        provider: "google_play",
        providerReference: purchaseId,
        note: "Organization usage balance deposit",
        createdAt: new Date().toISOString(),
      });
    }
    organizationWalletTopupCents = amountCents;
  }

  // Consume consumables so they can be bought again; acknowledge everything else.
  try {
    await callPlayApi(
      `purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:${mapping.consumable ? "consume" : "acknowledge"}`,
      "POST",
      {},
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/already (been )?(consumed|acknowledged)/i.test(msg)) console.warn("Google Play consume/acknowledge error:", msg);
  }

  const nowIso = new Date().toISOString();
  await adminSetDoc(`playPurchases/${purchaseId}`, {
    uid,
    productId,
    planId: mapping.planId,
    module: mapping.module,
    productType: "inapp",
    purchaseToken,
    verified: true,
    verifiedAt: nowIso,
    state: "PURCHASED",
    creditsGranted: mapping.creditGrant,
    businessAddon,
  });

  let newBalance: number | undefined;
  if (mapping.creditGrant > 0) {
    await adminSetDoc(`purchases/${purchaseId}`, {
      uid,
      planId: mapping.planId,
      kind: "package",
      credits: mapping.creditGrant,
      provider: "google_play",
      reference: purchaseToken.slice(-16),
      status: "completed",
      createdAt: nowIso,
      fulfilledAt: nowIso,
    });
    const balance = await grantCredits({
      uid,
      credits: mapping.creditGrant,
      feature: `google_play:${mapping.planId}`,
      type: "purchase",
      reference: purchaseId,
      note: `Google Play purchase (${productId})`,
    });
    newBalance = balance.total;
  }
  await writeReceiptOnce(uid, mapping, purchaseId, null).catch((e) => console.warn("play_receipt_failed", String(e)));

  return {
    ok: true,
    alreadyProcessed: false,
    productId,
    creditsGranted: mapping.creditGrant,
    newBalance,
    organizationWalletTopupCents,
    state: "PURCHASED",
  };
}

export type PlaySubscriptionSyncResult = {
  state: string;
  entitled: boolean;
  orderId: string | null;
  expiryTime: string | null;
  creditsGranted: number;
  newCycle: boolean;
  newBalance?: number;
};

/**
 * Reads the authoritative subscription state from Google Play, records it, updates the
 * user's entitlement (or Business add-on), and grants credit-plan credits once per paid
 * billing cycle. Credit subscriptions are monthly only; there are no yearly credit plans.
 *
 * Cycles are keyed on the Play order ID (each renewal gets a new one), so the app's
 * verify call and renewal notifications can both run without double-crediting.
 */
export async function syncPlaySubscription(input: {
  uid: string;
  productId: string;
  purchaseToken: string;
  basePlanId?: string;
  mappings?: PlayMapping[];
}): Promise<PlaySubscriptionSyncResult> {
  const { uid, purchaseToken } = input;
  const mappings = input.mappings ?? (await loadPlayMappings());
  const verified = await getPlaySubscription(purchaseToken);

  const lineItem = verified.lineItems?.[0] || {};
  const productId = lineItem.productId || input.productId;
  if (input.productId && lineItem.productId && lineItem.productId !== input.productId) {
    throw new PlayConfigError("Google Play product does not match this purchase.");
  }
  const actualBasePlanId = lineItem.offerDetails?.basePlanId || input.basePlanId || "";
  const mapping = pickMapping(mappings, productId, actualBasePlanId);
  if (!mapping || mapping.productType !== "subs") {
    throw new PlayConfigError(`Google Play subscription [${productId}/${actualBasePlanId || "?"}] is not configured in the catalog.`);
  }
  await assertAccountBinding(uid, verified.externalAccountIdentifiers?.obfuscatedExternalAccountId);

  const state = String(verified.subscriptionState || "");
  const expiryTime = lineItem.expiryTime || null;
  const notExpired = !expiryTime || Date.parse(expiryTime) > Date.now();
  // CANCELED means auto-renew was turned off; the user keeps access until expiry.
  const entitled =
    state === "SUBSCRIPTION_STATE_ACTIVE" ||
    state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" ||
    (state === "SUBSCRIPTION_STATE_CANCELED" && notExpired);
  const paidCycle = state === "SUBSCRIPTION_STATE_ACTIVE" || state === "SUBSCRIPTION_STATE_CANCELED";
  const orderId = lineItem.latestSuccessfulOrderId || verified.latestOrderId || null;
  const resolvedBasePlanId = actualBasePlanId || mapping.basePlanId || null;
  const autoRenewEnabled = lineItem.autoRenewingPlan?.autoRenewEnabled === true;
  const purchaseId = await sha256Hex(purchaseToken);
  const nowIso = new Date().toISOString();
  const businessAddon = isBusinessAddon(mapping);

  await adminSetDoc(`playPurchases/${purchaseId}`, {
    uid,
    productId,
    planId: mapping.planId,
    module: mapping.module,
    basePlanId: resolvedBasePlanId,
    billingPeriod: mapping.billingPeriod,
    productType: "subs",
    purchaseToken,
    verified: true,
    verifiedAt: nowIso,
    expiryTime,
    state,
    latestOrderId: orderId,
    autoRenewEnabled,
    linkedPurchaseToken: verified.linkedPurchaseToken || null,
    businessAddon,
  });

  const planState = entitled
    ? state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"
      ? "grace"
      : state === "SUBSCRIPTION_STATE_CANCELED"
        ? "cancelled"
        : "active"
    : state === "SUBSCRIPTION_STATE_ON_HOLD" || state === "SUBSCRIPTION_STATE_PAUSED"
      ? "on_hold"
      : "expired";

  if (businessAddon) {
    // A cancelled add-on stays until its paid period ends.
    if (entitled || state !== "SUBSCRIPTION_STATE_CANCELED") {
      await writeBusinessAddon(uid, mapping, {
        active: entitled,
        expiryTime,
        basePlanId: resolvedBasePlanId,
        reference: orderId || purchaseId,
      });
    }
  } else {
    const planPath = `entitlements/${uid}/plans/${mapping.planId}`;
    const current = await adminGetDoc(planPath).catch(() => null);
    // An old, replaced token must not switch off a newer purchase of the same plan.
    const supersededByNewer =
      !entitled &&
      current?.purchaseId &&
      String(current.purchaseId) !== purchaseId &&
      ["active", "grace", "cancelled"].includes(String(current.state || "")) &&
      Date.parse(String(current.expiresAt || 0)) > Date.now();
    if (!supersededByNewer) {
      await adminSetDoc(planPath, {
        planId: mapping.planId,
        productId,
        basePlanId: resolvedBasePlanId,
        billingPeriod: mapping.billingPeriod,
        module: mapping.module,
        state: planState,
        active: entitled,
        source: "google_play",
        startsAt: verified.startTime || nowIso,
        expiresAt: expiryTime,
        autoRenewEnabled,
        includedFeatures: mapping.entitlements,
        purchaseId,
        ...(mapping.seats ? { seats: mapping.seats } : {}),
        updatedAt: nowIso,
      });
    }
    if (entitled && mapping.creditGrant <= 0) {
      await adminSetDoc(`users/${uid}`, {
        subscriptionPlan: mapping.planId,
        subscriptionPeriod: mapping.billingPeriod,
        hasEverSubscribed: true,
        updatedAt: nowIso,
      }).catch(() => {});
    }
    await reaggregatePlayEntitlement(uid).catch((e) => console.warn("play_entitlement_aggregate_failed", String(e)));
  }

  let creditsGranted = 0;
  let newCycle = false;
  let newBalance: number | undefined;
  if (paidCycle && orderId) {
    const cycleId = await sha256Hex(`order:${orderId}`);
    const existingCycle = await adminGetDoc(`playPurchaseEvents/${cycleId}`).catch(() => null);
    // Cycles first verified by the previous app service were recorded under this key.
    const legacyCycle = await adminGetDoc(`playPurchaseEvents/${await sha256Hex(`${purchaseToken}|${orderId}`)}`).catch(() => null);
    if (!existingCycle && !legacyCycle) {
      newCycle = true;
      if (mapping.creditGrant > 0) {
        const res = await grantCredits({
          uid,
          credits: mapping.creditGrant,
          feature: `google_play_sub:${mapping.planId}`,
          type: "grant",
          reference: cycleId,
          note: `Google Play subscription cycle ${orderId} (${productId}/${resolvedBasePlanId || ""})`,
        });
        newBalance = res.total;
        creditsGranted = mapping.creditGrant;
      }
      await adminSetDoc(`playPurchaseEvents/${cycleId}`, {
        uid,
        purchaseId,
        productId,
        planId: mapping.planId,
        basePlanId: resolvedBasePlanId,
        orderId,
        state,
        expiryTime,
        creditsGranted,
        grantedAt: nowIso,
      });
      await writeReceiptOnce(uid, mapping, cycleId, resolvedBasePlanId).catch((e) => console.warn("play_receipt_failed", String(e)));
    }
  }

  return { state, entitled, orderId, expiryTime, creditsGranted, newCycle, newBalance };
}
