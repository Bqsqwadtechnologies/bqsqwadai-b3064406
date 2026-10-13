/**
 * AI Show Runner for self-connected services: the church's own encoder / multistream
 * device sends the video; the Studio drives the Studio Output page (graphics, verses,
 * run order) until the service ends. State lives on the server so reloads resume.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Loader2, Mic, MicOff, Pause, Play, Plus, Radio, SkipBack, SkipForward, Square, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  chargeCaptionsMinute, chargeSelfService, endSelfService, getDisplayKey, getShowState, lookupVerse, pushOnAir,
  saveShowState, selfPreflight, startSelfService,
} from "@/lib/live-studio.functions";
import { OUTPUT_PLATFORMS, detectVerseRefs, matchSaved, type OutputPlatform, type PreflightItem, type ShowState, type StudioWorkspace } from "@/lib/studio-schema";
import { cn } from "@/lib/utils";

type Show = ShowState & { outputSeenAt: number };
async function tok() { const u = getFirebaseAuth().currentUser; if (!u) throw new Error("Please sign in again."); return u.getIdToken(); }
const rid = () => Math.random().toString(36).slice(2, 10);
const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

function Box({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-base font-semibold">{title}</h3>{action}</div>
      {children}
    </section>
  );
}

/** Retries a graphic push; the last good graphic stays on screen if every try fails. */
async function pushRetry(orgId: string, item: { title: string; text: string; kind: string } | null) {
  for (let i = 0; i < 3; i++) {
    try { await pushOnAir({ data: { idToken: await tok(), orgId, item } }); return true; }
    catch { await new Promise((r) => setTimeout(r, 800 * (i + 1))); }
  }
  return false;
}

export function useOutputLink(orgId: string) {
  const [key, setKey] = useState("");
  const load = async () => { try { setKey((await getDisplayKey({ data: { idToken: await tok(), orgId } })).key); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not get the link."); } };
  return { url: key ? `${window.location.origin}/studio-display/${orgId}?key=${key}` : "", load };
}

export function ShowRunner({ orgId, ws, canOperate }: { orgId: string; ws: StudioWorkspace; canOperate: boolean }) {
  const [show, setShow] = useState<Show | null>(null);
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [pre, setPre] = useState<{ items: PreflightItem[]; ready: boolean } | null>(null);
  const [title, setTitle] = useState("Sunday Service");
  const [busy, setBusy] = useState(false);
  const [bal, setBal] = useState<{ balance: number; currency: string; minutesLeft: number | null; low: boolean } | null>(null);
  const segs = ws.program;
  const lastIdx = useRef(-1);

  const load = useCallback(async () => {
    try { const r = await getShowState({ data: { idToken: await tok(), orgId } }); setShow(r.show); setSkew(r.now - Date.now()); } catch { /* retry next poll */ }
  }, [orgId]);
  const check = useCallback(async () => {
    try { setPre(await selfPreflight({ data: { idToken: await tok(), orgId } })); } catch (e) { setPre({ items: [{ id: "e", label: "Pre-service check", ok: false, detail: e instanceof Error ? e.message : "Unavailable", blocking: true }], ready: false }); }
  }, [orgId]);
  useEffect(() => { void load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);
  useEffect(() => { if (show?.running) return; void check(); const t = setInterval(check, 8_000); return () => clearInterval(t); }, [show?.running, check]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + skew), 1000); return () => clearInterval(t); }, [skew]);

  const log = (text: string) => setShow((s) => s && { ...s, log: [{ at: Date.now(), text }, ...s.log].slice(0, 80) });
  const patch = useCallback(async (p: Partial<ShowState>, note?: string) => {
    setShow((s) => s && { ...s, ...p });
    if (note) log(note);
    for (let i = 0; i < 3; i++) {
      try { await saveShowState({ data: { idToken: await tok(), orgId, patch: p, log: note } }); return; }
      catch { await new Promise((r) => setTimeout(r, 1000 * (i + 1))); }
    }
  }, [orgId]);

  // Put the current segment on screen whenever it changes.
  useEffect(() => {
    if (!show?.running || !canOperate) return;
    if (lastIdx.current === show.index) return;
    lastIdx.current = show.index;
    const s = segs[show.index];
    if (s) void pushRetry(orgId, { title: s.title, text: s.notes || s.kind, kind: "segment" });
  }, [show?.running, show?.index, segs, orgId, canOperate]);

  // Auto mode: advance on time; on the last segment keep running (never stops on its own).
  const elapsed = show?.running ? ((show.paused ? show.pausedAt : now) - show.segmentStartedAt) / 1000 : 0;
  const seg = show ? segs[show.index] : undefined;
  useEffect(() => {
    if (!show?.running || !show.auto || show.paused || !canOperate || !seg || seg.minutes <= 0) return;
    if (elapsed >= seg.minutes * 60 && show.index < segs.length - 1) {
      const n = show.index + 1;
      void patch({ index: n, segmentStartedAt: Date.now() + skew }, `AI moved to "${segs[n].title}" on time`);
    }
  }, [elapsed, show?.running, show?.auto, show?.paused, show?.index, seg, segs, canOperate, patch, skew]);

  // Bill per minute while running (the server also bills even if this tab closes).
  const warned = useRef(false);
  useEffect(() => {
    if (!show?.running) return;
    const tick = async () => {
      try {
        const r = await chargeSelfService({ data: { idToken: await tok(), orgId } });
        if (r.payg) setBal(r);
        if (r.ended) { toast.error("The service was ended: the Studio Output closed for 3 minutes or the balance ran out."); void load(); }
        else if (r.low && !warned.current) { warned.current = true; toast.warning(`Balance getting low${r.minutesLeft !== null ? ` — about ${r.minutesLeft} min left` : ""}. Deposit in Billing to keep going.`, { duration: 15000 }); }
      } catch { /* next minute */ }
    };
    void tick(); const t = setInterval(tick, 60_000); return () => clearInterval(t);
  }, [show?.running, orgId, load]);

  // Live AI listening: verses and saved items go straight to the screen while running.
  const listen = useListener(orgId, ws, !!show?.running && canOperate, (text) => log(text));

  const start = async () => {
    setBusy(true);
    try { const r = await startSelfService({ data: { idToken: await tok(), orgId, title: title.trim() || "Service" } }); setShow({ ...r.show, outputSeenAt: show?.outputSeenAt ?? 0 }); lastIdx.current = -1; toast.success(r.resumed ? "Resumed the running service" : "Service started — the AI is running it"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not start."); } finally { setBusy(false); }
  };
  const end = async () => {
    if (!confirm("End the service? Graphics stop and billing stops.")) return;
    setBusy(true);
    try { listen.stop(); await pushRetry(orgId, null); const r = await endSelfService({ data: { idToken: await tok(), orgId } }); setShow({ ...r.show, outputSeenAt: show?.outputSeenAt ?? 0 }); toast.success("Service ended"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not end."); } finally { setBusy(false); }
  };
  const go = (i: number) => { if (i < 0 || i >= segs.length) return; lastIdx.current = -1; void patch({ index: i, segmentStartedAt: Date.now() + skew, paused: false }, `Operator moved to "${segs[i].title}"`); };
  const togglePause = () => show && (show.paused
    ? patch({ paused: false, segmentStartedAt: show.segmentStartedAt + (Date.now() + skew - show.pausedAt) }, "Resumed")
    : patch({ paused: true, pausedAt: Date.now() + skew }, "Paused"));

  const outputOk = !!show?.outputSeenAt && now - show.outputSeenAt < 60_000;

  return (
    <>
      <Box title="AI Show Runner" action={<div className="flex items-center gap-2">
        <Badge variant={outputOk ? "secondary" : "outline"} className={cn(outputOk && "text-primary")}>{outputOk ? "● Output connected" : "Output not connected"}</Badge>
        {show?.running && <Badge variant="destructive">● RUNNING</Badge>}
      </div>}>
        {!show ? <Loader2 className="size-4 animate-spin" /> : !show.running ? (
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Your encoder, Restream or multistream device sends the video to your platforms. The AI runs the graphics, verses and run order on the Studio Output until you end the service.</p>
              {canOperate && <div className="flex flex-wrap gap-2">
                <Input className="max-w-xs" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Service title" />
                <Button variant="hero" disabled={busy || !pre?.ready} onClick={() => void start()}>{busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Radio className="mr-2 size-4" />}Start service</Button>
              </div>}
              {segs.length === 0 && <p className="text-sm text-muted-foreground">Tip: add segments in <b>Program</b> so the AI can move through the service on time.</p>}
            </div>
            <ul className="space-y-2 text-sm">
              {(pre?.items ?? []).map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> : <XCircle className={cn("mt-0.5 size-4 shrink-0", c.blocking ? "text-destructive" : "text-muted-foreground")} />}
                  <span><span className="font-medium">{c.label}</span><span className="block text-xs text-muted-foreground">{c.detail}</span></span>
                </li>
              ))}
              {!pre && <Loader2 className="size-4 animate-spin" />}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            {bal && <p className={cn("rounded-xl border p-2 text-sm", bal.low ? "border-destructive bg-destructive/10" : "border-border")}>Balance <b>{bal.balance.toFixed(2)} {bal.currency}</b>{bal.minutesLeft !== null && <> · about <b>{bal.minutesLeft} min</b> left</>}</p>}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Service</p><p className="font-semibold">{show.title}</p><p className="text-xs text-muted-foreground">Running {fmt((now - show.startedAt) / 1000)}</p></div>
              <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 sm:col-span-2">
                <p className="text-xs text-muted-foreground">Now {show.paused && "· paused"}</p>
                <p className="text-lg font-semibold">{seg?.title ?? "Free running"}</p>
                <p className="text-xs text-muted-foreground">{fmt(elapsed)}{seg && seg.minutes > 0 && <> / {seg.minutes}:00{elapsed > seg.minutes * 60 && " · running over"}</>}{segs[show.index + 1] && <> · Next: {segs[show.index + 1].title}</>}</p>
              </div>
            </div>
            {canOperate && <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="silver" onClick={() => go(show.index - 1)} disabled={show.index === 0}><SkipBack className="mr-1 size-4" />Back</Button>
              <Button size="sm" variant="silver" onClick={() => void togglePause()}>{show.paused ? <Play className="mr-1 size-4" /> : <Pause className="mr-1 size-4" />}{show.paused ? "Resume" : "Pause"}</Button>
              <Button size="sm" variant="silver" onClick={() => go(show.index + 1)} disabled={show.index >= segs.length - 1}><SkipForward className="mr-1 size-4" />Next</Button>
              <label className="ml-2 flex items-center gap-2 text-sm"><Switch checked={show.auto} onCheckedChange={(v) => void patch({ auto: v }, v ? "Auto mode on" : "Auto mode off")} />AI auto-advance</label>
              <Button size="sm" variant={listen.on ? "destructive" : "hero"} onClick={listen.on ? listen.stop : listen.start}>{listen.on ? <MicOff className="mr-1 size-4" /> : <Mic className="mr-1 size-4" />}{listen.on ? "Stop AI listening" : "AI listen for verses"}</Button>
              <Button size="sm" variant="ghost" onClick={() => void pushRetry(orgId, null)}>Clear screen</Button>
              <Button size="sm" variant="destructive" className="ml-auto" disabled={busy} onClick={() => void end()}><Square className="mr-1 size-4" />End service</Button>
            </div>}
            {segs.length > 0 && <ol className="flex gap-2 overflow-x-auto pb-1 text-xs">
              {segs.map((s, i) => <li key={s.id}><button onClick={() => canOperate && go(i)} className={cn("whitespace-nowrap rounded-lg border px-3 py-2", i === show.index ? "border-primary bg-primary/10 font-semibold" : i < show.index ? "border-border text-muted-foreground line-through" : "border-border")}>{s.title} · {s.minutes}m</button></li>)}
            </ol>}
          </div>
        )}
      </Box>
      {show && show.log.length > 0 && (
        <Box title="AI activity">
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
            {show.log.map((l, i) => <li key={i} className="flex gap-2"><span className="w-14 shrink-0 text-xs text-muted-foreground">{new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>{l.text}</li>)}
          </ul>
        </Box>
      )}
    </>
  );
}

type SR = { start: () => void; stop: () => void; continuous: boolean; interimResults: boolean; lang: string; onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void; onend: () => void; onerror: (e: { error: string }) => void };

/** Keeps listening (auto-restarts) and shows detected verses / saved items; billed per minute. */
function useListener(orgId: string, ws: StudioWorkspace, allowed: boolean, onLog: (t: string) => void) {
  const [on, setOn] = useState(false);
  const want = useRef(false); const rec = useRef<SR | null>(null); const seen = useRef(new Set<string>());
  const handle = useCallback(async (text: string) => {
    for (const s of matchSaved(text, ws.saved)) if (!seen.current.has(s.id)) { seen.current.add(s.id); await pushRetry(orgId, { title: s.trigger, text: s.text, kind: s.kind }); onLog(`AI showed saved item "${s.trigger}"`); }
    for (const ref of detectVerseRefs(text)) {
      if (seen.current.has(ref)) continue; seen.current.add(ref);
      try { const v = await lookupVerse({ data: { idToken: await tok(), orgId, reference: ref, translation: ws.lowerThird.translation } }); await pushRetry(orgId, { title: `${v.reference} (${v.translation})`, text: v.text, kind: "verse" }); onLog(`AI showed ${v.reference}`); }
      catch { onLog(`Could not find ${ref}`); }
    }
  }, [orgId, ws.saved, ws.lowerThird.translation, onLog]);
  const stop = useCallback(() => { want.current = false; rec.current?.stop(); setOn(false); }, []);
  const start = () => {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const C = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!C) { toast.error("AI listening needs Chrome or Edge on this device."); return; }
    const r = new C(); r.continuous = true; r.interimResults = false; r.lang = navigator.language || "en-US";
    r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) void handle(e.results[i][0].transcript); };
    r.onerror = (e) => { if (e.error === "not-allowed") { want.current = false; toast.error("Microphone permission denied."); } };
    r.onend = () => { if (want.current) setTimeout(() => { try { r.start(); } catch { /* running */ } }, 250); else setOn(false); };
    rec.current = r; want.current = true; r.start(); setOn(true);
  };
  useEffect(() => { if (!allowed) stop(); }, [allowed, stop]);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(async () => { try { await chargeCaptionsMinute({ data: { idToken: await tok(), orgId } }); } catch (e) { stop(); toast.error(e instanceof Error ? e.message : "Listening stopped."); } }, 60_000);
    return () => clearInterval(t);
  }, [on, orgId, stop]);
  useEffect(() => () => { want.current = false; rec.current?.stop(); }, []);
  return { on, start, stop };
}

/* --------------------------------- Outputs --------------------------------- */

const GUIDES = [
  { t: "OBS Studio", s: ["Sources → + → Browser.", "Paste the Studio Output link, size 1920 × 1080.", "Put it on top of your camera source.", "Settings → Stream: pick your platform or Restream and paste your own stream key, then Start Streaming."] },
  { t: "vMix", s: ["Add Input → Web Browser, paste the Studio Output link.", "Set it as an Overlay channel over your cameras.", "Stream settings: add each of your destinations (vMix can send to 3 at once)."] },
  { t: "Restream / Castr / StreamYard", s: ["Connect Facebook, YouTube, TikTok etc. inside that service.", "Send your encoder to that service's server URL and key.", "Add the Studio Output link in your encoder so graphics are in the picture."] },
  { t: "Hardware encoder / multistream device", s: ["Connect cameras and set your platforms in the device's own app.", "If it supports a web/HTML overlay, paste the Studio Output link.", "Otherwise run it through a computer with OBS and send that to the device."] },
];

export function OutputsSection({ orgId, ws, save, canOperate }: { orgId: string; ws: StudioWorkspace; save: (w: StudioWorkspace) => void; canOperate: boolean }) {
  const link = useOutputLink(orgId);
  const [f, setF] = useState<{ name: string; platform: OutputPlatform; watchUrl: string }>({ name: "", platform: "facebook", watchUrl: "" });
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    const t = async () => { try { setSeen((await getShowState({ data: { idToken: await tok(), orgId } })).show.outputSeenAt); } catch { /* ignore */ } };
    void t(); const i = setInterval(t, 10_000); return () => clearInterval(i);
  }, [orgId]);
  const ok = seen && Date.now() - seen < 60_000;
  const label = (p: string) => OUTPUT_PLATFORMS.find((x) => x.id === p)?.label ?? p;
  return (
    <>
      <Box title="Studio Output" action={<Badge variant="outline" className={cn(ok && "text-primary")}>{ok ? "● Connected to your encoder" : "Not open in an encoder"}</Badge>}>
        <p className="text-sm text-muted-foreground">You connect your own platforms. Add this link to your encoder as a browser source — the AI draws verses, lower thirds and segment titles on it. Video never passes through our servers.</p>
        {canOperate && (link.url ? (
          <div className="mt-3 flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{link.url}</code>
            <Button size="icon" variant="ghost" aria-label="Copy link" onClick={() => { void navigator.clipboard.writeText(link.url); toast.success("Copied"); }}><Copy className="size-4" /></Button></div>
        ) : <Button className="mt-3" variant="silver" onClick={() => void link.load()}>Get Studio Output link</Button>)}
        <p className="mt-2 text-xs text-muted-foreground">Keep this link private. While a service runs, billing continues only while this page is open in your encoder; if it closes for 3 minutes the service ends.</p>
      </Box>
      <Box title="Your destinations">
        {ws.outputs.length === 0 ? <p className="text-sm text-muted-foreground">List where you stream so your team and analytics know.</p> : (
          <ul className="divide-y divide-border">
            {ws.outputs.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1"><p className="font-medium">{o.name}</p><p className="text-xs text-muted-foreground">{label(o.platform)}{o.watchUrl && <> · <a className="underline" href={o.watchUrl} target="_blank" rel="noreferrer">watch link</a></>}</p></div>
                {canOperate && <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => save({ ...ws, outputs: ws.outputs.filter((x) => x.id !== o.id) })}><Trash2 className="size-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
        {canOperate && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_200px_1fr_auto]">
            <Input placeholder="Name (e.g. Church Facebook page)" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <select className="rounded-lg border border-border bg-background p-2 text-sm" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value as OutputPlatform })}>
              {OUTPUT_PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <Input placeholder="Watch link (optional)" value={f.watchUrl} maxLength={500} onChange={(e) => setF({ ...f, watchUrl: e.target.value })} />
            <Button disabled={!f.name.trim()} onClick={() => { save({ ...ws, outputs: [...ws.outputs, { id: rid(), name: f.name.trim(), platform: f.platform, watchUrl: f.watchUrl.trim(), notes: "" }] }); setF({ ...f, name: "", watchUrl: "" }); }}><Plus className="mr-1 size-4" />Add</Button>
          </div>
        )}
      </Box>
      <div className="grid gap-4 md:grid-cols-2">
        {GUIDES.map((g) => <Box key={g.t} title={g.t}><ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{g.s.map((s) => <li key={s}>{s}</li>)}</ol></Box>)}
      </div>
    </>
  );
}
