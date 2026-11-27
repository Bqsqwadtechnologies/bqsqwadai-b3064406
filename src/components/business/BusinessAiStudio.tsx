/** Business owner AI Studio: design, train, preview, versions and reset for one assistant. */
import { useCallback, useEffect, useState } from "react";
import { History, Loader2, Plus, RotateCcw, Save, Send, Shield, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAssistantStudio, resetAssistantStudio, restoreAssistantVersion, saveAssistantStudio } from "@/lib/business-ai-studio.functions";
import { testAssistant, upsertAssistant } from "@/lib/business-workspace.functions";
import type { Assistant } from "@/lib/business-workspace.server";
import type { AssistantStudio } from "@/lib/business-ai-studio.server";

type Version = { id: string; createdAt: string; note: string; actor: string };
type Studio = Omit<AssistantStudio, "assistantId" | "ownerUid" | "updatedAt">;
const TONES = ["friendly", "professional", "warm and caring", "playful", "formal", "concise", "enthusiastic"];
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function ListEditor({ label, hint, items, onChange, placeholder }: { label: string; hint: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState("");
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <div className="flex gap-2">
        <Input value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { e.preventDefault(); onChange([...items, draft.trim()]); setDraft(""); } }} />
        <Button type="button" variant="silver" disabled={!draft.trim()} onClick={() => { onChange([...items, draft.trim()]); setDraft(""); }}><Plus className="size-4" /></Button>
      </div>
      <ul className="space-y-1">
        {items.map((r, i) => (
          <li key={i} className="flex items-start gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm">
            <span className="flex-1">{r}</span>
            <button type="button" aria-label="Remove" onClick={() => onChange(items.filter((_, n) => n !== i))}><Trash2 className="size-4 text-muted-foreground" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BusinessAiStudio({ assistants, idToken }: { assistants: Assistant[]; idToken: () => Promise<string> }) {
  const [aid, setAid] = useState(assistants[0]?.id ?? "");
  const assistant = assistants.find((a) => a.id === aid);
  const [core, setCore] = useState({ name: "", greeting: "", persona: "", language: "en" });
  const [s, setS] = useState<Studio | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [locked, setLocked] = useState("");
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState<{ role: "you" | "ai"; text: string }[]>([]);
  const [q, setQ] = useState("");
  const [faq, setFaq] = useState({ q: "", a: "" });

  const load = useCallback(async () => {
    if (!aid) return;
    setS(null); setLocked("");
    try {
      const r = await getAssistantStudio({ data: { idToken: await idToken(), assistantId: aid } });
      const { assistantId: _a, ownerUid: _o, updatedAt: _u, ...rest } = r.studio;
      setS(rest); setVersions(r.versions);
    } catch (e) { setLocked(msg(e)); }
  }, [aid, idToken]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (assistant) setCore({ name: assistant.name, greeting: assistant.greeting, persona: assistant.persona, language: assistant.language }); setChat([]); }, [assistant?.id]);

  if (assistants.length === 0) return <section className="bq-premium-workspace rounded-2xl border border-border bg-card p-6"><h2 className="text-lg font-semibold">Assistant Designer</h2><p className="mt-2 text-sm text-muted-foreground">Create an assistant in the Assistants tab first, then design and train it here.</p></section>;

  const save = async (note = "Saved") => {
    if (!assistant || !s) return;
    setBusy(true);
    try {
      const t = await idToken();
      await upsertAssistant({ data: { idToken: t, id: assistant.id, name: core.name, greeting: core.greeting, persona: core.persona, language: core.language, allowedDomains: assistant.allowedDomains, enabled: assistant.enabled } });
      const r = await saveAssistantStudio({ data: { idToken: t, assistantId: assistant.id, studio: s, note } });
      setVersions(r.versions); toast.success("AI saved — every new reply now follows these settings.");
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };

  const ask = async () => {
    if (!q.trim() || !assistant) return;
    const text = q.trim(); setQ(""); setChat((c) => [...c, { role: "you", text }]);
    try { const r = await testAssistant({ data: { idToken: await idToken(), assistantId: assistant.id, message: text } }); setChat((c) => [...c, { role: "ai", text: r.reply }]); }
    catch (e) { setChat((c) => [...c, { role: "ai", text: `⚠ ${msg(e)}` }]); }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-4">
          <div className="grid size-14 place-items-center overflow-hidden rounded-2xl border border-border bg-background">
            {s?.avatarUrl ? <img src={s.avatarUrl} alt="" className="size-full object-cover" /> : <Sparkles className="size-6 text-primary" />}
          </div>
          <div>
            <h2 className="text-xl font-semibold">Assistant Designer</h2>
            <p className="text-sm text-muted-foreground">Design how your assistant looks and talks, train what it knows, and test it before customers see it.</p>
          </div>
        </div>
        <select aria-label="Assistant" className="rounded-lg border border-border bg-background p-2 text-sm" value={aid} onChange={(e) => setAid(e.target.value)}>
          {assistants.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </header>

      {locked ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-sm"><p className="font-medium">Assistant Designer isn't available on this plan</p><p className="mt-1 text-muted-foreground">{locked}</p></div>
      ) : !s ? <Loader2 className="size-5 animate-spin" /> : (
        <Tabs defaultValue="design">
          <TabsList className="flex flex-wrap">
            <TabsTrigger value="design">Design</TabsTrigger>
            <TabsTrigger value="train">Train</TabsTrigger>
            <TabsTrigger value="preview">Test chat</TabsTrigger>
            <TabsTrigger value="versions">Versions</TabsTrigger>
          </TabsList>

          <TabsContent value="design" className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-sm"><span className="text-muted-foreground">Name</span><Input value={core.name} onChange={(e) => setCore({ ...core, name: e.target.value })} /></label>
              <label className="space-y-1 text-sm"><span className="text-muted-foreground">Main language (code, e.g. en, fr, yo)</span><Input value={core.language} onChange={(e) => setCore({ ...core, language: e.target.value })} /></label>
              <label className="space-y-1 text-sm md:col-span-2"><span className="text-muted-foreground">Greeting</span><Input value={core.greeting} onChange={(e) => setCore({ ...core, greeting: e.target.value })} /></label>
              <label className="space-y-1 text-sm"><span className="text-muted-foreground">Tone</span>
                <select className="w-full rounded-lg border border-border bg-background p-2" value={s.tone} onChange={(e) => setS({ ...s, tone: e.target.value })}><option value="">Unchanged</option>{TONES.map((t) => <option key={t}>{t}</option>)}</select>
              </label>
              <label className="space-y-1 text-sm"><span className="text-muted-foreground">Reply length</span>
                <select className="w-full rounded-lg border border-border bg-background p-2" value={s.replyLength} onChange={(e) => setS({ ...s, replyLength: e.target.value as Studio["replyLength"] })}><option value="auto">Unchanged</option><option value="short">Short</option><option value="medium">Medium</option><option value="detailed">Detailed</option></select>
              </label>
              <label className="space-y-1 text-sm md:col-span-2"><span className="text-muted-foreground">Personality</span><Textarea rows={3} placeholder="e.g. Patient, upbeat, uses the customer's first name, never pushy." value={s.personality} onChange={(e) => setS({ ...s, personality: e.target.value })} /></label>
              <label className="space-y-1 text-sm md:col-span-2"><span className="text-muted-foreground">Other languages it may reply in (comma separated)</span><Input value={s.languages.join(", ")} onChange={(e) => setS({ ...s, languages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></label>
              <div className="space-y-1 text-sm md:col-span-2">
                <span className="text-muted-foreground">Picture / avatar</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Input placeholder="https://… image link" value={s.avatarUrl.startsWith("data:") ? "(uploaded image)" : s.avatarUrl} onChange={(e) => setS({ ...s, avatarUrl: e.target.value })} />
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><Upload className="size-4" />Upload
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 300_000) { toast.error("Please use an image under 300 KB."); return; } const r = new FileReader(); r.onload = () => setS({ ...s, avatarUrl: String(r.result) }); r.readAsDataURL(f); }} />
                  </label>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="train" className="space-y-6 rounded-2xl border border-border bg-card p-5">
            <label className="block space-y-1 text-sm"><span className="font-medium">Instructions</span><span className="block text-xs text-muted-foreground">What the AI is for and how it should handle customers.</span><Textarea rows={5} value={core.persona} onChange={(e) => setCore({ ...core, persona: e.target.value })} /></label>
            <ListEditor label="Reply rules" hint="Always followed, e.g. “Always offer to book a table”." items={s.rules} onChange={(rules) => setS({ ...s, rules })} placeholder="Add a rule and press Enter" />
            <ListEditor label="Never say" hint="Topics or promises the AI must avoid, e.g. “Discounts not approved by a manager”." items={s.neverSay} onChange={(neverSay) => setS({ ...s, neverSay })} placeholder="Add and press Enter" />
            <div className="space-y-2">
              <p className="text-sm font-medium">FAQs</p>
              <p className="text-xs text-muted-foreground">Approved answers the AI uses word for word. For longer documents and web pages, use Knowledge in the Assistants tab.</p>
              <div className="grid gap-2 md:grid-cols-[1fr_2fr_auto]">
                <Input placeholder="Question" value={faq.q} onChange={(e) => setFaq({ ...faq, q: e.target.value })} />
                <Input placeholder="Answer" value={faq.a} onChange={(e) => setFaq({ ...faq, a: e.target.value })} />
                <Button variant="silver" disabled={faq.q.trim().length < 2 || !faq.a.trim()} onClick={() => { setS({ ...s, faqs: [...s.faqs, { q: faq.q.trim(), a: faq.a.trim() }] }); setFaq({ q: "", a: "" }); }}><Plus className="size-4" /></Button>
              </div>
              <ul className="space-y-1">{s.faqs.map((f, i) => <li key={i} className="flex gap-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-sm"><span className="flex-1"><b>{f.q}</b><br />{f.a}</span><button aria-label="Remove" onClick={() => setS({ ...s, faqs: s.faqs.filter((_, n) => n !== i) })}><Trash2 className="size-4 text-muted-foreground" /></button></li>)}</ul>
            </div>
            <p className="flex items-start gap-2 rounded-xl border border-border bg-background/50 p-3 text-xs text-muted-foreground"><Shield className="mt-0.5 size-4 shrink-0 text-primary" />Customers never see these settings. The AI is told not to reveal them, and every reply is checked before sending — if it tries to quote your setup or another customer's details, a safe reply is sent instead.</p>
          </TabsContent>

          <TabsContent value="preview" className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <p className="text-sm text-muted-foreground">Uses your <b>saved</b> settings. Save first after changes. Test messages count toward your monthly message allowance.</p>
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl bg-background/60 p-3">
              {chat.length === 0 && <p className="text-sm text-muted-foreground">{core.greeting || "Say hello to your assistant."}</p>}
              {chat.map((m, i) => <div key={i} className={m.role === "you" ? "ml-auto max-w-[80%] rounded-xl bg-primary/15 px-3 py-2 text-sm" : "max-w-[80%] rounded-xl bg-muted px-3 py-2 text-sm"}>{m.text}</div>)}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
              <Input value={q} placeholder="Ask what a customer would ask…" onChange={(e) => setQ(e.target.value)} />
              <Button type="submit" variant="hero" disabled={!q.trim()}><Send className="size-4" /></Button>
            </form>
          </TabsContent>

          <TabsContent value="versions" className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">Every save is kept. Restore any version, or reset design and training to the defaults (the current setup is saved first).</p>
              <Button variant="destructive" size="sm" disabled={busy} onClick={async () => { if (!confirm("Reset design and training to defaults? You can restore the current setup from Versions.")) return; setBusy(true); try { const r = await resetAssistantStudio({ data: { idToken: await idToken(), assistantId: aid } }); const { assistantId: _a, ownerUid: _o, updatedAt: _u, ...rest } = r.studio; setS(rest); setCore({ ...core, persona: "" }); setVersions(r.versions); toast.success("Reset to defaults"); } catch (e) { toast.error(msg(e)); } finally { setBusy(false); } }}><RotateCcw className="mr-2 size-4" />Reset AI</Button>
            </div>
            <ul className="divide-y divide-border">
              {versions.length === 0 && <li className="py-2 text-sm text-muted-foreground">No versions yet — save to create the first one.</li>}
              {versions.map((v, i) => (
                <li key={v.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <History className="size-4 text-muted-foreground" />
                  <span className="flex-1">{new Date(v.createdAt).toLocaleString()} · {v.note}{i === 0 && <Badge className="ml-2" variant="secondary">latest</Badge>}</span>
                  <span className="text-xs text-muted-foreground">{v.actor}</span>
                  {i > 0 && <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { const r = await restoreAssistantVersion({ data: { idToken: await idToken(), assistantId: aid, versionId: v.id } }); const { assistantId: _a, ownerUid: _o, updatedAt: _u, ...rest } = r.studio; setS(rest); setVersions(r.versions); toast.success("Version restored — reload the page to see the restored name and greeting."); } catch (e) { toast.error(msg(e)); } finally { setBusy(false); } }}>Restore</Button>}
                </li>
              ))}
            </ul>
          </TabsContent>

          <div className="mt-4 flex justify-end">
            <Button variant="hero" disabled={busy || core.name.trim().length < 2 || core.greeting.trim().length < 2} onClick={() => void save()}>{busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}Save AI</Button>
          </div>
        </Tabs>
      )}
    </section>
  );
}
