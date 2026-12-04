/**
 * CENTRAL PAYSTACK PLAN MAPPING — the single source of truth for every
 * recurring subscription BQ Sqwad AI sells.
 *
 * The Paystack plans already exist and are live; this file only *maps* an
 * internal BQ plan id to an existing Paystack Plan Code. Nothing here ever
 * creates a Paystack plan.
 *
 * Every amount is stored in kobo as an integer, so no payment calculation ever
 * touches a floating point value. Prices are Nigerian Naira only.
 *
 * This module is client-safe (no secrets). The browser uses it for display; the
 * server uses it as the authoritative price/plan-code source and NEVER accepts
 * an amount from the browser.
 */

export type PaystackInterval = "daily" | "weekly" | "monthly" | "quarterly" | "annually";

/** Which part of the product the subscription unlocks. */
export type PlanModule = "credits" | "business" | "education" | "companion";

/** Billing cycle used by the premium module catalogues. */
export type ModuleCycle = "monthly" | "termly" | "yearly";

export type BqPlan = {
  /** Internal BQ Sqwad AI plan id — the ONLY thing the frontend ever sends. */
  planId: string;
  name: string;
  module: PlanModule;
  category: string;
  /** Display price in Naira (whole naira). */
  priceNaira: number;
  /** Authoritative charge amount in kobo (integer). */
  amountKobo: number;
  currency: "NGN";
  /** Credit allowance granted on activation and on every renewal (credit plans). */
  credits: number;
  billingInterval: PaystackInterval;
  description: string;
  paystackPlanCode: string;
  active: boolean;
  popular: boolean;
  /** Module plans: the id inside the module catalogue that gets activated. */
  modulePlanId?: string;
  /** Module plans: the cycle the module records against. */
  moduleCycle?: ModuleCycle;
};

export const INTERVAL_DAYS: Record<PaystackInterval, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
  quarterly: 90,
  annually: 365,
};

export const INTERVAL_LABEL: Record<PaystackInterval, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly (every 3 months)",
  annually: "Yearly",
};

export const INTERVAL_SHORT: Record<PaystackInterval, string> = {
  daily: "/day",
  weekly: "/week",
  monthly: "/month",
  quarterly: "/quarter",
  annually: "/year",
};

/** Naira formatting — the currency every charge is actually settled in. */
export function formatNaira(naira: number): string {
  return `\u20A6${Math.round(naira).toLocaleString("en-NG")}`;
}

export function koboToNaira(kobo: number): number {
  return Math.round(kobo) / 100;
}

/**
 * Display-only reference rate (Naira per 1 USD).
 *
 * Prices are SHOWN in USD so the store reads the same everywhere, while the
 * authoritative charge stays the Naira/kobo amount in the plan mapping above.
 * Changing this number never changes what a customer is charged.
 */
export const NGN_PER_USD_DISPLAY = 1600;

/** USD display value of a Naira plan price. */
export function usdFor(naira: number): number {
  return Math.round((naira / NGN_PER_USD_DISPLAY) * 100) / 100;
}

/** USD formatting used by every credit-price surface. */
export function formatUsd(usd: number): string {
  return `$${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function credit(
  planId: string,
  name: string,
  credits: number,
  priceNaira: number,
  billingInterval: PaystackInterval,
  paystackPlanCode: string,
  description: string,
  popular = false,
): BqPlan {
  return {
    planId,
    name,
    module: "credits",
    category: `credits-${billingInterval}`,
    priceNaira,
    amountKobo: priceNaira * 100,
    currency: "NGN",
    credits,
    billingInterval,
    description,
    paystackPlanCode,
    active: true,
    popular,
  };
}

function modulePlan(input: {
  planId: string;
  name: string;
  module: Exclude<PlanModule, "credits">;
  category: string;
  priceNaira: number;
  billingInterval: PaystackInterval;
  paystackPlanCode: string;
  modulePlanId: string;
  moduleCycle: ModuleCycle;
  description: string;
  popular?: boolean;
}): BqPlan {
  return {
    planId: input.planId,
    name: input.name,
    module: input.module,
    category: input.category,
    priceNaira: input.priceNaira,
    amountKobo: input.priceNaira * 100,
    currency: "NGN",
    credits: 0,
    billingInterval: input.billingInterval,
    description: input.description,
    paystackPlanCode: input.paystackPlanCode,
    active: true,
    popular: input.popular === true,
    modulePlanId: input.modulePlanId,
    moduleCycle: input.moduleCycle,
  };
}

/* -------------------------------------------------------------------------- */
/* Credit subscriptions                                                       */
/* -------------------------------------------------------------------------- */

export const CREDIT_PLANS: BqPlan[] = [
  credit("credit_daily_100", "Day 100", 100, 10_900, "daily", "PLN_4lg1eo9n44jmwji",
    "A full day of assistant, voice and creative work.", true),

  credit("credit_weekly_100", "Week 100", 100, 13_607, "weekly", "PLN_4u2j397arvs63hs",
    "Light, everyday weekly use."),
  credit("credit_weekly_250", "Week 250", 250, 27_228, "weekly", "PLN_hcjtz9g1pohojxe",
    "Regular chat, learning and voice through the week.", true),
  credit("credit_weekly_500", "Week 500", 500, 47_658, "weekly", "PLN_tivdpgres6epbyw",
    "Creative generation and longer sessions."),
  credit("credit_weekly_1000", "Week 1,000", 1000, 81_710, "weekly", "PLN_c9l191cnctdsbts",
    "Heavy studio, video and avatar work."),

  credit("credit_monthly_100", "Monthly 100", 100, 16_331, "monthly", "PLN_d0h2locpsa43wyh",
    "Everyday assistant essentials."),
  credit("credit_monthly_250", "Monthly 250", 250, 34_038, "monthly", "PLN_lvjfn8giwcp1nyr",
    "Daily assistant, learning and voice.", true),
  credit("credit_monthly_500", "Monthly 500", 500, 61_279, "monthly", "PLN_8y4rq9eotjktoqe",
    "Deeper reasoning plus creative generation."),
  credit("credit_monthly_1000", "Monthly 1,000", 1000, 108_951, "monthly", "PLN_cqxqtulikmhif0f",
    "Sustained studio, video and avatar production."),

  // Yearly = monthly x 12 x 0.83 (Naira, rounded) and grants 12x the monthly
  // credits on every yearly renewal. Same rule as the Google Play catalog.
  credit("credit_yearly_100_v2", "Yearly 100", 1200, 162_657, "annually", "PLN_t2ld1olib6ayn65",
    "100 credits a month: 1,200 credits a year, billed yearly."),
  credit("credit_yearly_250_v2", "Yearly 250", 3000, 339_018, "annually", "PLN_yh6k7udm7hfodkk",
    "250 credits a month: 3,000 credits a year, billed yearly.", true),
  credit("credit_yearly_500_v2", "Yearly 500", 6000, 610_339, "annually", "PLN_6i7lom9xh9l4gdx",
    "500 credits a month: 6,000 credits a year, billed yearly."),
  credit("credit_yearly_1000_v2", "Yearly 1,000", 12000, 1_085_152, "annually", "PLN_zkec5eoq54f5uyo",
    "1,000 credits a month: 12,000 credits a year, billed yearly."),
];

/** Yearly Naira price for a monthly Naira price: monthly x 12 x 0.83, rounded. */
export function yearlyNairaFromMonthly(monthlyNaira: number): number {
  return Math.round(monthlyNaira * 12 * 0.83);
}

/* -------------------------------------------------------------------------- */
/* Business subscriptions                                                     */
/* -------------------------------------------------------------------------- */

export const BUSINESS_PLANS: BqPlan[] = [
  modulePlan({ planId: "business_starter_monthly", name: "Business Starter", module: "business",
    category: "business-monthly", priceNaira: 40_848, billingInterval: "monthly",
    paystackPlanCode: "PLN_y1lhuksw1vs8x8m", modulePlanId: "business_starter",
    moduleCycle: "monthly", description: "One assistant, website widget and core channels." }),
  modulePlan({ planId: "business_basic_monthly", name: "Business Basic", module: "business",
    category: "business-monthly", priceNaira: 81_710, billingInterval: "monthly",
    paystackPlanCode: "PLN_igfwlaxg7pypmag", modulePlanId: "business_basic",
    moduleCycle: "monthly", description: "Growing teams with more conversations and channels." }),
  modulePlan({ planId: "business_standard_monthly", name: "Business Standard", module: "business",
    category: "business-monthly", priceNaira: 136_192, billingInterval: "monthly",
    paystackPlanCode: "PLN_vlvfo3sd7rt95ox", modulePlanId: "business_standard",
    moduleCycle: "monthly", description: "Multi-assistant deployments with deeper knowledge." }),
  modulePlan({ planId: "business_professional_monthly", name: "Business Professional",
    module: "business", category: "business-monthly", priceNaira: 245_157,
    billingInterval: "monthly", paystackPlanCode: "PLN_pyyffm7797kj2q6",
    modulePlanId: "business_professional", moduleCycle: "monthly",
    description: "High volume support with advanced controls." }),
  modulePlan({ planId: "business_premium_monthly", name: "Business", module: "business",
    category: "business-monthly", priceNaira: 408_604, billingInterval: "monthly",
    paystackPlanCode: "PLN_fgt40vqx2x2gvcw", modulePlanId: "business_premium",
    moduleCycle: "monthly", description: "The full business platform for busy operations.",
    popular: true }),

  // Yearly = monthly x 12 x 0.83 (Naira, rounded).
  modulePlan({ planId: "business_starter_yearly_v2", name: "Business Starter", module: "business",
    category: "business-yearly", priceNaira: 406_846, billingInterval: "annually",
    paystackPlanCode: "PLN_a29pw5lqcq4lfde", modulePlanId: "business_starter",
    moduleCycle: "yearly", description: "One assistant, billed yearly." }),
  modulePlan({ planId: "business_basic_yearly_v2", name: "Business Basic", module: "business",
    category: "business-yearly", priceNaira: 813_832, billingInterval: "annually",
    paystackPlanCode: "PLN_revfmveeqiju2k7", modulePlanId: "business_basic",
    moduleCycle: "yearly", description: "Growing teams, billed yearly." }),
  modulePlan({ planId: "business_standard_yearly_v2", name: "Business Standard", module: "business",
    category: "business-yearly", priceNaira: 1_356_472, billingInterval: "annually",
    paystackPlanCode: "PLN_ji07s0qplp0tdi3", modulePlanId: "business_standard",
    moduleCycle: "yearly", description: "Multi-assistant deployments, billed yearly." }),
  modulePlan({ planId: "business_professional_yearly_v2", name: "Business Professional",
    module: "business", category: "business-yearly", priceNaira: 2_441_764,
    billingInterval: "annually", paystackPlanCode: "PLN_94nsxiohe6lvz4y",
    modulePlanId: "business_professional", moduleCycle: "yearly",
    description: "High volume support, billed yearly." }),
  modulePlan({ planId: "business_premium_yearly_v2", name: "Business", module: "business",
    category: "business-yearly", priceNaira: 4_069_696, billingInterval: "annually",
    paystackPlanCode: "PLN_5sfu3dkd16f2cyj", modulePlanId: "business_premium",
    moduleCycle: "yearly", description: "The full business platform, billed yearly.",
    popular: true }),
];

/**
 * Business Enterprise and Business Ultimate are deliberately NOT mapped: no
 * Paystack Plan Code was confirmed for them and a code must never be invented.
 * They stay on the contact-sales path.
 */
export const UNMAPPED_MODULE_PLANS = ["business_super_premium", "business_enterprise"] as const;

/* -------------------------------------------------------------------------- */
/* BQ Sqwad Learning                                                          */
/* -------------------------------------------------------------------------- */

export const LEARNING_SUBSCRIPTION_PLANS: BqPlan[] = [
  modulePlan({ planId: "learning_explorer_monthly", name: "BQ Sqwad Learning - Explorer",
    module: "education", category: "learning-monthly", priceNaira: 2_384,
    billingInterval: "monthly", paystackPlanCode: "PLN_pv5wch781sq1asr",
    modulePlanId: "explorer", moduleCycle: "monthly", description: "Try every subject, one learner." }),
  modulePlan({ planId: "learning_scholar_monthly", name: "BQ Sqwad Learning - Scholar",
    module: "education", category: "learning-monthly", priceNaira: 7_151,
    billingInterval: "monthly", paystackPlanCode: "PLN_jg5s9rg53e63bd2",
    modulePlanId: "scholar", moduleCycle: "monthly", description: "One learner going all in.",
    popular: true }),
  modulePlan({ planId: "learning_academy_monthly", name: "BQ Sqwad Learning - Family Academy",
    module: "education", category: "learning-monthly", priceNaira: 14_302,
    billingInterval: "monthly", paystackPlanCode: "PLN_rl08gfcfmcks1is",
    modulePlanId: "academy", moduleCycle: "monthly", description: "Up to 5 learners, one bill." }),
  modulePlan({ planId: "learning_school_monthly", name: "BQ Sqwad Learning - School & Tutor",
    module: "education", category: "learning-monthly", priceNaira: 85_810,
    billingInterval: "monthly", paystackPlanCode: "PLN_8c8veop9e1bu038",
    modulePlanId: "school", moduleCycle: "monthly", description: "Classrooms, teachers and reporting." }),

  // Paystack created the "Term" plans as QUARTERLY, so that is what we show.
  modulePlan({ planId: "learning_explorer_term", name: "BQ Sqwad Learning - Explorer Term",
    module: "education", category: "learning-term", priceNaira: 7_628,
    billingInterval: "quarterly", paystackPlanCode: "PLN_hw3441lz8q9599y",
    modulePlanId: "explorer", moduleCycle: "termly", description: "Explorer, billed every 3 months." }),
  modulePlan({ planId: "learning_scholar_term", name: "BQ Sqwad Learning - Scholar Term",
    module: "education", category: "learning-term", priceNaira: 23_836,
    billingInterval: "quarterly", paystackPlanCode: "PLN_eraglonb2l2mrrw",
    modulePlanId: "scholar", moduleCycle: "termly", description: "Scholar, billed every 3 months.",
    popular: true }),
  modulePlan({ planId: "learning_academy_term", name: "BQ Sqwad Learning - Family Academy Term",
    module: "education", category: "learning-term", priceNaira: 47_672,
    billingInterval: "quarterly", paystackPlanCode: "PLN_w65xjk8qu0ae677",
    modulePlanId: "academy", moduleCycle: "termly", description: "Family Academy, billed every 3 months." }),
  modulePlan({ planId: "learning_school_term", name: "BQ Sqwad Learning - School & Tutor Term",
    module: "education", category: "learning-term", priceNaira: 286_033,
    billingInterval: "quarterly", paystackPlanCode: "PLN_su9kfjua1y586rn",
    modulePlanId: "school", moduleCycle: "termly", description: "School & Tutor, billed every 3 months." }),

  modulePlan({ planId: "learning_explorer_yearly", name: "BQ Sqwad Learning - Explorer Yearly",
    module: "education", category: "learning-yearly", priceNaira: 28_603,
    billingInterval: "annually", paystackPlanCode: "PLN_gbz9e2zh5m6lk0u",
    modulePlanId: "explorer", moduleCycle: "yearly", description: "Explorer, billed yearly." }),
  modulePlan({ planId: "learning_scholar_yearly", name: "BQ Sqwad Learning - Scholar Yearly",
    module: "education", category: "learning-yearly", priceNaira: 61_974,
    billingInterval: "annually", paystackPlanCode: "PLN_00i8nm6uj82kv1d",
    modulePlanId: "scholar", moduleCycle: "yearly", description: "Scholar, billed yearly.",
    popular: true }),
  modulePlan({ planId: "learning_academy_yearly", name: "BQ Sqwad Learning - Family Academy Yearly",
    module: "education", category: "learning-yearly", priceNaira: 123_947,
    billingInterval: "annually", paystackPlanCode: "PLN_a0fidgb6k91qss8",
    modulePlanId: "academy", moduleCycle: "yearly", description: "Family Academy, billed yearly." }),
  modulePlan({ planId: "learning_school_yearly", name: "BQ Sqwad Learning - School & Tutor Yearly",
    module: "education", category: "learning-yearly", priceNaira: 858_098,
    billingInterval: "annually", paystackPlanCode: "PLN_mec1rg8ig4qklbv",
    modulePlanId: "school", moduleCycle: "yearly", description: "School & Tutor, billed yearly." }),
];

/* -------------------------------------------------------------------------- */
/* Loneliness AI (companion)                                                  */
/* -------------------------------------------------------------------------- */

export const COMPANION_SUBSCRIPTION_PLANS: BqPlan[] = [
  modulePlan({ planId: "companion_basic_monthly", name: "Companion Basic", module: "companion",
    category: "companion-monthly", priceNaira: 6_797, billingInterval: "monthly",
    paystackPlanCode: "PLN_baikmaz8jiciix4", modulePlanId: "companion_basic",
    moduleCycle: "monthly", description: "Daily company and check-ins." }),
  modulePlan({ planId: "companion_plus_monthly", name: "Companion Plus", module: "companion",
    category: "companion-monthly", priceNaira: 13_607, billingInterval: "monthly",
    paystackPlanCode: "PLN_nx4osmtdifp4e6h", modulePlanId: "companion_plus",
    moduleCycle: "monthly", description: "Longer conversations and voice.", popular: true }),
  modulePlan({ planId: "companion_premium_monthly", name: "Companion Premium", module: "companion",
    category: "companion-monthly", priceNaira: 27_228, billingInterval: "monthly",
    paystackPlanCode: "PLN_aaouh0meuk8smfx", modulePlanId: "companion_premium",
    moduleCycle: "monthly", description: "Deeper memory and richer voice presence." }),
  modulePlan({ planId: "companion_ultimate_monthly", name: "Companion Ultimate", module: "companion",
    category: "companion-monthly", priceNaira: 47_658, billingInterval: "monthly",
    paystackPlanCode: "PLN_m9n1cawgxird9h3", modulePlanId: "companion_ultimate",
    moduleCycle: "monthly", description: "Everything, always available." }),
];

/**
 * RETIRED yearly plans (wrong yearly maths). Never sold again. Kept only so
 * existing subscribers on these Paystack plan codes still resolve, renew and
 * receive exactly what they originally bought. Listed LAST so module lookups
 * always prefer the current plans above.
 */
export const LEGACY_YEARLY_PLANS: BqPlan[] = [
  credit("credit_yearly_500", "Yearly 500 (legacy)", 500, 81_710, "annually", "PLN_btlsg8o58lhcvzw",
    "500 credits on a yearly subscription."),
  credit("credit_yearly_1000", "Yearly 1,000 (legacy)", 1000, 163_434, "annually", "PLN_namy469jo1x57da",
    "1,000 credits on a yearly subscription."),
  modulePlan({ planId: "business_starter_yearly", name: "Business Starter", module: "business",
    category: "business-yearly", priceNaira: 408_604, billingInterval: "annually",
    paystackPlanCode: "PLN_jzykbs80rkyfxz0", modulePlanId: "business_starter",
    moduleCycle: "yearly", description: "One assistant, billed yearly." }),
  modulePlan({ planId: "business_basic_yearly", name: "Business Basic", module: "business",
    category: "business-yearly", priceNaira: 817_222, billingInterval: "annually",
    paystackPlanCode: "PLN_3upengwixptu31u", modulePlanId: "business_basic",
    moduleCycle: "yearly", description: "Growing teams, billed yearly." }),
  modulePlan({ planId: "business_standard_yearly", name: "Business Standard", module: "business",
    category: "business-yearly", priceNaira: 1_362_046, billingInterval: "annually",
    paystackPlanCode: "PLN_cqb86cx2kgb4ior", modulePlanId: "business_standard",
    moduleCycle: "yearly", description: "Multi-assistant deployments, billed yearly." }),
  modulePlan({ planId: "business_professional_yearly", name: "Business Professional",
    module: "business", category: "business-yearly", priceNaira: 2_451_694,
    billingInterval: "annually", paystackPlanCode: "PLN_x1vyb3gg0gcuyqj",
    modulePlanId: "business_professional", moduleCycle: "yearly",
    description: "High volume support, billed yearly." }),
  modulePlan({ planId: "business_premium_yearly", name: "Business", module: "business",
    category: "business-yearly", priceNaira: 4_086_166, billingInterval: "annually",
    paystackPlanCode: "PLN_wq4djvqnzvppsu1", modulePlanId: "business_premium",
    moduleCycle: "yearly", description: "The full business platform, billed yearly.",
    popular: true }),
];

/**
 * Every Paystack plan ever sold, including retired consumer subscriptions.
 * Used only to resolve historical orders, renewals and webhooks so existing
 * subscribers keep the access they paid for. Never use this list to offer a
 * plan for sale.
 */
export const ALL_HISTORICAL_PLANS: BqPlan[] = [
  ...CREDIT_PLANS,
  ...BUSINESS_PLANS,
  ...LEARNING_SUBSCRIPTION_PLANS,
  ...COMPANION_SUBSCRIPTION_PLANS,
  ...LEGACY_YEARLY_PLANS,
];

/** Modules that are no longer sold as subscriptions; usage is billed in credits. */
export const RETIRED_CONSUMER_MODULES: ReadonlySet<PlanModule> = new Set<PlanModule>([
  "education",
  "companion",
] as PlanModule[]);

/**
 * Plans currently offered for new purchase: credit subscriptions and Business
 * tiers only. Consumer feature plans (Learning, Companion, TruthGuard, Life
 * Mathis, Frontier) were retired in favour of the shared credit balance.
 * Free plans are absent on purpose: a zero never goes to Paystack.
 */
export const BQ_PLANS: BqPlan[] = [...CREDIT_PLANS, ...BUSINESS_PLANS];

/**
 * Resolves any plan, including retired ones, for fulfilment of an existing
 * order, renewal or webhook. Do not use for new checkout.
 */
export function planById(planId: string, overrides: BqPlan[] = []): BqPlan | null {
  const base = ALL_HISTORICAL_PLANS.find((p) => p.planId === planId && p.active) ?? null;
  const override = overrides.find(o => o.planId === planId);
  return override ? { ...base, ...override } : base;
}

/** Resolves a plan that can be bought today. Returns null for retired plans. */
export function sellablePlanById(planId: string): BqPlan | null {
  return BQ_PLANS.find((p) => p.planId === planId && p.active) ?? null;
}

export function isRetiredConsumerModule(module: string): boolean {
  return RETIRED_CONSUMER_MODULES.has(module as PlanModule);
}

export function planByPaystackCode(code: string): BqPlan | null {
  const wanted = code.trim();
  return ALL_HISTORICAL_PLANS.find((p) => p.paystackPlanCode === wanted) ?? null;
}

/**
 * Finds the mapped plan for a premium module plan + cycle, if one exists.
 * Includes retired modules so renewals of existing subscriptions still map;
 * checkout callers must reject retired modules before calling this.
 */
export function planForModule(
  module: Exclude<PlanModule, "credits">,
  modulePlanId: string,
  cycle: ModuleCycle,
): BqPlan | null {
  return (
    ALL_HISTORICAL_PLANS.find(
      (p) =>
        p.module === module &&
        p.modulePlanId === modulePlanId &&
        p.moduleCycle === cycle &&
        p.active,
    ) ?? null
  );
}

/** Credit plans for one of the four pricing tabs. */
export function creditPlansFor(tab: "daily" | "weekly" | "monthly" | "yearly"): BqPlan[] {
  const interval: PaystackInterval = tab === "yearly" ? "annually" : tab;
  return CREDIT_PLANS.filter((p) => p.active && p.billingInterval === interval);
}

/** Plain-language renewal sentence for a plan card. */
export function renewalSentence(plan: BqPlan): string {
  const every: Record<PaystackInterval, string> = {
    daily: "every 24 hours",
    weekly: "every 7 days",
    monthly: "every month",
    quarterly: "every 3 months",
    annually: "every year",
  };
  return `Auto-renews ${every[plan.billingInterval]} at ${formatNaira(plan.priceNaira)}. Cancel auto-renewal any time.`;
}
