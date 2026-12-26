/**
 * Server side of two-way Git sync (see `codron-gitsync.ts`). Stores one link
 * per workspace in `codronGitSync/<workspaceId>` (server-only collection),
 * creates repositories and webhooks with the owner's own connected account,
 * runs the sync script inside the workspace and receives push webhooks.
 */
import { adminDeleteDoc, adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import * as g from "./codron-gitsync";

const docPath = (wsId: string) => `codronGitSync/${wsId}`;
const nowIso = () => new Date().toISOString();

type Stored = g.GitSyncConfig & { ownerUid: string; hookSecret?: string; syncingUntil?: string };

export async function readSync(wsId: string): Promise<Stored | null> {
  const row = (await adminGetDoc(docPath(wsId)).catch(() => null)) as Record<string, any> | null;
  if (!row || !g.gitProvider(String(row.provider))) return null;
  return row as Stored;
}

/** What the website and app may see (never the webhook secret). */
export function publicSync(s: Stored | null) {
  if (!s) return { linked: false as const };
  const info = g.gitProvider(s.provider)!;
  return {
    linked: true as const,
    provider: s.provider,
    providerName: info.name,
    repo: s.repo,
    host: s.host,
    branch: s.branch,
    auto: s.auto !== false,
    live: Boolean(s.webhookId),
    pendingPull: Boolean(s.pendingPull),
    url: g.branchUrl(s.provider, s.repo, s.host, s.branch),
    connectedAt: s.connectedAt,
    lastSync: s.lastSync
      ? { ...s.lastSync, summary: g.syncSummary(s.lastSync.result, info.name) }
      : null,
  };
}

async function credentials(uid: string, provider: g.GitProvider) {
  const accounts = await import("./codron-accounts.server");
  const info = g.gitProvider(provider)!;
  const env = await accounts.accountEnv(uid, info.account);
  if (!env) throw new Error(`Connect your ${info.name} account in BQ-Codron settings first.`);
  return { env, redact: (t: string) => accounts.redactSecrets(t, env) };
}

function apiBase(provider: g.GitProvider, host: string) {
  if (provider === "github") return host === "github.com" ? "https://api.github.com" : `https://${host}/api/v3`;
  if (provider === "gitlab") return `https://${host}/api/v4`;
  return "https://api.bitbucket.org/2.0";
}

function apiHeaders(provider: g.GitProvider, env: Record<string, string>): Record<string, string> {
  if (provider === "github")
    return { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "BQ-Codron" };
  if (provider === "gitlab") return { "PRIVATE-TOKEN": env.GITLAB_TOKEN ?? "" };
  const basic = Buffer.from(`${env.BITBUCKET_EMAIL ?? ""}:${env.BITBUCKET_TOKEN ?? ""}`).toString("base64");
  return { Authorization: `Basic ${basic}`, Accept: "application/json" };
}

async function api(
  provider: g.GitProvider,
  host: string,
  env: Record<string, string>,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ ok: boolean; status: number; json: any }> {
  const res = await fetch(`${apiBase(provider, host)}${path}`, {
    method: init.method ?? "GET",
    headers: { ...apiHeaders(provider, env), "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!res) return { ok: false, status: 0, json: null };
  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, json };
}

/** Create a new repository in the person's own account; returns its path. */
async function createRepo(
  provider: g.GitProvider,
  host: string,
  env: Record<string, string>,
  name: string,
  isPrivate: boolean,
  bitbucketWorkspace?: string,
): Promise<string> {
  const info = g.gitProvider(provider)!;
  if (provider === "github") {
    const r = await api(provider, host, env, "/user/repos", {
      method: "POST",
      body: { name, private: isPrivate, auto_init: false, description: "Built with BQ-Codron" },
    });
    if (r.ok && r.json?.full_name) return String(r.json.full_name);
    if (r.status === 422) throw new Error("You already have a GitHub repository with that name. Pick another name or link the existing one.");
  } else if (provider === "gitlab") {
    const r = await api(provider, host, env, "/projects", {
      method: "POST",
      body: { name, path: name, visibility: isPrivate ? "private" : "public", initialize_with_readme: false },
    });
    if (r.ok && r.json?.path_with_namespace) return String(r.json.path_with_namespace);
    if (r.status === 400) throw new Error("You already have a GitLab project with that name. Pick another name or link the existing one.");
  } else if (provider === "bitbucket") {
    const ws = String(bitbucketWorkspace ?? "").trim();
    if (!/^[A-Za-z0-9._-]{1,62}$/.test(ws)) throw new Error("Enter the Bitbucket workspace the repository should go in.");
    const r = await api(provider, host, env, `/repositories/${ws}/${name}`, {
      method: "POST",
      body: { scm: "git", is_private: isPrivate },
    });
    if (r.ok && r.json?.full_name) return String(r.json.full_name);
    if (r.status === 400) throw new Error("That Bitbucket repository already exists. Pick another name or link the existing one.");
  }
  throw new Error(`${info.name} didn't create the repository. Check that your token is allowed to create repositories.`);
}

function hookUrl(wsId: string) {
  const base = (process.env["PUBLIC_SITE_URL"] || "https://bqsqwadai.com").replace(/\/$/, "");
  return `${base}/api/public/codron-git-hook?ws=${encodeURIComponent(wsId)}`;
}

/** Ask the host to tell us about pushes. Best effort: sync still works without it. */
async function createHook(
  provider: g.GitProvider,
  host: string,
  env: Record<string, string>,
  repo: string,
  wsId: string,
  secret: string,
): Promise<string | undefined> {
  const url = hookUrl(wsId);
  if (provider === "github") {
    const r = await api(provider, host, env, `/repos/${repo}/hooks`, {
      method: "POST",
      body: { name: "web", active: true, events: ["push"], config: { url, content_type: "json", secret, insecure_ssl: "0" } },
    });
    return r.ok && r.json?.id ? String(r.json.id) : undefined;
  }
  if (provider === "gitlab") {
    const r = await api(provider, host, env, `/projects/${encodeURIComponent(repo)}/hooks`, {
      method: "POST",
      body: { url, push_events: true, token: secret, enable_ssl_verification: true },
    });
    return r.ok && r.json?.id ? String(r.json.id) : undefined;
  }
  if (provider === "bitbucket") {
    const r = await api(provider, host, env, `/repositories/${repo}/hooks`, {
      method: "POST",
      body: { description: "BQ-Codron sync", url, active: true, secret, events: ["repo:push"] },
    });
    return r.ok && r.json?.uuid ? String(r.json.uuid) : undefined;
  }
  return undefined;
}

async function deleteHook(s: Stored, env: Record<string, string>) {
  if (!s.webhookId) return;
  const p =
    s.provider === "github"
      ? `/repos/${s.repo}/hooks/${s.webhookId}`
      : s.provider === "gitlab"
        ? `/projects/${encodeURIComponent(s.repo)}/hooks/${s.webhookId}`
        : `/repositories/${s.repo}/hooks/${encodeURIComponent(s.webhookId)}`;
  await api(s.provider, s.host, env, p, { method: "DELETE" }).catch(() => undefined);
}

export async function connectSync(
  uid: string,
  wsId: string,
  input: {
    provider: string;
    repo?: string;
    create?: boolean;
    name?: string;
    private?: boolean;
    branch?: string;
    host?: string;
    bitbucketWorkspace?: string;
    workspaceName?: string;
  },
) {
  const info = g.gitProvider(input.provider);
  if (!info) throw new Error("Choose GitHub, GitLab, Bitbucket or another Git host.");
  const branch = g.cleanBranch(input.branch);
  if (!branch) throw new Error("That branch name isn't valid.");
  const { env } = await credentials(uid, info.id);
  let repoPath: string;
  let host = info.defaultHost;
  if (input.create) {
    if (!info.canCreate) throw new Error("Create the repository on your Git host first, then link it here.");
    const name = g.suggestRepoName(input.name || input.workspaceName || "");
    host = (input.host || info.defaultHost).toLowerCase();
    repoPath = await createRepo(info.id, host, env, name, input.private !== false, input.bitbucketWorkspace);
  } else {
    const n = g.normalizeRepo(info.id, input.repo ?? "", input.host);
    if (!n) throw new Error(`Enter the repository as ${info.repoHint}.`);
    repoPath = n.path;
    host = n.host;
  }
  const old = await readSync(wsId);
  if (old) await deleteHook(old, (await credentials(uid, old.provider).catch(() => ({ env: {} }))).env);
  const secret = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const webhookId = info.liveUpdates ? await createHook(info.id, host, env, repoPath, wsId, secret) : undefined;
  const stored: Stored = {
    ownerUid: uid,
    provider: info.id,
    repo: repoPath,
    host,
    branch,
    auto: true,
    connectedAt: nowIso(),
    pendingPull: false,
    lastSync: null,
    ...(webhookId ? { webhookId, hookSecret: secret } : {}),
  };
  await adminSetDoc(docPath(wsId), stored as never, false);
  const result = await syncNow(uid, wsId, "first sync").catch((e) => ({ error: String(e?.message ?? e) }));
  return { ...publicSync(await readSync(wsId)), firstSync: result };
}

export async function disconnectSync(uid: string, wsId: string) {
  const s = await readSync(wsId);
  if (!s) return { linked: false };
  const creds = await credentials(uid, s.provider).catch(() => null);
  if (creds) await deleteHook(s, creds.env);
  await adminDeleteDoc(docPath(wsId));
  return { linked: false };
}

export async function setAuto(wsId: string, auto: boolean) {
  const s = await readSync(wsId);
  if (!s) throw new Error("This workspace isn't linked to a repository yet.");
  await adminSetDoc(docPath(wsId), { auto });
  return publicSync({ ...s, auto });
}

/** Run one sync in the (woken) workspace. Free: it's the person's own repository. */
export async function syncNow(uid: string, wsId: string, reason: string) {
  const s = await readSync(wsId);
  if (!s) throw new Error("This workspace isn't linked to a repository yet.");
  if (s.syncingUntil && Date.parse(s.syncingUntil) > Date.now())
    return { ...publicSync(s), busy: true };
  await adminSetDoc(docPath(wsId), { syncingUntil: new Date(Date.now() + 3 * 60_000).toISOString() });
  try {
    const { env, redact } = await credentials(uid, s.provider);
    const ws = await import("./codron-workspace.server");
    const dt = await import("./daytona.server");
    const { toolbox } = await ws.openWorkspace(uid, wsId);
    const script = g.syncScript({
      provider: s.provider,
      path: s.repo,
      host: s.host,
      branch: s.branch,
      message: reason === "after task" ? "BQ-Codron: changes from the latest task" : "BQ-Codron update",
    });
    const r = await dt.execCommand(toolbox, script, { timeoutSec: 240, env });
    const result = g.parseSync(redact(r.output));
    const lastSync = { at: nowIso(), reason, result };
    await adminSetDoc(docPath(wsId), { lastSync: lastSync as never, pendingPull: false, syncingUntil: "" });
    if (result.conflictBranch) {
      const access = await import("./codron-access.server");
      void access
        .logActivity(wsId, { uid, name: "BQ-Codron" }, "settings_changed", `Git sync kept a copy on ${result.conflictBranch}`)
        .catch(() => undefined);
    }
    return { ...publicSync({ ...s, lastSync, pendingPull: false }), result };
  } catch (e) {
    await adminSetDoc(docPath(wsId), { syncingUntil: "" }).catch(() => undefined);
    throw e;
  }
}

/** After a BQ-Codron task: push new work (and pull anything waiting). Never throws. */
export async function autoSyncAfterTask(uid: string, wsId: string) {
  const s = await readSync(wsId).catch(() => null);
  if (!s || s.auto === false) return;
  await syncNow(uid, wsId, "after task").catch(() => undefined);
}

/** Before a task starts: bring in changes pushed to the repository meanwhile. Never throws. */
export async function pullBeforeTask(uid: string, wsId: string) {
  const s = await readSync(wsId).catch(() => null);
  if (!s || s.auto === false) return;
  // Hosts without webhooks are always checked; others only when a push arrived.
  if (s.webhookId && !s.pendingPull) return;
  await Promise.race([
    syncNow(uid, wsId, "before task").catch(() => undefined),
    new Promise((r) => setTimeout(r, 60_000)),
  ]);
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Webhook from GitHub, GitLab or Bitbucket. Returns an HTTP status. */
export async function handleHook(wsId: string, headers: Headers, raw: string): Promise<number> {
  const s = await readSync(wsId).catch(() => null);
  if (!s?.hookSecret) return 404;
  let ok = false;
  const gl = headers.get("x-gitlab-token");
  if (gl) ok = safeEqual(gl, s.hookSecret);
  else {
    const sig = headers.get("x-hub-signature-256") ?? headers.get("x-hub-signature") ?? "";
    const expected = `sha256=${await hmacHex(s.hookSecret, raw)}`;
    ok = safeEqual(sig, expected);
  }
  if (!ok) return 401;
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return 400;
  }
  const branch = g.hookBranch(body);
  if (!branch || branch !== s.branch || g.hookFromBqCodron(body)) return 202;
  await adminSetDoc(docPath(wsId), { pendingPull: true });
  // Pull straight away only when the workspace is already awake, so a push never
  // wakes (and bills) a paused workspace. Paused ones pull when work starts.
  try {
    const wsRow = (await adminGetDoc(`codronWorkspaces/${wsId}`)) as Record<string, any> | null;
    const dt = await import("./daytona.server");
    const sb = wsRow?.sandboxId ? await dt.getSandbox(String(wsRow.sandboxId)) : null;
    if (sb && ["started", "running"].includes(String((sb as any).state ?? "").toLowerCase()))
      await syncNow(s.ownerUid, wsId, "pushed to the repository");
  } catch {
    /* stays pending */
  }
  return 200;
}
