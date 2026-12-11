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

export function sandboxConfigured(): boolean {
  try { apiKey(); return true; } catch { return false; }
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
        ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 300);
      try { const j = JSON.parse(text); detail = String(j.message ?? j.error ?? detail); } catch { /* keep text */ }
      throw new Error(`Sandbox request failed (${res.status}): ${detail}`);
    }
    if (!text) return undefined as T;
    try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw new Error("The sandbox took too long to respond.");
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
  try {
    return await call<DaytonaSandbox>(`${apiBase()}/sandbox`, { method: "POST", body: JSON.stringify(body) }, 120_000);
  } catch (error) {
    // Some accounts only allow the default snapshot size; fall back so the
    // user still gets a working (standard) workspace instead of an error.
    if (input.size === "performance") {
      delete body.cpu; delete body.memory; delete body.disk;
      return call<DaytonaSandbox>(`${apiBase()}/sandbox`, { method: "POST", body: JSON.stringify(body) }, 120_000);
    }
    throw error;
  }
}

export function getSandbox(id: string) {
  return call<DaytonaSandbox>(`${apiBase()}/sandbox/${encodeURIComponent(id)}`);
}

export function startSandbox(id: string) {
  return call<DaytonaSandbox>(`${apiBase()}/sandbox/${encodeURIComponent(id)}/start`, { method: "POST" }, 120_000);
}

export function stopSandbox(id: string) {
  return call<unknown>(`${apiBase()}/sandbox/${encodeURIComponent(id)}/stop`, { method: "POST" }, 120_000);
}

export function deleteSandbox(id: string) {
  return call<unknown>(`${apiBase()}/sandbox/${encodeURIComponent(id)}`, { method: "DELETE" }, 120_000);
}

/** Make sure the sandbox is running and return its toolbox base URL. */
export async function ensureRunning(id: string): Promise<string> {
  let sb = await getSandbox(id);
  const state = String(sb.state ?? "").toLowerCase();
  if (["stopped", "archived", "paused"].includes(state)) sb = await startSandbox(id);
  for (let i = 0; i < 40 && !["started", "running"].includes(String(sb.state ?? "").toLowerCase()); i++) {
    if (["error", "build_failed", "destroyed"].includes(String(sb.state ?? "").toLowerCase())) {
      throw new Error(`The workspace could not start${sb.errorReason ? `: ${sb.errorReason}` : "."}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
    sb = await getSandbox(id);
  }
  let base = sb.toolboxProxyUrl;
  if (!base) base = (await call<{ url: string }>(`${apiBase()}/sandbox/${encodeURIComponent(id)}/toolbox-proxy-url`)).url;
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(id)}`;
}

/** Workspace root inside every sandbox. */
export const WORKSPACE_ROOT = "/home/daytona/workspace";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

export async function execCommand(toolbox: string, command: string, opts: { cwd?: string; timeoutSec?: number } = {}) {
  const timeout = Math.min(600, Math.max(5, Math.trunc(opts.timeoutSec ?? 120)));
  // Base64 transport keeps quotes, pipes and newlines intact through any shell.
  const wrapped = `bash -lc "echo ${b64(command)} | base64 -d | bash"`;
  const res = await call<{ exitCode?: number; result?: string }>(`${toolbox}/process/execute`, {
    method: "POST",
    body: JSON.stringify({ command: wrapped, cwd: opts.cwd ?? WORKSPACE_ROOT, timeout }),
  }, (timeout + 15) * 1000);
  const output = String(res?.result ?? "");
  return { exitCode: Number(res?.exitCode ?? 0), output: output.length > 30_000 ? `${output.slice(0, 12_000)}\n…[output trimmed]…\n${output.slice(-16_000)}` : output };
}

function safePath(path: string): string {
  const clean = path.trim().replace(/\\/g, "/");
  const abs = clean.startsWith("/") ? clean : `${WORKSPACE_ROOT}/${clean}`;
  const parts: string[] = [];
  for (const seg of abs.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop(); else parts.push(seg);
  }
  const normal = `/${parts.join("/")}`;
  if (normal !== WORKSPACE_ROOT && !normal.startsWith(`${WORKSPACE_ROOT}/`) && !normal.startsWith("/tmp/")) {
    throw new Error("Paths must stay inside the workspace folder.");
  }
  return normal;
}

export async function readFile(toolbox: string, path: string): Promise<string> {
  const p = safePath(path);
  const res = await fetch(`${toolbox}/files/download?path=${encodeURIComponent(p)}`, {
    headers: { authorization: `Bearer ${apiKey()}` },
  });
  if (!res.ok) throw new Error(res.status === 404 ? `File not found: ${path}` : `Could not read ${path} (${res.status}).`);
  const text = await res.text();
  return text.length > 200_000 ? `${text.slice(0, 200_000)}\n…[file truncated]` : text;
}

export async function writeFile(toolbox: string, path: string, content: string): Promise<void> {
  const p = safePath(path);
  const form = new FormData();
  form.append("file", new Blob([content], { type: "application/octet-stream" }), p.split("/").pop() || "file");
  await call<unknown>(`${toolbox}/files/upload-v2?path=${encodeURIComponent(p)}`, { method: "POST", body: form });
}

export async function listTree(toolbox: string, path = WORKSPACE_ROOT, maxEntries = 400) {
  const p = safePath(path);
  const { output } = await execCommand(toolbox,
    `mkdir -p ${JSON.stringify(p)} && cd ${JSON.stringify(p)} && find . -mindepth 1 -maxdepth 5 \\( -name node_modules -o -name .git -o -name .venv -o -name __pycache__ -o -name dist -o -name tools \\) -prune -o -printf '%y %P\\n' 2>/dev/null | sort -k2 | head -n ${maxEntries}`,
    { timeoutSec: 20, cwd: "/" });
  return output.split("\n").map((l) => l.trim()).filter((l) => /^[a-z] ./.test(l))
    .map((l) => ({ path: l.slice(2), dir: l[0] === "d" }));
}

export async function previewUrl(sandboxId: string, port: number, expiresInSeconds = 3600): Promise<string> {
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
export async function execBackground(toolbox: string, command: string, logFile: string): Promise<{ commandId: string }> {
  const log = safePath(logFile);
  const sessionId = "codron-bg";
  await call<unknown>(`${toolbox}/process/session`, { method: "POST", body: JSON.stringify({ sessionId }) }).catch(() => undefined);
  const inner = `cd ${WORKSPACE_ROOT} && (echo ${b64(command)} | base64 -d | bash) > ${JSON.stringify(log)} 2>&1`;
  const res = await call<{ cmdId?: string }>(`${toolbox}/process/session/${sessionId}/exec`, {
    method: "POST",
    body: JSON.stringify({ command: `bash -lc "echo ${b64(inner)} | base64 -d | bash"`, runAsync: true, async: true }),
  });
  return { commandId: String(res?.cmdId ?? "") };
}
