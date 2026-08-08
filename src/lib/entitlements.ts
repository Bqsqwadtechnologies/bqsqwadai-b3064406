/**
 * Centralised entitlement catalogue (client-safe, §53).
 *
 * One feature ID per capability, one canonical mapping from each product's
 * subscription tiers onto those IDs. The UI reads this to decide what to show;
 * `entitlements.server.ts` reads the SAME table to decide what may actually
 * run, so hiding a button in the browser is never the security boundary.
 *
 * Products are independent: a Business subscription grants no Learning
 * capability and vice-versa (§38, §43).
 */

/* -------------------------------------------------------------------------- */
/* Feature IDs                                                                 */
/* -------------------------------------------------------------------------- */

export type BusinessFeatureId =
  // Starter
  | "business.chat"
  | "business.workspace"
  | "business.knowledge_vault"
  | "business.faq"
  | "business.plan_basic"
  | "business.templates"
  | "business.memory"
  | "business.documents"
  // Basic / Growth
  | "business.workspaces_multi"
  | "business.plan_advanced"
  | "business.plan_versions"
  | "business.export_advanced"
  | "business.crm_basic"
  | "business.leads"
  | "business.reports"
  | "business.faq_ai"
  | "business.analytics_basic"
  | "business.health_basic"
  | "business.research_basic"
  // Professional
  | "business.agents"
  | "business.crm_advanced"
  | "business.intelligence"
  | "business.plan_pro"
  | "business.research_advanced"
  | "business.segmentation"
  | "business.health_advanced"
  | "business.document_intelligence"
  | "business.knowledge_retrieval"
  | "business.analytics_advanced"
  | "business.forecasting"
  | "business.workflows"
  | "business.workflow_approvals"
  | "business.automation_logs"
  // Business / Pro
  | "business.multi_agent"
  | "business.agent_messaging"
  | "business.automation_advanced"
  | "business.automation_scheduled"
  | "business.custom_agents"
  | "business.team_roles"
  | "business.competitor_monitoring"
  | "business.integrations"
  | "business.audit_advanced"
  | "business.agent_analytics"
  // Enterprise
  | "business.organizations"
  | "business.enterprise_knowledge"
  | "business.departments"
  | "business.governance"
  | "business.enterprise_api"
  | "business.retention_policies"
  | "business.executive_dashboard"
  | "business.scenario_planning"
  | "business.enterprise_reporting";

export type LearningFeatureId =
  // Learning Starter
  | "learning.basic_tutor"
  | "learning.lessons"
  | "learning.quizzes"
  | "learning.homework_help"
  | "learning.progress_basic"
  | "learning.profile"
  | "learning.memory"
  // Learning Plus
  | "learning.subjects_all"
  | "learning.adaptive_quizzes"
  | "learning.personalised_lessons"
  | "learning.goals"
  | "learning.progress_dashboard"
  | "learning.study_schedule"
  | "learning.worksheets"
  | "learning.parent_dashboard_basic"
  | "learning.strength_analysis"
  | "learning.revision_plans"
  | "learning.gamification"
  | "learning.certificates"
  // Learning Pro
  | "learning.ai_teacher"
  | "learning.voice_teaching"
  | "learning.interactive_lessons"
  | "learning.adaptive_learning"
  | "learning.assessments"
  | "learning.learning_path"
  | "learning.teacher_dashboard"
  | "learning.parent_dashboard"
  | "learning.lesson_plans"
  | "learning.remedial"
  // Learning School
  | "learning.multi_student"
  | "learning.classes"
  | "learning.teacher_accounts"
  | "learning.class_analytics"
  | "learning.camera_classroom"
  | "learning.handwriting_analysis"
  | "learning.advanced_assessments"
  | "learning.progress_reports"
  | "learning.curriculum"
  | "learning.school_dashboard"
  // Learning Enterprise
  | "learning.organizations"
  | "learning.departments"
  | "learning.custom_teachers"
  | "learning.educational_agents"
  | "learning.gap_detection"
  | "learning.intervention_plans"
  | "learning.org_reporting"
  | "learning.enterprise_security"
  | "learning.enterprise_api";

export type CompanionFeatureId =
  | "companion.text"
  | "companion.personality"
  | "companion.memory"
  | "companion.history"
  | "companion.voice"
  | "companion.voices_extra"
  | "companion.avatar"
  | "companion.realtime"
  | "companion.avatar_animated"
  | "companion.interruptible"
  | "companion.advanced_memory"
  | "companion.routines";

export type FeatureId = BusinessFeatureId | LearningFeatureId | CompanionFeatureId;

export type ProductId = "business" | "learning" | "companion";

export function productOf(feature: FeatureId): ProductId {
  return feature.split(".")[0] as ProductId;
}

/* -------------------------------------------------------------------------- */
/* Business progression (§36A–37)                                              */
/* -------------------------------------------------------------------------- */

/** Existing billing tier ids, lowest → highest. */
export const BUSINESS_TIER_ORDER = [
  "business_starter",
  "business_basic",
  "business_standard",
  "business_professional",
  "business_premium",
  "business_super_premium",
  "business_enterprise",
] as const;
export type BusinessTierId = (typeof BUSINESS_TIER_ORDER)[number];

/** Plain-language step names used in upgrade copy. */
export const BUSINESS_STEP_NAME: Record<BusinessTierId, string> = {
  business_starter: "Business Starter",
  business_basic: "Business Basic",
  business_standard: "Business Standard",
  business_professional: "Business Professional",
  business_premium: "Business",
  business_super_premium: "Business Enterprise",
  business_enterprise: "Business Ultimate",
};

const BUSINESS_STARTER: BusinessFeatureId[] = [
  "business.chat",
  "business.workspace",
  "business.knowledge_vault",
  "business.faq",
  "business.plan_basic",
  "business.templates",
  "business.memory",
  "business.documents",
];

const BUSINESS_GROWTH: BusinessFeatureId[] = [
  ...BUSINESS_STARTER,
  "business.workspaces_multi",
  "business.plan_advanced",
  "business.plan_versions",
  "business.export_advanced",
  "business.crm_basic",
  "business.leads",
  "business.reports",
  "business.faq_ai",
  "business.analytics_basic",
  "business.health_basic",
  "business.research_basic",
];

const BUSINESS_PROFESSIONAL: BusinessFeatureId[] = [
  ...BUSINESS_GROWTH,
  "business.agents",
  "business.crm_advanced",
  "business.intelligence",
  "business.plan_pro",
  "business.research_advanced",
  "business.segmentation",
  "business.health_advanced",
  "business.document_intelligence",
  "business.knowledge_retrieval",
  "business.analytics_advanced",
  "business.forecasting",
  "business.workflows",
  "business.workflow_approvals",
  "business.automation_logs",
];

const BUSINESS_PRO: BusinessFeatureId[] = [
  ...BUSINESS_PROFESSIONAL,
  "business.multi_agent",
  "business.agent_messaging",
  "business.automation_advanced",
  "business.automation_scheduled",
  "business.custom_agents",
  "business.team_roles",
  "business.competitor_monitoring",
  "business.integrations",
  "business.audit_advanced",
  "business.agent_analytics",
];

const BUSINESS_ENTERPRISE: BusinessFeatureId[] = [
  ...BUSINESS_PRO,
  "business.organizations",
  "business.enterprise_knowledge",
  "business.departments",
  "business.governance",
  "business.enterprise_api",
  "business.retention_policies",
  "business.executive_dashboard",
  "business.scenario_planning",
  "business.enterprise_reporting",
];

export const BUSINESS_FEATURES: Record<BusinessTierId, BusinessFeatureId[]> = {
  business_starter: BUSINESS_STARTER,
  business_basic: BUSINESS_STARTER,
  business_standard: BUSINESS_GROWTH,
  business_professional: BUSINESS_GROWTH,
  business_premium: BUSINESS_PROFESSIONAL,
  business_super_premium: BUSINESS_PRO,
  business_enterprise: BUSINESS_ENTERPRISE,
};

/* -------------------------------------------------------------------------- */
/* Learning progression (§38–42)                                               */
/* -------------------------------------------------------------------------- */

/** Existing learning plan ids, lowest → highest (`enterprise` is reserved). */
export const LEARNING_TIER_ORDER = [
  "explorer",
  "scholar",
  "academy",
  "school",
  "enterprise",
] as const;
export type LearningTierId = (typeof LEARNING_TIER_ORDER)[number];

export const LEARNING_STEP_NAME: Record<LearningTierId, string> = {
  explorer: "Learning Starter",
  scholar: "Learning Plus",
  academy: "Learning Pro",
  school: "Learning School",
  enterprise: "Learning Enterprise",
};

const LEARNING_STARTER: LearningFeatureId[] = [
  "learning.basic_tutor",
  "learning.lessons",
  "learning.quizzes",
  "learning.homework_help",
  "learning.progress_basic",
  "learning.profile",
  "learning.memory",
];

const LEARNING_PLUS: LearningFeatureId[] = [
  ...LEARNING_STARTER,
  "learning.subjects_all",
  "learning.adaptive_quizzes",
  "learning.personalised_lessons",
  "learning.goals",
  "learning.progress_dashboard",
  "learning.study_schedule",
  "learning.worksheets",
  "learning.parent_dashboard_basic",
  "learning.strength_analysis",
  "learning.revision_plans",
  "learning.gamification",
  "learning.certificates",
];

const LEARNING_PRO: LearningFeatureId[] = [
  ...LEARNING_PLUS,
  "learning.ai_teacher",
  "learning.voice_teaching",
  "learning.interactive_lessons",
  "learning.adaptive_learning",
  "learning.assessments",
  "learning.learning_path",
  "learning.teacher_dashboard",
  "learning.parent_dashboard",
  "learning.lesson_plans",
  "learning.remedial",
];

const LEARNING_SCHOOL: LearningFeatureId[] = [
  ...LEARNING_PRO,
  "learning.multi_student",
  "learning.classes",
  "learning.teacher_accounts",
  "learning.class_analytics",
  "learning.camera_classroom",
  "learning.handwriting_analysis",
  "learning.advanced_assessments",
  "learning.progress_reports",
  "learning.curriculum",
  "learning.school_dashboard",
];

const LEARNING_ENTERPRISE: LearningFeatureId[] = [
  ...LEARNING_SCHOOL,
  "learning.organizations",
  "learning.departments",
  "learning.custom_teachers",
  "learning.educational_agents",
  "learning.gap_detection",
  "learning.intervention_plans",
  "learning.org_reporting",
  "learning.enterprise_security",
  "learning.enterprise_api",
];

export const LEARNING_FEATURES: Record<LearningTierId, LearningFeatureId[]> = {
  explorer: LEARNING_STARTER,
  scholar: LEARNING_PLUS,
  academy: LEARNING_PRO,
  school: LEARNING_SCHOOL,
  enterprise: LEARNING_ENTERPRISE,
};

/* -------------------------------------------------------------------------- */
/* Companion progression (§43)                                                 */
/* -------------------------------------------------------------------------- */

export const COMPANION_TIER_ORDER = ["free", "basic", "plus", "premium", "ultimate"] as const;
export type CompanionTierId = (typeof COMPANION_TIER_ORDER)[number];

export const COMPANION_STEP_NAME: Record<CompanionTierId, string> = {
  free: "Companion Free",
  basic: "Companion Basic",
  plus: "Companion Plus",
  premium: "Companion Premium",
  ultimate: "Companion Ultimate",
};

const COMPANION_FREE: CompanionFeatureId[] = [
  "companion.text",
  "companion.personality",
];

const COMPANION_BASIC: CompanionFeatureId[] = [
  ...COMPANION_FREE,
  "companion.memory",
  "companion.history",
];

const COMPANION_PLUS: CompanionFeatureId[] = [
  ...COMPANION_BASIC,
  "companion.voice",
  "companion.voices_extra",
  "companion.avatar",
];

const COMPANION_PREMIUM: CompanionFeatureId[] = [
  ...COMPANION_PLUS,
  "companion.realtime",
  "companion.avatar_animated",
  "companion.interruptible",
];

const COMPANION_ULTIMATE: CompanionFeatureId[] = [
  ...COMPANION_PREMIUM,
  "companion.advanced_memory",
  "companion.routines",
];

export const COMPANION_FEATURES: Record<CompanionTierId, CompanionFeatureId[]> = {
  free: COMPANION_FREE,
  basic: COMPANION_BASIC,
  plus: COMPANION_PLUS,
  premium: COMPANION_PREMIUM,
  ultimate: COMPANION_ULTIMATE,
};

/**
 * Loneliness AI now has its own plans (see `companion-catalog.ts`). This helper
 * remains for accounts with no companion subscription: they keep the free tier,
 * while a paid general plan still gets a courtesy step up.
 */
export function companionTierFor(generalTier: string | null | undefined): CompanionTierId {
  const tier = (generalTier ?? "").toLowerCase();
  if (["business", "enterprise", "ultimate", "professional"].includes(tier)) return "plus";
  if (["starter", "basic", "standard"].includes(tier)) return "basic";
  return "free";
}

/* -------------------------------------------------------------------------- */
/* Lookup helpers (used by both the UI and the server gate)                    */
/* -------------------------------------------------------------------------- */

export type EntitlementTiers = {
  business: BusinessTierId | null;
  learning: LearningTierId | null;
  companion: CompanionTierId;
};

export function featuresFor(tiers: EntitlementTiers): Set<FeatureId> {
  const set = new Set<FeatureId>();
  if (tiers.business) for (const f of BUSINESS_FEATURES[tiers.business] ?? []) set.add(f);
  if (tiers.learning) for (const f of LEARNING_FEATURES[tiers.learning] ?? []) set.add(f);
  for (const f of COMPANION_FEATURES[tiers.companion] ?? []) set.add(f);
  return set;
}

export function hasEntitlement(tiers: EntitlementTiers, feature: FeatureId): boolean {
  return featuresFor(tiers).has(feature);
}

/** Lowest plan that includes the feature — drives the upgrade message (§55). */
export function requiredStepName(feature: FeatureId): string {
  const product = productOf(feature);
  if (product === "business") {
    for (const tier of BUSINESS_TIER_ORDER) {
      if (BUSINESS_FEATURES[tier].includes(feature as BusinessFeatureId)) {
        return BUSINESS_STEP_NAME[tier];
      }
    }
    return "a higher Business plan";
  }
  if (product === "learning") {
    for (const tier of LEARNING_TIER_ORDER) {
      if (LEARNING_FEATURES[tier].includes(feature as LearningFeatureId)) {
        return LEARNING_STEP_NAME[tier];
      }
    }
    return "a higher Learning plan";
  }
  for (const tier of COMPANION_TIER_ORDER) {
    if (COMPANION_FEATURES[tier].includes(feature as CompanionFeatureId)) {
      return COMPANION_STEP_NAME[tier];
    }
  }
  return "a higher plan";
}

export const FEATURE_LABELS: Partial<Record<FeatureId, string>> = {
  "business.knowledge_vault": "Knowledge Vault",
  "business.faq": "FAQ knowledge base",
  "business.plan_basic": "Business plan builder",
  "business.workspaces_multi": "Multiple business workspaces",
  "business.intelligence": "Business intelligence & health score",
  "business.agents": "AI business agents",
  "business.multi_agent": "Multi-agent orchestration",
  "business.workflows": "Workflow builder",
  "business.enterprise_api": "Enterprise API access",
  "learning.ai_teacher": "AI Teacher mode",
  "learning.camera_classroom": "Camera classroom",
  "learning.school_dashboard": "School dashboard",
  "companion.voice": "Companion voice",
  "companion.realtime": "Real-time companion conversation",
};

export function featureLabel(feature: FeatureId): string {
  return FEATURE_LABELS[feature] ?? feature.split(".")[1].replace(/_/g, " ");
}

/** Where the user goes to buy the plan that unlocks a feature (§55). */
export function upgradePathFor(feature: FeatureId): "/subscribe" | "/pricing" {
  return productOf(feature) === "companion" ? "/pricing" : "/subscribe";
}
