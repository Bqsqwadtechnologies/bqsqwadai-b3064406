/**
 * Enterprise quote lead handling.
 *
 * Leads are always persisted to Firestore (`enterpriseLeads`) first — that
 * write is the source of truth. Email notification to the sales inbox is
 * best-effort on top of it, using the same Lovable email sender the billing
 * flow already relies on (`@lovable.dev/email-js`), so a missing sender
 * domain or API key can never drop a lead.
 */
import { sendLovableEmail } from "@lovable.dev/email-js";
import { ADMIN_EMAIL, adminGetDoc, adminListDocs, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { hasAdminPermission, type AdminRole, type AdminPermission } from "@/lib/admin-roles";
import { notifyTaskComplete } from "@/lib/notifications.server";

export const ENTERPRISE_INBOX = "hello@bqsqwadai.com";

/** Escapes user-supplied text before it is interpolated into email HTML. */
function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type EnterpriseLead = {
  fullName: string;
  companyName: string;
  position: string;
  businessEmail: string;
  phoneNumber: string;
  country: string;
  companyWebsite?: string;
  numberOfEmployees: string;
  expectedAiUsers: string;
  message: string;
};

function senderDomain(): string | null {
  const raw = process.env["BILLING_EMAIL_FROM"];
  return raw && raw.includes("@") ? raw : null;
}

/** Best-effort notification email; returns whether it was actually sent. */
async function notifyEnterpriseTeam(lead: EnterpriseLead, id: string): Promise<boolean> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const from = senderDomain();
  if (!apiKey || !from) return false;

  const rows: Array<[string, string]> = [
    ["Full name", lead.fullName],
    ["Company", lead.companyName],
    ["Position", lead.position],
    ["Business email", lead.businessEmail],
    ["Phone number", lead.phoneNumber],
    ["Country", lead.country],
    ["Company website", lead.companyWebsite || "(not provided)"],
    ["Number of employees", lead.numberOfEmployees],
    ["Expected AI users", lead.expectedAiUsers],
  ];
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<p style="margin:0 0 8px"><strong>${esc(label)}:</strong> ${esc(value)}</p>`,
    )
    .join("");

  try {
    await sendLovableEmail(
      {
        to: ENTERPRISE_INBOX,
        from,
        subject: `New enterprise quote request — ${lead.companyName}`,
        html: `<div style="font-family:system-ui,sans-serif;line-height:1.55"><h2 style="margin:0 0 16px">New enterprise quote request</h2>${rowsHtml}<p style="margin:16px 0 0"><strong>Message:</strong><br/>${esc(
          lead.message,
        ).replace(/\n/g, "<br/>")}</p></div>`,
        text: [
          "New enterprise quote request",
          ...rows.map(([label, value]) => `${label}: ${value}`),
          `Message: ${lead.message}`,
        ].join("\n"),
        purpose: "enterprise-lead",
        idempotency_key: id,
      },
      { apiKey },
    );
    return true;
  } catch (error) {
    console.error("enterprise lead email send failed", error);
    return false;
  }
}

/** Persists the lead and attempts notification. Never throws for delivery failures. */
export async function recordEnterpriseLead(
  lead: EnterpriseLead,
): Promise<{ id: string; emailed: boolean }> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const createdAt = new Date().toISOString();

  // Persist first: the admin inbox remains the source of truth even if email
  // delivery is unavailable or a later network request fails.
  await adminSetDoc(`enterpriseLeads/${id}`, {
    ...lead,
    status: "new",
    emailed: false,
    createdAt,
  });
  await notifyBusinessLeadAdmins({ id, name: lead.fullName, company: lead.companyName });

  const emailed = await notifyEnterpriseTeam(lead, id);
  if (emailed) {
    await adminSetDoc(`enterpriseLeads/${id}`, {
      ...lead,
      status: "new",
      emailed: true,
      createdAt,
    });
  }

  if (!emailed) {
    console.warn(
      `[enterprise-leads] Lead ${id} persisted to Firestore but NOT emailed ` +
        `(no LOVABLE_API_KEY/BILLING_EMAIL_FROM configured). It must be checked manually in the enterpriseLeads collection.`,
    );
  }

  return { id, emailed };
}


/** Deliver a shared in-app + push notification to admins who can manage business leads. */
async function notifyBusinessLeadAdmins(
  lead: { id: string; name: string; company: string },
): Promise<void> {
  const marker = `businessLeadAdminNotifications/${lead.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 120)}`;
  try {
    if (await adminGetDoc(marker)) return;
    const rows = await adminListDocs("adminAccounts").catch(() => []);
    const recipients = new Set<string>();
    for (const row of rows) {
      if (row.revoked === true) continue;
      const uid = String(row.uid ?? row.id ?? "").trim();
      const role = String(row.role ?? "support_admin") as AdminRole;
      const extras = Array.isArray(row.extraPermissions)
        ? row.extraPermissions.map(String) as AdminPermission[]
        : [];
      if (uid && hasAdminPermission(role, extras, "business.manage")) recipients.add(uid);
    }
    // The verified platform owner may not have a separate adminAccounts row.
    const owners = await adminQuery({
      from: [{ collectionId: "users" }],
      where: { fieldFilter: { field: { fieldPath: "email" }, op: "EQUAL", value: { stringValue: ADMIN_EMAIL } } },
      limit: 5,
    } as never).catch(() => []);
    for (const row of owners) {
      const uid = String(row.id ?? row.uid ?? "").trim();
      if (uid) recipients.add(uid);
    }
    await Promise.all([...recipients].map(async (uid) => {
      await notifyTaskComplete({
        uid,
        kind: "system",
        title: "New Contact Sales request",
        body: `${lead.name} from ${lead.company} requested a business-plan discussion.`,
        link: "/admin?section=business",
      });
    }));
    await adminSetDoc(marker, {
      leadId: lead.id,
      notifiedAdminUids: [...recipients],
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    // Notification failure must never discard a persisted sales lead.
    console.error("[contact-sales] admin notification failed", error);
  }
}

/** Best-effort email notification for the Business Plan Contact Sales form.
 * The lead is persisted in businessLeads before this function is called.
 * Configure CONTACT_SALES_INBOX as a comma-separated list; otherwise use the sales inbox.
 */
export async function notifyBusinessLead(
  lead: { id: string; name: string; email: string; company: string; phone?: string; teamSize?: string; message: string },
): Promise<boolean> {
  await notifyBusinessLeadAdmins(lead);
  const apiKey = process.env["LOVABLE_API_KEY"];
  const from = senderDomain();
  const routing = await adminGetDoc("config/contactSalesNotifications").catch(() => null);
  const configuredRecipients = Array.isArray(routing?.recipients)
    ? routing.recipients.map((value: unknown) => String(value).trim().toLowerCase())
    : [];
  const envRecipients = (process.env["CONTACT_SALES_INBOX"] || ENTERPRISE_INBOX)
    .split(",")
    .map((value) => value.trim().toLowerCase());
  const recipients = [...new Set((configuredRecipients.length ? configuredRecipients : envRecipients)
    .filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)))].slice(0, 20);
  if (!apiKey || !from || recipients.length === 0) return false;
  const rows: Array<[string, string]> = [
    ["Name", lead.name],
    ["Email", lead.email],
    ["Company", lead.company],
    ["Phone", lead.phone || "(not provided)"],
    ["Team size", lead.teamSize || "(not provided)"],
  ];
  const rowsHtml = rows
    .map(([label, value]) => `<p style="margin:0 0 8px"><strong>${esc(label)}:</strong> ${esc(value)}</p>`)
    .join("");
  try {
    for (const recipient of recipients) {
      await sendLovableEmail(
        {
          to: recipient,
          from,
          subject: `New Contact Sales request — ${lead.company}`,
          html: `<div style="font-family:system-ui,sans-serif;line-height:1.55"><h2>New Contact Sales request</h2>${rowsHtml}<p><strong>Message:</strong><br/>${esc(lead.message).replace(/\n/g, "<br/>")}</p><p>Lead ID: ${esc(lead.id)}</p></div>`,
          text: ["New Contact Sales request", ...rows.map(([label, value]) => `${label}: ${value}`), `Message: ${lead.message}`, `Lead ID: ${lead.id}`].join("\n"),
          purpose: "business-contact-sales",
          idempotency_key: `${lead.id}-${recipient}`,
        },
        { apiKey },
      );
    }
    return true;
  } catch (error) {
    console.error("[contact-sales] email send failed", error);
    return false;
  }
}
