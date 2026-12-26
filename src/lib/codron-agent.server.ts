/**
 * BQ-Codron agent core shared by the streaming endpoint (web + Android) and
 * the background runner: tools, per-step token billing, context compaction,
 * and one bounded "segment" of autonomous work.
 */
import {
  convertToModelMessages,
  generateText,
  hasToolCall,
  stepCountIs,
  tool,
  type StopCondition,
  type ToolSet,
  type UIMessage,
} from "ai";
import { z } from "zod";
import {
  CODRON_PLAN_BLOCKED_TOOLS,
  cleanSuggestions,
  normalizeSecretName,
} from "@/lib/codron-extras";
import type { CodronPricingConfig } from "@/lib/codron-pricing";
import {
  CODRON_ACCOUNT_IDS,
  CODRON_ACCOUNT_SERVICES,
  findAccountService,
} from "@/lib/codron-accounts";

/** Tools that hand control back to the user and end the current segment. */
export const CODRON_STOP_TOOLS = [
  "finish_task",
  "request_account",
  "ask_user",
  "request_secret",
] as const;
export const CODRON_AUTOPILOT_CONTINUE =
  "[autopilot] Continue the task. Re-read .codron/TASK.md for the plan and progress, then carry out the next steps. Call finish_task when everything is done and verified.";

export type CodronAgentContext = {
  /** Workspace owner: pays for the work and owns the files, secrets and accounts. */
  uid: string;
  /** Person who started this work (owner, a member or a team member); defaults to uid. */
  actorUid?: string;
  /** Actor's role on the workspace; owner when not set. */
  actorRole?: import("@/lib/codron-access").CodronRole;
  workspaceId: string;
  requestId: string;
  pricing: CodronPricingConfig;
  /** Set by tools/billing to end the segment after the current step. */
  stop: { reason: string | null };
  /** Aborts the in-flight model call and tools as soon as the task must halt. */
  abort?: AbortController;
  /** Autopilot deadline (ISO) for this task, if any. */
  deadline?: string;
  /** Credits of the most recent step, used to require funds before the next one. */
  lastStepCredits?: number;
  /** Last time the stored task state was checked (ms). */
  checkedAt?: number;
  /** Last balance read, reused for a few seconds between tool calls. */
  fundsCache?: { at: number; balance: number };
  /** Plan mode: inspect and plan only, no file changes. */
  planOnly?: boolean;
  /** True only when the user explicitly asked to publish in this message. */
  allowPublish?: boolean;
  /** The caller's sign-in token, for features billed through other services (images). */
  idToken?: string;
};

/** Smallest balance needed before another agent step or tool is allowed to run. */
const MIN_STEP_CREDITS = 0.5;

function halt(ctx: CodronAgentContext, reason: string) {
  if (!ctx.stop.reason) ctx.stop.reason = reason;
  // A finished task lets the final summary stream; every other halt is immediate.
  if (reason === "done") return;
  try {
    ctx.abort?.abort();
  } catch {
    /* already aborted */
  }
}

/**
 * Check the stored task state (throttled). The Stop button writes
 * status "stopped" to codronSessions/{id}; any halting status, an expired
 * deadline or an empty balance ends the run immediately.
 */
export async function checkTaskActive(ctx: CodronAgentContext, force = false): Promise<boolean> {
  if (ctx.stop.reason) return false;
  if (ctx.deadline && Date.parse(ctx.deadline) <= Date.now()) {
    halt(ctx, "time_up");
    const session = await import("@/lib/codron-session.server");
    await session
      .patchSession(ctx.workspaceId, ctx.uid, {
        status: "time_up",
        statusLine: "Paused: time limit reached.",
      })
      .catch(() => undefined);
    return false;
  }
  const now = Date.now();
  // The watcher re-reads the session every 5s while a segment runs, so tool
  // calls in between reuse that answer instead of each costing a Firestore read.
  if (!force && ctx.checkedAt && now - ctx.checkedAt < 5_000) return true;
  ctx.checkedAt = now;
  const session = await import("@/lib/codron-session.server");
  const current = await session.readSession(ctx.uid, ctx.workspaceId).catch(() => null);
  if (current && session.CODRON_HALT_STATUSES.has(current.status)) {
    halt(ctx, current.status);
    return false;
  }
  return true;
}

/** Require enough balance (and task budget) for the next step before any more work runs. */
async function ensureFundsForNextStep(ctx: CodronAgentContext): Promise<boolean> {
  const { getBalance } = await import("@/lib/credits.server");
  const session = await import("@/lib/codron-session.server");
  const need = Math.max(MIN_STEP_CREDITS, ctx.lastStepCredits ?? 0);
  // Reuse a balance read from the last 10 seconds when it clearly covers several steps.
  const now = Date.now();
  const cached = ctx.fundsCache;
  if (cached && now - cached.at < 10_000 && cached.balance >= need * 3) return true;
  const balance = Number((await getBalance(ctx.uid).catch(() => null))?.total ?? 0);
  ctx.fundsCache = { at: now, balance };
  if (balance < need) {
    halt(ctx, "out_of_credits");
    await session
      .patchSession(ctx.workspaceId, ctx.uid, {
        status: "out_of_credits",
        statusLine: "Paused: not enough credits for the next step. Top up and press Continue.",
      })
      .catch(() => undefined);
    return false;
  }
  return true;
}

/** Poll the stored task state while a segment runs so Stop takes effect mid-step. */
export function watchTask(ctx: CodronAgentContext, everyMs = 5_000): () => void {
  const timer = setInterval(() => {
    void checkTaskActive(ctx, true).catch(() => undefined);
  }, everyMs);
  return () => clearInterval(timer);
}

/** Wrap every tool so nothing runs after Stop, a limit, or an empty balance. */
function guardTools(ctx: CodronAgentContext, tools: ToolSet): ToolSet {
  const out: ToolSet = {};
  for (const [name, t] of Object.entries(tools)) {
    const exec = (t as { execute?: (...a: unknown[]) => unknown }).execute;
    if (!exec || (CODRON_STOP_TOOLS as readonly string[]).includes(name)) {
      out[name] = t;
      continue;
    }
    out[name] = {
      ...t,
      execute: async (...args: unknown[]) => {
        if (ctx.planOnly && (CODRON_PLAN_BLOCKED_TOOLS as readonly string[]).includes(name))
          return "Not run: Plan mode is on. Only read and plan; the user will press Build to start the changes.";
        if (!(await checkTaskActive(ctx)))
          return `Not run: the task is ${ctx.stop.reason ?? "stopped"}. Stop now.`;
        if (!(await ensureFundsForNextStep(ctx)))
          return "Not run: out of credits. Stop now; the user must top up and press Continue.";
        return exec(...args);
      },
    } as typeof t;
  }
  return out;
}

const short = (s: string, n = 20_000) => (s.length > n ? `${s.slice(0, n)}\n…[trimmed]` : s);

/** Credits for one model step at the admin-configured BQ-Codron rates. */
export function stepCredits(
  usage:
    | {
        inputTokens?: number;
        outputTokens?: number;
        inputTokenDetails?: { cacheReadTokens?: number };
      }
    | undefined,
  pricing: CodronPricingConfig,
) {
  const p = pricing.items;
  const input = Math.max(0, usage?.inputTokens ?? 0);
  const cached = Math.min(input, Math.max(0, usage?.inputTokenDetails?.cacheReadTokens ?? 0));
  const output = Math.max(0, usage?.outputTokens ?? 0);
  const credits =
    (input - cached) * p.agent_input_token.credits +
    cached * p.agent_cached_input_token.credits +
    output * p.agent_output_token.credits;
  return { credits, input, cached, output };
}

/**
 * Bill one finished step (idempotent per request + step) and update the task
 * total. Sets ctx.stop when the user's balance or task budget runs out.
 */
export async function billStep(ctx: CodronAgentContext, step: unknown, n: number): Promise<number> {
  const wsLib = await import("@/lib/codron-workspace.server");
  const session = await import("@/lib/codron-session.server");
  // The step already ran, so it is always billed; a Stop only prevents further work.
  const usage = (step as { usage?: Parameters<typeof stepCredits>[0] }).usage;
  const { credits, input, cached, output } = stepCredits(usage, ctx.pricing);
  try {
    await wsLib.chargeCodron(
      ctx.uid,
      credits,
      "BQ-Codron agent step",
      `codron:${ctx.workspaceId}:${ctx.requestId}:step:${n}`,
      {
        workspaceId: ctx.workspaceId,
        inputTokens: input,
        cachedInputTokens: cached,
        outputTokens: output,
      },
    );
  } catch {
    halt(ctx, "out_of_credits");
    await session
      .patchSession(ctx.workspaceId, ctx.uid, {
        status: "out_of_credits",
        statusLine: "Paused: out of credits.",
      })
      .catch(() => undefined);
    return 0;
  }
  ctx.lastStepCredits = credits;
  if (ctx.actorUid && ctx.actorUid !== ctx.uid && credits > 0) {
    // Work started by someone the owner shared with counts towards their monthly limit.
    const access = await import("@/lib/codron-access.server");
    const over = await access
      .recordMemberUsage(ctx.workspaceId, ctx.actorUid, credits)
      .catch(() => false);
    if (over) {
      halt(ctx, "budget_reached");
      await session
        .patchSession(ctx.workspaceId, ctx.uid, {
          status: "budget_reached",
          statusLine: "Paused: your monthly limit for this workspace was reached.",
        })
        .catch(() => undefined);
      return credits;
    }
  }
  const totals = await session.addTaskCredits(ctx.workspaceId, credits).catch(() => null);
  const s = await session.readSession(ctx.uid, ctx.workspaceId).catch(() => null);
  if (s && session.CODRON_HALT_STATUSES.has(s.status)) {
    halt(ctx, s.status);
    return credits;
  }
  // Stop before the next step if it would overshoot the task's credit limit.
  const nextEstimate = Math.max(MIN_STEP_CREDITS, credits);
  if (totals && totals.maxCredits > 0 && totals.creditsUsed + nextEstimate > totals.maxCredits) {
    if (s?.autopilot) {
      halt(ctx, "budget_reached");
      await session
        .patchSession(ctx.workspaceId, ctx.uid, {
          status: "budget_reached",
          statusLine: "Paused: task credit limit reached.",
        })
        .catch(() => undefined);
    }
  }
  if (!ctx.stop.reason) await ensureFundsForNextStep(ctx);
  return credits;
}

/** Stop after the current step when a tool or billing asked to, or time ran out. */
export function stopConditions(
  ctx: CodronAgentContext,
  maxSteps: number,
  maxMs: number,
): Array<StopCondition<ToolSet>> {
  const started = Date.now();
  return [
    stepCountIs(maxSteps),
    hasToolCall(...CODRON_STOP_TOOLS),
    () => ctx.stop.reason !== null,
    () => Date.now() - started > maxMs,
    () => Boolean(ctx.deadline) && Date.parse(ctx.deadline!) <= Date.now(),
  ];
}

/** Recent conversation, with large tool payloads in older turns shortened. */
export async function modelMessages(messages: UIMessage[], tools: ToolSet) {
  const { compactMessages } = await import("@/lib/codron-session.server");
  const recent = messages.slice(-24);
  return convertToModelMessages(compactMessages(recent, 6, 1_200, 400), {
    tools,
    ignoreIncompleteToolCalls: true,
  });
}

/**
 * Tools for one agent run. People who share a workspace get every coding tool,
 * but only owners and admins get the tools that use the owner's connected
 * accounts (GitHub and other services).
 */
export async function buildCodronTools(ctx: CodronAgentContext): Promise<ToolSet> {
  const all = await buildAllCodronTools(ctx);
  const role = ctx.actorRole ?? "owner";
  if (role === "owner" || role === "admin") return all;
  const { CODRON_OWNER_ONLY_TOOLS } = await import("@/lib/codron-access");
  const filtered: ToolSet = { ...all };
  for (const name of CODRON_OWNER_ONLY_TOOLS) delete filtered[name];
  return filtered;
}

async function buildAllCodronTools(ctx: CodronAgentContext): Promise<ToolSet> {
  const wsLib = await import("@/lib/codron-workspace.server");
  const dt = await import("@/lib/daytona.server");
  const session = await import("@/lib/codron-session.server");
  const accounts = await import("@/lib/codron-accounts.server");
  const extras = await import("@/lib/codron-extras.server");
  const { uid, workspaceId } = ctx;
  const toolbox = async () => (await wsLib.openWorkspace(uid, workspaceId)).toolbox;

  return guardTools(ctx, {
    list_files: tool({
      description:
        "List files and folders in the workspace (node_modules, .git, .venv are hidden).",
      inputSchema: z.object({
        path: z.string().optional().describe("Folder relative to the workspace root"),
      }),
      execute: async ({ path }) => {
        const entries = await dt.listTree(
          await toolbox(),
          path ? dt.resolveWorkspacePath(path) : dt.WORKSPACE_ROOT,
        );
        return entries.map((e) => (e.dir ? `${e.path}/` : e.path)).join("\n") || "(empty)";
      },
    }),
    read_file: tool({
      description: "Read a text file from the workspace.",
      inputSchema: z.object({ path: z.string() }),
      execute: async ({ path }) => short(await dt.readFile(await toolbox(), path), 60_000),
    }),
    write_file: tool({
      description: "Create or overwrite a file with the full content. Parent folders are created.",
      inputSchema: z.object({ path: z.string(), content: z.string() }),
      execute: async ({ path, content }) => {
        await dt.writeFile(await toolbox(), path, content);
        return `Wrote ${path} (${content.length} chars).`;
      },
    }),
    edit_file: tool({
      description: "Replace one exact snippet in a file. old_text must match exactly once.",
      inputSchema: z.object({
        path: z.string(),
        old_text: z.string().min(1),
        new_text: z.string(),
      }),
      execute: async ({ path, old_text, new_text }) => {
        const tb = await toolbox();
        const current = await dt.readFile(tb, path);
        const count = current.split(old_text).length - 1;
        if (count !== 1)
          return `Edit failed: old_text matched ${count} times. Read the file and use a unique snippet.`;
        await dt.writeFile(tb, path, current.replace(old_text, new_text));
        return `Edited ${path}.`;
      },
    }),
    run_command: tool({
      description:
        "Run a shell command in the workspace and return exit code and output. For builds, tests, git, installs. Max 600 s.",
      inputSchema: z.object({
        command: z.string(),
        timeout_seconds: z.number().int().min(5).max(600).optional(),
      }),
      execute: async ({ command, timeout_seconds }) => {
        const env = await extras.secretEnv(uid, workspaceId);
        const r = await dt.execCommand(await toolbox(), command, {
          timeoutSec: timeout_seconds ?? 120,
          env,
        });
        return `exit ${r.exitCode}\n${short(accounts.redactSecrets(r.output, env))}`;
      },
    }),
    start_background: tool({
      description:
        "Start a long-running process (dev server, watcher, training, export) that keeps running. Returns a log path.",
      inputSchema: z.object({ command: z.string() }),
      execute: async ({ command }) => {
        const tb = await toolbox();
        const log = `.codron-logs/${Date.now()}.log`;
        await dt.execCommand(tb, "mkdir -p .codron-logs", { timeoutSec: 10 });
        const env = await extras.secretEnv(uid, workspaceId);
        const exports = Object.entries(env)
          .map(([k, v]) => `export ${k}='${v.replace(/'/g, "'\\''")}'`)
          .join("\n");
        await dt.execBackground(
          tb,
          exports ? `${exports}\n${command}` : command,
          `${dt.WORKSPACE_ROOT}/${log}`,
        );
        return `Started. Logs: ${log}. Use read_log to check progress.`;
      },
    }),
    read_log: tool({
      description: "Show the last lines of a log file.",
      inputSchema: z.object({
        path: z.string(),
        lines: z.number().int().min(5).max(400).optional(),
      }),
      execute: async ({ path, lines }) => {
        const safe = dt.resolveWorkspacePath(path);
        return short(
          (
            await dt.execCommand(
              await toolbox(),
              `tail -n ${lines ?? 80} ${JSON.stringify(safe)}`,
              { timeoutSec: 10 },
            )
          ).output,
        );
      },
    }),
    wait: tool({
      description:
        "Wait (up to 5 minutes) for a background job such as an install, export or training run, then return the end of its log.",
      inputSchema: z.object({
        seconds: z.number().int().min(5).max(300),
        log_path: z.string().optional(),
      }),
      execute: async ({ seconds, log_path }) => {
        const tail = log_path
          ? ` && tail -n 40 ${JSON.stringify(dt.resolveWorkspacePath(log_path))}`
          : "";
        return (
          short(
            (
              await dt.execCommand(await toolbox(), `sleep ${seconds}${tail}`, {
                timeoutSec: seconds + 20,
              })
            ).output,
          ) || `Waited ${seconds}s.`
        );
      },
    }),
    search_web: tool({
      description:
        "Search the web for documentation, examples, current versions or facts. Returns titles, links and short extracts. Uses the user's web search credits (per website returned), so search with a precise query and only when it helps.",
      inputSchema: z.object({
        query: z.string().min(2).max(300),
        deep: z.boolean().optional().describe("True for a deeper research search (more sources)."),
      }),
      execute: async ({ query, deep }) => {
        const { searchWebCharged } = await import("@/lib/search.server");
        try {
          const res = await searchWebCharged({
            uid,
            query,
            limit: deep ? 8 : 5,
            deep: deep === true,
            feature: "codron",
            requestId: `codron:${workspaceId}:${ctx.requestId}:search:${query.slice(0, 80)}`,
          });
          if (!res.results.length) return "No results.";
          return short(
            res.results
              .map((r, n) => `${n + 1}. ${r.title}\n${r.url}\n${(r.snippet ?? "").slice(0, 600)}`)
              .join("\n\n"),
            12_000,
          );
        } catch (e) {
          return `Search unavailable: ${e instanceof Error ? e.message : "try again later"}.`;
        }
      },
    }),
    fetch_url: tool({
      description:
        "Fetch a public web page or raw file and return readable text (docs, READMEs, API references).",
      inputSchema: z.object({ url: z.string().url() }),
      execute: async ({ url }) => {
        if (!/^https?:\/\//i.test(url)) return "Only http(s) URLs are allowed.";
        const script = `curl -fsSL --max-time 25 -A 'Mozilla/5.0' ${JSON.stringify(url)} | python3 -c "import sys,re,html;t=sys.stdin.read();t=re.sub(r'(?is)<(script|style).*?</\\\\1>','',t);t=re.sub(r'<[^>]+>',' ',t);print(re.sub(r'\\\\s+',' ',html.unescape(t))[:15000])"`;
        return (
          short((await dt.execCommand(await toolbox(), script, { timeoutSec: 40 })).output) ||
          "Empty page."
        );
      },
    }),
    preview_url: tool({
      description:
        "Create a live preview link (1 hour) for a server running on a port, e.g. 5173 or 3000.",
      inputSchema: z.object({ port: z.number().int().min(1024).max(65535) }),
      execute: async ({ port }) =>
        `Live preview: ${await wsLib.createPreview(uid, workspaceId, port)}`,
    }),
    publish_site: tool({
      description:
        "Publish the project to the web at a permanent public BQ-Codron address (bqsqwadai.com/sites/<slug>/). Runs the production build and uploads the static output (index.html required, max 15 MB). Costs the user publish credits per version. NEVER call it on your own initiative: only when the user's latest message explicitly asks to publish, deploy or go live, and after the build passes.",
      inputSchema: z.object({
        slug: z
          .string()
          .max(40)
          .optional()
          .describe("Lowercase web address; omit to keep the current one."),
        folder: z
          .string()
          .max(200)
          .optional()
          .describe("Project folder, if not found automatically."),
      }),
      execute: async ({ slug, folder }) => {
        if (!ctx.allowPublish)
          return "Not published. Publishing only happens when the user presses Publish (or clearly asks you to publish in their message). Tell them the project is ready and they can press Publish at the top of the workspace.";
        const pub = await import("@/lib/codron-publish.server");
        const site = await pub.publishSite(uid, workspaceId, { slug, folder });
        return `Published v${site.version} (${site.files} files): ${site.url}`;
      },
    }),
    screenshot_preview: tool({
      description:
        "Look at the running app like the user would: takes a screenshot of a local server (for example port 5173) on a desktop, tablet or phone screen and returns the image plus any page errors. Use it after UI changes to check layout, spacing and that nothing is broken. The first use installs a headless browser (about a minute).",
      inputSchema: z.object({
        port: z.number().int().min(1024).max(65535).optional(),
        path: z.string().max(300).optional().describe("Page path, e.g. / or /settings"),
        device: z.enum(["desktop", "laptop", "tablet", "phone"]).optional(),
      }),
      execute: async ({ port, path, device }) => {
        try {
          const shot = await extras.screenshotPreview(uid, workspaceId, { port, path, device });
          return { ok: true, device: shot.device, errors: shot.errors, image: shot.base64 };
        } catch (e) {
          return { ok: false, error: e instanceof Error ? e.message : "Screenshot failed." };
        }
      },
      toModelOutput: ({ output }) => {
        const o = output as {
          ok: boolean;
          device?: string;
          errors?: string[];
          image?: string;
          error?: string;
        };
        if (!o?.ok || !o.image) return { type: "text", value: o?.error ?? "Screenshot failed." };
        return {
          type: "content",
          value: [
            {
              type: "text",
              text: `Screenshot (${o.device}).${o.errors?.length ? ` Page errors:\n${o.errors.join("\n")}` : " No page errors."}`,
            },
            { type: "image-data", data: o.image, mediaType: "image/png" },
          ],
        };
      },
    }),
    generate_asset: tool({
      description:
        "Create a real image for the project (logo, app icon, hero illustration, background, game sprite or texture) and save it into the workspace. Charged at the normal image creation price. Describe style, colours and subject; ask for a plain background for sprites and icons.",
      inputSchema: z.object({
        prompt: z.string().min(5).max(2000),
        path: z.string().max(200).describe("Where to save it, e.g. public/logo.png"),
        quality: z.enum(["standard", "hd"]).optional(),
      }),
      execute: async ({ prompt, path, quality }) => {
        try {
          const r = await extras.generateAsset(uid, workspaceId, ctx.idToken, {
            prompt,
            path,
            quality,
          });
          return `Saved image to ${r.path} (${Math.round(r.bytes / 1024)} KB).`;
        } catch (e) {
          return `Image not created: ${e instanceof Error ? e.message : "try again"}`;
        }
      },
    }),
    list_secrets: tool({
      description:
        "List the names of the project secrets (API keys the user saved for this project). Values are never shown; they are available as environment variables in run_command and start_background.",
      inputSchema: z.object({}),
      execute: async () => {
        const list = await extras.listSecrets(uid, workspaceId);
        return list.length ? list.map((x) => x.name).join("\n") : "No project secrets saved yet.";
      },
    }),
    checkpoint_create: tool({
      description:
        "Save a version (checkpoint) of every file before a big or risky change, or after a working milestone. The user can restore it from the Versions list.",
      inputSchema: z.object({
        label: z.string().max(120).describe("Short description, e.g. 'Before adding payments'"),
      }),
      execute: async ({ label }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const cp = await devtools.createCheckpoint(uid, workspaceId, label);
        return `Saved version v${cp.version} (${cp.sha}): ${cp.label}`;
      },
    }),
    checkpoint_list: tool({
      description: "List saved versions (checkpoints), newest first.",
      inputSchema: z.object({}),
      execute: async () => {
        const devtools = await import("@/lib/codron-devtools.server");
        const list = await devtools.listCheckpoints(uid, workspaceId);
        return list.length
          ? list.map((c) => `v${c.version} ${c.createdAt.slice(0, 16)} — ${c.label}`).join("\n")
          : "No saved versions yet.";
      },
    }),
    checkpoint_restore: tool({
      description:
        "Restore all files to a saved version. The current state is saved as a new version first, so this can be undone. Only use when the user asks or a change broke the project badly.",
      inputSchema: z.object({ version: z.number().int().min(1) }),
      execute: async ({ version }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        await devtools.restoreCheckpoint(uid, workspaceId, version);
        return `Restored files to v${version}. Reinstall dependencies or restart the dev server if needed.`;
      },
    }),
    search_code: tool({
      description:
        "Find text in every file of the workspace (like Find in files). Returns matching lines grouped by file with line numbers. Use it to locate where something is defined or used before editing. Skips node_modules, .git and build output.",
      inputSchema: z.object({
        query: z.string().min(1).max(200),
        regex: z.boolean().optional().describe("Treat query as an extended regular expression"),
        matchCase: z.boolean().optional(),
        glob: z.string().max(60).optional().describe("Only files matching, e.g. *.tsx"),
        folder: z.string().max(200).optional(),
      }),
      execute: async ({ query, regex, matchCase, glob, folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const { formatHits } = await import("@/lib/codron-search");
        try {
          const r = await devtools.searchCode(uid, workspaceId, query, { regex, matchCase, glob, folder });
          return short(formatHits(r.hits));
        } catch (e) {
          return e instanceof Error ? e.message : "Search failed.";
        }
      },
    }),
    run_tests: tool({
      description:
        "Detect the project's test runner (vitest, jest, npm test, pytest, gradle, cargo, go), run the tests and return a pass/fail summary with failures.",
      inputSchema: z.object({
        folder: z.string().max(200).optional(),
        filter: z.string().max(120).optional().describe("Optional test file or name filter"),
      }),
      execute: async ({ folder, filter }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const t = await devtools.runTests(uid, workspaceId, { folder, filter });
        if (t.noTests)
          return "No test runner found. Add tests (for example vitest for web projects, pytest for Python) and try again.";
        return `${t.passed ? "PASSED" : "FAILED"} (${t.runner}): ${t.passedCount} passed, ${t.failedCount} failed.\n${t.failures.join("\n")}\n--- last output ---\n${t.tail}`;
      },
    }),
    check_problems: tool({
      description:
        "Type-check and lint the project without changing files. Returns every error and warning with file and line, so you can fix them one by one.",
      inputSchema: z.object({ folder: z.string().max(200).optional() }),
      execute: async ({ folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const r = await devtools.problems(uid, workspaceId, folder);
        if (!r.problems.length) return r.summary;
        return `${r.summary}\n${r.problems
          .slice(0, 60)
          .map((p) => `${p.file}:${p.line}:${p.column} [${p.severity}/${p.source}] ${p.message}`)
          .join("\n")}`;
      },
    }),
    site_visitor_errors: tool({
      description:
        "Read the JavaScript errors real visitors hit on the published site (message, file, line, page, how often). Use it when the user says the live site is broken, then fix the cause in the code.",
      inputSchema: z.object({}),
      execute: async () => {
        const pub = await import("@/lib/codron-publish.server");
        const errs = await pub.siteErrors(uid, workspaceId).catch(() => null);
        if (!errs) return "The site isn't published yet.";
        if (!errs.length) return "No visitor errors have been reported.";
        return errs
          .slice(0, 20)
          .map((e) => `${e.source || "page"}${e.line ? `:${e.line}` : ""} on ${e.page} (seen ${e.count}×): ${e.message}`)
          .join("\n");
      },
    }),
    file_comments: tool({
      description:
        "Read the open comments people left on files and lines in this workspace (file, line, author, text). Use it when the user asks to address, fix or answer the comments.",
      inputSchema: z.object({ path: z.string().max(300).optional() }),
      execute: async ({ path }) => {
        const cm = await import("@/lib/codron-comments.server");
        const open = (await cm.listComments(workspaceId).catch(() => []))
          .filter((c) => !c.resolved && (!path || c.path === path));
        if (!open.length) return "There are no open comments.";
        return open
          .slice(0, 40)
          .map((c) => `${c.path}${c.line ? `:${c.line}` : ""} — ${c.authorName}: ${c.text}`)
          .join("\n");
      },
    }),
    read_console: tool({
      description:
        "Read the newest output of the running dev server or background command, with any errors and their file and line listed first.",
      inputSchema: z.object({ lines: z.number().int().min(20).max(400).optional() }),
      execute: async ({ lines }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const c = await devtools.consoleOutput(uid, workspaceId, lines ?? 120);
        if (!c.log) return "Nothing is running yet. Start the app with start_background first.";
        const errs = c.problems
          .filter((p) => p.severity === "error")
          .slice(0, 20)
          .map((p) => `${p.file}:${p.line} ${p.message}`);
        return `${errs.length ? `Errors:\n${errs.join("\n")}\n\n` : ""}--- output ---\n${short(c.lines.join("\n"))}`;
      },
    }),
    lint_and_fix: tool({
      description:
        "Run the project's linters/formatters (eslint, prettier, ruff, ktlint) and apply automatic fixes. Report what remains.",
      inputSchema: z.object({
        folder: z.string().max(200).optional(),
        fix: z.boolean().optional(),
      }),
      execute: async ({ folder, fix }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const l = await devtools.lint(uid, workspaceId, { folder, fix: fix ?? true });
        return `${l.clean ? "Clean." : "Issues remain:"}\n${short(l.output)}`;
      },
    }),
    install_package: tool({
      description:
        "Install packages with the project's own package manager (npm, pnpm, yarn, bun, pip, cargo, go) and record them in the manifest.",
      inputSchema: z.object({
        packages: z.array(z.string().max(120)).min(1).max(20),
        dev: z.boolean().optional(),
        folder: z.string().max(200).optional(),
      }),
      execute: async ({ packages, dev, folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const r = await devtools.installPackages(uid, workspaceId, { packages, dev, folder });
        return `${r.ok ? "Installed" : "Install failed"} with ${r.manager}.\n${short(r.output)}`;
      },
    }),
    site_audit: tool({
      description:
        "Check the built web page for performance, accessibility, SEO and best practices. Returns scores and the top fixes. Build the project first.",
      inputSchema: z.object({ folder: z.string().max(200).optional() }),
      execute: async ({ folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const a = await devtools.auditSite(uid, workspaceId, folder);
        return `Checked ${a.folder}/index.html\n${a.summary}`;
      },
    }),
    github_import: tool({
      description:
        "Clone one of the user's GitHub repositories into the workspace using their connected GitHub account.",
      inputSchema: z.object({
        repo: z.string().max(200).describe("owner/name or a github.com URL"),
        branch: z.string().max(100).optional(),
        folder: z.string().max(80).optional(),
      }),
      execute: async ({ repo, branch, folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const r = await devtools.githubImport(uid, workspaceId, { repo, branch, folder });
        return short(r.output);
      },
    }),
    github_push: tool({
      description:
        "Commit all changes and push them to the user's GitHub repository with their connected account. Only when the user asked to push or save to GitHub.",
      inputSchema: z.object({
        repo: z.string().max(200),
        message: z.string().max(200),
        branch: z.string().max(100).optional(),
        folder: z.string().max(200).optional(),
      }),
      execute: async ({ repo, message, branch, folder }) => {
        const devtools = await import("@/lib/codron-devtools.server");
        const r = await devtools.githubPush(uid, workspaceId, { repo, message, branch, folder });
        return `Pushed. ${r.url}`;
      },
    }),
    search_knowledge: tool({
      description:
        "Search the BQ Sqwad training library (published guides and reference material) for relevant notes.",
      inputSchema: z.object({ query: z.string().min(2) }),
      execute: async ({ query }) => {
        const rt = await import("@/lib/agent-runtime.server");
        // Published materials only; private agent memory is never exposed here.
        const corpus = (await rt.loadAgentCorpus().catch(() => [])).filter(
          (c) => c.origin !== "memory",
        );
        const hits = rt.retrieve(query, corpus, 4);
        if (!hits.length) return "No matching material in the training library.";
        return hits.map((h) => `## ${h.title}\n${h.content.slice(0, 1_500)}`).join("\n\n");
      },
    }),
    update_plan: tool({
      description:
        "Record the task plan and progress. Call at the start of every multi-step task and whenever a step is completed. Also saved to .codron/TASK.md so work can resume later.",
      inputSchema: z.object({
        goal: z.string().max(500).optional(),
        todo: z.array(z.object({ text: z.string().max(200), done: z.boolean() })).max(40),
        status_line: z.string().max(200).describe("One sentence: what you are doing now."),
        notes: z
          .string()
          .max(4000)
          .optional()
          .describe("Decisions, commands that work, known issues — anything needed to resume."),
      }),
      execute: async ({ goal, todo, status_line, notes }) => {
        const current = await session.readSession(uid, workspaceId);
        const g = goal ?? current.goal;
        await session.patchSession(workspaceId, uid, {
          todo,
          statusLine: status_line,
          ...(goal ? { goal } : {}),
        });
        const md = `# Task\n${g || "(not set)"}\n\n## Plan\n${todo.map((t) => `- [${t.done ? "x" : " "}] ${t.text}`).join("\n")}\n\n## Now\n${status_line}\n\n## Notes\n${notes ?? ""}\n`;
        await dt.writeFile(await toolbox(), ".codron/TASK.md", md).catch(() => undefined);
        const left = todo.filter((t) => !t.done).length;
        return `Plan saved (${todo.length - left}/${todo.length} done).`;
      },
    }),
    finish_task: tool({
      description:
        "Call once the whole task is complete and verified. Ends autopilot. Include what was built, how it was verified and anything left for the user.",
      inputSchema: z.object({
        summary: z.string().max(4000),
        suggestions: z
          .array(z.string().max(140))
          .max(4)
          .optional()
          .describe(
            "Up to 4 short next things the user might ask for, written as the user would type them.",
          ),
      }),
      execute: async ({ summary, suggestions }) => {
        await session.patchSession(workspaceId, uid, {
          suggestions: cleanSuggestions(suggestions),
          status: "done",
          autopilot: false,
          statusLine: "Task complete.",
          question: "",
          pendingAccount: null,
        });
        ctx.stop.reason = "done";
        return `Task marked complete. Write the final summary for the user now:\n${summary}`;
      },
    }),
    ask_user: tool({
      description:
        "Ask the user a question you truly cannot decide yourself (a real preference or missing information). Pauses the task until they answer.",
      inputSchema: z.object({ question: z.string().max(1000) }),
      execute: async ({ question }) => {
        await session.patchSession(workspaceId, uid, {
          status: "waiting_user",
          question,
          statusLine: "Waiting for your answer.",
        });
        ctx.stop.reason = "waiting_user";
        return "Question shown to the user. Stop now and wait for their reply.";
      },
    }),
    request_secret: tool({
      description:
        "Ask the user to add a project secret (an API key or password for a service THEY chose, e.g. STRIPE_SECRET_KEY). Pauses until they save it in the workspace's Secrets panel. Never ask them to paste keys into the chat.",
      inputSchema: z.object({
        name: z.string().max(64).describe("Environment variable name, e.g. OPENWEATHER_API_KEY"),
        reason: z
          .string()
          .max(500)
          .describe("What it is for and where they can get it, in plain words."),
      }),
      execute: async ({ name, reason }) => {
        const clean = normalizeSecretName(name);
        const have = (await extras.listSecrets(uid, workspaceId)).some((x) => x.name === clean);
        if (have) return `${clean} is already saved and available as an environment variable.`;
        await session.patchSession(workspaceId, uid, {
          status: "waiting_user",
          question: `Please add the secret ${clean} in Secrets. ${reason}`.slice(0, 1000),
          pendingSecret: { name: clean, reason },
          statusLine: `Waiting for you to add ${clean}.`,
        });
        ctx.stop.reason = "waiting_user";
        return `The user was asked to add ${clean} in the Secrets panel. Stop now and wait.`;
      },
    }),
    connected_accounts: tool({
      description:
        "List which of the user's own external accounts are connected (no secret values are returned).",
      inputSchema: z.object({}),
      execute: async () => {
        const connected = new Set((await accounts.listConnectedAccounts(uid)).map((a) => a.id));
        return CODRON_ACCOUNT_SERVICES.map(
          (s) => `${s.id}: ${connected.has(s.id) ? "connected" : "not connected"} — ${s.purpose}`,
        ).join("\n");
      },
    }),
    request_account: tool({
      description:
        "Ask the user to connect their OWN account for a paid or sign-in service (we never pay for it). Pauses the task until they connect it or choose the free alternative.",
      inputSchema: z.object({
        service: z.enum(CODRON_ACCOUNT_IDS as [string, ...string[]]),
        reason: z.string().max(500).describe("Why this task needs it, in plain words."),
      }),
      execute: async ({ service, reason }) => {
        const svc = findAccountService(service)!;
        const already = (await accounts.listConnectedAccounts(uid)).some((a) => a.id === service);
        if (already)
          return `${svc.name} is already connected. Use use_account with service "${service}".`;
        await session.patchSession(workspaceId, uid, {
          status: "needs_account",
          pendingAccount: { service, reason, alternative: svc.freeAlternative },
          statusLine: `Waiting for you to connect ${svc.name} or pick the free option.`,
        });
        ctx.stop.reason = "needs_account";
        return `The user was asked to connect ${svc.name}. Free alternative offered: ${svc.freeAlternative}. Stop now and wait.`;
      },
    }),
    use_account: tool({
      description:
        "Run a shell command with the user's connected account key available as environment variables (for example GITHUB_TOKEN for git push / pull requests, NETLIFY_AUTH_TOKEN for deploys, MESHY_API_KEY for 3D generation). Never print or save the key.",
      inputSchema: z.object({
        service: z.enum(CODRON_ACCOUNT_IDS as [string, ...string[]]),
        command: z.string().max(8000),
        timeout_seconds: z.number().int().min(5).max(600).optional(),
      }),
      execute: async ({ service, command, timeout_seconds }) => {
        const env = await accounts.accountEnv(uid, service);
        if (!env)
          return `${findAccountService(service)?.name ?? service} is not connected. Call request_account first, or use the free alternative.`;
        const r = await dt.execCommand(await toolbox(), command, {
          timeoutSec: timeout_seconds ?? 180,
          env,
        });
        return `exit ${r.exitCode}\n${short(accounts.redactSecrets(r.output, env))}`;
      },
    }),
  });
}

/** Convert generateText steps into a UI message so every client can render it. */
export function stepsToUiMessage(
  steps: Array<{ content: Array<Record<string, unknown>> }>,
): UIMessage {
  const parts: UIMessage["parts"] = [];
  for (const step of steps) {
    parts.push({ type: "step-start" } as UIMessage["parts"][number]);
    for (const c of step.content) {
      if (c.type === "text" && String(c.text ?? "").trim())
        parts.push({ type: "text", text: String(c.text) });
      if (c.type === "tool-result") {
        parts.push({
          type: `tool-${String(c.toolName)}`,
          toolCallId: String(c.toolCallId),
          state: "output-available",
          input: c.input,
          output: c.output,
        } as never);
      }
      if (c.type === "tool-error") {
        parts.push({
          type: `tool-${String(c.toolName)}`,
          toolCallId: String(c.toolCallId),
          state: "output-error",
          input: c.input,
          errorText: String((c.error as Error)?.message ?? c.error ?? "Tool failed"),
        } as never);
      }
    }
  }
  return { id: crypto.randomUUID(), role: "assistant", parts };
}

/**
 * One bounded background segment for an autopilot task, used when no browser
 * or app is driving it. Returns what happened for the runner log.
 */
export async function runBackgroundSegment(
  uid: string,
  workspaceId: string,
  opts: { maxSteps?: number; maxMs?: number } = {},
) {
  const session = await import("@/lib/codron-session.server");
  const { readCodronPricing } = await import("@/lib/codron-pricing.server");
  const { getBalance } = await import("@/lib/credits.server");
  const { getMainChatModel } = await import("@/lib/main-chat.server");
  const { CODRON_AGENT_SYSTEM } = await import("@/lib/codron-agent-prompt");

  const owner = `runner:${crypto.randomUUID().slice(0, 8)}`;
  if (!(await session.acquireLease(workspaceId, uid, owner, 10)))
    return { workspaceId, result: "busy" };
  try {
    const s = await session.readSession(uid, workspaceId);
    const stop = session.autopilotStopReason(s);
    if (stop) {
      if (stop !== s.status)
        await session.patchSession(workspaceId, uid, {
          status: stop,
          autopilot: stop === "idle" ? false : s.autopilot,
        });
      return { workspaceId, result: stop };
    }
    const pricing = await readCodronPricing();
    if (!pricing.items.agent_input_token.enabled || !pricing.items.agent_output_token.enabled)
      return { workspaceId, result: "agent_disabled" };
    if (Number((await getBalance(uid)).total ?? 0) < 2) {
      await session.patchSession(workspaceId, uid, {
        status: "out_of_credits",
        statusLine: "Paused: out of credits.",
      });
      return { workspaceId, result: "out_of_credits" };
    }
    const requestId = `bg${Date.now().toString(36)}${crypto.randomUUID().slice(0, 6)}`;
    // Two-way Git sync: bring in anything pushed to the linked repository first.
    const gitSync = await import("@/lib/codron-gitsync.server");
    await gitSync.pullBeforeTask(uid, workspaceId);
    const abort = new AbortController();
    // Tasks started by someone the owner shared with keep that person's limits and tools.
    let actorRole: import("@/lib/codron-access").CodronRole = "owner";
    if (s.startedBy && s.startedBy !== uid) {
      const access = await import("@/lib/codron-access.server");
      const r = await access.resolveRole({ uid: s.startedBy }, workspaceId).catch(() => null);
      if (!r || !(await import("@/lib/codron-access")).roleCan(r.role, "chat")) {
        await session.patchSession(workspaceId, uid, {
          status: "stopped",
          autopilot: false,
          statusLine: "Stopped: the person who started this task no longer has access.",
        });
        return { workspaceId, result: "stopped" };
      }
      actorRole = r.role;
    }
    const ctx: CodronAgentContext = {
      uid,
      actorUid: s.startedBy || uid,
      actorRole,
      workspaceId,
      requestId,
      pricing,
      stop: { reason: null },
      abort,
      deadline: s.deadline || undefined,
    };
    const tools = await buildCodronTools(ctx);
    // A task handed in from a team chat waits as the last user message: start on it directly.
    const lastStored = s.messages[s.messages.length - 1];
    const waitingTask = lastStored?.role === "user";
    const continueMsg: UIMessage = {
      id: crypto.randomUUID(),
      role: "user",
      parts: [{ type: "text", text: CODRON_AUTOPILOT_CONTINUE }],
    };
    const history = waitingTask ? [...s.messages] : [...s.messages, continueMsg];
    const { model } = getMainChatModel("normal", {
      modelId: "gpt-5.6-luna",
      useDedicatedKey: true,
    });
    let n = 0;
    const unwatch = watchTask(ctx);
    let result: Awaited<ReturnType<typeof generateText>>;
    try {
      result = await generateText({
        model,
        system: `${CODRON_AGENT_SYSTEM}\n\nWorkspace id: ${workspaceId}. Autopilot is ON: the user is away, keep working through the plan without asking unless truly blocked.`,
        messages: await modelMessages(history, tools),
        tools,
        stopWhen: stopConditions(ctx, opts.maxSteps ?? 12, opts.maxMs ?? 100_000),
        abortSignal: abort.signal,
        maxRetries: 1,
        onStepFinish: async (step) => {
          await billStep(ctx, step, n++);
        },
      });
    } catch (error) {
      if (ctx.stop.reason) return { workspaceId, result: ctx.stop.reason, steps: n };
      throw error;
    } finally {
      unwatch();
    }
    const reply = stepsToUiMessage(result.steps as never);
    const after = await session.readSession(uid, workspaceId);
    await session.patchSession(workspaceId, uid, {
      messages: waitingTask ? [...after.messages, reply] : [...after.messages, continueMsg, reply],
      segments: after.segments + 1,
    });
    if (ctx.stop.reason) {
      // Tell the owner (and whoever started it) that the task finished or needs them.
      const notify = await import("@/lib/codron-notify.server");
      void notify
        .notifyTaskStopped({
          workspaceId,
          ownerUid: uid,
          startedBy: s.startedBy && s.startedBy !== uid ? s.startedBy : null,
          reason: ctx.stop.reason,
        })
        .catch(() => undefined);
    }
    // Two-way Git sync: push this segment's work (never fails the task).
    if (n > 0) void gitSync.autoSyncAfterTask(uid, workspaceId);
    return { workspaceId, result: ctx.stop.reason ?? "continued", steps: n };
  } catch (error) {
    await session
      .patchSession(workspaceId, uid, {
        statusLine: `Background step failed: ${(error instanceof Error ? error.message : String(error)).slice(0, 160)}`,
      })
      .catch(() => undefined);
    return { workspaceId, result: "error" };
  } finally {
    await session.releaseLease(workspaceId, owner);
  }
}
