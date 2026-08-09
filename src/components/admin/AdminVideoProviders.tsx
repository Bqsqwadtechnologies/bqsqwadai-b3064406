import { useEffect, useState } from "react";
import { Loader2, Video } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  getVideoProviderAdmin,
  saveVideoModelAdmin,
  saveVideoProviderAdmin,
} from "@/lib/admin-extra.functions";
import { creditsToUsd } from "@/lib/video-models";

type Data = Awaited<ReturnType<typeof getVideoProviderAdmin>>;

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

const PREFERENCES = [
  { id: "auto" as const, label: "Auto (recommended)" },
  { id: "kling" as const, label: "Kling first" },
  { id: "veo" as const, label: "Veo first" },
];

export function AdminVideoProviders() {
  const [data, setData] = useState<Data | null>(null);
  const [model, setModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const result = await getVideoProviderAdmin({ data: { idToken: await token() } });
      setData(result);
      setModel(result.config.klingModel);
      setDenied(null);
    } catch (error) {
      setDenied(error instanceof Error ? error.message : "Access denied");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const config = await saveVideoProviderAdmin({
        data: { idToken: await token(), ...patch },
      });
      setData((prev) => (prev ? { ...prev, config } : prev));
      setModel(config.klingModel);
      toast.success("Video provider settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const saveModel = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const models = await saveVideoModelAdmin({ data: { idToken: await token(), ...patch } });
      setData((prev) => (prev ? { ...prev, models } : prev));
      toast.success("Video model saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the model.");
    } finally {
      setSaving(false);
    }
  };

  if (denied) {
    return (
      <Section className="py-8">
        <div className="panel p-6 text-sm text-muted-foreground">{denied}</div>
      </Section>
    );
  }

  return (
    <Section className="py-8">
      <div className="panel space-y-5 p-6">
        <div className="flex items-center gap-2">
          <Video className="size-5 text-neon" />
          <h2 className="text-lg font-semibold">Video providers</h2>
          {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>

        {data && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span
                className={`rounded-full border px-3 py-1 ${
                  data.kling.ok
                    ? "border-neon/50 bg-neon/10 text-neon"
                    : "border-destructive/50 bg-destructive/10 text-destructive"
                }`}
              >
                Kling: {data.kling.configured ? (data.kling.ok ? "connected" : "error") : "not configured"}
              </span>
              <span className="text-muted-foreground">{data.kling.message}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span
                className={`rounded-full border px-3 py-1 ${
                  data.kyma.ok
                    ? "border-neon/50 bg-neon/10 text-neon"
                    : "border-destructive/50 bg-destructive/10 text-destructive"
                }`}
              >
                Video API: {data.kyma.configured ? (data.kyma.ok ? "connected" : "error") : "not configured"}
              </span>
              <span className="text-muted-foreground">{data.kyma.message}</span>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold">Video models &amp; pricing</h3>
                <p className="text-xs text-muted-foreground">
                  The only place video pricing is set. Users are charged
                  credits&nbsp;per&nbsp;second × duration. Every change is recorded in the audit log.
                </p>
              </div>
              <div className="space-y-2">
                {data.models.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-border/60 p-3"
                  >
                    <div className="min-w-40 flex-1">
                      <p className="text-sm font-medium">{item.displayName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.resolution} · {item.durations.map((d) => `${d}s`).join(", ")} ·{" "}
                        {item.audio ? "with audio" : "no audio"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`rate-${item.id}`} className="text-xs">
                        Credits/sec
                      </Label>
                      <Input
                        id={`rate-${item.id}`}
                        type="number"
                        min={0.1}
                        step={0.1}
                        className="w-24"
                        defaultValue={item.creditPerSecond}
                        disabled={saving}
                        onBlur={(e) => {
                          const value = Number(e.target.value);
                          if (value > 0 && value !== item.creditPerSecond) {
                            void saveModel({ id: item.id, creditPerSecond: value });
                          }
                        }}
                      />
                      <span className="text-xs text-muted-foreground">
                        ≈ ${creditsToUsd(item.creditPerSecond).toFixed(2)}/sec
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant={item.active ? "default" : "outline"}
                      disabled={saving}
                      onClick={() => void saveModel({ id: item.id, active: !item.active })}
                    >
                      {item.active ? "Active" : "Inactive"}
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Preferred engine</Label>
              <div className="flex flex-wrap gap-2">
                {PREFERENCES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={saving}
                    onClick={() => void save({ preference: item.id })}
                    className={`rounded-lg border px-3 py-2 text-sm transition ${
                      data.config.preference === item.id
                        ? "border-neon/60 bg-neon/10"
                        : "border-border/60 hover:border-neon/40"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={data.config.klingEnabled ? "default" : "outline"}
                disabled={saving}
                onClick={() => void save({ klingEnabled: !data.config.klingEnabled })}
              >
                Kling {data.config.klingEnabled ? "enabled" : "disabled"}
              </Button>
              <Button
                size="sm"
                variant={data.config.fallback ? "default" : "outline"}
                disabled={saving}
                onClick={() => void save({ fallback: !data.config.fallback })}
              >
                Automatic fallback {data.config.fallback ? "on" : "off"}
              </Button>
            </div>

            <div className="space-y-2 sm:max-w-sm">
              <Label htmlFor="kling-model">Kling model</Label>
              <div className="flex gap-2">
                <Input
                  id="kling-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="kling-v2-1"
                />
                <Button size="sm" disabled={saving} onClick={() => void save({ klingModel: model })}>
                  Save
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Video jobs (recent)</p>
                <p className="text-xl font-semibold">{data.usage.total}</p>
              </div>
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Rendered by Kling</p>
                <p className="text-xl font-semibold">{data.usage.kling}</p>
              </div>
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Top models</p>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {data.usage.byModel.map((row) => (
                    <li key={row.model} className="flex justify-between gap-2">
                      <span className="truncate">{row.model}</span>
                      <span className="text-muted-foreground">{row.count}</span>
                    </li>
                  ))}
                  {data.usage.byModel.length === 0 && (
                    <li className="text-muted-foreground">No usage yet.</li>
                  )}
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Recent generation errors</p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {data.errors.map((item, index) => (
                  <li key={`${item.source}-${index}`} className="truncate">
                    <span className="text-foreground">{item.source}</span> — {item.message}
                  </li>
                ))}
                {data.errors.length === 0 && <li>No video errors logged.</li>}
              </ul>
            </div>
            <p className="text-xs text-muted-foreground">
              API keys are stored as backend secrets and are never shown here or sent to the browser.
            </p>
          </>
        )}
      </div>
    </Section>
  );
}
