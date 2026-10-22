import { createFileRoute } from "@tanstack/react-router";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { ConnectorsPanel } from "@/components/settings/ConnectorsPanel";

export const Route = createFileRoute("/connectors")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Connectors — BQ Sqwad AI" },
      {
        name: "description",
        content: "Connect and manage the external services authorized for BQ Sqwad AI.",
      },
    ],
  }),
  component: ConnectorsPage,
});

function ConnectorsPage() {
  return (
    <Layout>
      <RequireAuth>
        <main className="mx-auto min-h-[70vh] w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
          <ConnectorsPanel />
        </main>
      </RequireAuth>
    </Layout>
  );
}
