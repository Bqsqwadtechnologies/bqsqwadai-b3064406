import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

/** Falls back to the currency that suits the caller's country. */
async function detectCurrency(): Promise<string | null> {
  try {
    const { callerCountry } = await import("./learning-guard.server");
    const { currencyForCountry } = await import("./currency");
    return currencyForCountry(await callerCountry());
  } catch {
    return null;
  }
}

function safeOrigin(origin: string): string {
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("bad protocol");
    return url.origin;
  } catch {
    return "";
  }
}

function receiptNumber() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BQ-${stamp}-${rand}`;
}

const checkoutInput = z.object({
  idToken: z.string().min(20),
  kind: z.enum(["package", "subscription"]),
  planId: z.string().trim().min(2).max(60),
  promoCode: z.string().trim().max(40).optional(),
  origin: z.string().trim().url().max(300),
  autoRenew: z.boolean().optional(),
  /** Buyer's chosen display/checkout currency. */
  currency: z.string().trim().length(3).optional(),
  channel: z
    .enum([
      "card",
      "bank",
      "bank_transfer",
      "ussd",
      "qr",
      "mobile_money",
      "eft",
      "apple_pay",
      "google_pay",
    ])
    .optional(),
});

/** Is card checkout available, and in which currencies? */
export const getPaymentStatus = createServerFn({ method: "GET" }).handler(async () => {
  const {
    paystackConfigured,
    enabledChannels,
    ALL_CHANNELS,
    allowedCurrencies,
    baseCurrency,
    rateTable,
  } = await import("./paystack.server");
  const { callerCountry } = await import("./learning-guard.server");
  const { currencyForCountry } = await import("./currency");
  const configured = enabledChannels();
  const country = await callerCountry();
  const allowed = allowedCurrencies();
  const detected = currencyForCountry(country);
  return {
    provider: "paystack",
    ready: paystackConfigured(),
    // Display only. When no override is set, Paystack decides at checkout.
    channels: configured.length ? configured : [...ALL_CHANNELS],
    country,
    currencies: allowed,
    baseCurrency: baseCurrency(),
    detectedCurrency: allowed.includes(detected) ? detected : baseCurrency(),
    rates: rateTable(),
  };
});

/**
 * Creates a pending order and returns the Paystack hosted checkout URL.
 * No credits are added here — delivery only happens after verification.
 */
export const startPaystackCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => checkoutInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const pricing = await credits.getPricing();

    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    let planName = "";
    let baseCredits = 0;
    let price = 0;
    let period: string | undefined;

    if (data.kind === "package") {
      const pack = pricing.packages.find((p) => p.id === data.planId && p.enabled);
      if (!pack) throw new Error("That credit pack is no longer available.");
      planName = pack.name;
      baseCredits = pack.credits + pack.bonus;
      price = pack.price;
    } else {
      const plan = pricing.subscriptions.find((p) => p.id === data.planId && p.enabled);
      if (!plan) throw new Error("That plan is no longer available.");
      planName = `${plan.name} — ${plan.period}`;
      baseCredits = plan.credits;
      price = plan.price;
      period = plan.period;
    }

    // Promotions: percentage discount and/or bonus credits.
    let promoCode: string | undefined;
    if (data.promoCode) {
      const promo = pricing.promotions.find(
        (p) => p.enabled && p.code.toUpperCase() === data.promoCode!.toUpperCase(),
      );
      if (!promo) throw new Error("That promo code is not valid.");
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
        throw new Error("That promo code has expired.");
      }
      promoCode = promo.code.toUpperCase();
      price = Math.max(0.5, Number((price * (1 - promo.discountPercent / 100)).toFixed(2)));
      baseCredits += promo.bonusCredits;
    }

    const reference = `BQ${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = receiptNumber();

    const preferred = data.currency ?? (await detectCurrency());
    const settlement = paystack.settlementAmount(price, pricing.currency, preferred);

    await credits.recordPurchase(
      {
        uid: user.uid,
        email: user.email ?? "",
        kind: data.kind,
        planId: data.planId,
        planName,
        credits: baseCredits,
        amount: settlement.amount,
        currency: settlement.currency,
        status: "pending",
        provider: "paystack",
        promoCode,
        receiptNo,
        reference,
        ...(period ? { period: period as never } : {}),
        autoRenew: data.autoRenew === true,
      },
      reference,
    );

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/credits?reference=${reference}`,
      ...(data.channel ? { channels: [data.channel] } : {}),
      metadata: {
        uid: user.uid,
        planId: data.planId,
        kind: data.kind,
        credits: baseCredits,
        receiptNo,
      },
    });

    return {
      checkoutUrl: init.authorization_url,
      reference,
      receiptNo,
      amount: settlement.amount,
      currency: settlement.currency,
      credits: baseCredits,
      planName,
    };
  });

/**
 * Verifies a Paystack reference against Paystack's API and delivers credits
 * exactly once. Safe to call repeatedly (e.g. on page refresh).
 */
export const confirmPaystackPayment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), reference: z.string().trim().min(6).max(120) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");

    const purchase = await credits.getPurchase(data.reference);
    if (!purchase) throw new Error("We could not find that order.");
    if (purchase.uid !== user.uid) throw new Error("This order belongs to another account.");

    if (purchase.fulfilledAt) {
      return {
        status: "completed" as const,
        alreadyFulfilled: true,
        balance: await credits.getBalance(user.uid),
        purchase,
      };
    }

    const verified = await paystack.verifyTransaction(data.reference);
    if (verified.status !== "success") {
      await credits.setPurchaseStatus(data.reference, "failed");
      return {
        status: "failed" as const,
        alreadyFulfilled: false,
        balance: await credits.getBalance(user.uid),
        purchase,
      };
    }

    if (verified.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
      await credits.setPurchaseStatus(data.reference, "failed");
      throw new Error("The payment currency does not match this order. Please contact support.");
    }

    // Guard against tampering: the amount actually paid must match the order.
    const paid = paystack.fromSubunits(verified.amount);
    if (paid + 0.01 < purchase.amount) {
      await credits.setPurchaseStatus(data.reference, "failed");
      throw new Error("The amount paid does not match this order. Please contact support.");
    }

    await credits.fulfilPurchase(data.reference, {
      note: `Paystack ${verified.channel ?? "card"} · ${purchase.receiptNo}`,
    });

    try {
      const { rewardFirstPayment } = await import("./referrals.server");
      await rewardFirstPayment(user.uid);
    } catch (error) {
      console.error("referral reward failed", error);
    }

    return {
      status: "completed" as const,
      alreadyFulfilled: false,
      balance: await credits.getBalance(user.uid),
      purchase: { ...purchase, status: "completed" as const },
    };
  });

/** Receipts / invoices for the signed-in user. */
export const listMyReceipts = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { listPurchases } = await import("./credits.server");
    return { receipts: await listPurchases(user.uid, 100) };
  });

/** Turn automatic renewal on/off for the user's current subscription. */
export const setAutoRenew = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const admin = await import("./firebase-admin.server");
    await admin.adminSetDoc(`users/${user.uid}`, {
      autoRenew: data.enabled,
      updatedAt: new Date(),
    });
    return { ok: true, autoRenew: data.enabled };
  });
