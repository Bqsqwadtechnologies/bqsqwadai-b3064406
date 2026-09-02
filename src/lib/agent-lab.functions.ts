import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePermission } from "./admin-access.server";

export const getAdminAgentLab = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { getAgentLabOverview } = await import("./agent-lab.server");
    return getAgentLabOverview();
  });

export const setAdminAgentActive = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string(), active: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { setAgentActive, getAgentLabOverview } = await import("./agent-lab.server");
    await setAgentActive(data.active);
    return getAgentLabOverview();
  });

export const setAdminAgentTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string(), enabled: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { setAgentTrainingEnabled, getAgentLabOverview } = await import("./agent-lab.server");
    await setAgentTrainingEnabled(data.enabled);
    return getAgentLabOverview();
  });

export const runAdminAgentTraining = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { runTrainingJob, getAgentLabOverview } = await import("./agent-lab.server");
    const job = await runTrainingJob();
    const overview = await getAgentLabOverview();
    return { job, overview };
  });

export const testAdminAgent = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        prompt: z.string().min(1).max(4000),
        imageDataUrl: z.string().max(6_000_000).optional(),
        allowWeb: z.boolean().optional(),
        history: z
          .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
          .max(20)
          .optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { testAgent } = await import("./agent-lab.server");
    return testAgent({
      prompt: data.prompt,
      ...(data.imageDataUrl ? { imageDataUrl: data.imageDataUrl } : {}),
      ...(data.history ? { history: data.history } : {}),
      allowWeb: data.allowWeb === true,
    });
  });

/** Admin uploads approved training material (text extracted client-side). */
export const ingestAdminAgentMaterial = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        title: z.string().max(140),
        kind: z.enum(["text", "document", "image", "audio", "video"]),
        text: z.string().min(1).max(200_000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { ingestMaterial, getAgentLabOverview } = await import("./agent-lab.server");
    const record = await ingestMaterial({ title: data.title, kind: data.kind, text: data.text });
    return { record, overview: await getAgentLabOverview() };
  });

/** Admin adds a long-term memory note the Agent can retrieve. */
export const saveAdminAgentMemory = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        title: z.string().max(140),
        content: z.string().min(4).max(8000),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { saveAgentMemory } = await import("./agent-runtime.server");
    const { filterForTraining } = await import("./agent-lab.server");
    const filtered = filterForTraining(data.content);
    if (!filtered.ok) throw new Error("That note was blocked by the privacy filter.");
    await saveAgentMemory(data.title, filtered.text);
    const { getAgentLabOverview } = await import("./agent-lab.server");
    return getAgentLabOverview();
  });

export const rollbackAdminAgentVersion = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string(), versionId: z.string().min(1) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { rollbackToVersion } = await import("./agent-versions.server");
    const result = await rollbackToVersion(data.versionId);
    const { getAgentLabOverview } = await import("./agent-lab.server");
    return { result, overview: await getAgentLabOverview() };
  });

/** Full training + Agent diagnostics export (admin only). */
export const exportAdminAgentDiagnostics = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { buildAgentDiagnosticsExport } = await import("./agent-lab.server");
    return buildAgentDiagnosticsExport();
  });

/* -------------------------------------------------------------------------- */
/* Agent video generation + automatic verification (admin-only)               */
/* -------------------------------------------------------------------------- */

export const startAdminAgentVideo = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        idToken: z.string(),
        prompt: z.string().min(4).max(2000),
        seconds: z.union([z.literal(4), z.literal(6), z.literal(8)]).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { startAgentVideo } = await import("./agent-video.server");
    return startAgentVideo(data.prompt, data.seconds ?? 8);
  });

export const pollAdminAgentVideo = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string(), id: z.string().min(3).max(120) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { pollAgentVideo } = await import("./agent-video.server");
    return pollAgentVideo(data.id);
  });

export const verifyAdminAgentRetrieval = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { verifyAgentRetrieval } = await import("./agent-lab.server");
    return verifyAgentRetrieval();
  });
