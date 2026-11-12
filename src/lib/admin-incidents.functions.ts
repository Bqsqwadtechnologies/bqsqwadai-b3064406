import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { getAdminIncidentSummary } from "./admin-incidents.server";

export const getIncidents = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    idToken: z.string().min(1).max(5000),
    limit: z.number().int().min(1).max(500).optional(),
    source: z.string().max(100).optional(),
    severity: z.string().max(40).optional()
  }).parse(data))
  .handler(async ({ data }) => {
    const { requirePermission } = await import("./admin-access.server");
    const { idToken, ...filters } = data;
    await requirePermission(idToken, "audit.read");
    return await getAdminIncidentSummary(filters);
  });
