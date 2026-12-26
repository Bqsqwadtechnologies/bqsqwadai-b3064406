/**
 * BQ-Codron workspace chat pieces, designed to match Main Chat: the same
 * rounded glowing composer, plain-language activity instead of raw tool rows,
 * follow-up suggestion chips, image attachments (screenshots or designs) and
 * the Plan / Build switch. Used by the workspace page; the Android app mirrors
 * the same layout.
 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ImagePlus,
  ListChecks,
  Loader2,
  Mic,
  Square,
  Sparkles,
  FileText,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { FileUIPart } from "ai";
import { MAX_UPLOAD_BYTES, MAX_UPLOADS, uploadKind } from "@/lib/codron-uploads";
import { Button } from "@/components/ui/button";
import { activityLabel } from "@/lib/codron-extras";
import { DictationBar } from "@/components/chat/DictationBar";
import { useDictation } from "@/hooks/use-dictation";

export type ToolPart = {
  type: string;
  state?: string;
  input?: Record<string, unknown>;
  output?: unknown;
};

/** One short, friendly detail for an activity row (no commands or code). */
function activityDetail(name: string, p: ToolPart): string {
  const i = p.input ?? {};
  if (name === "update_plan") return String(i.status_line ?? "");
  if (name === "search_web") return String(i.query ?? "");
  if (name === "fetch_url") {
    try {
      return new URL(String(i.url ?? "")).hostname;
    } catch {
      return "";
    }
  }
  if (name === "screenshot_preview") return String(i.device ?? "desktop");
  if (["write_file", "edit_file", "read_file", "generate_asset"].includes(name)) {
    const path = String(i.path ?? "");
    return path.split("/").pop() ?? "";
  }
  if (name === "request_account" || name === "use_account") return String(i.service ?? "");
  return "";
}

/** Collapsed "Worked on N steps" list, like a human update, with details on demand. */
export function ActivityGroup({ parts, live }: { parts: ToolPart[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!parts.length) return null;
  const running = parts.some((p) => p.state !== "output-available" && p.state !== "output-error");
  const last = parts[parts.length - 1]!;
  const lastName = last.type.slice(5);
  const shots = parts
    .filter((p) => p.type === "tool-screenshot_preview" && p.state === "output-available")
    .map((p) => (p.output as { image?: string } | undefined)?.image)
    .filter((x): x is string => typeof x === "string" && x.length > 100);
  return (
    <div className="my-1 w-full rounded-2xl border border-border/70 bg-muted/30 text-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        aria-expanded={open}
      >
        {running && live ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
        ) : (
          <Sparkles className="size-4 shrink-0 text-primary" />
        )}
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {running && live
            ? `${activityLabel(lastName)}…`
            : `Worked through ${parts.length} step${parts.length === 1 ? "" : "s"}`}
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-muted-foreground transition ${open ? "rotate-180" : ""}`}
        />
      </button>
      {shots.length > 0 && (
        <div className="flex gap-2 overflow-x-auto px-3 pb-2">
          {shots.slice(-3).map((b64, i) => (
            <img
              key={i}
              src={`data:image/png;base64,${b64}`}
              alt="How the app looks"
              className="h-28 rounded-lg border border-border object-cover object-top"
            />
          ))}
        </div>
      )}
      {open && (
        <ul className="space-y-1 border-t border-border/60 px-3 py-2">
          {parts.map((p, i) => {
            const name = p.type.slice(5);
            const detail = activityDetail(name, p);
            return (
              <li key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
                {p.state === "output-available" ? (
                  <CheckCircle2 className="size-3.5 shrink-0 text-green-500" />
                ) : p.state === "output-error" ? (
                  <XCircle className="size-3.5 shrink-0 text-red-500" />
                ) : (
                  <Loader2 className="size-3.5 shrink-0 animate-spin" />
                )}
                <span className="font-medium text-foreground/80">{activityLabel(name)}</span>
                {detail && <span className="truncate">{detail.slice(0, 80)}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SuggestionChips({
  items,
  onPick,
  disabled,
}: {
  items: string[];
  onPick: (s: string) => void;
  disabled?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Suggestions">
      {items.map((s) => (
        <button
          key={s}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          className="rounded-full border border-border bg-background px-3 py-1.5 text-left text-xs transition hover:border-primary/60 hover:bg-primary/5 disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
// A11: PDFs, ZIPs and text/code files are saved into the workspace (uploads/).

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the image."));
    r.readAsDataURL(file);
  });
}

export type ComposerMode = "build" | "plan";

/** Main-Chat-style composer for the workspace. */
export function CodronComposer({
  busy,
  mode,
  onModeChange,
  autopilot,
  onAutopilotChange,
  autopilotExtras,
  onSend,
  onStop,
  footer,
  onError,
}: {
  busy: boolean;
  mode: ComposerMode;
  onModeChange: (m: ComposerMode) => void;
  autopilot: boolean;
  onAutopilotChange: (v: boolean) => void;
  autopilotExtras?: ReactNode;
  onSend: (text: string, files: FileUIPart[]) => void;
  onStop: () => void;
  footer?: ReactNode;
  onError?: (message: string) => void;
}) {
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<FileUIPart[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  // A12: voice input, same dictation as Main Chat (talk, then edit or send).
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const appendTranscript = useCallback((text: string) => {
    setInput((cur) => [cur.trim(), text.trim()].filter(Boolean).join(" "));
    setVoiceError(null);
  }, []);
  const filesRef = useRef(files);
  filesRef.current = files;
  const inputRef = useRef(input);
  inputRef.current = input;
  const dictation = useDictation({
    manual: false,
    autoTranscribe: true,
    onTranscribed: appendTranscript,
    onSend: (text) => {
      const combined = [inputRef.current.trim(), text.trim()].filter(Boolean).join(" ");
      if (!combined || busy) return;
      onSend(combined, filesRef.current);
      setInput("");
      setFiles([]);
    },
    onError: (m) => {
      setVoiceError(m);
      onError?.(m);
    },
  });

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!f.type.startsWith("image/")) {
        const kind = uploadKind(f.name, f.type);
        if (!kind) {
          onError?.("Attach images, PDFs, ZIPs or text/code files.");
          continue;
        }
        if (next.filter((x) => !x.mediaType.startsWith("image/")).length >= MAX_UPLOADS) {
          onError?.(`You can attach up to ${MAX_UPLOADS} files at once.`);
          break;
        }
        if (f.size > MAX_UPLOAD_BYTES) {
          onError?.(`${f.name} is larger than 10 MB.`);
          continue;
        }
        next.push({
          type: "file",
          mediaType:
            f.type ||
            (kind === "pdf"
              ? "application/pdf"
              : kind === "zip"
                ? "application/zip"
                : "text/plain"),
          filename: f.name,
          url: await readAsDataUrl(f),
        });
        continue;
      }
      if (next.filter((x) => x.mediaType.startsWith("image/")).length >= MAX_IMAGES) {
        onError?.(`You can attach up to ${MAX_IMAGES} images.`);
        break;
      }
      if (f.size > MAX_IMAGE_BYTES) {
        onError?.(`${f.name} is larger than 2.5 MB.`);
        continue;
      }
      next.push({ type: "file", mediaType: f.type, filename: f.name, url: await readAsDataUrl(f) });
    }
    setFiles(next);
  };

  const submit = () => {
    const t = input.trim();
    if ((!t && !files.length) || busy) return;
    onSend(
      t ||
        (files.some((f) => f.mediaType.startsWith("image/"))
          ? "Build what you see in this image."
          : "Take a look at the attached files."),
      files,
    );
    setInput("");
    setFiles([]);
  };

  return (
    <div className="w-full">
      <div
        className="rounded-[24px] border-2 border-neon/60 bg-background/90 p-1.5 shadow-[0_0_22px_-8px_rgba(59,130,246,0.48)] backdrop-blur-sm focus-within:border-neon focus-within:shadow-[0_0_26px_-6px_rgba(59,130,246,0.58)]"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(e.dataTransfer.files);
        }}
      >
        {files.length > 0 && (
          <div className="mb-1 flex flex-wrap gap-2 px-1 pt-1">
            {files.map((f, i) => (
              <div key={i} className="relative">
                {f.mediaType.startsWith("image/") ? (
                  <img
                    src={f.url}
                    alt={f.filename ?? "Attached image"}
                    className="size-14 rounded-xl border border-border object-cover"
                  />
                ) : (
                  <div
                    className="flex h-14 max-w-40 items-center gap-1.5 rounded-xl border border-border bg-muted px-2 text-xs"
                    title={f.filename}
                  >
                    <FileText className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{f.filename}</span>
                  </div>
                )}
                <button
                  type="button"
                  aria-label="Remove attachment"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  className="absolute -right-1.5 -top-1.5 rounded-full bg-foreground p-0.5 text-background"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        {dictation.state !== "idle" ? (
          <DictationBar
            state={dictation.state}
            level={dictation.level}
            seconds={dictation.seconds}
            language={dictation.language}
            onLanguageChange={dictation.setLanguage}
            onStop={dictation.stop}
            onTranscribe={() => dictation.finishAndTranscribe(false)}
            onSend={() => dictation.finishAndTranscribe(true)}
            onDiscard={dictation.cancel}
            onRetry={dictation.retry}
            errorMessage={voiceError}
          />
        ) : (
          <div className="flex min-w-0 items-start gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-0.5 size-8 shrink-0 rounded-full"
              aria-label="Attach an image"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="size-5" />
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf,.pdf,application/zip,.zip,text/*,.md,.csv,.json,.yaml,.yml,.ts,.tsx,.js,.jsx,.py,.kt,.gd,.html,.css,.sql"
              multiple
              className="hidden"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.currentTarget.value = "";
              }}
            />
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault();
                  void addFiles(e.clipboardData.files);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={1}
              placeholder={
                mode === "plan"
                  ? "Describe what you want — I'll suggest a plan first…"
                  : "Describe what you want to build or change…"
              }
              className="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-base outline-none placeholder:text-muted-foreground [field-sizing:content]"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-0.5 size-8 shrink-0 rounded-full"
              aria-label="Speak your request"
              title="Speak your request"
              disabled={busy}
              onClick={() => {
                setVoiceError(null);
                void dictation.start();
              }}
            >
              <Mic className="size-5" />
            </Button>
          </div>
        )}
        <div className="mt-1 flex min-w-0 items-center gap-1.5 border-t border-border/40 px-1 pt-1">
          <div
            className="flex rounded-full border border-border/70 p-0.5 text-xs"
            role="radiogroup"
            aria-label="Mode"
          >
            {(["build", "plan"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => onModeChange(m)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 transition ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {m === "plan" ? (
                  <ListChecks className="size-3.5" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}
                {m === "plan" ? "Plan" : "Build"}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onAutopilotChange(!autopilot)}
            aria-pressed={autopilot}
            title="Keep working until the whole task is done"
            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition ${autopilot ? "border-primary bg-primary/10 text-primary" : "border-border/70 text-muted-foreground hover:text-foreground"}`}
          >
            <Zap className="size-3.5" />
            Autopilot
          </button>
          <div className="flex-1" />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8 shrink-0 rounded-full"
              onClick={onStop}
              aria-label="Stop"
            >
              <Square className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="size-8 shrink-0 rounded-full"
              onClick={submit}
              disabled={!input.trim() && !files.length}
              aria-label="Send"
            >
              <ArrowUp className="size-4" />
            </Button>
          )}
        </div>
        {autopilot && autopilotExtras && (
          <div className="flex flex-wrap items-center gap-2 px-2 pb-1 pt-1.5 text-[11px] text-muted-foreground">
            {autopilotExtras}
          </div>
        )}
      </div>
      {footer}
    </div>
  );
}
