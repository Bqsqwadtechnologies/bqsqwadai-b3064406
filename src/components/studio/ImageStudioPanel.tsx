import { useEffect, useState } from "react";
import { ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import { generateStudioImage, getStudioPrices } from "@/lib/studio.functions";
import {
  AttachBar,
  errorMessage,
  idToken,
  type Attachment,
  type Generation,
} from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";

type ImageQuality = "standard" | "hd" | "4k";

const QUALITIES: Array<{ id: ImageQuality; label: string; priceKey: string }> = [
  { id: "standard", label: "Standard", priceKey: "image-basic" },
  { id: "hd", label: "HD", priceKey: "image-hd" },
  { id: "4k", label: "4K", priceKey: "image-4k" },
];

export function ImageStudioPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, ensureCredits, openUpgrade } = useCredits();
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [prompt, setPrompt] = useState("");
  const [quality, setQuality] = useState<ImageQuality>("standard");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void getStudioPrices()
      .then((p) => setPrices(p as Record<string, number>))
      .catch(() => {});
  }, []);

  const active = QUALITIES.find((q) => q.id === quality)!;
  const cost = prices[active.priceKey] ?? 20;
  const canSubmit = prompt.trim().length >= 3;

  const openConfirm = () => {
    if (!canSubmit) return;
    if (!ensureCredits(cost)) return;
    setConfirmOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const record = (await generateStudioImage({
        data: {
          idToken: await idToken(),
          prompt: prompt.trim(),
          quality,
          attachments: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataUrl: f.dataUrl,
          })),
        },
      })) as Generation;
      onGenerated(record);
      setConfirmOpen(false);
      toast.success("Image ready — preview and download below.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="image-prompt">Describe the image</Label>
        <Textarea
          id="image-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. a cinematic portrait of a lion at golden hour, ultra detailed"
        />
      </div>

      <div className="space-y-2">
        <Label>Reference photos (optional)</Label>
        <AttachBar
          accept="image/*"
          hint="Attach reference photos to guide the result."
          files={files}
          onChange={setFiles}
          disabled={busy}
          max={4}
        />
      </div>

      <div className="space-y-2">
        <Label>Quality</Label>
        <div className="flex flex-wrap gap-2">
          {QUALITIES.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setQuality(q.id)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                quality === q.id
                  ? "border-neon/60 bg-neon/10"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              {q.label}
              <span className="rounded-full border border-neon/40 px-2 py-0.5 text-xs text-neon">
                {prices[q.priceKey] ?? "—"} credits
              </span>
            </button>
          ))}
        </div>
      </div>

      <Button disabled={busy || !canSubmit} onClick={openConfirm}>
        {busy ? (
          <Loader2 className="mr-2 size-4 animate-spin" />
        ) : (
          <ImageIcon className="mr-2 size-4" />
        )}
        Generate image
      </Button>

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title={`Generate image in ${active.label}`}
        quality={active.label}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(`You need ${cost} credits for this image.`);
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
