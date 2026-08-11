import { useRef } from "react";
import { Download, Plus, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getFirebaseAuth } from "@/lib/firebase";

export type Generation = {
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

export type Attachment = { name: string; mimeType: string; dataUrl: string; size: number };

export const MAX_FILES = 4;
export const MAX_BYTES = 10 * 1024 * 1024;

export async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/^Error:\s*/, "").slice(0, 240) || "Something went wrong. Please try again.";
}

export function formatSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Force a download for files served by our own signed file route. */
export function downloadUrl(item: Generation): string {
  if (!item.url.startsWith("/api/file/")) return item.url;
  return `${item.url}${item.url.includes("?") ? "&" : "?"}dl=1`;
}

export function readFile(file: File): Promise<Attachment> {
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

/** Extract a video's duration and a reference frame (data URL) client-side. */
export function readVideoFile(
  file: File,
): Promise<{ attachment: Attachment; seconds: number; frameDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    video.src = url;

    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadedmetadata = () => {
      const seconds = Math.max(1, Math.round(video.duration || 5));
      video.currentTime = Math.min(0.5, Math.max(0, (video.duration || 1) / 2));
    };
    video.onseeked = async () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Could not read a frame from this video.");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frameDataUrl = canvas.toDataURL("image/jpeg", 0.85);
        const attachment = await readFile(file);
        cleanup();
        resolve({
          attachment,
          seconds: Math.max(1, Math.round(video.duration || 5)),
          frameDataUrl,
        });
      } catch (error) {
        cleanup();
        reject(error);
      }
    };
    video.onerror = () => {
      cleanup();
      reject(new Error(`Could not read ${file.name}. Try another video file.`));
    };
  });
}

/** The "+" attach control shown across Studio tools. */
export function AttachBar({
  accept,
  hint,
  files,
  onChange,
  disabled,
  max = MAX_FILES,
}: {
  accept: string;
  hint: string;
  files: Attachment[];
  onChange: (next: Attachment[]) => void;
  disabled?: boolean;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const add = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const picked: Attachment[] = [];
    for (const file of Array.from(list)) {
      if (files.length + picked.length >= max) {
        toast.error(`You can attach up to ${max} file${max === 1 ? "" : "s"}.`);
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
          disabled={disabled || files.length >= max}
          onClick={() => inputRef.current?.click()}
        >
          <Plus className="mr-1.5 size-4" /> Add file
        </Button>
        <span className="text-xs text-muted-foreground">{hint}</span>
        <input
          ref={inputRef}
          type="file"
          multiple={max > 1}
          accept={accept}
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

export function Price({ credits }: { credits: number | undefined }) {
  if (credits === undefined) return null;
  return (
    <span className="rounded-full border border-neon/40 px-2.5 py-0.5 text-xs text-neon">
      {credits} credits
    </span>
  );
}

export function ResultPreview({ item }: { item: Generation }) {
  const share = async () => {
    const link = new URL(item.url, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, text: item.title, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      /* the user dismissed the share sheet — nothing to report */
    }
  };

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
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void share()}>
            <Share2 className="mr-1.5 size-4" /> Share
          </Button>
          <Button asChild size="sm" variant="secondary">
            <a href={downloadUrl(item)} download={item.fileName}>
              <Download className="mr-1.5 size-4" /> Download
            </a>
          </Button>
        </div>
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
