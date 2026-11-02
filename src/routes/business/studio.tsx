import { createFileRoute } from "@tanstack/react-router";
import { RequireAuth } from "@/components/RequireAuth";
import { BusinessToolStudio } from "@/components/business/BusinessToolStudio";
import { BusinessPlaybookConsole } from "@/components/business/BusinessPlaybookConsole";
import { BusinessStudioMetrics } from "@/components/business/BusinessStudioMetrics";

export const Route = createFileRoute("/business/studio")({
  component: () => (
    <RequireAuth>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 p-6">
        <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-semibold">Business Studio</h1><a href="/docs/business-ai/integration" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Business AI integration guide</a></header>
        <BusinessStudioMetrics />
        <BusinessToolStudio
          onConnect={() => {
            // The settings connector panel owns the authenticated Composio OAuth flow.
            window.location.assign("/settings#connectors");
          }}
        />
        <BusinessPlaybookConsole />
      </div>
    </RequireAuth>
  ),
});
