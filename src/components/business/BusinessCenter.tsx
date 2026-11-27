/**
 * Business Center — the AI business operating system.
 *
 * Sits beside the existing Business AI console (assistants, channels, inbox)
 * and adds: business workspaces, the organised Knowledge Vault, the FAQ base,
 * a grounded ask box, the AI business plan builder, business intelligence and
 * the specialised AI agents. All gating is re-enforced server-side.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BarChart3,
  Bot,
  Building2,
  FileText,
  HelpCircle,
  Library,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  askBusinessAi,
  deleteBusinessFaq,
  deleteBusinessPlan,
  deleteBusinessReport,
  deleteVaultEntry,
  generatePlanSection,
  getBusinessCenter,
  runBusinessAgent,
  runBusinessIntelligence,
  saveBusinessFaq,
  saveBusinessPlan,
  saveBusinessWorkspace,
  saveVaultEntry,
} from "@/lib/business-center.functions";

type Center = Awaited<ReturnType<typeof getBusinessCenter>>;
type Vault = Center["vault"][number];
type Faq = Center["faqs"][number];

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

function Locked({ label }: { label: string }) {
  return (
    <div className="panel p-6 text-sm text-muted-foreground">
      {label} is available on a higher Business tier. Upgrade in Subscription &amp; Pricing to
      unlock it — nothing else in your workspace changes.
    </div>
  );
}

export function BusinessCenter() {
  const [data, setData] = useState<Center | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string>("");

  const load = useCallback(
    async (wsId?: string) => {
      setLoading(true);
      try {
        const result = await getBusinessCenter({
          data: { idToken: await idToken(), ...(wsId ? { workspaceId: wsId } : {}) },
        });
        setData(result);
        setWorkspaceId(result.activeId);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not load the Business Center.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const workspace = useMemo(
    () => data?.workspaces.find((w) => w.id === workspaceId) ?? data?.workspaces[0] ?? null,
    [data, workspaceId],
  );

  if (loading && !data) {
    return <div className="h-64 animate-pulse rounded-2xl border border-border/50 bg-card/40" />;
  }
  if (!data || !workspace) return null;

  return (
    <div className="bq-premium-workspace space-y-6">
      <div className="panel flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <Label className="text-xs text-muted-foreground">Business workspace</Label>
          <Select
            value={workspace.id}
            onValueChange={(value) => {
              setWorkspaceId(value);
              void load(value);
            }}
          >
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.workspaces.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="secondary"
          disabled={busy === "new-ws"}
          onClick={async () => {
            setBusy("new-ws");
            try {
              const created = await saveBusinessWorkspace({
                data: { idToken: await idToken(), name: "New business" },
              });
              await load(created.id);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not add a workspace.");
            } finally {
              setBusy(null);
            }
          }}
        >
          <Plus className="mr-1 size-4" /> New workspace
        </Button>
        <Badge variant="secondary">
          {data.workspaces.length}/{data.limits.workspaces} workspaces
        </Badge>
      </div>

      <Tabs defaultValue="profile">
        <TabsList className="mb-6 flex w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="profile">
            <Building2 className="mr-1 size-4" /> Profile
          </TabsTrigger>
          <TabsTrigger value="vault">
            <Library className="mr-1 size-4" /> Knowledge Vault
          </TabsTrigger>
          <TabsTrigger value="faq">
            <HelpCircle className="mr-1 size-4" /> FAQ
          </TabsTrigger>
          <TabsTrigger value="ask">
            <Sparkles className="mr-1 size-4" /> Ask
          </TabsTrigger>
          <TabsTrigger value="plan">
            <FileText className="mr-1 size-4" /> Business plan
          </TabsTrigger>
          <TabsTrigger value="intelligence">
            <BarChart3 className="mr-1 size-4" /> Intelligence
          </TabsTrigger>
          <TabsTrigger value="agents">
            <Bot className="mr-1 size-4" /> Agents
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfilePanel workspace={workspace} onSaved={() => void load(workspace.id)} />
        </TabsContent>

        <TabsContent value="vault">
          {data.can.vault ? (
            <VaultPanel
              entries={data.vault}
              categories={data.categories}
              workspaceId={workspace.id}
              limit={data.limits.vault}
              onChanged={() => void load(workspace.id)}
            />
          ) : (
            <Locked label="The Knowledge Vault" />
          )}
        </TabsContent>

        <TabsContent value="faq">
          {data.can.faq ? (
            <FaqPanel
              faqs={data.faqs}
              workspaceId={workspace.id}
              onChanged={() => void load(workspace.id)}
            />
          ) : (
            <Locked label="The FAQ knowledge base" />
          )}
        </TabsContent>

        <TabsContent value="ask">
          <AskPanel workspaceId={workspace.id} />
        </TabsContent>

        <TabsContent value="plan">
          {data.can.businessPlan ? (
            <PlanPanel
              workspaceId={workspace.id}
              sections={data.planSections}
              plans={data.plans}
              onChanged={() => void load(workspace.id)}
            />
          ) : (
            <Locked label="The AI business plan builder" />
          )}
        </TabsContent>

        <TabsContent value="intelligence">
          {data.can.intelligence ? (
            <IntelligencePanel
              workspaceId={workspace.id}
              reports={data.reports.filter((r) => r.kind === "intelligence")}
              onChanged={() => void load(workspace.id)}
            />
          ) : (
            <Locked label="Business intelligence" />
          )}
        </TabsContent>

        <TabsContent value="agents">
          {data.can.agents ? (
            <AgentsPanel
              workspaceId={workspace.id}
              agents={data.agents}
              canOrchestrate={data.can.orchestration}
              reports={data.reports.filter((r) => r.kind === "agent")}
              onChanged={() => void load(workspace.id)}
            />
          ) : (
            <Locked label="Specialised AI business agents" />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function ProfilePanel({
  workspace,
  onSaved,
}: {
  workspace: Center["workspaces"][number];
  onSaved: () => void;
}) {
  const [form, setForm] = useState(workspace);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(workspace), [workspace]);

  const field = (
    key: "name" | "industry" | "website" | "location" | "hours" | "contact",
    label: string,
  ) => (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        className="mt-1"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  const area = (
    key: "description" | "goals" | "brandVoice" | "instructions",
    label: string,
    hint: string,
  ) => (
    <div>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Textarea
        className="mt-1 min-h-24"
        placeholder={hint}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <div className="panel space-y-4 p-6">
      <p className="text-sm text-muted-foreground">
        Everything here is used to ground your Business AI, agents, plans and intelligence reports.
        The more accurate it is, the less the AI has to guess.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {field("name", "Business name")}
        {field("industry", "Industry")}
        {field("website", "Website")}
        {field("location", "Location")}
        {field("hours", "Opening hours")}
        {field("contact", "Contact")}
      </div>
      {area("description", "What the business does", "Products, services, customers, positioning…")}
      {area("goals", "Goals", "Revenue targets, growth plans, priorities for this year…")}
      {area("brandVoice", "Brand voice", "Warm and professional, plain English, no hype…")}
      {area("instructions", "Instructions for your AI", "Always mention delivery times. Never quote prices without…")}
      <Button
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            await saveBusinessWorkspace({
              data: {
                idToken: await idToken(),
                id: workspace.id,
                name: form.name,
                industry: form.industry,
                description: form.description,
                goals: form.goals,
                brandVoice: form.brandVoice,
                instructions: form.instructions,
                website: form.website,
                location: form.location,
                hours: form.hours,
                contact: form.contact,
              },
            });
            toast.success("Business profile saved.");
            onSaved();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save the profile.");
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? <Loader2 className="mr-1 size-4 animate-spin" /> : null} Save profile
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function VaultPanel({
  entries,
  categories,
  workspaceId,
  limit,
  onChanged,
}: {
  entries: Vault[];
  categories: string[];
  workspaceId: string;
  limit: number;
  onChanged: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [draft, setDraft] = useState<{
    id?: string;
    title: string;
    category: string;
    description: string;
    content: string;
    tags: string;
  }>({ title: "", category: categories[0] ?? "Business overview", description: "", content: "", tags: "" });
  const [saving, setSaving] = useState(false);

  const filtered = entries.filter((e) => {
    const matchesCategory = category === "all" || e.category === category;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      `${e.title} ${e.description} ${e.tags.join(" ")} ${e.content}`.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="panel space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{draft.id ? "Edit entry" : "Add knowledge"}</h3>
          <Badge variant="secondary">
            {entries.length}/{limit}
          </Badge>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Title</Label>
          <Input
            className="mt-1"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Category</Label>
          <Select value={draft.category} onValueChange={(v) => setDraft({ ...draft, category: v })}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Short description</Label>
          <Input
            className="mt-1"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Content</Label>
          <Textarea
            className="mt-1 min-h-40"
            placeholder="Paste the policy, price list, procedure or notes…"
            value={draft.content}
            onChange={(e) => setDraft({ ...draft, content: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Tags (comma separated)</Label>
          <Input
            className="mt-1"
            value={draft.tags}
            onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
          />
        </div>
        <div className="flex gap-2">
          <Button
            disabled={saving || !draft.title.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await saveVaultEntry({
                  data: {
                    idToken: await idToken(),
                    workspaceId,
                    ...(draft.id ? { id: draft.id } : {}),
                    title: draft.title,
                    category: draft.category,
                    description: draft.description,
                    content: draft.content,
                    tags: draft.tags
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .slice(0, 15),
                  },
                });
                toast.success("Knowledge saved.");
                setDraft({
                  title: "",
                  category: categories[0] ?? "Business overview",
                  description: "",
                  content: "",
                  tags: "",
                });
                onChanged();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not save that entry.");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}
            {draft.id ? "Update entry" : "Save entry"}
          </Button>
          {draft.id ? (
            <Button
              variant="ghost"
              onClick={() =>
                setDraft({
                  title: "",
                  category: categories[0] ?? "Business overview",
                  description: "",
                  content: "",
                  tags: "",
                })
              }
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder="Search the vault…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-xs"
          />
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filtered.length === 0 ? (
          <div className="panel p-6 text-sm text-muted-foreground">
            Nothing saved here yet. Add your business overview, prices, policies and procedures so
            the AI answers from facts instead of guesses.
          </div>
        ) : (
          filtered.map((entry) => (
            <div key={entry.id} className="panel space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">{entry.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.category}
                    {entry.tags.length ? ` · ${entry.tags.join(", ")}` : ""}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setDraft({
                        id: entry.id,
                        title: entry.title,
                        category: entry.category,
                        description: entry.description,
                        content: entry.content,
                        tags: entry.tags.join(", "),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await deleteVaultEntry({ data: { idToken: await idToken(), id: entry.id } });
                        onChanged();
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not delete.");
                      }
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              <p className="line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">
                {entry.description || entry.content}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function FaqPanel({
  faqs,
  workspaceId,
  onChanged,
}: {
  faqs: Faq[];
  workspaceId: string;
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState({ id: "", question: "", answer: "", category: "General" });
  const [saving, setSaving] = useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="panel space-y-4 p-6">
        <h3 className="text-sm font-semibold">{draft.id ? "Edit FAQ" : "Add FAQ"}</h3>
        <div>
          <Label className="text-xs text-muted-foreground">Question</Label>
          <Input
            className="mt-1"
            value={draft.question}
            onChange={(e) => setDraft({ ...draft, question: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Answer</Label>
          <Textarea
            className="mt-1 min-h-32"
            value={draft.answer}
            onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Category</Label>
          <Input
            className="mt-1"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
        </div>
        <Button
          disabled={saving || !draft.question.trim() || !draft.answer.trim()}
          onClick={async () => {
            setSaving(true);
            try {
              await saveBusinessFaq({
                data: {
                  idToken: await idToken(),
                  workspaceId,
                  ...(draft.id ? { id: draft.id } : {}),
                  question: draft.question,
                  answer: draft.answer,
                  category: draft.category,
                },
              });
              toast.success("FAQ saved.");
              setDraft({ id: "", question: "", answer: "", category: "General" });
              onChanged();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save that FAQ.");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}
          {draft.id ? "Update FAQ" : "Save FAQ"}
        </Button>
      </div>

      <div className="space-y-3">
        {faqs.length === 0 ? (
          <div className="panel p-6 text-sm text-muted-foreground">
            No FAQs yet. These are the answers your assistant and support agent will serve to
            customers.
          </div>
        ) : (
          faqs.map((faq) => (
            <div key={faq.id} className="panel space-y-1 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{faq.question}</p>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setDraft({
                        id: faq.id,
                        question: faq.question,
                        answer: faq.answer,
                        category: faq.category,
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await deleteBusinessFaq({ data: { idToken: await idToken(), id: faq.id } });
                        onChanged();
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Could not delete.");
                      }
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{faq.category}</p>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{faq.answer}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function AskPanel({ workspaceId }: { workspaceId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ answer: string; sources: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="panel space-y-4 p-6">
      <p className="text-sm text-muted-foreground">
        Ask anything about your business. Answers are grounded in this workspace&apos;s Knowledge
        Vault and FAQs — if something is missing, the AI says so instead of inventing it.
      </p>
      <Textarea
        className="min-h-24"
        placeholder="What should we change about our pricing? Draft a reply to a late-delivery complaint…"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
      />
      <Button
        disabled={busy || question.trim().length < 3}
        onClick={async () => {
          setBusy(true);
          setAnswer(null);
          try {
            const result = await askBusinessAi({
              data: { idToken: await idToken(), workspaceId, question },
            });
            setAnswer({ answer: result.answer, sources: result.sources.map((s) => s.title) });
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not answer that.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Sparkles className="mr-1 size-4" />}
        Ask Business AI
      </Button>
      {answer ? (
        <div className="space-y-2 rounded-xl border border-border/60 p-4">
          <p className="whitespace-pre-wrap text-sm">{answer.answer}</p>
          {answer.sources.length ? (
            <p className="text-xs text-muted-foreground">Sources: {answer.sources.join(", ")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function PlanPanel({
  workspaceId,
  sections,
  plans,
  onChanged,
}: {
  workspaceId: string;
  sections: string[];
  plans: Center["plans"];
  onChanged: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(sections.slice(0, 8));
  const [built, setBuilt] = useState<Array<{ title: string; body: string }>>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [title, setTitle] = useState("Business plan");

  return (
    <div className="space-y-6">
      <div className="panel space-y-4 p-6">
        <div>
          <Label className="text-xs text-muted-foreground">Plan title</Label>
          <Input className="mt-1 max-w-sm" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {sections.map((section) => {
            const active = selected.includes(section);
            return (
              <button
                key={section}
                type="button"
                onClick={() =>
                  setSelected(
                    active ? selected.filter((s) => s !== section) : [...selected, section],
                  )
                }
                className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                  active
                    ? "border-neon/50 bg-neon/15 text-foreground"
                    : "border-border/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {section}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={progress !== null || selected.length === 0}
            onClick={async () => {
              const out: Array<{ title: string; body: string }> = [];
              try {
                for (const section of selected) {
                  setProgress(section);
                  const result = await generatePlanSection({
                    data: { idToken: await idToken(), workspaceId, section },
                  });
                  out.push({ title: section, body: result.body });
                  setBuilt([...out]);
                }
                toast.success("Business plan drafted.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Plan generation failed.");
              } finally {
                setProgress(null);
              }
            }}
          >
            {progress ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}
            {progress ? `Writing “${progress}”…` : "Generate plan"}
          </Button>
          {built.length ? (
            <>
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await saveBusinessPlan({
                      data: { idToken: await idToken(), workspaceId, title, sections: built },
                    });
                    toast.success("Plan saved.");
                    onChanged();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not save the plan.");
                  }
                }}
              >
                Save plan
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const md = built.map((s) => `## ${s.title}\n\n${s.body}`).join("\n\n");
                  const blob = new Blob([`# ${title}\n\n${md}`], { type: "text/markdown" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${title.replace(/\s+/g, "-").toLowerCase()}.md`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Export
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {built.length ? (
        <div className="panel space-y-4 p-6">
          {built.map((section) => (
            <div key={section.title}>
              <h4 className="text-sm font-semibold">{section.title}</h4>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                {section.body}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {plans.length ? (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Saved plans</h3>
          {plans.map((plan) => (
            <div key={plan.id} className="panel flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-semibold">{plan.title}</p>
                <p className="text-xs text-muted-foreground">
                  {plan.sections.length} sections · {new Date(plan.updatedAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setTitle(plan.title);
                    setBuilt(plan.sections);
                  }}
                >
                  Open
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await deleteBusinessPlan({ data: { idToken: await idToken(), id: plan.id } });
                      onChanged();
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not delete.");
                    }
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function IntelligencePanel({
  workspaceId,
  reports,
  onChanged,
}: {
  workspaceId: string;
  reports: Center["reports"];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const latest = reports[0];

  return (
    <div className="space-y-6">
      <div className="panel flex flex-wrap items-center justify-between gap-3 p-6">
        <div>
          <h3 className="text-sm font-semibold">Business health score</h3>
          <p className="text-xs text-muted-foreground">
            Scored from your own business profile, Knowledge Vault and FAQs. AI analysis — not
            financial advice.
          </p>
        </div>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await runBusinessIntelligence({ data: { idToken: await idToken(), workspaceId } });
              toast.success("Analysis complete.");
              onChanged();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Analysis failed.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <BarChart3 className="mr-1 size-4" />}
          Run analysis
        </Button>
      </div>

      {latest ? (
        <div className="panel space-y-4 p-6">
          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-semibold text-neon">{latest.overall}</span>
            <span className="text-sm text-muted-foreground">
              overall · {new Date(latest.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {latest.areas.map((area) => (
              <div key={area.area} className="rounded-xl border border-border/60 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">{area.area}</p>
                  <span className="text-sm text-neon">{area.score}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-neon/70" style={{ width: `${area.score}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{area.comment}</p>
              </div>
            ))}
          </div>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{latest.body}</p>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              try {
                await deleteBusinessReport({ data: { idToken: await idToken(), id: latest.id } });
                onChanged();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Could not delete.");
              }
            }}
          >
            <Trash2 className="mr-1 size-4" /> Delete report
          </Button>
        </div>
      ) : (
        <div className="panel p-6 text-sm text-muted-foreground">
          No analysis yet. Fill in your business profile and Knowledge Vault first for a useful
          score.
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function AgentsPanel({
  workspaceId,
  agents,
  canOrchestrate,
  reports,
  onChanged,
}: {
  workspaceId: string;
  agents: Center["agents"];
  canOrchestrate: boolean;
  reports: Center["reports"];
  onChanged: () => void;
}) {
  const [agent, setAgent] = useState(agents[0]?.id ?? "marketing");
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {agents.map((a) => {
          const locked = a.id === "executive" && !canOrchestrate;
          return (
            <button
              key={a.id}
              type="button"
              disabled={locked}
              onClick={() => setAgent(a.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                agent === a.id
                  ? "border-neon/50 bg-neon/10"
                  : "border-border/60 hover:border-border"
              } ${locked ? "opacity-50" : ""}`}
            >
              <p className="text-sm font-semibold">{a.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{a.blurb}</p>
              {locked ? (
                <Badge variant="secondary" className="mt-2">
                  Super Premium
                </Badge>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="panel space-y-4 p-6">
        <Textarea
          className="min-h-24"
          placeholder="Give the agent a task — e.g. “Plan a 4-week campaign to bring back lapsed customers”."
          value={task}
          onChange={(e) => setTask(e.target.value)}
        />
        <Button
          disabled={busy || task.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            try {
              await runBusinessAgent({
                data: {
                  idToken: await idToken(),
                  workspaceId,
                  agent: agent as "marketing",
                  task,
                },
              });
              toast.success("Agent finished.");
              setTask("");
              onChanged();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "The agent could not run.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Bot className="mr-1 size-4" />}
          Run agent
        </Button>
      </div>

      {reports.map((report) => (
        <div key={report.id} className="panel space-y-2 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{report.label}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(report.createdAt).toLocaleString()}
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                try {
                  await deleteBusinessReport({ data: { idToken: await idToken(), id: report.id } });
                  onChanged();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not delete.");
                }
              }}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{report.body}</p>
        </div>
      ))}
    </div>
  );
}
