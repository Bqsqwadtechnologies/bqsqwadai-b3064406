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
  checkStudioVideo,
  generateStudioDocument,
  generateStudioImage,
  generateStudioMusic,
  generateStudioPdf,
  generateStudioResume,
  getStudioPrices,
  listMyGenerations,
  startStudioVideo,
} from "@/lib/studio.functions";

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

type ToolId = "image" | "video" | "music" | "pdf" | "resume" | "document";

type Attachment = { name: string; mimeType: string; dataUrl: string; size: number };

const MAX_FILES = 4;
const MAX_BYTES = 10 * 1024 * 1024;

/** What each tool can usefully take as an attachment. */
const ACCEPT: Record<ToolId, { accept: string; hint: string }> = {
  image: {
    accept: "image/*",
    hint: "Attach a photo to edit, restyle or use as a reference.",
  },
  video: {
    accept: "image/*",
    hint: "Attach a starting photo to animate into a clip.",
  },
  music: {
    accept: "audio/*,image/*,text/*,.pdf",
    hint: "Attach a reference track, lyric sheet or mood image.",
  },
  pdf: {
    accept: "image/*,application/pdf,text/*,.doc,.docx,.csv,.md",
    hint: "Attach notes, scans or documents to build the PDF from.",
  },
  resume: {
    accept: "image/*,application/pdf,text/*,.doc,.docx",
    hint: "Attach your old CV or certificates — details are pulled in automatically.",
  },
  document: {
    accept: "image/*,application/pdf,text/*,.doc,.docx,.csv,.md",
    hint: "Attach source files to convert or rewrite into the chosen format.",
  },
};

const TOOLS: Array<{ id: ToolId; label: string; icon: typeof ImageIcon; blurb: string }> = [
  { id: "image", label: "Image", icon: ImageIcon, blurb: "Text to image in Standard, HD or 4K" },
  { id: "video", label: "Video", icon: Film, blurb: "Short AI video clips in HD or 4K" },
  { id: "music", label: "Music", icon: Music, blurb: "Original instrumental tracks" },
  { id: "pdf", label: "PDF", icon: FileText, blurb: "Documents from a brief or template" },
  { id: "resume", label: "Resume", icon: UserRound, blurb: "Formatted, downloadable CV" },
  { id: "document", label: "Files", icon: Files, blurb: "PDF, DOCX, HTML, CSV, TXT, MD" },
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

/** Force a download for files served by our own signed file route. */
function downloadUrl(item: Generation): string {
  if (!item.url.startsWith("/api/file/")) return item.url;
  return `${item.url}${item.url.includes("?") ? "&" : "?"}dl=1`;
}

function readFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () =>
      resolve({
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        dataUrl: String(reader.result),
        size: file.size,
      });
    reader.readAsDataURL(file);
  });
}

/** The "+" attach control shown on every Studio tool. */
function AttachBar({
  tool,
  files,
  onChange,
  disabled,
}: {
  tool: ToolId;
  files: Attachment[];
  onChange: (next: Attachment[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const config = ACCEPT[tool];

  const add = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const picked: Attachment[] = [];
    for (const file of Array.from(list)) {
      if (files.length + picked.length >= MAX_FILES) {
        toast.error(`You can attach up to ${MAX_FILES} files.`);
        break;
      }
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} is larger than 10 MB.`);
        continue;
      }
      try {
        picked.push(await readFile(file));
      } catch {
        toast.error(`Could not read ${file.name}.`);
      }
    }
    if (picked.length > 0) onChange([...files, ...picked]);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled || files.length >= MAX_FILES}
          onClick={() => inputRef.current?.click()}
        >
          <Plus className="mr-1.5 size-4" /> Add file
        </Button>
        <span className="text-xs text-muted-foreground">{config.hint}</span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={config.accept}
          className="hidden"
          onChange={(e) => {
            void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <span
              key={`${file.name}-${index}`}
              className="flex max-w-full items-center gap-2 rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs"
            >
              {file.mimeType.startsWith("image/") && (
                <img src={file.dataUrl} alt="" className="size-6 rounded object-cover" />
              )}
              <span className="max-w-[12rem] truncate">{file.name}</span>
              <span className="text-muted-foreground">{formatSize(file.size)}</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
                className="text-muted-foreground transition hover:text-destructive"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Price({ credits }: { credits: number | undefined }) {
  if (credits === undefined) return null;
  return (
    <span className="rounded-full border border-neon/40 px-2.5 py-0.5 text-xs text-neon">
      {credits} credits
    </span>
  );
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
  const [tool, setTool] = useState<ToolId>("image");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<Generation | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<Generation[]>([]);
  const [files, setFiles] = useState<Attachment[]>([]);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Attachments as sent to the server (no local size field). */
  const payloadFiles = useMemo(
    () => files.map(({ name, mimeType, dataUrl }) => ({ name, mimeType, dataUrl })),
    [files],
  );

  // Image
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageQuality, setImageQuality] = useState<"standard" | "hd" | "4k">("standard");
  // Video
  const [videoPrompt, setVideoPrompt] = useState("");
  const [videoQuality, setVideoQuality] = useState<"hd" | "4k">("hd");
  const [videoSeconds, setVideoSeconds] = useState(8);
  // Music
  const [musicPrompt, setMusicPrompt] = useState("");
  // PDF
  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfContent, setPdfContent] = useState("");
  const [pdfTemplate, setPdfTemplate] = useState("custom");
  const [pdfExpand, setPdfExpand] = useState(true);
  // Resume
  const [resume, setResume] = useState({
    fullName: "",
    headline: "",
    email: "",
    phone: "",
    location: "",
    links: "",
    summary: "",
    experience: "",
    education: "",
    skills: "",
  });
  const [resumePolish, setResumePolish] = useState(true);
  // Document
  const [docTitle, setDocTitle] = useState("");
  const [docContent, setDocContent] = useState("");
  const [docFormat, setDocFormat] = useState("pdf");
  const [docExpand, setDocExpand] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const rows = (await listMyGenerations({ data: { idToken: await idToken() } })) as Generation[];
      setHistory(rows);
    } catch {
      /* history is best-effort */
    }
  }, []);

  useEffect(() => {
    void getStudioPrices().then((p) => setPrices(p as Record<string, number>)).catch(() => {});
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

  const fail = useCallback((error: unknown) => {
    setBusy(false);
    setStatus("");
    toast.error(errorMessage(error));
  }, []);

  const run = useCallback(
    async (label: string, action: () => Promise<Generation>) => {
      setBusy(true);
      setResult(null);
      setStatus(label);
      try {
        await finish(await action());
      } catch (error) {
        fail(error);
      }
    },
    [fail, finish],
  );

  const pollVideo = useCallback(
    async (jobId: string, attempt: number) => {
      try {
        const res = (await checkStudioVideo({ data: { idToken: await idToken(), jobId } })) as
          | { status: "pending" }
          | { status: "failed"; message: string }
          | { status: "ready"; record: Generation };
        if (res.status === "ready") {
          await finish(res.record);
          return;
        }
        if (res.status === "failed") {
          fail(new Error(res.message));
          return;
        }
        if (attempt > 90) {
          fail(new Error("The video is taking unusually long. Check your history in a few minutes."));
          return;
        }
        setStatus(`Rendering your video… (${attempt * 5}s)`);
        pollTimer.current = setTimeout(() => void pollVideo(jobId, attempt + 1), 5000);
      } catch (error) {
        fail(error);
      }
    },
    [fail, finish],
  );

  const videoRate = prices["video-per-second"] ?? 12;
  const videoMaxSeconds = Math.max(5, Math.round(prices["video-max-seconds"] ?? 60));
  const videoCost = Math.max(1, Math.ceil(videoRate * videoSeconds));

  const startVideo = useCallback(async () => {
    if (creditTotal !== null && creditTotal < videoCost) {
      toast.error(
        `Insufficient credits. This ${videoSeconds}s video costs ${videoCost} credits and you have ${creditTotal}.`,
      );
      openUpgrade(`You need ${videoCost} credits for a ${videoSeconds}-second video.`);
      return;
    }
    setBusy(true);
    setResult(null);
    setStatus("Starting the video render…");
    try {
      const { jobId } = (await startStudioVideo({
        data: {
          idToken: await idToken(),
          prompt: videoPrompt,
          quality: videoQuality,
          seconds: videoSeconds,
          attachments: payloadFiles,
        },
      })) as { jobId: string };
      await refreshCredits();
      pollTimer.current = setTimeout(() => void pollVideo(jobId, 1), 4000);
    } catch (error) {
      fail(error);
    }
  }, [
    creditTotal,
    fail,
    openUpgrade,
    payloadFiles,
    pollVideo,
    refreshCredits,
    videoCost,
    videoPrompt,
    videoQuality,
    videoSeconds,
  ]);

  const activeTool = useMemo(() => TOOLS.find((t) => t.id === tool)!, [tool]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      {/* Tool picker */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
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
          <h2 className="text-lg font-semibold">{activeTool.label} generator</h2>
        </div>

        {tool === "image" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="image-prompt">Prompt</Label>
              <Textarea
                id="image-prompt"
                rows={4}
                placeholder="A neon-lit Lagos street at night, cinematic, rain reflections…"
                value={imagePrompt}
                onChange={(e) => setImagePrompt(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["standard", "Standard", "image-basic"],
                  ["hd", "HD", "image-hd"],
                  ["4k", "4K / Ultra", "image-4k"],
                ] as const
              ).map(([value, label, priceKey]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setImageQuality(value)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                    imageQuality === value
                      ? "border-neon/60 bg-neon/10"
                      : "border-border/60 hover:border-neon/40"
                  }`}
                >
                  {label}
                  <Price credits={prices[priceKey]} />
                </button>
              ))}
            </div>
            <AttachBar tool="image" files={files} onChange={setFiles} disabled={busy} />
            <Button
              disabled={busy || imagePrompt.trim().length < 3}
              onClick={() =>
                void run("Generating your image…", async () =>
                  (await generateStudioImage({
                    data: {
                      idToken: await idToken(),
                      prompt: imagePrompt,
                      quality: imageQuality,
                      attachments: payloadFiles,
                    },
                  })) as Generation,
                )
              }
            >
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              {files.length > 0 ? "Generate from my photo" : "Generate image"}
            </Button>
          </div>
        )}

        {tool === "video" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="video-prompt">Prompt</Label>
              <Textarea
                id="video-prompt"
                rows={4}
                placeholder="A drone shot flying over golden savannah at sunrise, birds scattering…"
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["hd", "HD", "video-hd"],
                  ["4k", "4K / Ultra", "video-4k"],
                ] as const
              ).map(([value, label, priceKey]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setVideoQuality(value)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                    videoQuality === value
                      ? "border-neon/60 bg-neon/10"
                      : "border-border/60 hover:border-neon/40"
                  }`}
                >
                  {label}
                  <Price credits={prices[priceKey]} />
                </button>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="video-seconds">Length: {videoSeconds}s</Label>
              <input
                id="video-seconds"
                type="range"
                min={2}
                max={videoMaxSeconds}
                step={1}
                value={videoSeconds}
                onChange={(e) => setVideoSeconds(Number(e.target.value))}
                className="w-full accent-[hsl(var(--neon,200_100%_60%))]"
              />
              <p className="text-sm">
                Cost:{" "}
                <span className="font-semibold text-neon">{videoCost} credits</span>{" "}
                <span className="text-xs text-muted-foreground">
                  ({videoSeconds}s × {videoRate} credits/second)
                </span>
                {creditTotal !== null && (
                  <span
                    className={`ml-2 text-xs ${
                      creditTotal < videoCost ? "text-destructive" : "text-muted-foreground"
                    }`}
                  >
                    Balance: {creditTotal}
                    {creditTotal < videoCost ? " — insufficient credits" : ""}
                  </span>
                )}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Video renders take about 1–3 minutes. Keep this page open — it finishes automatically.
            </p>
            <AttachBar tool="video" files={files} onChange={setFiles} disabled={busy} />
            <Button disabled={busy || videoPrompt.trim().length < 3} onClick={() => void startVideo()}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              {files.length > 0 ? "Animate my photo" : "Generate video"}
            </Button>
          </div>
        )}

        {tool === "music" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="music-prompt">Style or description</Label>
              <Textarea
                id="music-prompt"
                rows={3}
                placeholder="Warm lo-fi afrobeat loop, mellow keys, relaxed 90 BPM…"
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
              />
            </div>
            <Price credits={prices["music"]} />
            <AttachBar tool="music" files={files} onChange={setFiles} disabled={busy} />
            <div>
              <Button
                disabled={busy || musicPrompt.trim().length < 3}
                onClick={() =>
                  void run("Composing your track…", async () =>
                    (await generateStudioMusic({
                      data: {
                        idToken: await idToken(),
                        prompt: musicPrompt,
                        attachments: payloadFiles,
                      },
                    })) as Generation,
                  )
                }
              >
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Generate music
              </Button>
            </div>
          </div>
        )}

        {tool === "pdf" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="pdf-title">Document title</Label>
                <Input
                  id="pdf-title"
                  value={pdfTitle}
                  onChange={(e) => setPdfTitle(e.target.value)}
                  placeholder="Q3 Marketing Report"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pdf-template">Template</Label>
                <select
                  id="pdf-template"
                  value={pdfTemplate}
                  onChange={(e) => setPdfTemplate(e.target.value)}
                  className="h-9 w-full rounded-md border border-border/60 bg-background px-3 text-sm"
                >
                  <option value="custom">Custom (free-form)</option>
                  <option value="report">Report</option>
                  <option value="letter">Formal letter</option>
                  <option value="proposal">Business proposal</option>
                  <option value="invoice">Invoice</option>
                  <option value="study-notes">Study notes</option>
                  <option value="certificate">Certificate</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pdf-content">Content or brief</Label>
              <Textarea
                id="pdf-content"
                rows={7}
                value={pdfContent}
                onChange={(e) => setPdfContent(e.target.value)}
                placeholder="Paste your text, or describe what the document should contain…"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
              <span className="text-sm">Let AI write and structure it</span>
              <Switch checked={pdfExpand} onCheckedChange={setPdfExpand} />
            </div>
            <AttachBar tool="pdf" files={files} onChange={setFiles} disabled={busy} />
            <div className="flex items-center gap-3">
              <Button
                disabled={busy || pdfTitle.trim().length < 2}
                onClick={() =>
                  void run("Building your PDF…", async () =>
                    (await generateStudioPdf({
                      data: {
                        idToken: await idToken(),
                        title: pdfTitle,
                        content: pdfContent,
                        template: pdfTemplate as "custom",
                        expand: pdfExpand,
                        attachments: payloadFiles,
                      },
                    })) as Generation,
                  )
                }
              >
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Generate PDF
              </Button>
              <Price credits={prices["pdf"]} />
            </div>
          </div>
        )}

        {tool === "resume" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="cv-name">Full name</Label>
                <Input
                  id="cv-name"
                  value={resume.fullName}
                  onChange={(e) => setResume({ ...resume, fullName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-headline">Target role / headline</Label>
                <Input
                  id="cv-headline"
                  value={resume.headline}
                  onChange={(e) => setResume({ ...resume, headline: e.target.value })}
                  placeholder="Senior Product Designer"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-email">Email</Label>
                <Input
                  id="cv-email"
                  value={resume.email}
                  onChange={(e) => setResume({ ...resume, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-phone">Phone</Label>
                <Input
                  id="cv-phone"
                  value={resume.phone}
                  onChange={(e) => setResume({ ...resume, phone: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-location">Location</Label>
                <Input
                  id="cv-location"
                  value={resume.location}
                  onChange={(e) => setResume({ ...resume, location: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-links">Links (LinkedIn, portfolio)</Label>
                <Input
                  id="cv-links"
                  value={resume.links}
                  onChange={(e) => setResume({ ...resume, links: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cv-summary">Professional summary</Label>
              <Textarea
                id="cv-summary"
                rows={3}
                value={resume.summary}
                onChange={(e) => setResume({ ...resume, summary: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cv-experience">Experience</Label>
              <Textarea
                id="cv-experience"
                rows={6}
                value={resume.experience}
                onChange={(e) => setResume({ ...resume, experience: e.target.value })}
                placeholder={"Product Designer, Acme (2021–2024)\n- Led redesign of…"}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="cv-education">Education</Label>
                <Textarea
                  id="cv-education"
                  rows={4}
                  value={resume.education}
                  onChange={(e) => setResume({ ...resume, education: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cv-skills">Skills</Label>
                <Textarea
                  id="cv-skills"
                  rows={4}
                  value={resume.skills}
                  onChange={(e) => setResume({ ...resume, skills: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
              <span className="text-sm">Let AI polish the wording</span>
              <Switch checked={resumePolish} onCheckedChange={setResumePolish} />
            </div>
            <AttachBar tool="resume" files={files} onChange={setFiles} disabled={busy} />
            <div className="flex items-center gap-3">
              <Button
                disabled={busy || resume.fullName.trim().length < 2}
                onClick={() =>
                  void run("Building your resume…", async () =>
                    (await generateStudioResume({
                      data: {
                        idToken: await idToken(),
                        ...resume,
                        polish: resumePolish,
                        attachments: payloadFiles,
                      },
                    })) as Generation,
                  )
                }
              >
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Generate resume PDF
              </Button>
              <Price credits={prices["resume"]} />
            </div>
          </div>
        )}

        {tool === "document" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="doc-title">Title</Label>
                <Input
                  id="doc-title"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Employee Handbook"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="doc-format">File type</Label>
                <select
                  id="doc-format"
                  value={docFormat}
                  onChange={(e) => setDocFormat(e.target.value)}
                  className="h-9 w-full rounded-md border border-border/60 bg-background px-3 text-sm"
                >
                  <option value="pdf">PDF</option>
                  <option value="docx">Word (DOCX)</option>
                  <option value="html">Web page (HTML)</option>
                  <option value="csv">Spreadsheet (CSV)</option>
                  <option value="txt">Plain text (TXT)</option>
                  <option value="md">Markdown (MD)</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="doc-content">Content or brief</Label>
              <Textarea
                id="doc-content"
                rows={7}
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
              <span className="text-sm">Let AI write and structure it</span>
              <Switch checked={docExpand} onCheckedChange={setDocExpand} />
            </div>
            <AttachBar tool="document" files={files} onChange={setFiles} disabled={busy} />
            <div className="flex items-center gap-3">
              <Button
                disabled={busy || docTitle.trim().length < 2}
                onClick={() =>
                  void run("Generating your file…", async () =>
                    (await generateStudioDocument({
                      data: {
                        idToken: await idToken(),
                        title: docTitle,
                        content: docContent,
                        format: docFormat as "pdf",
                        expand: docExpand,
                        attachments: payloadFiles,
                      },
                    })) as Generation,
                  )
                }
              >
                {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Generate file
              </Button>
              <Price credits={prices[docFormat === "pdf" ? "pdf" : "social-post"]} />
            </div>
          </div>
        )}

        {busy && status && (
          <div className="mt-5 flex items-center gap-2 rounded-lg border border-neon/30 bg-neon/5 px-3 py-2 text-sm">
            <Loader2 className="size-4 animate-spin text-neon" />
            {status}
          </div>
        )}

        {result && <ResultPreview item={result} />}
      </div>

      {/* History */}
      <div className="mt-8">
        <div className="mb-3 flex items-center gap-2">
          <History className="size-4 text-neon" />
          <h2 className="text-lg font-semibold">Your generations</h2>
        </div>
        {history.length === 0 ? (
          <p className="rounded-xl border border-border/60 bg-card/40 p-4 text-sm text-muted-foreground">
            Nothing yet — everything you generate is saved here with a download link.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => (
              <div key={item.id} className="rounded-xl border border-border/60 bg-card/50 p-3">
                {item.kind === "image" && (
                  <img
                    src={item.url}
                    alt={item.title}
                    loading="lazy"
                    className="mb-2 h-36 w-full rounded-lg object-cover"
                  />
                )}
                {item.kind === "video" && (
                  <video src={item.url} controls className="mb-2 h-36 w-full rounded-lg" />
                )}
                {item.kind === "music" && <audio src={item.url} controls className="mb-2 w-full" />}
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {[
                    item.kind.toUpperCase(),
                    item.option,
                    formatSize(item.sizeBytes),
                    item.createdAt ? new Date(item.createdAt).toLocaleString() : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <Button asChild size="sm" variant="secondary" className="mt-2 w-full">
                  <a href={downloadUrl(item)} download={item.fileName}>
                    <Download className="mr-1.5 size-4" /> Download
                  </a>
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}