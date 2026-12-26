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
import type { CodronPricingConfig } from "@/lib/codron-pricing";
import {
  CODRON_ACCOUNT_IDS,
  CODRON_ACCOUNT_SERVICES,
  findAccountService,
} from "@/lib/codron-accounts";

/** Tools that hand control back to the user and end the current segment. */
export const CODRON_STOP_TOOLS = ["finish_task", "request_account", "ask_user"] as const;
export const CODRON_AUTOPILOT_CONTINUE =
  "[autopilot] Continue the task. Re-read .codron/TASK.md for the plan and progress, then carry out the next steps. Call finish_task when everything is done and verified.";

export type CodronAgentContext = {
  uid: string;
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

export async function buildCodronTools(ctx: CodronAgentContext): Promise<ToolSet> {
  const wsLib = await import("@/lib/codron-workspace.server");
  const dt = await import("@/lib/daytona.server");
  const session = await import("@/lib/codron-session.server");
  const accounts = await import("@/lib/codron-accounts.server");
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
        const r = await dt.execCommand(await toolbox(), command, {
          timeoutSec: timeout_seconds ?? 120,
        });
        return `exit ${r.exitCode}\n${short(r.output)}`;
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
        await dt.execBackground(tb, command, `${dt.WORKSPACE_ROOT}/${log}`);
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
    search_code: tool({
      description: "Search the project for a regex pattern. Returns matching lines.",
      inputSchema: z.object({ pattern: z.string(), glob: z.string().optional() }),
      execute: async ({ pattern, glob }) => {
        const g = glob ? ` --include=${JSON.stringify(glob)}` : "";
        const cmd = `grep -rnI -E ${JSON.stringify(pattern)}${g} --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.venv --exclude-dir=dist --exclude-dir=tools . | head -n 200`;
        return (
          short((await dt.execCommand(await toolbox(), cmd, { timeoutSec: 30 })).output) ||
          "No matches."
        );
      },
    }),
    search_web: tool({
      description: "Free web search for documentation and examples. Returns titles and URLs.",
      inputSchema: z.object({ query: z.string().min(2) }),
      execute: async ({ query }) => {
        const script = `python3 - <<'PY'\nimport urllib.request,urllib.parse,re,html\nq=${JSON.stringify(query)}\nreq=urllib.request.Request('https://html.duckduckgo.com/html/?q='+urllib.parse.quote(q),headers={'User-Agent':'Mozilla/5.0'})\nt=urllib.request.urlopen(req,timeout=20).read().decode('utf8','ignore')\nfor m in list(re.finditer(r'class="result__a" href="([^"]+)"[^>]*>(.*?)</a>',t))[:8]:\n  u=m.group(1)\n  if 'uddg=' in u: u=urllib.parse.unquote(u.split('uddg=')[1].split('&')[0])\n  print(html.unescape(re.sub('<[^>]+>','',m.group(2))),'-',u)\nPY`;
        return (
          short((await dt.execCommand(await toolbox(), script, { timeoutSec: 40 })).output) ||
          "No results."
        );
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
        "Publish the project to the web at a permanent public BQ-Codron address (bqsqwadai.com/sites/<slug>/). Runs the production build and uploads the static output (index.html required, max 15 MB). Costs the user publish credits per version, so only call it when the user asked to publish, deploy or put the site live, and after the build passes.",
      inputSchema: z.object({
        slug: z.string().max(40).optional().describe("Lowercase web address; omit to keep the current one."),
        folder: z.string().max(200).optional().describe("Project folder, if not found automatically."),
      }),
      execute: async ({ slug, folder }) => {
        const pub = await import("@/lib/codron-publish.server");
        const site = await pub.publishSite(uid, workspaceId, { slug, folder });
        return `Published v${site.version} (${site.files} files): ${site.url}`;
      },
    }),
    checkpoint_create: tool({
      description:
        "Save a version (checkpoint) of every file before a big or risky change, or after a working milestone. The user can restore it from the Versions list.",
      inputSchema: z.object({ label: z.string().max(120).describe("Short description, e.g. 'Before adding payments'") }),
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
        if (t.noTests) return "No test runner found. Add tests (for example vitest for web projects, pytest for Python) and try again.";
        return `${t.passed ? "PASSED" : "FAILED"} (${t.runner}): ${t.passedCount} passed, ${t.failedCount} failed.\n${t.failures.join("\n")}\n--- last output ---\n${t.tail}`;
      },
    }),
    lint_and_fix: tool({
      description: "Run the project's linters/formatters (eslint, prettier, ruff, ktlint) and apply automatic fixes. Report what remains.",
      inputSchema: z.object({ folder: z.string().max(200).optional(), fix: z.boolean().optional() }),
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
      description: "Clone one of the user's GitHub repositories into the workspace using their connected GitHub account.",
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
      inputSchema: z.object({ summary: z.string().max(4000) }),
      execute: async ({ summary }) => {
        await session.patchSession(workspaceId, uid, {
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
    const abort = new AbortController();
    const ctx: CodronAgentContext = {
      uid,
      workspaceId,
      requestId,
      pricing,
      stop: { reason: null },
      abort,
      deadline: s.deadline || undefined,
    };
    const tools = await buildCodronTools(ctx);
    const continueMsg: UIMessage = {
      id: crypto.randomUUID(),
      role: "user",
      parts: [{ type: "text", text: CODRON_AUTOPILOT_CONTINUE }],
    };
    const history = [...s.messages, continueMsg];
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
      messages: [...after.messages, continueMsg, reply],
      segments: after.segments + 1,
    });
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
