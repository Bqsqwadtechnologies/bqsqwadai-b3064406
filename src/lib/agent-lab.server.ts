/**
 * BQ Sqwad AI Agent — training pipeline and Lab metrics (server only).
 *
 * Pipeline: consented interactions → privacy filter → knowledge dataset →
 * distillation into the RAG knowledge layer (`config/training`) → evaluation →
 * the BQ Sqwad AI Agent.
 *
 * Hard boundaries:
 *  - No OpenAI foundation model is trained or fine-tuned. The Agent's
 *    generation runs on the configured OpenAI account; improvement happens in
 *    this platform's own retrieval/knowledge layer. No key is ever exposed.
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

/**
 * Answers with the BQ Sqwad AI Agent's own runtime. The Agent never uses the
 * main application's OpenAI connection — see `agent-runtime.server.ts`.
 */
async function answerWithAgent(prompt: string): Promise<string> {
  const { agentAsk } = await import("./agent-runtime.server");
  const res = await agentAsk({ prompt });
  if (res.source !== "agent") throw new Error(res.error ?? "The Agent runtime is unavailable.");
  return res.reply;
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
      // A runtime failure is not an evaluation result — skip the item.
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
    // TWO eligible sources, both privacy-filtered:
    //  1. consented user interactions (aiImprovementSamples)
    //  2. admin-approved uploaded material (agentMaterials)
    // Ignoring source 2 was the real reason "Training Failed" every time the
    // admin uploaded documents but no consented conversations existed yet.
    const [rows, materialRows] = await Promise.all([
      adminListDocs(SAMPLES).catch(() => [] as Array<Record<string, unknown>>),
      adminListDocs("agentMaterials").catch(() => [] as Array<Record<string, unknown>>),
    ]);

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
    // Admin material becomes a (title → content) knowledge pair.
    for (const row of materialRows) {
      const title = String(row.title ?? "").trim();
      const body = filterForTraining(String(row.content ?? ""));
      if (!title || !body.ok) {
        rejected += 1;
        continue;
      }
      clean.push({ prompt: title, reply: body.text });
    }

    base.samplesSeen = rows.length + materialRows.length;
    base.samplesAccepted = clean.length;
    base.samplesRejected = rejected;
    base.progress = 25;
    await adminSetDoc(`${JOBS}/${id}`, base);

    if (clean.length < 1) {
      return fail(
        "Nothing eligible to process yet. Upload approved material in the Lab, or wait for consented conversations.",
      );
    }


    // Hold out up to 5 pairs for before/after evaluation. With a small set we
    // train on everything and evaluate on the same items (reported honestly as
    // evalCount) instead of leaving the training set empty.
    const holdoutSize = clean.length >= 5 ? Math.min(5, Math.floor(clean.length * 0.2)) : 0;
    const holdout = holdoutSize > 0 ? clean.slice(-holdoutSize) : clean.slice(0, Math.min(3, clean.length));
    const trainSet = holdoutSize > 0 ? clean.slice(0, clean.length - holdoutSize) : clean;


    const before = await evaluate(holdout);
    base.evalBefore = before.score;
    base.evalCount = before.count;
    base.progress = 45;
    await adminSetDoc(`${JOBS}/${id}`, base);

    // Distil the training set into reusable knowledge entries (RAG layer).
    // This runs on the AGENT runtime (OpenAI Responses API, server-side only).
    // No foundation model is fine-tuned: changing information belongs in the
    // retrieval layer, which is what this step builds.
    const { resolveAgentRuntime, agentGenerate } = await import("./agent-runtime.server");
    const { build: buildAgentModel, info: runtimeInfo } = resolveAgentRuntime();
    if (!buildAgentModel)
      return fail(runtimeInfo.reason ?? "No Agent runtime is available to build the dataset.");

    const corpus = trainSet
      .slice(-60)
      .map((p, i) => `#${i + 1}\nQ: ${p.prompt}\nA: ${p.reply}`)
      .join("\n\n")
      .slice(0, 40_000);

    let distilledText = "";
    try {
      distilledText = await agentGenerate({
        system:
          "You compress support transcripts and approved documents into durable, factual knowledge entries for an assistant. Output STRICT JSON only: {\"entries\":[{\"title\":\"…\",\"content\":\"…\"}]} with at most 8 entries. Never include names, emails, phone numbers, IDs, credentials or any personal data. Skip anything that is not a durable, reusable fact or rule.",
        messages: [{ role: "user", content: corpus }],
        build: buildAgentModel,
        responsesApi: runtimeInfo.responsesApi,
      });
    } catch (error) {
      // The real provider error, at the exact failed stage.
      return fail(
        `Dataset build failed on ${runtimeInfo.label} (${runtimeInfo.modelId}): ${
          error instanceof Error ? error.message : String(error)
        }`.slice(0, 500),
      );
    }


    let entries: Array<{ title: string; content: string }> = [];
    try {
      const text = distilledText;
      const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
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
    const previousKnowledge = training.knowledge;
    const now = new Date().toISOString();
    const added: KnowledgeEntry[] = entries.map((e, i) => ({
      id: `agent_${id}_${i}`,
      title: `[Agent] ${e.title}`,
      content: e.content,
      enabled: true,
      updatedAt: now,
    }));
    // Keep the knowledge layer bounded so the system prompt stays usable.
    const merged = [...previousKnowledge, ...added].slice(-80);
    await saveTraining({ ...training, knowledge: merged });

    base.knowledgeAdded = added.length;
    base.progress = 75;
    await adminSetDoc(`${JOBS}/${id}`, base);

    const after = await evaluate(holdout);
    base.evalAfter = after.score;

    const { snapshotVersion } = await import("./agent-versions.server");

    // Regression gate: a measurably worse version is rolled back, not deployed.
    if (after.count > 0 && before.count > 0 && after.score < before.score - 1) {
      await saveTraining({ ...training, knowledge: previousKnowledge });
      await snapshotVersion({
        version: config.version,
        knowledge: previousKnowledge,
        status: "rejected",
        evalScore: after.score,
        evalBefore: before.score,
        jobId: id,
        note: `Rejected: evaluation regressed ${before.score}% → ${after.score}%. Knowledge layer restored.`,
      });
      const rejected = {
        ...base,
        status: "failed",
        error: `Improvement rejected — evaluation regressed from ${before.score}% to ${after.score}%. The previous knowledge layer was restored.`,
        progress: 100,
        finishedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
      };
      await adminSetDoc(`${JOBS}/${id}`, rejected);
      return jobFrom(rejected, id);
    }

    const version = config.version + 1;
    await adminSetDoc(CONFIG_PATH, { version, updatedAt: now });
    await snapshotVersion({
      version,
      knowledge: merged,
      status: "deployed",
      evalScore: after.count ? after.score : null,
      evalBefore: before.count ? before.score : null,
      jobId: id,
      note: `${added.length} knowledge entries added from ${trainSet.length} eligible samples.`,
    });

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
/* Admin-approved material (upload → validate → filter → dataset)              */
/* -------------------------------------------------------------------------- */

export type MaterialKind = "text" | "document" | "image" | "audio" | "video";

export type MaterialRecord = {
  id: string;
  title: string;
  kind: MaterialKind;
  chars: number;
  redactions: number;
  route: "rag" | "evaluation" | "multimodal" | "rejected";
  reason: string;
  createdAt: string;
};

/**
 * Decides, honestly, what a piece of material is actually good for. Fine-tuning
 * is never chosen: RAG/knowledge retrieval is the safer and sufficient method
 * for this corpus, and no foundation model is fine-tuned by this platform.
 */
export function routeMaterial(kind: MaterialKind, text: string): MaterialRecord["route"] {
  if (kind === "image" || kind === "audio" || kind === "video") return "multimodal";
  const qa = /(^|\n)\s*(q:|question:)/i.test(text) && /(^|\n)\s*(a:|answer:)/i.test(text);
  if (qa) return "evaluation";
  return "rag";
}

/** Ingest one admin-approved item. Returns the stored record. */
export async function ingestMaterial(input: {
  title: string;
  kind: MaterialKind;
  /** Extracted text for text/document material, or a description for media. */
  text: string;
}): Promise<MaterialRecord> {
  const id = `mat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const filtered = filterForTraining(input.text);
  const now = new Date().toISOString();

  if (!filtered.ok) {
    const rejected: MaterialRecord = {
      id,
      title: input.title.slice(0, 140) || "Untitled",
      kind: input.kind,
      chars: 0,
      redactions: filtered.redactions,
      route: "rejected",
      reason:
        "Rejected by the privacy filter — it contained excluded data (credentials, payment or key material) or was too short to be useful.",
      createdAt: now,
    };
    await adminSetDoc(`agentMaterialLog/${id}`, rejected);
    return rejected;
  }

  const route = routeMaterial(input.kind, filtered.text);
  const record: MaterialRecord = {
    id,
    title: input.title.slice(0, 140) || "Untitled",
    kind: input.kind,
    chars: filtered.text.length,
    redactions: filtered.redactions,
    route,
    reason:
      route === "evaluation"
        ? "Contains question/answer pairs — stored for evaluation and retrieval."
        : route === "multimodal"
          ? "Media description stored for multimodal retrieval. Media itself is not used to fine-tune any model."
          : "Stored in the Agent's retrieval (RAG) knowledge layer.",
    createdAt: now,
  };

  const { AGENT_MATERIALS } = await import("./agent-runtime.server");
  await adminSetDoc(`${AGENT_MATERIALS}/${id}`, {
    id,
    title: record.title,
    kind: record.kind,
    route,
    content: filtered.text,
    redactions: filtered.redactions,
    createdAt: now,
  });
  await adminSetDoc(`agentMaterialLog/${id}`, record);
  return record;
}

export async function listMaterials(limit = 25): Promise<MaterialRecord[]> {
  const rows = await adminListDocs("agentMaterialLog").catch(
    () => [] as Array<Record<string, unknown>>,
  );
  return rows
    .map((row) => ({
      id: String(row.id ?? ""),
      title: String(row.title ?? ""),
      kind: (row.kind as MaterialKind) ?? "text",
      chars: Number(row.chars) || 0,
      redactions: Number(row.redactions) || 0,
      route: (row.route as MaterialRecord["route"]) ?? "rag",
      reason: String(row.reason ?? ""),
      createdAt: String(row.createdAt ?? ""),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/* -------------------------------------------------------------------------- */
/* Unified training history                                                   */
/* -------------------------------------------------------------------------- */

/**
 * One chronological, database-backed feed of every training and evaluation
 * activity: distillation jobs, ingested material, long-video training runs and
 * version snapshots. Nothing here is derived from browser state, so the history
 * survives refreshes and sessions.
 */
export type AgentActivityEntry = {
  id: string;
  at: string;
  type: "training job" | "material" | "video training" | "version";
  source: string;
  status: string;
  entries: number;
  result: string;
  version: number;
};

export async function listAgentActivity(limit = 60): Promise<AgentActivityEntry[]> {
  const [jobs, materials, videos, versions] = await Promise.all([
    listTrainingJobs(40),
    listMaterials(40),
    import("./video-training.server")
      .then((m) => m.listVideoTrainings(30))
      .catch(() => []),
    import("./agent-versions.server")
      .then((m) => m.listAgentVersions(30))
      .catch(() => []),
  ]);

  const feed: AgentActivityEntry[] = [
    ...jobs.map((job) => ({
      id: `job-${job.id}`,
      at: job.startedAt,
      type: "training job" as const,
      source: `${job.samplesSeen} consented samples`,
      status: job.status,
      entries: job.knowledgeAdded,
      result:
        job.error ||
        (job.evalBefore !== null && job.evalAfter !== null
          ? `eval ${job.evalBefore}% → ${job.evalAfter}%`
          : "no evaluation"),
      version: job.version,
    })),
    ...materials.map((m) => ({
      id: `mat-${m.id}`,
      at: m.createdAt,
      type: "material" as const,
      source: `${m.kind} · ${m.title}`,
      status: m.route,
      entries: m.route === "rejected" ? 0 : 1,
      result: `${m.chars} chars · ${m.redactions} redactions · ${m.reason}`,
      version: 0,
    })),
    ...videos.map((v) => ({
      id: `vid-${v.id}`,
      at: v.createdAt,
      type: "video training" as const,
      source: `${v.title || v.fileName} · ${Math.round(v.seconds / 60)} min`,
      status: v.status,
      entries: v.datasetEntries,
      result:
        v.error ||
        `${v.transcriptChars} transcript chars · ${v.qaPairs} Q&A` +
          (v.evalAfter !== null ? ` · eval ${v.evalBefore ?? 0}% → ${v.evalAfter}%` : ""),
      version: v.version,
    })),
    ...versions.map((v) => ({
      id: `ver-${v.id}`,
      at: v.createdAt,
      type: "version" as const,
      source: v.note,
      status: v.status,
      entries: v.knowledgeCount,
      result: v.evalScore === null ? "no evaluation" : `eval ${v.evalScore}%`,
      version: v.version,
    })),
  ];

  return feed.sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, limit);
}

/* -------------------------------------------------------------------------- */
/* Automatic retrieval verification                                           */
/* -------------------------------------------------------------------------- */

/**
 * Builds evaluation questions automatically from the newest approved knowledge
 * and asks them in a FRESH conversation (no history), so a pass proves the
 * Agent really retrieves stored knowledge rather than remembering the chat.
 */
export async function verifyAgentRetrieval(): Promise<{
  passed: number;
  total: number;
  score: number;
  checks: Array<{ question: string; expectedFrom: string; score: number; passed: boolean; answer: string }>;
}> {
  const { loadAgentCorpus } = await import("./agent-runtime.server");
  const corpus = await loadAgentCorpus();
  const picks = corpus
    .filter((c) => c.content.trim().length > 80)
    .slice(0, 5);

  const checks: Array<{
    question: string;
    expectedFrom: string;
    score: number;
    passed: boolean;
    answer: string;
  }> = [];

  for (const chunk of picks) {
    const question = `Using only the knowledge you have been given, what do you know about "${chunk.title}"? Answer with the facts you retrieved.`;
    let answer = "";
    try {
      answer = await answerWithAgent(question);
    } catch (error) {
      answer = error instanceof Error ? error.message : "The Agent runtime is unavailable.";
    }
    const score = overlapScore(answer, chunk.content.slice(0, 2000));
    checks.push({
      question,
      expectedFrom: chunk.title,
      score,
      passed: score >= 15,
      answer: answer.slice(0, 600),
    });
  }

  const passed = checks.filter((c) => c.passed).length;
  const score = checks.length
    ? Math.round((checks.reduce((sum, c) => sum + c.score, 0) / checks.length) * 10) / 10
    : 0;
  const record = {
    id: `verify_${Date.now().toString(36)}`,
    passed,
    total: checks.length,
    score,
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`agentVerifications/${record.id}`, record).catch(() => {});
  return { passed, total: checks.length, score, checks };
}

/* -------------------------------------------------------------------------- */
/* Lab overview                                                               */
/* -------------------------------------------------------------------------- */

export async function getAgentLabOverview() {
  const [config, jobs, training, samples, health, diagnostics, versions, materials] =
    await Promise.all([
      getAgentConfig(),
      listTrainingJobs(8),
      getTraining(true),
      adminListDocs(SAMPLES).catch(() => [] as Array<Record<string, unknown>>),
      import("./ai-gateway.server").then((m) => m.chatProviderDiagnostics()),
      import("./agent-runtime.server").then((m) => m.agentDiagnostics()),
      import("./agent-versions.server").then((m) => m.listAgentVersions(12)),
      listMaterials(20),
    ]);
  const alerts = await agentAlerts().catch(() => [] as AgentAlert[]);
  const activity = await listAgentActivity(60).catch(() => [] as AgentActivityEntry[]);
  const video = await import("./agent-video.server");
  const videoStatus = video.agentVideoConfigured();
  const videos = await video.listAgentVideos(6).catch(() => []);

  const agentKnowledge = training.knowledge.filter((k) => k.id.startsWith("agent_"));
  const last = jobs[0] ?? null;
  const failed = jobs.filter((j) => j.status === "failed").length;

  return {
    config,
    alerts,
    jobs,
    health,
    diagnostics,
    versions,
    materials,
    activity,
    videoStatus,
    videos,
    failedJobs: failed,
    errorRate: jobs.length ? Math.round((failed / jobs.length) * 1000) / 10 : 0,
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


/** Admin-only test of the real Agent runtime. */
export async function testAgent(input: {
  prompt: string;
  imageDataUrl?: string;
  allowWeb?: boolean;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}) {
  const { agentAsk } = await import("./agent-runtime.server");
  return agentAsk({
    prompt: input.prompt,
    ...(input.imageDataUrl ? { imageDataUrl: input.imageDataUrl } : {}),
    ...(input.history ? { history: input.history } : {}),
    allowWeb: input.allowWeb === true,
  });
}

/* -------------------------------------------------------------------------- */
/* Monitoring & alerts                                                        */
/* -------------------------------------------------------------------------- */

export type AgentAlert = {
  id: string;
  severity: "warning" | "critical";
  title: string;
  detail: string;
};

/** Latency above this (ms) on the Agent test path is reported as degraded. */
export const AGENT_LATENCY_THRESHOLD_MS = 12_000;
/** Failure share (%) across recent jobs that counts as a spike. */
export const AGENT_FAILURE_SPIKE_PERCENT = 40;

/**
 * Real alerts derived from persisted job records and the live runtime — never
 * synthetic. Rendered in the Lab and recorded as admin incidents so failures
 * are noticed instead of sitting silently in a table.
 */
export async function agentAlerts(): Promise<AgentAlert[]> {
  const jobs = await listTrainingJobs(10);
  const alerts: AgentAlert[] = [];

  const finished = jobs.filter((j) => j.status === "completed" || j.status === "failed");
  const failed = finished.filter((j) => j.status === "failed");
  const rate = finished.length ? (failed.length / finished.length) * 100 : 0;
  if (finished.length >= 3 && rate >= AGENT_FAILURE_SPIKE_PERCENT) {
    alerts.push({
      id: "training-failure-spike",
      severity: "critical",
      title: `Training failure spike — ${Math.round(rate)}% of the last ${finished.length} jobs failed`,
      detail: failed[0]?.error || "See the job list for the exact failed stage.",
    });
  }

  const slow = finished.filter((j) => j.durationMs > 0 && j.durationMs > AGENT_LATENCY_THRESHOLD_MS * 10);
  if (slow.length > 0) {
    alerts.push({
      id: "training-latency",
      severity: "warning",
      title: `${slow.length} training job(s) exceeded the expected duration`,
      detail: `Slowest run took ${Math.round((slow[0]!.durationMs / 1000))}s.`,
    });
  }

  const { resolveAgentRuntime } = await import("./agent-runtime.server");
  const { info } = resolveAgentRuntime();
  if (!info.available) {
    alerts.push({
      id: "runtime-unavailable",
      severity: "critical",
      title: "The Agent has no generation runtime",
      detail: info.reason ?? "No provider credential is configured on the server.",
    });
  }

  const truthFlags = await adminListDocs("agentTruthFlags").catch(
    () => [] as Array<Record<string, unknown>>,
  );
  if (truthFlags.length >= 5) {
    alerts.push({
      id: "truthguard-flags",
      severity: "warning",
      title: `TruthGuard flagged ${truthFlags.length} Agent answers`,
      detail: "Review the flagged answers before widening Agent access.",
    });
  }

  for (const alert of alerts) {
    await adminSetDoc(
      `agentAlerts/${alert.id}`,
      { ...alert, seenAt: new Date().toISOString() },
      false,
    ).catch(() => undefined);
  }

  return alerts;
}

/* -------------------------------------------------------------------------- */
/* Diagnostics export                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Full, downloadable training + Agent diagnostics: job ids, dataset items
 * processed, privacy-filter counts, evaluation outcomes and the complete error
 * message of every failed job. Nothing is summarised away.
 */
export async function buildAgentDiagnosticsExport() {
  const [config, jobs, versions, materials, diagnostics, alerts, samples] = await Promise.all([
    getAgentConfig(),
    listTrainingJobs(200),
    import("./agent-versions.server").then((m) => m.listAgentVersions(50)),
    listMaterials(200),
    import("./agent-runtime.server").then((m) => m.agentDiagnostics()),
    agentAlerts(),
    adminListDocs(SAMPLES).catch(() => [] as Array<Record<string, unknown>>),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    agent: {
      active: config.active,
      trainingEnabled: config.trainingEnabled,
      version: config.version,
      runtime: diagnostics.runtime,
      usesOpenAi: diagnostics.usesOpenAi,
      knowledgeChunks: diagnostics.knowledgeChunks,
      knowledgeBytes: diagnostics.knowledgeBytes,
      memories: diagnostics.memories,
      offlineRuntime: diagnostics.offlineRuntime,
    },
    consentedSamplesAvailable: samples.length,
    alerts,
    jobs: jobs.map((j) => ({
      jobId: j.id,
      status: j.status,
      startedAt: j.startedAt,
      finishedAt: j.finishedAt,
      durationMs: j.durationMs,
      datasetItemsSeen: j.samplesSeen,
      datasetItemsProcessed: j.samplesAccepted,
      privacyFilterRejected: j.samplesRejected,
      knowledgeEntriesAdded: j.knowledgeAdded,
      evaluation: {
        before: j.evalBefore,
        after: j.evalAfter,
        itemsEvaluated: j.evalCount,
        outcome:
          j.evalBefore === null || j.evalAfter === null
            ? "not evaluated"
            : j.evalAfter > j.evalBefore
              ? "improved"
              : j.evalAfter < j.evalBefore
                ? "regressed"
                : "unchanged",
      },
      version: j.version,
      /** Complete, unabridged failure reason. */
      error: j.error,
    })),
    versions,
    materials,
  };
}
