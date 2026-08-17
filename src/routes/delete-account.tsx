import { useEffect, useState } from "react";
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LegalPage } from "@/components/legal/LegalPage";
import { publicPageMeta, canonical } from "@/lib/seo";
import { confirmDeletionRequest, submitDeletionRequest } from "@/lib/deletion.functions";

export const Route = createFileRoute("/delete-account")({
  validateSearch: (search: Record<string, unknown>) => ({
    id: typeof search["id"] === "string" ? search["id"] : undefined,
    token: typeof search["token"] === "string" ? search["token"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Delete your account & data — BQ Sqwad AI" },
      {
        name: "description",
        content:
          "Request deletion of your BQ Sqwad AI account and associated personal data. Submit your account email, confirm by email, and we permanently delete your data within 30 days.",
      },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [canonical("/delete-account")],
  }),
  component: DeleteAccount,
});

function DeleteAccount() {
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
    <LegalPage
      title="Account & Data Deletion Request"
      description="Request permanent deletion of your BQ Sqwad AI account and the personal data linked to it. You do not need to sign in or reinstall the app."
      updated="14 August 2026"
      sections={[
        {
          h: "How the request works",
          body: (
            <ol className="list-decimal space-y-2 pl-5">
              <li>Enter the email address of the BQ Sqwad AI account you want deleted.</li>
              <li>
                We email that address a confirmation link. Deletion only proceeds after you click
                it, so nobody can request deletion of an account they do not control.
              </li>
              <li>
                Once confirmed, our team processes the deletion and permanently removes your account
                and associated data within 30 days.
              </li>
              <li>You receive a final confirmation once the deletion is complete.</li>
            </ol>
          ),
        },
        {
          h: "What gets deleted",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>Your account and authentication identity (email / sign-in provider link).</li>
              <li>Your profile details, preferences, saved voice and memory settings.</li>
              <li>
                AI conversations, prompts, transcripts, generated text, images, video, animation and
                audio stored under your account.
              </li>
              <li>Files and uploads you sent for analysis, generation, editing or translation.</li>
              <li>Learning progress, companion history, business workspace content and referrals.</li>
              <li>Your remaining credit balance and any active subscription entitlement.</li>
            </ul>
          ),
        },
        {
          h: "What we must retain, and for how long",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="text-foreground">Payment and transaction records</strong> —
                retained for accounting, tax and anti-fraud obligations (typically up to 7 years, as
                required by applicable law). Card details are never held by us; they stay with our
                payment processor.
              </li>
              <li>
                <strong className="text-foreground">Security and abuse logs</strong> — retained in
                minimised form for up to 12 months to protect the service.
              </li>
              <li>
                <strong className="text-foreground">Aggregated / anonymised analytics</strong> —
                retained, but it can no longer be linked back to you.
              </li>
            </ul>
          ),
        },
        {
          h: "Important notes",
          body: (
            <ul className="list-disc space-y-2 pl-5">
              <li>Deletion is permanent and cannot be undone.</li>
              <li>Any active subscription is cancelled; unused credits are not refundable.</li>
              <li>
                You can cancel a pending request before it is processed by emailing us from the same
                address.
              </li>
            </ul>
          ),
        },
        {
          h: "Contact",
          body: (
            <p>
              For deletion-related questions, email{" "}
              <a href="mailto:hello@bqsqwadai.com" className="text-neon hover:underline">
                hello@bqsqwadai.com
              </a>{" "}
              from your account address. BQ Sqwad Technologies, bqsqwadai.com.
            </p>
          ),
        },
      ]}
    >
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
          <Textarea id="reason" name="reason" rows={4} placeholder="Anything you'd like us to know" />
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
    </LegalPage>
  );
}