import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

function safeOrigin(origin: string): string {
  try {
    const url = new URL(origin);
    const localDevelopment =
      (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
      (url.protocol === "http:" || url.protocol === "https:");
    const firstParty =
      url.protocol === "https:" &&
      (url.hostname === "bqsqwadai.com" || url.hostname === "www.bqsqwadai.com");
    if (!localDevelopment && !firstParty) return "";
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
  /** Subscription renewals and one-time credit add-ons use separate product kinds. */
  kind: z.enum(["subscription", "package"]),
  planId: z.string().trim().min(2).max(60),
  promoCode: z.string().trim().max(40).optional(),
  origin: z.string().trim().url().max(300),
  autoRenew: z.boolean().optional(),
});

/** Is card checkout available? Prices are always published in USD. */
export const getPaymentStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { paystackConfigured, baseCurrency } = await import("./paystack.server");
  const { callerCountry } = await import("./learning-guard.server");
  const country = await callerCountry();
  return {
    provider: "paystack",
    ready: paystackConfigured(),
    country,
    /** Display currency of every published price. */
    displayCurrency: "USD",
    /** Currency Paystack will actually settle the transaction in. */
    settlementCurrency: baseCurrency(),
  };
});

/**
 * Honest pre-payment summary for a credit-plan subscription, read from the live
 * provider configuration: the amount and currency actually charged, whether a
 * conversion is applied, and which methods are genuinely available.
 */
export const getCreditPaymentPreview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        planId: z.string().trim().min(2).max(60),
        promoCode: z.string().trim().max(40).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireUser(data.idToken);
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const pricing = await credits.getPricing();

    const plan = pricing.subscriptions.find((p) => p.id === data.planId && p.enabled);
    if (!plan) throw new Error("That plan is no longer available.");

    let price = plan.price;
    if (data.promoCode) {
      const promo = pricing.promotions.find(
        (p) => p.enabled && p.code.toUpperCase() === data.promoCode!.toUpperCase(),
      );
      if (!promo) throw new Error("That promo code is not valid.");
      if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
        throw new Error("That promo code has expired.");
      }
      price = Math.max(0.5, Number((price * (1 - promo.discountPercent / 100)).toFixed(2)));
    }

    const settlement = paystack.settlementAmount(price, pricing.currency, null);
    const allowList = paystack.enabledChannels();
    const cardEnabled = allowList.length === 0 || allowList.includes("card");
    const cards = cardEnabled
      ? settlement.currency === "NGN"
        ? ["Verve", "Visa", "Mastercard"]
        : ["Visa", "Mastercard"]
      : [];

    return {
      planName: `${plan.name} — ${plan.period}`,
      // Credit subscriptions are never yearly.
      cycle: "monthly" as "monthly" | "yearly",
      trial: false,
      noChargeNow: false,
      chargeAmount: settlement.amount,
      planAmount: settlement.amount,
      currency: settlement.currency,
      listedAmount: price,
      listedCurrency: pricing.currency,
      converted: settlement.currency !== pricing.currency,
      cards,
      otherMethods: allowList.filter((c) => c !== "card"),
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
      // Credit offers are available only to an account with an active paid
      // subscription whose included balance is exhausted. Enforce this on the
      // server so hiding the offers in the UI is not the only protection.
      const balance = await credits.getBalance(user.uid);
      if (
        !balance.subscriptionExpiresAt ||
        Date.parse(balance.subscriptionExpiresAt) <= Date.now() ||
        !balance.plan ||
        balance.plan === "free" ||
        balance.plan === "admin" ||
        balance.total > 0
      ) {
        throw new Error("Credit offers are available only while your paid plan is active and your available credits are exhausted. Subscribe to a plan to unlock offers.");
      }
      const pack = pricing.packages.find((p) => p.id === data.planId && p.enabled);
      if (!pack) throw new Error("That credit add-on is no longer available.");
      planName = pack.name;
      baseCredits = pack.credits;
      price = pack.price;
    } else {
      const plan = pricing.subscriptions.find((p) => p.id === data.planId && p.enabled);
      if (!plan) throw new Error("That plan is no longer available.");
      planName = `${plan.name} — ${plan.period}`;
      baseCredits = plan.credits;
      price = plan.price;
      period = plan.period;
    }

    // Promotions: percentage discount only. Bonus credits do not exist.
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
    }

    const reference = `BQ${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = receiptNumber();

    // The published price is USD. Paystack is charged in the currency its
    // account actually supports (PAYSTACK_CURRENCY, NGN by default) using the
    // server-side rate table — never a client-supplied currency or amount.
    const settlement = paystack.settlementAmount(price, pricing.currency, null);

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
      const { recordSubscribedReferral } = await import("./referral-program.server");
      await recordSubscribedReferral({
        inviteeUid: user.uid,
        planId: purchase.planId,
        reference: data.reference,
      });
    } catch (error) {
      console.error("referral reward failed");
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


/**
 * One-time $1.00 anti-abuse card verification for free-tier access.
 * Enforces that a verified card cannot be used across multiple accounts.
 */
export const startCardVerification = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { adminGetDoc, adminSetDoc } = await import("./firebase-admin.server");
    const paystack = await import("./paystack.server");

    const profile = await adminGetDoc(`users/${user.uid}`);
    if (profile?.cardVerified === true) {
      return {
        alreadyVerified: true,
        cardVerified: true,
        checkoutUrl: "",
        reference: "",
      };
    }

    const origin = safeOrigin(data.origin) || "https://bqsqwadai.com";
    const reference = `BQVERIFY_${user.uid}_${Date.now()}`;
    // Authoritative $1.00 USD converted to Paystack settlement currency
    const settlement = paystack.settlementAmount(1.00, "USD", null);

    await adminSetDoc(`cardVerifications/${reference}`, {
      uid: user.uid,
      email: user.email ?? "",
      amount: settlement.amount,
      currency: settlement.currency,
      usdAmount: 1.00,
      reference,
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/subscribe?verify_reference=${reference}`,
      metadata: {
        uid: user.uid,
        kind: "card_verification",
        verificationAmount: 1.00,
        antiAbuseNotice: "Anti-abuse one-time card verification for free-tier features",
      },
      channels: ["card"],
    });

    return {
      alreadyVerified: false,
      cardVerified: false,
      checkoutUrl: init.authorization_url,
      reference,
      amount: settlement.amount,
      currency: settlement.currency,
    };
  });

export const confirmCardVerification = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        reference: z.string().trim().min(6).max(120),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { adminGetDoc, adminSetDoc } = await import("./firebase-admin.server");
    const paystack = await import("./paystack.server");

    const existingVerification = await adminGetDoc(`cardVerifications/${data.reference}`);
    if (!existingVerification) {
      throw new Error("Verification record not found.");
    }
    if (existingVerification.uid !== user.uid) {
      throw new Error("This verification belongs to another account.");
    }

    if (existingVerification.status === "completed") {
      // The completion may have arrived through the webhook, which persists the
      // card/profile state. Re-activate the shared free entitlement idempotently.
      const { activateCompanionFreePlan } = await import("./billing.server");
      await activateCompanionFreePlan(user.uid, user.email ?? `${user.uid}@bqsqwad.ai`);
      return {
        status: "completed" as const,
        alreadyFulfilled: true,
        cardVerified: true,
      };
    }

    const verified = await paystack.verifyTransaction(data.reference);
    if (verified.status !== "success") {
      return {
        status: verified.status,
        cardVerified: false,
      };
    }

    const auth = verified.authorization;
    // Paystack returns a unique hash representation of the physical card in signature
    const signature = auth?.signature;
    const last4 = auth?.last4 || "";
    const cardType = auth?.card_type || "";
    const cardSignature =
      signature ||
      (last4 ? `card_${cardType.toLowerCase().replace(/[^a-z0-9]/g, "")}_${last4}` : `card_ref_${data.reference}`);

    // Anti-Abuse: Check if this card signature is already bound to another account
    const existingCard = await adminGetDoc(`verifiedPaymentCards/${cardSignature}`);
    if (existingCard && existingCard.uid !== user.uid) {
      await adminSetDoc(`cardVerifications/${data.reference}`, {
        ...existingVerification,
        status: "rejected_duplicate_card",
        cardSignature,
        duplicateOfUid: existingCard.uid,
        rejectedAt: new Date().toISOString(),
      });
      throw new Error(
        "This card has already been used to verify another account. To prevent abuse, each card can only be used to verify one account across the entire app and website.",
      );
    }

    const now = new Date().toISOString();
    const { savePaymentMethod } = await import("./billing.server");
    await Promise.all([
      adminSetDoc(`verifiedPaymentCards/${cardSignature}`, {
        uid: user.uid,
        cardSignature,
        last4,
        cardType,
        reference: data.reference,
        verifiedAt: now,
      }),
      adminSetDoc(`users/${user.uid}`, {
        cardVerified: true,
        cardVerifiedAt: now,
        verifiedCardSignature: cardSignature,
        verifiedCardLast4: last4,
        verifiedCardBrand: cardType,
        paystackAuthorizationCode: auth?.authorization_code || null,
        updatedAt: now,
      }),
      adminSetDoc(`cardVerifications/${data.reference}`, {
        ...existingVerification,
        status: "completed",
        cardSignature,
        last4,
        cardType,
        authorizationCode: auth?.authorization_code || null,
        verifiedAt: now,
      }),
      auth?.authorization_code
        ? savePaymentMethod(user.uid, {
            authorizationCode: auth.authorization_code,
            brand: cardType,
            last4,
            email: user.email ?? "",
          })
        : Promise.resolve(),
    ]);

    const { activateCompanionFreePlan } = await import("./billing.server");
    await activateCompanionFreePlan(user.uid, user.email ?? `${user.uid}@bqsqwad.ai`);
    return {
      status: "completed" as const,
      alreadyFulfilled: false,
      cardVerified: true,
      cardLast4: last4,
    };
  });

export const getCardVerificationStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const { adminGetDoc } = await import("./firebase-admin.server");
    const profile = await adminGetDoc(`users/${user.uid}`);
    return {
      cardVerified: profile?.cardVerified === true,
      cardVerifiedAt: profile?.cardVerifiedAt ? String(profile.cardVerifiedAt) : null,
      cardLast4: profile?.verifiedCardLast4 ? String(profile.verifiedCardLast4) : null,
      cardBrand: profile?.verifiedCardBrand ? String(profile.verifiedCardBrand) : null,
    };
  });
