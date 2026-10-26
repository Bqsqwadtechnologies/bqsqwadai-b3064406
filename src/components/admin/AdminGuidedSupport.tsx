import { useState } from "react";
import { BookOpen, Search, ShieldCheck, UserRound, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { supportSearch, supportDetail, supportMutate } from "@/lib/admin-support.functions";

const guides = [
  { title: "Sign-in and account access", terms: ["auth", "sign-in", "login", "token", "unauthorized"], steps: ["Confirm the user is using the intended BQ Sqwad AI account.", "Update the app from Google Play and reopen it.", "On the website, refresh and sign in again.", "If it continues, record the safe error code and reference code. Never request a password, OTP or access token."] },
  { title: "Connectors and provider authorization", terms: ["connector", "oauth", "composio", "gmail", "github", "drive", "calendar", "slack", "notion"], steps: ["Check whether the connector service is configured and available.", "Ask the user to open Connectors in BQ Sqwad AI and select Connect.", "Have the user complete provider consent with the intended provider account.", "Return to BQ Sqwad AI, refresh status, and confirm the provider is explicitly shown as connected.", "If it fails, capture provider name, safe error code and reference code. Never ask for provider credentials or tokens."] },
  { title: "File upload and processing", terms: ["upload", "file", "document", "pdf", "attachment"], steps: ["Confirm the file is non-empty and 25 MB or smaller.", "Retry on a stable connection and wait for the upload to finish.", "Check whether upload finalization completed before retrying.", "Record file type, approximate size and reference code without copying private file contents."] },
  { title: "Credits, plans and purchases", terms: ["credit", "billing", "purchase", "play", "balance", "subscription", "catalog"], steps: ["Confirm the app and website are signed into the same BQ account.", "Review the canonical balance, transaction ledger and Google Play entitlement where applicable.", "Never infer a successful purchase without a verified store/ledger record.", "Use the dedicated audited credit correction only with an explicit reason and permission."] },
  { title: "Live voice, camera and screen share", terms: ["voice", "camera", "microphone", "live", "audio", "screen"], steps: ["Check Android camera/microphone permissions and system privacy toggles.", "Close other apps using the microphone or camera, then restart the live session.", "Update the app and confirm the network is stable.", "Capture safe error code and app/device version; never view private screen content without the user's clear consent."] },
];
async function token() {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in with an administrator account first.");
  return user.getIdToken();
}
type SearchRow = Awaited<ReturnType<typeof supportSearch>>[number];
type Detail = Awaited<ReturnType<typeof supportDetail>>;

export function AdminGuidedSupport() {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SearchRow[]>([]);
  const [selected, setSelected] = useState<SearchRow | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [supportReply, setSupportReply] = useState("");
  const [message, setMessage] = useState("");
  const [guideIndex, setGuideIndex] = useState(0);

  const search = async () => {
    if (query.trim().length < 2) { setMessage("Enter at least two characters of an email or user ID."); return; }
    setLoading(true); setMessage("");
    try { setRows(await supportSearch({ data: { idToken: await token(), query: query.trim() } })); }
    catch { setMessage("Could not search accounts. Check administrator support permissions and retry."); }
    finally { setLoading(false); }
  };
  const openUser = async (row: SearchRow) => {
    setSelected(row); setDetail(null); setLoading(true); setMessage("");
    try { setDetail(await supportDetail({ data: { idToken: await token(), uid: row.uid } })); }
    catch { setMessage("Could not load the permitted support record. Retry or check the support role."); }
    finally { setLoading(false); }
  };
  const saveNote = async () => {
    if (!selected || note.trim().length < 4) { setMessage("Write a support note with at least four characters."); return; }
    setLoading(true); setMessage("");
    try {
      await supportMutate({ data: { idToken: await token(), uid: selected.uid, action: "note", reason: note.trim(), requestId: crypto.randomUUID(), confirmed: true } });
      setNote("");
      setDetail(await supportDetail({ data: { idToken: await token(), uid: selected.uid } }));
      setMessage("Saved to the audited support record.");
    } catch { setMessage("Could not save the note. Confirm your role permits support actions."); }
    finally { setLoading(false); }
  };
  const sendReply = async () => {
    if (!selected || supportReply.trim().length < 4) { setMessage("Write a reply of at least four characters."); return; }
    setLoading(true); setMessage("");
    try {
      await supportMutate({ data: { idToken: await token(), uid: selected.uid, action: "reply", reason: supportReply.trim(), requestId: crypto.randomUUID(), confirmed: true } });
      setSupportReply("");
      setDetail(await supportDetail({ data: { idToken: await token(), uid: selected.uid } }));
      setMessage("Reply saved. It is now available to the user in Help & Support.");
    } catch { setMessage("Could not send the reply. Confirm your role permits support actions."); }
    finally { setLoading(false); }
  };
  const corpus = (detail?.issues || []).map((issue) => [issue.category, issue.subject, issue.description].join(" ")).join(" ").toLowerCase();
  const guide = guides.find((item) => item.terms.some((term) => corpus.includes(term))) || guides[guideIndex];

  return <div className="space-y-5">
    <div className="panel space-y-4 p-5">
      <div className="flex items-center gap-2"><UserRound className="size-5 text-primary" /><h3 className="font-semibold">Secure user support lookup</h3></div>
      <p className="text-sm text-muted-foreground">Find an account by email or UID, review only role-permitted support fields, read linked support issues and record an audited support note. This tool does not take over a user's credentials or bypass provider consent.</p>
      <div className="flex flex-col gap-2 sm:flex-row"><Input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void search(); }} placeholder="User email or UID" aria-label="User email or UID" /><Button onClick={() => void search()} disabled={loading} className="gap-2"><Search className="size-4" />{loading ? "Working…" : "Find user"}</Button></div>
      {message && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">{message}</p>}
      {rows.length > 0 && <div className="space-y-2">{rows.map((row) => <button key={row.uid} type="button" onClick={() => void openUser(row)} className="w-full rounded-xl border border-border p-3 text-left hover:border-primary/50"><p className="font-medium">{row.fullName || row.email || row.uid}</p><p className="break-all text-xs text-muted-foreground">{row.email || "Email unavailable"} · {row.uid}</p><p className="mt-1 text-sm">Plan: {row.subscriptionPlan || "—"} · Credits: {row.credits ?? "—"} · {row.suspended ? "Suspended" : "Active"}</p></button>)}</div>}
      {selected && <div className="space-y-4 rounded-xl border border-primary/25 p-4">
        <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" /><h4 className="font-semibold">Support account details</h4></div>
        {loading && <p className="text-sm text-muted-foreground">Loading account support data…</p>}
        {detail && <>
          <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Account</p><p className="break-all font-medium">{detail.profile.email || selected.email || "Email unavailable"}</p><p className="text-xs text-muted-foreground">UID: {selected.uid}</p></div><div className="rounded-lg bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Balance and plan</p><p>{detail.profile.subscriptionPlan || "Plan unavailable"} · {detail.profile.credits ?? "—"} credits</p><p className="text-xs text-muted-foreground">Subscription credits: {detail.profile.subCredits ?? "—"}</p></div></div>
          <div><h4 className="mb-2 flex items-center gap-2 font-medium"><FileText className="size-4" />Linked support issues</h4>{detail.issues.length === 0 ? <p className="text-sm text-muted-foreground">No support tickets are linked to this account yet. Ask the user for the reference code displayed in their app or website.</p> : <div className="space-y-2">{detail.issues.map((issue) => <article key={issue.id} className="rounded-lg border border-border p-3"><div className="flex flex-wrap justify-between gap-2"><strong>{issue.subject || issue.refCode || "Support issue"}</strong><span className="text-xs text-muted-foreground">{issue.status || "open"} · {issue.category || "other"}</span></div><p className="mt-1 whitespace-pre-wrap text-sm">{issue.description || "No description supplied."}</p><p className="mt-1 text-xs text-muted-foreground">Reference: {issue.refCode || "not assigned"} · {issue.createdAt || "time unavailable"}</p></article>)}</div>}</div>
          <div><h4 className="mb-2 font-medium">Support notes (audited)</h4>{detail.notes.length === 0 ? <p className="text-sm text-muted-foreground">No notes recorded.</p> : <div className="space-y-2">{detail.notes.map((item) => <div key={item.id} className="rounded-lg bg-muted/50 p-3 text-sm"><p>{item.reason}</p><p className="mt-1 text-xs text-muted-foreground">{item.actorUid} · {item.createdAt}</p></div>)}</div>}<Textarea className="mt-3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Issue, steps tried and outcome. Never include passwords, OTPs, tokens or private chat content." /><Button className="mt-2" onClick={() => void saveNote()} disabled={loading || note.trim().length < 4}>Save audited note</Button></div>
          <div><h4 className="mb-2 font-medium">Reply to user</h4><p className="mb-2 text-sm text-muted-foreground">Send the user step-by-step instructions or explain the next action. This reply is visible in their Help & Support inbox.</p>{detail.replies.length === 0 ? <p className="text-sm text-muted-foreground">No replies sent yet.</p> : <div className="mb-3 space-y-2">{detail.replies.map((item) => <div key={item.id} className="rounded-lg border border-primary/20 p-3 text-sm"><p className="whitespace-pre-wrap">{item.message}</p><p className="mt-1 text-xs text-muted-foreground">{item.createdAt} · {item.read ? "Read" : "Unread"}</p></div>)}</div>}<Textarea value={supportReply} onChange={(e) => setSupportReply(e.target.value)} placeholder="Write safe troubleshooting steps for the user. Never include secrets." /><Button className="mt-2" onClick={() => void sendReply()} disabled={loading || supportReply.trim().length < 4}>Send reply to user</Button></div>
          <div className="rounded-xl border border-primary/25 p-4"><h4 className="mb-2 flex items-center gap-2 font-semibold"><BookOpen className="size-4 text-primary" />Guided troubleshooting</h4><p className="mb-3 text-sm text-muted-foreground">Choose a step-by-step playbook and walk the user through it. Steps are suggestions, not proof the issue is fixed.</p><label className="mb-2 block text-sm" htmlFor="support-guide">Issue type</label><select id="support-guide" className="mb-3 w-full rounded-lg border border-input bg-background p-2 text-sm" value={guideIndex} onChange={(e) => setGuideIndex(Number(e.target.value))}>{guides.map((item, index) => <option key={item.title} value={index}>{item.title}</option>)}</select><h5 className="font-medium">{guide.title}</h5><ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol><Button variant="outline" className="mt-3" onClick={() => setNote((old) => old + (old ? "\n\n" : "") + "Guide shared: " + guide.title + ". " + guide.steps.join(" "))}>Add guide to support note</Button></div>
          {detail.unavailable.length > 0 && <p className="text-xs text-muted-foreground">Unavailable sources: {detail.unavailable.join(", ")}. Missing data is not treated as healthy or empty.</p>}
        </>}
      </div>}
    </div>
  </div>;
}
