import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  getAiImprovementStats,
  setImprovementEnabled,
} from "./ai-improvement.server";
import { requirePermission } from "./admin-access.server";

export const getAdminAiImprovementStats = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ idToken: z.string() }).parse(data))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    return getAiImprovementStats();
  });

export const setAdminAiImprovementEnabled = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ idToken: z.string(), enabled: z.boolean() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "system.manage");
    await setImprovementEnabled(data.enabled);
    return getAiImprovementStats();
  });
