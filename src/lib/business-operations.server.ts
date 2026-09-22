/**
 * Business AI operations engine — server only.
 *
 * Adds the working parts of a real business operation on top of the existing
 * workspace engine: a proper inbox (tags, notes, assignment, snooze, per-thread
 * AI pause, AI-drafted replies), a lead pipeline, a workflow run log with retry,
 * a product catalogue with orders, outbound message templates, opt-in-only
 * broadcasts, and a content calendar.
 *
 * Every read is scoped by `ownerUid` at the query level and re-filtered before
 * returning, exactly like `business-workspace.server.ts`. Nothing here invents
 * data: a broadcast only reaches contacts who actually opted in, a publish only
 * happens on a channel the project can really deliver to, and an order total is
 * computed from stored product prices.
 *
 * Firestore collections
 *  - businessConversationMeta/{conversationId}
 *  - businessWorkflowRuns/{id}
 *  - businessProducts/{id}
 *  - businessOrders/{id}
 *  - businessTemplates/{id}
 *  - businessBroadcasts/{id}
 *  - businessContent/{id}
 */
import { generateText } from "ai";
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";
import { resolveChatModel, resolveFallbackChatModel } from "@/lib/ai-gateway.server";
import type { ChannelKind } from "@/lib/business-catalog";
import {
  getAssistantById,
  knowledgeContext,
  listMessages,
  type BusinessMessage,
} from "@/lib/business-workspace.server";

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((item) => String(item)).filter(Boolean) : [];
const nowIso = () => new Date().toISOString();

async function ownedRows(collectionId: string, ownerUid: string, limit = 300, extra?: Row) {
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
  return rows.filter((r) => str(r.ownerUid) === ownerUid);
}

/** Loads a record and refuses it unless the caller owns it. */
async function owned(collection: string, id: string, ownerUid: string, isAdmin = false) {
  const doc = await adminGetDoc(`${collection}/${id}`);
  if (!doc) throw new Error("That record no longer exists.");
  if (str(doc.ownerUid) !== ownerUid && !isAdmin) throw new Error("That record is not yours.");
  return doc;
}

/* -------------------------------------------------------------------------- */
/* Inbox: tags, notes, assignment, snooze, per-thread AI pause                 */
/* -------------------------------------------------------------------------- */

export type ConversationMeta = {
  conversationId: string;
  tags: string[];
  note: string;
  assigneeEmail: string;
  snoozedUntil: string;
  aiPaused: boolean;
  updatedAt: string;
};

function mapMeta(row: Row, conversationId: string): ConversationMeta {
  return {
    conversationId,
    tags: list(row.tags),
    note: str(row.note),
    assigneeEmail: str(row.assigneeEmail),
    snoozedUntil: str(row.snoozedUntil),
    aiPaused: row.aiPaused === true,
    updatedAt: str(row.updatedAt),
  };
}

export async function listConversationMeta(ownerUid: string): Promise<ConversationMeta[]> {
  const rows = await ownedRows("businessConversationMeta", ownerUid, 400);
  return rows.map((row) => mapMeta(row, str(row.conversationId) || str(row.id)));
}

export async function getConversationMeta(
  ownerUid: string,
  conversationId: string,
): Promise<ConversationMeta> {
  const row = await adminGetDoc(`businessConversationMeta/${conversationId}`);
  if (!row || str(row.ownerUid) !== ownerUid) {
    return {
      conversationId,
      tags: [],
      note: "",
      assigneeEmail: "",
      snoozedUntil: "",
      aiPaused: false,
      updatedAt: "",
    };
  }
  return mapMeta(row, conversationId);
}

/**
 * Patches one thread's working state. The thread itself must belong to the
 * caller — the metadata document is keyed by the conversation id, so it is
 * verified against `businessConversations` rather than trusted.
 */
export async function saveConversationMeta(
  ownerUid: string,
  conversationId: string,
  patch: Partial<Omit<ConversationMeta, "conversationId" | "updatedAt">>,
  isAdmin = false,
): Promise<ConversationMeta> {
  await owned("businessConversations", conversationId, ownerUid, isAdmin);
  const current = await getConversationMeta(ownerUid, conversationId);
  const next: ConversationMeta = {
    ...current,
    ...patch,
    tags: (patch.tags ?? current.tags).map((t) => t.trim()).filter(Boolean).slice(0, 12),
    conversationId,
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessConversationMeta/${conversationId}`, {
    ownerUid,
    conversationId,
    tags: next.tags,
    note: next.note.slice(0, 4000),
    assigneeEmail: next.assigneeEmail.slice(0, 200),
    snoozedUntil: next.snoozedUntil,
    aiPaused: next.aiPaused,
    updatedAt: next.updatedAt,
  } as never);
  return next;
}

/** True when the assistant must stay silent on this thread (owner paused it). */
export async function aiPausedFor(ownerUid: string, conversationId: string): Promise<boolean> {
  const meta = await getConversationMeta(ownerUid, conversationId);
  if (meta.aiPaused) return true;
  if (meta.snoozedUntil && Date.parse(meta.snoozedUntil) > Date.now()) return true;
  return false;
}

/**
 * Drafts a reply for a human to review. It never sends anything and never
 * touches the conversation — the owner edits and sends it through the existing
 * reply path, which is what actually delivers to the channel.
 */
export async function draftSuggestedReply(input: {
  ownerUid: string;
  conversationId: string;
  assistantId: string;
  isAdmin?: boolean;
}): Promise<{ draft: string; model: string }> {
  await owned("businessConversations", input.conversationId, input.ownerUid, input.isAdmin ?? false);
  const assistant = await getAssistantById(input.assistantId);
  if (!assistant || assistant.ownerUid !== input.ownerUid) {
    throw new Error("That assistant is not available on this account.");
  }

  const messages: BusinessMessage[] = await listMessages(input.ownerUid, input.conversationId);
  if (messages.length === 0) {
    throw new Error("There is nothing to reply to on this conversation yet.");
  }
  const context = await knowledgeContext(input.ownerUid, input.assistantId);

  const system = [
    `You are drafting a reply on behalf of a human agent for ${assistant.name}.`,
    assistant.persona ? `Voice and behaviour: ${assistant.persona}` : "",
    assistant.language ? `Reply in ${assistant.language}.` : "",
    `Write only the message body — no greeting block, no signature, no explanations to the agent.`,
    `Use only the business knowledge below. If the answer is not covered, write a short reply that promises a follow-up instead of inventing a price, policy, stock level or date.`,
    context ? `BUSINESS KNOWLEDGE:\n${context.slice(0, 12000)}` : "BUSINESS KNOWLEDGE: (none stored yet)",
  ]
    .filter(Boolean)
    .join("\n\n");

  const transcript = messages.slice(-14).map((message) => ({
    role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: message.text,
  }));

  const primary = resolveChatModel({});
  if (!primary) {
    throw new Error(
      "The reply drafting runtime is unavailable right now, so no draft was produced.",
    );
  }
  let used = primary;
  let result;
  try {
    result = await generateText({ model: primary.model, system, messages: transcript });
  } catch (primaryError) {
    const fallback = resolveFallbackChatModel(primary.provider, {});
    if (!fallback) throw primaryError;
    used = fallback;
    result = await generateText({ model: fallback.model, system, messages: transcript });
  }

  return { draft: result.text.trim(), model: used.modelId };
}

/* -------------------------------------------------------------------------- */
/* Lead pipeline                                                               */
/* -------------------------------------------------------------------------- */

export const LEAD_STAGES = ["new", "warm", "hot", "won", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export type LeadPipeline = {
  leadId: string;
  stage: LeadStage;
  score: number;
  nextFollowUpAt: string;
  ownerNote: string;
  updatedAt: string;
};

function mapPipeline(row: Row, leadId: string): LeadPipeline {
  const stage = str(row.stage, "new") as LeadStage;
  return {
    leadId,
    stage: LEAD_STAGES.includes(stage) ? stage : "new",
    score: Math.max(0, Math.min(100, num(row.score))),
    nextFollowUpAt: str(row.nextFollowUpAt),
    ownerNote: str(row.ownerNote),
    updatedAt: str(row.updatedAt),
  };
}

/** Pipeline state lives on the lead record itself so nothing can drift apart. */
export async function saveLeadPipeline(
  ownerUid: string,
  leadId: string,
  patch: Partial<Omit<LeadPipeline, "leadId" | "updatedAt">>,
  isAdmin = false,
): Promise<LeadPipeline> {
  const row = await owned("businessCustomers", leadId, ownerUid, isAdmin);
  const current = mapPipeline(row, leadId);
  const stage = patch.stage && LEAD_STAGES.includes(patch.stage) ? patch.stage : current.stage;
  const next: LeadPipeline = {
    leadId,
    stage,
    score:
      patch.score === undefined ? current.score : Math.max(0, Math.min(100, Math.round(patch.score))),
    nextFollowUpAt: patch.nextFollowUpAt ?? current.nextFollowUpAt,
    ownerNote: (patch.ownerNote ?? current.ownerNote).slice(0, 2000),
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessCustomers/${leadId}`, {
    stage: next.stage,
    score: next.score,
    nextFollowUpAt: next.nextFollowUpAt,
    ownerNote: next.ownerNote,
    pipelineUpdatedAt: next.updatedAt,
  } as never);
  return next;
}

export async function listLeadPipelines(ownerUid: string): Promise<LeadPipeline[]> {
  const rows = await ownedRows("businessCustomers", ownerUid, 400);
  return rows.map((row) => mapPipeline(row, str(row.id)));
}

/* -------------------------------------------------------------------------- */
/* Workflow run log + retry                                                    */
/* -------------------------------------------------------------------------- */

export type WorkflowRun = {
  id: string;
  workflowId: string;
  workflowName: string;
  status: "ok" | "failed";
  detail: string;
  conversationId: string;
  contactName: string;
  message: string;
  createdAt: string;
};

function mapRun(row: Row): WorkflowRun {
  return {
    id: str(row.id),
    workflowId: str(row.workflowId),
    workflowName: str(row.workflowName),
    status: str(row.status, "ok") === "failed" ? "failed" : "ok",
    detail: str(row.detail),
    conversationId: str(row.conversationId),
    contactName: str(row.contactName),
    message: str(row.message),
    createdAt: str(row.createdAt),
  };
}

/** Called by the live workflow engine for every attempt, success or failure. */
export async function recordWorkflowRun(input: {
  ownerUid: string;
  workflowId: string;
  workflowName: string;
  status: "ok" | "failed";
  detail?: string;
  conversationId?: string;
  contactName?: string;
  message?: string;
}): Promise<void> {
  const id = newId();
  await adminSetDoc(`businessWorkflowRuns/${id}`, {
    ownerUid: input.ownerUid,
    workflowId: input.workflowId,
    workflowName: input.workflowName,
    status: input.status,
    detail: (input.detail ?? "").slice(0, 1000),
    conversationId: input.conversationId ?? "",
    contactName: input.contactName ?? "",
    message: (input.message ?? "").slice(0, 400),
    createdAt: nowIso(),
  } as never);
}

export async function listWorkflowRuns(
  ownerUid: string,
  workflowId?: string,
): Promise<WorkflowRun[]> {
  const rows = await ownedRows(
    "businessWorkflowRuns",
    ownerUid,
    200,
    workflowId ? { workflowId } : undefined,
  );
  return rows.map(mapRun).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Replays one failed run's original message through the workflow engine. The
 * engine performs the real HTTP call again and writes a fresh run record, so a
 * retry is never marked successful on its own.
 */
export async function retryWorkflowRun(
  ownerUid: string,
  runId: string,
  tierId: string | null,
  isAdmin = false,
): Promise<{ fired: string[] }> {
  const row = await owned("businessWorkflowRuns", runId, ownerUid, isAdmin);
  const run = mapRun(row);
  const flowRow = await adminGetDoc(`businessWorkflows/${run.workflowId}`);
  if (!flowRow || str(flowRow.ownerUid) !== ownerUid) {
    throw new Error("That automation no longer exists, so the run cannot be retried.");
  }
  const { runWorkflows } = await import("@/lib/business-workspace.server");
  const fired = await runWorkflows({
    ownerUid,
    assistantId: str(flowRow.assistantId),
    tierId,
    event: str(flowRow.trigger, "keyword") as "keyword" | "conversation_start" | "lead_captured",
    text: run.message,
    contactName: run.contactName || "Customer",
    contactId: "",
    conversationId: run.conversationId,
  });
  return { fired };
}

/* -------------------------------------------------------------------------- */
/* Product catalogue and orders                                                */
/* -------------------------------------------------------------------------- */

export type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  stock: number;
  sku: string;
  imageUrl: string;
  channels: string[];
  active: boolean;
  updatedAt: string;
};

function mapProduct(row: Row): Product {
  return {
    id: str(row.id),
    name: str(row.name),
    description: str(row.description),
    price: num(row.price),
    currency: str(row.currency, "NGN"),
    stock: Math.trunc(num(row.stock)),
    sku: str(row.sku),
    imageUrl: str(row.imageUrl),
    channels: list(row.channels),
    active: row.active !== false,
    updatedAt: str(row.updatedAt),
  };
}

export async function listProducts(ownerUid: string): Promise<Product[]> {
  const rows = await ownedRows("businessProducts", ownerUid, 400);
  return rows.map(mapProduct).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveProduct(
  ownerUid: string,
  input: Omit<Product, "id" | "updatedAt"> & { id?: string },
  isAdmin = false,
): Promise<Product> {
  const id = input.id?.trim() || newId();
  if (input.id) await owned("businessProducts", id, ownerUid, isAdmin);
  const record = {
    ownerUid,
    name: input.name.slice(0, 200),
    description: input.description.slice(0, 4000),
    price: Math.max(0, num(input.price)),
    currency: input.currency.slice(0, 8).toUpperCase() || "NGN",
    stock: Math.max(0, Math.trunc(num(input.stock))),
    sku: input.sku.slice(0, 64),
    imageUrl: input.imageUrl.slice(0, 2000),
    channels: input.channels.slice(0, 8),
    active: input.active,
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessProducts/${id}`, record as never);
  return mapProduct({ ...record, id });
}

export async function deleteProduct(ownerUid: string, id: string, isAdmin = false): Promise<void> {
  await owned("businessProducts", id, ownerUid, isAdmin);
  await adminDeleteDoc(`businessProducts/${id}`);
}

export const ORDER_STATUSES = ["new", "paid", "shipped", "done", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderItem = { productId: string; name: string; quantity: number; price: number };

export type Order = {
  id: string;
  reference: string;
  customerName: string;
  customerContact: string;
  channel: string;
  conversationId: string;
  items: OrderItem[];
  total: number;
  currency: string;
  status: OrderStatus;
  note: string;
  paymentLink: string;
  createdAt: string;
  updatedAt: string;
};

function mapOrder(row: Row): Order {
  const items = Array.isArray(row.items)
    ? (row.items as Row[]).map((item) => ({
        productId: str(item.productId),
        name: str(item.name),
        quantity: Math.max(1, Math.trunc(num(item.quantity, 1))),
        price: num(item.price),
      }))
    : [];
  const status = str(row.status, "new") as OrderStatus;
  return {
    id: str(row.id),
    reference: str(row.reference),
    customerName: str(row.customerName),
    customerContact: str(row.customerContact),
    channel: str(row.channel, "widget"),
    conversationId: str(row.conversationId),
    items,
    total: num(row.total),
    currency: str(row.currency, "NGN"),
    status: ORDER_STATUSES.includes(status) ? status : "new",
    note: str(row.note),
    paymentLink: str(row.paymentLink),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function listOrders(ownerUid: string): Promise<Order[]> {
  const rows = await ownedRows("businessOrders", ownerUid, 400);
  return rows.map(mapOrder).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Creates an order. Line prices come from the owner's stored products, never
 * from the caller, so a total can't be spoofed and can't drift from the
 * catalogue. Stock is reduced for the quantities actually ordered.
 */
export async function createOrder(
  ownerUid: string,
  input: {
    customerName: string;
    customerContact?: string;
    channel?: string;
    conversationId?: string;
    note?: string;
    paymentLink?: string;
    lines: Array<{ productId: string; quantity: number }>;
  },
): Promise<Order> {
  if (input.lines.length === 0) throw new Error("Add at least one product to the order.");
  const products = await listProducts(ownerUid);
  const items: OrderItem[] = [];
  let total = 0;
  let currency = "NGN";

  for (const line of input.lines) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) throw new Error("One of those products is no longer in your catalogue.");
    const quantity = Math.max(1, Math.trunc(line.quantity));
    if (product.stock > 0 && quantity > product.stock) {
      throw new Error(`Only ${product.stock} of ${product.name} left in stock.`);
    }
    items.push({ productId: product.id, name: product.name, quantity, price: product.price });
    total += product.price * quantity;
    currency = product.currency;
  }

  const id = newId();
  const record = {
    ownerUid,
    reference: `BQ-${Date.now().toString(36).toUpperCase()}`,
    customerName: input.customerName.slice(0, 200),
    customerContact: (input.customerContact ?? "").slice(0, 200),
    channel: input.channel ?? "widget",
    conversationId: input.conversationId ?? "",
    items,
    total,
    currency,
    status: "new" as OrderStatus,
    note: (input.note ?? "").slice(0, 2000),
    paymentLink: (input.paymentLink ?? "").slice(0, 2000),
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessOrders/${id}`, record as never);

  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (product && product.stock > 0) {
      await adminSetDoc(`businessProducts/${product.id}`, {
        stock: Math.max(0, product.stock - item.quantity),
      } as never);
    }
  }
  return mapOrder({ ...record, id });
}

export async function setOrderStatus(
  ownerUid: string,
  id: string,
  status: OrderStatus,
  isAdmin = false,
): Promise<void> {
  await owned("businessOrders", id, ownerUid, isAdmin);
  if (!ORDER_STATUSES.includes(status)) throw new Error("That order status is not valid.");
  await adminSetDoc(`businessOrders/${id}`, { status, updatedAt: nowIso() } as never);
}

/* -------------------------------------------------------------------------- */
/* Outbound templates                                                          */
/* -------------------------------------------------------------------------- */

export type MessageTemplate = {
  id: string;
  name: string;
  channel: ChannelKind;
  language: string;
  body: string;
  /**
   * Approval state on the provider's side. WhatsApp requires a template to be
   * approved by Meta before it can be sent outside the customer-service window;
   * this is recorded honestly and never assumed to be approved.
   */
  approval: "draft" | "submitted" | "approved" | "rejected";
  approvalNote: string;
  updatedAt: string;
};

function mapTemplate(row: Row): MessageTemplate {
  const approval = str(row.approval, "draft") as MessageTemplate["approval"];
  return {
    id: str(row.id),
    name: str(row.name),
    channel: (str(row.channel, "whatsapp") as ChannelKind) ?? "whatsapp",
    language: str(row.language, "en"),
    body: str(row.body),
    approval: ["draft", "submitted", "approved", "rejected"].includes(approval) ? approval : "draft",
    approvalNote: str(row.approvalNote),
    updatedAt: str(row.updatedAt),
  };
}

export async function listTemplates(ownerUid: string): Promise<MessageTemplate[]> {
  const rows = await ownedRows("businessTemplates", ownerUid, 200);
  return rows.map(mapTemplate).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveTemplate(
  ownerUid: string,
  input: Omit<MessageTemplate, "id" | "updatedAt"> & { id?: string },
  isAdmin = false,
): Promise<MessageTemplate> {
  const id = input.id?.trim() || newId();
  if (input.id) await owned("businessTemplates", id, ownerUid, isAdmin);
  const record = {
    ownerUid,
    name: input.name.slice(0, 120).replace(/\s+/g, "_").toLowerCase(),
    channel: input.channel,
    language: input.language.slice(0, 12),
    body: input.body.slice(0, 2000),
    approval: input.approval,
    approvalNote: input.approvalNote.slice(0, 500),
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessTemplates/${id}`, record as never);
  return mapTemplate({ ...record, id });
}

export async function deleteTemplate(ownerUid: string, id: string, isAdmin = false): Promise<void> {
  await owned("businessTemplates", id, ownerUid, isAdmin);
  await adminDeleteDoc(`businessTemplates/${id}`);
}

/* -------------------------------------------------------------------------- */
/* Broadcasts — opted-in contacts only                                         */
/* -------------------------------------------------------------------------- */

export type Broadcast = {
  id: string;
  name: string;
  channel: ChannelKind;
  templateId: string;
  assistantId: string;
  audience: "opted_in";
  status: "draft" | "sending" | "sent" | "failed";
  sent: number;
  failed: number;
  skipped: number;
  detail: string;
  createdAt: string;
  sentAt: string;
};

function mapBroadcast(row: Row): Broadcast {
  const status = str(row.status, "draft") as Broadcast["status"];
  return {
    id: str(row.id),
    name: str(row.name),
    channel: (str(row.channel, "whatsapp") as ChannelKind) ?? "whatsapp",
    templateId: str(row.templateId),
    assistantId: str(row.assistantId),
    audience: "opted_in",
    status: ["draft", "sending", "sent", "failed"].includes(status) ? status : "draft",
    sent: num(row.sent),
    failed: num(row.failed),
    skipped: num(row.skipped),
    detail: str(row.detail),
    createdAt: str(row.createdAt),
    sentAt: str(row.sentAt),
  };
}

export async function listBroadcasts(ownerUid: string): Promise<Broadcast[]> {
  const rows = await ownedRows("businessBroadcasts", ownerUid, 100);
  return rows.map(mapBroadcast).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Contacts who consented to outbound messages on this channel. */
export async function optedInAudience(
  ownerUid: string,
  channel: ChannelKind,
): Promise<Array<{ contactId: string; name: string }>> {
  const profiles = await ownedRows("businessProfiles", ownerUid, 500);
  const allowed = profiles.filter((p) => p.outreachConsent === true);
  const conversations = await ownedRows("businessConversations", ownerUid, 500, { channel });
  const seen = new Set<string>();
  const audience: Array<{ contactId: string; name: string }> = [];
  for (const conversation of conversations) {
    const contactId = str(conversation.contactId);
    if (!contactId || seen.has(contactId)) continue;
    const profileId = str(conversation.profileId);
    const consented = allowed.some((p) => str(p.id) === profileId);
    if (!consented) continue;
    seen.add(contactId);
    audience.push({ contactId, name: str(conversation.contactName, "Customer") });
  }
  return audience;
}

/**
 * Sends a broadcast. Three hard rules, all enforced here rather than in the UI:
 * only opted-in contacts receive it, an unsubscribe line is always appended, and
 * a WhatsApp send is refused unless the template is actually approved.
 */
export async function sendBroadcast(
  ownerUid: string,
  input: { name: string; channel: ChannelKind; templateId: string; assistantId: string },
): Promise<Broadcast> {
  const templates = await listTemplates(ownerUid);
  const template = templates.find((t) => t.id === input.templateId);
  if (!template) throw new Error("Choose a message template first.");
  if (input.channel === "whatsapp" && template.approval !== "approved") {
    throw new Error(
      "WhatsApp only delivers broadcasts from a template Meta has approved. Submit this template for approval first.",
    );
  }

  const audience = await optedInAudience(ownerUid, input.channel);
  const id = newId();
  const base = {
    ownerUid,
    name: input.name.slice(0, 160),
    channel: input.channel,
    templateId: input.templateId,
    assistantId: input.assistantId,
    audience: "opted_in",
    createdAt: nowIso(),
  };
  if (audience.length === 0) {
    const record = {
      ...base,
      status: "failed" as const,
      sent: 0,
      failed: 0,
      skipped: 0,
      detail: "Nobody on this channel has opted in to receive messages yet.",
      sentAt: nowIso(),
    };
    await adminSetDoc(`businessBroadcasts/${id}`, record as never);
    return mapBroadcast({ ...record, id });
  }

  await adminSetDoc(`businessBroadcasts/${id}`, {
    ...base,
    status: "sending",
    sent: 0,
    failed: 0,
    skipped: 0,
    detail: "",
    sentAt: "",
  } as never);

  const { deliverOutbound } = await import("@/lib/business-outbound.server");
  const body = `${template.body}\n\nReply STOP to stop receiving these messages.`;
  let sent = 0;
  let failed = 0;

  for (const contact of audience) {
    const ok = await deliverOutbound({
      ownerUid,
      assistantId: input.assistantId,
      channel: input.channel,
      contactId: contact.contactId,
      text: body,
    }).catch(() => false);
    if (ok) sent += 1;
    else failed += 1;
  }

  const record = {
    ...base,
    status: (failed === 0 ? "sent" : sent === 0 ? "failed" : "sent") as Broadcast["status"],
    sent,
    failed,
    skipped: 0,
    detail:
      failed === 0
        ? `Delivered to ${sent} opted-in contacts.`
        : `Delivered to ${sent}; ${failed} could not be delivered by the channel.`,
    sentAt: nowIso(),
  };
  await adminSetDoc(`businessBroadcasts/${id}`, record as never);
  return mapBroadcast({ ...record, id });
}

/* -------------------------------------------------------------------------- */
/* Content calendar                                                            */
/* -------------------------------------------------------------------------- */

export type ContentPost = {
  id: string;
  idea: string;
  caption: string;
  hashtags: string[];
  imageUrl: string;
  channels: string[];
  scheduledFor: string;
  status: "draft" | "awaiting_approval" | "approved" | "published" | "failed";
  detail: string;
  updatedAt: string;
};

function mapContent(row: Row): ContentPost {
  const status = str(row.status, "draft") as ContentPost["status"];
  return {
    id: str(row.id),
    idea: str(row.idea),
    caption: str(row.caption),
    hashtags: list(row.hashtags),
    imageUrl: str(row.imageUrl),
    channels: list(row.channels),
    scheduledFor: str(row.scheduledFor),
    status: ["draft", "awaiting_approval", "approved", "published", "failed"].includes(status)
      ? status
      : "draft",
    detail: str(row.detail),
    updatedAt: str(row.updatedAt),
  };
}

export async function listContent(ownerUid: string): Promise<ContentPost[]> {
  const rows = await ownedRows("businessContent", ownerUid, 200);
  return rows.map(mapContent).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Writes a caption from the business's own knowledge. Nothing is published. */
export async function draftContent(input: {
  ownerUid: string;
  assistantId: string;
  idea: string;
  channels: string[];
}): Promise<{ caption: string; hashtags: string[]; model: string }> {
  const assistant = await getAssistantById(input.assistantId);
  if (!assistant || assistant.ownerUid !== input.ownerUid) {
    throw new Error("That assistant is not available on this account.");
  }
  const context = await knowledgeContext(input.ownerUid, input.assistantId);
  const system = [
    `You write social posts for ${assistant.name}.`,
    assistant.persona ? `Brand voice: ${assistant.persona}` : "",
    `Target channels: ${input.channels.join(", ") || "general"}.`,
    `Return the caption first, then a final line starting with "Hashtags:" listing up to 8 hashtags.`,
    `Never invent a price, discount, date, stock level or claim that is not in the business knowledge.`,
    context ? `BUSINESS KNOWLEDGE:\n${context.slice(0, 10000)}` : "BUSINESS KNOWLEDGE: (none stored yet)",
  ]
    .filter(Boolean)
    .join("\n\n");

  const primary = resolveChatModel({});
  if (!primary) throw new Error("The content drafting runtime is unavailable right now.");
  let used = primary;
  let result;
  try {
    result = await generateText({
      model: primary.model,
      system,
      messages: [{ role: "user", content: input.idea }],
    });
  } catch (primaryError) {
    const fallback = resolveFallbackChatModel(primary.provider, {});
    if (!fallback) throw primaryError;
    used = fallback;
    result = await generateText({
      model: fallback.model,
      system,
      messages: [{ role: "user", content: input.idea }],
    });
  }

  const text = result.text.trim();
  const match = text.match(/hashtags:\s*(.+)$/i);
  const hashtags = match
    ? match[1]
        .split(/[\s,]+/)
        .map((tag) => tag.trim())
        .filter((tag) => tag.startsWith("#"))
        .slice(0, 8)
    : [];
  const caption = match ? text.slice(0, match.index).trim() : text;
  return { caption, hashtags, model: used.modelId };
}

export async function saveContent(
  ownerUid: string,
  input: Omit<ContentPost, "id" | "updatedAt" | "detail"> & { id?: string; detail?: string },
  isAdmin = false,
): Promise<ContentPost> {
  const id = input.id?.trim() || newId();
  if (input.id) await owned("businessContent", id, ownerUid, isAdmin);
  const record = {
    ownerUid,
    idea: input.idea.slice(0, 400),
    caption: input.caption.slice(0, 4000),
    hashtags: input.hashtags.slice(0, 12),
    imageUrl: input.imageUrl.slice(0, 2000),
    channels: input.channels.slice(0, 8),
    scheduledFor: input.scheduledFor,
    status: input.status,
    detail: (input.detail ?? "").slice(0, 500),
    updatedAt: nowIso(),
  };
  await adminSetDoc(`businessContent/${id}`, record as never);
  return mapContent({ ...record, id });
}

export async function deleteContent(ownerUid: string, id: string, isAdmin = false): Promise<void> {
  await owned("businessContent", id, ownerUid, isAdmin);
  await adminDeleteDoc(`businessContent/${id}`);
}

/**
 * Channels this project can genuinely publish a post to. Publishing needs a
 * provider integration that supports content publishing — we have message
 * delivery, not post publishing — so this reports honestly instead of pretending
 * a scheduled post will appear on a timeline.
 */
export function publishableChannels(): string[] {
  return [];
}
