/**
 * Admin → AI services → Video Training.
 *
 * Long approved videos (1h30, 2h+) are sliced in the browser and uploaded slice
 * by slice to secure storage, then the server drives the pipeline one bounded
 * step at a time. Nothing here is simulated: every percentage comes from a real
 * slice count or a real server stage, and a failure shows the provider's reason.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  FileVideo,
  Loader2,
  MessageSquare,
  RefreshCw,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  advanceAdminVideoTraining,
  approveAdminVideoTraining,
  beginAdminVideoTraining,
  completeAdminVideoUpload,
  confirmAdminVideoPart,
  deleteAdminVideoTraining,
  getAdminVideoPartUrl,
  getAdminVideoTraining,
  getAdminVideoTrainingDetail,
  getAdminVideoTrainingSettings,
  rejectAdminVideoTraining,
  retryAdminVideoTraining,
  runAdminVideoTrainingWorker,
  saveAdminVideoTrainingSettings,
} from "@/lib/video-training.functions";
import { testAdminAgent } from "@/lib/agent-lab.functions";

type Overview = Awaited<ReturnType<typeof getAdminVideoTraining>>;
type Record_ = Overview["videos"][number];
type Detail = Awaited<ReturnType<typeof getAdminVideoTrainingDetail>>;
type Settings = Awaited<ReturnType<typeof getAdminVideoTrainingSettings>>;


const TERMINAL: Record_["status"][] = ["analyzed", "trained", "rejected", "failed"];

function bytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024).toFixed(0)} KB`;
}

function duration(seconds: number): string {
  if (!seconds) return "unknown";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  return h ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
}

/** Reads duration from metadata only — the file itself is never buffered. */
function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    const done = (value: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(value) ? value : 0);
    };
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(0);
    video.src = url;
  });
}

export function AdminVideoTraining() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileSeconds, setFileSeconds] = useState(0);
  const [queue, setQueue] = useState<File[]>([]);
  const [upload, setUpload] = useState<{ id: string; done: number; total: number } | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string>("");
  const [settings, setSettings] = useState<Settings | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const polling = useRef<Set<string>>(new Set());

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in as an administrator first.");
    return user.getIdToken();
  };

  const load = useCallback(async () => {
    try {
      const idToken = await token();
      const [overview, config] = await Promise.all([
        getAdminVideoTraining({ data: { idToken } }),
        getAdminVideoTrainingSettings({ data: { idToken } }).catch(() => null),
      ]);
      setData(overview);
      if (config) setSettings(config);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load video training.");
    } finally {
      setLoading(false);
    }
  }, []);

  const patchSettings = useCallback(
    async (values: Partial<Omit<Settings, "updatedAt">>) => {
      if (!settings) return;
      const next = { ...settings, ...values };
      setSettings(next);
      try {
        const idToken = await token();
        const saved = await saveAdminVideoTrainingSettings({
          data: {
            idToken,
            autoApprove: next.autoApprove,
            minTranscriptChars: next.minTranscriptChars,
            minQaPairs: next.minQaPairs,
            maxAutoPerRun: next.maxAutoPerRun,
            backgroundProcessing: next.backgroundProcessing,
          },
        });
        setSettings(saved);
      } catch (error) {
        setSettings(settings);
        toast.error(error instanceof Error ? error.message : "Could not save the settings.");
      }
    },
    [settings],
  );

  const runWorker = useCallback(async () => {
    setBusy("worker");
    try {
      const idToken = await token();
      const result = await runAdminVideoTrainingWorker({ data: { idToken } });
      toast.success(
        result.ran
          ? `Worker advanced ${result.advanced.length} job(s)${
              result.autoApproved.length ? `, auto-processed ${result.autoApproved.length}` : ""
            }.`
          : result.note,
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The worker run failed.");
    } finally {
      setBusy(null);
    }
  }, [load]);


  useEffect(() => {
    void load();
  }, [load]);

  /** Drives the server pipeline one step at a time until it needs a decision. */
  const runPipeline = useCallback(
    async (id: string) => {
      if (polling.current.has(id)) return;
      polling.current.add(id);
      try {
        for (let step = 0; step < 400; step += 1) {
          const idToken = await token();
          const record = await advanceAdminVideoTraining({ data: { idToken, id } });
          setData((prev) =>
            prev
              ? { ...prev, videos: prev.videos.map((v) => (v.id === id ? record : v)) }
              : prev,
          );
          if (TERMINAL.includes(record.status)) {
            if (record.status === "failed") toast.error(record.error);
            else if (record.status === "analyzed") toast.success("Analysis complete — review and approve.");
            break;
          }
          await new Promise((r) => setTimeout(r, record.status === "processing" ? 4000 : 400));
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "The pipeline stopped.");
      } finally {
        polling.current.delete(id);
        void load();
      }
    },
    [load],
  );

  const pickFile = async (next: File | null) => {
    setFile(next);
    setFileSeconds(0);
    if (!next) return;
    if (!next.type.startsWith("video/")) {
      toast.error("Choose a video file.");
      setFile(null);
      return;
    }
    setFileSeconds(await readDuration(next));
    if (!title.trim()) setTitle(next.name.replace(/\.[^.]+$/, ""));
  };

  /** Bulk selection: the first video is uploaded now, the rest queue behind it. */
  const pickFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("video/"));
    setQueue(files.slice(1));
    await pickFile(files[0] ?? null);
    if (files.length > 1) toast.success(`${files.length} videos queued — they upload one by one.`);
  };

  /** Slice-by-slice upload with per-slice retry; resumes from `fromIndex`. */
  const uploadSlices = async (record: Record_, source: File, fromIndex: number) => {
    setUpload({ id: record.id, done: fromIndex, total: record.partCount });
    for (let index = fromIndex; index < record.partCount; index += 1) {
      const start = index * record.partSize;
      const slice = source.slice(start, Math.min(start + record.partSize, source.size));
      let lastError = "";
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt += 1) {
        try {
          const idToken = await token();
          const { url } = await getAdminVideoPartUrl({
            data: { idToken, id: record.id, index },
          });
          const res = await fetch(url, {
            method: "PUT",
            headers: { "content-type": source.type || "video/mp4", "x-upsert": "true" },
            body: slice,
          });
          if (!res.ok) throw new Error(`Storage refused slice ${index + 1} (${res.status}).`);
          await confirmAdminVideoPart({ data: { idToken, id: record.id, index } });
          ok = true;
        } catch (error) {
          lastError = error instanceof Error ? error.message : "Upload failed.";
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      }
      if (!ok) {
        setUpload(null);
        toast.error(`${lastError} Use Resume to continue from slice ${index + 1}.`);
        await load();
        return false;
      }
      setUpload({ id: record.id, done: index + 1, total: record.partCount });
    }
    setUpload(null);
    return true;
  };

  /** Uploads one video end-to-end and starts its pipeline. */
  const uploadOne = async (source: File, label: string, seconds: number) => {
    const idToken = await token();
    const record = await beginAdminVideoTraining({
      data: {
        idToken,
        title: label.trim() || source.name,
        fileName: source.name,
        mimeType: source.type,
        sizeBytes: source.size,
        seconds,
      },
    });
    setData((prev) => (prev ? { ...prev, videos: [record, ...prev.videos] } : prev));
    const uploaded = await uploadSlices(record, source, 0);
    if (!uploaded) return false;
    const validated = await completeAdminVideoUpload({ data: { idToken, id: record.id } });
    if (validated.status !== "uploaded") {
      toast.error(validated.stage || validated.error);
      return false;
    }
    toast.success(`${record.title}: upload validated in secure storage. Processing…`);
    void runPipeline(record.id);
    return true;
  };

  const startUpload = async () => {
    if (!file) return;
    setBusy("upload");
    try {
      const ok = await uploadOne(file, title, fileSeconds);
      if (!ok) return;
      setFile(null);
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";

      // Bulk queue — each remaining video uploads after the previous one so
      // bandwidth and storage stay predictable.
      const pending = [...queue];
      setQueue([]);
      for (const next of pending) {
        const seconds = await readDuration(next);
        const done = await uploadOne(next, next.name.replace(/\.[^.]+$/, ""), seconds);
        if (!done) break;
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload could not start.");
    } finally {
      setBusy(null);
    }
  };

  const resume = async (record: Record_) => {
    const source = file;
    if (!source || source.size !== record.sizeBytes) {
      toast.error("Select the same video file again to resume this upload.");
      fileRef.current?.click();
      return;
    }
    setBusy(record.id);
    try {
      const idToken = await token();
      const ok = await uploadSlices(record, source, record.partsUploaded);
      if (!ok) return;
      const validated = await completeAdminVideoUpload({ data: { idToken, id: record.id } });
      if (validated.status === "uploaded") void runPipeline(record.id);
      else toast.error(validated.stage || validated.error);
    } finally {
      setBusy(null);
    }
  };

  const act = async (
    id: string,
    fn: typeof approveAdminVideoTraining,
    label: string,
  ) => {
    setBusy(id);
    try {
      const idToken = await token();
      const record = await fn({ data: { idToken, id } });
      setData((prev) =>
        prev ? { ...prev, videos: prev.videos.map((v) => (v.id === id ? record : v)) } : prev,
      );
      if (record.status === "failed") toast.error(record.error);
      else toast.success(`${label} complete.`);
      if (record.status === "uploaded" || record.status === "transcribing") void runPipeline(id);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `${label} failed.`);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    setBusy(id);
    try {
      const idToken = await token();
      await deleteAdminVideoTraining({ data: { idToken, id } });
      toast.success("Training video and everything it contributed were deleted.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setBusy(null);
    }
  };

  const openDetail = async (id: string) => {
    setBusy(id);
    try {
      const idToken = await token();
      setDetail(await getAdminVideoTrainingDetail({ data: { idToken, id } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the analysis.");
    } finally {
      setBusy(null);
    }
  };

  const ask = async () => {
    if (!question.trim()) return;
    setBusy("ask");
    setAnswer("");
    try {
      const idToken = await token();
      const res = await testAdminAgent({
        data: { idToken, prompt: question.trim(), allowWeb: false },
      });
      setAnswer(
        `${res.reply}\n\n— retrieved: ${
          res.used.map((u) => u.title).join(", ") || "nothing matched"
        } (coverage ${res.coverage}%)`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The Agent could not answer.");
    } finally {
      setBusy(null);
    }
  };

  const statusBadge = (record: Record_) => {
    if (record.status === "trained")
      return (
        <Badge className="gap-1 bg-emerald-500/15 text-emerald-300">
          <CheckCircle2 className="size-3" /> Trained
        </Badge>
      );
    if (record.status === "failed")
      return (
        <Badge className="gap-1 bg-red-500/15 text-red-300">
          <XCircle className="size-3" /> Failed
        </Badge>
      );
    if (record.status === "rejected")
      return <Badge variant="secondary">Rejected</Badge>;
    if (record.status === "analyzed")
      return (
        <Badge className="gap-1 bg-amber-500/15 text-amber-300">
          <Clock className="size-3" /> Awaiting approval
        </Badge>
      );
    return (
      <Badge className="gap-1 bg-sky-500/15 text-sky-300">
        <Loader2 className="size-3 animate-spin" /> {record.stage || record.status}
      </Badge>
    );
  };

  return (
    <Card className="panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileVideo className="size-5" /> Video training — BQ Sqwad AI Agent
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">
          Approved videos of any length up to 2 GB (1h30, 2h+) are uploaded in 16 MB slices,
          transcribed and analysed, then turned into retrievable Agent knowledge. These videos are
          never sent to HeyGen and never train any third-party avatar product, and no foundation
          model is fine-tuned.
        </p>

        <div className="rounded-lg border border-border/60 p-4 text-sm">
          <p className="font-medium">Transcription &amp; analysis provider</p>
          <p className="text-muted-foreground">{data?.analysisProvider ?? "Checking…"}</p>
          {data && !data.analysisConfigured && (
            <p className="mt-2 flex items-center gap-2 text-amber-300">
              <AlertTriangle className="size-4" /> No video understanding credential is configured,
              so uploads cannot be processed.
            </p>
          )}
        </div>

        {/* Background processing + auto-approval */}
        <div className="space-y-3 rounded-lg border border-border/60 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Background processing &amp; auto-approval</p>
            <Button size="sm" variant="outline" disabled={busy === "worker"} onClick={() => void runWorker()}>
              {busy === "worker" ? "Running…" : "Run worker now"}
            </Button>
          </div>
          <p className="text-muted-foreground">
            Processing runs on the server, so long videos keep advancing after you close this page or
            sign out. The scheduled worker advances every active job one bounded step per run.
          </p>
          {settings ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.backgroundProcessing}
                  onChange={(e) => void patchSettings({ backgroundProcessing: e.target.checked })}
                />
                <span>Keep processing in the background</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.autoApprove}
                  onChange={(e) => void patchSettings({ autoApprove: e.target.checked })}
                />
                <span>Auto-approve analysed videos that pass the thresholds</span>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Minimum transcript characters</span>
                <Input
                  type="number"
                  min={0}
                  value={settings.minTranscriptChars}
                  onChange={(e) =>
                    setSettings({ ...settings, minTranscriptChars: Number(e.target.value) || 0 })
                  }
                  onBlur={() => void patchSettings({ minTranscriptChars: settings.minTranscriptChars })}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Minimum Q&amp;A pairs</span>
                <Input
                  type="number"
                  min={0}
                  value={settings.minQaPairs}
                  onChange={(e) => setSettings({ ...settings, minQaPairs: Number(e.target.value) || 0 })}
                  onBlur={() => void patchSettings({ minQaPairs: settings.minQaPairs })}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">Auto-approvals per worker run</span>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.maxAutoPerRun}
                  onChange={(e) =>
                    setSettings({ ...settings, maxAutoPerRun: Number(e.target.value) || 1 })
                  }
                  onBlur={() => void patchSettings({ maxAutoPerRun: settings.maxAutoPerRun })}
                />
              </label>
            </div>
          ) : (
            <p className="text-muted-foreground">Loading settings…</p>
          )}
          <p className="text-xs text-muted-foreground">
            Auto-approval still runs the full regression gate: a candidate that scores below the
            deployed Agent is rejected and the live knowledge layer is left untouched.
          </p>
        </div>



        {/* Upload */}
        <div className="space-y-3 rounded-lg border border-border/60 p-4">
          <Input
            ref={fileRef}
            type="file"
            accept="video/*"
            multiple
            onChange={(e) => void pickFiles(e.target.files)}
          />
          {file && (
            <p className="text-sm text-muted-foreground">
              {file.name} · {bytes(file.size)} · {duration(fileSeconds)} ·{" "}
              {Math.ceil(file.size / (data?.partSize ?? 16 * 1024 * 1024))} slices
            </p>
          )}
          {queue.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {queue.length} more video{queue.length === 1 ? "" : "s"} queued:{" "}
              {queue.map((f) => f.name).join(", ")}
            </p>
          )}
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Training title (how the Agent will refer to this video)"
          />
          {upload && (
            <div className="space-y-1">
              <div className="h-2 overflow-hidden rounded bg-muted">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${Math.round((upload.done / upload.total) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Uploading slice {upload.done} of {upload.total} —{" "}
                {Math.round((upload.done / upload.total) * 100)}%
              </p>
            </div>
          )}
          <Button
            onClick={() => void startUpload()}
            disabled={!file || busy === "upload" || !data?.analysisConfigured}
            className="gap-2"
          >
            {busy === "upload" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            Upload &amp; process
          </Button>
        </div>

        {/* History */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">
              Training history{" "}
              <span className="text-muted-foreground">
                ({data?.trained ?? 0} trained · {data?.failed ?? 0} failed ·{" "}
                {data?.videoKnowledgeEntries ?? 0} knowledge entries)
              </span>
            </p>
            <Button size="sm" variant="silver" onClick={() => void load()} className="gap-2">
              <RefreshCw className="size-4" /> Refresh
            </Button>
          </div>

          {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!loading && (data?.videos.length ?? 0) === 0 && (
            <p className="text-sm text-muted-foreground">No training videos yet.</p>
          )}

          {data?.videos.map((record) => (
            <div key={record.id} className="space-y-2 rounded-lg border border-border/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{record.title}</p>
                {statusBadge(record)}
              </div>
              <p className="text-xs text-muted-foreground">
                {bytes(record.sizeBytes)} · {duration(record.seconds)} · upload{" "}
                {record.uploadProgress}% · processing {record.processProgress}% · transcript{" "}
                {record.transcriptChars.toLocaleString()} chars · dataset {record.datasetEntries}{" "}
                entries · {record.qaPairs} Q&amp;A
                {record.version ? ` · Agent v${record.version}` : ""}
                {record.evalBefore !== null || record.evalAfter !== null
                  ? ` · evaluation ${record.evalBefore ?? "–"}% → ${record.evalAfter ?? "–"}%`
                  : ""}
              </p>
              {record.topics.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {record.topics.map((topic) => (
                    <Badge key={topic} variant="secondary" className="text-xs">
                      {topic}
                    </Badge>
                  ))}
                </div>
              )}
              {record.error && <p className="text-xs text-red-300">{record.error}</p>}
              <div className="flex flex-wrap gap-2">
                {record.status === "analyzed" && (
                  <>
                    <Button
                      size="sm"
                      disabled={busy === record.id}
                      onClick={() => void act(record.id, approveAdminVideoTraining, "Training")}
                    >
                      Approve &amp; train
                    </Button>
                    <Button
                      size="sm"
                      variant="silver"
                      disabled={busy === record.id}
                      onClick={() => void act(record.id, rejectAdminVideoTraining, "Rejection")}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {record.status === "uploading" && (
                  <Button size="sm" variant="silver" onClick={() => void resume(record)}>
                    Resume upload
                  </Button>
                )}
                {["transferring", "processing", "transcribing", "uploaded"].includes(
                  record.status,
                ) && (
                  <Button size="sm" variant="silver" onClick={() => void runPipeline(record.id)}>
                    Continue processing
                  </Button>
                )}
                {record.status === "failed" && (
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy === record.id}
                    onClick={() => void act(record.id, retryAdminVideoTraining, "Retry")}
                  >
                    Retry
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="silver"
                  className="gap-1"
                  disabled={busy === record.id}
                  onClick={() => void openDetail(record.id)}
                >
                  <Database className="size-4" /> Transcript &amp; analysis
                </Button>
                <Button
                  size="sm"
                  variant="silver"
                  className="gap-1"
                  disabled={busy === record.id}
                  onClick={() => void remove(record.id)}
                >
                  <Trash2 className="size-4" /> Delete
                </Button>
              </div>
            </div>
          ))}
        </div>

        {detail && (
          <div className="space-y-3 rounded-lg border border-border/60 p-4">
            <div className="flex items-center justify-between">
              <p className="font-medium">{detail.record.title} — extracted content</p>
              <Button size="sm" variant="silver" onClick={() => setDetail(null)}>
                Close
              </Button>
            </div>
            {detail.analysis.summary && <p className="text-sm">{detail.analysis.summary}</p>}
            {detail.analysis.facts.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Key facts</p>
                <ul className="list-disc pl-5 text-sm">
                  {detail.analysis.facts.slice(0, 12).map((fact, i) => (
                    <li key={i}>{fact}</li>
                  ))}
                </ul>
              </div>
            )}
            {detail.analysis.qa.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Questions &amp; answers</p>
                <ul className="space-y-1 text-sm">
                  {detail.analysis.qa.slice(0, 8).map((pair, i) => (
                    <li key={i}>
                      <span className="font-medium">Q:</span> {pair.question}
                      <br />
                      <span className="font-medium">A:</span> {pair.answer}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {detail.analysis.scenes.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground">Scenes</p>
                <ul className="text-sm">
                  {detail.analysis.scenes.slice(0, 10).map((scene, i) => (
                    <li key={i}>
                      [{scene.start}–{scene.end}] {scene.description}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {detail.transcript && (
              <Textarea readOnly value={detail.transcript} className="h-48 font-mono text-xs" />
            )}
          </div>
        )}

        {/* Verification */}
        <div className="space-y-2 rounded-lg border border-border/60 p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <MessageSquare className="size-4" /> Verify retrieval — ask the Agent about a trained
            video
          </p>
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. What did the training video say about refunds?"
          />
          <Button size="sm" onClick={() => void ask()} disabled={busy === "ask" || !question.trim()}>
            {busy === "ask" ? <Loader2 className="size-4 animate-spin" /> : "Ask the Agent"}
          </Button>
          {answer && <Textarea readOnly value={answer} className="h-40 text-sm" />}
        </div>
      </CardContent>
    </Card>
  );
}
