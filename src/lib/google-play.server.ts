import { SignJWT, importPKCS8 } from "jose";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { grantCredits } from "@/lib/credits.server";

const PACKAGE_NAME = "com.bqsqwad.ai.app";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAY_BASE = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;

/** Credit grants and specifications for approved Google Play products */
export const PLAY_PRODUCT_CATALOG: Record<
  string,
  { credits: number; productType: "inapp" | "subs"; planId: string; consumable: boolean }
> = {
  // Approved in-app credit packs
  addon_credits_25: { credits: 25, productType: "inapp", planId: "addon_credits_25", consumable: true },
  addon_credits_50: { credits: 50, productType: "inapp", planId: "addon_credits_50", consumable: true },
  addon_credits_100: { credits: 100, productType: "inapp", planId: "addon_credits_100", consumable: true },
  addon_credits_200: { credits: 200, productType: "inapp", planId: "addon_credits_200", consumable: true },
  addon_credits_500: { credits: 500, productType: "inapp", planId: "addon_credits_500", consumable: true },
  // Backward-compatible product aliases
  creditaddon25: { credits: 25, productType: "inapp", planId: "addon_credits_25", consumable: true },
  creditaddon50: { credits: 50, productType: "inapp", planId: "addon_credits_50", consumable: true },
  creditaddon100: { credits: 100, productType: "inapp", planId: "addon_credits_100", consumable: true },
  creditaddon200: { credits: 200, productType: "inapp", planId: "addon_credits_200", consumable: true },
  creditaddon500: { credits: 500, productType: "inapp", planId: "addon_credits_500", consumable: true },
  // Subscription plans
  credit100: { credits: 100, productType: "subs", planId: "credit100", consumable: false },
  credit250: { credits: 250, productType: "subs", planId: "credit250", consumable: false },
  credit500: { credits: 500, productType: "subs", planId: "credit500", consumable: false },
  credit1000: { credits: 1000, productType: "subs", planId: "credit1000", consumable: false },
};

type PlayServiceAccount = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

let cachedPlayToken: { token: string; exp: number } | null = null;

/** Parse and validate the Google Play service account credentials */
function getPlayServiceAccount(): PlayServiceAccount {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    throw new Error("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not configured in environment secrets.");
  }
  const trimmed = raw.trim();
  const candidates = [
    trimmed,
    `{${trimmed}`,
    `${trimmed}}`,
    `{${trimmed}}`,
    trimmed.replace(/^['"`]|['"`]$/g, ""),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as PlayServiceAccount;
      if (parsed && typeof parsed === "object" && parsed.client_email && parsed.private_key) {
        return parsed;
      }
    } catch {
      // try next candidate shape
    }
  }
  throw new Error("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid JSON.");
}

/** Obtain a Google OAuth 2.0 access token scoped to Android Publisher */
export async function getPlayAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedPlayToken && cachedPlayToken.exp > now + 60) {
    return cachedPlayToken.token;
  }
  const sa = getPlayServiceAccount();
  const key = await importPKCS8(sa.private_key.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/androidpublisher",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google Play token exchange failed (${response.status}): ${errorText}`);
  }
  const body = (await response.json()) as { access_token: string; expires_in?: number };
  cachedPlayToken = {
    token: body.access_token,
    exp: now + Number(body.expires_in || 3600),
  };
  return cachedPlayToken.token;
}

/** Execute a Google Play Android Publisher API call */
async function callPlayApi(path: string, method = "GET", body?: unknown) {
  const token = await getPlayAccessToken();
  const response = await fetch(`${PLAY_BASE}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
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

/** Compute SHA-256 hex string for deduplication keys */
export async function sha256Hex(text: string): Promise<string> {
  const buffer = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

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
  state?: string;
  productId: string;
  message?: string;
};

/**
 * Authoritatively verifies a Google Play purchase token, consumes/acknowledges it,
 * and atomically updates Firestore credit balances and purchase ledgers.
 */
export async function verifyGooglePlayPurchase(input: VerifyPlayInput): Promise<VerifyPlayResult> {
  const { uid, productId, purchaseToken, basePlanId } = input;
  if (!uid || !productId || !purchaseToken) {
    throw new Error("Missing required verification parameters.");
  }
  const mapping = PLAY_PRODUCT_CATALOG[productId];
  if (!mapping) {
    throw new Error(`Google Play product [${productId}] is not configured in the catalog.`);
  }
  const purchaseId = await sha256Hex(purchaseToken);

  // 1. Check if token was previously processed
  const existingRecord = await adminGetDoc(`playPurchases/${purchaseId}`);
  if (existingRecord?.uid && String(existingRecord.uid) !== uid) {
    throw new Error("This Google Play purchase belongs to another account.");
  }
  if (existingRecord?.verified === true && mapping.productType !== "subs") {
    return {
      ok: true,
      alreadyProcessed: true,
      productId,
      creditsGranted: 0,
      state: String(existingRecord.state || "verified"),
      message: "Purchase was already credited.",
    };
  }

  // 2. Query Google Play Publisher API
  if (mapping.productType === "inapp") {
    const verified = (await callPlayApi(
      `purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`,
    )) as { purchaseState?: number; consumptionState?: number };
    // purchaseState: 0 = Purchased, 1 = Canceled, 2 = Pending
    if (verified.purchaseState !== 0) {
      throw new Error(`Google Play in-app purchase is not active (state: ${verified.purchaseState}).`);
    }

    // 3. Consume the in-app purchase so it can be re-purchased
    try {
      await callPlayApi(
        `purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`,
        "POST",
        {},
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/already consumed|already been consumed/i.test(msg)) {
        console.warn("Google Play consume error:", msg);
      }
    }

    // 4. Record purchase and grant permanent wallet credits (grantCredits is idempotent per reference)
    const recordTimestamp = new Date().toISOString();
    await adminSetDoc(`playPurchases/${purchaseId}`, {
      uid,
      productId,
      planId: mapping.planId,
      productType: "inapp",
      purchaseToken,
      verified: true,
      verifiedAt: recordTimestamp,
      state: "PURCHASED",
      creditsGranted: mapping.credits,
    });
    await adminSetDoc(`purchases/${purchaseId}`, {
      uid,
      planId: mapping.planId,
      kind: "package",
      credits: mapping.credits,
      provider: "google_play",
      reference: purchaseToken.slice(-16),
      status: "completed",
      createdAt: recordTimestamp,
      fulfilledAt: recordTimestamp,
    });
    const updatedBalance = await grantCredits({
      uid,
      credits: mapping.credits,
      feature: `google_play:${mapping.planId}`,
      type: "purchase",
      reference: purchaseId,
      note: `Google Play purchase (${productId})`,
    });
    return {
      ok: true,
      alreadyProcessed: false,
      productId,
      creditsGranted: mapping.credits,
      newBalance: updatedBalance.total,
      state: "PURCHASED",
    };
  }

  // Subscriptions: acknowledge, then sync state and grant credits for the current billing cycle
  try {
    await callPlayApi(
      `purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
      "POST",
      {},
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/already acknowledged/i.test(msg)) {
      console.warn("Google Play subscription acknowledge error:", msg);
    }
  }

  const sync = await syncPlaySubscription({ uid, productId, purchaseToken, basePlanId });
  if (!sync.entitled) {
    throw new Error(`Google Play subscription is not active (state: ${sync.state}).`);
  }
  return {
    ok: true,
    alreadyProcessed: sync.creditsGranted === 0,
    productId,
    creditsGranted: sync.creditsGranted,
    newBalance: sync.newBalance,
    state: sync.state,
  };
}

export type PlaySubscriptionV2 = {
  subscriptionState?: string;
  latestOrderId?: string;
  linkedPurchaseToken?: string;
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
  return (await callPlayApi(
    `purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
  )) as PlaySubscriptionV2;
}

export type PlaySubscriptionSyncResult = {
  state: string;
  entitled: boolean;
  orderId: string | null;
  expiryTime: string | null;
  creditsGranted: number;
  newBalance?: number;
};

/**
 * Reads the authoritative subscription state from Google Play, records it, updates the
 * user's entitlement, and grants the plan's credits once per paid billing cycle.
 *
 * Credits are keyed on the cycle's order ID (each renewal gets a new one, e.g. GPA.1234..0,
 * GPA.1234..1), so the app's verify call and renewal notifications can both run safely
 * without ever double-crediting a cycle.
 */
export async function syncPlaySubscription(input: {
  uid: string;
  productId: string;
  purchaseToken: string;
  basePlanId?: string;
}): Promise<PlaySubscriptionSyncResult> {
  const { uid, purchaseToken, basePlanId } = input;
  const verified = await getPlaySubscription(purchaseToken);

  const lineItem = verified.lineItems?.[0] || {};
  const productId = lineItem.productId || input.productId;
  const mapping = PLAY_PRODUCT_CATALOG[productId] || PLAY_PRODUCT_CATALOG[input.productId];
  if (!mapping || mapping.productType !== "subs") {
    throw new Error(`Google Play subscription product [${productId}] is not configured in the catalog.`);
  }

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
  const resolvedBasePlanId = basePlanId || lineItem.offerDetails?.basePlanId || null;
  const autoRenewEnabled = lineItem.autoRenewingPlan?.autoRenewEnabled === true;
  const purchaseId = await sha256Hex(purchaseToken);
  const nowIso = new Date().toISOString();

  await adminSetDoc(`playPurchases/${purchaseId}`, {
    uid,
    productId,
    planId: mapping.planId,
    basePlanId: resolvedBasePlanId,
    productType: "subs",
    purchaseToken,
    verified: true,
    verifiedAt: nowIso,
    expiryTime,
    state,
    latestOrderId: orderId,
    autoRenewEnabled,
    linkedPurchaseToken: verified.linkedPurchaseToken || null,
  });

  // Only let this token change the entitlement if it is the current one, or it grants access.
  // This stops an old, replaced token's expiry from switching off an upgraded plan.
  const currentEntitlement = await adminGetDoc(`entitlements/${uid}`).catch(() => null);
  const ownsEntitlement =
    !currentEntitlement?.providerReference ||
    String(currentEntitlement.providerReference) === purchaseToken ||
    currentEntitlement.source !== "play";
  if (entitled || ownsEntitlement) {
    await adminSetDoc(`entitlements/${uid}`, {
      uid,
      productId,
      planId: mapping.planId,
      basePlanId: resolvedBasePlanId,
      source: "play",
      state: entitled ? "active" : state.replace("SUBSCRIPTION_STATE_", "").toLowerCase() || "inactive",
      providerReference: purchaseToken,
      endDate: expiryTime,
      autoRenewEnabled,
      updatedAt: nowIso,
    });
  }

  let creditsGranted = 0;
  let newBalance: number | undefined;
  if (paidCycle && orderId && mapping.credits > 0) {
    const cycleId = await sha256Hex(`order:${orderId}`);
    const existingCycle = await adminGetDoc(`playPurchaseEvents/${cycleId}`).catch(() => null);
    const res = await grantCredits({
      uid,
      credits: mapping.credits,
      feature: `google_play_sub:${mapping.planId}`,
      type: "grant",
      reference: cycleId,
      note: `Google Play subscription cycle ${orderId} (${productId})`,
    });
    newBalance = res.total;
    if (existingCycle?.creditsGranted == null) {
      creditsGranted = mapping.credits;
      await adminSetDoc(`playPurchaseEvents/${cycleId}`, {
        uid,
        purchaseId,
        productId,
        planId: mapping.planId,
        orderId,
        state,
        expiryTime,
        creditsGranted: mapping.credits,
        grantedAt: nowIso,
      });
    }
  }

  return { state, entitled, orderId, expiryTime, creditsGranted, newBalance };
}
