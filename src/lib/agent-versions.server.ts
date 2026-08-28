/**
 * BQ Sqwad AI Agent — versioning, regression gate and rollback (server only).
 *
 * Every accepted improvement writes an immutable snapshot of the Agent's
 * knowledge layer plus the measured evaluation score. Nothing is deployed
 * without an evaluation, and a version whose score regressed is rolled back
 * automatically and stored as "rejected" so the history stays truthful.
 *
 * Firestore: agentVersions/{id}
 */
import { adminListDocs, adminSetDoc } from "./firebase-admin.server";
import { getTraining, saveTraining, type KnowledgeEntry } from "./training.server";

const COLLECTION = "agentVersions";

export type AgentVersion = {
  id: string;
  version: number;
  createdAt: string;
  status: "deployed" | "archived" | "rejected";
  evalScore: number | null;
  evalBefore: number | null;
  knowledgeCount: number;
  jobId: string;
  note: string;
};

function decode(row: Record<string, unknown>): AgentVersion {
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  return {
    id: String(row.id ?? ""),
    version: Number(row.version) || 0,
    createdAt: String(row.createdAt ?? ""),
    status: (["deployed", "archived", "rejected"] as const).includes(row.status as never)
      ? (row.status as AgentVersion["status"])
      : "archived",
    evalScore: num(row.evalScore),
    evalBefore: num(row.evalBefore),
    knowledgeCount: Number(row.knowledgeCount) || 0,
    jobId: String(row.jobId ?? ""),
    note: String(row.note ?? ""),
  };
}

export async function listAgentVersions(limit = 12): Promise<AgentVersion[]> {
  const rows = await adminListDocs(COLLECTION).catch(() => [] as Array<Record<string, unknown>>);
  return rows
    .map((row) => decode(row))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Store a snapshot of the knowledge layer as a version record. */
export async function snapshotVersion(input: {
  version: number;
  knowledge: KnowledgeEntry[];
  status: AgentVersion["status"];
  evalScore: number | null;
  evalBefore: number | null;
  jobId: string;
  note: string;
}): Promise<AgentVersion> {
  const id = `v${input.version}_${Date.now().toString(36)}`;
  const record = {
    id,
    version: input.version,
    createdAt: new Date().toISOString(),
    status: input.status,
    evalScore: input.evalScore,
    evalBefore: input.evalBefore,
    knowledgeCount: input.knowledge.length,
    jobId: input.jobId,
    note: input.note.slice(0, 400),
    snapshot: JSON.stringify(input.knowledge).slice(0, 900_000),
  };
  await adminSetDoc(`${COLLECTION}/${id}`, record);
  // Any previously deployed version becomes archived.
  if (input.status === "deployed") {
    const others = await adminListDocs(COLLECTION).catch(() => [] as Array<Record<string, unknown>>);
    for (const row of others) {
      if (String(row.id ?? "") === id) continue;
      if (row.status === "deployed") {
        await adminSetDoc(`${COLLECTION}/${String(row.id)}`, { status: "archived" });
      }
    }
  }
  return decode(record);
}

/** Restore a stored snapshot. Returns the number of knowledge entries restored. */
export async function rollbackToVersion(id: string): Promise<{ restored: number; version: number }> {
  const rows = await adminListDocs(COLLECTION).catch(() => [] as Array<Record<string, unknown>>);
  const row = rows.find((r) => String(r.id ?? "") === id);
  if (!row) throw new Error("That Agent version no longer exists.");

  let knowledge: KnowledgeEntry[] = [];
  try {
    knowledge = JSON.parse(String(row.snapshot ?? "[]")) as KnowledgeEntry[];
  } catch {
    throw new Error("That version snapshot could not be read, so it was not restored.");
  }
  if (!Array.isArray(knowledge)) throw new Error("That version snapshot is invalid.");

  const training = await getTraining(true);
  await saveTraining({ ...training, knowledge });

  const version = Number(row.version) || 0;
  await adminSetDoc("config/bqAgent", { version, updatedAt: new Date().toISOString() });
  for (const other of rows) {
    if (other.status === "deployed" && String(other.id) !== id) {
      await adminSetDoc(`${COLLECTION}/${String(other.id)}`, { status: "archived" });
    }
  }
  await adminSetDoc(`${COLLECTION}/${id}`, { status: "deployed" });

  return { restored: knowledge.length, version };
}
