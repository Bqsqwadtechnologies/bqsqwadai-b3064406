import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileText,
  Film,
  History,
  Image as ImageIcon,
  Loader2,
  Music,
  Plus,
  Sparkles,
  Wand2,
  X,
  UserRound,
  Files,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { getFirebaseAuth } from "@/lib/firebase";
import { useCredits } from "@/lib/credits-context";
import {
  generateStudioDocument,
  generateStudioImage,
  generateStudioPdf,
  generateStudioResume,
  getStudioPrices,
  listMyGenerations,
} from "@/lib/studio.functions";
import { ImageEditPanel } from "@/components/studio/ImageEditPanel";
import { ImageStudioPanel } from "@/components/studio/ImageStudioPanel";
import { VideoStudioPanel } from "@/components/studio/VideoStudioPanel";
import { MusicStudioPanel } from "@/components/studio/MusicStudioPanel";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";

type Generation = {
  id: string;
  kind: "image" | "video" | "music" | "pdf" | "resume" | "document";
  title: string;
  prompt: string;
  url: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  credits: number;
  option?: string;
  createdAt: string;
};

type ToolId = "image" | "video" | "image-edit" | "animation";

type Attachment = { name: string; mimeType: string; dataUrl: string; size: number };

const MAX_FILES = 100;
const MAX_BYTES = 20 * 1024 * 1024;

const ACCEPT: Record<string, { accept: string; hint: string }> = {
  "image-edit": {
    accept: "image/*",
    hint: "Upload a photo to edit professionally.",
  },
  video: {
    accept: "image/*",
    hint: "Attach a starting photo to animate into a clip.",
  },
  music: {
    accept: "audio/*,image/*,text/*,.pdf",
    hint: "Attach a reference track, lyric sheet or mood image.",
  },
  animation: {
    accept: "image/*",
    hint: "Attach storyboard frames or references.",
  },
};

const TOOLS: Array<{ id: ToolId; label: string; icon: any; blurb: string }> = [
  { id: "video", label: "Video", icon: Film, blurb: "Generate videos or edit an existing clip" },
  { id: "animation", label: "Image-to-Video Animation", icon: Wand2, blurb: "Animate reference images into a video" },
  { id: "image-edit", label: "Visual FX", icon: Wand2, blurb: "Edit images and create production effects" },
  { id: "image", label: "Image", icon: ImageIcon, blurb: "Generate images from a prompt" },
];

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error:\s*/, "").slice(0, 240) || "Something went wrong. Please try again.";
}

function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function downloadUrl(item: Generation): string {
  if (!item.url.startsWith("/api/file/")) return item.url;
  return `${item.url}${item.url.includes("?") ? "&" : "?"}dl=1`;
}

function ResultPreview({ item }: { item: Generation }) {
  return (
    <div className="mt-6 rounded-xl border border-border/60 bg-card/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{item.title}</p>
          <p className="text-xs text-muted-foreground">
            {[item.option, formatSize(item.sizeBytes), `${item.credits} credits`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button asChild size="sm" variant="secondary">
          <a href={downloadUrl(item)} download={item.fileName}>
            <Download className="mr-1.5 size-4" /> Download
          </a>
        </Button>
      </div>
      {item.kind === "image" && (
        <img
          src={item.url}
          alt={item.title}
          loading="lazy"
          className="w-full rounded-lg border border-border/60"
        />
      )}
      {item.kind === "video" && (
        <video src={item.url} controls className="w-full rounded-lg border border-border/60" />
      )}
      {item.kind === "music" && <audio src={item.url} controls className="w-full" />}
      {(item.kind === "pdf" || item.kind === "resume" || item.kind === "document") && (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="block truncate rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm text-neon"
        >
          {item.fileName}
        </a>
      )}
    </div>
  );
}

export function StudioWorkbench() {
  const { refresh: refreshCredits, total: creditTotal, openUpgrade } = useCredits();
  const [tool, setTool] = useState<ToolId>("video");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<Generation | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<Generation[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const rows = (await listMyGenerations({
        data: { idToken: await idToken() },
      })) as Generation[];
      setHistory(rows);
    } catch {
      /* history is best-effort */
    }
  }, []);

  useEffect(() => {
    void getStudioPrices()
      .then((p) => setPrices(p as Record<string, number>))
      .catch(() => {});
    void loadHistory();
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, [loadHistory]);

  const finish = useCallback(
    async (record: Generation) => {
      setResult(record);
      setStatus("");
      setBusy(false);
      await refreshCredits();
      await loadHistory();
      toast.success("Ready — preview and download below.");
    },
    [loadHistory, refreshCredits],
  );

  const activeTool = useMemo(() => TOOLS.find((t) => t.id === tool)!, [tool]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <PlanWorkspaceHero workspace="studio" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
        {TOOLS.map((item) => {
          const Icon = item.icon;
          const active = item.id === tool;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTool(item.id);
                setResult(null);
                setFiles([]);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                active
                  ? "border-neon/60 bg-neon/10"
                  : "border-border/60 bg-card/50 hover:border-neon/40"
              }`}
            >
              <Icon className={`mb-1.5 size-5 ${active ? "text-neon" : "text-muted-foreground"}`} />
              <p className="text-sm font-medium">{item.label}</p>
              <p className="text-[11px] leading-tight text-muted-foreground">{item.blurb}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-6 rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Sparkles className="size-4 text-neon" />
          <h2 className="text-lg font-semibold">{activeTool.label}</h2>
        </div>

        {tool === "image" && <ImageStudioPanel onGenerated={(record) => void finish(record)} />}
        {tool === "video" && <VideoStudioPanel onGenerated={(record) => void finish(record)} />}
        {tool === "image-edit" && <ImageEditPanel onGenerated={(record) => void finish(record)} />}
        {tool === "animation" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Create an animated clip from a prompt and reference images. Add your images in scene
              order, choose a duration and quality, then preview or download the finished video.
            </p>
            <VideoStudioPanel onGenerated={(record) => void finish(record)} />
          </div>
        )}

        {result && <ResultPreview item={result} />}
      </div>

      {history.length > 0 && (
        <div className="mt-12">
          <div className="mb-4 flex items-center gap-2">
            <History className="size-4 text-muted-foreground" />
            <h2 className="font-semibold">Recent productions</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {history.slice(0, 12).map((item) => (
              <div key={item.id} className="group relative rounded-xl border border-border/60 bg-card/40 p-3 transition hover:border-neon/40">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-medium">{item.title}</p>
                  <a href={downloadUrl(item)} download={item.fileName} className="text-muted-foreground hover:text-neon">
                    <Download className="size-3.5" />
                  </a>
                </div>
                {item.kind === "image" && (
                  <img src={item.url} alt="" className="aspect-square w-full rounded-lg object-cover grayscale transition group-hover:grayscale-0" />
                )}
                {item.kind === "video" && (
                  <video
                    src={item.url}
                    controls
                    preload="metadata"
                    playsInline
                    aria-label={item.title}
                    className="aspect-video w-full rounded-lg bg-black object-contain"
                  />
                )}
                <p className="mt-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                  {item.kind} · {formatSize(item.sizeBytes)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}