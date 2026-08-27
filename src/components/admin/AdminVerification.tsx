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
