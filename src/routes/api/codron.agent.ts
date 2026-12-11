/**
 * BQ-Codron agent endpoint: a streaming, tool-using coding agent that works
 * inside the caller's own workspace sandbox. Token usage is billed per step at
 * the admin-configured BQ-Codron rates; compute time is prepaid by the
 * workspace layer before every tool call.
 */
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, stepCountIs, tool, type UIMessage } from "ai";
import { z } from "zod";

const MAX_BODY = 2 * 1024 * 1024;
const MAX_STEPS = 40;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export const Route = createFileRoute("/api/codron/agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return json(413, { error: "too_large" });
        let body: { messages?: UIMessage[]; workspaceId?: string; requestId?: string };
        try { body = await request.json(); } catch { return json(400, { error: "invalid_json" }); }

        const idToken = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (idToken.length < 20) return json(401, { error: "SIGN_IN_REQUIRED", message: "Please sign in to use BQ-Codron." });
        let uid: string;
        try {
          const { verifyIdToken } = await import("@/lib/firebase-admin.server");
          uid = (await verifyIdToken(idToken)).uid;
        } catch {
          return json(401, { error: "SESSION_INVALID", message: "Your sign-in session expired. Please sign in again." });
        }

        const workspaceId = String(body.workspaceId ?? "");
        const requestId = String(body.requestId ?? crypto.randomUUID()).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || crypto.randomUUID();
        const messages = Array.isArray(body.messages) ? body.messages.slice(-30) : [];
        if (!messages.length) return json(400, { error: "no_messages" });

        const wsLib = await import("@/lib/codron-workspace.server");
        const dt = await import("@/lib/daytona.server");
        const { readCodronPricing } = await import("@/lib/codron-pricing.server");
        const { getBalance } = await import("@/lib/credits.server");
        const { getMainChatModel } = await import("@/lib/main-chat.server");
        const { CODRON_AGENT_SYSTEM } = await import("@/lib/codron-agent-prompt");

        // Opening the workspace verifies ownership and prepays compute time.
        let sandboxId: string;
        try {
          const opened = await wsLib.openWorkspace(uid, workspaceId);
          sandboxId = opened.ws.sandboxId;
        } catch (error) {
          return json(400, { error: "workspace_unavailable", message: error instanceof Error ? error.message : "Workspace unavailable." });
        }
        const pricing = await readCodronPricing();
        const p = pricing.items;
        if (!p.agent_input_token.enabled || !p.agent_output_token.enabled) {
          return json(403, { error: "agent_disabled", message: "The BQ-Codron agent is temporarily unavailable." });
        }
        const balance = await getBalance(uid);
        if (Number(balance.total ?? 0) < 2) {
          return json(402, { error: "INSUFFICIENT_CREDITS", message: "You need at least 2 credits to run BQ-Codron. Top up to continue." });
        }

        const toolbox = async () => (await wsLib.openWorkspace(uid, workspaceId)).toolbox;
        const short = (s: string, n = 20_000) => (s.length > n ? `${s.slice(0, n)}\n…[trimmed]` : s);

        const tools = {
          list_files: tool({
            description: "List files and folders in the workspace (node_modules, .git, .venv are hidden).",
            inputSchema: z.object({ path: z.string().optional().describe("Folder relative to the workspace root") }),
            execute: async ({ path }) => {
              const entries = await dt.listTree(await toolbox(), path ? dt.resolveWorkspacePath(path) : dt.WORKSPACE_ROOT);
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
            inputSchema: z.object({ path: z.string(), old_text: z.string().min(1), new_text: z.string() }),
            execute: async ({ path, old_text, new_text }) => {
              const tb = await toolbox();
              const current = await dt.readFile(tb, path);
              const count = current.split(old_text).length - 1;
              if (count !== 1) return `Edit failed: old_text matched ${count} times. Read the file and use a unique snippet.`;
              await dt.writeFile(tb, path, current.replace(old_text, new_text));
              return `Edited ${path}.`;
            },
          }),
          run_command: tool({
            description: "Run a shell command in the workspace and return exit code and output. For builds, tests, git, installs. Max 300 s.",
            inputSchema: z.object({ command: z.string(), timeout_seconds: z.number().int().min(5).max(300).optional() }),
            execute: async ({ command, timeout_seconds }) => {
              const r = await dt.execCommand(await toolbox(), command, { timeoutSec: timeout_seconds ?? 120 });
              return `exit ${r.exitCode}\n${short(r.output)}`;
            },
          }),
          start_background: tool({
            description: "Start a long-running process (dev server, watcher, training) that keeps running. Returns a log path.",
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
            inputSchema: z.object({ path: z.string(), lines: z.number().int().min(5).max(400).optional() }),
            execute: async ({ path, lines }) => {
              const safe = dt.resolveWorkspacePath(path);
              return short((await dt.execCommand(await toolbox(), `tail -n ${lines ?? 80} ${JSON.stringify(safe)}`, { timeoutSec: 10 })).output);
            },
          }),
          search_code: tool({
            description: "Search the project for a regex pattern (ripgrep/grep). Returns matching lines.",
            inputSchema: z.object({ pattern: z.string(), glob: z.string().optional() }),
            execute: async ({ pattern, glob }) => {
              const g = glob ? ` --include=${JSON.stringify(glob)}` : "";
              const cmd = `grep -rnI -E ${JSON.stringify(pattern)}${g} --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.venv --exclude-dir=dist --exclude-dir=tools . | head -n 200`;
              return short((await dt.execCommand(await toolbox(), cmd, { timeoutSec: 30 })).output) || "No matches.";
            },
          }),
          search_web: tool({
            description: "Free web search (no key) for documentation and examples. Returns titles and URLs.",
            inputSchema: z.object({ query: z.string().min(2) }),
            execute: async ({ query }) => {
              const script = `python3 - <<'PY'\nimport urllib.request,urllib.parse,re,html\nq=${JSON.stringify(query)}\nreq=urllib.request.Request('https://html.duckduckgo.com/html/?q='+urllib.parse.quote(q),headers={'User-Agent':'Mozilla/5.0'})\nt=urllib.request.urlopen(req,timeout=20).read().decode('utf8','ignore')\nfor m in list(re.finditer(r'class="result__a" href="([^"]+)"[^>]*>(.*?)</a>',t))[:8]:\n  u=m.group(1)\n  if 'uddg=' in u: u=urllib.parse.unquote(u.split('uddg=')[1].split('&')[0])\n  print(html.unescape(re.sub('<[^>]+>','',m.group(2))),'-',u)\nPY`;
              return short((await dt.execCommand(await toolbox(), script, { timeoutSec: 40 })).output) || "No results.";
            },
          }),
          fetch_url: tool({
            description: "Fetch a public web page or raw file and return readable text (docs, READMEs, API references).",
            inputSchema: z.object({ url: z.string().url() }),
            execute: async ({ url }) => {
              if (!/^https?:\/\//i.test(url)) return "Only http(s) URLs are allowed.";
              const script = `curl -fsSL --max-time 25 -A 'Mozilla/5.0' ${JSON.stringify(url)} | python3 -c "import sys,re,html;t=sys.stdin.read();t=re.sub(r'(?is)<(script|style).*?</\\\\1>','',t);t=re.sub(r'<[^>]+>',' ',t);print(re.sub(r'\\\\s+',' ',html.unescape(t))[:15000])"`;
              return short((await dt.execCommand(await toolbox(), script, { timeoutSec: 40 })).output) || "Empty page.";
            },
          }),
          preview_url: tool({
            description: "Create a live preview link (1 hour) for a server running on a port, e.g. 5173 or 3000.",
            inputSchema: z.object({ port: z.number().int().min(1024).max(65535) }),
            execute: async ({ port }) => `Live preview: ${await wsLib.createPreview(uid, workspaceId, port)}`,
          }),
        };

        const { model } = getMainChatModel("normal", { modelId: "gpt-5.6-luna", useDedicatedKey: true });
        const abort = new AbortController();
        request.signal?.addEventListener?.("abort", () => abort.abort());
        let billed = 0;

        const result = streamText({
          model,
          system: `${CODRON_AGENT_SYSTEM}\n\nWorkspace id: ${workspaceId} (sandbox ${sandboxId.slice(0, 8)}).`,
          messages: await convertToModelMessages(messages),
          tools,
          stopWhen: stepCountIs(MAX_STEPS),
          abortSignal: abort.signal,
          maxRetries: 1,
          onStepFinish: async (step) => {
            const usage = (step as { usage?: { inputTokens?: number; outputTokens?: number; inputTokenDetails?: { cacheReadTokens?: number } } }).usage ?? {};
            const input = Math.max(0, usage.inputTokens ?? 0);
            const cached = Math.min(input, Math.max(0, usage.inputTokenDetails?.cacheReadTokens ?? 0));
            const output = Math.max(0, usage.outputTokens ?? 0);
            const credits = (input - cached) * p.agent_input_token.credits + cached * p.agent_cached_input_token.credits + output * p.agent_output_token.credits;
            const n = (step as { stepNumber?: number }).stepNumber ?? Math.round(billed * 1000);
            try {
              await wsLib.chargeCodron(uid, credits, "BQ-Codron agent step", `codron:${workspaceId}:${requestId}:step:${n}`,
                { workspaceId, inputTokens: input, cachedInputTokens: cached, outputTokens: output });
              billed += credits;
            } catch {
              // Out of credits (or account issue): stop the agent cleanly.
              abort.abort();
            }
          },
        });
        return result.toUIMessageStreamResponse({
          onError: (error) => {
            const msg = error instanceof Error ? error.message : String(error);
            if (/abort/i.test(msg)) return "BQ-Codron stopped. If you ran out of credits, top up and say \"continue\".";
            return "BQ-Codron hit an error. Please try again.";
          },
        });
      },
    },
  },
});
