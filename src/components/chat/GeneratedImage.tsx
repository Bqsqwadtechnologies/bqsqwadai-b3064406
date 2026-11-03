import { useRef, useState } from "react";
import {
  Combine,
  Download,
  ImageOff,
  Loader2,
  Maximize2,
  Pencil,
  RefreshCw,
  Scaling,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { generateStudioImage } from "@/lib/studio.functions";
import { saveMyMessageFeedback } from "@/lib/feedback.functions";
import { TransparentLogo } from "@/components/TransparentLogo";

export type GeneratedImageState = {
  /** "pending" while the tool is still running, "ready" once a real URL exists. */
  status: "pending" | "ready" | "error";
  url?: string;
  prompt?: string;
  error?: string;
};

type Props = GeneratedImageState & {
  messageId?: string;
  chatId?: string;
};

async function idToken(): Promise<string> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Please sign in to use image controls.");
  return user.getIdToken();
}

/** Same-origin generated file → data URL (used for edits and combining). */
async function toDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not read the generated image.");
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the generated image."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Displays a real generated image inside the chat with its full control set.
 *
 * While the image tool is still running we show a blank image area with
 * "Generating…" — never "Done" — and only swap in the real picture once the
 * tool has actually returned a URL. Load failures are reported truthfully.
 */
export function GeneratedImage({ status, url, prompt, error, messageId, chatId }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [transparentLogoData, setTransparentLogoData] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState<string | undefined>(url);
  const [currentPrompt, setCurrentPrompt] = useState<string | undefined>(prompt);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [rating, setRating] = useState<"like" | "dislike" | null>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [width, setWidth] = useState("1024");
  const [height, setHeight] = useState("1024");
  const [editText, setEditText] = useState("");
  const combineRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const shown = current ?? url;

  if (status === "error" || failed) {
    return (
      <div className="mt-2 flex w-full max-w-md items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-white">
        <ImageOff className="size-5 shrink-0 text-destructive" />
        <span>{error || "The image could not be generated. Please try again."}</span>
      </div>
    );
  }

  const showImage = status === "ready" && !!shown;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That action failed.");
    } finally {
      setBusy(null);
    }
  };

  const download = () =>
    run("download", async () => {
      if (!shown) return;
      const res = await fetch(shown);
      if (!res.ok) throw new Error("The image is no longer available.");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `bq-sqwad-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
      toast.success("Image saved to your device.");
    });

  const share = () =>
    run("share", async () => {
      if (!shown) return;
      const blob = await (await fetch(shown)).blob();
      const file = new File([blob], "bq-sqwad-image.png", { type: blob.type || "image/png" });
      const nav = navigator as any;
      if (nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], text: currentPrompt ?? "Made with BQ Sqwad AI" });
        return;
      }
      await navigator.clipboard.writeText(new URL(shown, window.location.origin).toString());
      toast.success("Image link copied.");
    });

  const regenerate = () =>
    run("regenerate", async () => {
      if (!currentPrompt) throw new Error("This image has no prompt to regenerate from.");
      const record: any = await generateStudioImage({
        data: { idToken: await idToken(), prompt: currentPrompt, quality: "standard", attachments: [] },
      });
      setCurrent(record.url);
      setLoaded(false);
      toast.success("New version generated.");
    });

  const resize = () =>
    run("resize", async () => {
      if (!shown) return;
      const w = Math.max(16, Math.min(4096, Number(width) || 0));
      const h = Math.max(16, Math.min(4096, Number(height) || 0));
      const img = new Image();
      img.src = shown;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Resize is not supported on this device.");
      ctx.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `bq-sqwad-${w}x${h}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setResizeOpen(false);
      toast.success(`Saved at ${w}×${h}.`);
    });

  const reEdit = () =>
    run("edit", async () => {
      if (!shown || !editText.trim()) throw new Error("Describe the change you want.");
      const dataUrl = await toDataUrl(shown);
      const record: any = await generateStudioImage({
        data: {
          idToken: await idToken(),
          prompt: editText.trim(),
          quality: "standard",
          attachments: [{ name: "source.png", mimeType: "image/png", dataUrl }],
        },
      });
      setCurrent(record.url);
      setCurrentPrompt(editText.trim());
      setLoaded(false);
      setEditOpen(false);
      setEditText("");
      toast.success("Edited image ready.");
    });

  const combine = (file: File) =>
    run("combine", async () => {
      if (!shown) return;
      const base = await toDataUrl(shown);
      const second = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read that image."));
        reader.readAsDataURL(file);
      });
      const record: any = await generateStudioImage({
        data: {
          idToken: await idToken(),
          prompt: `Combine these two images into one coherent picture. Keep the subject of the first image. ${
            currentPrompt ?? ""
          }`.slice(0, 1200),
          quality: "standard",
          attachments: [
            { name: "base.png", mimeType: "image/png", dataUrl: base },
            { name: file.name || "second.png", mimeType: file.type || "image/png", dataUrl: second },
          ],
        },
      });
      setCurrent(record.url);
      setLoaded(false);
      toast.success("Combined image ready.");
    });

  const listen = () =>
    run("listen", async () => {
      const text = currentPrompt?.trim() || "A generated image from BQ Sqwad AI.";
      const token = await idToken();
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: `This image shows: ${text}`, idToken: token }),
      });
      if (!res.ok) throw new Error("Voice playback is unavailable right now.");
      const blob = await res.blob();
      audioRef.current?.pause();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      await audio.play();
    });

  const rate = (type: "like" | "dislike") =>
    run("rate", async () => {
      setRating(type);
      if (!messageId || !chatId) return;
      await saveMyMessageFeedback({
        data: { idToken: await idToken(), chatId, messageId, type },
      });
      toast.success("Thanks for the feedback.");
    });

  const ctl = (
    key: string,
    label: string,
    Icon: typeof Download,
    onClick: () => void,
    active = false,
  ) => (
    <Button
      key={key}
      size="sm"
      variant="silver"
      className={`h-8 gap-1.5 px-2 text-xs ${active ? "ring-1 ring-primary" : ""}`}
      disabled={busy !== null}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      {busy === key ? <Loader2 className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );

  return (
    <div className="mt-2 w-full max-w-md">
      <button
        type="button"
        onClick={() => showImage && setOpen(true)}
        className="relative block aspect-square w-full overflow-hidden rounded-2xl border border-neon/30 bg-black/50"
        aria-label="Open full image preview"
      >
        {showImage && (
          <img
            src={shown}
            alt={currentPrompt || "Generated image"}
            className="size-full object-cover"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
          />
        )}
        {(!showImage || !loaded) && (
          <div className="absolute inset-0 bg-black/20" aria-label="Image preview is being prepared">
            <TransparentLogo
              width={40}
              height={40}
              alt=""
              style={{ display: "none" }}
              onReady={setTransparentLogoData}
            />
            {transparentLogoData && (
              <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <image href={transparentLogoData} x="-10" y="-10" width="20" height="20" preserveAspectRatio="xMidYMid meet">
                  <animateMotion dur="2.6s" repeatCount="indefinite" rotate="auto" path="M 10 10 H 90 V 90 H 10 Z" />
                </image>
              </svg>
            )}
          </div>
        )}
        {showImage && loaded && (
          <span className="absolute right-2 bottom-2 rounded-full bg-black/60 p-1.5">
            <Maximize2 className="size-3.5 text-white" />
          </span>
        )}
      </button>

      {showImage && loaded && (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ctl("download", "Download", Download, download)}
            {ctl("share", "Share", Share2, share)}
            {ctl("regenerate", "Regenerate", RefreshCw, regenerate)}
            {ctl("resize", "Resize", Scaling, () => setResizeOpen(true))}
            {ctl("edit", "Re-edit", Pencil, () => setEditOpen(true))}
            {ctl("combine", "Combine", Combine, () => combineRef.current?.click())}
            {ctl("listen", "Listen", Volume2, listen)}
            {ctl("like", "Good", ThumbsUp, () => rate("like"), rating === "like")}
            {ctl("dislike", "Bad", ThumbsDown, () => rate("dislike"), rating === "dislike")}
          </div>
          <input
            ref={combineRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void combine(file);
            }}
          />
        </>
      )}

      {currentPrompt && showImage && loaded && (
        <p className="mt-2 line-clamp-2 text-xs text-white/50">{currentPrompt}</p>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl border-white/10 bg-black/95 p-3">
          {shown && (
            <img
              src={shown}
              alt={currentPrompt || "Generated image"}
              className="max-h-[80vh] w-full rounded-xl object-contain"
            />
          )}
          {currentPrompt && <p className="text-xs text-white/60">{currentPrompt}</p>}
        </DialogContent>
      </Dialog>

      <Dialog open={resizeOpen} onOpenChange={setResizeOpen}>
        <DialogContent className="max-w-sm space-y-3">
          <p className="text-sm font-semibold">Resize and save</p>
          <div className="flex items-center gap-2">
            <Input value={width} onChange={(e) => setWidth(e.target.value)} aria-label="Width" />
            <span className="text-muted-foreground">×</span>
            <Input value={height} onChange={(e) => setHeight(e.target.value)} aria-label="Height" />
          </div>
          <Button onClick={resize} disabled={busy !== null} className="w-full">
            {busy === "resize" ? "Saving…" : "Save at these dimensions"}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-sm space-y-3">
          <p className="text-sm font-semibold">Re-edit this image</p>
          <Input
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            placeholder="e.g. make the background a night city"
            aria-label="Edit instruction"
          />
          <Button onClick={reEdit} disabled={busy !== null} className="w-full">
            {busy === "edit" ? "Editing…" : "Apply edit"}
          </Button>
        </DialogContent>
      </Dialog>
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
