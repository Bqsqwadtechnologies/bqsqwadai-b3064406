/**
 * Platform admin oversight of teams. Not exposed to end users as "admin".
 */
import { useCallback, useState } from "react";
import { Loader2, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import { teamGet, teamListMembers, teamSearch } from "@/lib/teams.functions";
import type { TeamMember, TeamSummary } from "@/lib/teams";

export function AdminTeams() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<TeamSummary[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const search = useCallback(async () => {
    setBusy(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Sign in again.");
      const idToken = await user.getIdToken();
      const list = await teamSearch({ data: { idToken, query: q } });
      setRows(list);
      setMembers([]);
      setSelected(null);
      setBalance(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }, [q]);

  const openTeam = async (teamId: string) => {
    setBusy(true);
    try {
      const user = getFirebaseAuth().currentUser;
      if (!user) throw new Error("Sign in again.");
      const idToken = await user.getIdToken();
      const [detail, mems] = await Promise.all([
        teamGet({ data: { idToken, teamId } }),
        teamListMembers({ data: { idToken, teamId } }),
      ]);
      setSelected(teamId);
      setBalance(detail.balance);
      setMembers(mems);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open team.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border/60 p-5">
      <div className="flex items-center gap-2">
        <Users className="size-5 text-primary" />
        <h3 className="font-semibold">Teams oversight</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Search any public team by name or username. Exact username also finds private teams.
      </p>
      <div className="flex gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search teams…"
          onKeyDown={(e) => e.key === "Enter" && void search()}
        />
        <Button disabled={busy} onClick={() => void search()} className="gap-1.5">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
          Search
        </Button>
      </div>
      <ul className="divide-y divide-border/50 text-sm">
        {rows.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
            <button
              className="min-w-0 flex-1 text-left hover:underline"
              onClick={() => void openTeam(t.id)}
            >
              <span className="font-medium">{t.name}</span>{" "}
              <span className="text-muted-foreground">@{t.username}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {t.visibility} · {t.memberCount} members
              </span>
            </button>
            <Button size="sm" variant="secondary" asChild>
              <a href={`/t/${t.username}`} target="_blank" rel="noreferrer">
                Open
              </a>
            </Button>
          </li>
        ))}
        {rows.length === 0 && !busy && (
          <li className="py-4 text-center text-muted-foreground">No results yet. Search above.</li>
        )}
      </ul>
      {selected && (
        <div className="rounded-xl border border-border/50 p-3">
          <p className="text-xs text-muted-foreground">
            Team credits: {balance != null ? balance.toFixed(2) : "—"}
          </p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm">
            {members.map((m) => (
              <li key={m.uid}>
                {m.displayName} · {m.role} · {m.status}
                {m.email ? ` · ${m.email}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
