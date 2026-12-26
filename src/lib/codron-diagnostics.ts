/**
 * BQ-Codron diagnostics shared by the website, the Android app (through
 * /api/native/codron) and the agent:
 *  - A3/A5 Problems: type and lint errors as file + line entries.
 *  - A2 Console: the live output of the running dev server, with errors made
 *    clickable (same parser).
 *  - A24 Review changes per file: list changed files and undo one file.
 * Pure functions only (shell scripts + parsers), fully unit-tested.
 */
import { shq } from "./codron-devtools";

export type ProblemSeverity = "error" | "warning";
export type CodronProblem = {
  file: string;
  line: number;
  column: number;
  severity: ProblemSeverity;
  message: string;
  source: "types" | "lint" | "build" | "runtime" | "python";
};

export const PROBLEMS_MAX = 200;
export const CONSOLE_MAX_LINES = 400;
const ROOTS = ["/home/daytona/workspace/", "/workspace/", "./"];

/** Workspace-relative path, or null for files outside the project (node_modules, internals). */
export function cleanProblemPath(raw: string): string | null {
  let p = raw
    .trim()
    .replace(/^file:\/\//, "")
    .replace(/\\/g, "/");
  for (const r of ROOTS) if (p.startsWith(r)) p = p.slice(r.length);
  if (!p || p.startsWith("/") || p.includes("node_modules/") || p.startsWith("node:")) return null;
  if (p.includes("..") || p.length > 300) return null;
  if (!/\.[A-Za-z0-9]{1,6}$/.test(p)) return null;
  return p;
}

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;

/** Strip colour codes and server internals from one output line. */
export function cleanLine(line: string): string {
  return line.replace(ANSI, "").replace(/\r$/, "");
}

type Rule = {
  re: RegExp;
  source: CodronProblem["source"];
  pick: (m: RegExpMatchArray) => {
    file: string;
    line: string;
    col?: string;
    sev?: string;
    msg: string;
  };
};

const RULES: Rule[] = [
  // TypeScript: src/App.tsx(12,5): error TS2322: Type ...
  {
    re: /^(.+?\.[cm]?[jt]sx?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+:\s*.+)$/,
    source: "types",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: m[4], msg: m[5] }),
  },
  // TypeScript pretty: src/App.tsx:12:5 - error TS2322: ...
  {
    re: /^(.+?\.[cm]?[jt]sx?):(\d+):(\d+)\s+-\s+(error|warning)\s+(TS\d+:\s*.+)$/,
    source: "types",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: m[4], msg: m[5] }),
  },
  // ESLint unix formatter: src/a.ts:3:7: 'x' is defined but never used. [Error/no-unused-vars]
  {
    re: /^(.+?\.\w{1,6}):(\d+):(\d+):\s+(.+?)\s+\[(Error|Warning)\/([^\]]+)\]$/,
    source: "lint",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: m[5], msg: `${m[4]} (${m[6]})` }),
  },
  // Ruff concise: app.py:4:1: F401 [*] `os` imported but unused
  {
    re: /^(.+?\.pyi?):(\d+):(\d+):\s+([A-Z]{1,4}\d{2,4})\s+(?:\[\*\]\s+)?(.+)$/,
    source: "python",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: "error", msg: `${m[5]} (${m[4]})` }),
  },
  // Vite / esbuild / Rollup: ✘ [ERROR] ... or "src/main.tsx:4:12: ERROR: Expected ..."
  {
    re: /^(.+?\.\w{1,6}):(\d+):(\d+):\s+(ERROR|WARNING|error|warning):\s+(.+)$/,
    source: "build",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: m[4], msg: m[5] }),
  },
  // Vite overlay / plugin errors: [plugin:vite:react-babel] /home/.../src/App.tsx: Unexpected token (12:4)
  {
    re: /^\[plugin:[^\]]+\]\s+(.+?\.\w{1,6}):\s+(.+?)\s+\((\d+):(\d+)\)\s*$/,
    source: "build",
    pick: (m) => ({ file: m[1], line: m[3], col: m[4], sev: "error", msg: m[2] }),
  },
  // Python traceback: File "/home/daytona/workspace/app.py", line 12, in <module>
  {
    re: /^\s*File "(.+?\.py)", line (\d+)/,
    source: "python",
    pick: (m) => ({ file: m[1], line: m[2], sev: "error", msg: "Python error raised here" }),
  },
  // Node stack frame: at fn (/home/daytona/workspace/server.js:10:3)
  {
    re: /^\s*at\s+(?:.*?\()?((?:\/|\.\/|[\w-]+\/)[^():]+?\.[cm]?[jt]sx?):(\d+):(\d+)\)?$/,
    source: "runtime",
    pick: (m) => ({ file: m[1], line: m[2], col: m[3], sev: "error", msg: "Error raised here" }),
  },
];

/** Parse compiler, linter, bundler and runtime output into clickable problems. */
export function parseProblems(output: string): CodronProblem[] {
  const out: CodronProblem[] = [];
  const seen = new Set<string>();
  const lines = output.split("\n").map(cleanLine);
  for (let i = 0; i < lines.length && out.length < PROBLEMS_MAX; i++) {
    const text = lines[i].trim();
    if (!text) continue;
    for (const rule of RULES) {
      const m = text.match(rule.re);
      if (!m) continue;
      const v = rule.pick(m);
      const file = cleanProblemPath(v.file);
      if (!file) break;
      let message = v.msg.trim().slice(0, 300);
      // Python: the real message is the last "Error: ..." line after the trace.
      if (rule.source === "python" && message === "Python error raised here") {
        const tail = lines
          .slice(i + 1, i + 30)
          .find((l) => /^\w+(Error|Exception):/.test(l.trim()));
        if (tail) message = tail.trim().slice(0, 300);
      }
      const p: CodronProblem = {
        file,
        line: Math.max(1, Number(v.line) || 1),
        column: Math.max(1, Number(v.col) || 1),
        severity: /warn/i.test(v.sev ?? "") ? "warning" : "error",
        message,
        source: rule.source,
      };
      const key = `${p.file}:${p.line}:${p.column}:${p.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(p);
      }
      break;
    }
  }
  return out.sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1) ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );
}

/** Errors first, then by file: counts for the summary line. */
export function summarizeProblems(problems: CodronProblem[]): {
  errors: number;
  warnings: number;
  files: number;
  text: string;
} {
  const errors = problems.filter((p) => p.severity === "error").length;
  const warnings = problems.length - errors;
  const files = new Set(problems.map((p) => p.file)).size;
  const text = !problems.length
    ? "No problems found."
    : `${errors} error${errors === 1 ? "" : "s"} and ${warnings} warning${warnings === 1 ? "" : "s"} in ${files} file${files === 1 ? "" : "s"}.`;
  return { errors, warnings, files, text };
}

/** Group problems by file for the panels (keeps the sorted order). */
export function groupProblems(
  problems: CodronProblem[],
): Array<{ file: string; items: CodronProblem[] }> {
  const map = new Map<string, CodronProblem[]>();
  for (const p of problems) map.set(p.file, [...(map.get(p.file) ?? []), p]);
  return [...map.entries()].map(([file, items]) => ({ file, items }));
}

/**
 * Script that type-checks and lints the project without changing files.
 * Runs only the checkers the project already uses.
 */
export function problemsScript(folder?: string): string {
  const cd = folder ? `cd ${shq(folder)} || exit 2; ` : "";
  return (
    cd +
    [
      "ran=0",
      `if [ -f tsconfig.json ] && [ -d node_modules/typescript ]; then ran=1; echo '## types'; timeout 240 npx --no-install tsc --noEmit --pretty false 2>&1 | head -n 400; fi`,
      `if [ -f package.json ] && [ -d node_modules/eslint ] && (ls eslint.config.* .eslintrc* >/dev/null 2>&1); then ran=1; echo '## lint'; timeout 240 npx --no-install eslint . -f unix --max-warnings=100000 2>&1 | head -n 400; fi`,
      `if ls *.py */*.py >/dev/null 2>&1; then ran=1; echo '## python'; (command -v ruff >/dev/null || pip install -q ruff >/dev/null 2>&1); ruff check . --output-format=concise --no-fix 2>&1 | head -n 300; fi`,
      `if [ "$ran" = 0 ]; then echo '__CODRON_NO_CHECKERS__'; fi`,
      "exit 0",
    ].join("; ")
  );
}

export function noCheckers(output: string): boolean {
  return output.includes("__CODRON_NO_CHECKERS__");
}

/** Script printing the newest dev-server log (background commands write to .codron-logs/). */
export function consoleScript(lines = 200): string {
  const n = Math.min(Math.max(Math.floor(lines) || 200, 20), CONSOLE_MAX_LINES);
  return [
    "f=$(ls -t .codron-logs/*.log 2>/dev/null | head -n 1)",
    `if [ -z "$f" ]; then echo '__CODRON_NO_LOG__'; exit 0; fi`,
    `echo "__CODRON_LOG__$(basename "$f")|$(stat -c %Y "$f" 2>/dev/null || echo 0)|$(stat -c %s "$f" 2>/dev/null || echo 0)"`,
    `tail -n ${n} "$f" | cut -c1-2000`,
  ].join("; ");
}

export type CodronConsole = {
  log: string | null;
  updatedAt: number;
  bytes: number;
  lines: string[];
  problems: CodronProblem[];
};

export function parseConsole(output: string): CodronConsole {
  if (output.includes("__CODRON_NO_LOG__"))
    return { log: null, updatedAt: 0, bytes: 0, lines: [], problems: [] };
  const m = output.match(/__CODRON_LOG__([^|\n]+)\|(\d+)\|(\d+)/);
  const body = m ? output.slice(output.indexOf(m[0]) + m[0].length).replace(/^\n/, "") : output;
  const lines = body
    .split("\n")
    .map(cleanLine)
    // Hide any token that slipped into a log line.
    .map((l) => l.replace(/(x-access-token:|Bearer\s+|token=)[^\s@&]+/gi, "$1***"))
    .slice(-CONSOLE_MAX_LINES);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return {
    log: m?.[1] ?? null,
    updatedAt: Number(m?.[2] ?? 0) * 1000,
    bytes: Number(m?.[3] ?? 0),
    lines,
    problems: parseProblems(lines.join("\n")),
  };
}

/** Problem for one console line (so the line itself can be clicked). */
export function problemForLine(line: string): CodronProblem | null {
  return parseProblems(line)[0] ?? null;
}

/* ------------------------- A24 review changes per file ------------------------ */

export type ChangedFile = { path: string; kind: "added" | "modified" | "deleted" | "renamed" };

/** Parse `git status --short` into changed files. */
export function parseChangedFiles(status: string): ChangedFile[] {
  const out: ChangedFile[] = [];
  for (const raw of status.split("\n")) {
    if (raw.length < 4) continue;
    const code = raw.slice(0, 2);
    let path = raw.slice(3).trim();
    if (path.includes(" -> ")) path = path.split(" -> ")[1];
    path = path.replace(/^"|"$/g, "");
    if (!path) continue;
    const kind: ChangedFile["kind"] = code.includes("R")
      ? "renamed"
      : code.includes("D")
        ? "deleted"
        : code.includes("?") || code.includes("A")
          ? "added"
          : "modified";
    out.push({ path, kind });
  }
  return out;
}

/** Split a unified diff into one chunk per file (keyed by the new path). */
export function splitDiffByFile(diff: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = diff.split(/^(?=diff --git )/m);
  for (const part of parts) {
    const m = part.match(/^diff --git a\/(.+?) b\/(.+)$/m);
    if (!m) continue;
    out[m[2].trim()] = part.replace(/\n$/, "");
  }
  return out;
}

const SAFE_PATH = /^(?!\/)(?!.*\.\.)[\w@+.,\- /()[\]]{1,300}$/;

export function validChangePath(path: string): boolean {
  return SAFE_PATH.test(path) && !path.startsWith(".git/") && path !== ".git";
}

/**
 * Undo the changes to one file: put back the last saved version, or remove a
 * new file. A checkpoint is saved first so the undo can be undone.
 */
export function discardFileScript(path: string): string {
  if (!validChangePath(path)) throw new Error("Choose a file to undo.");
  const p = shq(path);
  return [
    "if [ ! -d .git ]; then echo '__CODRON_NO_GIT__'; exit 3; fi",
    `if git cat-file -e HEAD:${p} 2>/dev/null; then git reset -q HEAD -- ${p} >/dev/null 2>&1; git checkout HEAD -- ${p} && echo '__CODRON_UNDONE__restored'; else git rm -q --cached -f -- ${p} >/dev/null 2>&1; rm -rf -- ${p} && echo '__CODRON_UNDONE__removed'; fi`,
  ].join("; ");
}

export function parseDiscard(output: string): "restored" | "removed" | null {
  const m = output.match(/__CODRON_UNDONE__(restored|removed)/);
  return m ? (m[1] as "restored" | "removed") : null;
}

/** Mark files as reviewed ("keep"): commit only those files as a saved version. */
export function keepFilesScript(paths: string[], label?: string): string {
  const list = paths.filter(validChangePath).slice(0, 200);
  if (!list.length) throw new Error("Choose the files to keep.");
  const msg = shq(
    `BQ-Codron: kept ${list.length} reviewed file${list.length === 1 ? "" : "s"}${label ? ` — ${label.slice(0, 80)}` : ""}`,
  );
  return [
    "if [ ! -d .git ]; then git init -q; fi",
    'git config user.name >/dev/null 2>&1 || git config user.name "BQ-Codron"',
    'git config user.email >/dev/null 2>&1 || git config user.email "codron@bqsqwadai.com"',
    `git add -A -- ${list.map(shq).join(" ")}`,
    `git commit -q -m ${msg} -- ${list.map(shq).join(" ")} >/dev/null 2>&1 || true`,
    `echo "__CODRON_KEPT__${list.length}"`,
  ].join("; ");
}
