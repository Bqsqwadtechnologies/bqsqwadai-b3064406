import { Check, Send, Trash2, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import type { DictationState } from "@/hooks/use-dictation";
import { VoiceVisualizer } from "./VoiceVisualizer";
import { Button } from "@/components/ui/button";

const LANGUAGES = [
  { value: "auto", label: "Auto-detect" }, { value: "en", label: "English" },
  { value: "es", label: "Spanish" }, { value: "fr", label: "French" },
  { value: "de", label: "German" }, { value: "pt", label: "Portuguese" },
  { value: "hi", label: "Hindi" }, { value: "zh", label: "Chinese" },
  { value: "ar", label: "Arabic" },
];

function formatTime(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function DictationBar({
  state, level, seconds, language, onLanguageChange, onStop, onTranscribe,
  onDiscard, onSend, onRetry, errorMessage,
}: {
  state: DictationState; level: number; seconds: number; language: string;
  onLanguageChange: (value: string) => void; onStop: () => void;
  onTranscribe?: () => void; onDiscard?: () => void; onSend?: () => void;
  onRetry?: () => void; errorMessage?: string | null;
}) {
  if (state === "idle") return (
    <Select value={language} onValueChange={onLanguageChange}>
      <SelectTrigger className="h-10 w-auto min-w-0 gap-2 border-none bg-transparent px-3 text-sm font-semibold text-muted-foreground shadow-none hover:text-foreground" aria-label="Dictation language">
        <SelectValue placeholder="Auto" />
      </SelectTrigger>
      <SelectContent>{LANGUAGES.map((lang) => <SelectItem key={lang.value} value={lang.value} className="text-sm">{lang.label}</SelectItem>)}</SelectContent>
    </Select>
  );

  if (state === "transcribing") return (
    <div className="mx-auto flex min-h-11 w-full max-w-[400px] items-center gap-1.5 px-1">
      <Button type="button" variant="ghost" size="sm" onClick={onDiscard} className="h-8 shrink-0 gap-1 px-2 text-xs"><X className="size-4" /> Cancel</Button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2 text-sm font-medium"><Spinner className="size-4 animate-spin" /><span>Transcribing…</span></div>
    </div>
  );

  if (state === "recorded") return (
    <div className="mx-auto flex min-h-11 w-full max-w-[400px] flex-nowrap items-center justify-between gap-1 px-1">
      <div className="flex items-center gap-1"><span className="text-xs tabular-nums text-muted-foreground">{formatTime(seconds)}</span><span className="text-sm">Voice note ready</span></div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDiscard}><Trash2 className="mr-1 size-4" />Discard</Button>
        <Button type="button" size="sm" onClick={onTranscribe}><Check className="mr-1 size-4" />Transcribe</Button>
        <Button type="button" size="sm" onClick={onSend}><Send className="mr-1 size-4" />Send</Button>
      </div>
    </div>
  );

  if (state === "error") return (
    <div className="mx-auto flex min-h-11 w-full max-w-[400px] flex-nowrap items-center gap-1.5 px-1">
      <span className="min-w-0 flex-1 text-sm text-destructive">{errorMessage || "Transcription failed."}</span>
      <Button type="button" size="sm" variant="secondary" onClick={onRetry}>Retry</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onDiscard}>Discard</Button>
    </div>
  );

  return (
    <div className="flex min-h-12 w-full items-center gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={onDiscard} className="h-8 shrink-0 gap-1 px-2 text-xs"><X className="size-4" />Cancel</Button>
      <div className="flex min-w-0 flex-1 items-center gap-1"><VoiceVisualizer level={level} active={state === "recording"} className="h-8 min-w-0 flex-1" /><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatTime(seconds)}</span></div>
      <Button type="button" size="sm" onClick={onTranscribe} className="h-8 shrink-0 gap-1 px-2 text-xs"><Check className="size-4" />Transcribe</Button>
      <Button type="button" size="sm" onClick={onSend} className="h-9 shrink-0 gap-1 px-2"><Send className="size-4" />Send</Button>
    </div>
  );
}