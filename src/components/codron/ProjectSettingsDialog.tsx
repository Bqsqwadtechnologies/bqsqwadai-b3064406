/**
 * Project settings for a BQ-Codron workspace: encrypted secrets (API keys
 * available to the app and the agent as environment variables, never shown
 * again) and the project's own commands and standing instructions.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, Save, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_PROJECT_SETTINGS,
  normalizeSecretName,
  validateSecret,
  type CodronProjectSettings,
} from "@/lib/codron-extras";

type Act = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;
type Secret = { name: string; updatedAt: string };

export function ProjectSettingsDialog({
  open,
  onOpenChange,
  act,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  act: Act;
}) {
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [settings, setSettings] = useState<CodronProjectSettings>(DEFAULT_PROJECT_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([act({ action: "secrets" }), act({ action: "settings" })]);
      setSecrets((a.secrets as Secret[]) ?? []);
      setSettings({
        ...DEFAULT_PROJECT_SETTINGS,
        ...((b.settings as CodronProjectSettings) ?? {}),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load project settings.");
    } finally {
      setLoading(false);
    }
  }, [act]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const addSecret = async () => {
    const n = normalizeSecretName(name);
    const problem = validateSecret(n, value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const r = await act({ action: "secret_set", name: n, value });
      setSecrets((r.secrets as Secret[]) ?? []);
      setName("");
      setValue("");
      toast.success(`${n} saved.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the secret.");
    } finally {
      setBusy(false);
    }
  };
  const removeSecret = async (n: string) => {
    if (!window.confirm(`Delete ${n}? Apps that use it will stop working until you add it again.`))
      return;
    setBusy(true);
    try {
      const r = await act({ action: "secret_delete", name: n });
      setSecrets((r.secrets as Secret[]) ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the secret.");
    } finally {
      setBusy(false);
    }
  };
  const saveSettings = async () => {
    setBusy(true);
    try {
      const r = await act({ action: "settings_set", settings });
      setSettings(r.settings as CodronProjectSettings);
      toast.success("Project settings saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof CodronProjectSettings, label: string, placeholder: string) => (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <Input
        value={String(settings[key] ?? "")}
        placeholder={placeholder}
        onChange={(e) =>
          setSettings({
            ...settings,
            [key]: key === "port" ? Number(e.target.value.replace(/\D/g, "")) || 0 : e.target.value,
          })
        }
      />
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings2 className="h-4 w-4" /> Project settings
          </DialogTitle>
          <DialogDescription>Secrets and preferences for this project only.</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <Tabs defaultValue="secrets">
            <TabsList className="w-full">
              <TabsTrigger value="secrets" className="flex-1">
                Secrets
              </TabsTrigger>
              <TabsTrigger value="project" className="flex-1">
                Project
              </TabsTrigger>
            </TabsList>
            <TabsContent value="secrets" className="space-y-3 pt-2">
              <p className="text-xs text-muted-foreground">
                API keys and passwords your app needs (for example a payment or weather service).
                They are stored encrypted, given to your app as environment variables, and never
                shown again — not even to BQ-Codron.
              </p>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {secrets.length === 0 && (
                  <li className="p-3 text-sm text-muted-foreground">No secrets yet.</li>
                )}
                {secrets.map((s) => (
                  <li key={s.name} className="flex items-center gap-2 p-2.5 text-sm">
                    <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs">{s.name}</span>
                    <span className="text-[11px] text-muted-foreground">••••••</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label={`Delete ${s.name}`}
                      disabled={busy}
                      onClick={() => void removeSecret(s.name)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="NAME (e.g. API_KEY)"
                  aria-label="Secret name"
                />
                <Input
                  type="password"
                  autoComplete="off"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="Value"
                  aria-label="Secret value"
                />
                <Button onClick={() => void addSecret()} disabled={busy || !name.trim() || !value}>
                  Add
                </Button>
              </div>
            </TabsContent>
            <TabsContent value="project" className="space-y-3 pt-2">
              <p className="text-xs text-muted-foreground">
                Optional. BQ-Codron detects these by itself; set them only to override.
              </p>
              {field("folder", "Main folder", "e.g. web (leave empty for the whole workspace)")}
              {field("devCommand", "Start command", "e.g. npm run dev -- --host 0.0.0.0")}
              {field("buildCommand", "Build command", "e.g. npm run build")}
              {field("outputFolder", "Build output folder", "e.g. dist")}
              {field("port", "Preview port", "5173")}
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Standing instructions</span>
                <Textarea
                  rows={4}
                  value={settings.instructions}
                  onChange={(e) => setSettings({ ...settings, instructions: e.target.value })}
                  placeholder="For example: Use British English. Keep the green brand colour. Always make it work on phones."
                />
              </label>
              <Button onClick={() => void saveSettings()} disabled={busy} className="w-full">
                <Save className="mr-1 h-4 w-4" /> Save settings
              </Button>
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
