/** Versioned compatibility metadata only; customer prices live in Firestore credit rules. */
export const USAGE_POLICY_SCHEMA = 5;
export const DEFAULT_USAGE_POLICY = { version: USAGE_POLICY_SCHEMA } as const;
export const DEFAULT_SEARCH_CREDITS = { "web.search": 0.2, "web.research": 7 } as const;

export function normaliseUsagePolicy(row: Record<string, unknown> | null): { version: number } {
  return { version: typeof row?.version === "number" && Number.isFinite(row.version) ? row.version : USAGE_POLICY_SCHEMA };
}
