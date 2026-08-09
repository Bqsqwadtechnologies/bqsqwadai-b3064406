/**
 * BQ Sqwad AI — specialist "Global Problem Solver" products (client-safe).
 *
 * Each product is sold as its own small subscription, independent of the
 * personal credit balance, the Business plan and BQ Sqwad Learning. Plan ids
 * and monthly check allowances mean the same thing on the marketing page, in
 * the product dashboard and in the server entitlement checks.
 */

export type SolutionPlanId = "free" | "plus" | "pro" | "team";
export type SolutionPeriod = "monthly" | "yearly";

export type SolutionPlan = {
  id: SolutionPlanId;
  name: string;
  tagline: string;
  /** Price in the platform base currency, per month. 0 = free tier. */
  monthly: number;
  /** Checks / analyses allowed per calendar month. -1 = fair-usage unlimited. */
  checksPerMonth: number;
  features: string[];
  highlight?: boolean;
};

export type SolutionProduct = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  /** Emoji badge used in tiles and headers. */
  icon: string;
  /** Route path, when the product has a live dashboard. */
  path?: string;
  live: boolean;
  plans: SolutionPlan[];
};

const YEARLY_DISCOUNT = 0.17;

/** Yearly price with the advertised 17% saving, rounded to 2dp. */
export function yearlyPrice(monthly: number): number {
  if (monthly <= 0) return 0;
  return Math.round(monthly * 12 * (1 - YEARLY_DISCOUNT) * 100) / 100;
}

export function priceFor(plan: SolutionPlan, period: SolutionPeriod): number {
  return period === "yearly" ? yearlyPrice(plan.monthly) : plan.monthly;
}

const TRUTHGUARD_PLANS: SolutionPlan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Try it out",
    monthly: 0,
    checksPerMonth: 5,
    features: [
      "5 fact checks per month",
      "Verdict, confidence score and plain-English explanation",
      "Up to 3 cited sources per check",
    ],
  },
  {
    id: "plus",
    name: "TruthGuard Plus",
    tagline: "For everyday readers",
    monthly: 4.99,
    checksPerMonth: 150,
    features: [
      "150 fact checks per month",
      "Live web evidence with source reliability notes",
      "Manipulation and bias signals",
      "Full check history you can revisit",
    ],
    highlight: true,
  },
  {
    id: "pro",
    name: "TruthGuard Pro",
    tagline: "Journalists and researchers",
    monthly: 14.99,
    checksPerMonth: 1000,
    features: [
      "1,000 fact checks per month",
      "Deep evidence sweep (more sources per claim)",
      "Claim breakdown for long articles and posts",
      "Export-ready verdict summaries",
      "Priority processing",
    ],
  },
  {
    id: "team",
    name: "TruthGuard Team",
    tagline: "Newsrooms and organisations",
    monthly: 49.99,
    checksPerMonth: -1,
    features: [
      "Fair-usage unlimited checks",
      "Everything in Pro",
      "Shared organisation history",
      "Priority support from hello@bqsqwadai.com",
    ],
  },
];

const LIFEMATTERS_PLANS: SolutionPlan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Ask a few real questions",
    monthly: 0,
    checksPerMonth: 10,
    features: [
      "10 Life Matters conversations per month",
      "Structured guidance: situation, options, risks, next steps",
      "Grounded in the published BQ Sqwad Life Matters knowledge",
    ],
  },
  {
    id: "plus",
    name: "Life Matters Plus",
    tagline: "For everyday decisions",
    monthly: 6.99,
    checksPerMonth: 200,
    features: [
      "200 Life Matters conversations per month",
      "Deep Life Analysis for complex situations",
      "Saved insights and full conversation history",
      "Multi-perspective answers (practical, emotional, ethical, long-term)",
    ],
    highlight: true,
  },
  {
    id: "pro",
    name: "Life Matters Pro",
    tagline: "For serious personal work",
    monthly: 14.99,
    checksPerMonth: 1000,
    features: [
      "1,000 Life Matters conversations per month",
      "Unlimited Deep Life Analysis",
      "Life coaching plans: goals, habits, study, career, finance",
      "Priority processing",
    ],
  },
  {
    id: "team",
    name: "Life Matters Circle",
    tagline: "Families, mentors and groups",
    monthly: 29.99,
    checksPerMonth: -1,
    features: [
      "Fair-usage unlimited conversations",
      "Everything in Pro",
      "Shared frameworks and saved insights",
      "Priority support from hello@bqsqwadai.com",
    ],
  },
];

export const SOLUTION_PRODUCTS: SolutionProduct[] = [
  {
    id: "truthguard",
    name: "TruthGuard AI",
    tagline: "Know what is true, in seconds.",
    description:
      "Paste a claim, headline, message or article and TruthGuard AI checks it against live web evidence, then explains its verdict with cited sources, a confidence score and the manipulation signals it spotted.",
    icon: "🛡️",
    path: "/truthguard",
    live: true,
    plans: TRUTHGUARD_PLANS,
  },
  {
    id: "lifematters",
    name: "Life Matters AI",
    tagline: "Think clearly about real life.",
    description:
      "Life Matters AI helps you think through real decisions and difficult situations — relationships, family, career, education, money, leadership, purpose and deeper questions — grounded in the BQ Sqwad Life Matters knowledge library.",
    icon: "🧭",
    path: "/lifematters",
    live: true,
    plans: LIFEMATTERS_PLANS,
  },
];

export function productById(id: string): SolutionProduct | undefined {
  return SOLUTION_PRODUCTS.find((p) => p.id === id);
}

export function planById(productId: string, planId: string): SolutionPlan | undefined {
  return productById(productId)?.plans.find((p) => p.id === planId);
}

export const SOLUTION_PLAN_IDS = ["free", "plus", "pro", "team"] as const;

/** Highest plan first — used when ranking or comparing entitlements. */
export function planRank(planId: string): number {
  return Math.max(0, SOLUTION_PLAN_IDS.indexOf(planId as SolutionPlanId));
}
