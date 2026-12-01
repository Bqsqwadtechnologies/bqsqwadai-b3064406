/**
 * Canonical 10 private storage buckets for BQ Sqwad AI.
 * Objects stored under users/{uid}/... with owner-scoped RLS policies.
 */
export const STORAGE_BUCKET_IDS = [
  "storage-bucket-1",
  "storage-bucket-2",
  "storage-bucket-3",
  "storage-bucket-4",
  "storage-bucket-5",
  "storage-bucket-6",
  "storage-bucket-7",
  "storage-bucket-8",
  "storage-bucket-9",
  "storage-bucket-10",
] as const;

export type StorageBucketId = (typeof STORAGE_BUCKET_IDS)[number];

export function isStorageBucket(id: string): id is StorageBucketId {
  return (STORAGE_BUCKET_IDS as readonly string[]).includes(id);
}

/**
 * Deterministically distributes user files across the 10 storage buckets
 * based on user ID or purpose to prevent hotspotting.
 */
export function getStorageBucketForUser(
  uid: string,
  category: "files" | "training" | "media" | "outputs" = "files"
): StorageBucketId {
  let hash = 0;
  const key = `${uid}:${category}`;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) & 0x7fffffff;
  }
  const index = hash % STORAGE_BUCKET_IDS.length;
  return STORAGE_BUCKET_IDS[index];
}
