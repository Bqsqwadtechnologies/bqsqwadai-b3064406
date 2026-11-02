/** Guided self-service flows (open account, lodge request…) and the requests customers filed. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Save, Trash2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getBusinessServices, saveBusinessServices, updateBusinessRequest } from "@/lib/business-services.functions";

type Data = Awaited<ReturnType<typeof getBusinessServices>>;
type Flow = Data["config"]["flows"][number];
const STATUSES = ["submitted", "in_review", "awaiting_customer", "completed", "rejected"] as const;
const KYC_PROVIDERS = [{ id: "custom", name: "Custom provider" }, { id: "dojah", name: "Dojah" }, { id: "smile_id", name: "Smile ID" }, { id: "youverify", name: "Youverify" }, { id: "prembly", name: "Prembly / Identitypass" }, { id: "ninja", name: "Ninja hosted verification" }] as const;
const label = (s: string) => s.replace(/_/g, " ");
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || `f${Date.now()}`;

export function BusinessServices({ idToken }: { idToken: () => Promise<string> }) {
  const [data, setData] = useState<Data | null>(null);
  const [cfg, setCfg] = useState<Data["config"]>({ enabled: false, menuIntro: "", flows: [] });
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    try {
      const d = await getBusinessServices({ data: { idToken: await idToken() } });
      setData(d); setCfg(d.config);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not load services"); }
  }, [idToken]);
  useEffect(() => { void load(); }, [load]);
  if (!data) return <Loader2 className="size-5 animate-spin" />;

  const setFlow = (i: number, f: Partial<Flow>) => setCfg({ ...cfg, flows: cfg.flows.map((x, j) => (j === i ? { ...x, ...f } : x)) });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="space-y-2">
          <h3 className="font-semibold">KYC provider directory</h3>
          <p className="text-sm text-muted-foreground">Create a hosted verification journey in the provider dashboard, then paste its HTTPS link into a service below. Customers finish on the provider’s own page. This connector does not store private API keys or identity records.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <a className="text-primary underline" href="https://support.dojah.io/articles/what-integration-options-does-dojah-provide" target="_blank" rel="noreferrer">Dojah setup ↗</a>
            <a className="text-primary underline" href="https://docs.usesmileid.com/" target="_blank" rel="noreferrer">Smile ID docs ↗</a>
            <a className="text-primary underline" href="https://youverify.co" target="_blank" rel="noreferrer">Youverify ↗</a>
            <a className="text-primary underline" href="https://prembly.com" target="_blank" rel="noreferrer">Prembly ↗</a>
            <a className="text-primary underline" href="https://www.ninja.ng/pricing/" target="_blank" rel="noreferrer">Ninja hosted KYC ↗</a>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="flex-1 text-lg font-semibold">Guided services</h3>
          <label className="flex items-center gap-2 text-sm"><Switch checked={cfg.enabled} onCheckedChange={(v) => setCfg({ ...cfg, enabled: v })} />Show menu to customers</label>
        </div>
        <p className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />Your assistant greets customers with these options, collects only the details you list, files a request with a reference number and sends them to your official link to verify. It never asks for passwords, PINs, OTPs or card numbers, and removes them if a customer types one.</p>
        <Input placeholder="Menu intro, e.g. Hi! How can I help you today?" value={cfg.menuIntro} onChange={(e) => setCfg({ ...cfg, menuIntro: e.target.value })} />
        {cfg.flows.map((f, i) => (
          <div key={i} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="min-w-[12rem] flex-1" placeholder="Service name, e.g. Open an account" value={f.name} onChange={(e) => setFlow(i, { name: e.target.value, id: f.id || slug(e.target.value) })} />
              <label className="flex items-center gap-2 text-sm"><Switch checked={f.enabled} onCheckedChange={(v) => setFlow(i, { enabled: v })} />On</label>
              <Button size="icon" variant="ghost" aria-label="Remove service" onClick={() => setCfg({ ...cfg, flows: cfg.flows.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
            </div>
            <Input placeholder="Short description" value={f.description} onChange={(e) => setFlow(i, { description: e.target.value })} />
            <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Verification provider</span><select className="rounded-md border bg-background px-3 py-2" value={f.provider ?? "custom"} onChange={(e) => setFlow(i, { provider: e.target.value as Flow["provider"] })}>{KYC_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <Input placeholder="Provider hosted verification URL (https://…)" value={f.officialLink} onChange={(e) => setFlow(i, { officialLink: e.target.value })} />
            <p className="text-xs text-muted-foreground">Create a hosted verification journey in the provider dashboard and paste its HTTPS link. Customers complete the process on the provider’s page. Do not paste private keys into this URL field.</p>
            <label className="grid max-w-sm gap-1 text-sm"><span className="text-muted-foreground">Single verification step shown to customers</span><select className="rounded-md border bg-background px-3 py-2" value={f.verificationStep ?? "document"} onChange={(e) => setFlow(i, { verificationStep: e.target.value as Flow["verificationStep"] })}><option value="phone_ownership">Phone ownership</option><option value="bvn_nin">BVN / NIN</option><option value="document">Identity document</option><option value="face">Face verification</option></select></label>
            <div className="space-y-2">
              <p className="text-sm font-medium">Details to collect</p>
              {f.fields.map((fl, k) => (
                <div key={k} className="flex flex-wrap items-center gap-2">
                  <Input className="min-w-[10rem] flex-1" placeholder="e.g. Full name" value={fl.label} onChange={(e) => setFlow(i, { fields: f.fields.map((x, m) => (m === k ? { ...x, label: e.target.value, key: slug(e.target.value) } : x)) })} />
                  <label className="flex items-center gap-2 text-sm"><Switch checked={fl.required} onCheckedChange={(v) => setFlow(i, { fields: f.fields.map((x, m) => (m === k ? { ...x, required: v } : x)) })} />Required</label>
                  <Button size="icon" variant="ghost" aria-label="Remove detail" onClick={() => setFlow(i, { fields: f.fields.filter((_, m) => m !== k) })}><Trash2 className="size-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setFlow(i, { fields: [...f.fields, { key: "", label: "", required: true }] })}><Plus className="mr-1 size-4" />Add detail</Button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setCfg({ ...cfg, flows: [...cfg.flows, { id: "", name: "", provider: "custom", description: "", fields: [], officialLink: "", verificationStep: "document", enabled: true }] })}><Plus className="mr-1 size-4" />Add service</Button>
          <Button variant="hero" disabled={saving} onClick={async () => {
            setSaving(true);
            try {
              const flows = cfg.flows.map((f) => ({ ...f, id: f.id || slug(f.name), fields: f.fields.filter((x) => x.label.trim()).map((x) => ({ ...x, key: x.key || slug(x.label) })) }));
              await saveBusinessServices({ data: { idToken: await idToken(), ...cfg, flows } });
              toast.success("Services saved"); await load();
            } catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); } finally { setSaving(false); }
          }}><Save className="mr-1 size-4" />Save services</Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
        <h3 className="text-lg font-semibold">Customer requests</h3>
        {data.requests.length === 0 && <p className="text-sm text-muted-foreground">No requests yet. They appear here when customers complete a service with your assistant.</p>}
        {data.requests.map((r) => <RequestRow key={r.id} r={r} idToken={idToken} reload={load} />)}
      </div>
    </div>
  );
}

function RequestRow({ r, idToken, reload }: { r: Data["requests"][number]; idToken: () => Promise<string>; reload: () => Promise<void> }) {
  const [status, setStatus] = useState(r.status);
  const [note, setNote] = useState(r.note);
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b className="font-mono">{r.reference}</b><span className="flex-1">{r.flowName}</span>
        <Badge variant={r.status === "completed" ? "default" : r.status === "rejected" ? "destructive" : "secondary"}>{label(r.status)}</Badge>
        <span className="text-muted-foreground">{r.channel} · {new Date(r.createdAt).toLocaleString()}</span>
      </div>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">{Object.entries(r.data).map(([k, v]) => <div key={k}><dt className="inline text-muted-foreground">{label(k)}: </dt><dd className="inline">{v}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-2">
        <select className="rounded-lg border border-border bg-background p-2" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
        <Input className="min-w-[12rem] flex-1" placeholder="Note the customer will see when they check status" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button size="sm" onClick={async () => { try { await updateBusinessRequest({ data: { idToken: await idToken(), id: r.id, status, note } }); toast.success("Request updated"); await reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } }}>Update</Button>
      </div>
    </div>
  );
}
