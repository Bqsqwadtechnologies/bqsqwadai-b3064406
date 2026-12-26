import { describe, expect, it } from "vitest";
import { backoffDelay, isRetryable, withBackoff } from "./codron-retry";

describe("backoff", () => {
  it("doubles and caps the delay", () => {
    const mid = () => 0.5;
    expect(backoffDelay(1, 800, 8000, mid)).toBe(800);
    expect(backoffDelay(2, 800, 8000, mid)).toBe(1600);
    expect(backoffDelay(10, 800, 8000, mid)).toBe(8000);
  });
  it("retries temporary errors then succeeds", async () => {
    let n = 0;
    const waits: number[] = [];
    const v = await withBackoff(
      async () => {
        n++;
        if (n < 3) throw new Error("socket hang up");
        return "ok";
      },
      { sleep: async (ms) => void waits.push(ms) },
    );
    expect(v).toBe("ok");
    expect(n).toBe(3);
    expect(waits).toHaveLength(2);
  });
  it("never retries billing or access errors", async () => {
    let n = 0;
    await expect(
      withBackoff(
        async () => {
          n++;
          throw new Error("You are out of credits.");
        },
        { sleep: async () => undefined },
      ),
    ).rejects.toThrow("out of credits");
    expect(n).toBe(1);
    expect(isRetryable(new Error("ECONNRESET"))).toBe(true);
  });
});
