import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePermission } from "@/lib/admin-access.server";
import { adminGetDoc, adminListDocs, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { callerIp } from "@/lib/learning-guard.server";

const token = z.object({ idToken: z.string().min(20) });

async function listNewest(collectionId: string): Promise<Array<Record<string, any>>> {
  try {
    return await adminQuery({
      from: [{ collectionId }],
      orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
      limit: 500,
    });
  } catch {
    // Some legacy rows have no createdAt; preserve access to those rather than failing the inbox.
    return adminListDocs(collectionId);
  }
}

export type SupportInboxItem = {
  id: string;
  source: "contact" | "sales" | "enterprise-sales" | "message-feedback" | "ai-feedback" | "app-sales";
  category: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  sentiment: string;
  status: string;
  createdAt: string;
  uid: string;
};

export const listAdminSupportInbox = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => token.parse(input))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "support.tickets", await callerIp());
    const [contacts, leads, appSales, reactions, feedback, enterpriseLeads] = await Promise.all([
      listNewest("contactMessages"),
      listNewest("businessLeads"),
      listNewest("enterpriseLeads"),
      listNewest("contactSalesRequests"),
      listNewest("messageFeedback"),
      listNewest("aiFeedback"),
      listNewest("enterpriseLeads"),
    ]);
    const items: SupportInboxItem[] = [
      ...contacts.map((x: any) => ({
        id: String(x.id || ""), source: "contact" as const, category: "Contact / feedback",
        name: String(x.name || ""), email: String(x.email || ""), subject: String(x.subject || "Message"),
        message: String(x.message || ""), sentiment: "", status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
      ...leads.map((x: any) => ({
        id: String(x.id || ""), source: "sales" as const, category: "Contact sales",
        name: String(x.name || ""), email: String(x.email || ""), subject: String(x.company || x.subject || "Sales enquiry"),
        message: String(x.message || ""), sentiment: "", status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
      ...enterpriseLeads.map((x: any) => ({
        id: String(x.id || ""), source: "enterprise-sales" as const, category: "Enterprise contact sales",
        name: String(x.fullName || x.name || ""), email: String(x.businessEmail || x.email || ""),
        subject: String(x.companyName || x.company || "Enterprise quote request"),
        message: [
          x.position ? `Position: ${x.position}` : "",
          x.phoneNumber ? `Phone: ${x.phoneNumber}` : "",
          x.country ? `Country: ${x.country}` : "",
          x.numberOfEmployees ? `Employees: ${x.numberOfEmployees}` : "",
          x.expectedAiUsers ? `Expected AI users: ${x.expectedAiUsers}` : "",
          x.message || "",
        ].filter(Boolean).map(String).join("\\n"),
        sentiment: "", status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
      ...appSales.map((x: any) => ({
        id: String(x.id || ""), source: "app-sales" as const, category: "Contact sales (Android app)",
        name: String(x.companyName || ""), email: String(x.email || x.companyEmail || ""), subject: String(x.planName || x.planId || "Sales enquiry"),
        message: String(x.message || ""), sentiment: "", status: String(x.status || "new"),
        createdAt: String(x.createdAt || x.updatedAt || ""), uid: String(x.uid || ""),
      })),
      ...enterpriseLeads.map((x: any) => ({
        id: String(x.id || ""), source: "enterprise-sales" as const, category: "Enterprise sales / quote request",
        name: String(x.fullName || ""), email: String(x.businessEmail || ""), subject: String(x.companyName || "Enterprise quote request"),
        message: [
          x.position ? `Position: ${String(x.position)}` : "",
          x.phoneNumber ? `Phone: ${String(x.phoneNumber)}` : "",
          x.country ? `Country: ${String(x.country)}` : "",
          x.numberOfEmployees ? `Employees: ${String(x.numberOfEmployees)}` : "",
          x.expectedAiUsers ? `Expected AI users: ${String(x.expectedAiUsers)}` : "",
          x.companyWebsite ? `Website: ${String(x.companyWebsite)}` : "",
          String(x.message || ""),
        ].filter(Boolean).join("\\n"),
        sentiment: "", status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
      ...reactions.map((x: any) => ({
        id: String(x.id || ""), source: "message-feedback" as const, category: "AI answer rating",
        name: "", email: "", subject: String(x.chatId || "AI conversation"),
        message: String(x.reason || ""), sentiment: String(x.type || ""), status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
      ...feedback.map((x: any) => ({
        id: String(x.id || ""), source: "ai-feedback" as const, category: String(x.category || "AI feedback"),
        name: "", email: "", subject: String(x.messageId || "App feedback"),
        message: [x.reason, x.comment].filter(Boolean).map(String).join(" — "),
        sentiment: String(x.sentiment || ""), status: String(x.status || "new"),
        createdAt: String(x.createdAt || ""), uid: String(x.uid || ""),
      })),
    ];
    items.sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
    return { items: items.slice(0, 500), total: items.length };
  });

export const updateAdminSupportInboxStatus = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => token.extend({
    id: z.string().min(1).max(180),
    source: z.enum(["contact", "sales", "enterprise-sales", "app-sales", "message-feedback", "ai-feedback"]),
    status: z.enum(["new", "seen", "in-progress", "resolved"]),
  }).parse(input))
  .handler(async ({ data }) => {
    await requirePermission(data.idToken, "support.tickets", await callerIp());
    const collection = {
      contact: "contactMessages",
      sales: "businessLeads",
      "enterprise-sales": "enterpriseLeads",
      "app-sales": "contactSalesRequests",
      "message-feedback": "messageFeedback",
      "ai-feedback": "aiFeedback",
    }[data.source];
    const existing = await adminGetDoc(`${collection}/${data.id}`);
    if (!existing) throw new Error("Support item not found.");
    await adminSetDoc(`${collection}/${data.id}`, {
      ...existing,
      status: data.status,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  });
