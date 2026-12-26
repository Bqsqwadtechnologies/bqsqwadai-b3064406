/**
 * BQ-Codron "Find in files": searches every file in the workspace and opens
 * a result in the editor. Same feature in the Android app (Code tab).
 */
import { useState } from "react";
import { CaseSensitive, Loader2, Regex, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Hit = { path: string; line: number; text: string };

export function CodeSearch({
  act,
  onOpen,
}: {
  act: Act;
  onOpen: (path: string, line: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [regex, setRegex] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await act({ action: "search", query, regex, matchCase });
      setHits((r.hits as Hit[]) ?? []);
      setTruncated(r.truncated === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed. Try again.");
      setHits(null);
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setQuery("");
    setHits(null);
    setError(null);
  };

  const groups = new Map<string, Hit[]>();
  for (const h of hits ?? []) groups.set(h.path, [...(groups.get(h.path) ?? []), h]);

  const toggle = (on: boolean) =>
    `rounded p-1 ${on ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted"}`;

  return (
    <div className="border-b border-border px-2 py-2">
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, 200))}
            placeholder="Find in files"
            aria-label="Find in files"
            className="h-7 pl-7 text-xs"
          />
        </div>
        <button
          type="button"
          title="Match case"
          aria-pressed={matchCase}
          className={toggle(matchCase)}
          onClick={() => setMatchCase(!matchCase)}
        >
          <CaseSensitive className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Pattern search"
          aria-pressed={regex}
          className={toggle(regex)}
          onClick={() => setRegex(!regex)}
        >
          <Regex className="h-3.5 w-3.5" />
        </button>
        {hits !== null && (
          <button type="button" title="Clear search" className={toggle(false)} onClick={clear}>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </form>
      {busy && (
        <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Searching…
        </div>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      {hits !== null && !busy && (
        <div className="mt-2 max-h-72 overflow-auto text-xs">
          <p className="mb-1 text-muted-foreground">
            {hits.length === 0
              ? "No matches."
              : `${hits.length} match${hits.length === 1 ? "" : "es"} in ${groups.size} file${groups.size === 1 ? "" : "s"}${truncated ? " (first 200 shown)" : ""}`}
          </p>
          {[...groups].map(([path, list]) => (
            <div key={path} className="mb-1">
              <div className="truncate font-medium" title={path}>
                {path}
              </div>
              {list.map((h) => (
                <button
                  key={`${path}:${h.line}`}
                  onClick={() => onOpen(path, h.line)}
                  className="flex w-full gap-2 rounded px-1 py-0.5 text-left hover:bg-muted"
                >
                  <span className="w-8 shrink-0 text-right text-muted-foreground">{h.line}</span>
                  <span className="truncate font-mono">{h.text}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
