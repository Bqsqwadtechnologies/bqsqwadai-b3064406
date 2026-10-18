/**
 * Admin → Legal & privacy management.
 *
 * Edits the backend-stored legal documents: title, description, last-updated
 * stamp, and each section (rename, reorder, add, remove). Changes are saved to
 * an administrator draft, can be previewed, then published — every publish
 * snapshots the live version so it can be reviewed or restored. Every call is
 * verified server-side through the existing admin permission gate.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  History,
  Loader2,
  Plus,
  Save,
  ScrollText,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { getFirebaseAuth } from "@/lib/firebase";
import { LEGAL_LABELS, LEGAL_SLUGS, type LegalSlug } from "@/lib/legal-content";
import { LegalMarkup } from "@/components/legal/LegalMarkup";
import {
  getLegalAdminState,
  publishLegalDraftFn,
  restoreLegalVersionFn,
  saveLegalDraftFn,
  setLegalPublishedFn,
} from "@/lib/legal.functions";
import { cn } from "@/lib/utils";
import { LegalPasteImport } from "@/components/admin/LegalPasteImport";

type State = Awaited<ReturnType<typeof getLegalAdminState>>;
type Section = { id?: string; heading: string; body: string };

export function AdminLegalCenter() {
  const [slug, setSlug] = useState<LegalSlug>("privacy-policy");
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [showVersions, setShowVersions] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [updated, setUpdated] = useState("");
  const [sections, setSections] = useState<Section[]>([]);

  const token = async () => {
    const user = getFirebaseAuth().currentUser;
    if (!user) throw new Error("Sign in as an administrator first.");
    return user.getIdToken();
  };

  const hydrate = useCallback((res: State) => {
    setState(res);
    setTitle(res.draft.title);
    setDescription(res.draft.description);
    setUpdated(res.draft.updated);
    setSections(res.draft.sections.map((s) => ({ id: s.id, heading: s.heading, body: s.body })));
  }, []);

  const load = useCallback(
    async (target: LegalSlug) => {
      setLoading(true);
      try {
        hydrate(await getLegalAdminState({ data: { idToken: await token(), slug: target } }));
      } catch {
        toast.error("Failed to load the legal documents.");
      } finally {
        setLoading(false);
      }
    },
    [hydrate],
  );

  useEffect(() => {
    const unsub = getFirebaseAuth().onAuthStateChanged((user) => {
      if (user) void load(slug);
      else setLoading(false);
    });
    return unsub;
  }, [load, slug]);

  const run = async (label: string, fn: () => Promise<State | unknown>) => {
    setBusy(true);
    try {
      await fn();
      hydrate(await getLegalAdminState({ data: { idToken: await token(), slug } }));
      toast.success(label);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That action failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = () =>
    run("Draft saved.", async () =>
      saveLegalDraftFn({
        data: { idToken: await token(), slug, title, description, updated, sections },
      }),
    );

  const publish = () =>
    run("Published — users now see this version.", async () => {
      await saveLegalDraftFn({
        data: { idToken: await token(), slug, title, description, updated, sections },
      });
      return publishLegalDraftFn({ data: { idToken: await token(), slug } });
    });

  const move = (index: number, delta: number) =>
    setSections((rows) => {
      const next = [...rows];
      const target = index + delta;
      if (target < 0 || target >= next.length) return rows;
      const [row] = next.splice(index, 1);
      next.splice(target, 0, row!);
      return next;
    });

  if (loading) {
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!state) return null;

  return (
    <div className="space-y-6">
      <Card className="panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ScrollText className="size-5 text-primary" />
            Legal & privacy management
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {LEGAL_SLUGS.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === slug ? "hero" : "silver"}
                onClick={() => setSlug(s)}
              >
                {LEGAL_LABELS[s]}
              </Button>
            ))}
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <Stat label="Published version" value={`v${state.live.version}`} />
            <Stat
              label="Visible to users"
              value={state.live.published ? "Yes" : "No — hidden"}
            />
            <Stat label="Archived versions" value={String(state.versions.length)} />
          </div>
          <p className="text-xs text-muted-foreground">
            Public page: <span className="text-foreground">/{slug}</span>. Section bodies support
            blank-line paragraphs, <code>- </code> bullets, <code>1. </code> numbered lists,
            <code> **bold**</code> and <code>[label](https://link)</code>.
          </p>
        </CardContent>
      </Card>

      <Card className="panel">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
            Draft content
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="silver" onClick={() => setPreview((v) => !v)}>
              {preview ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              {preview ? "Edit" : "Preview"}
            </Button>
            <Button size="sm" variant="silver" onClick={() => setShowVersions((v) => !v)}>
              <History className="size-4" />
              Version history
            </Button>
            <Button size="sm" variant="silver" disabled={busy} onClick={() => void saveDraft()}>
              <Save className="size-4" />
              Save draft
            </Button>
            <Button size="sm" variant="hero" disabled={busy} onClick={() => void publish()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              Publish
            </Button>
            <Button
              size="sm"
              variant="silver"
              disabled={busy}
              onClick={() =>
                void run(
                  state.live.published ? "Hidden from the public page." : "Visible again.",
                  async () =>
                    setLegalPublishedFn({
                      data: { idToken: await token(), slug, published: !state.live.published },
                    }),
                )
              }
            >
              {state.live.published ? "Unpublish" : "Publish live"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {preview ? (
            <div className="space-y-8 rounded-xl border border-border/60 p-4">
              <div>
                <h2 className="text-lg font-bold">{title}</h2>
                <p className="text-sm text-muted-foreground">{description}</p>
                <p className="mt-1 text-xs text-muted-foreground">Last updated: {updated}</p>
              </div>
              {sections.map((s, i) => (
                <div key={i}>
                  <h3 className="text-base font-semibold">{s.heading}</h3>
                  <div className="mt-2">
                    <LegalMarkup body={s.body} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs tracking-wider uppercase">Document title</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs tracking-wider uppercase">Last updated</Label>
                  <Input
                    value={updated}
                    onChange={(e) => setUpdated(e.target.value)}
                    placeholder="22 September 2026"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs tracking-wider uppercase">Summary / description</Label>
                <Textarea
                  className="min-h-20"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <LegalPasteImport
                onImport={(rows, mode) => {
                  setSections((cur) => (mode === "replace" ? rows : [...cur, ...rows]));
                  toast.success(`Arranged into ${rows.length} sections — review, then Save draft or Publish.`);
                }}
              />

              <div className="space-y-3">
                {sections.map((s, i) => (
                  <div
                    key={i}
                    className={cn("space-y-2 rounded-lg border border-border/60 p-3")}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{i + 1}</span>
                      <Input
                        value={s.heading}
                        placeholder="Section heading"
                        onChange={(e) =>
                          setSections((rows) =>
                            rows.map((row, ri) =>
                              ri === i ? { ...row, heading: e.target.value } : row,
                            ),
                          )
                        }
                      />
                      <Button size="icon" variant="ghost" onClick={() => move(i, -1)}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" onClick={() => move(i, 1)}>
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setSections((rows) => rows.filter((_, ri) => ri !== i))}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    <Textarea
                      className="min-h-32"
                      value={s.body}
                      onChange={(e) =>
                        setSections((rows) =>
                          rows.map((row, ri) => (ri === i ? { ...row, body: e.target.value } : row)),
                        )
                      }
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Deep link: /{slug}#{s.id ?? "generated-on-save"}
                    </p>
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="silver"
                  onClick={() => setSections((rows) => [...rows, { heading: "New section", body: "" }])}
                >
                  <Plus className="size-4" />
                  Add section
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {showVersions && (
        <Card className="panel">
          <CardHeader>
            <CardTitle className="text-sm font-bold tracking-widest text-muted-foreground uppercase">
              Version history — {LEGAL_LABELS[slug]}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {state.versions.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No archived versions yet. A snapshot is stored each time you publish.
              </p>
            )}
            {state.versions.map((v) => (
              <div
                key={v.version}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3 text-sm"
              >
                <div>
                  <p className="font-semibold">
                    v{v.version} · {v.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {v.sectionCount} sections · stamped {v.updated || "—"} · archived{" "}
                    {v.archivedAt ? new Date(v.archivedAt).toLocaleString() : "—"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run("Version loaded into the draft — review, then publish.", async () =>
                      restoreLegalVersionFn({
                        data: { idToken: await token(), slug, version: v.version },
                      }),
                    )
                  }
                >
                  Restore into draft
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="text-[10px] tracking-wider text-muted-foreground uppercase">{label}</p>
      <p className="text-base font-bold">{value}</p>
    </div>
  );
}
