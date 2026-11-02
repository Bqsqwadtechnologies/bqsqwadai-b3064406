/**
 * Client-callable server functions for the specialist BQ Sqwad AI products.
 * Every plan, allowance and verdict is computed on the server from verified
 * records; the browser only ever sends an id token and a claim.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const idToken = z.string().min(20);
const productId = z.enum(["truthguard", "lifematters"]);
const planId = z.enum(["free", "plus", "pro", "team"]);
const period = z.enum(["monthly", "yearly"]);

async function requireUser(token: string) {
  const admin = await import("./firebase-admin.server");
  try {
    return await admin.verifyIdToken(token);
  } catch {
    throw new Error("Your session expired. Please sign in again.");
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

/** Plan, allowance and recent history for the signed-in user. */
export const getSolutionHome = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: idToken.optional(), productId }).parse(data),
  )
  .handler(async ({ data }) => {
    if (!data.idToken) {
      return { signedIn: false as const, entitlement: null, checks: [] };
    }
    const user = await requireUser(data.idToken);
    const solutions = await import("./solutions.server");
    const entitlement = await solutions.getEntitlement(user.uid, data.productId, user.isAdmin);
    const checks =
      data.productId === "truthguard"
        ? await (await import("./truthguard.server")).listChecks(user.uid, 25)
        : [];
    return { signedIn: true as const, entitlement, checks };
  });

/** Run a TruthGuard AI fact check. Allowance is consumed server-side only. */
export const runTruthCheck = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, claim: z.string().trim().min(8).max(4000) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const [solutions, truthguard, guard] = await Promise.all([
      import("./solutions.server"),
      import("./truthguard.server"),
      import("./guard.server"),
    ]);

    // Abuse guard: evidence sweeps hit paid search APIs.
    await guard.enforceRateLimit("truthguard-check", user.uid, 20, 60_000);

    const entitlement = await solutions.consumeCheck(user.uid, "truthguard", user.isAdmin);
    try {
      const deep =
        user.isAdmin || entitlement.planId === "pro" || entitlement.planId === "team";
      const result = await truthguard.factCheck({
        claim: data.claim,
        depth: deep ? "deep" : "standard",
      });
      const saved = await truthguard.saveCheck(user.uid, result);
      return { check: saved, entitlement };
    } catch (error) {
      // Nothing was produced — give the allowance back.
      if (!user.isAdmin) await solutions.refundCheck(user.uid, "truthguard");
      throw error;
    }
  });

/** Free tier / cancel: switching to the free plan needs no payment. */
export const setSolutionFreePlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken, productId }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const solutions = await import("./solutions.server");
    await solutions.cancelPlan(user.uid, data.productId);
    return solutions.getEntitlement(user.uid, data.productId, user.isAdmin);
  });

/**
 * Creates a pending order for a specialist product plan and returns the
 * Paystack hosted checkout URL. Prices come from the server catalogue — the
 * browser never sends an amount.
 */
export const startSolutionCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        productId,
        planId,
        period,
        origin: z.string().trim().url().max(300),
        currency: z.string().trim().length(3).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const origin = safeOrigin(data.origin);
    if (!origin) throw new Error("Invalid return address.");

    const catalog = await import("./solutions-catalog");
    const product = catalog.productById(data.productId);
    const plan = catalog.planById(data.productId, data.planId);
    if (!product || !plan) throw new Error("That plan is no longer available.");
    if (plan.monthly <= 0) throw new Error("The free plan does not need a payment.");

    const [credits, paystack, currency] = await Promise.all([
      import("./credits.server"),
      import("./paystack.server"),
      import("./currency"),
    ]);
    const pricing = await credits.getPricing();
    const price = catalog.priceFor(plan, data.period);

    let preferred = data.currency ?? null;
    if (!preferred) {
      try {
        const { callerCountry } = await import("./learning-guard.server");
        preferred = currency.currencyForCountry(await callerCountry());
      } catch {
        preferred = null;
      }
    }
    const settlement = paystack.settlementAmount(price, pricing.currency, preferred);

    const reference = `BQ${Date.now().toString(36).toUpperCase()}${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;
    const receiptNo = `BQ-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    await credits.recordPurchase(
      {
        uid: user.uid,
        email: user.email ?? "",
        kind: "product",
        planId: data.planId,
        planName: `${product.name} — ${plan.name} (${data.period})`,
        credits: 0,
        amount: settlement.amount,
        currency: settlement.currency,
        status: "pending",
        provider: "paystack",
        receiptNo,
        reference,
        productId: data.productId,
        productPeriod: data.period,
        autoRenew: true,
      },
      reference,
    );

    const init = await paystack.initializeTransaction({
      email: user.email ?? `${user.uid}@bqsqwad.ai`,
      amount: settlement.amount,
      currency: settlement.currency,
      reference,
      callbackUrl: `${origin}${product.path ?? "/"}?reference=${reference}`,
      metadata: {
        uid: user.uid,
        planId: data.planId,
        kind: "product",
        productId: data.productId,
        receiptNo,
      },
    });

    return {
      checkoutUrl: init.authorization_url,
      reference,
      receiptNo,
      amount: settlement.amount,
      currency: settlement.currency,
      planName: plan.name,
    };
  });

/** Verify a returning Paystack reference and activate the plan exactly once. */
export const confirmSolutionPayment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, reference: z.string().trim().min(6).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const [credits, paystack] = await Promise.all([
      import("./credits.server"),
      import("./paystack.server"),
    ]);
    const purchase = await credits.getPurchase(data.reference);
    if (!purchase) throw new Error("We could not find that order.");
    if (purchase.uid !== user.uid) throw new Error("This order belongs to another account.");

    if (!purchase.fulfilledAt) {
      const verified = await paystack.verifyTransaction(data.reference);
      if (verified.status !== "success") {
        await credits.setPurchaseStatus(data.reference, "failed");
        return { status: "failed" as const, entitlement: null };
      }
      if (verified.currency.toUpperCase() !== purchase.currency.toUpperCase()) {
        await credits.setPurchaseStatus(data.reference, "failed");
        throw new Error("The payment currency does not match this order. Please contact support.");
      }
      if (paystack.fromSubunits(verified.amount) + 0.01 < purchase.amount) {
        await credits.setPurchaseStatus(data.reference, "failed");
        throw new Error("The amount paid does not match this order. Please contact support.");
      }
      await credits.fulfilPurchase(data.reference, {
        note: `Paystack ${verified.channel ?? "card"} · ${purchase.receiptNo}`,
      });
    }

    const solutions = await import("./solutions.server");
    const entitlement = await solutions.getEntitlement(
      user.uid,
      purchase.productId ?? "truthguard",
      user.isAdmin,
    );
    return { status: "completed" as const, entitlement };
  });

/** Administrator view of every specialist-product subscriber. */
export const listSolutionSubscribers = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken }).parse(data))
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Administrator access required.");
    const solutions = await import("./solutions.server");
    return solutions.listSubscriptions(500);
  });

/** Administrator grant / revoke of a product plan. */
export const adminSetSolutionPlan = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, uid: z.string().trim().min(6).max(128), productId, planId, period }).parse(
      data,
    ),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Administrator access required.");
    const solutions = await import("./solutions.server");
    if (data.planId === "free") {
      await solutions.cancelPlan(data.uid, data.productId);
    } else {
      await solutions.activatePlan({
        uid: data.uid,
        productId: data.productId,
        planId: data.planId,
        period: data.period,
        reference: `admin:${user.uid}`,
      });
    }
    return solutions.getEntitlement(data.uid, data.productId);
  });
