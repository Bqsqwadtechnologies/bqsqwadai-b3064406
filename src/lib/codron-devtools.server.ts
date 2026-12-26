/**
 * Runs the BQ-Codron developer tools inside a workspace sandbox. Used by the
 * agent tools and by the workspace actions the website and the Android app
 * call, so every platform gets identical results.
 */
import * as dev from "./codron-devtools";

type Exec = (
  command: string,
  timeoutSec?: number,
  env?: Record<string, string>,
) => Promise<{ exitCode: number; output: string }>;

async function sandbox(uid: string, workspaceId: string): Promise<Exec> {
  const ws = await import("./codron-workspace.server");
  const dt = await import("./daytona.server");
  const { toolbox } = await ws.openWorkspace(uid, workspaceId);
  return (command, timeoutSec = 120, env) => dt.execCommand(toolbox, command, { timeoutSec, env });
}

export async function listCheckpoints(uid: string, workspaceId: string) {
  const run = await sandbox(uid, workspaceId);
  const r = await run(dev.checkpointListScript(), 30);
  return dev.parseCheckpoints(r.output);
}

export async function createCheckpoint(uid: string, workspaceId: string, label?: string) {
  const run = await sandbox(uid, workspaceId);
  const r = await run(dev.checkpointCreateScript(label), 60);
  const created = dev.parseCheckpointCreated(r.output);
  if (!created) throw new Error("The version could not be saved. Try again.");
  return { ...created, label: dev.cleanLabel(label) };
}

export async function restoreCheckpoint(uid: string, workspaceId: string, version: number) {
  const run = await sandbox(uid, workspaceId);
  const r = await run(dev.checkpointRestoreScript(version), 90);
  if (r.output.includes("__CODRON_NO_VERSION__")) throw new Error("That version no longer exists.");
  if (!r.output.includes(`__CODRON_RESTORED__${version}`))
    throw new Error("The version could not be restored. Try again.");
  return { restored: version };
}

export async function runTests(
  uid: string,
  workspaceId: string,
  opts: { folder?: string; filter?: string } = {},
) {
  const run = await sandbox(uid, workspaceId);
  const info = dev.parseProjectInfo((await run(dev.projectInfoScript(opts.folder), 20)).output);
  const runner = dev.detectTestRunner(info.files, info.packageJson);
  const script = dev.testRunScript(runner, opts.folder, opts.filter);
  if (!script) {
    return {
      runner,
      passed: false,
      passedCount: 0,
      failedCount: 0,
      failures: [],
      tail: "",
      noTests: true,
    };
  }
  const r = await run(script, 600);
  return { ...dev.summarizeTestOutput(runner, r.exitCode, r.output), noTests: false };
}

export async function lint(
  uid: string,
  workspaceId: string,
  opts: { fix?: boolean; folder?: string } = {},
) {
  const run = await sandbox(uid, workspaceId);
  const r = await run(dev.lintScript(opts.fix ?? true, opts.folder), 300);
  return { clean: r.exitCode === 0, output: r.output.slice(-8000) };
}

export async function installPackages(
  uid: string,
  workspaceId: string,
  opts: { packages: string[]; dev?: boolean; folder?: string },
) {
  const run = await sandbox(uid, workspaceId);
  const info = dev.parseProjectInfo((await run(dev.projectInfoScript(opts.folder), 20)).output);
  const manager = dev.detectPackageManager(info.files);
  const cmd = dev.installCommand(manager, opts.packages, opts.dev);
  const cd = opts.folder ? `cd ${dev.shq(opts.folder)} && ` : "";
  const r = await run(`${cd}${cmd} 2>&1 | tail -n 40`, 600);
  return { manager, ok: r.exitCode === 0, output: r.output.slice(-4000) };
}

export async function auditSite(uid: string, workspaceId: string, folder?: string) {
  const run = await sandbox(uid, workspaceId);
  const collected = dev.parseAuditCollect((await run(dev.auditCollectScript(folder), 30)).output);
  if (!collected) throw new Error("No web page found to check. Build the project first.");
  const result = dev.auditHtml(collected.html, collected.bytes);
  return { folder: collected.dir, ...result, summary: dev.formatAudit(result) };
}

async function githubEnv(uid: string) {
  const accounts = await import("./codron-accounts.server");
  const env = await accounts.accountEnv(uid, "github");
  if (!env?.GITHUB_TOKEN)
    throw new Error("Connect your GitHub account in BQ-Codron settings first.");
  return { env, redact: (t: string) => accounts.redactSecrets(t, env) };
}

export async function githubImport(
  uid: string,
  workspaceId: string,
  opts: { repo: string; folder?: string; branch?: string },
) {
  const script = dev.githubImportScript(opts.repo, opts.folder, opts.branch);
  const { env, redact } = await githubEnv(uid);
  const run = await sandbox(uid, workspaceId);
  const r = await run(script, 300, env);
  if (r.exitCode === 4)
    throw new Error("A folder with that name already exists. Choose another folder name.");
  if (r.exitCode !== 0)
    throw new Error(
      "The repository could not be imported. Check the name and that your GitHub account can see it.",
    );
  return { ok: true, output: redact(r.output).slice(-2000) };
}

export async function githubPush(
  uid: string,
  workspaceId: string,
  opts: { repo: string; message?: string; branch?: string; folder?: string },
) {
  const script = dev.githubPushScript(
    opts.repo,
    opts.message ?? "Update from BQ-Codron",
    opts.branch ?? "main",
    opts.folder,
  );
  const { env, redact } = await githubEnv(uid);
  const run = await sandbox(uid, workspaceId);
  const r = await run(script, 300, env);
  const out = redact(r.output);
  if (/rejected|denied|403|not found/i.test(out))
    throw new Error(
      "GitHub refused the push. Check that the repository exists and your account can write to it.",
    );
  return {
    ok: true,
    url: `https://github.com/${dev.parseRepo(opts.repo)}/tree/${opts.branch ?? "main"}`,
    output: out.slice(-2000),
  };
}

export async function searchCode(
  uid: string,
  workspaceId: string,
  query: string,
  opts: import("./codron-search").SearchOptions = {},
) {
  const search = await import("./codron-search");
  const problem = search.searchProblem(query, opts);
  if (problem) throw new Error(problem);
  const run = await sandbox(uid, workspaceId);
  const r = await run(search.searchScript(query, opts), 60);
  const hits = search.parseSearch(r.output);
  return { hits, truncated: hits.length >= search.SEARCH_MAX_RESULTS };
}

/* ------------- A2/A3/A5 Problems + Console, A24 per-file review ------------- */

export async function problems(uid: string, workspaceId: string, folder?: string) {
  const diag = await import("./codron-diagnostics");
  const run = await sandbox(uid, workspaceId);
  const r = await run(diag.problemsScript(folder), 300);
  if (diag.noCheckers(r.output))
    return {
      problems: [],
      summary: "This project has no type checker or linter set up yet.",
      checked: false,
    };
  const list = diag.parseProblems(r.output);
  return { problems: list, summary: diag.summarizeProblems(list).text, checked: true };
}

export async function consoleOutput(uid: string, workspaceId: string, lines?: number) {
  const diag = await import("./codron-diagnostics");
  const run = await sandbox(uid, workspaceId);
  const r = await run(diag.consoleScript(lines), 20);
  return diag.parseConsole(r.output);
}

export async function discardFile(uid: string, workspaceId: string, path: string) {
  const diag = await import("./codron-diagnostics");
  const script = diag.discardFileScript(path);
  const run = await sandbox(uid, workspaceId);
  // Save the current state first so undoing a file can itself be undone from Versions.
  await run(dev.checkpointCreateScript(`Before undoing ${path.slice(0, 80)}`), 60).catch(
    () => undefined,
  );
  const r = await run(script, 60);
  if (r.output.includes("__CODRON_NO_GIT__"))
    throw new Error("There are no saved changes to undo yet.");
  const done = diag.parseDiscard(r.output);
  if (!done) throw new Error("That file could not be undone. Try again.");
  return { undone: path, result: done };
}

export async function keepFiles(uid: string, workspaceId: string, paths: string[], label?: string) {
  const diag = await import("./codron-diagnostics");
  const script = diag.keepFilesScript(paths, label);
  const run = await sandbox(uid, workspaceId);
  const r = await run(script, 60);
  const n = Number(r.output.match(/__CODRON_KEPT__(\d+)/)?.[1] ?? 0);
  if (!n) throw new Error("Those files could not be kept. Try again.");
  return { kept: n };
}
