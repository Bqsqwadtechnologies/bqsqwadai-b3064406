import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { BellRing, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminGetAlertConfig, adminSaveAlertConfig, adminSendTestAlert } from "@/lib/alerts.functions";

type Cfg = Awaited<ReturnType<typeof adminGetAlertConfig>>;
type Key = keyof Cfg["enabled"];

const LABELS: Record<Key, { t: string; d: string }> = {
  signin: { t: "Sensitive sign-ins", d: "New-device sign-ins. Admin sign-ins always alert." },
  low_credits: { t: "Low credits", d: "When a user's credits drop to the threshold." },
  low_payg: { t: "Low pay-as-you-go balance", d: "Studio owners, including during a live stream." },
  announcement: { t: "Announcements", d: "Every new announcement is pushed to all devices." },
  plan_expiry: { t: "Plan expiry", d: "Before a plan expires and once it has expired." },
  daily_usage: { t: "Daily usage summary", d: "Credits used and Studio spend over the last 24 hours." },
};

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

export function AdminAlerts() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [busy, setBusy] = useState(false);
  const [pricingAudit, setPricingAudit] = useState<{ missing?: Array<{ feature?: string; document?: string; reason?: string }>; missingCount?: number } | null>(null);
  const [pricingAuditBusy, setPricingAuditBusy] = useState(false);
  const loadPricingAudit = useCallback(async () => {
    setPricingAuditBusy(true);
    try {
      const response = await fetch("https://bq-sqwad-ai-app.isaacoshiomole0.workers.dev/admin/pricing/audit", {
        headers: { Authorization: `Bearer ${await tok()}` },
      });
      const payload = await response.json().catch(() => ({})) as { missing?: Array<{ feature?: string; document?: string; reason?: string }>; missingCount?: number; error?: string };
      if (!response.ok) throw new Error(response.status === 403 ? "Administrator access is required to view the live price audit." : "Could not load live feature prices.");
      setPricingAudit(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load live feature prices.");
    } finally {
      setPricingAuditBusy(false);
    }
  }, []);
  const load = useCallback(async () => {
    try { setCfg(await adminGetAlertConfig({ data: { idToken: await tok() } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not load alert settings."); }
  }, []);
  useEffect(() => { void load(); void loadPricingAudit(); }, [load, loadPricingAudit]);
  if (!cfg) return <Spinner className="size-5 animate-pulse" />;

  const num = (k: "lowCreditThreshold" | "lowPaygMinutes" | "expiryWarnDays" | "repeatHours", label: string, step = "1") => (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Input type="number" min={0} step={step} value={cfg[k]} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} />
    </label>
  );

  return (
    <Section title="Push notifications & alerts" description="Choose which alerts users receive on their devices and in the app. Every change is recorded in the admin log.">
      <div className="space-y-6">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-foreground">Live feature-price audit</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {pricingAudit ? (pricingAudit.missingCount ?? pricingAudit.missing?.length ?? 0) === 0
                  ? "All audited features have a valid credit cost."
                  : `${pricingAudit.missingCount ?? pricingAudit.missing?.length ?? 0} feature price(s) need attention in the live admin store.`
                  : "Check live admin pricing documents for missing or invalid credit costs."}
              </p>
            </div>
            <Button type="button" variant="outline" disabled={pricingAuditBusy} onClick={() => void loadPricingAudit()}>
              {pricingAuditBusy ? <Spinner className="mr-2 size-4 animate-spin" /> : null}
              Refresh audit
            </Button>
          </div>
          {(pricingAudit?.missing?.length ?? 0) > 0 && (
            <ul className="mt-3 space-y-2 text-sm">
              {pricingAudit?.missing?.slice(0, 20).map((item) => (
                <li key={item.document || item.feature} className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                  <span className="font-medium text-foreground">{item.document || item.feature || "Unknown feature"}</span>
                  <span className="ml-2 text-muted-foreground">{item.reason || "needs review"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(LABELS) as Key[]).map((k) => (
            <label key={k} className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-card p-4">
              <span><span className="block font-medium">{LABELS[k].t}</span><span className="text-sm text-muted-foreground">{LABELS[k].d}</span></span>
              <Switch checked={cfg.enabled[k]} onCheckedChange={(v) => setCfg({ ...cfg, enabled: { ...cfg.enabled, [k]: v } })} />
            </label>
          ))}
        </div>
        <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-4">
          {num("lowCreditThreshold", "Low-credit threshold (credits)", "0.00001")}
          {num("lowPaygMinutes", "Low Studio balance (minutes left)")}
          {num("expiryWarnDays", "Warn days before plan expiry")}
          {num("repeatHours", "Don't repeat the same alert within (hours)")}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="hero" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const { updatedAt: _u, ...rest } = cfg; await adminSaveAlertConfig({ data: { idToken: await tok(), ...rest } }); toast.success("Alert settings saved"); }
            catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); } finally { setBusy(false); }
          }}><Save className="mr-2 size-4" />Save</Button>
          <Button variant="outline" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const r = await adminSendTestAlert({ data: { idToken: await tok() } }); toast.success(r.sent && r.pushed ? `Sent to ${r.pushed} device(s).` : "Saved in your notifications. Turn on notifications on this device to receive push."); }
            catch (e) { toast.error(e instanceof Error ? e.message : "Test failed"); } finally { setBusy(false); }
          }}><Send className="mr-2 size-4" />Send me a test</Button>
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><BellRing className="size-3" /> Users turn on push from the bell icon.</span>
        </div>
      </div>
    </Section>
  );
}
