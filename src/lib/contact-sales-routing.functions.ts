import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePermission } from "@/lib/admin-access.server";
import { callerIp } from "@/lib/learning-guard.server";
import { adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";

const token = z.string().min(20);
const routingDoc = "config/contactSalesNotifications";
const email = z.string().trim().toLowerCase().email().max(320);

export const getContactSalesRouting = createServerFn({ method: "POST" })
  .inputValidator(z.object({ idToken: token }))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "business.manage", await callerIp());
    const config = await adminGetDoc(routingDoc);
    const recipients = Array.isArray(config?.recipients)
      ? config.recipients.map((value: unknown) => String(value).trim().toLowerCase()).filter((value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)).slice(0, 20)
      : [];
    return { recipients, configured: recipients.length > 0 };
  });

export const saveContactSalesRouting = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    idToken: token,
    recipients: z.array(email).max(20),
  }))
  .handler(async ({ data }) => {
    const identity = await requirePermission(data.idToken, "business.manage", await callerIp());
    const recipients = [...new Set(data.recipients.map((value) => value.trim().toLowerCase()))];
    if (recipients.length < 1) throw new Error("Add at least one valid sales inbox email address.");
    await adminSetDoc(routingDoc, {
      recipients,
      updatedAt: new Date().toISOString(),
      updatedByUid: identity.uid,
      updatedByEmail: identity.email,
    });
    await import("@/lib/admin-access.server").then(({ auditLog }) => auditLog({
      actorUid: identity.uid,
      actorEmail: identity.email,
      role: identity.role,
      action: "contact_sales.routing_updated",
      target: routingDoc,
      summary: "Updated Contact Sales notification recipients",
      after: { recipients },
      ip: identity.ip,
    }));
    return { recipients, configured: true };
  });
