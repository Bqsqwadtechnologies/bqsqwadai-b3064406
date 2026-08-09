/**
 * Life Mathis — Knowledge Center (admin only).
 *
 * Administrators curate the wisdom library that grounds every Life Mathis
 * answer: books, life lessons, case studies, frameworks and cultural wisdom,
 * each with a source, licence status, confidence level and editorial status.
 * Only PUBLISHED items are ever retrieved by the AI, and every control here
 * performs a real database operation.
 */
import { useEffect, useMemo, useState } from "react";
import { Compass, Download, Loader2, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Section } from "@/components/sections/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  adminClearLifeMattersGap,
  adminDeleteLifeMattersKnowledge,
  adminExportLifeMattersKnowledge,
  adminImportLifeMattersKnowledge,
  adminLifeMattersOverview,
  adminReindexLifeMatters,
  adminRestoreLifeMattersConfig,
  adminRestoreLifeMattersVersion,
  adminLifeMattersVersions,
  adminSaveLifeMattersConfig,
  adminSaveLifeMattersKnowledge,
  adminSetLifeMattersStatus,
  adminTestLifeMattersRetrieval,
} from "@/lib/admin-lifematters.functions";
import {
  CITATION_MODES,
  CONFIDENCE_LEVELS,
  KNOWLEDGE_STATUSES,
  KNOWLEDGE_TYPES,
  KNOWLEDGE_TYPE_LABEL,
  LICENSE_STATUSES,
  LIFE_CATEGORIES,
  RESPONSE_DEPTHS,
  SOURCE_TYPES,
  type CitationMode,
  type ConfidenceLevel,
  type KnowledgeStatus,
  type KnowledgeType,
  type LicenseStatus,
  type ResponseDepth,
  type SourceType,
} from "@/lib/lifematters-catalog";

type Data = Awaited<ReturnType<typeof adminLifeMattersOverview>>;
type Versions = Awaited<ReturnType<typeof adminLifeMattersVersions>>;
type TestResult = Awaited<ReturnType<typeof adminTestLifeMattersRetrieval>>;
type Item = Data["items"][number];
type Sort = "updated" | "newest" | "oldest" | "priority" | "used";

async function token() {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

type Draft = {
  id?: string;
  title: string;
  category: string;
  subcategory: string;
  type: KnowledgeType;
  content: string;
  summary: string;
  tags: string;
  source: string;
  author: string;
  sourceType: SourceType;
  licenseStatus: LicenseStatus;
  reference: string;
  status: KnowledgeStatus;
  active: boolean;
  priority: number;
  confidence: ConfidenceLevel;
  relatedTopics: string;
  problem: string;
  principle: string;
  reasoning: string;
  keyLessons: string;
  options: string;
  commonMistakes: string;
  consequences: string;
  resolution: string;
  reflectionQuestion: string;
  practicalAction: string;
};

const EMPTY: Draft = {
  title: "",
  category: LIFE_CATEGORIES[0] ?? "Relationships",
  subcategory: "",
  type: "life_lesson",
  content: "",
  summary: "",
  tags: "",
  source: "",
  author: "",
  sourceType: "original",
  licenseStatus: "original_bq_sqwad",
  reference: "",
  status: "draft",
  active: true,
  priority: 50,
  confidence: "medium",
  relatedTopics: "",
  problem: "",
  principle: "",
  reasoning: "",
  keyLessons: "",
  options: "",
  commonMistakes: "",
  consequences: "",
  resolution: "",
  reflectionQuestion: "",
  practicalAction: "",
};

/** "a; b; c" (or newline separated) → ["a","b","c"] for the list fields. */
const toList = (value: string) =>
  value
    .split(/[\n;]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 20);

const select =
  "h-9 w-full rounded-md border border-border/60 bg-background px-2 text-sm text-foreground";

export function AdminLifeMatters() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<KnowledgeStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState<KnowledgeType | "">("");
  const [sort, setSort] = useState<Sort>("updated");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [behaviour, setBehaviour] = useState({
    tone: "",
    responseDepth: "balanced" as ResponseDepth,
    teachingStyle: "",
    preferredFrameworks: "",
    lifePhilosophy: "",
    citationMode: "when_used" as CitationMode,
    knowledgePriorities: "",
  });
  const [newCategory, setNewCategory] = useState("");
  const [preview, setPreview] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [importText, setImportText] = useState("");
  const [importName, setImportName] = useState("");
  const [importFormat, setImportFormat] = useState<"txt" | "csv" | "json">("txt");
  const [versions, setVersions] = useState<{ id: string; rows: Versions } | null>(null);
  const [testQuestion, setTestQuestion] = useState("");
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);

  const load = async (options?: {
    status?: KnowledgeStatus | "all";
    search?: string;
    type?: KnowledgeType | "";
    sort?: Sort;
    category?: string;
  }) => {
    setLoading(true);
    try {
      const idToken = await token();
      const type = options?.type ?? typeFilter;
      const category = options?.category ?? categoryFilter;
      const result = await adminLifeMattersOverview({
        data: {
          idToken,
          status: options?.status ?? statusFilter,
          sort: options?.sort ?? sort,
          ...(type ? { type } : {}),
          ...(category ? { category } : {}),
          ...((options?.search ?? search) ? { search: options?.search ?? search } : {}),
        },
      });
      setData(result);
      setInstructions(result.config.systemInstructions ?? "");
      setEnabled(result.config.enabled);
      setBehaviour({
        tone: result.config.tone ?? "",
        responseDepth: (result.config.responseDepth ?? "balanced") as ResponseDepth,
        teachingStyle: result.config.teachingStyle ?? "",
        preferredFrameworks: result.config.preferredFrameworks ?? "",
        lifePhilosophy: result.config.lifePhilosophy ?? "",
        citationMode: (result.config.citationMode ?? "when_used") as CitationMode,
        knowledgePriorities: (result.config.knowledgePriorities ?? []).join(", "),
      });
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

  const categories = useMemo(
    () => (data?.categories?.length ? data.categories : [...LIFE_CATEGORIES]),
    [data?.categories],
  );

  const save = async () => {
    if (draft.title.trim().length < 3 || draft.content.trim().length < 10) {
      toast.error("Give the entry a title and some content first.");
      return;
    }
    setSaving(true);
    try {
      await adminSaveLifeMattersKnowledge({
        data: {
          idToken: await token(),
          item: {
            ...(draft.id ? { id: draft.id } : {}),
            title: draft.title.trim(),
            category: draft.category,
            subcategory: draft.subcategory.trim(),
            type: draft.type,
            content: draft.content.trim(),
            summary: draft.summary.trim(),
            tags: draft.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 30),
            source: draft.source.trim(),
            author: draft.author.trim(),
            sourceType: draft.sourceType,
            licenseStatus: draft.licenseStatus,
            reference: draft.reference.trim(),
            status: draft.status,
            active: draft.active,
            priority: Number(draft.priority) || 50,
            confidence: draft.confidence,
            relatedTopics: draft.relatedTopics
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 20),
            problem: draft.problem.trim(),
            principle: draft.principle.trim(),
            reasoning: draft.reasoning.trim(),
            keyLessons: toList(draft.keyLessons),
            options: toList(draft.options),
            commonMistakes: toList(draft.commonMistakes),
            consequences: draft.consequences.trim(),
            resolution: draft.resolution.trim(),
            reflectionQuestion: draft.reflectionQuestion.trim(),
            practicalAction: draft.practicalAction.trim(),
          },
        },
      });
      toast.success(draft.id ? "Entry updated — a new version was saved." : "Entry created.");
      setDraft(EMPTY);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that entry.");
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id: string, status: KnowledgeStatus) => {
    try {
      await adminSetLifeMattersStatus({ data: { idToken: await token(), id, status } });
      toast.success(`Moved to ${status}.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update status.");
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this knowledge entry permanently?")) return;
    try {
      await adminDeleteLifeMattersKnowledge({ data: { idToken: await token(), id } });
      toast.success("Entry deleted.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete that entry.");
    }
  };

  const openVersions = async (id: string) => {
    try {
      const rows = await adminLifeMattersVersions({ data: { idToken: await token(), id } });
      setVersions({ id, rows });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load versions.");
    }
  };

  const restore = async (id: string, version: number) => {
    try {
      await adminRestoreLifeMattersVersion({ data: { idToken: await token(), id, version } });
      toast.success(`Restored version ${version}.`);
      setVersions(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not restore that version.");
    }
  };

  const saveConfig = async () => {
    try {
      await adminSaveLifeMattersConfig({
        data: {
          idToken: await token(),
          systemInstructions: instructions,
          enabled,
          tone: behaviour.tone,
          responseDepth: behaviour.responseDepth,
          teachingStyle: behaviour.teachingStyle,
          preferredFrameworks: behaviour.preferredFrameworks,
          lifePhilosophy: behaviour.lifePhilosophy,
          citationMode: behaviour.citationMode,
          knowledgePriorities: behaviour.knowledgePriorities
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 20),
        },
      });
      toast.success("Life Mathis behaviour saved — live immediately.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings.");
    }
  };

  const addCategory = async () => {
    const name = newCategory.trim();
    if (name.length < 2) {
      toast.error("Give the category a name.");
      return;
    }
    const existing = data?.config.extraCategories ?? [];
    if ([...(data?.categories ?? []), ...existing].includes(name)) {
      toast.error("That category already exists.");
      return;
    }
    try {
      await adminSaveLifeMattersConfig({
        data: { idToken: await token(), extraCategories: [...existing, name] },
      });
      setNewCategory("");
      toast.success(`Category "${name}" added.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add that category.");
    }
  };

  const removeCategory = async (name: string) => {
    try {
      await adminSaveLifeMattersConfig({
        data: {
          idToken: await token(),
          extraCategories: (data?.config.extraCategories ?? []).filter((c) => c !== name),
        },
      });
      toast.success(`Category "${name}" removed.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove that category.");
    }
  };

  const restoreConfig = async (version: number) => {
    try {
      await adminRestoreLifeMattersConfig({ data: { idToken: await token(), version } });
      toast.success(`Behaviour settings v${version} restored.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not restore those settings.");
    }
  };

  const reindex = async () => {
    setBusy(true);
    try {
      const result = await adminReindexLifeMatters({ data: { idToken: await token() } });
      toast.success(
        result.remaining > 0
          ? `Indexed ${result.embedded} entries — ${result.remaining} still pending, run again.`
          : `Index rebuilt — ${result.health.published} published entries live.`,
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not rebuild the index.");
    } finally {
      setBusy(false);
    }
  };

  const exportLibrary = async () => {
    setBusy(true);
    try {
      const result = await adminExportLifeMattersKnowledge({
        data: { idToken: await token(), status: statusFilter },
      });
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `life-mathis-knowledge-${statusFilter}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${result.count} entries.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  const clearGap = async (id: string) => {
    try {
      await adminClearLifeMattersGap({ data: { idToken: await token(), id } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not clear that gap.");
    }
  };

  const editItem = (item: Item) =>
    setDraft({
      id: item.id,
      title: item.title,
      category: item.category,
      subcategory: item.subcategory ?? "",
      type: item.type as KnowledgeType,
      content: item.content,
      summary: item.summary ?? "",
      tags: (item.tags ?? []).join(", "),
      source: item.source ?? "",
      author: item.author ?? "",
      sourceType: item.sourceType as SourceType,
      licenseStatus: item.licenseStatus as LicenseStatus,
      reference: item.reference ?? "",
      status: item.status as KnowledgeStatus,
      active: item.active,
      priority: item.priority,
      confidence: item.confidence as ConfidenceLevel,
      relatedTopics: (item.relatedTopics ?? []).join(", "),
      problem: item.problem ?? "",
      principle: item.principle ?? "",
      reasoning: item.reasoning ?? "",
      keyLessons: (item.keyLessons ?? []).join("; "),
      options: (item.options ?? []).join("; "),
      commonMistakes: (item.commonMistakes ?? []).join("; "),
      consequences: item.consequences ?? "",
      resolution: item.resolution ?? "",
      reflectionQuestion: item.reflectionQuestion ?? "",
      practicalAction: item.practicalAction ?? "",
    });

  const runImport = async () => {
    if (importText.trim().length < 20) {
      toast.error("Paste the content you want to import.");
      return;
    }
    try {
      const result = await adminImportLifeMattersKnowledge({
        data: {
          idToken: await token(),
          fileName: importName.trim() || "pasted-import",
          format: importFormat,
          text: importText,
        },
      });
      toast.success(`Imported ${result.created} entry(ies) as drafts for review.`);
      setImportText("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That import failed.");
    }
  };

  if (denied) {
    return (
      <Section title="Life Mathis — Knowledge Center">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="size-4 text-amber-400" /> {denied}
        </p>
      </Section>
    );
  }

  return (
    <Section
      title="Life Mathis — Knowledge Center"
      description="Curate the wisdom library that grounds every Life Mathis answer. Only published, active entries are retrieved by the AI — drafts never influence a user answer."
    >
      {loading && !data ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the knowledge library…
        </p>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Knowledge items", value: data?.stats.total ?? 0 },
              { label: "Published", value: data?.stats.byStatus["published"] ?? 0 },
              { label: "Drafts", value: data?.stats.byStatus["draft"] ?? 0 },
              { label: "Under review", value: data?.stats.byStatus["review"] ?? 0 },
              { label: "Archived", value: data?.stats.byStatus["archived"] ?? 0 },
              { label: "Subscribers", value: data?.subscribers.length ?? 0 },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border/60 bg-card/60 p-4">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="mt-1 text-2xl font-semibold">{card.value}</p>
              </div>
            ))}
          </div>

          {/* Real index health */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/40 p-4 text-xs">
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium text-foreground">
                Knowledge index:
                <span
                  className={
                    data?.health.status === "healthy"
                      ? "text-emerald-400"
                      : data?.health.status === "indexing"
                        ? "text-amber-400"
                        : "text-muted-foreground"
                  }
                >
                  ● {(data?.health.status ?? "unknown").toUpperCase()}
                </span>
              </p>
              <p className="text-muted-foreground">
                {data?.health.published ?? 0} live · {data?.health.embedded ?? 0} semantically
                indexed ·{" "}
                {data?.health.semantic ? "meaning-based retrieval on" : "keyword retrieval only"}
              </p>
              <p className="text-muted-foreground">
                Last indexed:{" "}
                {data?.health.lastIndexedAt
                  ? new Date(data.health.lastIndexedAt).toLocaleString()
                  : "never"}
                {data?.stats.lastUpdated
                  ? ` · last knowledge edit ${new Date(data.stats.lastUpdated).toLocaleString()}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void reindex()}>
                {busy ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 size-4" />
                )}
                Rebuild index
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void exportLibrary()}
              >
                <Download className="mr-2 size-4" /> Export
              </Button>
            </div>
          </div>

          {/* Editor */}
          <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Compass className="size-4 text-primary" />
              {draft.id ? "Edit entry" : "Add knowledge"}
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Title (e.g. Deciding when both options are good)"
              />
              <Input
                value={draft.source}
                onChange={(e) => setDraft({ ...draft, source: e.target.value })}
                placeholder="Source (book, teaching, study, interview…)"
              />
              <select
                className={select}
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <Input
                value={draft.subcategory}
                onChange={(e) => setDraft({ ...draft, subcategory: e.target.value })}
                placeholder="Subcategory (optional)"
              />
              <select
                className={select}
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as KnowledgeType })}
              >
                {KNOWLEDGE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {KNOWLEDGE_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
              <Input
                value={draft.author}
                onChange={(e) => setDraft({ ...draft, author: e.target.value })}
                placeholder="Author / attribution (optional)"
              />
              <select
                className={select}
                value={draft.sourceType}
                onChange={(e) => setDraft({ ...draft, sourceType: e.target.value as SourceType })}
              >
                {SOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    Source type: {type.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <select
                className={select}
                value={draft.licenseStatus}
                onChange={(e) =>
                  setDraft({ ...draft, licenseStatus: e.target.value as LicenseStatus })
                }
              >
                {LICENSE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    Licence: {status.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <select
                className={select}
                value={draft.confidence}
                onChange={(e) =>
                  setDraft({ ...draft, confidence: e.target.value as ConfidenceLevel })
                }
              >
                {CONFIDENCE_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    Confidence: {level}
                  </option>
                ))}
              </select>
              <select
                className={select}
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as KnowledgeStatus })}
              >
                {KNOWLEDGE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    Status: {status}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min={0}
                max={100}
                value={draft.priority}
                onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) })}
                placeholder="Priority (0-100)"
              />
              <Input
                value={draft.tags}
                onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                placeholder="Tags, comma separated"
              />
              <Input
                value={draft.relatedTopics}
                onChange={(e) => setDraft({ ...draft, relatedTopics: e.target.value })}
                placeholder="Related topics, comma separated"
              />
            </div>
            <Textarea
              value={draft.summary}
              onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
              placeholder="One-line summary the AI can quote"
              className="mt-3 min-h-16"
            />
            <Textarea
              value={draft.content}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
              placeholder="The lesson, framework, case study or wisdom in full…"
              className="mt-3 min-h-40"
            />
            {/* Structured wisdom: what the AI reasons over, not just prose. */}
            <details className="mt-3 rounded-xl border border-border/60 bg-background/40 p-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Structured wisdom (optional — improves the depth of Life Mathis answers)
              </summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Textarea
                  value={draft.problem}
                  onChange={(e) => setDraft({ ...draft, problem: e.target.value })}
                  placeholder="Problem / situation this answers"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.principle}
                  onChange={(e) => setDraft({ ...draft, principle: e.target.value })}
                  placeholder="The principle, in one or two sentences"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.reasoning}
                  onChange={(e) => setDraft({ ...draft, reasoning: e.target.value })}
                  placeholder="Why this holds — the reasoning"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.options}
                  onChange={(e) => setDraft({ ...draft, options: e.target.value })}
                  placeholder="Realistic options — one per line"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.keyLessons}
                  onChange={(e) => setDraft({ ...draft, keyLessons: e.target.value })}
                  placeholder="Key lessons — one per line"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.commonMistakes}
                  onChange={(e) => setDraft({ ...draft, commonMistakes: e.target.value })}
                  placeholder="Common mistakes — one per line"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.consequences}
                  onChange={(e) => setDraft({ ...draft, consequences: e.target.value })}
                  placeholder="Likely consequences / outcomes"
                  className="min-h-20"
                />
                <Textarea
                  value={draft.resolution}
                  onChange={(e) => setDraft({ ...draft, resolution: e.target.value })}
                  placeholder="How it was (or can be) resolved"
                  className="min-h-20"
                />
                <Input
                  value={draft.reflectionQuestion}
                  onChange={(e) => setDraft({ ...draft, reflectionQuestion: e.target.value })}
                  placeholder="Reflection question"
                />
                <Input
                  value={draft.practicalAction}
                  onChange={(e) => setDraft({ ...draft, practicalAction: e.target.value })}
                  placeholder="One practical action"
                />
              </div>
            </details>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                {draft.id ? "Save new version" : "Create entry"}
              </Button>
              {draft.id && (
                <Button variant="outline" onClick={() => setDraft(EMPTY)}>
                  Cancel edit
                </Button>
              )}
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                />
                Active (available to retrieval when published)
              </label>
            </div>
          </div>

          {/* Library */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${select} max-w-40`}
                value={statusFilter}
                onChange={(e) => {
                  const next = e.target.value as KnowledgeStatus | "all";
                  setStatusFilter(next);
                  void load({ status: next });
                }}
              >
                <option value="all">All statuses</option>
                {KNOWLEDGE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search titles, tags, content…"
                className="max-w-xs"
              />
              <select
                className={`${select} max-w-48`}
                value={typeFilter}
                onChange={(e) => {
                  const next = e.target.value as KnowledgeType | "";
                  setTypeFilter(next);
                  void load({ type: next });
                }}
              >
                <option value="">All knowledge types</option>
                {KNOWLEDGE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {KNOWLEDGE_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
              <select
                className={`${select} max-w-48`}
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  void load({ category: e.target.value });
                }}
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <select
                className={`${select} max-w-40`}
                value={sort}
                onChange={(e) => {
                  const next = e.target.value as Sort;
                  setSort(next);
                  void load({ sort: next });
                }}
              >
                <option value="updated">Recently updated</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="priority">Highest priority</option>
              </select>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Search
              </Button>
            </div>
            <div className="mt-4 space-y-3">
              {(data?.items ?? []).map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-border/60 bg-card/50 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.category}
                        {item.subcategory ? ` · ${item.subcategory}` : ""} ·{" "}
                        {KNOWLEDGE_TYPE_LABEL[item.type as KnowledgeType] ?? item.type} · v
                        {item.version} · {item.status} · {item.confidence} confidence
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(item.status === "draft" || item.status === "review") && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void setStatus(item.id, "approved")}
                        >
                          Approve
                        </Button>
                      )}
                      {item.status === "review" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus(item.id, "draft")}
                        >
                          Reject
                        </Button>
                      )}
                      {item.status === "draft" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus(item.id, "review")}
                        >
                          Send to review
                        </Button>
                      )}
                      {item.status !== "published" && (
                        <Button size="sm" onClick={() => void setStatus(item.id, "published")}>
                          Publish
                        </Button>
                      )}
                      {item.status === "published" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void setStatus(item.id, "approved")}
                        >
                          Unpublish
                        </Button>
                      )}
                      {item.status !== "archived" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus(item.id, "archived")}
                        >
                          Archive
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus(item.id, "approved")}
                        >
                          Restore
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setPreview(item)}>
                        Preview
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => editItem(item)}
                      >
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void openVersions(item.id)}>
                        Version history
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void remove(item.id)}
                        aria-label="Delete entry"
                      >
                        <Trash2 className="size-4 text-red-400" />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">
                    {item.summary || item.content}
                  </p>
                  {versions?.id === item.id && (
                    <div className="mt-3 rounded-lg border border-border/50 bg-muted/20 p-3">
                      <p className="text-xs font-semibold">Version history</p>
                      <ul className="mt-2 space-y-1">
                        {versions.rows.map((row) => (
                          <li key={row.version} className="flex items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">
                              v{row.version} · {row.status} · {row.changedBy} ·{" "}
                              {new Date(row.changedAt).toLocaleString()}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void restore(item.id, row.version)}
                            >
                              Restore
                            </Button>
                          </li>
                        ))}
                        {versions.rows.length === 0 && (
                          <li className="text-xs text-muted-foreground">No earlier versions.</li>
                        )}
                      </ul>
                    </div>
                  )}
                </article>
              ))}
              {(data?.items ?? []).length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No entries yet. Add your first life lesson, framework or case study above.
                </p>
              )}
            </div>
          </div>

          {/* Bulk import */}
          <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
            <h3 className="text-sm font-semibold">Bulk import (lands as drafts)</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Input
                value={importName}
                onChange={(e) => setImportName(e.target.value)}
                placeholder="File or collection name"
              />
              <select
                className={select}
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value as "txt" | "csv" | "json")}
              >
                <option value="txt">Plain text (blank line between entries)</option>
                <option value="csv">CSV (title, category, type, content)</option>
                <option value="json">JSON array of entries</option>
              </select>
              <Button variant="outline" onClick={() => void runImport()}>
                Import as drafts
              </Button>
            </div>
            <Textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste the content to import…"
              className="mt-3 min-h-32"
            />
          </div>

          {/* Settings */}
          <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
            <h3 className="text-sm font-semibold">Life Mathis behaviour</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Controls how every answer is written. Saved settings apply immediately and are
              versioned, so you can roll back.
            </p>
            <Textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Extra system instructions for Life Mathis (boundaries, house style)…"
              className="mt-3 min-h-32"
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-muted-foreground">
                Tone of voice
                <Input
                  value={behaviour.tone}
                  onChange={(e) => setBehaviour((b) => ({ ...b, tone: e.target.value }))}
                  placeholder="Warm, calm, direct, never preachy"
                />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Answer depth
                <select
                  className={select}
                  value={behaviour.responseDepth}
                  onChange={(e) =>
                    setBehaviour((b) => ({ ...b, responseDepth: e.target.value as ResponseDepth }))
                  }
                >
                  {RESPONSE_DEPTHS.map((depth) => (
                    <option key={depth} value={depth}>
                      {depth}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Teaching style
                <Input
                  value={behaviour.teachingStyle}
                  onChange={(e) => setBehaviour((b) => ({ ...b, teachingStyle: e.target.value }))}
                  placeholder="Socratic questions, stories, step-by-step plans"
                />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Preferred frameworks
                <Input
                  value={behaviour.preferredFrameworks}
                  onChange={(e) =>
                    setBehaviour((b) => ({ ...b, preferredFrameworks: e.target.value }))
                  }
                  placeholder="Options / risks / trade-offs, then next steps"
                />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Source citation
                <select
                  className={select}
                  value={behaviour.citationMode}
                  onChange={(e) =>
                    setBehaviour((b) => ({ ...b, citationMode: e.target.value as CitationMode }))
                  }
                >
                  <option value="always">Always name the source</option>
                  <option value="when_used">Only when library knowledge is used</option>
                  <option value="never">Never cite</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Priority categories (comma separated)
                <Input
                  value={behaviour.knowledgePriorities}
                  onChange={(e) =>
                    setBehaviour((b) => ({ ...b, knowledgePriorities: e.target.value }))
                  }
                  placeholder="BQ Sqwad Original Wisdom, Super Wisdom"
                />
              </label>
            </div>
            <label className="mt-3 block space-y-1 text-xs text-muted-foreground">
              Life philosophy the AI should reason from
              <Textarea
                value={behaviour.lifePhilosophy}
                onChange={(e) => setBehaviour((b) => ({ ...b, lifePhilosophy: e.target.value }))}
                placeholder="Truth with compassion. People own their choices. No shame, no flattery."
                className="min-h-20"
              />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                Life Mathis is available to users
              </label>
              <Button onClick={() => void saveConfig()}>Save behaviour</Button>
              <span className="text-xs text-muted-foreground">
                Current version: v{data?.config.version ?? 1}
              </span>
            </div>
            {(data?.configVersions ?? []).length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-border/60 pt-3">
                {(data?.configVersions ?? []).slice(0, 8).map((row) => (
                  <li key={row.version} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      v{row.version} · {row.changedBy} · {new Date(row.changedAt).toLocaleString()}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void restoreConfig(row.version)}
                    >
                      Roll back
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Categories */}
          <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
            <h3 className="text-sm font-semibold">Knowledge categories</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((category) => {
                const custom = (data?.config.extraCategories ?? []).includes(category);
                return (
                  <span
                    key={category}
                    className="flex items-center gap-1 rounded-full border border-border/60 px-2.5 py-1 text-[11px] text-muted-foreground"
                  >
                    {category} · {data?.stats.byCategory[category] ?? 0}
                    {custom && (
                      <button
                        type="button"
                        aria-label={`Remove ${category}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => void removeCategory(category)}
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Add a category (e.g. Marriage Repair)"
                className="max-w-xs"
              />
              <Button variant="outline" onClick={() => void addCategory()}>
                Add category
              </Button>
            </div>
          </div>

          {/* Knowledge gaps + most used */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
              <h3 className="text-sm font-semibold">Knowledge gaps to write</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Questions where the library had weak coverage. Write knowledge for these to make
                Life Mathis stronger.
              </p>
              <ul className="mt-3 space-y-2">
                {(data?.gaps ?? []).map((gap) => (
                  <li
                    key={gap.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border/60 bg-card/40 p-3 text-xs"
                  >
                    <span className="text-muted-foreground">
                      <span className="block text-foreground">{gap.topic}</span>
                      asked {gap.hits}× · {gap.coverage} coverage · last{" "}
                      {new Date(gap.lastSeen).toLocaleString()}
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => void clearGap(gap.id)}>
                      Done
                    </Button>
                  </li>
                ))}
                {(data?.gaps ?? []).length === 0 && (
                  <li className="text-xs text-muted-foreground">
                    No gaps detected — coverage is holding up.
                  </li>
                )}
              </ul>
            </div>
            <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
              <h3 className="text-sm font-semibold">Most used knowledge</h3>
              <ul className="mt-3 space-y-2">
                {(data?.popular ?? []).map((row) => (
                  <li key={row.id} className="text-xs text-muted-foreground">
                    <span className="text-foreground">{row.title}</span> · {row.category} · used{" "}
                    {row.uses}×
                  </li>
                ))}
                {(data?.popular ?? []).length === 0 && (
                  <li className="text-xs text-muted-foreground">
                    Nothing retrieved yet — usage appears as users ask questions.
                  </li>
                )}
              </ul>
              <h3 className="mt-5 text-sm font-semibold">Rarely used knowledge</h3>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Published but almost never retrieved — retag, rewrite or archive these.
              </p>
              <ul className="mt-3 space-y-2">
                {(data?.unused ?? []).map((row) => (
                  <li key={row.id} className="text-xs text-muted-foreground">
                    <span className="text-foreground">{row.title}</span> · {row.category} ·{" "}
                    {row.uses}×
                  </li>
                ))}
                {(data?.unused ?? []).length === 0 && (
                  <li className="text-xs text-muted-foreground">Nothing published yet.</li>
                )}
              </ul>
            </div>
          </div>

          {/* Admin test mode — run a real question through the live engine. */}
          <div className="rounded-2xl border border-border/60 bg-card/50 p-4 sm:p-5">
            <h3 className="text-sm font-semibold">Test the knowledge engine</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Ask a real-life question and see exactly which published entries would ground the
              answer, and how strongly they match.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Input
                value={testQuestion}
                onChange={(e) => setTestQuestion(e.target.value)}
                placeholder="e.g. I feel like I wasted years in the wrong career"
                className="max-w-xl"
              />
              <Button
                variant="outline"
                disabled={testing || testQuestion.trim().length < 3}
                onClick={async () => {
                  setTesting(true);
                  try {
                    const result = await adminTestLifeMattersRetrieval({
                      data: { idToken: await token(), question: testQuestion.trim() },
                    });
                    setTestResult(result);
                  } catch (error) {
                    toast.error(
                      error instanceof Error ? error.message : "Could not run that test.",
                    );
                  } finally {
                    setTesting(false);
                  }
                }}
              >
                {testing ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
                Test retrieval
              </Button>
            </div>
            {testResult && (
              <div className="mt-3">
                <p className="text-xs text-muted-foreground">
                  Coverage: <span className="text-foreground">{testResult.coverage}</span> ·{" "}
                  {testResult.sources.length} matched entr
                  {testResult.sources.length === 1 ? "y" : "ies"}
                </p>
                <ul className="mt-2 space-y-2">
                  {testResult.sources.map((source) => (
                    <li
                      key={source.id}
                      className="rounded-lg border border-border/60 bg-background/40 p-3 text-xs text-muted-foreground"
                    >
                      <span className="text-foreground">{source.title}</span> · {source.category} ·
                      score {source.score} · confidence {source.confidence}
                      <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{source.excerpt}</p>
                    </li>
                  ))}
                  {testResult.sources.length === 0 && (
                    <li className="text-xs text-muted-foreground">
                      Nothing matched — this is a real knowledge gap worth writing for.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Feedback */}
          <div>
            <h3 className="text-sm font-semibold">Recent answer feedback</h3>
            <ul className="mt-3 space-y-2">
              {(data?.feedback ?? []).slice(0, 15).map((row) => (
                <li
                  key={row.id}
                  className="rounded-lg border border-border/60 bg-card/40 p-3 text-xs text-muted-foreground"
                >
                  <span className="font-medium text-foreground">
                    {row.rating.replace(/_/g, " ")}
                  </span>{" "}
                  · {row.email || "user"} · {new Date(row.createdAt).toLocaleString()}
                  {row.comment ? <span className="block">“{row.comment}”</span> : null}
                </li>
              ))}
              {(data?.feedback ?? []).length === 0 && (
                <li className="text-xs text-muted-foreground">No feedback yet.</li>
              )}
            </ul>
          </div>

          {preview && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4"
              role="dialog"
              aria-label={`Preview ${preview.title}`}
            >
              <div className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-2xl border border-border/60 bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold">{preview.title}</h3>
                    <p className="text-xs text-muted-foreground">
                      {preview.category} · {KNOWLEDGE_TYPE_LABEL[preview.type as KnowledgeType]} ·{" "}
                      {preview.status}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
                    Close
                  </Button>
                </div>
                {preview.summary && (
                  <p className="mt-3 text-sm text-muted-foreground">{preview.summary}</p>
                )}
                <p className="mt-3 whitespace-pre-wrap text-sm">{preview.content}</p>
                <p className="mt-4 text-xs text-muted-foreground">
                  Source: {preview.source || "—"} · {preview.licenseStatus} · confidence{" "}
                  {preview.confidence}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
