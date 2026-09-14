/**
 * The single authoritative BQ Sqwad AI checkout path.
 *
 * Both the website (`payments.functions.ts`) and the native Android app
 * (`/api/native/checkout`) call these two functions, so there is exactly one
 * place that decides the price, creates the order and delivers the credits.
 *
 * Rules that must never be relaxed:
 *  - the price always comes from the live admin pricing record, never a client
 *  - the client never states what it paid; Paystack is queried server-side
 *  - credits are delivered only once, after a verified successful payment
 */

export type CheckoutKind = "package" | "subscription";

export type CheckoutStart = {
  checkoutUrl: string;
  reference: string;
  receiptNo: string;
  amount: number;
  currency: string;
  credits: number;
  planName: string;
};

function receiptNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BQ-${stamp}-${rand}`;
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

/**
 * Creates a pending order and returns the provider's hosted checkout URL.
 * No credits are granted here.
 */
export async function startCheckout(input: {
  uid: string;
  email?: string | null | undefined;
  kind: CheckoutKind;
  planId: string;
  promoCode?: string | undefined;
  origin: string;
  autoRenew?: boolean | undefined;
}): Promise<CheckoutStart> {
  const credits = await import("./credits.server");
  const paystack = await import("./paystack.server");

  if (!paystack.paystackConfigured()) {
    throw new Error("Card payments are not available right now. Please try again later.");
  }

  const origin = safeOrigin(input.origin);
  if (!origin) throw new Error("Invalid return address.");

  const pricing = await credits.getPricing();

  let planName = "";
  let baseCredits = 0;
  let price = 0;
  let period: string | undefined;

  if (input.kind === "subscription") {
    const plan = pricing.subscriptions.find((p) => p.id === input.planId && p.enabled);
    if (!plan) throw new Error("That plan is no longer available.");
    planName = `${plan.name} — ${plan.period}`;
    baseCredits = plan.credits;
    price = plan.price;
    period = plan.period;
  } else {
    const pack = pricing.packages.find((p) => p.id === input.planId && p.enabled);
    if (!pack) throw new Error("That credit package is no longer available.");
    planName = pack.name;
    baseCredits = pack.credits;
    price = pack.price;
  }

  // Promotions are a percentage discount only. Bonus credits do not exist.
  let promoCode: string | undefined;
  if (input.promoCode) {
    const promo = pricing.promotions.find(
      (p) => p.enabled && p.code.toUpperCase() === input.promoCode!.toUpperCase(),
    );
    if (!promo) throw new Error("That promo code is not valid.");
    if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
      throw new Error("That promo code has expired.");
    }
    promoCode = promo.code.toUpperCase();
    price = Math.max(0.5, Number((price * (1 - promo.discountPercent / 100)).toFixed(2)));
  }

  const reference = `BQ${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;
  const receiptNo = receiptNumber();

  // The published price is USD; Paystack is charged in the currency the account
  // actually settles in, using the server-side rate table.
  const settlement = paystack.settlementAmount(price, pricing.currency, null);

  await credits.recordPurchase(
    {
      uid: input.uid,
      email: input.email ?? "",
      kind: input.kind,
      planId: input.planId,
      planName,
      credits: baseCredits,
      amount: settlement.amount,
      currency: settlement.currency,
      status: "pending",
      provider: "paystack",
      ...(promoCode ? { promoCode } : {}),
      receiptNo,
      reference,
      ...(period ? { period: period as never } : {}),
      autoRenew: input.autoRenew === true,
    },
    reference,
  );

  const init = await paystack.initializeTransaction({
    email: input.email ?? `${input.uid}@bqsqwad.ai`,
    amount: settlement.amount,
    currency: settlement.currency,
    reference,
    callbackUrl: `${origin}/credits?reference=${reference}`,
    metadata: {
      uid: input.uid,
      planId: input.planId,
      kind: input.kind,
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
}

/**
 * Verifies a reference with Paystack and delivers the credits exactly once.
 * Safe to call repeatedly: an already fulfilled order simply reports completed.
 */
export async function confirmCheckout(input: { uid: string; reference: string }) {
  const credits = await import("./credits.server");
  const paystack = await import("./paystack.server");

  const purchase = await credits.getPurchase(input.reference);
  if (!purchase) throw new Error("We could not find that order.");
  if (purchase.uid !== input.uid) throw new Error("This order belongs to another account.");

  if (purchase.fulfilledAt) {
    return {
      status: "completed" as const,
      alreadyFulfilled: true,
      balance: await credits.getBalance(input.uid),
      purchase,
    };
  }

  const verified = await paystack.verifyTransaction(input.reference);
  if (verified.status === "abandoned" || verified.status === "ongoing" || verified.status === "pending") {
    return {
      status: "processing" as const,
      alreadyFulfilled: false,
      balance: await credits.getBalance(input.uid),
      purchase,
    };
  }
  if (verified.status !== "success") {
    await credits.setPurchaseStatus(input.reference, "failed");
    return {
      status: "failed" as const,
      alreadyFulfilled: false,
      balance: await credits.getBalance(input.uid),
      purchase,
    };
  }

  if (verified.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
    await credits.setPurchaseStatus(input.reference, "failed");
    throw new Error("The payment currency does not match this order. Please contact support.");
  }

  const paid = paystack.fromSubunits(verified.amount);
  if (paid + 0.01 < purchase.amount) {
    await credits.setPurchaseStatus(input.reference, "failed");
    throw new Error("The amount paid does not match this order. Please contact support.");
  }

  await credits.fulfilPurchase(input.reference, {
    note: `Paystack ${verified.channel ?? "card"} · ${purchase.receiptNo}`,
  });

  try {
    const { rewardFirstPayment } = await import("./referrals.server");
    await rewardFirstPayment(input.uid);
    const { recordSubscribedReferral } = await import("./referral-program.server");
    await recordSubscribedReferral({
      inviteeUid: input.uid,
      planId: purchase.planId,
      reference: input.reference,
    });
  } catch (error) {
    console.error("referral reward failed", error);
  }

  return {
    status: "completed" as const,
    alreadyFulfilled: false,
    balance: await credits.getBalance(input.uid),
    purchase: { ...purchase, status: "completed" as const },
  };
}
