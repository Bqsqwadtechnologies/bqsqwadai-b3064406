/**
 * Organized Memory — server only.
 *
 * Long-term facts the user has explicitly allowed BQ Sqwad AI to keep, stored
 * one row per fact so they can be listed, edited and deleted individually
 * (never an opaque blob). Everything is owner-scoped and only read when the
 * account has memory switched on.
 *
 * Firestore: aiMemories/{id}
 *   ownerUid, category, key, value, source, pinned, createdAt, updatedAt
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { newId } from "@/lib/business.server";

export const MEMORY_CATEGORIES = [
  "personal",
  "family",
  "work",
  "preferences",
  "goals",
  "health",
  "learning",
  "instructions",
  "projects",
  "biography",
  "user_correction",
  "conversation_topic",
  "other",
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export type MemoryEntry = {
  id: string;
  category: MemoryCategory;
  key: string;
  value: string;
  source: "user" | "assistant";
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
};

const MAX_ENTRIES = 500;

function normaliseCategory(value: unknown): MemoryCategory {
  const v = String(value ?? "other").toLowerCase();
  return (MEMORY_CATEGORIES as readonly string[]).includes(v) ? (v as MemoryCategory) : "other";
}

function mapRow(id: string, row: Record<string, unknown>): MemoryEntry {
  return {
    id,
    category: normaliseCategory(row.category),
    key: String(row.key ?? "").slice(0, 120),
    value: String(row.value ?? "").slice(0, 1000),
    source: row.source === "assistant" ? "assistant" : "user",
    pinned: row.pinned === true,
    createdAt: String(row.createdAt ?? new Date().toISOString()),
    updatedAt: String(row.updatedAt ?? row.createdAt ?? new Date().toISOString()),
  };
}

async function ownedRows(ownerUid: string): Promise<Record<string, unknown>[]> {
  return adminQuery({
    from: [{ collectionId: "aiMemories" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: ownerUid },
      },
    },
    limit: MAX_ENTRIES,
  }) as Promise<Record<string, unknown>[]>;
}

/**
 * One-time, retry-safe compatibility import for older Android facts stored in
 * userMemory/{uid}. The stable legacy ID is retained in aiMemories so edits and
 * deletions address the same logical fact on both platforms.
 */
async function importLegacyMemories(ownerUid: string): Promise<void> {
  const legacy = await adminGetDoc(`userMemory/${ownerUid}`);
  if (!legacy || !Array.isArray(legacy.items) || legacy.items.length === 0) return;
  const existing = await ownedRows(ownerUid);
  const existingIds = new Set(existing.map((row) => String(row.id ?? row.__id ?? "")));
  const migratedIds = new Set<string>();
  for (const raw of legacy.items.slice(-500)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const legacyId = String(item.id ?? "");
    const value = String(item.text ?? "").trim().slice(0, 1000);
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(legacyId) || !value) continue;
    if (!existingIds.has(legacyId)) {
      const now = new Date().toISOString();
      await adminSetDoc(`aiMemories/${legacyId}`, {
        id: legacyId,
        ownerUid,
        category: "other",
        key: value.slice(0, 120),
        value,
        source: item.source === "assistant" ? "assistant" : "user",
        pinned: false,
        createdAt: String(item.createdAt ?? now),
        updatedAt: now,
      } as never);
      existingIds.add(legacyId);
    }
    migratedIds.add(legacyId);
  }
  if (migratedIds.size > 0) {
    // Remove only entries successfully represented in the canonical collection;
    // preserve the preference and any entries that failed validation/import.
    await adminSetDoc(`userMemory/${ownerUid}`, {
      items: legacy.items.filter((item: unknown) => {
        const id = item && typeof item === "object" ? String((item as Record<string, unknown>).id ?? "") : "";
        return !migratedIds.has(id);
      }),
      updatedAt: new Date().toISOString(),
    } as never);
  }
}

/** Every remembered fact, newest first, pinned entries on top. */
export async function listMemories(ownerUid: string): Promise<MemoryEntry[]> {
  await importLegacyMemories(ownerUid);
  const rows = await ownedRows(ownerUid);
  return rows
    .map((row) => mapRow(String(row.id ?? row.__id ?? newId()), row))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

/**
 * Creates or updates one fact. Facts with the same category+key are merged so
 * repeated mentions correct the old value instead of piling up duplicates.
 */
export async function saveMemory(
  ownerUid: string,
  input: {
    id?: string;
    category?: string;
    key: string;
    value: string;
    source?: "user" | "assistant";
    pinned?: boolean;
  },
): Promise<MemoryEntry> {
  const now = new Date().toISOString();
  const category = normaliseCategory(input.category);
  const key = input.key.trim().slice(0, 120);
  const value = input.value.trim().slice(0, 1000);
  if (!key || !value) throw new Error("A memory needs both a label and a value.");

  let id = input.id;
  if (!id) {
    const existing = await listMemories(ownerUid);
    id =
      existing.find(
        (entry) => entry.category === category && entry.key.toLowerCase() === key.toLowerCase(),
      )?.id ?? newId();
    if (existing.length >= MAX_ENTRIES && !existing.some((e) => e.id === id)) {
      throw new Error("Memory is full — delete some entries first.");
    }
  } else {
    const owned = await adminGetDoc(`aiMemories/${id}`);
    if (!owned || owned.ownerUid !== ownerUid) throw new Error("You do not have permission to modify this memory.");
  }

  const record = {
    id,
    ownerUid,
    category,
    key,
    value,
    source: input.source === "assistant" ? "assistant" : "user",
    pinned: input.pinned === true,
    createdAt: now,
    updatedAt: now,
  };
  await adminSetDoc(`aiMemories/${id}`, record as never);
  void import("@/lib/chat-context.server").then(({ invalidateChatContext }) =>
    invalidateChatContext(ownerUid),
  );
  return mapRow(id, record as never);
}

export async function deleteMemory(ownerUid: string, id: string): Promise<void> {
  const row = await adminGetDoc(`aiMemories/${id}`);
  if (!row || row.ownerUid !== ownerUid) throw new Error("You do not have permission to delete this memory.");
  await adminDeleteDoc(`aiMemories/${id}`);
  // Compatibility cleanup: if this item came from the older Android memory
  // array, remove that legacy copy too so it cannot reappear in model context.
  const legacy = await adminGetDoc(`userMemory/${ownerUid}`);
  if (legacy && Array.isArray(legacy.items)) {
    await adminSetDoc(`userMemory/${ownerUid}`, {
      items: legacy.items.filter((item: unknown) =>
        !(item && typeof item === "object" && String((item as Record<string, unknown>).id ?? "") === id),
      ),
      updatedAt: new Date().toISOString(),
    } as never);
  }
  void import("@/lib/chat-context.server").then(({ invalidateChatContext }) =>
    invalidateChatContext(ownerUid),
  );
}

export async function clearMemories(ownerUid: string): Promise<number> {
  const all = await listMemories(ownerUid);
  await Promise.all(all.map((entry) => adminDeleteDoc(`aiMemories/${entry.id}`)));
  const legacy = await adminGetDoc(`userMemory/${ownerUid}`);
  if (legacy && Array.isArray(legacy.items) && legacy.items.length) {
    await adminSetDoc(`userMemory/${ownerUid}`, {
      items: [],
      updatedAt: new Date().toISOString(),
    } as never);
  }
  void import("@/lib/chat-context.server").then(({ invalidateChatContext }) =>
    invalidateChatContext(ownerUid),
  );
  return all.length;
}

/**
 * Compact prompt block for the chat endpoint. Returns an empty string when the
 * user has memory switched off or has nothing stored, so the caller can simply
 * concatenate it.
 */
export async function memoryPrompt(ownerUid: string, enabled: boolean): Promise<string> {
  if (!enabled) return "";
  const entries = await listMemories(ownerUid);
  if (!entries.length) return "";
  
  const grouped = new Map<MemoryCategory, string[]>();
  for (const entry of entries.slice(0, 120)) {
    const list = grouped.get(entry.category) ?? [];
    list.push(`${entry.key}: ${entry.value}`);
    grouped.set(entry.category, list);
  }
  
  const lines = [...grouped.entries()].map(
    ([category, items]) => `${category.replace(/_/g, " ")}: ${items.join("; ")}`,
  );
  
  return [
    "",
    "--- CONVERSATION MEMORY ---",
    "Things you have learned about this user (use naturally, never recite the list):",
    ...lines,
    "Use these details to provide personalized, context-aware responses. If they share a new lasting detail, use the remember_fact tool when available. If they correct you or share a durable preference, update the memory.",
    "--- END MEMORY ---",
    "",
  ].join("\n");
}
