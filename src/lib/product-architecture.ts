/**
 * Canonical BQ Sqwad AI product architecture.
 *
 * One source of truth for the product-level navigation and for mapping every
 * capability onto the *existing* plan structures (general credit tiers,
 * Business plans in `business-catalog.ts`, Learning plans in
 * `learning-catalog.ts`). Nothing here invents prices — pricing stays where it
 * already lives.
 */

export type ProductId =
  | "general"
  | "business"
  | "learning"
  | "companion"
  | "frontier"
  | "lifematters";

export type ProductSection = {
  id: string;
  name: string;
  blurb: string;
  /** Lowest existing plan that unlocks this section. */
  minPlan: string;
};

export type Product = {
  id: ProductId;
  name: string;
  tagline: string;
  /** Route that opens this product's workspace. */
  to: "/chat" | "/business" | "/learning" | "/companion" | "/frontier" | "/lifematters";
  sections: ProductSection[];
};

export const PRODUCTS: Product[] = [
  {
    id: "general",
    name: "General AI",
    tagline:
      "The general intelligence layer — chat, voice, camera, studio, translator, TruthGuard.",
    to: "/chat",
    sections: [
      {
        id: "chat",
        name: "AI Chat",
        blurb: "Ask anything, attach files, generate images.",
        minPlan: "Free",
      },
      { id: "voice", name: "Live Voice", blurb: "Real-time spoken conversation.", minPlan: "Free" },
      {
        id: "camera",
        name: "Live Camera",
        blurb: "Mic + camera real-time assistant.",
        minPlan: "Credits",
      },
      {
        id: "studio",
        name: "AI Studio",
        blurb: "Image, video, music and document generation.",
        minPlan: "Credits",
      },
      {
        id: "translator",
        name: "Audio Translator",
        blurb: "Voice ↔ text translation.",
        minPlan: "Free",
      },
      {
        id: "truthguard",
        name: "TruthGuard AI",
        blurb: "Misinformation and fake-news checks.",
        minPlan: "Standard+",
      },
      { id: "memory", name: "Memory", blurb: "What the AI remembers about you.", minPlan: "Free" },
    ],
  },
  {
    id: "business",
    name: "Business",
    tagline:
      "Business AI, business planning, CRM, intelligence, agents, automation and Enterprise.",
    to: "/business",
    sections: [
      {
        id: "assistant",
        name: "Business AI",
        blurb: "Assistant trained on your company knowledge.",
        minPlan: "Business Starter",
      },
      {
        id: "plan",
        name: "Business Plan",
        blurb: "Planning, strategy and financial narrative.",
        minPlan: "Business Starter",
      },
      {
        id: "knowledge",
        name: "Knowledge Vault",
        blurb: "Documents, FAQs and crawled pages.",
        minPlan: "Business Starter",
      },
      {
        id: "faq",
        name: "FAQ",
        blurb: "Customer-facing answers your AI serves.",
        minPlan: "Business Starter",
      },
      {
        id: "crm",
        name: "CRM",
        blurb: "Leads, customers, deals and inbox.",
        minPlan: "Business Professional",
      },
      {
        id: "intelligence",
        name: "Intelligence",
        blurb: "Analytics, insights and forecasting.",
        minPlan: "Business Professional",
      },
      {
        id: "agents",
        name: "Agents",
        blurb: "Marketing, sales, support, research, strategy, finance.",
        minPlan: "Business Professional",
      },
      {
        id: "automation",
        name: "Automation",
        blurb: "Real workflows with run history.",
        minPlan: "Business Premium",
      },
      {
        id: "research",
        name: "Research",
        blurb: "Markets, competitors and opportunities.",
        minPlan: "Business Premium",
      },
      {
        id: "orchestration",
        name: "Multi-agent orchestration",
        blurb: "Agent teams and custom AI employees.",
        minPlan: "Business Super Premium",
      },
      {
        id: "enterprise",
        name: "Enterprise",
        blurb: "Organizations, governance, API, audit, administration.",
        minPlan: "Enterprise",
      },
    ],
  },
  {
    id: "learning",
    name: "Learning",
    tagline: "Learning AI, AI Teacher, classroom, adaptive learning, parent and teacher centers.",
    to: "/learning",
    sections: [
      {
        id: "learning-ai",
        name: "Learning AI",
        blurb: "Everyday study help.",
        minPlan: "Explorer",
      },
      {
        id: "lessons",
        name: "Lessons & Progress",
        blurb: "Interactive lessons, streaks and badges.",
        minPlan: "Explorer",
      },
      {
        id: "adaptive",
        name: "Adaptive Learning",
        blurb: "Personalised paths per learner.",
        minPlan: "Scholar",
      },
      {
        id: "assessments",
        name: "Assessments",
        blurb: "Quizzes, homework and certificates.",
        minPlan: "Scholar",
      },
      {
        id: "teacher",
        name: "AI Teacher",
        blurb: "Subject-locked interactive teaching.",
        minPlan: "Family Academy",
      },
      {
        id: "parent",
        name: "Parent Center",
        blurb: "Consent, controls and reports.",
        minPlan: "Family Academy",
      },
      {
        id: "classroom",
        name: "Classroom",
        blurb: "Classes, assignments and class analytics.",
        minPlan: "School & Tutor",
      },
      {
        id: "teacher-center",
        name: "Teacher Center",
        blurb: "Teacher tools and student administration.",
        minPlan: "School & Tutor",
      },
      {
        id: "school",
        name: "School & Education Enterprise",
        blurb: "Multiple schools, curriculum management, org reporting.",
        minPlan: "School & Tutor",
      },
    ],
  },
  {
    id: "companion",
    name: "Loneliness AI",
    tagline: "A warm AI companion — text, voice, avatar and memory you control.",
    to: "/companion",
    sections: [
      {
        id: "companion",
        name: "Companion",
        blurb: "Caring everyday conversation.",
        minPlan: "Free",
      },
      {
        id: "voice",
        name: "Voice",
        blurb: "Speak with your companion in real time.",
        minPlan: "Free",
      },
      {
        id: "avatar",
        name: "Avatar",
        blurb: "Choose how your companion appears.",
        minPlan: "Free",
      },
      { id: "memory", name: "Memory", blurb: "You decide what is remembered.", minPlan: "Free" },
      {
        id: "settings",
        name: "Settings",
        blurb: "Personality, tone and boundaries.",
        minPlan: "Free",
      },
    ],
  },
  {
    id: "frontier",
    name: "Frontier Lab (Experimental)",
    tagline: "Research, innovation and unmet-problem exploration — depth scales with your plan.",
    to: "/frontier",
    sections: [
      {
        id: "research",
        name: "Research",
        blurb: "Deep, sourced research briefs.",
        minPlan: "Professional+",
      },
      {
        id: "innovation",
        name: "Innovation",
        blurb: "Idea generation and feasibility.",
        minPlan: "Professional+",
      },
      {
        id: "problems",
        name: "Unmet problems",
        blurb: "Gaps worth solving in a market or field.",
        minPlan: "Business Premium / Ultimate",
      },
    ],
  },
  {
    id: "lifematters",
    name: "Life Mathis",
    tagline:
      "Real-life decisions, relationships, purpose and difficult questions — thought through properly.",
    to: "/lifematters",
    sections: [
      {
        id: "guidance",
        name: "Life guidance",
        blurb: "Situation, options, risks, trade-offs, next step.",
        minPlan: "Free",
      },
      {
        id: "deep",
        name: "Deep Life Analysis",
        blurb: "Consequences, values and long-term outcomes.",
        minPlan: "Life Mathis Plus",
      },
      {
        id: "coaching",
        name: "Life coaching plans",
        blurb: "Goals, habits, study, career and finance plans.",
        minPlan: "Life Mathis Pro",
      },
      {
        id: "library",
        name: "Wisdom library",
        blurb: "Curated lessons, frameworks and case studies.",
        minPlan: "Free",
      },
    ],
  },
];

export function productById(id: ProductId): Product {
  return PRODUCTS.find((p) => p.id === id) ?? PRODUCTS[0];
}
