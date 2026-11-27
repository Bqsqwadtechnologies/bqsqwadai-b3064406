import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  BUSINESS_TOOL_CATALOG,
  groupCatalog,
  toolsForPlanOrAll,
  type CatalogTool,
} from "@/lib/business-tool-catalog";

type Props = {
  planToolIds?: string[] | null;
  connectedIds?: string[];
  onConnect?: (tool: CatalogTool) => void;
};

/** Broad, arranged studio. Every tool is optional. The business chooses. */
export function BusinessToolStudio({ planToolIds, connectedIds = [], onConnect }: Props) {
  const [query, setQuery] = useState("");
  const [onlyConnected, setOnlyConnected] = useState(false);
  const connected = useMemo(() => new Set(connectedIds), [connectedIds]);
  const base = toolsForPlanOrAll(planToolIds ?? null);
  const filtered = base.filter((t) => {
    const q = query.trim().toLowerCase();
    if (onlyConnected && !connected.has(t.id)) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.summary.toLowerCase().includes(q) ||
      t.category.includes(q)
    );
  });
  const groups = groupCatalog(filtered);

  return (
    <section className="bq-premium-workspace rounded-3xl border bg-background p-6 md:p-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Business AI</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">Connect what you already use</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Pick any tool on your plan. Identity and KYC are optional — you connect them yourself if you need them.
            The agent never asks customers for OTP, BVN, or NIN inside the chat.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          {BUSINESS_TOOL_CATALOG.length} tools · {connectedIds.length} connected
        </p>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Gmail, Stripe, KYC, your API…"
          className="h-11 flex-1 rounded-xl border bg-background px-4 text-sm"
        />
        <Button variant={onlyConnected ? "default" : "secondary"} onClick={() => setOnlyConnected((v) => !v)}>
          {onlyConnected ? "Showing connected" : "Show all"}
        </Button>
      </div>

      <div className="mt-8 space-y-8">
        {groups.map((group) => (
          <div key={group.category}>
            <h3 className="text-sm font-semibold">{group.label}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.tools.map((tool) => {
                const on = connected.has(tool.id);
                return (
                  <article key={tool.id} className="flex flex-col rounded-2xl border p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-medium">{tool.name}</h4>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {on ? "Connected" : "Optional"}
                      </span>
                    </div>
                    <p className="mt-2 flex-1 text-sm text-muted-foreground">{tool.summary}</p>
                    <Button
                      className="mt-4"
                      variant={on ? "secondary" : "default"}
                      onClick={() => onConnect?.(tool)}
                    >
                      {on ? "Manage" : "Connect"}
                    </Button>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
        {!groups.length ? (
          <p className="text-sm text-muted-foreground">No integrations are listed for this plan yet. Check your plan details or contact the workspace administrator.</p>
        ) : null}
      </div>
    </section>
  );
}
