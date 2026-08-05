import { useEffect, useState } from "react";
import { Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCredits } from "@/lib/credits-context";
import { editStudioImage, getStudioQualityPricing } from "@/lib/studio.functions";
import { imageEditCost, QUALITY_LABEL, type QualityLevel } from "@/lib/quality-pricing";
import type { QualityPricing } from "@/lib/quality-pricing";
import {
  AttachBar,
  errorMessage,
  idToken,
  readFile,
  type Attachment,
  type Generation,
} from "@/components/studio/studio-shared";
import { StudioConfirmDialog } from "@/components/studio/StudioConfirmDialog";

type Operation =
  | "remove-background"
  | "replace-background-text"
  | "replace-background-image"
  | "enhance"
  | "remove-object"
  | "replace-object";

const OPERATIONS: Array<{
  id: Operation;
  label: string;
  needsDetail?: boolean;
  needsBgImage?: boolean;
}> = [
  { id: "remove-background", label: "Remove background" },
  { id: "replace-background-text", label: "Replace background (describe it)", needsDetail: true },
  { id: "replace-background-image", label: "Replace background (upload one)", needsBgImage: true },
  { id: "enhance", label: "Enhance photo" },
  { id: "remove-object", label: "Remove an object", needsDetail: true },
  { id: "replace-object", label: "Replace an object", needsDetail: true },
];

const QUALITIES: QualityLevel[] = ["standard", "hd", "2k", "4k"];

export function ImageEditPanel({ onGenerated }: { onGenerated: (record: Generation) => void }) {
  const { total: creditTotal, ensureCredits, openUpgrade } = useCredits();
  const [pricing, setPricing] = useState<QualityPricing | undefined>(undefined);
  const [operation, setOperation] = useState<Operation>("remove-background");
  const [detail, setDetail] = useState("");
  const [quality, setQuality] = useState<QualityLevel>("standard");
  const [image, setImage] = useState<Attachment[]>([]);
  const [backgroundImage, setBackgroundImage] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void getStudioQualityPricing()
      .then((p) => setPricing(p as QualityPricing))
      .catch(() => {});
  }, []);

  const cost = imageEditCost(pricing, quality);
  const op = OPERATIONS.find((o) => o.id === operation)!;
  const canSubmit =
    image.length > 0 &&
    (!op.needsDetail || detail.trim().length > 0) &&
    (!op.needsBgImage || backgroundImage.length > 0);

  const openConfirm = () => {
    if (!canSubmit) return;
    if (!ensureCredits(cost)) return;
    setConfirmOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const record = (await editStudioImage({
        data: {
          idToken: await idToken(),
          operation,
          detail,
          quality,
          image: { name: image[0].name, mimeType: image[0].mimeType, dataUrl: image[0].dataUrl },
          backgroundImage: backgroundImage[0]
            ? {
                name: backgroundImage[0].name,
                mimeType: backgroundImage[0].mimeType,
                dataUrl: backgroundImage[0].dataUrl,
              }
            : undefined,
        },
      })) as Generation;
      onGenerated(record);
      setConfirmOpen(false);
      toast.success("Image edited — preview and download below.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Photo to edit</Label>
        <AttachBar
          accept="image/*"
          hint="Upload the photo you want to edit."
          files={image}
          onChange={setImage}
          disabled={busy}
          max={1}
        />
      </div>

      <div className="space-y-2">
        <Label>Operation</Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {OPERATIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOperation(item.id)}
              className={`rounded-lg border px-3 py-2 text-left text-sm transition ${
                operation === item.id
                  ? "border-neon/60 bg-neon/10"
                  : "border-border/60 hover:border-neon/40"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {op.needsDetail && (
        <div className="space-y-2">
          <Label htmlFor="edit-detail">
            {operation === "replace-background-text"
              ? "Describe the new background"
              : operation === "remove-object"
                ? "Describe what to remove"
                : "Describe the replacement"}
          </Label>
          <Textarea
            id="edit-detail"
            rows={3}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="e.g. a sunny beach at golden hour"
          />
        </div>
      )}

      {op.needsBgImage && (
        <div className="space-y-2">
          <Label>Background photo</Label>
          <AttachBar
            accept="image/*"
            hint="Upload the background you want to use."
            files={backgroundImage}
            onChange={setBackgroundImage}
            disabled={busy}
            max={1}
          />
        </div>
      )}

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
              <span className="rounded-full border border-neon/40 px-2 py-0.5 text-xs text-neon">
                {imageEditCost(pricing, q)} credits
              </span>
            </button>
          ))}
        </div>
      </div>

      <Button disabled={busy || !canSubmit} onClick={openConfirm}>
        <Wand2 className="mr-2 size-4" /> Edit image
      </Button>

      <StudioConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !busy && setConfirmOpen(open)}
        title={`${op.label} in ${QUALITY_LABEL[quality]}`}
        quality={QUALITY_LABEL[quality]}
        cost={cost}
        balance={creditTotal}
        busy={busy}
        onConfirm={() => {
          if (creditTotal !== null && creditTotal < cost) {
            setConfirmOpen(false);
            openUpgrade(`You need ${cost} credits for this edit.`);
            return;
          }
          void submit();
        }}
      />
    </div>
  );
}
