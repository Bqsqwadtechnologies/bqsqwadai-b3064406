import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser } from "@/lib/native-api.server";
import { adminGetDoc } from "@/lib/firebase-admin.server";
import { notifyBusinessLead } from "@/lib/enterprise-leads.server";
import { enforceRateLimit } from "@/lib/guard.server";

export const Route = createFileRoute("/api/native/contact-sales-notify")({
  server: {
    handlers: {
      POST: async ({ request }) => withNativeUser(request, async (user) => {
        try {
          await enforceRateLimit("contact-sales-notify", user.uid, 5, 60_000);
          const body = await request.json().catch(() => ({})) as { leadId?: unknown };
          const leadId = String(body.leadId || "").trim();
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(leadId)) {
            return Response.json({ ok: false, notified: false }, { status: 400 });
          }
          const lead = await adminGetDoc("businessLeads/" + leadId);
          if (!lead || String(lead.uid || "") !== user.uid) {
            return Response.json({ ok: false, notified: false }, { status: 404 });
          }
          const notified = await notifyBusinessLead({
            id: leadId,
            name: String(lead.name || lead.email || ""),
            email: String(lead.email || ""),
            company: String(lead.company || "Not provided"),
            phone: typeof lead.phone === "string" ? lead.phone : undefined,
            teamSize: typeof lead.teamSize === "string" ? lead.teamSize : undefined,
            message: String(lead.message || ""),
          });
          return Response.json({ ok: true, notified });
        } catch {
          // The request has already been persisted in the shared sales inbox.
          return Response.json({ ok: true, notified: false });
        }
      }),
    },
  },
});
