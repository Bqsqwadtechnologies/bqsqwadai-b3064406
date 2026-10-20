/**
 * Business Plan engine — server only.
 *
 * Firestore collections
 *  - businessSubscriptions/{uid}   entitlement record (status, tier, cycle, expiry)
 *  - businessAssistants/{id}       AI assistants owned by a business account
 *  - businessAudit/{id}            unauthorized access attempts + admin actions
 *  - businessLeads/{id}            "Contact sales" enterprise leads
 *  - config/businessPricing        admin-editable tiers and add-ons
 *
 * Nothing in here is reachable from the browser: every entry point runs behind
 * `verifyIdToken` in `business.functions.ts`, and entitlement is recomputed from
 * this collection on every single request (never trusted from the client).
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  activeAddonMonthly,
  addonById,
  BUSINESS_TIERS_VERSION,
  CYCLE_DAYS,
  DEFAULT_BUSINESS_PRICING,
  trialDaysFor,
  type ActiveAddonRef,
  type BillingCycle,
  type BusinessPricingConfig,
} from "@/lib/business-catalog";
import {
  clampEnterpriseConfig,
  type EnterpriseConfig,
} from "@/lib/enterprise-plan";

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

/* -------------------------------------------------------------------------- */
/* Encryption at rest (AES-256-GCM)                                            */
/* -------------------------------------------------------------------------- */

let cachedKey: CryptoKey | null = null;

async function contentKey(): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const secret =
    process.env["BUSINESS_CONTENT_KEY"] ?? process.env["FIREBASE_SERVICE_ACCOUNT_JSON"];
  if (!secret) throw new Error("BUSINESS_CONTENT_KEY is not configured");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  cachedKey = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  return cachedKey;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** Returns `v1.<iv>.<ciphertext>` — safe to store in Firestore. */
export async function encryptText(plain: string): Promise<string> {
  const key = await contentKey();
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plain),
  );
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptText(payload: string): Promise<string> {
  if (!payload.startsWith("v1.")) return payload; // legacy / plaintext fallback
  const [, ivPart, dataPart] = payload.split(".");
  if (!ivPart || !dataPart) return "";
  const key = await contentKey();
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(ivPart) },
    key,
    fromBase64(dataPart),
  );
  return new TextDecoder().decode(plain);
}

/* -------------------------------------------------------------------------- */
/* Pricing configuration                                                       */
/* -------------------------------------------------------------------------- */

let pricingCache: { value: BusinessPricingConfig; at: number } | null = null;
const PRICING_TTL = 30_000;

export async function getBusinessPricing(force = false): Promise<BusinessPricingConfig> {
  if (!force && pricingCache && Date.now() - pricingCache.at < PRICING_TTL) {
    return pricingCache.value;
  }
  let value = DEFAULT_BUSINESS_PRICING;
  try {
    const doc = await adminGetDoc("config/businessPricing");
    if (doc?.json && typeof doc.json === "string") {
      const parsed = JSON.parse(doc.json) as Partial<BusinessPricingConfig>;
      value = { ...DEFAULT_BUSINESS_PRICING, ...parsed };
      // A stored tier list from an older catalogue version would hide newly
      // shipped plans, so fall back to the shipped tiers until an admin edits
      // and re-saves them under the current version.
      if ((parsed.tiersVersion ?? 0) !== BUSINESS_TIERS_VERSION) {
        value = {
          ...value,
          tiers: DEFAULT_BUSINESS_PRICING.tiers,
          tiersVersion: BUSINESS_TIERS_VERSION,
        };
      }
    }
  } catch (error) {
    console.error("getBusinessPricing failed, using defaults", error);
  }
  pricingCache = { value, at: Date.now() };
  return value;
}

export async function saveBusinessPricing(
  next: BusinessPricingConfig,
): Promise<BusinessPricingConfig> {
  const value: BusinessPricingConfig = {
    ...next,
    tiersVersion: BUSINESS_TIERS_VERSION,
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc("config/businessPricing", {
    json: JSON.stringify(value),
    updatedAt: new Date(),
  });
  pricingCache = { value, at: Date.now() };
  return value;
}

/* -------------------------------------------------------------------------- */
/* Entitlements                                                                */
/* -------------------------------------------------------------------------- */

export type BusinessStatus = "none" | "trialing" | "active" | "expired" | "cancelled" | "suspended";

export type BusinessSubscription = {
  uid: string;
  email: string;
  status: BusinessStatus;
  tierId: string;
  tierName: string;
  cycle: BillingCycle;
  startedAt: string;
  /** ISO date the entitlement lapses. */
  expiresAt: string;
  autoRenew: boolean;
  trialUsed: boolean;
  suspended: boolean;
  amount: number;
  currency: string;
  companyName?: string;
  lastReference?: string;
  updatedAt?: string;
};

export type BusinessAccess = {
  active: boolean;
  status: BusinessStatus;
  tierId: string | null;
  tierName: string | null;
  cycle: BillingCycle | null;
  expiresAt: string | null;
  daysLeft: number;
  autoRenew: boolean;
  trialUsed: boolean;
  suspended: boolean;
  companyName: string | null;
  /** Active advanced-feature add-ons (id + quantity for per-unit add-ons). */
  addons: ActiveAddonRef[];
  /** Monthly cost of those add-ons, in the pricing currency. */
  addonMonthly: number;
  /** The buyer's custom Enterprise configuration, when on the Enterprise tier. */
  enterpriseConfig: EnterpriseConfig | null;
};

const NO_ACCESS: BusinessAccess = {
  active: false,
  status: "none",
  tierId: null,
  tierName: null,
  cycle: null,
  expiresAt: null,
  daysLeft: 0,
  autoRenew: false,
  trialUsed: false,
  suspended: false,
  companyName: null,
  addons: [],
  addonMonthly: 0,
  enterpriseConfig: null,
};

function mapSubscription(uid: string, doc: Record<string, unknown>): BusinessSubscription {
  return {
    uid,
    email: String(doc.email ?? ""),
    status: (String(doc.status ?? "none") as BusinessStatus) ?? "none",
    tierId: String(doc.tierId ?? ""),
    tierName: String(doc.tierName ?? ""),
    cycle: (String(doc.cycle ?? "monthly") as BillingCycle) ?? "monthly",
    startedAt: String(doc.startedAt ?? ""),
    expiresAt: String(doc.expiresAt ?? ""),
    autoRenew: doc.autoRenew === true,
    trialUsed: doc.trialUsed === true,
    suspended: doc.suspended === true,
    amount: Number(doc.amount) || 0,
    currency: String(doc.currency ?? "USD"),
    companyName: doc.companyName ? String(doc.companyName) : undefined,
    lastReference: doc.lastReference ? String(doc.lastReference) : undefined,
    updatedAt: doc.updatedAt ? String(doc.updatedAt) : undefined,
  };
}

export async function getSubscription(uid: string): Promise<BusinessSubscription | null> {
  const doc = await adminGetDoc(`businessSubscriptions/${uid}`);
  if (!doc) return null;
  return mapSubscription(uid, doc);
}

/**
 * Recomputes entitlement from the database on every call. Expiry and
 * cancellation revoke access automatically — and the lapse is persisted so the
 * admin dashboard and analytics agree with what the user sees.
 */
export async function getAccess(uid: string): Promise<BusinessAccess> {
  const sub = await getSubscription(uid);
  if (!sub) return NO_ACCESS;
  const addons = await listActiveAddons(uid);

  const expiresAt = sub.expiresAt ? new Date(sub.expiresAt).getTime() : 0;
  const now = Date.now();
  const lapsed = !expiresAt || expiresAt <= now;
  const entitled =
    !sub.suspended && (sub.status === "active" || sub.status === "trialing") && !lapsed;

  if (lapsed && (sub.status === "active" || sub.status === "trialing")) {
    await adminSetDoc(`businessSubscriptions/${uid}`, {
      status: "expired",
      updatedAt: new Date().toISOString(),
    });
    sub.status = "expired";
  }

  return {
    active: entitled,
    status: sub.suspended ? "suspended" : sub.status,
    tierId: sub.tierId || null,
    tierName: sub.tierName || null,
    cycle: sub.cycle,
    expiresAt: sub.expiresAt || null,
    daysLeft: entitled ? Math.max(0, Math.ceil((expiresAt - now) / 86_400_000)) : 0,
    autoRenew: sub.autoRenew,
    trialUsed: sub.trialUsed,
    suspended: sub.suspended,
    companyName: sub.companyName ?? null,
    addons: entitled ? addons.map((a) => ({ id: a.id, quantity: a.quantity })) : [],
    addonMonthly: entitled ? activeAddonMonthly(addons) : 0,
    enterpriseConfig:
      entitled && sub.tierId === "business_enterprise" ? await getEnterpriseConfig(uid) : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Business Enterprise (Custom) — persisted configuration                     */
/* -------------------------------------------------------------------------- */

/**
 * Persists the buyer's chosen Enterprise configuration so entitlements
 * (assistant/team/message/storage limits and feature toggles) derive from it
 * once the subscription is active. The price itself is always recomputed
 * server-side from `enterprise-plan.ts` — this document never stores a price.
 */
export async function saveEnterpriseConfig(uid: string, config: EnterpriseConfig): Promise<void> {
  const clamped = clampEnterpriseConfig(config);
  await adminSetDoc(`businessEnterpriseConfigs/${uid}`, {
    json: JSON.stringify(clamped),
    updatedAt: new Date().toISOString(),
  });
}

export async function getEnterpriseConfig(uid: string): Promise<EnterpriseConfig | null> {
  const doc = await adminGetDoc(`businessEnterpriseConfigs/${uid}`);
  if (!doc?.json || typeof doc.json !== "string") return null;
  try {
    return clampEnterpriseConfig(JSON.parse(doc.json));
  } catch {
    return null;
  }
}

export class BusinessAccessDeniedError extends Error {
  constructor(message = "Subscribe to Business Plan to unlock this content.") {
    super(message);
    this.name = "BusinessAccessDeniedError";
  }
}

/**
 * The single gate every protected Business read goes through. Denials are
 * audited with user, route, timestamp and IP.
 */
export async function requireBusinessAccess(
  user: { uid: string; email: string | null; isAdmin?: boolean },
  route: string,
  ip?: string | null,
): Promise<BusinessAccess> {
  const access = await getAccess(user.uid);
  if (access.active) return access;
  if (user.isAdmin) {
    const { adminBypass } = await import("@/lib/admin-plan-switch.server");
    if (await adminBypass(user).catch(() => false)) return { ...access, active: true, status: access.status };
  }
  await logAudit({
    uid: user.uid,
    email: user.email,
    route,
    ip: ip ?? null,
    kind: "denied",
    detail: `status=${access.status}`,
  });
  throw new BusinessAccessDeniedError();
}

export async function activateSubscription(input: {
  uid: string;
  email: string;
  tierId: string;
  tierName: string;
  cycle: BillingCycle;
  amount: number;
  currency: string;
  reference?: string;
  trial?: boolean;
  companyName?: string;
  autoRenew?: boolean;
  days?: number;
}): Promise<BusinessSubscription> {
  const existing = await getSubscription(input.uid);
  const now = Date.now();
  const currentEnd = existing?.expiresAt ? new Date(existing.expiresAt).getTime() : 0;
  // Renewals extend from the current expiry; lapsed accounts restart from today.
  const base = !input.trial && currentEnd > now ? currentEnd : now;
  const days =
    input.days ??
    (input.trial ? trialDaysFor(await getBusinessPricing(), input.cycle) : CYCLE_DAYS[input.cycle]);
  const expiresAt = new Date(base + days * 86_400_000).toISOString();

  const record: Record<string, unknown> = {
    uid: input.uid,
    email: input.email,
    status: input.trial ? "trialing" : "active",
    tierId: input.tierId,
    tierName: input.tierName,
    cycle: input.cycle,
    startedAt: existing?.startedAt || new Date(now).toISOString(),
    expiresAt,
    autoRenew: input.autoRenew ?? true,
    trialUsed: existing?.trialUsed === true || input.trial === true,
    suspended: false,
    amount: input.amount,
    currency: input.currency,
    updatedAt: new Date(now).toISOString(),
  };
  if (input.companyName) record.companyName = input.companyName;
  if (input.reference) record.lastReference = input.reference;

  await adminSetDoc(`businessSubscriptions/${input.uid}`, record);
  await logAudit({
    uid: input.uid,
    email: input.email,
    route: "/business",
    ip: null,
    kind: input.trial ? "trial_started" : "activated",
    detail: `${input.tierId} ${input.cycle} until ${expiresAt}`,
  });
  return mapSubscription(input.uid, record);
}

export async function setAutoRenew(uid: string, enabled: boolean): Promise<void> {
  await adminSetDoc(`businessSubscriptions/${uid}`, {
    autoRenew: enabled,
    updatedAt: new Date().toISOString(),
  });
}

/** Cancels renewal. Access remains until the paid period ends, then lapses. */
export async function cancelSubscription(uid: string, immediate = false): Promise<void> {
  const patch: Record<string, unknown> = {
    autoRenew: false,
    updatedAt: new Date().toISOString(),
  };
  if (immediate) {
    patch.status = "cancelled";
    patch.expiresAt = new Date().toISOString();
  }
  await adminSetDoc(`businessSubscriptions/${uid}`, patch);
}

export async function setSuspended(uid: string, suspended: boolean): Promise<void> {
  await adminSetDoc(`businessSubscriptions/${uid}`, {
    suspended,
    updatedAt: new Date().toISOString(),
  });
}

export async function listSubscriptions(limit = 500): Promise<BusinessSubscription[]> {
  const rows = await adminQuery({ from: [{ collectionId: "businessSubscriptions" }], limit });
  return rows
    .map((r) => mapSubscription(String(r.id ?? ""), r))
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

/* -------------------------------------------------------------------------- */
/* Advanced feature add-ons                                                    */
/* -------------------------------------------------------------------------- */

export type AddonSubscription = {
  id: string;
  quantity: number;
  /** USD/month charged for this add-on line, at purchase time. */
  price: number;
  cycle: BillingCycle;
  startedAt: string;
  expiresAt: string;
  lastReference?: string;
};

function mapAddon(row: unknown): AddonSubscription | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = String(r.id ?? "");
  if (!addonById(id)) return null;
  return {
    id,
    quantity: Math.max(1, Number(r.quantity) || 1),
    price: Number(r.price) || 0,
    cycle: (String(r.cycle ?? "monthly") as BillingCycle) ?? "monthly",
    startedAt: String(r.startedAt ?? ""),
    expiresAt: String(r.expiresAt ?? ""),
    ...(r.lastReference ? { lastReference: String(r.lastReference) } : {}),
  };
}

/** All add-ons for an account, expired ones included (admin/billing views). */
export async function listAddons(uid: string): Promise<AddonSubscription[]> {
  const doc = await adminGetDoc(`businessAddons/${uid}`);
  if (!doc?.json || typeof doc.json !== "string") return [];
  try {
    const parsed = JSON.parse(doc.json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(mapAddon).filter((a): a is AddonSubscription => a !== null);
  } catch {
    return [];
  }
}

/** Only add-ons still inside their paid period — expiry revokes automatically. */
export async function listActiveAddons(uid: string): Promise<AddonSubscription[]> {
  const now = Date.now();
  return (await listAddons(uid)).filter((a) => new Date(a.expiresAt || 0).getTime() > now);
}

async function writeAddons(uid: string, items: AddonSubscription[]): Promise<void> {
  await adminSetDoc(`businessAddons/${uid}`, {
    json: JSON.stringify(items),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Activates (or renews / tops up) a paid add-on. Renewals extend from the
 * current expiry so a customer never loses days they paid for.
 */
export async function activateAddon(input: {
  uid: string;
  email?: string;
  addonId: string;
  quantity?: number;
  cycle?: BillingCycle;
  reference?: string;
  days?: number;
}): Promise<AddonSubscription[]> {
  const addon = addonById(input.addonId);
  if (!addon) throw new Error("Unknown add-on.");
  const cycle = input.cycle ?? "monthly";
  const quantity = addon.perUnit ? Math.max(1, Math.min(20, input.quantity ?? 1)) : 1;
  const days = input.days ?? CYCLE_DAYS[cycle];

  const items = await listAddons(input.uid);
  const now = Date.now();
  const existing = items.find((a) => a.id === addon.id);
  const base =
    existing && new Date(existing.expiresAt || 0).getTime() > now
      ? new Date(existing.expiresAt).getTime()
      : now;
  const expiresAt = new Date(base + days * 86_400_000).toISOString();

  const next: AddonSubscription = {
    id: addon.id,
    // Per-unit add-ons accumulate units; flat add-ons stay at one line.
    quantity: addon.perUnit
      ? Math.min(
          20,
          (existing && new Date(existing.expiresAt || 0).getTime() > now ? existing.quantity : 0) +
            quantity,
        )
      : 1,
    price: addon.price,
    cycle,
    startedAt: existing?.startedAt || new Date(now).toISOString(),
    expiresAt,
    ...(input.reference ? { lastReference: input.reference } : {}),
  };

  const merged = [...items.filter((a) => a.id !== addon.id), next];
  await writeAddons(input.uid, merged);
  await logAudit({
    uid: input.uid,
    email: input.email ?? null,
    route: "/business/addons",
    ip: null,
    kind: "addon_activated",
    detail: `${addon.id} x${next.quantity} until ${expiresAt}`,
  });
  return merged;
}

/** Ends an add-on immediately (feature locks on the next request). */
export async function cancelAddon(uid: string, addonId: string): Promise<AddonSubscription[]> {
  const items = (await listAddons(uid)).filter((a) => a.id !== addonId);
  await writeAddons(uid, items);
  await logAudit({
    uid,
    email: null,
    route: "/business/addons",
    ip: null,
    kind: "addon_cancelled",
    detail: addonId,
  });
  return items;
}

/* -------------------------------------------------------------------------- */
/* Audit log                                                                   */
/* -------------------------------------------------------------------------- */

export type BusinessAuditEntry = {
  id: string;
  uid: string;
  email: string | null;
  route: string;
  ip: string | null;
  kind: string;
  detail?: string;
  createdAt: string;
};

export async function logAudit(entry: Omit<BusinessAuditEntry, "id" | "createdAt">): Promise<void> {
  const id = newId();
  try {
    await adminSetDoc(`businessAudit/${id}`, {
      ...entry,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("business audit write failed", error);
  }
}

export async function listAudit(limit = 200): Promise<BusinessAuditEntry[]> {
  const rows = await adminQuery({ from: [{ collectionId: "businessAudit" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      uid: String(r.uid ?? ""),
      email: r.email ? String(r.email) : null,
      route: String(r.route ?? ""),
      ip: r.ip ? String(r.ip) : null,
      kind: String(r.kind ?? ""),
      detail: r.detail ? String(r.detail) : undefined,
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* -------------------------------------------------------------------------- */
/* Tier ranking                                                                */
/* -------------------------------------------------------------------------- */

const TIER_RANK: Record<string, number> = {
  business_starter: 1,
  business_basic: 2,
  business_standard: 3,
  business_professional: 4,
  business_premium: 5,
  business_super_premium: 6,
  business_enterprise: 7,
};

export function tierRank(tierId: string | null | undefined): number {
  return TIER_RANK[tierId ?? ""] ?? 0;
}

/* -------------------------------------------------------------------------- */
/* Enterprise leads                                                            */
/* -------------------------------------------------------------------------- */

export type BusinessLead = {
  id: string;
  name: string;
  email: string;
  company: string;
  phone?: string;
  teamSize?: string;
  message: string;
  uid?: string;
  status: "new" | "contacted" | "won" | "lost";
  createdAt: string;
};

export async function createLead(
  input: Omit<BusinessLead, "id" | "createdAt" | "status">,
): Promise<string> {
  const id = newId();
  await adminSetDoc(`businessLeads/${id}`, {
    ...input,
    status: "new",
    createdAt: new Date().toISOString(),
  });
  return id;
}

export async function listLeads(limit = 200): Promise<BusinessLead[]> {
  const rows = await adminQuery({ from: [{ collectionId: "businessLeads" }], limit });
  return rows
    .map((r) => ({
      id: String(r.id ?? ""),
      name: String(r.name ?? ""),
      email: String(r.email ?? ""),
      company: String(r.company ?? ""),
      phone: r.phone ? String(r.phone) : undefined,
      teamSize: r.teamSize ? String(r.teamSize) : undefined,
      message: String(r.message ?? ""),
      uid: r.uid ? String(r.uid) : undefined,
      status: (String(r.status ?? "new") as BusinessLead["status"]) ?? "new",
      createdAt: String(r.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setLeadStatus(id: string, status: BusinessLead["status"]): Promise<void> {
  await adminSetDoc(`businessLeads/${id}`, { status, updatedAt: new Date().toISOString() });
}
