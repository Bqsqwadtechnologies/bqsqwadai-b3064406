/**
 * Server-only helpers shared by the BQ Sqwad Learning server functions.
 *
 * Kept out of `learning.functions.ts` on purpose: modules that declare
 * `createServerFn` are split at build time, so sibling runtime helpers there
 * disappear from the handler bundle.
 */
import { createIsomorphicFn } from "@tanstack/react-start";
import { verifyIdToken, type VerifiedUser } from "./firebase-admin.server";

export async function requireUser(idToken: string): Promise<VerifiedUser> {
  try {
    return await verifyIdToken(idToken);
  } catch {
    throw new Error("Your session expired. Please sign in again.");
  }
}

/**
 * Request-scoped helpers. Declared isomorphic so the server-only
 * `@tanstack/react-start/server` specifier is stripped from the browser
 * bundle: this module is reachable from client code through the learning and
 * admin server functions, and the build denies that specifier in the client
 * environment. On the browser these resolve to `null`, which every caller
 * already treats as "unknown".
 */
export const callerIp = createIsomorphicFn()
  .client((): string | null => null)
  .server(async (): Promise<string | null> => {
    try {
      const { getRequestIP } = await import("@tanstack/react-start/server");
      return getRequestIP({ xForwardedFor: true }) ?? null;
    } catch {
      return null;
    }
  });

export const callerCountry = createIsomorphicFn()
  .client((): string | null => null)
  .server(async (): Promise<string | null> => {
    try {
      const { getRequestHeader } = await import("@tanstack/react-start/server");
      return getRequestHeader("cf-ipcountry") ?? null;
    } catch {
      return null;
    }
  });

/**
 * Plans priced for the caller's region, safe to send to the browser.
 *
 * Reads the admin-editable dynamic plan/region config from Firestore (via
 * `learning.server`) so price changes made in Admin Learning propagate
 * immediately, with no redeploy.
 */
export async function pricedPlans(country: string | null) {
  const learning = await import("./learning.server");
  const plans = await learning.getDynamicPlans();
  const region = await learning.getDynamicRegionMultiplier(country);
  const round = (n: number) => Math.round(n * region * 100) / 100;
  return plans.map((plan) => ({
    id: plan.id,
    name: plan.name,
    tagline: plan.tagline,
    seats: plan.seats,
    lessonsPerDay: plan.lessonsPerDay,
    liveTeacherMinutes: plan.liveTeacherMinutes,
    features: plan.features,
    highlight: plan.highlight === true,
    price: {
      monthly: plan.price.monthly <= 0 ? 0 : round(plan.price.monthly),
      termly: plan.price.termly <= 0 ? 0 : round(plan.price.termly),
      yearly: plan.price.yearly <= 0 ? 0 : round(plan.price.yearly),
    },
  }));
}

/** Premium add-on tiers priced for the caller's region, with a savings hint. */
export async function pricedPremiumTiers(country: string | null) {
  const learning = await import("./learning.server");
  const tiers = await learning.getDynamicPremiumTiers();
  const region = await learning.getDynamicRegionMultiplier(country);
  const round = (n: number) => Math.round(n * region * 100) / 100;
  return tiers.map((tier) => {
    const monthly = tier.priceAddOn.monthly <= 0 ? 0 : round(tier.priceAddOn.monthly);
    const yearly = tier.priceAddOn.yearly <= 0 ? 0 : round(tier.priceAddOn.yearly);
    const yearlySavingsPct =
      monthly > 0 && yearly > 0 ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;
    return {
      id: tier.id,
      name: tier.name,
      tagline: tier.tagline,
      capabilities: tier.capabilities,
      priceAddOn: {
        monthly,
        termly: tier.priceAddOn.termly <= 0 ? 0 : round(tier.priceAddOn.termly),
        yearly,
      },
      yearlySavingsPct,
    };
  });
}

/** Exam prep add-ons priced for the caller's region. */
export async function pricedExams(country: string | null) {
  const learning = await import("./learning.server");
  const exams = await learning.getDynamicExams();
  const region = await learning.getDynamicRegionMultiplier(country);
  const round = (n: number) => Math.round(n * region * 100) / 100;
  return exams.map((exam) => ({
    id: exam.id,
    name: exam.name,
    curriculumId: exam.curriculumId,
    description: exam.description,
    price: {
      monthly: exam.price.monthly <= 0 ? 0 : round(exam.price.monthly),
      termly: exam.price.termly <= 0 ? 0 : round(exam.price.termly),
      yearly: exam.price.yearly <= 0 ? 0 : round(exam.price.yearly),
    },
  }));
}

/** Premium capability catalogue with the admin's enable/min-tier config applied. */
export async function pricedCapabilities() {
  const { LEARNING_CAPABILITIES } = await import("./learning-catalog");
  const learning = await import("./learning.server");
  const config = await learning.getCapabilityConfig();
  return LEARNING_CAPABILITIES.map((cap) => ({
    ...cap,
    enabled: config[cap.id]?.enabled ?? true,
    minTier: config[cap.id]?.minTier ?? "plus",
  }));
}
