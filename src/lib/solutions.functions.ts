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

/**
 * Run a TruthGuard AI fact check. TruthGuard is billed from shared credits:
 * measured provider tokens × the server-selected mode multiplier (Deep
 * Evidence Sweep = admin "deep" multiplier, default 3×) plus the web-search
 * rate per unique returned website (default 0.6). Historical paid TruthGuard
 * subscribers stay covered by their plan until it ends. The browser only sends
 * the claim and whether Deep Evidence is on — never a price.
 */
export const runTruthCheck = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, claim: z.string().trim().min(8).max(4000), deep: z.boolean().optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    const user = await requireUser(data.idToken);
    const [solutions, truthguard, guard, credits] = await Promise.all([
      import("./solutions.server"),
      import("./truthguard.server"),
      import("./guard.server"),
      import("./credits.server"),
    ]);

    // Abuse guard: evidence sweeps hit paid search APIs.
    await guard.enforceRateLimit("truthguard-check", user.uid, 20, 60_000);

    const deep = data.deep === true;
    const current = await solutions.getEntitlement(user.uid, "truthguard", user.isAdmin);
    const legacyCovered = user.isAdmin || (current.active && current.planId !== "free");
    // Historical subscribers keep the allowance they paid for; everyone else uses credits.
    const entitlement = legacyCovered ? await solutions.consumeCheck(user.uid, "truthguard", user.isAdmin) : current;

    if (!legacyCovered) {
      const balance = await credits.getBalance(user.uid);
      if (!(balance.total > 0)) throw new Error(credits.INSUFFICIENT_CREDITS_MESSAGE);
    }

    const meter = { inputTokens: 0, outputTokens: 0, model: "", provider: "", uniqueSites: 0 };
    let result;
    try {
      result = await truthguard.factCheck({ claim: data.claim, depth: deep ? "deep" : "standard", meter });
    } catch (error) {
      // Nothing was produced — give the allowance back and charge nothing.
      if (legacyCovered && !user.isAdmin) await solutions.refundCheck(user.uid, "truthguard");
      throw error;
    }

    let creditsCharged = 0;
    let pricingMode: "standard" | "deep" = deep ? "deep" : "standard";
    let modeMultiplier = 1;
    if (!legacyCovered) {
      const requestId = `truthguard_${user.uid}_${Date.now().toString(36)}`;
      let tokenCredits = 0;
      let searchCredits = 0;
      let ruleVersion = "unreported";
      try {
        if (meter.inputTokens > 0 || meter.outputTokens > 0) {
          const { priceProviderTokens } = await import("./usage-billing.server");
          const priceFor = (feature: string) => priceProviderTokens({
            model: meter.model, provider: meter.provider, feature, customerClass: "paid",
            inputTokens: meter.inputTokens, outputTokens: meter.outputTokens,
            consumerFeature: "truth_guard", pricingMode,
          });
          const priced = await priceFor("truthguard").catch(() => priceFor("chat"));
          tokenCredits = priced.credits;
          modeMultiplier = priced.modeMultiplier;
          ruleVersion = priced.ruleVersion;
        }
        if (meter.uniqueSites > 0) {
          const { chargeForGeneration } = await import("./token-pricing.server");
          const { WEB_SEARCH_OPERATION } = await import("./search.server");
          searchCredits = (await chargeForGeneration(WEB_SEARCH_OPERATION, meter.uniqueSites)).credits;
        }
      } catch (error) {
        console.error("[truthguard] pricing failed; check not charged", error);
      }
      const total = Math.max(0, tokenCredits + searchCredits);
      if (total > 0) {
        const balance = await credits.getBalance(user.uid);
        // Never take more than the account holds for an answer already produced.
        const charge = Math.min(total, Math.max(0, balance.total));
        if (charge > 0) {
          await credits.spendCredits({
            uid: user.uid,
            feature: "truthguard",
            credits: charge,
            type: "usage",
            note: deep ? "TruthGuard Deep Evidence Sweep" : "TruthGuard check",
            metadata: {
              inputTokens: meter.inputTokens, outputTokens: meter.outputTokens, model: meter.model,
              uniqueSites: meter.uniqueSites, tokenCredits, searchCredits, pricingMode, modeMultiplier, rule: ruleVersion,
            },
            requestId,
          });
          creditsCharged = charge;
        }
      }
    } else {
      pricingMode = deep ? "deep" : "standard";
    }

    const saved = await truthguard.saveCheck(user.uid, result);
    return {
      check: saved,
      entitlement,
      billing: { legacyCovered, creditsCharged, pricingMode, modeMultiplier, uniqueSites: meter.uniqueSites },
    };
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
    // TruthGuard and Life Mathis moved to shared credits: there are no new
    // consumer plan sales. Existing subscriptions keep their coverage and
    // confirmSolutionPayment still verifies payments already in flight.
    await requireUser(data.idToken);
    throw new Error("TruthGuard and Life Mathis now use your shared credits. Top up credits to keep going.");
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
