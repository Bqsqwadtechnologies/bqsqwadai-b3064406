/**
 * Share a BQ-Codron workspace: add people by email with a role and an
 * optional monthly limit, give whole teams access (everyone in the team gets
 * the role, and the team's AI can start tasks here), and see who did what.
 * Sharing is free. The server checks every permission again.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  Crown,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getFirebaseAuth } from "@/lib/firebase";
import { codronSharing } from "@/lib/codron.functions";
import {
  CODRON_ASSIGNABLE_ROLES,
  CODRON_ROLE_DESCRIPTION,
  CODRON_ROLE_LABEL,
  CODRON_ROLE_RANK,
  normalizeEmail,
  type CodronAssignableRole,
  type CodronRole,
} from "@/lib/codron-access";

type People = {
  myRole: CodronRole;
  myPermissions: string[];
  via: string;
  owner: { uid: string; name: string; email: string | null };
  people: Array<{
    key: string;
    uid: string | null;
    email: string | null;
    name: string;
    role: CodronAssignableRole;
    status: "active" | "invited";
    spendLimit: number | null;
    spentThisMonth: number;
  }>;
  teams: Array<{
    teamId: string;
    name: string;
    username: string;
    role: CodronAssignableRole;
    memberCount: number;
  }>;
};
type ActivityRow = { id: string; text: string; at: string };
type MyTeam = { id: string; name: string; username: string; memberCount: number };

async function call(payload: Record<string, unknown>) {
  const u = getFirebaseAuth().currentUser;
  if (!u) throw new Error("Please sign in to use BQ-Codron.");
  return (await codronSharing({
    data: { idToken: await u.getIdToken(), ...payload } as never,
  })) as Record<string, unknown>;
}

function initials(name: string) {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function RolePicker({
  value,
  onChange,
  maxRole,
  disabled,
}: {
  value: CodronAssignableRole;
  onChange: (r: CodronAssignableRole) => void;
  maxRole: CodronRole;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v as CodronAssignableRole)}
      disabled={disabled}
    >
      <SelectTrigger className="h-8 w-[112px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CODRON_ASSIGNABLE_ROLES.filter(
          (r) => maxRole === "owner" || CODRON_ROLE_RANK[r] < CODRON_ROLE_RANK[maxRole],
        ).map((r) => (
          <SelectItem key={r} value={r}>
            {CODRON_ROLE_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SharePanel({
  open,
  onOpenChange,
  workspaceId,
  workspaceName,
  onLeft,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string;
  workspaceName: string;
  onLeft?: () => void;
}) {
  const [data, setData] = useState<People | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [myTeams, setMyTeams] = useState<MyTeam[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CodronAssignableRole>("editor");
  const [limit, setLimit] = useState("");
  const [teamId, setTeamId] = useState("");
  const [teamRole, setTeamRole] = useState<CodronAssignableRole>("editor");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, a] = await Promise.all([
        call({ action: "people", workspaceId }),
        call({ action: "activity", workspaceId }),
      ]);
      const people = p as unknown as People;
      setData(people);
      setActivity((a.activity as ActivityRow[]) ?? []);
      if (people.myPermissions.includes("manage_people")) {
        const t = await call({ action: "my_teams" }).catch(() => ({ teams: [] }));
        setMyTeams((t.teams as MyTeam[]) ?? []);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load sharing.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const canManage = data?.myPermissions.includes("manage_people") ?? false;
  const myRole = data?.myRole ?? "viewer";
  const availableTeams = useMemo(
    () => myTeams.filter((t) => !data?.teams.some((x) => x.teamId === t.id)),
    [myTeams, data],
  );

  const run = async (id: string, payload: Record<string, unknown>, ok: string) => {
    setBusy(id);
    try {
      const r = await call({ workspaceId, ...payload });
      toast.success(
        r.invited ? "Invite saved. They'll get access when they sign in with that email." : ok,
      );
      await load();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't work. Please try again.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const invite = async () => {
    const e = normalizeEmail(email);
    if (!e) return toast.error("Enter a valid email address.");
    const n = limit.trim() === "" ? null : Number(limit);
    if (n !== null && (!Number.isFinite(n) || n < 0))
      return toast.error("Enter a monthly limit of 0 or more, or leave it empty.");
    if (
      await run("invite", { action: "add_person", email: e, role, spendLimit: n }, "Access given.")
    ) {
      setEmail("");
      setLimit("");
    }
  };

  const leave = async () => {
    if (
      !window.confirm(`Leave “${workspaceName}”? You'll lose access until someone adds you again.`)
    )
      return;
    setBusy("leave");
    try {
      await call({ action: "leave", workspaceId });
      toast.success("You left the workspace.");
      onOpenChange(false);
      onLeft?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not leave the workspace.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Share “{workspaceName}”
          </DialogTitle>
          <DialogDescription>
            Add people and teams, choose what each can do, and see who changed what.
            {data && (
              <span className="mt-1 block">
                Your role:{" "}
                <Badge variant="secondary" className="align-middle">
                  {CODRON_ROLE_LABEL[myRole]}
                </Badge>
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {loading && !data ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : data ? (
          <Tabs defaultValue="people">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="people">People ({data.people.length + 1})</TabsTrigger>
              <TabsTrigger value="teams">Teams ({data.teams.length})</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>

            <TabsContent value="people" className="space-y-4 pt-3">
              {canManage && (
                <div className="rounded-xl border border-border bg-muted/30 p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                    <UserPlus className="h-4 w-4 text-primary" /> Add someone
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && void invite()}
                      className="h-9"
                      aria-label="Email address"
                    />
                    <RolePicker value={role} onChange={setRole} maxRole={myRole} />
                    <Input
                      inputMode="decimal"
                      placeholder="Monthly limit (optional)"
                      value={limit}
                      onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))}
                      className="h-9 sm:w-44"
                      aria-label="Monthly credit limit"
                    />
                    <Button
                      size="sm"
                      className="h-9"
                      onClick={() => void invite()}
                      disabled={busy === "invite"}
                    >
                      {busy === "invite" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {CODRON_ROLE_DESCRIPTION[role]}
                  </p>
                </div>
              )}

              <ul className="divide-y divide-border rounded-xl border border-border">
                <li className="flex items-center gap-3 p-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                    {initials(data.owner.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{data.owner.name}</div>
                    {data.owner.email && (
                      <div className="truncate text-xs text-muted-foreground">
                        {data.owner.email}
                      </div>
                    )}
                  </div>
                  <Badge className="gap-1">
                    <Crown className="h-3 w-3" /> Owner
                  </Badge>
                </li>
                {data.people.map((p) => {
                  const editable =
                    canManage &&
                    (myRole === "owner" || CODRON_ROLE_RANK[p.role] < CODRON_ROLE_RANK[myRole]);
                  return (
                    <li key={p.key} className="flex flex-wrap items-center gap-3 p-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                        {p.status === "invited" ? <Mail className="h-4 w-4" /> : initials(p.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 truncate text-sm font-medium">
                          {p.name}
                          {p.status === "invited" && (
                            <Badge variant="outline" className="text-[10px]">
                              Invited
                            </Badge>
                          )}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {p.email && p.email !== p.name ? `${p.email} · ` : ""}
                          {canManage
                            ? p.spendLimit === null
                              ? `No monthly limit · ${p.spentThisMonth.toFixed(1)} used this month`
                              : `${p.spentThisMonth.toFixed(1)} of ${p.spendLimit} credits used this month`
                            : CODRON_ROLE_DESCRIPTION[p.role]}
                        </div>
                      </div>
                      {editable ? (
                        <>
                          <RolePicker
                            value={p.role}
                            maxRole={myRole}
                            disabled={busy === p.key}
                            onChange={(r) =>
                              void run(
                                p.key,
                                { action: "update_person", key: p.key, role: r },
                                "Role updated.",
                              )
                            }
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs"
                            disabled={busy === p.key}
                            onClick={() => {
                              const v = window.prompt(
                                `Monthly credit limit for ${p.name} (empty for no limit)`,
                                p.spendLimit === null ? "" : String(p.spendLimit),
                              );
                              if (v === null) return;
                              const n = v.trim() === "" ? null : Number(v);
                              if (n !== null && (!Number.isFinite(n) || n < 0))
                                return toast.error("Enter 0 or more, or leave it empty.");
                              void run(
                                p.key,
                                { action: "update_person", key: p.key, spendLimit: n },
                                "Limit updated.",
                              );
                            }}
                          >
                            Limit
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label={`Remove ${p.name}`}
                            disabled={busy === p.key}
                            onClick={() =>
                              window.confirm(`Remove ${p.name} from this workspace?`) &&
                              void run(p.key, { action: "remove_person", key: p.key }, "Removed.")
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <Badge variant="secondary">{CODRON_ROLE_LABEL[p.role]}</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
              {data.people.length === 0 && (
                <p className="text-center text-xs text-muted-foreground">
                  Only you have access right now.
                </p>
              )}
              {myRole !== "owner" && data.via === "person" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void leave()}
                  disabled={busy === "leave"}
                >
                  <LogOut className="mr-2 h-4 w-4" /> Leave workspace
                </Button>
              )}
            </TabsContent>

            <TabsContent value="teams" className="space-y-4 pt-3">
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs text-muted-foreground">
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-primary" />
                Everyone in a team gets the team's role here (team viewers stay viewers). With
                Editor or Admin, the team's AI can also start tasks in this workspace from the team
                chat.
              </div>
              {canManage && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select value={teamId} onValueChange={setTeamId}>
                    <SelectTrigger className="h-9 flex-1">
                      <SelectValue
                        placeholder={
                          availableTeams.length ? "Choose one of your teams" : "No teams you manage"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTeams.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} · {t.memberCount} members
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <RolePicker value={teamRole} onChange={setTeamRole} maxRole={myRole} />
                  <Button
                    size="sm"
                    className="h-9"
                    disabled={!teamId || busy === "team"}
                    onClick={async () => {
                      if (
                        await run(
                          "team",
                          { action: "add_team", teamId, role: teamRole },
                          "Team added.",
                        )
                      )
                        setTeamId("");
                    }}
                  >
                    {busy === "team" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Share"}
                  </Button>
                </div>
              )}
              <ul className="divide-y divide-border rounded-xl border border-border">
                {data.teams.length === 0 && (
                  <li className="p-6 text-center text-sm text-muted-foreground">
                    No teams have access yet.
                  </li>
                )}
                {data.teams.map((t) => {
                  const editable =
                    canManage &&
                    (myRole === "owner" || CODRON_ROLE_RANK[t.role] < CODRON_ROLE_RANK[myRole]);
                  return (
                    <li key={t.teamId} className="flex items-center gap-3 p-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Users className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{t.name}</div>
                        <div className="text-xs text-muted-foreground">
                          @{t.username} · {t.memberCount} members
                        </div>
                      </div>
                      {editable ? (
                        <>
                          <RolePicker
                            value={t.role}
                            maxRole={myRole}
                            disabled={busy === t.teamId}
                            onChange={(r) =>
                              void run(
                                t.teamId,
                                { action: "update_team", teamId: t.teamId, role: r },
                                "Team role updated.",
                              )
                            }
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label={`Remove ${t.name}`}
                            disabled={busy === t.teamId}
                            onClick={() =>
                              window.confirm(`Remove team ${t.name} from this workspace?`) &&
                              void run(
                                t.teamId,
                                { action: "remove_team", teamId: t.teamId },
                                "Team removed.",
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <Badge variant="secondary">{CODRON_ROLE_LABEL[t.role]}</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            </TabsContent>

            <TabsContent value="activity" className="pt-3">
              <ul className="max-h-[50dvh] space-y-1 overflow-y-auto">
                {activity.length === 0 && (
                  <li className="py-8 text-center text-sm text-muted-foreground">
                    <Activity className="mx-auto mb-2 h-6 w-6" />
                    Nothing here yet. Sharing, publishing and tasks started by others show up here.
                  </li>
                )}
                {activity.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-start justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted/50"
                  >
                    <span>{a.text}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{ago(a.at)}</span>
                  </li>
                ))}
              </ul>
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
