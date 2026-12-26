import { describe, expect, it } from "vitest";
import { isTrashExpired, trashDaysLeft, trashLabel, TRASH_DAYS } from "./codron-trash";

const at = "2026-12-01T00:00:00.000Z";
const t0 = Date.parse(at);
const day = 86_400_000;

describe("trash", () => {
  it("counts the days left and expires after 30 days", () => {
    expect(trashDaysLeft(at, t0)).toBe(TRASH_DAYS);
    expect(trashDaysLeft(at, t0 + 29 * day + 1)).toBe(0);
    expect(trashDaysLeft(at, t0 + 28 * day)).toBe(2);
    expect(isTrashExpired(at, t0 + 30 * day)).toBe(true);
    expect(isTrashExpired(at, t0 + 29 * day)).toBe(false);
    expect(isTrashExpired("bad", t0)).toBe(false);
  });
  it("labels in plain language", () => {
    expect(trashLabel(at, t0 + 29 * day)).toBe("1 day left");
    expect(trashLabel(at, t0 + 29 * day + 1)).toBe("Removed for good today");
    expect(trashLabel(at, t0 + 31 * day)).toBe("Being removed");
  });
});
