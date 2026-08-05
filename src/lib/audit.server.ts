/**
 * Append-only audit log — server only.
 *
 * Every credit mutation and admin action funnelled through the files in this
 * module's ownership group writes one record here in addition to any
 * feature-specific ledger (e.g. `creditTransactions`, `adminAudit`). Records
 * are never updated or deleted: each entry gets a fresh unique id and is
 * written with `merge = false`, so this collection can be trusted as a
 * tamper-evident trail for credit manipulation, admin bypass and API abuse
 * investigations.
 *
 * Firestore
 *  - auditLogs/{id}   actor, action, target, amount/metadata, ip, timestamp
 */
import { adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;

export type AuditLogEntry = {
  id: string;
  actorUid: string | null;
  actorEmail: string | null;
  action: string;
  target: string;
  amount?: number;
  metadata?: string;
  ip: string | null;
  createdAt: string;
};

export type AuditLogInput = {
  actorUid: string | null;
  actorEmail?: string | null;
  action: string;
  target: string;
  amount?: number;
  metadata?: Record<string, unknown>;
  ip?: string | null;
};

/**
 * Append one immutable audit record. Failures are swallowed (logged to the
 * server console) so a Firestore hiccup can never block the underlying
 * mutation — the audit log is a safety net, not a transaction guard.
 */
export async function logAudit(entry: AuditLogInput): Promise<void> {
  const id = `${Date.now()}_${newId()}`;
  try {
    await adminSetDoc(
      `auditLogs/${id}`,
      {
        actorUid: entry.actorUid ?? "",
        actorEmail: entry.actorEmail ?? "",
        action: entry.action,
        target: entry.target,
        amount: entry.amount ?? null,
        metadata: entry.metadata ? JSON.stringify(entry.metadata).slice(0, 4000) : "",
        ip: entry.ip ?? "",
        createdAt: new Date().toISOString(),
      },
      false,
    );
  } catch (error) {
    console.error("logAudit failed", error);
  }
}

export async function getAuditLog(id: string): Promise<AuditLogEntry | null> {
  const doc = await adminGetDoc(`auditLogs/${id}`);
  if (!doc) return null;
  return mapAudit({ ...doc, id });
}

export async function listAuditLogs(
  opts: { limit?: number; actorUid?: string } = {},
): Promise<AuditLogEntry[]> {
  const query: Record<string, unknown> = {
    from: [{ collectionId: "auditLogs" }],
    limit: Math.min(1000, opts.limit ?? 300),
  };
  if (opts.actorUid) {
    query.where = {
      fieldFilter: {
        field: { fieldPath: "actorUid" },
        op: "EQUAL",
        value: { stringValue: opts.actorUid },
      },
    };
  }
  const rows = await adminQuery(query);
  return rows.map(mapAudit).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function mapAudit(r: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(r.id ?? ""),
    actorUid: r.actorUid ? String(r.actorUid) : null,
    actorEmail: r.actorEmail ? String(r.actorEmail) : null,
    action: String(r.action ?? ""),
    target: String(r.target ?? ""),
    amount: r.amount === undefined || r.amount === null ? undefined : Number(r.amount),
    metadata: r.metadata ? String(r.metadata) : undefined,
    ip: r.ip ? String(r.ip) : null,
    createdAt: String(r.createdAt ?? ""),
  };
}
