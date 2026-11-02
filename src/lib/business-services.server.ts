/**
 * Business service flows — server only.
 *
 * Lets a business define guided self-service flows (open an account, lodge a
 * complaint, request a statement…). The assistant shows them as a menu, collects
 * ONLY the fields the business configured, files a request with a reference
 * number, and lets customers check its status later.
 *
 * Security: the assistant never collects passwords, PINs, OTPs, card numbers or
 * CVVs. Identity verification always happens on the business's own official
 * link, which the business configures here. Sensitive data typed by a customer
 * is redacted before it is stored or sent to the AI.
 */
import { SignJWT, jwtVerify } from "jose";
import { createHash } from "node:crypto";
import { adminGetDoc, adminQuery, adminSetDoc, adminUpdateAtomic } from "@/lib/firebase-admin.server";

export type ServiceField = { key: string; label: string; required: boolean };
export type KycProvider = "custom" | "dojah" | "smile_id" | "youverify" | "prembly" | "ninja";
export type ServiceFlow = {
  id: string;
  provider?: KycProvider;
  name: string;
  description: string;
  fields: ServiceField[];
  /** Official page where the customer finishes verification themselves. */
  officialLink: string;
  verificationStep?: "phone_ownership" | "bvn_nin" | "document" | "face";
  enabled: boolean;
};
export type ServiceConfig = {
  enabled: boolean;
  menuIntro: string;
  flows: ServiceFlow[];
};
export type RequestStatus = "submitted" | "in_review" | "awaiting_customer" | "completed" | "rejected";
export type ServiceRequest = {
  id: string;
  reference: string;
  ownerUid: string;
  assistantId: string;
  flowId: string;
  flowName: string;
  contactId: string;
  channel: string;
  conversationId: string;
  data: Record<string, string>;
  status: RequestStatus;
  note: string;
  history: Array<{ at: string; status: RequestStatus; note: string; by: string }>;
  createdAt: string;
  updatedAt: string;
};

export const REQUEST_STATUSES: RequestStatus[] = ["submitted", "in_review", "awaiting_customer", "completed", "rejected"];
const VERIFICATION_STEPS = ["phone_ownership", "bvn_nin", "document", "face"] as const;
type VerificationStep = typeof VERIFICATION_STEPS[number];

function verificationSecret(): Uint8Array {
  const secret = process.env.VERIFY_LINK_SECRET;
  if (!secret || secret.length < 32) throw new Error("Business verification links are not configured.");
  return new TextEncoder().encode(secret);
}

export async function createBusinessVerificationToken(input: { ownerUid: string; flowId: string; step: VerificationStep }): Promise<string> {
  if (!VERIFICATION_STEPS.includes(input.step)) throw new Error("Unsupported verification step.");
  const cfg = await getServiceConfig(input.ownerUid);
  const flow = cfg.flows.find((item) => item.enabled && item.id === input.flowId);
  if (!flow?.officialLink || !/^https:\/\//i.test(flow.officialLink)) throw new Error("An official HTTPS verification link is required.");
  return new SignJWT({ ownerUid: input.ownerUid, flowId: input.flowId, step: input.step })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("bq-sqwad-ai")
    .setAudience("business-verification")
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(verificationSecret());
}

export async function verifyBusinessVerificationToken(token: string): Promise<{ step: VerificationStep; businessName: string; officialLink: string }> {
  const { payload } = await jwtVerify(token, verificationSecret(), { issuer: "bq-sqwad-ai", audience: "business-verification", algorithms: ["HS256"] });
  const ownerUid = typeof payload.ownerUid === "string" ? payload.ownerUid : "";
  const flowId = typeof payload.flowId === "string" ? payload.flowId : "";
  const step = typeof payload.step === "string" && VERIFICATION_STEPS.includes(payload.step as VerificationStep) ? payload.step as VerificationStep : null;
  const jti = typeof payload.jti === "string" ? payload.jti : "";
  if (!ownerUid || !flowId || !step || !jti) throw new Error("This verification link is invalid.");
  const cfg = await getServiceConfig(ownerUid);
  const flow = cfg.flows.find((item) => item.enabled && item.id === flowId && item.verificationStep === step);
  if (!flow?.officialLink || !/^https:\/\//i.test(flow.officialLink)) throw new Error("This verification link is no longer available.");
  const url = new URL(flow.officialLink);
  if (url.username || url.password) throw new Error("The configured verification link is invalid.");
  const hash = createHash("sha256").update(token).digest("hex");
  await adminUpdateAtomic("businessVerificationTokens/" + jti, (current) => {
    const attempts = Number(current?.attempts ?? 0);
    if (current?.status === "consumed") throw new Error("This verification link has already been used.");
    if (attempts >= 5) throw new Error("Too many verification attempts. Request a new link.");
    return { patch: { status: "consumed", attempts: attempts + 1, timestamp: new Date().toISOString(), hash }, result: true };
  });
  return { step, businessName: flow.name, officialLink: url.toString() };
}

const EMPTY: ServiceConfig = { enabled: false, menuIntro: "", flows: [] };

export async function getServiceConfig(ownerUid: string): Promise<ServiceConfig> {
  const row = await adminGetDoc(`businessServices/${ownerUid}`);
  if (!row) return EMPTY;
  try {
    const flows = JSON.parse(String(row.flows ?? "[]")) as ServiceFlow[];
    return { enabled: row.enabled === true, menuIntro: String(row.menuIntro ?? ""), flows };
  } catch {
    return EMPTY;
  }
}

export async function saveServiceConfig(ownerUid: string, cfg: ServiceConfig): Promise<ServiceConfig> {
  for (const f of cfg.flows) {
    if (f.officialLink && !/^https:\/\//i.test(f.officialLink)) {
      throw new Error(`"${f.name}": the official link must start with https://`);
    }
    for (const field of f.fields) {
      if (SENSITIVE_LABEL.test(field.label) || SENSITIVE_LABEL.test(field.key)) {
        throw new Error(`"${field.label}" can't be collected in chat. Send customers to your official link for passwords, PINs, OTPs or card details.`);
      }
    }
  }
  await adminSetDoc(`businessServices/${ownerUid}`, {
    ownerUid,
    enabled: cfg.enabled,
    menuIntro: cfg.menuIntro,
    flows: JSON.stringify(cfg.flows),
    updatedAt: new Date().toISOString(),
  });
  return cfg;
}

/* ---------------------------- sensitive-data guard ---------------------------- */

const SENSITIVE_LABEL = /\b(pass ?word|passcode|pin|otp|one[- ]time|cvv|cvc|card number|security code|bvn pin|token code)\b/i;

/** Redacts card numbers, CVVs and anything typed after "password"/"PIN"/"OTP". */
function luhnOk(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/**
 * Removes only things that really look like secrets: card numbers that pass
 * the Luhn check (not phone/order numbers) and a value given right after a
 * secret keyword ("PIN: 4821", "password is hunter2"). Ordinary questions such
 * as "my password is not working" or "my PIN is locked" pass through untouched.
 */
export function redactSensitive(text: string): { text: string; redacted: boolean } {
  let out = text.replace(/(?<![+\d])(?:\d[ -]?){12,18}\d(?!\d)/g, (m) => {
    const digits = m.replace(/\D/g, "");
    return digits.length >= 13 && digits.length <= 19 && luhnOk(digits) ? "[card number removed]" : m;
  });
  out = out.replace(
    /\b(password|passcode|pin|otp|cvv|cvc)\b(\s*(?:is|:|=)\s*|\s+)(\S+)/gi,
    (m, key: string, sep: string, val: string) => {
      const explicit = /[:=]/.test(sep);
      const looksSecret = /\d/.test(val) || (explicit && val.length >= 4);
      return looksSecret ? `${key} [removed]` : m;
    },
  );
  return { text: out, redacted: out !== text };
}

/* ------------------------------- requests ------------------------------------ */

function newReference(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  for (const b of bytes) s += a[b % a.length];
  return `REQ-${s}`;
}

function toRequest(r: Record<string, unknown>): ServiceRequest {
  const parse = <T,>(v: unknown, d: T): T => { try { return JSON.parse(String(v)) as T; } catch { return d; } };
  return {
    id: String(r.id ?? ""),
    reference: String(r.reference ?? ""),
    ownerUid: String(r.ownerUid ?? ""),
    assistantId: String(r.assistantId ?? ""),
    flowId: String(r.flowId ?? ""),
    flowName: String(r.flowName ?? ""),
    contactId: String(r.contactId ?? ""),
    channel: String(r.channel ?? ""),
    conversationId: String(r.conversationId ?? ""),
    data: parse(r.data, {}),
    status: (String(r.status ?? "submitted") as RequestStatus),
    note: String(r.note ?? ""),
    history: parse(r.history, []),
    createdAt: String(r.createdAt ?? ""),
    updatedAt: String(r.updatedAt ?? ""),
  };
}

async function writeRequest(req: ServiceRequest) {
  await adminSetDoc(`businessRequests/${req.id}`, {
    ...req,
    data: JSON.stringify(req.data),
    history: JSON.stringify(req.history),
  } as never, false);
}

export async function createServiceRequest(input: {
  ownerUid: string; assistantId: string; flow: ServiceFlow; contactId: string; channel: string;
  conversationId: string; data: Record<string, string>;
}): Promise<ServiceRequest> {
  const now = new Date().toISOString();
  const clean: Record<string, string> = {};
  for (const f of input.flow.fields) {
    const v = input.data[f.key];
    if (v) clean[f.key] = redactSensitive(String(v).slice(0, 500)).text;
  }
  const req: ServiceRequest = {
    id: crypto.randomUUID(),
    reference: newReference(),
    ownerUid: input.ownerUid,
    assistantId: input.assistantId,
    flowId: input.flow.id,
    flowName: input.flow.name,
    contactId: input.contactId,
    channel: input.channel,
    conversationId: input.conversationId,
    data: clean,
    status: "submitted",
    note: "",
    history: [{ at: now, status: "submitted", note: "Filed by the AI assistant", by: "assistant" }],
    createdAt: now,
    updatedAt: now,
  };
  await writeRequest(req);
  return req;
}

export async function listServiceRequests(ownerUid: string): Promise<ServiceRequest[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessRequests" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: ownerUid } } },
    limit: 500,
  } as never);
  return rows.map((r) => toRequest(r as never)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findRequestByReference(ownerUid: string, reference: string): Promise<ServiceRequest | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessRequests" }],
    where: { fieldFilter: { field: { fieldPath: "reference" }, op: "EQUAL", value: { stringValue: reference.toUpperCase() } } },
    limit: 1,
  } as never);
  const r = rows[0] ? toRequest(rows[0] as never) : null;
  return r && r.ownerUid === ownerUid ? r : null;
}

export async function updateServiceRequest(ownerUid: string, id: string, status: RequestStatus, note: string, by: string) {
  const row = await adminGetDoc(`businessRequests/${id}`);
  if (!row || String(row.ownerUid) !== ownerUid) throw new Error("Request not found.");
  const req = toRequest(row as never);
  const now = new Date().toISOString();
  req.status = status;
  req.note = note;
  req.updatedAt = now;
  req.history.push({ at: now, status, note, by });
  await writeRequest(req);
  return req;
}

/* ------------------------- assistant integration ----------------------------- */

const STATUS_TEXT: Record<RequestStatus, string> = {
  submitted: "received and waiting to be reviewed",
  in_review: "being reviewed by the team",
  awaiting_customer: "waiting for something from you",
  completed: "completed",
  rejected: "closed without approval",
};

/** Extra system-prompt rules for the assistant, plus the customer's own request lookups. */
export async function servicePrompt(ownerUid: string, contactId: string, message: string): Promise<string> {
  const cfg = await getServiceConfig(ownerUid);
  const flows = cfg.flows.filter((f) => f.enabled);
  const parts: string[] = [
    "SECURITY: Never ask for or accept passwords, PINs, OTPs, BVN, NIN, card numbers, CVVs, login codes, identity-document images or face data. If a customer offers one, tell them not to share it in chat and send them to the official provider page instead. Never claim identity or account verification was performed in chat.",
  ];
  if (cfg.enabled && flows.length) {
    parts.push(
      `--- SELF-SERVICE MENU ---\nWhen the customer greets you or asks what you can do, list these services as a numbered menu${cfg.menuIntro ? ` (intro: "${cfg.menuIntro}")` : ""}:\n` +
        flows.map((f, i) => `${i + 1}. ${f.name}${f.description ? ` — ${f.description}` : ""} [id=${f.id}]\n   Ask one at a time for: ${f.fields.map((x) => `${x.label}${x.required ? "" : " (optional)"} [key=${x.key}]`).join(", ") || "nothing"}${f.officialLink ? "\n   The system will provide a short-lived single-use verification handoff after the request is filed." : ""}`).join("\n") +
        `\nGuide the customer step by step. When every required field is collected, read the details back and ask them to confirm. Only after they confirm, end your reply with exactly one line: [[file_request: {"flowId":"<id>","data":{"<key>":"<value>"}}]]. The system will add the reference number and the verification link — do not invent either. Customers can check progress by sending their REQ- reference.`,
    );
  }
  const refs = [...new Set(message.toUpperCase().match(/REQ-[A-Z0-9]{8}/g) ?? [])].slice(0, 3);
  for (const ref of refs) {
    const r = await findRequestByReference(ownerUid, ref);
    parts.push(r && r.contactId === contactId
      ? `REQUEST LOOKUP ${ref}: "${r.flowName}" is ${STATUS_TEXT[r.status]} (last update ${r.updatedAt.slice(0, 10)})${r.note ? `. Note from the team: ${r.note}` : ""}.`
      : `REQUEST LOOKUP ${ref}: not found for this customer. Tell them you could not find it and offer a human.`);
  }
  return parts.join("\n\n");
}

/** Parses the AI's file-request marker, files it, and returns the customer text. */
export async function handleFileRequest(input: {
  ownerUid: string; assistantId: string; contactId: string; channel: string; conversationId: string; reply: string;
}): Promise<{ reply: string; request: ServiceRequest | null }> {
  const m = input.reply.match(/\[\[\s*file_request:\s*(\{[\s\S]*?\})\s*\]\]/i);
  const stripped = input.reply.replace(/\[\[\s*file_request:[\s\S]*?\]\]/gi, "").trim();
  if (!m) return { reply: stripped, request: null };
  try {
    const parsed = JSON.parse(m[1]) as { flowId?: string; data?: Record<string, string> };
    const cfg = await getServiceConfig(input.ownerUid);
    const flow = cfg.flows.find((f) => f.enabled && f.id === parsed.flowId);
    if (!flow) return { reply: stripped, request: null };
    const sensitiveField = /(otp|one.?time|bvn|nin|password|passcode|pin|cvv|cvc|card.?number|biometric|face.?data|identity.?document)/i;
    if (flow.fields.some((field) => sensitiveField.test(field.key + " " + field.label))) {
      return { reply: "For your protection, identity details must be entered directly on the business official verification page. I cannot collect them in chat.", request: null };
    }
    const missing = flow.fields.filter((f) => f.required && !parsed.data?.[f.key]);
    if (missing.length) return { reply: `${stripped}\n\nI still need: ${missing.map((f) => f.label).join(", ")}.`, request: null };
    const request = await createServiceRequest({ ...input, flow, data: parsed.data ?? {} });
    let verificationUrl = flow.officialLink;
    if (flow.officialLink && flow.verificationStep) {
      try {
        const token = await createBusinessVerificationToken({ ownerUid: input.ownerUid, flowId: flow.id, step: flow.verificationStep });
        verificationUrl = "https://bqsqwadai.com/verify/" + token;
      } catch {
        // Retain the configured official handoff if the dedicated signing secret is absent.
      }
    }
    const link = verificationUrl ? `\nTo finish, verify yourself securely on the official page: ${verificationUrl}\nNever share your password, PIN or OTP with anyone, including me.` : "";
    return { reply: `${stripped}\n\nYour ${flow.name} request is filed. Reference: ${request.reference}. Send this reference any time to check its status.${link}`.trim(), request };
  } catch {
    return { reply: stripped, request: null };
  }
}
