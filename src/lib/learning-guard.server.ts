/**
 * Server-only helpers shared by the BQ Sqwad Learning server functions.
 *
 * Kept out of `learning.functions.ts` on purpose: modules that declare
 * `createServerFn` are split at build time, so sibling runtime helpers there
 * disappear from the handler bundle.
 */
import { verifyIdToken, type VerifiedUser } from "./firebase-admin.server";

export async function requireUser(idToken: string): Promise<VerifiedUser> {
  try {
    return await verifyIdToken(idToken);
  } catch {
    throw new Error("Your session expired. Please sign in again.");
  }
}

export async function callerIp(): Promise<string | null> {
  try {
    const { getRequestIP } = await import("@tanstack/react-start/server");
    return getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    return null;
  }
}

export async function callerCountry(): Promise<string | null> {
  try {
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    return getRequestHeader("cf-ipcountry") ?? null;
  } catch {
    return null;
  }
}

/** Plans priced for the caller's region, safe to send to the browser. */
export async function pricedPlans(country: string | null) {
  const { LEARNING_PLANS, regionalPrice } = await import("./learning-catalog");
  return LEARNING_PLANS.map((plan) => ({
    id: plan.id,
    name: plan.name,
    tagline: plan.tagline,
    seats: plan.seats,
    lessonsPerDay: plan.lessonsPerDay,
    liveTeacherMinutes: plan.liveTeacherMinutes,
    features: plan.features,
    highlight: plan.highlight === true,
    price: {
      monthly: regionalPrice(plan.price.monthly, country),
      termly: regionalPrice(plan.price.termly, country),
      yearly: regionalPrice(plan.price.yearly, country),
    },
  }));
}
