/**
 * Business Plan server functions.
 *
 * Every entry point verifies the caller's Firebase ID token server-side and —
 * for content routes — re-checks the entitlement against Firestore. Nothing is
 * ever trusted from client state, so a shared URL or a hand-crafted API call
 * from a non-subscribed session is denied and audited.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function requireUser(idToken: string) {
  const admin = await import("./firebase-admin.server");
  return admin.verifyIdToken(idToken);
}

async function requireAdmin(idToken: string) {
  const user = await requireUser(idToken);
  if (!user.isAdmin) throw new Error("Administrator access required.");
  return user;
}

async function callerIp(): Promise<string | null> {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    return getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    return null;
  }
}

const tokenInput = z.object({ idToken: z.string().min(20) });

/* -------------------------------------------------------------------------- */
/* Public: catalogue + own entitlement                                         */
/* -------------------------------------------------------------------------- */

/** Pricing is public; entitlement is only returned for a verified token. */
export const getBusinessOverview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20).optional() }).parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const business = await import("./business.server");
    const pricing = await business.getBusinessPricing();
    if (!data.idToken) return { pricing, access: null, isAdmin: false };
    try {
      const user = await requireUser(data.idToken);
      const raw = await business.getAccess(user.uid);
      // The administrator has full access to every feature for testing.
      const access = user.isAdmin ? { ...raw, active: true } : raw;
      return { pricing, access, isAdmin: user.isAdmin };
    } catch {
      return { pricing, access: null, isAdmin: false };
    }
  });

/** Free trial (3 days monthly / 7 days annual). One per account, enforced server-side. */
export const startBusinessTrial = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        tierId: z.string().trim().min(2).max(60),
        cycle: z.enum(["monthly", "yearly"]).default("monthly"),
        companyName: z.string().trim().max(120).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const pricing = await business.getBusinessPricing();
    const tier = pricing.tiers.find((t) => t.id === data.tierId && t.enabled);
    if (!tier) throw new Error("That Business plan is not available.");

    const existing = await business.getSubscription(user.uid);
    if (existing?.trialUsed) {
      throw new Error("Your free trial has already been used on this account.");
    }
    const access = await business.getAccess(user.uid);
    if (access.active) throw new Error("You already have an active Business Plan.");

    // A free trial still requires a securely stored payment method so it can
    // convert automatically when the trial ends. Tokenisation happens on the
    // subscription page, never here.
    const billing = await import("./billing.server");
    const pm = await billing.getPaymentMethod(user.uid);
    if (!pm?.authorizationCode) {
      throw new Error(
        "Add a payment method to start your free trial — you will not be charged during the trial. Open Subscription & Pricing to add one securely.",
      );
    }

    const trialPrice = data.cycle === "yearly" ? tier.yearly : tier.monthly;
    await business.activateSubscription({
      uid: user.uid,
      email: user.email ?? "",
      tierId: tier.id,
      tierName: tier.name,
      cycle: data.cycle,
      // The plan price the automatic renewal will charge once the trial ends.
      amount: trialPrice,
      currency: pricing.currency,
      trial: true,
      autoRenew: true,
      ...(data.companyName ? { companyName: data.companyName } : {}),
    });
    return { access: await business.getAccess(user.uid) };
  });

async function detectBusinessCurrency(): Promise<string | null> {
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

/** Starts a Paystack checkout for a Business tier. No access is granted here. */
export const startBusinessCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        tierId: z.string().trim().min(2).max(60),
        cycle: z.enum(["monthly", "yearly"]),
        currency: z.string().trim().length(3).optional(),
        origin: z.string().trim().url().max(300),
        companyName: z.string().trim().max(120).optional(),
        autoRenew: z.boolean().optional(),
        /** Start a free trial instead of paying in full: only a small
         *  verification amount is charged and immediately refunded once the
         *  card is tokenised (see billing.server.fulfilIntent). */
        trial: z.boolean().optional().default(false),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const billing = await import("./billing.server");

    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    const pricing = await business.getBusinessPricing();
    const tier = pricing.tiers.find((t) => t.id === data.tierId && t.enabled);
    if (!tier) throw new Error("That Business plan is not available.");

    const amount = data.cycle === "yearly" ? tier.yearly : tier.monthly;
    if (!(amount > 0)) throw new Error("Please contact sales for this plan.");

    if (data.trial) {
      const existing = await business.getSubscription(user.uid);
      if (existing?.trialUsed) throw new Error("Your free trial has already been used.");
      const access = await business.getAccess(user.uid);
      if (access.active) throw new Error("You already have an active Business Plan.");

      const reference = `BT${Date.now().toString(36).toUpperCase()}${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`;
      const settlement = paystack.settlementAmount(
        billing.VERIFICATION_AMOUNT,
        pricing.currency,
        data.currency ?? (await detectBusinessCurrency()),
      );
      const settledPlan = paystack.settlementAmount(
        amount,
        pricing.currency,
        data.currency ?? (await detectBusinessCurrency()),
      );

      await billing.saveIntent({
        reference,
        uid: user.uid,
        email: user.email ?? "",
        module: "business",
        planId: tier.id,
        planName: tier.name,
        cycle: data.cycle,
        planAmount: settledPlan.amount,
        chargeAmount: settlement.amount,
        currency: settlement.currency,
        trial: true,
        status: "pending",
      });

      const init = await paystack.initializeTransaction({
        email: user.email ?? `${user.uid}@bqsqwad.ai`,
        amount: settlement.amount,
        currency: settlement.currency,
        reference,
        callbackUrl: `${origin}/business?reference=${reference}`,
        metadata: {
          uid: user.uid,
          planId: tier.id,
          kind: "business_trial",
          cycle: data.cycle,
        },
      });

      return {
        checkoutUrl: init.authorization_url,
        reference,
        receiptNo: reference,
        amount: settlement.amount,
        currency: settlement.currency,
        planName: tier.name,
      };
    }

    const reference = `BZ${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = `BQB-${Date.now().toString(36).toUpperCase()}`;

    const settlement = paystack.settlementAmount(
      amount,
      pricing.currency,
      data.currency ?? (await detectBusinessCurrency()),
    );

    await credits.recordPurchase(
      {
        uid: user.uid,
        email: user.email ?? "",
        kind: "business",
        planId: tier.id,
        planName: `${tier.name} — ${data.cycle}`,
        credits: 0,
        amount: settlement.amount,
        currency: settlement.currency,
        status: "pending",
        provider: "paystack",
        receiptNo,
        reference,
        autoRenew: data.autoRenew !== false,
        businessCycle: data.cycle,
        ...(data.companyName ? { companyName: data.companyName } : {}),
      },
      reference,
    );

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/business?reference=${reference}`,
      metadata: {
        uid: user.uid,
        planId: tier.id,
        kind: "business",
        cycle: data.cycle,
        receiptNo,
      },
    });

    return {
      checkoutUrl: init.authorization_url,
      reference,
      receiptNo,
      amount: settlement.amount,
      currency: settlement.currency,
      planName: tier.name,
    };
  });

/**
 * Starts checkout for the custom Business Enterprise plan. The client sends a
 * configuration (assistants, team, messages, storage, feature toggles); the
 * server clamps it and RECOMPUTES the authoritative price from
 * `enterprise-plan.ts` — the client never gets to name its own price. The
 * configuration is persisted immediately so entitlements can derive from it
 * once the subscription becomes active; the trial/payment machinery below is
 * the same one used for every other Business tier.
 */
const enterpriseFeatureSchema = z.record(z.string(), z.boolean()).default({});

export const startEnterpriseCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        cycle: z.enum(["monthly", "yearly"]),
        currency: z.string().trim().length(3).optional(),
        origin: z.string().trim().url().max(300),
        companyName: z.string().trim().max(120).optional(),
        autoRenew: z.boolean().optional(),
        trial: z.boolean().optional().default(false),
        config: z.object({
          assistants: z.number().finite(),
          teamMembers: z.number().finite(),
          messages: z.number().finite(),
          storageGb: z.number().finite(),
          features: enterpriseFeatureSchema,
        }),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const enterprisePlan = await import("./enterprise-plan");
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const billing = await import("./billing.server");

    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    // Never trust a client-sent price: clamp the config and recompute here.
    const config = enterprisePlan.clampEnterpriseConfig(data.config);
    const quote = enterprisePlan.computeEnterpriseQuote(config, data.cycle);
    const amount = quote.total;
    if (!(amount > 0)) throw new Error("Invalid enterprise configuration.");

    const pricing = await business.getBusinessPricing();
    const tierId = "business_enterprise";
    const tierName = "Business Enterprise (Custom)";

    // Persist the chosen configuration now — entitlements derive from it once
    // the subscription is active.
    await business.saveEnterpriseConfig(user.uid, config);

    if (data.trial) {
      const existing = await business.getSubscription(user.uid);
      if (existing?.trialUsed) throw new Error("Your free trial has already been used.");
      const access = await business.getAccess(user.uid);
      if (access.active) throw new Error("You already have an active Business Plan.");

      const reference = `BE${Date.now().toString(36).toUpperCase()}${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`;
      const settlement = paystack.settlementAmount(
        billing.VERIFICATION_AMOUNT,
        pricing.currency,
        data.currency ?? (await detectBusinessCurrency()),
      );
      const settledPlan = paystack.settlementAmount(
        amount,
        pricing.currency,
        data.currency ?? (await detectBusinessCurrency()),
      );

      await billing.saveIntent({
        reference,
        uid: user.uid,
        email: user.email ?? "",
        module: "business",
        planId: tierId,
        planName: tierName,
        cycle: data.cycle,
        planAmount: settledPlan.amount,
        chargeAmount: settlement.amount,
        currency: settlement.currency,
        trial: true,
        status: "pending",
      });

      const init = await paystack.initializeTransaction({
        email: user.email ?? `${user.uid}@bqsqwad.ai`,
        amount: settlement.amount,
        currency: settlement.currency,
        reference,
        callbackUrl: `${origin}/business?reference=${reference}`,
        metadata: { uid: user.uid, planId: tierId, kind: "business_trial", cycle: data.cycle },
      });

      return {
        checkoutUrl: init.authorization_url,
        reference,
        receiptNo: reference,
        amount: settlement.amount,
        currency: settlement.currency,
        planName: tierName,
        quote,
      };
    }

    const reference = `BE${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = `BQE-${Date.now().toString(36).toUpperCase()}`;

    const settlement = paystack.settlementAmount(
      amount,
      pricing.currency,
      data.currency ?? (await detectBusinessCurrency()),
    );

    await credits.recordPurchase(
      {
        uid: user.uid,
        email: user.email ?? "",
        kind: "business",
        planId: tierId,
        planName: `${tierName} — ${data.cycle}`,
        credits: 0,
        amount: settlement.amount,
        currency: settlement.currency,
        status: "pending",
        provider: "paystack",
        receiptNo,
        reference,
        autoRenew: data.autoRenew !== false,
        businessCycle: data.cycle,
        ...(data.companyName ? { companyName: data.companyName } : {}),
      },
      reference,
    );

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/business?reference=${reference}`,
      metadata: { uid: user.uid, planId: tierId, kind: "business", cycle: data.cycle, receiptNo },
    });

    return {
      checkoutUrl: init.authorization_url,
      reference,
      receiptNo,
      amount: settlement.amount,
      currency: settlement.currency,
      planName: tierName,
      quote,
    };
  });

/** Verifies a Business Plan payment with Paystack and activates access once. */
export const confirmBusinessPayment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), reference: z.string().trim().min(6).max(120) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const billing = await import("./billing.server");

    // Free-trial checkouts are tracked as billing intents (tokenize-then-refund),
    // not as credits purchases — check that store first.
    const intent = await billing.getIntent(data.reference);
    if (intent) {
      if (intent.uid !== user.uid) throw new Error("This order belongs to another account.");
      if (intent.status === "completed") {
        return {
          status: "completed" as const,
          access: await business.getAccess(user.uid),
          purchase: null,
        };
      }
      const verified = await paystack.verifyTransaction(data.reference);
      if (verified.status !== "success") {
        await billing.setIntentStatus(data.reference, "failed");
        return {
          status: "failed" as const,
          access: await business.getAccess(user.uid),
          purchase: null,
        };
      }
      if (verified.currency.toUpperCase() !== intent.currency.toUpperCase()) {
        await billing.setIntentStatus(data.reference, "failed");
        throw new Error("The payment currency does not match this order. Please contact support.");
      }
      const paid = paystack.fromSubunits(verified.amount);
      if (paid + 0.01 < intent.chargeAmount) {
        await billing.setIntentStatus(data.reference, "failed");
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
      return {
        status: "completed" as const,
        access: await business.getAccess(user.uid),
        purchase: null,
      };
    }

    const purchase = await credits.getPurchase(data.reference);
    if (!purchase) throw new Error("We could not find that order.");
    if (purchase.uid !== user.uid) throw new Error("This order belongs to another account.");

    if (purchase.fulfilledAt) {
      return { status: "completed" as const, access: await business.getAccess(user.uid), purchase };
    }

    const verified = await paystack.verifyTransaction(data.reference);
    if (verified.status !== "success") {
      await credits.setPurchaseStatus(data.reference, "failed");
      return { status: "failed" as const, access: await business.getAccess(user.uid), purchase };
    }
    if (verified.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
      await credits.setPurchaseStatus(data.reference, "failed");
      throw new Error("The payment currency does not match this order. Please contact support.");
    }
    const paid = paystack.fromSubunits(verified.amount);
    if (paid + 0.01 < purchase.amount) {
      await credits.setPurchaseStatus(data.reference, "failed");
      throw new Error("The amount paid does not match this order. Please contact support.");
    }

    await credits.fulfilPurchase(data.reference, {
      note: `Business Plan · ${purchase.receiptNo}`,
    });

    return {
      status: "completed" as const,
      access: await business.getAccess(user.uid),
      purchase: { ...purchase, status: "completed" as const },
    };
  });

export const setBusinessAutoRenew = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), enabled: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    await business.setAutoRenew(user.uid, data.enabled);
    return { access: await business.getAccess(user.uid) };
  });

export const cancelBusinessSubscription = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    await business.cancelSubscription(user.uid);
    await business.logAudit({
      uid: user.uid,
      email: user.email,
      route: "/business",
      ip: await callerIp(),
      kind: "cancelled",
    });
    return { access: await business.getAccess(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Advanced feature add-ons                                                    */
/* -------------------------------------------------------------------------- */

/** The add-on marketplace for the signed-in subscriber: state + price per feature. */
export const getBusinessAddons = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const catalog = await import("./business-catalog");
    const raw = await business.getAccess(user.uid);
    // Administrator: every Business tier + add-on unlocked for testing.
    const access = user.isAdmin
      ? { ...raw, active: true, tierId: raw.tierId ?? "business_enterprise" }
      : raw;
    const active = await business.listActiveAddons(user.uid);

    const items = catalog.FEATURE_ADDONS.map((addon) => ({
      id: addon.id,
      feature: addon.feature,
      name: addon.name,
      blurb: addon.blurb,
      price: addon.price,
      perUnit: addon.perUnit === true,
      state: catalog.featureState(access.tierId, addon.feature, access.addons),
      units: catalog.addonUnits(access.tierId, addon.feature, access.addons),
      bundledUnits: catalog.bundledUnits(access.tierId, addon),
      includedFrom: addon.includedIn[0] ?? null,
      availableIn: addon.availableIn,
      expiresAt: active.find((a) => a.id === addon.id)?.expiresAt ?? null,
    }));

    return {
      access,
      items,
      free: catalog.FREE_DIFFERENTIATORS.map((feature) => ({
        feature,
        label: catalog.FEATURE_LABEL[feature],
      })),
      addonMonthly: access.addonMonthly,
    };
  });

/** Starts a Paystack checkout for one advanced add-on. No access granted here. */
export const startAddonCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        addonId: z.string().trim().min(3).max(60),
        quantity: z.number().int().min(1).max(20).optional(),
        cycle: z.enum(["monthly", "yearly"]).default("monthly"),
        currency: z.string().trim().length(3).optional(),
        origin: z.string().trim().url().max(300),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    const credits = await import("./credits.server");
    const paystack = await import("./paystack.server");
    const catalog = await import("./business-catalog");

    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    const addon = catalog.addonById(data.addonId);
    if (!addon) throw new Error("That add-on is not available.");

    const access = await business.getAccess(user.uid);
    if (!access.active) {
      throw new Error(
        "An active Business subscription is required before adding workspace add-ons. Choose a Business plan first.",
      );
    }
    if (!addon.availableIn.includes(access.tierId ?? "")) {
      throw new Error("This add-on is not available on your current plan — upgrade first.");
    }
    const state = catalog.featureState(access.tierId, addon.feature, access.addons);
    if (state === "included") throw new Error("Your plan already includes this at no extra cost.");
    if (state === "purchased" && !addon.perUnit) {
      throw new Error("This add-on is already active on your account.");
    }

    const quantity = addon.perUnit ? (data.quantity ?? 1) : 1;
    // Annual add-ons follow the plan discount: 12 months for the price of 11.
    const months = data.cycle === "yearly" ? 11 : 1;
    const amount = Math.round(addon.price * quantity * months * 100) / 100;
    const pricing = await business.getBusinessPricing();

    const reference = `BA${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = `BQA-${Date.now().toString(36).toUpperCase()}`;

    const settlement = paystack.settlementAmount(
      amount,
      pricing.currency,
      data.currency ?? (await detectBusinessCurrency()),
    );

    await credits.recordPurchase(
      {
        uid: user.uid,
        email: user.email ?? "",
        kind: "business_addon",
        planId: addon.id,
        planName: `${addon.name}${quantity > 1 ? ` × ${quantity}` : ""} — ${data.cycle}`,
        credits: 0,
        amount: settlement.amount,
        currency: settlement.currency,
        status: "pending",
        provider: "paystack",
        receiptNo,
        reference,
        autoRenew: true,
        businessCycle: data.cycle,
        addonQuantity: quantity,
      },
      reference,
    );

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}/business?reference=${reference}`,
      metadata: {
        uid: user.uid,
        planId: addon.id,
        kind: "business_addon",
        cycle: data.cycle,
        receiptNo,
      },
    });

    return {
      checkoutUrl: init.authorization_url,
      reference,
      receiptNo,
      amount: settlement.amount,
      currency: settlement.currency,
      planName: addon.name,
    };
  });

/** Ends an add-on. The feature locks on the next request — no proration games. */
export const cancelAddonFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), addonId: z.string().trim().min(3).max(60) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const business = await import("./business.server");
    await business.cancelAddon(user.uid, data.addonId);
    return { access: await business.getAccess(user.uid) };
  });

/* -------------------------------------------------------------------------- */
/* Enterprise leads                                                            */
/* -------------------------------------------------------------------------- */

export const submitBusinessLead = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20).optional(),
        name: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(200),
        company: z.string().trim().min(2).max(160),
        phone: z.string().trim().max(40).optional(),
        teamSize: z.string().trim().max(40).optional(),
        message: z.string().trim().min(5).max(4000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const business = await import("./business.server");
    let uid: string | undefined;
    if (data.idToken) {
      try {
        uid = (await requireUser(data.idToken)).uid;
      } catch {
        uid = undefined;
      }
    }
    const lead = {
      name: data.name,
      email: data.email,
      company: data.company,
      message: data.message,
      ...(data.phone ? { phone: data.phone } : {}),
      ...(data.teamSize ? { teamSize: data.teamSize } : {}),
      ...(uid ? { uid } : {}),
    };
    const leadId = await business.createLead(lead);
    // Persist first; email delivery is best-effort and must not lose the lead.
    try {
      const { notifyBusinessLead } = await import("./enterprise-leads.server");
      await notifyBusinessLead({ ...lead, id: leadId });
    } catch (error) {
      console.error("[contact-sales] notification failed; lead remains saved");
    }
    return { ok: true, leadId };
  });

/* -------------------------------------------------------------------------- */
/* Admin                                                                       */
/* -------------------------------------------------------------------------- */

export const getBusinessAdminState = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const business = await import("./business.server");
    const credits = await import("./credits.server");

    const [pricing, subs, audit, leads, purchases] = await Promise.all([
      business.getBusinessPricing(true),
      business.listSubscriptions(),
      business.listAudit(150),
      business.listLeads(),
      credits.listPurchases(undefined, 400),
    ]);

    const businessOrders = purchases.filter((p) => p.kind === "business");
    const paid = businessOrders.filter((p) => p.status === "completed");
    const now = Date.now();
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

    const activeSubs = subs.filter(
      (s) =>
        !s.suspended &&
        (s.status === "active" || s.status === "trialing") &&
        new Date(s.expiresAt || 0).getTime() > now,
    );

    const revenueByTier: Record<string, number> = {};
    for (const order of paid) {
      revenueByTier[order.planId] = (revenueByTier[order.planId] ?? 0) + order.amount;
    }

    const mrr = activeSubs.reduce((sum, s) => {
      const tier = pricing.tiers.find((t) => t.id === s.tierId);
      if (!tier || s.status === "trialing") return sum;
      return sum + (s.cycle === "yearly" ? tier.yearly / 12 : tier.monthly);
    }, 0);

    return {
      pricing,
      subscriptions: subs,
      audit,
      leads,
      orders: businessOrders.slice(0, 100),
      stats: {
        totalAccounts: subs.length,
        active: activeSubs.length,
        trialing: activeSubs.filter((s) => s.status === "trialing").length,
        suspended: subs.filter((s) => s.suspended).length,
        expired: subs.filter((s) => s.status === "expired").length,
        revenueTotal: Number(paid.reduce((s, p) => s + p.amount, 0).toFixed(2)),
        revenueThisMonth: Number(
          paid
            .filter((p) => new Date(p.createdAt).getTime() >= monthStart)
            .reduce((s, p) => s + p.amount, 0)
            .toFixed(2),
        ),
        mrr: Number(mrr.toFixed(2)),
        arr: Number((mrr * 12).toFixed(2)),
        deniedAttempts: audit.filter((a) => a.kind.startsWith("denied")).length,
        openLeads: leads.filter((l) => l.status === "new").length,
        revenueByTier,
      },
    };
  });

export const saveBusinessPricingConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), config: z.unknown() }).parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const business = await import("./business.server");
    const { businessPricingSchema } = await import("./business-schema");
    const config = businessPricingSchema.parse(data.config);
    const saved = await business.saveBusinessPricing(config);
    await business.logAudit({
      uid: admin.uid,
      email: admin.email,
      route: "/admin/business/pricing",
      ip: await callerIp(),
      kind: "admin_pricing_saved",
    });
    return { pricing: saved };
  });

export const adminBusinessAction = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        uid: z.string().trim().min(6).max(128),
        action: z.enum(["suspend", "reactivate", "cancel", "grant", "extend"]),
        tierId: z.string().trim().max(60).optional(),
        cycle: z.enum(["monthly", "yearly"]).optional(),
        days: z.number().int().min(1).max(3650).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin(data.idToken);
    const business = await import("./business.server");
    const pricing = await business.getBusinessPricing();

    if (data.action === "suspend") await business.setSuspended(data.uid, true);
    if (data.action === "reactivate") await business.setSuspended(data.uid, false);
    if (data.action === "cancel") await business.cancelSubscription(data.uid, true);
    if (data.action === "grant" || data.action === "extend") {
      const existing = await business.getSubscription(data.uid);
      const tierId = data.tierId || existing?.tierId || pricing.tiers[0]!.id;
      const tier = pricing.tiers.find((t) => t.id === tierId);
      if (!tier) throw new Error("Unknown Business tier.");
      const cycle = data.cycle ?? existing?.cycle ?? "monthly";
      await business.activateSubscription({
        uid: data.uid,
        email: existing?.email ?? "",
        tierId: tier.id,
        tierName: tier.name,
        cycle,
        amount: 0,
        currency: pricing.currency,
        autoRenew: existing?.autoRenew ?? false,
        ...(data.days ? { days: data.days } : {}),
      });
    }

    await business.logAudit({
      uid: admin.uid,
      email: admin.email,
      route: "/admin/business",
      ip: await callerIp(),
      kind: `admin_${data.action}`,
      detail: `target=${data.uid}`,
    });
    return { subscriptions: await business.listSubscriptions() };
  });

export const adminSetLeadStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string().min(20),
        id: z.string().trim().min(1).max(120),
        status: z.enum(["new", "contacted", "won", "lost"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.idToken);
    const business = await import("./business.server");
    await business.setLeadStatus(data.id, data.status);
    return { leads: await business.listLeads() };
  });
