/**
 * Voice selection UI shared by Settings (personal voice), the Audio Translator
 * and the Business assistant editor. Every voice is free for every account —
 * only cloned brand voices (passed in via `extraOptions`) are plan-gated.
 */
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Play, Square } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VOICE_OPTIONS, previewLine, voiceById, type VoiceOption } from "@/lib/voices";
import { cancelSpeech, speakText } from "@/lib/speech";

export type ExtraVoiceOption = { id: string; name: string; blurb: string; disabled?: boolean };

function useVoicePreview() {
  const [playing, setPlaying] = useState<string | null>(null);

  const stop = () => {
    cancelSpeech();
    setPlaying(null);
  };

  const preview = async (voiceId: string, lang: string, sample?: string) => {
    if (playing === voiceId) {
      stop();
      return;
    }
    cancelSpeech();
    setPlaying(voiceId);
    try {
      await speakText(sample ?? previewLine(lang), { voiceId, lang });
    } catch {
      toast.error("Could not play that voice preview.");
    } finally {
      setPlaying((current) => (current === voiceId ? null : current));
    }
  };

  return { playing, preview, stop };
}

/** Full card grid — used on the Settings page. */
export function VoicePicker({
  value,
  onChange,
  lang = "en",
  extraOptions = [],
  sample,
}: {
  value: string;
  onChange: (voiceId: string) => void;
  lang?: string;
  extraOptions?: ExtraVoiceOption[];
  sample?: string;
}) {
  const { playing, preview } = useVoicePreview();

  const cards: Array<{
    id: string;
    name: string;
    blurb: string;
    meta: string;
    disabled?: boolean;
  }> = [
    ...VOICE_OPTIONS.map((v: VoiceOption) => ({
      id: v.id,
      name: v.name,
      blurb: v.blurb,
      meta: `${v.accent} · ${v.tone}`,
    })),
    ...extraOptions.map((v) => ({
      id: v.id,
      name: v.name,
      blurb: v.blurb,
      meta: "Your brand voice",
      disabled: v.disabled,
    })),
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {cards.map((card) => {
        const selected = card.id === value;
        return (
          <div
            key={card.id}
            className={cn(
              "flex items-start justify-between gap-4 rounded-xl border p-5 transition-colors",

              selected ? "border-primary/60 bg-primary/5" : "border-border/60 hover:border-border",
              card.disabled && "opacity-50",
            )}
          >
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              disabled={card.disabled}
              aria-pressed={selected}
              onClick={() => onChange(card.id)}
            >
              <p className="truncate text-lg font-bold">{card.name}</p>
              <p className="truncate text-sm text-muted-foreground">{card.blurb}</p>
              <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                {card.meta}
              </p>

            </button>
            <Button
              type="button"
              variant="silver"
              size="lg"
              className="h-12 w-12 p-0"

              aria-label={`Preview the ${card.name} voice`}
              disabled={card.disabled}
              onClick={() => void preview(card.id, lang, sample)}
            >
              {playing === card.id ? <Square className="size-6" /> : <Play className="size-6" />}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/** Compact dropdown + preview — used inside the translator and forms. */
export function VoiceSelect({
  value,
  onChange,
  lang = "en",
  extraOptions = [],
  label = "AI voice",
  className,
}: {
  value: string;
  onChange: (voiceId: string) => void;
  lang?: string;
  extraOptions?: ExtraVoiceOption[];
  label?: string;
  className?: string;
}) {
  const { playing, preview } = useVoicePreview();
  const current = voiceById(value);

  return (
    <div className={cn("flex items-end gap-2", className)}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger aria-label={label}>
            <SelectValue placeholder="Choose a voice" />
          </SelectTrigger>
          <SelectContent>
            {VOICE_OPTIONS.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {v.name} — {v.accent}
              </SelectItem>
            ))}
            {extraOptions.map((v) => (
              <SelectItem key={v.id} value={v.id} disabled={v.disabled}>
                {v.name} (brand voice)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        variant="silver"
        size="icon"
        aria-label={`Preview the ${current?.name ?? "selected"} voice`}
        onClick={() => void preview(value, lang)}
      >
        {playing === value ? (
          <Spinner className="size-4 animate-pulse" />
        ) : (
          <Play className="size-4" />
        )}
      </Button>
    </div>
  );
}
