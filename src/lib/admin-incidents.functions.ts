import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { getAdminIncidentSummary } from "./admin-incidents.server";

export const getIncidents = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({
    limit: z.number().optional(),
    source: z.string().optional(),
    severity: z.string().optional()
  }).parse(data))
  .handler(async ({ data }) => {
    return await getAdminIncidentSummary(data);
  });
