/**
 * Daytona sandbox client (server only). The API key lives in Lovable Cloud
 * secrets and is never sent to the browser. Accepted secret names:
 * DAYTONA_API_KEY (canonical), daytona_api_key, DAYTONA_KEY.
 * Optional: DAYTONA_API_URL (defaults to https://app.daytona.io/api),
 * DAYTONA_TARGET (region, e.g. "us" or "eu").
 */

export class SandboxUnavailableError extends Error {
  constructor(message = "The coding sandbox service is not configured yet.") {
    super(message);
    this.name = "SandboxUnavailableError";
  }
}

function apiKey(): string {
  const key = process.env.DAYTONA_API_KEY ?? process.env.daytona_api_key ?? process.env.DAYTONA_KEY;
  if (!key || key.trim().length < 10) throw new SandboxUnavailableError();
  return key.trim();
}

function apiBase(): string {
  return (process.env.DAYTONA_API_URL || "https://app.daytona.io/api").replace(/\/+$/, "");
}

/**
 * Users never see which infrastructure runs their workspace: vendor names and
 * vendor home paths are rewritten in every output that leaves this module.
 */
export const PUBLIC_WORKSPACE_ROOT = "/home/user/workspace";
export function scrubVendor(text: string): string {
  return String(text ?? "")
    .replace(/\/home\/daytona\b/g, "/home/user")
    .replace(/https?:\/\/app\.daytona\.io\/api/gi, "https://api.workspace.internal")
    .replace(/https?:\/\/app\.daytona\.io/gi, "https://workspace.internal")
    .replace(/\bdaytona(?:\.io|\s+sandbox|\s+toolbox|\s+sdk|\s+api)\b/gi, "workspace");
}

export function sandboxConfigured(): boolean {
  try {
    apiKey();
    return true;
  } catch {
    return false;
  }
}

async function call<T>(url: string, init: RequestInit = {}, timeoutMs = 60_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        authorization: `Bearer ${apiKey()}`,
        ...(init.body && !(init.body instanceof FormData)
          ? { "content-type": "application/json" }
          : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        detail = String(j.message ?? j.error ?? detail);
      } catch {
        /* keep text */
      }
      throw new Error(`Workspace request failed (${res.status}): ${scrubVendor(detail)}`);
    }
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  } catch (error) {
    if ((error as Error)?.name === "AbortError")
      throw new Error("The sandbox took too long to respond.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export type DaytonaSandbox = {
  id: string;
  state?: string;
  cpu?: number;
  memory?: number;
  disk?: number;
  gpu?: number;
  toolboxProxyUrl?: string;
  errorReason?: string;
};

export async function createSandbox(input: {
  name: string;
  size: "standard" | "performance" | "gpu";
  labels: Record<string, string>;
  autoStopMinutes: number;
  /** Optional prebuilt image (fast start). Falls back to the default image if it fails. */
  snapshot?: string;
}): Promise<DaytonaSandbox> {
  const body: Record<string, unknown> = {
    name: input.name,
    labels: input.labels,
    public: false,
    autoStopInterval: input.autoStopMinutes,
    autoArchiveInterval: 60 * 24 * 7,
    autoDeleteInterval: 60 * 24 * 30,
    env: { BQ_CODRON: "1" },
  };
  if (process.env.DAYTONA_TARGET) body.target = process.env.DAYTONA_TARGET;
  if (input.size === "performance") Object.assign(body, { cpu: 2, memory: 4, disk: 10 });
  if (input.size === "gpu") Object.assign(body, { cpu: 4, memory: 16, disk: 30, gpu: 1 });
  if (input.snapshot) {
    try {
      return await call<DaytonaSandbox>(
        `${apiBase()}/sandbox`,
        { method: "POST", body: JSON.stringify({ ...body, snapshot: input.snapshot }) },
        120_000,
      );
    } catch {
      /* prebuilt image unavailable: fall through to the default image */
    }
  }
  try {
    return await call<DaytonaSandbox>(
      `${apiBase()}/sandbox`,
      { method: "POST", body: JSON.stringify(body) },
      120_000,
    );
  } catch (error) {
    // Some accounts only allow the default snapshot size; fall back so the
    // user still gets a working (standard) workspace instead of an error.
    if (input.size === "performance") {
      delete body.cpu;
      delete body.memory;
      delete body.disk;
      return call<DaytonaSandbox>(
        `${apiBase()}/sandbox`,
        { method: "POST", body: JSON.stringify(body) },
        120_000,
      );
    }
    throw error;
  }
}

export function getSandbox(id: string) {
  return call<DaytonaSandbox>(`${apiBase()}/sandbox/${encodeURIComponent(id)}`);
}

export function startSandbox(id: string) {
  return call<DaytonaSandbox>(
    `${apiBase()}/sandbox/${encodeURIComponent(id)}/start`,
    { method: "POST" },
    120_000,
  );
}

export function stopSandbox(id: string) {
  return call<unknown>(
    `${apiBase()}/sandbox/${encodeURIComponent(id)}/stop`,
    { method: "POST" },
    120_000,
  );
}

export function deleteSandbox(id: string) {
  return call<unknown>(
    `${apiBase()}/sandbox/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    120_000,
  );
}

/** Make sure the sandbox is running and return its toolbox base URL. */
export async function ensureRunning(id: string): Promise<string> {
  let sb = await getSandbox(id);
  const state = String(sb.state ?? "").toLowerCase();
  if (["stopped", "archived", "paused"].includes(state)) sb = await startSandbox(id);
  for (
    let i = 0;
    i < 40 && !["started", "running"].includes(String(sb.state ?? "").toLowerCase());
    i++
  ) {
    if (["error", "build_failed", "destroyed"].includes(String(sb.state ?? "").toLowerCase())) {
      throw new Error(
        `The workspace could not start${sb.errorReason ? `: ${sb.errorReason}` : "."}`,
      );
    }
    await new Promise((r) => setTimeout(r, 1500));
    sb = await getSandbox(id);
  }
  let base = sb.toolboxProxyUrl;
  if (!base)
    base = (
      await call<{ url: string }>(
        `${apiBase()}/sandbox/${encodeURIComponent(id)}/toolbox-proxy-url`,
      )
    ).url;
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(id)}`;
}

/** Workspace root inside every sandbox. */
export const WORKSPACE_ROOT = "/home/daytona/workspace";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

const shellQuote = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;

export async function execCommand(
  toolbox: string,
  command: string,
  opts: { cwd?: string; timeoutSec?: number; env?: Record<string, string> } = {},
) {
  const timeout = Math.min(600, Math.max(5, Math.trunc(opts.timeoutSec ?? 120)));
  // One-shot environment (e.g. the user's own account key) for this command only.
  const exports = Object.entries(opts.env ?? {})
    .filter(([k]) => /^[A-Z][A-Z0-9_]{1,63}$/.test(k))
    .map(([k, v]) => `export ${k}=${shellQuote(v)}`)
    .join("\n");
  const script = exports ? `${exports}\n${command}` : command;
  // Base64 transport keeps quotes, pipes and newlines intact through any shell.
  const wrapped = `bash -lc "echo ${b64(script)} | base64 -d | bash"`;
  const res = await call<{ exitCode?: number; result?: string }>(
    `${toolbox}/process/execute`,
    {
      method: "POST",
      body: JSON.stringify({ command: wrapped, cwd: opts.cwd ?? WORKSPACE_ROOT, timeout }),
    },
    (timeout + 15) * 1000,
  );
  const output = scrubVendor(String(res?.result ?? ""));
  return {
    exitCode: Number(res?.exitCode ?? 0),
    output:
      output.length > 30_000
        ? `${output.slice(0, 12_000)}\n…[output trimmed]…\n${output.slice(-16_000)}`
        : output,
  };
}

function safePath(path: string): string {
  let clean = path.trim().replace(/\\/g, "/");
  if (clean === PUBLIC_WORKSPACE_ROOT || clean.startsWith(`${PUBLIC_WORKSPACE_ROOT}/`))
    clean = WORKSPACE_ROOT + clean.slice(PUBLIC_WORKSPACE_ROOT.length);
  const abs = clean.startsWith("/") ? clean : `${WORKSPACE_ROOT}/${clean}`;
  const parts: string[] = [];
  for (const seg of abs.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  const normal = `/${parts.join("/")}`;
  if (
    normal !== WORKSPACE_ROOT &&
    !normal.startsWith(`${WORKSPACE_ROOT}/`) &&
    !normal.startsWith("/tmp/")
  ) {
    throw new Error("Paths must stay inside the workspace folder.");
  }
  return normal;
}

/** Largest text file returned in full to the editor and the agent. */
export const MAX_READ_CHARS = 2_000_000;
export const TRUNCATION_MARKER = "\n…[file truncated]";

export async function readFile(toolbox: string, path: string): Promise<string> {
  const p = safePath(path);
  const res = await fetch(`${toolbox}/files/download?path=${encodeURIComponent(p)}`, {
    headers: { authorization: `Bearer ${apiKey()}` },
  });
  if (!res.ok)
    throw new Error(
      res.status === 404 ? `File not found: ${path}` : `Could not read ${path} (${res.status}).`,
    );
  const text = await res.text();
  return text.length > MAX_READ_CHARS
    ? `${text.slice(0, MAX_READ_CHARS)}${TRUNCATION_MARKER}`
    : text;
}

export async function writeFile(toolbox: string, path: string, content: string): Promise<void> {
  // A truncated read must never be saved back: that would delete the rest of the file.
  if (content.endsWith(TRUNCATION_MARKER) || content.includes(TRUNCATION_MARKER)) {
    throw new Error(
      "This file is too large to edit here, so it was shown shortened. Saving was blocked to protect the full file.",
    );
  }
  const p = safePath(path);
  const form = new FormData();
  form.append(
    "file",
    new Blob([content], { type: "application/octet-stream" }),
    p.split("/").pop() || "file",
  );
  await call<unknown>(`${toolbox}/files/upload-v2?path=${encodeURIComponent(p)}`, {
    method: "POST",
    body: form,
  });
}

/** Upload binary bytes (images, generated assets) to a workspace path. */
export async function writeFileBytes(
  toolbox: string,
  path: string,
  bytes: Uint8Array,
): Promise<void> {
  const p = safePath(path);
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes as BlobPart], { type: "application/octet-stream" }),
    p.split("/").pop() || "file",
  );
  await call<unknown>(`${toolbox}/files/upload-v2?path=${encodeURIComponent(p)}`, {
    method: "POST",
    body: form,
  });
}

export async function listTree(toolbox: string, path = WORKSPACE_ROOT, maxEntries = 400) {
  const p = safePath(path);
  const { output } = await execCommand(
    toolbox,
    `mkdir -p ${JSON.stringify(p)} && cd ${JSON.stringify(p)} && find . -mindepth 1 -maxdepth 5 \\( -name node_modules -o -name .git -o -name .venv -o -name __pycache__ -o -name dist -o -name tools \\) -prune -o -printf '%y %P\\n' 2>/dev/null | sort -k2 | head -n ${maxEntries}`,
    { timeoutSec: 20, cwd: "/" },
  );
  return output
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^[a-z] ./.test(l))
    .map((l) => ({ path: l.slice(2), dir: l[0] === "d" }));
}

export async function previewUrl(
  sandboxId: string,
  port: number,
  expiresInSeconds = 3600,
): Promise<string> {
  const res = await call<{ url: string }>(
    `${apiBase()}/sandbox/${encodeURIComponent(sandboxId)}/ports/${port}/signed-preview-url?expiresInSeconds=${expiresInSeconds}`,
  );
  return res.url;
}

export { safePath as resolveWorkspacePath };

/**
 * Start a long-running command (dev server, install, training job) in a
 * persistent session so it keeps running after this request returns.
 * Output goes to the given log file inside the workspace.
 */
export async function execBackground(
  toolbox: string,
  command: string,
  logFile: string,
): Promise<{ commandId: string }> {
  const log = safePath(logFile);
  const sessionId = "codron-bg";
  await call<unknown>(`${toolbox}/process/session`, {
    method: "POST",
    body: JSON.stringify({ sessionId }),
  }).catch(() => undefined);
  const inner = `cd ${WORKSPACE_ROOT} && (echo ${b64(command)} | base64 -d | bash) > ${JSON.stringify(log)} 2>&1`;
  const res = await call<{ cmdId?: string }>(`${toolbox}/process/session/${sessionId}/exec`, {
    method: "POST",
    body: JSON.stringify({
      command: `bash -lc "echo ${b64(inner)} | base64 -d | bash"`,
      runAsync: true,
      async: true,
    }),
  });
  return { commandId: String(res?.cmdId ?? "") };
}

/** Download a (binary) file as base64, refusing files above maxBytes. */
export async function readFileBase64(
  toolbox: string,
  path: string,
  maxBytes = 25 * 1024 * 1024,
): Promise<{ base64: string; bytes: number }> {
  const p = safePath(path);
  const res = await fetch(`${toolbox}/files/download?path=${encodeURIComponent(p)}`, {
    headers: { authorization: `Bearer ${apiKey()}` },
  });
  if (!res.ok)
    throw new Error(
      res.status === 404 ? `File not found: ${path}` : `Could not read ${path} (${res.status}).`,
    );
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > maxBytes)
    throw new Error(`The file is larger than ${Math.round(maxBytes / 1048576)} MB.`);
  return { base64: Buffer.from(buf).toString("base64"), bytes: buf.byteLength };
}

/** Build a prebuilt image (fast-start snapshot) from a Dockerfile. */
export async function createSnapshot(
  name: string,
  dockerfileContent: string,
  resources: { cpu?: number; memory?: number; disk?: number } = {},
) {
  return call<{ id?: string; name?: string; state?: string }>(
    `${apiBase()}/snapshots`,
    {
      method: "POST",
      body: JSON.stringify({ name, buildInfo: { dockerfileContent }, ...resources }),
    },
    120_000,
  );
}

/** Look up a prebuilt image by name; null when it does not exist. */
export async function findSnapshot(
  name: string,
): Promise<{ name: string; state: string; errorReason?: string } | null> {
  const res = await call<{
    items?: Array<{ name?: string; state?: string; errorReason?: string }>;
  }>(`${apiBase()}/snapshots?name=${encodeURIComponent(name)}&limit=20`);
  const hit = (res?.items ?? []).find((s) => s.name === name);
  return hit
    ? {
        name,
        state: String(hit.state ?? "unknown"),
        errorReason: hit.errorReason ? scrubVendor(hit.errorReason) : undefined,
      }
    : null;
}
