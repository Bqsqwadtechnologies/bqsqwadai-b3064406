import { useCallback, useEffect, useRef, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { Loader2, Scissors, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import {
  checkStudioVideoEdit,
  createVideoUploadTarget,
  registerVideoSource,
  startStudioVideoEdit,
} from "@/lib/studio.functions";
import {
  formatClock,
  formatFileSize,
  isAcceptedVideoType,
  videoEditingCost,
  videoEditingRate,
  VIDEO_EDIT_RATES,
  VIDEO_EDIT_MAX_BYTES,
  VIDEO_EDIT_MAX_SECONDS,
  VIDEO_EDIT_QUALITY_IDS,
  VIDEO_EDIT_QUALITY_LABEL,
  VIDEO_EDIT_QUALITY_NOTE,
  type EditQuality,
} from "@/lib/video-edit-pricing";
import { usePublicConfig } from "@/lib/use-public-config";
import {
  AttachBar,
  errorMessage,
  idToken,
  type Attachment,
  type Generation,
} from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";

type EditOperation =
  | "replace-background-text"
  | "replace-background-video"
  | "generate-background"
  | "remove-object"
  | "enhance-scene"
  | "auto-edit";

const EDIT_OPS: Array<{
  id: EditOperation;
  label: string;
  note: string;
  needsDetail?: boolean;
  needsBgFile?: boolean;
}> = [
  {
    id: "replace-background-text",
    label: "Replace background (describe it)",
    note: "Keep your subject, swap the surroundings",
    needsDetail: true,
  },
  {
    id: "replace-background-video",
    label: "Replace background (upload one)",
    note: "Use your own background image or clip",
    needsBgFile: true,
  },
  {
    id: "generate-background",
    label: "Generate a new background",
    note: "A fresh AI-built scene behind your subject",
    needsDetail: true,
  },
  {
    id: "remove-object",
    label: "Remove an object",
    note: "Clean out something you don't want",
    needsDetail: true,
  },
  { id: "enhance-scene", label: "Enhance scene", note: "Sharper detail, colour and lighting" },
  { id: "auto-edit", label: "Auto edit", note: "Let BQ Sqwad AI choose the improvements" },
];

/** One reference frame per 8 seconds — matches the server's processing passes. */
const FRAME_EVERY = 8;
const MAX_FRAMES = 40;

/** An active edit survives reloads and app switches. */
const ACTIVE_EDIT_KEY = "bq.studio.videoEditJob";

type SourceInfo = {
  sourceId: string;
  name: string;
  seconds: number;
  durationLabel: string;
  sizeBytes: number;
  resolution: string;
  frames: string[];
  posterUrl: string;
  /** Local object URL of the exact file the user chose, for real playback. */
  previewUrl: string;
};

/** Read the duration, size and a reference frame every few seconds, in-browser. */
async function extractFrames(
  file: File,
  onProgress: (ratio: number) => void,
): Promise<{ seconds: number; width: number; height: number; frames: string[] }> {
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(new Error(`Could not read ${file.name}. Please try an MP4, MOV or WebM file.`));
    });
    const seconds = Math.max(1, Math.round(video.duration || 1));
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("This video has no readable duration. Please try another file.");
    }
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    const count = Math.min(MAX_FRAMES, Math.max(1, Math.ceil(seconds / FRAME_EVERY)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(1280, width || 1280);
    canvas.height = Math.round(canvas.width * ((height || 720) / (width || 1280)));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not read frames from this video.");
    const frames: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const at = Math.min(seconds - 0.1, index * FRAME_EVERY + FRAME_EVERY / 2);
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = Math.max(0, at);
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL("image/jpeg", 0.72));
      onProgress((index + 1) / count);
    }
    return { seconds, width, height, frames };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Upload straight to managed storage with real byte-by-byte progress. */
function uploadWithProgress(
  url: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url, true);
    // signed Supabase PUT requests do NOT take an Authorization header
    // they use the token in the query string 't' which I added to the URL.
    request.setRequestHeader("content-type", file.type || "video/mp4");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else {
        let message = `Upload failed (${request.status}). Please try again.`;
        try {
          const payload = JSON.parse(request.responseText) as { error?: string };
          if (payload.error) message = payload.error;
        } catch {
          if (request.responseText?.trim()) message = request.responseText.slice(0, 240);
        }
        reject(new Error(message));
      }
    };
    request.onerror = () => reject(new Error("Upload failed. Please check your connection."));
    request.onabort = () => reject(new Error("Upload cancelled."));
    request.send(file);
  });
}

export function VideoEditPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, refresh: refreshCredits, ensureCredits, openUpgrade } = useCredits();
  const [quality, setQuality] = useState<EditQuality>("hd");
  const [operation, setOperation] = useState<EditOperation>("enhance-scene");
  const [detail, setDetail] = useState("");
  const [bgFile, setBgFile] = useState<Attachment[]>([]);

  const [source, setSource] = useState<SourceInfo | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState("");
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const player = useRef<HTMLVideoElement | null>(null);
  const previewUrlRef = useRef<string>("");

  useEffect(
    () => () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const editOp = EDIT_OPS.find((o) => o.id === operation)!;
  // Live, administrator-controlled editing rates — identical to the charge.
  const { videoEditRates, videoEditMaxSeconds } = usePublicConfig();
  const maxEditSeconds = videoEditMaxSeconds || VIDEO_EDIT_MAX_SECONDS;
  const rate = videoEditingRate(quality, videoEditRates);
  // Only the selected trim window is rendered, so only it is charged.
  const seconds = source ? Math.max(1, Math.round(trimEnd - trimStart)) : 0;
  const cost = source ? videoEditingCost(quality, seconds, videoEditRates) : 0;

  /** Keeps playback inside the selected trim window. */
  const onTimeUpdate = () => {
    const video = player.current;
    if (!video || !source) return;
    if (video.currentTime < trimStart - 0.25 || video.currentTime > trimEnd) {
      video.currentTime = trimStart;
    }
  };

  /* ------------------------------- upload ------------------------------- */

  const handleFile = async (file: File) => {
    if (!isAcceptedVideoType(file.type, file.name)) {
      toast.error("Please choose an MP4, MOV or WebM video.");
      return;
    }
    if (file.size > VIDEO_EDIT_MAX_BYTES) {
      toast.error(`That file is ${formatFileSize(file.size)} — the editor accepts up to 400 MB.`);
      return;
    }
    setSource(null);
    setUploadPercent(0);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = URL.createObjectURL(file);
    try {
      setUploadStage("Analysing video…");
      const analysed = await extractFrames(file, (ratio) =>
        setUploadPercent(Math.round(ratio * 10)),
      );
      if (analysed.seconds > maxEditSeconds) {
        throw new Error(
          `This video is ${formatClock(analysed.seconds)} long. The editor supports videos up to ${formatClock(maxEditSeconds)}.`,
        );
      }

      setUploadStage(`Uploading ${formatFileSize(file.size)}…`);
      const target = (await createVideoUploadTarget({
        data: {
          idToken: await idToken(),
          fileName: file.name,
          contentType: file.type || "video/mp4",
          sizeBytes: file.size,
        },
      })) as { sourceId: string; uploadUrl: string };
      await uploadWithProgress(target.uploadUrl, file, (percent) =>
        setUploadPercent(10 + Math.round(percent * 0.85)),
      );

      setUploadStage("Checking the upload…");
      setUploadPercent(97);
      const registered = (await registerVideoSource({
        data: {
          idToken: await idToken(),
          sourceId: target.sourceId,
          width: analysed.width || undefined,
          height: analysed.height || undefined,
          seconds: analysed.seconds || undefined,
        },
      })) as {
        sourceId: string;
        name: string;
        seconds: number;
        durationLabel: string;
        sizeBytes: number;
        resolution: string;
      };

      setSource({
        sourceId: registered.sourceId,
        name: registered.name,
        seconds: registered.seconds,
        durationLabel: registered.durationLabel,
        sizeBytes: registered.sizeBytes,
        resolution: registered.resolution,
        frames: analysed.frames,
        posterUrl: analysed.frames[0] ?? "",
        previewUrl: previewUrlRef.current,
      });
      setTrimStart(0);
      setTrimEnd(Math.max(1, Math.round(registered.seconds || analysed.seconds || 1)));
      setUploadPercent(100);
      setUploadStage("Ready to edit");
    } catch (error) {
      setUploadPercent(null);
      setUploadStage("");
      toast.error(errorMessage(error));
    }
  };

  /* -------------------------------- job -------------------------------- */

  const finish = useCallback(
    async (record: Generation, info: { seconds: number; notice: string | null }) => {
      try {
        window.localStorage.removeItem(ACTIVE_EDIT_KEY);
      } catch {
        /* storage blocked */
      }
      setProgress(100);
      setStageLabel("Complete");
      onGenerated(record);
      setBusy(false);
      trackEvent("video_edit_completed", { seconds: Math.round(info.seconds) });
      await refreshCredits();
      toast.success(`Edited video ready (${formatClock(info.seconds)}) — preview and download it.`);
      if (info.notice) toast.info(info.notice);
    },
    [onGenerated, refreshCredits],
  );

  const fail = useCallback(
    async (message: string, refunded: boolean) => {
      try {
        window.localStorage.removeItem(ACTIVE_EDIT_KEY);
      } catch {
        /* storage blocked */
      }
      setBusy(false);
      setProgress(0);
      setStageLabel("");
      await refreshCredits();
      toast.error(refunded ? `${message} Your credits were returned.` : message);
    },
    [refreshCredits],
  );

  const poll = useCallback(
    async (jobId: string, attempt: number) => {
      try {
        const res = (await checkStudioVideoEdit({
          data: { idToken: await idToken(), jobId },
        })) as
          | {
              status: "processing";
              stageLabel: string;
              progress: number;
              elapsedSeconds: number;
              etaSeconds: number | null;
            }
          | { status: "failed"; message: string; refunded: boolean }
          | { status: "ready"; record: Generation; seconds: number; notice: string | null };
        if (res.status === "ready") {
          await finish(res.record, { seconds: res.seconds, notice: res.notice });
          return;
        }
        if (res.status === "failed") {
          await fail(res.message, res.refunded);
          return;
        }
        setProgress(res.progress);
        setStageLabel(
          `${res.stageLabel} · ${res.progress}%` +
            (res.etaSeconds !== null ? ` · about ${formatClock(res.etaSeconds)} left` : ""),
        );
        if (attempt > 400) {
          await fail("This edit is taking unusually long. Check your history shortly.", false);
          return;
        }
        pollTimer.current = setTimeout(() => void poll(jobId, attempt + 1), 5000);
      } catch (error) {
        setStageLabel(`Reconnecting… (${errorMessage(error)})`);
        pollTimer.current = setTimeout(() => void poll(jobId, attempt + 1), 8000);
      }
    },
    [fail, finish],
  );

  // An edit keeps running on our servers — pick an unfinished one back up.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    let jobId: string | null = null;
    try {
      jobId = window.localStorage.getItem(ACTIVE_EDIT_KEY);
    } catch {
      jobId = null;
    }
    if (!jobId) return;
    resumed.current = true;
    setBusy(true);
    setStageLabel("Reconnecting to your edit…");
    void poll(jobId, 1);
  }, [poll]);

  const canSubmit =
    Boolean(source) &&
    !busy &&
    (!editOp.needsDetail || detail.trim().length > 0) &&
    (!editOp.needsBgFile || bgFile.length > 0);

  const submit = async () => {
    if (!source) return;
    setBusy(true);
    setProgress(2);
    setStageLabel("Preparing your edit…");
    try {
      const { jobId } = (await startStudioVideoEdit({
        data: {
          idToken: await idToken(),
          sourceId: source.sourceId,
          operation,
          detail,
          quality,
          requestId: `${source.sourceId}-${operation}-${quality}-${Math.round(trimStart)}-${Math.round(trimEnd)}`,
          // The exact window the admin selected in the player, so the server
          // charges and renders exactly the selected seconds.
          trimStart: Math.max(0, Math.round(trimStart)),
          trimEnd: Math.max(1, Math.round(trimEnd)),
          frames: source.frames.map((dataUrl, index) => ({
            name: `frame-${index}.jpg`,
            mimeType: "image/jpeg",
            dataUrl,
          })),
          ...(bgFile[0]
            ? {
                backgroundFrame: {
                  name: bgFile[0].name,
                  mimeType: bgFile[0].mimeType,
                  dataUrl: bgFile[0].dataUrl,
                },
              }
            : {}),
        },
      })) as { jobId: string };
      trackEvent("video_edit_started", {
        quality,
        operation,
        seconds: Math.round(source.seconds ?? 0),
      });
      try {
        window.localStorage.setItem(ACTIVE_EDIT_KEY, jobId);
      } catch {
        /* storage blocked */
      }
      setConfirmOpen(false);
      await refreshCredits();
      setStageLabel("Preparing video…");
      pollTimer.current = setTimeout(() => void poll(jobId, 1), 4000);
    } catch (error) {
      setConfirmOpen(false);
      setBusy(false);
      setProgress(0);
      setStageLabel("");
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">AI Video Editor</h3>
        <p className="text-xs text-muted-foreground">
          Edit a video you already have — up to {formatClock(maxEditSeconds)} long and 400 MB. We
          read the exact length from your file, so you are only charged for the video you actually
          upload.
        </p>
      </div>

      {/* ------------------------------ upload ------------------------------ */}
      <div className="space-y-2">
        <Label>Video to edit</Label>
        <input
          ref={fileInput}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void handleFile(file);
          }}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={busy || (uploadPercent !== null && uploadPercent < 100)}
          onClick={() => fileInput.current?.click()}
        >
          <Upload className="mr-1.5 size-4" />
          {source ? "Choose a different video" : "Choose video"}
        </Button>

        {uploadPercent !== null && (
          <div className="space-y-1" aria-live="polite">
            <Progress value={uploadPercent} />
            <p className="text-xs text-muted-foreground">
              {uploadStage} {uploadPercent}%
            </p>
          </div>
        )}

        {source && (
          <div className="space-y-3 rounded-lg border border-border/60 bg-card/60 p-3">
            {/* Real playback of the exact file that was uploaded. */}
            <video
              ref={player}
              src={source.previewUrl}
              poster={source.posterUrl || undefined}
              controls
              playsInline
              preload="metadata"
              onTimeUpdate={onTimeUpdate}
              onLoadedMetadata={() => {
                if (player.current) player.current.currentTime = trimStart;
              }}
              className="max-h-64 w-full rounded border border-border/60 bg-black"
            />
            <div className="text-xs">
              <p className="truncate text-sm font-medium">{source.name}</p>
              <p className="text-muted-foreground">
                {source.durationLabel} · {formatFileSize(source.sizeBytes)} · {source.resolution}
              </p>
            </div>

            {/* Trim window — the only part that is rendered and charged. */}
            <div className="space-y-2">
              <Label className="text-xs">
                Trim: {formatClock(Math.round(trimStart))} → {formatClock(Math.round(trimEnd))} (
                {seconds}s)
              </Label>
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.round(source.seconds) - 1)}
                step={1}
                value={Math.round(trimStart)}
                aria-label="Trim start"
                className="w-full"
                onChange={(e) => {
                  const next = Math.min(Number(e.target.value), trimEnd - 1);
                  setTrimStart(Math.max(0, next));
                  if (player.current) player.current.currentTime = Math.max(0, next);
                }}
              />
              <input
                type="range"
                min={1}
                max={Math.max(1, Math.round(source.seconds))}
                step={1}
                value={Math.round(trimEnd)}
                aria-label="Trim end"
                className="w-full"
                onChange={(e) => setTrimEnd(Math.max(trimStart + 1, Number(e.target.value)))}
              />
              <p className="text-muted-foreground text-xs">
                {seconds} seconds at {VIDEO_EDIT_RATES[quality]} credits/s will be charged.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ----------------------------- operation ---------------------------- */}
      <div className="space-y-2">
        <Label>What should we change?</Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EDIT_OPS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOperation(item.id)}
              aria-pressed={operation === item.id}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                operation === item.id
                  ? "border-neon/70 bg-neon/10 ring-1 ring-neon/50"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              <span className="block font-medium">{item.label}</span>
              <span className="block text-xs text-muted-foreground">{item.note}</span>
            </button>
          ))}
        </div>
      </div>

      {editOp.needsDetail && (
        <div className="space-y-2">
          <Label htmlFor="video-edit-detail">Describe it</Label>
          <Textarea
            id="video-edit-detail"
            rows={3}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="e.g. a busy city street at night, neon reflections on wet tarmac"
          />
        </div>
      )}

      {editOp.needsBgFile && (
        <div className="space-y-2">
          <Label>Background reference</Label>
          <AttachBar
            accept="image/*"
            hint="Upload an image showing the background you want."
            files={bgFile}
            onChange={setBgFile}
            disabled={busy}
            max={1}
          />
        </div>
      )}

      {/* ------------------------------ quality ----------------------------- */}
      <div className="space-y-2">
        <Label>Editing quality</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {VIDEO_EDIT_QUALITY_IDS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuality(q)}
              aria-pressed={quality === q}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                quality === q
                  ? "border-neon/70 bg-neon/10 ring-1 ring-neon/50"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              <span className="block font-semibold">{VIDEO_EDIT_QUALITY_LABEL[q]}</span>
              <span className="block text-xs text-neon">
                {videoEditingRate(q, videoEditRates)} credits/sec
              </span>
              <span className="block text-xs text-muted-foreground">
                {VIDEO_EDIT_QUALITY_NOTE[q]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* --------------------------- cost estimate -------------------------- */}
      <div
        className="space-y-1 rounded-lg border border-neon/30 bg-neon/5 p-3 text-sm"
        aria-live="polite"
      >
        <div className="flex justify-between">
          <span className="text-muted-foreground">Video length</span>
          <span className="font-medium">
            {source ? `${source.durationLabel} (${seconds}s)` : "Upload a video"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Editing rate</span>
          <span className="font-medium">
            {rate} credits/sec · {VIDEO_EDIT_QUALITY_LABEL[quality]}
          </span>
        </div>
        <div className="flex justify-between border-t border-border/50 pt-1">
          <span className="text-muted-foreground">Estimated cost</span>
          <span className="font-semibold text-neon">{source ? `${cost} credits` : "—"}</span>
        </div>
        {source && creditTotal !== null && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {creditTotal < cost ? "Your balance" : "Remaining after editing"}
            </span>
            <span className={creditTotal < cost ? "font-medium text-destructive" : "font-medium"}>
              {creditTotal < cost
                ? `${creditTotal} credits`
                : `${Math.round((creditTotal - cost) * 100) / 100} credits`}
            </span>
          </div>
        )}
        {source && creditTotal !== null && creditTotal < cost && (
          <p className="text-xs text-destructive">
            Insufficient credits — this edit requires {cost} credits, but you have {creditTotal}{" "}
            credits.
          </p>
        )}
      </div>

      <Button
        disabled={!canSubmit}
        onClick={() => {
          if (!source) return;
          if (!ensureCredits(cost)) return;
          setConfirmOpen(true);
        }}
      >
        {busy ? (
          <Loader2 className="mr-2 size-4 animate-spin" />
        ) : (
          <Scissors className="mr-2 size-4" />
        )}
        Edit video
      </Button>

      {busy && (
        <div
          className="space-y-2 rounded-lg border border-neon/30 bg-neon/5 p-3"
          aria-live="polite"
        >
          <Progress value={progress} />
          <p className="flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin text-neon" />
            {stageLabel || "Working on your edit…"}
          </p>
          <p className="text-xs text-muted-foreground">
            You can leave this page — the edit keeps running on our servers and continues from where
            it left off when you return.
          </p>
        </div>
      )}

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title={editOp.label}
        quality={`${VIDEO_EDIT_QUALITY_LABEL[quality]} · ${rate} credits/sec`}
        duration={source ? `${source.durationLabel} (${seconds}s)` : ""}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(
              `Insufficient credits — this edit requires ${cost} credits, but you have ${creditTotal} credits.`,
            );
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
