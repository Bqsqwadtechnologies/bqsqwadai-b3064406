import { z } from "zod";
import type { AdminPermission } from "./admin-roles";

export const supportId = z.string().trim().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const supportActionSchema = z.object({
  idToken: z.string().min(20), uid: supportId,
  action: z.enum(["note", "reply", "suspend", "reactivate", "grant", "remove"]),
  reason: z.string().trim().min(4).max(500),
  requestId: z.string().uuid(), confirmed: z.literal(true),
  credits: z.number().int().min(1).max(1_000_000).optional(),
}).superRefine((v, ctx) => {
  if ((v.action === "grant" || v.action === "remove") && v.credits === undefined)
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Credit amount required", path: ["credits"] });
});
export type SupportAction = z.infer<typeof supportActionSchema>;
export function supportPermission(action: SupportAction["action"]): AdminPermission {
  if (action === "grant" || action === "remove") return "support.credits";
  if (action === "suspend" || action === "reactivate") return "users.manage";
  return "support.tickets";
}

/** Allow-listed scalar fields only: no raw documents, tokens or nested configuration. */
export function supportFields(row: Record<string, unknown> | null, keys: readonly string[]) {
  const out: Record<string, string | number | boolean | null> = {};
  if (!row) return out;
  for (const key of keys) {
    const v = row[key];
    if (v === null || typeof v === "number" || typeof v === "boolean") out[key] = v;
    else if (typeof v === "string") out[key] = sanitizeSupportText(v);
  }
  return out;
}
export function sanitizeSupportText(value: string): string {
  return value.slice(0, 2000)
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\b(?:sk-|AIza)[A-Za-z0-9_-]{12,}/g, "[REDACTED]")
    .replace(/((?:password|secret|token|api[_ -]?key|pin|otp)\s*[:=]\s*)\S+/gi, "$1[REDACTED]");
}
export const issueSchema = z.object({
  subject: z.string().trim().min(4).max(120),
  description: z.string().trim().min(8).max(2000),
  category: z.enum(["account", "billing", "connector", "catalog", "app", "other"]),
  correlationCode: z.string().trim().regex(/^[A-Za-z0-9_-]{0,100}$/).default(""),
  requestId: z.string().uuid(),
});