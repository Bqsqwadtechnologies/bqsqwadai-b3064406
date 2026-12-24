import { SignJWT, importPKCS8, jwtVerify, createRemoteJWKSet } from "jose";

export const PROJECT_ID = "bqsqwadai";
/** Server-only admin allow-list. Defaults to the verified platform-owner account; set ADMIN_EMAIL_ALLOWLIST to customize it. */
const CONFIGURED_ADMIN_EMAILS = (process.env.ADMIN_EMAIL_ALLOWLIST || "")
  .split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
export const ADMIN_EMAILS = Array.from(new Set(["isaacoshiomole0@gmail.com", ...CONFIGURED_ADMIN_EMAILS]));
export const ADMIN_EMAIL = ADMIN_EMAILS[0] ?? "";

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id?: string;
};

function serviceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured");
  const parsed = parseServiceAccount(raw);
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("Service account JSON is missing client_email or private_key");
  }
  return parsed;
}

/**
 * Tolerant parser: some clipboard/secret flows strip the outer braces or add
 * stray wrapping characters. Repair the common cases instead of failing.
 */
function parseServiceAccount(raw: string): ServiceAccount {
  const trimmed = raw.trim();
  const candidates = [
    trimmed,
    `{${trimmed}`,
    `${trimmed}}`,
    `{${trimmed}}`,
    trimmed.replace(/^['"`]|['"`]$/g, ""),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as ServiceAccount;
      if (parsed && typeof parsed === "object" && parsed.private_key) return parsed;
    } catch {
      /* try next shape */
    }
  }
  throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
}

/* -------------------------------------------------------------------------- */
/* ID token verification                                                       */
/* -------------------------------------------------------------------------- */

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export type VerifiedUser = {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
};

/**
 * Account-status lookups are cached per server instance for 60 seconds so
 * each signed-in request does not cost a Firestore read. Deletion still
 * blocks access within a minute.
 */
const ACCOUNT_STATUS_TTL_MS = 60_000;
const accountStatusCache = new Map<string, { value: Record<string, unknown> | null; until: number }>();
async function readAccountStatusCached(uid: string): Promise<Record<string, unknown> | null> {
  const now = Date.now();
  const hit = accountStatusCache.get(uid);
  if (hit && hit.until > now) return hit.value;
  const value = (await adminGetDoc(`userAccountStatus/${uid}`)) as Record<string, unknown> | null;
  if (accountStatusCache.size > 5000) accountStatusCache.clear();
  accountStatusCache.set(uid, { value, until: now + ACCOUNT_STATUS_TTL_MS });
  return value;
}

export async function verifyIdToken(idToken: string): Promise<VerifiedUser> {
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    audience: PROJECT_ID,
  });
  const uid = String(payload.sub ?? "");
  if (!uid) throw new Error("Invalid token: missing subject");
  // Firebase ID tokens remain cryptographically valid until expiry unless
  // revocation is checked. Block access immediately once scheduled deletion
  // enters its irreversible deleting/deleted phases.
  const accountStatus = await readAccountStatusCached(uid);
  if (
    accountStatus?.status === "deleting" ||
    accountStatus?.status === "deleted" ||
    Boolean(accountStatus?.authDeletionStartedAt)
  ) {
    throw new Error("Account access is unavailable.");
  }
  const email = typeof payload.email === "string" ? payload.email : null;
  return {
    uid,
    email,
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === "string" ? payload.name : null,
    picture: typeof payload.picture === "string" ? payload.picture : null,
    isAdmin:
      payload.email_verified === true &&
      !!email &&
      ADMIN_EMAILS.includes(email.toLowerCase()),
    isSuperAdmin:
      payload.email_verified === true &&
      !!email &&
      ADMIN_EMAILS[0] === email.toLowerCase(),
  };
}

/* -------------------------------------------------------------------------- */
/* Google OAuth access token (service account)                                 */
/* -------------------------------------------------------------------------- */

const SCOPES = [
  "https://www.googleapis.com/auth/datastore",
  "https://www.googleapis.com/auth/firebase",
  "https://www.googleapis.com/auth/devstorage.full_control",
].join(" ");

let cachedToken: { token: string; expiresAt: number } | null = null;

/** Server-only signing identity for Google Cloud Storage V4 upload URLs. */
export function getStorageSigningCredentials(): { clientEmail: string; privateKey: string } {
  const sa = serviceAccount();
  return {
    clientEmail: sa.client_email,
    privateKey: sa.private_key.replace(/\\n/g, "\n"),
  };
}

export async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;

  const sa = serviceAccount();
  const key = await importPKCS8(sa.private_key.replace(/\\n/g, "\n"), "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: SCOPES })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

/* -------------------------------------------------------------------------- */
/* Firestore REST                                                              */
/* -------------------------------------------------------------------------- */

const FS_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export function toFirestoreValue(value: Json): Json {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number")
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toFirestoreValue) } };
  return { mapValue: { fields: toFirestoreFields(value as Record<string, Json>) } };
}

export function toFirestoreFields(obj: Record<string, Json>): Record<string, Json> {
  const fields: Record<string, Json> = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = toFirestoreValue(v);
  return fields;
}

export function fromFirestoreValue(value: Json): Json {
  if (!value || typeof value !== "object") return null;
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(fromFirestoreValue);
  if ("mapValue" in value) return fromFirestoreFields(value.mapValue.fields ?? {});
  return null;
}

export function fromFirestoreFields(fields: Record<string, Json>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromFirestoreValue(v);
  return out;
}

export async function firestoreRawFetch(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  const res = await fetch(`${FS_BASE}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
  });
  return res;
}

/** Route every existing feature through the same selected document store. */
async function fsFetch(path: string, init: RequestInit = {}) {
  const store = await import('./document-store.server');
  const mode = await store.documentStoreMode();
  if (mode === 'postgres') return store.cloudDocumentRequest(path, init);
  const response = await firestoreRawFetch(path, init);
  if (mode !== 'mirror') return response;
  const method = init.method || 'GET';
  if (!response.ok) {
    // Firestore quota exhausted: keep sign-in and reads working from the verified Cloud copy.
    try {
      if (store.canServeReadFromCloud(method, path, response.status, await store.storeState())) {
        return await store.cloudDocumentRequest(path, init);
      }
    } catch (error) {
      console.error('Cloud read fallback failed:', error instanceof Error ? error.message : error);
    }
    return response;
  }
  if (method !== 'GET' && path !== ':runQuery') {
    // The Firestore write already succeeded; a mirror failure must not turn it into an error.
    try {
      await store.mirrorResponse(path, init, response, firestoreRawFetch);
    } catch (error) {
      console.error('Cloud mirror failed:', error instanceof Error ? error.message : error);
    }
  }
  return response;
}

/** Read a single document. Returns null when it does not exist. */
export async function adminGetDoc(docPath: string): Promise<Record<string, Json> | null> {
  const res = await fsFetch(`/${docPath}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read failed (${res.status}): ${await res.text()}`);
  const json = (await res.json()) as { fields?: Record<string, Json> };
  return fromFirestoreFields(json.fields ?? {});
}

/** Create or merge-update a document. */
export async function adminSetDoc(
  docPath: string,
  data: Record<string, Json>,
  merge = true,
): Promise<void> {
  const keys = Object.keys(data);
  const mask = merge
    ? `?${keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&")}`
    : "";
  const res = await fsFetch(`/${docPath}${mask}`, {
    method: "PATCH",
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!res.ok) throw new Error(`Firestore write failed (${res.status}): ${await res.text()}`);
}

/** Delete a document. */
export async function adminDeleteDoc(docPath: string): Promise<void> {
  const res = await fsFetch(`/${docPath}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Firestore delete failed (${res.status}): ${await res.text()}`);
  }
}

/** Run a structured query against a top-level collection. */
export async function adminQuery(query: Json): Promise<Array<Record<string, Json>>> {
  const res = await fsFetch(":runQuery", {
    method: "POST",
    body: JSON.stringify({ structuredQuery: query }),
  });
  if (!res.ok) throw new Error(`Firestore query failed (${res.status}): ${await res.text()}`);
  const rows = (await res.json()) as Array<{
    document?: { name: string; fields?: Record<string, Json> };
  }>;
  return rows
    .filter((r) => r.document)
    .map((r) => ({
      ...fromFirestoreFields(r.document!.fields ?? {}),
      // Firestore's actual document ID is authoritative; stored data must not
      // redirect callers to a different document when they update an item.
      id: r.document!.name.split("/").pop() as string,
    }));
}

/** Read one bounded page from a top-level Firestore collection. */
export async function adminListDocsPage(
  collection: string,
  pageSize = 100,
  pageToken?: string | null,
): Promise<{ rows: Array<Record<string, Json>>; nextPageToken: string | null }> {
  const cleanCollection = collection.replace(/^\/+|\/+$/g, "");
  const segments = cleanCollection.split("/");
  if (!segments.length || segments.some((s) => !/^[A-Za-z0-9_-]{1,150}$/.test(s))) throw new Error("Invalid collection name");
  const size = Math.min(1000, Math.max(1, Math.trunc(pageSize)));
  const params = new URLSearchParams({ pageSize: String(size) });
  if (pageToken) params.set("pageToken", pageToken);
  const res = await fsFetch(`/${collection}?${params.toString()}`);
  if (res.status === 404) return { rows: [], nextPageToken: null };
  if (!res.ok) throw new Error(`Firestore page read failed (${res.status}): ${await res.text()}`);
  const json = await res.json() as {
    documents?: Array<{ name: string; fields?: Record<string, Json> }>;
    nextPageToken?: string;
  };
  return {
    rows: (json.documents ?? []).map(doc => ({
      ...fromFirestoreFields(doc.fields ?? {}),
      // The actual Firestore document ID is authoritative; never trust a
      // stored field named "id" to redirect a migration to another path.
      id: doc.name.split("/").pop() as string,
    })),
    nextPageToken: json.nextPageToken || null,
  };
}

/** List all documents in a collection. */
export async function adminListDocs(collection: string): Promise<Array<Record<string, Json>>> {
  const res = await fsFetch(`/${collection}`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Firestore list failed (${res.status}): ${await res.text()}`);
  const json = (await res.json()) as { documents?: Array<{ name: string; fields?: Record<string, Json> }> };
  return (json.documents ?? []).map((doc) => ({
    ...fromFirestoreFields(doc.fields ?? {}),
    // Preserve the actual Firestore document ID even if a legacy document has
    // a user-controlled field named "id".
    id: doc.name.split("/").pop() as string,
  }));
}


/**
 * Read-modify-write with optimistic concurrency. The write only lands if the
 * document hasn't changed since it was read (Firestore `updateTime`
 * precondition); on conflict it re-reads and retries. `fn` returns the fields
 * to merge, or throws to abort.
 */
export async function adminUpdateAtomic<T>(
  docPath: string,
  fn: (current: Record<string, Json> | null) => { patch: Record<string, Json>; result: T },
  attempts = 6,
): Promise<T> {
  for (let i = 0; i < attempts; i++) {
    const res = await fsFetch(`/${docPath}`);
    let current: Record<string, Json> | null = null;
    let updateTime: string | null = null;
    if (res.ok) {
      const json = (await res.json()) as { fields?: Record<string, Json>; updateTime?: string };
      current = fromFirestoreFields(json.fields ?? {});
      updateTime = json.updateTime ?? null;
    } else if (res.status !== 404) {
      throw new Error(`Firestore read failed (${res.status}): ${await res.text()}`);
    }
    const { patch, result } = fn(current);
    const mask = Object.keys(patch).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`);
    mask.push(updateTime ? `currentDocument.updateTime=${encodeURIComponent(updateTime)}` : "currentDocument.exists=false");
    const w = await fsFetch(`/${docPath}?${mask.join("&")}`, {
      method: "PATCH",
      body: JSON.stringify({ fields: toFirestoreFields(patch) }),
    });
    if (w.ok) return result;
    if (w.status === 400 || w.status === 409 || w.status === 412 || w.status === 404) {
      const body = await w.text();
      if (/FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|ABORTED/i.test(body)) continue;
      throw new Error(`Firestore write failed (${w.status}): ${body}`);
    }
    throw new Error(`Firestore write failed (${w.status}): ${await w.text()}`);
  }
  throw new Error("The balance is busy right now. Please try again.");
}

/** Atomic multi-document commit with read-version preconditions, including creates.
 * A concurrent Worker write to the same user invalidates the entire commit.
 * Callbacks must be pure: they may be retried after a conflict.
 */
export async function adminAtomicDocuments<T>(
  paths: string[],
  fn: (docs: Record<string, Record<string, Json> | null>) => {
    patches: Record<string, Record<string, Json>>; result: T;
  },
  attempts = 8,
): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const snapshots = await Promise.all(paths.map(async (path) => {
      const response = await fsFetch(`/${path}`);
      if (response.status === 404) return { path, doc: null, updateTime: null };
      if (!response.ok) throw new Error(`Firestore read failed (${response.status})`);
      const row = await response.json() as { fields?: Record<string, Json>; updateTime: string };
      return { path, doc: fromFirestoreFields(row.fields ?? {}), updateTime: row.updateTime };
    }));
    const { patches, result } = fn(Object.fromEntries(snapshots.map(s => [s.path, s.doc])));
    if (!Object.keys(patches).length) return result;
    const writes: Array<Record<string, unknown>> = [];
    for (const snapshot of snapshots) {
      const isPatched = Object.prototype.hasOwnProperty.call(patches, snapshot.path);
      // Firestore Commit uses update for both creates and updates; exists:false
      // makes a create exclusive. Resource names must not include the HTTP URL.
      // Missing, unpatched documents need no write.
      if (!snapshot.updateTime && !isPatched) continue;
      const patch = isPatched ? patches[snapshot.path] : snapshot.doc ?? {};
      const name = `projects/${PROJECT_ID}/databases/(default)/documents/${snapshot.path}`;
      if (!snapshot.updateTime) {
        writes.push({
          update: { name, fields: toFirestoreFields(patch) },
          currentDocument: { exists: false },
        });
      } else {
        writes.push({
          update: { name, fields: toFirestoreFields(patch) },
          updateMask: { fieldPaths: Object.keys(patch) },
          currentDocument: { updateTime: snapshot.updateTime },
        });
      }
    }
    if (Object.keys(patches).some(path => !paths.includes(path))) throw new Error("Atomic write path was not read.");
    const response = await fsFetch(":commit", { method: "POST", body: JSON.stringify({ writes }) });
    if (response.ok) return result;
    const body = await response.text();
    if ([400, 409, 412, 404].includes(response.status) && /FAILED_PRECONDITION|ALREADY_EXISTS|NOT_FOUND|ABORTED/.test(body)) continue;
    throw new Error(`Firestore atomic commit failed (${response.status}): ${body}`);
  }
  throw new Error("The balance is busy right now. Please try again.");
}

/**
 * Read Firebase Auth's server-owned account creation timestamp.
 * The Firebase Web API key is public configuration, not an authentication secret;
 * the ID token is verified separately before this value is trusted.
 */
export async function getAuthAccountCreatedAt(idToken: string): Promise<string | null> {
  const apiKey = "AIzaSyDaVf8JR6fbgdtfg9cw6svPm1nfOzACEu8";
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(apiKey),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken }),
    },
  );
  const body = await response.json().catch(() => ({})) as {
    users?: Array<{ localId?: string; createdAt?: string | number }>;
    error?: { message?: string };
  };
  if (!response.ok || !body.users?.[0]?.localId) {
    throw new Error("Could not verify the Firebase account creation date.");
  }
  const raw = body.users[0].createdAt;
  const millis = Number(raw);
  const createdAt = Number.isFinite(millis) && millis > 0
    ? new Date(millis).toISOString()
    : (raw ? new Date(String(raw)).toISOString() : null);
  return createdAt;
}
