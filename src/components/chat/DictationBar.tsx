import { Check, Loader2, Square, Trash2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DictationState } from "@/hooks/use-dictation";

const LANGUAGES: Array<{ value: string; label: string }> = [
  { value: "auto", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
  { value: "hi", label: "Hindi" },
  { value: "zh", label: "Chinese" },
  { value: "ar", label: "Arabic" },
];

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function DictationBar({
  state,
  level,
  seconds,
  language,
  onLanguageChange,
  onStop,
  onTranscribe,
  onDiscard,
}: {
  state: DictationState;
  level: number;
  seconds: number;
  language: string;
  onLanguageChange: (value: string) => void;
  onStop: () => void;
  /** Manual mode only: convert the finished recording into editable text. */
  onTranscribe?: () => void;
  /** Manual mode only: throw the finished recording away. */
  onDiscard?: () => void;
}) {
  if (state === "idle") {
    return (
      <Select value={language} onValueChange={onLanguageChange}>
        <SelectTrigger
          className="h-10 w-auto min-w-0 gap-2 border-none bg-transparent px-3 text-sm font-semibold text-muted-foreground shadow-none hover:text-foreground"
          aria-label="Dictation language"
        >
          <SelectValue placeholder="Auto" />
        </SelectTrigger>

        <SelectContent>
          {LANGUAGES.map((lang) => (
            <SelectItem key={lang.value} value={lang.value} className="text-sm">
              {lang.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (state === "transcribing") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-neon/10 px-4 py-2 text-sm font-semibold text-neon">
        <Loader2 className="size-3 animate-spin" />
        Transcribing…
      </span>
    );
  }

  if (state === "recorded") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-neon/10 px-2 py-2 text-sm text-neon">
        <span className="px-1 tabular-nums">Recorded {formatTime(seconds)}</span>
        <button
          type="button"
          onClick={onTranscribe}
          aria-label="Convert recording to text"
          title="Convert to text"
          className="inline-flex items-center gap-2 rounded-full bg-neon/15 px-3 py-1 font-bold"
        >
          <Check className="size-3" />
          Convert to text
        </button>
        <button
          type="button"
          onClick={onDiscard}
          aria-label="Discard recording"
          title="Discard recording"
          className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-3" />
        </button>
      </span>
    );
  }

  if (state === "error") {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-destructive/10 px-4 py-2 text-sm font-semibold text-destructive">
        Couldn't transcribe
      </span>
    );
  }

  // recording
  const bars = 5;
  const activeBars = Math.max(1, Math.round(level * bars));
  return (
    <button
      type="button"
      onClick={onStop}
      aria-label="Stop recording"
      title="Stop recording"
      className="inline-flex items-center gap-3 rounded-full bg-destructive/10 px-4 py-2 text-sm font-bold text-destructive"
    >
      <Square className="size-3.5 fill-current" />
      <span className="flex items-end gap-0.5">
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            className="w-1 rounded-full bg-current transition-all"
            style={{
              height: i < activeBars ? `${8 + i * 3}px` : "4px",
              opacity: i < activeBars ? 1 : 0.35,
            }}
          />

        ))}
      </span>
      <span className="tabular-nums">{formatTime(seconds)}</span>
    </button>
  );
}
