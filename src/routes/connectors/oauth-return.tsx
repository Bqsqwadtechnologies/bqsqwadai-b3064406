import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";

export const Route = createFileRoute("/connectors/oauth-return")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Return to BQ Sqwad AI" },
    ],
  }),
  component: ConnectorOAuthReturnPage,
});

function ConnectorOAuthReturnPage() {
  return (
    <Layout>
      <main className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-7 shadow-sm">
          <h1 className="text-2xl font-semibold">Return to BQ Sqwad AI</h1>
          <p className="mt-3 text-muted-foreground">
            The authorization page has returned here. Reopen BQ Sqwad AI and check Connectors to refresh the connection status.
          </p>
          <a
            className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 font-medium text-primary-foreground"
            href="/connectors?oauth=complete"
          >
            Open website Connectors
          </a>
        </div>
      </main>
    </Layout>
  );
}
