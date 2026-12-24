/** Private Cloud document adapter. No browser access; existing API authorization stays in place. */
import { fromFirestoreFields, fromFirestoreValue, toFirestoreFields, PROJECT_ID } from './firebase-admin.server';

type Json = any;
export async function cloudRpc<T = Json>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!url || !key) throw new Error('Cloud data store is not configured.');
  const headers: Record<string, string> = { apikey: key, 'content-type': 'application/json' };
  if (!key.startsWith('sb_')) headers['authorization'] = `Bearer ${key}`;
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!response.ok) throw new Error(`Cloud document operation failed (${response.status}).`);
  return await response.json() as T;
}
let cachedState: { value: Json; at: number } | null = null;
/** Store state, cached briefly so normal requests do not pay an extra lookup each. */
export async function storeState(maxAgeMs = 30_000): Promise<Json> {
  if (cachedState && Date.now() - cachedState.at < maxAgeMs) return cachedState.value;
  const value = await cloudRpc('fs_state');
  cachedState = { value, at: Date.now() };
  return value;
}
export async function documentStoreMode(): Promise<'firestore' | 'mirror' | 'postgres'> {
  const requested = process.env['DOCUMENT_STORE'] || 'firestore';
  // Deploying this code alone never hides existing accounts or points at an empty store.
  if (requested === 'firestore') return 'firestore';
  if (!['auto', 'mirror', 'postgres'].includes(requested)) throw new Error('Invalid document store configuration.');
  let state: Json;
  try {
    state = await storeState();
  } catch (error) {
    // A Cloud hiccup must never take the app down while Firestore is still the live store.
    if (requested === 'postgres') throw error;
    return 'firestore';
  }
  if (requested === 'postgres' && state.mode !== 'postgres') throw new Error('Cloud cutover has not been verified.');
  return state.mode;
}
/** True when Firestore refused a read for quota/availability reasons and the Cloud copy can answer it. */
export function canServeReadFromCloud(method: string, path: string, status: number, state: Json): boolean {
  const isRead = method === 'GET' || path === ':runQuery';
  const refused = status === 429 || status === 503;
  return isRead && refused && state?.mode === 'mirror' && state?.copy?.status === 'complete';
}
export function querySpec(query: Json): Json {
  if (query.from?.length !== 1 || query.from[0].allDescendants) throw new Error('Unsupported collection query.');
  const where: Json[] = [];
  const ops: Record<string, string> = { EQUAL: 'eq', NOT_EQUAL: 'ne', GREATER_THAN: 'gt', GREATER_THAN_OR_EQUAL: 'gte', LESS_THAN: 'lt', LESS_THAN_OR_EQUAL: 'lte', ARRAY_CONTAINS: 'array_contains', IN: 'in' };
  function flatten(filter: Json): void {
    if (!filter) return;
    if (filter.compositeFilter) {
      if (filter.compositeFilter.op !== 'AND') throw new Error('Unsupported composite query.');
      for (const child of filter.compositeFilter.filters) flatten(child);
    } else if (filter.fieldFilter) {
      const f = filter.fieldFilter;
      const op = ops[f.op];
      if (!op || !f.field?.fieldPath || f.field.fieldPath.includes('`')) throw new Error('Unsupported filter.');
      where.push({ path: f.field.fieldPath.split('.'), op, value: fromFirestoreValue(f.value) });
    } else throw new Error('Unsupported query filter.');
  }
  flatten(query.where);
  const order = (query.orderBy ?? []).map((o: Json) => o.field.fieldPath === '__name__'
    ? { name: true, desc: o.direction === 'DESCENDING' }
    : { path: o.field.fieldPath.split('.'), desc: o.direction === 'DESCENDING' });
  let after: Json;
  if (query.startAt) {
    if (order.length !== 1 || !order[0].name || query.startAt.values?.length !== 1 || !query.startAt.values[0].referenceValue) throw new Error('Unsupported query cursor.');
    after = { id: query.startAt.values[0].referenceValue.split('/').pop(), inclusive: query.startAt.before === true };
  }
  if (query.endAt) throw new Error('Unsupported end cursor.');
  return { collection: query.from[0].collectionId, where, order, ...(query.limit == null ? {} : { limit: query.limit }), offset: query.offset ?? 0, ...(after ? { after } : {}) };
}
const baseName = () => `projects/${PROJECT_ID}/databases/(default)/documents/`;
function wireDoc(path: string, data: Json, version: number): Json {
  return { name: baseName() + path, fields: toFirestoreFields(data), updateTime: String(version) };
}
function condition(pre: Json): Json {
  if (!pre) return undefined;
  if (pre.updateTime != null) return { version: Number(pre.updateTime) };
  if (pre.exists != null) return { exists: pre.exists };
  return undefined;
}
function decodeName(name: string): string {
  if (!name.startsWith(baseName())) throw new Error('Invalid document resource.');
  return name.slice(baseName().length);
}
function fieldParts(path: string): string[] {
  // Quoted field paths are not used by this app. Reject rather than corrupt data.
  if (path.includes('`')) throw new Error('Unsupported quoted field path.');
  return path.split('.');
}
export function projectFields(data: Json, fields?: Json[]): Json {
  if (!fields) return data;
  const out: Json = {};
  for (const f of fields) {
    const parts = fieldParts(f.fieldPath); let v: Json = data;
    for (const p of parts) v = v?.[p];
    if (v === undefined) continue;
    let dest = out;
    for (const p of parts.slice(0, -1)) dest = dest[p] ??= {};
    dest[parts[parts.length - 1]!] = v;
  }
  return out;
}
/** Existing Firestore helpers keep their response shapes and retry semantics. */
export async function cloudDocumentRequest(path: string, init: RequestInit): Promise<Response> {
  const method = init.method || 'GET';
  const body: Json = init.body ? JSON.parse(String(init.body)) : {};
  if (path === ':runQuery') {
    const q = body.structuredQuery;
    const rows = await cloudRpc<Json[]>('fs_query', { p_spec: querySpec(q) });
    return Response.json(rows.map(r => ({ document: wireDoc(`${q.from[0].collectionId}/${r.id}`, projectFields(r.data, q.select?.fields), 0) })));
  }
  if (path === ':commit') {
    const writes = (body.writes ?? []).map((w: Json) => {
      if (w.transform || w.updateTransforms) throw new Error('Unsupported document transform.');
      if (w.delete) return { path: decodeName(w.delete), op: 'delete', pre: condition(w.currentDocument) };
      if (!w.update) throw new Error('Unsupported commit operation.');
      return { path: decodeName(w.update.name), op: 'set', data: fromFirestoreFields(w.update.fields ?? {}), merge: Boolean(w.updateMask), pre: condition(w.currentDocument) };
    });
    return commitResponse(writes);
  }
  const url = new URL(path, 'https://documents.invalid');
  const docPath = url.pathname.replace(/^\//, '');
  if (method === 'DELETE') return commitResponse([{ path: docPath, op: 'delete' }]);
  if (method === 'PATCH') {
    const pre = url.searchParams.has('currentDocument.updateTime') ? { version: Number(url.searchParams.get('currentDocument.updateTime')) }
      : url.searchParams.has('currentDocument.exists') ? { exists: url.searchParams.get('currentDocument.exists') === 'true' } : undefined;
    const response = await commitResponse([{ path: docPath, op: 'set', data: fromFirestoreFields(body.fields ?? {}), merge: url.searchParams.has('updateMask.fieldPaths'), pre }]);
    return response;
  }
  if (method !== 'GET') throw new Error('Unsupported document operation.');
  if (docPath.split('/').length % 2 === 0) {
    const rows = await cloudRpc<Json[]>('fs_get', { p_paths: [docPath] });
    const row = rows[0];
    return row ? Response.json(wireDoc(docPath, row.data, row.version)) : Response.json({}, { status: 404 });
  }
  const requested = Number(url.searchParams.get('pageSize') || 300);
  const size = Math.min(1000, Math.max(1, requested));
  const token = url.searchParams.get('pageToken');
  let after: string | null = null;
  if (token) {
    const decoded = JSON.parse(atob(token));
    if (decoded.collection !== docPath || typeof decoded.after !== 'string') throw new Error('Invalid page cursor.');
    after = decoded.after;
  }
  const rows = await cloudRpc<Json[]>('fs_list', { p_collection: docPath, p_limit: size + 1, p_after: after });
  const page = rows.slice(0, size);
  return Response.json({ documents: page.map(r => wireDoc(`${docPath}/${r.id}`, r.data, 0)),
    ...(rows.length > size ? { nextPageToken: btoa(JSON.stringify({ collection: docPath, after: page[page.length - 1]!.id })) } : {}) });
}
async function commitResponse(writes: Json[]): Promise<Response> {
  const result = await cloudRpc('fs_commit', { p_writes: writes });
  return result.ok ? Response.json(result) : Response.json({ error: { status: 'FAILED_PRECONDITION' } }, { status: 409 });
}
/** In mirror mode Firestore stays authoritative until the complete copy is verified. */
export async function mirrorResponse(path: string, init: RequestInit, response: Response, raw: (path: string, init?: RequestInit) => Promise<Response>): Promise<void> {
  if (!response.ok) return;
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  if (method === 'DELETE') {
    await cloudRpc('fs_mirror_delete', { p_paths: [path.split('?')[0]!.replace(/^\//, '')], p_time: new Date().toISOString() });
  } else if (method === 'PATCH') {
    const doc = await response.clone().json() as Json;
    await mirrorDocuments([doc]);
  } else if (path === ':commit') {
    for (const w of body.writes ?? []) {
      if (w.update) {
        const r = await raw('/' + decodeName(w.update.name));
        if (r.ok) await mirrorDocuments([await r.json()]);
        else if (r.status !== 404) throw new Error('Could not mirror committed record.');
      }
    }
  }
}
export async function mirrorDocuments(docs: Json[]): Promise<void> {
  if (!docs.length) return;
  await cloudRpc('fs_mirror', { p_docs: docs.map(d => ({ path: decodeName(d.name), data: fromFirestoreFields(d.fields ?? {}), time: d.updateTime })) });
}
