/**
 * BQ-Codron coding workspaces: ownership records, sandbox lifecycle and
 * prepaid compute billing. Every user action passes through `openWorkspace`,
 * which verifies ownership and makes sure running time is paid before the
 * sandbox is touched.
 */
import { adminGetDoc, adminSetDoc, adminQuery, adminDeleteDoc } from "@/lib/firebase-admin.server";
import { spendCredits, getBalance, refundCredits } from "@/lib/credits.server";
import { readCodronPricing } from "@/lib/codron-pricing.server";
import {
  CODRON_AUTO_STOP_MINUTES,
  CODRON_BILLING_BLOCK_MINUTES,
  CODRON_TEMPLATES,
  SIZE_PRICE_KEY,
  type CodronWorkspaceSize,
} from "@/lib/codron-pricing";
import * as daytona from "@/lib/daytona.server";

export const CODRON_FEATURE = "codron_workspace";
const MAX_WORKSPACES_PER_USER = 10;

export type CodronWorkspace = {
  id: string;
  uid: string;
  name: string;
  size: CodronWorkspaceSize;
  template: string;
  sandboxId: string;
  status: "ready" | "stopped" | "error";
  createdAt: string;
  lastActiveAt: string;
  paidUntil: string;
  creditsSpent: number;
  /** A30: owner's folder label ("" = none). */
  folder?: string;
  /** A29: set while the workspace is in Trash (restorable for 30 days). */
  trashedAt?: string;
};

const path = (id: string) => `codronWorkspaces/${id}`;
const nowIso = () => new Date().toISOString();

function toWorkspace(row: Record<string, unknown> | null, id: string): CodronWorkspace | null {
  if (!row) return null;
  return {
    id,
    uid: String(row.uid ?? ""),
    name: String(row.name ?? "Workspace"),
    size: (["standard", "performance", "gpu"].includes(String(row.size))
      ? row.size
      : "standard") as CodronWorkspaceSize,
    template: String(row.template ?? "blank"),
    sandboxId: String(row.sandboxId ?? ""),
    status: (["ready", "stopped", "error"].includes(String(row.status))
      ? row.status
      : "ready") as CodronWorkspace["status"],
    createdAt: String(row.createdAt ?? ""),
    lastActiveAt: String(row.lastActiveAt ?? ""),
    paidUntil: String(row.paidUntil ?? ""),
    creditsSpent: Number(row.creditsSpent ?? 0),
    folder: typeof row.folder === "string" ? row.folder : "",
    trashedAt: typeof row.trashedAt === "string" ? row.trashedAt : "",
  };
}

/** A30: rename a workspace or move it to a folder without waking the machine. Owner only. */
export async function organizeWorkspace(
  uid: string,
  id: string,
  input: { name?: string; folder?: string },
) {
  const ws = await getOwned(uid, id);
  const { cleanFolder } = await import("@/lib/codron-list");
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!name) throw new Error("Give the workspace a name.");
    patch.name = name;
  }
  if (input.folder !== undefined) patch.folder = cleanFolder(input.folder);
  if (!Object.keys(patch).length) return { workspace: ws };
  await adminSetDoc(path(id), patch);
  return { workspace: { ...ws, ...patch } as CodronWorkspace };
}

export async function listWorkspaces(uid: string): Promise<CodronWorkspace[]> {
  return (await listAllOwned(uid)).filter((w) => !w.trashedAt);
}

async function listAllOwned(uid: string): Promise<CodronWorkspace[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "codronWorkspaces" }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    limit: 80,
  });
  return rows
    .map((r) => toWorkspace(r, String(r.id))!)
    .filter(Boolean)
    .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
}

/** Load several workspaces by id (for workspaces shared with the caller). */
export async function listWorkspacesByIds(ids: string[]): Promise<CodronWorkspace[]> {
  const out: CodronWorkspace[] = [];
  for (const id of ids.slice(0, 100)) {
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) continue;
    const ws = toWorkspace(await adminGetDoc(path(id)).catch(() => null), id);
    if (ws && !ws.trashedAt) out.push(ws);
  }
  return out.sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
}

/** Workspace record for its owner, without waking the machine. */
export function getWorkspaceMeta(uid: string, id: string) {
  return getOwned(uid, id);
}

async function getOwned(uid: string, id: string, allowTrashed = false): Promise<CodronWorkspace> {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new Error("Workspace not found.");
  const ws = toWorkspace(await adminGetDoc(path(id)), id);
  if (!ws || ws.uid !== uid) throw new Error("Workspace not found.");
  if (ws.trashedAt && !allowTrashed)
    throw new Error("This workspace is in Trash. Restore it to keep working.");
  return ws;
}

/** Charge credits for a BQ-Codron operation (idempotent by requestId). */
export async function chargeCodron(
  uid: string,
  credits: number,
  note: string,
  requestId: string,
  metadata: Record<string, unknown> = {},
) {
  if (!(credits > 0)) return;
  await spendCredits({
    uid,
    feature: CODRON_FEATURE,
    credits,
    note,
    type: "usage",
    requestId,
    metadata,
  });
}

/**
 * Prepay running time so that the sandbox (which auto-stops after
 * CODRON_AUTO_STOP_MINUTES of inactivity) can never run on unpaid time.
 */
async function ensurePaid(ws: CodronWorkspace): Promise<CodronWorkspace> {
  const pricing = await readCodronPricing();
  const price = pricing.items[SIZE_PRICE_KEY[ws.size]];
  if (!price.enabled) throw new Error(`${price.label} is currently unavailable.`);
  const now = Date.now();
  const needUntil = now + CODRON_AUTO_STOP_MINUTES * 60_000;
  let paidUntil = Math.max(Date.parse(ws.paidUntil || "") || 0, now);
  let blocks = 0;
  while (paidUntil < needUntil) {
    paidUntil += CODRON_BILLING_BLOCK_MINUTES * 60_000;
    blocks++;
  }
  if (blocks > 0) {
    const credits = blocks * CODRON_BILLING_BLOCK_MINUTES * price.credits;
    const blockStart = Math.max(Date.parse(ws.paidUntil || "") || 0, now);
    await chargeCodron(
      ws.uid,
      credits,
      `BQ-Codron ${ws.size} workspace — ${blocks * CODRON_BILLING_BLOCK_MINUTES} min`,
      `codron:${ws.id}:compute:${Math.floor(blockStart / 60_000)}`,
      { workspaceId: ws.id, minutes: blocks * CODRON_BILLING_BLOCK_MINUTES },
    );
    // Machine running time counts towards the running task's credit limit.
    const session = await import("@/lib/codron-session.server");
    await session.addComputeCredits(ws.id, credits).catch(() => null);
    ws = {
      ...ws,
      paidUntil: new Date(paidUntil).toISOString(),
      creditsSpent: ws.creditsSpent + credits,
    };
  }
  ws = { ...ws, lastActiveAt: nowIso(), status: "ready" };
  await adminSetDoc(path(ws.id), {
    paidUntil: ws.paidUntil,
    lastActiveAt: ws.lastActiveAt,
    creditsSpent: ws.creditsSpent,
    status: "ready",
  });
  return ws;
}

/** Ownership check + prepaid billing + running sandbox. */
export async function openWorkspace(
  uid: string,
  id: string,
): Promise<{ ws: CodronWorkspace; toolbox: string }> {
  let ws = await getOwned(uid, id);
  ws = await ensurePaid(ws);
  // A16: a sandbox that is slow or briefly unreachable while waking up gets retried.
  const { withBackoff } = await import("./codron-retry");
  const sandboxId = ws.sandboxId;
  const toolbox = await withBackoff(() => daytona.ensureRunning(sandboxId), {
    attempts: 3,
    baseMs: 1500,
    retryIf: (e) => !/could not start/i.test(e instanceof Error ? e.message : ""),
  });
  return { ws, toolbox };
}

export async function createWorkspace(
  uid: string,
  input: { name: string; template: string; size?: CodronWorkspaceSize; copyFrom?: string },
) {
  if (!daytona.sandboxConfigured()) throw new daytona.SandboxUnavailableError();
  // A28: duplicate — only the owner can copy a workspace; it keeps the template and size.
  const source = input.copyFrom ? await getOwned(uid, input.copyFrom) : null;
  if (source) {
    input = {
      name: input.name.trim() || `Copy of ${source.name}`.slice(0, 80),
      template: source.template,
      size: source.size,
    };
  }
  const existing = await listWorkspaces(uid);
  if (existing.length >= MAX_WORKSPACES_PER_USER) {
    throw new Error(
      `You can keep up to ${MAX_WORKSPACES_PER_USER} workspaces. Delete one to create another.`,
    );
  }
  const template = CODRON_TEMPLATES.find((t) => t.id === input.template) ?? CODRON_TEMPLATES[0]!;
  const size = input.size ?? template.size;
  const pricing = await readCodronPricing();
  const minute = pricing.items[SIZE_PRICE_KEY[size]];
  if (!minute.enabled) throw new Error(`${minute.label} is currently unavailable.`);
  const setupCredits = pricing.items.workspace_create.credits;
  const firstBlock = CODRON_BILLING_BLOCK_MINUTES * minute.credits;
  const balance = await getBalance(uid);
  if (Number(balance.total ?? 0) < setupCredits + firstBlock) {
    throw new Error(
      `You need at least ${(setupCredits + firstBlock).toFixed(1)} credits to start a workspace.`,
    );
  }
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  await chargeCodron(
    uid,
    setupCredits,
    `BQ-Codron workspace setup (${template.label})`,
    `codron:${id}:create`,
    { workspaceId: id },
  );
  let sandbox: daytona.DaytonaSandbox;
  const { snapshotForTemplate } = await import("@/lib/codron-runtime.server");
  const snapshot = await snapshotForTemplate(template.id).catch(() => undefined);
  try {
    sandbox = await daytona.createSandbox({
      snapshot,
      name: `bq-codron-${id}`,
      size,
      labels: { app: "bq-sqwad-ai", feature: "codron", owner: uid.slice(0, 40), workspace: id },
      autoStopMinutes: CODRON_AUTO_STOP_MINUTES,
    });
  } catch (error) {
    await refundCredits({
      uid,
      credits: setupCredits,
      feature: CODRON_FEATURE,
      reference: `codron:${id}:create`,
      note: "Refund — workspace could not be created.",
    }).catch(() => undefined);
    throw error;
  }
  const created = nowIso();
  let ws: CodronWorkspace = {
    id,
    uid,
    name: input.name.trim().slice(0, 80) || template.label,
    size,
    template: template.id,
    sandboxId: sandbox.id,
    status: "ready",
    createdAt: created,
    lastActiveAt: created,
    paidUntil: "",
    creditsSpent: setupCredits,
  };
  await adminSetDoc(path(id), { ...ws }, false);
  ws = await ensurePaid(ws);
  const toolbox = await daytona.ensureRunning(ws.sandboxId);
  await daytona.execCommand(toolbox, `mkdir -p ${daytona.WORKSPACE_ROOT}`, {
    cwd: "/home/daytona",
    timeoutSec: 20,
  });
  if (source) {
    const copied = await copyWorkspaceFiles(uid, source.id, toolbox).then(
      () => true,
      (e: unknown) => {
        console.error("[codron] duplicate copy failed", e instanceof Error ? e.message : e);
        return false;
      },
    );
    await daytona.execBackground(
      toolbox,
      copied
        ? `${DUPLICATE_SETUP}; echo "[setup finished]"`
        : `${template.setup}; echo "[setup finished]"`,
      `${daytona.WORKSPACE_ROOT}/.codron-setup.log`,
    );
    return {
      workspace: ws,
      notice: copied
        ? `Copied ${source.name}. Dependencies are installing in the background.`
        : "The new workspace is ready, but the files could not be copied. Try Download ZIP on the original and upload it here.",
    };
  }
  // Template setup (installs, engine downloads) runs in the background so the
  // workspace opens immediately; progress is written to .codron-setup.log.
  await daytona.execBackground(
    toolbox,
    `${template.setup}; echo "[setup finished]"`,
    `${daytona.WORKSPACE_ROOT}/.codron-setup.log`,
  );
  return { workspace: ws };
}

export async function stopWorkspace(uid: string, id: string) {
  const ws = await getOwned(uid, id);
  await daytona.stopSandbox(ws.sandboxId).catch(() => undefined);
  await adminSetDoc(path(id), { status: "stopped", lastActiveAt: nowIso() });
}

/** A29: "Delete" moves the workspace to Trash: the machine stops, files stay for 30 days. */
export async function deleteWorkspace(uid: string, id: string) {
  const ws = await getOwned(uid, id);
  await daytona.stopSandbox(ws.sandboxId).catch(() => undefined);
  // The published site goes offline with it (its record and versions stay).
  const pub = await import("@/lib/codron-publish.server");
  await pub.unpublishSite(uid, id).catch(() => undefined);
  await adminSetDoc(path(id), { trashedAt: nowIso(), status: "stopped" });
}

/** Removes a workspace and its machine for good (from Trash, or when 30 days are up). */
export async function deleteWorkspaceForever(uid: string, id: string) {
  const ws = await getOwned(uid, id, true);
  await daytona.deleteSandbox(ws.sandboxId).catch(() => undefined);
  await adminDeleteDoc(path(id));
  await adminDeleteDoc(`codronSessions/${id}`).catch(() => undefined);
  const access = await import("@/lib/codron-access.server");
  await access.removeAllAccess(id).catch(() => undefined);
}

/** A29: workspaces in Trash, newest first. Expired ones are removed on the way. */
export async function listTrash(uid: string) {
  const { isTrashExpired, trashDaysLeft } = await import("@/lib/codron-trash");
  const now = Date.now();
  const out: Array<CodronWorkspace & { daysLeft: number }> = [];
  for (const ws of await listAllOwned(uid)) {
    if (!ws.trashedAt) continue;
    if (isTrashExpired(ws.trashedAt, now)) {
      await deleteWorkspaceForever(uid, ws.id).catch(() => undefined);
      continue;
    }
    out.push({ ...ws, daysLeft: trashDaysLeft(ws.trashedAt, now) });
  }
  return out.sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? ""));
}

export async function restoreWorkspace(uid: string, id: string) {
  const ws = await getOwned(uid, id, true);
  if (!ws.trashedAt) return { workspace: ws };
  if ((await listWorkspaces(uid)).length >= MAX_WORKSPACES_PER_USER)
    throw new Error(
      `You can keep up to ${MAX_WORKSPACES_PER_USER} workspaces. Delete one to restore this one.`,
    );
  await adminSetDoc(path(id), { trashedAt: "", lastActiveAt: nowIso() });
  return { workspace: { ...ws, trashedAt: "" } };
}

/** Ownership check without starting the machine or charging (for read-only status calls). */
export async function assertOwned(uid: string, id: string) {
  await getOwned(uid, id);
}

/** Reinstall dependencies after a duplicate (they are not copied, to keep it fast). */
const DUPLICATE_SETUP = [
  "cd " + daytona.WORKSPACE_ROOT,
  "if [ -f bun.lockb ] || [ -f bun.lock ]; then (bun install || npm install); elif [ -f pnpm-lock.yaml ]; then (pnpm install || npm install); elif [ -f yarn.lock ]; then (yarn install || npm install); elif [ -f package.json ]; then npm install; fi",
  "if [ -f requirements.txt ]; then pip install -r requirements.txt; fi",
].join("; ");

/**
 * A28: copy a workspace's files (history included, dependencies and build
 * caches left out) into a new machine. Max 25 MB packed.
 */
async function copyWorkspaceFiles(uid: string, sourceId: string, target: string) {
  const { ws, toolbox } = await openWorkspace(uid, sourceId);
  const out = `/tmp/codron-copy-${ws.id}.tgz`;
  const script = `python3 - <<'PY'
import os, tarfile
root = ${JSON.stringify(daytona.WORKSPACE_ROOT)}
skip = {"node_modules", ".venv", "__pycache__", ".codron-logs", "dist", ".next", ".output", "build", ".cache"}
def keep(t):
    parts = t.name.split("/")
    return None if any(p in skip for p in parts) else t
with tarfile.open(${JSON.stringify(out)}, "w:gz") as z:
    for name in os.listdir(root):
        if name in skip: continue
        z.add(os.path.join(root, name), arcname=name, filter=keep)
print(os.path.getsize(${JSON.stringify(out)}))
PY`;
  const r = await daytona.execCommand(toolbox, script, { timeoutSec: 240 });
  if (r.exitCode !== 0) throw new Error("Could not package the project.");
  try {
    const file = await daytona.readFileBase64(toolbox, out);
    await daytona.writeFileBytes(
      target,
      "/tmp/codron-copy.tgz",
      Buffer.from(file.base64, "base64"),
    );
  } finally {
    await daytona.execCommand(toolbox, `rm -f ${out}`, { timeoutSec: 10 }).catch(() => undefined);
  }
  const x = await daytona.execCommand(
    target,
    `mkdir -p ${daytona.WORKSPACE_ROOT} && tar -xzf /tmp/codron-copy.tgz -C ${daytona.WORKSPACE_ROOT} && rm -f /tmp/codron-copy.tgz`,
    { cwd: "/home/daytona", timeoutSec: 180 },
  );
  if (x.exitCode !== 0) throw new Error("Could not unpack the copy.");
}

/** Zip the project (without dependencies/build caches) and return it for download. */
export async function downloadZip(uid: string, id: string) {
  const { ws, toolbox } = await openWorkspace(uid, id);
  const out = `/tmp/codron-${ws.id}.zip`;
  const script = `python3 - <<'PY'
import os, zipfile
root = ${JSON.stringify(daytona.WORKSPACE_ROOT)}
skip = {"node_modules", ".git", ".venv", "__pycache__", "tools", ".codron-logs"}
with zipfile.ZipFile(${JSON.stringify(out)}, "w", zipfile.ZIP_DEFLATED) as z:
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in skip]
        for f in files:
            p = os.path.join(d, f)
            if os.path.getsize(p) < 50 * 1024 * 1024:
                z.write(p, os.path.relpath(p, root))
print(os.path.getsize(${JSON.stringify(out)}))
PY`;
  const r = await daytona.execCommand(toolbox, script, { timeoutSec: 180 });
  if (r.exitCode !== 0) throw new Error("Could not package the project.");
  const file = await daytona.readFileBase64(toolbox, out);
  await daytona.execCommand(toolbox, `rm -f ${out}`, { timeoutSec: 10 }).catch(() => undefined);
  const safeName = ws.name.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "project";
  return { filename: `${safeName}.zip`, base64: file.base64, bytes: file.bytes };
}

export async function createPreview(uid: string, id: string, port: number) {
  const { ws } = await openWorkspace(uid, id);
  const pricing = await readCodronPricing();
  const price = pricing.items.preview_link;
  if (!price.enabled) throw new Error("Live previews are currently unavailable.");
  const hour = Math.floor(Date.now() / 3_600_000);
  await chargeCodron(
    uid,
    price.credits,
    `BQ-Codron live preview (port ${port})`,
    `codron:${id}:preview:${port}:${hour}`,
    { workspaceId: id, port },
  );
  const { withBackoff } = await import("./codron-retry");
  return withBackoff(() => daytona.previewUrl(ws.sandboxId, port, 3600), {
    attempts: 3,
    baseMs: 1000,
  });
}
