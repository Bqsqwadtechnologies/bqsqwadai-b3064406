/**
 * Two-way Git sync for BQ-Codron workspaces (client-safe, no secrets).
 *
 * A workspace can be linked to one repository on GitHub, GitLab, Bitbucket or
 * any other Git host. BQ-Codron then keeps both sides the same:
 * - after every BQ-Codron task, new work is committed and pushed;
 * - changes pushed to the repository (from a laptop, another tool or a pull
 *   request) are pulled in. GitHub, GitLab and Bitbucket tell us right away
 *   through a webhook; other hosts are checked whenever work starts.
 * When both sides changed the same lines, nothing is lost: the workspace
 * version is pushed to a separate `bq-codron/conflict-…` branch and the person
 * is told. Tokens only ever live in environment variables, never in scripts.
 * The Android app mirrors this file in `core/CodronGitSync.kt`.
 */
import { shq } from "./codron-devtools";

export type GitProvider = "github" | "gitlab" | "bitbucket" | "git";

export type GitProviderInfo = {
  id: GitProvider;
  name: string;
  /** Connected-account service that holds the token. */
  account: string;
  defaultHost: string;
  /** Can BQ-Codron create a new repository and a webhook for you? */
  canCreate: boolean;
  liveUpdates: boolean;
  repoHint: string;
};

export const GIT_PROVIDERS: GitProviderInfo[] = [
  {
    id: "github",
    name: "GitHub",
    account: "github",
    defaultHost: "github.com",
    canCreate: true,
    liveUpdates: true,
    repoHint: "owner/repository",
  },
  {
    id: "gitlab",
    name: "GitLab",
    account: "gitlab",
    defaultHost: "gitlab.com",
    canCreate: true,
    liveUpdates: true,
    repoHint: "group/project",
  },
  {
    id: "bitbucket",
    name: "Bitbucket",
    account: "bitbucket",
    defaultHost: "bitbucket.org",
    canCreate: true,
    liveUpdates: true,
    repoHint: "workspace/repository",
  },
  {
    id: "git",
    name: "Other Git host",
    account: "git",
    defaultHost: "",
    canCreate: false,
    liveUpdates: false,
    repoHint: "https://git.example.com/you/project.git",
  },
];

export function gitProvider(id: string): GitProviderInfo | null {
  return GIT_PROVIDERS.find((p) => p.id === id) ?? null;
}

export type GitSyncResult = {
  ok: boolean;
  pulled: number;
  pushed: number;
  merged: boolean;
  conflictBranch: string | null;
  head: string;
  error: "fetch" | "push" | null;
};

export type GitSyncConfig = {
  provider: GitProvider;
  /** owner/name for the big hosts; full https URL for "git". */
  repo: string;
  host: string;
  branch: string;
  auto: boolean;
  webhookId?: string;
  pendingPull?: boolean;
  connectedAt: string;
  lastSync?: { at: string; reason: string; result: GitSyncResult } | null;
};

const SAFE_PATH = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+){1,4}$/;
const SAFE_BRANCH = /^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]{1,100}$/;

export function cleanBranch(raw: string | undefined): string | null {
  const b = String(raw ?? "main").trim() || "main";
  return SAFE_BRANCH.test(b) && !b.endsWith("/") && !b.endsWith(".lock") ? b : null;
}

/** Normalise what a person typed into a repository path and host, or null when it isn't valid. */
export function normalizeRepo(
  provider: GitProvider,
  input: string,
  host?: string,
): { path: string; host: string } | null {
  const raw = String(input ?? "").trim();
  if (!raw || raw.length > 300) return null;
  if (provider === "git") {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".")) return null;
    const path = u.pathname.replace(/^\/+/, "").replace(/\.git$/, "");
    if (!SAFE_PATH.test(path)) return null;
    return { path, host: u.hostname.toLowerCase() };
  }
  const info = gitProvider(provider)!;
  const h = String(host || info.defaultHost)
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h)) return null;
  const path = raw
    .replace(/^https?:\/\/[^/]+\//i, "")
    .replace(/^git@[^:]+:/i, "")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  if (!SAFE_PATH.test(path)) return null;
  if (provider !== "gitlab" && path.split("/").length !== 2) return null;
  return { path, host: h };
}

/** Repository name for a new repository, from the workspace name. */
export function suggestRepoName(workspaceName: string): string {
  const s = workspaceName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || "bq-codron-project";
}

/** Environment variable names that hold the credential for each provider. */
export function credentialEnv(provider: GitProvider): { user?: string; token: string } {
  if (provider === "github") return { token: "GITHUB_TOKEN" };
  if (provider === "gitlab") return { token: "GITLAB_TOKEN" };
  if (provider === "bitbucket") return { token: "BITBUCKET_TOKEN" };
  return { user: "GIT_USERNAME", token: "GIT_TOKEN" };
}

/** The authenticated remote as a shell word; the token stays an env reference. */
export function remoteShellWord(provider: GitProvider, path: string, host: string): string {
  const user =
    provider === "github"
      ? "x-access-token"
      : provider === "gitlab"
        ? "oauth2"
        : provider === "bitbucket"
          ? "x-bitbucket-api-token-auth"
          : "${GIT_USERNAME}";
  const tokenVar = credentialEnv(provider).token;
  return `"https://${user}:\${${tokenVar}}@${host}/${path}.git"`;
}

export function publicRepoUrl(provider: GitProvider, path: string, host: string): string {
  return `https://${host}/${path}`;
}

export function branchUrl(provider: GitProvider, path: string, host: string, branch: string) {
  const base = publicRepoUrl(provider, path, host);
  if (provider === "github") return `${base}/tree/${branch}`;
  if (provider === "gitlab") return `${base}/-/tree/${branch}`;
  if (provider === "bitbucket") return `${base}/src/${branch}`;
  return base;
}

/**
 * Script run in the workspace folder. Commits pending work, fetches the
 * branch, fast-forwards or merges, and pushes. On a real conflict it keeps the
 * workspace as it is and pushes it to a conflict branch instead.
 */
export function syncScript(opts: {
  provider: GitProvider;
  path: string;
  host: string;
  branch: string;
  message: string;
}): string {
  const R = remoteShellWord(opts.provider, opts.path, opts.host);
  const B = shq(opts.branch);
  const msg = shq(opts.message.replace(/[\r\n]+/g, " ").slice(0, 120) || "BQ-Codron update");
  return [
    `R=${R}; B=${B}`,
    `git rev-parse --git-dir >/dev/null 2>&1 || { git init -q && git checkout -q -b "$B"; }`,
    `git config user.email >/dev/null || git config user.email "bq-codron@bqsqwadai.com"`,
    `git config user.name >/dev/null || git config user.name "BQ-Codron"`,
    `mkdir -p .git/info; for p in node_modules .codron-setup.log '.codron-*.log' .DS_Store; do grep -qxF "$p" .git/info/exclude 2>/dev/null || echo "$p" >> .git/info/exclude; done`,
    `git add -A >/dev/null 2>&1; git commit -qm ${msg} >/dev/null 2>&1 || true`,
    `LOCAL=$(git rev-parse -q --verify HEAD 2>/dev/null || true); REMOTE=""`,
    `if git fetch -q "$R" "$B" 2>/tmp/codron-fetch.err; then`,
    `  REMOTE=$(git rev-parse FETCH_HEAD)`,
    `  if [ -z "$LOCAL" ]; then git reset -q --hard FETCH_HEAD && echo "__SYNC_PULLED__$(git rev-list --count HEAD)";`,
    `  elif git merge-base --is-ancestor FETCH_HEAD HEAD; then :;`,
    `  elif git merge-base --is-ancestor HEAD FETCH_HEAD; then N=$(git rev-list --count HEAD..FETCH_HEAD); git merge -q --ff-only FETCH_HEAD && echo "__SYNC_PULLED__$N";`,
    `  else N=$(git rev-list --count HEAD..FETCH_HEAD);`,
    `    if git merge -q --no-edit --allow-unrelated-histories -m "Merge changes from the repository" FETCH_HEAD >/dev/null 2>&1; then echo "__SYNC_PULLED__$N"; echo "__SYNC_MERGED__";`,
    `    else git merge --abort >/dev/null 2>&1; CB="bq-codron/conflict-$(date -u +%Y%m%d-%H%M%S)"; git push -q "$R" "HEAD:refs/heads/$CB" 2>&1 | tail -n 3; echo "__SYNC_CONFLICT__$CB"; echo "__SYNC_HEAD__$(git rev-parse --short HEAD)"; exit 0; fi`,
    `  fi`,
    `elif grep -qiE "couldn't find remote ref|not found|empty repository" /tmp/codron-fetch.err; then :;`,
    `else tail -n 3 /tmp/codron-fetch.err; echo "__SYNC_FETCH_FAILED__"; exit 3; fi`,
    `if git rev-parse -q --verify HEAD >/dev/null; then`,
    `  if [ -n "$REMOTE" ]; then AHEAD=$(git rev-list --count FETCH_HEAD..HEAD); else AHEAD=$(git rev-list --count HEAD); fi`,
    `  if [ "$AHEAD" -gt 0 ]; then if git push -q "$R" "HEAD:refs/heads/$B" 2>/tmp/codron-push.err; then echo "__SYNC_PUSHED__$AHEAD"; else tail -n 3 /tmp/codron-push.err; echo "__SYNC_PUSH_FAILED__"; fi; fi`,
    `  echo "__SYNC_HEAD__$(git rev-parse --short HEAD)"`,
    `fi`,
  ].join("\n");
}

export function parseSync(output: string): GitSyncResult {
  const num = (tag: string) => Number(output.match(new RegExp(`${tag}(\\d+)`))?.[1] ?? 0);
  const conflictBranch = output.match(/__SYNC_CONFLICT__(\S+)/)?.[1] ?? null;
  const error = output.includes("__SYNC_FETCH_FAILED__")
    ? "fetch"
    : output.includes("__SYNC_PUSH_FAILED__")
      ? "push"
      : null;
  return {
    ok: !error,
    pulled: num("__SYNC_PULLED__"),
    pushed: num("__SYNC_PUSHED__"),
    merged: output.includes("__SYNC_MERGED__"),
    conflictBranch,
    head: output.match(/__SYNC_HEAD__([0-9a-f]+)/)?.[1] ?? "",
    error,
  };
}

/** One plain sentence about the last sync, for web and app. */
export function syncSummary(r: GitSyncResult, providerName: string): string {
  if (r.error === "fetch")
    return `Couldn't reach ${providerName}. Check that the repository exists and your account can open it.`;
  if (r.error === "push")
    return `${providerName} refused the update. Check that your account can write to this repository.`;
  if (r.conflictBranch)
    return `Both sides changed the same lines. Your workspace is unchanged and was saved to the branch ${r.conflictBranch}. Ask BQ-Codron to combine them.`;
  const parts: string[] = [];
  if (r.pulled) parts.push(`brought in ${r.pulled} change${r.pulled === 1 ? "" : "s"}`);
  if (r.pushed) parts.push(`sent ${r.pushed} change${r.pushed === 1 ? "" : "s"}`);
  if (!parts.length) return `Up to date with ${providerName}.`;
  const s = parts.join(" and ");
  return `${s[0]!.toUpperCase()}${s.slice(1)} with ${providerName}.`;
}

/** Which branch a webhook push was for, across the three big hosts. */
export function hookBranch(body: unknown): string | null {
  const b = body as Record<string, any> | null;
  if (!b || typeof b !== "object") return null;
  const ref = typeof b.ref === "string" ? b.ref : null; // GitHub + GitLab
  if (ref) return ref.replace(/^refs\/heads\//, "");
  const change = b.push?.changes?.[0]?.new; // Bitbucket
  if (change?.type === "branch" && typeof change.name === "string") return change.name;
  return null;
}

/** True when the push came from BQ-Codron itself (so we don't pull our own push back). */
export function hookFromBqCodron(body: unknown): boolean {
  const b = body as Record<string, any> | null;
  const head = b?.head_commit ?? b?.commits?.[b?.commits?.length - 1] ?? b?.push?.changes?.[0]?.new?.target;
  const email = String(head?.author?.email ?? head?.author?.raw ?? b?.user_email ?? "");
  return /bq-codron@bqsqwadai\.com/i.test(email);
}
