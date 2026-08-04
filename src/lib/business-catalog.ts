/**
 * Client-safe Business Plan catalogue.
 *
 * These are DEFAULTS. Live values live in Firestore at `config/businessPricing`
 * and are editable by the administrator from the admin dashboard.
 */

export type BillingCycle = "monthly" | "yearly";

/** Free trial length: 3 days on every self-serve tier and billing cycle. */
export const BUSINESS_TRIAL_DAYS = 3;
export const BUSINESS_TRIAL_DAYS_YEARLY = 3;

/**
 * Functional capability keys. Every key maps to something that actually runs in
 * the subscriber's AI Assistant Control Panel — gating is enforced server-side
 * by `hasFeature()` on each request.
 */
export type BusinessFeature =
  | "assistants"
  | "knowledge"
  | "widget"
  | "inbox"
  | "analytics_basic"
  | "channel_telegram"
  | "channel_whatsapp"
  | "channel_messenger"
  | "channel_instagram"
  | "api_access"
  | "crm"
  | "leads"
  | "booking"
  | "analytics_advanced"
  | "voice"
  | "calls"
  | "workflows"
  | "documents"
  | "departments"
  | "team_permissions"
  // Advanced differentiators
  | "multimodal"
  | "unified_memory"
  | "resolution_dashboard"
  | "ab_testing"
  | "human_handoff"
  | "proactive"
  | "industry_modules"
  | "compliance"
  | "audit_explain"
  | "forecasting"
  | "quick_deploy";

export const FEATURE_LABEL: Record<BusinessFeature, string> = {
  assistants: "AI assistants",
  knowledge: "Knowledge training",
  widget: "Website chat widget",
  inbox: "Live conversation inbox",
  analytics_basic: "Basic analytics",
  channel_telegram: "Telegram",
  channel_whatsapp: "WhatsApp Business",
  channel_messenger: "Facebook Messenger",
  channel_instagram: "Instagram",
  api_access: "API access",
  crm: "CRM integration",
  leads: "Lead capture",
  booking: "Appointment booking",
  analytics_advanced: "Advanced analytics",
  voice: "AI voice assistant",
  calls: "AI call assistant",
  workflows: "AI workflow automation",
  documents: "AI document analysis",
  departments: "Multiple departments",
  team_permissions: "Team permissions",
  multimodal: "Multimodal assistant (text + voice + vision)",
  unified_memory: "Unified cross-channel memory",
  resolution_dashboard: "Resolution transparency dashboard",
  ab_testing: "A/B testing for AI responses",
  human_handoff: "Human handoff with context transfer",
  proactive: "Proactive outreach engine",
  industry_modules: "Industry pre-trained modules",
  compliance: "Compliance modes",
  audit_explain: "Explainable AI audit trail",
  forecasting: "Usage forecasting & bill prediction",
  quick_deploy: "One-click multi-channel deploy",
};

const STARTER_FEATURES: BusinessFeature[] = [
  "assistants",
  "knowledge",
  "widget",
  "inbox",
  "analytics_basic",
  "resolution_dashboard",
  "industry_modules",
  "compliance",
  "forecasting",
  "audit_explain",
];

const PROFESSIONAL_FEATURES: BusinessFeature[] = [
  ...STARTER_FEATURES,
  "channel_telegram",
  "channel_whatsapp",
  "channel_messenger",
  "channel_instagram",
  "api_access",
  "crm",
  "leads",
  "booking",
  "analytics_advanced",
  "multimodal",
  "unified_memory",
  "human_handoff",
  "quick_deploy",
  "ab_testing",
];

const PREMIUM_FEATURES: BusinessFeature[] = [
  ...PROFESSIONAL_FEATURES,
  "voice",
  "calls",
  "workflows",
  "documents",
  "departments",
  "team_permissions",
  "proactive",
];

export const TIER_FEATURES: Record<string, BusinessFeature[]> = {
  business_starter: STARTER_FEATURES,
  business_professional: PROFESSIONAL_FEATURES,
  business_premium: PREMIUM_FEATURES,
  business_enterprise: PREMIUM_FEATURES,
};

export function hasFeature(tierId: string | null | undefined, feature: BusinessFeature): boolean {
  return (TIER_FEATURES[tierId ?? ""] ?? []).includes(feature);
}

export type BusinessLimits = {
  /** -1 means unlimited (fair usage). */
  assistants: number;
  teamMembers: number;
  messages: number;
  storageGb: number;
};

export type BusinessTier = {
  id: string;
  name: string;
  tagline: string;
  /** USD per month. */
  monthly: number;
  /** USD per year. */
  yearly: number;
  /** Enterprise: quoted per deal — no public price, "Contact sales" only. */
  custom?: boolean;
  popular?: boolean;
  enabled: boolean;
  limits: BusinessLimits;
  highlights: string[];
  features: string[];
};

export const DEFAULT_BUSINESS_TIERS: BusinessTier[] = [
  {
    id: "business_starter",
    name: "Business Starter",
    tagline: "For small teams putting their first AI assistant to work.",
    monthly: 39.99,
    yearly: 399.99,
    enabled: true,
    limits: { assistants: 1, teamMembers: 2, messages: 10_000, storageGb: 2 },
    highlights: ["1 AI Assistant", "2 Team Members", "10,000 AI messages/mo", "2 GB Storage"],
    features: [
      "Website Chat Widget",
      "FAQ Training",
      "PDF / DOCX / TXT uploads",
      "Email Support",
      "Customer Memory",
      "Conversation History",
      "Basic Analytics",
      "Basic AI Training",
      "Basic Security",
    ],
  },
  {
    id: "business_professional",
    name: "Business Professional",
    tagline: "Multi-channel AI for growing companies and sales teams.",
    monthly: 79.99,
    yearly: 799.99,
    popular: true,
    enabled: true,
    limits: { assistants: 5, teamMembers: 10, messages: 50_000, storageGb: 20 },
    highlights: ["5 AI Assistants", "10 Team Members", "50,000 AI messages/mo", "20 GB Storage"],
    features: [
      "Everything in Starter",
      "WhatsApp / Messenger / Instagram / Telegram Integration",
      "API Access",
      "CRM Integration",
      "Advanced Analytics",
      "Lead Generation",
      "Appointment Booking",
      "AI Sales Assistant",
      "AI Product Recommendation",
      "Priority Support",
    ],
  },
  {
    id: "business_premium",
    name: "Business Premium",
    tagline: "Voice, calls and automation for departments that run on AI.",
    monthly: 199.99,
    yearly: 1999.99,
    enabled: true,
    limits: { assistants: 20, teamMembers: 50, messages: 250_000, storageGb: 100 },
    highlights: [
      "20 AI Assistants",
      "50 Team Members",
      "250,000 AI messages/mo",
      "100 GB Storage",
    ],
    features: [
      "Everything in Professional",
      "Unlimited Knowledge Uploads",
      "AI Voice Assistant",
      "AI Call Assistant",
      "AI Workflow Automation",
      "AI Document Analysis",
      "Multiple Departments",
      "Team Permissions",
      "Advanced Security",
      "Premium Analytics",
      "Dedicated Onboarding",
      "Premium Support",
      "Faster AI Responses",
    ],
  },
  {
    id: "business_enterprise",
    name: "Business Enterprise",
    tagline: "Dedicated infrastructure, white label and SLA-backed support.",
    monthly: 0,
    yearly: 0,
    custom: true,
    enabled: true,
    limits: { assistants: -1, teamMembers: -1, messages: -1, storageGb: -1 },
    highlights: [
      "Unlimited AI Assistants",
      "Unlimited Team Members",
      "Unlimited messages (fair usage)",
      "Unlimited Storage",
    ],
    features: [
      "Everything in Premium",
      "Multi-Branch & Multi-Org Management",
      "Dedicated AI Servers",
      "Enterprise API",
      "White Label Branding",
      "Custom AI Models",
      "SSO",
      "Advanced Security & Compliance",
      "Dedicated Account Manager",
      "24/7 Premium Support",
      "Custom Integrations",
      "SLA Guarantee",
      "Enterprise & Executive Analytics",
      "Personalized AI Training",
      "Early Feature Access",
    ],
  },
];

export type AddonGroup =
  | "usage"
  | "storage"
  | "team"
  | "assistants"
  | "integrations"
  | "ai"
  | "support";

export const ADDON_GROUP_LABEL: Record<AddonGroup, string> = {
  usage: "AI usage",
  storage: "Storage",
  team: "Team",
  assistants: "AI assistants",
  integrations: "Integrations",
  ai: "AI features",
  support: "Support & services",
};

export type BusinessAddon = {
  id: string;
  group: AddonGroup;
  name: string;
  price: number;
  /** "mo" recurring, "once" one-time, "custom" starting price. */
  unit: "mo" | "once" | "custom";
  note?: string;
  enabled: boolean;
};

export const DEFAULT_BUSINESS_ADDONS: BusinessAddon[] = [
  { id: "msgs_10k", group: "usage", name: "+10,000 AI messages", price: 13.99, unit: "mo", enabled: true },
  { id: "msgs_50k", group: "usage", name: "+50,000 AI messages", price: 54.99, unit: "mo", enabled: true },
  { id: "msgs_100k", group: "usage", name: "+100,000 AI messages", price: 94.99, unit: "mo", enabled: true },
  { id: "msgs_unlimited", group: "usage", name: "Unlimited messages upgrade", price: 269.99, unit: "mo", note: "Fair usage", enabled: true },

  { id: "storage_10gb", group: "storage", name: "+10 GB storage", price: 6.99, unit: "mo", enabled: true },
  { id: "storage_100gb", group: "storage", name: "+100 GB storage", price: 19.99, unit: "mo", enabled: true },
  { id: "storage_1tb", group: "storage", name: "+1 TB storage", price: 69.99, unit: "mo", enabled: true },

  { id: "team_user", group: "team", name: "Extra team member", price: 9.99, unit: "mo", note: "per user", enabled: true },
  { id: "extra_assistant", group: "assistants", name: "Additional AI assistant", price: 19.99, unit: "mo", note: "each", enabled: true },

  { id: "int_whatsapp", group: "integrations", name: "WhatsApp", price: 19.99, unit: "mo", enabled: true },
  { id: "int_messenger", group: "integrations", name: "Messenger", price: 13.99, unit: "mo", enabled: true },
  { id: "int_instagram", group: "integrations", name: "Instagram", price: 13.99, unit: "mo", enabled: true },
  { id: "int_telegram", group: "integrations", name: "Telegram", price: 6.99, unit: "mo", enabled: true },
  { id: "int_slack", group: "integrations", name: "Slack", price: 13.99, unit: "mo", enabled: true },
  { id: "int_discord", group: "integrations", name: "Discord", price: 13.99, unit: "mo", enabled: true },
  { id: "int_shopify", group: "integrations", name: "Shopify", price: 26.99, unit: "mo", enabled: true },
  { id: "int_woocommerce", group: "integrations", name: "WooCommerce", price: 19.99, unit: "mo", enabled: true },
  { id: "int_wordpress", group: "integrations", name: "WordPress", price: 13.99, unit: "mo", enabled: true },
  { id: "int_zapier", group: "integrations", name: "Zapier", price: 26.99, unit: "mo", enabled: true },
  { id: "int_crm", group: "integrations", name: "CRM integration", price: 34.99, unit: "mo", enabled: true },
  { id: "int_api", group: "integrations", name: "API access", price: 34.99, unit: "mo", enabled: true },

  { id: "ai_voice", group: "ai", name: "AI Voice Assistant", price: 34.99, unit: "mo", enabled: true },
  { id: "ai_phone", group: "ai", name: "AI Phone Agent", price: 69.99, unit: "mo", enabled: true },
  { id: "ai_booking", group: "ai", name: "Appointment Booking", price: 19.99, unit: "mo", enabled: true },
  { id: "ai_sales", group: "ai", name: "Sales Automation", price: 39.99, unit: "mo", enabled: true },
  { id: "ai_marketing", group: "ai", name: "Marketing Assistant", price: 34.99, unit: "mo", enabled: true },
  { id: "ai_email", group: "ai", name: "Email Assistant", price: 19.99, unit: "mo", enabled: true },
  { id: "ai_workflow", group: "ai", name: "Workflow Automation", price: 54.99, unit: "mo", enabled: true },
  { id: "ai_docs", group: "ai", name: "Document Intelligence", price: 39.99, unit: "mo", enabled: true },

  { id: "sup_priority", group: "support", name: "Priority support", price: 34.99, unit: "mo", enabled: true },
  { id: "sup_premium", group: "support", name: "Premium support", price: 69.99, unit: "mo", enabled: true },
  { id: "sup_manager", group: "support", name: "Dedicated account manager", price: 139.99, unit: "mo", enabled: true },
  { id: "sup_setup", group: "support", name: "AI setup & training", price: 349, unit: "once", enabled: true },
  { id: "sup_migration", group: "support", name: "Data migration", price: 199, unit: "once", enabled: true },
  { id: "sup_whitelabel", group: "support", name: "White label", price: 199, unit: "mo", enabled: true },
  { id: "sup_domain", group: "support", name: "Custom domain setup", price: 69, unit: "once", enabled: true },
  { id: "sup_custom_model", group: "support", name: "Custom AI model training", price: 699, unit: "custom", enabled: true },
];

export const ANNUAL_BENEFITS = [
  "1 month free",
  "Free AI setup",
  "Free Business AI training",
  "Priority feature access",
  "Premium onboarding",
  "Annual performance report",
  "Free system health check",
  "Discounted add-ons",
];

export const BUSINESS_AUDIENCES = [
  "Companies",
  "Startups",
  "Banks",
  "Schools",
  "Hospitals",
  "Restaurants",
  "Hotels",
  "Government",
  "Churches",
  "E-commerce",
  "Support teams",
  "Enterprises",
];

export type BusinessPricingConfig = {
  currency: string;
  trialDays: number;
  trialDaysYearly?: number;
  tiers: BusinessTier[];
  addons: BusinessAddon[];
  updatedAt?: string;
};

export const DEFAULT_BUSINESS_PRICING: BusinessPricingConfig = {
  currency: "USD",
  trialDays: BUSINESS_TRIAL_DAYS,
  trialDaysYearly: BUSINESS_TRIAL_DAYS_YEARLY,
  tiers: DEFAULT_BUSINESS_TIERS,
  addons: DEFAULT_BUSINESS_ADDONS,
};

export const CYCLE_DAYS: Record<BillingCycle, number> = { monthly: 30, yearly: 365 };

/** Trial length for a billing cycle (annual trials are longer). */
export function trialDaysFor(
  pricing: Pick<BusinessPricingConfig, "trialDays" | "trialDaysYearly">,
  cycle: BillingCycle,
): number {
  if (cycle === "yearly") {
    return Math.max(0, pricing.trialDaysYearly ?? BUSINESS_TRIAL_DAYS_YEARLY);
  }
  return Math.max(0, pricing.trialDays ?? BUSINESS_TRIAL_DAYS);
}

export function usd(amount: number): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function tierPrice(tier: BusinessTier, cycle: BillingCycle): number {
  return cycle === "yearly" ? tier.yearly : tier.monthly;
}

export function yearlySavingPercent(tier: BusinessTier): number {
  if (tier.monthly <= 0) return 0;
  const full = tier.monthly * 12;
  return Math.max(0, Math.round(((full - tier.yearly) / full) * 100));
}

export function limitLabel(value: number): string {
  return value < 0 ? "Unlimited" : value.toLocaleString("en-US");
}

/** Channels a business can connect an assistant to. */
export type ChannelKind = "widget" | "telegram" | "whatsapp" | "messenger" | "instagram";

export const CHANNEL_LABEL: Record<ChannelKind, string> = {
  widget: "Website chat widget",
  telegram: "Telegram",
  whatsapp: "WhatsApp Business",
  messenger: "Facebook Messenger",
  instagram: "Instagram",
};

export const CHANNEL_FEATURE: Record<ChannelKind, BusinessFeature> = {
  widget: "widget",
  telegram: "channel_telegram",
  whatsapp: "channel_whatsapp",
  messenger: "channel_messenger",
  instagram: "channel_instagram",
};