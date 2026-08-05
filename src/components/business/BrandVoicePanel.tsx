/**
 * §5 Custom brand voice manager (Business Premium / Enterprise add-on).
 *
 * The business records or uploads a short sample, names the person who
 * consented and confirms it owns the rights — the server refuses to create a
 * voice without that confirmation. Samples are sent once and never stored in
 * the browser; the provider voice id is encrypted at rest.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  createBrandVoice,
  listBrandVoices,
  removeBrandVoice,
} from "@/lib/business-workspace.functions";

export type BrandVoice = {
  id: string;
  name: string;
  status: "pending" | "ready" | "failed";
  language: string;
  note: string;
  consentName: string;
};

/** Reads a file as raw base64 (no data-URL prefix). */
function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

export function BrandVoicePanel({
  idToken,
  onVoicesChange,
}: {
  idToken: () => Promise<string>;
  onVoicesChange?: (voices: BrandVoice[]) => void;
}) {
  const [voices, setVoices] = useState<BrandVoice[]>([]);
  const [name, setName] = useState("");
  const [consentName, setConsentName] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const publish = (next: BrandVoice[]) => {
    setVoices(next);
    onVoicesChange?.(next);
  };

  useEffect(() => {
    void (async () => {
      try {
        const result = await listBrandVoices({ data: { idToken: await idToken() } });
        publish(result.voices as BrandVoice[]);
      } catch {
        /* the panel simply stays empty when the list cannot load */
      }
    })();
    // idToken is stable for the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!name.trim()) {
      toast.error("Name your brand voice first.");
      return;
    }
    if (!consent || consentName.trim().length < 2) {
      toast.error("Confirm the rights and name the person who consented.");
      return;
    }
    setBusy(true);
    try {
      const result = await createBrandVoice({
        data: {
          idToken: await idToken(),
          name: name.trim(),
          language: "en",
          consentConfirmed: true,
          consentName: consentName.trim(),
          sampleBase64: await toBase64(file),
          sampleMime: file.type || "audio/mpeg",
        },
      });
      publish(result.voices as BrandVoice[]);
      setName("");
      toast.success(
        result.voice.status === "ready"
          ? "Brand voice ready — select it on any assistant."
          : result.voice.note,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create that brand voice.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      const result = await removeBrandVoice({ data: { idToken: await idToken(), id } });
      publish(result.voices as BrandVoice[]);
      toast.success("Brand voice removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove that voice.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/50 bg-card/40 p-5">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Mic className="size-4" /> Your own brand voice
        </h3>
        <p className="text-xs text-muted-foreground">
          Upload 15–60 seconds of clean speech. Your assistant can then answer voice and call
          conversations in your brand's own voice instead of a catalogue voice.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          placeholder="Voice name (e.g. Ada — Sales)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          placeholder="Who consented? (full name)"
          value={consentName}
          onChange={(e) => setConsentName(e.target.value)}
        />
      </div>
      <label className="flex items-start gap-3 text-xs text-muted-foreground">
        <Switch checked={consent} onCheckedChange={setConsent} aria-label="Confirm voice rights" />
        <span>
          I confirm we own the rights to this recording and the speaker has consented to it being
          cloned for our assistant. Impersonating anyone else is not permitted.
        </span>
      </label>

      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => void upload(e.target.files?.[0])}
      />
      <Button
        variant="silver"
        size="sm"
        disabled={busy || !consent}
        onClick={() => fileRef.current?.click()}
      >
        {busy ? (
          <Loader2 className="mr-2 size-4 animate-spin" />
        ) : (
          <Upload className="mr-2 size-4" />
        )}
        Upload voice sample
      </Button>

      <div className="space-y-2">
        {voices.length === 0 ? (
          <p className="text-xs text-muted-foreground">No brand voice yet.</p>
        ) : (
          voices.map((voice) => (
            <div
              key={voice.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-border/50 p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{voice.name}</p>
                <p className="text-xs text-muted-foreground">{voice.note}</p>
                <p className="text-[11px] text-muted-foreground/70">
                  Rights confirmed by {voice.consentName}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge variant={voice.status === "ready" ? "default" : "secondary"}>
                  {voice.status}
                </Badge>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${voice.name}`}
                  disabled={busy}
                  onClick={() => void remove(voice.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
