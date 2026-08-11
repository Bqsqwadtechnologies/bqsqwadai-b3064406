import { useEffect, useState } from "react";
import { GraduationCap, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminBulkImportSubjects,
  adminRemoveSubject,
  adminSaveSubject,
  adminSubjectStudio,
} from "@/lib/learning-explore.functions";

type Overview = Awaited<ReturnType<typeof adminSubjectStudio>>;

const EMPTY = {
  subject_id: "",
  name: "",
  description: "",
  category: "",
  field: "",
  difficulty: "beginner",
  subscription_tier: "free",
  age_level: "13+",
  education_level: "secondary",
  estimated_learning_time: "20 hours",
  career_paths: "",
  prerequisites: "",
};

/**
 * Admin Subject Studio — author, edit, delete and bulk-import the subjects that
 * appear in the public Learning Explorer on top of the seeded catalogue.
 */
export function AdminLearningStudio() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ ...EMPTY });
  const [bulk, setBulk] = useState("");

  const token = async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) throw new Error("Sign in as an administrator.");
    return current.getIdToken();
  };

  const load = async () => {
    setLoading(true);
    try {
      setOverview(await adminSubjectStudio({ data: { idToken: await token() } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the Subject Studio.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const list = (value: string) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const save = async () => {
    if (!form.name.trim() || !form.category.trim() || !form.field.trim()) {
      toast.error("Name, domain and field are required.");
      return;
    }
    setBusy(true);
    try {
      await adminSaveSubject({
        data: {
          idToken: await token(),
          draft: {
            ...(form.subject_id.trim() ? { subject_id: form.subject_id.trim() } : {}),
            name: form.name.trim(),
            description: form.description.trim(),
            category: form.category.trim(),
            field: form.field.trim(),
            difficulty: form.difficulty as never,
            subscription_tier: form.subscription_tier as never,
            age_level: form.age_level.trim() || "13+",
            education_level: list(form.education_level),
            estimated_learning_time: form.estimated_learning_time.trim() || "20 hours",
            career_paths: list(form.career_paths),
            prerequisites: list(form.prerequisites),
            related_subjects: [],
            importance_tier: 3,
            language: "en",
          },
        },
      });
      toast.success("Subject saved and live in the Explorer.");
      setForm({ ...EMPTY });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that subject.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (subjectId: string) => {
    setBusy(true);
    try {
      await adminRemoveSubject({ data: { idToken: await token(), subjectId } });
      toast.success("Subject removed.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove that subject.");
    } finally {
      setBusy(false);
    }
  };

  const importJson = async () => {
    setBusy(true);
    try {
      const parsed = JSON.parse(bulk);
      const drafts = Array.isArray(parsed) ? parsed : [parsed];
      const result = await adminBulkImportSubjects({
        data: { idToken: await token(), drafts },
      });
      toast.success(
        `Imported ${result.saved} subject${result.saved === 1 ? "" : "s"}${
          result.failed.length ? `, ${result.failed.length} rejected` : ""
        }.`,
      );
      if (result.failed.length) {
        console.warn("Rejected subject rows", result.failed);
      }
      setBulk("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That JSON could not be imported.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      eyebrow="BQ Sqwad Learning"
      title="Subject Studio"
      description="Author subjects on top of the seeded catalogue. Everything saved here appears instantly in the public Learning Explorer and gets its own indexable subject page."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="panel p-5">
          <GraduationCap className="mb-2 size-5 text-neon" />
          <p className="font-display text-2xl font-bold">
            {loading ? "—" : (overview?.seed.subjects ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground uppercase">Seeded subjects</p>
        </div>
        <div className="panel p-5">
          <p className="font-display text-2xl font-bold">
            {loading ? "—" : (overview?.customCount ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground uppercase">Admin-authored</p>
        </div>
        <div className="panel p-5">
          <p className="font-display text-2xl font-bold">
            {loading ? "—" : (overview?.seed.domains ?? 0).toLocaleString()}
          </p>
          <p className="text-xs text-muted-foreground uppercase">Domains</p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3 p-6">
          <h3 className="text-sm font-semibold">Create or update a subject</h3>
          <Input
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="Subject name — e.g. Applied Cryptography"
            aria-label="Subject name"
          />
          <Textarea
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="What a learner will actually be able to do after this subject"
            aria-label="Subject description"
            rows={3}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
              placeholder="Domain — e.g. technology"
              aria-label="Domain"
            />
            <Input
              value={form.field}
              onChange={(event) => setForm({ ...form, field: event.target.value })}
              placeholder="Field — e.g. Cybersecurity"
              aria-label="Field"
            />
            <select
              value={form.difficulty}
              onChange={(event) => setForm({ ...form, difficulty: event.target.value })}
              aria-label="Difficulty"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              {["beginner", "intermediate", "advanced", "expert"].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={form.subscription_tier}
              onChange={(event) => setForm({ ...form, subscription_tier: event.target.value })}
              aria-label="Access tier"
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              {["free", "standard", "premium", "pro", "ultimate"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <Input
              value={form.education_level}
              onChange={(event) => setForm({ ...form, education_level: event.target.value })}
              placeholder="Education levels, comma separated"
              aria-label="Education levels"
            />
            <Input
              value={form.age_level}
              onChange={(event) => setForm({ ...form, age_level: event.target.value })}
              placeholder="Age level — e.g. 16+"
              aria-label="Age level"
            />
            <Input
              value={form.estimated_learning_time}
              onChange={(event) =>
                setForm({ ...form, estimated_learning_time: event.target.value })
              }
              placeholder="Estimated time — e.g. 30 hours"
              aria-label="Estimated learning time"
            />
            <Input
              value={form.career_paths}
              onChange={(event) => setForm({ ...form, career_paths: event.target.value })}
              placeholder="Career paths, comma separated"
              aria-label="Career paths"
            />
          </div>
          <Input
            value={form.prerequisites}
            onChange={(event) => setForm({ ...form, prerequisites: event.target.value })}
            placeholder="Prerequisite subject IDs, comma separated (optional)"
            aria-label="Prerequisites"
          />
          <Input
            value={form.subject_id}
            onChange={(event) => setForm({ ...form, subject_id: event.target.value })}
            placeholder="Subject ID — leave blank to generate one from the name"
            aria-label="Subject ID"
          />
          <Button onClick={save} disabled={busy} variant="hero" size="sm">
            {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
            Save subject
          </Button>
        </div>

        <div className="panel space-y-3 p-6">
          <h3 className="text-sm font-semibold">Bulk import (JSON array)</h3>
          <Textarea
            value={bulk}
            onChange={(event) => setBulk(event.target.value)}
            rows={10}
            className="font-mono text-xs"
            aria-label="Bulk subject JSON"
            placeholder={
              '[{"name":"Quantum Computing","category":"technology","field":"Computing","difficulty":"advanced","subscription_tier":"pro"}]'
            }
          />
          <Button onClick={importJson} disabled={busy || !bulk.trim()} size="sm" variant="outline">
            {busy ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Upload className="mr-2 size-4" />
            )}
            Import subjects
          </Button>
        </div>
      </div>

      <h3 className="mt-8 mb-3 text-sm font-semibold">Admin-authored subjects</h3>
      <div className="panel p-0">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-5 animate-spin text-neon" />
          </div>
        ) : (overview?.custom ?? []).length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No admin-authored subjects yet — the Explorer is serving the seeded catalogue.
          </p>
        ) : (
          <ul className="divide-y divide-border/40 text-sm">
            {overview!.custom.map((subject) => (
              <li key={subject.subject_id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{subject.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {subject.categoryName} · {subject.field} · {subject.difficulty} ·{" "}
                    {subject.subscription_tier}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setForm({
                      subject_id: subject.subject_id,
                      name: subject.name,
                      description: subject.description,
                      category: subject.category,
                      field: subject.field,
                      difficulty: subject.difficulty,
                      subscription_tier: subject.subscription_tier,
                      age_level: subject.age_level,
                      education_level: subject.education_level.join(", "),
                      estimated_learning_time: subject.estimated_learning_time,
                      career_paths: subject.career_paths.join(", "),
                      prerequisites: subject.prerequisites.join(", "),
                    })
                  }
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${subject.name}`}
                  disabled={busy}
                  onClick={() => remove(subject.subject_id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
