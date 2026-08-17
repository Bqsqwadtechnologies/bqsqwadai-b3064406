import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  APPROVAL_STATUSES,
  HQ_AREAS,
  PROVIDER_STATE_LABEL,
  VEHICLES,
  type ApprovalStatus,
} from "@/lib/animation-catalog";
import {
  getOfficialStudio,
  saveAnimationConfigFn,
  saveLandlyLocationFn,
  saveOfficialCharacterFn,
  setOfficialCharacterStatus,
} from "@/lib/animation.functions";

export const Route = createFileRoute("/animation/official")({
  head: () => ({
    meta: [
      { title: "BQ Sqwad Official Animation Studio (administrators)" },
      {
        name: "description",
        content:
          "Administrator-only production environment for official BQ Sqwad characters, the Landly universe, vehicles and official episodes.",
      },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "BQ Sqwad Official Animation Studio" },
      {
        property: "og:description",
        content: "Administrator-only BQ Sqwad official animation production environment.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OfficialStudioPage,
});

type Studio = Awaited<ReturnType<typeof getOfficialStudio>>;
type Character = Studio["characters"][number];

const CHARACTER_FIELDS: Array<{ key: keyof Character; label: string; long?: boolean }> = [
  { key: "cartoonName", label: "Cartoon name" },
  { key: "role", label: "Role" },
  { key: "description", label: "Description", long: true },
  { key: "storyPurpose", label: "Story purpose", long: true },
  { key: "appearance", label: "Visual identity (face, hair, eyes, skin)", long: true },
  { key: "costume", label: "Costume, shoes and accessories", long: true },
  { key: "mainColors", label: "Main colours" },
  { key: "secondaryColors", label: "Secondary colours" },
  { key: "ageCategory", label: "Cartoon age category" },
  { key: "heightNote", label: "Cartoon height" },
  { key: "bodyProportions", label: "Body proportions / head-body ratio" },
  { key: "personality", label: "Personality", long: true },
  { key: "likes", label: "Likes" },
  { key: "dislikes", label: "Dislikes" },
  { key: "strengths", label: "Strengths" },
  { key: "weaknesses", label: "Weaknesses" },
  { key: "speakingStyle", label: "Speaking style" },
  { key: "dialogueStyle", label: "Dialogue style" },
  { key: "relationships", label: "Relationships with the other BQ Sqwad characters", long: true },
  { key: "movementProfile", label: "Movement profile", long: true },
];

function OfficialStudioPage() {
  const { user } = useAuth();
  const [studio, setStudio] = useState<Studio | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [selected, setSelected] = useState<string>("BQ-STAR-001");
  const [edit, setEdit] = useState<Partial<Character>>({});
  const [busy, setBusy] = useState(false);

  const token = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    return current ? current.getIdToken() : undefined;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const idToken = await token();
      if (!idToken) {
        setDenied(true);
        return;
      }
      const data = await getOfficialStudio({ data: { idToken } });
      setStudio(data);
      setDenied(false);
    } catch (error) {
      setDenied(true);
      toast.error(
        error instanceof Error ? error.message : "The Official Studio is restricted to administrators.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, user?.uid]);

  const character = studio?.characters.find((c) => c.id === selected) ?? null;

  const value = (key: keyof Character): string => {
    const draft = edit[key];
    if (typeof draft === "string") return draft;
    const stored = character?.[key];
    return typeof stored === "string" ? stored : "";
  };

  const saveCharacter = async () => {
    const idToken = await token();
    if (!idToken || !character) return;
    const patch: Record<string, string> = {};
    for (const [key, val] of Object.entries(edit)) {
      if (typeof val === "string") patch[key] = val;
    }
    if (Object.keys(patch).length === 0) return toast.info("Nothing to save yet.");
    setBusy(true);
    try {
      await saveOfficialCharacterFn({ data: { idToken, id: character.id, patch } });
      setEdit({});
      toast.success(`${character.name} saved as a new version.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that character.");
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: ApprovalStatus) => {
    const idToken = await token();
    if (!idToken || !character) return;
    setBusy(true);
    try {
      await setOfficialCharacterStatus({ data: { idToken, id: character.id, status } });
      toast.success(`${character.name} moved to ${status.toUpperCase()}.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the status.");
    } finally {
      setBusy(false);
    }
  };

  const setMode = async (mode: "demo" | "live") => {
    const idToken = await token();
    if (!idToken) return;
    setBusy(true);
    try {
      await saveAnimationConfigFn({ data: { idToken, mode } });
      toast.success(`Animation set to ${mode === "live" ? "LIVE" : "DEMO"} mode.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the mode.");
    } finally {
      setBusy(false);
    }
  };

  const saveLocation = async (id: string, patch: { name: string; description: string }) => {
    const idToken = await token();
    if (!idToken) return;
    setBusy(true);
    try {
      await saveLandlyLocationFn({ data: { idToken, id, ...patch } });
      toast.success("Landly location saved.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that location.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <Section>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Checking your access…
          </div>
        </Section>
      </Layout>
    );
  }

  if (denied || !studio) {
    return (
      <Layout>
        <PageHeader
          title="BQ Sqwad Official Animation Studio"
          description="This production environment is restricted to BQ Sqwad administrators."
        />
        <Section>
          <p className="text-sm text-muted-foreground">
            Official BQ Sqwad characters, Landly and official episodes can only be edited by an
            administrator. You can still build your own private animation projects.
          </p>
          <Button asChild className="mt-3">
            <Link to="/animation">Open My Animation Studio</Link>
          </Button>
        </Section>
      </Layout>
    );
  }

  return (
    <Layout>
      <PageHeader
        title="BQ Sqwad Official Animation Studio"
        description="Official characters, the Landly universe, vehicles, providers and official production — administrators only."
      />

      <Section title="Provider control">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {studio.providers.map((provider) => (
            <div key={provider.id} className="rounded-xl border border-border bg-card p-4">
              <p className="text-sm text-muted-foreground">{provider.label}</p>
              <p className="mt-1 font-semibold">{PROVIDER_STATE_LABEL[provider.state]}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Last success: {provider.lastSuccessAt ?? "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                Last failure: {provider.lastFailureAt ?? "—"}
              </p>
              {provider.lastError ? (
                <p className="mt-1 text-xs text-destructive">{provider.lastError}</p>
              ) : null}
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Badge variant="secondary">
            Mode: {studio.config.mode === "live" ? "LIVE" : "DEMO"}
          </Badge>
          <Badge variant="secondary">{studio.config.creditsPerSecond} credits / second</Badge>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("demo")}>
            Set DEMO mode
          </Button>
          <Button size="sm" disabled={busy} onClick={() => setMode("live")}>
            Set LIVE mode
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Demo mode never charges credits and never produces a video. Live mode only renders when a
          real animation provider is configured on the server.
        </p>
      </Section>

      <Section
        title="Character engine"
        description="Official BQ Sqwad master characters. Every save creates a new version; previous versions are never destroyed."
      >
        <div className="flex flex-wrap gap-2">
          {studio.characters.map((option) => (
            <Button
              key={option.id}
              size="sm"
              variant={selected === option.id ? "default" : "outline"}
              onClick={() => {
                setSelected(option.id);
                setEdit({});
              }}
            >
              {option.name}
            </Button>
          ))}
        </div>

        {character ? (
          <div className="mt-4 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span className="font-semibold">{character.name}</span>
              <Badge variant="secondary">{character.id}</Badge>
              <Badge>{character.status.toUpperCase()}</Badge>
              <Badge variant="outline">v{character.version}</Badge>
              <span className="text-xs text-muted-foreground">
                Vehicle: {VEHICLES.find((v) => v.id === character.vehicleId)?.name ?? "—"}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {CHARACTER_FIELDS.map((field) => (
                <div key={String(field.key)} className={field.long ? "sm:col-span-2" : undefined}>
                  <Label htmlFor={String(field.key)}>{field.label}</Label>
                  {field.long ? (
                    <Textarea
                      id={String(field.key)}
                      rows={3}
                      value={value(field.key)}
                      onChange={(event) =>
                        setEdit((prev) => ({ ...prev, [field.key]: event.target.value }))
                      }
                    />
                  ) : (
                    <Input
                      id={String(field.key)}
                      value={value(field.key)}
                      onChange={(event) =>
                        setEdit((prev) => ({ ...prev, [field.key]: event.target.value }))
                      }
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={saveCharacter} disabled={busy}>
                {busy ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Save className="mr-2 size-4" />
                )}
                Save new version
              </Button>
              {APPROVAL_STATUSES.map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant="outline"
                  disabled={busy || character.status === status}
                  onClick={() => setStatus(status)}
                >
                  {status.toUpperCase()}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Only ACTIVE official characters are used automatically in official production. Upload
              reference material through the asset library and confirm you hold permission for any
              real person's photo, voice or video.
            </p>
          </div>
        ) : null}
      </Section>

      <Section
        title="Landly universe"
        description="Established Landly locations stay visually consistent across every episode."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {studio.locations.map((location) => (
            <LandlyCard key={location.id} location={location} busy={busy} onSave={saveLocation} />
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-border bg-card p-4">
          <p className="text-sm font-medium">BQ Sqwad Headquarters — Landly</p>
          <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
            {HQ_AREAS.map((area) => (
              <li key={area}>{area}</li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Official vehicle library" description="Completely original BQ Sqwad vehicles.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {VEHICLES.map((vehicle) => (
            <div key={vehicle.id} className="rounded-xl border border-border bg-card p-4">
              <p className="text-sm font-semibold">{vehicle.name}</p>
              <p className="text-xs text-muted-foreground">{vehicle.id}</p>
              <p className="mt-2 text-sm text-muted-foreground">{vehicle.description}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Official projects">
        {studio.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No official episodes yet. Official episodes preserve the character, location, vehicle and
            voice versions they were built with.
          </p>
        ) : (
          <div className="space-y-2">
            {studio.projects.map((project) => (
              <div key={project.id} className="rounded-lg border border-border bg-card p-3">
                <p className="text-sm font-medium">{project.title}</p>
                <p className="text-xs text-muted-foreground">
                  {project.seconds}s · {project.characterIds.length} characters
                </p>
              </div>
            ))}
          </div>
        )}
      </Section>
    </Layout>
  );
}

function LandlyCard({
  location,
  busy,
  onSave,
}: {
  location: Studio["locations"][number];
  busy: boolean;
  onSave: (id: string, patch: { name: string; description: string }) => Promise<void>;
}) {
  const [name, setName] = useState(location.name);
  const [description, setDescription] = useState(location.description);
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">
        {location.id} · {location.category}
      </p>
      <Input className="mt-2" value={name} onChange={(event) => setName(event.target.value)} />
      <Textarea
        className="mt-2"
        rows={3}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <Button
        size="sm"
        className="mt-2"
        disabled={busy}
        onClick={() => onSave(location.id, { name, description })}
      >
        Save location
      </Button>
    </div>
  );
}