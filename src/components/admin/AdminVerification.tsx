import { useCallback, useEffect, useState } from "react";
import { Fingerprint, KeyRound, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { startRegistration } from "@simplewebauthn/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminGeneratePasskeyRegistrationOptions,
  adminVerifyPasskeyRegistration,
} from "@/lib/admin-learning.functions";
import {
  adminStepUpStatus,
  adminListSecurityQuestions,
  adminSaveSecurityQuestion,
  adminDeleteSecurityQuestion,
  adminTotpStatus,
  adminTotpBegin,
  adminTotpConfirm,
  adminTotpRemove,
} from "@/lib/admin-stepup.functions";

type Question = { id: string; question: string; createdAt: string };

async function idToken(): Promise<string> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Your session expired. Please sign in again.");
  return user.getIdToken();
}

/**
 * Admin Verification Centre — where an admin enrols the factors that unlock
 * sensitive actions: a device passkey (fingerprint / Face ID / security key)
 * and their own security questions with answers only they know.
 */
export function AdminVerification() {
  const [busy, setBusy] = useState(false);
  const [passkeyReady, setPasskeyReady] = useState<boolean | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");

  const load = useCallback(async () => {
    try {
      const token = await idToken();
      const [status, list] = await Promise.all([
        adminStepUpStatus({ data: { idToken: token } }) as Promise<{ passkeyAvailable: boolean }>,
        adminListSecurityQuestions({ data: { idToken: token } }) as Promise<Question[]>,
      ]);
      setPasskeyReady(status.passkeyAvailable);
      setQuestions(list);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load verification settings.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createPasskey = async () => {
    setBusy(true);
    try {
      const token = await idToken();
      const options = await adminGeneratePasskeyRegistrationOptions({ data: { idToken: token } });
      const registration = await startRegistration({ optionsJSON: options as never });
      await adminVerifyPasskeyRegistration({ data: { idToken: await idToken(), registration } });
      toast.success("Passkey created. You can now verify sensitive actions with your fingerprint.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Passkey creation failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveQuestion = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const list = (await adminSaveSecurityQuestion({
        data: { idToken: await idToken(), question: question.trim(), answer: answer.trim() },
      })) as Question[];
      setQuestions(list);
      setQuestion("");
      setAnswer("");
      toast.success("Security question saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the question.");
    } finally {
      setBusy(false);
    }
  };

  const removeQuestion = async (id: string) => {
    setBusy(true);
    try {
      const list = (await adminDeleteSecurityQuestion({
        data: { idToken: await idToken(), id },
      })) as Question[];
      setQuestions(list);
      toast.success("Security question removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the question.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ShieldCheck className="size-5 text-neon" />
          Admin Verification
        </h2>
        <p className="text-sm text-muted-foreground">
          Set up how you prove it's really you before pricing changes, role changes, credit
          adjustments and account deletions. Verification stays valid for 5 minutes.
        </p>
      </header>

      <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <Fingerprint className="size-4" /> Device passkey
            </h3>
            <p className="text-xs text-muted-foreground">
              {passkeyReady === null
                ? "Checking…"
                : passkeyReady
                  ? "A passkey is registered on this account."
                  : "No passkey yet — create one to use fingerprint or Face ID."}
            </p>
          </div>
          <Button variant="hero" className="gap-2" onClick={createPasskey} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            {passkeyReady ? "Add another passkey" : "Create passkey"}
          </Button>
        </div>
      </div>

      <AuthenticatorCard />

      <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-medium">Security questions</h3>
          <p className="text-xs text-muted-foreground">
            You write the question and the answer. Answers are stored only as a salted digest — they
            can never be read back, not even by another admin. One randomly chosen question must be
            answered before a sensitive action runs. Five wrong answers locks questions for 15 minutes.
          </p>
        </div>

        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={saveQuestion}>
          <div className="space-y-1">
            <Label htmlFor="aq-question">Question</Label>
            <Input
              id="aq-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="What was the name of my first office?"
              maxLength={200}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="aq-answer">Answer</Label>
            <Input
              id="aq-answer"
              type="password"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Answer only you know"
              maxLength={200}
              required
            />
          </div>
          <Button type="submit" className="gap-2" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Save
          </Button>
        </form>

        {questions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No security questions yet.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {questions.map((q) => (
              <li key={q.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm">{q.question}</p>
                  <p className="text-xs text-muted-foreground">
                    Added {new Date(q.createdAt).toLocaleString()}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1 text-destructive"
                  onClick={() => removeQuestion(q.id)}
                  disabled={busy}
                >
                  <Trash2 className="size-4" /> Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Authenticator app (Google Authenticator, Microsoft Authenticator, Authy…). */
function AuthenticatorCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await adminTotpStatus({ data: { idToken: await idToken() } });
      setEnabled(r.enabled);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load authenticator status.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  };

  const start = () => run(async () => {
    const r = await adminTotpBegin({ data: { idToken: await idToken() } });
    const QR = await import("qrcode");
    setSetup({ secret: r.secret, qr: await QR.toDataURL(r.uri, { margin: 1, width: 220 }) });
    setCode("");
  });
  const confirm = () => run(async () => {
    await adminTotpConfirm({ data: { idToken: await idToken(), code } });
    toast.success("Authenticator app connected. Your admin account is now protected by MFA.");
    setSetup(null); setCode(""); await load();
  });
  const remove = () => run(async () => {
    await adminTotpRemove({ data: { idToken: await idToken(), code } });
    toast.success("Authenticator app removed.");
    setCode(""); await load();
  });

  return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4" /> Authenticator app</h3>
        <p className="text-xs text-muted-foreground">
          {enabled === null ? "Checking…" : enabled
            ? "Connected. Use the 6-digit code from your authenticator app to verify sensitive actions."
            : "Use Google Authenticator, Microsoft Authenticator or Authy to get a new 6-digit code every 30 seconds."}
        </p>
      </div>

      {!enabled && !setup && (
        <Button variant="hero" className="gap-2" onClick={start} disabled={busy || enabled === null}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Set up authenticator app
        </Button>
      )}

      {setup && (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
          <img src={setup.qr} alt="QR code to scan with your authenticator app" className="size-[220px] rounded-lg bg-foreground p-2" />
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
              <li>Open your authenticator app and tap “Add” or “+”.</li>
              <li>Scan this QR code, or type the key below.</li>
              <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <p className="break-all rounded-md border border-border/60 p-2 font-mono text-xs">{setup.secret}</p>
            <div className="flex gap-2">
              <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" aria-label="Authenticator code" />
              <Button onClick={confirm} disabled={busy || code.length !== 6}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Confirm"}</Button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSetup(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {enabled && (
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-40" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="Current code" aria-label="Current authenticator code" />
          <Button variant="ghost" className="gap-1 text-destructive" onClick={remove} disabled={busy || code.length !== 6}>
            <Trash2 className="size-4" /> Remove authenticator
          </Button>
        </div>
      )}
    </div>
  );
}
