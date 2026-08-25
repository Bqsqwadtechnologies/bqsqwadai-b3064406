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
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    const { testAgent } = await import("./agent-lab.server");
    return testAgent({ prompt: data.prompt, imageDataUrl: data.imageDataUrl });
  });
