/**
 * Advanced Business AI differentiators — server only.
 *
 * §2  Unified cross-channel customer profiles (one memory across widget,
 *     WhatsApp, Messenger, Instagram, Telegram and voice).
 * §3  Transparent resolution ledger (confirmed / assumed / escalated).
 * §4  A/B testing of AI response styles on live traffic.
 * §5  Human handoff records with full context + AI confidence score.
 * §6  Proactive outreach with server-enforced per-channel consent.
 * §8  Compliance-mode output filtering.
 * §9  Explainable AI audit trail.
 * §10 Usage forecasting and bill prediction.
 *
 * Every collection carries `ownerUid` and every read filters on it at the
 * query level, then again in memory — one business can never see another's
 * unified profiles, handoffs or audit trail. Free-text customer memory and
 * outreach bodies are encrypted at rest.
 */
import { adminGetDoc, adminQuery, adminSetDoc, adminDeleteDoc } from "@/lib/firebase-admin.server";
import { decryptText, encryptText, newId } from "@/lib/business.server";
import {
  complianceMode,
  type ChannelKind,
  type ComplianceModeId,
  type OutreachTrigger,
  type ResolutionKind,
} from "@/lib/business-catalog";

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

async function ownedQuery(
  collectionId: string,
  ownerUid: string,
  limit = 300,
  extra?: Record<string, string>,
): Promise<Row[]> {
  const filters: Row[] = [
    {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: ownerUid },
      },
    },
  ];
  for (const [field, value] of Object.entries(extra ?? {})) {
    filters.push({
      fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } },
    });
  }
  const rows = await adminQuery({
    from: [{ collectionId }],
    where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } },
    limit,
  } as never);
  return rows.filter((r) => str(r.ownerUid) === ownerUid);
}

/* ========================================================================== */
/* §2 Unified cross-channel customer profiles                                  */
/* ========================================================================== */

export type CustomerProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Every channel identity that resolves to this same human. */
  identities: string[];
  channels: string[];
  lastChannel: string;
  conversations: number;
  messages: number;
  /** Channels the customer has opted out of for proactive outreach (§6). */
  optOutChannels: string[];
  createdAt: string;
  updatedAt: string;
};

function mapProfile(row: Row): CustomerProfile {
  return {
    id: str(row.id),
    name: str(row.name, "Customer"),
    email: str(row.email),
    phone: str(row.phone),
    identities: arr(row.identities),
    channels: arr(row.channels),
    lastChannel: str(row.lastChannel),
    conversations: num(row.conversations),
    messages: num(row.messages),
    optOutChannels: arr(row.optOutChannels),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

/** Normalises a channel identity so the same human matches across channels. */
function identityKeys(input: {
  contactId: string;
  email?: string | undefined;
  phone?: string | undefined;
}): string[] {
  const keys = new Set<string>();
  if (input.contactId) keys.add(input.contactId.trim().toLowerCase());
  if (input.email) keys.add(`email:${input.email.trim().toLowerCase()}`);
  if (input.phone) {
    const digits = input.phone.replace(/[^\d]/g, "");
    if (digits.length >= 7) keys.add(`phone:${digits.slice(-10)}`);
  }
  return [...keys];
}

async function findProfileByIdentity(ownerUid: string, key: string): Promise<Row | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessProfiles" }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: "ownerUid" },
              op: "EQUAL",
              value: { stringValue: ownerUid },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "identities" },
              op: "ARRAY_CONTAINS",
              value: { stringValue: key },
            },
          },
        ],
      },
    },
    limit: 1,
  } as never);
  const row = rows[0];
  if (!row || str(row.ownerUid) !== ownerUid) return null;
  return row;
}

/**
 * Resolves (or creates) the one unified profile for this customer, merging any
 * identity they reveal later (email on the widget, phone on WhatsApp, …) into
 * the same record so memory follows them across every channel.
 */
export async function resolveProfile(input: {
  ownerUid: string;
  contactId: string;
  channel: ChannelKind | "voice";
  name?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
}): Promise<CustomerProfile> {
  const keys = identityKeys(input);
  let existing: Row | null = null;
  for (const key of keys) {
    existing = await findProfileByIdentity(input.ownerUid, key);
    if (existing) break;
  }
  const now = new Date().toISOString();
  const id = existing ? str(existing.id) : newId();
  const identities = [...new Set([...arr(existing?.identities), ...keys])];
  const channels = [...new Set([...arr(existing?.channels), input.channel])];
  const record: Row = {
    ownerUid: input.ownerUid,
    name: input.name || str(existing?.name, "Customer"),
    email: input.email || str(existing?.email),
    phone: input.phone || str(existing?.phone),
    identities,
    channels,
    lastChannel: input.channel,
    conversations: num(existing?.conversations),
    messages: num(existing?.messages),
    optOutChannels: arr(existing?.optOutChannels),
    createdAt: str(existing?.createdAt, now),
    updatedAt: now,
  };
  await adminSetDoc(`businessProfiles/${id}`, record as never);
  return mapProfile({ ...record, id });
}

export async function bumpProfile(
  ownerUid: string,
  profileId: string,
  patch: {
    messages?: number;
    conversations?: number;
    name?: string;
    email?: string;
    phone?: string;
  },
): Promise<void> {
  const doc = await adminGetDoc(`businessProfiles/${profileId}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) return;
  const identities = new Set(arr(doc.identities));
  if (patch.email) identities.add(`email:${patch.email.trim().toLowerCase()}`);
  if (patch.phone) {
    const digits = patch.phone.replace(/[^\d]/g, "");
    if (digits.length >= 7) identities.add(`phone:${digits.slice(-10)}`);
  }
  await adminSetDoc(`businessProfiles/${profileId}`, {
    messages: num(doc.messages) + (patch.messages ?? 0),
    conversations: num(doc.conversations) + (patch.conversations ?? 0),
    ...(patch.name ? { name: patch.name } : {}),
    ...(patch.email ? { email: patch.email } : {}),
    ...(patch.phone ? { phone: patch.phone } : {}),
    identities: [...identities],
    updatedAt: new Date().toISOString(),
  } as never);
}

export async function listProfiles(ownerUid: string, limit = 200): Promise<CustomerProfile[]> {
  const rows = await ownedQuery("businessProfiles", ownerUid, limit);
  return rows.map(mapProfile).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProfile(ownerUid: string, id: string): Promise<CustomerProfile | null> {
  const doc = await adminGetDoc(`businessProfiles/${id}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) return null;
  return mapProfile({ ...doc, id });
}

/* ========================================================================== */
/* §3 Transparent resolution ledger                                            */
/* ========================================================================== */

const CONFIRM_PATTERNS = [
  /\b(thanks?|thank you|thank u|thx|cheers|merci)\b/i,
  /\b(that('s| is) (all|it)|all good|sorted|solved|resolved|perfect|got it|understood)\b/i,
  /\b(no,? that('s| is) all|nothing else|i'?m good|works? now|fixed)\b/i,
  /\bbye\b/i,
];

/** Detects an explicit customer confirmation — never inferred from silence. */
export function isExplicitConfirmation(text: string): boolean {
  return CONFIRM_PATTERNS.some((p) => p.test(text));
}

export type ResolutionSnapshot = {
  confirmed: number;
  assumed: number;
  escalated: number;
  open: number;
  total: number;
  /** Confirmed-only rate — the honest number. */
  confirmedRate: number;
  /** What a competitor billing "assumed resolutions" would have charged you for. */
  wouldHaveBilled: number;
  rows: Array<{
    conversationId: string;
    contactName: string;
    channel: string;
    resolution: ResolutionKind;
    confidence: number;
    messages: number;
    lastMessage: string;
    updatedAt: string;
  }>;
};

/**
 * Ages open conversations into `assumed` after 24h of silence, so the ledger
 * is honest without ever counting silence as a confirmed resolution.
 */
export async function resolutionSnapshot(ownerUid: string): Promise<ResolutionSnapshot> {
  const rows = await ownedQuery("businessConversations", ownerUid, 400);
  const cutoff = Date.now() - 86_400_000;
  const out: ResolutionSnapshot["rows"] = [];
  const counts = { confirmed: 0, assumed: 0, escalated: 0, open: 0 };

  for (const row of rows) {
    const id = str(row.id);
    let resolution = str(
      row.resolution,
      row.resolved === true ? "confirmed" : "open",
    ) as ResolutionKind;
    const updatedAt = str(row.updatedAt);
    const stale = new Date(updatedAt).getTime() < cutoff;
    if (resolution === "open" && stale && num(row.messageCount) > 0) {
      resolution = "assumed";
      await adminSetDoc(`businessConversations/${id}`, { resolution: "assumed" } as never);
    }
    counts[resolution] = (counts[resolution] ?? 0) + 1;
    out.push({
      conversationId: id,
      contactName: str(row.contactName, "Visitor"),
      channel: str(row.channel, "widget"),
      resolution,
      confidence: num(row.confidence, 1),
      messages: num(row.messageCount),
      lastMessage: str(row.lastMessage),
      updatedAt,
    });
  }

  const total = rows.length;
  return {
    ...counts,
    total,
    confirmedRate: total ? Math.round((counts.confirmed / total) * 100) : 0,
    wouldHaveBilled: counts.confirmed + counts.assumed,
    rows: out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 100),
  };
}

export async function setResolution(
  ownerUid: string,
  conversationId: string,
  resolution: ResolutionKind,
): Promise<void> {
  const doc = await adminGetDoc(`businessConversations/${conversationId}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) throw new Error("Not your conversation.");
  await adminSetDoc(`businessConversations/${conversationId}`, {
    resolution,
    resolved: resolution === "confirmed",
    updatedAt: new Date().toISOString(),
  } as never);
}

/* ========================================================================== */
/* §4 A/B testing for AI responses                                             */
/* ========================================================================== */

/** Deterministic per-contact assignment so a customer never flips mid-thread. */
export function pickVariant(contactId: string, split: number, enabled: boolean): "A" | "B" {
  if (!enabled) return "A";
  let hash = 0;
  for (let i = 0; i < contactId.length; i += 1)
    hash = (hash * 31 + contactId.charCodeAt(i)) % 10_000;
  return hash % 100 < Math.min(100, Math.max(0, split)) ? "A" : "B";
}

export type VariantStats = {
  variant: "A" | "B";
  conversations: number;
  confirmed: number;
  escalated: number;
  leads: number;
  avgConfidence: number;
  avgMessages: number;
  conversionRate: number;
  confirmedRate: number;
};

export async function abStats(ownerUid: string, assistantId: string): Promise<VariantStats[]> {
  const [conversations, leads] = await Promise.all([
    ownedQuery("businessConversations", ownerUid, 400, { assistantId }),
    ownedQuery("businessCustomers", ownerUid, 400, { assistantId }),
  ]);
  const leadConversations = new Set(leads.map((l) => str(l.conversationId)).filter(Boolean));

  return (["A", "B"] as const).map((variant) => {
    const mine = conversations.filter((c) => str(c.variant, "A") === variant);
    const confirmed = mine.filter((c) => str(c.resolution) === "confirmed").length;
    const escalated = mine.filter((c) => str(c.resolution) === "escalated").length;
    const capturedLeads = mine.filter((c) => leadConversations.has(str(c.id))).length;
    const confidences = mine.map((c) => num(c.confidence, 1));
    return {
      variant,
      conversations: mine.length,
      confirmed,
      escalated,
      leads: capturedLeads,
      avgConfidence: confidences.length
        ? Math.round((confidences.reduce((a, b) => a + b, 0) / confidences.length) * 100) / 100
        : 0,
      avgMessages: mine.length
        ? Math.round(mine.reduce((a, c) => a + num(c.messageCount), 0) / mine.length)
        : 0,
      conversionRate: mine.length ? Math.round((capturedLeads / mine.length) * 100) : 0,
      confirmedRate: mine.length ? Math.round((confirmed / mine.length) * 100) : 0,
    };
  });
}

/* ========================================================================== */
/* §5 Human handoff with full context transfer                                 */
/* ========================================================================== */

export type Handoff = {
  id: string;
  conversationId: string;
  profileId: string;
  assistantId: string;
  contactName: string;
  channel: string;
  reason: string;
  /** How certain the AI was right before handing off (0-1). */
  confidence: number;
  status: "open" | "claimed" | "closed";
  claimedBy: string;
  createdAt: string;
};

function mapHandoff(row: Row): Handoff {
  return {
    id: str(row.id),
    conversationId: str(row.conversationId),
    profileId: str(row.profileId),
    assistantId: str(row.assistantId),
    contactName: str(row.contactName, "Visitor"),
    channel: str(row.channel, "widget"),
    reason: str(row.reason),
    confidence: num(row.confidence),
    status: (str(row.status, "open") as Handoff["status"]) ?? "open",
    claimedBy: str(row.claimedBy),
    createdAt: str(row.createdAt),
  };
}

export async function createHandoff(input: {
  ownerUid: string;
  conversationId: string;
  profileId: string;
  assistantId: string;
  contactName: string;
  channel: string;
  reason: string;
  confidence: number;
}): Promise<Handoff> {
  const open = (
    await ownedQuery("businessHandoffs", input.ownerUid, 50, {
      conversationId: input.conversationId,
      status: "open",
    })
  )[0];
  const id = open ? str(open.id) : newId();
  const record: Row = {
    ownerUid: input.ownerUid,
    conversationId: input.conversationId,
    profileId: input.profileId,
    assistantId: input.assistantId,
    contactName: input.contactName,
    channel: input.channel,
    reason: input.reason.slice(0, 500),
    confidence: Math.round(input.confidence * 100) / 100,
    status: "open",
    claimedBy: str(open?.claimedBy),
    createdAt: str(open?.createdAt, new Date().toISOString()),
  };
  await adminSetDoc(`businessHandoffs/${id}`, record as never);
  await adminSetDoc(`businessConversations/${input.conversationId}`, {
    resolution: "escalated",
    confidence: record.confidence,
    updatedAt: new Date().toISOString(),
  } as never);
  return mapHandoff({ ...record, id });
}

export async function listHandoffs(ownerUid: string): Promise<Handoff[]> {
  const rows = await ownedQuery("businessHandoffs", ownerUid, 200);
  return rows.map(mapHandoff).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setHandoffStatus(
  ownerUid: string,
  id: string,
  status: Handoff["status"],
  claimedBy: string,
): Promise<void> {
  const doc = await adminGetDoc(`businessHandoffs/${id}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) throw new Error("Not your handoff.");
  await adminSetDoc(`businessHandoffs/${id}`, {
    status,
    claimedBy,
    updatedAt: new Date().toISOString(),
  } as never);
  if (status === "closed") {
    await adminSetDoc(`businessConversations/${str(doc.conversationId)}`, {
      resolution: "confirmed",
      resolved: true,
      updatedAt: new Date().toISOString(),
    } as never);
  }
}

/* ========================================================================== */
/* §6 Proactive outreach engine (consent enforced server-side)                 */
/* ========================================================================== */

export type OutreachRecord = {
  id: string;
  profileId: string;
  contactName: string;
  channel: string;
  trigger: string;
  status: "sent" | "blocked_optout" | "failed" | "skipped_window";
  detail: string;
  createdAt: string;
};

const OPT_OUT_PATTERNS =
  /\b(stop|unsubscribe|opt ?out|do not (message|contact) me|leave me alone)\b/i;

export function isOptOutRequest(text: string): boolean {
  return OPT_OUT_PATTERNS.test(text);
}

/** Records consent withdrawal. Enforced before every proactive send. */
export async function setOutreachConsent(
  ownerUid: string,
  profileId: string,
  channel: string,
  optedOut: boolean,
): Promise<void> {
  const doc = await adminGetDoc(`businessProfiles/${profileId}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) throw new Error("Not your customer profile.");
  const set = new Set(arr(doc.optOutChannels));
  if (optedOut) set.add(channel);
  else set.delete(channel);
  await adminSetDoc(`businessProfiles/${profileId}`, {
    optOutChannels: [...set],
    updatedAt: new Date().toISOString(),
  } as never);
}

export async function hasOptedOut(
  ownerUid: string,
  profileId: string,
  channel: string,
): Promise<boolean> {
  const profile = await getProfile(ownerUid, profileId);
  if (!profile) return true;
  return profile.optOutChannels.includes(channel) || profile.optOutChannels.includes("all");
}

/**
 * WhatsApp Business policy: no unsolicited free-form messages outside the
 * 24-hour customer service window. We enforce that server-side.
 */
async function withinServiceWindow(
  ownerUid: string,
  profileId: string,
  channel: string,
): Promise<boolean> {
  if (channel !== "whatsapp") return true;
  const messages = await ownedQuery("businessMessages", ownerUid, 50, { profileId });
  const last = messages
    .filter((m) => str(m.role) === "user")
    .map((m) => new Date(str(m.createdAt)).getTime())
    .sort((a, b) => b - a)[0];
  return Boolean(last && Date.now() - last < 24 * 3_600_000);
}

export async function sendOutreach(input: {
  ownerUid: string;
  profileId: string;
  assistantId: string;
  channel: ChannelKind;
  trigger: OutreachTrigger;
  message: string;
}): Promise<OutreachRecord> {
  const profile = await getProfile(input.ownerUid, input.profileId);
  if (!profile) throw new Error("Unknown customer profile.");

  const log = async (status: OutreachRecord["status"], detail: string): Promise<OutreachRecord> => {
    const id = newId();
    const record: Row = {
      ownerUid: input.ownerUid,
      profileId: input.profileId,
      contactName: profile.name,
      channel: input.channel,
      trigger: input.trigger,
      status,
      detail,
      bodyEnc: await encryptText(input.message),
      createdAt: new Date().toISOString(),
    };
    await adminSetDoc(`businessOutreach/${id}`, record as never);
    return {
      id,
      profileId: input.profileId,
      contactName: profile.name,
      channel: input.channel,
      trigger: input.trigger,
      status,
      detail,
      createdAt: str(record.createdAt),
    };
  };

  if (await hasOptedOut(input.ownerUid, input.profileId, input.channel)) {
    return log("blocked_optout", "Customer has opted out of this channel.");
  }
  if (!(await withinServiceWindow(input.ownerUid, input.profileId, input.channel))) {
    return log(
      "skipped_window",
      "Outside the 24-hour WhatsApp customer service window — a template message is required.",
    );
  }

  try {
    const { deliverOutbound } = await import("@/lib/business-outbound.server");
    const contactId = profile.identities.find((k) => !k.includes(":")) ?? "";
    const ok = await deliverOutbound({
      ownerUid: input.ownerUid,
      assistantId: input.assistantId,
      channel: input.channel,
      contactId,
      text: input.message,
    });
    return ok
      ? log("sent", "Delivered to the customer's preferred channel.")
      : log("failed", "The channel rejected the message or is not connected.");
  } catch (error) {
    return log("failed", error instanceof Error ? error.message : "Delivery failed.");
  }
}

export async function listOutreach(ownerUid: string): Promise<OutreachRecord[]> {
  const rows = await ownedQuery("businessOutreach", ownerUid, 200);
  return rows
    .map((r) => ({
      id: str(r.id),
      profileId: str(r.profileId),
      contactName: str(r.contactName),
      channel: str(r.channel),
      trigger: str(r.trigger),
      status: (str(r.status, "sent") as OutreachRecord["status"]) ?? "sent",
      detail: str(r.detail),
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readOutreachBody(ownerUid: string, id: string): Promise<string> {
  const doc = await adminGetDoc(`businessOutreach/${id}`);
  if (!doc || str(doc.ownerUid) !== ownerUid) throw new Error("Not your record.");
  const enc = str(doc.bodyEnc);
  return enc ? decryptText(enc) : "";
}

/* ========================================================================== */
/* §8 Compliance-mode output filtering                                         */
/* ========================================================================== */

export type ComplianceResult = { text: string; blocked: boolean; rule: string };

/** Runs before any reply leaves the server, on every channel. */
export function applyCompliance(modeId: ComplianceModeId | string, text: string): ComplianceResult {
  const mode = complianceMode(modeId);
  if (!mode.blocked.length) return { text, blocked: false, rule: "" };
  for (const pattern of mode.blocked) {
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "i");
    } catch {
      continue;
    }
    if (regex.test(text)) {
      return { text: mode.fallback || text, blocked: true, rule: pattern };
    }
  }
  return { text, blocked: false, rule: "" };
}

/* ========================================================================== */
/* §9 Explainable AI audit trail                                               */
/* ========================================================================== */

export type Explanation = {
  id: string;
  action: string;
  subjectId: string;
  conversationId: string;
  reason: string;
  confidence: number;
  createdAt: string;
};

export async function explain(input: {
  ownerUid: string;
  action:
    | "message_sent"
    | "lead_captured"
    | "appointment_booked"
    | "workflow_triggered"
    | "handoff"
    | "compliance_block"
    | "outreach_sent"
    | "lead_unqualified";
  subjectId?: string;
  conversationId?: string;
  reason: string;
  confidence?: number;
}): Promise<void> {
  const id = newId();
  await adminSetDoc(`businessExplain/${id}`, {
    ownerUid: input.ownerUid,
    action: input.action,
    subjectId: input.subjectId ?? "",
    conversationId: input.conversationId ?? "",
    reason: input.reason.slice(0, 900),
    confidence: input.confidence ?? 1,
    createdAt: new Date().toISOString(),
  } as never);
}

export async function listExplanations(ownerUid: string, limit = 200): Promise<Explanation[]> {
  const rows = await ownedQuery("businessExplain", ownerUid, limit);
  return rows
    .map((r) => ({
      id: str(r.id),
      action: str(r.action),
      subjectId: str(r.subjectId),
      conversationId: str(r.conversationId),
      reason: str(r.reason),
      confidence: num(r.confidence, 1),
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function pruneExplanations(ownerUid: string, keep = 500): Promise<void> {
  const rows = await listExplanations(ownerUid, 1000);
  for (const row of rows.slice(keep)) await adminDeleteDoc(`businessExplain/${row.id}`);
}

/* ========================================================================== */
/* §10 Usage forecasting & bill prediction                                     */
/* ========================================================================== */

export type UsageForecast = {
  cycleStart: string;
  cycleEnd: string;
  daysElapsed: number;
  daysInCycle: number;
  messagesUsed: number;
  messagesIncluded: number;
  /** Straight-line projection to the end of the current cycle. */
  projectedMessages: number;
  projectedOverage: number;
  basePrice: number;
  /** Monthly cost of the account's active advanced add-ons. */
  addonsMonthly: number;
  /** Cheapest add-on that covers the projected overage. */
  overageAddonName: string;
  overageCost: number;
  projectedTotal: number;
  /** "ok" | "approaching" | "over" */
  level: "ok" | "approaching" | "over";
  alert: string;
};

export async function usageForecast(input: {
  ownerUid: string;
  tierPrice: number;
  messagesIncluded: number;
  cycleStartIso: string | null;
  cycleDays: number;
  addons: Array<{ name: string; price: number; messages: number }>;
  /** Recurring monthly total of active advanced add-ons (A/B, outreach, …). */
  addonsMonthly?: number;
}): Promise<UsageForecast> {
  const cycleStart = input.cycleStartIso
    ? new Date(input.cycleStartIso)
    : new Date(Date.now() - 30 * 86_400_000);
  const cycleEnd = new Date(cycleStart.getTime() + input.cycleDays * 86_400_000);
  const messages = await ownedQuery("businessMessages", input.ownerUid, 1000);
  const used = messages.filter(
    (m) => new Date(str(m.createdAt)).getTime() >= cycleStart.getTime(),
  ).length;

  const daysElapsed = Math.max(
    1,
    Math.min(input.cycleDays, Math.ceil((Date.now() - cycleStart.getTime()) / 86_400_000)),
  );
  const projected = Math.round((used / daysElapsed) * input.cycleDays);
  const included = input.messagesIncluded;
  const overage = included < 0 ? 0 : Math.max(0, projected - included);

  let overageAddonName = "";
  let overageCost = 0;
  if (overage > 0) {
    const options = [...input.addons].sort((a, b) => a.messages - b.messages);
    const fit = options.find((a) => a.messages >= overage) ?? options[options.length - 1];
    if (fit) {
      const packs = Math.max(1, Math.ceil(overage / Math.max(1, fit.messages)));
      overageAddonName = packs > 1 ? `${fit.name} × ${packs}` : fit.name;
      overageCost = Math.round(fit.price * packs * 100) / 100;
    }
  }

  const ratio = included < 0 ? 0 : projected / Math.max(1, included);
  const level: UsageForecast["level"] = overage > 0 ? "over" : ratio >= 0.8 ? "approaching" : "ok";

  return {
    cycleStart: cycleStart.toISOString(),
    cycleEnd: cycleEnd.toISOString(),
    daysElapsed,
    daysInCycle: input.cycleDays,
    messagesUsed: used,
    messagesIncluded: included,
    projectedMessages: projected,
    projectedOverage: overage,
    basePrice: input.tierPrice,
    addonsMonthly: Math.round((input.addonsMonthly ?? 0) * 100) / 100,
    overageAddonName,
    overageCost,
    projectedTotal:
      Math.round((input.tierPrice + (input.addonsMonthly ?? 0) + overageCost) * 100) / 100,
    level,
    alert:
      level === "over"
        ? `On this trend you will use ${projected.toLocaleString()} messages — ${overage.toLocaleString()} over your plan. Adding ${overageAddonName || "an usage add-on"} keeps you covered for about $${overageCost.toFixed(2)}/mo.`
        : level === "approaching"
          ? `You are on track to use about ${Math.round(ratio * 100)}% of your included messages this cycle. No add-on needed yet.`
          : (input.addonsMonthly ?? 0) > 0
            ? `Your usage is comfortably inside your plan. Predicted bill: $${(input.tierPrice + (input.addonsMonthly ?? 0)).toFixed(2)} — plan plus $${(input.addonsMonthly ?? 0).toFixed(2)}/mo of active add-ons, with no overage.`
            : "Your usage is comfortably inside your plan — no extra charges predicted.",
  };
}
