import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import { getMonthlyFeedbackState, submitMonthlyFeedback } from "@/lib/monthly-feedback.functions";

type Category = "chat" | "teams" | "business" | "organization" | "media" | "other";

export function MonthlyFeedbackPrompt() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("");
  const [title, setTitle] = useState("Monthly feedback");
  const [message, setMessage] = useState("Tell us how BQ Sqwad AI worked for you this month.");
  const [visible, setVisible] = useState(false);
  const [rating, setRating] = useState(5);
  const [category, setCategory] = useState<Category>("chat");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setVisible(false);
    if (!user || user.isAnonymous) {
      setVisible(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const current = getFirebaseAuth().currentUser;
        if (!current) return;
        const state = await getMonthlyFeedbackState({ data: { idToken: await current.getIdToken() } });
        if (!active) return;
        setPeriod(state.period);
        setTitle(state.title);
        setMessage(state.message);
        const dismissed = (() => { try { return localStorage.getItem("bq-monthly-feedback-dismissed:" + state.period) === "1"; } catch { return false; } })();
        setVisible(state.available && !state.submitted && !dismissed);
      } catch {
        // Survey availability is optional and must never block the app shell.
      }
    })();
    return () => { active = false; };
  }, [user?.uid, user?.isAnonymous]);

  const dismiss = () => {
    if (period) { try { localStorage.setItem("bq-monthly-feedback-dismissed:" + period, "1"); } catch { /* storage may be disabled */ } }
    setVisible(false);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Sign in again to submit feedback.");
      await submitMonthlyFeedback({
        data: {
          idToken: await current.getIdToken(),
          rating,
          category,
          comment: comment.trim(),
        },
      });
      toast.success("Thank you. Your monthly feedback was sent.");
      setVisible(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Feedback could not be submitted.");
    } finally {
      setBusy(false);
    }
  };

  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) dismiss(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="bq-monthly-feedback-title" className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-5 shadow-2xl">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">BQ Sqwad AI · {period}</p>
          <h2 id="bq-monthly-feedback-title" className="mt-1 text-xl font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{message}</p>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">How was your experience this month?</p>
          <div className="flex gap-2" role="group" aria-label="Rating out of five">
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" onClick={() => setRating(value)} aria-pressed={rating === value} className={`flex-1 rounded-lg border px-2 py-3 text-lg ${rating === value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>{value}</button>
            ))}
          </div>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Which area?</span>
          <select value={category} onChange={(event) => setCategory(event.target.value as Category)} className="h-10 w-full rounded-md border border-input bg-background px-3">
            <option value="chat">Main chat</option><option value="teams">Teams</option><option value="business">Business</option><option value="organization">Organization</option><option value="media">Images and media</option><option value="other">Other</option>
          </select>
        </label>
        <Textarea value={comment} onChange={(event) => setComment(event.target.value.slice(0, 1200))} rows={3} placeholder="Anything we should improve? (optional)" />
        <p className="text-right text-xs text-muted-foreground">{comment.length}/1200</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={dismiss} disabled={busy}>Not now</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy ? "Sending…" : "Send feedback"}</Button>
        </div>
      </section>
    </div>
  );
}
