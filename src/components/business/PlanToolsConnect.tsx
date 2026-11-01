import { useState } from "react";
import { Button } from "@/components/ui/button";

export type PlanToolRow = { id: string; name: string; connected: boolean };

/** Catalog-driven tools — businesses choose what to connect (Composio). */
export function PlanToolsConnect({
  tools,
  onConnect,
}: {
  tools: PlanToolRow[];
  onConnect: (id: string) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div className="rounded-2xl border p-5">
      <h2 className="font-medium">Connect tools for your Business AI</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Use the tools on your plan. Nothing forces BVN or NIN — only what you enable.
      </p>
      <ul className="mt-4 space-y-3">
        {tools.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-medium">{t.name}</p>
              <p className="text-muted-foreground">{t.connected ? "Connected" : "Not connected"}</p>
            </div>
            {!t.connected ? (
              <Button
                size="sm"
                disabled={busy === t.id}
                onClick={async () => {
                  setBusy(t.id);
                  try {
                    await onConnect(t.id);
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Connect
              </Button>
            ) : null}
          </li>
        ))}
        {!tools.length ? <li className="text-muted-foreground">No tools listed on this plan yet.</li> : null}
      </ul>
    </div>
  );
}
