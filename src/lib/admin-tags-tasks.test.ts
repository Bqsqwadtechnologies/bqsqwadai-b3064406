import { describe, expect, it } from "vitest";
import { isTaskStatus } from "./admin-tags-tasks.server";

describe("admin task status validation", () => {
  it("accepts only the supported task lifecycle states", () => {
    expect(isTaskStatus("open")).toBe(true);
    expect(isTaskStatus("in_progress")).toBe(true);
    expect(isTaskStatus("blocked")).toBe(true);
    expect(isTaskStatus("done")).toBe(true);
  });

  it("rejects arbitrary or malformed status values", () => {
    expect(isTaskStatus("deleted")).toBe(false);
    expect(isTaskStatus("admin")).toBe(false);
    expect(isTaskStatus("")).toBe(false);
    expect(isTaskStatus(null)).toBe(false);
    expect(isTaskStatus(1)).toBe(false);
  });
});
