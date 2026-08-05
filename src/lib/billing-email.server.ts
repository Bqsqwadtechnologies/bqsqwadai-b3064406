/**
 * Billing notification emails (trial-ending reminders, renewal receipts).
 *
 * Sending is best-effort by design: the in-app reminder shown in
 * Settings → Payment methods & subscriptions is the source of truth, so a
 * missing sender domain can never break the billing run.
 */
import { sendLovableEmail } from "@lovable.dev/email-js";

function senderDomain(): string | null {
  const raw = process.env["BILLING_EMAIL_FROM"];
  return raw && raw.includes("@") ? raw : null;
}

export type BillingEmail = {
  to: string;
  subject: string;
  heading: string;
  lines: string[];
  idempotencyKey: string;
};

export async function sendBillingEmail(email: BillingEmail): Promise<boolean> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const from = senderDomain();
  if (!apiKey || !from || !email.to.includes("@")) return false;

  const body = email.lines.map((line) => `<p style="margin:0 0 12px">${line}</p>`).join("");
  try {
    await sendLovableEmail(
      {
        to: email.to,
        from,
        subject: email.subject,
        html: `<div style="font-family:system-ui,sans-serif;line-height:1.55"><h2 style="margin:0 0 16px">${email.heading}</h2>${body}<p style="margin:24px 0 0;font-size:12px;color:#666">BQ Sqwad AI · Manage or cancel any time in Settings → Payment methods &amp; subscriptions.</p></div>`,
        text: [email.heading, ...email.lines].join("\n\n").replace(/<[^>]+>/g, ""),
        purpose: "billing",
        idempotency_key: email.idempotencyKey,
      },
      { apiKey },
    );
    return true;
  } catch (error) {
    console.error("billing email send failed", error);
    return false;
  }
}
