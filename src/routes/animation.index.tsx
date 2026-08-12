import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Clapperboard,
  Film,
  Loader2,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  Copy,
} from "lucide-react";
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
  ANIMATION_CREDITS_PER_SECOND,
  ANIMATION_DURATIONS,
  OFFICIAL_CHARACTERS,
  animationCost,
  formatAnimationDuration,
} from "@/lib/animation-catalog";
import {
  deleteAnimationProject,
  duplicateAnimationProject,
  generateAnimation,
  getAnimationHome,
  saveAnimationProject,
} from "@/lib/animation.functions";

export const Route = createFileRoute("/animation/")({
  head: () => ({
    meta: [
      { title: "Animation Studio — BQ Sqwad AI cartoon production" },
      {
        name: "description",
        content:
          "Create original cartoons in the BQ Sqwad AI Animation Studio: characters, stories, scenes, voices and a full timeline. Cartoon generation costs 20 credits per second.",
      },
      { property: "og:title", content: "BQ Sqwad AI Animation Studio" },
      {
        property: "og:description",
        content:
          "A professional AI animation studio inside BQ Sqwad AI — characters, Landly, stories, scenes and cartoon rendering at 20 credits per second.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bqsqwadai.com/animation" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/animation" }],
  }),
  component: AnimationPage,
});

type Home = Awaited<ReturnType<typeof getAnimationHome>>;
type Project = Home["projects"][number];

const EMPTY_DRAFT = {
  id: undefined as string | undefined,
  title: "",
  logline: "",
  characterIds: [] as string[],
  locationId: "",
  language: "English",
  audience: "Children",
  seconds: 10,
  story: "",
};

function StateBadge({ state }: { state: string }) {
  const tone =
    state === "completed"
      ? "default"
      : state === "failed"
        ? "destructive"
        : ("secondary" as const);
  return <Badge variant={tone as "default"}>{state.toUpperCase()}</Badge>;
}

function AnimationPage() {
  const { user } = useAuth();
  const [home, setHome] = useState<Home | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT });
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const submitted = useRef<string | null>(null);

  const token = useCallback(async () => {
    const auth = getFirebaseAuth();
    const current = auth.currentUser;
    if (!current) return undefined;
    return current.getIdToken();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const idToken = await token();
      const data = await getAnimationHome({ data: idToken ? { idToken } : {} });
      setHome(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the Animation Studio.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, user?.uid]);

  const rate = home?.config.creditsPerSecond ?? ANIMATION_CREDITS_PER_SECOND;
  const estimate = useMemo(() => draft.seconds * rate, [draft.seconds, rate]);
  const demo = home?.config.mode !== "live" || home?.provider.state !== "connected";

  const openProject = (project: Project) => {
    setDraft({
      id: project.id,
      title: project.title,
      logline: project.logline,
      characterIds: project.characterIds,
      locationId: project.locationId,
      language: project.language,
      audience: project.audience,
      seconds: project.seconds,
      story: project.story,
    });
  };

  const save = async () => {
    const idToken = await token();
    if (!idToken) return toast.error("Please sign in to save an animation project.");
    if (!draft.title.trim()) return toast.error("Give your animation project a title.");
    setSaving(true);
    try {
      const saved = await saveAnimationProject({
        data: { idToken, official: false, ...draft, title: draft.title.trim() },
      });
      setDraft((prev) => ({ ...prev, id: saved.id }));
      toast.success("Project saved.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the project.");
    } finally {
      setSaving(false);
    }
  };

  const generate = async () => {
    const idToken = await token();
    if (!idToken) return toast.error("Please sign in to generate animation.");
    if (!draft.id) return toast.error("Save the project before generating animation.");
    const requestKey = `${draft.id}-${draft.seconds}-${Date.now().toString(36)}`;
    if (submitted.current === requestKey || generating) return;
    submitted.current = requestKey;
    setGenerating(true);
    try {
      const render = await generateAnimation({
        data: { idToken, projectId: draft.id, seconds: draft.seconds, requestKey },
      });
      if (render.state === "failed") {
        toast.error(render.message || "Generation failed.");
      } else {
        toast.success(`Render ${render.state} — ${render.charged} credits charged.`);
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  };

  const remove = async (id: string) => {
    const idToken = await token();
    if (!idToken) return;
    try {
      await deleteAnimationProject({ data: { idToken, id } });
      if (draft.id === id) setDraft({ ...EMPTY_DRAFT });
      toast.success("Project deleted.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete that project.");
    }
  };

  const duplicate = async (id: string) => {
    const idToken = await token();
    if (!idToken) return;
    try {
      await duplicateAnimationProject({ data: { idToken, id } });
      toast.success("Project duplicated.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not duplicate that project.");
    }
  };

  const toggleCharacter = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      characterIds: prev.characterIds.includes(id)
        ? prev.characterIds.filter((c) => c !== id)
        : [...prev.characterIds, id],
    }));
  };

  return (
    <Layout>
      <PageHeader
        title="Animation"
        description="The BQ Sqwad AI animation production studio — characters, stories, scenes, voices and cartoon rendering."
      />

      <Section>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clapperboard className="size-4" /> Cartoon generation
            </div>
            <p className="mt-2 text-2xl font-semibold">{rate} credits / second</p>
            <p className="mt-1 text-xs text-muted-foreground">
              5s = {5 * rate} · 10s = {10 * rate} · 30s = {30 * rate} · 60s = {60 * rate} credits
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Film className="size-4" /> Animation provider
            </div>
            <p className="mt-2 text-lg font-semibold">
              {demo ? "DEMO MODE" : "CONNECTED"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {demo
                ? "Live animation generation is not currently connected. Everything else is fully usable and no credits are charged."
                : "Live cartoon rendering is available."}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Shield className="size-4" /> Official studio
            </div>
            <p className="mt-2 text-lg font-semibold">BQ Sqwad — Landly</p>
            {home?.isAdmin ? (
              <Button asChild size="sm" className="mt-2">
                <Link to="/animation/official">Open Official Studio</Link>
              </Button>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Star, Ella, EP, Goodshina and Ziking are official BQ Sqwad characters, managed by
                administrators only.
              </p>
            )}
          </div>
        </div>
      </Section>

      <Section title="My Animation Studio" description="Your projects are private to your account.">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading your studio…
          </div>
        ) : !home?.signedIn ? (
          <div className="rounded-xl border border-border bg-card p-6">
            <p className="text-sm text-muted-foreground">
              Sign in to create your own animation projects, characters and stories.
            </p>
            <Button asChild className="mt-3">
              <Link to="/login">Sign in</Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <div className="space-y-3">
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => setDraft({ ...EMPTY_DRAFT })}
              >
                <Plus className="mr-2 size-4" /> New project
              </Button>
              {home.projects.length === 0 ? (
                <p className="text-sm text-muted-foreground">No projects yet.</p>
              ) : (
                home.projects.map((project) => (
                  <div
                    key={project.id}
                    className={`rounded-lg border p-3 ${
                      draft.id === project.id ? "border-primary" : "border-border"
                    } bg-card`}
                  >
                    <button
                      type="button"
                      className="text-left text-sm font-medium"
                      onClick={() => openProject(project)}
                    >
                      {project.title}
                    </button>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatAnimationDuration(project.seconds)} ·{" "}
                      {project.seconds * rate} credits
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => duplicate(project.id)}>
                        <Copy className="size-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => remove(project.id)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="title">Project title</Label>
                  <Input
                    id="title"
                    value={draft.title}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, title: event.target.value }))
                    }
                    placeholder="Rescue at Landly School"
                  />
                </div>
                <div>
                  <Label htmlFor="language">Language</Label>
                  <Input
                    id="language"
                    value={draft.language}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, language: event.target.value }))
                    }
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="logline">Story idea</Label>
                <Textarea
                  id="logline"
                  rows={3}
                  value={draft.logline}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, logline: event.target.value }))
                  }
                  placeholder="A storm blocks the road to Landly School and the team must clear it safely."
                />
              </div>

              <div>
                <Label>Characters</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {OFFICIAL_CHARACTERS.map((character) => (
                    <Button
                      key={character.id}
                      type="button"
                      size="sm"
                      variant={
                        draft.characterIds.includes(character.id) ? "default" : "outline"
                      }
                      onClick={() => toggleCharacter(character.id)}
                    >
                      {character.name}
                    </Button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Official BQ Sqwad characters can appear in your story, but only administrators can
                  edit their master profiles.
                </p>
              </div>

              <div>
                <Label>Landly location</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(home.locations ?? []).map((location) => (
                    <Button
                      key={location.id}
                      type="button"
                      size="sm"
                      variant={draft.locationId === location.id ? "default" : "outline"}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          locationId: prev.locationId === location.id ? "" : location.id,
                        }))
                      }
                    >
                      {location.name}
                    </Button>
                  ))}
                </div>
              </div>

              <div>
                <Label>Duration</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ANIMATION_DURATIONS.filter(
                    (seconds) => seconds <= (home.config.maxSeconds ?? 120),
                  ).map((seconds) => (
                    <Button
                      key={seconds}
                      type="button"
                      size="sm"
                      variant={draft.seconds === seconds ? "default" : "outline"}
                      onClick={() => setDraft((prev) => ({ ...prev, seconds }))}
                    >
                      {seconds < 60 ? `${seconds}s` : `${seconds / 60}m`}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-border p-4">
                <p className="text-sm text-muted-foreground">
                  Duration: {formatAnimationDuration(draft.seconds)}
                </p>
                <p className="text-sm text-muted-foreground">Rate: {rate} credits / second</p>
                <p className="mt-1 text-lg font-semibold">
                  Estimated cost: {estimate.toLocaleString("en-US")} credits
                </p>
                {demo ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    DEMO MODE — no credits will be charged and no video will be produced until a
                    live animation provider is connected.
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Credits are only taken when you confirm generation.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={save} disabled={saving}>
                    {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                    Save project
                  </Button>
                  <Button onClick={generate} disabled={generating || !draft.id}>
                    {generating ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <Sparkles className="mr-2 size-4" />
                    )}
                    Generate animation
                  </Button>
                </div>
                {!draft.id ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Save the project first — that keeps your work safe if generation fails.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </Section>

      {home?.signedIn && home.renders.length > 0 ? (
        <Section title="Production history">
          <div className="space-y-2">
            {home.renders.map((render) => (
              <div
                key={render.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {formatAnimationDuration(render.seconds)} ·{" "}
                    {render.charged > 0
                      ? `${render.charged.toLocaleString("en-US")} credits charged`
                      : "No credits charged"}
                  </p>
                  <p className="text-xs text-muted-foreground">{render.message}</p>
                </div>
                <StateBadge state={render.state} />
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Pricing" description="Animation uses your existing BQ Sqwad AI credit balance.">
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          {[5, 10, 15, 30, 60].map((seconds) => (
            <li key={seconds}>
              {formatAnimationDuration(seconds)} = {animationCost(seconds).toLocaleString("en-US")}{" "}
              credits
            </li>
          ))}
        </ul>
      </Section>
    </Layout>
  );
}