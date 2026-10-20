import { createFileRoute } from "@tanstack/react-router";
import { Spinner } from "@/components/ui/spinner";
import { useCallback, useEffect, useState } from "react";
import { Receipt, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Layout } from "@/components/Layout";
import { RequireAuth } from "@/components/RequireAuth";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";
import { getMyReceipts } from "@/lib/credits.functions";
import { formatCredits } from "@/lib/pricing";

export const Route = createFileRoute("/receipts")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Usage receipts — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "See exactly what every BQ Sqwad AI generation cost you: credits charged, tokens used and the BQ engine behind each request.",
      },
      { property: "og:title", content: "Usage receipts — BQ Sqwad AI" },
      {
        property: "og:description",
        content: "Transparent per-generation credit receipts for your BQ Sqwad AI account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReceiptsPage,
});

type Data = Awaited<ReturnType<typeof getMyReceipts>>;

const KIND_LABEL: Record<string, string> = {
  charged: "Charged",
  free: "Free daily request",
  refunded: "Refunded",
  included: "Included",
};

function ReceiptsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      setData(await getMyReceipts({ data: { idToken, limit: 100 } }));
    } catch {
      toast.error("Could not load your receipts. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Layout>
      <RequireAuth>
        <Section
          eyebrow="Transparency"
          title="Usage receipts"
          description="Credits are never a flat fee per message — every request is priced from the work it actually needed. Here is the receipt for each one."
        >
          <h1 className="sr-only">Your BQ Sqwad AI usage receipts</h1>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="panel px-4 py-3">
              <p className="text-xs text-muted-foreground">BQ Credits</p>
              <p className="text-xl font-bold text-neon">
                {formatCredits(data?.balance.total ?? 0)}
              </p>
            </div>
            {data ? (
              <>
                <div className="panel px-4 py-3">
                  <p className="text-xs text-muted-foreground">Requests shown</p>
                  <p className="text-xl font-bold">{data.totals.requests}</p>
                </div>
                <div className="panel px-4 py-3">
                  <p className="text-xs text-muted-foreground">Credits used</p>
                  <p className="text-xl font-bold">{formatCredits(data.totals.credits)}</p>
                </div>
                <div className="panel px-4 py-3">
                  <p className="text-xs text-muted-foreground">Free requests</p>
                  <p className="text-xl font-bold">{data.totals.freeRequests}</p>
                </div>
              </>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => void load()} disabled={busy}>
              {busy ? (
                <Spinner className="mr-2 h-4 w-4 animate-pulse" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Refresh
            </Button>
          </div>

          {busy && !data ? (
            <div className="flex justify-center py-10">
              <Spinner className="h-6 w-6 animate-pulse text-neon" />
            </div>
          ) : data && data.receipts.length > 0 ? (
            <div className="space-y-3">
              {data.receipts.map((receipt) => (
                <article key={receipt.id} className="panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        <Receipt className="h-4 w-4 text-neon" />
                        {receipt.feature}
                        <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {KIND_LABEL[receipt.kind] ?? "Charged"}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {new Date(receipt.createdAt).toLocaleString()} · {receipt.engine} · receipt{" "}
                        <span className="font-mono">{receipt.receiptNo}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-neon">
                        {receipt.creditsCharged.toFixed(4)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">credits</p>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">Input tokens</dt>
                      <dd className="font-semibold">{receipt.inputTokens.toLocaleString()}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Output tokens</dt>
                      <dd className="font-semibold">{receipt.outputTokens.toLocaleString()}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Cached tokens</dt>
                      <dd className="font-semibold">
                        {receipt.cachedInputTokens.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Balance after</dt>
                      <dd className="font-semibold">{formatCredits(receipt.balanceAfter)}</dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No receipts yet — start a chat or a generation and your usage will appear here.
            </p>
          )}
        </Section>
      </RequireAuth>
    </Layout>
  );
}