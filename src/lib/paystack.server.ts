/**
 * Paystack integration — server only.
 *
 * The secret key never leaves the server: the browser only ever receives the
 * hosted checkout URL returned by `initializeTransaction`, and every credit
 * delivery is gated behind a real `verifyTransaction` call (or a signature
 * verified webhook).
 */

const API = "https://api.paystack.co";
const DEFAULT_PAYSTACK_CURRENCY = "NGN";

/** Default rates: how many units of the currency for 1 USD. */
const DEFAULT_RATES: Record<string, number> = {
  USD: 1,
  NGN: 1600,
  GBP: 0.79,
  EUR: 0.92,
  CAD: 1.37,
  AUD: 1.52,
  GHS: 15.5,
  ZAR: 18.5,
  KES: 130,
};

export class PaystackNotConfiguredError extends Error {
  constructor() {
    super(
      "Card payments are not switched on yet. The administrator needs to add the Paystack secret key.",
    );
    this.name = "PaystackNotConfiguredError";
  }
}

function secretKey(): string {
  const key = process.env["PAYSTACK_SECRET_KEY"];
  if (!key) throw new PaystackNotConfiguredError();
  return key;
}

export function paystackConfigured(): boolean {
  return Boolean(process.env["PAYSTACK_SECRET_KEY"]);
}

/**
 * Payment channels offered at checkout.
 *
 * Paystack automatically hides any channel that is not available for the
 * customer's country/currency or not enabled on the account, so the full list
 * is safe to send: cards (Visa / Mastercard / Verve), bank account, bank
 * transfer, USSD, QR, mobile money, EFT, Apple Pay and Google Pay.
 *
 * Override with the PAYSTACK_CHANNELS env var (comma separated) if the
 * administrator wants to restrict what buyers can use.
 */
export const ALL_CHANNELS = [
  "card",
  "bank",
  "bank_transfer",
  "ussd",
  "qr",
  "mobile_money",
  "eft",
  "apple_pay",
  "google_pay",
] as const;

/**
 * Returns an explicit channel list ONLY when the administrator sets
 * PAYSTACK_CHANNELS. Otherwise we send nothing and Paystack uses whatever
 * channels are actually enabled on the account — forcing a channel that is not
 * active is what produces "no active channels to process transactions".
 */
export function enabledChannels(): string[] {
  const raw = process.env["PAYSTACK_CHANNELS"];
  if (!raw) return [];
  const wanted = raw
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return wanted.filter((c) => (ALL_CHANNELS as readonly string[]).includes(c));
}

/** Paystack charges in the currency's smallest unit (kobo / cents). */
export function toSubunits(amount: number): number {
  return Math.round(amount * 100);
}

export function fromSubunits(subunits: number): number {
  return Math.round(subunits) / 100;
}

/**
 * Live FX table. Administrators can override any rate with an env var such as
 * PAYSTACK_RATE_NGN=1650 (units per 1 USD) without a code change.
 */
export function rateTable(): Record<string, number> {
  const table: Record<string, number> = { ...DEFAULT_RATES };
  for (const code of Object.keys(table)) {
    const override = Number(process.env[`PAYSTACK_RATE_${code}`]);
    if (Number.isFinite(override) && override > 0) table[code] = override;
  }
  // Backwards compatibility with the original single-rate setting.
  const legacy = Number(process.env["PAYSTACK_USD_TO_NGN_RATE"]);
  if (Number.isFinite(legacy) && legacy > 0) table["NGN"] = legacy;
  return table;
}

/** The merchant's guaranteed settlement currency (always accepted). */
export function baseCurrency(): string {
  return (process.env["PAYSTACK_CURRENCY"] || DEFAULT_PAYSTACK_CURRENCY).trim().toUpperCase();
}

/**
 * Currencies buyers may choose. Restrict with
 * PAYSTACK_CURRENCIES=NGN,USD,GBP if the account has fewer enabled.
 */
export function allowedCurrencies(): string[] {
  const raw = process.env["PAYSTACK_CURRENCIES"];
  const all = Object.keys(DEFAULT_RATES);
  const list = raw
    ? raw
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter((c) => all.includes(c))
    : all;
  const base = baseCurrency();
  return list.includes(base) ? list : [base, ...list];
}

/**
 * Converts a catalogue price into the currency the buyer will actually be
 * charged in. `preferred` is the buyer's chosen/detected currency; when it is
 * unavailable we fall back to the merchant's settlement currency so checkout
 * never fails with "currency not supported by merchant".
 */
export function settlementAmount(
  amount: number,
  sourceCurrency: string,
  preferred?: string | null,
): { amount: number; currency: string } {
  const rates = rateTable();
  const source = sourceCurrency.trim().toUpperCase();
  const wanted = (preferred || "").trim().toUpperCase();
  const target = wanted && allowedCurrencies().includes(wanted) ? wanted : baseCurrency();

  if (source === target) return { amount: round(amount, target), currency: target };
  const from = rates[source];
  const to = rates[target];
  if (!from || !to) {
    throw new Error(`Payments cannot convert ${source} to ${target}. Please contact support.`);
  }
  return { amount: round((amount / from) * to, target), currency: target };
}

function round(amount: number, currency: string): number {
  if (currency === "NGN" || currency === "KES") return Math.round(amount);
  return Math.round(amount * 100) / 100;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await response.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: T;
  } | null;
  if (!response.ok || !payload?.status) {
    throw new Error(payload?.message || `Paystack request failed (${response.status})`);
  }
  return payload.data as T;
}

export type InitializeResult = {
  authorization_url: string;
  access_code: string;
  reference: string;
};

export async function initializeTransaction(input: {
  email: string;
  amount: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
  /** Explicit channel chosen by the buyer in the UI. */
  channels?: string[];
  /**
   * Existing Paystack Plan Code (PLN_...). When present Paystack creates a
   * real recurring subscription and takes the amount from the plan itself, so
   * the charge can never disagree with the plan.
   */
  plan?: string;
}): Promise<InitializeResult> {
  const configured = enabledChannels();
  // Never force a channel merely because it was selected in the UI. A channel
  // is forwarded only when the merchant explicitly allow-lists it; otherwise
  // Paystack displays the methods active for this account and currency.
  const channels = input.channels?.length
    ? input.channels.filter((channel) => configured.includes(channel))
    : configured;
  return call<InitializeResult>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: toSubunits(input.amount),
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
      ...(input.plan ? { plan: input.plan } : {}),
      ...(channels.length ? { channels } : {}),
    }),
  });
}

/* -------------------------------------------------------------------------- */
/* Recurring subscriptions                                                    */
/* -------------------------------------------------------------------------- */

export type PaystackSubscription = {
  subscription_code: string;
  email_token?: string;
  status?: string;
  amount?: number;
  next_payment_date?: string | null;
  createdAt?: string;
  plan?: { plan_code?: string; interval?: string; name?: string };
  customer?: { email?: string; customer_code?: string };
  authorization?: { authorization_code?: string };
};

export async function fetchSubscription(code: string): Promise<PaystackSubscription> {
  return call<PaystackSubscription>(`/subscription/${encodeURIComponent(code)}`);
}

/**
 * Stops future charges on a subscription. Paystack requires the email token
 * that was issued when the subscription was created.
 */
export async function disableSubscription(code: string, emailToken: string): Promise<void> {
  await call<unknown>("/subscription/disable", {
    method: "POST",
    body: JSON.stringify({ code, token: emailToken }),
  });
}

export type VerifyResult = {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at?: string;
  channel?: string;
  customer?: { email?: string };
  metadata?: Record<string, unknown> | string;
  authorization?: { authorization_code?: string; card_type?: string; last4?: string; signature?: string };
};

export async function verifyTransaction(reference: string): Promise<VerifyResult> {
  return call<VerifyResult>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

/**
 * Refunds a transaction. Used to give back the tiny card-authorisation charge
 * that Paystack requires to tokenise a card, so a free trial really is free.
 */
export async function refundTransaction(input: {
  reference: string;
  amount?: number;
  currency?: string;
  reason?: string;
}): Promise<{ status?: string }> {
  return call<{ status?: string }>("/refund", {
    method: "POST",
    body: JSON.stringify({
      transaction: input.reference,
      ...(input.amount ? { amount: toSubunits(input.amount) } : {}),
      ...(input.currency ? { currency: input.currency } : {}),
      merchant_note: input.reason ?? "Free trial card verification — no charge",
    }),
  });
}

/**
 * Charges a previously saved (reusable) card authorization. Used by the
 * automatic-renewal engine so trials convert without asking the user again.
 */
export async function chargeAuthorization(input: {
  email: string;
  amount: number;
  currency: string;
  authorizationCode: string;
  reference: string;
  metadata?: Record<string, unknown>;
}): Promise<VerifyResult> {
  return call<VerifyResult>("/transaction/charge_authorization", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: toSubunits(input.amount),
      currency: input.currency,
      authorization_code: input.authorizationCode,
      reference: input.reference,
      metadata: input.metadata ?? {},
    }),
  });
}

/** Timing-safe HMAC-SHA512 verification of a Paystack webhook body. */
export async function verifyWebhookSignature(rawBody: string, signature: string | null) {
  if (!signature) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey()),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return diff === 0;
}
