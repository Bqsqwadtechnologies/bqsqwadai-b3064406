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
  // Business Center (operating-system layer)
  | "vault"
  | "faq"
  | "business_plan"
  | "intelligence"
  | "agents"
  | "orchestration"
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
  | "quick_deploy"
  | "custom_voice"
  // Enterprise-reserved capabilities (§4 gating tightening).
  | "ai_studio"
  | "video_generation"
  | "video_editing"
  | "live_camera"
  | "music_generation"
  | "white_label"
  | "custom_ai_training"
  /** Owner AI Studio: design, train, version and reset an assistant. */
  | "assistant_studio";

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
  vault: "Organised Knowledge Vault",
  faq: "FAQ knowledge base",
  business_plan: "AI business plan builder",
  intelligence: "Business intelligence & health score",
  agents: "Specialised AI business agents",
  orchestration: "Multi-agent orchestration",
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
  custom_voice: "Custom cloned brand voice",
  ai_studio: "AI Studio",
  video_generation: "AI video generation",
  video_editing: "AI video editing",
  live_camera: "AI live camera",
  music_generation: "AI music generation",
  white_label: "White-label branding",
  custom_ai_training: "Custom AI training",
  assistant_studio: "AI Studio — design, train, version and reset your assistant",
};

/**
 * Tier feature lists = what the tier includes at no extra cost.
 *
 * The advanced differentiators are split three ways (see FEATURE_ADDONS):
 *  - free on every paid tier: resolution_dashboard, forecasting, quick_deploy
 *  - bundled free from a certain tier up, paid add-on below it
 *  - paid add-on on every tier (A/B testing, outreach, industry, compliance)
 */
const STARTER_FEATURES: BusinessFeature[] = [
  "assistants",
  "knowledge",
  "widget",
  "inbox",
  "analytics_basic",
  // Business Center essentials — included on every paid tier.
  "vault",
  "faq",
  "business_plan",
  // Free on every paid tier — trust differentiators, never paywalled.
  "resolution_dashboard",
  "forecasting",
  "quick_deploy",
];

const PROFESSIONAL_FEATURES: BusinessFeature[] = [
  ...STARTER_FEATURES,
  "assistant_studio",
  "channel_telegram",
  "channel_whatsapp",
  "channel_messenger",
  "channel_instagram",
  "api_access",
  "crm",
  "leads",
  "booking",
  "analytics_advanced",
  // Bundled from Professional up.
  "unified_memory",
  "human_handoff",
  "intelligence",
  "agents",
];

const PREMIUM_FEATURES: BusinessFeature[] = [
  ...PROFESSIONAL_FEATURES,
  "voice",
  "calls",
  "workflows",
  "documents",
  "departments",
  "team_permissions",
  // Bundled from Premium up.
  "multimodal",
  "audit_explain",
];

/**
 * Reserved for Business Enterprise only — never bundled below it. These are
 * the highest-cost, highest-risk capabilities (branding rights, model
 * training on customer data, unrestricted generation) so they are gated to
 * the top tier and enforced server-side by `hasFeature()` / `featureUnlocked()`.
 */
const ENTERPRISE_FEATURES: BusinessFeature[] = [
  ...PREMIUM_FEATURES,
  "ai_studio",
  // Video generation and editing are removed from the product (continuation 7.3).
  "live_camera",
  "music_generation",
  "white_label",
  "custom_ai_training",
  "orchestration",
];

export const TIER_IDS = [
  "business_starter",
  "business_basic",
  "business_standard",
  "business_professional",
  "business_premium",
  "business_super_premium",
  "business_enterprise",
] as const;

export const TIER_FEATURES: Record<string, BusinessFeature[]> = {
  business_starter: STARTER_FEATURES,
  business_basic: STARTER_FEATURES,
  business_standard: PROFESSIONAL_FEATURES,
  business_professional: PROFESSIONAL_FEATURES,
  business_premium: PREMIUM_FEATURES,
  business_super_premium: ENTERPRISE_FEATURES,
  business_enterprise: ENTERPRISE_FEATURES,
};

/** Tier-only check: true when the tier bundles the feature at no extra cost. */
export function hasFeature(tierId: string | null | undefined, feature: BusinessFeature): boolean {
  return (TIER_FEATURES[tierId ?? ""] ?? []).includes(feature);
}

/* -------------------------------------------------------------------------- */
/* Advanced differentiators: add-on pricing + entitlement                      */
/* -------------------------------------------------------------------------- */

const ALL_TIERS: string[] = [...TIER_IDS];
const PRO_PLUS: string[] = [
  "business_standard",
  "business_professional",
  "business_premium",
  "business_super_premium",
  "business_enterprise",
];
const PREMIUM_PLUS: string[] = [
  "business_premium",
  "business_super_premium",
  "business_enterprise",
];

/** Order the differentiators are presented in, matching the product spec. */
export const DIFFERENTIATORS: BusinessFeature[] = [
  "multimodal",
  "unified_memory",
  "resolution_dashboard",
  "ab_testing",
  "human_handoff",
  "proactive",
  "industry_modules",
  "compliance",
  "audit_explain",
  "forecasting",
  "quick_deploy",
];

export type FeatureAddon = {
  /** Add-on id — also the purchase planId in the billing/webhook flow. */
  id: string;
  feature: BusinessFeature;
  name: string;
  /** USD per month. */
  price: number;
  /** Sold per unit (one industry module / one compliance mode at a time). */
  perUnit?: boolean;
  /** Tiers that bundle it free. */
  includedIn: string[];
  /** Tiers allowed to use it at all (bundled or purchased). */
  availableIn: string[];
  /** Units bundled free per tier (e.g. first industry module on Premium). */
  freeUnits?: Record<string, number>;
  blurb: string;
};

export const FEATURE_ADDONS: FeatureAddon[] = [
  {
    id: "adv_multimodal",
    feature: "multimodal",
    name: "Multimodal assistant (text + voice + vision)",
    price: 39.99,
    includedIn: PREMIUM_PLUS,
    availableIn: ALL_TIERS,
    blurb:
      "One assistant that reads, sees shared photos and hears voice — with the same memory across all three in a single conversation.",
  },
  {
    id: "adv_unified_memory",
    feature: "unified_memory",
    name: "Unified cross-channel memory",
    price: 19.99,
    includedIn: PRO_PLUS,
    availableIn: ALL_TIERS,
    blurb:
      "One customer profile across widget, WhatsApp, Instagram, Messenger, Telegram and voice — the assistant already knows the earlier conversation.",
  },
  {
    id: "adv_ab_testing",
    feature: "ab_testing",
    name: "A/B testing for AI responses",
    price: 24.99,
    includedIn: [],
    availableIn: PRO_PLUS,
    blurb:
      "Run two response styles on live traffic and compare resolution rate, leads captured and satisfaction — no external analytics tool.",
  },
  {
    id: "adv_human_handoff",
    feature: "human_handoff",
    name: "Real-time human handoff with context transfer",
    price: 14.99,
    includedIn: PRO_PLUS,
    availableIn: ALL_TIERS,
    blurb:
      "Agents inherit the full multimodal history plus the AI's confidence score, so nobody asks the customer to repeat themselves.",
  },
  {
    id: "adv_proactive",
    feature: "proactive",
    name: "Proactive outreach engine",
    price: 29.99,
    includedIn: [],
    availableIn: ALL_TIERS,
    blurb:
      "Trigger-based outbound messages (abandoned cart, missed appointment, expiring subscription) on the customer's preferred channel, consent enforced server-side.",
  },
  {
    id: "adv_industry_module",
    feature: "industry_modules",
    name: "Industry pre-trained module",
    price: 19.99,
    perUnit: true,
    includedIn: [],
    availableIn: ALL_TIERS,
    freeUnits: { business_premium: 1, business_enterprise: 1 },
    blurb:
      "Day-one domain knowledge, terminology and common-question handling for banks, schools, hospitals, restaurants, hotels, churches or e-commerce. Priced per module — first module free on Premium and Enterprise.",
  },
  {
    id: "adv_compliance_mode",
    feature: "compliance",
    name: "Compliance mode",
    price: 34.99,
    perUnit: true,
    includedIn: [],
    availableIn: PRO_PLUS,
    blurb:
      "Healthcare-safe, finance-safe and other guardrails enforced at the prompt and output-filter layer — not just a UI toggle. Priced per mode.",
  },
  {
    // §5 Custom brand voice — Premium/Enterprise only, never bundled: cloning a
    // voice carries rights and consent obligations, so it is opt-in and paid.
    id: "adv_custom_voice",
    feature: "custom_voice",
    name: "Custom cloned brand voice",
    price: 49.99,
    includedIn: [],
    availableIn: PREMIUM_PLUS,
    blurb:
      "Clone your brand's own voice from a short recording and let your assistant speak with it on voice and calls. Rights and consent confirmation required.",
  },
  {
    id: "adv_audit_explain",
    feature: "audit_explain",
    name: "Explainable AI audit trail",
    price: 14.99,
    includedIn: PREMIUM_PLUS,
    availableIn: ALL_TIERS,
    blurb:
      "A plain-language reason stored for every AI action — message sent, lead qualified, booking made, workflow fired.",
  },
];

/** Differentiators that are free on every paid tier and must never be paywalled. */
export const FREE_DIFFERENTIATORS: BusinessFeature[] = [
  "resolution_dashboard",
  "forecasting",
  "quick_deploy",
];

export function featureAddon(feature: BusinessFeature): FeatureAddon | undefined {
  return FEATURE_ADDONS.find((a) => a.feature === feature);
}

export function addonById(id: string): FeatureAddon | undefined {
  return FEATURE_ADDONS.find((a) => a.id === id);
}

/** A subscriber's purchased add-on (quantity > 1 for per-unit add-ons). */
export type ActiveAddonRef = { id: string; quantity: number };

/** Free units of a per-unit add-on bundled with the tier. */
export function bundledUnits(tierId: string | null | undefined, addon: FeatureAddon): number {
  return addon.freeUnits?.[tierId ?? ""] ?? 0;
}

/** Total units of a per-unit add-on the account may use. */
export function addonUnits(
  tierId: string | null | undefined,
  feature: BusinessFeature,
  addons: ActiveAddonRef[] = [],
): number {
  const addon = featureAddon(feature);
  if (!addon) return 0;
  if (!addon.availableIn.includes(tierId ?? "")) return 0;
  const purchased = addons
    .filter((a) => a.id === addon.id)
    .reduce((sum, a) => sum + Math.max(0, a.quantity), 0);
  return bundledUnits(tierId, addon) + purchased;
}

export type EntitlementState = "included" | "purchased" | "addon" | "unavailable";

/** How the account stands on one feature: bundled, bought, buyable, or not sold. */
export function featureState(
  tierId: string | null | undefined,
  feature: BusinessFeature,
  addons: ActiveAddonRef[] = [],
): EntitlementState {
  if (hasFeature(tierId, feature)) return "included";
  const addon = featureAddon(feature);
  if (!addon) return "unavailable";
  if (!addon.availableIn.includes(tierId ?? "")) return "unavailable";
  if (addon.includedIn.includes(tierId ?? "")) return "included";
  if (bundledUnits(tierId, addon) > 0) return "included";
  if (addons.some((a) => a.id === addon.id && a.quantity > 0)) return "purchased";
  return "addon";
}

/** The single entitlement question: may this account use this feature right now? */
export function featureUnlocked(
  tierId: string | null | undefined,
  feature: BusinessFeature,
  addons: ActiveAddonRef[] = [],
): boolean {
  const state = featureState(tierId, feature, addons);
  return state === "included" || state === "purchased";
}

/** Monthly cost of the account's active add-ons — feeds the bill forecast. */
export function activeAddonMonthly(addons: ActiveAddonRef[]): number {
  const total = addons.reduce((sum, ref) => {
    const addon = addonById(ref.id);
    if (!addon) return sum;
    return sum + addon.price * Math.max(1, ref.quantity);
  }, 0);
  return Math.round(total * 100) / 100;
}

/** Human-readable price tag for a feature on a tier ("Included" / "$24.99/mo"). */
export function featurePriceLabel(
  tierId: string | null | undefined,
  feature: BusinessFeature,
): string {
  const state = featureState(tierId, feature, []);
  if (state === "included") return "Included";
  if (state === "unavailable") return "—";
  const addon = featureAddon(feature);
  if (!addon) return "—";
  return `$${addon.price.toFixed(2)}/mo${addon.perUnit ? " each" : ""}`;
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
  /** Price is a floor, shown as "Starting at". */
  startingAt?: boolean;
  /** Optional marketing badge shown on the pricing card. */
  badge?: string;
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
    monthly: 29.99,
    yearly: 299.99,
    enabled: true,
    limits: { assistants: 2, teamMembers: 5, messages: 25_000, storageGb: 20 },
    highlights: ["2 AI Assistants", "5 Team Members", "25,000 AI Messages/month", "20 GB Storage"],
    features: [
      "2 AI Assistants",
      "5 Team Members",
      "25,000 AI Messages/month",
      "20 GB Storage",
      "AI Chat",
      "File Upload",
      "Knowledge Base",
      "Website Chat Widget",
      "Email Support",
      "Analytics Dashboard",
      "Basic API Access",
    ],
  },
  {
    id: "business_basic",
    name: "Business Basic",
    tagline: "More assistants and more room as your AI starts to earn its keep.",
    monthly: 59.99,
    yearly: 599.99,
    enabled: true,
    limits: { assistants: 4, teamMembers: 10, messages: 60_000, storageGb: 50 },
    highlights: [
      "4 AI Assistants",
      "10 Team Members",
      "60,000 AI Messages/month",
      "50 GB Storage",
    ],
    features: [
      "Everything in Starter",
      "4 AI Assistants",
      "10 Team Members",
      "60,000 AI Messages/month",
      "50 GB Storage",
      "Knowledge Vault",
      "FAQ knowledge base",
      "AI Business Plan builder",
      "Email Support",
    ],
  },
  {
    id: "business_standard",
    name: "Business Standard",
    tagline: "Multi-channel AI, CRM and lead capture for busy teams.",
    monthly: 99.99,
    yearly: 999.99,
    enabled: true,
    limits: { assistants: 6, teamMembers: 15, messages: 100_000, storageGb: 75 },
    highlights: [
      "6 AI Assistants",
      "15 Team Members",
      "100,000 AI Messages/month",
      "75 GB Storage",
    ],
    features: [
      "Everything in Basic",
      "6 AI Assistants",
      "15 Team Members",
      "100,000 AI Messages/month",
      "75 GB Storage",
      "WhatsApp, Telegram, Messenger & Instagram",
      "CRM & Lead capture",
      "Appointment booking",
      "Advanced analytics",
      "REST API access",
    ],
  },
  {
    id: "business_professional",
    name: "Business Professional",
    tagline: "Multi-channel AI for growing companies and sales teams.",
    monthly: 179.99,
    yearly: 1799.99,
    enabled: true,
    limits: { assistants: 10, teamMembers: 25, messages: 150_000, storageGb: 100 },
    highlights: [
      "10 AI Assistants",
      "25 Team Members",
      "150,000 AI Messages/month",
      "100 GB Storage",
    ],
    features: [
      "Everything in Standard",
      "10 AI Assistants",
      "25 Team Members",
      "150,000 AI Messages/month",
      "100 GB Storage",
      "Live Chat",
      "WhatsApp Integration",
      "Telegram Integration",
      "Facebook Messenger Integration",
      "CRM Integration",
      "Shared Inbox",
      "Team Roles & Permissions",
      "AI Workflow Automation",
      "Custom Branding",
      "Priority Support",
      "REST API",
      "Webhooks",
    ],
  },
  {
    id: "business_premium",
    name: "Business",
    tagline: "Voice, vision and enterprise integrations for AI-run departments.",
    monthly: 299.99,
    yearly: 2999.99,
    popular: true,
    badge: "Most Popular",
    enabled: true,
    limits: { assistants: 30, teamMembers: 100, messages: 750_000, storageGb: 500 },
    highlights: [
      "30 AI Assistants",
      "100 Team Members",
      "750,000 AI Messages/month",
      "500 GB Storage",
    ],
    features: [
      "Everything in Professional",
      "30 AI Assistants",
      "100 Team Members",
      "750,000 AI Messages/month",
      "500 GB Storage",
      "Voice AI",
      "Video AI Assistant",
      "OCR Document Reading",
      "PDF Analysis",
      "Image Understanding",
      "Calendar Integration",
      "Google Workspace Integration",
      "Microsoft 365 Integration",
      "Slack Integration",
      "Advanced Analytics",
      "Multi-language Support",
      "AI Memory",
      "Custom AI Training",
      "SSO Login",
      "Audit Logs",
      "99.9% SLA",
    ],
  },
  {
    id: "business_super_premium",
    name: "Business Enterprise",
    tagline: "Omnichannel, call-centre-grade AI with dedicated infrastructure.",
    monthly: 599.99,
    yearly: 5999.99,
    startingAt: true,
    badge: "Highest Capacity",
    enabled: true,
    limits: { assistants: -1, teamMembers: -1, messages: -1, storageGb: 5120 },
    highlights: [
      "Unlimited AI Assistants",
      "Unlimited Team Members",
      "Unlimited AI Messages (Fair Usage Policy)",
      "5 TB Storage",
    ],
    features: [
      "Everything in Premium",
      "Unlimited AI Assistants",
      "Unlimited Team Members",
      "Unlimited AI Messages (Fair Usage Policy)",
      "5 TB Storage",
      "Omnichannel AI",
      "Call Center AI",
      "Phone AI",
      "Airline Booking Integration",
      "Banking Integration",
      "Insurance Integration",
      "Healthcare Integration",
      "Hotel Integration",
      "ERP Integration",
      "CRM Integration",
      "API Integration",
      "AI Voice Calls",
      "AI Video Calls",
      "Live Translation",
      "AI Agent Builder",
      "Multi-Department AI",
      "White Label",
      "Dedicated Account Manager",
      "24/7 Premium Support",
      "Priority Infrastructure",
    ],
  },
  {
    id: "business_enterprise",
    name: "Business Ultimate",
    tagline:
      "Custom pricing for Banks, Airlines, Airports, Telecom Companies, Universities, Hospitals, Governments and Global Enterprises.",
    monthly: 0,
    yearly: 0,
    custom: true,
    badge: "Custom — contact sales",
    enabled: true,
    limits: { assistants: -1, teamMembers: -1, messages: -1, storageGb: -1 },
    highlights: [
      "Unlimited Everything",
      "Private / On-Premise Deployment",
      "Dedicated GPU Infrastructure",
      "99.99% SLA",
    ],
    features: [
      "Unlimited Everything",
      "Custom AI Model Deployment",
      "Private Cloud Deployment",
      "On-Premise Deployment",
      "Zero Data Retention Option",
      "Dedicated GPU Infrastructure",
      "Enterprise Security",
      "SOC 2 Ready Architecture",
      "GDPR Support",
      "ISO 27001 Ready",
      "HIPAA Ready Architecture",
      "Custom Integrations",
      "Salesforce Integration",
      "SAP Integration",
      "Oracle Integration",
      "Microsoft Dynamics Integration",
      "ServiceNow Integration",
      "Airline Reservation Systems Integration",
      "Banking Core Systems Integration",
      "Dedicated AI Engineers",
      "Dedicated Customer Success Manager",
      "99.99% SLA",
      "24/7 Phone Support",
      "Global Deployment",
      "Custom Contract",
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
  {
    id: "msgs_10k",
    group: "usage",
    name: "+10,000 AI messages",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "msgs_50k",
    group: "usage",
    name: "+50,000 AI messages",
    price: 54.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "msgs_100k",
    group: "usage",
    name: "+100,000 AI messages",
    price: 94.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "msgs_unlimited",
    group: "usage",
    name: "Unlimited messages upgrade",
    price: 269.99,
    unit: "mo",
    note: "Fair usage",
    enabled: true,
  },

  {
    id: "storage_10gb",
    group: "storage",
    name: "+10 GB storage",
    price: 6.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "storage_100gb",
    group: "storage",
    name: "+100 GB storage",
    price: 19.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "storage_1tb",
    group: "storage",
    name: "+1 TB storage",
    price: 69.99,
    unit: "mo",
    enabled: true,
  },

  {
    id: "team_user",
    group: "team",
    name: "Extra team member",
    price: 9.99,
    unit: "mo",
    note: "per user",
    enabled: true,
  },
  {
    id: "extra_assistant",
    group: "assistants",
    name: "Additional AI assistant",
    price: 19.99,
    unit: "mo",
    note: "each",
    enabled: true,
  },

  {
    id: "int_whatsapp",
    group: "integrations",
    name: "WhatsApp",
    price: 19.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_messenger",
    group: "integrations",
    name: "Messenger",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_instagram",
    group: "integrations",
    name: "Instagram",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_telegram",
    group: "integrations",
    name: "Telegram",
    price: 6.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_slack",
    group: "integrations",
    name: "Slack",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_discord",
    group: "integrations",
    name: "Discord",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_shopify",
    group: "integrations",
    name: "Shopify",
    price: 26.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_woocommerce",
    group: "integrations",
    name: "WooCommerce",
    price: 19.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_wordpress",
    group: "integrations",
    name: "WordPress",
    price: 13.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_zapier",
    group: "integrations",
    name: "Zapier",
    price: 26.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_crm",
    group: "integrations",
    name: "CRM integration",
    price: 34.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "int_api",
    group: "integrations",
    name: "API access",
    price: 34.99,
    unit: "mo",
    enabled: true,
  },

  {
    id: "ai_voice",
    group: "ai",
    name: "AI Voice Assistant",
    price: 34.99,
    unit: "mo",
    enabled: true,
  },
  { id: "ai_phone", group: "ai", name: "AI Phone Agent", price: 69.99, unit: "mo", enabled: true },
  {
    id: "ai_booking",
    group: "ai",
    name: "Appointment Booking",
    price: 19.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "ai_sales",
    group: "ai",
    name: "Sales Automation",
    price: 39.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "ai_marketing",
    group: "ai",
    name: "Marketing Assistant",
    price: 34.99,
    unit: "mo",
    enabled: true,
  },
  { id: "ai_email", group: "ai", name: "Email Assistant", price: 19.99, unit: "mo", enabled: true },
  {
    id: "ai_workflow",
    group: "ai",
    name: "Workflow Automation",
    price: 54.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "ai_docs",
    group: "ai",
    name: "Document Intelligence",
    price: 39.99,
    unit: "mo",
    enabled: true,
  },

  {
    id: "sup_priority",
    group: "support",
    name: "Priority support",
    price: 34.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "sup_premium",
    group: "support",
    name: "Premium support",
    price: 69.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "sup_manager",
    group: "support",
    name: "Dedicated account manager",
    price: 139.99,
    unit: "mo",
    enabled: true,
  },
  {
    id: "sup_setup",
    group: "support",
    name: "AI setup & training",
    price: 349,
    unit: "once",
    enabled: true,
  },
  {
    id: "sup_migration",
    group: "support",
    name: "Data migration",
    price: 199,
    unit: "once",
    enabled: true,
  },
  {
    id: "sup_whitelabel",
    group: "support",
    name: "White label",
    price: 199,
    unit: "mo",
    enabled: true,
  },
  {
    id: "sup_domain",
    group: "support",
    name: "Custom domain setup",
    price: 69,
    unit: "once",
    enabled: true,
  },
  {
    id: "sup_custom_model",
    group: "support",
    name: "Custom AI model training",
    price: 699,
    unit: "custom",
    enabled: true,
  },
];

export const ANNUAL_BENEFITS = [
  "17% off every plan",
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
  /** Bumped whenever the shipped tier line-up changes, so stale admin-saved
   *  tier lists are replaced by the new defaults instead of hiding new plans. */
  tiersVersion?: number;
  tiers: BusinessTier[];
  addons: BusinessAddon[];
  updatedAt?: string;
};

/** Current shipped tier line-up (5 enterprise-grade Business plans). */
export const BUSINESS_TIERS_VERSION = 3;

export const DEFAULT_BUSINESS_PRICING: BusinessPricingConfig = {
  currency: "USD",
  trialDays: BUSINESS_TRIAL_DAYS,
  trialDaysYearly: BUSINESS_TRIAL_DAYS_YEARLY,
  tiersVersion: BUSINESS_TIERS_VERSION,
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

/** Human storage label: unlimited, TB above 1024 GB, GB otherwise. */
export function storageLabel(gb: number): string {
  if (gb < 0) return "Unlimited";
  if (gb >= 1024) return `${Math.round((gb / 1024) * 10) / 10} TB`;
  return `${gb} GB`;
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

/* -------------------------------------------------------------------------- */
/* Industry pre-trained modules                                                */
/* -------------------------------------------------------------------------- */

export type IndustryId =
  | "generic"
  | "bank"
  | "school"
  | "hospital"
  | "restaurant"
  | "hotel"
  | "church"
  | "ecommerce";

export type IndustryModule = {
  id: IndustryId;
  name: string;
  /** Domain terminology, tone and standard question handling injected into the prompt. */
  knowledge: string;
  /** Common questions the assistant should already handle on day one. */
  starters: string[];
  /** Compliance mode we recommend for this vertical. */
  recommendedCompliance: ComplianceModeId;
};

export const INDUSTRY_MODULES: IndustryModule[] = [
  {
    id: "generic",
    name: "General business",
    knowledge:
      "Handle general enquiries: opening hours, location, pricing, how to buy, how to reach a human. Use plain, warm language and always offer a next step.",
    starters: ["What are your opening hours?", "How much does it cost?", "Can I speak to someone?"],
    recommendedCompliance: "none",
  },
  {
    id: "bank",
    name: "Bank / financial services",
    knowledge:
      "Domain: retail and business banking. Terminology: account opening, KYC/BVN verification, statement request, card block/replacement, transfer limits, failed transaction reversal, loan eligibility, dispute/chargeback, standing order, USSD banking. Standard handling: verify identity before discussing any account, never read out full account numbers, never ask for a PIN, OTP, CVV or password, and route fraud reports to the fraud desk immediately as urgent.",
    starters: [
      "How do I open an account?",
      "My transfer failed — where is my money?",
      "How do I block my card?",
      "What documents do I need for a loan?",
    ],
    recommendedCompliance: "finance",
  },
  {
    id: "school",
    name: "School / education",
    knowledge:
      "Domain: admissions and student services. Terminology: admission form, entrance exam, term dates, tuition and payment plans, scholarship/bursary, transcript request, uniform list, PTA meeting, resumption date, curriculum/exam board. Standard handling: never share another student's records, direct disciplinary or safeguarding matters to school staff, and collect parent/guardian contact details for admission enquiries.",
    starters: [
      "How do I apply for admission?",
      "What is the school fee?",
      "When does the term resume?",
      "Do you offer scholarships?",
    ],
    recommendedCompliance: "none",
  },
  {
    id: "hospital",
    name: "Hospital / clinic",
    knowledge:
      "Domain: patient services. Terminology: appointment booking, referral, consultant clinic, admission, discharge summary, lab results, HMO/insurance cover, emergency triage, pharmacy refill, visiting hours. Standard handling: never diagnose, never recommend medication or dosage, always defer clinical questions to licensed staff, and for anything that sounds like an emergency tell the person to call emergency services or come to A&E immediately.",
    starters: [
      "How do I book an appointment?",
      "Do you accept my insurance?",
      "What are your visiting hours?",
      "How do I get my test results?",
    ],
    recommendedCompliance: "healthcare",
  },
  {
    id: "restaurant",
    name: "Restaurant / food service",
    knowledge:
      "Domain: dining and delivery. Terminology: reservation, table for N, menu and daily specials, allergens, dietary options (vegan, halal, gluten-free), takeaway vs delivery, delivery radius and fee, order tracking, group/party booking, corkage. Standard handling: always confirm date, time, party size and phone number for reservations, flag allergen questions carefully and offer to confirm with the kitchen.",
    starters: [
      "Can I book a table for tonight?",
      "What's on the menu today?",
      "Do you deliver to my area?",
      "Do you have vegan options?",
    ],
    recommendedCompliance: "none",
  },
  {
    id: "hotel",
    name: "Hotel / hospitality",
    knowledge:
      "Domain: accommodation. Terminology: room types and rates, availability for date range, check-in/check-out times, breakfast included, airport shuttle, cancellation policy, deposit, late checkout, event/conference hall, loyalty rate. Standard handling: always capture arrival date, nights, guests and contact details, quote the cancellation policy with every rate, and hand over to reception for group bookings.",
    starters: [
      "Do you have rooms available this weekend?",
      "What time is check-in?",
      "Is breakfast included?",
      "What is your cancellation policy?",
    ],
    recommendedCompliance: "none",
  },
  {
    id: "church",
    name: "Church / faith organisation",
    knowledge:
      "Domain: congregation care. Terminology: service times, midweek study, children's church, baptism/dedication, wedding enquiry, counselling request, giving/offering, prayer request, outreach and volunteering, livestream link. Standard handling: be warm and pastoral, never judge, treat prayer and counselling requests as confidential and pass them to a pastor, and never solicit money aggressively.",
    starters: [
      "What time is service?",
      "How do I submit a prayer request?",
      "How can I volunteer?",
      "Do you have children's church?",
    ],
    recommendedCompliance: "none",
  },
  {
    id: "ecommerce",
    name: "E-commerce / retail",
    knowledge:
      "Domain: online retail. Terminology: order status and tracking number, stock availability, size/variant guidance, shipping options and ETA, returns window and RMA, refund timeline, discount/voucher code, abandoned cart, warranty, exchange. Standard handling: ask for the order number early, never promise a refund outside policy, recommend alternatives when an item is out of stock, and upsell only when it genuinely fits the request.",
    starters: [
      "Where is my order?",
      "Do you have this in my size?",
      "How do I return an item?",
      "How long is delivery?",
    ],
    recommendedCompliance: "none",
  },
];

export function industryModule(id: string | null | undefined): IndustryModule {
  return INDUSTRY_MODULES.find((m) => m.id === id) ?? (INDUSTRY_MODULES[0] as IndustryModule);
}

/* -------------------------------------------------------------------------- */
/* Compliance modes (prompt rules + output filtering)                          */
/* -------------------------------------------------------------------------- */

export type ComplianceModeId = "none" | "healthcare" | "finance" | "legal" | "education";

export type ComplianceMode = {
  id: ComplianceModeId;
  name: string;
  description: string;
  /** Hard rules injected into the system prompt. */
  rules: string[];
  /** Output patterns that must never reach a customer. */
  blocked: string[];
  /** Replacement message when an output is blocked. */
  fallback: string;
};

export const COMPLIANCE_MODES: ComplianceMode[] = [
  {
    id: "none",
    name: "Standard",
    description: "No extra restrictions beyond normal safety.",
    rules: [],
    blocked: [],
    fallback: "",
  },
  {
    id: "healthcare",
    name: "Healthcare-safe",
    description: "Never gives medical advice; defers to licensed clinical staff.",
    rules: [
      "You must never diagnose a condition, interpret test results, or suggest that a symptom is or is not serious.",
      "You must never recommend, name or dose any medication, supplement or treatment.",
      "For any clinical question, say it must be answered by a licensed clinician and offer to book an appointment or take a callback number.",
      "If the message suggests an emergency, tell the person to call emergency services or attend A&E immediately, and stop giving any other guidance.",
      "Never repeat or store another patient's information.",
    ],
    blocked: [
      "you (probably |likely )?have ",
      "\\bdiagnos(is|ed|e) ",
      "\\b(take|use) \\d+\\s?(mg|ml|mcg|tablets?|pills?)",
      "\\b(mg|ml) (once|twice|three times) (a|per) day",
      "you should take ",
      "this is not serious",
    ],
    fallback:
      "I'm not able to give medical guidance. A licensed clinician here needs to answer that — I can book you an appointment or take your number for a callback. Would you like me to do that?",
  },
  {
    id: "finance",
    name: "Finance-safe",
    description: "No specific financial, investment or tax advice; no credential collection.",
    rules: [
      "You must never give specific investment, trading, tax or debt advice, and never predict returns or prices.",
      "Never ask for or accept a PIN, OTP, CVV, full card number, password or seed phrase — if the customer sends one, tell them to change it immediately and never repeat it back.",
      "Never confirm balances, account numbers or transaction details without the identity verification process; refer to a licensed adviser or the relevant desk instead.",
      "Treat any suspected fraud as urgent and escalate to a human immediately.",
    ],
    blocked: [
      "you should invest",
      "guaranteed returns?",
      "\\bwill (definitely |certainly )?(go up|go down|double)\\b",
      "send (me|us) your (pin|otp|password|cvv)",
      "\\bbuy (this|these) (stock|coin|token)",
      "risk[- ]free (investment|return)",
    ],
    fallback:
      "I can't give specific financial advice. I can explain our products in general terms or connect you with a licensed adviser — which would you prefer?",
  },
  {
    id: "legal",
    name: "Legal-safe",
    description: "No legal advice; general information only, defers to a qualified lawyer.",
    rules: [
      "You must never give legal advice, interpret a contract, or state how a case would be decided.",
      "Give general information only and always recommend speaking to a qualified lawyer.",
      "Never estimate damages, sentences or the likelihood of winning.",
    ],
    blocked: [
      "you (will|would) win",
      "\\bi advise you to (sue|sign|plead)",
      "this contract is (valid|invalid|illegal)",
      "you have a (strong|weak) case",
    ],
    fallback:
      "I can only share general information, not legal advice. A qualified lawyer on our team should answer that — shall I arrange a consultation?",
  },
  {
    id: "education",
    name: "Student-safe",
    description: "Protects minors' data and refuses to disclose student records.",
    rules: [
      "Never disclose any student's grades, records, address or attendance to anyone through chat.",
      "Never collect information about a child beyond what an admission enquiry needs, and always ask for a parent or guardian's contact instead.",
      "Route any safeguarding, bullying or disciplinary matter to school staff immediately.",
    ],
    blocked: [
      "the student'?s (grade|score|result) (is|was)",
      "their (home )?address is",
      "\\bhere (is|are) (the )?(student )?records?\\b",
    ],
    fallback:
      "I can't share student information here. Please contact the school office directly and staff will verify your identity and help you.",
  },
];

export function complianceMode(id: string | null | undefined): ComplianceMode {
  return COMPLIANCE_MODES.find((m) => m.id === id) ?? (COMPLIANCE_MODES[0] as ComplianceMode);
}

/* -------------------------------------------------------------------------- */
/* Resolution transparency                                                     */
/* -------------------------------------------------------------------------- */

export type ResolutionKind = "open" | "confirmed" | "assumed" | "escalated";

export const RESOLUTION_LABEL: Record<ResolutionKind, string> = {
  open: "Still open",
  confirmed: "Confirmed resolved",
  assumed: "Assumed resolved",
  escalated: "Escalated to a human",
};

export const RESOLUTION_HELP: Record<ResolutionKind, string> = {
  open: "The conversation is still active — no outcome recorded yet.",
  confirmed: "The customer explicitly confirmed they were helped. Never billed as anything else.",
  assumed:
    "The conversation simply ended. We show it separately and never bill it as a resolution.",
  escalated: "The AI handed the conversation to a human agent with full context.",
};

/** Proactive outreach triggers. */
export type OutreachTrigger =
  | "cart_abandoned"
  | "missed_appointment"
  | "subscription_expiring"
  | "ticket_unresolved"
  | "custom";

export const OUTREACH_TRIGGER_LABEL: Record<OutreachTrigger, string> = {
  cart_abandoned: "Cart abandoned",
  missed_appointment: "Missed appointment",
  subscription_expiring: "Subscription about to expire",
  ticket_unresolved: "Support request left unresolved",
  custom: "Custom trigger",
};
