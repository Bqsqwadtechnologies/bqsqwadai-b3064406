import { useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";

export type GeneratedImageState = {
  /** "pending" while the tool is still running, "ready" once a real URL exists. */
  status: "pending" | "ready" | "error";
  url?: string;
  prompt?: string;
  error?: string;
};

/**
 * Displays a real generated image inside the chat.
 *
 * While the image tool is still running we show a blank image area with
 * "Generating…" — never "Done" — and only swap in the real picture once the
 * tool has actually returned a URL. Load failures are reported truthfully.
 */
export function GeneratedImage({ status, url, prompt, error }: GeneratedImageState) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  if (status === "error" || failed) {
    return (
      <div className="mt-2 flex w-full max-w-md items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-white">
        <ImageOff className="size-5 shrink-0 text-destructive" />
        <span>{error || "The image could not be generated. Please try again."}</span>
      </div>
    );
  }

  const showImage = status === "ready" && !!url;

  return (
    <div className="mt-2 w-full max-w-md">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-neon/30 bg-black/50">
        {showImage && (
          <img
            src={url}
            alt={prompt || "Generated image"}
            className="size-full object-cover"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        )}
        {(!showImage || !loaded) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 text-center">
            <Loader2 className="size-6 animate-spin text-neon" />
            <span className="text-sm font-semibold text-white/80">Generating…</span>
          </div>
        )}
      </div>
      {prompt && showImage && loaded && (
        <p className="mt-2 line-clamp-2 text-xs text-white/50">{prompt}</p>
      )}
    </div>
  );
}

/** Maps an AI SDK v5 tool part for `generate_image` onto the display state. */
export function toGeneratedImageState(part: any): GeneratedImageState {
  const output = part?.output ?? part?.result;
  const prompt = part?.input?.prompt ?? part?.args?.prompt;
  if (part?.state === "output-error" || part?.errorText) {
    return { status: "error", error: part?.errorText || "Image generation failed.", prompt };
  }
  if (output?.error) return { status: "error", error: String(output.error), prompt };
  if (typeof output?.url === "string" && output.url.length > 0) {
    return { status: "ready", url: output.url, prompt };
  }
  return { status: "pending", prompt };
}
