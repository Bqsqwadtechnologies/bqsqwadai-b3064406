/**
 * BQ-Codron code search: find text across every file in a workspace (like
 * "Find in files"). Pure helpers that build the shell command and read its
 * output, shared by the agent tool `search_code`, the website and the
 * Android app (through the `search` workspace action).
 */
import { shq } from "./codron-devtools";

export const SEARCH_MAX_RESULTS = 200;
const SKIP_DIRS = [
  "node_modules",
  ".git",
  "dist",
  "build",
  ".venv",
  "__pycache__",
  ".next",
  ".gradle",
  ".codron-logs",
  "tools",
];
const GLOB_RE = /^[\w*.?{},/-]{1,60}$/;
const FOLDER_RE = /^[\w./-]{1,200}$/;

export type SearchOptions = {
  regex?: boolean;
  matchCase?: boolean;
  /** Only files whose name matches, e.g. "*.tsx". */
  glob?: string;
  folder?: string;
  max?: number;
};

export type SearchHit = { path: string; line: number; text: string };

/** Plain-language problem with the search, or null when it can run. */
export function searchProblem(query: string, opts: SearchOptions = {}): string | null {
  if (!query.trim()) return "Type something to search for.";
  if (query.length > 200) return "Search for 200 characters or fewer.";
  if (opts.glob && !GLOB_RE.test(opts.glob))
    return "Use a simple file pattern like *.tsx or src/*.";
  if (opts.folder && (!FOLDER_RE.test(opts.folder) || opts.folder.split("/").includes("..")))
    return "Use a folder inside the workspace.";
  if (opts.regex) {
    try {
      new RegExp(query);
    } catch {
      return "That pattern isn't valid. Turn off pattern search to look for the exact text.";
    }
  }
  return null;
}

export function searchScript(query: string, opts: SearchOptions = {}): string {
  const max = Math.min(SEARCH_MAX_RESULTS, Math.max(1, Math.trunc(opts.max ?? SEARCH_MAX_RESULTS)));
  const flags = ["-rnIH", opts.regex ? "-E" : "-F", opts.matchCase ? "" : "-i", "-m 20"]
    .filter(Boolean)
    .join(" ");
  const skip = SKIP_DIRS.map((d) => `--exclude-dir=${d}`).join(" ");
  const include = opts.glob ? ` --include=${shq(opts.glob)}` : "";
  const where = opts.folder ? shq(opts.folder) : ".";
  return `grep ${flags} ${skip}${include} -e ${shq(query)} -- ${where} 2>/dev/null | cut -c1-400 | head -n ${max}`;
}

export function parseSearch(output: string): SearchHit[] {
  const hits: SearchHit[] = [];
  for (const raw of output.split("\n")) {
    const m = raw.match(/^(.+?):(\d+):(.*)$/);
    if (!m) continue;
    hits.push({
      path: m[1]!.replace(/^\.\//, ""),
      line: Number(m[2]),
      text: m[3]!.trim().slice(0, 300),
    });
  }
  return hits;
}

/** Hits grouped by file, files in first-seen order. */
export function groupHits(hits: SearchHit[]): Array<{ path: string; hits: SearchHit[] }> {
  const map = new Map<string, SearchHit[]>();
  for (const h of hits) map.set(h.path, [...(map.get(h.path) ?? []), h]);
  return [...map].map(([path, list]) => ({ path, hits: list }));
}

/** Short text summary for the agent. */
export function formatHits(hits: SearchHit[], max = SEARCH_MAX_RESULTS): string {
  if (!hits.length) return "No matches.";
  const files = groupHits(hits);
  const lines = files.map(
    (f) => `${f.path}\n${f.hits.map((h) => `  ${h.line}: ${h.text}`).join("\n")}`,
  );
  const more =
    hits.length >= max ? `\n(Showing the first ${max} matches; narrow the search for more.)` : "";
  return `${hits.length} match${hits.length === 1 ? "" : "es"} in ${files.length} file${files.length === 1 ? "" : "s"}:\n${lines.join("\n")}${more}`;
}
