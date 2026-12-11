/**
 * BQ-Codron Workspace — professional cloud coding workspace with an AI
 * engineering agent, file editor, terminal and live previews.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { toast } from "sonner";
import {
  Code2, FolderTree, FileCode2, Terminal, Globe, Bot, Plus, Play, Square, Trash2, RefreshCw,
  Save, Loader2, Send, Coins, ChevronLeft, ExternalLink, Folder, Server,
} from "lucide-react";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { getFirebaseAuth } from "@/lib/firebase";
import { codronGetPricing, codronListWorkspaces, codronCreateWorkspace, codronWorkspaceAction } from "@/lib/codron.functions";

export const Route = createFileRoute("/codron")({
  head: () => ({ meta: [{ title: "BQ-Codron Workspace — BQ Sqwad AI" }, { name: "description", content: "Cloud coding workspace with the BQ-Codron engineering agent." }] }),
  component: () => (
    <RequireAuth>
      <CodronPage />
    </RequireAuth>
  ),
});

async function idToken(): Promise<string> {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in to use BQ-Codron.");
  return u.getIdToken();
}

type Pricing = Awaited<ReturnType<typeof codronGetPricing>>;
type Workspace = Awaited<ReturnType<typeof codronListWorkspaces>>[number];
type Entry = { path: string; dir: boolean };

const fmt = (n: number) => (n >= 1 ? n.toFixed(n % 1 ? 1 : 0) : n >= 0.01 ? n.toFixed(2) : n.toPrecision(2));

function CodronPage() {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Workspace | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [p, list] = await Promise.all([codronGetPricing(), codronListWorkspaces({ data: { idToken: await idToken() } })]);
      setPricing(p);
      setWorkspaces(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load workspaces.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  if (active) return <WorkspaceView ws={active} pricing={pricing} onBack={() => { setActive(null); void refresh(); }} />;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Code2 className="h-4 w-4" /> BQ Sqwad AI</div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">BQ-Codron Workspace</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Build apps, games, 3D models and trained models with an AI engineer that writes code, runs it, tests it and gives you a live preview.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setPricingOpen(true)}><Coins className="mr-2 h-4 w-4" />Prices</Button>
            <Button onClick={() => setCreateOpen(true)} disabled={!pricing?.available}><Plus className="mr-2 h-4 w-4" />New workspace</Button>
          </div>
        </div>

        {pricing && !pricing.available && (
          <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            Cloud workspaces are being set up and will be available shortly.
          </div>
        )}

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {loading && <div className="col-span-full flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading workspaces…</div>}
          {!loading && workspaces.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-border p-10 text-center">
              <Server className="mx-auto h-10 w-10 text-muted-foreground" />
              <h2 className="mt-3 text-lg font-semibold">No workspaces yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">Start from a template: web app, API, Python, 2D/3D game, Godot, Blender 3D or model training.</p>
              <Button className="mt-4" onClick={() => setCreateOpen(true)} disabled={!pricing?.available}><Plus className="mr-2 h-4 w-4" />Create your first workspace</Button>
            </div>
          )}
          {workspaces.map((ws) => (
            <button key={ws.id} onClick={() => setActive(ws)}
              className="group rounded-2xl border border-border bg-card p-5 text-left transition hover:border-primary/60 hover:shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold"><Folder className="h-4 w-4 text-primary" />{ws.name}</div>
                <Badge variant={ws.status === "ready" ? "default" : "secondary"}>{ws.status === "ready" ? "Active" : ws.status === "stopped" ? "Stopped" : "Error"}</Badge>
              </div>
              <div className="mt-3 text-xs text-muted-foreground">
                {pricing?.templates.find((t) => t.id === ws.template)?.label ?? ws.template} · {ws.size} · {fmt(ws.creditsSpent)} credits used
              </div>
              <div className="mt-1 text-xs text-muted-foreground">Last active {new Date(ws.lastActiveAt).toLocaleString()}</div>
            </button>
          ))}
        </div>
      </div>

      <CreateDialog open={createOpen} onOpenChange={setCreateOpen} pricing={pricing}
        onCreated={(ws) => { setCreateOpen(false); setActive(ws); }} />
      <PricingDialog open={pricingOpen} onOpenChange={setPricingOpen} pricing={pricing} />
    </div>
  );
}

function PricingDialog({ open, onOpenChange, pricing }: { open: boolean; onOpenChange: (o: boolean) => void; pricing: Pricing | null }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>BQ-Codron prices</DialogTitle>
          <DialogDescription>Charged from your shared credit balance. Workspaces stop automatically after 10 idle minutes.</DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-border text-sm">
          {pricing?.items.filter((i) => i.enabled).map((i) => (
            <div key={i.key} className="flex items-start justify-between gap-4 py-2">
              <div><div className="font-medium">{i.label}</div><div className="text-xs text-muted-foreground">{i.note}</div></div>
              <div className="whitespace-nowrap text-right font-semibold">{i.key.startsWith("agent_") ? `${fmt(i.credits * 1000)} / 1K tokens` : `${fmt(i.credits)} ${i.unit}`}</div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({ open, onOpenChange, pricing, onCreated }: {
  open: boolean; onOpenChange: (o: boolean) => void; pricing: Pricing | null; onCreated: (ws: Workspace) => void;
}) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("react-vite");
  const [busy, setBusy] = useState(false);
  const t = pricing?.templates.find((x) => x.id === template);
  const minute = pricing?.items.find((i) => i.key === (t?.size === "performance" ? "sandbox_performance_minute" : "sandbox_standard_minute"));
  const setup = pricing?.items.find((i) => i.key === "workspace_create");

  const create = async () => {
    setBusy(true);
    try {
      const res = await codronCreateWorkspace({ data: { idToken: await idToken(), name: name || t?.label || "Workspace", template } });
      toast.success("Workspace ready. Template setup continues in the background.");
      onCreated(res.workspace as Workspace);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create workspace.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New workspace</DialogTitle>
          <DialogDescription>A private cloud machine for your project.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium" htmlFor="ws-name">Name</label>
            <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="My game" maxLength={80} className="mt-1" />
          </div>
          <div>
            <label className="text-sm font-medium">Template</label>
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {pricing?.templates.map((x) => <SelectItem key={x.id} value={x.id}>{x.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {t && <p className="mt-1 text-xs text-muted-foreground">{t.description}</p>}
          </div>
          {minute && setup && (
            <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              Setup {fmt(setup.credits)} credits, then {fmt(minute.credits)} credits per minute while running ({minute.label}). Agent work is billed by tokens.
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={create} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WorkspaceView({ ws, pricing, onBack }: { ws: Workspace; pricing: Pricing | null; onBack: () => void }) {
  const [tab, setTab] = useState("agent");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [treeBusy, setTreeBusy] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [cmd, setCmd] = useState("");
  const [termLog, setTermLog] = useState<string>("");
  const [termBusy, setTermBusy] = useState(false);
  const [port, setPort] = useState("5173");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const termRef = useRef<HTMLPreElement>(null);

  const act = useCallback(async (payload: Record<string, unknown>) =>
    codronWorkspaceAction({ data: { idToken: await idToken(), workspaceId: ws.id, ...payload } as never }) as Promise<Record<string, unknown>>, [ws.id]);

  const loadTree = useCallback(async () => {
    setTreeBusy(true);
    try { setEntries(((await act({ action: "tree" })).entries as Entry[]) ?? []); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not load files."); }
    finally { setTreeBusy(false); }
  }, [act]);
  useEffect(() => { void loadTree(); }, [loadTree]);

  const openFile = async (path: string) => {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setFileBusy(true);
    try {
      const r = await act({ action: "read", path });
      setOpenPath(path); setContent(String(r.content ?? "")); setDirty(false); setTab("code");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not open file."); }
    finally { setFileBusy(false); }
  };
  const saveFile = async () => {
    if (!openPath) return;
    setFileBusy(true);
    try { await act({ action: "write", path: openPath, content }); setDirty(false); toast.success("Saved"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save."); }
    finally { setFileBusy(false); }
  };
  const newFile = async () => {
    const path = window.prompt("New file path (relative to the workspace)", "src/new-file.ts");
    if (!path) return;
    try { await act({ action: "write", path, content: "" }); await loadTree(); await openFile(path); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not create file."); }
  };

  const runCommand = async (background = false) => {
    const c = cmd.trim(); if (!c) return;
    setTermBusy(true); setTermLog((l) => `${l}$ ${c}\n`); setCmd("");
    try {
      if (background) {
        const r = await act({ action: "background", command: c });
        setTermLog((l) => `${l}Started in background. Logs: ${String(r.log)}\n`);
      } else {
        const r = await act({ action: "run", command: c });
        setTermLog((l) => `${l}${String(r.output ?? "")}${String(r.output ?? "").endsWith("\n") ? "" : "\n"}[exit ${String(r.exitCode)}]\n`);
      }
    } catch (e) { setTermLog((l) => `${l}${e instanceof Error ? e.message : "Command failed."}\n`); }
    finally { setTermBusy(false); setTimeout(() => termRef.current?.scrollTo(0, 1e9), 50); }
  };
  const setupLog = async () => {
    setTermBusy(true);
    try { const r = await act({ action: "setup_log" }); setTermLog((l) => `${l}--- template setup log ---\n${String(r.output ?? "")}\n`); setTab("terminal"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not read log."); }
    finally { setTermBusy(false); }
  };

  const openPreview = async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) { toast.error("Enter a port between 1024 and 65535."); return; }
    setPreviewBusy(true);
    try { setPreview(String((await act({ action: "preview", port: n })).url)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not create preview."); }
    finally { setPreviewBusy(false); }
  };
  const stop = async () => {
    try { await act({ action: "stop" }); toast.success("Workspace stopped. Opening it again restarts it."); onBack(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not stop."); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${ws.name}" and all its files? This cannot be undone.`)) return;
    try { await act({ action: "delete" }); toast.success("Workspace deleted."); onBack(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete."); }
  };

  const minute = pricing?.items.find((i) => i.key === (ws.size === "performance" ? "sandbox_performance_minute" : ws.size === "gpu" ? "sandbox_gpu_minute" : "sandbox_standard_minute"));

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" />Workspaces</Button>
        <div className="flex min-w-0 items-center gap-2 font-semibold"><Code2 className="h-4 w-4 text-primary" /><span className="truncate">{ws.name}</span></div>
        {minute && <Badge variant="secondary" className="hidden sm:inline-flex">{fmt(minute.credits)} credits/min while running</Badge>}
        <div className="ml-auto flex gap-1">
          <Button variant="outline" size="sm" onClick={stop}><Square className="mr-1 h-3.5 w-3.5" />Stop</Button>
          <Button variant="outline" size="sm" onClick={remove} aria-label="Delete workspace"><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-border md:flex">
          <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="flex items-center gap-1"><FolderTree className="h-3.5 w-3.5" />Files</span>
            <span className="flex gap-1">
              <button onClick={newFile} aria-label="New file" className="rounded p-1 hover:bg-muted"><Plus className="h-3.5 w-3.5" /></button>
              <button onClick={() => void loadTree()} aria-label="Refresh files" className="rounded p-1 hover:bg-muted"><RefreshCw className={`h-3.5 w-3.5 ${treeBusy ? "animate-spin" : ""}`} /></button>
            </span>
          </div>
          <FileTree entries={entries} active={openPath} onOpen={openFile} />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-3 mt-2 w-fit">
              <TabsTrigger value="agent"><Bot className="mr-1 h-3.5 w-3.5" />Agent</TabsTrigger>
              <TabsTrigger value="code"><FileCode2 className="mr-1 h-3.5 w-3.5" />Code</TabsTrigger>
              <TabsTrigger value="terminal"><Terminal className="mr-1 h-3.5 w-3.5" />Terminal</TabsTrigger>
              <TabsTrigger value="preview"><Globe className="mr-1 h-3.5 w-3.5" />Preview</TabsTrigger>
              <TabsTrigger value="files" className="md:hidden"><FolderTree className="mr-1 h-3.5 w-3.5" />Files</TabsTrigger>
            </TabsList>

            <TabsContent value="agent" className="min-h-0 flex-1 data-[state=inactive]:hidden" forceMount>
              <AgentPanel workspaceId={ws.id} onFilesChanged={() => void loadTree()} pricing={pricing} />
            </TabsContent>

            <TabsContent value="code" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              {openPath ? (
                <>
                  <div className="flex items-center gap-2 py-2 text-sm">
                    <FileCode2 className="h-4 w-4 text-muted-foreground" /><span className="truncate font-mono">{openPath}</span>
                    {dirty && <Badge variant="secondary">Unsaved</Badge>}
                    <Button size="sm" className="ml-auto" onClick={saveFile} disabled={fileBusy || !dirty}>
                      {fileBusy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1 h-3.5 w-3.5" />}Save
                    </Button>
                  </div>
                  <textarea value={content} spellCheck={false}
                    onChange={(e) => { setContent(e.target.value); setDirty(true); }}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); void saveFile(); }
                      if (e.key === "Tab") {
                        e.preventDefault();
                        const el = e.currentTarget; const s = el.selectionStart;
                        const v = `${content.slice(0, s)}  ${content.slice(el.selectionEnd)}`;
                        setContent(v); setDirty(true); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2; });
                      }
                    }}
                    className="min-h-0 flex-1 resize-none rounded-lg border border-border bg-muted/40 p-3 font-mono text-[13px] leading-5 outline-none focus:border-primary" />
                </>
              ) : (
                <div className="m-auto text-center text-sm text-muted-foreground">
                  <FileCode2 className="mx-auto mb-2 h-8 w-8" />Pick a file from the file list, or ask the agent to build something.
                </div>
              )}
            </TabsContent>

            <TabsContent value="terminal" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <div className="flex gap-2 py-2">
                <Button size="sm" variant="outline" onClick={setupLog} disabled={termBusy}>Setup log</Button>
                <Button size="sm" variant="outline" onClick={() => setTermLog("")}>Clear</Button>
              </div>
              <pre ref={termRef} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg bg-black p-3 font-mono text-[12px] leading-5 text-green-300">
                {termLog || "Run commands in your workspace. Use \"Run in background\" for dev servers.\n"}
              </pre>
              <div className="mt-2 flex gap-2">
                <Input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="npm run build" className="font-mono"
                  onKeyDown={(e) => { if (e.key === "Enter") void runCommand(false); }} disabled={termBusy} />
                <Button onClick={() => void runCommand(false)} disabled={termBusy || !cmd.trim()}>
                  {termBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}<span className="ml-1 hidden sm:inline">Run</span>
                </Button>
                <Button variant="outline" onClick={() => void runCommand(true)} disabled={termBusy || !cmd.trim()} title="Run in background">
                  <Server className="h-4 w-4" /><span className="ml-1 hidden sm:inline">Background</span>
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="preview" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <div className="flex flex-wrap items-center gap-2 py-2">
                <span className="text-sm text-muted-foreground">Port</span>
                <Input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} className="w-24" inputMode="numeric" />
                <Button size="sm" onClick={openPreview} disabled={previewBusy}>
                  {previewBusy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Globe className="mr-1 h-3.5 w-3.5" />}Open preview
                </Button>
                {preview && <a href={preview} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline">New tab <ExternalLink className="h-3.5 w-3.5" /></a>}
              </div>
              {preview ? (
                <iframe src={preview} title="Live preview" className="min-h-0 flex-1 rounded-lg border border-border bg-white" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups" />
              ) : (
                <div className="m-auto max-w-sm text-center text-sm text-muted-foreground">
                  Start your app or game (for example <code>npm run dev -- --host 0.0.0.0</code> in the background), then open a preview for its port.
                </div>
              )}
            </TabsContent>

            <TabsContent value="files" className="min-h-0 flex-1 overflow-auto md:hidden">
              <div className="flex gap-2 px-3 py-2">
                <Button size="sm" variant="outline" onClick={newFile}><Plus className="mr-1 h-3.5 w-3.5" />New file</Button>
                <Button size="sm" variant="outline" onClick={() => void loadTree()}><RefreshCw className="mr-1 h-3.5 w-3.5" />Refresh</Button>
              </div>
              <FileTree entries={entries} active={openPath} onOpen={openFile} />
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}

function FileTree({ entries, active, onOpen }: { entries: Entry[]; active: string | null; onOpen: (p: string) => void }) {
  if (!entries.length) return <div className="px-3 py-2 text-xs text-muted-foreground">No files yet.</div>;
  return (
    <div className="min-h-0 flex-1 overflow-auto pb-4">
      {entries.map((e) => {
        const depth = e.path.split("/").length - 1;
        const name = e.path.split("/").pop();
        return e.dir ? (
          <div key={e.path} className="flex items-center gap-1 px-3 py-0.5 text-xs text-muted-foreground" style={{ paddingLeft: 12 + depth * 12 }}>
            <Folder className="h-3.5 w-3.5" />{name}
          </div>
        ) : (
          <button key={e.path} onClick={() => onOpen(e.path)}
            className={`flex w-full items-center gap-1 px-3 py-0.5 text-left font-mono text-xs hover:bg-muted ${active === e.path ? "bg-muted text-primary" : ""}`}
            style={{ paddingLeft: 12 + depth * 12 }}>
            <FileCode2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

const STARTERS = [
  "Build a playable 2D platformer with Phaser and give me a preview link.",
  "Create a low-poly sci-fi crate in Blender and export it as GLB.",
  "Train a small classifier on a sample dataset and report the accuracy.",
  "Review this project, run the tests and fix anything that fails.",
];

function AgentPanel({ workspaceId, onFilesChanged, pricing }: { workspaceId: string; onFilesChanged: () => void; pricing: Pricing | null }) {
  const [input, setInput] = useState("");
  const storageKey = `codron-chat-${workspaceId}`;
  const transport = useMemo(() => new DefaultChatTransport({
    api: "/api/codron/agent",
    headers: async (): Promise<Record<string, string>> => ({ Authorization: `Bearer ${await idToken()}` }),
    body: () => ({ workspaceId, requestId: crypto.randomUUID() }),
  }), [workspaceId]);
  const { messages, sendMessage, status, stop, setMessages, error } = useChat({ transport, onFinish: () => onFilesChanged() });

  useEffect(() => {
    try { const saved = localStorage.getItem(storageKey); if (saved) setMessages(JSON.parse(saved)); } catch { /* ignore */ }
  }, [storageKey, setMessages]);
  useEffect(() => {
    if (status === "ready") { try { localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40))); } catch { /* quota */ } }
  }, [messages, status, storageKey]);

  const busy = status === "submitted" || status === "streaming";
  const send = (text: string) => { const t = text.trim(); if (!t || busy) return; setInput(""); void sendMessage({ text: t }); };
  const outRate = pricing?.items.find((i) => i.key === "agent_output_token");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? (
            <ConversationEmptyState title="What should BQ-Codron build?" description="It plans, writes code, runs commands, tests and previews — inside this workspace.">
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-xl border border-border p-3 text-left text-sm hover:border-primary/60">{s}</button>
                ))}
              </div>
            </ConversationEmptyState>
          ) : messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.parts.map((part, i) => {
                  if (part.type === "text") return m.role === "user" ? <span key={i}>{part.text}</span> : <MessageResponse key={i}>{part.text}</MessageResponse>;
                  if (part.type.startsWith("tool-")) {
                    const p = part as { type: string; state?: string; input?: Record<string, unknown> };
                    const name = p.type.slice(5).replace(/_/g, " ");
                    const detail = String(p.input?.path ?? p.input?.command ?? p.input?.query ?? p.input?.url ?? p.input?.port ?? "");
                    return (
                      <div key={i} className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-xs text-muted-foreground">
                        {p.state === "output-available" ? <span className="text-green-500">✓</span> : p.state === "output-error" ? <span className="text-red-500">✕</span> : <Loader2 className="h-3 w-3 animate-spin" />}
                        <span className="font-semibold">{name}</span><span className="truncate">{detail.slice(0, 120)}</span>
                      </div>
                    );
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />BQ-Codron is starting…</div>}
          {error && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">{error.message.includes("INSUFFICIENT") ? <>You're out of credits. <Link to="/credits" className="underline">Top up</Link> to continue.</> : "BQ-Codron could not respond. Please try again."}</div>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl px-3 pb-3">
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2">
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} placeholder="Describe what to build, fix or test…"
            className="min-h-[44px] flex-1 resize-none border-0 bg-transparent focus-visible:ring-0"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
          {busy ? (
            <Button size="icon" variant="outline" onClick={() => void stop()} aria-label="Stop agent"><Square className="h-4 w-4" /></Button>
          ) : (
            <Button size="icon" onClick={() => send(input)} disabled={!input.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
          )}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
          <span>Agent work is billed per token{outRate ? ` (output ${fmt(outRate.credits * 1000)} credits / 1K)` : ""}.</span>
          {messages.length > 0 && !busy && <button className="underline" onClick={() => { setMessages([]); localStorage.removeItem(storageKey); }}>New chat</button>}
        </div>
      </div>
    </div>
  );
}
