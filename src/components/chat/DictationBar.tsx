import { Check, Square, Trash2, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DictationState } from "@/hooks/use-dictation";
import { VoiceVisualizer } from "./VoiceVisualizer";
import { Button } from "@/components/ui/button";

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
  onTranscribe?: () => void;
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
      <div className="flex w-full items-center justify-center gap-3 py-3">
        <Spinner className="size-5 animate-pulse text-neon" />
        <span className="text-sm font-medium text-silver">Transcribing your voice...</span>
      </div>
    );
  }

  if (state === "recorded") {
    return (
      <div className="flex w-full items-center justify-between gap-4 px-4 py-2 bg-white/5 rounded-2xl animate-in fade-in slide-in-from-bottom-2 duration-300">
        <div className="flex items-center gap-3">
          <div className="flex h-8 items-center rounded-full bg-neon/10 px-3 text-xs font-bold text-neon tabular-nums">
            {formatTime(seconds)}
          </div>
          <span className="text-sm text-silver">Voice note ready</span>
        </div>
        
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDiscard}
            className="h-9 px-3 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="mr-2 size-4" />
            Discard
          </Button>
          <Button
            type="button"
            onClick={onTranscribe}
            className="h-9 gap-2 rounded-full bg-neon px-4 font-bold text-black hover:bg-neon/90"
          >
            <Check className="size-4" />
            Convert to text
          </Button>
        </div>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="flex w-full items-center justify-center gap-3 py-3 text-destructive">
        <X className="size-5" />
        <span className="text-sm font-medium">Couldn't transcribe audio.</span>
        <Button variant="ghost" size="sm" onClick={onDiscard} className="h-8 text-xs underline">Dismiss</Button>
      </div>
    );
  }

  // recording state
  return (
    <div className="flex w-full items-center gap-4 px-2 py-1 animate-in fade-in duration-300">
      <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-xs font-bold text-destructive tabular-nums">
        {formatTime(seconds)}
      </div>
      
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        {/* We keep the visualizer here for DictationBar's own layout consistency, 
            but in the new composer layout we use VoiceVisualizer directly 
            to ensure the Mic button stays on the left. */}
        <VoiceVisualizer level={level} active={state === "recording"} className="h-10" />
      </div>

      <Button
        type="button"
        onClick={onStop}
        size="icon"
        className="h-12 w-12 shrink-0 rounded-full bg-destructive shadow-lg shadow-destructive/20 hover:bg-destructive/90 animate-pulse"
      >
        <Square className="size-5 fill-current" />
      </Button>
    </div>
  );
}

