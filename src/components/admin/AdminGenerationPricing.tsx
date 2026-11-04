/**
 * Admin Control Center — GENERATION CREDIT COSTS.
 *
 * The single control for every credit rate the app charges. Values are read
 * from and written to the authoritative configuration service, so a change here
 * reaches the public pricing pages, the Studio calculators and the server-side
 * charge immediately, with no deployment.
 *
 * These are CREDIT COSTS, never money. Money plan prices are edited separately.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFirebaseAuth } from "@/lib/firebase";
import { getAdminConfiguration, updateConfiguration } from "@/lib/config.functions";
import { DEFAULT_GENERATION_PRICING, type GenerationPricing } from "@/lib/generation-pricing";

type Admin = Awaited<ReturnType<typeof getAdminConfiguration>>;
type SaveState = "idle" | "saving" | "saved";

function DecimalPriceInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const lastValue = useRef(value);
  useEffect(() => {
    if (!Object.is(value, lastValue.current)) {
      lastValue.current = value;
      setText(Number.isFinite(value) ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 15 }) : "0");
    }
  }, [value]);
  return <Input type="text" inputMode="decimal" autoComplete="off" maxLength={32} value={text} onChange={(event) => {
    const next = event.target.value;
    if (!/^\\d*(?:\\.\\d{0,15})?$/.test(next)) return;
    setText(next);
    const parsed = next === "" || next === "." ? 0 : Number(next);
    if (Number.isFinite(parsed)) { lastValue.current = parsed; onChange(parsed); }
  }} />;
}

const QUALITY_LABEL: Record<string, string> = {
  standard: "Standard",
  hd: "1080p",
  "2k": "2K",
  "4k": "4K Ultra HD",
};

function RateRow({
  title,
  note,
  rates,
  onChange,
}: {
  title: string;
  note: string;
  rates: Record<string, number>;
  onChange: (key: string, value: number) => void;
}) {
  return (
    <div className="panel space-y-3 p-5">
      <div>
        <h4 className="text-sm font-semibold">{title}</h4>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.keys(rates).map((key) => (
          <div key={key} className="space-y-1">
            <Label className="text-xs">{QUALITY_LABEL[key] ?? key}</Label>
            <DecimalPriceInput value={rates[key] ?? 0} onChange={(value) => onChange(key, value)} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminGenerationPricing() {
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<Admin | null>(null);
  const [draft, setDraft] = useState<GenerationPricing | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const load = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setLoading(true);
    try {
      const idToken = await current.getIdToken();
      const result = await getAdminConfiguration({ data: { idToken } });
      setConfig(result);
      setDraft(result.generation);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load configuration");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const dirty = Boolean(
    draft && config && JSON.stringify(draft) !== JSON.stringify(config.generation),
  );

  const save = async () => {
    if (!draft || !config) return;
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    setSaveState("saving");
    try {
      const idToken = await current.getIdToken();
      const confirmed = await updateConfiguration({
        data: {
          idToken,
          patch: {
            video: draft.video,
            videoEdit: draft.videoEdit,
            animation: draft.animation,
            image: draft.image,
            music: draft.music,
            camera: draft.camera,
          },
          expectedVersion: config.version || undefined,
        },
      });
      setConfig({ ...config, generation: confirmed });
      setDraft(confirmed);
      setSaveState("saved");
      // Every open screen picks up the new rates on its next read.
      await queryClient.invalidateQueries({ queryKey: ["public-configuration"] });
      window.setTimeout(() => setSaveState("idle"), 2500);
    } catch (error) {
      setSaveState("idle");
      toast.error(error instanceof Error ? error.message : "Save failed");
    }
  };

  if (loading || !draft) {
    return (
      <Section title="Generation credit costs" className="pt-0">
        <div className="panel flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading live configuration…
        </div>
      </Section>
    );
  }

  return (
    <Section title="Generation credit costs" className="pt-0">
      <div className="space-y-4">
        <p className="text-xs text-muted-foreground">
          These are the live credit rates the server charges. Changes apply immediately across the
          app — the cost shown to a customer and the amount deducted always come from this one
          place. Cartoon animation is priced separately from normal video on purpose.
        </p>

        <RateRow
          title="Video Creator — credits per second of generated video"
          note="Normal text, image and script driven video. Independent of cartoon animation."
          rates={draft.video.rates}
          onChange={(key, value) =>
            setDraft({
              ...draft,
              video: { ...draft.video, rates: { ...draft.video.rates, [key]: value } },
            })
          }
        />

        <RateRow
          title="Video Editor — credits per second of the uploaded video"
          note="Charged on the real detected duration of the source file."
          rates={draft.videoEdit.rates}
          onChange={(key, value) =>
            setDraft({
              ...draft,
              videoEdit: { ...draft.videoEdit, rates: { ...draft.videoEdit.rates, [key]: value } },
            })
          }
        />

        <div className="panel space-y-3 p-5">
          <div>
            <h4 className="text-sm font-semibold">
              Animation / Cartoon Studio — credits per generated second
            </h4>
            <p className="text-xs text-muted-foreground">
              The official BQ Sqwad cartoon rate. Completely separate from the Video Creator rates
              above; the Animation Studio, its cost estimates and its render charge all read this
              value.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs">Credits per second</Label>
              <DecimalPriceInput
                value={draft.animation.creditsPerSecond}
                onChange={(value) => setDraft({ ...draft, animation: { ...draft.animation, creditsPerSecond: value } })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Longest cartoon (seconds)</Label>
              <Input
                type="number"
                min={1}
                step={5}
                value={draft.animation.maxSeconds}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    animation: { ...draft.animation, maxSeconds: Number(e.target.value) },
                  })
                }
              />
            </div>
          </div>
        </div>

        <RateRow
          title="AI images — credits per completed image"
          note="Image generation and image editing."
          rates={draft.image}
          onChange={(key, value) => setDraft({ ...draft, image: { ...draft.image, [key]: value } })}
        />
        <RateRow
          title="AI music and audio — credits per second"
          note="Music studio and generated audio."
          rates={draft.music}
          onChange={(key, value) => setDraft({ ...draft, music: { ...draft.music, [key]: value } })}
        />
        <RateRow
          title="Live Camera AI — credits per second"
          note="Live vision sessions."
          rates={draft.camera}
          onChange={(key, value) =>
            setDraft({ ...draft, camera: { ...draft.camera, [key]: value } })
          }
        />

        <div className="panel flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-xs text-muted-foreground">
            {dirty
              ? "Unsaved changes. Nothing is charged differently until you save."
              : "Live values — this is exactly what the server charges."}
          </p>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDraft(DEFAULT_GENERATION_PRICING)}
              disabled={saveState === "saving"}
            >
              <RotateCcw className="mr-2 size-4" /> Reset to BQ defaults
            </Button>
            <Button
              variant="hero"
              size="sm"
              onClick={save}
              disabled={!dirty || saveState === "saving"}
            >
              {saveState === "saving" ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Saving…
                </>
              ) : saveState === "saved" ? (
                <>
                  <Check className="mr-2 size-4" /> Saved
                </>
              ) : (
                <>
                  <Save className="mr-2 size-4" /> Save rates
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}
