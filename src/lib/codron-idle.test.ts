import { expect, test } from "vitest";
import { formatCountdown, idleState } from "./codron-idle";

const MIN = 60_000;

test("active, warning and idle phases follow the auto-stop window", () => {
  expect(idleState(0, 1 * MIN, 10).phase).toBe("active");
  expect(idleState(0, 8 * MIN, 10)).toEqual({ phase: "warning", secondsLeft: 120 });
  expect(idleState(0, 10 * MIN, 10)).toEqual({ phase: "idle", secondsLeft: 0 });
});

test("short windows warn at half time and clock skew never goes negative", () => {
  expect(idleState(0, 1.5 * MIN, 2).phase).toBe("warning");
  expect(idleState(5 * MIN, 0, 10).phase).toBe("active");
});

test("countdown text", () => {
  expect(formatCountdown(65)).toBe("1:05");
  expect(formatCountdown(-3)).toBe("0:00");
});
