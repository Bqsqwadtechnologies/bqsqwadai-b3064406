/**
 * Small adapter exposing the legacy Android backend's Firestore helper shapes
 * on top of this website's server-side Firestore access. It lets ported
 * modules run on bqsqwadai.com without any call to the old Worker host.
 */
import {
  adminDeleteDoc,
  adminGetDoc,
  adminSetDoc,
  firestoreRawFetch,
  toFirestoreFields,
} from "@/lib/firebase-admin.server";

type Row = Record<string, unknown>;
type Json = Parameters<typeof adminSetDoc>[1][string];

function withName(path: string, row: Row | null): Row | null {
  if (!row) return null;
  return { ...row, __name: path, id: (row.id as string | undefined) ?? path.split("/").pop() };
}

export async function firestoreGet(path: string): Promise<Row | null> {
  return withName(path, (await adminGetDoc(path)) as Row | null);
}

export async function firestoreSet(path: string, data: Row, merge = true): Promise<void> {
  await adminSetDoc(path, data as Record<string, Json>, merge);
}

export async function firestoreCreate(path: string, data: Row): Promise<Row> {
  const parts = path.split("/");
  const id = parts.pop() as string;
  const res = await firestoreRawFetch(`/${parts.join("/")}?documentId=${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify({ fields: toFirestoreFields(data as Record<string, Json>) }),
  });
  if (!res.ok) throw new Error(`Firestore create failed (${res.status})`);
  return { ...data, __name: path, id };
}

export async function firestoreDelete(path: string): Promise<void> {
  await adminDeleteDoc(path);
}

export async function firestoreQuery(
  collection: string,
  {
    filters = [],
    orderBy = null,
    limit = 100,
    offset = 0,
  }: {
    filters?: unknown[];
    orderBy?: { field: string; direction?: string } | null;
    limit?: number;
    offset?: number;
  } = {},
): Promise<Row[]> {
  const { adminQuery } = await import("@/lib/firebase-admin.server");
  const query: Record<string, unknown> = { from: [{ collectionId: collection }] };
  if (filters.length) {
    query.where = filters.length === 1
      ? { fieldFilter: filters[0] }
      : { compositeFilter: { op: "AND", filters: filters.map((fieldFilter) => ({ fieldFilter })) } };
  }
  if (orderBy) query.orderBy = [{ field: { fieldPath: orderBy.field }, direction: orderBy.direction || "DESCENDING" }];
  query.limit = Math.min(500, Math.max(1, Number(limit) || 100));
  if (Number(offset) > 0) query.offset = Math.floor(Number(offset));
  const rows = await adminQuery(query as never);
  return rows.map((row) => ({ ...row, __name: `${collection}/${row.id}` })) as Row[];
}
