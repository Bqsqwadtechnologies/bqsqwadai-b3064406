/**
 * One-time copy of every Firestore document into the Lovable Cloud document
 * store (public.fs_documents), used for the Firestore -> Cloud cutover.
 *
 * Run with the server secrets in the environment:
 *   FIREBASE_SERVICE_ACCOUNT_JSON, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 *   bun scripts/migrate-firestore-to-cloud.ts            # copy everything
 *   bun scripts/migrate-firestore-to-cloud.ts --dry-run  # count only, write nothing
 *   options: --collections=users,credits  --page-size=100  --no-subcollections
 *
 * Safe to re-run: fs_mirror keeps the newest copy of each record and never
 * restores a record that was deleted (tombstones). Run it while the site is in
 * DOCUMENT_STORE=mirror mode (fs_set_mode('mirror')) so writes made during the
 * copy are mirrored too; switch to postgres only after this reports "complete".
 */
import { firestoreRawFetch, PROJECT_ID } from "../src/lib/firebase-admin.server";
import { cloudRpc, mirrorDocuments } from "../src/lib/document-store.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export const MAJOR_COLLECTIONS = [
  "users", "credits", "creditTransactions", "chats", "entitlements", "subscriptions",
  "teams", "teamMembers", "teamMessages", "onboarding", "businessAssistants", "referrals", "appConfig",
];

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

const DRY_RUN = flag("dry-run");
const WITH_SUBCOLLECTIONS = !flag("no-subcollections");
const PAGE_SIZE = Math.min(300, Math.max(1, Number(option("page-size") ?? 100)));
const ONLY = option("collections")?.split(",").map((c) => c.trim()).filter(Boolean);

const DOC_PREFIX = `projects/${PROJECT_ID}/databases/(default)/documents/`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Firestore REST call with retry on rate limits and server errors. */
async function firestore(path: string, init: RequestInit = {}): Promise<Json> {
  for (let attempt = 0; ; attempt++) {
    const res = await firestoreRawFetch(path, init);
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      await sleep(Math.min(30_000, 500 * 2 ** attempt));
      continue;
    }
    throw new Error(`Firestore request failed (${res.status}) for ${path}: ${await res.text()}`);
  }
}

async function listCollectionIds(docPath: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    // The root of the database is the bare ":listCollectionIds" path.
    const path = docPath ? `/${docPath}:listCollectionIds` : ":listCollectionIds";
    const body = await firestore(path, {
      method: "POST",
      body: JSON.stringify({ pageSize: 300, ...(pageToken ? { pageToken } : {}) }),
    });
    ids.push(...(body.collectionIds ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);
  return ids;
}

const totals = { copied: 0, read: 0, collections: {} as Record<string, number>, failures: [] as string[] };

async function copyCollection(collectionPath: string, rootName: string): Promise<void> {
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({ pageSize: String(PAGE_SIZE), showMissing: "true" });
    if (pageToken) query.set("pageToken", pageToken);
    const body = await firestore(`/${collectionPath}?${query}`);
    const docs: Json[] = body.documents ?? [];
    // "Missing" documents have no data of their own but can hold subcollections.
    const real = docs.filter((d) => d.updateTime);
    totals.read += real.length;
    if (real.length && !DRY_RUN) {
      try {
        await mirrorDocuments(real);
      } catch (error) {
        totals.failures.push(`${collectionPath}: ${(error as Error).message}`);
      }
    }
    totals.copied += real.length;
    totals.collections[rootName] = (totals.collections[rootName] ?? 0) + real.length;
    if (WITH_SUBCOLLECTIONS) {
      for (const d of docs) {
        const docPath = String(d.name).slice(DOC_PREFIX.length);
        for (const sub of await listCollectionIds(docPath)) await copyCollection(`${docPath}/${sub}`, rootName);
      }
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
}

async function recordCopy(copy: Json): Promise<void> {
  if (DRY_RUN) return;
  try {
    await cloudRpc("fs_record_copy", { p_copy: copy });
  } catch (error) {
    console.warn("Could not record copy status:", (error as Error).message);
  }
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  const discovered = await listCollectionIds("");
  const collections = ONLY ?? Array.from(new Set([...MAJOR_COLLECTIONS, ...discovered]));
  const missing = MAJOR_COLLECTIONS.filter((c) => !discovered.includes(c));
  console.log(`${DRY_RUN ? "[dry run] " : ""}Copying ${collections.length} collections (page size ${PAGE_SIZE}).`);
  if (missing.length) console.log(`Not present in Firestore (skipped): ${missing.join(", ")}`);
  await recordCopy({ status: "running", startedAt, collections: {} });

  for (const name of collections) {
    if (!discovered.includes(name)) continue;
    const before = totals.copied;
    try {
      await copyCollection(name, name);
    } catch (error) {
      totals.failures.push(`${name}: ${(error as Error).message}`);
    }
    console.log(`  ${name}: ${totals.copied - before} documents`);
    await recordCopy({ collections: totals.collections });
  }

  const status = totals.failures.length ? "incomplete" : "complete";
  const stats = DRY_RUN ? null : await cloudRpc("fs_stats").catch(() => null);
  await recordCopy({
    status,
    finishedAt: new Date().toISOString(),
    firestoreDocuments: totals.read,
    collections: totals.collections,
    failures: totals.failures.slice(0, 50),
    cloudStats: stats,
  });

  console.log(`\n${DRY_RUN ? "Would copy" : "Copied"} ${totals.copied} documents. Status: ${DRY_RUN ? "dry run" : status}.`);
  if (stats) console.log(`Cloud store now holds ${stats.total} documents.`);
  if (totals.failures.length) {
    console.error(`${totals.failures.length} failures:\n  ${totals.failures.slice(0, 20).join("\n  ")}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Migration stopped:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
