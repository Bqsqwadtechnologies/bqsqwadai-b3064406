import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { ConnectorsPanel } from "@/components/settings/ConnectorsPanel";

export const Route = createFileRoute("/connectors/oauth-return")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Connector authorization complete — BQ Sqwad AI" },
    ],
  }),
  component: ConnectorOAuthReturnPage,
});

function ConnectorOAuthReturnPage() {
  return (
    <Layout>
      <RequireAuth>
        <main className="mx-auto min-h-[70vh] w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
          <section className="mb-5 rounded-2xl border border-border bg-card p-5">
            <h1 className="text-xl font-semibold">Returning to BQ Sqwad AI</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your provider authorization has returned to BQ Sqwad AI. Connector status below is refreshed from the connected-account service; if it still shows disconnected, wait a moment and refresh.
            </p>
          </section>
          <ConnectorsPanel />
        </main>
      </RequireAuth>
    </Layout>
  );
}
