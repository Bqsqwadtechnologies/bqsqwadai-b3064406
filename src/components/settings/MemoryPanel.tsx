import { useCallback, useEffect, useState } from "react";
import { Loader2, Pin, Plus, Trash2, Pencil, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import {
  clearMemories,
  deleteMemory,
  listMemories,
  saveMemory,
} from "@/lib/memory.functions";

type Entry = Awaited<ReturnType<typeof listMemories>>["entries"][number];

const CATEGORIES = [
  "personal",
  "family",
  "work",
  "preferences",
  "goals",
  "health",
  "learning",
  "instructions",
  "projects",
  "biography",
  "user_correction",
  "conversation_topic",
  "other",
] as const;

/**
 * Organized Memory manager: one row per remembered fact, grouped by category,
 * each editable and deletable. Nothing is stored unless the account's memory
 * switch is on, and the assistant only reads what is listed here.
 */
export function MemoryPanel({ enabled }: { enabled: boolean }) {
  const { user } = useAuth();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("personal");
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [filter, setFilter] = useState("");
  const [selectedEntries, setSelectedEntries] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const data = await listMemories({ data: { idToken } });
      setEntries(data.entries);
    } catch {
      // A memory read failure must never block the settings page.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!user || !key.trim() || !value.trim()) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      await saveMemory({ data: { idToken, category, key: key.trim(), value: value.trim() } });
      setKey("");
      setValue("");
      toast.success("Saved to memory.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save that memory.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(entry: Entry) {
    if (!user || !key.trim() || !value.trim()) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      await saveMemory({ data: { idToken, id: entry.id, category, key: key.trim(), value: value.trim(), pinned: entry.pinned } });
      setEditingId(null);
      setKey("");
      setValue("");
      toast.success("Memory updated.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update that memory.");
    } finally {
      setBusy(false);
    }
  }

  async function togglePinned(entry: Entry) {
    if (!user) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      await saveMemory({ data: { idToken, id: entry.id, category: entry.category, key: entry.key, value: entry.value, pinned: !entry.pinned } });
      await load();
    } catch {
      toast.error("Could not update the pinned memory.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      await deleteMemory({ data: { idToken, id } });
      setEntries((prev) => prev.filter((entry) => entry.id !== id));
    } catch {
      toast.error("Could not delete that memory.");
    }
  }

  async function forgetAll() {
    if (!user) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      const { removed } = await clearMemories({ data: { idToken } });
      setEntries([]);
      toast.success(removed ? `Forgot ${removed} memories.` : "Nothing was stored.");
    } catch {
      toast.error("Could not clear memory.");
    } finally {
      setBusy(false);
    }
  }

  const filtered = entries.filter(e => {
    if (!filter) return true;
    const search = filter.toLowerCase();
    return e.key.toLowerCase().includes(search) || 
           e.value.toLowerCase().includes(search) || 
           e.category.toLowerCase().includes(search);
  });

  const grouped = CATEGORIES.map((c) => ({
    category: c,
    items: filtered.filter((entry) => entry.category === c),
  })).filter((group) => group.items.length > 0);

  const toggleSelect = (id: string) => {
    const next = new Set(selectedEntries);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedEntries(next);
  };

  async function removeSelected() {
    if (!user || selectedEntries.size === 0) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      await Promise.all([...selectedEntries].map(id => deleteMemory({ data: { idToken, id } })));
      setEntries(prev => prev.filter(e => !selectedEntries.has(e.id)));
      setSelectedEntries(new Set());
      toast.success(`Removed ${selectedEntries.size} items.`);
    } catch {
      toast.error("Could not remove selected items.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel space-y-5 rounded-3xl border border-border/70 bg-card/75 p-5 shadow-[0_18px_55px_-38px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Assistant Memory</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            {enabled
              ? "Organized by category. Review or delete approved facts that BQ Sqwad AI uses to personalize your experience."
              : "Memory is currently disabled. No new facts will be stored until enabled in AI Preferences."}
          </p>

        </div>
        <div className="flex gap-2">
          {selectedEntries.size > 0 && (
            <Button variant="destructive" size="xl" onClick={removeSelected} disabled={busy} className="h-12 px-6">
              Delete Selected ({selectedEntries.size})
            </Button>
          )}
          {entries.length > 0 && (
            <Button variant="ghost" size="xl" onClick={forgetAll} disabled={busy} className="h-12 px-6">
              Forget everything
            </Button>
          )}

        </div>
      </div>

      <div className="flex flex-col gap-3">
        <Input 
          placeholder="Filter memories..." 
          value={filter} 
          onChange={e => setFilter(e.target.value)}
          className="max-w-md h-12 text-lg"
        />

      </div>

      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <div className="space-y-2.5">
          <Label htmlFor="memory-category" className="text-lg font-black uppercase tracking-[0.15em] text-white">
            Category
          </Label>

          <select
            id="memory-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as (typeof CATEGORIES)[number])}
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-lg capitalize"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c} className="capitalize">
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2.5">
            <Label htmlFor="memory-key" className="text-lg font-black uppercase tracking-[0.15em] text-white">
              Label
            </Label>

            <Input
              id="memory-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              className="h-12 text-lg"

            />
          </div>
          <div className="space-y-2.5">
            <Label htmlFor="memory-value" className="text-lg font-black uppercase tracking-[0.15em] text-white">
              Detail
            </Label>

            <Input
              id="memory-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className="h-12 text-lg"

            />
          </div>
        </div>
      </div>
      <Button size="xl" onClick={add} disabled={!enabled || busy || !key.trim() || !value.trim()} className="h-12 px-8">
        {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
        Add memory
      </Button>

      {loading ? (
        <div className="h-16 animate-pulse rounded-xl bg-muted/30" />
      ) : grouped.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing remembered yet. Enable Assistant Memory to add facts or tell the assistant to remember them.
        </p>

      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <div key={group.category} className="space-y-2">
              <Badge variant="secondary" className="capitalize">
                {group.category}
              </Badge>
              <ul className="space-y-1.5">
                {group.items.map((entry) => (
                  <li
                    key={entry.id}
                    className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-border/50 bg-card/40 px-4 py-3 transition-colors ${selectedEntries.has(entry.id) ? 'border-primary/50 bg-primary/5' : ''}`}
                  >
                    <input 
                      type="checkbox" 
                      checked={selectedEntries.has(entry.id)}
                      onChange={() => toggleSelect(entry.id)}
                      className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
                    />

                    <div className="min-w-0">
                      {editingId === entry.id ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input aria-label="Edit memory label" value={key} onChange={(event) => setKey(event.target.value)} />
                          <Input aria-label="Edit memory detail" value={value} onChange={(event) => setValue(event.target.value)} />
                        </div>
                      ) : (
                        <>
                          <p className="truncate text-lg font-bold">
                            {entry.pinned && <Pin className="mr-1 inline h-3 w-3 shrink-0 text-neon" aria-hidden />}
                            {entry.key}
                          </p>
                          <p className="truncate text-base text-muted-foreground">{entry.value}</p>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {editingId === entry.id ? (
                        <>
                          <Button variant="ghost" size="icon" aria-label="Save memory" disabled={!enabled || busy || !key.trim() || !value.trim()} onClick={() => void saveEdit(entry)}><Save className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" aria-label="Cancel editing" disabled={busy} onClick={() => { setEditingId(null); setKey(""); setValue(""); }}><X className="h-4 w-4" /></Button>
                        </>
                      ) : (
                        <>
                          <Button variant="ghost" size="icon" aria-label={entry.pinned ? `Unpin ${entry.key}` : `Pin ${entry.key}`} disabled={!enabled || busy} onClick={() => void togglePinned(entry)}><Pin className={`h-4 w-4 ${entry.pinned ? "text-primary" : ""}`} /></Button>
                          <Button variant="ghost" size="icon" aria-label={`Edit ${entry.key}`} disabled={!enabled || busy} onClick={() => { setEditingId(entry.id); setCategory(entry.category); setKey(entry.key); setValue(entry.value); }}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" aria-label={`Forget ${entry.key}`} disabled={busy} onClick={() => void remove(entry.id)}><Trash2 className="h-4 w-4" /></Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
