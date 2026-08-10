/**
 * Per-user chat context cache (server only).
 *
 * The chat route used to make two extra sequential Firestore round trips on
 * every single message (profile read to see whether memory is on, then the
 * memory query). Both are slow-changing, so they are cached per isolate for a
 * short TTL and invalidated the moment memory is written. This removes
 * hundreds of milliseconds from time-to-first-token without changing behaviour.
 */
import { adminGetDoc } from "@/lib/firebase-admin.server";
import { memoryPrompt } from "@/lib/memory.server";

export type UserChatContext = { memoryEnabled: boolean; memory: string };

const cache = new Map<string, UserChatContext & { at: number }>();
const TTL = 30_000;

export async function userChatContext(uid: string): Promise<UserChatContext> {
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < TTL) return { memoryEnabled: hit.memoryEnabled, memory: hit.memory };

  let memoryEnabled = false;
  try {
    const profile = await adminGetDoc(`users/${uid}`);
    memoryEnabled = profile?.memoryEnabled === true;
  } catch {
    memoryEnabled = false;
  }
  let memory = "";
  if (memoryEnabled) {
    try {
      memory = await memoryPrompt(uid, true);
    } catch {
      memory = "";
    }
  }
  if (cache.size > 2_000) cache.clear();
  cache.set(uid, { memoryEnabled, memory, at: Date.now() });
  return { memoryEnabled, memory };
}

/** Drop the cached slice for one user (after a memory write or settings change). */
export function invalidateChatContext(uid: string): void {
  cache.delete(uid);
}
