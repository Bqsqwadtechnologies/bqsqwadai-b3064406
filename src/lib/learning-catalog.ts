/**
 * BQ Sqwad Learning — curriculum, plan and safety catalogue (client-safe).
 *
 * Shared by the marketing page, the learner dashboard, the parent/teacher
 * views and the server lesson engine so a curriculum id, grade band or plan id
 * means the same thing everywhere.
 */

/* ------------------------------- Curricula -------------------------------- */

export type Curriculum = {
  id: string;
  name: string;
  region: string;
  /** Grade/level labels in order, youngest first. */
  levels: string[];
  examples: string[];
};

export const CURRICULA: Curriculum[] = [
  {
    id: "waec",
    name: "WAEC / Nigerian National Curriculum",
    region: "West Africa",
    levels: ["Primary 1-3", "Primary 4-6", "JSS 1-3", "SSS 1-3"],
    examples: ["WAEC", "NECO", "JAMB/UTME", "Common Entrance"],
  },
  {
    id: "uk",
    name: "UK National Curriculum",
    region: "United Kingdom",
    levels: ["KS1", "KS2", "KS3", "GCSE", "A-Level"],
    examples: ["SATs", "GCSE", "A-Level"],
  },
  {
    id: "us",
    name: "US Common Core",
    region: "United States",
    levels: ["Grades K-2", "Grades 3-5", "Grades 6-8", "Grades 9-12"],
    examples: ["State testing", "SAT", "ACT", "AP"],
  },
  {
    id: "ib",
    name: "International Baccalaureate",
    region: "International",
    levels: ["PYP", "MYP", "DP"],
    examples: ["MYP eAssessment", "DP exams"],
  },
  {
    id: "cambridge",
    name: "Cambridge International",
    region: "International",
    levels: ["Primary", "Lower Secondary", "IGCSE", "AS & A Level"],
    examples: ["Checkpoint", "IGCSE", "A Level"],
  },
  {
    id: "cbse",
    name: "CBSE / NCERT",
    region: "India",
    levels: ["Classes 1-5", "Classes 6-8", "Classes 9-10", "Classes 11-12"],
    examples: ["CBSE Boards", "JEE", "NEET"],
  },
  {
    id: "general",
    name: "General / Self-directed",
    region: "Worldwide",
    levels: ["Beginner", "Intermediate", "Advanced"],
    examples: ["Skills and hobbies", "Exam-free learning"],
  },
];

export const DEFAULT_CURRICULUM_ID = "general";

export function curriculumById(id: string | null | undefined): Curriculum {
  return (
    CURRICULA.find((c) => c.id === id) ?? CURRICULA.find((c) => c.id === DEFAULT_CURRICULUM_ID)!
  );
}

/* -------------------------------- Subjects -------------------------------- */

export type Subject = {
  id: string;
  name: string;
  blurb: string;
  /** Emoji used in the learner UI — friendly for younger learners. */
  icon: string;
};

export const SUBJECTS: Subject[] = [
  {
    id: "lifematters",
    name: "Mathematics",
    blurb: "Numbers, algebra, geometry and problem solving.",
    icon: "🔢",
  },
  {
    id: "english",
    name: "English & Literacy",
    blurb: "Reading, writing, grammar and comprehension.",
    icon: "📖",
  },
  {
    id: "science",
    name: "Science",
    blurb: "Biology, chemistry, physics and how things work.",
    icon: "🔬",
  },
  {
    id: "coding",
    name: "Coding & Computing",
    blurb: "Programming, logic and digital skills.",
    icon: "💻",
  },
  { id: "languages", name: "Languages", blurb: "Speak and understand a new language.", icon: "🗣️" },
  {
    id: "social",
    name: "Social Studies & History",
    blurb: "People, places, government and the past.",
    icon: "🌍",
  },
  {
    id: "business",
    name: "Business & Economics",
    blurb: "Money, trade, accounting and enterprise.",
    icon: "📈",
  },
  {
    id: "creative",
    name: "Creative Arts",
    blurb: "Art, music, design and storytelling.",
    icon: "🎨",
  },
  {
    id: "exam",
    name: "Exam Preparation",
    blurb: "Past-paper drills and timed practice.",
    icon: "🏁",
  },
  {
    id: "study",
    name: "Study Skills",
    blurb: "Revision, focus, memory and note-taking.",
    icon: "🧠",
  },
];

export function subjectById(id: string | null | undefined): Subject | undefined {
  return SUBJECTS.find((s) => s.id === id);
}

/* --------------------------------- Ages ----------------------------------- */

export type AgeBand = "under13" | "teen" | "adult";

export const AGE_BAND_LABEL: Record<AgeBand, string> = {
  under13: "Child (under 13)",
  teen: "Teen (13-17)",
  adult: "Adult (18+)",
};

export function ageBandFor(age: number): AgeBand {
  if (age < 13) return "under13";
  if (age < 18) return "teen";
  return "adult";
}

/** Under-13 learners need verified parental consent before any AI lesson runs. */
export function requiresParentalConsent(band: AgeBand): boolean {
  return band === "under13";
}

/* ------------------------------ Learning plans ---------------------------- */

export type LearningPeriod = "monthly" | "termly" | "yearly";

export const LEARNING_PERIOD_LABEL: Record<LearningPeriod, string> = {
  monthly: "Monthly",
  termly: "Per term (4 months)",
  yearly: "Yearly",
};

export const LEARNING_PERIOD_DAYS: Record<LearningPeriod, number> = {
  monthly: 30,
  termly: 120,
  yearly: 365,
};

export type LearningPlanId = "explorer" | "scholar" | "academy" | "school";

export type LearningPlan = {
  id: LearningPlanId;
  name: string;
  tagline: string;
  /** Base USD price per period, before regional adjustment. */
  price: Record<LearningPeriod, number>;
  /** Learner seats included. */
  seats: number;
  /** AI lessons per day, -1 = unlimited. */
  lessonsPerDay: number;
  liveTeacherMinutes: number;
  features: string[];
  highlight?: boolean;
};

export const LEARNING_PLANS: LearningPlan[] = [
  {
    id: "explorer",
    name: "Explorer",
    tagline: "Free forever — try every subject.",
    price: { monthly: 0, termly: 0, yearly: 0 },
    seats: 1,
    lessonsPerDay: 3,
    liveTeacherMinutes: 0,
    features: [
      "3 AI lessons a day",
      "Any curriculum and subject",
      "Practice questions with instant marking",
      "Progress streaks and badges",
      "Child-safe mode for under-13s",
    ],
  },
  {
    id: "scholar",
    name: "Scholar",
    tagline: "For one learner going all in.",
    price: { monthly: 14.99, termly: 49.99, yearly: 129.99 },
    seats: 1,
    lessonsPerDay: -1,
    liveTeacherMinutes: 120,
    features: [
      "Unlimited AI lessons",
      "120 live AI teacher minutes a month (voice)",
      "Exam mode with timed past-paper practice",
      "Homework photo help — snap a question, get taught",
      "Weekly parent progress report",
      "Downloadable worksheets and revision notes",
    ],
    highlight: true,
  },
  {
    id: "academy",
    name: "Family Academy",
    tagline: "Up to 5 learners, one bill.",
    price: { monthly: 29.99, termly: 99.99, yearly: 259.99 },
    seats: 5,
    lessonsPerDay: -1,
    liveTeacherMinutes: 400,
    features: [
      "Everything in Scholar for 5 learners",
      "400 live AI teacher minutes a month, shared",
      "Parent dashboard for every child",
      "Sibling leaderboards and family challenges",
      "Certificates on course completion",
      "Priority support",
    ],
  },
  {
    id: "school",
    name: "School & Tutor",
    tagline: "Classrooms, teachers and reporting.",
    price: { monthly: 179.99, termly: 599.99, yearly: 1799.99 },
    seats: 60,
    lessonsPerDay: -1,
    liveTeacherMinutes: 3000,
    features: [
      "Up to 60 learner seats",
      "Teacher dashboards, classes and assignments",
      "Bulk learner onboarding",
      "Curriculum mapping and coverage reports",
      "Verifiable certificates with a public check page",
      "Safeguarding log and data-protection reports",
      "Dedicated onboarding",
    ],
  },
];

export function learningPlanById(id: string | null | undefined): LearningPlan {
  return LEARNING_PLANS.find((p) => p.id === id) ?? LEARNING_PLANS[0]!;
}

/* ----------------------------- Regional pricing --------------------------- */

/**
 * Purchasing-power adjustment applied to the base USD price. Resolved on the
 * server from the request country so nobody is quoted a price by editing
 * client state.
 */
export const REGION_MULTIPLIER: Record<string, number> = {
  NG: 0.35,
  GH: 0.4,
  KE: 0.4,
  ZA: 0.55,
  IN: 0.35,
  PK: 0.35,
  BD: 0.3,
  PH: 0.45,
  ID: 0.4,
  EG: 0.35,
  BR: 0.55,
  MX: 0.6,
  AR: 0.45,
  TR: 0.45,
  VN: 0.4,
};

export function regionMultiplier(country: string | null | undefined): number {
  if (!country) return 1;
  return REGION_MULTIPLIER[country.toUpperCase()] ?? 1;
}

export function regionalPrice(base: number, country: string | null | undefined): number {
  if (base <= 0) return 0;
  const adjusted = base * regionMultiplier(country);
  return Math.round(adjusted * 100) / 100;
}

/* -------------------------------- Safety ---------------------------------- */

export const SAFETY_MODES = ["child", "teen", "open"] as const;
export type SafetyMode = (typeof SAFETY_MODES)[number];

export const SAFETY_MODE_LABEL: Record<SafetyMode, string> = {
  child: "Child-safe (under 13)",
  teen: "Teen-safe (13-17)",
  open: "Standard (18+)",
};

export function safetyModeFor(band: AgeBand): SafetyMode {
  return band === "under13" ? "child" : band === "teen" ? "teen" : "open";
}

/** Lesson length options, in minutes. */
export const LESSON_LENGTHS = [5, 10, 20] as const;

/** Badge thresholds by completed lessons. */
export const BADGES: Array<{ id: string; name: string; lessons: number; icon: string }> = [
  { id: "first-step", name: "First Step", lessons: 1, icon: "🌱" },
  { id: "curious", name: "Curious Mind", lessons: 5, icon: "🔍" },
  { id: "steady", name: "Steady Learner", lessons: 15, icon: "🧭" },
  { id: "sharp", name: "Sharp Thinker", lessons: 40, icon: "⚡" },
  { id: "scholar", name: "Scholar", lessons: 80, icon: "🎓" },
  { id: "legend", name: "Landly Legend", lessons: 150, icon: "🏆" },
];

export function badgesFor(lessons: number) {
  return BADGES.filter((b) => lessons >= b.lessons);
}

/** Lessons needed to complete a course and earn a certificate. */
export const CERTIFICATE_LESSONS = 20;

/* ------------------------- Premium capabilities ---------------------------- */

export type CapabilityId =
  | "camera_tutor"
  | "voice_tutor"
  | "advanced_models"
  | "ai_studio"
  | "deep_research"
  | "realtime_demo";

export type Capability = {
  id: CapabilityId;
  name: string;
  description: string;
  /** Only ever offered in BQ Sqwad Learning (Education), never Business. */
  educationOnly?: boolean;
};

export const LEARNING_CAPABILITIES: Capability[] = [
  {
    id: "voice_tutor",
    name: "Premium Voice Tutor",
    description: "Natural, low-latency AI voice tutoring sessions.",
  },
  {
    id: "camera_tutor",
    name: "AI Live Camera Tutor",
    description: "Point a camera at a page or board and get live help.",
  },
  {
    id: "advanced_models",
    name: "Advanced AI Models",
    description: "Higher-reasoning AI models for harder subjects and exam prep.",
  },
  {
    id: "ai_studio",
    name: "AI Studio",
    description: "Build interactive study projects and simulations.",
    educationOnly: true,
  },
  {
    id: "deep_research",
    name: "Deep Research",
    description: "A multi-step research assistant for projects and essays.",
  },
  {
    id: "realtime_demo",
    name: "Real-time AI Demonstrations",
    description: "Live worked demonstrations of experiments and processes.",
  },
];

export function capabilityById(id: string | null | undefined): Capability | undefined {
  return LEARNING_CAPABILITIES.find((c) => c.id === id);
}

export type PremiumTierId = "standard" | "plus" | "premium" | "elite";

export type PremiumTier = {
  id: PremiumTierId;
  name: string;
  tagline: string;
  /** Add-on USD price per period, on top of the base learning plan. */
  priceAddOn: Record<LearningPeriod, number>;
  capabilities: CapabilityId[];
};

/**
 * Premium add-on tiers. Each is strictly cumulative and cheaper than the
 * comparable Business add-on spend, since Learning targets individual
 * families rather than companies.
 */
export const PREMIUM_TIERS: PremiumTier[] = [
  {
    id: "standard",
    name: "Standard",
    tagline: "Included with your plan.",
    priceAddOn: { monthly: 0, termly: 0, yearly: 0 },
    capabilities: [],
  },
  {
    id: "plus",
    name: "Plus",
    tagline: "Faster models and a premium voice tutor.",
    priceAddOn: { monthly: 3.99, termly: 12.99, yearly: 34.99 },
    capabilities: ["voice_tutor", "advanced_models"],
  },
  {
    id: "premium",
    name: "Premium",
    tagline: "Live camera tutoring and real-time demonstrations.",
    priceAddOn: { monthly: 7.99, termly: 24.99, yearly: 69.99 },
    capabilities: ["voice_tutor", "advanced_models", "camera_tutor", "realtime_demo"],
  },
  {
    id: "elite",
    name: "Elite",
    tagline: "Deep research and AI Studio for advanced learners.",
    priceAddOn: { monthly: 14.99, termly: 44.99, yearly: 129.99 },
    capabilities: [
      "voice_tutor",
      "advanced_models",
      "camera_tutor",
      "realtime_demo",
      "deep_research",
      "ai_studio",
    ],
  },
];

export function premiumTierById(id: string | null | undefined): PremiumTier {
  return PREMIUM_TIERS.find((t) => t.id === id) ?? PREMIUM_TIERS[0]!;
}

export function tierHasCapability(tierId: string | null | undefined, cap: CapabilityId): boolean {
  return premiumTierById(tierId).capabilities.includes(cap);
}

/* ------------------------------ Examinations -------------------------------- */

export type Exam = {
  id: string;
  name: string;
  curriculumId: string;
  description: string;
  /** USD price per period; 0 means "not offered on that period". */
  price: Record<LearningPeriod, number>;
};

export const EXAMS: Exam[] = [
  {
    id: "waec-prep",
    name: "WAEC / NECO Exam Prep",
    curriculumId: "waec",
    description: "Timed past papers, instant marking and weak-topic drills.",
    price: { monthly: 6.99, termly: 19.99, yearly: 0 },
  },
  {
    id: "gcse-prep",
    name: "GCSE Exam Prep",
    curriculumId: "uk",
    description: "GCSE-aligned past papers and revision plans.",
    price: { monthly: 6.99, termly: 19.99, yearly: 0 },
  },
  {
    id: "sat-prep",
    name: "SAT / ACT Exam Prep",
    curriculumId: "us",
    description: "Full-length timed practice tests with score tracking.",
    price: { monthly: 7.99, termly: 22.99, yearly: 0 },
  },
  {
    id: "igcse-alevel-prep",
    name: "IGCSE / A Level Exam Prep",
    curriculumId: "cambridge",
    description: "Cambridge-aligned past papers and mark schemes.",
    price: { monthly: 7.99, termly: 22.99, yearly: 0 },
  },
];

export function examById(id: string | null | undefined): Exam | undefined {
  return EXAMS.find((e) => e.id === id);
}
