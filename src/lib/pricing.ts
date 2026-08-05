/**
 * Client-safe credit pricing catalogue.
 *
 * These are DEFAULTS only. The live values are stored in Firestore at
 * `config/pricing` and can be edited by the administrator at any time.
 */
import { DEFAULT_QUALITY_PRICING, type QualityPricing } from "@/lib/quality-pricing";

export type FeaturePrice = {
  id: string;
  label: string;
  credits: number;
  enabled: boolean;
  category: "vision" | "image" | "media" | "builder" | "documents" | "assistant";
  unit?: string;
};

export const DEFAULT_FEATURES: FeaturePrice[] = [
  {
    id: "live-camera",
    label: "AI Live Camera Assistant",
    credits: 0.5,
    enabled: true,
    category: "vision",
    unit: "per second",
  },
  {
    id: "image-basic",
    label: "Basic AI Image Generation",
    credits: 20,
    enabled: true,
    category: "image",
  },
  { id: "image-hd", label: "HD Image Generation", credits: 40, enabled: true, category: "image" },
  { id: "image-4k", label: "4K Image Generation", credits: 80, enabled: true, category: "image" },
  { id: "music", label: "AI Music Generation", credits: 80, enabled: true, category: "media" },
  {
    id: "video-hd",
    label: "HD Video Generation (Studio)",
    credits: 120,
    enabled: true,
    category: "media",
  },
  {
    id: "video-4k",
    label: "4K / Ultra Video Generation (Studio)",
    credits: 250,
    enabled: true,
    category: "media",
  },
  { id: "voice-clone", label: "AI Voice Cloning", credits: 150, enabled: true, category: "media" },
  { id: "avatar", label: "AI Avatar Generation", credits: 120, enabled: true, category: "media" },
  {
    id: "website",
    label: "AI Website Generator",
    credits: 250,
    enabled: true,
    category: "builder",
  },
  {
    id: "mobile-app",
    label: "AI Mobile App Generator",
    credits: 350,
    enabled: true,
    category: "builder",
  },
  {
    id: "code-large",
    label: "AI Code Generator (Large Projects)",
    credits: 80,
    enabled: true,
    category: "builder",
  },
  {
    id: "presentation",
    label: "AI Presentation Generator",
    credits: 50,
    enabled: true,
    category: "documents",
  },
  {
    id: "business-plan",
    label: "AI Business Plan Generator",
    credits: 40,
    enabled: true,
    category: "documents",
  },
  {
    id: "research",
    label: "AI Research Assistant (Advanced)",
    credits: 30,
    enabled: true,
    category: "assistant",
  },
  { id: "pdf", label: "AI PDF Generator", credits: 25, enabled: true, category: "documents" },
  { id: "resume", label: "AI Resume Generator", credits: 20, enabled: true, category: "documents" },
  { id: "logo", label: "AI Logo Generator", credits: 20, enabled: true, category: "image" },
  { id: "banner", label: "AI Banner Generator", credits: 20, enabled: true, category: "image" },
  {
    id: "social-post",
    label: "AI Social Media Post Generator",
    credits: 10,
    enabled: true,
    category: "documents",
  },
];

export type VideoTier = "basic" | "standard" | "professional" | "business";
export const VIDEO_TIERS: VideoTier[] = ["basic", "standard", "professional", "business"];
export const VIDEO_LENGTHS = [10, 30, 60] as const;

/** credits[tier][seconds] */
export type VideoPricing = Record<VideoTier, Record<string, number>>;

export const DEFAULT_VIDEO_PRICING: VideoPricing = {
  basic: { "10": 66, "30": 180, "60": 350 },
  standard: { "10": 120, "30": 330, "60": 650 },
  professional: { "10": 250, "30": 700, "60": 1400 },
  business: { "10": 500, "30": 1500, "60": 3000 },
};

export type DailyLimits = {
  fileUploads: number;
  imageAnalysis: number;
  homeworkHelp: number;
};

export const DEFAULT_DAILY_LIMITS: DailyLimits = {
  fileUploads: 3,
  imageAnalysis: 3,
  homeworkHelp: 3,
};

export type CreditPackage = {
  id: string;
  name: string;
  credits: number;
  bonus: number;
  price: number;
  enabled: boolean;
  /**
   * How long the purchased credits stay usable.
   * Omitted or 0 = never expires (default for one-time packs).
   * 1 = 24 hours, 7 = a week, 30 = a month, 365 = a year, 730 = two years.
   */
  validityDays?: number;
};

/** Validity windows the administrator can choose for a credit package. */
export const VALIDITY_OPTIONS: Array<{ days: number; label: string }> = [
  { days: 0, label: "Never expires" },
  { days: 1, label: "24 hours" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 365, label: "365 days" },
  { days: 730, label: "730 days" },
];

export function validityLabel(days?: number): string {
  return VALIDITY_OPTIONS.find((v) => v.days === (days ?? 0))?.label ?? `${days} days`;
}

/** One-time credits never expire. */
export const DEFAULT_PACKAGES: CreditPackage[] = [
  { id: "starter", name: "Starter Pack", credits: 100, bonus: 0, price: 7.99, enabled: true },
  { id: "basic", name: "Basic Pack", credits: 250, bonus: 0, price: 14.99, enabled: true },
  { id: "standard", name: "Standard Pack", credits: 500, bonus: 25, price: 29.99, enabled: true },
  {
    id: "professional",
    name: "Professional Pack",
    credits: 1000,
    bonus: 75,
    price: 59.99,
    enabled: true,
  },
  {
    id: "business",
    name: "Business Pack",
    credits: 2500,
    bonus: 250,
    price: 139.99,
    enabled: true,
  },
  {
    id: "enterprise",
    name: "Enterprise Pack",
    credits: 5000,
    bonus: 600,
    price: 269.99,
    enabled: true,
  },
  {
    id: "ultimate",
    name: "Ultimate Pack",
    credits: 10000,
    bonus: 1500,
    price: 499.99,
    enabled: true,
  },
];

export type SubscriptionPeriod = "daily" | "weekly" | "monthly" | "yearly" | "twoyear";

export const SUBSCRIPTION_PERIODS: SubscriptionPeriod[] = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "twoyear",
];

export const PERIOD_DAYS: Record<SubscriptionPeriod, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
  yearly: 365,
  twoyear: 730,
};

export const PERIOD_LABEL: Record<SubscriptionPeriod, string> = {
  daily: "Daily (24 hours)",
  weekly: "Weekly (7 days)",
  monthly: "Monthly (30 days)",
  yearly: "Yearly (365 days)",
  twoyear: "Two years (730 days)",
};

export const PERIOD_SHORT: Record<SubscriptionPeriod, string> = {
  daily: "/day",
  weekly: "/week",
  monthly: "/month",
  yearly: "/year",
  twoyear: "/2 years",
};

export type SubscriptionPlan = {
  id: string;
  /** Marketing name, e.g. "Professional Plan". */
  name: string;
  /** Tier key shared by every period of the same plan. */
  tier: string;
  credits: number;
  period: SubscriptionPeriod;
  price: number;
  enabled: boolean;
  featured?: boolean;
  /** Optional badge, e.g. "17% OFF" on yearly plans. */
  savingsLabel?: string;
};

/**
 * Premium subscription matrix: 7 tiers × daily/weekly/monthly/yearly,
 * plus a two-year option on the Enterprise and Ultimate tiers.
 * Credits are topped up every renewal and expire at the end of the period
 * (daily 24h, weekly 7d, monthly 30d, yearly 365d, two-year 730d).
 */
const SUBSCRIPTION_MATRIX: Array<{
  tier: string;
  name: string;
  credits: number;
  featured?: boolean;
  prices: Partial<Record<SubscriptionPeriod, number>>;
}> = [
  {
    tier: "starter",
    name: "Starter Plan",
    credits: 100,
    prices: { daily: 4.99, weekly: 7.99, monthly: 12.99, yearly: 69.99 },
  },
  {
    tier: "basic",
    name: "Basic Plan",
    credits: 250,
    prices: { daily: 7.99, weekly: 11.99, monthly: 17.99, yearly: 119.99 },
  },
  {
    tier: "standard",
    name: "Standard Plan",
    credits: 500,
    featured: true,
    prices: { daily: 12.99, weekly: 18.99, monthly: 27.99, yearly: 199.99 },
  },
  {
    tier: "professional",
    name: "Professional Plan",
    credits: 1000,
    prices: { daily: 19.99, weekly: 29.99, monthly: 44.99, yearly: 349.99 },
  },
  {
    tier: "business",
    name: "Business Plan",
    credits: 2500,
    prices: { daily: 39.99, weekly: 59.99, monthly: 89.99, yearly: 699.99 },
  },
  {
    tier: "enterprise",
    name: "Enterprise Plan",
    credits: 5000,
    prices: { daily: 79.99, weekly: 119.99, monthly: 179.99, yearly: 1499.99, twoyear: 2499.99 },
  },
  {
    tier: "ultimate",
    name: "Ultimate Plan",
    credits: 10000,
    prices: { daily: 149.99, weekly: 219.99, monthly: 329.99, yearly: 2499.99, twoyear: 4999.99 },
  },
];

export const DEFAULT_SUBSCRIPTIONS: SubscriptionPlan[] = SUBSCRIPTION_MATRIX.flatMap((plan) =>
  SUBSCRIPTION_PERIODS.filter((period) => typeof plan.prices[period] === "number").map(
    (period) => ({
      id: `sub-${plan.tier}-${period}`,
      name: plan.name,
      tier: plan.tier,
      credits: plan.credits,
      period,
      price: plan.prices[period] as number,
      enabled: true,
      featured: plan.featured === true,
      ...(period === "yearly" ? { savingsLabel: "17% OFF" } : {}),
    }),
  ),
);

/** Advertising is shown to free accounts only. */
export type AdSettings = {
  enabled: boolean;
  maxPerDay: number;
  placements: { chat: boolean; dashboard: boolean; store: boolean; footer: boolean };
  blockSensitiveCategories: boolean;
  estimatedCpmUsd: number;
};

export const DEFAULT_ADS: AdSettings = {
  enabled: true,
  maxPerDay: 8,
  placements: { chat: false, dashboard: true, store: true, footer: true },
  blockSensitiveCategories: true,
  estimatedCpmUsd: 1.5,
};

export type ReferralSettings = {
  enabled: boolean;
  /** Credits given to the newly registered user. */
  signupCredits: number;
  /** Credits given to the referrer once the invitee verifies their email. */
  verifyCredits: number;
  /** Bonus credits when the invitee completes their first paid transaction. */
  firstPaymentCredits: number;
  maxRewardedReferralsPerUser: number;
};

export const DEFAULT_REFERRALS: ReferralSettings = {
  enabled: true,
  signupCredits: 20,
  verifyCredits: 100,
  firstPaymentCredits: 250,
  maxRewardedReferralsPerUser: 500,
};

export type Promotion = {
  id: string;
  code: string;
  /** Percentage discount applied to a purchase, 0-100. */
  discountPercent: number;
  /** Extra credits granted on top of the purchase. */
  bonusCredits: number;
  enabled: boolean;
  expiresAt?: string;
};

export type CameraSettings = {
  creditsPerSecond: number;
  maxSessionMinutes: number;
  enabled: boolean;
  /** Multipliers applied to creditsPerSecond by capture quality. */
  qualityMultipliers: Record<"standard" | "hd" | "ultra", number>;
};

export const DEFAULT_CAMERA: CameraSettings = {
  creditsPerSecond: 0.5,
  maxSessionMinutes: 30,
  enabled: true,
  qualityMultipliers: { standard: 1, hd: 1.5, ultra: 2 },
};

export type PricingConfig = {
  features: FeaturePrice[];
  video: VideoPricing;
  maxVideoSeconds: number;
  dailyLimits: DailyLimits;
  packages: CreditPackage[];
  subscriptions: SubscriptionPlan[];
  promotions: Promotion[];
  camera: CameraSettings;
  currency: string;
  ads: AdSettings;
  referrals: ReferralSettings;
  /** Quality-tiered per-second / per-operation rates (Standard → 4K). */
  quality: QualityPricing;
  updatedAt?: string;
};

export const DEFAULT_PRICING: PricingConfig = {
  features: DEFAULT_FEATURES,
  video: DEFAULT_VIDEO_PRICING,
  maxVideoSeconds: 60,
  dailyLimits: DEFAULT_DAILY_LIMITS,
  packages: DEFAULT_PACKAGES,
  subscriptions: DEFAULT_SUBSCRIPTIONS,
  promotions: [],
  camera: DEFAULT_CAMERA,
  currency: "USD",
  ads: DEFAULT_ADS,
  referrals: DEFAULT_REFERRALS,
  quality: DEFAULT_QUALITY_PRICING,
};

export function featureCost(config: PricingConfig, featureId: string): FeaturePrice | null {
  return config.features.find((f) => f.id === featureId) ?? null;
}

export function videoCost(config: PricingConfig, tier: VideoTier, seconds: number): number {
  const table = config.video[tier] ?? DEFAULT_VIDEO_PRICING[tier];
  const exact = table[String(seconds)];
  if (typeof exact === "number") return exact;
  // Interpolate linearly from the closest defined tier price.
  const keys = Object.keys(table)
    .map(Number)
    .sort((a, b) => a - b);
  const nearest = keys.reduce(
    (best, k) => (Math.abs(k - seconds) < Math.abs(best - seconds) ? k : best),
    keys[0] ?? 10,
  );
  const perSecond = (table[String(nearest)] ?? 0) / (nearest || 1);
  return Math.ceil(perSecond * seconds);
}

export function formatPrice(amount: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}
