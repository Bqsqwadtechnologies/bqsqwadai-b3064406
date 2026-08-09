/**
 * Life Mathis — client-safe catalogue.
 *
 * Categories, knowledge types and workflow states are declared once here and
 * enforced server-side in `lifematters.server.ts`. Life Mathis pricing lives
 * with the other specialist products in `solutions-catalog.ts`, so there is one
 * subscription engine and one credit/entitlement architecture.
 */

export const LIFE_MATTERS_PRODUCT_ID = "lifematters" as const;

/** Curated library shelves. Admins may add more at runtime (config). */
export const SUPER_WISDOM_CATEGORY = "Super Wisdom" as const;
export const SPIRITUAL_CATEGORY = "Spiritual & Mystical Wisdom" as const;
export const BQ_ORIGINAL_CATEGORY = "BQ Sqwad Original Wisdom" as const;

export const LIFE_CATEGORIES = [
  "Life",
  "Relationships",
  "Family",
  "Friendship",
  "Love & Marriage",
  "Career",
  "Business",
  "Education",
  "Finance",
  "Leadership",
  "Communication",
  "Personal Development",
  "Discipline & Habits",
  "Problem Solving",
  "Decision Making",
  "Philosophy",
  "Psychology",
  "Ethics",
  "Spirituality",
  "Purpose",
  "Poetry & Reflection",
  "Grief & Loss",
  "Failure & Recovery",
  "Success & Ambition",
  "Courage & Fear",
  "Trust & Betrayal",
  "Identity & Self-knowledge",
  "Life Transitions",
  SUPER_WISDOM_CATEGORY,
  SPIRITUAL_CATEGORY,
  BQ_ORIGINAL_CATEGORY,
] as const;

export type LifeCategory = (typeof LIFE_CATEGORIES)[number];

export const KNOWLEDGE_TYPES = [
  "life_lesson",
  "life_advice",
  "problem_solution",
  "case_study",
  "decision_framework",
  "philosophy",
  "spiritual_teaching",
  "traditional_wisdom",
  "deep_wisdom",
  "relationship_advice",
  "career_advice",
  "business_lesson",
  "educational_lesson",
  "leadership_lesson",
  "personal_development",
  "motivational_lesson",
  "human_behavior",
  "psychology",
  "ethics",
  "purpose_meaning",
  "discipline",
  "courage",
  "resilience",
  "love",
  "family",
  "friendship",
  "failure",
  "success",
  "story",
  "parable",
  "poem",
  "quote",
  "reflection",
  "question_answer",
  "faq",
  "book_summary",
  "article_summary",
  "research_note",
  "bq_original",
  "admin_knowledge",
] as const;

export type KnowledgeType = (typeof KNOWLEDGE_TYPES)[number];

export const KNOWLEDGE_TYPE_LABEL: Record<KnowledgeType, string> = {
  life_lesson: "Life lesson",
  life_advice: "Life advice",
  problem_solution: "Problem / solution",
  case_study: "Case study",
  decision_framework: "Decision framework",
  philosophy: "Philosophy",
  spiritual_teaching: "Spiritual wisdom",
  traditional_wisdom: "Traditional wisdom",
  deep_wisdom: "Deep wisdom",
  relationship_advice: "Relationship wisdom",
  career_advice: "Career wisdom",
  business_lesson: "Business wisdom",
  educational_lesson: "Education wisdom",
  leadership_lesson: "Leadership wisdom",
  personal_development: "Personal development",
  motivational_lesson: "Motivational lesson",
  human_behavior: "Human behaviour",
  psychology: "Psychology",
  ethics: "Ethics",
  purpose_meaning: "Purpose & meaning",
  discipline: "Discipline",
  courage: "Courage",
  resilience: "Resilience",
  love: "Love",
  family: "Family",
  friendship: "Friendship",
  failure: "Failure",
  success: "Success",
  story: "Story",
  parable: "Parable",
  poem: "Poem",
  quote: "Quote",
  reflection: "Reflection",
  question_answer: "Question & answer",
  faq: "FAQ",
  book_summary: "Book summary",
  article_summary: "Article summary",
  research_note: "Research note",
  bq_original: "BQ Sqwad original wisdom",
  admin_knowledge: "Admin-created knowledge",
};

/** Editorial workflow. Only `published` knowledge reaches production answers. */
export const KNOWLEDGE_STATUSES = ["draft", "review", "approved", "published", "archived"] as const;
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const SOURCE_TYPES = [
  "original",
  "admin_summary",
  "public_domain",
  "licensed",
  "permission_granted",
  "research",
  "curated_article",
  "uploaded_document",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const LICENSE_STATUSES = [
  "original_bq_sqwad",
  "public_domain",
  "licensed",
  "permission_granted",
  "summary_only",
  "unverified",
] as const;
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];

export const CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

export type KnowledgeItem = {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  type: KnowledgeType;
  content: string;
  summary: string;
  tags: string[];
  source: string;
  author: string;
  sourceType: SourceType;
  licenseStatus: LicenseStatus;
  reference: string;
  status: KnowledgeStatus;
  active: boolean;
  priority: number;
  confidence: ConfidenceLevel;
  relatedTopics: string[];
  version: number;
  createdBy: string;
  approvedBy: string;
  dateAdded: string;
  dateUpdated: string;
  /* ---- Structured wisdom / case-study fields (all optional) ------------- */
  /** The life situation or problem this entry answers. */
  problem: string;
  /** The underlying principle in one or two sentences. */
  principle: string;
  /** Why the principle holds — the reasoning, not a slogan. */
  reasoning: string;
  /** Concrete lessons a reader should take away. */
  keyLessons: string[];
  /** Realistic options / paths available in this situation. */
  options: string[];
  /** Mistakes people commonly make here. */
  commonMistakes: string[];
  /** Likely consequences or outcomes (case studies). */
  consequences: string;
  /** How the situation was (or can be) resolved. */
  resolution: string;
  /** A question that makes the reader think. */
  reflectionQuestion: string;
  /** One practical action the reader can take. */
  practicalAction: string;
  /** Language of the entry (BCP-47-ish, free text). */
  language: string;
  /** ISO timestamp of the first time this entry was published. */
  publishedAt: string;
};

/** The structured wisdom fields, used by the admin editor and the prompt. */
export const STRUCTURED_TEXT_FIELDS = [
  { key: "problem", label: "Problem / situation" },
  { key: "principle", label: "Principle" },
  { key: "reasoning", label: "Reasoning" },
  { key: "consequences", label: "Likely consequences" },
  { key: "resolution", label: "Resolution" },
  { key: "reflectionQuestion", label: "Reflection question" },
  { key: "practicalAction", label: "Practical action" },
] as const;

export const STRUCTURED_LIST_FIELDS = [
  { key: "keyLessons", label: "Key lessons" },
  { key: "options", label: "Options" },
  { key: "commonMistakes", label: "Common mistakes" },
] as const;

/** The reasoning frames Life Mathis uses when a question is complex. */
export const LIFE_FRAMEWORKS = [
  {
    id: "structured",
    name: "Structured decision",
    steps: [
      "Situation",
      "What matters",
      "Options",
      "Risks",
      "Trade-offs",
      "Recommended approach",
      "Next steps",
    ],
  },
  {
    id: "deep",
    name: "Deep Life Analysis",
    steps: [
      "The real problem",
      "What may be happening",
      "What you may not be seeing",
      "Possible interpretations",
      "Your options",
      "Risks of each option",
      "What I would consider",
      "Step-by-step plan",
      "What to avoid",
      "Long-term lesson",
      "Reflection questions",
    ],
  },
] as const;

export const LIFE_MATTERS_SUGGESTIONS = [
  "I don't know what to do with my life",
  "How do I make a difficult decision?",
  "My friend betrayed me — what now?",
  "How do I become more disciplined?",
  "Should I leave my job for something uncertain?",
  "How do I rebuild trust after a mistake?",
];

/** Admin-configurable answer behaviour (stored in config, versioned). */
export const RESPONSE_DEPTHS = ["concise", "balanced", "deep"] as const;
export type ResponseDepth = (typeof RESPONSE_DEPTHS)[number];

export const CITATION_MODES = ["always", "when_used", "never"] as const;
export type CitationMode = (typeof CITATION_MODES)[number];
