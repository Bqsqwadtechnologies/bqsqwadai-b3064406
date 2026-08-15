import { useCallback, useEffect, useState } from "react";
import { Loader2, Pin, Plus, Trash2 } from "lucide-react";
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

  const grouped = CATEGORIES.map((c) => ({
    category: c,
    items: entries.filter((entry) => entry.category === c),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="panel space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">What BQ Sqwad AI remembers</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {enabled
              ? "Organised by category. Add, review or delete anything — the assistant only uses what is listed here."
              : "Memory is switched off, so nothing new is stored. Anything below stays saved until you delete it."}
          </p>
        </div>
        {entries.length > 0 && (
          <Button variant="ghost" size="sm" onClick={forgetAll} disabled={busy}>
            Forget everything
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="memory-category" className="text-xs">
            Category
          </Label>
          <select
            id="memory-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as (typeof CATEGORIES)[number])}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm capitalize"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c} className="capitalize">
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="memory-key" className="text-xs">
              Label
            </Label>
            <Input
              id="memory-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Favourite food"
              maxLength={120}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="memory-value" className="text-xs">
              Detail
            </Label>
            <Input
              id="memory-value"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Jollof rice"
              maxLength={1000}
            />
          </div>
        </div>
      </div>
      <Button size="sm" onClick={add} disabled={busy || !key.trim() || !value.trim()}>
        {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
        Add memory
      </Button>

      {loading ? (
        <div className="h-16 animate-pulse rounded-xl bg-muted/30" />
      ) : grouped.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nothing remembered yet. Add something above, or tell the assistant in chat.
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
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border/50 bg-card/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {entry.pinned && (
                          <Pin className="mr-1 inline h-3 w-3 shrink-0 text-neon" aria-hidden />
                        )}
                        {entry.key}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{entry.value}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Forget ${entry.key}`}
                      onClick={() => void remove(entry.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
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
