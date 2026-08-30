/**
 * Playable video result inside the chat.
 *
 * Two entry points, one component:
 *  - `url` present  → the render already finished (live tool result or a video
 *    persisted with the saved assistant message) and plays immediately.
 *  - `jobId` only   → the render is still running; this polls the real HeyGen
 *    job and reports the truthful stage/progress until the MP4 exists.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Share2, TriangleAlert } from "lucide-react";
import { heygenCheck } from "@/lib/heygen.functions";
import { getFirebaseAuth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";

export type GeneratedVideoState = {
  status: "pending" | "ready" | "error";
  url?: string | null;
  jobId?: string | null;
  prompt?: string | null;
  message?: string | null;
  stage?: string | null;
  progress?: number | null;
  credits?: number | null;
};

/** Maps a live `tool-generate_video` message part onto this component's props. */
export function toGeneratedVideoState(part: any): GeneratedVideoState {
  const output = part?.output ?? part?.result ?? null;
  const input = part?.input ?? part?.args ?? null;
  const prompt = typeof input?.prompt === "string" ? input.prompt : null;
  if (part?.state === "output-error" || output?.error) {
    return { status: "error", message: output?.error ?? "Video generation failed.", prompt };
  }
  if (!output) {
    return { status: "pending", prompt, stage: "Preparing", progress: 5 };
  }
  if (output.url) {
    return {
      status: "ready",
      url: output.url,
      prompt,
      credits: typeof output.credits === "number" ? output.credits : null,
    };
  }
  return {
    status: "pending",
    jobId: output.jobId ?? null,
    prompt,
    stage: output.stage ?? "Generating",
    progress: typeof output.progress === "number" ? output.progress : 25,
  };
}

const STAGE_FLOOR: Record<string, number> = {
  Preparing: 8,
  Generating: 35,
  Processing: 65,
  Finalizing: 88,
  Ready: 100,
};

export function GeneratedVideo(props: GeneratedVideoState) {
  const [state, setState] = useState<GeneratedVideoState>(props);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep following the live tool part until it produces a terminal result.
  useEffect(() => {
    if (props.status === "ready" || props.status === "error") setState(props);
    else setState((prev) => (prev.status === "ready" ? prev : props));
  }, [props.status, props.url, props.jobId]);

  useEffect(() => {
    if (state.status !== "pending" || !state.jobId) return;
    let cancelled = false;
    let attempts = 0;

    const poll = async () => {
      attempts += 1;
      try {
        const user = getFirebaseAuth().currentUser;
        if (!user) return;
        const idToken = await user.getIdToken();
        const res: any = await heygenCheck({ data: { idToken, jobId: state.jobId! } });
        if (cancelled) return;
        if (res?.status === "ready" && res.record?.url) {
          setState({
            status: "ready",
            url: res.record.url,
            prompt: state.prompt ?? null,
            credits: typeof res.credits === "number" ? res.credits : null,
          });
          return;
        }
        if (res?.status === "failed") {
          setState({
            status: "error",
            message: res.message || "The video could not be rendered. Your credits were refunded.",
            prompt: state.prompt ?? null,
          });
          return;
        }
        setState((prev) => ({
          ...prev,
          stage: res?.phase ?? prev.stage ?? "Generating",
          progress: Math.max(Number(res?.progress ?? 0), prev.progress ?? 0),
        }));
      } catch (error) {
        if (cancelled) return;
        if (attempts > 4) {
          setState((prev) => ({
            ...prev,
            status: "error",
            message: error instanceof Error ? error.message : "Lost contact with the video service.",
          }));
          return;
        }
      }
      if (!cancelled && attempts < 90) timer.current = setTimeout(poll, 5000);
    };

    timer.current = setTimeout(poll, 3000);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state.status, state.jobId]);

  const percent = useMemo(() => {
    const floor = STAGE_FLOOR[state.stage ?? "Generating"] ?? 25;
    return Math.min(99, Math.max(floor, Math.round(state.progress ?? 0)));
  }, [state.stage, state.progress]);

  if (state.status === "error") {
    return (
      <div className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-white/90">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <span>{state.message ?? "Video generation failed."}</span>
      </div>
    );
  }

  if (state.status === "pending") {
    return (
      <div className="mt-3 w-full max-w-md rounded-xl border border-white/10 bg-black/60 p-4">
        <div className="flex items-center gap-2 text-sm font-medium text-white/80">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{state.stage ?? "Generating"} your video…</span>
          <span className="ml-auto tabular-nums text-white/50">{percent}%</span>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-white/45">
          Rendering usually takes one to three minutes. You can keep chatting — we will notify you
          when it is ready.
        </p>
      </div>
    );
  }

  const url = state.url ?? "";
  return (
    <div className="mt-3 w-full max-w-md overflow-hidden rounded-xl border border-white/10 bg-black">
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full bg-black"
      />
      <div className="flex items-center gap-2 border-t border-white/10 p-2">
        <Button
          size="sm"
          variant="ghost"
          className="text-white/70"
          onClick={() => {
            const a = document.createElement("a");
            a.href = url;
            a.download = `bq-sqwad-video-${Date.now()}.mp4`;
            a.rel = "noopener";
            a.click();
          }}
        >
          <Download className="mr-1 h-4 w-4" /> Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-white/70"
          onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ url, title: "BQ Sqwad AI video" });
              else await navigator.clipboard.writeText(url);
            } catch {
              /* user dismissed the share sheet */
            }
          }}
        >
          <Share2 className="mr-1 h-4 w-4" /> Share
        </Button>
        {typeof state.credits === "number" && state.credits > 0 && (
          <span className="ml-auto pr-2 text-xs text-white/40">{state.credits} credits</span>
        )}
      </div>
    </div>
  );
}
