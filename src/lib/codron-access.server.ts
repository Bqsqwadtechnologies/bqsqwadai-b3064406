/**
 * BQ-Codron workspace sharing on the server: who can open a workspace, with
 * which role, people and team management, monthly limits and the activity
 * feed. Every workspace call resolves the caller's role here first and then
 * works as the workspace owner (owner's files, secrets and credits).
 *
 * Collections (server-only):
 *   codronWorkspaceMembers/{wsId}_{uid | emailKey}  people added to a workspace
 *   codronWorkspaceTeams/{wsId}_{teamId}             teams given access
 *   codronActivity/{id}                              activity feed
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminQuery,
  adminSetDoc,
  adminUpdateAtomic,
} from "@/lib/firebase-admin.server";
import {
  CODRON_MAX_PEOPLE_PER_WORKSPACE,
  CODRON_MAX_TEAMS_PER_WORKSPACE,
  CODRON_ROLE_LABEL,
  CODRON_ROLE_RANK,
  activityText,
  emailKey,
  higherRole,
  isAssignableRole,
  monthKey,
  normalizeEmail,
  normalizeSpendLimit,
  roleCan,
  roleFromTeam,
  rolePermissions,
  type CodronActivityKind,
  type CodronAssignableRole,
  type CodronPermission,
  type CodronRole,
} from "@/lib/codron-access";

export type CodronActor = {
  uid: string;
  email?: string | null;
  emailVerified?: boolean;
  name?: string | null;
};

export type CodronAccess = {
  workspaceId: string;
  ownerUid: string;
  workspaceName: string;
  role: CodronRole;
  via: "owner" | "person" | "team";
};

const WS_ID = /^[A-Za-z0-9_-]{6,64}$/;
const nowIso = () => new Date().toISOString();
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const memberPath = (wsId: string, key: string) => `codronWorkspaceMembers/${wsId}_${key}`;
const teamPath = (wsId: string, teamId: string) => `codronWorkspaceTeams/${wsId}_${teamId}`;

export class CodronAccessError extends Error {}

function eq(field: string, value: string) {
  return {
    fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } },
  };
}

export function actorName(actor: CodronActor) {
  return (actor.name || actor.email || "Someone").slice(0, 80);
}

async function readWorkspace(wsId: string) {
  if (!WS_ID.test(wsId)) throw new CodronAccessError("Workspace not found.");
  const row = await adminGetDoc(`codronWorkspaces/${wsId}`);
  if (!row) throw new CodronAccessError("Workspace not found.");
  return { ownerUid: str(row.uid), name: str(row.name, "Workspace") };
}

/** Turn an email invite into a membership once the invited person signs in. */
async function claimInvite(wsId: string, actor: CodronActor) {
  if (!actor.email || actor.emailVerified === false) return null;
  const email = normalizeEmail(actor.email);
  if (!email) return null;
  const inv = await adminGetDoc(memberPath(wsId, emailKey(email)));
  if (!inv || str(inv.status) !== "invited") return null;
  const role = isAssignableRole(inv.role) ? inv.role : "viewer";
  await adminSetDoc(
    memberPath(wsId, actor.uid),
    {
      ...(inv as Record<string, never>),
      key: actor.uid,
      uid: actor.uid,
      name: actorName(actor),
      status: "active",
      joinedAt: nowIso(),
    } as never,
    false,
  );
  await adminDeleteDoc(memberPath(wsId, emailKey(email))).catch(() => undefined);
  await logActivity(wsId, actor, "member_added", `${actorName(actor)} (accepted invite)`).catch(
    () => undefined,
  );
  return role as CodronAssignableRole;
}

/** The caller's role on a workspace, or null when they have no access. */
export async function resolveRole(actor: CodronActor, wsId: string): Promise<CodronAccess | null> {
  const ws = await readWorkspace(wsId);
  const base = { workspaceId: wsId, ownerUid: ws.ownerUid, workspaceName: ws.name };
  if (ws.ownerUid && ws.ownerUid === actor.uid) return { ...base, role: "owner", via: "owner" };
  let role: CodronRole | null = null;
  let via: CodronAccess["via"] = "person";
  const direct = await adminGetDoc(memberPath(wsId, actor.uid));
  if (direct && str(direct.status) === "active" && isAssignableRole(direct.role))
    role = direct.role;
  if (!role) role = await claimInvite(wsId, actor);
  const teams = await adminQuery({
    from: [{ collectionId: "codronWorkspaceTeams" }],
    where: eq("workspaceId", wsId),
    limit: CODRON_MAX_TEAMS_PER_WORKSPACE + 5,
  } as never);
  if (teams.length) {
    const { getMember } = await import("@/lib/teams.server");
    for (const t of teams) {
      const assigned = isAssignableRole(t.role) ? t.role : "viewer";
      const m = await getMember(str(t.teamId), actor.uid).catch(() => null);
      if (!m || m.status !== "active") continue;
      const fromTeam = roleFromTeam(m.role, assigned);
      if (!role || CODRON_ROLE_RANK[fromTeam] > CODRON_ROLE_RANK[role]) via = "team";
      role = higherRole(role, fromTeam);
    }
  }
  return role ? { ...base, role, via } : null;
}

/** Throws a plain-language error unless the caller may do this. */
export async function requireWorkspaceAccess(
  actor: CodronActor,
  wsId: string,
  permission: CodronPermission,
): Promise<CodronAccess> {
  const access = await resolveRole(actor, wsId);
  if (!access) throw new CodronAccessError("Workspace not found.");
  if (!roleCan(access.role, permission)) {
    throw new CodronAccessError(
      `Your role on this workspace (${CODRON_ROLE_LABEL[access.role]}) doesn't allow that. Ask the owner for more access.`,
    );
  }
  return access;
}

/** Workspaces other people shared with the caller, directly or through a team. */
export async function listSharedWorkspaceIds(actor: CodronActor) {
  const out = new Map<string, { role: CodronRole; via: "person" | "team"; teamName?: string }>();
  const direct = await adminQuery({
    from: [{ collectionId: "codronWorkspaceMembers" }],
    where: eq("uid", actor.uid),
    limit: 200,
  } as never);
  for (const r of direct)
    if (str(r.status) === "active" && isAssignableRole(r.role))
      out.set(str(r.workspaceId), { role: r.role, via: "person" });
  const email = actor.email && actor.emailVerified !== false ? normalizeEmail(actor.email) : null;
  if (email) {
    const invites = await adminQuery({
      from: [{ collectionId: "codronWorkspaceMembers" }],
      where: eq("email", email),
      limit: 100,
    } as never);
    for (const r of invites) {
      if (str(r.status) !== "invited") continue;
      const role = await claimInvite(str(r.workspaceId), actor).catch(() => null);
      if (role) out.set(str(r.workspaceId), { role, via: "person" });
    }
  }
  const { listMyTeams } = await import("@/lib/teams.server");
  const teams = await listMyTeams({
    uid: actor.uid,
    email: actor.email ?? null,
    emailVerified: actor.emailVerified ?? false,
    name: actor.name ?? null,
    picture: null,
    isAdmin: false,
    isSuperAdmin: false,
  }).catch(() => []);
  for (const t of teams) {
    if (t.myStatus !== "active") continue;
    const rows = await adminQuery({
      from: [{ collectionId: "codronWorkspaceTeams" }],
      where: eq("teamId", t.id),
      limit: 100,
    } as never).catch(() => []);
    for (const r of rows) {
      const assigned = isAssignableRole(r.role) ? r.role : "viewer";
      const role = roleFromTeam(t.myRole ?? "member", assigned);
      const prev = out.get(str(r.workspaceId));
      if (!prev || CODRON_ROLE_RANK[role] > CODRON_ROLE_RANK[prev.role])
        out.set(str(r.workspaceId), { role, via: "team", teamName: t.name });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ people */

export type CodronPerson = {
  key: string;
  uid: string | null;
  email: string | null;
  name: string;
  role: CodronAssignableRole;
  status: "active" | "invited";
  spendLimit: number | null;
  spentThisMonth: number;
  addedAt: string;
};

export type CodronTeamAccess = {
  teamId: string;
  name: string;
  username: string;
  role: CodronAssignableRole;
  memberCount: number;
  addedAt: string;
};

function toPerson(r: Record<string, unknown>): CodronPerson {
  const ym = monthKey();
  return {
    key: str(r.key),
    uid: str(r.uid) || null,
    email: str(r.email) || null,
    name: str(r.name) || str(r.email) || "Member",
    role: isAssignableRole(r.role) ? r.role : "viewer",
    status: str(r.status) === "active" ? "active" : "invited",
    spendLimit: normalizeSpendLimit(r.spendLimit),
    spentThisMonth: str(r.usageMonth) === ym ? num(r.usageCredits) : 0,
    addedAt: str(r.addedAt),
  };
}

async function profileName(uid: string) {
  const u = await adminGetDoc(`users/${uid}`).catch(() => null);
  return {
    name: str(u?.displayName) || str(u?.name) || str(u?.email) || "Owner",
    email: str(u?.email) || null,
  };
}

export async function listPeople(actor: CodronActor, wsId: string) {
  const access = await requireWorkspaceAccess(actor, wsId, "view");
  const [rows, teamRows, owner] = await Promise.all([
    adminQuery({
      from: [{ collectionId: "codronWorkspaceMembers" }],
      where: eq("workspaceId", wsId),
      limit: CODRON_MAX_PEOPLE_PER_WORKSPACE + 10,
    } as never),
    adminQuery({
      from: [{ collectionId: "codronWorkspaceTeams" }],
      where: eq("workspaceId", wsId),
      limit: CODRON_MAX_TEAMS_PER_WORKSPACE + 5,
    } as never),
    profileName(access.ownerUid),
  ]);
  const canManage = roleCan(access.role, "manage_people");
  const { getTeam } = await import("@/lib/teams.server");
  const teams: CodronTeamAccess[] = [];
  for (const t of teamRows) {
    const team = await getTeam(str(t.teamId)).catch(() => null);
    if (!team) continue;
    teams.push({
      teamId: team.id,
      name: team.name,
      username: team.username,
      role: isAssignableRole(t.role) ? t.role : "viewer",
      memberCount: team.memberCount,
      addedAt: str(t.addedAt),
    });
  }
  const people = rows
    .map(toPerson)
    .sort(
      (a, b) => CODRON_ROLE_RANK[b.role] - CODRON_ROLE_RANK[a.role] || a.name.localeCompare(b.name),
    )
    // Only managers see emails and spending of other people.
    .map((p) =>
      canManage || p.uid === actor.uid
        ? p
        : { ...p, email: null, spendLimit: null, spentThisMonth: 0 },
    );
  return {
    myRole: access.role,
    myPermissions: rolePermissions(access.role),
    via: access.via,
    owner: { uid: access.ownerUid, name: owner.name, email: canManage ? owner.email : null },
    people,
    teams,
  };
}

async function findUserByEmail(email: string): Promise<{ uid: string; name: string } | null> {
  const rows = await adminQuery({
    from: [{ collectionId: "users" }],
    where: eq("email", email),
    limit: 1,
  } as never).catch(() => []);
  const r = rows[0];
  if (!r) return null;
  return { uid: str(r.id), name: str(r.displayName) || str(r.name) || email };
}

async function countPeople(wsId: string) {
  const rows = await adminQuery({
    from: [{ collectionId: "codronWorkspaceMembers" }],
    where: eq("workspaceId", wsId),
    limit: CODRON_MAX_PEOPLE_PER_WORKSPACE + 1,
  } as never);
  return rows.length;
}

/** Managers can only hand out roles below their own (owners can give admin). */
function assertCanGrant(
  myRole: CodronRole,
  target: CodronAssignableRole,
  current?: CodronAssignableRole,
) {
  if (myRole === "owner") return;
  if (
    CODRON_ROLE_RANK[target] >= CODRON_ROLE_RANK[myRole] ||
    (current && CODRON_ROLE_RANK[current] >= CODRON_ROLE_RANK[myRole])
  )
    throw new CodronAccessError("Only the owner can add, change or remove admins.");
}

export async function addPerson(
  actor: CodronActor,
  wsId: string,
  input: { email: string; role: string; spendLimit?: unknown },
) {
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  const email = normalizeEmail(input.email);
  if (!email) throw new CodronAccessError("Enter a valid email address.");
  const role = isAssignableRole(input.role) ? input.role : "editor";
  assertCanGrant(access.role, role);
  if (actor.email && normalizeEmail(actor.email) === email && access.role === "owner")
    throw new CodronAccessError("You already own this workspace.");
  if ((await countPeople(wsId)) >= CODRON_MAX_PEOPLE_PER_WORKSPACE)
    throw new CodronAccessError(
      `A workspace can have up to ${CODRON_MAX_PEOPLE_PER_WORKSPACE} people.`,
    );
  const user = await findUserByEmail(email);
  if (user?.uid === access.ownerUid)
    throw new CodronAccessError("That person owns this workspace.");
  const key = user ? user.uid : emailKey(email);
  const existing = await adminGetDoc(memberPath(wsId, key));
  if (existing)
    throw new CodronAccessError("That person already has access. Change their role instead.");
  await adminSetDoc(
    memberPath(wsId, key),
    {
      key,
      workspaceId: wsId,
      ownerUid: access.ownerUid,
      uid: user?.uid ?? "",
      email,
      name: user?.name ?? email,
      role,
      status: user ? "active" : "invited",
      spendLimit: normalizeSpendLimit(input.spendLimit),
      addedBy: actor.uid,
      addedAt: nowIso(),
    } as never,
    false,
  );
  await logActivity(
    wsId,
    actor,
    "member_added",
    `${user?.name ?? email} as ${CODRON_ROLE_LABEL[role]}`,
    { skipNotifyUids: user ? [user.uid] : [] },
  );
  if (user) {
    const { notifyPerson } = await import("@/lib/codron-notify.server");
    void notifyPerson({
      workspaceId: wsId,
      uid: user.uid,
      topic: "sharing",
      title: "Workspace shared with you",
      body: `${actorName(actor)} gave you ${CODRON_ROLE_LABEL[role]} access to “${access.workspaceName}” in BQ-Codron.`,
    }).catch(() => undefined);
  }
  return { invited: !user };
}

export async function updatePerson(
  actor: CodronActor,
  wsId: string,
  key: string,
  patch: { role?: string; spendLimit?: unknown },
) {
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(key)) throw new CodronAccessError("Person not found.");
  const row = await adminGetDoc(memberPath(wsId, key));
  if (!row) throw new CodronAccessError("Person not found.");
  const current = isAssignableRole(row.role) ? row.role : "viewer";
  const next: Record<string, unknown> = { updatedAt: nowIso() };
  if (patch.role !== undefined) {
    if (!isAssignableRole(patch.role))
      throw new CodronAccessError("Choose Admin, Editor or Viewer.");
    assertCanGrant(access.role, patch.role, current);
    next.role = patch.role;
  }
  if (patch.spendLimit !== undefined) {
    assertCanGrant(access.role, current, current);
    next.spendLimit = normalizeSpendLimit(patch.spendLimit);
  }
  await adminSetDoc(memberPath(wsId, key), next as never);
  if (next.role && next.role !== current) {
    const personUid = str(row.uid);
    await logActivity(
      wsId,
      actor,
      "member_role",
      `${str(row.name)} is now ${CODRON_ROLE_LABEL[next.role as CodronRole]}`,
      { skipNotifyUids: personUid ? [personUid] : [] },
    );
    if (personUid && str(row.status) === "active") {
      const { notifyPerson } = await import("@/lib/codron-notify.server");
      void notifyPerson({
        workspaceId: wsId,
        uid: personUid,
        topic: "sharing",
        title: "Your access changed",
        body: `${actorName(actor)} made you ${CODRON_ROLE_LABEL[next.role as CodronRole]} on “${access.workspaceName}”.`,
      }).catch(() => undefined);
    }
  }
  return { ok: true };
}

export async function removePerson(actor: CodronActor, wsId: string, key: string) {
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(key)) throw new CodronAccessError("Person not found.");
  const row = await adminGetDoc(memberPath(wsId, key));
  if (!row) throw new CodronAccessError("Person not found.");
  if (str(row.uid) === actor.uid) {
    await adminDeleteDoc(memberPath(wsId, key));
    await logActivity(wsId, actor, "member_left");
    return { ok: true };
  }
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  const current = isAssignableRole(row.role) ? row.role : "viewer";
  assertCanGrant(access.role, current, current);
  await adminDeleteDoc(memberPath(wsId, key));
  await logActivity(wsId, actor, "member_removed", str(row.name) || str(row.email));
  const removedUid = str(row.uid);
  if (removedUid && str(row.status) === "active") {
    // They can no longer open the workspace, so this goes straight to their inbox
    // (not the workspace tab) and ignores the workspace's mute settings.
    const { notifyTaskComplete } = await import("@/lib/notifications.server");
    void notifyTaskComplete({
      uid: removedUid,
      kind: "codron",
      title: "Workspace access removed",
      body: `You no longer have access to “${access.workspaceName}” in BQ-Codron.`,
      link: "/codron",
    }).catch(() => undefined);
  }
  return { ok: true };
}

/* ------------------------------------------------------------------- teams */

export async function addTeam(actor: CodronActor, wsId: string, teamId: string, rawRole: string) {
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(teamId)) throw new CodronAccessError("Team not found.");
  const role = isAssignableRole(rawRole) ? rawRole : "editor";
  assertCanGrant(access.role, role);
  const { getTeam, getMember } = await import("@/lib/teams.server");
  const team = await getTeam(teamId);
  if (!team) throw new CodronAccessError("Team not found.");
  const me = await getMember(teamId, actor.uid);
  if (!me || me.status !== "active" || !["owner", "admin", "moderator"].includes(me.role))
    throw new CodronAccessError(
      "You need to be an owner, admin or moderator of that team to share with it.",
    );
  const existing = await adminQuery({
    from: [{ collectionId: "codronWorkspaceTeams" }],
    where: eq("workspaceId", wsId),
    limit: CODRON_MAX_TEAMS_PER_WORKSPACE + 1,
  } as never);
  if (existing.some((r) => str(r.teamId) === teamId))
    throw new CodronAccessError("That team already has access. Change its role instead.");
  if (existing.length >= CODRON_MAX_TEAMS_PER_WORKSPACE)
    throw new CodronAccessError(
      `A workspace can be shared with up to ${CODRON_MAX_TEAMS_PER_WORKSPACE} teams.`,
    );
  await adminSetDoc(
    teamPath(wsId, teamId),
    {
      workspaceId: wsId,
      teamId,
      ownerUid: access.ownerUid,
      workspaceName: access.workspaceName,
      role,
      addedBy: actor.uid,
      addedAt: nowIso(),
    } as never,
    false,
  );
  await logActivity(wsId, actor, "team_added", `${team.name} (${CODRON_ROLE_LABEL[role]})`);
  return { ok: true };
}

export async function updateTeam(
  actor: CodronActor,
  wsId: string,
  teamId: string,
  rawRole: string,
) {
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  if (!isAssignableRole(rawRole)) throw new CodronAccessError("Choose Admin, Editor or Viewer.");
  const row = await adminGetDoc(teamPath(wsId, teamId));
  if (!row) throw new CodronAccessError("Team not found.");
  const current = isAssignableRole(row.role) ? row.role : "viewer";
  assertCanGrant(access.role, rawRole, current);
  await adminSetDoc(teamPath(wsId, teamId), { role: rawRole, updatedAt: nowIso() } as never);
  await logActivity(wsId, actor, "team_role", `team is now ${CODRON_ROLE_LABEL[rawRole]}`);
  return { ok: true };
}

export async function removeTeam(actor: CodronActor, wsId: string, teamId: string) {
  const access = await requireWorkspaceAccess(actor, wsId, "manage_people");
  const row = await adminGetDoc(teamPath(wsId, teamId));
  if (!row) throw new CodronAccessError("Team not found.");
  const current = isAssignableRole(row.role) ? row.role : "viewer";
  assertCanGrant(access.role, current, current);
  await adminDeleteDoc(teamPath(wsId, teamId));
  await logActivity(wsId, actor, "team_removed");
  return { ok: true };
}

/** Workspaces assigned to a team (for the team's AI and the team page). */
export async function listTeamWorkspaces(teamId: string) {
  const rows = await adminQuery({
    from: [{ collectionId: "codronWorkspaceTeams" }],
    where: eq("teamId", teamId),
    limit: 50,
  } as never);
  const out: Array<{
    workspaceId: string;
    name: string;
    role: CodronAssignableRole;
    ownerUid: string;
  }> = [];
  for (const r of rows) {
    const ws = await adminGetDoc(`codronWorkspaces/${str(r.workspaceId)}`).catch(() => null);
    if (!ws) continue;
    out.push({
      workspaceId: str(r.workspaceId),
      name: str(ws.name, "Workspace"),
      role: isAssignableRole(r.role) ? r.role : "viewer",
      ownerUid: str(ws.uid),
    });
  }
  return out;
}

/** Delete every sharing record when the owner deletes the workspace. */
export async function removeAllAccess(wsId: string) {
  for (const coll of ["codronWorkspaceMembers", "codronWorkspaceTeams"]) {
    const rows = await adminQuery({
      from: [{ collectionId: coll }],
      where: eq("workspaceId", wsId),
      limit: 100,
    } as never).catch(() => []);
    for (const r of rows) await adminDeleteDoc(`${coll}/${str(r.id)}`).catch(() => undefined);
  }
}

/* ---------------------------------------------------------- monthly limits */

/** Refuse to start work when the person's monthly limit is already used. */
export async function assertWithinLimit(wsId: string, actorUid: string, ownerUid: string) {
  if (actorUid === ownerUid) return;
  const row = await adminGetDoc(memberPath(wsId, actorUid));
  if (!row) return;
  const p = toPerson(row);
  if (p.spendLimit !== null && p.spentThisMonth >= p.spendLimit)
    throw new CodronAccessError(
      "You've reached your monthly limit for this workspace. Ask the owner to raise it.",
    );
}

/** Add credits to the person's monthly usage. Returns true when they are now over the limit. */
export async function recordMemberUsage(wsId: string, actorUid: string, credits: number) {
  const path = memberPath(wsId, actorUid);
  if (!(await adminGetDoc(path))) return false;
  const ym = monthKey();
  return adminUpdateAtomic(path, (cur) => {
    const used = (str(cur?.usageMonth) === ym ? num(cur?.usageCredits) : 0) + credits;
    const limit = normalizeSpendLimit(cur?.spendLimit);
    return {
      patch: {
        usageMonth: ym,
        usageCredits: Math.round(used * 1e6) / 1e6,
        totalCredits: Math.round((num(cur?.totalCredits) + credits) * 1e6) / 1e6,
        lastWorkAt: nowIso(),
      } as never,
      result: limit !== null && used >= limit,
    };
  });
}

/* ---------------------------------------------------------------- activity */

export async function logActivity(
  wsId: string,
  actor: CodronActor,
  kind: CodronActivityKind,
  detail = "",
  opts: { skipNotifyUids?: string[] } = {},
) {
  const id = `${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  const text = activityText(kind, actorName(actor), detail.slice(0, 160));
  await adminSetDoc(
    `codronActivity/${id}`,
    {
      workspaceId: wsId,
      actorUid: actor.uid,
      actorName: actorName(actor),
      kind,
      text,
      at: nowIso(),
    } as never,
    false,
  );
  // Everyone else in the workspace hears about it in their Notifications tab (best effort).
  void import("@/lib/codron-notify.server")
    .then((n) =>
      n.notifyActivity({
        workspaceId: wsId,
        actorUid: actor.uid,
        kind,
        text,
        skipUids: opts.skipNotifyUids,
      }),
    )
    .catch(() => undefined);
}

export async function listActivity(actor: CodronActor, wsId: string) {
  await requireWorkspaceAccess(actor, wsId, "view");
  const rows = await adminQuery({
    from: [{ collectionId: "codronActivity" }],
    where: eq("workspaceId", wsId),
    limit: 300,
  } as never);
  return rows
    .map((r) => ({
      id: str(r.id),
      kind: str(r.kind),
      actorName: str(r.actorName),
      text: str(r.text),
      at: str(r.at),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 100);
}
