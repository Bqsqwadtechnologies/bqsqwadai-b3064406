/**
 * BQ Sqwad Learning — Explorer + Subject Studio server functions.
 *
 * Thin wrappers only: every runtime helper lives in `learning-explore.server.ts`
 * so build-time server-function splitting cannot strip a sibling away.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const exploreInput = z.object({
  q: z.string().trim().max(160).optional(),
  domainId: z.string().trim().max(60).optional(),
  fieldId: z.string().trim().max(80).optional(),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
  difficulty: z.enum(["beginner", "intermediate", "advanced", "expert"]).optional(),
  educationLevel: z
    .enum([
      "early",
      "primary",
      "secondary",
      "high_school",
      "college",
      "university",
      "vocational",
      "professional",
      "graduate",
      "postgraduate",
      "research",
    ])
    .optional(),
  access: z.enum(["free", "standard", "premium", "pro", "ultimate"]).optional(),
  career: z.string().trim().max(80).optional(),
  page: z.number().int().min(1).max(500).default(1),
  pageSize: z.number().int().min(6).max(48).default(24),
});

const pathInput = z.object({
  idToken: z.string().min(20),
  subjectId: z.string().trim().min(1).max(90),
  goal: z.string().trim().max(400).default(""),
  weeks: z.number().int().min(2).max(24).default(8),
  minutesPerDay: z.number().int().min(10).max(240).default(30),
  level: z.string().trim().max(40).default(""),
  language: z.string().trim().max(10).default("en"),
});

const subjectDraft = z.object({
  subject_id: z.string().trim().max(90).optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1200).default(""),
  category: z.string().trim().min(1).max(60),
  categoryName: z.string().trim().max(80).optional(),
  field: z.string().trim().min(1).max(90),
  importance_tier: z.number().int().min(1).max(5).default(3),
  difficulty: z.enum(["beginner", "intermediate", "advanced", "expert"]).default("beginner"),
  age_level: z.string().trim().max(20).default("13+"),
  education_level: z.array(z.string().trim().max(20)).max(6).default(["secondary"]),
  language: z.string().trim().max(10).default("en"),
  subscription_tier: z
    .enum(["free", "standard", "premium", "pro", "ultimate"])
    .default("free"),
  prerequisites: z.array(z.string().trim().max(90)).max(12).default([]),
  related_subjects: z.array(z.string().trim().max(90)).max(12).default([]),
  career_paths: z.array(z.string().trim().max(80)).max(12).default([]),
  estimated_learning_time: z.string().trim().max(40).default("20 hours"),
  order: z.number().int().min(0).max(999).optional(),
  featured: z.boolean().optional(),
  highStakes: z.boolean().optional(),
});

/** Public: filters, sections and catalogue size for the Explorer shell. */
export const getExploreShell = createServerFn({ method: "GET" }).handler(async () => {
  const explore = await import("./learning-explore.server");
  return explore.exploreShell();
});

/** Public: paginated, server-side subject search. */
export const searchSubjects = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => exploreInput.parse(data ?? {}))
  .handler(async ({ data }) => {
    const explore = await import("./learning-explore.server");
    return explore.exploreSubjects(data);
  });

/** Public: one subject with prerequisites, related and field siblings. */
export const getSubject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ subjectId: z.string().trim().min(1).max(90) }).parse(data),
  )
  .handler(async ({ data }) => {
    const explore = await import("./learning-explore.server");
    return explore.subjectDetail(data.subjectId);
  });

/** Signed-in: generate and store a personalised, multilingual learning path. */
export const buildLearningPath = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => pathInput.parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const explore = await import("./learning-explore.server");
    try {
      const path = await explore.generateLearningPath({
        uid: user.uid,
        subjectId: data.subjectId,
        goal: data.goal,
        weeks: data.weeks,
        minutesPerDay: data.minutesPerDay,
        level: data.level,
        language: data.language,
      });
      return { ok: true as const, path };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "The planner is unavailable right now.",
      };
    }
  });

/** Signed-in: the caller's saved learning paths. */
export const getMyLearningPaths = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    const explore = await import("./learning-explore.server");
    return explore.listLearningPaths(user.uid);
  });

/* ------------------------------ Subject Studio ----------------------------- */

export const adminSubjectStudio = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string().min(20) }).parse(data))
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Admins only.");
    const explore = await import("./learning-explore.server");
    return explore.adminSubjectOverview();
  });

export const adminSaveSubject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string().min(20), draft: subjectDraft }).parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Admins only.");
    const explore = await import("./learning-explore.server");
    const subject = await explore.adminUpsertSubject(data.draft);
    return { subject };
  });

export const adminRemoveSubject = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), subjectId: z.string().trim().min(1).max(90) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Admins only.");
    const explore = await import("./learning-explore.server");
    await explore.adminDeleteSubject(data.subjectId);
    return { ok: true as const };
  });

export const adminBulkImportSubjects = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken: z.string().min(20), drafts: z.array(subjectDraft).min(1).max(500) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const guard = await import("./learning-guard.server");
    const user = await guard.requireUser(data.idToken);
    if (!user.isAdmin) throw new Error("Admins only.");
    const explore = await import("./learning-explore.server");
    return explore.adminImportSubjects(data.drafts);
  });
