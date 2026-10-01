/** Admin: Studio pay-as-you-go settings, prices, per-org Test Mode, balance overrides, plan activation. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminOverridePaygBalance, adminPaygConfig, adminSavePaygRate, adminSavePaygSettings, adminSetPaygTestMode, adminSetPlanDeactivated, adminStudioConfig,
} from "@/lib/live-studio.functions";
import { PAYG_METERS } from "@/lib/studio-schema";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Failed");
type Cfg = Awaited<ReturnType<typeof adminPaygConfig>>;
type Plans = Awaited<ReturnType<typeof adminStudioConfig>>["plans"];

export function AdminStudioPayg() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [plans, setPlans] = useState<Plans>([]);
  const [s, setS] = useState({ enabled: false, currency: "USD", minDeposit: 0, depositPresets: [5, 10, 20, 100, 500] as number[] });
  const load = useCallback(async () => {
    try {
      const t = await tok();
      const [c, sc] = await Promise.all([adminPaygConfig({ data: { idToken: t } }), adminStudioConfig({ data: { idToken: t } })]);
      setCfg(c); setPlans(sc.plans);
      setS({ enabled: c.settings.enabled, currency: c.settings.currency || "USD", minDeposit: c.settings.minDeposit, depositPresets: c.settings.depositPresets ?? [] });
    } catch (e) { fail(e); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!cfg) return <Loader2 className="size-5 animate-spin" />;

  return (
    <Section title="Studio pay-as-you-go & plan switches" description="Prices accept 0 (free) with up to five decimals. Test Mode only skips charges when an administrator acts. Every change is recorded in the admin log.">
      <div className="space-y-6">
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <h3 className="font-semibold">Settings</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex items-center gap-2 text-sm"><Switch checked={s.enabled} onCheckedChange={(v) => setS({ ...s, enabled: v })} />Pay-as-you-go on</label>
            <Input maxLength={3} value={s.currency} onChange={(e) => setS({ ...s, currency: e.target.value.toUpperCase() })} placeholder="Currency" />
            <Input type="number" min={0} step="0.00001" value={s.minDeposit} onChange={(e) => setS({ ...s, minDeposit: Number(e.target.value) })} placeholder="Minimum deposit" />
            <label className="text-sm sm:col-span-4"><span className="text-muted-foreground">Quick deposit amounts (comma separated)</span>
              <Input value={s.depositPresets.join(", ")} onChange={(e) => setS({ ...s, depositPresets: e.target.value.split(",").map((x) => Number(x.trim())).filter((n) => n > 0) })} placeholder="5, 10, 20, 100, 500" /></label>
            <Button variant="hero" disabled={s.currency.length !== 3} onClick={async () => { try { await adminSavePaygSettings({ data: { idToken: await tok(), ...s } }); toast.success("Saved"); await load(); } catch (e) { fail(e); } }}><Save className="mr-2 size-4" />Save</Button>
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h3 className="font-semibold">Prices</h3>
          {PAYG_METERS.map((m) => <RateRow key={m.id} meter={m.id} label={m.label} currency={s.currency} initial={cfg.rates.find((r) => r.meter === m.id)} />)}
        </div>

        <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h3 className="font-semibold">Organizations</h3>
          {cfg.orgs.length === 0 && <p className="text-sm text-muted-foreground">No organizations yet.</p>}
          {cfg.orgs.map((o) => <OrgRow key={o.id} org={o} currency={s.currency} reload={load} />)}
        </div>

        <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h3 className="font-semibold">Activate / deactivate organization plans</h3>
          <p className="text-xs text-muted-foreground">A deactivated plan takes no new organizations; existing ones see your notice. No data is deleted. You can deactivate your own plan to test.</p>
          {plans.map((p) => <PlanRow key={p.id} plan={p as Plans[number] & { deactivated?: boolean; deactivationNotice?: string }} reload={load} />)}
        </div>
      </div>
    </Section>
  );
}

function RateRow({ meter, label, currency, initial }: { meter: (typeof PAYG_METERS)[number]["id"]; label: string; currency: string; initial?: { unitPrice: number; active: boolean } }) {
  const [price, setPrice] = useState(initial?.unitPrice ?? 0);
  const [active, setActive] = useState(initial?.active ?? false);
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="min-w-[14rem] flex-1">{label}</span>
      <Input className="w-36" type="number" min={0} step="0.00001" value={price} onChange={(e) => setPrice(Number(e.target.value))} />
      <span className="text-muted-foreground">{currency}</span>
      <label className="flex items-center gap-2"><Switch checked={active} onCheckedChange={setActive} />Charge</label>
      <Button size="sm" onClick={async () => { try { await adminSavePaygRate({ data: { idToken: await tok(), meter, unitPrice: price, active } }); toast.success("Price saved"); } catch (e) { fail(e); } }}>Save</Button>
    </div>
  );
}

function OrgRow({ org, currency, reload }: { org: Cfg["orgs"][number]; currency: string; reload: () => Promise<void> }) {
  const [value, setValue] = useState(0);
  const [reason, setReason] = useState("");
  const [op, setOp] = useState<"adjust" | "set">("adjust");
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b className="flex-1">{org.name}</b>
        <Badge variant="secondary">{org.mode === "payg" ? "Pay-as-you-go" : "Plan"}</Badge>
        <span>{org.balance.toFixed(2)} {currency}</span>
        <label className="flex items-center gap-2"><Switch checked={org.testMode} onCheckedChange={async (on) => { try { await adminSetPaygTestMode({ data: { idToken: await tok(), orgId: org.id, on } }); toast.success(on ? "Test Mode on" : "Test Mode off"); await reload(); } catch (e) { fail(e); } }} />Test Mode</label>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className="rounded-lg border border-border bg-background p-2" value={op} onChange={(e) => setOp(e.target.value as "adjust" | "set")}><option value="adjust">Adjust by</option><option value="set">Set to</option></select>
        <Input className="w-32" type="number" step="0.01" value={value} onChange={(e) => setValue(Number(e.target.value))} />
        <Input className="min-w-[12rem] flex-1" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button size="sm" disabled={reason.trim().length < 3} onClick={async () => { try { const r = await adminOverridePaygBalance({ data: { idToken: await tok(), orgId: org.id, op, value, reason } }); toast.success(`Balance ${r.before} → ${r.after}`); setReason(""); await reload(); } catch (e) { fail(e); } }}>Apply</Button>
      </div>
    </div>
  );
}

function PlanRow({ plan, reload }: { plan: { id: string; name: string; status: string; deactivated?: boolean; deactivationNotice?: string }; reload: () => Promise<void> }) {
  const [notice, setNotice] = useState(plan.deactivationNotice ?? "");
  const off = !!plan.deactivated;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <b className="min-w-[10rem]">{plan.name}</b>
      <Badge variant={off ? "destructive" : "default"}>{off ? "deactivated" : plan.status}</Badge>
      <Input className="min-w-[12rem] flex-1" placeholder="Notice shown to organizations (optional)" value={notice} onChange={(e) => setNotice(e.target.value)} />
      <Button size="sm" variant={off ? "hero" : "outline"} onClick={async () => { try { await adminSetPlanDeactivated({ data: { idToken: await tok(), planId: plan.id, deactivated: !off, notice } }); toast.success(off ? "Plan reactivated" : "Plan deactivated"); await reload(); } catch (e) { fail(e); } }}>{off ? "Reactivate" : "Deactivate"}</Button>
    </div>
  );
}
