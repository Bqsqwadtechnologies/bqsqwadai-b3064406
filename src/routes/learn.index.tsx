import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { breadcrumbScript, canonical, publicPageMeta } from "@/lib/seo";
import { getExploreShell, searchSubjects } from "@/lib/learning-explore.functions";

const TITLE = "BQ Sqwad Learning — Explore Subjects, Courses and AI Tutoring";
const DESCRIPTION =
  "Browse the BQ Sqwad Learning catalogue: mathematics, sciences, computing, business, law, languages, vocational and exam-preparation subjects, each with an AI tutor, practice and learning paths.";
const PATH = "/learn";

export const Route = createFileRoute("/learn/")({
  head: () => ({
    meta: publicPageMeta({ title: TITLE, description: DESCRIPTION, path: PATH }),
    links: [canonical(PATH)],
    scripts: [breadcrumbScript("BQ Sqwad Learning", PATH)],
  }),
  component: ExplorePage,
});

type Shell = Awaited<ReturnType<typeof getExploreShell>>;
type Results = Awaited<ReturnType<typeof searchSubjects>>;

const LEVEL_LABEL: Record<string, string> = {
  primary: "Primary",
  secondary: "Secondary",
  undergraduate: "Undergraduate",
  postgraduate: "Postgraduate",
  professional: "Professional",
  lifelong: "Lifelong",
};

function SubjectCard({
  subject,
}: {
  subject: Results["subjects"][number] | { subject_id: string; name: string; description: string; difficulty: string; subscription_tier: string };
}) {
  return (
    <Link
      to="/learn/$subject"
      params={{ subject: subject.subject_id }}
      className="group flex flex-col rounded-xl border border-border/60 bg-card/60 p-4 transition hover:border-primary/60 hover:bg-card"
    >
      <h3 className="text-sm font-semibold text-foreground group-hover:text-primary">
        {subject.name}
      </h3>
      <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{subject.description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="secondary" className="text-[10px] capitalize">
          {subject.difficulty}
        </Badge>
        <Badge variant="outline" className="text-[10px] capitalize">
          {subject.subscription_tier === "free" ? "Free" : subject.subscription_tier}
        </Badge>
      </div>
    </Link>
  );
}

function ExplorePage() {
  const [shell, setShell] = useState<Shell | null>(null);
  const [query, setQuery] = useState("");
  const [domainId, setDomainId] = useState<string | undefined>();
  const [difficulty, setDifficulty] = useState<string | undefined>();
  const [level, setLevel] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<Results | null>(null);
  const [searching, setSearching] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getExploreShell()
      .then(setShell)
      .catch(() => toast.error("Could not load the subject catalogue."));
  }, []);

  const filtering = Boolean(query.trim() || domainId || difficulty || level);

  useEffect(() => {
    if (!filtering) {
      setResults(null);
      return;
    }
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      setSearching(true);
      void searchSubjects({
        data: {
          q: query.trim() || undefined,
          domainId,
          difficulty: difficulty as never,
          educationLevel: level as never,
          page,
          pageSize: 24,
        },
      })
        .then(setResults)
        .catch(() => toast.error("Search is unavailable right now."))
        .finally(() => setSearching(false));
    }, 220);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [query, domainId, difficulty, level, page, filtering]);

  const stats = shell?.stats;
  const languages = useMemo(() => shell?.languages ?? [], [shell]);

  return (
    <Layout>
      <PageHeader
        eyebrow="BQ Sqwad Learning"
        title="Explore every subject, taught by AI"
        description={
          stats
            ? `${stats.total.toLocaleString()} subjects across ${stats.domains} domains and ${stats.fields} fields — with an AI tutor, practice, quizzes and week-by-week learning paths.`
            : "An AI education platform spanning school subjects, university fields, professional skills, vocational trades and exam preparation."
        }
      />

      <Section className="pt-10">
        <div className="mx-auto max-w-3xl">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search a subject, skill or career — e.g. calculus, cybersecurity, JAMB physics, accounting"
              className="h-12 pl-9"
              aria-label="Search subjects"
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {(shell?.domains ?? []).map((domain) => (
              <Button
                key={domain.id}
                size="sm"
                variant={domainId === domain.id ? "default" : "outline"}
                onClick={() => {
                  setDomainId(domainId === domain.id ? undefined : domain.id);
                  setPage(1);
                }}
              >
                {domain.name}
              </Button>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {(shell?.difficulties ?? []).map((d) => (
              <Button
                key={d}
                size="sm"
                variant={difficulty === d ? "secondary" : "ghost"}
                className="capitalize"
                onClick={() => {
                  setDifficulty(difficulty === d ? undefined : d);
                  setPage(1);
                }}
              >
                {d}
              </Button>
            ))}
            {(shell?.educationLevels ?? []).map((l) => (
              <Button
                key={l}
                size="sm"
                variant={level === l ? "secondary" : "ghost"}
                onClick={() => {
                  setLevel(level === l ? undefined : l);
                  setPage(1);
                }}
              >
                {LEVEL_LABEL[l] ?? l}
              </Button>
            ))}
          </div>
        </div>
      </Section>

      {filtering ? (
        <Section
          title={
            results ? `${results.total.toLocaleString()} matching subjects` : "Searching subjects"
          }
        >
          {searching && !results ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-primary" />
            </div>
          ) : results && results.subjects.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {results.subjects.map((subject) => (
                  <SubjectCard key={subject.subject_id} subject={subject} />
                ))}
              </div>
              {results.pages > 1 && (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={results.page <= 1}
                    onClick={() => setPage(results.page - 1)}
                  >
                    Previous
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    Page {results.page} of {results.pages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={results.page >= results.pages}
                    onClick={() => setPage(results.page + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          ) : (
            <p className="text-center text-sm text-muted-foreground">
              Nothing matched that. Try a broader term, or clear the filters.
            </p>
          )}
        </Section>
      ) : (
        (() => {
          // A subject can qualify for several featured sections — show it once.
          const seen = new Set<string>();
          return (shell?.sections ?? []).map((section) => {
            const subjects = section.subjects.filter((s) => {
              if (seen.has(s.subject_id)) return false;
              seen.add(s.subject_id);
              return true;
            });
            if (!subjects.length) return null;
            return (
              <Section key={section.id} title={section.title}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {subjects.map((subject) => (
                    <SubjectCard key={subject.subject_id} subject={subject} />
                  ))}
                </div>
              </Section>
            );
          });
        })()
      )}

      <Section
        title="Learn in your language"
        description="Every lesson, quiz and learning path can be taught in the language you think in. Technical terms stay in English so exam wording still looks familiar."
      >
        <div className="flex flex-wrap gap-2">
          {languages.map((lang) => (
            <Badge key={lang.id} variant="outline" className="px-3 py-1 text-xs">
              {lang.native}
            </Badge>
          ))}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Ready to start?{" "}
          <Link to="/learning" className="text-primary underline">
            Open BQ Sqwad Learning
          </Link>{" "}
          to set up a learner, generate a learning path and begin lessons.
        </p>
      </Section>
    </Layout>
  );
}
