import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { BusinessToolStudio } from "@/components/business/BusinessToolStudio";
import { BusinessPlaybookConsole } from "@/components/business/BusinessPlaybookConsole";
import { BusinessStudioMetrics } from "@/components/business/BusinessStudioMetrics";
import { getWorkspace } from "@/lib/business-workspace.functions";
import { getFirebaseAuth } from "@/lib/firebase";

function BusinessStudioPage() {
  const [planToolIds, setPlanToolIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const user = getFirebaseAuth().currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const snapshot = await getWorkspace({ data: { idToken: token } });
        const tier = snapshot.tier as unknown as { tools?: unknown; connectors?: unknown } | null;
        const listed = tier?.tools ?? tier?.connectors;
        const planFeatures = Array.isArray(snapshot.features) ? snapshot.features.map(String) : [];
        const featureTools: Record<string, string[]> = {
          knowledge: ["google_drive", "dropbox"],
          inbox: ["intercom", "zendesk", "freshdesk"],
          channel_telegram: ["telegram"],
          channel_whatsapp: ["whatsapp"],
          channel_instagram: ["instagram"],
          crm: ["hubspot", "salesforce", "zoho"],
          booking: ["google_calendar"],
          workflows: ["zapier", "slack"],
          documents: ["google_drive", "dropbox"],
          api_access: ["custom_api"],
        };
        const ids = Array.isArray(listed)
          ? listed.map((item) => typeof item === "string" ? item : String((item as Record<string, unknown>)?.id ?? (item as Record<string, unknown>)?.slug ?? "")).filter(Boolean)
          : [...new Set(planFeatures.flatMap((feature) => featureTools[feature] ?? []))];
        if (active) setPlanToolIds(ids);
      } catch {
        if (active) setPlanToolIds([]);
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">Business Studio</h1><a href="/docs/business-ai/integration" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Business AI integration guide</a></header>
      <BusinessStudioMetrics />
      {loaded ? (
        <BusinessToolStudio
          planToolIds={planToolIds}
          onConnect={() => {
            // The authenticated connector panel owns the OAuth consent flow.
            window.location.assign("/settings#connectors");
          }}
        />
      ) : (
        <section className="rounded-3xl border bg-background p-6 text-sm text-muted-foreground">Loading the integrations included with your plan…</section>
      )}
      <BusinessPlaybookConsole />
    </div>
  );
}

export const Route = createFileRoute("/business/studio")({
  component: () => <RequireAuth><BusinessStudioPage /></RequireAuth>,
});
