/**
 * BQ Business Center engine — server only.
 *
 * Adds the business operating-system layer on top of the existing Business AI
 * workspace: multiple business workspaces, an organised Knowledge Vault, an
 * FAQ knowledge base, a retrieval context engine, the AI business plan
 * builder, business intelligence (health score) and the specialised AI agents.
 *
 * Every read/write is scoped by `ownerUid` at the query level and every entry
 * point in `business-center.functions.ts` re-verifies the Firebase ID token
 * plus the subscriber's tier before calling into here.
 *
 * Firestore collections
 *  - bizWorkspaces/{id}
 *  - bizVault/{id}         organised knowledge entries (content encrypted)
 *  - bizFaqs/{id}
 *  - bizPlans/{id}         generated business plans (sections encrypted)
 *  - bizReports/{id}       intelligence reports / agent runs
 */
import { generateText } from "ai";
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { decryptText, encryptText, logAudit } from "@/lib/business.server";
import { newId } from "@/lib/credits.server";
import { resolveChatModel } from "@/lib/ai-gateway.server";

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const now = () => new Date().toISOString();

async function ownedRows(collectionId: string, ownerUid: string, limit = 400): Promise<Row[]> {
  const rows = await adminQuery({
    from: [{ collectionId }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: ownerUid },
      },
    },
    limit,
  } as never);
  return rows.filter((r) => str(r.ownerUid) === ownerUid);
}

async function requireOwned(collection: string, id: string, ownerUid: string): Promise<Row> {
  const doc = await adminGetDoc(`${collection}/${id}`);
  if (!doc) throw new Error("That record no longer exists.");
  if (str(doc.ownerUid) !== ownerUid) throw new Error("You do not have access to that record.");
  return { ...doc, id };
}

/* -------------------------------------------------------------------------- */
/* Business workspaces                                                         */
/* -------------------------------------------------------------------------- */

export type BizWorkspace = {
  id: string;
  ownerUid: string;
  name: string;
  industry: string;
  description: string;
  goals: string;
  brandVoice: string;
  instructions: string;
  website: string;
  location: string;
  hours: string;
  contact: string;
  createdAt: string;
  updatedAt: string;
};

function mapWorkspace(row: Row): BizWorkspace {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    name: str(row.name, "My business"),
    industry: str(row.industry),
    description: str(row.description),
    goals: str(row.goals),
    brandVoice: str(row.brandVoice),
    instructions: str(row.instructions),
    website: str(row.website),
    location: str(row.location),
    hours: str(row.hours),
    contact: str(row.contact),
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function listWorkspaces(ownerUid: string): Promise<BizWorkspace[]> {
  const rows = await ownedRows("bizWorkspaces", ownerUid, 60);
  return rows.map(mapWorkspace).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveWorkspace(
  ownerUid: string,
  input: Partial<BizWorkspace> & { id?: string },
  limit: number,
): Promise<BizWorkspace> {
  const existing = input.id ? await requireOwned("bizWorkspaces", input.id, ownerUid) : null;
  if (!existing) {
    const count = (await listWorkspaces(ownerUid)).length;
    if (count >= limit) {
      throw new Error(
        `Your plan includes ${limit} business workspace${limit === 1 ? "" : "s"}. Upgrade to add more.`,
      );
    }
  }
  const id = input.id ?? newId();
  const record = {
    ownerUid,
    name: (input.name ?? str(existing?.name, "My business")).slice(0, 120),
    industry: (input.industry ?? str(existing?.industry)).slice(0, 80),
    description: (input.description ?? str(existing?.description)).slice(0, 6000),
    goals: (input.goals ?? str(existing?.goals)).slice(0, 4000),
    brandVoice: (input.brandVoice ?? str(existing?.brandVoice)).slice(0, 2000),
    instructions: (input.instructions ?? str(existing?.instructions)).slice(0, 4000),
    website: (input.website ?? str(existing?.website)).slice(0, 300),
    location: (input.location ?? str(existing?.location)).slice(0, 300),
    hours: (input.hours ?? str(existing?.hours)).slice(0, 300),
    contact: (input.contact ?? str(existing?.contact)).slice(0, 300),
    createdAt: str(existing?.createdAt, now()),
    updatedAt: now(),
  };
  await adminSetDoc(`bizWorkspaces/${id}`, record as never);
  return mapWorkspace({ ...record, id });
}

export async function deleteWorkspace(ownerUid: string, id: string): Promise<void> {
  await requireOwned("bizWorkspaces", id, ownerUid);
  await adminDeleteDoc(`bizWorkspaces/${id}`);
}

/** Ensures the account always has at least one workspace to work in. */
export async function ensureWorkspace(ownerUid: string, name: string): Promise<BizWorkspace[]> {
  const list = await listWorkspaces(ownerUid);
  if (list.length > 0) return list;
  const created = await saveWorkspace(ownerUid, { name }, 999);
  return [created];
}

/* -------------------------------------------------------------------------- */
/* Knowledge Vault — organised, per-entry metadata                             */
/* -------------------------------------------------------------------------- */

export const VAULT_CATEGORIES = [
  "Business overview",
  "Products & services",
  "Pricing",
  "Customers",
  "Customer support",
  "Policies",
  "Operations",
  "Marketing",
  "Sales",
  "Competitors",
  "Staff",
  "Documents",
  "AI instructions",
] as const;

export type VaultEntry = {
  id: string;
  ownerUid: string;
  workspaceId: string;
  title: string;
  category: string;
  description: string;
  content: string;
  tags: string[];
  source: string;
  archived: boolean;
  visibility: "private" | "assistant" | "team";
  createdAt: string;
  updatedAt: string;
};

function mapVault(row: Row, content: string): VaultEntry {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    workspaceId: str(row.workspaceId),
    title: str(row.title, "Untitled"),
    category: str(row.category, "Business overview"),
    description: str(row.description),
    content,
    tags: arr(row.tags),
    source: str(row.source, "manual"),
    archived: row.archived === true,
    visibility: (str(row.visibility, "assistant") as VaultEntry["visibility"]) ?? "assistant",
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function listVault(ownerUid: string, workspaceId?: string): Promise<VaultEntry[]> {
  const rows = await ownedRows("bizVault", ownerUid, 500);
  const filtered = workspaceId ? rows.filter((r) => str(r.workspaceId) === workspaceId) : rows;
  const out: VaultEntry[] = [];
  for (const row of filtered) {
    let content = "";
    try {
      content = await decryptText(str(row.content));
    } catch {
      content = "";
    }
    out.push(mapVault(row, content));
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveVaultEntry(
  ownerUid: string,
  input: Partial<VaultEntry> & { id?: string; workspaceId: string },
  limit: number,
): Promise<VaultEntry> {
  const existing = input.id ? await requireOwned("bizVault", input.id, ownerUid) : null;
  if (!existing) {
    const count = (await ownedRows("bizVault", ownerUid, 1000)).length;
    if (count >= limit) {
      throw new Error(`Your plan includes ${limit} Knowledge Vault entries. Upgrade to add more.`);
    }
  }
  const id = input.id ?? newId();
  const content = input.content ?? "";
  const record = {
    ownerUid,
    workspaceId: input.workspaceId,
    title: (input.title ?? str(existing?.title, "Untitled")).slice(0, 160),
    category: (input.category ?? str(existing?.category, "Business overview")).slice(0, 80),
    description: (input.description ?? str(existing?.description)).slice(0, 500),
    content:
      input.content === undefined
        ? str(existing?.content)
        : await encryptText(content.slice(0, 40_000)),
    tags: (input.tags ?? arr(existing?.tags)).slice(0, 15).map((t) => t.slice(0, 40)),
    source: (input.source ?? str(existing?.source, "manual")).slice(0, 120),
    archived: input.archived ?? existing?.archived === true,
    visibility: input.visibility ?? str(existing?.visibility, "assistant"),
    createdAt: str(existing?.createdAt, now()),
    updatedAt: now(),
  };
  await adminSetDoc(`bizVault/${id}`, record as never);
  return mapVault({ ...record, id }, content || (await safeDecrypt(str(existing?.content))));
}

async function safeDecrypt(value: string): Promise<string> {
  if (!value) return "";
  try {
    return await decryptText(value);
  } catch {
    return "";
  }
}

export async function deleteVaultEntry(ownerUid: string, id: string): Promise<void> {
  await requireOwned("bizVault", id, ownerUid);
  await adminDeleteDoc(`bizVault/${id}`);
}

export async function duplicateVaultEntry(ownerUid: string, id: string): Promise<VaultEntry> {
  const row = await requireOwned("bizVault", id, ownerUid);
  const content = await safeDecrypt(str(row.content));
  return saveVaultEntry(
    ownerUid,
    {
      workspaceId: str(row.workspaceId),
      title: `${str(row.title, "Untitled")} (copy)`,
      category: str(row.category),
      description: str(row.description),
      content,
      tags: arr(row.tags),
      source: str(row.source, "manual"),
    },
    100_000,
  );
}

/* -------------------------------------------------------------------------- */
/* FAQ knowledge base                                                          */
/* -------------------------------------------------------------------------- */

export type FaqEntry = {
  id: string;
  ownerUid: string;
  workspaceId: string;
  question: string;
  answer: string;
  category: string;
  tags: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

function mapFaq(row: Row): FaqEntry {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    workspaceId: str(row.workspaceId),
    question: str(row.question),
    answer: str(row.answer),
    category: str(row.category, "General"),
    tags: arr(row.tags),
    enabled: row.enabled !== false,
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function listFaqs(ownerUid: string, workspaceId?: string): Promise<FaqEntry[]> {
  const rows = await ownedRows("bizFaqs", ownerUid, 600);
  return rows
    .filter((r) => (workspaceId ? str(r.workspaceId) === workspaceId : true))
    .map(mapFaq)
    .sort((a, b) => a.category.localeCompare(b.category) || a.question.localeCompare(b.question));
}

export async function saveFaq(
  ownerUid: string,
  input: Partial<FaqEntry> & { id?: string; workspaceId: string },
): Promise<FaqEntry> {
  const existing = input.id ? await requireOwned("bizFaqs", input.id, ownerUid) : null;
  const id = input.id ?? newId();
  const record = {
    ownerUid,
    workspaceId: input.workspaceId,
    question: (input.question ?? str(existing?.question)).slice(0, 400),
    answer: (input.answer ?? str(existing?.answer)).slice(0, 6000),
    category: (input.category ?? str(existing?.category, "General")).slice(0, 80),
    tags: (input.tags ?? arr(existing?.tags)).slice(0, 12).map((t) => t.slice(0, 40)),
    enabled: input.enabled ?? existing?.enabled !== false,
    createdAt: str(existing?.createdAt, now()),
    updatedAt: now(),
  };
  if (!record.question.trim() || !record.answer.trim()) {
    throw new Error("A FAQ needs both a question and an answer.");
  }
  await adminSetDoc(`bizFaqs/${id}`, record as never);
  return mapFaq({ ...record, id });
}

export async function deleteFaq(ownerUid: string, id: string): Promise<void> {
  await requireOwned("bizFaqs", id, ownerUid);
  await adminDeleteDoc(`bizFaqs/${id}`);
}

export async function importBusinessFaqsCompat(
  ownerUid: string,
  workspaceId: string,
  items: Array<{ question: string; answer: string; category?: string }>,
): Promise<number> {
  let saved = 0;
  for (const item of items.slice(0, 200)) {
    if (!item.question?.trim() || !item.answer?.trim()) continue;
    await saveFaq(ownerUid, {
      workspaceId,
      question: item.question,
      answer: item.answer,
      ...(item.category ? { category: item.category } : {}),
    });
    saved += 1;
  }
  return saved;
}

/* -------------------------------------------------------------------------- */
/* Context engine — retrieval over vault + FAQ                                 */
/* -------------------------------------------------------------------------- */

export type ContextHit = {
  kind: "knowledge" | "faq";
  id: string;
  title: string;
  category: string;
  snippet: string;
  score: number;
};

function scoreText(query: string, text: string): number {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
  if (terms.length === 0) return 0;
  const haystack = text.toLowerCase();
  let hits = 0;
  for (const term of terms) if (haystack.includes(term)) hits += 1;
  return hits / terms.length;
}

/** Keyword retrieval across the workspace's own knowledge only. */
export async function retrieveContext(
  ownerUid: string,
  workspaceId: string,
  query: string,
  max = 8,
): Promise<ContextHit[]> {
  const [vault, faqs] = await Promise.all([
    listVault(ownerUid, workspaceId),
    listFaqs(ownerUid, workspaceId),
  ]);
  const hits: ContextHit[] = [];
  for (const entry of vault) {
    if (entry.archived) continue;
    const score = scoreText(
      query,
      `${entry.title} ${entry.description} ${entry.tags.join(" ")} ${entry.content}`,
    );
    if (score > 0) {
      hits.push({
        kind: "knowledge",
        id: entry.id,
        title: entry.title,
        category: entry.category,
        snippet: entry.content.slice(0, 1200),
        score,
      });
    }
  }
  for (const faq of faqs) {
    if (!faq.enabled) continue;
    const score = scoreText(query, `${faq.question} ${faq.answer} ${faq.tags.join(" ")}`);
    if (score > 0) {
      hits.push({
        kind: "faq",
        id: faq.id,
        title: faq.question,
        category: faq.category,
        snippet: faq.answer.slice(0, 1200),
        score,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, max);
}

/** Compact profile of the workspace, always prepended to business AI prompts. */
export function workspaceProfile(ws: BizWorkspace): string {
  const lines = [
    `Business name: ${ws.name}`,
    ws.industry && `Industry: ${ws.industry}`,
    ws.description && `About: ${ws.description}`,
    ws.goals && `Goals: ${ws.goals}`,
    ws.brandVoice && `Brand voice: ${ws.brandVoice}`,
    ws.website && `Website: ${ws.website}`,
    ws.location && `Location: ${ws.location}`,
    ws.hours && `Opening hours: ${ws.hours}`,
    ws.contact && `Contact: ${ws.contact}`,
    ws.instructions && `Owner instructions: ${ws.instructions}`,
  ].filter(Boolean);
  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/* Model access                                                                */
/* -------------------------------------------------------------------------- */

async function complete(system: string, prompt: string): Promise<string> {
  const { runAssistant } = await import("@/lib/assistant.server");
  const { text } = await runAssistant({ feature: "business-center", system, prompt });
  return text.trim();
}

const GROUNDING_RULE = `Use ONLY the business information provided. If a fact is missing, say clearly that it is not in the Knowledge Vault and suggest adding it — never invent company facts, prices, policies or numbers. Label any estimate or assumption as "AI assumption".`;

/* -------------------------------------------------------------------------- */
/* Business plan builder                                                       */
/* -------------------------------------------------------------------------- */

export const PLAN_SECTIONS = [
  "Executive summary",
  "Business description",
  "Problem",
  "Solution",
  "Target market",
  "Customer personas",
  "Competitor analysis",
  "SWOT analysis",
  "Products and services",
  "Pricing strategy",
  "Marketing strategy",
  "Sales strategy",
  "Operations plan",
  "Staffing plan",
  "Technology plan",
  "Financial assumptions",
  "Revenue model",
  "Expense model",
  "Break-even analysis",
  "Growth strategy",
  "Risk analysis",
  "Funding requirements",
  "Investor summary",
  "1-year plan",
  "3-year plan",
  "5-year plan",
] as const;

export type PlanSection = { title: string; body: string };

export type BizPlan = {
  id: string;
  ownerUid: string;
  workspaceId: string;
  title: string;
  sections: PlanSection[];
  createdAt: string;
  updatedAt: string;
};

async function mapPlan(row: Row): Promise<BizPlan> {
  let sections: PlanSection[] = [];
  try {
    const raw = await decryptText(str(row.sections));
    const parsed = JSON.parse(raw) as PlanSection[];
    if (Array.isArray(parsed)) sections = parsed;
  } catch {
    sections = [];
  }
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    workspaceId: str(row.workspaceId),
    title: str(row.title, "Business plan"),
    sections,
    createdAt: str(row.createdAt),
    updatedAt: str(row.updatedAt),
  };
}

export async function listPlans(ownerUid: string, workspaceId?: string): Promise<BizPlan[]> {
  const rows = await ownedRows("bizPlans", ownerUid, 60);
  const out: BizPlan[] = [];
  for (const row of rows.filter((r) => (workspaceId ? str(r.workspaceId) === workspaceId : true))) {
    out.push(await mapPlan(row));
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePlan(
  ownerUid: string,
  input: { id?: string; workspaceId: string; title: string; sections: PlanSection[] },
): Promise<BizPlan> {
  const existing = input.id ? await requireOwned("bizPlans", input.id, ownerUid) : null;
  const id = input.id ?? newId();
  const sections = input.sections.slice(0, 40).map((s) => ({
    title: String(s.title).slice(0, 160),
    body: String(s.body).slice(0, 20_000),
  }));
  const record = {
    ownerUid,
    workspaceId: input.workspaceId,
    title: input.title.slice(0, 160) || "Business plan",
    sections: await encryptText(JSON.stringify(sections)),
    createdAt: str(existing?.createdAt, now()),
    updatedAt: now(),
  };
  await adminSetDoc(`bizPlans/${id}`, record as never);
  return {
    id,
    ownerUid,
    workspaceId: input.workspaceId,
    title: record.title,
    sections,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function deletePlan(ownerUid: string, id: string): Promise<void> {
  await requireOwned("bizPlans", id, ownerUid);
  await adminDeleteDoc(`bizPlans/${id}`);
}

/** Generates one plan section at a time so long plans never time out. */
export async function generatePlanSection(
  ownerUid: string,
  ws: BizWorkspace,
  sectionTitle: string,
): Promise<string> {
  const context = await retrieveContext(ownerUid, ws.id, sectionTitle, 8);
  const knowledge = context.map((h) => `[${h.category}] ${h.title}: ${h.snippet}`).join("\n\n");
  return complete(
    `You are the BQ Sqwad AI business plan writer. Write investor-grade, specific, practical prose in markdown. ${GROUNDING_RULE}`,
    `Business profile:\n${workspaceProfile(ws)}\n\nKnowledge Vault extracts:\n${knowledge || "(none saved yet)"}\n\nWrite the "${sectionTitle}" section of this business plan. 200-450 words. No headings other than short bold sub-labels where useful.`,
  );
}

/* -------------------------------------------------------------------------- */
/* Business intelligence — health score + insights                             */
/* -------------------------------------------------------------------------- */

export const HEALTH_AREAS = [
  "Marketing",
  "Sales",
  "Customer experience",
  "Finance",
  "Operations",
  "Product",
  "Brand",
  "Growth",
  "Risk",
] as const;

export type HealthArea = { area: string; score: number; comment: string };

export type IntelReport = {
  id: string;
  ownerUid: string;
  workspaceId: string;
  kind: "intelligence" | "agent";
  label: string;
  overall: number;
  areas: HealthArea[];
  body: string;
  createdAt: string;
};

async function mapReport(row: Row): Promise<IntelReport> {
  let body = "";
  try {
    body = await decryptText(str(row.body));
  } catch {
    body = "";
  }
  let areas: HealthArea[] = [];
  try {
    const parsed = JSON.parse(str(row.areas, "[]")) as HealthArea[];
    if (Array.isArray(parsed)) areas = parsed;
  } catch {
    areas = [];
  }
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    workspaceId: str(row.workspaceId),
    kind: (str(row.kind, "intelligence") as IntelReport["kind"]) ?? "intelligence",
    label: str(row.label),
    overall: num(row.overall),
    areas,
    body,
    createdAt: str(row.createdAt),
  };
}

export async function listReports(ownerUid: string, workspaceId?: string): Promise<IntelReport[]> {
  const rows = await ownedRows("bizReports", ownerUid, 80);
  const out: IntelReport[] = [];
  for (const row of rows.filter((r) => (workspaceId ? str(r.workspaceId) === workspaceId : true))) {
    out.push(await mapReport(row));
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function storeReport(
  ownerUid: string,
  input: Omit<IntelReport, "id" | "ownerUid" | "createdAt">,
): Promise<IntelReport> {
  const id = newId();
  const createdAt = now();
  await adminSetDoc(`bizReports/${id}`, {
    ownerUid,
    workspaceId: input.workspaceId,
    kind: input.kind,
    label: input.label.slice(0, 160),
    overall: input.overall,
    areas: JSON.stringify(input.areas),
    body: await encryptText(input.body.slice(0, 40_000)),
    createdAt,
  } as never);
  return { ...input, id, ownerUid, createdAt };
}

export async function deleteReport(ownerUid: string, id: string): Promise<void> {
  await requireOwned("bizReports", id, ownerUid);
  await adminDeleteDoc(`bizReports/${id}`);
}

export async function runIntelligence(ownerUid: string, ws: BizWorkspace): Promise<IntelReport> {
  const [vault, faqs] = await Promise.all([listVault(ownerUid, ws.id), listFaqs(ownerUid, ws.id)]);
  const knowledge = vault
    .filter((v) => !v.archived)
    .slice(0, 40)
    .map((v) => `[${v.category}] ${v.title}: ${v.content.slice(0, 800)}`)
    .join("\n\n");
  const faqText = faqs
    .slice(0, 40)
    .map((f) => `Q: ${f.question}\nA: ${f.answer}`)
    .join("\n");

  const scoring = await complete(
    `You are a business analyst. Return ONLY compact JSON, no prose, no markdown fences. ${GROUNDING_RULE}`,
    `Business profile:\n${workspaceProfile(ws)}\n\nKnowledge:\n${knowledge || "(none)"}\n\nFAQs:\n${faqText || "(none)"}\n\nScore this business 0-100 for each area: ${HEALTH_AREAS.join(", ")}. Base scores on how complete and strong the available information is; a missing area scores low. JSON shape: {"overall": number, "areas": [{"area": string, "score": number, "comment": string}]}`,
  );
  let overall = 0;
  let areas: HealthArea[] = [];
  try {
    const cleaned = scoring
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/, "")
      .trim();
    const parsed = JSON.parse(cleaned) as { overall?: number; areas?: HealthArea[] };
    overall = Math.max(0, Math.min(100, Math.round(Number(parsed.overall ?? 0))));
    areas = (parsed.areas ?? []).map((a) => ({
      area: String(a.area).slice(0, 60),
      score: Math.max(0, Math.min(100, Math.round(Number(a.score ?? 0)))),
      comment: String(a.comment ?? "").slice(0, 600),
    }));
  } catch {
    areas = [];
  }
  if (areas.length === 0) {
    throw new Error("The analysis could not be scored. Add more business information and retry.");
  }
  if (!overall) {
    overall = Math.round(areas.reduce((sum, a) => sum + a.score, 0) / areas.length);
  }

  const body = await complete(
    `You are a senior business advisor for BQ Sqwad AI. Write clear markdown. ${GROUNDING_RULE} End with the line: "AI-generated analysis — not financial advice."`,
    `Business profile:\n${workspaceProfile(ws)}\n\nKnowledge:\n${knowledge || "(none)"}\n\nArea scores:\n${areas.map((a) => `${a.area}: ${a.score}`).join(", ")}\n\nWrite sections: Opportunities, Risks, Weaknesses, Missing information, Customer problems, Revenue opportunities, Cost savings, Marketing opportunities, Competitor threats, Operational bottlenecks, Growth opportunities. Bullet points, concrete and specific.`,
  );

  const report = await storeReport(ownerUid, {
    workspaceId: ws.id,
    kind: "intelligence",
    label: `Business health — ${ws.name}`,
    overall,
    areas,
    body,
  });
  await logAudit({
    uid: ownerUid,
    email: null,
    route: "/business/center/intelligence",
    ip: null,
    kind: "business_intelligence",
    detail: `workspace=${ws.id} overall=${overall}`,
  });
  return report;
}

/* -------------------------------------------------------------------------- */
/* AI business agents                                                          */
/* -------------------------------------------------------------------------- */

export type AgentRole =
  | "marketing"
  | "sales"
  | "support"
  | "research"
  | "operations"
  | "strategy"
  | "finance"
  | "executive";

export const AGENTS: Array<{ id: AgentRole; name: string; blurb: string; system: string }> = [
  {
    id: "marketing",
    name: "Marketing Agent",
    blurb: "Campaigns, content calendars, ad concepts and channel plans.",
    system:
      "You are the Marketing Agent: build campaigns, calendars, ad concepts, social posts and measurement plans.",
  },
  {
    id: "sales",
    name: "Sales Agent",
    blurb: "Lead qualification, follow-ups and objection handling.",
    system:
      "You are the Sales Agent: qualify leads, write follow-ups, handle objections and prepare sales responses.",
  },
  {
    id: "support",
    name: "Customer Support Agent",
    blurb: "Answers customers from the Knowledge Vault and FAQs only.",
    system:
      "You are the Customer Support Agent. Answer strictly from the supplied knowledge and FAQs. If the answer is not there, say so and suggest the owner add it.",
  },
  {
    id: "research",
    name: "Research Agent",
    blurb: "Markets, competitors, trends and opportunities.",
    system:
      "You are the Research Agent: analyse markets, competitors, trends and opportunities. Separate facts from hypotheses.",
  },
  {
    id: "operations",
    name: "Operations Agent",
    blurb: "Procedures, checklists and workflows.",
    system:
      "You are the Operations Agent: produce procedures, checklists, SOPs and workflow designs.",
  },
  {
    id: "strategy",
    name: "Strategy Agent",
    blurb: "Goal analysis and recommended strategic moves.",
    system:
      "You are the Strategy Agent: analyse goals and recommend prioritised strategic actions with reasoning.",
  },
  {
    id: "finance",
    name: "Finance Planning Agent",
    blurb: "Planning models and scenarios from your own numbers.",
    system:
      "You are the Finance Planning Agent: build planning models and scenarios ONLY from numbers the user supplied. Label every assumption. Never present output as financial advice.",
  },
  {
    id: "executive",
    name: "Executive Agent",
    blurb: "Combines the other agents into a management brief.",
    system:
      "You are the Executive Agent: synthesise marketing, sales, support, research, operations, strategy and finance perspectives into one prioritised management brief.",
  },
];

export async function runAgent(
  ownerUid: string,
  ws: BizWorkspace,
  role: AgentRole,
  task: string,
): Promise<IntelReport> {
  const agent = AGENTS.find((a) => a.id === role);
  if (!agent) throw new Error("Unknown agent.");
  const hits = await retrieveContext(ownerUid, ws.id, task, 10);
  const knowledge = hits
    .map((h) => `[${h.kind}:${h.category}] ${h.title}: ${h.snippet}`)
    .join("\n\n");
  const body = await complete(
    `${agent.system}\nYou work for the business described below inside BQ Sqwad AI. Write actionable markdown. ${GROUNDING_RULE}`,
    `Business profile:\n${workspaceProfile(ws)}\n\nRelevant knowledge:\n${knowledge || "(nothing matched in the Knowledge Vault)"}\n\nTask: ${task}`,
  );
  const report = await storeReport(ownerUid, {
    workspaceId: ws.id,
    kind: "agent",
    label: `${agent.name} — ${task.slice(0, 80)}`,
    overall: 0,
    areas: [],
    body: hits.length
      ? `${body}\n\n---\n**Sources used:** ${hits.map((h) => h.title).join(", ")}`
      : body,
  });
  await logAudit({
    uid: ownerUid,
    email: null,
    route: "/business/center/agent",
    ip: null,
    kind: "business_agent_run",
    detail: `workspace=${ws.id} agent=${role}`,
  });
  return report;
}

/** Grounded business answer used by the Business Center ask box. */
export async function answerBusinessQuestion(
  ownerUid: string,
  ws: BizWorkspace,
  question: string,
): Promise<{ answer: string; sources: ContextHit[] }> {
  const hits = await retrieveContext(ownerUid, ws.id, question, 8);
  const knowledge = hits
    .map((h) => `[${h.kind}:${h.category}] ${h.title}: ${h.snippet}`)
    .join("\n\n");
  const answer = await complete(
    `You are the Business AI for "${ws.name}" inside BQ Sqwad AI. ${GROUNDING_RULE}`,
    `Business profile:\n${workspaceProfile(ws)}\n\nKnowledge:\n${knowledge || "(nothing saved yet)"}\n\nQuestion: ${question}`,
  );
  return { answer, sources: hits };
}
