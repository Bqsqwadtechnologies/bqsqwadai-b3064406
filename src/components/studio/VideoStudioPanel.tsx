import { useCallback, useEffect, useRef, useState } from "react";
import { Film, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import {
  checkStudioVideo,
  getStudioVideoModels,
  startStudioVideo,
} from "@/lib/studio.functions";
import type { VideoQualityTier } from "@/lib/video-pricing";
import { creditsToUsd, MAX_VIDEO_PROMPT_CHARS, type PublicVideoModel } from "@/lib/video-models";
import {
  formatVideoDuration,
  shortVideoDuration,
  videoDurationOptions,
  videoGenerationCost,
  videoQualityRate,
  VIDEO_QUALITY_TIER_IDS,
  VIDEO_QUALITY_TIER_LABEL,
  VIDEO_QUALITY_TIER_NOTE,
  VIDEO_MAX_GENERATION_SECONDS,
} from "@/lib/video-pricing";
import {
  AttachBar,
  errorMessage,
  idToken,
  type Attachment,
  type Generation,
} from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";
import { AvatarVideoPanel } from "@/components/studio/AvatarVideoPanel";
import { VideoEditPanel } from "@/components/studio/VideoEditPanel";

type Mode = "generate" | "avatar" | "edit";

/** Durations BQ can actually render today — derived from the central config. */
const DURATION_OPTIONS = videoDurationOptions(VIDEO_MAX_GENERATION_SECONDS);

/** Active render jobs survive reloads and app switches. */
const ACTIVE_JOB_KEY = "bq.studio.videoJob";

function rememberJob(jobId: string) {
  try {
    window.localStorage.setItem(ACTIVE_JOB_KEY, jobId);
  } catch {
    /* storage blocked */
  }
}

function forgetJob() {
  try {
    window.localStorage.removeItem(ACTIVE_JOB_KEY);
  } catch {
    /* storage blocked */
  }
}

function rememberedJob(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_JOB_KEY);
  } catch {
    return null;
  }
}

export function VideoStudioPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, refresh: refreshCredits, ensureCredits, openUpgrade } = useCredits();
  const [mode, setMode] = useState<Mode>("generate");
  const [quality, setQuality] = useState<VideoQualityTier>("hd");

  // Generate
  const [prompt, setPrompt] = useState("");
  const [models, setModels] = useState<PublicVideoModel[]>([]);
  const [modelId, setModelId] = useState<string>("");
  const [seconds, setSeconds] = useState(5);
  const [refImage, setRefImage] = useState<Attachment[]>([]);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getStudioVideoModels()
      .then((res) => {
        const list = (res as { models: PublicVideoModel[] }).models ?? [];
        setModels(list);
        // Duration and price come from the central video pricing config, never
        // from the model registry, so the UI can never advertise a length or a
        // price the server would not honour.
        const first = list[0];
        if (first) setModelId(first.id);
      })
      .catch(() => {});
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);


  const model = models.find((m) => m.id === modelId) ?? models[0];
  // Video generation price = selected quality rate x exact duration in seconds.
  const rate = videoQualityRate(quality);
  const cost = videoGenerationCost(quality, Math.max(1, seconds));

  const canSubmit = prompt.trim().length >= 3 && Boolean(model);

  const finish = useCallback(
    async (
      record: Generation,
      info?: { seconds?: number; hasAudio?: boolean; notice?: string | null },
    ) => {
      forgetJob();
      onGenerated(record);
      setBusy(false);
      setStatus("");
      await refreshCredits();
      const detail = [
        info?.seconds ? `${Math.round(info.seconds)}s` : null,
        info?.hasAudio === true ? "with audio" : info?.hasAudio === false ? "silent" : null,
      ]
        .filter(Boolean)
        .join(" · ");
      toast.success(`Video ready${detail ? ` (${detail})` : ""} — preview and download below.`);
      if (info?.notice) toast.info(info.notice);
    },
    [onGenerated, refreshCredits],
  );

  const fail = useCallback((error: unknown) => {
    forgetJob();
    setBusy(false);
    setStatus("");
    toast.error(errorMessage(error));
  }, []);

  const pollVideo = useCallback(
    async (jobId: string, attempt: number) => {
      try {
        const res = (await checkStudioVideo({ data: { idToken: await idToken(), jobId } })) as
          | { status: "pending"; phase?: string; progress?: number }
          | { status: "failed"; message: string }
          | {
              status: "ready";
              record: Generation;
              seconds?: number;
              hasAudio?: boolean;
              notice?: string | null;
            };
        if (res.status === "ready") {
          await finish(res.record, {
            ...(res.seconds === undefined ? {} : { seconds: res.seconds }),
            ...(res.hasAudio === undefined ? {} : { hasAudio: res.hasAudio }),
            notice: res.notice ?? null,
          });
          return;
        }
        if (res.status === "failed") {
          fail(new Error(res.message));
          return;
        }
        if (attempt > 150) {
          fail(
            new Error("The video is taking unusually long. Check your history in a few minutes."),
          );
          return;
        }
        const nearlyDone = typeof res.progress === "number" && res.progress >= 90;
        const phase = nearlyDone
          ? "Combining scenes, adding audio and finalising"
          : (res.phase ?? "Generating");
        setStatus(
          `${phase}${typeof res.progress === "number" ? ` — ${res.progress}%` : ""} · ${attempt * 5}s elapsed`,
        );
        pollTimer.current = setTimeout(() => void pollVideo(jobId, attempt + 1), 5000);
      } catch (error) {
        fail(error);
      }
    },
    [fail, finish],
  );

  // A render keeps running on our servers: pick an unfinished job back up.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    const jobId = rememberedJob();
    if (!jobId) return;
    resumed.current = true;
    setBusy(true);
    setStatus("Reconnecting to your video…");
    void pollVideo(jobId, 1);
  }, [pollVideo]);

  const openConfirm = () => {
    if (!canSubmit) return;
    if (!ensureCredits(cost)) return;
    setConfirmOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    setStatus("Preparing your video…");
    try {
      {
        setStatus("Uploading assets…");
        const { jobId, notice } = (await startStudioVideo({
          data: {
            idToken: await idToken(),
            prompt,
            quality,
            seconds,
            modelId: model?.id,
            // Normal AI video: never route through the presenter/avatar engine.
            presenter: false,
            requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
            attachments: refImage.map(({ name, mimeType, dataUrl }) => ({
              name,
              mimeType,
              dataUrl,
            })),
          },
        })) as { jobId: string; notice?: string | null };
        await refreshCredits();
        setConfirmOpen(false);
        rememberJob(jobId);
        setStatus(notice ?? "Queued — your video is in the render queue…");
        pollTimer.current = setTimeout(() => void pollVideo(jobId, 1), 4000);
      } else {
        const { jobId } = (await startStudioVideoEdit({
          data: {
            idToken: await idToken(),
            operation,
            detail,
            quality,
            seconds: Math.max(4, Math.min(60, videoSeconds || 8)),
            frame: { name: "frame.jpg", mimeType: "image/jpeg", dataUrl: frameDataUrl },
            backgroundFrame: bgFile[0]
              ? { name: bgFile[0].name, mimeType: bgFile[0].mimeType, dataUrl: bgFile[0].dataUrl }
              : undefined,
          },
        })) as { jobId: string };
        await refreshCredits();
        setConfirmOpen(false);
        rememberJob(jobId);
        setStatus("Queued — your edit is in the render queue…");
        pollTimer.current = setTimeout(() => void pollVideo(jobId, 1), 4000);
      }
    } catch (error) {
      setConfirmOpen(false);
      fail(error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["generate", "avatar", "edit"] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-lg border px-3 py-2 text-sm transition ${
              mode === m ? "border-neon/60 bg-neon/10" : "border-border/60 hover:border-neon/40"
            }`}
          >
            {m === "generate"
              ? "AI video (text to video)"
              : m === "avatar"
                ? "Avatar & presenter video"
                : "Edit an existing video"}
          </button>
        ))}
      </div>

      {mode === "avatar" && <AvatarVideoPanel onGenerated={onGenerated} />}

      {mode === "edit" && <VideoEditPanel onGenerated={onGenerated} />}

      {mode === "generate" && (
        <>
          <div className="space-y-1">
            <h3 className="text-base font-semibold">AI Video Generator</h3>
            <p className="text-xs text-muted-foreground">
              Create videos from text, images and creative prompts. No presenter photo needed — for
              a talking presenter, switch to Avatar &amp; presenter video.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="video-prompt">Prompt</Label>
            <Textarea
              id="video-prompt"
              rows={4}
              maxLength={MAX_VIDEO_PROMPT_CHARS}
              placeholder="A drone shot flying over golden savannah at sunrise, birds scattering…"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <p className="text-right text-xs text-muted-foreground" aria-live="polite">
              {prompt.length.toLocaleString()} / {MAX_VIDEO_PROMPT_CHARS.toLocaleString()}{" "}
              characters
            </p>
            {prompt.length > 1800 && (
              <p className="text-xs text-muted-foreground">
                Long brief detected — the BQ AI Agent will process your full prompt into compatible
                scenes. Nothing is discarded.
              </p>
            )}
          </div>
          <AttachBar
            accept="image/*"
            hint="Optional — attach up to 10 images. Each one becomes a scene, in the order you add them."
            files={refImage}
            onChange={setRefImage}
            disabled={busy}
            max={10}
          />
          {refImage.length > 1 && (
            <p className="text-xs text-muted-foreground">
              {refImage.length} scenes attached — your video moves through them in order:{" "}
              {refImage.map((file, i) => `${i + 1}. ${file.name}`).join(" · ")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            <span className="text-foreground">AI Video Generator</span> — powered by the BQ AI Agent
            · {rate} credits per second at {VIDEO_QUALITY_TIER_LABEL[quality]}
          </p>
          <div className="space-y-2">
            <Label>Length</Label>
            <div className="flex flex-wrap gap-2">
              {DURATION_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSeconds(value)}
                  className={`rounded-lg border px-3 py-2 text-sm transition ${
                    seconds === value
                      ? "border-neon/60 bg-neon/10"
                      : "border-border/60 hover:border-neon/40"
                  }`}
                >
                  {shortVideoDuration(value)}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Your exact selection is used — {formatVideoDuration(seconds)}. The longest length we
              can render right now is {formatVideoDuration(VIDEO_MAX_GENERATION_SECONDS)}. Longer
              videos are rendered as continuation shots and joined into one file.
            </p>
          </div>
        </>
      )}

      {mode === "generate" && (
        <>
          <div className="space-y-2">
            <Label>Quality</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {VIDEO_QUALITY_TIER_IDS.map((q) => (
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
                  <span className="block font-semibold">{VIDEO_QUALITY_TIER_LABEL[q]}</span>
                  <span className="block text-xs text-neon">{videoQualityRate(q)} credits/sec</span>
                  <span className="block text-xs text-muted-foreground">
                    {VIDEO_QUALITY_TIER_NOTE[q]}
                  </span>
                </button>
              ))}
            </div>

            {/* Live cost preview — updates instantly on any change. */}
            <div
              className="space-y-1 rounded-lg border border-neon/30 bg-neon/5 p-3 text-sm"
              aria-live="polite"
            >
              <div className="flex justify-between">
                <span className="text-muted-foreground">Duration</span>
                <span className="font-medium">{formatVideoDuration(seconds)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Quality</span>
                <span className="font-medium">{VIDEO_QUALITY_TIER_LABEL[quality]}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Rate</span>
                <span className="font-medium">{rate} credits/sec</span>
              </div>
              <div className="flex justify-between border-t border-border/50 pt-1">
                <span className="text-muted-foreground">Total</span>
                <span className="font-semibold text-neon">
                  {cost} credits
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    ≈ ${creditsToUsd(cost).toFixed(2)}
                  </span>
                </span>
              </div>
              {creditTotal !== null && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {creditTotal < cost ? "Your balance" : "Remaining after generation"}
                  </span>
                  <span
                    className={creditTotal < cost ? "font-medium text-destructive" : "font-medium"}
                  >
                    {creditTotal < cost
                      ? `${creditTotal} credits`
                      : `${Math.round((creditTotal - cost) * 100) / 100} credits`}
                  </span>
                </div>
              )}
              {creditTotal !== null && creditTotal < cost && (
                <p className="text-xs text-destructive">
                  Insufficient credits — this generation requires {cost} credits, but you have{" "}
                  {creditTotal} credits.
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Video renders take about 1–3 minutes and run on our servers. You can leave the app —
            when you come back, BQ Sqwad AI picks the job up again and saves it to your history.
          </p>

          <Button disabled={busy || !canSubmit} onClick={openConfirm}>
            {busy ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Film className="mr-2 size-4" />
            )}
            Generate video
          </Button>

          {busy && status && (
            <div className="flex items-center gap-2 rounded-lg border border-neon/30 bg-neon/5 px-3 py-2 text-sm">
              <Loader2 className="size-4 animate-spin text-neon" />
              {status}
            </div>
          )}
        </>
      )}

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title="Generate video"
        quality={`${VIDEO_QUALITY_TIER_LABEL[quality]} · ${rate} credits/sec`}
        duration={formatVideoDuration(seconds)}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(
              `Insufficient credits — this generation requires ${cost} credits, but you have ${creditTotal} credits.`,
            );
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
