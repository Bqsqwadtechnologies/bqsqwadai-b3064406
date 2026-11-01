/** Plan-catalog tools via Composio — user chooses integrations; not forced BVN/NIN. */
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

export type PlanTool = {
  id: string;
  name: string;
  composioApp: string;
  category: string;
};

export function toolsFromPlanCatalog(entry: { tools?: unknown; connectors?: unknown } | null): PlanTool[] {
  const list = (entry?.tools || entry?.connectors || []) as Array<Record<string, unknown>>;
  if (!Array.isArray(list)) return [];
  return list
    .map((t) => ({
      id: String(t.id || t.slug || ""),
      name: String(t.name || t.id || "Tool"),
      composioApp: String(t.composioApp || t.app || t.id || ""),
      category: String(t.category || "general"),
    }))
    .filter((t) => t.id);
}

export async function listBusinessToolConnections(businessId: string) {
  const doc = await adminGetDoc(`businessWorkspaces/${businessId}/composioIndex`);
  const items = doc?.items;
  if (Array.isArray(items)) return items as Array<Record<string, unknown>>;
  return [];
}

export async function connectBusinessTool(
  businessId: string,
  tool: { toolId: string; composioApp: string; accountLabel?: string; sessionRef?: string },
) {
  await adminSetDoc(`businessWorkspaces/${businessId}/composioConnections/${tool.toolId}`, {
    toolId: tool.toolId,
    composioApp: tool.composioApp,
    accountLabel: tool.accountLabel || "",
    status: "connected",
    sessionRef: tool.sessionRef || null,
    connectedAt: new Date().toISOString(),
  });
  return { ok: true };
}
