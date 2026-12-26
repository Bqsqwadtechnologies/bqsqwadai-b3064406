/**
 * BQ-Codron Workspace — professional cloud coding workspace with an AI
 * engineering agent, file editor, terminal and live previews.
 */
import { CODRON_USERS_CAN_EDIT_FILES } from "@/lib/codron-access";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { rememberChatWorkspace, takeHandoff, type CodronHandoff } from "@/lib/codron-handoff";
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
  Settings2,
  Sparkles,
} from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { TrashDialog } from "@/components/codron/TrashDialog";
import { FileComments } from "@/components/codron/FileComments";
import { WorkspaceTour } from "@/components/codron/WorkspaceTour";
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
  codronOrganizeWorkspace,
  codronUploadFile,
  codronWorkspaceAction,
  codronSession,
  codronAccounts,
} from "@/lib/codron.functions";
import { CODRON_ACCOUNT_SERVICES, findAccountService } from "@/lib/codron-accounts";
import { CodeEditor, type CodeEditorJump } from "@/components/codron/CodeEditor";
import { PublishPanel } from "@/components/codron/PublishPanel";
import { CodeSearch } from "@/components/codron/CodeSearch";
import { VersionsPanel } from "@/components/codron/VersionsPanel";
import { ToolsPanel } from "@/components/codron/ToolsPanel";
import { CommandPalette, type PaletteAction } from "@/components/codron/CommandPalette";
import { describeUploads, type UploadResult } from "@/lib/codron-uploads";
import { CODRON_SORTS, filterWorkspaces, foldersOf, type CodronSort } from "@/lib/codron-list";
import {
  Bell,
  Copy,
  FolderInput,
  History as HistoryIcon,
  Pencil,
  ScrollText,
  Users,
  Wrench,
} from "lucide-react";
import { IdleNotice, useCodronIdle } from "@/components/codron/IdleNotice";
import { ConsolePanel } from "@/components/codron/ConsolePanel";
import { ChangesReview } from "@/components/codron/ChangesReview";
import { ProblemsPanel } from "@/components/codron/ProblemsPanel";
import type { FileUIPart, UIMessage } from "ai";
import {
  ActivityGroup,
  CodronComposer,
  SuggestionChips,
  type ComposerMode,
  type ToolPart,
} from "@/components/codron/CodronChat";
import { ProjectSettingsDialog } from "@/components/codron/ProjectSettingsDialog";
import {
  CODRON_BUILD_APPROVED,
  DEFAULT_FOLLOW_UPS,
  DEVICE_PRESETS,
  starterSuggestions,
} from "@/lib/codron-extras";
import { BqLoader } from "@/components/BqLoader";
import { SharePanel } from "@/components/codron/SharePanel";
import { NotificationsPanel, useWorkspaceUnread } from "@/components/codron/NotificationsPanel";
import { deepLinkTab } from "@/lib/codron-notify";
import { CODRON_ROLE_LABEL, roleCan, type CodronRole } from "@/lib/codron-access";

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

function CodronPage() {
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Workspace | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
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
  // Links from notifications open a workspace directly: /codron?ws=<id>
  const deepRef = useRef(false);
  useEffect(() => {
    if (loading || deepRef.current || typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("ws");
    if (!id) return;
    deepRef.current = true;
    const ws = workspaces.find((w) => w.id === id);
    if (ws) setActive(ws);
    else toast.error("That workspace isn't available to you.");
  }, [loading, workspaces]);
  // A message sent with the BQ-Codron model in Main Chat: start working right away,
  // in this chat's workspace or in a new one. Other hand-offs ask first.
  const [autoStarting, setAutoStarting] = useState(false);
  const autoRef = useRef(false);
  useEffect(() => {
    if (!handoff || loading || !pricing?.available) return;
    if (!handoff.auto) {
      setCreateOpen(true);
      return;
    }
    if (autoRef.current) return;
    autoRef.current = true;
    const existing = handoff.workspaceId
      ? workspaces.find((w) => w.id === handoff.workspaceId)
      : undefined;
    if (existing) {
      setInitialPrompt(handoff.prompt);
      setHandoff(null);
      setActive(existing);
      return;
    }
    setAutoStarting(true);
    void (async () => {
      try {
        const res = await codronCreateWorkspace({
          data: { idToken: await idToken(), name: handoff.name, template: handoff.template },
        });
        const ws = res.workspace as Workspace;
        rememberChatWorkspace(handoff.chatId, ws.id);
        setInitialPrompt(handoff.prompt);
        setHandoff(null);
        setActive(ws);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not start a workspace.");
        setCreateOpen(true);
      } finally {
        setAutoStarting(false);
      }
    })();
  }, [handoff, loading, pricing?.available, workspaces]);
  // A30: search, sort and folders (sort remembered on this device).
  const [listQuery, setListQuery] = useState("");
  const [listSort, setListSort] = useState<CodronSort>(() =>
    typeof window === "undefined"
      ? "recent"
      : ((localStorage.getItem("codron:sort") as CodronSort | null) ?? "recent"),
  );
  const [listFolder, setListFolder] = useState<string | null>(null);
  useEffect(() => {
    localStorage.setItem("codron:sort", listSort);
  }, [listSort]);
  const folders = useMemo(() => foldersOf(workspaces), [workspaces]);
  const shown = useMemo(
    () =>
      filterWorkspaces(workspaces, {
        query: listQuery,
        folder: listFolder,
        sort: listSort,
        label: (t) => pricing?.templates.find((x) => x.id === t)?.label ?? t,
      }),
    [workspaces, listQuery, listFolder, listSort, pricing],
  );
  const organize = async (ws: Workspace, change: "name" | "folder") => {
    const current = change === "name" ? ws.name : (ws.folder ?? "");
    const next = window.prompt(
      change === "name"
        ? "New name for this workspace"
        : `Folder for “${ws.name}” (leave empty to take it out of its folder)${folders.length ? `\nYour folders: ${folders.join(", ")}` : ""}`,
      current,
    );
    if (next === null || next.trim() === current.trim()) return;
    try {
      await codronOrganizeWorkspace({
        data: { idToken: await idToken(), workspaceId: ws.id, [change]: next },
      });
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the workspace.");
    }
  };

  // A28: duplicate a workspace (same template and size, files and history copied).
  const [dupBusy, setDupBusy] = useState<string | null>(null);
  const duplicate = async (ws: Workspace) => {
    if (
      !window.confirm(
        `Make a copy of “${ws.name}”? The copy is a new workspace and uses the same credits as creating one.`,
      )
    )
      return;
    setDupBusy(ws.id);
    try {
      const res = (await codronCreateWorkspace({
        data: {
          idToken: await idToken(),
          name: `Copy of ${ws.name}`.slice(0, 80),
          template: ws.template,
          copyFrom: ws.id,
        },
      })) as { workspace: Workspace; notice?: string };
      if (res.notice) toast.success(res.notice);
      await refresh();
      setActive(res.workspace);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not duplicate the workspace.");
    } finally {
      setDupBusy(null);
    }
  };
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
              Build websites, web and mobile apps, APIs, games, 3D models and trained models with an
              AI engineer that plans, writes code, runs it, tests it, previews it and publishes it
              to the web.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setTrashOpen(true)}>
              <Trash2 className="mr-2 h-4 w-4" />
              Trash
            </Button>
            <Button onClick={() => setCreateOpen(true)} disabled={!pricing?.available}>
              <Plus className="mr-2 h-4 w-4" />
              New workspace
            </Button>
          </div>
          <TrashDialog
            open={trashOpen}
            onOpenChange={setTrashOpen}
            idToken={idToken}
            onRestored={() => void refresh()}
          />
        </div>

        {autoStarting && (
          <div className="mt-6 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Setting up your workspace — BQ-Codron starts on your request as soon as it's ready…
          </div>
        )}
        {handoff && !autoStarting && (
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

        {workspaces.length > 0 && (
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <Input
              value={listQuery}
              onChange={(e) => setListQuery(e.target.value)}
              placeholder="Search workspaces"
              aria-label="Search workspaces"
              className="h-9 w-full sm:w-64"
            />
            <select
              value={listSort}
              onChange={(e) => setListSort(e.target.value as CodronSort)}
              aria-label="Sort workspaces"
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            >
              {CODRON_SORTS.map((o) => (
                <option key={o.id} value={o.id}>
                  Sort: {o.label}
                </option>
              ))}
            </select>
            {folders.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {[
                  { id: null as string | null, label: "All" },
                  ...folders.map((f) => ({ id: f as string | null, label: f })),
                  { id: "" as string | null, label: "No folder" },
                ].map((f) => (
                  <Button
                    key={f.label + String(f.id)}
                    size="sm"
                    variant={listFolder === f.id ? "default" : "outline"}
                    className="h-8 gap-1 text-xs"
                    onClick={() => setListFolder(f.id)}
                  >
                    {f.id ? <Folder className="h-3.5 w-3.5" /> : null}
                    {f.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!loading && workspaces.length > 0 && shown.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No workspaces match. Try another search or folder.
            </div>
          )}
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
          {workspaces.some((w) => (w.role ?? "owner") !== "owner") && (
            <div className="col-span-full -mb-1 mt-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Your workspaces and workspaces shared with you
            </div>
          )}
          {shown.map((ws) => (
            <div key={ws.id} className="relative">
              <button
                onClick={() => openWorkspace(ws)}
                className="group rounded-2xl border border-border bg-card p-5 text-left transition hover:border-primary/60 hover:shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Folder className="h-4 w-4 text-primary" />
                    {ws.name}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {(ws.role ?? "owner") !== "owner" && (
                      <Badge variant="outline" className="gap-1">
                        <Users className="h-3 w-3" />
                        {CODRON_ROLE_LABEL[ws.role as CodronRole]}
                      </Badge>
                    )}
                    <Badge variant={ws.status === "ready" ? "default" : "secondary"}>
                      {ws.status === "ready"
                        ? "Active"
                        : ws.status === "stopped"
                          ? "Stopped"
                          : "Error"}
                    </Badge>
                  </div>
                </div>
                {(ws.role ?? "owner") !== "owner" && (
                  <div className="mt-2 text-xs text-primary">
                    {ws.sharedVia === "team" && ws.teamName
                      ? `Shared with your team ${ws.teamName}`
                      : "Shared with you"}
                  </div>
                )}
                <div className="mt-3 text-xs text-muted-foreground">
                  {pricing?.templates.find((t) => t.id === ws.template)?.label ?? ws.template} ·{" "}
                  {ws.size}
                </div>
                <div className="mt-1 pr-40 text-xs text-muted-foreground">
                  Last active {new Date(ws.lastActiveAt).toLocaleString()}
                  {ws.folder ? ` · ${ws.folder}` : ""}
                </div>
              </button>
              {(ws.role ?? "owner") === "owner" && (
                <div className="absolute bottom-3 right-3 flex items-center gap-0.5">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    title="Rename"
                    aria-label="Rename workspace"
                    onClick={() => void organize(ws, "name")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    title={ws.folder ? `Folder: ${ws.folder}` : "Move to a folder"}
                    aria-label="Move to a folder"
                    onClick={() => void organize(ws, "folder")}
                  >
                    <FolderInput className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-xs"
                    disabled={dupBusy !== null || !pricing?.available}
                    title="Make a copy of this workspace with all its files"
                    onClick={() => void duplicate(ws)}
                  >
                    {dupBusy === ws.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Duplicate
                  </Button>
                </div>
              )}
            </div>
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
    </div>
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
          <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            The workspace stops on its own after 10 idle minutes and keeps your files.
          </div>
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
  const role: CodronRole = (ws.role as CodronRole | undefined) ?? "owner";
  const can = (p: Parameters<typeof roleCan>[1]) => roleCan(role, p);
  const [shareOpen, setShareOpen] = useState(false);
  // Links from notifications can open a tab directly: /codron?ws=<id>&tab=notifications
  const [tab, setTab] = useState(() =>
    typeof window === "undefined"
      ? "agent"
      : (deepLinkTab(new URLSearchParams(window.location.search).get("tab")) ?? "agent"),
  );
  const { unread, setUnread } = useWorkspaceUnread(ws.id, tab === "notifications");
  // Other tabs can hand a request to the chat ("Ask BQ-Codron to fix").
  const [ask, setAsk] = useState<{ id: number; text: string } | null>(null);
  const askAgent = (text: string) => {
    setAsk({ id: Date.now(), text });
    setTab("agent");
  };
  const [entries, setEntries] = useState<Entry[]>([]);
  const [treeBusy, setTreeBusy] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [jump, setJump] = useState<CodeEditorJump | null>(null);
  const [autosave, setAutosave] = useState<"idle" | "saving" | "saved" | "failed">("idle");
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [device, setDevice] = useState("desktop");
  const [changes, setChanges] = useState<{ status: string; diff: string; git: boolean } | null>(
    null,
  );
  const [changesBusy, setChangesBusy] = useState(false);
  // A15: pause live panels and show a notice when nobody uses the page.
  const idle = useCodronIdle();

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

  const openFile = async (path: string, line?: number) => {
    const at = line && line > 0 ? { line, nonce: Date.now() } : null;
    // Same file already open: just jump, keep any unsaved edits.
    if (path === openPath) {
      if (at) setJump(at);
      setTab("code");
      return;
    }
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setFileBusy(true);
    try {
      const r = await act({ action: "read", path });
      setOpenPath(path);
      setContent(String(r.content ?? ""));
      setDirty(false);
      setAutosave("idle");
      setJump(at);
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
      setAutosave("saved");
      toast.success("Saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setFileBusy(false);
    }
  };
  // Autosave: quietly save 1.5 s after the last keystroke (editors and above only).
  const canEdit = CODRON_USERS_CAN_EDIT_FILES && can("edit");
  const contentRef = useRef(content);
  contentRef.current = content;
  useEffect(() => {
    if (!dirty || !openPath || !canEdit) return;
    const path = openPath;
    const text = content;
    const t = window.setTimeout(() => {
      setAutosave("saving");
      act({ action: "write", path, content: text })
        .then(() => {
          // Only clear "unsaved" if nothing changed while saving.
          if (contentRef.current === text) setDirty(false);
          setAutosave("saved");
        })
        .catch(() => setAutosave("failed"));
    }, 1500);
    return () => window.clearTimeout(t);
  }, [content, dirty, openPath, canEdit, act]);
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
    if (
      !window.confirm(
        `Move "${ws.name}" to Trash? You can restore it with all its files for 30 days.`,
      )
    )
      return;
    try {
      await act({ action: "delete" });
      toast.success("Moved to Trash. Restore it from Trash within 30 days.");
      onBack();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete.");
    }
  };
  const paletteActions: PaletteAction[] = [
    { id: "go-agent", group: "Go to", label: "Agent", run: () => setTab("agent") },
    { id: "go-code", group: "Go to", label: "Code editor", run: () => setTab("code") },
    { id: "go-terminal", group: "Go to", label: canEdit ? "Terminal" : "Setup log", run: () => setTab("terminal") },
    { id: "go-console", group: "Go to", label: "Console", run: () => setTab("console") },
    {
      id: "check-problems",
      group: "Actions",
      label: "Check for problems",
      run: () => setTab("tools"),
    },
    { id: "go-preview", group: "Go to", label: "Preview", run: () => setTab("preview") },
    {
      id: "go-changes",
      group: "Go to",
      label: "Changes",
      run: () => {
        setTab("changes");
        void loadChanges();
      },
    },
    { id: "go-versions", group: "Go to", label: "Versions", run: () => setTab("versions") },
    {
      id: "go-tools",
      group: "Go to",
      label: "Tools (tests, lint, quality, Git sync)",
      run: () => setTab("tools"),
    },
    { id: "go-publish", group: "Go to", label: "Publish", run: () => setTab("publish") },
    {
      id: "go-notifications",
      group: "Go to",
      label: "Notifications",
      run: () => setTab("notifications"),
    },
    ...(canEdit
      ? [{ id: "new-file", group: "Actions" as const, label: "New file", run: () => void newFile() }]
      : []),
    ...(canEdit
      ? [
          {
            id: "save-file",
            group: "Actions" as const,
            label: "Save file",
            shortcut: "Ctrl S",
            run: () => void saveFile(),
          },
        ]
      : []),
    { id: "refresh", group: "Actions", label: "Refresh files", run: () => void loadTree() },
    {
      id: "save-version",
      group: "Actions",
      label: "Save a version",
      run: () =>
        void act({ action: "checkpoint", label: "Saved from command palette" })
          .then((r) =>
            toast.success(`Saved version v${(r.checkpoint as { version: number }).version}`),
          )
          .catch((e) => toast.error(e instanceof Error ? e.message : "Could not save a version.")),
    },
    { id: "run-tests", group: "Actions", label: "Run tests", run: () => setTab("tools") },
    {
      id: "open-preview",
      group: "Actions",
      label: "Open live preview",
      run: () => {
        setTab("preview");
        void openPreview();
      },
    },
    { id: "download", group: "Actions", label: "Download as ZIP", run: () => void downloadZip() },
    {
      id: "accounts",
      group: "Actions",
      label: "Connected accounts",
      run: () => setAccountsOpen(true),
    },
  ];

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
          {role !== "owner" && (
            <Badge variant="outline" className="hidden sm:inline-flex">
              {CODRON_ROLE_LABEL[role]}
            </Badge>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <CommandPalette
            actions={paletteActions}
            files={entries.filter((e) => !e.dir).map((e) => e.path)}
            onOpenFile={(p) => void openFile(p)}
          />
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
            onClick={() => setShareOpen(true)}
            title="Share this workspace with people and teams"
          >
            <Users className="h-3.5 w-3.5" />
            <span className="ml-1 hidden sm:inline">Share</span>
          </Button>
          {can("settings") && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen(true)}
              title="Secrets and project settings"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="ml-1 hidden sm:inline">Settings</span>
            </Button>
          )}
          {role === "owner" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAccountsOpen(true)}
              title="Your connected accounts"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="ml-1 hidden sm:inline">Accounts</span>
            </Button>
          )}
          {can("run") && (
            <Button
              variant="outline"
              size="sm"
              onClick={stop}
              title="Pause the workspace to stop running time"
            >
              <Square className="mr-1 h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </Button>
          )}
          {can("publish") && (
            <Button
              size="sm"
              onClick={() => setTab("publish")}
              title="Put your project live on the web"
            >
              <Rocket className="mr-1 h-3.5 w-3.5" />
              Publish
            </Button>
          )}
          {can("delete") && (
            <Button variant="outline" size="sm" onClick={remove} aria-label="Delete workspace">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </header>
      <IdleNotice
        phase={idle.phase}
        secondsLeft={idle.secondsLeft}
        act={act}
        onResumed={idle.touch}
      />

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-border md:flex">
          <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span className="flex items-center gap-1">
              <FolderTree className="h-3.5 w-3.5" />
              Files
            </span>
            <span className="flex gap-1">
              {canEdit && (
                <button
                  onClick={newFile}
                  aria-label="New file"
                  className="rounded p-1 hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => void loadTree()}
                aria-label="Refresh files"
                className="rounded p-1 hover:bg-muted"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${treeBusy ? "animate-spin" : ""}`} />
              </button>
            </span>
          </div>
          <CodeSearch act={act} onOpen={(p, line) => void openFile(p, line)} />
          <FileTree entries={entries} active={openPath} onOpen={openFile} />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-3 mt-2 w-fit max-w-[calc(100%-1.5rem)] overflow-x-auto">
              <TabsTrigger value="agent">
                <Bot className="mr-1 h-3.5 w-3.5" />
                Chat
              </TabsTrigger>
              <TabsTrigger value="code">
                <FileCode2 className="mr-1 h-3.5 w-3.5" />
                Code
              </TabsTrigger>
              <TabsTrigger value="terminal">
                <Terminal className="mr-1 h-3.5 w-3.5" />
                {canEdit ? "Terminal" : "Setup log"}
              </TabsTrigger>
              <TabsTrigger value="console" title="Live output and errors from your running app">
                <ScrollText className="mr-1 h-3.5 w-3.5" />
                Console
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
              <TabsTrigger value="versions">
                <HistoryIcon className="mr-1 h-3.5 w-3.5" />
                Versions
              </TabsTrigger>
              <TabsTrigger value="tools">
                <Wrench className="mr-1 h-3.5 w-3.5" />
                Tools
              </TabsTrigger>
              <TabsTrigger value="notifications" title="Notifications for this workspace">
                <Bell className="mr-1 h-3.5 w-3.5" />
                Notifications
                {unread > 0 && (
                  <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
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
                template={ws.template}
                onOpenPublish={() => setTab("publish")}
                readOnly={!can("chat")}
                ask={ask}
              />
            </TabsContent>

            <WorkspaceTour canChat={can("chat")} onTab={setTab} />
            <TabsContent value="code" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              {openPath ? (
                <>
                  <div className="flex items-center gap-2 py-2 text-sm">
                    <FileCode2 className="h-4 w-4 text-muted-foreground" />
                    <span className="truncate font-mono">{openPath}</span>
                    <span className="text-xs text-muted-foreground" aria-live="polite">
                      {autosave === "saving"
                        ? "Saving…"
                        : autosave === "failed"
                          ? "Couldn't save automatically — tap Save"
                          : dirty
                            ? "Unsaved"
                            : autosave === "saved"
                              ? "All changes saved"
                              : ""}
                    </span>
                    {!canEdit && (
                      <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        Read-only · ask BQ-Codron in Chat to change this file
                      </span>
                    )}
                    <Button
                      size="sm"
                      className={canEdit ? "ml-auto" : "hidden"}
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
                    jump={jump}
                    readOnly={!canEdit}
                  />
                  <FileComments
                    act={act}
                    path={openPath}
                    role={role}
                    myUid={getFirebaseAuth().currentUser?.uid ?? ""}
                    onJump={(line) => setJump({ line, nonce: Date.now() })}
                  />
                </>
              ) : (
                <div className="m-auto text-center text-sm text-muted-foreground">
                  <FileCode2 className="mx-auto mb-2 h-8 w-8" />
                  Pick a file from the file list, or ask the agent to build something.
                </div>
              )}
            </TabsContent>

            <TabsContent value="console" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
              <ConsolePanel
                act={act}
                active={tab === "console" && idle.phase !== "idle"}
                onOpen={(p, line) => void openFile(p, line)}
              />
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
                  (canEdit
                    ? 'Run commands in your workspace. Use "Run in background" for dev servers.\n'
                    : "BQ-Codron runs every command for you. Tap Setup log to see what it did, or ask in Chat.\n")}
              </pre>
              <div className={canEdit ? "mt-2 flex gap-2" : "hidden"}>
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
                <div
                  className="flex rounded-lg border border-border p-0.5"
                  role="radiogroup"
                  aria-label="Screen size"
                >
                  {DEVICE_PRESETS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={device === d.id}
                      onClick={() => setDevice(d.id)}
                      className={`rounded-md px-2 py-1 text-xs ${device === d.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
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
                  style={
                    device === "desktop"
                      ? undefined
                      : {
                          width: DEVICE_PRESETS.find((d) => d.id === device)?.width,
                          maxWidth: "100%",
                        }
                  }
                  className={`mx-auto min-h-0 w-full flex-1 rounded-lg border border-border bg-white ${device === "desktop" ? "" : "shadow-xl ring-4 ring-muted"}`}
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
              {changes && !changes.git ? (
                <DiffView data={changes} />
              ) : (
                <ChangesReview
                  data={changes}
                  act={act}
                  canEdit={canEdit}
                  onChanged={() => {
                    void loadChanges();
                    void loadTree();
                  }}
                  onOpen={(p) => void openFile(p)}
                />
              )}
            </TabsContent>

            <TabsContent
              value="publish"
              className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3"
            >
              <PublishPanel act={act} canPublish={can("publish")} onAsk={askAgent} />
            </TabsContent>

            <TabsContent
              value="notifications"
              className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3"
            >
              <NotificationsPanel workspaceId={ws.id} onUnreadChange={setUnread} />
            </TabsContent>

            <TabsContent
              value="versions"
              className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3"
            >
              <VersionsPanel
                act={act}
                onRestored={() => {
                  setOpenPath(null);
                  setDirty(false);
                  setChanges(null);
                  void loadTree();
                }}
              />
            </TabsContent>

            <TabsContent
              value="tools"
              className="flex min-h-0 flex-1 flex-col overflow-auto px-3 pb-3"
            >
              <div className="mx-auto w-full max-w-4xl pt-3">
                <ProblemsPanel act={act} onOpen={(p, line) => void openFile(p, line)} />
              </div>
              <ToolsPanel act={act} onChanged={() => void loadTree()} />
            </TabsContent>

            <TabsContent value="files" className="min-h-0 flex-1 overflow-auto md:hidden">
              <div className="flex gap-2 px-3 py-2">
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={newFile}>
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    New file
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => void loadTree()}>
                  <RefreshCw className="mr-1 h-3.5 w-3.5" />
                  Refresh
                </Button>
              </div>
              <CodeSearch act={act} onOpen={(p, line) => void openFile(p, line)} />
              <FileTree entries={entries} active={openPath} onOpen={openFile} />
            </TabsContent>
          </Tabs>
        </main>
      </div>
      <AccountsDialog open={accountsOpen} onOpenChange={setAccountsOpen} />
      {/* Kept outside the tabs so Share and Settings open from every tab. */}
      <SharePanel
        open={shareOpen}
        onOpenChange={setShareOpen}
        workspaceId={ws.id}
        workspaceName={ws.name}
        onLeft={onBack}
      />
      <ProjectSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} act={act} />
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
  template,
  onOpenPublish,
  readOnly,
  ask,
}: {
  ask?: { id: number; text: string } | null;
  workspaceId: string;
  onFilesChanged: () => void;
  pricing: Pricing | null;
  initialPrompt?: string | null;
  onInitialPromptSent?: () => void;
  template?: string;
  onOpenPublish?: () => void;
  readOnly?: boolean;
}) {
  const initialRef = useRef(initialPrompt ?? null);
  const [mode, setMode] = useState<ComposerMode>("build");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [autopilot, setAutopilot] = useState(false);
  const [hours, setHours] = useState("10");
  const [maxCredits, setMaxCredits] = useState("");
  const [busyElsewhere, setBusyElsewhere] = useState(false);
  const settings = useRef<{
    autopilot: boolean;
    hours: string;
    maxCredits: string;
    mode: ComposerMode;
    publish: boolean;
  }>({ autopilot, hours, maxCredits, mode: "build", publish: false });
  settings.current = { ...settings.current, autopilot, hours, maxCredits };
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
          mode: settings.current.mode,
          publish: settings.current.publish,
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

  // A request handed over from another tab is sent as soon as the chat is free.
  const askSeen = useRef<number | null>(null);
  useEffect(() => {
    if (!ask || askSeen.current === ask.id || readOnly || busy) return;
    askSeen.current = ask.id;
    void sendMessage({ text: ask.text });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, busy, readOnly]);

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

  const [uploading, setUploading] = useState(false);
  const send = (
    text: string,
    files: FileUIPart[] = [],
    opts: { mode?: ComposerMode; publish?: boolean } = {},
  ) => {
    const t = text.trim();
    if ((!t && !files.length) || busy || uploading) return;
    const images = files.filter((f) => f.mediaType.startsWith("image/"));
    const docs = files.filter((f) => !f.mediaType.startsWith("image/"));
    const go = (body: string) => {
      setBusyElsewhere(false);
      settings.current.mode = opts.mode ?? mode;
      settings.current.publish = opts.publish === true;
      void sendMessage(images.length ? { text: body, files: images } : { text: body });
      settings.current.publish = false;
    };
    if (!docs.length) return go(t);
    // A11: PDFs/ZIPs/text files are saved into uploads/ first, then the agent is told where.
    setUploading(true);
    void (async () => {
      const done: UploadResult[] = [];
      try {
        const tok = await idToken();
        for (const f of docs) {
          const base64 = f.url.slice(f.url.indexOf(",") + 1);
          const r = await codronUploadFile({
            data: {
              idToken: tok,
              workspaceId: workspaceId,
              filename: f.filename ?? "file",
              mediaType: f.mediaType,
              base64,
            },
          });
          if (r.note) toast.message(r.note);
          done.push(r);
        }
        go(t + describeUploads(done));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not attach the files.");
      } finally {
        setUploading(false);
      }
    })();
  };
  const pending = session?.status === "needs_account" ? session.pendingAccount : null;
  const pendingSecret = session?.pendingSecret ?? null;

  const stopTask = async () => {
    void stop();
    await fetchSession(false, "stop").catch(() => undefined);
    setAutopilot(false);
  };
  const resumeTask = async () => {
    await fetchSession(false, "resume").catch(() => undefined);
    setAutopilot(true);
    send(AUTOPILOT_CONTINUE, [], { mode: "build" });
  };
  const newChat = async () => {
    if (
      !window.confirm(
        "Start a new chat? The conversation and plan are cleared; your project stays as it is.",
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
  const lastMsg = messages[messages.length - 1];
  const showPlanApproval = !busy && Boolean(session?.planPending) && lastMsg?.role === "assistant";
  const followUps =
    !busy && lastMsg?.role === "assistant" && !pending && !pendingSecret && !showPlanApproval
      ? session?.suggestions?.length
        ? session.suggestions
        : session?.status === "done"
          ? DEFAULT_FOLLOW_UPS
          : []
      : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {session && (session.status !== "idle" || todo.length > 0) && (
        <div className="mx-auto mt-2 w-full max-w-3xl px-3">
          <details
            className="group rounded-2xl border border-border bg-card/80 px-3 py-2 text-sm"
            open={session.status === "running"}
          >
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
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
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {session.statusLine}
              </span>
              {todo.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {todo.filter((t) => t.done).length}/{todo.length} done
                </span>
              )}
              {session.autopilot && deadlineLeft > 0 && (
                <span className="text-xs text-muted-foreground">
                  {`${Math.floor(deadlineLeft / 3_600_000)}h ${Math.floor((deadlineLeft % 3_600_000) / 60_000)}m left`}
                </span>
              )}
            </summary>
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
          </details>
        </div>
      )}

      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl space-y-4 p-4">
          {messages.length === 0 ? (
            <section className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 py-8 text-center">
              <LogoMark px={48} />
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">
                  What would you like to build?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Describe it in your own words. I'll build it here, check it works and show you a
                  live preview. Nothing goes live until you press Publish.
                </p>
              </div>
              <SuggestionChips
                items={starterSuggestions(template ?? "")}
                onPick={(s) => send(s)}
                disabled={busy}
              />
            </section>
          ) : (
            messages.map((m, mi) => {
              const firstText = m.parts.find((p) => p.type === "text") as
                | { text?: string }
                | undefined;
              if (m.role === "user" && firstText?.text?.startsWith("[autopilot]")) {
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-center gap-2 text-[11px] uppercase tracking-wide text-muted-foreground"
                  >
                    <Zap className="h-3 w-3" />
                    Kept working
                  </div>
                );
              }
              // Group consecutive tool steps into one plain-language activity block.
              const blocks: Array<
                | { kind: "text"; text: string }
                | { kind: "tools"; parts: ToolPart[] }
                | { kind: "image"; url: string }
              > = [];
              for (const part of m.parts) {
                if (part.type === "text") {
                  if (part.text.trim()) blocks.push({ kind: "text", text: part.text });
                } else if (part.type === "file") {
                  const fp = part as FileUIPart;
                  if (fp.mediaType?.startsWith("image/") && fp.url)
                    blocks.push({ kind: "image", url: fp.url });
                } else if (part.type.startsWith("tool-")) {
                  const prev = blocks[blocks.length - 1];
                  if (prev?.kind === "tools") prev.parts.push(part as ToolPart);
                  else blocks.push({ kind: "tools", parts: [part as ToolPart] });
                }
              }
              const live = busy && mi === messages.length - 1;
              return (
                <Message key={m.id} from={m.role}>
                  <MessageContent>
                    {blocks.map((b, i) =>
                      b.kind === "text" ? (
                        m.role === "user" ? (
                          <span key={i} className="whitespace-pre-wrap">
                            {b.text}
                          </span>
                        ) : (
                          <MessageResponse key={i}>{b.text}</MessageResponse>
                        )
                      ) : b.kind === "image" ? (
                        <img
                          key={i}
                          src={b.url}
                          alt="Attached"
                          className="max-h-48 rounded-xl border border-border"
                        />
                      ) : (
                        <ActivityGroup key={i} parts={b.parts} live={live} />
                      ),
                    )}
                  </MessageContent>
                </Message>
              );
            })
          )}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent>
                <BqLoader size={18} label="BQ-Codron is getting started" />
              </MessageContent>
            </Message>
          )}
          {busyElsewhere && !busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Still working in the background — updates appear here.
            </div>
          )}
          {session?.status === "waiting_user" && session.question && !pendingSecret && !busy && (
            <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm">
              <div className="mb-1 font-medium">I need your answer</div>
              {session.question}
            </div>
          )}
          {showPlanApproval && (
            <div className="flex flex-col gap-2 rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-medium">Happy with this plan?</div>
                <div className="text-xs text-muted-foreground">
                  Press Build to start, or reply with what to change.
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setMode("build");
                  send(CODRON_BUILD_APPROVED, [], { mode: "build" });
                }}
              >
                <Sparkles className="mr-1 h-3.5 w-3.5" />
                Build it
              </Button>
            </div>
          )}
          {pendingSecret && (
            <SecretRequestCard
              workspaceId={workspaceId}
              name={pendingSecret.name}
              reason={pendingSecret.reason}
              onSaved={() => {
                void fetchSession().catch(() => undefined);
                send(`I added the secret ${pendingSecret.name}. Continue.`, [], { mode: "build" });
              }}
            />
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
            <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-sm">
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
              ) : error.message.includes("too_large") ? (
                "Those images are too large. Attach smaller screenshots and try again."
              ) : (
                "BQ-Codron could not respond. Please try again."
              )}
            </div>
          )}
          {followUps.length > 0 && (
            <SuggestionChips items={followUps} onPick={(s) => send(s)} disabled={busy} />
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-1">
        {readOnly ? (
          <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-center text-sm text-muted-foreground">
            You have view access. Ask the owner for Editor access to give BQ-Codron tasks here.
          </div>
        ) : (
          <CodronComposer
            busy={busy || uploading}
            mode={mode}
            onModeChange={setMode}
            autopilot={autopilot}
            onAutopilotChange={setAutopilot}
            onSend={(t, f) => send(t, f)}
            onStop={() => void stopTask()}
            onError={(m) => toast.error(m)}
            autopilotExtras={
              <>
                <span>Keep working for up to</span>
                <select
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  className="rounded border border-border bg-background px-1 py-0.5"
                  aria-label="Hours"
                >
                  {["1", "2", "4", "6", "10", "16", "24"].map((h) => (
                    <option key={h} value={h}>
                      {h} h
                    </option>
                  ))}
                </select>
                <span>with a credit limit of</span>
                <input
                  value={maxCredits}
                  onChange={(e) => setMaxCredits(e.target.value.replace(/[^\d.]/g, ""))}
                  placeholder="none"
                  inputMode="decimal"
                  aria-label="Credit limit"
                  className="w-16 rounded border border-border bg-background px-1 py-0.5"
                />
              </>
            }
            footer={
              <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                <span>Nothing goes live until you press Publish.</span>
                <span className="flex gap-3">
                  {onOpenPublish && (
                    <button className="underline" onClick={onOpenPublish}>
                      Publish
                    </button>
                  )}
                  {messages.length > 0 && !busy && (
                    <button className="underline" onClick={() => void newChat()}>
                      New chat
                    </button>
                  )}
                </span>
              </div>
            }
          />
        )}
      </div>
    </div>
  );
}

/** Inline form for a secret the agent asked for (the value never enters the chat). */
function SecretRequestCard({
  workspaceId,
  name,
  reason,
  onSaved,
}: {
  workspaceId: string;
  name: string;
  reason: string;
  onSaved: () => void;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await codronWorkspaceAction({
        data: { idToken: await idToken(), workspaceId, action: "secret_set", name, value } as never,
      });
      setValue("");
      toast.success(`${name} saved securely.`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the secret.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3 text-sm">
      <div className="flex items-center gap-1.5 font-medium">
        <KeyRound className="h-4 w-4" /> Add {name}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{reason}</p>
      <div className="mt-2 flex gap-2">
        <Input
          type="password"
          value={value}
          autoComplete="off"
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste the value here"
          aria-label={name}
        />
        <Button size="sm" onClick={() => void save()} disabled={busy || !value.trim()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Stored encrypted for this project only. It is never shown in the chat.
      </p>
    </div>
  );
}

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
        You use your own account with this service.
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
