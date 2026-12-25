/**
 * BQ-Codron Workspace — professional cloud coding workspace with an AI
 * engineering agent, file editor, terminal and live previews.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { takeHandoff, type CodronHandoff } from "@/lib/codron-handoff";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { toast } from "sonner";
import {
  Code2,
  FolderTree,
  FileCode2,
  Terminal,
  Globe,
  Bot,
  Plus,
  Play,
  Square,
  Trash2,
  RefreshCw,
  Save,
  Loader2,
  Send,
  Coins,
  ChevronLeft,
  ExternalLink,
  Folder,
  Server,
  Download,
  GitBranch,
  Rocket,
  KeyRound,
  CheckCircle2,
  Circle,
  Zap,
  PauseCircle,
  PlayCircle,
  Gamepad2,
  FileDiff,
} from "lucide-react";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  codronGetPricing,
  codronListWorkspaces,
  codronCreateWorkspace,
  codronWorkspaceAction,
  codronSession,
  codronAccounts,
} from "@/lib/codron.functions";
import { CODRON_ACCOUNT_SERVICES, findAccountService } from "@/lib/codron-accounts";
import { CodeEditor } from "@/components/codron/CodeEditor";
import { PublishPanel } from "@/components/codron/PublishPanel";
import type { UIMessage } from "ai";
import { CODRON_BILLING_BLOCK_MINUTES } from "@/lib/codron-pricing";

export const Route = createFileRoute("/codron")({
  head: () => ({
    meta: [
      { title: "BQ-Codron Workspace — BQ Sqwad AI" },
      {
        name: "description",
        content: "Cloud coding workspace with the BQ-Codron engineering agent.",
      },
    ],
  }),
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

const fmt = (n: number) =>
  n >= 1 ? n.toFixed(n % 1 ? 1 : 0) : n >= 0.01 ? n.toFixed(2) : n.toPrecision(2);

function CodronPage() {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Workspace | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  // Request handed over from Main Chat after the user chose "Open workspace".
  const [handoff, setHandoff] = useState<CodronHandoff | null>(null);
  const [initialPrompt, setInitialPrompt] = useState<string | null>(null);
  useEffect(() => {
    const h = takeHandoff();
    if (h) setHandoff(h);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [p, list] = await Promise.all([
        codronGetPricing(),
        codronListWorkspaces({ data: { idToken: await idToken() } }),
      ]);
      setPricing(p);
      setWorkspaces(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load workspaces.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  // Ask the user to confirm the new workspace (with its price) for the handed-over request.
  useEffect(() => {
    if (handoff && !loading && pricing?.available) setCreateOpen(true);
  }, [handoff, loading, pricing?.available]);
  const openWorkspace = (ws: Workspace) => {
    if (handoff) {
      setInitialPrompt(handoff.prompt);
      setHandoff(null);
    }
    setActive(ws);
  };

  if (active)
    return (
      <WorkspaceView
        ws={active}
        pricing={pricing}
        initialPrompt={initialPrompt}
        onInitialPromptSent={() => setInitialPrompt(null)}
        onBack={() => {
          setActive(null);
          void refresh();
        }}
      />
    );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Code2 className="h-4 w-4" /> BQ Sqwad AI
            </div>
            <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
              BQ-Codron Workspace
            </h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Build apps, games, 3D models and trained models with an AI engineer that writes code,
              runs it, tests it and gives you a live preview.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setPricingOpen(true)}>
              <Coins className="mr-2 h-4 w-4" />
              Prices
            </Button>
            <Button onClick={() => setCreateOpen(true)} disabled={!pricing?.available}>
              <Plus className="mr-2 h-4 w-4" />
              New workspace
            </Button>
          </div>
        </div>

        {handoff && (
          <div className="mt-6 flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-medium">Your request from chat is ready to start</div>
              <div className="mt-1 line-clamp-2 text-muted-foreground">“{handoff.prompt}”</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Create a new workspace for it, or open one of your workspaces below and BQ-Codron
                will start there.
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="ghost" size="sm" onClick={() => setHandoff(null)}>
                Discard
              </Button>
              <Button size="sm" onClick={() => setCreateOpen(true)} disabled={!pricing?.available}>
                New workspace
              </Button>
            </div>
          </div>
        )}

        {pricing && !pricing.available && (
          <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            Cloud workspaces are being set up and will be available shortly.
          </div>
        )}

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {loading && (
            <div className="col-span-full flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading workspaces…
            </div>
          )}
          {!loading && workspaces.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-border p-10 text-center">
              <Server className="mx-auto h-10 w-10 text-muted-foreground" />
              <h2 className="mt-3 text-lg font-semibold">No workspaces yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Start from a template: web app, API, Python, 2D/3D game, Godot, Blender 3D or model
                training.
              </p>
              <Button
                className="mt-4"
                onClick={() => setCreateOpen(true)}
                disabled={!pricing?.available}
              >
                <Plus className="mr-2 h-4 w-4" />
                Create your first workspace
              </Button>
            </div>
          )}
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              onClick={() => openWorkspace(ws)}
              className="group rounded-2xl border border-border bg-card p-5 text-left transition hover:border-primary/60 hover:shadow-lg"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Folder className="h-4 w-4 text-primary" />
                  {ws.name}
                </div>
                <Badge variant={ws.status === "ready" ? "default" : "secondary"}>
                  {ws.status === "ready" ? "Active" : ws.status === "stopped" ? "Stopped" : "Error"}
                </Badge>
              </div>
              <div className="mt-3 text-xs text-muted-foreground">
                {pricing?.templates.find((t) => t.id === ws.template)?.label ?? ws.template} ·{" "}
                {ws.size} · {fmt(ws.creditsSpent)} credits used
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Last active {new Date(ws.lastActiveAt).toLocaleString()}
              </div>
            </button>
          ))}
        </div>
      </div>

      <CreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        pricing={pricing}
        initialName={handoff?.name}
        initialTemplate={handoff?.template}
        onCreated={(ws) => {
          setCreateOpen(false);
          openWorkspace(ws);
        }}
      />
      <PricingDialog open={pricingOpen} onOpenChange={setPricingOpen} pricing={pricing} />
    </div>
  );
}

function PricingDialog({
  open,
  onOpenChange,
  pricing,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pricing: Pricing | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>BQ-Codron prices</DialogTitle>
          <DialogDescription>
            Exact prices, charged from your credit balance. Running time is paid in{" "}
            {CODRON_BILLING_BLOCK_MINUTES}-minute blocks before it is used; agent steps are charged
            for the tokens they actually used. Workspaces stop automatically after 10 idle minutes.
          </DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-border text-sm">
          {pricing?.items
            .filter((i) => i.enabled)
            .map((i) => (
              <div key={i.key} className="flex items-start justify-between gap-4 py-2">
                <div>
                  <div className="font-medium">{i.label}</div>
                  <div className="text-xs text-muted-foreground">{i.note}</div>
                </div>
                <div className="whitespace-nowrap text-right font-semibold">
                  {i.key.startsWith("agent_")
                    ? `${fmt(i.credits * 1_000_000)} credits / 1M tokens`
                    : i.unit === "per minute"
                      ? `${fmt(i.credits)} credits / min (${fmt(i.credits * CODRON_BILLING_BLOCK_MINUTES)} per ${CODRON_BILLING_BLOCK_MINUTES}-min block)`
                      : `${fmt(i.credits)} credits ${i.unit}`}
                </div>
              </div>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({
  open,
  onOpenChange,
  pricing,
  onCreated,
  initialName,
  initialTemplate,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pricing: Pricing | null;
  onCreated: (ws: Workspace) => void;
  initialName?: string;
  initialTemplate?: string;
}) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("react-vite");
  useEffect(() => {
    if (!open) return;
    if (initialName) setName(initialName);
    if (initialTemplate && pricing?.templates.some((x) => x.id === initialTemplate))
      setTemplate(initialTemplate);
  }, [open, initialName, initialTemplate, pricing]);
  const [busy, setBusy] = useState(false);
  const t = pricing?.templates.find((x) => x.id === template);
  const minute = pricing?.items.find(
    (i) =>
      i.key ===
      (t?.size === "performance" ? "sandbox_performance_minute" : "sandbox_standard_minute"),
  );
  const setup = pricing?.items.find((i) => i.key === "workspace_create");

  const create = async () => {
    setBusy(true);
    try {
      const res = await codronCreateWorkspace({
        data: { idToken: await idToken(), name: name || t?.label || "Workspace", template },
      });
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
            <label className="text-sm font-medium" htmlFor="ws-name">
              Name
            </label>
            <Input
              id="ws-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My game"
              maxLength={80}
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-sm font-medium">Template</label>
            <Select value={template} onValueChange={setTemplate}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pricing?.templates.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {t && <p className="mt-1 text-xs text-muted-foreground">{t.description}</p>}
          </div>
          {minute && setup && (
            <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              Setup {fmt(setup.credits)} credits, then {fmt(minute.credits)} credits per minute
              while running ({minute.label}), paid in {CODRON_BILLING_BLOCK_MINUTES}-minute blocks
              of {fmt(minute.credits * CODRON_BILLING_BLOCK_MINUTES)} credits. Agent work is billed
              by the tokens actually used.
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={create} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Plus className="mr-2 h-4 w-4" />
            )}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WorkspaceView({
  ws,
  pricing,
  onBack,
  initialPrompt,
  onInitialPromptSent,
}: {
  ws: Workspace;
  pricing: Pricing | null;
  onBack: () => void;
  initialPrompt?: string | null;
  onInitialPromptSent?: () => void;
}) {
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
  const [termCwd, setTermCwd] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const [zipBusy, setZipBusy] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [changes, setChanges] = useState<{ status: string; diff: string; git: boolean } | null>(
    null,
  );
  const [changesBusy, setChangesBusy] = useState(false);

  const act = useCallback(
    async (payload: Record<string, unknown>) =>
      codronWorkspaceAction({
        data: { idToken: await idToken(), workspaceId: ws.id, ...payload } as never,
      }) as Promise<Record<string, unknown>>,
    [ws.id],
  );

  const loadTree = useCallback(async () => {
    setTreeBusy(true);
    try {
      setEntries(((await act({ action: "tree" })).entries as Entry[]) ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load files.");
    } finally {
      setTreeBusy(false);
    }
  }, [act]);
  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  const openFile = async (path: string) => {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setFileBusy(true);
    try {
      const r = await act({ action: "read", path });
      setOpenPath(path);
      setContent(String(r.content ?? ""));
      setDirty(false);
      setTab("code");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open file.");
    } finally {
      setFileBusy(false);
    }
  };
  const saveFile = async () => {
    if (!openPath) return;
    setFileBusy(true);
    try {
      await act({ action: "write", path: openPath, content });
      setDirty(false);
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setFileBusy(false);
    }
  };
  const newFile = async () => {
    const path = window.prompt("New file path (relative to the workspace)", "src/new-file.ts");
    if (!path) return;
    try {
      await act({ action: "write", path, content: "" });
      await loadTree();
      await openFile(path);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create file.");
    }
  };

  const runCommand = async (background = false) => {
    const c = cmd.trim();
    if (!c) return;
    setHistory((h) => [...h.filter((x) => x !== c), c].slice(-50));
    setHistIdx(-1);
    setTermBusy(true);
    setTermLog((l) => `${l}${termCwd ? `${termCwd} ` : ""}$ ${c}\n`);
    setCmd("");
    try {
      if (background) {
        const r = await act({ action: "background", command: c });
        setTermLog((l) => `${l}Started in background. Logs: ${String(r.log)}\n`);
      } else {
        const r = await act({ action: "run", command: c, path: termCwd || undefined });
        if (typeof r.cwd === "string") setTermCwd(r.cwd);
        setTermLog(
          (l) =>
            `${l}${String(r.output ?? "")}${String(r.output ?? "").endsWith("\n") ? "" : "\n"}[exit ${String(r.exitCode)}]\n`,
        );
      }
    } catch (e) {
      setTermLog((l) => `${l}${e instanceof Error ? e.message : "Command failed."}\n`);
    } finally {
      setTermBusy(false);
      setTimeout(() => termRef.current?.scrollTo(0, 1e9), 50);
    }
  };
  const setupLog = async () => {
    setTermBusy(true);
    try {
      const r = await act({ action: "setup_log" });
      setTermLog((l) => `${l}--- template setup log ---\n${String(r.output ?? "")}\n`);
      setTab("terminal");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read log.");
    } finally {
      setTermBusy(false);
    }
  };

  const downloadZip = async () => {
    setZipBusy(true);
    try {
      const r = await act({ action: "download_zip" });
      const bin = atob(String(r.base64 ?? ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = String(r.filename ?? "project.zip");
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not download the project.");
    } finally {
      setZipBusy(false);
    }
  };
  const loadChanges = async () => {
    setChangesBusy(true);
    try {
      setChanges(
        (await act({ action: "changes" })) as { status: string; diff: string; git: boolean },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load changes.");
    } finally {
      setChangesBusy(false);
    }
  };

  const openPreview = async () => {
    const n = Number(port);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) {
      toast.error("Enter a port between 1024 and 65535.");
      return;
    }
    setPreviewBusy(true);
    try {
      setPreview(String((await act({ action: "preview", port: n })).url));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create preview.");
    } finally {
      setPreviewBusy(false);
    }
  };
  const stop = async () => {
    try {
      await act({ action: "stop" });
      toast.success("Workspace stopped. Opening it again restarts it.");
      onBack();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not stop.");
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${ws.name}" and all its files? This cannot be undone.`)) return;
    try {
      await act({ action: "delete" });
      toast.success("Workspace deleted.");
      onBack();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete.");
    }
  };

  const minute = pricing?.items.find(
    (i) =>
      i.key ===
      (ws.size === "performance"
        ? "sandbox_performance_minute"
        : ws.size === "gpu"
          ? "sandbox_gpu_minute"
          : "sandbox_standard_minute"),
  );

  return (
    <div className="flex h-[100dvh] flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="mr-1 h-4 w-4" />
          Workspaces
        </Button>
        <div className="flex min-w-0 items-center gap-2 font-semibold">
          <Code2 className="h-4 w-4 text-primary" />
          <span className="truncate">{ws.name}</span>
        </div>
        {minute && (
          <Badge variant="secondary" className="hidden sm:inline-flex">
            {fmt(minute.credits)} credits/min while running
          </Badge>
        )}
        <div className="ml-auto flex gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={downloadZip}
            disabled={zipBusy}
            title="Download the project as a ZIP"
          >
            {zipBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span className="ml-1 hidden sm:inline">Download</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAccountsOpen(true)}
            title="Your connected accounts"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="ml-1 hidden sm:inline">Accounts</span>
          </Button>
          <Button variant="outline" size="sm" onClick={stop}>
            <Square className="mr-1 h-3.5 w-3.5" />
            Stop
          </Button>
          <Button variant="outline" size="sm" onClick={remove} aria-label="Delete workspace">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-border md:flex">
          <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="flex items-center gap-1">
              <FolderTree className="h-3.5 w-3.5" />
              Files
            </span>
            <span className="flex gap-1">
              <button
                onClick={newFile}
                aria-label="New file"
                className="rounded p-1 hover:bg-muted"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => void loadTree()}
                aria-label="Refresh files"
                className="rounded p-1 hover:bg-muted"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${treeBusy ? "animate-spin" : ""}`} />
              </button>
            </span>
          </div>
          <FileTree entries={entries} active={openPath} onOpen={openFile} />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-3 mt-2 w-fit max-w-[calc(100%-1.5rem)] overflow-x-auto">
              <TabsTrigger value="agent">
                <Bot className="mr-1 h-3.5 w-3.5" />
                Agent
              </TabsTrigger>
              <TabsTrigger value="code">
                <FileCode2 className="mr-1 h-3.5 w-3.5" />
                Code
              </TabsTrigger>
              <TabsTrigger value="terminal">
                <Terminal className="mr-1 h-3.5 w-3.5" />
                Terminal
              </TabsTrigger>
              <TabsTrigger value="preview">
                <Globe className="mr-1 h-3.5 w-3.5" />
                Preview
              </TabsTrigger>
              <TabsTrigger
                value="changes"
                onClick={() => {
                  if (!changes) void loadChanges();
                }}
              >
                <FileDiff className="mr-1 h-3.5 w-3.5" />
                Changes
              </TabsTrigger>
              <TabsTrigger value="publish">
                <Rocket className="mr-1 h-3.5 w-3.5" />
                Publish
              </TabsTrigger>
              <TabsTrigger value="files" className="md:hidden">
                <FolderTree className="mr-1 h-3.5 w-3.5" />
                Files
              </TabsTrigger>
            </TabsList>

            <TabsContent
              value="agent"
              className="min-h-0 flex-1 data-[state=inactive]:hidden"
              forceMount
            >
              <AgentPanel
                workspaceId={ws.id}
                initialPrompt={initialPrompt}
                onInitialPromptSent={onInitialPromptSent}
                onFilesChanged={() => void loadTree()}
                pricing={pricing}
              />
            </TabsContent>

            <TabsContent value="code" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              {openPath ? (
                <>
                  <div className="flex items-center gap-2 py-2 text-sm">
                    <FileCode2 className="h-4 w-4 text-muted-foreground" />
                    <span className="truncate font-mono">{openPath}</span>
                    {dirty && <Badge variant="secondary">Unsaved</Badge>}
                    <Button
                      size="sm"
                      className="ml-auto"
                      onClick={saveFile}
                      disabled={fileBusy || !dirty}
                    >
                      {fileBusy ? (
                        <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="mr-1 h-3.5 w-3.5" />
                      )}
                      Save
                    </Button>
                  </div>
                  <CodeEditor
                    path={openPath}
                    value={content}
                    onChange={(v) => {
                      setContent(v);
                      setDirty(true);
                    }}
                    onSave={() => void saveFile()}
                  />
                </>
              ) : (
                <div className="m-auto text-center text-sm text-muted-foreground">
                  <FileCode2 className="mx-auto mb-2 h-8 w-8" />
                  Pick a file from the file list, or ask the agent to build something.
                </div>
              )}
            </TabsContent>

            <TabsContent value="terminal" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <div className="flex gap-2 py-2">
                <Button size="sm" variant="outline" onClick={setupLog} disabled={termBusy}>
                  Setup log
                </Button>
                <Button size="sm" variant="outline" onClick={() => setTermLog("")}>
                  Clear
                </Button>
              </div>
              <pre
                ref={termRef}
                className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg bg-black p-3 font-mono text-[12px] leading-5 text-green-300"
              >
                {termLog ||
                  'Run commands in your workspace. Use "Run in background" for dev servers.\n'}
              </pre>
              <div className="mt-2 flex gap-2">
                <Input
                  value={cmd}
                  onChange={(e) => setCmd(e.target.value)}
                  placeholder="npm run build"
                  className="font-mono"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void runCommand(false);
                    if (e.key === "ArrowUp" && history.length) {
                      e.preventDefault();
                      const i = histIdx < 0 ? history.length - 1 : Math.max(0, histIdx - 1);
                      setHistIdx(i);
                      setCmd(history[i] ?? "");
                    }
                    if (e.key === "ArrowDown" && histIdx >= 0) {
                      e.preventDefault();
                      const i = histIdx + 1;
                      if (i >= history.length) {
                        setHistIdx(-1);
                        setCmd("");
                      } else {
                        setHistIdx(i);
                        setCmd(history[i] ?? "");
                      }
                    }
                  }}
                  disabled={termBusy}
                />
                <Button onClick={() => void runCommand(false)} disabled={termBusy || !cmd.trim()}>
                  {termBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  <span className="ml-1 hidden sm:inline">Run</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void runCommand(true)}
                  disabled={termBusy || !cmd.trim()}
                  title="Run in background"
                >
                  <Server className="h-4 w-4" />
                  <span className="ml-1 hidden sm:inline">Background</span>
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="preview" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <div className="flex flex-wrap items-center gap-2 py-2">
                <span className="text-sm text-muted-foreground">Port</span>
                <Input
                  value={port}
                  onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))}
                  className="w-24"
                  inputMode="numeric"
                />
                <Button size="sm" onClick={openPreview} disabled={previewBusy}>
                  {previewBusy ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe className="mr-1 h-3.5 w-3.5" />
                  )}
                  Open preview
                </Button>
                {preview && (
                  <a
                    href={preview}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-primary underline"
                  >
                    New tab <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              {preview ? (
                <iframe
                  src={preview}
                  title="Live preview"
                  className="min-h-0 flex-1 rounded-lg border border-border bg-white"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups"
                />
              ) : (
                <div className="m-auto max-w-sm text-center text-sm text-muted-foreground">
                  Start your app or game (for example <code>npm run dev -- --host 0.0.0.0</code> in
                  the background), then open a preview for its port.
                </div>
              )}
            </TabsContent>

            <TabsContent value="changes" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <div className="flex items-center gap-2 py-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadChanges()}
                  disabled={changesBusy}
                >
                  {changesBusy ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1 h-3.5 w-3.5" />
                  )}
                  Refresh
                </Button>
                <span className="text-xs text-muted-foreground">
                  Uncommitted changes across all files.
                </span>
              </div>
              <DiffView data={changes} />
            </TabsContent>

            <TabsContent value="publish" className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3">
              <PublishPanel
                act={act}
                price={pricing?.items.find((i) => i.key === "publish_site")?.credits}
              />
            </TabsContent>

            <TabsContent value="files" className="min-h-0 flex-1 overflow-auto md:hidden">
              <div className="flex gap-2 px-3 py-2">
                <Button size="sm" variant="outline" onClick={newFile}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  New file
                </Button>
                <Button size="sm" variant="outline" onClick={() => void loadTree()}>
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />
                  Refresh
                </Button>
              </div>
              <FileTree entries={entries} active={openPath} onOpen={openFile} />
            </TabsContent>
          </Tabs>
        </main>
      </div>
      <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />
    </div>
  );
}

function DiffView({ data }: { data: { status: string; diff: string; git: boolean } | null }) {
  if (!data) return <div className="m-auto text-sm text-muted-foreground">Loading changes…</div>;
  if (!data.git)
    return (
      <div className="m-auto max-w-sm text-center text-sm text-muted-foreground">
        This project has no Git history yet. Ask the agent to "initialise Git and commit", or run{" "}
        <code>git init</code> in the terminal.
      </div>
    );
  if (!data.diff.trim())
    return <div className="m-auto text-sm text-muted-foreground">No uncommitted changes.</div>;
  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-muted/30 font-mono text-[12px] leading-5">
      {data.status && (
        <pre className="border-b border-border p-3 text-muted-foreground">{data.status}</pre>
      )}
      {data.diff.split("\n").map((line, i) => {
        const cls = line.startsWith("diff --git")
          ? "mt-2 bg-muted font-semibold text-foreground"
          : line.startsWith("@@")
            ? "text-sky-500"
            : line.startsWith("+") && !line.startsWith("+++")
              ? "bg-green-500/10 text-green-600 dark:text-green-400"
              : line.startsWith("-") && !line.startsWith("---")
                ? "bg-red-500/10 text-red-600 dark:text-red-400"
                : "text-muted-foreground";
        return (
          <div key={i} className={`whitespace-pre px-3 ${cls}`}>
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}

function FileTree({
  entries,
  active,
  onOpen,
}: {
  entries: Entry[];
  active: string | null;
  onOpen: (p: string) => void;
}) {
  if (!entries.length)
    return <div className="px-3 py-2 text-xs text-muted-foreground">No files yet.</div>;
  return (
    <div className="min-h-0 flex-1 overflow-auto pb-4">
      {entries.map((e) => {
        const depth = e.path.split("/").length - 1;
        const name = e.path.split("/").pop();
        return e.dir ? (
          <div
            key={e.path}
            className="flex items-center gap-1 px-3 py-0.5 text-xs text-muted-foreground"
            style={{ paddingLeft: 12 + depth * 12 }}
          >
            <Folder className="h-3.5 w-3.5" />
            {name}
          </div>
        ) : (
          <button
            key={e.path}
            onClick={() => onOpen(e.path)}
            className={`flex w-full items-center gap-1 px-3 py-0.5 text-left font-mono text-xs hover:bg-muted ${active === e.path ? "bg-muted text-primary" : ""}`}
            style={{ paddingLeft: 12 + depth * 12 }}
          >
            <FileCode2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

const STARTERS = [
  "Build a playable 2D platformer and give me a preview link.",
  "Create a low-poly sci-fi crate as a 3D model and export it as GLB.",
  "Train a small classifier on a sample dataset and report the accuracy.",
  "Review this project, run the tests and fix anything that fails.",
];

const QUICK_ACTIONS: Array<{ label: string; icon: typeof Rocket; prompt: string }> = [
  {
    label: "Publish to web",
    icon: Globe,
    prompt:
      "Get this project ready for production (fix any build errors, use relative asset paths), run the production build, then publish it to the web with publish_site and give me the live link.",
  },
  {
    label: "Deploy to my host",
    icon: Rocket,
    prompt:
      "Build this project for production and deploy it to a public URL. Use my connected hosting account if I have one; otherwise ask me to connect one and offer the free options (preview link or ZIP).",
  },
  {
    label: "Push to GitHub",
    icon: GitBranch,
    prompt:
      "Commit the current work and push it to my GitHub repository (ask me which repository and branch if it isn't set up yet), then open a pull request if it's not the default branch.",
  },
  {
    label: "Export game",
    icon: Gamepad2,
    prompt:
      "Export this game as a playable web build (and a desktop build if the engine supports it), check that it runs, and give me a preview link and a downloadable build.",
  },
];

const AUTOPILOT_CONTINUE =
  "[autopilot] Continue the task. Re-read .codron/TASK.md for the plan and progress, then carry out the next steps. Call finish_task when everything is done and verified.";

type SessionInfo = NonNullable<Awaited<ReturnType<typeof codronSession>>>["session"];

const STATUS_LABEL: Record<string, string> = {
  idle: "Ready",
  running: "Working",
  waiting_user: "Waiting for you",
  needs_account: "Needs your account",
  done: "Done",
  stopped: "Stopped",
  out_of_credits: "Paused — out of credits",
  budget_reached: "Paused — credit limit reached",
  time_up: "Paused — time limit reached",
  error: "Paused — error",
};

function AgentPanel({
  workspaceId,
  onFilesChanged,
  pricing,
  initialPrompt,
  onInitialPromptSent,
}: {
  workspaceId: string;
  onFilesChanged: () => void;
  pricing: Pricing | null;
  initialPrompt?: string | null;
  onInitialPromptSent?: () => void;
}) {
  const initialRef = useRef(initialPrompt ?? null);
  const [input, setInput] = useState("");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [autopilot, setAutopilot] = useState(false);
  const [hours, setHours] = useState("10");
  const [maxCredits, setMaxCredits] = useState("");
  const [busyElsewhere, setBusyElsewhere] = useState(false);
  const settings = useRef({ autopilot, hours, maxCredits });
  settings.current = { autopilot, hours, maxCredits };
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/codron/agent",
        headers: async (): Promise<Record<string, string>> => ({
          Authorization: `Bearer ${await idToken()}`,
        }),
        body: () => ({
          workspaceId,
          requestId: crypto.randomUUID(),
          autopilot: {
            enabled: settings.current.autopilot,
            hours: Number(settings.current.hours) || 10,
            maxCredits: Number(settings.current.maxCredits) || 0,
          },
        }),
      }),
    [workspaceId],
  );

  const fetchSession = useCallback(
    async (
      includeMessages = false,
      action: "get" | "heartbeat" | "stop" | "clear" | "resume" = "get",
    ) => {
      const r = await codronSession({
        data: { idToken: await idToken(), workspaceId, action, includeMessages },
      });
      if (!r) return null;
      if (mounted.current) setSession(r.session);
      return {
        session: r.session,
        messages: r.messagesJson ? (JSON.parse(r.messagesJson) as UIMessage[]) : null,
      };
    },
    [workspaceId],
  );

  const lastContinue = useRef(0);
  const statusRef = useRef<string>("ready");
  const continueRef = useRef<() => void>(() => undefined);

  const { messages, sendMessage, status, stop, setMessages, error } = useChat({
    transport,
    onFinish: () => {
      onFilesChanged();
      // Autopilot: chain the next segment while the task is still running.
      setTimeout(() => {
        void (async () => {
          const r = await fetchSession().catch(() => null);
          if (mounted.current && r?.session.autopilot && r.session.status === "running")
            continueRef.current();
        })();
      }, 2500);
    },
  });
  statusRef.current = status;
  continueRef.current = () => {
    if (!mounted.current || statusRef.current === "submitted" || statusRef.current === "streaming")
      return;
    if (Date.now() - lastContinue.current < 10_000) return;
    lastContinue.current = Date.now();
    setBusyElsewhere(false);
    void sendMessage({ text: AUTOPILOT_CONTINUE });
  };

  // Load the saved conversation and task state from the server.
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetchSession(true);
        if (r?.messages?.length) setMessages(r.messages);
        if (r?.session.autopilot) setAutopilot(true);
      } catch {
        /* shown on next action */
      }
      // Start the request the user brought over from Main Chat (once).
      const first = initialRef.current;
      if (first && mounted.current) {
        initialRef.current = null;
        onInitialPromptSent?.();
        void sendMessage({ text: first });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchSession, setMessages]);

  const busy = status === "submitted" || status === "streaming";

  // Someone else (the background runner or another device) is working: follow along.
  useEffect(() => {
    if (error?.message.includes("AGENT_BUSY")) setBusyElsewhere(true);
  }, [error]);
  useEffect(() => {
    if (busy) return;
    const following =
      busyElsewhere ||
      (session?.working && session.workingIn.startsWith("runner")) ||
      (session?.autopilot && session.status === "running");
    if (!following) return;
    // Every 15s, and not at all while the tab is hidden (saves Firebase reads).
    const t = setInterval(async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const r = await fetchSession(true).catch(() => null);
      if (!r) return;
      if (r.messages) setMessages(r.messages);
      if (!r.session.working) {
        setBusyElsewhere(false);
        // Nobody is driving a running autopilot task: this page picks it up.
        if (r.session.autopilot && r.session.status === "running") continueRef.current();
      }
    }, 15_000);
    return () => clearInterval(t);
  }, [
    busy,
    busyElsewhere,
    session?.working,
    session?.workingIn,
    session?.autopilot,
    session?.status,
    fetchSession,
    setMessages,
  ]);

  // While this page is open with autopilot on, it drives the task (heartbeat keeps the background runner away).
  useEffect(() => {
    if (!session?.autopilot || session.status !== "running") return;
    const t = setInterval(() => {
      void fetchSession(false, "heartbeat").catch(() => undefined);
    }, 60_000);
    return () => clearInterval(t);
  }, [session?.autopilot, session?.status, fetchSession]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setInput("");
    setBusyElsewhere(false);
    void sendMessage({ text: t });
  };
  const outRate = pricing?.items.find((i) => i.key === "agent_output_token");
  const pending = session?.status === "needs_account" ? session.pendingAccount : null;

  const stopTask = async () => {
    void stop();
    await fetchSession(false, "stop").catch(() => undefined);
    setAutopilot(false);
  };
  const resumeTask = async () => {
    await fetchSession(false, "resume").catch(() => undefined);
    setAutopilot(true);
    send(AUTOPILOT_CONTINUE);
  };
  const newChat = async () => {
    if (
      !window.confirm(
        "Start a new chat? The current conversation and task plan will be cleared (your files stay).",
      )
    )
      return;
    await fetchSession(false, "clear").catch(() => undefined);
    setMessages([]);
  };

  const todo = session?.todo ?? [];
  const deadlineLeft = session?.deadline
    ? Math.max(0, Date.parse(session.deadline) - Date.now())
    : 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {session && (session.status !== "idle" || todo.length > 0) && (
        <div className="mx-auto mt-2 w-full max-w-3xl px-3">
          <div className="rounded-xl border border-border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={session.status === "running" ? "default" : "secondary"}>
                {session.status === "running" && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                {STATUS_LABEL[session.status] ?? session.status}
              </Badge>
              {session.autopilot && (
                <Badge variant="outline">
                  <Zap className="mr-1 h-3 w-3" />
                  Autopilot
                </Badge>
              )}
              <span className="truncate text-muted-foreground">{session.statusLine}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {fmt(session.creditsUsed)}
                {session.maxCredits > 0 ? ` / ${fmt(session.maxCredits)}` : ""} credits
                {session.autopilot && deadlineLeft > 0
                  ? ` · ${Math.floor(deadlineLeft / 3_600_000)}h ${Math.floor((deadlineLeft % 3_600_000) / 60_000)}m left`
                  : ""}
              </span>
            </div>
            {todo.length > 0 && (
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {todo.map((t, i) => (
                  <li
                    key={i}
                    className={`flex items-start gap-1.5 text-xs ${t.done ? "text-muted-foreground line-through" : ""}`}
                  >
                    {t.done ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />
                    ) : (
                      <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    {t.text}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {(session.autopilot && session.status === "running") || busy ? (
                <Button size="sm" variant="outline" onClick={() => void stopTask()}>
                  <PauseCircle className="mr-1 h-3.5 w-3.5" />
                  Stop task
                </Button>
              ) : ["stopped", "out_of_credits", "budget_reached", "time_up", "error"].includes(
                  session.status,
                ) ? (
                <>
                  <Button size="sm" onClick={() => void resumeTask()}>
                    <PlayCircle className="mr-1 h-3.5 w-3.5" />
                    Continue
                  </Button>
                  {session.status === "out_of_credits" && (
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/credits">Top up credits</Link>
                    </Button>
                  )}
                </>
              ) : null}
            </div>
            {session.status === "waiting_user" && session.question && (
              <div className="mt-2 rounded-lg bg-muted p-2 text-sm">
                <span className="font-medium">Question: </span>
                {session.question}
              </div>
            )}
          </div>
        </div>
      )}

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? (
            <ConversationEmptyState
              title="What should BQ-Codron build?"
              description="It plans, writes code, runs commands, tests and previews — inside this workspace. Turn on Autopilot for long tasks."
            >
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-xl border border-border p-3 text-left text-sm hover:border-primary/60"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((m) => {
              const firstText = m.parts.find((p) => p.type === "text") as
                | { text?: string }
                | undefined;
              if (m.role === "user" && firstText?.text?.startsWith("[autopilot]")) {
                return (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-muted-foreground"
                  >
                    <Zap className="h-3 w-3" />
                    Autopilot continued
                  </div>
                );
              }
              return (
                <Message key={m.id} from={m.role}>
                  <MessageContent>
                    {m.parts.map((part, i) => {
                      if (part.type === "text")
                        return m.role === "user" ? (
                          <span key={i}>{part.text}</span>
                        ) : (
                          <MessageResponse key={i}>{part.text}</MessageResponse>
                        );
                      if (part.type.startsWith("tool-")) {
                        const p = part as {
                          type: string;
                          state?: string;
                          input?: Record<string, unknown>;
                        };
                        const tname = p.type.slice(5);
                        const label = TOOL_LABEL[tname] ?? tname.replace(/_/g, " ");
                        const detail =
                          tname === "update_plan"
                            ? String(p.input?.status_line ?? "")
                            : String(
                                p.input?.path ??
                                  p.input?.command ??
                                  p.input?.query ??
                                  p.input?.url ??
                                  p.input?.port ??
                                  p.input?.service ??
                                  p.input?.question ??
                                  "",
                              );
                        return (
                          <div
                            key={i}
                            className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-xs text-muted-foreground"
                          >
                            {p.state === "output-available" ? (
                              <span className="text-green-500">✓</span>
                            ) : p.state === "output-error" ? (
                              <span className="text-red-500">✕</span>
                            ) : (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            <span className="font-semibold">{label}</span>
                            <span className="truncate">{detail.slice(0, 120)}</span>
                          </div>
                        );
                      }
                      return null;
                    })}
                  </MessageContent>
                </Message>
              );
            })
          )}
          {status === "submitted" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              BQ-Codron is starting…
            </div>
          )}
          {busyElsewhere && !busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              BQ-Codron is working in the background. Progress appears here.
            </div>
          )}
          {pending && (
            <AccountConnectCard
              serviceId={pending.service}
              reason={pending.reason}
              alternative={pending.alternative}
              onConnected={(name) => send(`I connected my ${name} account. Continue with it.`)}
              onAlternative={(alt) => send(`Use the free alternative instead: ${alt}`)}
            />
          )}
          {error && !error.message.includes("AGENT_BUSY") && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm">
              {error.message.includes("INSUFFICIENT") ? (
                <>
                  You're out of credits.{" "}
                  <Link to="/credits" className="underline">
                    Top up
                  </Link>{" "}
                  to continue.
                </>
              ) : error.message.includes("AUTOPILOT_STOPPED") ? (
                "Autopilot has stopped for this task. Press Continue to resume it."
              ) : (
                "BQ-Codron could not respond. Please try again."
              )}
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl px-3 pb-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK_ACTIONS.map((q) => (
            <Button
              key={q.label}
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={busy}
              onClick={() => send(q.prompt)}
            >
              <q.icon className="mr-1 h-3.5 w-3.5" />
              {q.label}
            </Button>
          ))}
        </div>
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={2}
            placeholder="Describe what to build, fix or test…"
            className="min-h-[44px] flex-1 resize-none border-0 bg-transparent focus-visible:ring-0"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          {busy ? (
            <Button
              size="icon"
              variant="outline"
              onClick={() => void stopTask()}
              aria-label="Stop agent"
            >
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={() => send(input)}
              disabled={!input.trim()}
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={autopilot}
              onChange={(e) => setAutopilot(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            <Zap className="h-3 w-3" />
            Autopilot — keep working until the task is done
          </label>
          {autopilot && (
            <>
              <span>for up to</span>
              <select
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="rounded border border-border bg-background px-1 py-0.5"
              >
                {["1", "2", "4", "6", "10", "16", "24"].map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
              <span>credit limit</span>
              <input
                value={maxCredits}
                onChange={(e) => setMaxCredits(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="none"
                inputMode="decimal"
                className="w-16 rounded border border-border bg-background px-1 py-0.5"
              />
            </>
          )}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
          <span>
            Agent work is billed by tokens used
            {outRate ? ` (output ${fmt(outRate.credits * 1_000_000)} credits / 1M)` : ""}; running
            time in {CODRON_BILLING_BLOCK_MINUTES}-minute blocks.
          </span>
          {messages.length > 0 && !busy && (
            <button className="underline" onClick={() => void newChat()}>
              New chat
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const TOOL_LABEL: Record<string, string> = {
  list_files: "list files",
  read_file: "read",
  write_file: "write",
  edit_file: "edit",
  run_command: "run",
  start_background: "start",
  read_log: "log",
  wait: "wait",
  search_code: "search code",
  search_web: "web search",
  fetch_url: "read page",
  preview_url: "preview",
  publish_site: "publish",
  search_knowledge: "library",
  update_plan: "plan",
  finish_task: "finished",
  ask_user: "question",
  connected_accounts: "accounts",
  request_account: "needs account",
  use_account: "run with your account",
};

function AccountConnectCard({
  serviceId,
  reason,
  alternative,
  onConnected,
  onAlternative,
}: {
  serviceId: string;
  reason: string;
  alternative: string;
  onConnected: (name: string) => void;
  onAlternative: (alt: string) => void;
}) {
  const svc = findAccountService(serviceId);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  if (!svc) return null;
  const save = async () => {
    setSaving(true);
    try {
      await codronAccounts({
        data: { idToken: await idToken(), action: "save", service: svc.id, values },
      });
      toast.success(`${svc.name} connected.`);
      setValues({});
      onConnected(svc.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the key.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
      <div className="flex items-center gap-2 font-semibold">
        <KeyRound className="h-4 w-4 text-primary" />
        Connect your {svc.name} account
      </div>
      <p className="mt-1 text-muted-foreground">{reason || svc.purpose}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Cost: {svc.cost} You use your own account — BQ Sqwad never charges you for it. BQ-Codron
        credits still apply for the agent's work.
      </p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs">
        <li>
          <a
            href={svc.signupUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            Create or sign in to your {svc.name} account
          </a>
        </li>
        <li>
          <a href={svc.keyUrl} target="_blank" rel="noreferrer" className="text-primary underline">
            Get your key
          </a>{" "}
          — {svc.keyHelp}
        </li>
        <li>
          Paste it below and press Continue. It's encrypted and only used for this account's
          commands.
        </li>
      </ol>
      <div className="mt-2 grid gap-2">
        {svc.fields.map((f) => (
          <Input
            key={f.env}
            type="password"
            autoComplete="off"
            placeholder={f.placeholder ?? f.label}
            aria-label={f.label}
            value={values[f.env] ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, [f.env]: e.target.value }))}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => void save()}
          disabled={saving || svc.fields.some((f) => !(values[f.env] ?? "").trim())}
        >
          {saving ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <PlayCircle className="mr-1 h-3.5 w-3.5" />
          )}
          Continue with my account
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onAlternative(alternative || svc.freeAlternative)}
        >
          Use the free option instead
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Free option: {alternative || svc.freeAlternative}
      </p>
    </div>
  );
}

function AccountsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [connected, setConnected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const call = useCallback(
    async (action: "list" | "save" | "remove", service?: string, vals?: Record<string, string>) => {
      setBusy(true);
      try {
        const r = await codronAccounts({
          data: { idToken: await idToken(), action, service, values: vals },
        });
        setConnected((r?.connected ?? []).map((c) => c.id));
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not update accounts.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  useEffect(() => {
    if (open) void call("list");
  }, [open, call]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Your connected accounts</DialogTitle>
          <DialogDescription>
            Optional. Connect your own accounts so BQ-Codron can push code, deploy, train on a GPU
            or generate 3D for you. Keys are encrypted and never shown again.
          </DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-border text-sm">
          {CODRON_ACCOUNT_SERVICES.map((svc) => {
            const isOn = connected.includes(svc.id);
            return (
              <div key={svc.id} className="py-3">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{svc.name}</span>
                  {isOn && <Badge>Connected</Badge>}
                  <span className="ml-auto flex gap-1">
                    {isOn ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void call("remove", svc.id)}
                      >
                        Disconnect
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditing(editing === svc.id ? null : svc.id);
                          setValues({});
                        }}
                      >
                        Connect
                      </Button>
                    )}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {svc.purpose} {svc.cost}
                </div>
                {editing === svc.id && !isOn && (
                  <div className="mt-2 space-y-2">
                    <div className="text-xs">
                      <a
                        href={svc.signupUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                      >
                        Create account
                      </a>
                      {" · "}
                      <a
                        href={svc.keyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                      >
                        Get key
                      </a>{" "}
                      — {svc.keyHelp}
                    </div>
                    {svc.fields.map((f) => (
                      <Input
                        key={f.env}
                        type="password"
                        autoComplete="off"
                        placeholder={f.placeholder ?? f.label}
                        aria-label={f.label}
                        value={values[f.env] ?? ""}
                        onChange={(e) => setValues((v) => ({ ...v, [f.env]: e.target.value }))}
                      />
                    ))}
                    <Button
                      size="sm"
                      disabled={busy || svc.fields.some((f) => !(values[f.env] ?? "").trim())}
                      onClick={async () => {
                        if (await call("save", svc.id, values)) {
                          setEditing(null);
                          setValues({});
                          toast.success(`${svc.name} connected.`);
                        }
                      }}
                    >
                      Save
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
