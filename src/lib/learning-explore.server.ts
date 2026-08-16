/**
 * BQ Sqwad Learning — Explorer engine (server only).
 *
 * Responsibilities
 *  - Server-side search, filtering, faceting and pagination over the subject
 *    taxonomy. The browser never receives the whole catalogue.
 *  - Admin Subject Studio storage: admin-authored subjects live in Firestore
 *    (`learningSubjectDocs/{subject_id}`) and are merged over the shipped seed,
 *    so the catalogue scales without redeploys or frontend hard-coding.
 *  - Multilingual teaching: the supported teaching languages and the language
 *    instruction block used by every AI teaching prompt.
 *  - AI learning-path generation, persisted per user in `learningPaths/{id}`.
 */
import { adminDeleteDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  accessAllows,
  ACCESS_TIERS,
  DIFFICULTIES,
  EDUCATION_LEVELS,
  filterSubjects,
  featuredSections,
  seedDomains,
  seedFields,
  seedSubjectById,
  seedSubjects,
  slugify,
  taxonomyStats,
  TEACHING_MODES,
  type AccessTier,
  type Difficulty,
  type EducationLevel,
  type ImportanceTier,
  type SubjectNode,
} from "@/lib/learning-taxonomy";

/* ------------------------------ Multilingual ------------------------------- */

export type TeachingLanguage = {
  id: string;
  name: string;
  /** Shown in the picker; a native label helps learners self-select. */
  native: string;
  region: "global" | "africa";
};

export const TEACHING_LANGUAGES: TeachingLanguage[] = [
  { id: "en", name: "English", native: "English", region: "global" },
  { id: "en-NG", name: "Nigerian English", native: "Nigerian English", region: "africa" },
  { id: "pcm", name: "Nigerian Pidgin", native: "Naija Pidgin", region: "africa" },
  { id: "yo", name: "Yoruba", native: "Yorùbá", region: "africa" },
  { id: "ig", name: "Igbo", native: "Ìgbò", region: "africa" },
  { id: "ha", name: "Hausa", native: "Hausa", region: "africa" },
  { id: "sw", name: "Swahili", native: "Kiswahili", region: "africa" },
  { id: "fr", name: "French", native: "Français", region: "global" },
  { id: "es", name: "Spanish", native: "Español", region: "global" },
  { id: "pt", name: "Portuguese", native: "Português", region: "global" },
  { id: "ar", name: "Arabic", native: "العربية", region: "global" },
  { id: "hi", name: "Hindi", native: "हिन्दी", region: "global" },
];

export function teachingLanguageById(id: string | null | undefined): TeachingLanguage {
  return TEACHING_LANGUAGES.find((l) => l.id === id) ?? TEACHING_LANGUAGES[0]!;
}

/**
 * Language instruction appended to every teaching prompt. Technical terms stay
 * in English on purpose so learners can still recognise them in exams.
 */
export function languageInstruction(id: string | null | undefined): string {
  const lang = teachingLanguageById(id);
  if (lang.id === "en") return "Teach in clear international English.";
  return [
    `Teach entirely in ${lang.name} (${lang.native}); the learner has chosen it.`,
    "Keep established technical terms, formulas, symbols and proper nouns in English,",
    "then explain each one in the learner's language the first time it appears.",
    "Use everyday examples familiar to speakers of that language.",
  ].join(" ");
}

/* --------------------------- Admin-authored subjects ----------------------- */

const CUSTOM_COLLECTION = "learningSubjectDocs";

function toSubjectNode(row: Record<string, unknown>): SubjectNode | null {
  const id = String(row.subject_id ?? "").trim();
  const name = String(row.name ?? "").trim();
  if (!id || !name) return null;
  const list = (value: unknown): string[] =>
    Array.isArray(value)
      ? value
          .map((v) => String(v))
          .filter(Boolean)
          .slice(0, 24)
      : [];
  const tier = Number(row.importance_tier ?? 3);
  const levels = list(row.education_level).filter((l): l is EducationLevel =>
    (EDUCATION_LEVELS as readonly string[]).includes(l),
  );
  const difficulty = String(row.difficulty ?? "beginner");
  const access = String(row.subscription_tier ?? "free");
  return {
    subject_id: id,
    name,
    description: String(row.description ?? ""),
    category: String(row.category ?? "practical"),
    categoryName: String(row.categoryName ?? row.category ?? "Practical"),
    field: String(row.field ?? "General"),
    fieldId: String(row.fieldId ?? slugify(String(row.field ?? "general"))),
    importance_tier: (tier >= 1 && tier <= 5 ? tier : 3) as ImportanceTier,
    difficulty: ((DIFFICULTIES as readonly string[]).includes(difficulty)
      ? difficulty
      : "beginner") as Difficulty,
    age_level: String(row.age_level ?? "13+"),
    education_level: levels.length ? levels : (["secondary"] as EducationLevel[]),
    language: String(row.language ?? "en"),
    subscription_tier: ((ACCESS_TIERS as readonly string[]).includes(access)
      ? access
      : "free") as AccessTier,
    prerequisites: list(row.prerequisites),
    related_subjects: list(row.related_subjects),
    career_paths: list(row.career_paths),
    estimated_learning_time: String(row.estimated_learning_time ?? "20 hours"),
    order: Number(row.order ?? 0) || 0,
    featured: row.featured === true,
    source: row.source === "ai" ? "ai" : "custom",
    highStakes: row.highStakes === true,
    keywords: `${name} ${String(row.description ?? "")} ${list(row.career_paths).join(" ")}`
      .toLowerCase()
      .trim(),
  };
}

let customCache: { at: number; rows: SubjectNode[] } | null = null;

/** Admin-authored subjects, cached briefly so the Explorer stays fast. */
export async function customSubjects(force = false): Promise<SubjectNode[]> {
  if (!force && customCache && Date.now() - customCache.at < 60_000) return customCache.rows;
  try {
    const rows = await adminQuery({
      from: [{ collectionId: CUSTOM_COLLECTION }],
      limit: 5000,
    });
    const mapped = rows
      .map((row) => toSubjectNode(row as Record<string, unknown>))
      .filter((s): s is SubjectNode => s !== null && !s.subject_id.startsWith("__"));
    customCache = { at: Date.now(), rows: mapped };
    return mapped;
  } catch (error) {
    console.error("customSubjects failed", error);
    return customCache?.rows ?? [];
  }
}

/** Seed catalogue with admin-authored subjects merged over it by id. */
export async function allSubjects(): Promise<SubjectNode[]> {
  const custom = await customSubjects();
  if (!custom.length) return seedSubjects();
  const byId = new Map(seedSubjects().map((s) => [s.subject_id, s]));
  custom.forEach((s) => byId.set(s.subject_id, s));
  return [...byId.values()];
}

export async function subjectById(id: string): Promise<SubjectNode | null> {
  const custom = (await customSubjects()).find((s) => s.subject_id === id);
  return custom ?? seedSubjectById(id) ?? null;
}

/* --------------------------------- Explorer -------------------------------- */

export type ExploreQuery = {
  q?: string;
  domainId?: string;
  fieldId?: string;
  tier?: ImportanceTier;
  difficulty?: Difficulty;
  educationLevel?: EducationLevel;
  access?: AccessTier;
  language?: string;
  career?: string;
  page: number;
  pageSize: number;
};

export type ExploreResult = {
  subjects: SubjectNode[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  facets: {
    domains: Array<{ id: string; name: string; count: number }>;
    difficulties: Array<{ id: string; count: number }>;
    educationLevels: Array<{ id: string; count: number }>;
  };
};

/** Server-side search + pagination. Only one page of rows ever leaves here. */
export async function exploreSubjects(query: ExploreQuery): Promise<ExploreResult> {
  const pool = await allSubjects();
  let matched = filterSubjects(pool, {
    q: query.q,
    domainId: query.domainId,
    fieldId: query.fieldId,
    tier: query.tier,
    difficulty: query.difficulty,
    educationLevel: query.educationLevel,
    access: query.access,
  });
  if (query.career) {
    const needle = query.career.toLowerCase();
    matched = matched.filter((s) => s.career_paths.some((c) => c.toLowerCase().includes(needle)));
  }

  const domainCounts = new Map<string, { name: string; count: number }>();
  const difficultyCounts = new Map<string, number>();
  const levelCounts = new Map<string, number>();
  for (const s of matched) {
    const d = domainCounts.get(s.category);
    domainCounts.set(s.category, { name: s.categoryName, count: (d?.count ?? 0) + 1 });
    difficultyCounts.set(s.difficulty, (difficultyCounts.get(s.difficulty) ?? 0) + 1);
    s.education_level.forEach((l) => levelCounts.set(l, (levelCounts.get(l) ?? 0) + 1));
  }

  const pageSize = Math.min(Math.max(query.pageSize, 6), 48);
  const pages = Math.max(1, Math.ceil(matched.length / pageSize));
  const page = Math.min(Math.max(query.page, 1), pages);
  const start = (page - 1) * pageSize;

  return {
    subjects: matched.slice(start, start + pageSize),
    total: matched.length,
    page,
    pageSize,
    pages,
    facets: {
      domains: [...domainCounts.entries()]
        .map(([id, v]) => ({ id, name: v.name, count: v.count }))
        .sort((a, b) => b.count - a.count),
      difficulties: [...difficultyCounts.entries()]
        .map(([id, count]) => ({ id, count }))
        .sort((a, b) => b.count - a.count),
      educationLevels: [...levelCounts.entries()]
        .map(([id, count]) => ({ id, count }))
        .sort((a, b) => b.count - a.count),
    },
  };
}

/** Everything the Explorer landing needs: sections, filters and counts. */
export async function exploreShell() {
  const [pool] = await Promise.all([allSubjects()]);
  const custom = pool.length - taxonomyStats().subjects;
  return {
    domains: seedDomains(),
    fields: seedFields(),
    sections: featuredSections(8),
    languages: TEACHING_LANGUAGES,
    modes: [...TEACHING_MODES],
    difficulties: [...DIFFICULTIES],
    educationLevels: [...EDUCATION_LEVELS],
    accessTiers: [...ACCESS_TIERS],
    stats: { ...taxonomyStats(), custom: custom > 0 ? custom : 0, total: pool.length },
  };
}

/** Subject detail with prerequisites and related subjects resolved. */
export async function subjectDetail(id: string) {
  const subject = await subjectById(id);
  if (!subject) return null;
  const pool = await allSubjects();
  const byId = new Map(pool.map((s) => [s.subject_id, s]));
  const lite = (s: SubjectNode) => ({
    subject_id: s.subject_id,
    name: s.name,
    description: s.description,
    difficulty: s.difficulty,
    subscription_tier: s.subscription_tier,
  });
  const prerequisites = subject.prerequisites
    .map((p) => byId.get(p))
    .filter((s): s is SubjectNode => Boolean(s))
    .map(lite);
  const related = subject.related_subjects
    .map((p) => byId.get(p))
    .filter((s): s is SubjectNode => Boolean(s))
    .map(lite);
  const siblings = pool
    .filter((s) => s.fieldId === subject.fieldId && s.subject_id !== subject.subject_id)
    .sort((a, b) => a.order - b.order)
    .slice(0, 8)
    .map(lite);
  return { subject, prerequisites, related, siblings };
}

/**
 * Prerequisite chain, deepest foundation first, so a learner is never dropped
 * into an advanced subject without the groundwork.
 */
export async function prerequisiteChain(id: string, depth = 3): Promise<SubjectNode[]> {
  const pool = await allSubjects();
  const byId = new Map(pool.map((s) => [s.subject_id, s]));
  const seen = new Set<string>([id]);
  const out: SubjectNode[] = [];
  let frontier = byId.get(id)?.prerequisites ?? [];
  for (let level = 0; level < depth && frontier.length; level += 1) {
    const next: string[] = [];
    for (const pid of frontier) {
      if (seen.has(pid)) continue;
      seen.add(pid);
      const node = byId.get(pid);
      if (!node) continue;
      out.unshift(node);
      next.push(...node.prerequisites);
    }
    frontier = next;
  }
  return out;
}

/* ----------------------------- Learning paths ------------------------------ */

export type PathWeek = {
  week: number;
  focus: string;
  topics: string[];
  practice: string;
  milestone: string;
};

export type LearningPath = {
  id: string;
  uid: string;
  subjectId: string;
  subjectName: string;
  goal: string;
  language: string;
  weeks: number;
  minutesPerDay: number;
  level: string;
  summary: string;
  foundations: string[];
  plan: PathWeek[];
  careerOutcomes: string[];
  createdAt: string;
};

function parsePathJson(text: string): {
  summary: string;
  plan: PathWeek[];
  careerOutcomes: string[];
} {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no json");
  const raw = JSON.parse(text.slice(start, end + 1)) as {
    summary?: unknown;
    plan?: unknown;
    careerOutcomes?: unknown;
  };
  const plan = Array.isArray(raw.plan)
    ? raw.plan.slice(0, 52).map((row, index) => {
        const r = (row ?? {}) as Record<string, unknown>;
        return {
          week: Number(r.week ?? index + 1) || index + 1,
          focus: String(r.focus ?? "").slice(0, 200),
          topics: Array.isArray(r.topics)
            ? r.topics.map((t) => String(t).slice(0, 160)).slice(0, 8)
            : [],
          practice: String(r.practice ?? "").slice(0, 400),
          milestone: String(r.milestone ?? "").slice(0, 200),
        };
      })
    : [];
  if (!plan.length) throw new Error("empty plan");
  return {
    summary: String(raw.summary ?? "").slice(0, 1200),
    plan,
    careerOutcomes: Array.isArray(raw.careerOutcomes)
      ? raw.careerOutcomes.map((c) => String(c).slice(0, 120)).slice(0, 8)
      : [],
  };
}

export async function generateLearningPath(input: {
  uid: string;
  subjectId: string;
  goal: string;
  weeks: number;
  minutesPerDay: number;
  level: string;
  language: string;
}): Promise<LearningPath> {
  const subject = await subjectById(input.subjectId);
  if (!subject) throw new Error("That subject isn't in the catalogue.");

  // Deduplication / History check: don't suggest the same plan if it matches the goal and subject
  const existingPaths = await listLearningPaths(input.uid, 5);
  const match = existingPaths.find(p => p.subjectId === input.subjectId && p.goal.toLowerCase() === input.goal.toLowerCase());
  if (match) {
    return match;
  }

  const foundations = (await prerequisiteChain(input.subjectId, 2)).map((s) => s.name);
  
  // Deduplication / History check: don't suggest the same plan if it matches the goal and subject
  const existingPaths = await listLearningPaths(input.uid, 5);
  const match = existingPaths.find(p => p.subjectId === input.subjectId && p.goal.toLowerCase() === input.goal.toLowerCase());
  if (match) {
    return match;
  }

  const { runAssistant } = await import("@/lib/assistant.server");

  const prompt = [
    "You are a curriculum planner for BQ Sqwad Learning.",
    languageInstruction(input.language),
    `Subject: ${subject.name} (${subject.field}, ${subject.categoryName}).`,
    `Subject description: ${subject.description}`,
    foundations.length ? `Assumed foundations: ${foundations.join(", ")}.` : "",
    `Learner level: ${input.level || subject.difficulty}.`,
    `Learner goal: ${input.goal || `become confident in ${subject.name}`}.`,
    `Build a ${input.weeks}-week plan at ${input.minutesPerDay} minutes per day.`,
    "Ensure the path has a logical progression from fundamentals to advanced concepts.",
    "Ground every week in real, teachable content — no filler weeks.",
    "Do not claim any official examination-body affiliation or accreditation.",
    "Reply with JSON only, no markdown fence:",
    '{"summary":"...","plan":[{"week":1,"focus":"...","topics":["..."],"practice":"...","milestone":"..."}],"careerOutcomes":["..."]}',
  ]
    .filter(Boolean)
    .join("\n");

  const { text } = await runAssistant({
    feature: `learning-path:${input.subjectId}`,
    system: `You are the BQ Sqwad Learning planner for the subject "${subject.name}".`,
    prompt,
  });
  let parsed;
  try {
    parsed = parsePathJson(text);
  } catch {
    throw new Error("The planner returned an unreadable plan. Please try again.");
  }

  const id = `${input.uid.slice(0, 12)}-${Date.now().toString(36)}`;
  const path: LearningPath = {
    id,
    uid: input.uid,
    subjectId: subject.subject_id,
    subjectName: subject.name,
    goal: input.goal.slice(0, 400),
    language: input.language,
    weeks: input.weeks,
    minutesPerDay: input.minutesPerDay,
    level: input.level,
    summary: parsed.summary,
    foundations,
    plan: parsed.plan,
    careerOutcomes: parsed.careerOutcomes.length ? parsed.careerOutcomes : subject.career_paths,
    createdAt: new Date().toISOString(),
  };
  try {
    await adminSetDoc(`learningPaths/${id}`, path as never);
  } catch (error) {
    console.error("learning path save failed", error);
  }
  return path;
}

export async function listLearningPaths(uid: string, limit = 20): Promise<LearningPath[]> {
  try {
    const rows = await adminQuery({
      from: [{ collectionId: "learningPaths" }],
      where: {
        fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
      },
      limit: 200,
    });
    return (rows as unknown as LearningPath[])
      .filter((r) => r && r.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, limit);
  } catch (error) {
    console.error("listLearningPaths failed", error);
    return [];
  }
}

/* -------------------------- Admin Subject Studio --------------------------- */

export type SubjectDraft = {
  subject_id?: string;
  name: string;
  description: string;
  category: string;
  categoryName?: string;
  field: string;
  importance_tier: number;
  difficulty: string;
  age_level: string;
  education_level: string[];
  language: string;
  subscription_tier: string;
  prerequisites: string[];
  related_subjects: string[];
  career_paths: string[];
  estimated_learning_time: string;
  order?: number;
  featured?: boolean;
  highStakes?: boolean;
};

export async function adminUpsertSubject(draft: SubjectDraft): Promise<SubjectNode> {
  const id = (draft.subject_id?.trim() || slugify(`${draft.field}-${draft.name}`)).slice(0, 90);
  if (!id) throw new Error("A subject id could not be derived from that name.");
  const node = toSubjectNode({
    ...draft,
    subject_id: id,
    fieldId: slugify(draft.field),
    categoryName: draft.categoryName ?? draft.category,
    source: "custom",
  });
  if (!node) throw new Error("That subject is missing a name.");
  await adminSetDoc(`${CUSTOM_COLLECTION}/${id}`, {
    ...node,
    updatedAt: new Date().toISOString(),
  } as never);
  customCache = null;
  return node;
}

export async function adminDeleteSubject(id: string): Promise<void> {
  await adminDeleteDoc(`${CUSTOM_COLLECTION}/${id}`);
  customCache = null;
}

/** Bulk import. Rejected rows are reported rather than silently dropped. */
export async function adminImportSubjects(
  drafts: SubjectDraft[],
): Promise<{ saved: number; failed: Array<{ name: string; reason: string }> }> {
  const failed: Array<{ name: string; reason: string }> = [];
  let saved = 0;
  for (const draft of drafts.slice(0, 500)) {
    try {
      await adminUpsertSubject(draft);
      saved += 1;
    } catch (error) {
      failed.push({
        name: draft?.name ?? "(unnamed)",
        reason: error instanceof Error ? error.message : "unknown error",
      });
    }
  }
  customCache = null;
  return { saved, failed };
}

export async function adminSubjectOverview() {
  const custom = await customSubjects(true);
  const seed = taxonomyStats();
  const byDomain = new Map<string, number>();
  custom.forEach((s) => byDomain.set(s.category, (byDomain.get(s.category) ?? 0) + 1));
  return {
    seed,
    customCount: custom.length,
    custom: custom.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300),
    byDomain: [...byDomain.entries()].map(([id, count]) => ({ id, count })),
  };
}

export function accessGate(held: AccessTier, needed: AccessTier): boolean {
  return accessAllows(held, needed);
}
