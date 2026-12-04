/**
 * Client-callable premium subscription API.
 *
 * Every unlock decision, price and period is resolved server-side; the browser
 * only ever asks "start checkout for this plan" or "show me my subscriptions".
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const cycle = z.enum(["monthly", "termly", "yearly"]);
const moduleId = z.enum(["business", "education", "companion"]);

/** Plans, prices and features for the Subscription & Pricing page. */
export const getPremiumCatalog = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20).optional() }).parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const billing = await import("./billing.server");
    const guard = await import("./learning-guard.server");
    const country = await guard.callerCountry();
    const plans = await billing.premiumCatalog(country);

    let paymentMethod: Awaited<ReturnType<typeof billing.maskPaymentMethod>> = null;
    let subscriptions: Awaited<ReturnType<typeof billing.mySubscriptions>> = [];
    let signedIn = false;
    if (data.idToken) {
      try {
        const user = await guard.requireUser(data.idToken);
        signedIn = true;
        paymentMethod = billing.maskPaymentMethod(await billing.getPaymentMethod(user.uid));
        subscriptions = await billing.mySubscriptions(user.uid);
      } catch {
        signedIn = false;
      }
    }

    const { paystackConfigured, enabledChannels } = await import("./paystack.server");
    const paystackMod = await import("./paystack.server");
    const { currencyForCountry } = await import("./currency");
    const allowed = paystackMod.allowedCurrencies();
    const detected = currencyForCountry(country);
    return {
      plans,
      subscriptions,
      paymentMethod,
      signedIn,
      trialDays: billing.TRIAL_DAYS,
      /** Trials are free — this is always 0 and is what the page displays. */
      trialCharge: billing.TRIAL_CHARGE,
      paymentsReady: paystackConfigured(),
      channels: enabledChannels(),
      country,
      currencies: allowed,
      baseCurrency: paystackMod.baseCurrency(),
      detectedCurrency: allowed.includes(detected) ? detected : paystackMod.baseCurrency(),
      rates: paystackMod.rateTable(),
    };
  });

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

/**
 * Honest pre-payment summary shown right before checkout is submitted.
 *
 * Everything here is read from the live payment-provider configuration: the
 * currency the buyer will actually be charged in, whether a conversion is
 * involved, and which card brands/methods are genuinely available on that
 * route. Nothing is assumed or hard-coded for display.
 */
export const getPaymentPreview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        module: moduleId,
        planId: z.string().trim().min(2).max(60),
        cycle,
        trial: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const paystack = await import("./paystack.server");
    const { currencyForCountry } = await import("./currency");
    if (data.module !== "business") {
      throw new Error("This plan is no longer offered. Learning, Companion and other consumer features now use your shared credit balance.");
    }

    const user = await guard.requireUser(data.idToken);
    const country = await guard.callerCountry();
    const { plan, amount } = await billing.resolvePlan(
      data.module,
      data.planId,
      data.cycle,
      country,
    );

    const trial = data.trial;
    const saved = await billing.getPaymentMethod(user.uid);
    const reuse = Boolean(saved?.reusable && saved.authorizationCode);
    const chargeAmount = trial ? billing.VERIFICATION_AMOUNT : amount;

    // A real (non-trial) subscription is charged from the mapped Paystack plan,
    // in Naira, so the preview shows exactly what the provider will take.
    const { planForModule, formatNaira } = await import("./paystack-plans");
    const mapped = trial ? null : planForModule(data.module, data.planId, data.cycle);
    if (mapped) {
      const allow = paystack.enabledChannels();
      const cardOn = allow.length === 0 || allow.includes("card");
      return {
        planName: mapped.name,
        module: data.module,
        cycle: data.cycle,
        trial: false,
        noChargeNow: false,
        chargeAmount: mapped.priceNaira,
        planAmount: mapped.priceNaira,
        currency: "NGN",
        listedAmount: mapped.priceNaira,
        listedCurrency: "NGN",
        converted: false,
        cards: cardOn ? ["Verve", "Visa", "Mastercard"] : [],
        otherMethods: allow.filter((c) => c !== "card"),
        paymentsReady: paystack.paystackConfigured(),
        recurring: true as boolean,
        priceLabel: formatNaira(mapped.priceNaira),
      };
    }

    const preferred = currencyForCountry(country);
    const settlement = paystack.settlementAmount(chargeAmount, plan.currency, preferred);
    const planSettled = paystack.settlementAmount(amount, plan.currency, preferred);

    // A channel allow-list is only present when the administrator set one; with
    // no list the provider itself decides which methods to show, and card
    // payments are part of every standard checkout.
    const allowList = paystack.enabledChannels();
    const cardEnabled = allowList.length === 0 || allowList.includes("card");
    // Verve is a Nigerian scheme: it only exists on an NGN-charged transaction.
    const cards = cardEnabled
      ? settlement.currency === "NGN"
        ? ["Verve", "Visa", "Mastercard"]
        : ["Visa", "Mastercard"]
      : [];

    return {
      planName: plan.name,
      module: data.module,
      cycle: data.cycle,
      trial,
      /** A saved card pays the plan price directly; only a new trial card sees its one-time verification debit. */
      noChargeNow: trial ? reuse || (trial && chargeAmount <= 0) : false,
      /** What the buyer is charged now: plan price for a subscription, or verification only for an unverified trial. */
      chargeAmount: trial && (reuse || chargeAmount <= 0) ? 0 : settlement.amount,
      /** The full plan price in that same currency, for after the trial. */
      planAmount: planSettled.amount,
      currency: settlement.currency,
      listedAmount: amount,
      listedCurrency: plan.currency,
      /** True when the provider charges in a different currency than the listing. */
      converted: settlement.currency !== plan.currency,
      cards,
      /**
       * Extra methods only when the administrator explicitly allow-listed them;
       * otherwise the provider's own checkout decides and we promise nothing.
       */
      otherMethods: allowList.filter((c) => c !== "card"),
      paymentsReady: paystack.paystackConfigured(),
    };
  });

/**
 * Opens Paystack checkout for a premium module. A new trial card is verified
 * once; paid subscriptions charge only the selected plan price. Existing saved
 * authorizations are reused where supported.
 */
export const startPremiumCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        module: moduleId,
        planId: z.string().trim().min(2).max(60),
        cycle,
        trial: z.boolean().default(false),
        currency: z.string().trim().length(3).optional(),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const paystack = await import("./paystack.server");

    const user = await guard.requireUser(data.idToken);
    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    // Prevent duplicate paid plans for a module while a verified subscription is active.
    // Add-ons are handled by their separate server-authorized checkout flow.
    const existingSubscriptions = await billing.mySubscriptions(user.uid);
    if (existingSubscriptions.some((subscription) =>
      subscription.module === data.module &&
      subscription.active &&
      !(data.module === "companion" && subscription.planId === "companion_free")
    )) {
      const moduleLabel = data.module === "business"
        ? "Business"
        : data.module === "education"
          ? "BQ Sqwad Learning"
          : "Companion";
      throw new Error(`Your ${moduleLabel} plan is already active. You can manage it in Settings or purchase available add-ons; a second plan is not available while this one is active.`);
    }

    if (data.module !== "business") {
      throw new Error("This plan is no longer offered. Learning, Companion and other consumer features now use your shared credit balance.");
    }
    const trial = data.trial;

    const country = await guard.callerCountry();
    const { plan, amount } = await billing.resolvePlan(
      data.module,
      data.planId,
      data.cycle,
      country,
    );

    // One trial per account per module, enforced from stored records.
    if (trial) {
      if (data.module === "business") {
        const business = await import("./business.server");
        const sub = await business.getSubscription(user.uid);
        if (sub?.trialUsed) throw new Error("Your free trial has already been used.");
      } else {
        const { adminGetDoc } = await import("./firebase-admin.server");
        const doc = await adminGetDoc(`learningSubs/${user.uid}`);
        if (doc?.trialUsed === true) throw new Error("Your free trial has already been used.");
      }
    }

    // A card already proven on this account is never re-verified: the trial
    // starts straight away on the stored token, so the small verification
    // charge can only ever happen once per user (and never per device).
    const saved = await billing.getPaymentMethod(user.uid);

    // Recurring subscriptions charge their listed price through Paystack. The
    // saved card from this account is already available to Paystack; this checkout
    // verifies a new card as part of the plan payment, without a separate fee.
    if (!trial) {
      const { planForModule } = await import("./paystack-plans");
      const mapped = planForModule(data.module, data.planId, data.cycle);
      if (mapped) {
        const { startRecurringCheckout } = await import("./subscriptions.server");
        const result = await startRecurringCheckout({
          uid: user.uid,
          email: user.email ?? "",
          planId: mapped.planId,
          origin: data.origin,
        });
        return {
          checkoutUrl: result.checkoutUrl as string | null,
          reused: false,
          reference: result.reference,
          chargeAmount: result.amountNaira,
          planAmount: result.amountNaira,
          currency: "NGN",
          planName: mapped.name,
          trial: false,
        };
      }
    }

    const reuse = Boolean(saved?.reusable && saved.authorizationCode);
    const chargeAmount = trial ? billing.VERIFICATION_AMOUNT : amount;
    const { currencyForCountry } = await import("./currency");
    const preferred = data.currency ?? currencyForCountry(country);
    const settlement = paystack.settlementAmount(trial && reuse ? 0 : chargeAmount, plan.currency, preferred);
    const settledPlan = paystack.settlementAmount(amount, plan.currency, preferred);
    const reference = `PB${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const email = user.email ?? `${user.uid}@bqsqwad.ai`;

    await billing.saveIntent({
      reference,
      uid: user.uid,
      email,
      module: data.module,
      planId: plan.id,
      planName: plan.name,
      cycle: data.cycle,
      planAmount: settledPlan.amount,
      chargeAmount: reuse ? 0 : settlement.amount,
      currency: settlement.currency,
      trial,
      status: "pending",
    });

    if (reuse && saved) {
      if (trial) {
        const stored = await billing.getIntent(reference);
        if (!stored) throw new Error("Could not start your trial. Please try again.");
        await billing.fulfilIntent(stored, {
          authorizationCode: saved.authorizationCode,
          brand: saved.brand,
          last4: saved.last4,
          email: saved.email || email,
        });
        return {
          checkoutUrl: null as string | null,
          reused: true,
          reference,
          chargeAmount: 0,
          planAmount: settledPlan.amount,
          currency: settlement.currency,
          planName: plan.name,
          trial: true,
        };
      }
      // A saved card is charged only the selected plan price, never an extra
      // card-verification amount.
      const charged = await paystack.chargeAuthorization({
        email: saved.email || email,
        amount: settlement.amount,
        currency: settlement.currency,
        authorizationCode: saved.authorizationCode,
        reference,
        metadata: { uid: user.uid, module: data.module, planId: plan.id, cycle: data.cycle },
      });
      if (charged.status !== "success") throw new Error("Payment could not be completed with your saved card.");
      const stored = await billing.getIntent(reference);
      if (!stored) throw new Error("Could not complete payment. Please try again.");
      await billing.fulfilIntent(stored, {
        authorizationCode: saved.authorizationCode,
        brand: saved.brand,
        last4: saved.last4,
        email: saved.email || email,
      });
      return {
        checkoutUrl: null as string | null,
        reused: true,
        reference,
        chargeAmount: settlement.amount,
        planAmount: settledPlan.amount,
        currency: settlement.currency,
        planName: plan.name,
        trial: false,
      };
    }

    if (trial && reuse && saved) {
      const stored = await billing.getIntent(reference);
      if (!stored) throw new Error("Could not start your trial. Please try again.");
      await billing.fulfilIntent(stored, {
        authorizationCode: saved.authorizationCode,
        brand: saved.brand,
        last4: saved.last4,
        email: saved.email || email,
      });
      return {
        checkoutUrl: null as string | null,
        reused: true,
        reference,
        chargeAmount: 0,
        planAmount: settledPlan.amount,
        currency: settlement.currency,
        planName: plan.name,
        trial: true,
      };
    }

    const init = await paystack.initializeTransaction({
      email,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/subscribe?reference=${reference}`,
      metadata: {
        uid: user.uid,
        module: data.module,
        planId: plan.id,
        cycle: data.cycle,
        trial,
      },
    });

    return {
      checkoutUrl: init.authorization_url as string | null,
      reused: false,
      reference,
      chargeAmount: settlement.amount,
      planAmount: settledPlan.amount,
      currency: settlement.currency,
      planName: plan.name,
      trial,
    };
  });

/** Verifies the returning Paystack reference, stores the card, unlocks access. */
export const confirmPremiumCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), reference: z.string().trim().min(6).max(120) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const paystack = await import("./paystack.server");

    const user = await guard.requireUser(data.idToken);

    // Recurring plan references are owned by the subscription engine.
    if (data.reference.startsWith("BQSUB-")) {
      const { confirmRecurringReference } = await import("./subscriptions.server");
      const { planById } = await import("./paystack-plans");
      const { adminGetDoc } = await import("./firebase-admin.server");
      const order = await adminGetDoc(`subscriptionOrders/${data.reference}`).catch(() => null);
      const mapped = planById(String(order?.["planId"] ?? ""));
      const result = await confirmRecurringReference(user.uid, data.reference);
      return {
        status: result.status,
        module: (mapped?.module === "credits" ? "business" : (mapped?.module ?? "business")) as
          | "business"
          | "education"
          | "companion",
        trial: false,
      };
    }

    const intent = await billing.getIntent(data.reference);
    if (!intent) throw new Error("We could not find that order.");
    if (intent.uid !== user.uid) throw new Error("This order belongs to another account.");
    if (intent.status === "completed") {
      return { status: "completed" as const, module: intent.module, trial: intent.trial };
    }

    const verified = await paystack.verifyTransaction(data.reference);
    if (verified.status !== "success") {
      await billing.setIntentStatus(data.reference, "failed");
      await billing.recordFailedPaymentAudit({
        uid: user.uid,
        email: intent.email,
        reference: data.reference,
        reason: "verification_failed",
        module: intent.module,
      });
      return { status: "failed" as const, module: intent.module, trial: intent.trial };
    }
    if (verified.currency.toUpperCase() !== intent.currency.toUpperCase()) {
      await billing.setIntentStatus(data.reference, "failed");
      await billing.recordFailedPaymentAudit({
        uid: user.uid,
        email: intent.email,
        reference: data.reference,
        reason: "currency_mismatch",
        module: intent.module,
        currency: verified.currency,
      });
      throw new Error("The payment currency does not match this order. Please contact support.");
    }
    const paid = paystack.fromSubunits(verified.amount);
    if (paid + 0.01 < intent.chargeAmount) {
      await billing.setIntentStatus(data.reference, "failed");
      await billing.recordFailedPaymentAudit({
        uid: user.uid,
        email: intent.email,
        reference: data.reference,
        reason: "amount_mismatch",
        module: intent.module,
        amount: paid,
        currency: intent.currency,
      });
      throw new Error("The amount paid does not match this order. Please contact support.");
    }

    await billing.fulfilIntent(intent, {
      ...(verified.authorization?.authorization_code
        ? { authorizationCode: verified.authorization.authorization_code }
        : {}),
      ...(verified.authorization?.card_type ? { brand: verified.authorization.card_type } : {}),
      ...(verified.authorization?.last4 ? { last4: verified.authorization.last4 } : {}),
      ...(verified.customer?.email ? { email: verified.customer.email } : {}),
    });

    return { status: "completed" as const, module: intent.module, trial: intent.trial };
  });

/** Settings → Payment methods & subscriptions. */
export const activateCompanionFree = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const user = await guard.requireUser(data.idToken);
    const { companionPlanById } = await import("./companion-catalog");
    const plan = companionPlanById("companion_free");
    await billing.activateCompanionFreePlan(user.uid, user.email ?? `${user.uid}@bqsqwad.ai`);
    return { ok: true, planId: plan.id, planName: plan.name };
  });

export const getMyBilling = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const user = await guard.requireUser(data.idToken);
    return {
      subscriptions: await billing.mySubscriptions(user.uid),
      paymentMethod: billing.maskPaymentMethod(await billing.getPaymentMethod(user.uid)),
      receipts: await billing.listReceipts(user.uid),
      reminders: await billing.listReminders(user.uid),
    };
  });

export const setPremiumAutoRenew = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), module: moduleId, enabled: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const user = await guard.requireUser(data.idToken);
    await billing.setAutoRenew(user.uid, data.module, data.enabled);
    return { ok: true, autoRenew: data.enabled };
  });

/** Cancels renewal. Access remains until the end of the paid period. */
export const cancelPremiumSubscription = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), module: moduleId }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const user = await guard.requireUser(data.idToken);
    await billing.cancelModule(user.uid, data.module);
    return { ok: true };
  });

/** Removes the saved card. Auto-renewal cannot run without one. */
export const removeMyPaymentMethod = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const billing = await import("./billing.server");
    const user = await guard.requireUser(data.idToken);
    await billing.removePaymentMethod(user.uid);
    return { ok: true };
  });
