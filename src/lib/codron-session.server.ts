/**
 * BQ-Codron task sessions: the server-side record of one workspace's agent
 * conversation, task list and autopilot state. Keeping this on the server lets
 * a long task continue in bounded, billed segments (from the browser, the
 * Android app or the background runner) and lets any device see progress.
 */
import type { UIMessage } from "ai";
import { adminGetDoc, adminSetDoc, adminUpdateAtomic } from "@/lib/firebase-admin.server";

export type CodronTaskStatus =
  | "idle"
  | "running"
  | "waiting_user"
  | "needs_account"
  | "done"
  | "stopped"
  | "out_of_credits"
  | "budget_reached"
  | "time_up"
  | "error";

export type CodronTodo = { text: string; done: boolean };

export type CodronSession = {
  workspaceId: string;
  uid: string;
  status: CodronTaskStatus;
  autopilot: boolean;
  goal: string;
  startedAt: string;
  deadline: string;
  maxCredits: number;
  creditsUsed: number;
  /** Part of creditsUsed that came from workspace running time. */
  computeCredits: number;
  segments: number;
  steps: number;
  todo: CodronTodo[];
  statusLine: string;
  pendingAccount: { service: string; reason: string; alternative: string } | null;
  question: string;
  /** Secret the agent asked the user to add, if any. */
  pendingSecret: { name: string; reason: string } | null;
  /** Follow-up ideas from the last finished task. */
  suggestions: string[];
  /** Plan mode: the last reply is a plan waiting for the user to press Build. */
  planPending: boolean;
  /** Who started the current task (owner, a shared member, or a team via its AI). */
  startedBy: string;
  startedByName: string;
  leaseOwner: string;
  leaseUntil: string;
  heartbeatAt: string;
  updatedAt: string;
  messages: UIMessage[];
};

/** Hard ceiling for one autopilot task; the user picks up to this many hours. */
export const CODRON_MAX_AUTOPILOT_HOURS = 24;
export const CODRON_DEFAULT_AUTOPILOT_HOURS = 10;
const STORED_MESSAGES = 60;
const MAX_STORED_CHARS = 700_000;

const path = (workspaceId: string) => `codronSessions/${workspaceId}`;
const nowIso = () => new Date().toISOString();

function parseMessages(raw: unknown): UIMessage[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as UIMessage[]) : [];
  } catch {
    return [];
  }
}

function toSession(
  row: Record<string, unknown> | null,
  workspaceId: string,
  uid: string,
): CodronSession {
  const r = row ?? {};
  const pa = r.pendingAccount as CodronSession["pendingAccount"];
  return {
    workspaceId,
    uid: String(r.uid ?? uid),
    status: String(r.status ?? "idle") as CodronTaskStatus,
    autopilot: Boolean(r.autopilot),
    goal: String(r.goal ?? ""),
    startedAt: String(r.startedAt ?? ""),
    deadline: String(r.deadline ?? ""),
    maxCredits: Number(r.maxCredits ?? 0),
    creditsUsed: Number(r.creditsUsed ?? 0),
    computeCredits: Number(r.computeCredits ?? 0),
    segments: Number(r.segments ?? 0),
    steps: Number(r.steps ?? 0),
    todo: Array.isArray(r.todo)
      ? (r.todo as CodronTodo[]).map((t) => ({
          text: String(t?.text ?? ""),
          done: Boolean(t?.done),
        }))
      : [],
    statusLine: String(r.statusLine ?? ""),
    pendingAccount:
      pa && typeof pa === "object" && pa.service
        ? {
            service: String(pa.service),
            reason: String(pa.reason ?? ""),
            alternative: String(pa.alternative ?? ""),
          }
        : null,
    question: String(r.question ?? ""),
    pendingSecret:
      r.pendingSecret &&
      typeof r.pendingSecret === "object" &&
      (r.pendingSecret as { name?: unknown }).name
        ? {
            name: String((r.pendingSecret as { name: unknown }).name),
            reason: String((r.pendingSecret as { reason?: unknown }).reason ?? ""),
          }
        : null,
    suggestions: Array.isArray(r.suggestions)
      ? (r.suggestions as unknown[]).map(String).slice(0, 4)
      : [],
    planPending: r.planPending === true,
    startedBy: String(r.startedBy ?? ""),
    startedByName: String(r.startedByName ?? ""),
    leaseOwner: String(r.leaseOwner ?? ""),
    leaseUntil: String(r.leaseUntil ?? ""),
    heartbeatAt: String(r.heartbeatAt ?? ""),
    updatedAt: String(r.updatedAt ?? ""),
    messages: parseMessages(r.messagesJson),
  };
}

export async function readSession(uid: string, workspaceId: string): Promise<CodronSession> {
  const row = await adminGetDoc(path(workspaceId)).catch(() => null);
  const s = toSession(row, workspaceId, uid);
  if (row && s.uid !== uid) throw new Error("Workspace not found.");
  return s;
}

/** Session summary for clients (no message bodies). */
export function publicSession(s: CodronSession) {
  const { messages: _m, leaseOwner, leaseUntil, uid: _u, ...rest } = s;
  return {
    ...rest,
    working: Boolean(leaseOwner) && Date.parse(leaseUntil || "") > Date.now(),
    workingIn: leaseOwner,
  };
}

export async function patchSession(
  workspaceId: string,
  uid: string,
  patch: Partial<Omit<CodronSession, "messages">> & { messages?: UIMessage[] },
) {
  const { messages, ...rest } = patch;
  const data: Record<string, unknown> = { ...rest, uid, workspaceId, updatedAt: nowIso() };
  if (messages) data.messagesJson = serializeMessages(messages);
  await adminSetDoc(path(workspaceId), data as never);
}

export async function deleteSessionMessages(workspaceId: string, uid: string) {
  await patchSession(workspaceId, uid, {
    messages: [],
    status: "idle",
    autopilot: false,
    todo: [],
    statusLine: "",
    goal: "",
    pendingAccount: null,
    pendingSecret: null,
    suggestions: [],
    planPending: false,
    question: "",
    creditsUsed: 0,
    computeCredits: 0,
    segments: 0,
    steps: 0,
    leaseOwner: "",
    leaseUntil: "",
  });
}

const trimText = (v: unknown, n: number) => {
  if (typeof v !== "string") return v;
  return v.length > n ? `${v.slice(0, n)}\n…[${v.length - n} more characters in the workspace]` : v;
};

/** Shrink tool payloads in older messages (for storage and for the model's context). */
export function compactMessages(
  messages: UIMessage[],
  keepFull: number,
  outputChars: number,
  inputChars: number,
): UIMessage[] {
  const cut = Math.max(0, messages.length - keepFull);
  return messages.map((m, i) => {
    if (i >= cut) return m;
    return {
      ...m,
      parts: m.parts.map((p) => {
        if (!p.type.startsWith("tool-")) return p;
        const tp = p as Record<string, unknown>;
        const input =
          tp.input && typeof tp.input === "object"
            ? Object.fromEntries(
                Object.entries(tp.input as Record<string, unknown>).map(([k, v]) => [
                  k,
                  trimText(v, inputChars),
                ]),
              )
            : tp.input;
        return { ...tp, input, output: trimText(tp.output, outputChars) } as typeof p;
      }),
    };
  });
}

/**
 * Drop large inline images before storing: attached images become a short
 * note and screenshot data in tool results is removed (the agent already saw it).
 */
export function stripInlineMedia(messages: UIMessage[]): UIMessage[] {
  return messages.map((m) => ({
    ...m,
    parts: m.parts.map((p) => {
      if (p.type === "file") {
        const url = String((p as { url?: unknown }).url ?? "");
        if (url.startsWith("data:") && url.length > 2_000)
          return { type: "text", text: "[An image was attached here]" } as unknown as typeof p;
        return p;
      }
      if (p.type.startsWith("tool-")) {
        const tp = p as Record<string, unknown>;
        const out = tp.output as Record<string, unknown> | undefined;
        if (
          out &&
          typeof out === "object" &&
          typeof out.image === "string" &&
          out.image.length > 2_000
        )
          return { ...tp, output: { ...out, image: "" } } as unknown as typeof p;
      }
      return p;
    }),
  }));
}

export function serializeMessages(messages: UIMessage[]): string {
  let list = compactMessages(stripInlineMedia(messages.slice(-STORED_MESSAGES)), 4, 2_000, 1_500);
  let json = JSON.stringify(list);
  while (json.length > MAX_STORED_CHARS && list.length > 2) {
    list = list.slice(Math.ceil(list.length / 4));
    json = JSON.stringify(list);
  }
  return json;
}

/**
 * Take the work lease so only one runner (browser stream, app stream or the
 * background runner) drives the agent at a time. Returns false when another
 * owner holds an unexpired lease.
 */
export async function acquireLease(
  workspaceId: string,
  uid: string,
  owner: string,
  minutes: number,
): Promise<boolean> {
  return adminUpdateAtomic(path(workspaceId), (cur) => {
    const until = Date.parse(String(cur?.leaseUntil ?? "")) || 0;
    const holder = String(cur?.leaseOwner ?? "");
    // Never send an empty patch: without an update mask Firestore would replace the document.
    if (cur && String(cur.uid ?? uid) !== uid)
      return { patch: { leaseCheckedAt: nowIso() }, result: false };
    const seen = owner.startsWith("client:") ? { heartbeatAt: nowIso() } : {};
    if (holder && holder !== owner && until > Date.now())
      return { patch: { leaseCheckedAt: nowIso(), ...seen }, result: false };
    return {
      patch: {
        uid,
        workspaceId,
        leaseOwner: owner,
        leaseUntil: new Date(Date.now() + minutes * 60_000).toISOString(),
        ...seen,
      },
      result: true,
    };
  });
}

/** A browser or the app is open on this workspace (the background runner leaves it alone). */
export async function touchClient(workspaceId: string, uid: string) {
  await adminSetDoc(path(workspaceId), { uid, workspaceId, heartbeatAt: nowIso() } as never);
}

export async function releaseLease(workspaceId: string, owner: string) {
  await adminUpdateAtomic(path(workspaceId), (cur) => {
    if (String(cur?.leaseOwner ?? "") !== owner)
      return { patch: { leaseCheckedAt: nowIso() }, result: undefined };
    return { patch: { leaseOwner: "", leaseUntil: "" }, result: undefined };
  }).catch(() => undefined);
}

/** Atomically add credits to the task total and report whether the budget still allows more work. */
export async function addTaskCredits(
  workspaceId: string,
  credits: number,
  steps = 1,
): Promise<{ creditsUsed: number; maxCredits: number }> {
  return adminUpdateAtomic(path(workspaceId), (cur) => {
    const creditsUsed = Number(cur?.creditsUsed ?? 0) + Math.max(0, credits);
    const maxCredits = Number(cur?.maxCredits ?? 0);
    return {
      patch: { creditsUsed, steps: Number(cur?.steps ?? 0) + steps },
      result: { creditsUsed, maxCredits },
    };
  });
}

/** Statuses that mean "do not run any more agent work" for an in-flight segment. */
export const CODRON_HALT_STATUSES: ReadonlySet<CodronTaskStatus> = new Set([
  "stopped",
  "out_of_credits",
  "budget_reached",
  "time_up",
  "done",
]);

/**
 * Count workspace compute time against the running task's credit limit.
 * Only an active autopilot task is affected (no document is created for
 * workspaces without a task). Marks the task budget_reached when the limit is hit.
 */
export async function addComputeCredits(
  workspaceId: string,
  credits: number,
): Promise<{ creditsUsed: number; maxCredits: number; budgetReached: boolean } | null> {
  if (!(credits > 0)) return null;
  return adminUpdateAtomic(path(workspaceId), (cur) => {
    if (!cur || cur.autopilot !== true || String(cur.status ?? "") !== "running") {
      return { patch: { computeCheckedAt: nowIso() }, result: null };
    }
    const creditsUsed = Number(cur.creditsUsed ?? 0) + credits;
    const maxCredits = Number(cur.maxCredits ?? 0);
    const budgetReached = maxCredits > 0 && creditsUsed >= maxCredits;
    return {
      patch: {
        creditsUsed,
        computeCredits: Number(cur.computeCredits ?? 0) + credits,
        ...(budgetReached
          ? { status: "budget_reached", statusLine: "Paused: task credit limit reached." }
          : {}),
      },
      result: { creditsUsed, maxCredits, budgetReached },
    };
  });
}

/** Should the autopilot keep going? Returns the stop status, or null to continue. */
export function autopilotStopReason(
  s: Pick<CodronSession, "autopilot" | "status" | "deadline" | "maxCredits" | "creditsUsed">,
): CodronTaskStatus | null {
  if (!s.autopilot) return "idle";
  if (s.status !== "running") return s.status;
  if (s.deadline && Date.parse(s.deadline) <= Date.now()) return "time_up";
  if (s.maxCredits > 0 && s.creditsUsed >= s.maxCredits) return "budget_reached";
  return null;
}
