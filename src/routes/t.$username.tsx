/**
 * Team workspace at /t/{username}.
 * Members message each other freely (no AI, no credits).
 * AI only runs when the user taps Ask AI or mentions @ai / @bq.
 * AI usage is billed only to the team credit pool.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Loader2, Send, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { BqLoader } from "@/components/BqLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  teamAskAi,
  teamGet,
  teamJoin,
  teamListMembers,
  teamListMessages,
  teamListProjects,
  teamPostMessage,
} from "@/lib/teams.functions";
import type { Team, TeamMember, TeamMessage, TeamProject } from "@/lib/teams";

export const Route = createFileRoute("/t/$username")({
  component: () => (
    <RequireAuth>
      <TeamWorkspace />
    </RequireAuth>
  ),
});

async function idToken() {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in again.");
  return u.getIdToken();
}

function TeamWorkspace() {
  const { username } = Route.useParams();
  const [team, setTeam] = useState<Team | null>(null);
  const [member, setMember] = useState<TeamMember | null>(null);
  const [balance, setBalance] = useState(0);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [projects, setProjects] = useState<TeamProject[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await idToken();
      const res = await teamGet({ data: { idToken: token, username } });
      setTeam(res.team);
      setMember(res.member);
      setBalance(res.balance);

      if (res.member?.status === "active") {
        const [mems, projs] = await Promise.all([
          teamListMembers({ data: { idToken: token, teamId: res.team.id } }),
          teamListProjects({ data: { idToken: token, teamId: res.team.id } }),
        ]);
        setMembers(mems);
        setProjects(projs);
        const first = projs[0]?.id ?? null;
        setProjectId(first);
        if (first) {
          const msgs = await teamListMessages({
            data: { idToken: token, teamId: res.team.id, projectId: first },
          });
          setMessages(msgs);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open team.");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshMessages = async (tid: string, pid: string) => {
    const token = await idToken();
    const msgs = await teamListMessages({
      data: { idToken: token, teamId: tid, projectId: pid },
    });
    setMessages(msgs);
    const res = await teamGet({ data: { idToken: token, teamId: tid } });
    setBalance(res.balance);
  };

  const join = async () => {
    if (!team) return;
    setBusy(true);
    try {
      const token = await idToken();
      const res = await teamJoin({ data: { idToken: token, teamId: team.id } });
      if (res.pending) toast.success("Join request sent.");
      else toast.success("Joined.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not join.");
    } finally {
      setBusy(false);
    }
  };

  /** Member-to-member only. No AI unless text contains @ai / @bq. */
  const send = async () => {
    if (!team || !projectId || !text.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      const result = await teamPostMessage({
        data: { idToken: token, teamId: team.id, projectId, text: text.trim() },
      });
      setText("");
      if (result.kind === "member") {
        setMessages((prev) => [...prev, result.message]);
      } else {
        // @mention triggered AI
        await refreshMessages(team.id, projectId);
        if (result.creditsCharged > 0) {
          toast.message(`${result.creditsCharged.toFixed(4)} team credits used`);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  };

  /** Explicit Ask AI — model runs and may debit team credits. */
  const askAi = async () => {
    if (!team || !projectId || !text.trim()) return;
    setAiBusy(true);
    try {
      const token = await idToken();
      const result = await teamAskAi({
        data: { idToken: token, teamId: team.id, projectId, text: text.trim() },
      });
      setText("");
      await refreshMessages(team.id, projectId);
      if (result.creditsCharged > 0) {
        toast.message(`${result.creditsCharged.toFixed(4)} team credits used`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI could not reply.");
      if (team && projectId) await refreshMessages(team.id, projectId).catch(() => undefined);
    } finally {
      setAiBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center text-muted-foreground">
        <BqLoader size={32} label="Opening team" />
      </div>
    );
  }

  if (!team) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Team not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          No team uses the username @{username}.
        </p>
        <Button className="mt-6" asChild>
          <Link to="/teams">Browse teams</Link>
        </Button>
      </div>
    );
  }

  const isActive = member?.status === "active";

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 md:flex-row">
      <aside className="w-full shrink-0 space-y-4 md:w-64">
        <div className="rounded-2xl border border-border/60 p-4">
          <h1 className="text-lg font-semibold">{team.name}</h1>
          <p className="text-xs text-muted-foreground">@{team.username}</p>
          <p className="mt-2 text-sm">{team.description}</p>
          <p className="mt-3 text-xs text-muted-foreground">
            Team credits:{" "}
            <span className="font-medium text-foreground">{balance.toFixed(2)}</span>
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => {
              void navigator.clipboard.writeText(`${window.location.origin}/t/${team.username}`);
              toast.success("Link copied");
            }}
          >
            Copy link
          </Button>
          {!isActive && (
            <Button className="mt-2 w-full" disabled={busy} onClick={() => void join()}>
              {team.visibility === "private" ? "Request to join" : "Join team"}
            </Button>
          )}
        </div>

        {isActive && (
          <>
            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Users className="size-4" /> Members
              </h2>
              <ul className="max-h-48 space-y-2 overflow-y-auto text-sm">
                {members.map((m) => (
                  <li key={m.uid} className="flex items-center gap-2">
                    {m.photoUrl ? (
                      <img src={m.photoUrl} alt="" className="size-6 rounded-full object-cover" />
                    ) : (
                      <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px]">
                        {m.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{m.displayName}</span>
                    <span className="text-[10px] uppercase text-muted-foreground">{m.role}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 text-sm font-semibold">Projects</h2>
              <ul className="space-y-1 text-sm">
                {projects.map((p) => (
                  <li key={p.id}>
                    <button
                      className={`w-full rounded-lg px-2 py-1.5 text-left hover:bg-muted/50 ${
                        p.id === projectId ? "bg-muted font-medium" : ""
                      }`}
                      onClick={() => {
                        setProjectId(p.id);
                        void refreshMessages(team.id, p.id);
                      }}
                    >
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </aside>

      <main className="flex min-h-[60vh] flex-1 flex-col rounded-2xl border border-border/60">
        {!isActive ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-sm text-muted-foreground">
              {member?.status === "pending"
                ? "Your join request is waiting for approval."
                : "Join this team to chat with members and ask the AI when you need it."}
            </p>
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 && (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Chat with your team. Use <strong>Ask AI</strong> or type @ai when you want the AI to reply.
                  Member messages never use credits.
                </p>
              )}
              {messages.map((m) => (
                <div key={m.id} className="flex gap-2">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                    {m.authorUid === "ai" ? "AI" : m.authorName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      {m.authorName}
                      <span className="ml-2">
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-sm">{m.text}</p>
                    {m.credits !== undefined && m.credits > 0 && (
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {m.credits.toFixed(4)} team credits
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {aiBusy && (
                <div className="flex items-center gap-2 px-1">
                  <BqLoader size={22} label="AI is working…" />
                </div>
              )}
            </div>
            <div className="border-t border-border/60 p-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Message the team… or @ai to ask the AI"
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && void send()}
                  className="min-h-10 min-w-[12rem] flex-1"
                />
                <Button
                  variant="secondary"
                  disabled={busy || aiBusy || !text.trim()}
                  onClick={() => void send()}
                  title="Send to team members only"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                </Button>
                <Button
                  disabled={busy || aiBusy || !text.trim()}
                  onClick={() => void askAi()}
                  title="Ask the AI (uses team credits)"
                  className="gap-1.5"
                >
                  {aiBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  Ask AI
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Send is free for the team. Ask AI (or @ai) uses team credits per token.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
