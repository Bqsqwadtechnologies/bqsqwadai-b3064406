/**
 * BQ Sqwad AI Agent — training pipeline and Lab metrics (server only).
 *
 * Pipeline: consented interactions → privacy filter → knowledge dataset →
 * distillation into the RAG knowledge layer (`config/training`) → evaluation →
 * the BQ Sqwad AI Agent.
 *
 * Hard boundaries:
 *  - No OpenAI/Gemini foundation model is trained or fine-tuned, and no
 *    provider API key is read, changed or exposed here.
 *  - Nothing is ingested unless the admin switch is on AND that user consented.
 *  - Every sample is re-redacted before it can reach the dataset; samples that
 *    still contain excluded data are rejected outright.
 *  - The agent itself is OFF until an admin activates it explicitly.
 *
 * Firestore
 *  config/bqAgent            { active, trainingEnabled, version, updatedAt }
 *  agentTrainingJobs/{id}    { status, metrics, errors, … }
 */
import { adminGetDoc, adminListDocs, adminSetDoc } from "./firebase-admin.server";
import { redactForImprovement } from "./ai-improvement.server";
import { getTraining, saveTraining, type KnowledgeEntry } from "./training.server";

const CONFIG_PATH = "config/bqAgent";
const JOBS = "agentTrainingJobs";
const SAMPLES = "aiImprovementSamples";

export type AgentConfig = {
  /** The BQ Sqwad AI Agent itself — OFF until an admin turns it on. */
  active: boolean;
  /** Training/ingestion stays ON until an admin deactivates it. */
  trainingEnabled: boolean;
  version: number;
  updatedAt: string;
};

export type TrainingJob = {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  startedAt: string;
  finishedAt: string;
  progress: number;
  samplesSeen: number;
  samplesAccepted: number;
  samplesRejected: number;
  knowledgeAdded: number;
  evalBefore: number | null;
  evalAfter: number | null;
  evalCount: number;
  durationMs: number;
  error: string;
  version: number;
};

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export async function getAgentConfig(): Promise<AgentConfig> {
  const row = await adminGetDoc(CONFIG_PATH).catch(() => null);
  return {
    active: row?.active === true,
    trainingEnabled: row?.trainingEnabled === false ? false : true,
    version: Number(row?.version) || 0,
    updatedAt: typeof row?.updatedAt === "string" ? row.updatedAt : "",
  };
}

export async function setAgentActive(active: boolean): Promise<AgentConfig> {
  await adminSetDoc(CONFIG_PATH, { active, updatedAt: new Date().toISOString() });
  return getAgentConfig();
}

export async function setAgentTrainingEnabled(trainingEnabled: boolean): Promise<AgentConfig> {
  await adminSetDoc(CONFIG_PATH, { trainingEnabled, updatedAt: new Date().toISOString() });
  return getAgentConfig();
}

/* -------------------------------------------------------------------------- */
/* Privacy filter                                                             */
/* -------------------------------------------------------------------------- */

/** Anything matching these is never allowed into the dataset, redacted or not. */
const EXCLUDED = [
  /\b(password|passphrase|passcode|secret key|api[_ -]?key|access token|refresh token|seed phrase)\b/i,
  /\b(card number|cvv|cvc|iban|routing number|account number)\b/i,
  /\bBearer\s+[A-Za-z0-9._-]{10,}/,
];

export function filterForTraining(text: string): { text: string; ok: boolean; redactions: number } {
  const { text: redacted, redactions } = redactForImprovement(text);
  const ok = redacted.trim().length > 8 && !EXCLUDED.some((p) => p.test(redacted));
  return { text: redacted, ok, redactions };
}

/* -------------------------------------------------------------------------- */
/* Evaluation (measurable only — token F1 against the recorded reply)          */
/* -------------------------------------------------------------------------- */

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

/** Token-overlap F1 in percent — a real, reproducible number. */
export function overlapScore(candidate: string, reference: string): number {
  const a = new Set(tokens(candidate));
  const b = new Set(tokens(reference));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  const precision = shared / a.size;
  const recall = shared / b.size;
  if (precision + recall === 0) return 0;
  return Math.round(((2 * precision * recall) / (precision + recall)) * 1000) / 10;
}

async function answerWithAgent(prompt: string): Promise<string> {
  const { generateText } = await import("ai");
  const { resolveChatModel, BQ_SYSTEM_PROMPT } = await import("./ai-gateway.server");
  const { trainingPrompt } = await import("./training.server");
  const resolved = resolveChatModel();
  if (!resolved) throw new Error("No AI provider is available right now.");
  const system = `${BQ_SYSTEM_PROMPT}${await trainingPrompt()}`;
  const res = await generateText({
    model: resolved.model as any,
    system,
    prompt,
    maxRetries: 2,
  });
  return res.text ?? "";
}

async function evaluate(
  pairs: Array<{ prompt: string; reply: string }>,
): Promise<{ score: number; count: number }> {
  if (pairs.length === 0) return { score: 0, count: 0 };
  let total = 0;
  let count = 0;
  for (const pair of pairs) {
    try {
      const answer = await answerWithAgent(pair.prompt);
      total += overlapScore(answer, pair.reply);
      count += 1;
    } catch {
      // A provider failure is not an evaluation result — skip the item.
    }
  }
  return { score: count ? Math.round((total / count) * 10) / 10 : 0, count };
}

/* -------------------------------------------------------------------------- */
/* Jobs                                                                       */
/* -------------------------------------------------------------------------- */

function jobFrom(row: Record<string, unknown>, id: string): TrainingJob {
  const num = (v: unknown) => Number(v) || 0;
  return {
    id: typeof row.id === "string" ? row.id : id,
    status: (["queued", "running", "completed", "failed"] as const).includes(row.status as any)
      ? (row.status as TrainingJob["status"])
      : "queued",
    startedAt: String(row.startedAt ?? ""),
    finishedAt: String(row.finishedAt ?? ""),
    progress: num(row.progress),
    samplesSeen: num(row.samplesSeen),
    samplesAccepted: num(row.samplesAccepted),
    samplesRejected: num(row.samplesRejected),
    knowledgeAdded: num(row.knowledgeAdded),
    evalBefore: row.evalBefore === null || row.evalBefore === undefined ? null : num(row.evalBefore),
    evalAfter: row.evalAfter === null || row.evalAfter === undefined ? null : num(row.evalAfter),
    evalCount: num(row.evalCount),
    durationMs: num(row.durationMs),
    error: String(row.error ?? ""),
    version: num(row.version),
  };
}

export async function listTrainingJobs(limit = 10): Promise<TrainingJob[]> {
  const rows = await adminListDocs(JOBS).catch(() => [] as Array<Record<string, unknown>>);
  return rows
    .map((row) => jobFrom(row, String(row.id ?? "")))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, limit);
}

/**
 * Runs one full pipeline pass: filter → dataset → distil into knowledge → evaluate.
 * Returns the finished job record (it is persisted either way).
 */
export async function runTrainingJob(): Promise<TrainingJob> {
  const config = await getAgentConfig();
  const id = `job_${Date.now().toString(36)}`;
  const startedAt = new Date().toISOString();
  const started = Date.now();

  const base: Record<string, unknown> = {
    id,
    status: "running",
    startedAt,
    finishedAt: "",
    progress: 5,
    samplesSeen: 0,
    samplesAccepted: 0,
    samplesRejected: 0,
    knowledgeAdded: 0,
    evalBefore: null,
    evalAfter: null,
    evalCount: 0,
    durationMs: 0,
    error: "",
    version: config.version,
  };
  await adminSetDoc(`${JOBS}/${id}`, base);

  const fail = async (message: string) => {
    const row = {
      ...base,
      status: "failed",
      error: message,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      progress: 100,
    };
    await adminSetDoc(`${JOBS}/${id}`, row);
    return jobFrom(row, id);
  };

  if (!config.trainingEnabled) return fail("Training is deactivated by the administrator.");

  try {
    const rows = await adminListDocs(SAMPLES).catch(() => [] as Array<Record<string, unknown>>);
    base.samplesSeen = rows.length;

    const clean: Array<{ prompt: string; reply: string }> = [];
    let rejected = 0;
    for (const row of rows) {
      const prompt = filterForTraining(String(row.prompt ?? ""));
      const reply = filterForTraining(String(row.reply ?? ""));
      if (!prompt.ok || !reply.ok) {
        rejected += 1;
        continue;
      }
      clean.push({ prompt: prompt.text, reply: reply.text });
    }
    base.samplesAccepted = clean.length;
    base.samplesRejected = rejected;
    base.progress = 25;
    await adminSetDoc(`${JOBS}/${id}`, base);

    if (clean.length < 4) {
      return fail(
        `Not enough eligible interactions yet (${clean.length}). At least 4 are needed to train and evaluate.`,
      );
    }

    // Hold out up to 5 pairs for before/after evaluation.
    const holdoutSize = Math.max(1, Math.min(5, Math.floor(clean.length * 0.2)));
    const holdout = clean.slice(-holdoutSize);
    const trainSet = clean.slice(0, clean.length - holdoutSize);

    const before = await evaluate(holdout);
    base.evalBefore = before.score;
    base.evalCount = before.count;
    base.progress = 45;
    await adminSetDoc(`${JOBS}/${id}`, base);

    // Distil the training set into reusable knowledge entries (RAG layer).
    const { generateText } = await import("ai");
    const { resolveChatModel } = await import("./ai-gateway.server");
    const resolved = resolveChatModel({ complex: true });
    if (!resolved) return fail("No AI provider is available to build the dataset.");

    const corpus = trainSet
      .slice(-60)
      .map((p, i) => `#${i + 1}\nQ: ${p.prompt}\nA: ${p.reply}`)
      .join("\n\n")
      .slice(0, 40_000);

    const distilled = await generateText({
      model: resolved.model as any,
      system:
        "You compress support transcripts into durable, factual knowledge entries for an assistant. Output STRICT JSON only: {\"entries\":[{\"title\":\"…\",\"content\":\"…\"}]} with at most 8 entries. Never include names, emails, phone numbers, IDs, credentials or any personal data. Skip anything that is not a durable, reusable fact or rule.",
      prompt: corpus,
      maxRetries: 2,
    });

    let entries: Array<{ title: string; content: string }> = [];
    try {
      const json = distilled.text.slice(
        distilled.text.indexOf("{"),
        distilled.text.lastIndexOf("}") + 1,
      );
      const parsed = JSON.parse(json) as { entries?: Array<{ title?: string; content?: string }> };
      entries = (parsed.entries ?? [])
        .map((e) => ({
          title: String(e.title ?? "").slice(0, 120),
          content: filterForTraining(String(e.content ?? "")).text,
        }))
        .filter((e) => e.title.trim() && e.content.trim().length > 20)
        .slice(0, 8);
    } catch {
      return fail("The dataset builder returned an unreadable result. Nothing was saved.");
    }

    if (entries.length === 0) return fail("No durable knowledge could be extracted from this data.");

    const training = await getTraining(true);
    const now = new Date().toISOString();
    const added: KnowledgeEntry[] = entries.map((e, i) => ({
      id: `agent_${id}_${i}`,
      title: `[Agent] ${e.title}`,
      content: e.content,
      enabled: true,
      updatedAt: now,
    }));
    // Keep the knowledge layer bounded so the system prompt stays usable.
    const merged = [...training.knowledge, ...added].slice(-80);
    await saveTraining({ ...training, knowledge: merged });

    base.knowledgeAdded = added.length;
    base.progress = 75;
    await adminSetDoc(`${JOBS}/${id}`, base);

    const after = await evaluate(holdout);
    base.evalAfter = after.score;

    const version = config.version + 1;
    await adminSetDoc(CONFIG_PATH, { version, updatedAt: now });

    const row = {
      ...base,
      version,
      status: "completed",
      progress: 100,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
    };
    await adminSetDoc(`${JOBS}/${id}`, row);
    return jobFrom(row, id);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Training failed.");
  }
}

/* -------------------------------------------------------------------------- */
/* Lab overview                                                               */
/* -------------------------------------------------------------------------- */

export async function getAgentLabOverview() {
  const [config, jobs, training, samples, health] = await Promise.all([
    getAgentConfig(),
    listTrainingJobs(8),
    getTraining(true),
    adminListDocs(SAMPLES).catch(() => [] as Array<Record<string, unknown>>),
    import("./ai-gateway.server").then((m) => m.chatProviderDiagnostics()),
  ]);

  const agentKnowledge = training.knowledge.filter((k) => k.id.startsWith("agent_"));
  const last = jobs[0] ?? null;

  return {
    config,
    jobs,
    health,
    knowledgeTotal: training.knowledge.length,
    knowledgeFromAgent: agentKnowledge.length,
    datasetSamples: samples.length,
    lastJob: last,
    lastError: jobs.find((j) => j.status === "failed")?.error ?? "",
    improvementDelta:
      last && last.evalBefore !== null && last.evalAfter !== null
        ? Math.round((last.evalAfter - last.evalBefore) * 10) / 10
        : null,
  };
}

/** Admin-only test of the agent as it is configured right now. */
export async function testAgent(input: {
  prompt: string;
  imageDataUrl?: string;
}): Promise<{ reply: string; ms: number; modelTier: string }> {
  const started = Date.now();
  const { generateText } = await import("ai");
  const { resolveChatModel, BQ_SYSTEM_PROMPT } = await import("./ai-gateway.server");
  const { trainingPrompt } = await import("./training.server");
  const resolved = resolveChatModel({ complex: Boolean(input.imageDataUrl) });
  if (!resolved) throw new Error("No AI provider is available right now.");
  const system = `${BQ_SYSTEM_PROMPT}${await trainingPrompt()}`;

  const res = await generateText({
    model: resolved.model as any,
    system,
    messages: [
      {
        role: "user",
        content: input.imageDataUrl
          ? ([
              { type: "text", text: input.prompt },
              { type: "image", image: input.imageDataUrl },
            ] as any)
          : input.prompt,
      },
    ],
    maxRetries: 2,
  });

  return { reply: res.text ?? "", ms: Date.now() - started, modelTier: resolved.provider };
}
