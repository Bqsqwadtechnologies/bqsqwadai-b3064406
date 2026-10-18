import { useEffect, useState } from "react";
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LegalDocumentView } from "@/components/legal/LegalDocumentView";
import { getLegalDocument } from "@/lib/legal.functions";
import { canonical } from "@/lib/seo";
import { confirmDeletionRequest, submitDeletionRequest } from "@/lib/deletion.functions";

export const Route = createFileRoute("/delete-account")({
  validateSearch: (search: Record<string, unknown>) => ({
    id: typeof search["id"] === "string" ? search["id"] : undefined,
    token: typeof search["token"] === "string" ? search["token"] : undefined,
  }),
  loader: () => getLegalDocument({ data: { slug: "delete-account" } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.title ?? "Delete your account & data"} — BQ Sqwad AI` },
      {
        name: "description",
        content:
          loaderData?.description ??
          "Request deletion of your BQ Sqwad AI account and associated personal data.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [canonical("/delete-account")],
  }),
  component: DeleteAccount,
});

function DeleteAccount() {
  const doc = Route.useLoaderData();
  const search = useSearch({ from: "/delete-account" });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailed, setEmailed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<"idle" | "working" | "done" | "failed">("idle");

  useEffect(() => {
    if (!search.id || !search.token) return;
    setConfirmState("working");
    confirmDeletionRequest({ data: { id: search.id, token: search.token } })
      .then(() => setConfirmState("done"))
      .catch(() => setConfirmState("failed"));
  }, [search.id, search.token]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setSending(true);
    setError(null);
    try {
      const res = await submitDeletionRequest({
        data: {
          email: String(fd.get("email") ?? ""),
          reason: String(fd.get("reason") ?? ""),
        },
      });
      setEmailed(res.emailed);
      setSent(true);
      form.reset();
    } catch {
      setError(
        "We couldn't submit that request just now — please email hello@bqsqwadai.com from your account address instead.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <LegalDocumentView doc={doc}>
      {confirmState !== "idle" && (
        <div className="rounded-xl border border-border p-4 text-sm">
          {confirmState === "working" && <p>Confirming your deletion request…</p>}
          {confirmState === "done" && (
            <p className="text-neon">
              Your deletion request is confirmed. Your account and associated data will be
              permanently deleted within 30 days, and we'll email you when it's done.
            </p>
          )}
          {confirmState === "failed" && (
            <p className="text-destructive">
              This confirmation link is invalid or has expired. Please submit the form again below.
            </p>
          )}
        </div>
      )}

      <form className="space-y-5 rounded-xl border border-border p-5" onSubmit={handleSubmit}>
        <div className="space-y-2">
          <Label htmlFor="email">Account email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
          <p className="text-xs text-muted-foreground">
            We send a confirmation link to this address. Deletion only starts once you confirm.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reason">Reason (optional)</Label>
          <Textarea
            id="reason"
            name="reason"
            rows={4}
            placeholder="Anything you'd like us to know"
          />
        </div>
        <Button type="submit" variant="hero" size="lg" className="w-full" disabled={sending}>
          {sending ? "Submitting…" : "Request account deletion"}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {sent && emailed && (
          <p className="text-sm text-neon">
            Request received. Check your inbox for a confirmation email from BQ Sqwad AI and click
            the link to confirm. Nothing is deleted until you confirm.
          </p>
        )}
        {sent && !emailed && (
          <p className="text-sm text-neon">
            Request received and logged. We couldn't send the confirmation email automatically — our
            team will contact you at that address to verify the request before anything is deleted.
          </p>
        )}
      </form>
    </LegalDocumentView>
  );
}
