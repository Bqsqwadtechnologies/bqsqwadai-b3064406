/**
 * Business AI workspace engine — server only.
 *
 * Every business account owns assistants, knowledge, channels, conversations,
 * leads, bookings, workflows and document analyses. All reads/writes are scoped
 * by `ownerUid` at the query level (row-level isolation) and every entry point
 * in `business-workspace.functions.ts` re-verifies the Firebase ID token plus
 * the subscriber's tier before touching anything here.
 *
 * Firestore collections
 *  - businessAssistants/{id}
 *  - businessKnowledge/{id}
 *  - businessChannels/{id}        channel credentials encrypted at rest
 *  - businessConversations/{id}
 *  - businessMessages/{id}
 *  - businessCustomers/{id}       captured leads
 *  - businessBookings/{id}
 *  - businessWorkflows/{id}
 *  - businessDocuments/{id}       analysis output encrypted at rest
 *  - businessTeam/{id}
 *  - businessCrm/{ownerUid}
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import {
  decryptText,
  encryptText,
  logAudit,
  newId,
  type BusinessAccess,
} from "@/lib/business.server";
import {
  featureUnlocked,
  hasFeature,
  type BusinessFeature,
  type ChannelKind,
} from "@/lib/business-catalog";

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/** Row-level isolation: every list query filters on ownerUid server-side. */
async function ownedQuery(
  collectionId: string,
  ownerUid: string,
  limit = 300,
  extra?: Row,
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
      fieldFilter: {
        field: { fieldPath: field },
        op: "EQUAL",
        value: { stringValue: String(value) },
      },
    });
  }
  const rows = await adminQuery({
    from: [{ collectionId }],
    where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } },
    limit,
  } as never);
  // Defence in depth: never return a row that does not belong to the caller.
  return rows.filter((r) => str(r.ownerUid) === ownerUid);
}

/* -------------------------------------------------------------------------- */
/* Tier gating                                                                 */
/* -------------------------------------------------------------------------- */

export class FeatureLockedError extends Error {
  constructor(feature: BusinessFeature) {
    super(`Your Business plan does not include this feature (${feature}). Upgrade to unlock it.`);
    this.name = "FeatureLockedError";
  }
}

/** Server-side capability check; the frontend result is never trusted. */
export async function requireFeature(
  user: { uid: string; email: string | null; isAdmin?: boolean },
  access: BusinessAccess,
  feature: BusinessFeature,
  route: string,
  ip?: string | null,
): Promise<void> {
  if (user.isAdmin) {
    const { adminBypass } = await import("@/lib/admin-plan-switch.server");
    if (await adminBypass(user).catch(() => false)) return;
  }
  if (featureUnlocked(access.tierId, feature, access.addons)) return;
  await logAudit({
    uid: user.uid,
    email: user.email,
    route,
    ip: ip ?? null,
    kind: "denied_feature",
    detail: `feature=${feature} tier=${access.tierId ?? "none"} addons=${access.addons.map((a) => a.id).join(",") || "none"}`,
  });
  throw new FeatureLockedError(feature);
}

/** Loads a document and refuses it unless the caller owns it (logs attempts). */
async function requireOwned(
  collection: string,
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
  ip?: string | null,
): Promise<Row> {
  const doc = await adminGetDoc(`${collection}/${id}`);
  if (!doc) throw new Error("That record no longer exists.");
  if (str(doc.ownerUid) !== user.uid && !user.isAdmin) {
    await logAudit({
      uid: user.uid,
      email: user.email,
      route: `${collection}/${id}`,
      ip: ip ?? null,
      kind: "denied_cross_tenant",
      detail: `owner=${str(doc.ownerUid)}`,
    });
    throw new Error("You do not have access to that record.");
  }
  return { ...doc, id };
}

/* -------------------------------------------------------------------------- */
/* Assistants                                                                  */
/* -------------------------------------------------------------------------- */

export type Assistant = {
  id: string;
  ownerUid: string;
  name: string;
  department: string;
  persona: string;
  greeting: string;
  language: string;
  /** Public key used by the embeddable widget; safe to expose. */
  publicKey: string;
  allowedDomains: string[];
  enabled: boolean;
  messagesUsed: number;
  createdAt: string;
  updatedAt: string;
  /** Advanced: pre-trained vertical module. */
  industry: string;
  /** Advanced: enforced compliance mode id. */
  complianceMode: string;
  /** Advanced: A/B test a second response style on live traffic. */
  abEnabled: boolean;
  abSplit: number;
  personaB: string;
  greetingB: string;
  /** Advanced: confidence below this hands the conversation to a human (0-1). */
  handoffThreshold: number;
  /**
   * Voice this assistant speaks with: a catalogue id from src/lib/voices.ts, or
   * `custom:<id>` for the business's own cloned brand voice.
   */
  voiceId: string;
};

function mapAssistant(row: Row): Assistant {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    name: str(row.name, "AI Assistant"),
    department: str(row.department),
    persona: str(row.persona),
    greeting: str(row.greeting, "Hi! How can I help you today?"),
    language: str(row.language, "en"),
    publicKey: str(row.publicKey),
    allowedDomains: Array.isArray(row.allowedDomains) ? row.allowedDomains.map(String) : [],
    enabled: row.enabled !== false,
    messagesUsed: num(row.messagesUsed),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
    industry: str(row.industry, "generic"),
    complianceMode: str(row.complianceMode, "none"),
    abEnabled: row.abEnabled === true,
    abSplit: num(row.abSplit, 50),
    personaB: str(row.personaB),
    greetingB: str(row.greetingB),
    handoffThreshold: num(row.handoffThreshold, 0.35),
    voiceId: str(row.voiceId, "aurora"),
  };
}

export async function listAssistants(ownerUid: string): Promise<Assistant[]> {
  const rows = await ownedQuery("businessAssistants", ownerUid, 100);
  return rows.map(mapAssistant).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveAssistant(
  ownerUid: string,
  input: {
    id?: string;
    name: string;
    department?: string;
    persona: string;
    greeting: string;
    language: string;
    allowedDomains: string[];
    enabled: boolean;
    industry?: string;
    complianceMode?: string;
    abEnabled?: boolean;
    abSplit?: number;
    personaB?: string;
    greetingB?: string;
    handoffThreshold?: number;
    voiceId?: string;
  },
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<Assistant> {
  const now = new Date().toISOString();
  let id = input.id?.trim();
  let publicKey = "";
  let createdAt = now;
  let messagesUsed = 0;
  let previous: Row | null = null;

  if (id) {
    const existing = await requireOwned("businessAssistants", id, user);
    previous = existing;
    publicKey = str(existing.publicKey) || `bqa_${newId().replace(/-/g, "")}`;
    createdAt = str(existing.createdAt, now);
    messagesUsed = num(existing.messagesUsed);
  } else {
    id = newId();
    publicKey = `bqa_${newId().replace(/-/g, "")}`;
  }
  const keep = <T>(value: T | undefined, fallback: T): T =>
    value === undefined ? fallback : value;

  const record: Record<string, unknown> = {
    ownerUid,
    name: input.name,
    department: input.department ?? "",
    persona: input.persona,
    greeting: input.greeting,
    language: input.language,
    allowedDomains: input.allowedDomains,
    enabled: input.enabled,
    publicKey,
    messagesUsed,
    createdAt,
    updatedAt: now,
    industry: keep(input.industry, str(previous?.industry, "generic")),
    complianceMode: keep(input.complianceMode, str(previous?.complianceMode, "none")),
    abEnabled: keep(input.abEnabled, previous?.abEnabled === true),
    abSplit: keep(input.abSplit, num(previous?.abSplit, 50)),
    personaB: keep(input.personaB, str(previous?.personaB)),
    greetingB: keep(input.greetingB, str(previous?.greetingB)),
    handoffThreshold: keep(input.handoffThreshold, num(previous?.handoffThreshold, 0.35)),
    voiceId: keep(input.voiceId, str(previous?.voiceId, "aurora")),
  };
  await adminSetDoc(`businessAssistants/${id}`, record as never);
  return mapAssistant({ ...record, id });
}

export async function deleteAssistant(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessAssistants", id, user);
  await adminDeleteDoc(`businessAssistants/${id}`);
}

/** Widget/channel entry point: resolves an assistant by its public key. */
export async function getAssistantByKey(publicKey: string): Promise<Assistant | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessAssistants" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "publicKey" },
        op: "EQUAL",
        value: { stringValue: publicKey },
      },
    },
    limit: 1,
  } as never);
  const row = rows[0];
  return row ? mapAssistant(row) : null;
}

export async function bumpAssistantUsage(id: string, used: number): Promise<void> {
  await adminSetDoc(`businessAssistants/${id}`, {
    messagesUsed: used + 1,
    updatedAt: new Date().toISOString(),
  } as never);
}

/** Channel entry point: resolves an assistant by document id. */
export async function getAssistantById(id: string): Promise<Assistant | null> {
  const doc = await adminGetDoc(`businessAssistants/${id}`);
  return doc ? mapAssistant({ ...doc, id }) : null;
}

/** Finds the channel whose Meta verify token matches (webhook verification). */
export async function findChannelByVerifyToken(token: string): Promise<Row | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessChannels" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "verifyToken" },
        op: "EQUAL",
        value: { stringValue: token },
      },
    },
    limit: 1,
  } as never);
  return rows[0] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Knowledge base (encrypted at rest, scoped to the uploading business)        */
/* -------------------------------------------------------------------------- */

export type KnowledgeDoc = {
  id: string;
  assistantId: string;
  title: string;
  kind: "faq" | "file" | "url" | "text";
  chars: number;
  createdAt: string;
};

export async function addKnowledge(
  ownerUid: string,
  input: { assistantId: string; title: string; kind: KnowledgeDoc["kind"]; content: string },
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<KnowledgeDoc> {
  await requireOwned("businessAssistants", input.assistantId, user);
  const id = newId();
  const record = {
    ownerUid,
    assistantId: input.assistantId,
    title: input.title,
    kind: input.kind,
    chars: input.content.length,
    contentEnc: await encryptText(input.content),
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessKnowledge/${id}`, record as never);
  return {
    id,
    assistantId: input.assistantId,
    title: input.title,
    kind: input.kind,
    chars: record.chars,
    createdAt: record.createdAt,
  };
}

export async function listKnowledge(
  ownerUid: string,
  assistantId?: string,
): Promise<KnowledgeDoc[]> {
  const rows = await ownedQuery(
    "businessKnowledge",
    ownerUid,
    300,
    assistantId ? { assistantId } : undefined,
  );
  return rows
    .map((r) => ({
      id: str(r.id),
      assistantId: str(r.assistantId),
      title: str(r.title),
      kind: (str(r.kind, "text") as KnowledgeDoc["kind"]) ?? "text",
      chars: num(r.chars),
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteKnowledge(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessKnowledge", id, user);
  await adminDeleteDoc(`businessKnowledge/${id}`);
}

/** Decrypted knowledge text injected into the assistant's system prompt. */
export async function knowledgeContext(ownerUid: string, assistantId: string): Promise<string> {
  const rows = await ownedQuery("businessKnowledge", ownerUid, 40, { assistantId });
  const parts: string[] = [];
  let budget = 24_000;
  for (const row of rows) {
    const raw = str(row.contentEnc);
    if (!raw) continue;
    const text = (await decryptText(raw)).slice(0, Math.max(0, budget));
    if (!text) continue;
    budget -= text.length;
    parts.push(`# ${str(row.title)}\n${text}`);
    if (budget <= 0) break;
  }
  return parts.join("\n\n");
}

/* -------------------------------------------------------------------------- */
/* Channels (credentials encrypted at rest, never returned to the browser)     */
/* -------------------------------------------------------------------------- */

export type ChannelStatus = "connected" | "error" | "pending";

export type ChannelSummary = {
  id: string;
  assistantId: string;
  kind: ChannelKind;
  status: ChannelStatus;
  label: string;
  externalId: string;
  connectedAt: string;
  lastError?: string;
  /** Meta webhook verify token (safe: needed to configure the app). */
  verifyToken?: string;
};

function mapChannel(row: Row): ChannelSummary {
  return {
    id: str(row.id),
    assistantId: str(row.assistantId),
    kind: (str(row.kind, "widget") as ChannelKind) ?? "widget",
    status: (str(row.status, "pending") as ChannelStatus) ?? "pending",
    label: str(row.label),
    externalId: str(row.externalId),
    connectedAt: str(row.connectedAt),
    ...(row.lastError ? { lastError: str(row.lastError) } : {}),
    ...(row.verifyToken ? { verifyToken: str(row.verifyToken) } : {}),
  };
}

export async function listChannels(ownerUid: string): Promise<ChannelSummary[]> {
  const rows = await ownedQuery("businessChannels", ownerUid, 100);
  return rows.map(mapChannel).sort((a, b) => a.kind.localeCompare(b.kind));
}

export async function saveChannel(
  ownerUid: string,
  input: {
    assistantId: string;
    kind: ChannelKind;
    /** Bot token / page access token — encrypted before it touches Firestore. */
    token: string;
    externalId?: string;
    label?: string;
    status: ChannelStatus;
    lastError?: string;
    verifyToken?: string;
  },
): Promise<ChannelSummary> {
  const existing = (await listChannels(ownerUid)).find(
    (c) => c.kind === input.kind && c.assistantId === input.assistantId,
  );
  const id = existing?.id ?? newId();
  const record: Record<string, unknown> = {
    ownerUid,
    assistantId: input.assistantId,
    kind: input.kind,
    tokenEnc: await encryptText(input.token),
    externalId: input.externalId ?? "",
    label: input.label ?? "",
    status: input.status,
    lastError: input.lastError ?? "",
    verifyToken: input.verifyToken ?? `bqv_${newId().replace(/-/g, "").slice(0, 24)}`,
    connectedAt: existing?.connectedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessChannels/${id}`, record as never);
  return mapChannel({ ...record, id });
}

export async function deleteChannel(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessChannels", id, user);
  await adminDeleteDoc(`businessChannels/${id}`);
}

/** Server-only: decrypts a channel token for outbound API calls. */
export async function channelToken(id: string): Promise<{ token: string; row: Row } | null> {
  const doc = await adminGetDoc(`businessChannels/${id}`);
  if (!doc) return null;
  const enc = str(doc.tokenEnc);
  if (!enc) return null;
  return { token: await decryptText(enc), row: { ...doc, id } };
}

export async function findChannel(kind: ChannelKind, externalId: string): Promise<Row | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessChannels" }],
    where: {
      compositeFilter: {
        op: "AND",
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: "kind" },
              op: "EQUAL",
              value: { stringValue: kind },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "externalId" },
              op: "EQUAL",
              value: { stringValue: externalId },
            },
          },
        ],
      },
    },
    limit: 1,
  } as never);
  const row = rows[0];
  return row ? { ...row } : null;
}

/* -------------------------------------------------------------------------- */
/* Conversations + messages                                                    */
/* -------------------------------------------------------------------------- */

export type Conversation = {
  id: string;
  assistantId: string;
  channel: ChannelKind;
  contactId: string;
  contactName: string;
  lastMessage: string;
  messageCount: number;
  resolved: boolean;
  avgLatencyMs: number;
  createdAt: string;
  updatedAt: string;
  /** Unified customer profile this thread belongs to (cross-channel memory). */
  profileId: string;
  /** Transparent outcome: open | confirmed | assumed | escalated. */
  resolution: string;
  /** Last AI confidence (0-1) — shown to human agents on handoff. */
  confidence: number;
  /** A/B variant serving this conversation. */
  variant: string;
};

function mapConversation(row: Row): Conversation {
  return {
    id: str(row.id),
    assistantId: str(row.assistantId),
    channel: (str(row.channel, "widget") as ChannelKind) ?? "widget",
    contactId: str(row.contactId),
    contactName: str(row.contactName, "Visitor"),
    lastMessage: str(row.lastMessage),
    messageCount: num(row.messageCount),
    resolved: row.resolved === true,
    avgLatencyMs: num(row.avgLatencyMs),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
    profileId: str(row.profileId),
    resolution: str(row.resolution, row.resolved === true ? "confirmed" : "open"),
    confidence: num(row.confidence, 1),
    variant: str(row.variant, "A"),
  };
}

export async function listConversations(ownerUid: string, limit = 200): Promise<Conversation[]> {
  const rows = await ownedQuery("businessConversations", ownerUid, limit);
  return rows.map(mapConversation).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Server-paginated inbox listing; ownerUid is enforced in the Firestore query. */
export async function listConversationsPage(
  ownerUid: string,
  offset = 0,
  limit = 50,
): Promise<{ conversations: Conversation[]; hasMore: boolean; nextOffset: number }> {
  const safeOffset = Math.max(0, Math.min(10000, Math.floor(Number(offset) || 0)));
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
  const rows = await adminQuery({
    from: [{ collectionId: "businessConversations" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: ownerUid },
      },
    },
    orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "DESCENDING" }],
    offset: safeOffset,
    limit: safeLimit + 1,
  } as never);
  const owned = rows.filter((row) => str(row.ownerUid) === ownerUid);
  const hasMore = owned.length > safeLimit;
  const page = owned.slice(0, safeLimit).map(mapConversation);
  return {
    conversations: page,
    hasMore,
    nextOffset: safeOffset + page.length,
  };
}

export type BusinessMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  kind: "text" | "voice" | "image";
  imageUrl: string;
  confidence: number;
  channel: string;
  conversationId: string;
};

function mapMessage(r: Row): BusinessMessage {
  return {
    id: str(r.id),
    role: (str(r.role, "user") as "user" | "assistant") ?? "user",
    text: str(r.text),
    createdAt: str(r.createdAt),
    kind: (str(r.kind, "text") as BusinessMessage["kind"]) ?? "text",
    imageUrl: str(r.imageUrl),
    confidence: num(r.confidence, 1),
    channel: str(r.channel, "widget"),
    conversationId: str(r.conversationId),
  };
}

export async function listMessages(
  ownerUid: string,
  conversationId: string,
): Promise<BusinessMessage[]> {
  const rows = await ownedQuery("businessMessages", ownerUid, 200, { conversationId });
  return rows.map(mapMessage).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * §2 Unified cross-channel memory: every message this customer has ever sent,
 * on any channel, resolved through their unified profile id.
 */
export async function listMessagesForProfile(
  ownerUid: string,
  profileId: string,
  limit = 200,
): Promise<BusinessMessage[]> {
  if (!profileId) return [];
  const rows = await ownedQuery("businessMessages", ownerUid, limit, { profileId });
  return rows.map(mapMessage).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function setConversationResolved(
  id: string,
  resolved: boolean,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessConversations", id, user);
  await adminSetDoc(`businessConversations/${id}`, {
    resolved,
    resolution: resolved ? "confirmed" : "open",
    updatedAt: new Date().toISOString(),
  } as never);
}

/**
 * Human handoff: the owner (or an admin) answers a thread themselves. The reply
 * is stored on the thread exactly like an assistant turn and pushed back to the
 * customer on the channel they wrote from, so replies never silently vanish.
 */
export async function replyAsHuman(
  id: string,
  text: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<{ delivered: boolean; messages: BusinessMessage[] }> {
  const row = await requireOwned("businessConversations", id, user);
  const conversation = mapConversation(row);
  const ownerUid = str(row.ownerUid) || user.uid;

  await appendMessage({
    ownerUid,
    conversationId: id,
    role: "assistant",
    text,
    channel: conversation.channel,
    ...(conversation.profileId ? { profileId: conversation.profileId } : {}),
  });
  await touchConversation(id, {
    lastMessage: text,
    messageCount: conversation.messageCount + 1,
    resolution: "escalated",
  });

  let delivered = false;
  if (conversation.channel !== "widget" && conversation.contactId) {
    const { deliverOutbound } = await import("@/lib/business-outbound.server");
    delivered = await deliverOutbound({
      ownerUid,
      assistantId: conversation.assistantId,
      channel: conversation.channel,
      contactId: conversation.contactId,
      text,
    }).catch(() => false);
  }

  return { delivered, messages: await listMessages(ownerUid, id) };
}

/** Finds or creates the conversation for a channel contact. */
export async function upsertConversation(input: {
  ownerUid: string;
  assistantId: string;
  channel: ChannelKind;
  contactId: string;
  contactName?: string;
  profileId?: string;
  variant?: string;
}): Promise<Conversation> {
  const rows = await ownedQuery("businessConversations", input.ownerUid, 5, {
    assistantId: input.assistantId,
    contactId: input.contactId,
  });
  const existing = rows[0];
  const now = new Date().toISOString();
  if (existing) {
    // Backfill the unified profile link on threads created before §2 shipped.
    if (input.profileId && !str(existing.profileId)) {
      await adminSetDoc(`businessConversations/${str(existing.id)}`, {
        profileId: input.profileId,
      } as never);
      existing.profileId = input.profileId;
    }
    return mapConversation(existing);
  }
  const id = newId();
  const record = {
    ownerUid: input.ownerUid,
    assistantId: input.assistantId,
    channel: input.channel,
    contactId: input.contactId,
    contactName: input.contactName ?? "Visitor",
    lastMessage: "",
    messageCount: 0,
    resolved: false,
    avgLatencyMs: 0,
    profileId: input.profileId ?? "",
    resolution: "open",
    confidence: 1,
    variant: input.variant ?? "A",
    createdAt: now,
    updatedAt: now,
  };
  await adminSetDoc(`businessConversations/${id}`, record as never);
  return mapConversation({ ...record, id });
}

export async function appendMessage(input: {
  ownerUid: string;
  conversationId: string;
  role: "user" | "assistant";
  text: string;
  latencyMs?: number;
  /** text | voice | image — the same assistant handles all three (§1). */
  kind?: "text" | "voice" | "image";
  imageUrl?: string;
  confidence?: number;
  variant?: string;
  profileId?: string;
  channel?: ChannelKind;
}): Promise<void> {
  const id = newId();
  await adminSetDoc(`businessMessages/${id}`, {
    ownerUid: input.ownerUid,
    conversationId: input.conversationId,
    role: input.role,
    text: input.text.slice(0, 8000),
    latencyMs: input.latencyMs ?? 0,
    kind: input.kind ?? "text",
    imageUrl: (input.imageUrl ?? "").slice(0, 2000),
    confidence: input.confidence ?? 1,
    variant: input.variant ?? "A",
    profileId: input.profileId ?? "",
    channel: input.channel ?? "widget",
    createdAt: new Date().toISOString(),
  } as never);
}

export async function touchConversation(
  id: string,
  patch: {
    lastMessage: string;
    messageCount: number;
    avgLatencyMs?: number;
    resolution?: string;
    confidence?: number;
    variant?: string;
    resolved?: boolean;
  },
): Promise<void> {
  await adminSetDoc(`businessConversations/${id}`, {
    lastMessage: patch.lastMessage.slice(0, 400),
    messageCount: patch.messageCount,
    ...(patch.avgLatencyMs === undefined ? {} : { avgLatencyMs: patch.avgLatencyMs }),
    ...(patch.resolution === undefined ? {} : { resolution: patch.resolution }),
    ...(patch.confidence === undefined ? {} : { confidence: patch.confidence }),
    ...(patch.variant === undefined ? {} : { variant: patch.variant }),
    ...(patch.resolved === undefined ? {} : { resolved: patch.resolved }),
    updatedAt: new Date().toISOString(),
  } as never);
}

/* -------------------------------------------------------------------------- */
/* Captured leads, bookings, CRM                                               */
/* -------------------------------------------------------------------------- */

export type CapturedLead = {
  id: string;
  assistantId: string;
  name: string;
  email: string;
  phone: string;
  note: string;
  source: string;
  conversationId: string;
  crmSynced: boolean;
  createdAt: string;
};

export async function createCapturedLead(input: {
  ownerUid: string;
  assistantId: string;
  name: string;
  email: string;
  phone?: string;
  note?: string;
  source: string;
  conversationId?: string;
}): Promise<CapturedLead> {
  const id = newId();
  const record = {
    ownerUid: input.ownerUid,
    assistantId: input.assistantId,
    name: input.name,
    email: input.email,
    phone: input.phone ?? "",
    note: input.note ?? "",
    source: input.source,
    conversationId: input.conversationId ?? "",
    crmSynced: false,
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessCustomers/${id}`, record as never);
  const synced = await syncLeadToCrm(input.ownerUid, {
    name: record.name,
    email: record.email,
    phone: record.phone,
    note: record.note,
  });
  if (synced) await adminSetDoc(`businessCustomers/${id}`, { crmSynced: true } as never);
  return {
    id,
    assistantId: record.assistantId,
    name: record.name,
    email: record.email,
    phone: record.phone,
    note: record.note,
    source: record.source,
    conversationId: record.conversationId,
    crmSynced: synced,
    createdAt: record.createdAt,
  };
}

export async function listCapturedLeads(ownerUid: string): Promise<CapturedLead[]> {
  const rows = await ownedQuery("businessCustomers", ownerUid, 300);
  return rows
    .map((r) => ({
      id: str(r.id),
      assistantId: str(r.assistantId),
      name: str(r.name),
      email: str(r.email),
      phone: str(r.phone),
      note: str(r.note),
      source: str(r.source),
      conversationId: str(r.conversationId),
      crmSynced: r.crmSynced === true,
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type Booking = {
  id: string;
  assistantId: string;
  name: string;
  email: string;
  startsAt: string;
  note: string;
  status: "booked" | "cancelled" | "done";
  createdAt: string;
};

export async function createBooking(input: {
  ownerUid: string;
  assistantId: string;
  name: string;
  email: string;
  startsAt: string;
  note?: string;
}): Promise<Booking> {
  const id = newId();
  const record = {
    ownerUid: input.ownerUid,
    assistantId: input.assistantId,
    name: input.name,
    email: input.email,
    startsAt: input.startsAt,
    note: input.note ?? "",
    status: "booked",
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessBookings/${id}`, record as never);
  return { id, ...record, status: "booked" } as Booking;
}

export async function listBookings(ownerUid: string): Promise<Booking[]> {
  const rows = await ownedQuery("businessBookings", ownerUid, 300);
  return rows
    .map((r) => ({
      id: str(r.id),
      assistantId: str(r.assistantId),
      name: str(r.name),
      email: str(r.email),
      startsAt: str(r.startsAt),
      note: str(r.note),
      status: (str(r.status, "booked") as Booking["status"]) ?? "booked",
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export async function setBookingStatus(
  id: string,
  status: Booking["status"],
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessBookings", id, user);
  await adminSetDoc(`businessBookings/${id}`, { status } as never);
}

export type CrmConfig = {
  provider: "hubspot" | "webhook" | "none";
  endpoint: string;
  connected: boolean;
  updatedAt: string;
};

export async function getCrmConfig(ownerUid: string): Promise<CrmConfig> {
  const doc = await adminGetDoc(`businessCrm/${ownerUid}`);
  return {
    provider: (str(doc?.provider, "none") as CrmConfig["provider"]) ?? "none",
    endpoint: str(doc?.endpoint),
    connected: Boolean(doc?.tokenEnc) || Boolean(doc?.endpoint),
    updatedAt: str(doc?.updatedAt),
  };
}

export async function saveCrmConfig(
  ownerUid: string,
  input: { provider: CrmConfig["provider"]; token?: string; endpoint?: string },
): Promise<CrmConfig> {
  const record: Record<string, unknown> = {
    provider: input.provider,
    endpoint: input.endpoint ?? "",
    updatedAt: new Date().toISOString(),
  };
  if (input.token) record.tokenEnc = await encryptText(input.token);
  await adminSetDoc(`businessCrm/${ownerUid}`, record as never);
  return getCrmConfig(ownerUid);
}

/** Pushes a lead into the connected CRM. Returns true when the CRM accepted it. */
export async function syncLeadToCrm(
  ownerUid: string,
  lead: { name: string; email: string; phone?: string; note?: string },
): Promise<boolean> {
  const doc = await adminGetDoc(`businessCrm/${ownerUid}`);
  if (!doc) return false;
  const provider = str(doc.provider, "none");
  const endpoint = str(doc.endpoint);
  const token = doc.tokenEnc ? await decryptText(str(doc.tokenEnc)) : "";
  try {
    if (provider === "hubspot" && token) {
      const [firstname, ...rest] = lead.name.split(" ");
      const res = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          properties: {
            email: lead.email,
            firstname: firstname ?? lead.name,
            lastname: rest.join(" "),
            phone: lead.phone ?? "",
            hs_lead_status: "NEW",
          },
        }),
      });
      return res.ok;
    }
    if (provider === "webhook" && endpoint) {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: "BQ Sqwad AI", ...lead }),
      });
      return res.ok;
    }
  } catch (error) {
    console.error("CRM sync failed", error);
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* Workflow automation                                                         */
/* -------------------------------------------------------------------------- */

export type Workflow = {
  id: string;
  assistantId: string;
  name: string;
  trigger: "keyword" | "conversation_start" | "lead_captured";
  keyword: string;
  action: "webhook" | "capture_lead" | "create_booking" | "notify";
  endpoint: string;
  enabled: boolean;
  runs: number;
  lastRunAt: string;
};

function mapWorkflow(row: Row): Workflow {
  return {
    id: str(row.id),
    assistantId: str(row.assistantId),
    name: str(row.name),
    trigger: (str(row.trigger, "keyword") as Workflow["trigger"]) ?? "keyword",
    keyword: str(row.keyword),
    action: (str(row.action, "webhook") as Workflow["action"]) ?? "webhook",
    endpoint: str(row.endpoint),
    enabled: row.enabled !== false,
    runs: num(row.runs),
    lastRunAt: str(row.lastRunAt),
  };
}

export async function listWorkflows(ownerUid: string): Promise<Workflow[]> {
  const rows = await ownedQuery("businessWorkflows", ownerUid, 100);
  return rows.map(mapWorkflow).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveWorkflow(
  ownerUid: string,
  input: Omit<Workflow, "runs" | "lastRunAt" | "id"> & { id?: string },
): Promise<Workflow> {
  const id = input.id?.trim() || newId();
  const existing = input.id ? await adminGetDoc(`businessWorkflows/${id}`) : null;
  if (existing && str(existing.ownerUid) !== ownerUid) throw new Error("Not your workflow.");
  const record: Record<string, unknown> = {
    ownerUid,
    assistantId: input.assistantId,
    name: input.name,
    trigger: input.trigger,
    keyword: input.keyword,
    action: input.action,
    endpoint: input.endpoint,
    enabled: input.enabled,
    runs: num(existing?.runs),
    lastRunAt: str(existing?.lastRunAt),
    updatedAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessWorkflows/${id}`, record as never);
  return mapWorkflow({ ...record, id });
}

export async function deleteWorkflow(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessWorkflows", id, user);
  await adminDeleteDoc(`businessWorkflows/${id}`);
}

/** Runs matching workflows for a live message. Real HTTP calls, real records. */
export async function runWorkflows(input: {
  ownerUid: string;
  assistantId: string;
  tierId: string | null;
  event: Workflow["trigger"];
  text: string;
  contactName: string;
  contactId: string;
  conversationId: string;
}): Promise<string[]> {
  if (!hasFeature(input.tierId, "workflows")) return [];
  const all = await listWorkflows(input.ownerUid);
  const fired: string[] = [];
  for (const flow of all) {
    if (!flow.enabled || flow.assistantId !== input.assistantId) continue;
    if (flow.trigger !== input.event) continue;
    if (
      flow.trigger === "keyword" &&
      !(flow.keyword && input.text.toLowerCase().includes(flow.keyword.toLowerCase()))
    ) {
      continue;
    }
    try {
      if (flow.action === "webhook" || flow.action === "notify") {
        if (flow.endpoint) {
          await fetch(flow.endpoint, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              workflow: flow.name,
              assistantId: input.assistantId,
              contact: { id: input.contactId, name: input.contactName },
              message: input.text,
              conversationId: input.conversationId,
              at: new Date().toISOString(),
            }),
          });
        }
      }
      if (flow.action === "capture_lead") {
        const email = input.text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? "";
        if (email) {
          await createCapturedLead({
            ownerUid: input.ownerUid,
            assistantId: input.assistantId,
            name: input.contactName,
            email,
            note: input.text.slice(0, 400),
            source: `workflow:${flow.name}`,
            conversationId: input.conversationId,
          });
        }
      }
      if (flow.action === "create_booking") {
        await createBooking({
          ownerUid: input.ownerUid,
          assistantId: input.assistantId,
          name: input.contactName,
          email: input.text.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? "",
          startsAt: new Date(Date.now() + 86_400_000).toISOString(),
          note: input.text.slice(0, 400),
        });
      }
      await adminSetDoc(`businessWorkflows/${flow.id}`, {
        runs: flow.runs + 1,
        lastRunAt: new Date().toISOString(),
      } as never);
      fired.push(flow.name);
    } catch (error) {
      console.error("workflow run failed", flow.id, error);
    }
  }
  return fired;
}

/* -------------------------------------------------------------------------- */
/* Document analysis                                                           */
/* -------------------------------------------------------------------------- */

export type DocumentAnalysis = {
  id: string;
  name: string;
  summary: string;
  createdAt: string;
};

export async function saveDocumentAnalysis(input: {
  ownerUid: string;
  name: string;
  summary: string;
  analysis: string;
}): Promise<DocumentAnalysis> {
  const id = newId();
  const record = {
    ownerUid: input.ownerUid,
    name: input.name,
    summary: input.summary.slice(0, 400),
    analysisEnc: await encryptText(input.analysis),
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessDocuments/${id}`, record as never);
  return { id, name: record.name, summary: record.summary, createdAt: record.createdAt };
}

export async function listDocumentAnalyses(ownerUid: string): Promise<DocumentAnalysis[]> {
  const rows = await ownedQuery("businessDocuments", ownerUid, 100);
  return rows
    .map((r) => ({
      id: str(r.id),
      name: str(r.name),
      summary: str(r.summary),
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readDocumentAnalysis(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<string> {
  const doc = await requireOwned("businessDocuments", id, user);
  const enc = str(doc.analysisEnc);
  return enc ? decryptText(enc) : "";
}

/* -------------------------------------------------------------------------- */
/* Team seats                                                                  */
/* -------------------------------------------------------------------------- */

export type TeamMember = {
  id: string;
  email: string;
  role: "owner" | "manager" | "agent" | "viewer";
  createdAt: string;
};

export async function listTeam(ownerUid: string): Promise<TeamMember[]> {
  const rows = await ownedQuery("businessTeam", ownerUid, 200);
  return rows
    .map((r) => ({
      id: str(r.id),
      email: str(r.email),
      role: (str(r.role, "agent") as TeamMember["role"]) ?? "agent",
      createdAt: str(r.createdAt),
    }))
    .sort((a, b) => a.email.localeCompare(b.email));
}

export async function addTeamMember(
  ownerUid: string,
  input: { email: string; role: TeamMember["role"] },
): Promise<TeamMember> {
  const id = newId();
  const record = {
    ownerUid,
    email: input.email.toLowerCase(),
    role: input.role,
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessTeam/${id}`, record as never);
  return { id, email: record.email, role: input.role, createdAt: record.createdAt };
}

export async function removeTeamMember(
  id: string,
  user: { uid: string; email: string | null; isAdmin?: boolean },
): Promise<void> {
  await requireOwned("businessTeam", id, user);
  await adminDeleteDoc(`businessTeam/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Analytics (real usage, computed from live records)                           */
/* -------------------------------------------------------------------------- */

export type WorkspaceAnalytics = {
  messagesThisPeriod: number;
  conversations: number;
  activeConversations: number;
  resolvedConversations: number;
  resolutionRate: number;
  avgResponseMs: number;
  leads: number;
  bookings: number;
  byChannel: Record<string, number>;
  byDay: Array<{ day: string; messages: number }>;
};

export async function workspaceAnalytics(
  ownerUid: string,
  periodStartIso: string,
): Promise<WorkspaceAnalytics> {
  const [conversations, messages, leads, bookings] = await Promise.all([
    listConversations(ownerUid, 400),
    ownedQuery("businessMessages", ownerUid, 1000),
    listCapturedLeads(ownerUid),
    listBookings(ownerUid),
  ]);
  const start = new Date(periodStartIso).getTime() || 0;
  const inPeriod = messages.filter((m) => new Date(str(m.createdAt)).getTime() >= start);
  const latencies = inPeriod.map((m) => num(m.latencyMs)).filter((v) => v > 0);
  const dayCounts = new Map<string, number>();
  for (const message of inPeriod) {
    const day = str(message.createdAt).slice(0, 10);
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  const byChannel: Record<string, number> = {};
  for (const c of conversations) byChannel[c.channel] = (byChannel[c.channel] ?? 0) + 1;
  const dayAgo = Date.now() - 86_400_000;
  const resolved = conversations.filter((c) => c.resolved).length;

  return {
    messagesThisPeriod: inPeriod.length,
    conversations: conversations.length,
    activeConversations: conversations.filter(
      (c) => !c.resolved && new Date(c.updatedAt).getTime() >= dayAgo,
    ).length,
    resolvedConversations: resolved,
    resolutionRate: conversations.length ? Math.round((resolved / conversations.length) * 100) : 0,
    avgResponseMs: latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0,
    leads: leads.length,
    bookings: bookings.length,
    byChannel,
    byDay: [...dayCounts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
      .map(([day, count]) => ({ day, messages: count })),
  };
}
