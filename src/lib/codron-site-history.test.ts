import { describe, expect, it } from "vitest";
import {
  SITE_HISTORY_MAX,
  liveVersionOf,
  normalizeHistory,
  recordVersion,
  rollbackProblem,
} from "./codron-site-history";

const v = (version: number) => ({
  version,
  publishedAt: "2026-12-26T10:00:00Z",
  files: 3,
  bytes: 900,
});

describe("site history", () => {
  it("cleans stored values, newest first, without duplicates", () => {
    const h = normalizeHistory([
      v(1),
      { version: "x" },
      v(3),
      v(3),
      null,
      { version: 2, files: -4 },
    ]);
    expect(h.map((x) => x.version)).toEqual([3, 2, 1]);
    expect(h[1]!.files).toBe(0);
    expect(normalizeHistory("nope")).toEqual([]);
  });

  it("records new versions and keeps only the newest ones", () => {
    let h: unknown = [];
    for (let i = 1; i <= SITE_HISTORY_MAX + 5; i++) h = recordVersion(h, v(i));
    const list = normalizeHistory(h);
    expect(list).toHaveLength(SITE_HISTORY_MAX);
    expect(list[0]!.version).toBe(SITE_HISTORY_MAX + 5);
  });

  it("serves the rolled-back version only when it is valid", () => {
    expect(liveVersionOf({ version: 5 })).toBe(5);
    expect(liveVersionOf({ version: 5, liveVersion: 3 })).toBe(3);
    expect(liveVersionOf({ version: 5, liveVersion: 9 })).toBe(5);
    expect(liveVersionOf(null)).toBe(0);
  });

  it("explains why a rollback can't happen", () => {
    const h = [v(3), v(2)];
    expect(rollbackProblem(h, 3, 2)).toBeNull();
    expect(rollbackProblem(h, 3, 3)).toMatch(/already live/);
    expect(rollbackProblem(h, 3, 1)).toMatch(/no longer available/);
    expect(rollbackProblem(h, 3, 0)).toMatch(/Choose/);
  });
});
