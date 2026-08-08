/**
 * Loneliness AI (companion) plan catalogue — the single source of truth for
 * companion pricing. Prices are published in USD; Paystack settles in its own
 * supported currency at checkout time.
 *
 * The Free plan is not sold: it is granted instantly, with no card and no
 * checkout, and every paid tier is unlocked only by a verified payment.
 */
import type { CompanionTierId } from "@/lib/entitlements";

export type CompanionPlan = {
  /** Billing plan id — also the `planId` used by the checkout + webhook flow. */
  id: string;
  /** Entitlement tier this plan grants. */
  tier: CompanionTierId;
  name: string;
  tagline: string;
  /** USD per month. 0 = free plan (no checkout). */
  monthly: number;
  /** USD per year (≈2 months free). 0 on the free plan. */
  yearly: number;
  highlight?: boolean;
  features: string[];
  enabled: boolean;
};

export const COMPANION_PLANS: CompanionPlan[] = [
  {
    id: "companion_free",
    tier: "free",
    name: "Companion Free",
    tagline: "Someone to talk to, at no cost.",
    monthly: 0,
    yearly: 0,
    enabled: true,
    features: ["Caring text conversation", "Choose a personality", "Daily check-in prompts"],
  },
  {
    id: "companion_basic",
    tier: "basic",
    name: "Companion Basic",
    tagline: "Your companion starts to remember you.",
    monthly: 4.99,
    yearly: 49.99,
    enabled: true,
    features: [
      "Everything in Free",
      "Companion memory you control",
      "Full conversation history",
      "Longer conversations",
    ],
  },
  {
    id: "companion_plus",
    tier: "plus",
    name: "Companion Plus",
    tagline: "Hear your companion, and choose how they look.",
    monthly: 9.99,
    yearly: 99.99,
    highlight: true,
    enabled: true,
    features: [
      "Everything in Basic",
      "Companion voice conversation",
      "Extra voice choices",
      "Avatar you choose",
    ],
  },
  {
    id: "companion_premium",
    tier: "premium",
    name: "Companion Premium",
    tagline: "Real-time, face-to-face company.",
    monthly: 19.99,
    yearly: 199.99,
    enabled: true,
    features: [
      "Everything in Plus",
      "Real-time voice conversation",
      "Animated avatar",
      "Interrupt and talk over your companion",
    ],
  },
  {
    id: "companion_ultimate",
    tier: "ultimate",
    name: "Companion Ultimate",
    tagline: "A companion that shares your whole routine.",
    monthly: 34.99,
    yearly: 349.99,
    enabled: true,
    features: [
      "Everything in Premium",
      "Advanced long-term memory",
      "Daily routines & reminders",
      "Priority response speed",
    ],
  },
];

export const COMPANION_PAID_PLANS = COMPANION_PLANS.filter((p) => p.enabled && p.monthly > 0);

export function companionPlanById(planId: string | null | undefined): CompanionPlan {
  return COMPANION_PLANS.find((p) => p.id === planId) ?? COMPANION_PLANS[0];
}

export function companionTierForPlan(planId: string | null | undefined): CompanionTierId {
  return companionPlanById(planId).tier;
}
