import { Loader2, Square } from "lucide-react";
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
}: {
  state: DictationState;
  level: number;
  seconds: number;
  language: string;
  onLanguageChange: (value: string) => void;
  onStop: () => void;
}) {
  if (state === "idle") {
    return (
      <Select value={language} onValueChange={onLanguageChange}>
        <SelectTrigger
          className="h-7 w-auto min-w-0 gap-1 border-none bg-transparent px-1.5 text-[11px] text-muted-foreground shadow-none hover:text-foreground"
          aria-label="Dictation language"
        >
          <SelectValue placeholder="Auto" />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((lang) => (
            <SelectItem key={lang.value} value={lang.value} className="text-xs">
              {lang.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (state === "transcribing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-neon/10 px-2.5 py-1 text-[11px] text-neon">
        <Loader2 className="size-3 animate-spin" />
        Transcribing…
      </span>
    );
  }

  if (state === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] text-destructive">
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
      className="inline-flex items-center gap-2 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] text-destructive"
    >
      <Square className="size-2.5 fill-current" />
      <span className="flex items-end gap-0.5">
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            className="w-0.5 rounded-full bg-current transition-all"
            style={{
              height: i < activeBars ? `${6 + i * 2}px` : "3px",
              opacity: i < activeBars ? 1 : 0.35,
            }}
          />
        ))}
      </span>
      <span className="tabular-nums">{formatTime(seconds)}</span>
    </button>
  );
}
