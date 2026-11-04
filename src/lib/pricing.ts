/**
 * Client-safe credit pricing catalogue.
 *
 * These are DEFAULTS only. The live values are stored in Firestore at
 * `config/pricing` and can be edited by the administrator at any time.
 */
import { DEFAULT_QUALITY_PRICING, type QualityPricing } from "@/lib/quality-pricing";
import {
  DEFAULT_GENERATION_PRICING,
  type GenerationPricing,
} from "@/lib/generation-pricing";
import {
  DEFAULT_CAMERA_QUALITY_POLICY,
  type CameraQualityPolicy,
} from "@/lib/camera-quality";

export type FeaturePrice = {
  id: string;
  label: string;
  credits: number;
  enabled: boolean;
  category: "vision" | "image" | "media" | "builder" | "documents" | "assistant";
  unit?: string;
};

export const DEFAULT_FEATURES: FeaturePrice[] = [
  // NOTE: AI Live Camera is deliberately NOT listed here. Its per-second cost
  // has exactly one source of truth: `quality.camera` (see quality-pricing.ts).
  {
    id: "image-basic",
    label: "Basic AI Image Generation",
    credits: 20,
    enabled: true,
    category: "image",
  },
  { id: "image-hd", label: "HD Image Generation", credits: 40, enabled: true, category: "image" },
  { id: "image-4k", label: "4K Image Generation", credits: 80, enabled: true, category: "image" },
  { id: "team-member-message", label: "Team member-to-member message", credits: 0, enabled: true, category: "assistant", unit: "per message" },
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

export type ChatRequestTier = "short" | "normal" | "complex" | "veryLarge";

export type ChatRequestTierConfig = {
  id: ChatRequestTier;
  label: string;
  /** Maximum input tokens for this tier (inclusive). */
  maxInputTokens: number;
  /** Credits charged when this tier is consumed (after free allowance). */
  credits: number;
  /** Whether the tier is active. */
  enabled: boolean;
};

export const DEFAULT_CHAT_TIERS: ChatRequestTierConfig[] = [
  { id: "short", label: "Short request", maxInputTokens: 400, credits: 1, enabled: true },
  { id: "normal", label: "Normal request", maxInputTokens: 1500, credits: 2, enabled: true },
  { id: "complex", label: "Complex request", maxInputTokens: 4000, credits: 3, enabled: true },
  { id: "veryLarge", label: "Very large request", maxInputTokens: 50_000, credits: 5, enabled: true },
];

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
  imageGenerations: number;
  fileGenerations: number;
  imageAnalysis: number;
  homeworkHelp: number;
  /** Number of free AI chat requests per calendar day. Server-side source of truth. */
  dailyFreeChatRequests: number;
};

export const DEFAULT_DAILY_LIMITS: DailyLimits = {
  fileUploads: 1,
  imageGenerations: 1,
  fileGenerations: 1,
  imageAnalysis: 3,
  homeworkHelp: 3,
  dailyFreeChatRequests: 5,
};

export type CreditPackage = {
  id: string;
  name: string;
  credits: number;
  price: number;
  enabled: boolean;
  /** Legacy field kept so historical purchase records still render. */
  validityDays?: number;
};

/** Validity windows kept for historical purchase records. */
export const VALIDITY_OPTIONS: Array<{ days: number; label: string }> = [
  { days: 0, label: "Never expires" },
  { days: 1, label: "24 hours" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 365, label: "365 days" },
];

export function validityLabel(days?: number): string {
  return VALIDITY_OPTIONS.find((v) => v.days === (days ?? 0))?.label ?? `${days} days`;
}

/**
 * One-time credit add-ons. These never renew and never replace a user's
 * subscription allowance; verified purchases add credits to the permanent
 * balance. Prices are USD defaults and can be adjusted in the admin pricing config.
 */
export const DEFAULT_PACKAGES: CreditPackage[] = [
  { id: "addon-credits-25", name: "25 Credit Offer", credits: 25, price: 3.5, enabled: true, validityDays: 0 },
  { id: "addon-credits-50", name: "50 Credit Offer", credits: 50, price: 6, enabled: true, validityDays: 0 },
  { id: "addon-credits-100", name: "100 Credit Offer", credits: 100, price: 11, enabled: true, validityDays: 0 },
  { id: "addon-credits-200", name: "200 Credit Offer", credits: 200, price: 20, enabled: true, validityDays: 0 },
  { id: "addon-credits-500", name: "500 Credit Offer", credits: 500, price: 43, enabled: true, validityDays: 0 },
];

export type SubscriptionPeriod = "daily" | "weekly" | "monthly" | "yearly";

export const SUBSCRIPTION_PERIODS: SubscriptionPeriod[] = ["daily", "weekly", "monthly", "yearly"];

export const PERIOD_DAYS: Record<SubscriptionPeriod, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
  yearly: 365,
};

export const PERIOD_LABEL: Record<SubscriptionPeriod, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export const PERIOD_SHORT: Record<SubscriptionPeriod, string> = {
  daily: "/day",
  weekly: "/week",
  monthly: "/month",
  yearly: "/year",
};

/** Plain-language renewal sentence shown on every plan card. */
export const PERIOD_RENEWAL: Record<SubscriptionPeriod, string> = {
  daily: "Billed every 24 hours. The credit allowance is refreshed on each renewal.",
  weekly: "Billed every 7 days. The credit allowance is refreshed on each renewal.",
  monthly: "Billed every 30 days. The credit allowance is refreshed on each renewal.",
  yearly: "Billed once a year. The full annual credit allowance is available across the year.",
};

export type SubscriptionPlan = {
  id: string;
  /** Marketing name, e.g. "Monthly Pro". */
  name: string;
  /** Tier key unique to this plan. */
  tier: string;
  credits: number;
  period: SubscriptionPeriod;
  price: number;
  enabled: boolean;
  featured?: boolean;
  /** Short admin-editable description shown on the plan card. */
  description?: string;
  /** Only these explicit features bypass usage deductions while active. */
  includedFeatures?: string[];
};

/**
 * Subscription catalogue — DAILY, WEEKLY, MONTHLY and YEARLY only.
 *
 * A plan's stated allowance is exactly what the account receives: no bonus
 * credits, no inflated counts, no fake discounts. Yearly plans carry a real
 * annual allowance (12x the matching monthly allowance) at a genuine annual
 * price.
 */
type PlanSeed = {
  tier: string;
  name: string;
  credits: number;
  price: number;
  featured?: boolean;
  description?: string;
};

const DAILY_PLANS: PlanSeed[] = [
  {
    tier: "day-100",
    name: "Day 100",
    credits: 100,
    price: 7.99,
    featured: true,
    description: "A full day of assistant, voice and creative work.",
  },
];

const WEEKLY_PLANS: PlanSeed[] = [
  {
    tier: "week-100",
    name: "Week 100",
    credits: 100,
    price: 9.99,
    description: "Light, everyday weekly use.",
  },
  {
    tier: "week-250",
    name: "Week 250",
    credits: 250,
    price: 19.99,
    featured: true,
    description: "Regular chat, learning and voice through the week.",
  },
  {
    tier: "week-500",
    name: "Week 500",
    credits: 500,
    price: 34.99,
    description: "Creative generation and longer sessions.",
  },
  {
    tier: "week-1000",
    name: "Week 1,000",
    credits: 1000,
    price: 59.99,
    description: "Heavy studio, video and avatar work.",
  },
];

const MONTHLY_PLANS: PlanSeed[] = [
  {
    tier: "month-100",
    name: "Monthly 100",
    credits: 100,
    price: 11.99,
    description: "Everyday assistant essentials.",
  },
  {
    tier: "month-250",
    name: "Monthly 250",
    credits: 250,
    price: 24.99,
    featured: true,
    description: "Daily assistant, learning and voice.",
  },
  {
    tier: "month-500",
    name: "Monthly 500",
    credits: 500,
    price: 44.99,
    description: "Deeper reasoning plus creative generation.",
  },
  {
    tier: "month-1000",
    name: "Monthly 1,000",
    credits: 1000,
    price: 79.99,
    description: "Sustained studio, video and avatar production.",
  },
];

/** Yearly plans are recurring annual subscriptions and start at 500 credits. */
const YEARLY_PLANS: PlanSeed[] = [
  {
    tier: "year-500",
    name: "Yearly 500",
    credits: 500,
    price: 59.99,
    description: "500 credits on a yearly subscription.",
  },
  {
    tier: "year-1000",
    name: "Yearly 1,000",
    credits: 1000,
    price: 119.99,
    featured: true,
    description: "1,000 credits on a yearly subscription.",
  },
];

function seedPlans(period: SubscriptionPeriod, seeds: PlanSeed[]): SubscriptionPlan[] {
  return seeds.map((seed) => ({
    id: `sub-${seed.tier}-${period}`,
    name: seed.name,
    tier: seed.tier,
    credits: seed.credits,
    period,
    price: seed.price,
    enabled: true,
    featured: seed.featured === true,
    ...(seed.description ? { description: seed.description } : {}),
  }));
}

export const DEFAULT_SUBSCRIPTIONS: SubscriptionPlan[] = [
  ...seedPlans("daily", DAILY_PLANS),
  ...seedPlans("weekly", WEEKLY_PLANS),
  ...seedPlans("monthly", MONTHLY_PLANS),
  ...seedPlans("yearly", YEARLY_PLANS),
];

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
  /** Credits when the invitee completes their first paid transaction. */
  firstPaymentCredits: number;
  maxRewardedReferralsPerUser: number;
};

/**
 * Referral credit rewards are off: BQ Sqwad AI never grants bonus credits.
 * Referral tracking still works; the reward amounts stay at zero unless an
 * administrator deliberately changes policy.
 */
export const DEFAULT_REFERRALS: ReferralSettings = {
  enabled: false,
  signupCredits: 0,
  verifyCredits: 0,
  firstPaymentCredits: 0,
  maxRewardedReferralsPerUser: 100,
};

export type Promotion = {
  id: string;
  code: string;
  /** Percentage discount applied to a purchase, 0-100. */
  discountPercent: number;
  enabled: boolean;
  expiresAt?: string;
};

/**
 * Live Camera availability and session length only.
 *
 * The per-second cost is NOT here: `quality.camera` (quality-pricing.ts) is the
 * single authoritative source, so the admin screen, the pricing page and the
 * server-side deduction can never drift apart.
 */
export type CameraSettings = {
  maxSessionMinutes: number;
  enabled: boolean;
};

export const DEFAULT_CAMERA: CameraSettings = {
  maxSessionMinutes: 30,
  enabled: true,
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
  /** Adaptive (Smart) Live Camera quality behaviour and its guard rails. */
  cameraQuality: CameraQualityPolicy;
  /** Chat request tiers and daily free allowance. */
  chatTiers: ChatRequestTierConfig[];
  /**
   * Administrator-controlled generation credit costs (Video Creator, video
   * editing, Animation Studio, image, music, camera). Single source of truth
   * for every cost calculator and every server-side charge.
   */
  generation: GenerationPricing;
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
  cameraQuality: DEFAULT_CAMERA_QUALITY_POLICY,
  chatTiers: DEFAULT_CHAT_TIERS,
  generation: DEFAULT_GENERATION_PRICING,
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

/**
 * User-facing credit balance. Credits are metered from real AI usage, so they
 * are fractional — but users only ever see a simple number like "87.4", never
 * token math.
 */
export function formatCredits(credits: number): string {
  const safe = Math.max(0, Number.isFinite(credits) ? credits : 0);
  if (safe >= 1000) return safe.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return safe.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
