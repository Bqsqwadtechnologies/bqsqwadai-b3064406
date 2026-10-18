/**
 * Organization AI Studio — live church production workspace.
 * All data is real: YouTube via the channel owner's OAuth, workspace data in the
 * shared backend, plan/limits from the admin. Nothing is faked.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen, Calendar, Camera, ChartNoAxesColumn, Film, HelpCircle, ListOrdered, Loader2, Mic, MicOff,
  Radio, Settings2, Tv, Type, Youtube, Plus, Trash2, Eye, EyeOff, Copy, ExternalLink, CheckCircle2, XCircle, Square, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import { listOrganizations } from "@/lib/organization.functions";
import {
  createYouTubeBroadcast, deleteYouTubeBroadcast, disconnectYouTube, extractKeyPoints, generateServiceSummary,
  chargeLiveStream, getDisplayKey, getStudioState, getYouTubeHealth, listYouTubeBroadcasts, lookupVerse, pushOnAir,
  saveStudioWorkspace, setYouTubeThumbnail, startYouTubeConnect, transitionYouTubeBroadcast,
  studioPreflight, getBroadcastState, getStudioAnalytics, chargeCaptionsMinute,
} from "@/lib/live-studio.functions";
import {
  BIBLE_TRANSLATIONS, CHANNEL_PROVIDERS, STUDIO_ROLE_LABEL, detectVerseRefs, matchSaved,
  type BroadcastView, type StreamHealth, type StudioSection, type StudioWorkspace, type PreflightItem,
} from "@/lib/studio-schema";
import { cn } from "@/lib/utils";
import { OutputsSection, ShowRunner } from "@/components/studio-live/ShowRunner";
import { BillingSection, DepositDialog, useDepositPrompt } from "@/components/studio-live/StudioBilling";

type State = Awaited<ReturnType<typeof getStudioState>>;
type Cue = { id: string; title: string; text: string; kind: string };

async function tok() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}
const uid = () => Math.random().toString(36).slice(2, 10);
let depositHook: ((e: unknown) => boolean) | null = null;
const err = (e: unknown) => { if (depositHook?.(e)) return; toast.error(e instanceof Error ? e.message : "Something went wrong."); };

const NAV: { id: StudioSection; label: string; icon: typeof Radio }[] = [
  { id: "live", label: "Live", icon: Radio },
  { id: "outputs", label: "Outputs", icon: Tv },
  { id: "program", label: "Program", icon: ListOrdered },
  { id: "media", label: "Media Library", icon: Film },
  { id: "cameras", label: "Cameras", icon: Camera },
  { id: "channels", label: "YouTube (optional)", icon: Youtube },
  { id: "lower_thirds", label: "Lower Thirds", icon: Type },
  { id: "schedule", label: "Schedule", icon: Calendar },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { id: "settings", label: "Settings", icon: Settings2 },
  { id: "billing", label: "Billing", icon: Wallet },
  { id: "guide", label: "Features guide", icon: HelpCircle },
];

function Card({ title, children, action, className }: { title?: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border bg-card p-4 sm:p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h3 className="text-base font-semibold">{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StudioLive({ initialOrgId }: { initialOrgId?: string }) {
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [orgId, setOrgId] = useState<string | null>(initialOrgId ?? null);
  const [state, setState] = useState<State | null>(null);
  const [ws, setWs] = useState<StudioWorkspace | null>(null);
  const [section, setSection] = useState<StudioSection>("live");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [broadcasts, setBroadcasts] = useState<BroadcastView[]>([]);
  const [saving, setSaving] = useState(false);
  const deposit = useDepositPrompt();
  useEffect(() => { depositHook = deposit.handle; return () => { depositHook = null; }; });

  useEffect(() => {
    (async () => {
      try {
        const r = await listOrganizations({ data: { idToken: await tok() } });
        setOrgs(r.organizations.map((o) => ({ id: o.id, name: o.name })));
        if (!orgId && r.organizations[0]) setOrgId(r.organizations[0].id);
        if (!r.organizations.length) setLoading(false);
      } catch (e) { setLoadError(e instanceof Error ? e.message : "Could not load."); setLoading(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    try {
      const s = await getStudioState({ data: { idToken: await tok(), orgId } });
      setState(s); setWs(s.ws); setLoadError(null);
      if (s.channel.connected && s.plan.features.includes("studio_youtube")) {
        listYouTubeBroadcasts({ data: { idToken: await tok(), orgId } }).then((r) => setBroadcasts(r.broadcasts)).catch(err);
      }
    } catch (e) { setLoadError(e instanceof Error ? e.message : "Could not load the studio."); }
    finally { setLoading(false); }
  }, [orgId]);
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const y = q.get("youtube");
    if (y === "connected") toast.success("YouTube channel connected.");
    if (y === "error") toast.error(q.get("msg") ?? "YouTube connection failed.");
    if (y === "cancelled") toast.message("YouTube connection cancelled.");
    if (y) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const canOperate = state?.role === "owner" || state?.role === "operator";
  const paygOn = !!state?.payg.available && state?.payg.mode === "payg";
  const has = (f: string) => (paygOn && f.startsWith("studio_")) || !!state?.plan.features.includes(f);

  const save = async (next: StudioWorkspace) => {
    if (!orgId) return;
    setWs(next); setSaving(true);
    try {
      const { orgId: _o, updatedAt: _u, ...body } = next;
      await saveStudioWorkspace({ data: { idToken: await tok(), orgId, ws: body } });
      toast.success("Saved");
    } catch (e) { err(e); } finally { setSaving(false); }
  };

  if (loading && !state) return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (!orgs.length && !loading) {
    return (
      <Card title="Create your organization first">
        <p className="text-muted-foreground">The studio belongs to an organization. Create one in Organization AI, then come back.</p>
        <Button asChild variant="hero" className="mt-4"><Link to="/organization">Open Organization AI</Link></Button>
      </Card>
    );
  }
  if (loadError || !state || !ws) {
    return <Card title="Studio unavailable"><p className="text-muted-foreground">{loadError}</p><Button className="mt-4" onClick={() => void refresh()}>Try again</Button></Card>;
  }
  if (!has("studio_live") && !(state.payg.available && state.payg.mode === "payg")) {
    return (
      <div className="space-y-4">
        <Card title="Coming soon for your organization">
          <p className="text-muted-foreground">{state.plan.reason ?? "The Organization AI Studio isn't included in your organization's current plan yet. It becomes available as soon as the administrator activates it on your plan."}</p>
          {state.plan.name && <p className="mt-2 text-sm">Current plan: <b>{state.plan.name}</b></p>}
          <Button asChild variant="silver" className="mt-4"><Link to="/contact">Contact us</Link></Button>
        </Card>
        {state.payg.available && state.role === "owner" && <BillingSection orgId={orgId!} payg={state.payg} isOwner planName={state.plan.name} planActive={state.plan.active} refresh={refresh} />}
      </div>
    );
  }

  const storageUsed = ws.media.reduce((t, m) => t + m.sizeMb, 0);
  const storageCap = state.limits?.storageMb ?? 0;

  return (
    <div className={cn("grid gap-4 lg:grid-cols-[220px_1fr]", ws.theme === "light" && "studio-light")}>
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="mb-3 flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
          {ws.logoUrl ? <img src={ws.logoUrl} alt="" className="size-10 rounded-lg object-cover" /> : <div className="grid size-10 place-items-center rounded-lg bg-muted"><Tv className="size-5" /></div>}
          <div className="min-w-0">
            <p className="truncate font-semibold">{ws.name}</p>
            <p className="text-xs text-muted-foreground">{STUDIO_ROLE_LABEL[state.role]}</p>
          </div>
        </div>
        {orgs.length > 1 && (
          <select className="mb-3 w-full rounded-lg border border-border bg-background p-2 text-sm" value={orgId ?? ""} onChange={(e) => setOrgId(e.target.value)}>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="Studio">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setSection(n.id)} className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors", section === n.id ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-muted/50")}>
              <n.icon className="size-4" /> {n.label}
            </button>
          ))}
        </nav>
        {storageCap > 0 && (
          <div className="mt-3 hidden rounded-xl border border-border bg-card p-3 text-xs lg:block">
            <p className="mb-1 text-muted-foreground">Storage {storageUsed.toFixed(0)} / {storageCap} MB</p>
            <div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${Math.min(100, (storageUsed / storageCap) * 100)}%` }} /></div>
          </div>
        )}
      </aside>

      <main className="min-w-0 space-y-4">
        {saving && <p className="text-xs text-muted-foreground">Saving…</p>}
        {section === "live" && <LiveSection orgId={orgId!} state={state} ws={ws} broadcasts={broadcasts} setBroadcasts={setBroadcasts} canOperate={canOperate} goChannels={() => setSection("channels")} />}
        {section === "live" && <ShowRunner orgId={orgId!} ws={ws} canOperate={canOperate} />}
        {section === "outputs" && <OutputsSection orgId={orgId!} ws={ws} save={save} canOperate={canOperate} />}
        {section === "program" && <ProgramSection ws={ws} save={save} canOperate={canOperate} />}
        {section === "media" && <MediaSection ws={ws} save={save} canOperate={canOperate} cap={storageCap} used={storageUsed} />}
        {section === "cameras" && <CamerasSection ws={ws} save={save} canOperate={canOperate} limit={state.limits?.cameras ?? 0} />}
        {section === "channels" && <ChannelsSection orgId={orgId!} state={state} refresh={refresh} />}
        {section === "lower_thirds" && <LowerThirdsSection orgId={orgId!} ws={ws} save={save} canOperate={canOperate} enabled={has("studio_lower_thirds")} />}
        {section === "schedule" && <ScheduleSection broadcasts={broadcasts} connected={state.channel.connected} />}
        {section === "analytics" && <AnalyticsSection orgId={orgId!} broadcasts={broadcasts} enabled={has("studio_analytics")} />}
        {section === "settings" && <SettingsSection orgId={orgId!} ws={ws} save={save} isOwner={state.role === "owner"} state={state} />}
        {section === "billing" && <BillingSection orgId={orgId!} payg={state.payg} isOwner={state.role === "owner"} planName={state.plan.name} planActive={state.plan.active} refresh={refresh} />}
        {section === "guide" && <GuideSection />}
        {deposit.need && <DepositDialog orgId={orgId!} open onOpenChange={(v) => { if (!v) deposit.setNeed(null); }} payg={state.payg} reason={deposit.need.text} />}
      </main>
    </div>
  );
}

/* --------------------------------- Live ---------------------------------- */

function LiveSection({ orgId, state, ws, broadcasts, setBroadcasts, canOperate, goChannels }: {
  orgId: string; state: State; ws: StudioWorkspace; broadcasts: BroadcastView[]; setBroadcasts: (b: BroadcastView[]) => void; canOperate: boolean; goChannels: () => void;
}) {
  const [selId, setSelId] = useState<string>("");
  const sel = broadcasts.find((b) => b.id === selId) ?? broadcasts.find((b) => b.lifeCycle === "live") ?? broadcasts[0];
  const [health, setHealth] = useState<StreamHealth | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!sel?.boundStreamId) { setHealth(null); return; }
    let stop = false;
    const tick = async () => {
      try {
        const h = await getYouTubeHealth({ data: { idToken: await tok(), orgId, broadcastId: sel.id, streamId: sel.boundStreamId } });
        if (!stop) { setHealth(h); setHealthErr(null); }
      } catch (e) { if (!stop) setHealthErr(e instanceof Error ? e.message : "Health unavailable"); }
    };
    void tick();
    const t = setInterval(tick, sel.lifeCycle === "live" || sel.lifeCycle === "testing" ? 10_000 : 30_000);
    return () => { stop = true; clearInterval(t); };
  }, [orgId, sel?.id, sel?.boundStreamId, sel?.lifeCycle]);

  // Pay-as-you-go: bill streaming time every minute while live, and warn when the balance is low.
  const [bal, setBal] = useState<{ balance: number; currency: string; minutesLeft: number | null; low: boolean } | null>(null);
  const warned = useRef(false);
  useEffect(() => {
    if (sel?.lifeCycle !== "live") return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await chargeLiveStream({ data: { idToken: await tok(), orgId, broadcastId: sel.id } });
        if (stop || !r.payg) return;
        setBal(r);
        if (r.ended) { toast.error("Your balance ran out, so the live stream was ended. Deposit funds to go live again."); void reload(); return; }
        if (r.low && !warned.current) { warned.current = true; toast.warning(`Your balance is getting low${r.minutesLeft !== null ? ` — about ${r.minutesLeft} minutes of streaming left` : ""}. Deposit funds to keep streaming.`, { duration: 15000 }); }
      } catch { /* retried next minute */ }
    };
    void tick();
    const t = setInterval(tick, 60_000);
    return () => { stop = true; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, sel?.id, sel?.lifeCycle]);

  const reload = async () => setBroadcasts((await listYouTubeBroadcasts({ data: { idToken: await tok(), orgId } })).broadcasts);
  const go = async (status: "testing" | "live" | "complete") => {
    if (!sel) return;
    if (status === "complete" && !window.confirm("End the live stream for everyone?")) return;
    setBusy(true);
    try { await transitionYouTubeBroadcast({ data: { idToken: await tok(), orgId, broadcastId: sel.id, status } }); await reload(); toast.success(status === "live" ? "You're live" : status === "complete" ? "Stream ended" : "Preview started"); }
    catch (e) { err(e); } finally { setBusy(false); }
  };

  // Server pre-stream check (channel, broadcast, encoder, health, balance) — refreshed while not live.
  const [pre, setPre] = useState<{ items: PreflightItem[]; ready: boolean } | null>(null);
  const runPreflight = useCallback(async () => {
    if (!sel) return null;
    try { const r = await studioPreflight({ data: { idToken: await tok(), orgId, broadcastId: sel.id, streamId: sel.boundStreamId } }); setPre(r); return r; }
    catch (e) { setPre({ items: [{ id: "err", label: "Pre-stream check", ok: false, detail: e instanceof Error ? e.message : "Unavailable", blocking: true }], ready: false }); return null; }
  }, [orgId, sel?.id, sel?.boundStreamId]);
  useEffect(() => {
    if (!sel || sel.lifeCycle === "live" || sel.lifeCycle === "complete") return;
    void runPreflight();
    const t = setInterval(() => void runPreflight(), 8_000);
    return () => clearInterval(t);
  }, [sel?.id, sel?.lifeCycle, runPreflight]);

  // One-click start: waits for the encoder, moves through YouTube's testing step automatically, then goes live.
  const STEPS = ["Checking", "Encoder receiving", "Starting preview", "Going live", "Live"] as const;
  const [step, setStep] = useState<number>(-1);
  const [stepNote, setStepNote] = useState("");
  const startService = async () => {
    if (!sel) return;
    setBusy(true); setStep(0); setStepNote("");
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const state = async () => (await getBroadcastState({ data: { idToken: await tok(), orgId, broadcastId: sel.id } })).lifeCycle;
    try {
      const p = await runPreflight();
      const blocking = p?.items.find((i) => !i.ok && i.blocking && i.id !== "encoder");
      if (blocking) throw new Error(`${blocking.label}: ${blocking.detail}`);
      setStep(1);
      for (let i = 0; i < 40; i++) {
        const h = await getYouTubeHealth({ data: { idToken: await tok(), orgId, broadcastId: sel.id, streamId: sel.boundStreamId } });
        setHealth(h);
        if (h.status === "active") break;
        setStepNote("Waiting for your encoder (OBS / vMix) to send video…");
        if (i === 39) throw new Error("No video reached YouTube. Start streaming in your encoder, then try again.");
        await wait(3000);
      }
      setStepNote("");
      let lc = await state();
      if (lc === "ready") {
        setStep(2);
        await transitionYouTubeBroadcast({ data: { idToken: await tok(), orgId, broadcastId: sel.id, status: "testing" } });
        for (let i = 0; i < 30 && lc !== "testing"; i++) { await wait(2000); lc = await state(); }
      }
      if (lc !== "live") {
        setStep(3);
        await transitionYouTubeBroadcast({ data: { idToken: await tok(), orgId, broadcastId: sel.id, status: "live" } });
        for (let i = 0; i < 30 && lc !== "live"; i++) { await wait(2000); lc = await state(); }
      }
      setStep(4);
      await reload();
      toast.success("You're live");
    } catch (e) { err(e); setStep(-1); } finally { setBusy(false); setStepNote(""); }
  };

  const checks = pre?.items.map((i) => ({ label: i.label, ok: i.ok, detail: i.detail })) ?? [
    { label: "YouTube channel connected", ok: state.channel.connected, detail: "" },
    { label: "Broadcast created", ok: !!sel, detail: "" },
  ];
  checks.push({ label: "Camera sources listed", ok: ws.cameras.length > 0, detail: ws.cameras.length ? `${ws.cameras.length} source(s)` : "Add a camera in Cameras" });

  if (!state.channel.connected) {
    return <Card title="YouTube direct control (optional)"><p className="text-sm text-muted-foreground">You can run services above with your own encoder or multistream service. Connecting YouTube is optional and adds broadcast control and viewer counts.</p><Button variant="silver" className="mt-3" onClick={goChannels}>Open YouTube</Button></Card>;
  }

  return (
    <>
      {bal && sel?.lifeCycle === "live" && (
        <div className={cn("mb-4 rounded-xl border p-3 text-sm", bal.low ? "border-destructive bg-destructive/10" : "border-border bg-card")}>
          Balance: <b>{bal.balance.toFixed(2)} {bal.currency}</b>
          {bal.minutesLeft !== null && <> · about <b>{bal.minutesLeft} min</b> of streaming left</>}
          {bal.low && <span className="ml-1">— your balance is getting low. Open <b>Billing</b> to deposit funds.</span>}
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <Card title="Program" action={sel && <Badge variant={sel.lifeCycle === "live" ? "destructive" : "secondary"}>{sel.lifeCycle === "live" ? "● LIVE" : sel.lifeCycle}</Badge>}>
          {sel ? (
            <div className="aspect-video overflow-hidden rounded-xl bg-muted">
              <iframe title="Program preview" className="size-full" src={`https://www.youtube.com/embed/${sel.id}?autoplay=0&mute=1`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            </div>
          ) : <p className="text-muted-foreground">No broadcast yet. Create one below.</p>}
          {sel && canOperate && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="hero" disabled={busy || !["ready", "testing", "created"].includes(sel.lifeCycle)} onClick={() => void startService()}>
                {busy && step >= 0 ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Radio className="mr-2 size-4" />}Start service
              </Button>
              <Button variant="silver" disabled={busy || sel.lifeCycle !== "ready"} onClick={() => go("testing")}>Preview only</Button>
              <Button variant="destructive" disabled={busy || sel.lifeCycle !== "live"} onClick={() => go("complete")}><Square className="mr-2 size-4" />End stream</Button>
              <Button variant="ghost" asChild><a href={sel.watchUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 size-4" />Open on YouTube</a></Button>
            </div>
          )}
          {step >= 0 && (
            <ol className="mt-4 grid grid-cols-5 gap-2 text-xs" aria-label="Start progress">
              {STEPS.map((s, i) => (
                <li key={s} className={cn("rounded-lg border p-2 text-center", i < step ? "border-primary/50 text-primary" : i === step ? "border-primary bg-primary/10 font-semibold" : "border-border text-muted-foreground")}>
                  {i < step ? <CheckCircle2 className="mx-auto mb-1 size-4" /> : i === step && step < 4 ? <Loader2 className="mx-auto mb-1 size-4 animate-spin" /> : null}{s}
                </li>
              ))}
            </ol>
          )}
          {stepNote && <p className="mt-2 text-sm text-muted-foreground">{stepNote}</p>}
        </Card>
        <Card title="Pre-stream check" action={sel && sel.lifeCycle !== "live" && <Button size="sm" variant="ghost" onClick={() => void runPreflight()}>Re-check</Button>}>
          <ul className="space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2">
                {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                <span><span className="font-medium">{c.label}</span>{c.detail && <span className="block text-xs text-muted-foreground">{c.detail}</span>}</span>
              </li>
            ))}
          </ul>
          {pre && <p className={cn("mt-3 text-xs font-medium", pre.ready ? "text-primary" : "text-muted-foreground")}>{pre.ready ? "Ready to start." : "Fix the red items to start."}</p>}
        </Card>
      </div>

      {sel && (
        <Card title="Stream health">
          {healthErr && <p className="text-sm text-destructive">{healthErr}</p>}
          {health ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Connection" value={health.status} />
              <Stat label="Health" value={health.health} />
              <Stat label="Resolution / FPS" value={`${health.resolution} · ${health.frameRate}`} />
              <Stat label="Viewers now" value={health.concurrentViewers == null ? "—" : String(health.concurrentViewers)} />
              <div className="sm:col-span-2 lg:col-span-4 space-y-2 rounded-xl border border-border p-3 text-sm">
                <p className="text-muted-foreground">Paste these into OBS / vMix / your encoder (Settings → Stream → Custom):</p>
                <Field label="Server URL" value={health.ingestAddress} />
                <div className="flex items-center gap-2">
                  <Field label="Stream key" value={showKey ? health.streamName : "••••••••••••••"} copy={health.streamName} />
                  <Button size="sm" variant="ghost" onClick={() => setShowKey((v) => !v)}>{showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>
                </div>
              </div>
              {health.issues.length > 0 && (
                <ul className="sm:col-span-2 lg:col-span-4 space-y-1 text-sm">
                  {health.issues.map((i, n) => <li key={n} className={i.severity === "error" ? "text-destructive" : "text-muted-foreground"}>• {i.description || i.reason}</li>)}
                </ul>
              )}
            </div>
          ) : !healthErr && <Loader2 className="size-4 animate-spin" />}
          <p className="mt-2 text-xs text-muted-foreground">YouTube reports connection state and health issues; it does not publish exact dropped-frame counts. Check your encoder for those.</p>
        </Card>
      )}

      {canOperate && <NewBroadcast orgId={orgId} onCreated={async (b) => { await reload(); setSelId(b.id); }} />}

      <Card title="Broadcasts">
        {broadcasts.length === 0 ? <p className="text-muted-foreground">No broadcasts on this channel yet.</p> : (
          <ul className="divide-y divide-border">
            {broadcasts.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 py-2">
                {b.thumbnail && <img src={b.thumbnail} alt="" className="h-10 w-16 rounded object-cover" />}
                <button className="min-w-0 flex-1 text-left" onClick={() => setSelId(b.id)}>
                  <p className="truncate font-medium">{b.title}</p>
                  <p className="text-xs text-muted-foreground">{b.lifeCycle} · {b.privacy} · {b.scheduledStart ? new Date(b.scheduledStart).toLocaleString() : ""}</p>
                </button>
                {canOperate && <ThumbButton orgId={orgId} id={b.id} onDone={reload} />}
                {canOperate && b.lifeCycle !== "live" && (
                  <Button size="icon" variant="ghost" aria-label="Delete" onClick={async () => { if (!confirm("Delete this broadcast?")) return; try { await deleteYouTubeBroadcast({ data: { idToken: await tok(), orgId, broadcastId: b.id } }); await reload(); } catch (e) { err(e); } }}><Trash2 className="size-4" /></Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <SummaryTool orgId={orgId} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-semibold capitalize">{value}</p></div>;
}
function Field({ label, value, copy }: { label: string; value: string; copy?: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{value}</code>
      <Button size="icon" variant="ghost" aria-label={`Copy ${label}`} onClick={() => { void navigator.clipboard.writeText(copy ?? value); toast.success("Copied"); }}><Copy className="size-4" /></Button>
    </div>
  );
}

function ThumbButton({ orgId, id, onDone }: { orgId: string; id: string; onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => {
        const f = e.target.files?.[0]; if (!f) return;
        const r = new FileReader();
        r.onload = async () => { try { await setYouTubeThumbnail({ data: { idToken: await tok(), orgId, broadcastId: id, dataUrl: String(r.result) } }); toast.success("Thumbnail updated"); onDone(); } catch (x) { err(x); } };
        r.readAsDataURL(f);
      }} />
      <Button size="sm" variant="ghost" onClick={() => ref.current?.click()}>Thumbnail</Button>
    </>
  );
}

function NewBroadcast({ orgId, onCreated }: { orgId: string; onCreated: (b: BroadcastView) => void }) {
  const inHour = new Date(Date.now() + 3600_000); inHour.setSeconds(0, 0);
  const local = new Date(inHour.getTime() - inHour.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [f, setF] = useState({ title: "", description: "", privacy: "public" as BroadcastView["privacy"], when: local, latency: "low" as "normal" | "low" | "ultraLow", autoStart: false, autoStop: true, dvr: true });
  const [busy, setBusy] = useState(false);
  return (
    <Card title="New broadcast">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input placeholder="Title (e.g. Sunday Service)" value={f.title} maxLength={100} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Input type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} />
        <Textarea className="sm:col-span-2" placeholder="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.privacy} onChange={(e) => setF({ ...f, privacy: e.target.value as BroadcastView["privacy"] })}>
          <option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option>
        </select>
        <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.latency} onChange={(e) => setF({ ...f, latency: e.target.value as typeof f.latency })}>
          <option value="normal">Normal latency (best quality)</option><option value="low">Low latency</option><option value="ultraLow">Ultra-low latency</option>
        </select>
        <label className="flex items-center gap-2 text-sm"><Switch checked={f.autoStart} onCheckedChange={(v) => setF({ ...f, autoStart: v })} />Go live automatically when the encoder starts</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={f.autoStop} onCheckedChange={(v) => setF({ ...f, autoStop: v })} />End automatically when the encoder stops</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={f.dvr} onCheckedChange={(v) => setF({ ...f, dvr: v })} />Let viewers rewind (DVR)</label>
      </div>
      <Button className="mt-4" variant="hero" disabled={busy || !f.title.trim()} onClick={async () => {
        setBusy(true);
        try {
          const b = await createYouTubeBroadcast({ data: { idToken: await tok(), orgId, title: f.title.trim(), description: f.description, privacy: f.privacy, scheduledStart: new Date(f.when).toISOString(), latency: f.latency, autoStart: f.autoStart, autoStop: f.autoStop, dvr: f.dvr } });
          toast.success("Broadcast created and stream bound"); setF({ ...f, title: "", description: "" }); onCreated(b);
        } catch (e) { err(e); } finally { setBusy(false); }
      }}>{busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />}Create broadcast</Button>
    </Card>
  );
}

function SummaryTool({ orgId }: { orgId: string }) {
  const [t, setT] = useState(""); const [out, setOut] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <Card title="After the service: title, description, tags & chapters">
      <Textarea rows={4} placeholder="Paste the service transcript (or use the live transcript from Lower Thirds)…" value={t} onChange={(e) => setT(e.target.value)} />
      <Button className="mt-3" variant="silver" disabled={busy || t.length < 50} onClick={async () => {
        setBusy(true); try { setOut((await generateServiceSummary({ data: { idToken: await tok(), orgId, transcript: t, title: "" } })).text); } catch (e) { err(e); } finally { setBusy(false); }
      }}>{busy && <Loader2 className="mr-2 size-4 animate-spin" />}Generate</Button>
      {out && <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-muted p-3 text-sm">{out}</pre>}
    </Card>
  );
}

/* ------------------------------ Lower thirds ------------------------------ */

type SR = { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void; onend: () => void; onerror: (e: { error: string }) => void };

function LowerThirdsSection({ orgId, ws, save, canOperate, enabled }: { orgId: string; ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean; enabled: boolean }) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [queue, setQueue] = useState<Cue[]>([]);
  const [onAir, setOnAir] = useState<Cue | null>(null);
  const [displayKey, setDisplayKey] = useState("");
  const [manual, setManual] = useState("");
  const recRef = useRef<SR | null>(null);
  const wantRef = useRef(false);
  const seen = useRef(new Set<string>());
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const style = ws.lowerThird;

  const show = useCallback(async (c: Cue | null) => {
    setOnAir(c);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (c) hideTimer.current = setTimeout(() => void show(null), style.durationSec * 1000);
    try { await pushOnAir({ data: { idToken: await tok(), orgId, item: c ? { title: c.title, text: c.text, kind: c.kind } : null } }); } catch (e) { err(e); }
  }, [orgId, style.durationSec]);

  const offer = useCallback((c: Cue) => {
    if (seen.current.has(c.title + c.text)) return;
    seen.current.add(c.title + c.text);
    if (style.mode === "auto") void show(c); else setQueue((q) => [c, ...q].slice(0, 20));
  }, [show, style.mode]);

  const handleText = useCallback(async (text: string) => {
    for (const s of matchSaved(text, ws.saved)) offer({ id: uid(), title: s.trigger, text: s.text, kind: s.kind });
    for (const ref of detectVerseRefs(text)) {
      try { const v = await lookupVerse({ data: { idToken: await tok(), orgId, reference: ref, translation: style.translation } }); offer({ id: uid(), title: `${v.reference} (${v.translation})`, text: v.text, kind: "verse" }); } catch { /* not found */ }
    }
  }, [offer, orgId, style.translation, ws.saved]);

  const start = () => {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
    if (!Ctor) { toast.error("Live speech recognition needs Chrome or Edge on this device."); return; }
    const r = new Ctor(); r.continuous = true; r.interimResults = false; r.lang = navigator.language || "en-US";
    r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) { const t = e.results[i][0].transcript; setTranscript((p) => `${p} ${t}`.slice(-20000)); void handleText(t); } };
    r.onerror = (e) => { if (e.error === "not-allowed") { wantRef.current = false; toast.error("Microphone permission denied."); } };
    r.onend = () => { if (wantRef.current) setTimeout(() => { try { r.start(); } catch { /* already */ } }, 250); else setListening(false); };
    recRef.current = r; wantRef.current = true; r.start(); setListening(true);
  };
  const stop = () => { wantRef.current = false; recRef.current?.stop(); setListening(false); };
  // Bill live captions per minute of listening (price set by the admin; free when unpriced).
  useEffect(() => {
    if (!listening) return;
    const t = setInterval(async () => {
      try { await chargeCaptionsMinute({ data: { idToken: await tok(), orgId } }); }
      catch (e) { stop(); err(e); }
    }, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, orgId]);
  useEffect(() => () => { wantRef.current = false; recRef.current?.stop(); }, []);

  const loadKey = async () => { try { setDisplayKey((await getDisplayKey({ data: { idToken: await tok(), orgId } })).key); } catch (e) { err(e); } };

  if (!enabled) return <Card title="Lower thirds"><p className="text-muted-foreground">Coming soon — not included in your organization's plan yet.</p></Card>;

  const displayUrl = displayKey ? `${window.location.origin}/studio-display/${orgId}?key=${displayKey}` : "";

  return (
    <>
      <Card title="Live speech-to-screen" action={canOperate && (listening ? <Button variant="destructive" size="sm" onClick={stop}><MicOff className="mr-2 size-4" />Stop listening</Button> : <Button variant="hero" size="sm" onClick={start}><Mic className="mr-2 size-4" />Start listening</Button>)}>
        <p className="text-sm text-muted-foreground">Listens to the speaker on this device's microphone. Bible references (e.g. "John 3:16") and your saved items are detected. Mode: <b>{style.mode === "auto" ? "Auto show" : "Approve before showing"}</b>. Only saved content and real verses are ever shown.</p>
        <div className="mt-3 max-h-32 overflow-y-auto rounded-xl bg-muted p-3 text-sm">{transcript || <span className="text-muted-foreground">Transcript appears here…</span>}</div>
        {canOperate && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="silver" size="sm" disabled={transcript.length < 20} onClick={async () => { try { const r = await extractKeyPoints({ data: { idToken: await tok(), orgId, transcript } }); r.points.forEach((p) => offer({ id: uid(), title: "Key point", text: p, kind: "keypoint" })); } catch (e) { err(e); } }}>AI key points</Button>
            <Button variant="ghost" size="sm" onClick={() => setTranscript("")}>Clear transcript</Button>
          </div>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="On air preview" action={onAir && <Button size="sm" variant="destructive" onClick={() => void show(null)}>Hide now</Button>}>
          <div className="relative aspect-video overflow-hidden rounded-xl bg-muted">
            {onAir && <Overlay cue={onAir} style={style} />}
          </div>
          {canOperate && (
            <div className="mt-3 flex gap-2">
              <Input placeholder="Type a message or a verse (John 3:16) to show…" value={manual} onChange={(e) => setManual(e.target.value)} />
              <Button onClick={async () => { const refs = detectVerseRefs(manual); if (refs.length) await handleText(manual); else if (manual.trim()) void show({ id: uid(), title: "", text: manual.trim(), kind: "manual" }); setManual(""); }}>Show</Button>
            </div>
          )}
        </Card>
        <Card title={`Waiting for approval (${queue.length})`}>
          {queue.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p> : (
            <ul className="space-y-2">
              {queue.map((c) => (
                <li key={c.id} className="rounded-xl border border-border p-3">
                  <p className="text-xs text-muted-foreground">{c.kind} · {c.title}</p>
                  <Textarea rows={2} className="mt-1" value={c.text} onChange={(e) => setQueue((q) => q.map((x) => x.id === c.id ? { ...x, text: e.target.value } : x))} />
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="hero" onClick={() => { void show(c); setQueue((q) => q.filter((x) => x.id !== c.id)); }}>Show</Button>
                    <Button size="sm" variant="ghost" onClick={() => setQueue((q) => q.filter((x) => x.id !== c.id))}>Dismiss</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {canOperate && (
        <Card title="Output to OBS / TV">
          <p className="text-sm text-muted-foreground">Add this address as a Browser Source in OBS (1920×1080) or open it on a TV browser. It shows whatever is on air, over a transparent background.</p>
          {displayUrl ? <div className="mt-3"><Field label="Display URL" value={displayUrl} /></div> : <Button className="mt-3" variant="silver" onClick={loadKey}>Get display address</Button>}
        </Card>
      )}

      <SavedContent ws={ws} save={save} canOperate={canOperate} />
      <StyleEditor ws={ws} save={save} canOperate={canOperate} />
    </>
  );
}

export function Overlay({ cue, style }: { cue: { title: string; text: string }; style: StudioWorkspace["lowerThird"] }) {
  const pos = style.position === "top" ? "top-4 inset-x-4" : style.position === "side" ? "right-4 top-4 bottom-4 w-1/3" : style.position === "full" ? "inset-0 grid place-items-center p-10" : "bottom-4 inset-x-4";
  return (
    <div className={cn("absolute rounded-xl p-4", pos, style.animation === "fade" && "animate-in fade-in", style.animation === "slide" && "animate-in slide-in-from-bottom-4")} style={{ background: style.background, color: style.textColor }}>
      <div>
        {cue.title && <p style={{ fontSize: style.fontSize * 0.55 }} className="font-semibold opacity-80">{cue.title}</p>}
        <p style={{ fontSize: style.fontSize * 0.5 }} className="leading-snug">{cue.text}</p>
      </div>
    </div>
  );
}

function SavedContent({ ws, save, canOperate }: { ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean }) {
  const [f, setF] = useState({ trigger: "", text: "", kind: "saved" as StudioWorkspace["saved"][number]["kind"] });
  return (
    <Card title="Saved content (only these are shown when spoken)">
      {canOperate && (
        <div className="grid gap-2 sm:grid-cols-[160px_1fr_140px_auto]">
          <Input placeholder="Trigger word" value={f.trigger} onChange={(e) => setF({ ...f, trigger: e.target.value })} />
          <Input placeholder="Text to show" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
          <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            <option value="saved">Saved item</option><option value="announcement">Announcement</option><option value="lyrics">Song lyrics</option><option value="giving">Giving / offering</option>
          </select>
          <Button disabled={!f.trigger.trim() || !f.text.trim()} onClick={() => { save({ ...ws, saved: [...ws.saved, { id: uid(), ...f }] }); setF({ ...f, trigger: "", text: "" }); }}><Plus className="size-4" /></Button>
        </div>
      )}
      <ul className="mt-3 divide-y divide-border">
        {ws.saved.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
            <Badge variant="secondary">{s.kind}</Badge><b>{s.trigger}</b><span className="min-w-0 flex-1 truncate text-muted-foreground">{s.text}</span>
            {canOperate && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => save({ ...ws, saved: ws.saved.filter((x) => x.id !== s.id) })}><Trash2 className="size-4" /></Button>}
          </li>
        ))}
        {ws.saved.length === 0 && <li className="py-2 text-sm text-muted-foreground">No saved items yet.</li>}
      </ul>
    </Card>
  );
}

function StyleEditor({ ws, save, canOperate }: { ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean }) {
  const [s, setS] = useState(ws.lowerThird);
  return (
    <Card title="Display design" action={canOperate && <Button size="sm" onClick={() => save({ ...ws, lowerThird: s })}>Save design</Button>}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Lbl t="Preset / position"><select disabled={!canOperate} className="w-full rounded-lg border border-border bg-background p-2 text-sm" value={s.position} onChange={(e) => setS({ ...s, position: e.target.value as typeof s.position })}><option value="bottom">Lower third</option><option value="top">Top banner</option><option value="side">Side panel</option><option value="full">Full-screen verse</option></select></Lbl>
        <Lbl t="Font size"><Input disabled={!canOperate} type="number" value={s.fontSize} onChange={(e) => setS({ ...s, fontSize: Number(e.target.value) })} /></Lbl>
        <Lbl t="Text colour"><Input disabled={!canOperate} type="color" value={s.textColor.startsWith("#") ? s.textColor : "#ffffff"} onChange={(e) => setS({ ...s, textColor: e.target.value })} /></Lbl>
        <Lbl t="Background"><Input disabled={!canOperate} value={s.background} onChange={(e) => setS({ ...s, background: e.target.value })} /></Lbl>
        <Lbl t="Animation"><select disabled={!canOperate} className="w-full rounded-lg border border-border bg-background p-2 text-sm" value={s.animation} onChange={(e) => setS({ ...s, animation: e.target.value as typeof s.animation })}><option value="fade">Fade</option><option value="slide">Slide</option><option value="none">None</option></select></Lbl>
        <Lbl t="Show for (seconds)"><Input disabled={!canOperate} type="number" value={s.durationSec} onChange={(e) => setS({ ...s, durationSec: Number(e.target.value) })} /></Lbl>
        <Lbl t="Mode"><select disabled={!canOperate} className="w-full rounded-lg border border-border bg-background p-2 text-sm" value={s.mode} onChange={(e) => setS({ ...s, mode: e.target.value as typeof s.mode })}><option value="approve">Approve before showing</option><option value="auto">Auto show</option></select></Lbl>
        <Lbl t="Bible translation"><select disabled={!canOperate} className="w-full rounded-lg border border-border bg-background p-2 text-sm" value={s.translation} onChange={(e) => setS({ ...s, translation: e.target.value })}>{BIBLE_TRANSLATIONS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></Lbl>
      </div>
      <div className="relative mt-4 aspect-video overflow-hidden rounded-xl bg-muted"><Overlay cue={{ title: "John 3:16 (KJV)", text: "For God so loved the world, that he gave his only begotten Son…" }} style={s} /></div>
    </Card>
  );
}
function Lbl({ t, children }: { t: string; children: React.ReactNode }) { return <label className="space-y-1 text-sm"><span className="text-muted-foreground">{t}</span>{children}</label>; }

/* --------------------------- Program / media / cams ----------------------- */

function ProgramSection({ ws, save, canOperate }: { ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean }) {
  const [f, setF] = useState({ title: "", kind: "worship", minutes: 10 });
  const total = ws.program.reduce((t, p) => t + p.minutes, 0);
  const move = (i: number, d: number) => { const p = [...ws.program]; const j = i + d; if (j < 0 || j >= p.length) return; [p[i], p[j]] = [p[j], p[i]]; save({ ...ws, program: p }); };
  return (
    <Card title={`Order of service · ${total} min`}>
      {canOperate && (
        <div className="grid gap-2 sm:grid-cols-[1fr_150px_100px_auto]">
          <Input placeholder="Item (e.g. Opening worship)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            {["welcome", "worship", "prayer", "offering", "sermon", "announcements", "closing", "other"].map((k) => <option key={k}>{k}</option>)}
          </select>
          <Input type="number" min={0} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} />
          <Button disabled={!f.title.trim()} onClick={() => { save({ ...ws, program: [...ws.program, { id: uid(), ...f, notes: "", done: false }] }); setF({ ...f, title: "" }); }}><Plus className="size-4" /></Button>
        </div>
      )}
      <ol className="mt-3 space-y-2">
        {ws.program.map((p, i) => (
          <li key={p.id} className={cn("flex items-center gap-3 rounded-xl border border-border p-3", p.done && "opacity-60")}>
            <span className="w-6 text-sm text-muted-foreground">{i + 1}</span>
            <div className="min-w-0 flex-1"><p className="font-medium">{p.title}</p><p className="text-xs text-muted-foreground">{p.kind} · {p.minutes} min</p></div>
            {canOperate && <>
              <Button size="sm" variant="ghost" onClick={() => move(i, -1)}>↑</Button>
              <Button size="sm" variant="ghost" onClick={() => move(i, 1)}>↓</Button>
              <Switch checked={p.done} onCheckedChange={(v) => save({ ...ws, program: ws.program.map((x) => x.id === p.id ? { ...x, done: v } : x) })} />
              <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => save({ ...ws, program: ws.program.filter((x) => x.id !== p.id) })}><Trash2 className="size-4" /></Button>
            </>}
          </li>
        ))}
        {ws.program.length === 0 && <li className="text-sm text-muted-foreground">No program items yet.</li>}
      </ol>
    </Card>
  );
}

function MediaSection({ ws, save, canOperate, cap, used }: { ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean; cap: number; used: number }) {
  const [f, setF] = useState({ title: "", kind: "video" as StudioWorkspace["media"][number]["kind"], url: "", sizeMb: 0 });
  const full = cap > 0 && used >= cap;
  return (
    <Card title="Media library">
      {cap > 0 && <p className="mb-3 text-sm text-muted-foreground">Using {used.toFixed(0)} of {cap} MB{full && " — capacity is full. Remove items or ask for a storage add-on."}</p>}
      {canOperate && (
        <div className="grid gap-2 sm:grid-cols-[1fr_130px_1fr_100px_auto]">
          <Input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
            {["video", "image", "song", "background", "logo", "other"].map((k) => <option key={k}>{k}</option>)}
          </select>
          <Input placeholder="Link (https://…)" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
          <Input type="number" placeholder="MB" value={f.sizeMb} onChange={(e) => setF({ ...f, sizeMb: Number(e.target.value) })} />
          <Button disabled={full || !f.title.trim() || !/^https:\/\//.test(f.url)} onClick={() => { save({ ...ws, media: [...ws.media, { id: uid(), ...f }] }); setF({ ...f, title: "", url: "", sizeMb: 0 }); }}><Plus className="size-4" /></Button>
        </div>
      )}
      <ul className="mt-3 divide-y divide-border">
        {ws.media.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2 text-sm">
            <Badge variant="secondary">{m.kind}</Badge>
            <a href={m.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{m.title}</a>
            <span className="text-muted-foreground">{m.sizeMb} MB</span>
            {canOperate && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => save({ ...ws, media: ws.media.filter((x) => x.id !== m.id) })}><Trash2 className="size-4" /></Button>}
          </li>
        ))}
        {ws.media.length === 0 && <li className="py-2 text-sm text-muted-foreground">No media yet.</li>}
      </ul>
    </Card>
  );
}

function CamerasSection({ ws, save, canOperate, limit }: { ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean; limit: number }) {
  const [f, setF] = useState({ name: "", kind: "encoder" as StudioWorkspace["cameras"][number]["kind"], notes: "", backup: false });
  const atLimit = limit > 0 && ws.cameras.length >= limit;
  return (
    <>
      <Card title={`Camera sources${limit ? ` (${ws.cameras.length}/${limit})` : ""}`}>
        <p className="mb-3 text-sm text-muted-foreground">List every camera and which one is the backup. Switching between cameras happens in your encoder (OBS, vMix, ATEM). That encoder sends a single program feed to YouTube, so the stream stays stable even if the browser closes.</p>
        {canOperate && (
          <div className="grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto_auto]">
            <Input placeholder="Name (e.g. Pulpit cam)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}>
              <option value="phone">Phone</option><option value="webcam">Webcam</option><option value="encoder">Encoder / capture</option><option value="rtmp">RTMP source</option><option value="srt">SRT source</option>
            </select>
            <Input placeholder="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.backup} onCheckedChange={(v) => setF({ ...f, backup: v })} />Backup</label>
            <Button disabled={atLimit || !f.name.trim()} onClick={() => { save({ ...ws, cameras: [...ws.cameras, { id: uid(), ...f }] }); setF({ ...f, name: "", notes: "" }); }}><Plus className="size-4" /></Button>
          </div>
        )}
        {atLimit && <p className="mt-2 text-sm text-muted-foreground">Camera limit reached for your plan.</p>}
        <ul className="mt-3 divide-y divide-border">
          {ws.cameras.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
              <Camera className="size-4" /><b>{c.name}</b><Badge variant="secondary">{c.kind}</Badge>{c.backup && <Badge>backup</Badge>}
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{c.notes}</span>
              {canOperate && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => save({ ...ws, cameras: ws.cameras.filter((x) => x.id !== c.id) })}><Trash2 className="size-4" /></Button>}
            </li>
          ))}
        </ul>
      </Card>
      <CameraCheck />
    </>
  );
}

function CameraCheck() {
  const v = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [dev, setDev] = useState("");
  const streamRef = useRef<MediaStream | null>(null);
  const stop = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; setOn(false); };
  useEffect(() => stop, []);
  const start = async (id?: string) => {
    stop();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id } } : true, audio: false });
      streamRef.current = s; if (v.current) v.current.srcObject = s; setOn(true);
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"));
    } catch { toast.error("Camera permission denied or no camera found."); }
  };
  return (
    <Card title="Camera check (this device)" action={on ? <Button size="sm" variant="ghost" onClick={stop}>Stop</Button> : <Button size="sm" variant="silver" onClick={() => start()}>Test camera</Button>}>
      {devices.length > 1 && <select className="mb-3 w-full rounded-lg border border-border bg-background p-2 text-sm" value={dev} onChange={(e) => { setDev(e.target.value); void start(e.target.value); }}>{devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>)}</select>}
      <video ref={v} autoPlay playsInline muted className="aspect-video w-full rounded-xl bg-muted object-cover" />
    </Card>
  );
}

/* ------------------------------- Channels -------------------------------- */

function ChannelsSection({ orgId, state, refresh }: { orgId: string; state: State; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const isOwner = state.role === "owner";
  const ytEnabled = state.plan.features.includes("studio_youtube");
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {CHANNEL_PROVIDERS.map((p) => {
        const isYt = p.id === "youtube";
        const connected = isYt && state.channel.connected;
        const status = isYt ? (state.channel.error ? "Error" : connected ? "Connected" : "Not connected") : "Add key to enable";
        return (
          <Card key={p.id} title={p.label} action={<Badge variant={connected ? "default" : status === "Error" ? "destructive" : "secondary"}>{status}</Badge>}>
            <p className="text-sm text-muted-foreground">{p.note}</p>
            {isYt && connected && (
              <div className="mt-3 flex items-center gap-3">
                {state.channel.thumbnail && <img src={state.channel.thumbnail} alt="" className="size-10 rounded-full" />}
                <div><p className="font-medium">{state.channel.title}</p><p className="text-xs text-muted-foreground">Connected {new Date(state.channel.connectedAt).toLocaleDateString()}</p></div>
              </div>
            )}
            {isYt && state.channel.error && <p className="mt-2 text-sm text-destructive">{state.channel.error}</p>}
            {isYt && !ytEnabled && <p className="mt-2 text-sm text-muted-foreground">Not included in your plan yet.</p>}
            {isYt && ytEnabled && isOwner && (
              <div className="mt-4 flex gap-2">
                <Button variant={connected ? "silver" : "hero"} disabled={busy} onClick={async () => {
                  setBusy(true);
                  try { const r = await startYouTubeConnect({ data: { idToken: await tok(), orgId, origin: window.location.origin } }); window.location.href = r.url; }
                  catch (e) { err(e); setBusy(false); }
                }}><Youtube className="mr-2 size-4" />{connected ? "Reconnect" : "Connect YouTube channel"}</Button>
                {connected && <Button variant="ghost" disabled={busy} onClick={async () => { if (!confirm("Disconnect YouTube and revoke access?")) return; setBusy(true); try { await disconnectYouTube({ data: { idToken: await tok(), orgId } }); await refresh(); } catch (e) { err(e); } finally { setBusy(false); } }}>Disconnect</Button>}
              </div>
            )}
            {isYt && !isOwner && <p className="mt-2 text-xs text-muted-foreground">Only the Organization Owner can connect channels.</p>}
          </Card>
        );
      })}
    </div>
  );
}

/* ------------------------- Schedule / analytics --------------------------- */

function ScheduleSection({ broadcasts, connected }: { broadcasts: BroadcastView[]; connected: boolean }) {
  const upcoming = useMemo(() => broadcasts.filter((b) => b.lifeCycle !== "complete").sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart)), [broadcasts]);
  const past = broadcasts.filter((b) => b.lifeCycle === "complete");
  if (!connected) return <Card title="Schedule"><p className="text-muted-foreground">Connect YouTube to schedule services.</p></Card>;
  return (
    <>
      <Card title="Upcoming services">
        {upcoming.length === 0 ? <p className="text-muted-foreground">Nothing scheduled. Create a broadcast in Live.</p> : upcoming.map((b) => <Row key={b.id} b={b} />)}
      </Card>
      <Card title="Past services">{past.length === 0 ? <p className="text-muted-foreground">No past services yet.</p> : past.map((b) => <Row key={b.id} b={b} />)}</Card>
    </>
  );
}
function Row({ b }: { b: BroadcastView }) {
  return <div className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-0"><div className="min-w-0"><p className="truncate font-medium">{b.title}</p><p className="text-xs text-muted-foreground">{b.scheduledStart ? new Date(b.scheduledStart).toLocaleString() : "—"} · {b.privacy}</p></div><a href={b.watchUrl} target="_blank" rel="noreferrer" className="text-sm text-primary">Open</a></div>;
}

function AnalyticsSection({ orgId, broadcasts, enabled }: { orgId: string; broadcasts: BroadcastView[]; enabled: boolean }) {
  const [viewers, setViewers] = useState<number | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof getStudioAnalytics>> | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const live = broadcasts.find((b) => b.lifeCycle === "live");
  useEffect(() => {
    if (!enabled) return;
    void (async () => { try { setData(await getStudioAnalytics({ data: { idToken: await tok(), orgId } })); } catch (e) { setLoadErr(e instanceof Error ? e.message : "Unavailable"); } })();
  }, [enabled, orgId]);
  useEffect(() => {
    if (!enabled || !live?.boundStreamId) return;
    let stop = false;
    const tick = async () => { try { const h = await getYouTubeHealth({ data: { idToken: await tok(), orgId, broadcastId: live.id, streamId: live.boundStreamId } }); if (!stop) setViewers(h.concurrentViewers); } catch { /* shown in Live */ } };
    void tick(); const t = setInterval(tick, 15_000);
    return () => { stop = true; clearInterval(t); };
  }, [enabled, orgId, live?.id, live?.boundStreamId]);
  if (!enabled) return <Card title="Analytics"><p className="text-muted-foreground">Coming soon. It isn't included in your plan yet.</p></Card>;
  const t = data?.totals;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card><Stat label="Watching now" value={live ? (viewers == null ? "—" : String(viewers)) : "Not live"} /></Card>
        <Card><Stat label="Services streamed" value={t ? String(t.services) : "…"} /></Card>
        <Card><Stat label="Average length" value={t ? `${t.avgMinutes} min` : "…"} /></Card>
        <Card><Stat label="Best peak audience" value={t ? String(t.bestPeak) : "…"} /></Card>
        <Card><Stat label="Streaming cost" value={t ? `${t.cost.toFixed(2)} ${t.currency}` : "…"} /></Card>
      </div>
      <Card title="Service history">
        {loadErr && <p className="text-sm text-destructive">{loadErr}</p>}
        {!data ? (!loadErr && <Loader2 className="size-4 animate-spin" />) : data.services.length === 0 ? <p className="text-muted-foreground">No services streamed yet. Figures appear after your first live service.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Service</th><th className="pr-3">Date</th><th className="pr-3">Length</th><th className="pr-3">Peak viewers</th><th className="pr-3">Cost</th><th>Ended</th></tr></thead>
              <tbody className="divide-y divide-border">
                {data.services.map((s) => (
                  <tr key={s.broadcastId}>
                    <td className="py-2 pr-3 font-medium">{s.title}</td>
                    <td className="pr-3">{s.startedAt ? new Date(s.startedAt).toLocaleString() : "—"}</td>
                    <td className="pr-3">{s.minutes} min</td>
                    <td className="pr-3">{s.peakViewers ?? "—"}</td>
                    <td className="pr-3">{s.cost.toFixed(2)}</td>
                    <td className="text-xs text-muted-foreground">{!s.endedAt ? "Live now" : s.stoppedForBalance ? "Balance ran out" : s.endedOnYouTube ? "Ended on YouTube" : "Ended in Studio"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Viewer numbers come from YouTube; length and cost come from your real billing records. Nothing is estimated.</p>
      </Card>
    </div>
  );
}

/* -------------------------------- Settings -------------------------------- */

function SettingsSection({ orgId, ws, save, isOwner, state }: { orgId: string; ws: StudioWorkspace; save: (w: StudioWorkspace) => void; isOwner: boolean; state: State }) {
  const [d, setD] = useState(ws);
  const [op, setOp] = useState("");
  const watchUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/watch/${orgId}`;
  return (
    <>
      <Card title="Workspace" action={isOwner && <Button size="sm" onClick={() => save(d)}>Save</Button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Lbl t="Studio name"><Input disabled={!isOwner} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Lbl>
          <Lbl t="Logo link (https://…)"><Input disabled={!isOwner} value={d.logoUrl} onChange={(e) => setD({ ...d, logoUrl: e.target.value })} /></Lbl>
          <label className="flex items-center gap-2 text-sm"><Switch disabled={!isOwner} checked={d.isReligious} onCheckedChange={(v) => setD({ ...d, isReligious: v })} />This workspace is for a church or religious organization</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={d.theme === "light"} onCheckedChange={(v) => setD({ ...d, theme: v ? "light" : "dark" })} />Light theme</label>
        </div>
      </Card>
      <Card title="Public watch page" action={isOwner && <Button size="sm" onClick={() => save(d)}>Save</Button>}>
        <label className="flex items-center gap-2 text-sm"><Switch disabled={!isOwner || !state.plan.features.includes("studio_watch_page")} checked={d.watchPageEnabled} onCheckedChange={(v) => setD({ ...d, watchPageEnabled: v })} />Enable public watch page</label>
        {!state.plan.features.includes("studio_watch_page") && <p className="mt-1 text-xs text-muted-foreground">Not included in your plan yet.</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Lbl t="Giving link"><Input disabled={!isOwner} value={d.givingUrl} onChange={(e) => setD({ ...d, givingUrl: e.target.value })} /></Lbl>
          <Lbl t="Prayer request link"><Input disabled={!isOwner} value={d.prayerUrl} onChange={(e) => setD({ ...d, prayerUrl: e.target.value })} /></Lbl>
        </div>
        {ws.watchPageEnabled && <div className="mt-3"><Field label="Watch page" value={watchUrl} /></div>}
      </Card>
      <Card title="Studio operators">
        <p className="mb-3 text-sm text-muted-foreground">Owners and organization admins are studio owners automatically. Add a member's email to let them run live services.</p>
        {isOwner && (
          <div className="flex gap-2">
            <Input placeholder="member@email.com" value={op} onChange={(e) => setOp(e.target.value)} />
            <Button disabled={!/@/.test(op)} onClick={() => { const n = { ...ws, operators: [...new Set([...ws.operators, op.trim().toLowerCase()])] }; setD(n); save(n); setOp(""); }}>Add</Button>
          </div>
        )}
        <ul className="mt-3 space-y-1 text-sm">
          {ws.operators.map((o) => <li key={o} className="flex items-center justify-between"><span>{o}</span>{isOwner && <Button size="sm" variant="ghost" onClick={() => { const n = { ...ws, operators: ws.operators.filter((x) => x !== o) }; setD(n); save(n); }}>Remove</Button>}</li>)}
          {ws.operators.length === 0 && <li className="text-muted-foreground">No operators yet.</li>}
        </ul>
      </Card>
      <Card title="Plan">
        <p className="text-sm">Plan: <b>{state.plan.name || "—"}</b></p>
        {state.limits && <p className="mt-1 text-sm text-muted-foreground">Channels {state.limits.channels} · Cameras {state.limits.cameras} · Streaming {state.limits.streamingHours} h · Storage {state.limits.storageMb} MB · AI {state.limits.aiMinutes} min</p>}
        {state.addons.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {state.addons.map((a) => <li key={a.id}>{a.name}: +{a.amount} {a.kind.replace("_", " ")}, {a.price} {a.currency} {a.billingPeriod.replace("_", " ")}</li>)}
          </ul>
        )}
        <Button asChild variant="silver" size="sm" className="mt-3"><Link to="/contact">Request an upgrade or add-on</Link></Button>
      </Card>
    </>
  );
}

/* --------------------------------- Guide ---------------------------------- */

function GuideSection() {
  const items: [string, string][] = [
    ["Live", "Create a YouTube broadcast, copy the server URL and stream key into your encoder, preview it, go live, then end the stream. Stream health and viewer numbers refresh on their own."],
    ["Pre-service checklist", "A green or red check for the channel, the broadcast, the encoder signal, stream health, cameras and storage, so you can fix problems before the service starts."],
    ["Program", "Build the order of service: items, timings, reordering, and marking each item done."],
    ["Media Library", "Keep links to songs, videos, backgrounds and logos. Storage use is measured against your plan."],
    ["Cameras", "List your camera sources and the backup. Test this device's camera."],
    ["Channels", "Connect YouTube with Google sign-in. Other platforms show what they need before they can be turned on."],
    ["Lower Thirds", "The speaker's words are recognized live. Bible references show the real verse text from public-domain translations. Saved items only show when their trigger word is spoken. AI key points can be added. Choose approve-first or automatic, and edit or hide any item instantly."],
    ["Output to OBS / TV", "A transparent page you can add as an OBS browser source or open on a TV, showing whatever is on air."],
    ["After the service", "AI writes the title, description, tags and chapters from the transcript."],
    ["Watch page", "An optional public page with the live stream plus giving and prayer links."],
    ["Settings", "Studio name, logo, theme, operators and your plan details."],
  ];
  return (
    <Card title="Features guide">
      <dl className="space-y-3">{items.map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-sm text-muted-foreground">{v}</dd></div>)}</dl>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><BookOpen className="size-4" />Coming in later phases: simulcast to several platforms, a mixing server, TV pairing, and auto-cut clips.</p>
    </Card>
  );
}
