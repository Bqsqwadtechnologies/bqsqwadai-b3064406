/**
 * Admin server functions for the Life Mathis Knowledge Center.
 *
 * Every handler passes through `requirePermission("training.manage")`, the same
 * role-based gate used by the rest of the admin dashboard, and every mutation is
 * audit-logged. Normal users can never reach these.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  CONFIDENCE_LEVELS,
  CITATION_MODES,
  KNOWLEDGE_STATUSES,
  KNOWLEDGE_TYPES,
  LICENSE_STATUSES,
  RESPONSE_DEPTHS,
  SOURCE_TYPES,
} from "./lifematters-catalog";

const idToken = z.string().min(20);

async function gate(token: string) {
  const guard = await import("./learning-guard.server");
  const access = await import("./admin-access.server");
  const identity = await access.requirePermission(token, "training.manage", await guard.callerIp());
  return { identity, access };
}

const knowledgeInput = z.object({
  id: z.string().trim().max(120).optional(),
  title: z.string().trim().min(3).max(200),
  category: z.string().trim().min(2).max(80),
  subcategory: z.string().trim().max(80).default(""),
  type: z.enum(KNOWLEDGE_TYPES),
  content: z.string().trim().min(10).max(60_000),
  summary: z.string().trim().max(2_000).default(""),
  tags: z.array(z.string().trim().max(40)).max(30).default([]),
  source: z.string().trim().max(300).default(""),
  author: z.string().trim().max(200).default(""),
  sourceType: z.enum(SOURCE_TYPES),
  licenseStatus: z.enum(LICENSE_STATUSES),
  reference: z.string().trim().max(500).default(""),
  status: z.enum(KNOWLEDGE_STATUSES),
  active: z.boolean().default(true),
  priority: z.number().min(0).max(100).default(50),
  confidence: z.enum(CONFIDENCE_LEVELS),
  relatedTopics: z.array(z.string().trim().max(60)).max(20).default([]),
  // Structured wisdom fields — all optional, so simple entries stay simple.
  problem: z.string().trim().max(2_000).optional(),
  principle: z.string().trim().max(2_000).optional(),
  reasoning: z.string().trim().max(6_000).optional(),
  keyLessons: z.array(z.string().trim().max(400)).max(20).optional(),
  options: z.array(z.string().trim().max(400)).max(20).optional(),
  commonMistakes: z.array(z.string().trim().max(400)).max(20).optional(),
  consequences: z.string().trim().max(4_000).optional(),
  resolution: z.string().trim().max(4_000).optional(),
  reflectionQuestion: z.string().trim().max(600).optional(),
  practicalAction: z.string().trim().max(1_000).optional(),
});

/** Knowledge list, stats, categories, feedback and subscriber overview. */
export const adminLifeMattersOverview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        status: z.enum([...KNOWLEDGE_STATUSES, "all"]).default("all"),
        category: z.string().trim().max(80).optional(),
        type: z.enum(KNOWLEDGE_TYPES).optional(),
        search: z.string().trim().max(120).optional(),
        sort: z.enum(["updated", "newest", "oldest", "priority", "used"]).default("updated"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const [
      rawItems,
      stats,
      config,
      categories,
      feedback,
      gaps,
      health,
      popular,
      unused,
      configVersions,
    ] = await Promise.all([
      engine.listKnowledge({
        status: data.status,
        ...(data.category ? { category: data.category } : {}),
        ...(data.type ? { type: data.type } : {}),
        ...(data.search ? { search: data.search } : {}),
        limit: 200,
      }),
      engine.knowledgeStats(),
      engine.getConfig(true),
      engine.allCategories(),
      engine.listFeedback(50),
      engine.listKnowledgeGaps(40),
      engine.indexHealth(),
      engine.mostRetrieved(10),
      engine.leastRetrieved(10),
      engine.listConfigVersions(20),
    ]);
    const items = [...rawItems].sort((a, b) => {
      if (data.sort === "newest") return a.dateAdded < b.dateAdded ? 1 : -1;
      if (data.sort === "oldest") return a.dateAdded > b.dateAdded ? 1 : -1;
      if (data.sort === "priority") return b.priority - a.priority;
      return a.dateUpdated < b.dateUpdated ? 1 : -1;
    });
    type Subscriber = Awaited<
      ReturnType<typeof import("./solutions.server").listSubscriptions>
    >[number];
    let subscribers: Subscriber[] = [];
    try {
      const solutions = await import("./solutions.server");
      subscribers = (await solutions.listSubscriptions(300)).filter(
        (row) => row.productId === "lifematters",
      );
    } catch {
      subscribers = [];
    }
    return {
      items,
      stats,
      config,
      categories,
      feedback,
      subscribers,
      gaps,
      health,
      popular,
      unused,
      configVersions,
    };
  });

/**
 * Admin test mode: run a real question through the live retrieval engine and see
 * exactly what would ground the answer — matched entries, scores and the prompt
 * grounding block. Read-only; it never records a knowledge gap as a user query.
 */
export const adminTestLifeMattersRetrieval = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, question: z.string().trim().min(3).max(1_000) }).parse(data),
  )
  .handler(async ({ data }) => {
    await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const sources = await engine.retrieveKnowledge(data.question, 8);
    return {
      question: data.question,
      coverage:
        sources.length === 0
          ? ("none" as const)
          : sources.length <= 2
            ? ("low" as const)
            : ("good" as const),
      sources,
    };
  });

/** Create or update one knowledge item (writes a new version every time). */
export const adminSaveLifeMattersKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken, item: knowledgeInput }).parse(data))
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const saved = await engine.upsertKnowledge(data.item, {
      uid: identity.uid,
      email: identity.email,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.save",
      target: saved.id,
      summary: `${data.item.id ? "Updated" : "Created"} "${saved.title}" (v${saved.version}, ${saved.status})`,
    });
    return saved;
  });

/** Publish / approve / review / draft / archive one item. */
export const adminSetLifeMattersStatus = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        id: z.string().trim().min(3).max(120),
        status: z.enum(KNOWLEDGE_STATUSES),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const saved = await engine.setKnowledgeStatus(data.id, data.status, {
      uid: identity.uid,
      email: identity.email,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.status",
      target: data.id,
      summary: `"${saved.title}" → ${data.status}`,
    });
    return saved;
  });

export const adminDeleteLifeMattersKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().trim().min(3).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    await engine.deleteKnowledge(data.id);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.delete",
      target: data.id,
      summary: `Deleted knowledge item ${data.id}`,
      severity: "alert",
    });
    return { deleted: true as const };
  });

export const adminLifeMattersVersions = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().trim().min(3).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    await gate(data.idToken);
    const engine = await import("./lifematters.server");
    return engine.listVersions(data.id, 25);
  });

export const adminRestoreLifeMattersVersion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken, id: z.string().trim().min(3).max(120), version: z.number().int().min(1) })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const saved = await engine.restoreVersion(data.id, data.version, {
      uid: identity.uid,
      email: identity.email,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.restore",
      target: data.id,
      summary: `Restored v${data.version} of "${saved.title}" as v${saved.version}`,
    });
    return saved;
  });

/** Bulk import. Everything lands as DRAFT for review. */
export const adminImportLifeMattersKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        fileName: z.string().trim().min(1).max(200),
        format: z.enum(["txt", "csv", "json"]),
        text: z.string().min(20).max(400_000),
        category: z.string().trim().max(80).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const result = await engine.importKnowledge(
      {
        fileName: data.fileName,
        format: data.format,
        text: data.text,
        ...(data.category ? { category: data.category } : {}),
      },
      { uid: identity.uid, email: identity.email },
    );
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.import",
      target: data.fileName,
      summary: `Imported ${result.created} draft item(s) from ${data.fileName}`,
    });
    return result;
  });

/** Life Mathis system instructions, categories, behaviour and master switch. */
export const adminSaveLifeMattersConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken,
        systemInstructions: z.string().trim().max(8_000).optional(),
        extraCategories: z.array(z.string().trim().max(60)).max(60).optional(),
        enabled: z.boolean().optional(),
        tone: z.string().trim().max(600).optional(),
        responseDepth: z.enum(RESPONSE_DEPTHS).optional(),
        teachingStyle: z.string().trim().max(600).optional(),
        preferredFrameworks: z.string().trim().max(600).optional(),
        lifePhilosophy: z.string().trim().max(1_000).optional(),
        citationMode: z.enum(CITATION_MODES).optional(),
        knowledgePriorities: z.array(z.string().trim().max(60)).max(20).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const { idToken: _token, ...patch } = data;
    const next = Object.fromEntries(
      Object.entries(patch).filter(([, value]) => value !== undefined),
    );
    const saved = await engine.saveConfig(next, {
      uid: identity.uid,
      email: identity.email,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.config.save",
      target: "config/lifeMatters",
      summary: `Life Mathis settings updated to v${saved.version} (enabled=${saved.enabled})`,
    });
    return saved;
  });

/** Roll the behaviour settings back to an earlier version. */
export const adminRestoreLifeMattersConfig = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, version: z.number().int().min(1) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const saved = await engine.restoreConfigVersion(data.version, {
      uid: identity.uid,
      email: identity.email,
    });
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.config.restore",
      target: `v${data.version}`,
      summary: `Restored Life Mathis settings v${data.version} as v${saved.version}`,
    });
    return saved;
  });

/** Rebuild the retrieval index and embed anything published but not yet embedded. */
export const adminReindexLifeMatters = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken }).parse(data))
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const result = await engine.reindexEmbeddings(40);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.index.rebuild",
      target: "lifeMattersKnowledge",
      summary: `Rebuilt index — embedded ${result.embedded}, ${result.remaining} still pending`,
    });
    return result;
  });

/** Export the library as JSON for backup or offline review. */
export const adminExportLifeMattersKnowledge = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ idToken, status: z.enum([...KNOWLEDGE_STATUSES, "all"]).default("all") })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    const result = await engine.exportKnowledge(data.status);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.knowledge.export",
      target: data.status,
      summary: `Exported ${result.count} knowledge item(s)`,
    });
    return result;
  });

/** Dismiss a knowledge-gap signal once the admin has written the knowledge. */
export const adminClearLifeMattersGap = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken, id: z.string().trim().min(1).max(160) }).parse(data),
  )
  .handler(async ({ data }) => {
    const { identity, access } = await gate(data.idToken);
    const engine = await import("./lifematters.server");
    await engine.clearKnowledgeGap(data.id);
    await access.auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "lifematters.gap.clear",
      target: data.id,
      summary: `Cleared knowledge gap ${data.id}`,
    });
    return { cleared: true as const };
  });
