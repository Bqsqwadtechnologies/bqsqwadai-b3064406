/**
 * Business AI customer-care foundation (Prompt I Part 2).
 * Full agent/runtime is gated by entitlements; credentials never leave the server.
 */
import { adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";
import { grantEntitlement } from "@/lib/entitlements.server";

export type BusinessAgent = {
  id: string;
  workspaceId: string;
  name: string;
  persona?: string;
  greeting?: string;
  modelKey: string;
  enabled: boolean;
  dailyCreditCap?: number | null;
  updatedAt: string;
};

export async function listAgents(workspaceId: string): Promise<BusinessAgent[]> {
  const rows = await adminListDocs(`businessWorkspaces/${workspaceId}/agents`).catch(() => []);
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    workspaceId,
    name: String(r.name ?? "Agent"),
    persona: r.persona ? String(r.persona) : undefined,
    greeting: r.greeting ? String(r.greeting) : undefined,
    modelKey: String(r.modelKey ?? "bq-7-star"),
    enabled: r.enabled !== false,
    dailyCreditCap: typeof r.dailyCreditCap === "number" ? r.dailyCreditCap : null,
    updatedAt: String(r.updatedAt ?? ""),
  }));
}

export async function saveAgent(
  workspaceId: string,
  agent: Partial<BusinessAgent> & { id: string },
): Promise<void> {
  const now = new Date().toISOString();
  await adminSetDoc(`businessWorkspaces/${workspaceId}/agents/${agent.id}`, {
    ...agent,
    modelKey: agent.modelKey ?? "bq-7-star",
    updatedAt: now,
  } as Record<string, unknown>);
}

/** Ensure Business entitlement feature keys exist after a paid/admin grant. */
export async function mirrorBusinessEntitlement(
  uid: string,
  planId: string,
  days: number,
  source: "admin" | "paystack" | "google_play" | "contact_sales" = "admin",
) {
  const business = await import("./business.server");
  const access = await business.getAccess(uid);
  const expiresAt =
    access.expiresAt && Date.parse(access.expiresAt) > Date.now()
      ? access.expiresAt
      : new Date(Date.now() + days * 86_400_000).toISOString();
  const isEnterprise = planId.toLowerCase().includes("enterprise");
  const nativePlanIds: Record<string, string> = {
    business_starter: "bizstarter",
    business_basic: "bizbasic",
    business_standard: "bizstandard",
    business_professional: "bizprofessional",
    business_premium: "bizbusiness",
    business_super_premium: "bizenterprise",
    business_enterprise: "bizenterprise",
  };
  const canonicalPlanId = nativePlanIds[planId.toLowerCase()] ?? planId;
  const features = isEnterprise
    ? [
        "business.customer_care_agents",
        "business.integrations",
        "business.verification",
        "enterprise.approvals",
        "enterprise.audit",
      ]
    : ["business.customer_care_agents", "business.integrations", "business.verification"];
  await grantEntitlement(uid, {
    planId: canonicalPlanId,
    module: "business",
    state: "active",
    source,
    expiresAt,
    includedFeatures: features,
  });
}

export async function hasBusinessAgents(uid: string): Promise<boolean> {
  const { listEntitlements } = await import("@/lib/entitlements.server");
  const e = await listEntitlements(uid);
  return e.items.some(
    (p) =>
      p.includedFeatures.includes("business.customer_care_agents") ||
      p.module === "business" ||
      p.module === "enterprise",
  );
}
