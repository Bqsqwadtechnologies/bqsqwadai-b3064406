/**
 * Teams hub — discover, create, and join shared AI workspaces.
 * Public teams appear in search; private teams are reachable by exact username.
 * On first visit we recommend the White team when it exists.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  teamCreate,
  teamCheckUsername,
  teamJoin,
  teamListMine,
  teamSearch,
} from "@/lib/teams.functions";
import { RECOMMENDED_TEAM_USERNAME, type TeamSummary } from "@/lib/teams";

export const Route = createFileRoute("/teams")({
  component: () => (
    <RequireAuth>
      <TeamsPage />
    </RequireAuth>
  ),
});

async function idToken() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

function TeamsPage() {
  const navigate = useNavigate();
  const [cached] = useState(() => {
    if (typeof window === "undefined") return null;
    const uid = getFirebaseAuth().currentUser?.uid;
    if (!uid) return null;
    try { const raw = window.sessionStorage.getItem("bq.teams." + uid); return raw ? JSON.parse(raw) as { mine: TeamSummary[]; results: TeamSummary[] } : null; }
    catch { return null; }
  });
  const hasCached = useRef(Boolean(cached));
  const [mine, setMine] = useState<TeamSummary[]>(cached?.mine ?? []);
  const [results, setResults] = useState<TeamSummary[]>(cached?.results ?? []);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(!cached);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameCheck, setUsernameCheck] = useState<{ available: boolean; suggestions: string[] } | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [logoUrl, setLogoUrl] = useState("");
  const [themeColor, setThemeColor] = useState<"blue" | "indigo" | "violet" | "cyan">("blue");

  const load = useCallback(async () => {
    if (!hasCached.current) setLoading(true);
    setLoadError(null);
    try {
      const token = await idToken();
      const [myList, discover] = await Promise.all([
        teamListMine({ data: { idToken: token } }),
        teamSearch({ data: { idToken: token, query: "" } }),
      ]);
      setMine(myList);
      setResults(discover);
      hasCached.current = true;
      const uid = getFirebaseAuth().currentUser?.uid;
      if (uid) { try { window.sessionStorage.setItem("bq.teams." + uid, JSON.stringify({ mine: myList, results: discover })); } catch { /* optional cache */ } }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not load teams.";
      setLoadError(message);
      if (!hasCached.current) toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runSearch = async () => {
    setBusy(true);
    try {
      const token = await idToken();
      const list = await teamSearch({ data: { idToken: token, query } });
      setResults(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  };

  const join = async (teamId: string) => {
    setBusy(true);
    try {
      const token = await idToken();
      const res = await teamJoin({ data: { idToken: token, teamId } });
      if (res.pending) {
        toast.success("Join request sent. An admin will review it.");
      } else {
        toast.success("You joined the team.");
        void navigate({ to: "/t/$username", params: { username: res.team.username } });
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not join.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!showCreate || username.length < 3) { setUsernameCheck(null); return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCheckingUsername(true);
      try {
        const token = await idToken();
        const result = await teamCheckUsername({ data: { idToken: token, username } });
        if (!cancelled) { setUsernameCheck(result); if (!usernameEdited && !result.available && result.suggestions[0]) setUsername(result.suggestions[0]); }
      } catch {
        if (!cancelled) setUsernameCheck({ available: false, suggestions: [] });
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [showCreate, username, usernameEdited]);

  const updateTeamName = (value: string) => {
    setName(value);
    if (!usernameEdited) setUsername(value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 26));
  };

  const create = async () => {
    setBusy(true);
    try {
      const token = await idToken();
      const team = await teamCreate({
        data: { idToken: token, name, username, visibility, logoUrl, themeColor },
      });
      toast.success("Team created.");
      setShowCreate(false);
      void navigate({ to: "/t/$username", params: { username: team.username } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create team.");
    } finally {
      setBusy(false);
    }
  };

  const recommended = results.find((t) => t.username === RECOMMENDED_TEAM_USERNAME);

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Shared AI workspaces
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Teams</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Plan together with AI that recognizes every member. Usage is billed to the team credit pool.
          </p>
        </div>
        <Button className="gap-2" onClick={() => { setShowCreate(true); setUsernameEdited(false); setName(""); setUsername(""); setUsernameCheck(null); }}>
          <Plus className="size-4" /> Create team
        </Button>
      </header>

      {recommended && !mine.some((m) => m.username === RECOMMENDED_TEAM_USERNAME) && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Recommended</p>
          <h2 className="mt-1 text-lg font-semibold">{recommended.name}</h2>
          <p className="text-sm text-muted-foreground">
            @{recommended.username} · {recommended.memberCount} members
          </p>
          <p className="mt-2 text-sm">{recommended.description || "The default community team."}</p>
          <Button className="mt-4" disabled={busy} onClick={() => void join(recommended.id)}>
            Join White team
          </Button>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">My teams</h2>
        {loading ? (
          <div className="flex h-24 items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : mine.length === 0 ? (
          <p className="text-sm text-muted-foreground">You have not joined a team yet.</p>
        ) : (
          <ul className="divide-y divide-border/50 rounded-xl border border-border/60">
            {mine.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <Users className="size-4 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <Link
                    to="/t/$username"
                    params={{ username: t.username }}
                    className="font-medium hover:underline"
                  >
                    {t.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    @{t.username} · {t.myRole}
                    {t.myStatus === "pending" ? " · PENDING APPROVAL (Saved)" : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {loadError && <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3 text-sm"><span className="text-muted-foreground">{loadError}</span><Button size="sm" variant="secondary" onClick={() => void load()}>Retry</Button></div>}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Discover</h2>
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search public teams or exact username"
            onKeyDown={(e) => e.key === "Enter" && void runSearch()}
          />
          <Button variant="secondary" disabled={busy} onClick={() => void runSearch()}>
            <Search className="size-4" />
          </Button>
        </div>
        <ul className="divide-y divide-border/50 rounded-xl border border-border/60">
          {results.map((t) => (
            <li key={t.id} className={`flex flex-wrap items-center gap-3 border-l-2 px-4 py-3 ${t.themeColor === "indigo" ? "border-l-indigo-500" : t.themeColor === "violet" ? "border-l-violet-500" : t.themeColor === "cyan" ? "border-l-cyan-500" : "border-l-blue-500"}`}>
              {t.logoUrl?.startsWith("https://") ? <img src={t.logoUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-10 rounded-lg border border-border/60 object-cover" /> : <div className="flex size-10 items-center justify-center rounded-lg border border-border/60 bg-muted font-semibold">{t.name.slice(0, 1).toUpperCase()}</div>}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground">
                  @{t.username} · {t.visibility} · {t.memberCount} members
                </p>
              </div>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void join(t.id)}>
                {t.visibility === "private" ? "Request to join" : "Join now"}
              </Button>
              <Button size="sm" variant="ghost" asChild>
                <Link to="/t/$username" params={{ username: t.username }}>
                  Open
                </Link>
              </Button>
            </li>
          ))}
          {!loading && results.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">No teams found.</li>
          )}
        </ul>
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-background p-6 shadow-xl">
            <h2 className="text-lg font-semibold">Create a team</h2>
            <Input
              value={name}
              onChange={(e) => updateTeamName(e.target.value)}
              placeholder="Team name"
            />
            <Input
              value={username}
              onChange={(e) => { setUsernameEdited(true); setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")); }}
              placeholder="Unique username (link: /t/username)"
            />
            <div className="space-y-2 text-xs">
              {checkingUsername ? <p className="text-muted-foreground">Checking username availability…</p> : username.length >= 3 && usernameCheck?.available ? <p className="text-emerald-600">@{username} is available</p> : username.length >= 3 && usernameCheck ? <><p className="text-destructive">@{username} is unavailable. Choose a suggestion:</p><div className="flex flex-wrap gap-2">{usernameCheck.suggestions.map((suggestion) => <Button key={suggestion} type="button" size="sm" variant="outline" onClick={() => { setUsername(suggestion); setUsernameEdited(true); }}>{suggestion}</Button>)}</div></> : null}
            </div>
            <Input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="Team logo HTTPS URL (optional)" />
            <select value={themeColor} onChange={(e) => setThemeColor(e.target.value as typeof themeColor)} className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm">
              <option value="blue">Blue team theme</option><option value="indigo">Indigo team theme</option><option value="violet">Violet team theme</option><option value="cyan">Cyan team theme</option>
            </select>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as "public" | "private")}
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
            >
              <option value="public">Public — anyone can join</option>
              <option value="private">Private — approval required</option>
            </select>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button disabled={busy || checkingUsername || name.length < 2 || username.length < 3 || !usernameCheck?.available} onClick={() => void create()}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : "Create"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
