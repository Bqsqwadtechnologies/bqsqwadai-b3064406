/** Admin: Organization AI Studio limits per plan and add-ons. No prices in code. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import { adminDeleteStudioAddon, adminSaveStudioAddon, adminSaveStudioLimits, adminStudioConfig } from "@/lib/live-studio.functions";
import type { StudioAddon, StudioPlanLimits } from "@/lib/studio-schema";

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}
const BLANK: StudioAddon = { id: "", name: "", kind: "storage", amount: 0, price: 0, currency: "USD", billingPeriod: "monthly", active: false, sortOrder: 0, updatedAt: "" };
type Cfg = Awaited<ReturnType<typeof adminStudioConfig>>;

export function AdminStudio() {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [addon, setAddon] = useState<StudioAddon>(BLANK);
  const load = useCallback(async () => {
    try { setCfg(await adminStudioConfig({ data: { idToken: await tok() } })); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed to load"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (!cfg) return <Loader2 className="size-5 animate-spin" />;

  return (
    <Section title="Organization AI Studio" description="Set the studio limits for each organization plan and manage add-ons. To turn studio features on or off, use the capability switches in Organization plans. Every change is logged and takes effect straight away.">
      <div className="space-y-6">
        <div className="space-y-3">
          <h3 className="font-semibold">Studio limits per plan (0 = not included / unlimited where noted)</h3>
          {cfg.plans.length === 0 && <p className="text-sm text-muted-foreground">Create an organization plan first.</p>}
          {cfg.plans.map((p) => <LimitsRow key={p.id} planId={p.id} planName={p.name} status={p.status} studioOn={p.features.filter((f) => f.startsWith("studio_")).length} initial={cfg.limits.find((l) => l.planId === p.id)} />)}
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <h3 className="font-semibold">{addon.id ? "Edit add-on" : "New add-on"}</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input placeholder="Name (e.g. +50 GB storage)" value={addon.name} onChange={(e) => setAddon({ ...addon, name: e.target.value })} />
            <select className="rounded-lg border border-border bg-background p-2 text-sm" value={addon.kind} onChange={(e) => setAddon({ ...addon, kind: e.target.value as StudioAddon["kind"] })}>
              <option value="storage">Extra storage (MB)</option><option value="channels">Extra channels</option><option value="cameras">Extra cameras</option><option value="streaming_hours">Extra streaming hours</option>
            </select>
            <Input type="number" placeholder="Amount" value={addon.amount} onChange={(e) => setAddon({ ...addon, amount: Number(e.target.value) })} />
            <Input type="number" step="0.00001" min={0} placeholder="Price" value={addon.price} onChange={(e) => setAddon({ ...addon, price: Number(e.target.value) })} />
            <Input placeholder="Currency (USD, NGN…)" maxLength={3} value={addon.currency} onChange={(e) => setAddon({ ...addon, currency: e.target.value })} />
            <select className="rounded-lg border border-border bg-background p-2 text-sm" value={addon.billingPeriod} onChange={(e) => setAddon({ ...addon, billingPeriod: e.target.value as StudioAddon["billingPeriod"] })}>
              <option value="one_time">One time</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
            </select>
            <Input type="number" placeholder="Sort order" value={addon.sortOrder} onChange={(e) => setAddon({ ...addon, sortOrder: Number(e.target.value) })} />
            <label className="flex items-center gap-2 text-sm"><Switch checked={addon.active} onCheckedChange={(v) => setAddon({ ...addon, active: v })} />Active (visible to organizations)</label>
          </div>
          <div className="flex gap-2">
            <Button variant="hero" disabled={addon.name.trim().length < 2 || addon.currency.length !== 3} onClick={async () => {
              try { const { updatedAt: _u, ...a } = addon; await adminSaveStudioAddon({ data: { idToken: await tok(), addon: a } }); toast.success("Add-on saved"); setAddon(BLANK); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
            }}><Save className="mr-2 size-4" />Save add-on</Button>
            {addon.id && <Button variant="ghost" onClick={() => setAddon(BLANK)}><Plus className="mr-2 size-4" />New</Button>}
          </div>
        </div>

        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {cfg.addons.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <Badge variant={a.active ? "default" : "secondary"}>{a.active ? "active" : "off"}</Badge>
              <button className="min-w-0 flex-1 text-left font-medium" onClick={() => setAddon(a)}>{a.name}</button>
              <span className="text-muted-foreground">+{a.amount} {a.kind} · {a.price} {a.currency} · {a.billingPeriod}</span>
              <Button size="icon" variant="ghost" aria-label="Delete" onClick={async () => { if (!confirm("Delete add-on?")) return; try { await adminDeleteStudioAddon({ data: { idToken: await tok(), addonId: a.id } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}><Trash2 className="size-4" /></Button>
            </li>
          ))}
          {cfg.addons.length === 0 && <li className="p-3 text-sm text-muted-foreground">No add-ons yet.</li>}
        </ul>
      </div>
    </Section>
  );
}

function LimitsRow({ planId, planName, status, studioOn, initial }: { planId: string; planName: string; status: string; studioOn: number; initial?: StudioPlanLimits }) {
  const [l, setL] = useState({ channels: initial?.channels ?? 0, cameras: initial?.cameras ?? 0, streamingHours: initial?.streamingHours ?? 0, storageMb: initial?.storageMb ?? 0, aiMinutes: initial?.aiMinutes ?? 0 });
  const [busy, setBusy] = useState(false);
  const f = (k: keyof typeof l, label: string) => (
    <label className="space-y-1 text-xs"><span className="text-muted-foreground">{label}</span><Input type="number" min={0} value={l[k]} onChange={(e) => setL({ ...l, [k]: Number(e.target.value) })} /></label>
  );
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2"><b>{planName}</b><Badge variant="secondary">{status}</Badge><span className="text-xs text-muted-foreground">{studioOn} studio features switched on</span></div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {f("channels", "Channels")}{f("cameras", "Cameras")}{f("streamingHours", "Streaming hours / mo")}{f("storageMb", "Storage (MB)")}{f("aiMinutes", "AI minutes / mo")}
        <Button className="self-end" disabled={busy} onClick={async () => { setBusy(true); try { await adminSaveStudioLimits({ data: { idToken: await tok(), limits: { planId, ...l } } }); toast.success("Limits saved"); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); } }}>Save</Button>
      </div>
    </div>
  );
}
