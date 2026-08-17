/**
 * Centralised error and security monitoring (server only).
 *
 * Every layer — frontend, backend, AI providers, Firebase, authentication,
 * payments, notifications and device actions — funnels failures through
 * `recordIncident`. Incidents are deduplicated by fingerprint so one broken
 * provider does not bury the console, and ONLY critical incidents reach the
 * administrator (in-app alert + email + push where the device supports it).
 *
 * Suspicious behaviour goes through `recordSecurityEvent`, which always alerts
 * with the event detail and a recommended action.
 *
 * Firestore
 *  - incidents/{fingerprint}   source, severity, message, count, first/lastSeen
 *  - securityEvents/{id}       kind, severity, subject, detail, recommendation
 *  - adminAlerts/{id}          the admin in-app alert feed (shared with audit)
 */
import { ADMIN_EMAIL, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";

export type IncidentSource =
  | "frontend"
  | "backend"
  | "ai"
  | "firebase"
  | "auth"
  | "payments"
  | "notifications"
  | "video"
  | "device";

export type Severity = "critical" | "error" | "warning";

export type SecurityEventKind =
  | "auth.suspicious"
  | "auth.bruteforce"
  | "admin.route"
  | "admin.denied"
  | "payments.suspicious"
  | "credits.suspicious"
  | "api.abuse"
  | "security.invalid_webhook";

export type Incident = {
  id: string;
  source: IncidentSource;
  severity: Severity;
  message: string;
  context: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  resolved: boolean;
  alerted: boolean;
};

export type SecurityEvent = {
  id: string;
  kind: SecurityEventKind;
  severity: Severity;
  subject: string;
  detail: string;
  recommendation: string;
  ip: string | null;
  createdAt: string;
};

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

function fingerprint(source: string, message: string): string {
  // Normalise ids, numbers, uuids and quoted values so repeats of the same
  // failure collapse into a single incident row.
  const normalised = message
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/g, "<id>")
    .replace(/\b\d{3,}\b/g, "<n>")
    .replace(/["'`][^"'`]{6,}["'`]/g, "<v>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  let hash = 0x811c9dc5;
  const input = `${source}|${normalised}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${source}_${hash.toString(36)}`;
}

/** Secrets, tokens and stack traces are never persisted or emailed. */
export function scrub(text: string): string {
  return text
    .replace(/(sk|pk|rk|whsec|sb|hf|AIza)[-_A-Za-z0-9]{12,}/g, "[redacted-key]")
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [redacted]")
    .replace(/eyJ[A-Za-z0-9._-]{20,}/g, "[redacted-token]")
    .replace(/\s+at\s+\S+\s\(?[^)\n]*\)?/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

/** Failures that mean the product is broken for users, not just noisy. */
function classify(source: IncidentSource, message: string): Severity {
  const text = message.toLowerCase();
  if (/quota|insufficient|payment required|402|invalid api key|unauthorized|401|403/.test(text)) {
    return source === "payments" || source === "ai" || source === "auth" ? "critical" : "error";
  }
  if (/service unavailable|503|timeout|econn|network|failed to fetch/.test(text)) return "error";
  if (source === "payments" || source === "auth") return "critical";
  return "error";
}

export async function recordIncident(input: {
  source: IncidentSource;
  message: string;
  severity?: Severity;
  context?: Record<string, unknown>;
  uid?: string | null;
  ip?: string | null;
}): Promise<Incident> {
  const message = scrub(input.message || "Unknown failure");
  const severity = input.severity ?? classify(input.source, message);
  const id = fingerprint(input.source, message);
  const now = new Date().toISOString();
  const existing = await adminGetDoc(`incidents/${id}`).catch(() => null);
  const previousCount = Number(existing?.count ?? 0);
  const resolved = existing?.resolved === true;
  const context = input.context
    ? scrub(JSON.stringify({ ...input.context, uid: input.uid ?? undefined, ip: input.ip ?? undefined }))
    : "";

  const incident: Incident = {
    id,
    source: input.source,
    severity,
    message,
    context,
    count: previousCount + 1,
    firstSeen: existing?.firstSeen ? String(existing.firstSeen) : now,
    lastSeen: now,
    // A resolved incident that happens again is reopened.
    resolved: false,
    alerted: existing?.alerted === true && !resolved,
  };

  try {
    await adminSetDoc(`incidents/${id}`, {
      source: incident.source,
      severity: incident.severity,
      message: incident.message,
      context: incident.context,
      count: incident.count,
      firstSeen: incident.firstSeen,
      lastSeen: incident.lastSeen,
      resolved: false,
      alerted: incident.alerted,
    });
  } catch (error) {
    console.error("recordIncident write failed", error);
  }

  // Only critical incidents interrupt the administrator, and only once per
  // incident until it is resolved (or it escalates past 25 occurrences).
  const escalate = severity === "critical" && (!incident.alerted || incident.count % 25 === 0);
  if (escalate) {
    await alertAdmin({
      title: `Critical ${input.source} failure`,
      summary: incident.message,
      lines: [
        `<strong>Source:</strong> ${input.source}`,
        `<strong>Occurrences:</strong> ${incident.count} (first seen ${incident.firstSeen})`,
        `<strong>Detail:</strong> ${incident.message}`,
        incident.context ? `<strong>Context:</strong> ${incident.context}` : "",
        `<strong>Recommended action:</strong> ${recommendation(input.source)}`,
      ].filter(Boolean),
      key: `incident:${id}:${Math.floor(incident.count / 25)}`,
      severity: "critical",
    });
    await adminSetDoc(`incidents/${id}`, { alerted: true });
  }
  return incident;
}

function recommendation(source: IncidentSource): string {
  switch (source) {
    case "ai":
      return "Check the AI provider keys and quota in Admin → AI providers; the gateway will keep failing over meanwhile.";
    case "payments":
      return "Verify the payment provider keys and webhook health before customers retry.";
    case "auth":
      return "Review sign-in configuration and the recent security events for a pattern.";
    case "firebase":
      return "Check Firestore rules, indexes and the service-account credential.";
    case "notifications":
      return "Re-register the admin device for push and confirm the email sender domain.";
    case "device":
      return "This is a phone-side capability failure; confirm on the device capability screen.";
    case "video":
      return "Check the video engine settings and provider quota; affected users were refunded automatically.";
    case "frontend":
      return "Reproduce the page in a browser and check the console for the failing component.";
    default:
      return "Inspect the server logs around the timestamp for the failing request.";
  }
}

/* -------------------------------------------------------------- security -- */

const SECURITY_RECOMMENDATION: Record<SecurityEventKind, string> = {
  "auth.suspicious": "Review the account, force a password reset if it was not the owner.",
  "auth.bruteforce": "The network is already rate limited; block it upstream if it continues.",
  "admin.route": "Confirm this admin access was yours; rotate the admin session if not.",
  "admin.denied": "A non-admin tried an admin action — check who owns that account.",
  "payments.suspicious": "Hold the order and verify the payment with the provider before crediting.",
  "credits.suspicious": "Inspect the immutable credit ledger for this account before adjusting.",
  "api.abuse": "Tighten the rate limit for this identity if the pattern repeats.",
  "security.invalid_webhook": "Check the calling system and rotation of the webhook secret.",
};

export async function recordSecurityEvent(input: {
  kind: SecurityEventKind;
  subject: string;
  detail: string;
  severity?: Severity;
  ip?: string | null;
  notify?: boolean;
}): Promise<SecurityEvent> {
  const id = `${Date.now()}_${newId()}`;
  const severity = input.severity ?? (input.kind === "api.abuse" ? "warning" : "critical");
  const event: SecurityEvent = {
    id,
    kind: input.kind,
    severity,
    subject: scrub(input.subject).slice(0, 200),
    detail: scrub(input.detail),
    recommendation: SECURITY_RECOMMENDATION[input.kind],
    ip: input.ip ?? null,
    createdAt: new Date().toISOString(),
  };
  try {
    await adminSetDoc(
      `securityEvents/${id}`,
      {
        kind: event.kind,
        severity: event.severity,
        subject: event.subject,
        detail: event.detail,
        recommendation: event.recommendation,
        ip: event.ip ?? "",
        createdAt: event.createdAt,
      },
      false,
    );
  } catch (error) {
    console.error("recordSecurityEvent write failed", error);
  }

  if (severity === "critical" && input.notify !== false) {
    await alertAdmin({
      title: `Security alert · ${event.kind}`,
      summary: `${event.subject} — ${event.detail}`,
      lines: [
        `<strong>Event:</strong> ${event.kind}`,
        `<strong>Account / target:</strong> ${event.subject}`,
        `<strong>What happened:</strong> ${event.detail}`,
        `<strong>IP:</strong> ${event.ip ?? "unknown"}`,
        `<strong>When:</strong> ${event.createdAt}`,
        `<strong>Recommended action:</strong> ${event.recommendation}`,
      ],
      key: `security:${id}`,
      severity: "critical",
    });
  }
  return event;
}

/* ----------------------------------------------------------- alert fan-out */

export type AlertDelivery = { inApp: boolean; email: boolean; push: PushSummary };
export type PushSummary = { delivered: number; attempted: number; note?: string };

/** In-app alert always; email and push are best effort and reported honestly. */
export async function alertAdmin(input: {
  title: string;
  summary: string;
  lines: string[];
  key: string;
  severity: Severity;
}): Promise<AlertDelivery> {
  let inApp = false;
  try {
    await adminSetDoc(
      `adminAlerts/${Date.now()}_${newId()}`,
      {
        actorEmail: "system",
        action: input.title,
        target: "monitoring",
        summary: input.summary.slice(0, 900),
        severity: input.severity === "critical" ? "alert" : "sensitive",
        acknowledged: false,
        createdAt: new Date().toISOString(),
      },
      false,
    );
    inApp = true;
  } catch (error) {
    console.error("admin in-app alert failed", error);
  }

  const email = await sendAdminEmail(input.title, input.lines, input.key);

  let push: PushSummary = { delivered: 0, attempted: 0, note: "Push was not attempted." };
  try {
    const { adminPushTokens, sendPush } = await import("@/lib/push.server");
    const tokens = await adminPushTokens();
    const result = await sendPush(tokens, {
      title: input.title,
      body: input.summary.slice(0, 180),
      link: "https://bqsqwadai.com/admin",
      data: { kind: "admin-alert" },
    });
    push = result;
  } catch (error) {
    console.error("admin push alert failed", error);
    push = { delivered: 0, attempted: 0, note: "Push delivery failed on the server." };
  }

  return { inApp, email, push };
}

async function sendAdminEmail(subject: string, lines: string[], key: string): Promise<boolean> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const from = process.env["BILLING_EMAIL_FROM"] ?? "hello@bqsqwadai.com";
  if (!apiKey) return false;
  try {
    const { sendLovableEmail } = await import("@lovable.dev/email-js");
    await sendLovableEmail(
      {
        to: ADMIN_EMAIL,
        from,
        subject: `BQ Sqwad AI · ${subject}`,
        html: `<div style="font-family:system-ui,sans-serif;line-height:1.55"><h2 style="margin:0 0 16px">${subject}</h2>${lines
          .map((line) => `<p style="margin:0 0 10px">${line}</p>`)
          .join("")}<p style="margin:24px 0 0;font-size:12px;color:#666">Open Admin → Monitoring for the full event trail.</p></div>`,
        text: [subject, ...lines].join("\n\n").replace(/<[^>]+>/g, ""),
        purpose: "security",
        idempotency_key: key.slice(0, 120),
      },
      { apiKey },
    );
    return true;
  } catch (error) {
    console.error("admin alert email failed", error);
    return false;
  }
}

/* ------------------------------------------------------------- admin reads */

export async function listIncidents(limit = 100): Promise<Incident[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "incidents" }],
    orderBy: [{ field: { fieldPath: "lastSeen" }, direction: "DESCENDING" }],
    limit: Math.min(300, limit),
  }).catch(() => []);
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    source: String(r.source ?? "backend") as IncidentSource,
    severity: String(r.severity ?? "error") as Severity,
    message: String(r.message ?? ""),
    context: String(r.context ?? ""),
    count: Number(r.count ?? 1),
    firstSeen: String(r.firstSeen ?? ""),
    lastSeen: String(r.lastSeen ?? ""),
    resolved: r.resolved === true,
    alerted: r.alerted === true,
  }));
}

export async function resolveIncident(id: string): Promise<void> {
  await adminSetDoc(`incidents/${id}`, {
    resolved: true,
    resolvedAt: new Date().toISOString(),
  });
}

export async function listSecurityEvents(limit = 100): Promise<SecurityEvent[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "securityEvents" }],
    orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
    limit: Math.min(300, limit),
  }).catch(() => []);
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    kind: String(r.kind ?? "api.abuse") as SecurityEventKind,
    severity: String(r.severity ?? "warning") as Severity,
    subject: String(r.subject ?? ""),
    detail: String(r.detail ?? ""),
    recommendation: String(r.recommendation ?? ""),
    ip: r.ip ? String(r.ip) : null,
    createdAt: String(r.createdAt ?? ""),
  }));
}

/** Never throws — monitoring must not be able to break a feature. */
export function monitor(source: IncidentSource, context?: Record<string, unknown>) {
  return (error: unknown) => {
    const message =
      error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? "unknown");
    void recordIncident({ source, message, ...(context ? { context } : {}) }).catch(() => undefined);
  };
}
