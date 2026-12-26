/**
 * Organization AI console.
 *
 * One authorized read (`getOrganizationWorkspace`) loads everything this console
 * shows; every button below calls a server function that re-checks the caller's
 * membership, role permission and plan entitlement. Nothing here is mock data,
 * and no price, credit amount or allowance is written in this file — plan values
 * come from the administrator-configured plan record.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Building2,
  ChartNoAxesColumn,
  FolderKanban,
  Layers,
  Loader2,
  MessagesSquare,
  Plus,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { OrgAssistant } from "@/components/organization/OrgAssistant";
import { useAuth } from "@/lib/auth-context";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  addOrganizationKnowledge,
  createOrganization,
  getOrganizationAnalytics,
  getOrganizationWorkspace,
  inviteMember,
  listOrganizations,
  removeDepartment,
  removeMember,
  removeOrganizationKnowledge,
  removeProject,
  removeTask,
  removeWorkspace,
  saveDepartment,
  saveProject,
  saveTask,
  saveTeam,
  saveWorkspace,
  updateMember,
  updateOrganizationSettings,
} from "@/lib/organization.functions";
import { ORG_ROLES, ORG_ROLE_LABEL, orgRoleHas, type OrgRole } from "@/lib/organization-schema";
import { PlanWorkspaceHero } from "@/components/workspaces/PlanWorkspaceHero";

type Snapshot = Awaited<ReturnType<typeof getOrganizationWorkspace>>;
type Analytics = Awaited<ReturnType<typeof getOrganizationAnalytics>>;

const TABS = [
  { id: "overview", label: "Overview", icon: Building2 },
  { id: "assistant", label: "Assistant", icon: MessagesSquare },
  { id: "people", label: "People & roles", icon: Users },
  { id: "structure", label: "Departments & teams", icon: Layers },
  { id: "workspaces", label: "Workspaces", icon: Boxes },
  { id: "projects", label: "Projects & tasks", icon: FolderKanban },
  { id: "knowledge", label: "Knowledge", icon: Layers },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { id: "settings", label: "Settings", icon: Settings2 },
] as const;

async function idToken(): Promise<string> {
  const current = getFirebaseAuth().currentUser;
  if (!current) throw new Error("Please sign in again.");
  return current.getIdToken();
}

export function OrganizationConsole() {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState<Awaited<ReturnType<typeof listOrganizations>>["organizations"]>([]);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("overview");
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const result = await listOrganizations({ data: { idToken: await idToken() } });
      setOrgs(result.organizations);
      setOrgId((current) => current ?? result.organizations[0]?.id ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load your organizations.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSnapshot = useCallback(async (id: string) => {
    setLoading(true);
    try {
      setSnapshot(await getOrganizationWorkspace({ data: { idToken: await idToken(), orgId: id } }));
    } catch (error) {
      setSnapshot(null);
      toast.error(error instanceof Error ? error.message : "Could not open that organization.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadList();
  }, [user, loadList]);

  useEffect(() => {
    if (!orgId) return;
    void loadSnapshot(orgId);
  }, [orgId, loadSnapshot]);

  const refresh = useCallback(() => {
    if (orgId) void loadSnapshot(orgId);
  }, [orgId, loadSnapshot]);

  const run = useCallback(
    async (action: () => Promise<unknown>, success: string) => {
      setBusy(true);
      try {
        await action();
        toast.success(success);
        refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That action did not complete.");
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const can = useCallback(
    (permission: Parameters<typeof orgRoleHas>[1]) =>
      snapshot ? orgRoleHas(snapshot.me.role as OrgRole, permission) : false,
    [snapshot],
  );

  if (loading && !snapshot && orgs.length === 0) {
    return <div className="panel h-64 animate-pulse p-6" />;
  }

  if (orgs.length === 0) {
    return <CreateOrganization onCreated={() => void loadList()} />;
  }

  return (
    <div className="space-y-5">
      <PlanWorkspaceHero
        workspace="organization"
        planName={snapshot?.plan?.name}
        planFeatures={snapshot?.planFeatures ?? []}
        planStatus={snapshot?.planActive ? "Active" : "Not active"}
      />
      <div className="panel flex flex-wrap items-center gap-3 p-4">
        <span className="text-xs text-muted-foreground">Organization</span>
        <select
          value={orgId ?? ""}
          onChange={(event) => setOrgId(event.target.value)}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm"
          aria-label="Choose organization"
        >
          {orgs.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
        {snapshot ? (
          <>
            <Badge variant="secondary">{ORG_ROLE_LABEL[snapshot.me.role as OrgRole]}</Badge>
            {snapshot.planActive && snapshot.plan ? (
              <Badge>{snapshot.plan.name}</Badge>
            ) : (
              <Badge variant="secondary">No active plan</Badge>
            )}
          </>
        ) : null}
        <div className="ml-auto">
          <CreateOrganization compact onCreated={() => void loadList()} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            size="sm"
            variant={tab === id ? "hero" : "silver"}
            className="gap-2"
            onClick={() => setTab(id)}
          >
            <Icon className="size-4" />
            {label}
          </Button>
        ))}
      </div>

      {!snapshot ? (
        <div className="panel h-64 animate-pulse p-6" />
      ) : (
        <>
          {tab === "overview" ? <Overview snapshot={snapshot} /> : null}

          {tab === "assistant" ? (
            <OrgAssistant
              orgId={snapshot.organization.id}
              workspaceId={snapshot.workspaces[0]?.id ?? null}
              idToken={idToken}
              showCredits={can("org.manage")}
              locked={!snapshot.planActive || !snapshot.planFeatures.includes("assistant")}
              lockReason={
                snapshot.planReason ??
                "The organization's plan does not include the AI assistant yet."
              }
            />
          ) : null}

          {tab === "people" ? (
            <People snapshot={snapshot} busy={busy} canManage={can("members.manage")} run={run} />
          ) : null}

          {tab === "structure" ? (
            <Structure snapshot={snapshot} busy={busy} canManage={can("departments.manage")} run={run} />
          ) : null}

          {tab === "workspaces" ? (
            <Workspaces snapshot={snapshot} busy={busy} canManage={can("workspaces.manage")} run={run} />
          ) : null}

          {tab === "projects" ? (
            <Projects snapshot={snapshot} busy={busy} canManage={can("projects.manage")} run={run} />
          ) : null}

          {tab === "knowledge" ? (
            <Knowledge snapshot={snapshot} busy={busy} canManage={can("knowledge.manage")} run={run} />
          ) : null}

          {tab === "analytics" ? <AnalyticsPanel snapshot={snapshot} showCredits={can("org.manage")} /> : null}

          {tab === "settings" ? (
            <SettingsPanel snapshot={snapshot} busy={busy} canManage={can("org.manage")} run={run} />
          ) : null}
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function CreateOrganization({
  onCreated,
  compact,
}: {
  onCreated: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(!compact);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [about, setAbout] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (name.trim().length < 2) return;
    setBusy(true);
    try {
      await createOrganization({ data: { idToken: await idToken(), name, industry, about } });
      toast.success("Organization created. You are its owner.");
      setName("");
      setIndustry("");
      setAbout("");
      if (compact) setOpen(false);
      onCreated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create that organization.");
    } finally {
      setBusy(false);
    }
  }

  if (compact && !open) {
    return (
      <Button size="sm" variant="silver" className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="size-4" /> New organization
      </Button>
    );
  }

  return (
    <div className="panel space-y-3 p-5">
      <h3 className="font-semibold">Create an organization</h3>
      <p className="text-sm text-muted-foreground">
        Organizations hold departments, teams, workspaces, projects and shared knowledge. You can
        invite people once it exists.
      </p>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Organization name" />
      <Input
        value={industry}
        onChange={(e) => setIndustry(e.target.value)}
        placeholder="Industry (optional)"
      />
      <Textarea
        value={about}
        onChange={(e) => setAbout(e.target.value)}
        placeholder="What does this organization do? (optional)"
        rows={3}
      />
      <div className="flex gap-2">
        <Button onClick={() => void submit()} disabled={busy || name.trim().length < 2} className="gap-2">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Create
        </Button>
        {compact ? (
          <Button variant="silver" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="panel p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
    </div>
  );
}

function Overview({ snapshot }: { snapshot: Snapshot }) {
  const openTasks = snapshot.tasks.filter((t) => t.status !== "done").length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Members" value={snapshot.members.length} />
        <Stat label="Workspaces" value={snapshot.workspaces.length} />
        <Stat label="Active projects" value={snapshot.projects.filter((p) => p.status === "active").length} />
        <Stat label="Open tasks" value={openTasks} />
      </div>

      <div className="panel p-5">
        <h3 className="font-semibold">Plan</h3>
        {snapshot.plan ? (
          <div className="mt-2 space-y-1 text-sm text-muted-foreground">
            <p>
              {snapshot.plan.name} — {snapshot.planActive ? "active" : "not active"} ·{" "}
              {snapshot.plan.billingPeriod}
            </p>
            <p>
              Members allowed: {snapshot.plan.memberLimit || "unlimited"} · Workspaces:{" "}
              {snapshot.plan.workspaceLimit || "unlimited"}
            </p>
            <p>Included capabilities: {snapshot.planFeatures.join(", ") || "none configured"}</p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            {snapshot.planReason ?? "No plan is assigned to this organization yet."}
          </p>
        )}
      </div>

      <div className="panel p-5">
        <h3 className="font-semibold">Recent activity</h3>
        {snapshot.activity.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing has happened here yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {snapshot.activity.slice(0, 15).map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2">
                <span>
                  <span className="text-muted-foreground">{entry.kind}</span> — {entry.detail}
                </span>
                <span className="text-xs text-muted-foreground">
                  {entry.actorEmail ?? "system"} · {new Date(entry.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type Runner = (action: () => Promise<unknown>, success: string) => Promise<void>;

function People({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<OrgRole>("member");

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="panel space-y-3 p-5">
          <h3 className="font-semibold">Invite someone</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" />
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as OrgRole)}
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm"
              aria-label="Role"
            >
              {ORG_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ORG_ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
          <Button
            disabled={busy || !email.includes("@")}
            onClick={() =>
              void run(
                async () =>
                  inviteMember({
                    data: {
                      idToken: await idToken(),
                      orgId: snapshot.organization.id,
                      email,
                      name,
                      role,
                    },
                  }),
                "Invitation recorded. They join on their next sign-in.",
              ).then(() => {
                setEmail("");
                setName("");
              })
            }
          >
            Invite
          </Button>
        </div>
      ) : null}

      <div className="panel p-5">
        <h3 className="font-semibold">Members</h3>
        <ul className="mt-3 divide-y divide-border/50">
          {snapshot.members.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-40 flex-1">
                {member.name || member.email}
                <span className="block text-xs text-muted-foreground">{member.email}</span>
              </span>
              {canManage ? (
                <select
                  value={member.role}
                  onChange={(e) =>
                    void run(
                      async () =>
                        updateMember({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            memberId: member.id,
                            role: e.target.value as OrgRole,
                          },
                        }),
                      "Role updated.",
                    )
                  }
                  className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                  aria-label={`Role for ${member.email}`}
                >
                  {ORG_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ORG_ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              ) : (
                <Badge variant="secondary">{ORG_ROLE_LABEL[member.role as OrgRole]}</Badge>
              )}
              <Badge variant="secondary" className="text-[10px]">
                {member.status}
              </Badge>
              {canManage && member.id !== snapshot.me.id ? (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () =>
                        removeMember({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            memberId: member.id,
                          },
                        }),
                      "Member removed.",
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Structure({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [deptName, setDeptName] = useState("");
  const [teamName, setTeamName] = useState("");
  const [teamDept, setTeamDept] = useState("");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="panel space-y-3 p-5">
        <h3 className="font-semibold">Departments</h3>
        {canManage ? (
          <div className="flex gap-2">
            <Input
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Department name"
            />
            <Button
              disabled={busy || deptName.trim().length < 2}
              onClick={() =>
                void run(
                  async () =>
                    saveDepartment({
                      data: {
                        idToken: await idToken(),
                        orgId: snapshot.organization.id,
                        name: deptName,
                        description: "",
                      },
                    }),
                  "Department saved.",
                ).then(() => setDeptName(""))
              }
            >
              Add
            </Button>
          </div>
        ) : null}
        <ul className="divide-y divide-border/50 text-sm">
          {snapshot.departments.length === 0 ? (
            <li className="py-3 text-muted-foreground">No departments yet.</li>
          ) : null}
          {snapshot.departments.map((dept) => (
            <li key={dept.id} className="flex items-center justify-between py-2">
              <span>{dept.name}</span>
              {canManage ? (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () =>
                        removeDepartment({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            departmentId: dept.id,
                          },
                        }),
                      "Department removed.",
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="panel space-y-3 p-5">
        <h3 className="font-semibold">Teams</h3>
        {canManage ? (
          <div className="space-y-2">
            <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team name" />
            <select
              value={teamDept}
              onChange={(e) => setTeamDept(e.target.value)}
              className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm"
              aria-label="Department for this team"
            >
              <option value="">No department</option>
              {snapshot.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
            <Button
              disabled={busy || teamName.trim().length < 2}
              onClick={() =>
                void run(
                  async () =>
                    saveTeam({
                      data: {
                        idToken: await idToken(),
                        orgId: snapshot.organization.id,
                        name: teamName,
                        description: "",
                        ...(teamDept ? { departmentId: teamDept } : {}),
                      },
                    }),
                  "Team created.",
                ).then(() => setTeamName(""))
              }
            >
              Add team
            </Button>
          </div>
        ) : null}
        <ul className="divide-y divide-border/50 text-sm">
          {snapshot.teams.length === 0 ? <li className="py-3 text-muted-foreground">No teams yet.</li> : null}
          {snapshot.teams.map((team) => (
            <li key={team.id} className="py-2">
              {team.name}
              <span className="block text-xs text-muted-foreground">
                {snapshot.departments.find((d) => d.id === team.departmentId)?.name ?? "No department"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Workspaces({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [instructions, setInstructions] = useState("");

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="panel space-y-3 p-5">
          <h3 className="font-semibold">New workspace</h3>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Workspace name" />
          <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Purpose" />
          <Textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="How should the assistant behave in this workspace? (optional)"
            rows={3}
          />
          <Button
            disabled={busy || name.trim().length < 2}
            onClick={() =>
              void run(
                async () =>
                  saveWorkspace({
                    data: {
                      idToken: await idToken(),
                      orgId: snapshot.organization.id,
                      name,
                      purpose,
                      assistantInstructions: instructions,
                    },
                  }),
                "Workspace created.",
              ).then(() => {
                setName("");
                setPurpose("");
                setInstructions("");
              })
            }
          >
            Create workspace
          </Button>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        {snapshot.workspaces.length === 0 ? (
          <p className="text-sm text-muted-foreground">No workspaces yet.</p>
        ) : null}
        {snapshot.workspaces.map((workspace) => (
          <div key={workspace.id} className="panel p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-semibold">{workspace.name}</h4>
                <p className="text-xs text-muted-foreground">{workspace.purpose}</p>
              </div>
              {canManage ? (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () =>
                        removeWorkspace({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            workspaceId: workspace.id,
                          },
                        }),
                      "Workspace removed.",
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {snapshot.knowledge.filter((k) => k.scope === "workspace" && k.scopeId === workspace.id).length}{" "}
              knowledge entries ·{" "}
              {snapshot.projects.filter((p) => p.workspaceId === workspace.id).length} projects
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Projects({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [projectName, setProjectName] = useState("");
  const [summary, setSummary] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskProject, setTaskProject] = useState("");

  const locked = !snapshot.planActive || !snapshot.planFeatures.includes("projects");

  if (locked) {
    return (
      <div className="panel p-6 text-sm text-muted-foreground">
        {snapshot.planReason ?? "The organization's plan does not include projects and tasks."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="panel space-y-3 p-5">
          <h3 className="font-semibold">New project</h3>
          <Input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            placeholder="Project name"
          />
          <Textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="What is this project about?"
            rows={2}
          />
          <Button
            disabled={busy || projectName.trim().length < 2}
            onClick={() =>
              void run(
                async () =>
                  saveProject({
                    data: {
                      idToken: await idToken(),
                      orgId: snapshot.organization.id,
                      name: projectName,
                      summary,
                    },
                  }),
                "Project created.",
              ).then(() => {
                setProjectName("");
                setSummary("");
              })
            }
          >
            Create project
          </Button>
        </div>
      ) : null}

      {snapshot.projects.map((project) => (
        <div key={project.id} className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-semibold">{project.name}</h4>
              <p className="text-xs text-muted-foreground">{project.summary}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{project.status}</Badge>
              {canManage ? (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () =>
                        removeProject({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            projectId: project.id,
                          },
                        }),
                      "Project removed.",
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
          </div>
          <ul className="mt-3 divide-y divide-border/50 text-sm">
            {snapshot.tasks
              .filter((task) => task.projectId === project.id)
              .map((task) => (
                <li key={task.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex-1">{task.title}</span>
                  <select
                    value={task.status}
                    onChange={(e) =>
                      void run(
                        async () =>
                          saveTask({
                            data: {
                              idToken: await idToken(),
                              orgId: snapshot.organization.id,
                              taskId: task.id,
                              projectId: project.id,
                              title: task.title,
                              status: e.target.value as "todo" | "doing" | "blocked" | "done",
                            },
                          }),
                        "Task updated.",
                      )
                    }
                    className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                    aria-label={`Status for ${task.title}`}
                  >
                    <option value="todo">To do</option>
                    <option value="doing">Doing</option>
                    <option value="blocked">Blocked</option>
                    <option value="done">Done</option>
                  </select>
                  <Button
                    size="sm"
                    variant="silver"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () =>
                          removeTask({
                            data: {
                              idToken: await idToken(),
                              orgId: snapshot.organization.id,
                              taskId: task.id,
                            },
                          }),
                        "Task removed.",
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
          </ul>
          {(snapshot.projectChats ?? []).filter((link) => link.projectId === project.id).length > 0 && (
            <div className="mt-4 space-y-2 border-t border-border/50 pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Attached conversations</p>
              {(snapshot.projectChats ?? []).filter((link) => link.projectId === project.id).map((link) => (
                <div key={link.id || link.chatId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{link.title}</span>
                  <span className="text-xs text-muted-foreground">Chat reference · {link.chatId.slice(0, 12)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {snapshot.projects.length > 0 ? (
        <div className="panel space-y-3 p-5">
          <h3 className="font-semibold">Add a task</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task title"
            />
            <select
              value={taskProject}
              onChange={(e) => setTaskProject(e.target.value)}
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm"
              aria-label="Project for this task"
            >
              <option value="">Choose a project</option>
              {snapshot.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>
          <Button
            disabled={busy || !taskProject || taskTitle.trim().length < 2}
            onClick={() =>
              void run(
                async () =>
                  saveTask({
                    data: {
                      idToken: await idToken(),
                      orgId: snapshot.organization.id,
                      projectId: taskProject,
                      title: taskTitle,
                    },
                  }),
                "Task added.",
              ).then(() => setTaskTitle(""))
            }
          >
            Add task
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Knowledge({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState<"organization" | "department" | "team" | "workspace">("organization");
  const [scopeId, setScopeId] = useState("");

  const scopeOptions = useMemo(() => {
    if (scope === "department") return snapshot.departments.map((d) => ({ id: d.id, name: d.name }));
    if (scope === "team") return snapshot.teams.map((t) => ({ id: t.id, name: t.name }));
    if (scope === "workspace") return snapshot.workspaces.map((w) => ({ id: w.id, name: w.name }));
    return [];
  }, [scope, snapshot]);

  const locked = !snapshot.planActive || !snapshot.planFeatures.includes("knowledge");

  return (
    <div className="space-y-4">
      {locked ? (
        <div className="panel p-6 text-sm text-muted-foreground">
          {snapshot.planReason ?? "The organization's plan does not include the knowledge base."}
        </div>
      ) : canManage ? (
        <div className="panel space-y-3 p-5">
          <h3 className="font-semibold">Add knowledge</h3>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as typeof scope);
                setScopeId("");
              }}
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm"
              aria-label="Who can use this knowledge"
            >
              <option value="organization">Whole organization</option>
              <option value="department">One department</option>
              <option value="team">One team</option>
              <option value="workspace">One workspace</option>
            </select>
            {scope !== "organization" ? (
              <select
                value={scopeId}
                onChange={(e) => setScopeId(e.target.value)}
                className="h-9 rounded-lg border border-border bg-card px-3 text-sm"
                aria-label="Which one"
              >
                <option value="">Choose…</option>
                {scopeOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Paste the policy, notes, FAQ or document text…"
            rows={6}
          />
          <p className="text-xs text-muted-foreground">
            Stored encrypted. Only members whose role and level allow it can ever retrieve it.
          </p>
          <Button
            disabled={busy || title.trim().length < 2 || body.trim().length === 0 || (scope !== "organization" && !scopeId)}
            onClick={() =>
              void run(
                async () =>
                  addOrganizationKnowledge({
                    data: {
                      idToken: await idToken(),
                      orgId: snapshot.organization.id,
                      title,
                      body,
                      scope,
                      ...(scopeId ? { scopeId } : {}),
                    },
                  }),
                "Knowledge added.",
              ).then(() => {
                setTitle("");
                setBody("");
              })
            }
          >
            Add
          </Button>
        </div>
      ) : null}

      <div className="panel p-5">
        <h3 className="font-semibold">Knowledge base</h3>
        <ul className="mt-3 divide-y divide-border/50 text-sm">
          {snapshot.knowledge.length === 0 ? (
            <li className="py-3 text-muted-foreground">Nothing has been added yet.</li>
          ) : null}
          {snapshot.knowledge.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1">
                {entry.title}
                <span className="block text-xs text-muted-foreground">
                  {entry.scope} · v{entry.version} · {entry.characters.toLocaleString()} characters ·{" "}
                  {entry.createdByEmail ?? "unknown"}
                </span>
              </span>
              {canManage ? (
                <Button
                  size="sm"
                  variant="silver"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () =>
                        removeOrganizationKnowledge({
                          data: {
                            idToken: await idToken(),
                            orgId: snapshot.organization.id,
                            knowledgeId: entry.id,
                          },
                        }),
                      "Knowledge removed.",
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AnalyticsPanel({ snapshot, showCredits = false }: { snapshot: Snapshot; showCredits?: boolean }) {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setData(
          await getOrganizationAnalytics({
            data: { idToken: await idToken(), orgId: snapshot.organization.id },
          }),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Analytics are unavailable.");
      }
    })();
  }, [snapshot.organization.id]);

  if (error) return <div className="panel p-6 text-sm text-muted-foreground">{error}</div>;
  if (!data) return <div className="panel h-40 animate-pulse p-6" />;

  if (data.operations === 0) {
    return (
      <div className="panel p-6 text-sm text-muted-foreground">
        No AI usage has been recorded for this organization yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="AI operations" value={data.operations} />
        <Stat label="Credits used" value={data.creditsCharged} />
        <Stat label="Input tokens" value={data.inputTokens.toLocaleString()} />
        <Stat label="Output tokens" value={data.outputTokens.toLocaleString()} />
      </div>
      <div className="panel p-5">
        <h3 className="font-semibold">By capability</h3>
        <ul className="mt-3 divide-y divide-border/50 text-sm">
          {data.byFeature.map((row) => (
            <li key={row.feature} className="flex justify-between py-2">
              <span>{row.feature}</span>
              <span className="text-muted-foreground">
                {row.calls} calls{showCredits ? ` · ${row.credits.toFixed(4)} credits` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SettingsPanel({
  snapshot,
  busy,
  canManage,
  run,
}: {
  snapshot: Snapshot;
  busy: boolean;
  canManage: boolean;
  run: Runner;
}) {
  const [name, setName] = useState(snapshot.organization.name);
  const [industry, setIndustry] = useState(snapshot.organization.industry);
  const [about, setAbout] = useState(snapshot.organization.about);
  const [highlight, setHighlight] = useState(snapshot.organization.smartHighlight);
  const [memory, setMemory] = useState(snapshot.organization.memoryEnabled);

  if (!canManage) {
    return (
      <div className="panel p-6 text-sm text-muted-foreground">
        Your role cannot change organization settings.
      </div>
    );
  }

  return (
    <div className="panel space-y-4 p-5">
      <h3 className="font-semibold">Organization settings</h3>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
      <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Industry" />
      <Textarea value={about} onChange={(e) => setAbout(e.target.value)} placeholder="About" rows={3} />

      <label className="flex items-center justify-between gap-4 text-sm">
        <span>
          Smart Highlight
          <span className="block text-xs text-muted-foreground">
            Highlights important facts taken from your knowledge base and labels the AI’s own
            reasoning separately.
          </span>
        </span>
        <Switch checked={highlight} onCheckedChange={setHighlight} />
      </label>

      <label className="flex items-center justify-between gap-4 text-sm">
        <span>
          Organization memory
          <span className="block text-xs text-muted-foreground">
            Lets the assistant remember organization context between conversations.
          </span>
        </span>
        <Switch checked={memory} onCheckedChange={setMemory} />
      </label>

      <Button
        disabled={busy}
        onClick={() =>
          void run(
            async () =>
              updateOrganizationSettings({
                data: {
                  idToken: await idToken(),
                  orgId: snapshot.organization.id,
                  name,
                  industry,
                  about,
                  smartHighlight: highlight,
                  memoryEnabled: memory,
                },
              }),
            "Settings saved.",
          )
        }
      >
        Save settings
      </Button>
    </div>
  );
}
