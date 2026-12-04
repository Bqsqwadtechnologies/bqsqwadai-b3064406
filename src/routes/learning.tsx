import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Award,
  BookOpen,
  Check,
  Flame,
  GraduationCap,
  Loader2,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Layout, PageHeader } from "@/components/Layout";
import { FeatureCreditBar } from "@/components/credits/FeatureCreditBar";
import { useCredits } from "@/lib/credits-context";
import { Section } from "@/components/sections/Section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  createLesson,
  createSchoolAssignment,
  createSchoolClass,
  getSchoolAssignments,
  getSchoolClasses,
  getSchoolCoverageReport,
  getSchoolDataProtectionReport,
  getSchoolSafeguardingEntries,
  createSchoolSafeguardingEntry,
  deleteLearnerProfile,
  finishLesson,
  getLearnerLessons,
  getLearningHome,
  saveLearnerProfile,
} from "@/lib/learning.functions";

export const Route = createFileRoute("/learning")({
  head: () => ({
    meta: [
      { title: "BQ Sqwad Learning — AI teachers for every curriculum" },
      {
        name: "description",
        content:
          "Live AI teachers, any curriculum, safe for children. Lessons, quizzes, streaks and verifiable certificates from BQ Sqwad Learning.",
      },
      { property: "og:title", content: "BQ Sqwad Learning — AI teachers for every curriculum" },
      {
        property: "og:description",
        content:
          "Personal AI teachers for WAEC, IGCSE, US, UK and more — with child-safe mode and parent consent built in.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://bqsqwadai.com/learning" },
      { property: "og:site_name", content: "BQ Sqwad AI" },
      { property: "og:image", content: "https://bqsqwadai.com/icon-512.png" },
      { name: "twitter:image", content: "https://bqsqwadai.com/icon-512.png" },
    ],
    links: [{ rel: "canonical", href: "https://bqsqwadai.com/learning" }],
  }),
  component: LearningPage,
});

type Home = Awaited<ReturnType<typeof getLearningHome>>;
type Lesson = Awaited<ReturnType<typeof createLesson>>;
type LessonsData = Awaited<ReturnType<typeof getLearnerLessons>>;

function LearningPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [home, setHome] = useState<Home | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const current = getFirebaseAuth().currentUser;
      const idToken = current ? await current.getIdToken() : undefined;
      setHome(await getLearningHome({ data: idToken ? { idToken } : {} }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load BQ Sqwad Learning");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.uid]);

  // Learning is open to every signed-in user: a free monthly allowance first,
  // then shared credits. Guests are sent to log in.
  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/login", replace: true });
  }, [loading, navigate, user]);

  return (
    <Layout>
      <PageHeader
        eyebrow="BQ Sqwad Learning"
        title="An AI teacher for every learner"
        description="Pick a curriculum, choose a subject, and learn with a patient AI teacher. Child-safe mode, parent consent and progress tracking are built in."
      />
      <div className="mx-auto w-full max-w-5xl px-4 pb-2">
        <FeatureCreditBar quotaFeature="learning" featureName="Learning Studio" refreshTrigger={home?.lessonsToday} />
        <p className="mt-2 text-xs text-muted-foreground">
          Each month includes a free lesson allowance. After that, lessons use your shared BQ Sqwad AI credits based on lesson length.
        </p>
      </div>

      {user ? (
        <LearnerWorkspace home={home} loading={loading} reload={load} />
      ) : (
        <Section className="py-10">
          <div className="panel flex flex-col items-start gap-4 p-6">
            <p className="text-sm text-muted-foreground">
              Create a free account to add learners and start lessons. Every account gets a free
              monthly lesson allowance, then lessons use shared credits.
            </p>
            <div className="flex gap-3">
              <Button asChild variant="hero" size="sm">
                <Link to="/signup">Create free account</Link>
              </Button>
              <Button asChild variant="silver" size="sm">
                <Link to="/login">Log in</Link>
              </Button>
            </div>
          </div>
        </Section>
      )}

      <Section className="pb-16">
        <h2 className="mb-4 text-lg font-semibold">Curricula we teach</h2>
        <div className="flex flex-wrap gap-2">
          {(home?.curricula ?? []).map((c) => (
            <span
              key={c.id}
              className="rounded-full border border-border/60 px-3 py-1.5 text-xs text-muted-foreground"
            >
              {c.name} · {c.region}
            </span>
          ))}
        </div>
      </Section>
    </Layout>
  );
}

function LearnerWorkspace({
  home,
  loading,
  reload,
}: {
  home: Home | null;
  loading: boolean;
  reload: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const learners = home?.learners ?? [];
  const entitlement = home?.entitlement;
  const credits = useCredits();

  useEffect(() => {
    if (!selected && learners[0]) setSelected(learners[0].id);
  }, [learners, selected]);

  const learner = useMemo(
    () => learners.find((l) => l.id === selected) ?? null,
    [learners, selected],
  );

  return (
    <Section className="py-10">
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-6">
          <GraduationCap className="mb-3 size-5 text-neon" />
          <p className="font-display text-xl font-bold">{credits.total === null ? "…" : credits.total.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
          <p className="mt-1 text-xs text-muted-foreground uppercase">Credit balance</p>
        </div>
        <div className="panel p-6">
          <BookOpen className="mb-3 size-5 text-neon" />
          <p className="font-display text-xl font-bold">{home?.lessonsToday ?? 0}</p>
          <p className="mt-1 text-xs text-muted-foreground uppercase">Lessons today</p>
        </div>
        <div className="panel flex flex-col items-start p-6">
          <Sparkles className="mb-3 size-5 text-neon" />
          <Button type="button" variant="silver" size="sm" onClick={() => credits.openUpgrade("Add credits to keep learning.")}>
            Top up credits
          </Button>
          <p className="mt-2 text-xs text-muted-foreground uppercase">Stay in your lesson</p>
        </div>
        <div className="panel p-6">
          <UserPlus className="mb-3 size-5 text-neon" />
          <p className="font-display text-xl font-bold">
            {learners.length}/{entitlement?.seats ?? 1}
          </p>
          <p className="mt-1 text-xs text-muted-foreground uppercase">Learner seats</p>
        </div>
      </div>


      {entitlement?.planName === "School & Tutor" && (
        <SchoolOperations learners={learners} />
      )}


      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <div className="panel p-6">
            <h3 className="mb-3 text-sm font-semibold">Learners</h3>
            {loading ? (
              <Loader2 className="size-4 animate-spin text-neon" />
            ) : learners.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Add your first learner to start lessons.
              </p>
            ) : (
              <ul className="space-y-2">
                {learners.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(l.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                        selected === l.id
                          ? "border-neon/50 bg-neon/10"
                          : "border-border/60 hover:border-neon/30"
                      }`}
                    >
                      <span className="font-medium">{l.displayName}</span>
                      <span className="block text-xs text-muted-foreground">
                        Age {l.age} · {home?.progress[l.id]?.lessonsCompleted ?? 0} lessons
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <LearnerForm home={home} reload={reload} />
        </div>

        <div className="lg:col-span-2">
          {learner ? (
            <LearnerPanel learner={learner} home={home} reload={reload} />
          ) : (
            <div className="panel p-6 text-sm text-muted-foreground">
              Select or create a learner to begin.
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}


type SchoolClass = Awaited<ReturnType<typeof getSchoolClasses>>[number];
type SchoolAssignment = Awaited<ReturnType<typeof getSchoolAssignments>>[number];

function SchoolOperations({ learners }: { learners: NonNullable<Home>["learners"] }) {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [assignments, setAssignments] = useState<SchoolAssignment[]>([]);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [selectedLearners, setSelectedLearners] = useState<string[]>([]);
  const [classId, setClassId] = useState("");
  const [assignmentTitle, setAssignmentTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [coverage, setCoverage] = useState<Awaited<ReturnType<typeof getSchoolCoverageReport>> | null>(null);
  const [safeguarding, setSafeguarding] = useState<Awaited<ReturnType<typeof getSchoolSafeguardingEntries>>>([]);
  const [safeguardLearnerId, setSafeguardLearnerId] = useState("");
  const [safeguardCategory, setSafeguardCategory] = useState<"wellbeing" | "safety_concern" | "consent" | "follow_up">("follow_up");
  const [safeguardSummary, setSafeguardSummary] = useState("");
  const [safeguardAction, setSafeguardAction] = useState("");

  const reload = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    const idToken = await current.getIdToken();
    const [nextClasses, nextAssignments, nextCoverage, nextSafeguarding] = await Promise.all([
      getSchoolClasses({ data: { idToken } }),
      getSchoolAssignments({ data: { idToken } }),
      getSchoolCoverageReport({ data: { idToken } }),
      getSchoolSafeguardingEntries({ data: { idToken } }),
    ]);
    setClasses(nextClasses);
    setAssignments(nextAssignments);
    setCoverage(nextCoverage);
    setSafeguarding(nextSafeguarding);
    setClassId((selected) => nextClasses.some((item) => item.id === selected) ? selected : nextClasses[0]?.id ?? "");
  };

  useEffect(() => {
    void reload().catch((error) => toast.error(error instanceof Error ? error.message : "Could not load school tools"));
  }, []);

  const createClass = async (event: React.FormEvent) => {
    event.preventDefault();
    const current = getFirebaseAuth().currentUser;
    if (!current || busy) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      await createSchoolClass({ data: { idToken, name, subject, level, curriculumId: "general", learnerIds: selectedLearners } });
      setName(""); setSubject(""); setLevel(""); setSelectedLearners([]);
      await reload();
      toast.success("Classroom created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create classroom");
    } finally { setBusy(false); }
  };

  const recordSafeguarding = async (event: React.FormEvent) => {
    event.preventDefault();
    const current = getFirebaseAuth().currentUser;
    if (!current || busy || !safeguardLearnerId) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      await createSchoolSafeguardingEntry({ data: { idToken, learnerId: safeguardLearnerId, category: safeguardCategory, summary: safeguardSummary, actionTaken: safeguardAction } });
      setSafeguardSummary(""); setSafeguardAction("");
      await reload();
      toast.success("Safeguarding record saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save safeguarding record");
    } finally { setBusy(false); }
  };

  const exportDataProtectionReport = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current || busy) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      const report = await getSchoolDataProtectionReport({ data: { idToken } });
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bq-school-data-protection-summary-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Privacy-safe report exported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export report");
    } finally { setBusy(false); }
  };

  const createAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    const current = getFirebaseAuth().currentUser;
    if (!current || busy || !classId) return;
    setBusy(true);
    try {
      const idToken = await current.getIdToken();
      await createSchoolAssignment({ data: { idToken, classId, title: assignmentTitle, instructions, dueAt, publish: true } });
      setAssignmentTitle(""); setInstructions(""); setDueAt("");
      await reload();
      toast.success("Assignment published");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not publish assignment");
    } finally { setBusy(false); }
  };

  return (
    <div className="panel mb-6 space-y-6 border border-emerald-400/25 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-500">School & Tutor · connected tools</p>
          <h3 className="mt-1 text-lg font-semibold">Classroom & assignment operations</h3>
          <p className="mt-1 text-sm text-muted-foreground">Create classrooms and publish assignments to classes owned by this account.</p>
        </div>
        <Badge variant="secondary">{classes.length} classrooms · {assignments.length} assignments</Badge>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={createClass} className="space-y-3 rounded-xl border border-border/60 p-4">
          <h4 className="text-sm font-semibold">Create classroom</h4>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Class name" required maxLength={100} />
          <Input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject" required maxLength={80} />
          <Input value={level} onChange={(event) => setLevel(event.target.value)} placeholder="Level / grade" maxLength={60} />
          <div className="max-h-36 space-y-2 overflow-y-auto rounded-lg border border-border/60 p-3">
            <p className="text-xs font-semibold">Assign existing learners</p>
            {learners.length ? learners.map((learner) => (
              <label key={learner.id} className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={selectedLearners.includes(learner.id)} onChange={(event) => setSelectedLearners((current) => event.target.checked ? [...current, learner.id].slice(0, 60) : current.filter((id) => id !== learner.id))} />
                {learner.displayName}
              </label>
            )) : <p className="text-xs text-muted-foreground">Create learner profiles first to assign them to a classroom.</p>}
          </div>
          <Button type="submit" disabled={busy}>Create classroom</Button>
        </form>
        <form onSubmit={createAssignment} className="space-y-3 rounded-xl border border-border/60 p-4">
          <h4 className="text-sm font-semibold">Publish assignment</h4>
          <select value={classId} onChange={(event) => setClassId(event.target.value)} required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value="">Choose classroom</option>
            {classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.subject}</option>)}
          </select>
          <Input value={assignmentTitle} onChange={(event) => setAssignmentTitle(event.target.value)} placeholder="Assignment title" required maxLength={120} />
          <Textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Instructions for learners" maxLength={3000} />
          <Input value={dueAt} onChange={(event) => setDueAt(event.target.value)} type="datetime-local" />
          <Button type="submit" disabled={busy || !classId}>Publish assignment</Button>
        </form>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h4 className="mb-2 text-sm font-semibold">Your classrooms</h4>
          {classes.length ? classes.map((item) => (
            <div key={item.id} className="mb-2 rounded-lg border border-border/60 p-3">
              <p className="text-sm font-medium">{item.name}</p>
              <p className="text-xs text-muted-foreground">{item.subject} · {item.level || "Level not set"} · {item.learnerIds.length} learners</p>
            </div>
          )) : <p className="text-xs text-muted-foreground">No classrooms created yet.</p>}
        </div>
        <div>
          <h4 className="mb-2 text-sm font-semibold">Published assignments</h4>
          {assignments.length ? assignments.map((item) => (
            <div key={item.id} className="mb-2 rounded-lg border border-border/60 p-3">
              <p className="text-sm font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">{classes.find((entry) => entry.id === item.classId)?.name ?? "Classroom"} · {item.status}</p>
            </div>
          )) : <p className="text-xs text-muted-foreground">No assignments published yet.</p>}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-border/60 p-4">
          <h4 className="text-sm font-semibold">Curriculum coverage snapshot</h4>
          <p className="mt-1 text-xs text-muted-foreground">Aggregate counts only; no learner names are included in this report.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-background/50 p-3"><p className="text-xs text-muted-foreground">Learners</p><p className="text-xl font-semibold">{coverage?.totals.learners ?? 0}</p></div>
            <div className="rounded-lg bg-background/50 p-3"><p className="text-xs text-muted-foreground">Classes</p><p className="text-xl font-semibold">{coverage?.totals.classes ?? 0}</p></div>
            <div className="rounded-lg bg-background/50 p-3"><p className="text-xs text-muted-foreground">Published assignments</p><p className="text-xl font-semibold">{coverage?.totals.publishedAssignments ?? 0}</p></div>
            <div className="rounded-lg bg-background/50 p-3"><p className="text-xs text-muted-foreground">Open safeguarding items</p><p className="text-xl font-semibold">{coverage?.totals.openSafeguardingItems ?? 0}</p></div>
          </div>
          <div className="mt-3 space-y-2">{(coverage?.curriculum ?? []).map((item) => <div key={item.curriculumId} className="flex justify-between rounded-lg border border-border/50 p-2 text-xs"><span>{item.curriculumId}</span><span>{item.learners} learners · {item.classes} classes</span></div>)}</div>
        </section>
        <section className="rounded-xl border border-border/60 p-4">
          <h4 className="text-sm font-semibold">Safeguarding follow-up log</h4>
          <form onSubmit={recordSafeguarding} className="mt-3 space-y-2">
            <select value={safeguardLearnerId} onChange={(event) => setSafeguardLearnerId(event.target.value)} required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="">Select learner</option>{learners.map((learner) => <option key={learner.id} value={learner.id}>{learner.displayName}</option>)}
            </select>
            <select value={safeguardCategory} onChange={(event) => setSafeguardCategory(event.target.value as typeof safeguardCategory)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="follow_up">Follow-up</option><option value="wellbeing">Wellbeing</option><option value="safety_concern">Safety concern</option><option value="consent">Consent</option>
            </select>
            <Textarea value={safeguardSummary} onChange={(event) => setSafeguardSummary(event.target.value)} placeholder="Brief factual summary; avoid unnecessary sensitive details" required maxLength={1000} />
            <Textarea value={safeguardAction} onChange={(event) => setSafeguardAction(event.target.value)} placeholder="Action taken / next step" maxLength={1000} />
            <Button type="submit" disabled={busy || !learners.length}>Save safeguarding record</Button>
          </form>
          <div className="mt-4 space-y-2">{safeguarding.slice(0,5).map((entry) => <div key={entry.id} className="rounded-lg border border-border/50 p-2 text-xs"><p className="font-medium">{entry.category.replace("_"," ")} · {entry.status}</p><p className="mt-1 text-muted-foreground">{entry.summary}</p></div>)}</div>
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 p-4">
        <div><h4 className="text-sm font-semibold">Data-protection summary</h4><p className="mt-1 text-xs text-muted-foreground">Exports account-level counts and privacy scope only. No learner identifiers, guardian contact details or safeguarding narratives are included.</p></div>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void exportDataProtectionReport()}>Export privacy-safe report</Button>
      </div>
      <p className="text-xs text-muted-foreground">Bulk learner onboarding remains unavailable until consent, duplicate handling and import validation are completed. This operational summary is not a legal compliance certification. Safeguarding entries must not replace emergency or professional safeguarding procedures.</p>
    </div>
  );
}

function LearnerForm({ home, reload }: { home: Home | null; reload: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [age, setAge] = useState(12);
  const [curriculumId, setCurriculumId] = useState("general");
  const [goal, setGoal] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);

  const curriculum = (home?.curricula ?? []).find((c) => c.id === curriculumId);
  const needsConsent = age < 13;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      await saveLearnerProfile({
        data: {
          idToken: await current.getIdToken(),
          displayName: name.trim(),
          age,
          curriculumId,
          level: curriculum?.levels[0] ?? "",
          subjects: [],
          goal: goal.trim(),
          consentGranted: needsConsent ? consent : undefined,
        },
      });
      setName("");
      setGoal("");
      setConsent(false);
      toast.success("Learner added.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the learner");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel space-y-3 p-6" onSubmit={submit}>
      <h3 className="text-sm font-semibold">Add a learner</h3>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Learner's first name"
        aria-label="Learner name"
        maxLength={60}
        required
      />
      <label className="block text-xs text-muted-foreground" htmlFor="learner-age">
        Age
      </label>
      <Input
        id="learner-age"
        type="number"
        min={4}
        max={99}
        value={age}
        onChange={(e) => setAge(Number(e.target.value) || 12)}
      />
      <label className="block text-xs text-muted-foreground" htmlFor="learner-curriculum">
        Curriculum
      </label>
      <select
        id="learner-curriculum"
        value={curriculumId}
        onChange={(e) => setCurriculumId(e.target.value)}
        className="w-full rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
      >
        {(home?.curricula ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <Textarea
        value={goal}
        onChange={(e) => setGoal(e.target.value)}
        placeholder="What should we help them achieve?"
        aria-label="Learning goal"
        maxLength={400}
      />
      {needsConsent && (
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5"
            required
          />
          I am the parent or guardian and I consent to this child learning with the AI. Child-safe
          mode is enforced and I can withdraw consent at any time.
        </label>
      )}
      <Button type="submit" variant="hero" size="sm" disabled={saving}>
        {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
        Add learner
      </Button>
    </form>
  );
}

function LearnerPanel({
  learner,
  home,
  reload,
}: {
  learner: NonNullable<Home["learners"]>[number];
  home: Home | null;
  reload: () => Promise<void>;
}) {
  const [subjectId, setSubjectId] = useState("lifematters");
  const [topic, setTopic] = useState("");
  const [minutes, setMinutes] = useState<5 | 10 | 20>(10);
  const [mode, setMode] = useState<string>("teach");
  const credits = useCredits();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<LessonsData | null>(null);
  const [lastResult, setLastResult] = useState<{ score: number; total: number } | null>(null);
  const completedRef = useRef(false);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);

  const loadHistory = async () => {
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) return;
      const data = await getLearnerLessons({
        data: { idToken: await current.getIdToken(), learnerId: learner.id },
      });
      setHistory(data);
    } catch {
      /* history is non-critical */
    }
  };

  useEffect(() => {
    setLesson(null);
    setAnswers({});
    setLastResult(null);
    completedRef.current = false;
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learner.id]);

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setAnswers({});
    setLastResult(null);
    completedRef.current = false;
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const result = await createLesson({
        data: {
          idToken: await current.getIdToken(),
          learnerId: learner.id,
          subjectId,
          topic: topic.trim(),
          minutes,
          mode,
        },
      });
      setLesson(result);
      void credits.refresh();
      await reload();
    } catch (error) {
      const message = error instanceof Error ? error.message : "The lesson could not be created";
      if (message.includes("out_of_credits")) {
        credits.openUpgrade(message.replace(/^.*out_of_credits:\s*/, ""));
      } else {
        toast.error(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitQuiz = async () => {
    if (!lesson) return;
    const total = lesson.quiz.length;
    const correct = lesson.quiz.filter((q, i) => answers[i] === q.answerIndex).length;
    const score = total > 0 ? Math.round((correct / total) * 100) : 100;

    // Progress and any certificate are recorded once, on the first attempt.
    // Retries let the learner practise again with immediate scoring only.
    if (completedRef.current) {
      setLastResult({ score, total });
      toast.success(`You scored ${score}% this time.`);
      return;
    }

    setBusy(true);
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) throw new Error("Please sign in again.");
      const result = await finishLesson({
        data: {
          idToken: await current.getIdToken(),
          learnerId: learner.id,
          lessonId: lesson.id,
          subjectId: lesson.subjectId,
          minutes: lesson.minutes,
          answers: lesson.quiz.map((_, index) =>
            Number.isInteger(answers[index]) ? answers[index]! : -1,
          ),
        },
      });
      completedRef.current = true;
      setLastResult({ score, total });
      toast.success(
        result.certificate
          ? `Lesson complete — certificate ${result.certificate.code} issued!`
          : `Lesson complete — you scored ${score}%.`,
      );
      await Promise.all([loadHistory(), reload()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save your progress");
    } finally {
      setBusy(false);
    }
  };

  const retryQuiz = () => {
    setAnswers({});
    setLastResult(null);
  };

  const removeLearner = async () => {
    try {
      const current = getFirebaseAuth().currentUser;
      if (!current) return;
      await deleteLearnerProfile({
        data: { idToken: await current.getIdToken(), learnerId: learner.id },
      });
      toast.success("Learner and all their data removed.");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the learner");
    }
  };

  const progress = history?.progress ?? home?.progress[learner.id];

  return (
    <div className="space-y-4">
      <div className="panel p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">{learner.displayName}</h3>
            <p className="text-xs text-muted-foreground">
              Age {learner.age} · {learner.safetyMode} mode · {learner.curriculumId}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={removeLearner}>
            <Trash2 className="mr-2 size-4" /> Remove
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Lessons" value={progress?.lessonsCompleted ?? 0} />
          <Stat label="Avg score" value={`${progress?.averageScore ?? 0}%`} />
          <Stat label="Streak" value={`${progress?.streakDays ?? 0}d`} icon={Flame} />
          <Stat label="Badges" value={progress?.badges.length ?? 0} icon={Award} />
        </div>
      </div>

      <form className="panel space-y-3 p-6" onSubmit={start}>
        <h3 className="text-sm font-semibold">Start a lesson</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <select
            aria-label="Subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
          >
            {(home?.subjects ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Lesson length"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) as 5 | 10 | 20)}
            className="rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
          >
            {(home?.lessonLengths ?? [5, 10, 20]).map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
          <select
            aria-label="Teaching mode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="rounded-lg border border-border/60 bg-background/60 px-3 py-2 text-sm"
          >
            <option value="teach">Teach me</option>
            <option value="quiz">Quick Quiz</option>
            <option value="exam">Exam Mode</option>
            <option value="flashcards">Flashcards</option>
          </select>
        </div>
        <Input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Topic — e.g. photosynthesis, quadratic equations"
          aria-label="Lesson topic"
          maxLength={200}
          required
        />
        <Button type="submit" variant="hero" size="sm" disabled={busy}>
          {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
          Teach me
        </Button>
      </form>

      {lesson && (
        <article className="panel space-y-4 p-6">
          <header className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-bold">{lesson.topic}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{lesson.intro}</p>
            </div>
            {((lesson as any).flashcards?.length ?? 0) > 0 && (
              <Button size="sm" variant="outline" onClick={() => setFlashcardsOpen(true)}>
                <BookOpen className="mr-2 size-4" /> Flashcards
              </Button>
            )}
          </header>
          {lesson.sections.map((s) => (
            <section key={s.heading}>
              <h4 className="text-sm font-semibold">{s.heading}</h4>
              <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{s.body}</p>
            </section>
          ))}

          {lesson.quiz.length > 0 && (
            <section>
              <h4 className="mb-2 text-sm font-semibold">Check your understanding</h4>
              <ol className="space-y-4 text-sm">
                {lesson.quiz.map((q, i) => (
                  <li key={q.question}>
                    <p className="font-medium">
                      {i + 1}. {q.question}
                    </p>
                    <div className="mt-2 space-y-1">
                      {q.options.map((opt, oi) => (
                        <label key={opt} className="flex items-center gap-2 text-xs">
                          <input
                            type="radio"
                            name={`q-${i}`}
                            checked={answers[i] === oi}
                            onChange={() => setAnswers((prev) => ({ ...prev, [i]: oi }))}
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {lesson.practice.length > 0 && (
            <section>
              <h4 className="mb-2 text-sm font-semibold">Practice</h4>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {lesson.practice.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          )}

          {lastResult ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/60 p-3 text-sm">
              <span>
                You scored <strong>{lastResult.score}%</strong>
                {lastResult.total > 0
                  ? ` on ${lastResult.total} question${lastResult.total === 1 ? "" : "s"}`
                  : ""}
                .
              </span>
              {lesson.quiz.length > 0 && (
                <Button size="sm" variant="silver" onClick={retryQuiz}>
                  Retry quiz
                </Button>
              )}
            </div>
          ) : (
            <Button variant="hero" size="sm" onClick={submitQuiz} disabled={busy}>
              {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
              Finish lesson
            </Button>
          )}
        </article>
      )}

      {flashcardsOpen && lesson && (lesson as any).flashcards && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="panel max-w-lg w-full p-8 relative">
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-4 right-4"
              onClick={() => setFlashcardsOpen(false)}
            >
              Close
            </Button>
            <h3 className="text-xl font-bold mb-6">Flashcards: {lesson.topic}</h3>
            <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
              {(lesson as any).flashcards.map((f: any, i: number) => (
                <div key={i} className="p-4 rounded-xl border border-border/60 bg-white/5">
                  <p className="text-xs font-bold uppercase tracking-widest text-neon mb-1">Concept</p>
                  <p className="text-sm font-medium mb-3">{f.concept}</p>
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-1">Definition</p>
                  <p className="text-sm text-muted-foreground">{f.definition}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {(history?.certificates ?? []).length > 0 && (
        <div className="panel p-6">
          <h3 className="mb-3 text-sm font-semibold">Certificates</h3>
          <ul className="space-y-2 text-sm">
            {history!.certificates.map((c) => (
              <li key={c.code} className="flex items-center justify-between gap-3">
                <span>
                  {c.subject} · {c.score}%
                </span>
                <code className="text-xs text-muted-foreground">{c.code}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(history?.lessons ?? []).length > 0 && (
        <div className="panel p-6">
          <h3 className="mb-3 text-sm font-semibold">Recent lessons</h3>
          <ul className="divide-y divide-border/40 text-sm">
            {history!.lessons.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                <span className="truncate">{l.topic}</span>
                <span className="text-xs text-muted-foreground">
                  {l.completedAt ? `${l.score ?? 0}%` : "In progress"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  icon?: typeof Flame;
}) {
  return (
    <div className="rounded-xl border border-border/60 p-3">
      {Icon && <Icon className="mb-1 size-4 text-neon" />}
      <p className="font-display text-lg font-bold">{value}</p>
      <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{label}</p>
    </div>
  );
}
