import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import { SITE_URL, absoluteUrl, canonical, publicPageMeta } from "@/lib/seo";
import {
  buildLearningPath,
  getExploreShell,
  getSubject,
} from "@/lib/learning-explore.functions";

export const Route = createFileRoute("/learn/$subject")({
  loader: async ({ params }) => {
    const detail = await getSubject({ data: { subjectId: params.subject } });
    return { detail };
  },
  head: ({ params, loaderData }) => {
    const path = `/learn/${params.subject}`;
    const subject = loaderData?.detail?.subject;
    if (!subject) {
      return {
        meta: [
          { title: "Subject not found — BQ Sqwad Learning" },
          { name: "robots", content: "noindex, nofollow" },
        ],
      };
    }
    const title = `${subject.name} — Learn with an AI Tutor | BQ Sqwad Learning`;
    const description = `${subject.description} Study ${subject.name} with an AI tutor: explanations, practice, quizzes and a week-by-week learning path.`.slice(
      0,
      158,
    );
    return {
      meta: publicPageMeta({ title, description, path, type: "article" }),
      links: [canonical(path)],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Course",
            name: subject.name,
            description: subject.description,
            url: absoluteUrl(path),
            educationalLevel: subject.education_level.join(", "),
            teaches: subject.name,
            inLanguage: "en",
            provider: {
              "@type": "Organization",
              name: "BQ Sqwad AI",
              url: `${SITE_URL}/`,
            },
          }),
        },
      ],
    };
  },
  errorComponent: ({ error }) => (
    <Layout>
      <PageHeader title="Subject unavailable" description={error instanceof Error ? error.message : "Something went wrong."} />
    </Layout>
  ),
  notFoundComponent: () => (
    <Layout>
      <PageHeader title="Subject not found" description="That subject is not in the catalogue." />
    </Layout>
  ),
  component: SubjectPage,
});

type Path = Extract<Awaited<ReturnType<typeof buildLearningPath>>, { ok: true }>["path"];

function SubjectPage() {
  const { detail } = Route.useLoaderData();
  const navigate = useNavigate();
  const [languages, setLanguages] = useState<
    Awaited<ReturnType<typeof getExploreShell>>["languages"]
  >([]);
  const [language, setLanguage] = useState("en");
  const [goal, setGoal] = useState("");
  const [weeks, setWeeks] = useState(8);
  const [minutes, setMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState<Path | null>(null);

  useEffect(() => {
    void getExploreShell()
      .then((shell) => setLanguages(shell.languages))
      .catch(() => undefined);
  }, []);

  if (!detail) {
    return (
      <Layout>
        <PageHeader
          title="Subject not found"
          description="That subject is not in the catalogue yet."
        />
        <Section>
          <Button asChild>
            <Link to="/learn">Back to the Explorer</Link>
          </Button>
        </Section>
      </Layout>
    );
  }

  const { subject, prerequisites, related, siblings } = detail;

  const generate = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) {
      toast.info("Sign in to generate your learning path.");
      void navigate({ to: "/login" });
      return;
    }
    setBusy(true);
    try {
      const result = await buildLearningPath({
        data: {
          idToken: await current.getIdToken(),
          subjectId: subject.subject_id,
          goal,
          weeks,
          minutesPerDay: minutes,
          level: subject.difficulty,
          language,
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPath(result.path);
      toast.success("Your learning path is ready.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not build the path.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout>
      <PageHeader
        eyebrow={`${subject.categoryName} › ${subject.field}`}
        title={subject.name}
        description={subject.description}
      />

      <Section title="What this subject covers">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary" className="capitalize">
            {subject.difficulty}
          </Badge>
          <Badge variant="outline">{subject.age_level}</Badge>
          <Badge variant="outline">{subject.estimated_learning_time}</Badge>
          {subject.education_level.map((level: string) => (
            <Badge key={level} variant="outline" className="capitalize">
              {level}
            </Badge>
          ))}
          <Badge variant="outline" className="capitalize">
            {subject.subscription_tier === "free" ? "Free tier" : `${subject.subscription_tier} plan`}
          </Badge>
        </div>
        {subject.highStakes && (
          <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            This subject covers high-stakes professional material. Lessons are for study and
            revision only — they are not professional, medical, legal or financial advice, and BQ
            Sqwad Learning is not affiliated with any examination or licensing body.
          </p>
        )}
        {subject.career_paths.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold">Where it leads</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {subject.career_paths.map((career: string) => (
                <Badge key={career} variant="secondary" className="text-xs">
                  {career}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </Section>

      {prerequisites.length > 0 && (
        <Section
          title="Study these first"
          description="Foundations that make this subject far easier to absorb."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {prerequisites.map((p: { subject_id: string; name: string; description: string }) => (
              <Link
                key={p.subject_id}
                to="/learn/$subject"
                params={{ subject: p.subject_id }}
                className="rounded-xl border border-border/60 bg-card/60 p-4 transition hover:border-primary/60"
              >
                <p className="text-sm font-semibold">{p.name}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
              </Link>
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Generate your learning path"
        description="A week-by-week plan built around your goal, your available time and the language you want to be taught in."
      >
        <div className="grid gap-4 rounded-2xl border border-border/60 bg-card/60 p-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-muted-foreground" htmlFor="goal">
              Your goal
            </label>
            <Textarea
              id="goal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              placeholder={`e.g. pass my ${subject.name} exam, or use ${subject.name} at work`}
              className="mt-1"
              rows={2}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground" htmlFor="weeks">
              Weeks
            </label>
            <Input
              id="weeks"
              type="number"
              min={2}
              max={24}
              value={weeks}
              onChange={(event) => setWeeks(Number(event.target.value) || 8)}
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground" htmlFor="minutes">
              Minutes per day
            </label>
            <Input
              id="minutes"
              type="number"
              min={10}
              max={240}
              step={5}
              value={minutes}
              onChange={(event) => setMinutes(Number(event.target.value) || 30)}
              className="mt-1"
            />
          </div>
          <div className="md:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">Teach me in</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {languages.map((lang) => (
                <Button
                  key={lang.id}
                  size="sm"
                  variant={language === lang.id ? "default" : "outline"}
                  onClick={() => setLanguage(lang.id)}
                >
                  {lang.native}
                </Button>
              ))}
            </div>
          </div>
          <div className="md:col-span-2">
            <Button onClick={generate} disabled={busy} className="w-full sm:w-auto">
              {busy ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 size-4" />
              )}
              Build my {weeks}-week path
            </Button>
          </div>
        </div>

        {path && (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-muted-foreground">{path.summary}</p>
            {path.plan.map((week) => (
              <div key={week.week} className="rounded-xl border border-border/60 bg-card/60 p-4">
                <p className="text-sm font-semibold">
                  Week {week.week} — {week.focus}
                </p>
                {week.topics.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
                    {week.topics.map((topic) => (
                      <li key={topic}>{topic}</li>
                    ))}
                  </ul>
                )}
                {week.practice && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Practice: </span>
                    {week.practice}
                  </p>
                )}
                {week.milestone && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Milestone: </span>
                    {week.milestone}
                  </p>
                )}
              </div>
            ))}
            <Button asChild variant="outline">
              <Link to="/learning">Start lessons in BQ Sqwad Learning</Link>
            </Button>
          </div>
        )}
      </Section>

      {(siblings.length > 0 || related.length > 0) && (
        <Section title="Continue in this field">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* siblings and related can overlap — dedupe so React keys stay unique */}
            {[...new Map([...siblings, ...related].map((s) => [s.subject_id, s])).values()]
              .filter((s) => s.subject_id !== subject.subject_id)
              .slice(0, 9)
              .map((s) => (
              <Link
                key={s.subject_id}
                to="/learn/$subject"
                params={{ subject: s.subject_id }}
                className="rounded-xl border border-border/60 bg-card/60 p-4 transition hover:border-primary/60"
              >
                <p className="text-sm font-semibold">{s.name}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
              </Link>
            ))}
          </div>
        </Section>
      )}
    </Layout>
  );
}
