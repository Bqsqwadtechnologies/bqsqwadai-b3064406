import { useEffect, useState } from "react";
import { Loader2, Music } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import { generateStudioMusic, getStudioQualityPricing } from "@/lib/studio.functions";
import { musicRate, timedCost, QUALITY_LABEL, type QualityLevel } from "@/lib/quality-pricing";
import type { QualityPricing } from "@/lib/quality-pricing";
import {
  AttachBar,
  errorMessage,
  idToken,
  type Attachment,
  type Generation,
} from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";

type Mode = "song" | "background" | "instrumental" | "sfx";

const MODES: Array<{ id: Mode; label: string; blurb: string }> = [
  { id: "song", label: "Song", blurb: "Full song with structure and vocals-style melody" },
  { id: "background", label: "Background music", blurb: "Ambient bed for videos or content" },
  { id: "instrumental", label: "Instrumental", blurb: "Melody-led track, no vocals" },
  { id: "sfx", label: "Sound effect", blurb: "A short, specific sound" },
];

const QUALITIES: QualityLevel[] = ["standard", "hd", "2k", "4k"];

export function MusicStudioPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, refresh: refreshCredits, ensureCredits, openUpgrade } = useCredits();
  const [pricing, setPricing] = useState<QualityPricing | undefined>(undefined);
  const [mode, setMode] = useState<Mode>("song");
  const [prompt, setPrompt] = useState("");
  const [seconds, setSeconds] = useState(30);
  const [quality, setQuality] = useState<QualityLevel>("standard");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void getStudioQualityPricing()
      .then((p) => setPricing(p as QualityPricing))
      .catch(() => {});
  }, []);

  const maxSeconds = mode === "sfx" ? 15 : 180;
  const rate = musicRate(pricing, quality);
  const cost = timedCost(rate, seconds);
  const canSubmit = prompt.trim().length >= 3;

  const openConfirm = () => {
    if (!canSubmit) return;
    if (!ensureCredits(cost)) return;
    setConfirmOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const record = (await generateStudioMusic({
        data: {
          idToken: await idToken(),
          prompt,
          mode,
          seconds: Math.min(maxSeconds, seconds),
          quality,
          attachments: files.map(({ name, mimeType, dataUrl }) => ({ name, mimeType, dataUrl })),
        },
      })) as Generation;
      onGenerated(record);
      await refreshCredits();
      setConfirmOpen(false);
      toast.success("Track ready — preview and download below.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              if (m.id === "sfx" && seconds > 15) setSeconds(6);
            }}
            className={`rounded-lg border p-2.5 text-left text-sm transition ${
              mode === m.id ? "border-neon/60 bg-neon/10" : "border-border/60 hover:border-neon/40"
            }`}
          >
            <p className="font-medium">{m.label}</p>
            <p className="text-[11px] leading-tight text-muted-foreground">{m.blurb}</p>
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <Label htmlFor="music-prompt">Style or description</Label>
        <Textarea
          id="music-prompt"
          rows={3}
          placeholder="Warm lo-fi afrobeat loop, mellow keys, relaxed 90 BPM…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="music-seconds">Duration: {seconds}s</Label>
        <input
          id="music-seconds"
          type="range"
          min={5}
          max={maxSeconds}
          step={1}
          value={Math.min(seconds, maxSeconds)}
          onChange={(e) => setSeconds(Number(e.target.value))}
          className="w-full accent-[hsl(var(--neon,200_100%_60%))]"
        />
      </div>

      <div className="space-y-2">
        <Label>Quality</Label>
        <div className="flex flex-wrap gap-2">
          {QUALITIES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuality(q)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                quality === q
                  ? "border-neon/60 bg-neon/10"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              {QUALITY_LABEL[q]}
            </button>
          ))}
        </div>
        <p className="text-sm">
          Cost: <span className="font-semibold text-neon">{cost} credits</span>{" "}
          <span className="text-xs text-muted-foreground">
            ({Math.min(seconds, maxSeconds)}s × {rate} credits/second)
          </span>
        </p>
      </div>

      <AttachBar
        accept="audio/*,image/*,text/*,.pdf"
        hint="Attach a reference track, lyric sheet or mood image."
        files={files}
        onChange={setFiles}
        disabled={busy}
      />

      <Button disabled={busy || !canSubmit} onClick={openConfirm}>
        {busy ? (
          <Loader2 className="mr-2 size-4 animate-spin" />
        ) : (
          <Music className="mr-2 size-4" />
        )}
        Generate music
      </Button>

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title={`${MODES.find((m) => m.id === mode)!.label} in ${QUALITY_LABEL[quality]}`}
        quality={QUALITY_LABEL[quality]}
        duration={`${Math.min(seconds, maxSeconds)}s`}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(`You need ${cost} credits for this track.`);
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
