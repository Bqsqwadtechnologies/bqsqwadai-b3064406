/**
 * BQ Sqwad Learning — global taxonomy engine (client-safe, no secrets).
 *
 * DOMAIN -> FIELD -> SUBJECT records are DERIVED from `learning-taxonomy-seed`
 * at module load, so the seed catalogue stays compact while every subject gets
 * full metadata (importance tier, difficulty, education levels, prerequisites,
 * related subjects, careers, access tier, estimated learning time).
 *
 * Deeper levels — COURSE / MODULE / TOPIC / SUBTOPIC / LESSON / PRACTICE /
 * QUIZ / ASSESSMENT — are never seeded in code. They are generated per learner
 * by the AI teacher or authored in the admin backend and stored server-side,
 * which is what allows the catalogue to grow to millions of records without
 * shipping them to the browser.
 */
import { SEED_DOMAINS, type SeedDomain, type SeedField } from "@/lib/learning-taxonomy-seed";

/* ------------------------------- Constants -------------------------------- */

export const TAXONOMY_LEVELS = [
  "domain", "field", "subject", "course", "module", "topic",
  "subtopic", "lesson", "practice", "quiz", "assessment",
] as const;
export type TaxonomyLevel = (typeof TAXONOMY_LEVELS)[number];

export type ImportanceTier = 1 | 2 | 3 | 4 | 5;

export const IMPORTANCE_TIERS: Record<ImportanceTier, { name: string; blurb: string }> = {
  1: {
    name: "Core Foundations",
    blurb: "Fundamental knowledge that unlocks nearly every other field.",
  },
  2: { name: "Major Academic Fields", blurb: "The main academic disciplines taught worldwide." },
  3: { name: "Professional Specialisations", blurb: "Career-track professional training." },
  4: { name: "Advanced Specialisations", blurb: "Research-level and frontier study." },
  5: {
    name: "Practical & Niche Skills",
    blurb: "Hands-on skills with immediate real-world value — just as valuable, organised differently.",
  },
};

export const ACCESS_TIERS = ["free", "standard", "premium", "pro", "ultimate"] as const;
export type AccessTier = (typeof ACCESS_TIERS)[number];

export const ACCESS_TIER_LABEL: Record<AccessTier, string> = {
  free: "Free",
  standard: "Standard",
  premium: "Premium",
  pro: "Pro",
  ultimate: "Ultimate",
};

export function accessRank(tier: AccessTier): number {
  return ACCESS_TIERS.indexOf(tier);
}

/** True when a learner holding `held` can open content requiring `needed`. */
export function accessAllows(held: AccessTier, needed: AccessTier): boolean {
  return accessRank(held) >= accessRank(needed);
}

export const EDUCATION_LEVELS = [
  "early", "primary", "secondary", "high_school", "college", "university",
  "vocational", "professional", "graduate", "postgraduate", "research",
] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const EDUCATION_LEVEL_LABEL: Record<EducationLevel, string> = {
  early: "Early learning",
  primary: "Primary",
  secondary: "Secondary",
  high_school: "High school",
  college: "College",
  university: "University",
  vocational: "Vocational",
  professional: "Professional",
  graduate: "Graduate",
  postgraduate: "Postgraduate",
  research: "Research",
};

export const DIFFICULTIES = ["beginner", "intermediate", "advanced", "expert"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/* ------------------------------ Teaching modes ---------------------------- */

export const TEACHING_MODES = [
  "explain", "teach", "practice", "quiz", "exam", "flashcards",
  "summarize", "simplify", "advanced", "socratic", "project", "revision",
] as const;
export type TeachingMode = (typeof TEACHING_MODES)[number];

export const TEACHING_MODE_META: Record<
  TeachingMode,
  { name: string; blurb: string; icon: string }
> = {
  explain: { name: "Explain", blurb: "Clear explanation of the concept.", icon: "💡" },
  teach: { name: "Teach", blurb: "Full step-by-step lesson.", icon: "👩‍🏫" },
  practice: { name: "Practice", blurb: "Exercises with worked solutions.", icon: "✍️" },
  quiz: { name: "Quiz", blurb: "Quick knowledge check.", icon: "❓" },
  exam: { name: "Exam", blurb: "Simulated timed examination.", icon: "🏁" },
  flashcards: { name: "Flashcards", blurb: "Revision cards for recall.", icon: "🃏" },
  summarize: { name: "Summarise", blurb: "Condense the material.", icon: "📝" },
  simplify: { name: "Simplify", blurb: "Explain it for a beginner.", icon: "🧸" },
  advanced: { name: "Advanced", blurb: "University / professional depth.", icon: "🎓" },
  socratic: { name: "Socratic", blurb: "Learn through guided questions.", icon: "🤔" },
  project: { name: "Project", blurb: "A practical build or task.", icon: "🛠️" },
  revision: { name: "Revision", blurb: "A revision plan for your exam date.", icon: "📅" },
};

/** Modes that need a paid learning tier (admin-configurable server-side). */
export const MODE_MIN_ACCESS: Record<TeachingMode, AccessTier> = {
  explain: "free",
  teach: "free",
  simplify: "free",
  summarize: "free",
  practice: "standard",
  quiz: "standard",
  flashcards: "standard",
  revision: "standard",
  socratic: "premium",
  advanced: "premium",
  exam: "premium",
  project: "pro",
};

/** High-stakes fields that must always carry a professional-advice disclaimer. */
const SENSITIVE_DOMAINS = new Set(["health", "law"]);
const SENSITIVE_FIELDS = new Set([
  "Finance",
  "Banking and Investment",
  "Medicine",
  "Nursing and Care",
  "Pharmacy",
  "Law",
  "Veterinary Science",
]);

export const HIGH_STAKES_DISCLAIMER =
  "Educational explanation only — not professional medical, legal or financial advice. Always confirm with a qualified professional before acting.";

/* --------------------------------- Records -------------------------------- */

export type SubjectNode = {
  subject_id: string;
  name: string;
  description: string;
  /** Domain id (e.g. "technology"). */
  category: string;
  categoryName: string;
  field: string;
  fieldId: string;
  importance_tier: ImportanceTier;
  difficulty: Difficulty;
  age_level: string;
  education_level: EducationLevel[];
  language: string;
  subscription_tier: AccessTier;
  prerequisites: string[];
  related_subjects: string[];
  career_paths: string[];
  estimated_learning_time: string;
  /** Position within its field, 0-based; drives the prerequisite chain. */
  order: number;
  featured: boolean;
  /** "seed" = shipped catalogue, "custom" = admin-authored, "ai" = discovered. */
  source: "seed" | "custom" | "ai";
  highStakes: boolean;
  keywords: string;
};

export type FieldNode = {
  fieldId: string;
  name: string;
  domainId: string;
  domainName: string;
  icon: string;
  importance_tier: ImportanceTier;
  subscription_tier: AccessTier;
  career_paths: string[];
  subjectCount: number;
};

export type DomainNode = {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  fieldCount: number;
  subjectCount: number;
};

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function difficultyFor(tier: ImportanceTier, order: number, total: number): Difficulty {
  const depth = total <= 1 ? 0 : order / (total - 1);
  if (tier >= 4) return depth > 0.5 ? "expert" : "advanced";
  if (tier === 3) return depth > 0.66 ? "advanced" : depth > 0.25 ? "intermediate" : "beginner";
  if (tier === 1) return depth > 0.75 ? "intermediate" : "beginner";
  return depth > 0.7 ? "advanced" : depth > 0.3 ? "intermediate" : "beginner";
}

function levelsFor(tier: ImportanceTier, difficulty: Difficulty): EducationLevel[] {
  if (tier === 1)
    return difficulty === "beginner"
      ? ["early", "primary", "secondary"]
      : ["secondary", "high_school", "vocational"];
  if (tier === 2)
    return difficulty === "beginner"
      ? ["primary", "secondary", "high_school"]
      : ["high_school", "college", "university"];
  if (tier === 3)
    return difficulty === "advanced"
      ? ["university", "professional", "graduate"]
      : ["college", "university", "professional"];
  if (tier === 4) return ["university", "graduate", "postgraduate", "research"];
  return ["vocational", "professional", "college"];
}

function ageFor(levels: EducationLevel[]): string {
  if (levels.includes("early")) return "5+";
  if (levels.includes("primary")) return "7+";
  if (levels.includes("secondary")) return "11+";
  if (levels.includes("high_school")) return "14+";
  return "16+";
}

function timeFor(difficulty: Difficulty): string {
  return difficulty === "beginner"
    ? "2-4 hours"
    : difficulty === "intermediate"
      ? "5-10 hours"
      : difficulty === "advanced"
        ? "12-25 hours"
        : "30+ hours";
}

function buildSubjects(domain: SeedDomain, field: SeedField): SubjectNode[] {
  const fieldId = `${domain.id}.${slugify(field.name)}`;
  const total = field.subjects.length;
  return field.subjects.map((name, index) => {
    const difficulty = difficultyFor(field.tier, index, total);
    const education_level = levelsFor(field.tier, difficulty);
    // Prerequisite engine: the two preceding subjects in the same field are
    // the natural prerequisites, which keeps ordering meaningful without
    // hand-authoring a graph for every record.
    const prerequisites = field.subjects
      .slice(Math.max(0, index - 2), index)
      .map((p) => `${fieldId}.${slugify(p)}`);
    const related = field.subjects
      .filter((_, i) => i !== index && Math.abs(i - index) <= 3)
      .slice(0, 5)
      .map((p) => `${fieldId}.${slugify(p)}`);
    return {
      subject_id: `${fieldId}.${slugify(name)}`,
      name,
      description: `${name} — part of ${field.name} in ${domain.name}. Learn it with an AI ${field.name} tutor at your own level.`,
      category: domain.id,
      categoryName: domain.name,
      field: field.name,
      fieldId,
      importance_tier: field.tier,
      difficulty,
      age_level: ageFor(education_level),
      education_level,
      language: "en",
      subscription_tier: field.access,
      prerequisites,
      related_subjects: related,
      career_paths: field.careers,
      estimated_learning_time: timeFor(difficulty),
      order: index,
      featured: field.tier <= 2 && index < 3,
      source: "seed",
      highStakes: SENSITIVE_DOMAINS.has(domain.id) || SENSITIVE_FIELDS.has(field.name),
      keywords: `${name} ${field.name} ${domain.name}`.toLowerCase(),
    };
  });
}

/* --------------------------------- Index ---------------------------------- */

const SUBJECT_INDEX: SubjectNode[] = [];
const FIELD_INDEX: FieldNode[] = [];
const DOMAIN_INDEX: DomainNode[] = [];

for (const domain of SEED_DOMAINS) {
  let domainSubjects = 0;
  for (const field of domain.fields) {
    const subjects = buildSubjects(domain, field);
    SUBJECT_INDEX.push(...subjects);
    domainSubjects += subjects.length;
    FIELD_INDEX.push({
      fieldId: `${domain.id}.${slugify(field.name)}`,
      name: field.name,
      domainId: domain.id,
      domainName: domain.name,
      icon: domain.icon,
      importance_tier: field.tier,
      subscription_tier: field.access,
      career_paths: field.careers,
      subjectCount: subjects.length,
    });
  }
  DOMAIN_INDEX.push({
    id: domain.id,
    name: domain.name,
    icon: domain.icon,
    blurb: domain.blurb,
    fieldCount: domain.fields.length,
    subjectCount: domainSubjects,
  });
}

const SUBJECT_BY_ID = new Map(SUBJECT_INDEX.map((s) => [s.subject_id, s]));

export function seedDomains(): DomainNode[] {
  return DOMAIN_INDEX;
}
export function seedFields(domainId?: string): FieldNode[] {
  return domainId ? FIELD_INDEX.filter((f) => f.domainId === domainId) : FIELD_INDEX;
}
export function seedSubjects(): SubjectNode[] {
  return SUBJECT_INDEX;
}
export function seedSubjectById(id: string): SubjectNode | undefined {
  return SUBJECT_BY_ID.get(id);
}
export function taxonomyStats() {
  return {
    domains: DOMAIN_INDEX.length,
    fields: FIELD_INDEX.length,
    subjects: SUBJECT_INDEX.length,
  };
}

/* --------------------------------- Search --------------------------------- */

export type SubjectFilter = {
  q?: string;
  domainId?: string;
  fieldId?: string;
  tier?: ImportanceTier;
  difficulty?: Difficulty;
  educationLevel?: EducationLevel;
  access?: AccessTier;
};

/**
 * Scores a subject against a free-text query. Intentionally forgiving so that
 * "how to become a lawyer", "learn accounting" and "JAMB mathematics" all land
 * on sensible results.
 */
export function scoreSubject(subject: SubjectNode, terms: string[]): number {
  if (!terms.length) return 1;
  const name = subject.name.toLowerCase();
  const haystack = `${subject.keywords} ${subject.career_paths.join(" ").toLowerCase()}`;
  let score = 0;
  for (const term of terms) {
    if (name === term) score += 40;
    else if (name.startsWith(term)) score += 22;
    else if (name.includes(term)) score += 14;
    else if (haystack.includes(term)) score += 6;
  }
  if (score === 0) return 0;
  // Foundational subjects surface first when relevance ties.
  score += (6 - subject.importance_tier) * 1.5;
  if (subject.featured) score += 2;
  return score;
}

const STOP_WORDS = new Set([
  "how", "to", "become", "a", "an", "the", "learn", "learning", "study", "studying",
  "for", "of", "in", "on", "about", "with", "and", "me", "i", "want", "teach",
  "beginners", "beginner", "course", "courses", "class", "classes", "subject",
]);

export function queryTerms(q: string): string[] {
  const raw = q.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
  const kept = raw.filter((t) => t.length > 1 && !STOP_WORDS.has(t));
  return kept.length ? kept.slice(0, 8) : raw.slice(0, 8);
}

export function filterSubjects(
  subjects: SubjectNode[],
  filter: SubjectFilter,
): SubjectNode[] {
  const terms = filter.q ? queryTerms(filter.q) : [];
  const scored: Array<{ s: SubjectNode; score: number }> = [];
  for (const s of subjects) {
    if (filter.domainId && s.category !== filter.domainId) continue;
    if (filter.fieldId && s.fieldId !== filter.fieldId) continue;
    if (filter.tier && s.importance_tier !== filter.tier) continue;
    if (filter.difficulty && s.difficulty !== filter.difficulty) continue;
    if (filter.educationLevel && !s.education_level.includes(filter.educationLevel)) continue;
    if (filter.access && !accessAllows(filter.access, s.subscription_tier)) continue;
    const score = scoreSubject(s, terms);
    if (score <= 0) continue;
    scored.push({ s, score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.s.importance_tier - b.s.importance_tier ||
      a.s.order - b.s.order ||
      a.s.name.localeCompare(b.s.name),
  );
  return scored.map((x) => x.s);
}

/** Careers -> subjects, for "which subjects should I study to become X?". */
export function subjectsForCareer(career: string, limit = 24): SubjectNode[] {
  const q = career.toLowerCase().trim();
  if (!q) return [];
  return SUBJECT_INDEX.filter((s) =>
    s.career_paths.some((c) => c.toLowerCase().includes(q) || q.includes(c.toLowerCase())),
  )
    .sort((a, b) => a.importance_tier - b.importance_tier || a.order - b.order)
    .slice(0, limit);
}

export function allCareers(): string[] {
  const set = new Set<string>();
  FIELD_INDEX.forEach((f) => f.career_paths.forEach((c) => set.add(c)));
  return [...set].sort();
}

/* ------------------------- Featured home sections -------------------------- */

export type FeaturedSection = { id: string; title: string; subjects: SubjectNode[] };

const FEATURED_PICKS: Array<{ id: string; title: string; pick: (s: SubjectNode) => boolean }> = [
  { id: "most-important", title: "Most important", pick: (s) => s.importance_tier === 1 && s.order < 2 },
  { id: "core-foundations", title: "Core foundations", pick: (s) => s.importance_tier === 1 },
  { id: "career-skills", title: "Career skills", pick: (s) => s.category === "practical" && s.field === "Career Development" },
  { id: "technology", title: "Technology", pick: (s) => s.category === "technology" && s.order < 3 },
  { id: "science", title: "Science", pick: (s) => s.category === "science" && s.order < 3 },
  { id: "business", title: "Business", pick: (s) => s.category === "business" && s.order < 3 },
  { id: "humanities", title: "Humanities", pick: (s) => s.category === "humanities" && s.order < 3 },
  { id: "creative", title: "Creative arts", pick: (s) => s.category === "creative" && s.order < 3 },
  { id: "practical", title: "Practical skills", pick: (s) => s.importance_tier === 5 && s.order < 2 },
  { id: "advanced", title: "Advanced studies", pick: (s) => s.importance_tier === 4 && s.order < 3 },
  { id: "exams", title: "Exam preparation", pick: (s) => s.category === "exams" },
];

export function featuredSections(perSection = 8): FeaturedSection[] {
  return FEATURED_PICKS.map((section) => ({
    id: section.id,
    title: section.title,
    subjects: SUBJECT_INDEX.filter(section.pick).slice(0, perSection),
  })).filter((s) => s.subjects.length > 0);
}

/* ------------------------- Plan -> access tier mapping --------------------- */

/**
 * Maps an existing BQ Sqwad Learning plan + premium add-on tier onto the
 * five learning access tiers. Admin overrides are applied server-side.
 */
export function defaultAccessForPlan(
  planId: string | null | undefined,
  premiumTierId: string | null | undefined,
  active: boolean,
): AccessTier {
  if (!active) return "free";
  const base: AccessTier =
    planId === "school"
      ? "ultimate"
      : planId === "academy"
        ? "pro"
        : planId === "scholar"
          ? "premium"
          : "free";
  const bump: AccessTier =
    premiumTierId === "elite"
      ? "ultimate"
      : premiumTierId === "premium"
        ? "pro"
        : premiumTierId === "plus"
          ? "premium"
          : "free";
  return accessRank(bump) > accessRank(base) ? bump : base;
}
