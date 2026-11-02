import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  getMonthlyFeedbackAdminConfig,
  saveMonthlyFeedbackAdminConfig,
} from "@/lib/monthly-feedback.functions";

type Submission = { id: string; period: string; email: string; rating: number; category: string; comment: string; status: string; createdAt: string };

export function AdminMonthlyFeedback() {
  const [enabled, setEnabled] = useState(false);
  const [receiverUid, setReceiverUid] = useState("");
  const [campaignTitle, setCampaignTitle] = useState("Monthly feedback");
  const [campaignMessage, setCampaignMessage] = useState("Tell us how BQ Sqwad AI worked for you this month.");
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in as an administrator first.");
    return user.getIdToken();
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getMonthlyFeedbackAdminConfig({ data: { idToken: await token() } });
      setEnabled(result.enabled);
      setReceiverUid(result.receiverUid);
      setCampaignTitle(result.campaignTitle);
      setCampaignMessage(result.campaignMessage);
      setSubmissions(result.submissions);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load feedback campaign settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const save = async () => {
    setSaving(true);
    try {
      await saveMonthlyFeedbackAdminConfig({
        data: {
          idToken: await token(),
          enabled,
          receiverUid: receiverUid.trim(),
          campaignTitle: campaignTitle.trim(),
          campaignMessage: campaignMessage.trim(),
        },
      });
      toast.success(enabled ? "Monthly feedback campaign enabled." : "Monthly feedback campaign saved and disabled.");
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save feedback campaign.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-sm sm:p-7">
      <div>
        <h2 className="text-xl font-semibold">Monthly feedback campaign</h2>
        <p className="mt-1 text-sm text-muted-foreground">Enable one monthly survey per account and route every submission to the administrator or active staff member you assign. Submissions appear in that receiver's in-app notifications and are stored in the admin feedback collection.</p>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Loading campaign settings…</p> : (
        <>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            Enable monthly survey
          </label>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="feedback-receiver">Receiver UID</label>
            <Input id="feedback-receiver" value={receiverUid} onChange={(event) => setReceiverUid(event.target.value)} placeholder="Firebase UID of active admin/staff" />
            <p className="text-xs text-muted-foreground">The server verifies that the selected UID belongs to an administrator or active staff member before saving.</p>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="feedback-title">Survey title</label>
            <Input id="feedback-title" value={campaignTitle} onChange={(event) => setCampaignTitle(event.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="feedback-message">Survey message</label>
            <Textarea id="feedback-message" value={campaignMessage} onChange={(event) => setCampaignMessage(event.target.value)} maxLength={500} rows={3} />
          </div>
        </>
      )}
      <div className="space-y-3">
        <div>
          <h3 className="font-semibold">Feedback received by this administrator</h3>
          <p className="text-xs text-muted-foreground">Latest 100 submissions routed to the signed-in administrator.</p>
        </div>
        {submissions.length === 0 ? <p className="rounded-xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground">No monthly feedback has been received yet.</p> : (
          <div className="space-y-2">
            {submissions.map((item) => (
              <article key={item.id} className="space-y-1 rounded-xl border border-border/60 p-3">
                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                  <span>{item.period} · {item.category} · {item.rating}/5</span>
                  <span>{item.email || "Account user"}</span>
                </div>
                {item.comment ? <p className="whitespace-pre-wrap text-sm">{item.comment}</p> : <p className="text-sm text-muted-foreground">No written comment.</p>}
                <p className="text-[11px] text-muted-foreground">{item.createdAt}</p>
              </article>
            ))}
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => void save()} disabled={loading || saving || (enabled && !receiverUid.trim())}>{saving ? "Saving…" : "Save campaign"}</Button>
        <Button variant="outline" onClick={() => void refresh()} disabled={loading || saving}>Refresh</Button>
      </div>
    </section>
  );
}
