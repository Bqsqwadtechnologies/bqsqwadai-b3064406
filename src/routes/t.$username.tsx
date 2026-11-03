/**
 * Team workspace at /t/{username}.
 * Member messages use the admin-configured personal-balance price; Ask AI is billed separately.
 * Ask AI / @ai only invokes the model.
 * Team admins cannot set prices — only members opt in to personal credits.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, LogOut, Send, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { BqLoader } from "@/components/BqLoader";
import { useElapsed } from "@/hooks/useElapsed";
import { CreditReloadBanner } from "@/components/CreditReloadBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  teamAskAi,
  teamApproveMember,
  teamGet,
  teamJoin,
  teamListMembers,
  teamListMessages,
  teamListProjects,
  teamPostMessage,
  teamSetMemberSpendLimit,
  teamListMemory,
  teamAddMemory,
  teamUpdateMemory,
  teamDeleteMemory,
  teamUpdateBranding,
} from "@/lib/teams.functions";
import {
  teamGetContribute,
  teamLeave,
  teamSetContribute,
} from "@/lib/team-settings.functions";
import type { Team, TeamMember, TeamMemory, TeamMessage, TeamProject } from "@/lib/teams";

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
  const navigate = useNavigate();
  const [team, setTeam] = useState<Team | null>(null);
  const [member, setMember] = useState<TeamMember | null>(null);
  const [balance, setBalance] = useState(0);
  const [memberMessagePrice, setMemberMessagePrice] = useState(0);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memories, setMemories] = useState<TeamMemory[]>([]);
  const [projects, setProjects] = useState<TeamProject[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiBillingSource, setAiBillingSource] = useState<"team" | "personal">("team");
  const [aiStartedAt, setAiStartedAt] = useState<number | null>(null);
  const aiElapsed = useElapsed(aiStartedAt ?? Date.now(), aiBusy ? undefined : (aiStartedAt ?? Date.now()));
  const [contribute, setContribute] = useState(false);
  const [minCredits, setMinCredits] = useState("");
  const [maxPerDay, setMaxPerDay] = useState("");
  const [logoDraft, setLogoDraft] = useState("");
  const [themeDraft, setThemeDraft] = useState<"blue" | "indigo" | "violet" | "cyan">("blue");
  const [brandingBusy, setBrandingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await idToken();
      const res = await teamGet({ data: { idToken: token, username } });
      setTeam(res.team);
      setLogoDraft(res.team.logoUrl || "");
      setThemeDraft(res.team.themeColor || "blue");
      setMember(res.member);
      setBalance(res.balance);
      setMemberMessagePrice(res.memberMessagePriceCredits);

      if (res.member?.status === "active") {
        const [mems, projs, contrib, sharedMemory] = await Promise.all([
          teamListMembers({ data: { idToken: token, teamId: res.team.id } }),
          teamListProjects({ data: { idToken: token, teamId: res.team.id } }),
          teamGetContribute({ data: { idToken: token, teamId: res.team.id } }),
          teamListMemory({ data: { idToken: token, teamId: res.team.id } }),
        ]);
        setMembers(mems);
        setProjects(projs);
        setMemories(sharedMemory);
        setContribute(contrib.contributeCredits);
        setMinCredits(
          contrib.contributeMinCredits != null ? String(contrib.contributeMinCredits) : "",
        );
        setMaxPerDay(
          contrib.contributeMaxPerDay != null ? String(contrib.contributeMaxPerDay) : "",
        );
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

  // Lightweight poll so members see each other's messages without full refresh.
  useEffect(() => {
    if (!team || !projectId || member?.status !== "active") return;
    const id = setInterval(() => {
      void refreshMessages(team.id, projectId);
    }, 8_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id, projectId, member?.status]);

  const refreshMessages = async (tid: string, pid: string) => {
    try {
      const token = await idToken();
      const msgs = await teamListMessages({
        data: { idToken: token, teamId: tid, projectId: pid },
      });
      setMessages(msgs);
      const res = await teamGet({ data: { idToken: token, teamId: tid } });
      setBalance(res.balance);
    } catch {
      /* ignore poll errors */
    }
  };

  const saveBranding = async () => {
    if (!team) return;
    setBrandingBusy(true);
    try {
      const token = await idToken();
      const updated = await teamUpdateBranding({ data: { idToken: token, teamId: team.id, logoUrl: logoDraft, themeColor: themeDraft } });
      setTeam(updated);
      toast.success("Team branding updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update team branding.");
    } finally {
      setBrandingBusy(false);
    }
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

  const leave = async () => {
    if (!team) return;
    if (!window.confirm("Leave this team?")) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamLeave({ data: { idToken: token, teamId: team.id } });
      toast.success("You left the team.");
      void navigate({ to: "/teams" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not leave.");
    } finally {
      setBusy(false);
    }
  };

  const addSharedMemory = async () => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const title = window.prompt("Shared memory title");
    if (!title?.trim()) return;
    const text = window.prompt("Information to remember for this team");
    if (!text?.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamAddMemory({ data: { idToken: token, teamId: team.id, title: title.trim(), text: text.trim() } });
      toast.success("Shared team memory saved.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save team memory.");
    } finally {
      setBusy(false);
    }
  };

  const editSharedMemory = async (memory: TeamMemory) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const title = window.prompt("Edit shared memory title", memory.title);
    if (!title?.trim()) return;
    const text = window.prompt("Edit shared memory content", memory.text);
    if (!text?.trim()) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamUpdateMemory({ data: { idToken: token, teamId: team.id, memoryId: memory.id, title: title.trim(), text: text.trim() } });
      toast.success("Shared team memory updated.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update team memory.");
    } finally {
      setBusy(false);
    }
  };

  const removeSharedMemory = async (memory: TeamMemory) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    if (!window.confirm(`Delete shared memory “${memory.title}”?`)) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamDeleteMemory({ data: { idToken: token, teamId: team.id, memoryId: memory.id } });
      toast.success("Shared team memory deleted.");
      setMemories((rows) => rows.filter((row) => row.id !== memory.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete team memory.");
    } finally {
      setBusy(false);
    }
  };

  const editMemberSpendLimit = async (target: TeamMember) => {
    if (!team || !member || !["owner", "admin"].includes(member.role)) return;
    const current = target.spendLimitCredits == null ? "" : String(target.spendLimitCredits);
    const raw = window.prompt(
      `Monthly team AI spending limit for ${target.displayName} (credits). Leave blank for no limit.`,
      current,
    );
    if (raw === null) return;
    const limitCredits = raw.trim() === "" ? null : Number(raw);
    if (limitCredits !== null && (!Number.isFinite(limitCredits) || limitCredits < 0)) {
      toast.error("Enter a valid non-negative credit limit.");
      return;
    }
    setBusy(true);
    try {
      const token = await idToken();
      await teamSetMemberSpendLimit({
        data: { idToken: token, teamId: team.id, targetUid: target.uid, limitCredits },
      });
      toast.success("Member spending limit updated.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the spending limit.");
    } finally {
      setBusy(false);
    }
  };

  const approvePendingMember = async (target: TeamMember) => {
    if (!team || !member || !["owner", "admin"].includes(member.role) || target.status !== "pending") return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamApproveMember({ data: { idToken: token, teamId: team.id, targetUid: target.uid } });
      toast.success(`${target.displayName} approved.`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not approve member.");
    } finally {
      setBusy(false);
    }
  };

  const saveContribute = async () => {
    if (!team) return;
    setBusy(true);
    try {
      const token = await idToken();
      await teamSetContribute({
        data: {
          idToken: token,
          teamId: team.id,
          contributeCredits: contribute,
          contributeMinCredits: minCredits === "" ? null : Number(minCredits),
          contributeMaxPerDay: maxPerDay === "" ? null : Number(maxPerDay),
        },
      });
      toast.success(contribute ? "Personal credits enabled for this team." : "Personal credits disabled.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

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
        await refreshMessages(team.id, projectId);
        if (result.creditsCharged > 0) {
          toast.message(`${result.creditsCharged.toFixed(4)} credits used`);
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  };

  const askAi = async () => {
    if (!team || !projectId || !text.trim()) return;
    setAiBusy(true);
    setAiStartedAt(Date.now());
    try {
      const token = await idToken();
      const result = await teamAskAi({
        data: { idToken: token, teamId: team.id, projectId, text: text.trim(), billingSource: aiBillingSource },
      });
      setText("");
      await refreshMessages(team.id, projectId);
      if (result.creditsCharged > 0) {
        toast.message(`${result.creditsCharged.toFixed(4)} credits used`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI could not reply.");
      if (team && projectId) await refreshMessages(team.id, projectId).catch(() => undefined);
    } finally {
      setAiBusy(false);
      setAiStartedAt(null);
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
        <p className="mt-2 text-sm text-muted-foreground">No team uses the username @{username}.</p>
        <Button className="mt-6" asChild>
          <Link to="/teams">Browse teams</Link>
        </Button>
      </div>
    );
  }

  const isActive = member?.status === "active";
  const canLeave = isActive && member?.role !== "owner";
  const teamThemeClass = team.themeColor === "indigo" ? "border-indigo-500/30 bg-indigo-500/5" : team.themeColor === "violet" ? "border-violet-500/30 bg-violet-500/5" : team.themeColor === "cyan" ? "border-cyan-500/30 bg-cyan-500/5" : "border-blue-500/30 bg-blue-500/5";

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-3rem)] w-full max-w-none flex-col gap-3 px-2 py-3 md:flex-row md:px-4">
      <aside className="w-full shrink-0 space-y-4 md:w-64">
        <div className={`rounded-2xl border p-4 ${teamThemeClass}`}>
          <div className="mb-3 flex items-center gap-3">
            {team.logoUrl?.startsWith("https://") ? <img src={team.logoUrl} alt="" className="size-12 rounded-xl border border-border/60 object-cover" /> : <div className="flex size-12 items-center justify-center rounded-xl border border-border/60 bg-background text-lg font-bold">{team.name.slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0"><h1 className="truncate text-lg font-semibold">{team.name}</h1><p className="text-xs text-muted-foreground">@{team.username}</p></div>
          </div>
          <p className="mt-2 text-sm">{team.description}</p>
          {(member?.role === "owner" || member?.role === "admin") && (
            <div className="mt-3 space-y-2 rounded-xl border border-border/60 bg-background/60 p-3">
              <p className="text-xs font-semibold">Team branding</p>
              <Input value={logoDraft} onChange={(event) => setLogoDraft(event.target.value)} placeholder="HTTPS logo URL (optional)" aria-label="Team logo HTTPS URL" />
              <select value={themeDraft} onChange={(event) => setThemeDraft(event.target.value as typeof themeDraft)} className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm" aria-label="Team theme">
                <option value="blue">Blue</option><option value="indigo">Indigo</option><option value="violet">Violet</option><option value="cyan">Cyan</option>
              </select>
              <Button size="sm" variant="secondary" className="w-full" disabled={brandingBusy} onClick={() => void saveBranding()}>{brandingBusy ? "Saving…" : "Save team branding"}</Button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Team credits: <span className="font-medium text-foreground">{balance.toFixed(2)}</span>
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
          {!isActive && member?.status !== "pending" && (
            <Button className="mt-2 w-full" disabled={busy} onClick={() => void join()}>
              {team.visibility === "private" ? "Request to join" : "Join team"}
            </Button>
          )}
          {canLeave && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2 w-full text-destructive"
              disabled={busy}
              onClick={() => void leave()}
            >
              <LogOut className="mr-1 size-3.5" /> Leave team
            </Button>
          )}
        </div>

        {isActive && (
          <>
            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-1 text-sm font-semibold">Member messages</h2>
              <p className="text-xs text-muted-foreground">
                Each message you send costs {memberMessagePrice.toLocaleString("en-US", { maximumFractionDigits: 10 })} credits from your personal balance. The AI team chat uses the team credit pool separately.
              </p>
            </div>
            <div className="rounded-2xl border border-border/60 p-4">
              <h2 className="mb-2 text-sm font-semibold">My credit contribution</h2>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Optional. If the team pool is empty, Ask AI may use your personal credits only when
                you allow it. You can turn this off anytime. Credit prices are set by the platform,
                not by team admins.
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={contribute}
                  onChange={(e) => setContribute(e.target.checked)}
                />
                Allow my personal credits for this team
              </label>
              <div className="mt-2 grid gap-2">
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Min balance required (optional)"
                  value={minCredits}
                  onChange={(e) => setMinCredits(e.target.value)}
                />
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Max per day (optional)"
                  value={maxPerDay}
                  onChange={(e) => setMaxPerDay(e.target.value)}
                />
              </div>
              <Button size="sm" className="mt-2 w-full" disabled={busy} onClick={() => void saveContribute()}>
                Save
              </Button>
            </div>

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
                    <span className="text-[10px] uppercase text-muted-foreground">{m.status === "pending" ? "Pending" : m.role}</span>
                    {m.status === "pending" && member && ["owner", "admin"].includes(member.role) && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void approvePendingMember(m)}>Approve</Button>}
                    {member && ["owner", "admin"].includes(member.role) && (
                      <button
                        type="button"
                        className="text-[10px] text-primary hover:underline disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void editMemberSpendLimit(m)}
                        title="Set a monthly team AI spending cap"
                      >
                        {m.spendLimitCredits == null ? "Set cap" : `Cap ${m.spendLimitCredits}`}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Shared team memory</h2>
                {member && ["owner", "admin"].includes(member.role) && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void addSharedMemory()}>
                    Add memory
                  </Button>
                )}
              </div>
              {memories.length === 0 ? (
                <p className="text-xs text-muted-foreground">No shared memory saved yet.</p>
              ) : (
                <ul className="space-y-2">
                  {memories.map((memory) => (
                    <li key={memory.id} className="rounded-lg bg-muted/40 p-2">
                      <p className="text-xs font-medium">{memory.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{memory.text}</p>
                      {member && ["owner", "admin"].includes(member.role) && (
                        <div className="mt-2 flex gap-3">
                          <button type="button" className="text-xs text-primary hover:underline" disabled={busy} onClick={() => void editSharedMemory(memory)}>Edit</button>
                          <button type="button" className="text-xs text-destructive hover:underline" disabled={busy} onClick={() => void removeSharedMemory(memory)}>Delete</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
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

      <main className="flex min-h-[calc(100dvh-5rem)] min-w-0 flex-1 flex-col rounded-2xl border border-border/60">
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
                  Chat with your team. Use <strong>Ask AI</strong> or type @ai when you want a reply.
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
                        {m.credits.toFixed(4)} credits
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {aiBusy && (
                <div className="flex items-center gap-2 px-1">
                  <BqLoader size={22} label="AI is working…" />
                  <span className="text-xs text-muted-foreground">Elapsed {aiElapsed}</span>
                </div>
              )}
            </div>
            <div className="border-t border-border/60 p-3">
              <CreditReloadBanner totalCredits={balance} className="mb-2" />
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <label className="text-xs text-muted-foreground" htmlFor="team-ai-billing">Charge AI to</label>
                <select id="team-ai-billing" value={aiBillingSource} onChange={(e) => setAiBillingSource(e.target.value as "team" | "personal")} className="h-9 rounded-lg border border-border bg-card px-3 text-sm" disabled={aiBusy}>
                  <option value="team">Team credits</option>
                  <option value="personal">My personal credits</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Message the team… or @ai to ask the AI"
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && void send()}
                  className="min-h-10 min-w-[12rem] flex-1"
                  disabled={balance <= 0 && !contribute ? false : false}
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
                  title="Ask the AI"
                  className="gap-1.5"
                >
                  {aiBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                  Ask AI
                </Button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Member messages use the configured message price. Ask AI is charged to the account selected above.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
