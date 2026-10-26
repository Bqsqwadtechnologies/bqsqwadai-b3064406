import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BookOpen, LifeBuoy, ShieldCheck, RefreshCw } from "lucide-react";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { submitSupportIssue, getMySupportReplies } from "@/lib/admin-support.functions";

export const Route = createFileRoute("/help")({
  head: () => ({ meta: [
    { title: "Help & Troubleshooting — BQ Sqwad AI" },
    { name: "description", content: "Step-by-step help for BQ Sqwad AI sign-in, connectors, uploads, credits, plans and live features." },
    { name: "robots", content: "index, follow" },
  ] }),
  component: HelpPage,
});

const guides = [
  { title: "Sign-in or account access", category: "account" as const, steps: ["Check that you are using the same account you registered with.", "Update the BQ Sqwad AI app from Google Play, or refresh the website.", "Sign out and sign back in if your session has expired.", "If it still fails, record the error reference code and send it to support. Never share your password or one-time code."] },
  { title: "Connect Gmail, Drive, GitHub or another connector", category: "connector" as const, steps: ["Open BQ Sqwad AI and go to Connectors.", "Choose the service and tap Connect.", "On the provider's official authorization page, choose the intended account and review the permissions.", "Return to BQ Sqwad AI and refresh the connector status.", "If the service still shows disconnected, submit a support report with the connector name and error reference. Do not send provider passwords or access tokens."] },
  { title: "Upload a file or PDF", category: "app" as const, steps: ["Check that the file is not empty and is no larger than 25 MB.", "Choose the file again and wait for the upload to finish.", "Keep the app or browser open and use a stable internet connection.", "If processing fails, retry once and note the reference code shown by BQ Sqwad AI."] },
  { title: "Credits, plans or purchases", category: "billing" as const, steps: ["Confirm the app and website are signed into the same BQ account.", "Refresh the balance and open the transaction or purchase history.", "For Android purchases, check the Google Play account used for the purchase.", "If the balance still differs, send support the purchase date, product name and reference code. Never send full card details."] },
  { title: "Live voice, camera or screen sharing", category: "app" as const, steps: ["Check camera and microphone permissions in Android Settings or your browser settings.", "Check the device's camera/microphone privacy toggles.", "Close other apps using the microphone or camera, then restart the live session.", "If it still fails, include your device type, app version and safe error reference in a support report."] },
  { title: "Plans or catalog not loading", category: "catalog" as const, steps: ["Check the internet connection and reopen the plans screen.", "On Android, confirm Google Play Store is updated and you are using the Play-installed app.", "Refresh the catalog and wait for the store to return live product details.", "If prices remain unavailable, report the reference code. BQ Sqwad AI should not guess or invent store prices."] },
];

function HelpPage() {
  const [active, setActive] = useState(1);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<"account" | "billing" | "connector" | "catalog" | "app" | "other">("connector");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [refCode, setRefCode] = useState("");
  const [replies, setReplies] = useState<Awaited<ReturnType<typeof getMySupportReplies>>>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);

  const refreshReplies = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) { setMessage("Please sign in to view support replies."); return; }
    setLoadingReplies(true);
    try { setReplies(await getMySupportReplies({ data: { idToken: await user.getIdToken() } })); }
    catch { setMessage("Could not load support replies. Check your connection and retry."); }
    finally { setLoadingReplies(false); }
  };

  const submit = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) { setMessage("Please sign in to BQ Sqwad AI before submitting a support request."); return; }
    if (subject.trim().length < 4 || description.trim().length < 8) { setMessage("Add a short subject and describe what happened."); return; }
    setBusy(true); setMessage(""); setRefCode("");
    try {
      const result = await submitSupportIssue({ data: {
        idToken: await user.getIdToken(),
        subject: subject.trim(),
        description: description.trim(),
        category,
        correlationCode: reference.trim(),
        requestId: crypto.randomUUID(),
      } });
      setRefCode(result.refCode);
      setMessage("Your support request was saved. Keep this reference code for follow-up.");
      setSubject(""); setDescription(""); setReference("");
    } catch {
      setMessage("We could not submit the request. Check your connection, sign in again if needed, and retry.");
    } finally { setBusy(false); }
  };

  return <Layout>
    <div className="container mx-auto max-w-5xl px-4 py-8">
      <PageHeader title="Help & Troubleshooting" description="Follow the steps below, or send a support request with the error reference so the team can investigate." />
      <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <Section title="Choose an issue" description="Step-by-step guidance for common problems.">
          <div className="panel space-y-2 p-3">{guides.map((guide, index) => <button key={guide.title} type="button" onClick={() => { setActive(index); setCategory(guide.category); }} className={"w-full rounded-xl border p-3 text-left " + (active === index ? "border-primary bg-primary/5" : "border-border hover:border-primary/40")}><span className="flex items-center gap-2 font-medium"><BookOpen className="size-4 text-primary" />{guide.title}</span></button>)}</div>
        </Section>
        <Section title={guides[active].title} description="Try each step in order. If a step does not match your screen, stop and report what you see.">
          <div className="panel p-5"><ol className="list-decimal space-y-3 pl-5 text-sm">{guides[active].steps.map((step) => <li key={step}>{step}</li>)}</ol><p className="mt-4 flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0 text-primary" />Support will never need your password, one-time login code, payment card number or provider access token.</p></div>
        </Section>
      </div>
      <Section title="Support replies" description="When the support team sends troubleshooting instructions, they appear here. Sign in first, then refresh to check for new replies.">
        <div className="panel space-y-3 p-5">
          <Button variant="outline" onClick={() => void refreshReplies()} disabled={loadingReplies} className="gap-2"><RefreshCw className="size-4" />{loadingReplies ? "Refreshing…" : "Refresh replies"}</Button>
          {replies.length === 0 ? <p className="text-sm text-muted-foreground">No replies loaded. Sign in and refresh to check for a support response.</p> : <div className="space-y-3">{replies.map((reply) => <article key={String(reply.id)} className="rounded-xl border border-border p-4"><p className="whitespace-pre-wrap text-sm">{String(reply.message || "")}</p><p className="mt-2 text-xs text-muted-foreground">{String(reply.createdAt || "")}</p></article>)}</div>}
        </div>
      </Section>
      <Section title="Contact support" description="If the guide did not solve the problem, send the team a short description and the safe reference code shown by the app or website.">
        <div className="panel space-y-4 p-5">
          <div className="grid gap-2"><Label htmlFor="help-category">Issue category</Label><select id="help-category" className="w-full rounded-lg border border-input bg-background p-2 text-sm" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}><option value="account">Account or sign-in</option><option value="billing">Credits or billing</option><option value="connector">Connector authorization</option><option value="catalog">Plans or catalog</option><option value="app">App, upload or live features</option><option value="other">Other</option></select></div>
          <div className="grid gap-2"><Label htmlFor="help-subject">Subject</Label><Input id="help-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={120} placeholder="For example: Gmail connector remains disconnected" /></div>
          <div className="grid gap-2"><Label htmlFor="help-description">What happened?</Label><Textarea id="help-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder="Tell us what you were trying to do, what happened, and which steps you tried." /></div>
          <div className="grid gap-2"><Label htmlFor="help-reference">Error reference code (if shown)</Label><Input id="help-reference" value={reference} onChange={(e) => setReference(e.target.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100))} maxLength={100} placeholder="BQ-… (optional)" /></div>
          <Button onClick={() => void submit()} disabled={busy} className="gap-2"><LifeBuoy className="size-4" />{busy ? "Submitting…" : "Send support request"}</Button>
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
          {refCode && <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 font-semibold">Support reference: {refCode}</p>}
        </div>
      </Section>
    </div>
  </Layout>;
}
